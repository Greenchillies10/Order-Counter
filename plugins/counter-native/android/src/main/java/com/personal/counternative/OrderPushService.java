package com.personal.counternative;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.content.Intent;
import android.os.Build;
import android.util.Base64;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Woken by a high-priority FCM data message, even after the app is swiped away. */
public class OrderPushService extends FirebaseMessagingService {
    private static final String TAG = "OrderPush";
    private static final String LOUD = "orders";
    private static final int PROBLEM = 2, TRIES = 5;
    private static final long STALE = 30 * 60 * 1000L;
    /** Signs this push's reads and counter writes. Null when offline. */
    private String token;

    @Override
    public void onMessageReceived(RemoteMessage message) {
        String key = message.getData().get("orderId");
        // While the app is on screen, its live listener handles the order.
        if (key == null || OrderStore.appVisible) return;
        try {
            JSONObject config = OrderStore.get(this, "config");
            if (config.optString("databaseURL").isEmpty()) return;   // signed out
            if (!OrderStore.seen(this, key)) {
                String order = message.getData().get("order");
                if (order == null) alert(key.hashCode(), "New order", "Tap to open the order.", route(key, "", 0, ""));
                else {
                    token = Cloud.token(this, config);
                    receive(config, key, new JSONObject(order));
                }
            }
            printWaiting(config);
        } catch (Exception e) {
            Log.w(TAG, "Push failed", e);
            alert(PROBLEM, "New order", "Open Order Counter and check the order and KOT.");
        }
    }

    /** Tells the app which order a tapped notification belongs to. */
    private static Intent route(String orderId, String orderType, int table, String seat) {
        return new Intent().putExtra("orderId", orderId).putExtra("orderType", orderType)
                .putExtra("tableNumber", table > 0 ? String.valueOf(table) : "").putExtra("seat", seat);
    }

    private void alert(int id, String title, String text) {
        alert(id, title, text, null);
    }

