package com.personal.counternative;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.util.Log;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONObject;

/**
 * Notes down money-received messages while auto-verify is on. It shows nothing and does no polling:
 * Android calls it only when a notification arrives. Matching to orders happens in upi.js.
 */
public class PaymentVerifierService extends NotificationListenerService {
    private static final Set<String> UPI_APPS = new HashSet<>(Arrays.asList(
            "com.google.android.apps.nbu.paisa.merchant", "com.phonepe.app.business",
            "com.paytm.business", "in.org.npci.upiapp"));
    private static final Set<String> SMS_APPS = new HashSet<>(Arrays.asList(
            "com.google.android.apps.messaging", "com.samsung.android.messaging",
            "com.android.mms", "com.android.messaging"));

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            if (sbn == null || !PaymentStore.enabled(this)) return;
            String pkg = sbn.getPackageName();
            boolean sms = SMS_APPS.contains(pkg);
            if (!sms && !UPI_APPS.contains(pkg)) return;
            Notification n = sbn.getNotification();
            if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
            Bundle extras = n.extras;
            String title = text(extras, Notification.EXTRA_TITLE);
            // Anyone can text the shop "Rs 500 received", so only bank sender IDs are believed.
            if (sms && !PaymentText.fromBank(title)) return;
            String body = text(extras, Notification.EXTRA_BIG_TEXT);
            if (sms || body.isEmpty()) body = text(extras, Notification.EXTRA_TEXT);
            String all = sms ? body : title + " " + body;
            double amount = PaymentText.received(all);
            if (amount <= 0) return;
            if (all.length() > 300) all = all.substring(0, 300);
            PaymentStore.add(this, new JSONObject()
                    .put("key", sbn.getKey() + "|" + n.when + "|" + all.hashCode())
                    .put("pkg", pkg).put("text", all).put("amount", amount)
                    .put("time", sbn.getPostTime()));
        } catch (Exception e) {
            Log.w("PaymentVerifier", "Notification skipped", e);
        }
    }

    private static String text(Bundle extras, String key) {
        CharSequence value = extras == null ? null : extras.getCharSequence(key);
        return value == null ? "" : value.toString();
    }
}
