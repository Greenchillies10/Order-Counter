package com.personal.counternative;

import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Java copy of kotRows() and dishName() in receipt.js. Change both together. */
final class Kot {
    static final class Dish {
        final String n, c;
        Dish(String n, String c) { this.n = n; this.c = c; }
    }
    static final class Line {
        final String n; int q;
        Line(String n, int q) { this.n = n; this.q = q; }
    }
    static final class Ticket {
        String shop = "Green Chillies", table = "Delivery", persons = "", customer = "", note = "";
        boolean extra, kShop, kToken = true, kNo = true, kName, kPersons;
        String no = "", ddmm = "", invoice = ""; long time;
        final List<Line> items = new ArrayList<>();
    }

    private static final int B = 46;

    private static String type(String c) {
        switch (c) {
            case "Veg Soup": case "Non-Veg Soup": return "Soup";
            case "Veg Fried Rice": case "Non-Veg Fried Rice": return "Fried Rice";
            case "Veg Noodles": case "Non-Veg Noodles": return "Noodles";
            case "Wraps": return "Wrap";
            case "Rolls": return "Roll";
            case "Sandwiches": return "Sandwich";
            case "Burgers": return "Burger";
            case "Salads": return "Salad";
            case "Fresh Juice": return "Juice";
            case "Shakes": return "Shake";
            case "Cold Beverages with Ice Cream": return "with Ice Cream";
            case "Biriyani": case "Maggi": case "Pasta": case "Mushroom": case "Paneer": case "Gobi":
            case "Potato": case "Al Faham": case "Tandoori": case "Ice Cream": return c;
            default: return null;
        }
    }

    static String dishName(String text, List<Dish> menu) {
        String name = text, category = "";
        Matcher tag = Pattern.compile("^(.*) \\(([^()]*)\\)$").matcher(text);
        boolean tagged = false;
        if (tag.matches()) {
            tagged = type(tag.group(2)) != null;
            for (Dish d : menu) if (d.c.equals(tag.group(2))) tagged = true;
        }
        if (tagged) {
            name = tag.group(1);
            category = tag.group(2);
        } else {
            int found = 0; String c = "";
            for (Dish d : menu) if (d.n.equals(name)) { found++; c = d.c; }
            if (found == 1) category = c;
        }
        String type = type(category), full = name;
        if (type != null && !name.toLowerCase(Locale.US).contains(type.toLowerCase(Locale.US))
                && !(type.equals("Juice") && name.toLowerCase(Locale.US).matches(".*(lassi|milk).*"))) full += " " + type;
        Matcher diet = Pattern.compile("^(Non-Veg|Veg) (.*)$").matcher(category);
        if (diet.matches() && !name.startsWith(diet.group(1))) {
            String other = (diet.group(1).equals("Veg") ? "Non-Veg " : "Veg ") + diet.group(2);
            for (Dish d : menu) {
                if (d.n.equals(name) && d.c.equals(other)) { full = diet.group(1) + " " + full; break; }
            }
        }
        return full.toUpperCase(Locale.US);
    }

    private static String ascii(String s) {
        return s.replaceAll("[\\u00a0\\u202f]", " ").replaceAll("[\\u2013\\u2014]", "-")
                .replace("\u20b9", "Rs.").replaceAll("[^\\x20-\\x7e]", "?");
    }

    private static List<String> wrap(String text, int width) {
        List<String> lines = new ArrayList<>();
        lines.add("");
        for (String word : ascii(text).split(" ", -1)) {
            while (word.length() > width) {
                if (!lines.get(lines.size() - 1).isEmpty()) lines.add("");
                lines.set(lines.size() - 1, word.substring(0, width));
                word = word.substring(width);
                lines.add("");
            }
            String last = lines.get(lines.size() - 1);
            String next = last.isEmpty() ? word : last + " " + word;
            if (next.length() > width) lines.add(word);
            else lines.set(lines.size() - 1, next);
        }
        List<String> full = new ArrayList<>();
        for (String l : lines) if (!l.isEmpty()) full.add(l);
        return full;
    }

    private static void add(StringBuilder out, String text, int size, boolean mid, boolean bold) {
        out.append(mid ? "\u001ba\u0001" : " ");
        if (size != 0) out.append("\u001d!").append((char) size);
        if (bold) out.append("\u001bE\u0001");
        out.append(text);
        if (bold) out.append("\u001bE\u0000");
        if (size != 0) out.append("\u001d!\u0000");
        out.append('\n');
        if (mid) out.append("\u001ba\u0000");
    }

    private static void mid(StringBuilder out, String text, int size) {
        for (String l : wrap(text, 48)) add(out, l, size, true, false);
    }

    /** ESC/POS bytes without the cut command; Printer adds that. Expects display names in items. */
    static byte[] build(Ticket t) {
        StringBuilder out = new StringBuilder("\u001b@");
        SimpleDateFormat date = new SimpleDateFormat("dd-MM-yyyy h:mm a", Locale.US);
        date.setTimeZone(TimeZone.getTimeZone("Asia/Kolkata"));
        String rule = new String(new char[B]).replace('\0', '-');
        if (t.kShop) mid(out, t.shop, 1);
        if (t.extra) mid(out, "ADDITIONAL KOT", 1);
        if (t.kToken) mid(out, "Token: #" + t.no, 1);
        mid(out, t.table.equals("Delivery") ? "Delivery - Online" : t.table + " - Dine-in", 1);
        if (t.kNo) mid(out, "Date: " + date.format(new Date(t.time)).toUpperCase(Locale.US), 0);
        if (t.kName && !t.customer.isEmpty()) mid(out, "Customer: " + t.customer, 0);
        if (t.kPersons && !t.persons.isEmpty()) mid(out, "Persons: " + t.persons, 0);
        add(out, rule, 0, false, false);
        int qty = 0;
        for (Line i : t.items) {
            qty += i.q;
            for (String l : wrap(i.q + " X " + i.n, B)) add(out, l, 1, false, true);
        }
        if (!t.note.isEmpty()) for (String l : wrap("NOTE: " + t.note.toUpperCase(Locale.US), B)) add(out, l, 0, false, true);
        add(out, rule, 0, false, false);
        String padded = t.no;
        while (padded.length() < 4) padded = "0" + padded;
        if (t.kNo) mid(out, "Invoice Number: " + (t.invoice.isEmpty() ? "INV-" + t.ddmm + "-" + padded : t.invoice), 0);
        mid(out, "Total Items: " + t.items.size() + " | Total Qty: " + qty, 0);
        out.append("\n\n\n\n");
        return out.toString().getBytes(StandardCharsets.ISO_8859_1);
    }
}
