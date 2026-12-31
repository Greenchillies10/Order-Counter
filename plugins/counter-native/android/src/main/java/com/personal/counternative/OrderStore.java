package com.personal.counternative;

import android.content.Context;
import android.content.SharedPreferences;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * State shared by the WebView (through the plugin) and OrderListenerService. Same process, so the
 * synchronized methods make each claim and each bill number atomic.
 */
final class OrderStore {
    /** True while the app is on screen. The WebView owns new orders then, the service otherwise. */
    static volatile boolean appVisible;
    private static final Set<String> printing = new HashSet<>();

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("order_listener", Context.MODE_PRIVATE);
    }

    static synchronized JSONObject get(Context c, String key) {
        try { return new JSONObject(prefs(c).getString(key, "{}")); }
        catch (JSONException e) { return new JSONObject(); }
    }

    private static void put(Context c, String key, JSONObject value) {
        prefs(c).edit().putString(key, value.toString()).commit();
    }

    /** Keeps the newest 500 entries of each list. */
    private static void remember(Context c, String list, String key) {
        try {
            JSONArray old = new JSONArray(prefs(c).getString(list, "[]")), next = new JSONArray();
            for (int i = Math.max(0, old.length() - 499); i < old.length(); i++) next.put(old.getString(i));
            next.put(key);
            prefs(c).edit().putString(list, next.toString()).commit();
        } catch (JSONException ignored) { }
    }

    private static boolean has(Context c, String list, String key) {
        return prefs(c).getString(list, "[]").contains("\"" + key + "\"");
    }

    static synchronized boolean seen(Context c, String key) { return has(c, "seen", key); }
    static synchronized void markSeen(Context c, String key) { if (!seen(c, key)) remember(c, "seen", key); }

    static synchronized boolean claimPrint(Context c, String key) {
        if (has(c, "printed", key) || printing.contains(key)) return false;
        printing.add(key);
        return true;
    }

    static synchronized void finishPrint(Context c, String key, boolean printed) {
        printing.remove(key);
        if (printed && !has(c, "printed", key)) remember(c, "printed", key);
    }

    /** The WebView is saving this order. Returns false if its KOT was already printed here. */
    static synchronized boolean claimForApp(Context c, String key) {
        boolean first = claimPrint(c, key);
        if (first) finishPrint(c, key, true);
        markSeen(c, key);
        edit(c, "pending", key, null);
        edit(c, "jobs", key, null);
        return first;
    }

    static synchronized void edit(Context c, String name, String key, JSONObject value) {
        JSONObject all = get(c, name);
        try {
            if (value == null) all.remove(key);
            else all.put(key, value);
        } catch (JSONException ignored) { }
        put(c, name, all);
    }

    /** Takes the app's settings. Numbers issued here are dropped once the app has them. */
    static synchronized void saveConfig(Context c, JSONObject config) {
        put(c, "config", config);
        JSONObject nos = config.optJSONObject("billNos"), map = nos == null ? null : nos.optJSONObject("map");
        if (map == null) return;
        JSONObject mine = get(c, "allocated");
        for (Iterator<String> ids = mine.keys(); ids.hasNext(); ) if (map.has(ids.next())) ids.remove();
        put(c, "allocated", mine);
    }

    private static String format(String pattern) {
        SimpleDateFormat f = new SimpleDateFormat(pattern, Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("Asia/Kolkata"));
        return f.format(new Date());
    }

    /**
     * One number per bill, restarting every day. The shared counter is asked first; without it the bill
     * takes this phone's offline series, such as K7B-1, which no other phone can issue.
     */
    static JSONObject billNumber(Context c, String id, String token) throws JSONException {
        JSONObject known = knownNumber(c, id);
        if (known != null) return known;
        JSONObject config = get(c, "config"), nos = config.optJSONObject("billNos");
        String day = format("ddMMyyyy");
        int last = nos != null && day.equals(nos.optString("day")) ? nos.optInt("last") : 0;
        return saveNumber(c, id, day, Cloud.number(config, token, id, day, last));
    }

    private static synchronized JSONObject knownNumber(Context c, String id) throws JSONException {
        JSONObject nos = get(c, "config").optJSONObject("billNos"), mine = get(c, "allocated");
        JSONObject map = nos == null ? null : nos.optJSONObject("map");
        if (map != null && map.has(id)) return map.getJSONObject(id);
        return mine.has(id) ? mine.getJSONObject(id) : null;
    }

    private static synchronized JSONObject saveNumber(Context c, String id, String day, Object n) throws JSONException {
        JSONObject known = knownNumber(c, id);
        if (known != null) return known;
        JSONObject mine = get(c, "allocated");
        if (n == null) {
            SharedPreferences p = prefs(c);
            int off = day.equals(p.getString("offDay", "")) ? p.getInt("off", 0) + 1 : 1;
            p.edit().putString("offDay", day).putInt("off", off).commit();
            n = get(c, "config").optString("deviceTag", "X") + "B-" + off;
        }
        JSONObject number = new JSONObject().put("n", n).put("ddmm", format("yyMMdd")).put("day", day);
        mine.put(id, number);
        put(c, "allocated", mine);
        return number;
    }
}
