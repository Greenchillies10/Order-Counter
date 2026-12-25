package com.personal.counternative;

import android.content.Context;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;
import org.json.JSONTokener;

/** The little of Firebase the closed-app service needs, over its REST API. Call off the main thread. */
final class Cloud {
    private static final String TAG = "OrderPush";
    private static final int TIMEOUT = 3000, TRIES = 5;

    private static final class Reply {
        int code; String body = "", etag = "";
    }

    private static Reply call(String method, String url, String body, String type, String match) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setConnectTimeout(TIMEOUT);
            c.setReadTimeout(TIMEOUT);
            c.setRequestMethod(method);
            if ("GET".equals(method)) c.setRequestProperty("X-Firebase-ETag", "true");
            if (match != null) c.setRequestProperty("if-match", match);
            if (body != null) {
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", type);
                try (OutputStream out = c.getOutputStream()) { out.write(body.getBytes(StandardCharsets.UTF_8)); }
            }
            Reply r = new Reply();
            r.code = c.getResponseCode();
            r.etag = c.getHeaderField("ETag");
            InputStream in = r.code < 400 ? c.getInputStream() : c.getErrorStream();
            if (in != null) try (InputStream s = in) {
                ByteArrayOutputStream all = new ByteArrayOutputStream();
                byte[] buf = new byte[4096];
                for (int n; (n = s.read(buf)) > 0; ) all.write(buf, 0, n);
                r.body = all.toString("UTF-8");
            }
            return r;
        } finally {
            c.disconnect();
        }
    }

    /** A fresh ID token, or null when signed out or offline. */
    static String token(Context context, JSONObject config) {
        String refresh = OrderStore.prefs(context).getString("refreshToken", "");
        if (refresh.isEmpty() || config.optString("apiKey").isEmpty()) return null;
        try {
            Reply r = call("POST", "https://securetoken.googleapis.com/v1/token?key=" + config.optString("apiKey"),
                    "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(refresh, "UTF-8"),
                    "application/x-www-form-urlencoded", null);
            return r.code == 200 ? new JSONObject(r.body).getString("id_token") : null;
        } catch (Exception e) {
            Log.w(TAG, "Sign-in refresh failed", e);
            return null;
        }
    }

    private static String url(JSONObject config, String path, String token) {
        return config.optString("databaseURL") + "/" + path + ".json?auth=" + token;
    }

    /** The orders both phones share, or null if they cannot be read. */
    static JSONObject sharedOrders(JSONObject config, String token) {
        if (token == null) return null;
        try {
            Reply r = call("GET", url(config, "admin_orders", token), null, null, null);
            if (r.code != 200) return null;
            Object value = new JSONTokener(r.body).nextValue();
            return value instanceof JSONObject ? (JSONObject) value : new JSONObject();
        } catch (Exception e) {
            Log.w(TAG, "Shared orders not read", e);
            return null;
        }
    }

    /**
     * Same counter as assign() in cloud.js. The write succeeds only if nobody changed it since the read,
     * and a bill that already has a number keeps it. Returns null when it cannot be reached.
     */
    static Object number(JSONObject config, String token, String billId, String day, int localLast) {
        if (token == null) return null;
        String key = billId.replaceAll("[.#$\\[\\]/]", "_"), url = url(config, "counters/daily", token);
        try {
            for (int i = 0; i < TRIES; i++) {
                Reply read = call("GET", url, null, null, null);
                if (read.code != 200 || read.etag == null) return null;
                Object value = new JSONTokener(read.body).nextValue();
                JSONObject daily = value instanceof JSONObject ? (JSONObject) value : null;
                if (daily == null || !day.equals(daily.optString("day"))) {
                    daily = new JSONObject().put("day", day).put("last", localLast);
                }
                JSONObject map = daily.optJSONObject("map");
                if (map == null) map = new JSONObject();
                if (map.has(key)) return map.get(key);
                int next = daily.optInt("last") + 1;
                daily.put("last", next).put("map", map.put(key, next));
                Reply write = call("PUT", url, daily.toString(), "application/json", read.etag);
                if (write.code == 200) return next;
                if (write.code != 412) return null;
            }
        } catch (Exception e) {
            Log.w(TAG, "Counter not reached", e);
        }
        return null;
    }
}
