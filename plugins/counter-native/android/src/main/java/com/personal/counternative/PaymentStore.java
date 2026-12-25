package com.personal.counternative;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Payment messages seen on this phone, kept for one day until the app matches them to orders. */
final class PaymentStore {
    private static final long KEEP = 24 * 60 * 60 * 1000L;

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("upi_payments", Context.MODE_PRIVATE);
    }

    static boolean enabled(Context c) { return prefs(c).getBoolean("enabled", false); }

    static void enable(Context c, boolean on) { prefs(c).edit().putBoolean("enabled", on).apply(); }

    static synchronized JSONArray list(Context c) {
        try { return new JSONArray(prefs(c).getString("list", "[]")); }
        catch (JSONException e) { return new JSONArray(); }
    }

    static synchronized void add(Context c, JSONObject payment) throws JSONException {
        JSONArray old = list(c), next = new JSONArray();
        long oldest = System.currentTimeMillis() - KEEP;
        for (int i = Math.max(0, old.length() - 199); i < old.length(); i++) {
            JSONObject o = old.getJSONObject(i);
            // An app updating its own notification is not a second payment.
            if (o.getString("key").equals(payment.getString("key"))) return;
            if (o.getLong("time") >= oldest) next.put(o);
        }
        next.put(payment);
        prefs(c).edit().putString("list", next.toString()).apply();
    }
}
