package com.growthora.sprintcalls;

import android.content.ContentResolver;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CallLog;

import org.json.JSONArray;
import org.json.JSONException;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

final class CallLogMatcher {
    private static final long EARLY_TOLERANCE_MS = 15_000L;
    private static final long LATE_TOLERANCE_MS = 5 * 60_000L;

    static final class Entry {
        final String id;
        final String number;
        final long date;
        final long durationSeconds;
        final String phoneAccountId;

        Entry(String id, String number, long date, long durationSeconds, String phoneAccountId) {
            this.id = id;
            this.number = number;
            this.date = date;
            this.durationSeconds = durationSeconds;
            this.phoneAccountId = phoneAccountId;
        }

    }

    private CallLogMatcher() { }

    static String normalizeIndianNumber(String value) {
        if (value == null) return "";
        String digits = value.replaceAll("[^0-9]", "");
        if (digits.startsWith("91") && digits.length() == 12) digits = digits.substring(2);
        if (digits.length() != 10 || digits.charAt(0) < '6' || digits.charAt(0) > '9') return "";
        return digits;
    }

    static List<Entry> readOutgoingCalls(ContentResolver resolver, long fromMillis) {
        Uri uri = CallLog.Calls.CONTENT_URI.buildUpon()
                .appendQueryParameter(CallLog.Calls.LIMIT_PARAM_KEY, "200")
                .build();
        String[] projection = {
                CallLog.Calls._ID,
                CallLog.Calls.NUMBER,
                CallLog.Calls.TYPE,
                CallLog.Calls.DATE,
                CallLog.Calls.DURATION,
                CallLog.Calls.PHONE_ACCOUNT_ID
        };
        List<Entry> results = new ArrayList<>();
        try (Cursor cursor = resolver.query(
                uri,
                projection,
                CallLog.Calls.DATE + ">=?",
                new String[]{String.valueOf(fromMillis)},
                CallLog.Calls.DATE + " DESC")) {
            if (cursor == null) return results;
            int idCol = cursor.getColumnIndexOrThrow(CallLog.Calls._ID);
            int numberCol = cursor.getColumnIndexOrThrow(CallLog.Calls.NUMBER);
            int typeCol = cursor.getColumnIndexOrThrow(CallLog.Calls.TYPE);
            int dateCol = cursor.getColumnIndexOrThrow(CallLog.Calls.DATE);
            int durationCol = cursor.getColumnIndexOrThrow(CallLog.Calls.DURATION);
            int accountCol = cursor.getColumnIndex(CallLog.Calls.PHONE_ACCOUNT_ID);
            while (cursor.moveToNext()) {
                if (cursor.getInt(typeCol) != CallLog.Calls.OUTGOING_TYPE) continue;
                results.add(new Entry(
                        cursor.getString(idCol),
                        cursor.getString(numberCol),
                        cursor.getLong(dateCol),
                        cursor.getLong(durationCol),
                        accountCol < 0 || cursor.isNull(accountCol) ? null : cursor.getString(accountCol)
                ));
            }
        }
        return results;
    }

    static Entry findMatch(
            List<Entry> entries,
            String expectedNumber,
            long initiatedAt,
            Set<String> baselineIds,
            Set<String> consumedIds
    ) {
        String expected = normalizeIndianNumber(expectedNumber);
        if (expected.isEmpty()) return null;
        List<Entry> matches = new ArrayList<>();
        for (Entry entry : entries) {
            if (baselineIds.contains(entry.id) || consumedIds.contains(entry.id)) continue;
            if (!expected.equals(normalizeIndianNumber(entry.number))) continue;
            if (entry.date < initiatedAt - EARLY_TOLERANCE_MS || entry.date > initiatedAt + LATE_TOLERANCE_MS) continue;
            matches.add(entry);
        }
        if (matches.isEmpty()) return null;
        Collections.sort(matches, Comparator.comparingLong(entry -> Math.abs(entry.date - initiatedAt)));
        if (matches.size() > 1 && Math.abs(matches.get(0).date - initiatedAt) == Math.abs(matches.get(1).date - initiatedAt)) return null;
        return matches.get(0);
    }

    static Set<String> jsonArrayToSet(String encoded) {
        Set<String> values = new HashSet<>();
        try {
            JSONArray array = new JSONArray(encoded);
            for (int i = 0; i < array.length(); i++) values.add(array.getString(i));
        } catch (JSONException ignored) {
            return values;
        }
        return values;
    }
}
