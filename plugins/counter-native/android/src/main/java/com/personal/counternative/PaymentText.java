package com.personal.counternative;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Reads a money-received message. Plain Java, so it can be tested off the phone. */
final class PaymentText {
    private static final Pattern CREDIT = Pattern.compile("(?i)\\b(received|credited|paid you|sent you)\\b");
    private static final Pattern NOT_A_PAYMENT = Pattern.compile(
            "(?i)\\b(debited|sent to|paid to|request\\w*|failed|declined|pending|will be|otp|settle\\w*|cashback|reward\\w*|offer\\w*)\\b");
    private static final Pattern AMOUNT = Pattern.compile("(?i)(?:\u20b9|\\brs\\.?|\\binr)\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)");
    // Indian business SMS senders look like VM-HDFCBK or AD-SBIUPI-S. A person or a phone number does not.
    private static final Pattern BANK_SENDER = Pattern.compile("^[A-Z]{2}-[A-Z0-9]{3,9}(-[A-Z])?$");

    static boolean fromBank(String title) {
        return title != null && BANK_SENDER.matcher(title.trim()).matches();
    }

    /** The rupees received, or 0 if this is not a payment to the shop. */
    static double received(String text) {
        if (text == null || !CREDIT.matcher(text).find() || NOT_A_PAYMENT.matcher(text).find()) return 0;
        Matcher m = AMOUNT.matcher(text);
        while (m.find()) {
            String before = text.substring(Math.max(0, m.start() - 12), m.start()).toLowerCase(java.util.Locale.US);
            if (before.contains("bal")) continue;   // the account balance, not the payment
            try { return Double.parseDouble(m.group(1).replace(",", "")); }
            catch (NumberFormatException e) { return 0; }
        }
        return 0;
    }
}
