package com.personal.counternative;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Base64;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class OrderListenerService extends Service {
    private static final String TAG = "OrderListener";
    private static final String QUIET = "listener", LOUD = "orders";
    private static final int ONGOING = 1, PROBLEM = 2, TRIES = 5;
    private ScheduledExecutorService poller;
    private PowerManager.WakeLock wake;

    /** Starts only after the app has signed in and saved its settings. */
    static void start(Context c) {
        if (OrderStore.prefs(c).getString("refreshToken", "").isEmpty()) return;
        try { ContextCompat.startForegroundService(c, new Intent(c, OrderListenerService.class)); }
        catch (RuntimeException e) { Log.w(TAG, "Could not start", e); }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager m = getSystemService(NotificationManager.class);
            m.createNotificationChannel(new NotificationChannel(QUIET, "Listening status", NotificationManager.IMPORTANCE_LOW));
            // IMPORTANCE_HIGH channels use the default sound.
            NotificationChannel loud = new NotificationChannel(LOUD, "New orders", NotificationManager.IMPORTANCE_HIGH);
            loud.enableVibration(true);
            m.createNotificationChannel(loud);
        }
        PowerManager power = (PowerManager) getSystemService(POWER_SERVICE);
        wake = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "OrderCounter:listener");
        wake.acquire();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        Notification n = builder(QUIET, "Green Chillies \u2014 Listening for Live Orders", null)
                .setOngoing(true).setPriority(NotificationCompat.PRIORITY_LOW).build();
        // Only connectedDevice: Android 15 stops dataSync after 6 hours a day and bars it at boot.
        if (Build.VERSION.SDK_INT >= 29) startForeground(ONGOING, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
        else startForeground(ONGOING, n);
        if (poller == null) {
            poller = Executors.newSingleThreadScheduledExecutor();
            poller.scheduleWithFixedDelay(this::poll, 0, 4, TimeUnit.SECONDS);
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (poller != null) poller.shutdownNow();
        if (wake != null && wake.isHeld()) wake.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    private NotificationCompat.Builder builder(String channel, String title, String text) {
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        return new NotificationCompat.Builder(this, channel)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(text)
                .setContentIntent(PendingIntent.getActivity(this, 0, open,
                        PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
    }

    private void alert(int id, String title, String text) {
        getSystemService(NotificationManager.class).notify(id, builder(LOUD, title, text)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setDefaults(Notification.DEFAULT_ALL)
                .setAutoCancel(true).build());
    }

    // ---- polling

    private void poll() {
        // Any exception that escapes would silently end the schedule.
        try {
            if (OrderStore.appVisible) return;
            JSONObject config = OrderStore.get(this, "config");
            if (config.optString("databaseURL").isEmpty()) return;
            String body = fetch(config);
            if (body != null && !body.trim().equals("null")) {
                JSONObject queue = new JSONObject(body);
                TreeSet<String> keys = new TreeSet<>();   // push keys sort oldest first
                for (Iterator<String> i = queue.keys(); i.hasNext(); ) keys.add(i.next());
                for (String key : keys) {
                    if (OrderStore.appVisible) return;
                    if (!OrderStore.seen(this, key)) receive(config, key, queue.getJSONObject(key));
                }
            }
            printWaiting(config);
        } catch (Exception e) {
            Log.w(TAG, "Poll failed", e);
        }
    }

    private String fetch(JSONObject config) throws Exception {
        for (int attempt = 0; attempt < 2; attempt++) {
            String token = OrderStore.prefs(this).getString("idToken", "");
            String url = config.getString("databaseURL") + "/" + Uri.encode(config.getString("ordersPath"))
                    + ".json?auth=" + Uri.encode(token);
            HttpURLConnection c = open(url);
            try {
                int code = c.getResponseCode();
                if (code == 200) return read(c.getInputStream());
                if (code != 401 || attempt > 0 || !refresh(config)) {
                    Log.w(TAG, "Orders request returned " + code);
                    if (code == 401) alert(PROBLEM, "Orders are not arriving", "Open Order Counter and sign in again.");
                    return null;
                }
            } finally {
                c.disconnect();
            }
        }
        return null;
    }

    private boolean refresh(JSONObject config) throws Exception {
        HttpURLConnection c = open("https://securetoken.googleapis.com/v1/token?key=" + Uri.encode(config.getString("apiKey")));
        try {
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
            String form = "grant_type=refresh_token&refresh_token="
                    + URLEncoder.encode(OrderStore.prefs(this).getString("refreshToken", ""), "UTF-8");
            try (OutputStream out = c.getOutputStream()) { out.write(form.getBytes(StandardCharsets.UTF_8)); }
            if (c.getResponseCode() != 200) return false;
            JSONObject r = new JSONObject(read(c.getInputStream()));
            OrderStore.prefs(this).edit().putString("idToken", r.getString("id_token"))
                    .putString("refreshToken", r.getString("refresh_token")).commit();
            return true;
        } finally {
            c.disconnect();
        }
    }

    private static HttpURLConnection open(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(10000);
        c.setReadTimeout(10000);
        return c;
    }

    private static String read(InputStream in) throws Exception {
        try (InputStream stream = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            for (int n; (n = stream.read(buffer)) > 0; ) out.write(buffer, 0, n);
            return out.toString("UTF-8");
        }
    }

    // ---- one new order (same checks and table rules as receiveOrder() in index.html)

    private static List<Integer> joinedOf(Object raw, int table) {
        TreeSet<Integer> set = new TreeSet<>();
        List<Integer> values = new ArrayList<>();
        if (raw instanceof JSONArray) {
            JSONArray a = (JSONArray) raw;
            for (int i = 0; i < a.length(); i++) values.add(a.optInt(i));
        } else if (raw instanceof JSONObject) {
            JSONObject o = (JSONObject) raw;
            for (Iterator<String> i = o.keys(); i.hasNext(); ) values.add(o.optInt(i.next()));
        }
        for (int n : values) if (n >= 1 && n <= 10 && n != table && set.size() < 2) set.add(n);
        return new ArrayList<>(set);
    }

    /** Open bills from the app, plus those this service started that the app has not saved yet. */
    private List<JSONObject> openBills(JSONObject config) throws JSONException {
        List<JSONObject> bills = new ArrayList<>();
        JSONArray saved = config.optJSONArray("openBills");
        if (saved != null) for (int i = 0; i < saved.length(); i++) bills.add(saved.getJSONObject(i));
        JSONObject pending = OrderStore.get(this, "pending");
        for (Iterator<String> i = pending.keys(); i.hasNext(); ) bills.add(pending.getJSONObject(i.next()));
        return bills;
    }

    private static String seatText(String s) {
        if (s.isEmpty()) return "Whole Table";
        if (s.length() == 1) return "Seat " + s;
        StringBuilder text = new StringBuilder("Seats " + s.charAt(0));
        for (int i = 1; i < s.length() - 1; i++) text.append(", ").append(s.charAt(i));
        return text + " & " + s.charAt(s.length() - 1);
    }

    private void receive(JSONObject config, String key, JSONObject v) throws JSONException {
        Object raw = v.opt("items");
        List<JSONObject> items = new ArrayList<>();
        if (raw instanceof JSONArray) {
            JSONArray a = (JSONArray) raw;
            for (int i = 0; i < a.length(); i++) if (a.optJSONObject(i) != null) items.add(a.getJSONObject(i));
        } else if (raw instanceof JSONObject) {
            JSONObject o = (JSONObject) raw;
            for (Iterator<String> i = o.keys(); i.hasNext(); ) items.add(o.getJSONObject(i.next()));
        }
        if (items.isEmpty()) { OrderStore.markSeen(this, key); return; }

        Kot.Ticket t = new Kot.Ticket();
        t.time = v.optLong("timestamp", v.optLong("createdAt", System.currentTimeMillis()));
        t.note = v.optString("note", "");
        if (t.note.length() > 200) t.note = t.note.substring(0, 200);
        String billId = key;

        if ("dine-in".equals(v.optString("orderType"))) {
            int table = v.optInt("tableNumber");
            if (table < 1 || table > 10) { OrderStore.markSeen(this, key); return; }
            String seat = v.optString("seat", "");
            if (!seat.matches("A?B?C?D?")) seat = "";
            List<JSONObject> bills = openBills(config);
            for (JSONObject b : bills) {
                if (joinedOf(b.opt("joinedTables"), b.optInt("tableNumber")).contains(table)) {
                    table = b.optInt("tableNumber");
                    seat = b.optString("seat", "");
                    break;
                }
            }
            JSONObject bill = null;
            for (JSONObject b : bills) {
                if (b.optInt("tableNumber") == table && b.optString("seat", "").equals(seat)) { bill = b; break; }
            }
            List<Integer> joined;
            t.persons = v.optString("persons", "1");
            if (!t.persons.matches("[1-9]|1[0-5]|4\\+")) t.persons = "1";
            if (bill != null) {
                t.extra = true;
                billId = bill.getString("id");
                joined = joinedOf(bill.opt("joinedTables"), table);
                t.persons = bill.optString("persons", "");
                if (t.persons.equals("Not set")) t.persons = "";
            } else {
                joined = joinedOf(v.opt("joinedTables"), table);
                for (Iterator<Integer> i = joined.iterator(); i.hasNext(); ) {
                    int m = i.next();
                    for (JSONObject b : bills) {
                        if (b.optInt("tableNumber") == m || joinedOf(b.opt("joinedTables"), b.optInt("tableNumber")).contains(m)) {
                            i.remove();
                            break;
                        }
                    }
                }
                OrderStore.edit(this, "pending", key, new JSONObject().put("id", key).put("tableNumber", table)
                        .put("seat", seat).put("persons", t.persons).put("joinedTables", new JSONArray(joined)));
            }
            StringBuilder name = new StringBuilder("Table: T" + table);
            for (int m : joined) name.append(" + T").append(m);
            if (!seat.isEmpty()) name.append(" / ").append(seatText(seat));
            t.table = name.toString();
        } else {
            if (v.optString("phone").replaceAll("\\D", "").length() < 10) { OrderStore.markSeen(this, key); return; }
            t.customer = v.optString("name", "");
        }

        // Names and prices come from the counter's menu, as in the app.
        JSONArray menu = config.optJSONArray("menu");
        List<Kot.Dish> dishes = new ArrayList<>();
        Map<String, JSONObject> byId = new LinkedHashMap<>();
        Map<String, Integer> names = new LinkedHashMap<>();
        for (int i = 0; menu != null && i < menu.length(); i++) {
            JSONObject m = menu.getJSONObject(i);
            dishes.add(new Kot.Dish(m.optString("n"), m.optString("c")));
            byId.put(m.optString("id"), m);
            Integer seenName = names.get(m.optString("n"));
            names.put(m.optString("n"), seenName == null ? 1 : seenName + 1);
        }
        Map<String, Kot.Line> lines = new LinkedHashMap<>();
        double total = 0;
        int count = 0, row = 0;
        for (JSONObject i : items) {
            JSONObject m = byId.get(i.optString("id"));
            String n = m == null ? i.optString("n") : m.optString("n");
            double price = m == null ? i.optDouble("p", 0) : m.optDouble("p", 0);
            if (m != null && names.get(n) != null && names.get(n) > 1) n += " (" + m.optString("c") + ")";
            int q = (int) Math.min(50, Math.max(1, Math.round(i.optDouble("q", 1))));
            total += price * q;
            count += q;
            if (n.equals("Delivery Charge")) continue;
            // Follow-up table orders print line by line; other orders merge repeated dishes.
            String same = t.extra ? String.valueOf(row++) : n + "|" + price;
            Kot.Line line = lines.get(same);
            if (line == null) lines.put(same, new Kot.Line(Kot.dishName(n, dishes), q));
            else line.q += q;
        }
        t.items.addAll(lines.values());

        String where = t.table.equals("Delivery") ? "Delivery: " + t.customer : t.table;
        alert(key.hashCode(), t.extra ? "More dishes ordered" : "New order",
                where + " \u00b7 " + count + " items \u00b7 \u20b9" + Math.round(total));
        OrderStore.markSeen(this, key);

        if (!canPrint(config) || t.items.isEmpty()) return;
        JSONObject receipt = config.optJSONObject("receipt");
        if (receipt != null) {
            t.shop = receipt.optString("name", t.shop);
            t.kShop = receipt.optBoolean("kShop", false);
            t.kToken = receipt.optBoolean("kToken", true);
            t.kNo = receipt.optBoolean("kNo", true);
            t.kName = receipt.optBoolean("kName", false);
            t.kPersons = receipt.optBoolean("kPersons", false);
        }
        JSONObject number = OrderStore.billNumber(this, billId);
        t.no = number.getInt("n");
        t.ddmm = number.getString("ddmm");
        OrderStore.edit(this, "jobs", key, new JSONObject().put("tries", 0)
                .put("data", Base64.encodeToString(Kot.build(t), Base64.NO_WRAP)));
    }

    // ---- printing

    private static boolean canPrint(JSONObject config) {
        return config.optBoolean("autoPrintKot") && !config.optString("printerAddress").isEmpty();
    }

    private void printWaiting(JSONObject config) throws Exception {
        if (!canPrint(config)) return;
        BluetoothManager manager = (BluetoothManager) getSystemService(BLUETOOTH_SERVICE);
        BluetoothAdapter bt = manager == null ? null : manager.getAdapter();
        JSONObject jobs = OrderStore.get(this, "jobs");
        TreeSet<String> keys = new TreeSet<>();
        for (Iterator<String> i = jobs.keys(); i.hasNext(); ) keys.add(i.next());
        for (String key : keys) {
            if (OrderStore.appVisible) return;
            JSONObject job = jobs.getJSONObject(key);
            if (job.getInt("tries") >= TRIES || !OrderStore.claimPrint(this, key)) continue;
            boolean done = false;
            try {
                if (bt == null || !bt.isEnabled()) throw new Printer.NotReached(null);
                Printer.print(bt, config.getString("printerAddress"), Base64.decode(job.getString("data"), Base64.DEFAULT));
                done = true;
            } catch (Printer.NotReached | SecurityException e) {
                Log.w(TAG, "Printer not reached", e);
                alert(PROBLEM, "KOT not printed", "Check that the printer is on and nearby.");
            } catch (Exception e) {
                // Part of the ticket may be out already, so do not send it again.
                done = true;
                alert(PROBLEM, "Check the last KOT", "Printing was interrupted.");
            } finally {
                OrderStore.finishPrint(this, key, done);
            }
            OrderStore.edit(this, "jobs", key, done ? null : job.put("tries", job.getInt("tries") + 1));
            if (!done) return;   // keep tickets in order and try again in 4 seconds
        }
    }
}