    private void alert(int id, String title, String text, Intent target) {
        NotificationManager m = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26) {
            // IMPORTANCE_HIGH channels use the default sound.
            NotificationChannel loud = new NotificationChannel(LOUD, "New orders", NotificationManager.IMPORTANCE_HIGH);
            loud.enableVibration(true);
            m.createNotificationChannel(loud);
        }
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int requestCode = 0;
        if (target != null) {
            open.putExtras(target);
            requestCode = target.getStringExtra("orderId").hashCode();   // one PendingIntent per order
        }
        m.notify(id, new NotificationCompat.Builder(this, LOUD)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(text)
                .setContentIntent(PendingIntent.getActivity(this, requestCode, open,
                        PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setDefaults(Notification.DEFAULT_ALL)
                .setAutoCancel(true).build());
    }

    /** Same rule as cleanInvoice() in receipt.js. */
    private static String cleanInvoice(String v) {
        String s = v.trim();
        return s.matches("[A-Za-z0-9_/-]{1,40}") ? s : "";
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
        // Only tables 6-10 combine: a host plus up to four others.
        for (int n : values) if (table >= 6 && table <= 10 && n >= 6 && n <= 10 && n != table && set.size() < 4) set.add(n);
        return new ArrayList<>(set);
    }

    /** Open bills from the app, plus those started by pushes that the app has not saved yet. */
    private List<JSONObject> openBills(JSONObject config) throws JSONException {
        List<JSONObject> bills = new ArrayList<>();
        // The shared list includes bills opened on the other phone. Without it, use what the app last saw.
        JSONObject shared = Cloud.sharedOrders(config, token);
        if (shared != null && shared.length() > 0) {
            for (Iterator<String> i = shared.keys(); i.hasNext(); ) {
                JSONObject entry = shared.optJSONObject(i.next());
                if (entry == null || !entry.has("json")) continue;
                JSONObject o = new JSONObject(entry.getString("json"));
                if ("dine-in".equals(o.optString("orderType")) && !o.has("closedAt")) bills.add(o);
            }
        } else {
            JSONArray saved = config.optJSONArray("openBills");
            if (saved != null) for (int i = 0; i < saved.length(); i++) bills.add(saved.getJSONObject(i));
        }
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
        String billId = key, orderType = "online", tableSeat = "";
        String invoice = cleanInvoice(v.optString("invoiceNo"));
        int tableNo = 0;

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
                invoice = cleanInvoice(bill.optString("invoiceNo"));   // the bill keeps its own number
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
                        .put("seat", seat).put("invoiceNo", invoice).put("persons", t.persons).put("joinedTables", new JSONArray(joined)));
            }
            StringBuilder name = new StringBuilder("Table: T" + table);
            for (int m : joined) name.append(" + T").append(m);
            if (!seat.isEmpty()) name.append(" / ").append(seatText(seat));
            t.table = name.toString();
            orderType = "dine-in";
            tableNo = table;
            tableSeat = seat;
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
            if (line == null) lines.put(same, new Kot.Line(i.optString("id").startsWith("custom-") ? n.toUpperCase(java.util.Locale.US) : Kot.dishName(n, dishes), q));
            else line.q += q;
        }
        t.items.addAll(lines.values());

        String where = t.table.equals("Delivery") ? "Delivery: " + t.customer : t.table;
        alert(key.hashCode(), t.extra ? "More dishes ordered" : "New order",
                where + " \u00b7 " + count + " items \u00b7 \u20b9" + Math.round(total),
                route(billId, orderType, tableNo, tableSeat));
        OrderStore.markSeen(this, key);

        if (!canPrint(config) || t.items.isEmpty()
                || (config.optBoolean("holdOnline") && !"dine-in".equals(v.optString("orderType")))) return;
        JSONObject receipt = config.optJSONObject("receipt");
        if (receipt != null) {
            t.shop = receipt.optString("name", t.shop);
            t.kShop = receipt.optBoolean("kShop", false);
            t.kToken = receipt.optBoolean("kToken", true);
            t.kNo = receipt.optBoolean("kNo", true);
            t.kName = receipt.optBoolean("kName", false);
            t.kPersons = receipt.optBoolean("kPersons", false);
        }
        if (invoice.isEmpty()) {
            JSONObject number = OrderStore.billNumber(this, billId, token);
            t.no = number.getString("n");
            t.ddmm = number.getString("ddmm");
        } else {
            t.invoice = invoice;
            t.no = invoice.substring(invoice.lastIndexOf('-') + 1);   // token
        }
        OrderStore.edit(this, "jobs", key, new JSONObject().put("tries", 0).put("at", System.currentTimeMillis())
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
        TreeSet<String> keys = new TreeSet<>();   // push keys sort oldest first
        for (Iterator<String> i = jobs.keys(); i.hasNext(); ) keys.add(i.next());
        for (String key : keys) {
            if (OrderStore.appVisible) return;
            JSONObject job = jobs.getJSONObject(key);
            if (job.getInt("tries") >= TRIES || System.currentTimeMillis() - job.optLong("at") > STALE) {
                OrderStore.edit(this, "jobs", key, null);
                continue;
            }
            if (!OrderStore.claimPrint(this, key)) continue;
            boolean done = false;
            try {
                if (bt == null || !bt.isEnabled()) throw new Printer.NotReached(null);
                byte[] data = Base64.decode(job.getString("data"), Base64.DEFAULT);
                try {
                    Printer.print(bt, config.getString("printerAddress"), data);
                } catch (Printer.NotReached first) {
                    Thread.sleep(1500);   // nothing was sent, so one more try is safe
                    Printer.print(bt, config.getString("printerAddress"), data);
                }
                done = true;
            } catch (Printer.NotReached | SecurityException e) {
                Log.w(TAG, "Printer not reached", e);
                alert(PROBLEM, "KOT not printed", "Turn the printer on, then open Order Counter.");
            } catch (Exception e) {
                // Part of the ticket may be out already, so do not send it again.
                done = true;
                alert(PROBLEM, "Check the last KOT", "Printing was interrupted.");
            } finally {
                OrderStore.finishPrint(this, key, done);
            }
            OrderStore.edit(this, "jobs", key, done ? null : job.put("tries", job.getInt("tries") + 1));
            if (!done) return;   // keep tickets in order; the next push or opening the app retries
        }
    }
}
