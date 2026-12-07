package com.growthora.sprintcalls;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final int READ_CALL_LOG_REQUEST = 1403;
    private static final String PREFS = "growthora_native_calls";
    private static final String DEVICE_ID_KEY = "device_id";
    private static final String PENDING_PREFIX = "pending:";
    private static final String MATCH_PREFIX = "match:";
    private static final String CONSUMED_KEY = "consumed_call_log_ids";

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Set<String> syncingSessions = new HashSet<>();
    private WebView webView;
    private SharedPreferences preferences;
    private JSONObject waitingToDial;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        preferences = getSharedPreferences(PREFS, MODE_PRIVATE);
        ensureDeviceId();
        webView = new WebView(this);
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setAllowFileAccess(false);
        webView.getSettings().setAllowContentAccess(false);
        webView.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("https".equals(uri.getScheme()) && "sprint-bay.vercel.app".equalsIgnoreCase(uri.getHost())) return false;
                if ("tel".equalsIgnoreCase(uri.getScheme())) {
                    openDialer(uri.toString());
                    return true;
                }
                if ("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme())) {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    return true;
                }
                return true;
            }
        });
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(
                    webView,
                    "GrowthoraAndroidCalls",
                    Collections.singleton("https://sprint-bay.vercel.app"),
                    (view, message, sourceOrigin, isMainFrame, replyProxy) -> {
                        if (!isMainFrame || !"https://sprint-bay.vercel.app".equals(sourceOrigin.toString())) return;
                        dispatchBridgeMessage(message.getData());
                    }
            );
        }
        setContentView(webView);
        webView.loadUrl(BuildConfig.CRM_URL);
    }

    @Override
    protected void onPause() {
        super.onPause();
        for (String key : pendingKeys()) {
            JSONObject session = readJson(key);
            if (session != null && session.optBoolean("dialerLaunched")) {
                session.remove("dialerLaunched");
                session.remove("syncAttempts");
                try { session.put("returnedFromDialer", true); } catch (JSONException ignored) { }
                writeJson(key, session);
            }
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        for (String key : pendingKeys()) {
            JSONObject session = readJson(key);
            if (session != null && session.optBoolean("returnedFromDialer")) {
                try { session.put("returnedFromDialer", false); } catch (JSONException ignored) { }
                writeJson(key, session);
                scheduleSync(session.optString("callSessionId"), 0, 0);
            }
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        worker.shutdownNow();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != READ_CALL_LOG_REQUEST || waitingToDial == null) return;
        boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
        JSONObject session = waitingToDial;
        waitingToDial = null;
        if (granted) captureBaselineAndLaunch(session);
        else launchDialer(session, "permission_denied");
    }

    private void beginCall(JSONObject session) {
        if (checkSelfPermission(Manifest.permission.READ_CALL_LOG) == PackageManager.PERMISSION_GRANTED) {
            captureBaselineAndLaunch(session);
            return;
        }
        new AlertDialog.Builder(this)
                .setTitle("Enable automatic call sync?")
                .setMessage("Growthora can read only the matching outgoing call-log entry to sync its actual date, duration, and available SIM. This is optional; if you decline, you can enter the result manually. Your company CRM account is required.")
                .setNegativeButton("Call without sync", (dialog, which) -> launchDialer(session, "permission_denied"))
                .setPositiveButton("Allow call-log access", (dialog, which) -> {
                    waitingToDial = session;
                    requestPermissions(new String[]{Manifest.permission.READ_CALL_LOG}, READ_CALL_LOG_REQUEST);
                })
                .show();
    }

    private void captureBaselineAndLaunch(JSONObject session) {
        worker.execute(() -> {
            try {
                String phone = session.optString("customerNumber");
                long initiatedAt = parseInstant(session.optString("callInitiatedAt"));
                List<CallLogMatcher.Entry> entries = CallLogMatcher.readOutgoingCalls(getContentResolver(), Math.max(0, initiatedAt - 24 * 60 * 60_000L));
                String expected = CallLogMatcher.normalizeIndianNumber(phone);
                JSONArray baseline = new JSONArray();
                for (CallLogMatcher.Entry entry : entries) {
                    if (expected.equals(CallLogMatcher.normalizeIndianNumber(entry.number))) baseline.put(entry.id);
                }
                session.put("baselineIds", baseline);
                session.put("dialerLaunched", true);
                session.put("permissionDenied", false);
                writeJson(pendingKey(session.optString("callSessionId")), session);
                mainHandler.post(() -> launchDialer(session, null));
            } catch (Exception error) {
                mainHandler.post(() -> launchDialer(session, "permission_denied"));
            }
        });
    }

    private void launchDialer(JSONObject session, String failure) {
        String number = session.optString("customerNumber");
        if (number.isEmpty()) {
            emitResult(eventFor(session, "unsupported", "The lead has no callable phone number."));
            return;
        }
        try {
            if (failure != null) {
                session.put("permissionDenied", true);
                session.put("permissionFailure", failure);
            }
            session.put("dialerLaunched", true);
            session.put("returnedFromDialer", false);
            writeJson(pendingKey(session.optString("callSessionId")), session);
            openDialer("tel:" + Uri.encode(number));
        } catch (Exception error) {
            emitResult(eventFor(session, "unsupported", "No phone dialer is available on this device."));
        }
    }

    private void openDialer(String telUri) {
        Intent intent = new Intent(Intent.ACTION_DIAL, Uri.parse(telUri));
        startActivity(intent);
    }

    private void scheduleSync(String sessionId, int attempt, long delayMs) {
        if (sessionId == null || sessionId.isEmpty()) return;
        mainHandler.postDelayed(() -> trySync(sessionId, attempt), delayMs);
    }

    private void trySync(String sessionId, int attempt) {
        synchronized (syncingSessions) {
            if (!syncingSessions.add(sessionId)) return;
        }
        worker.execute(() -> {
            try {
                JSONObject session = readJson(pendingKey(sessionId));
                if (session == null) return;
                if (checkSelfPermission(Manifest.permission.READ_CALL_LOG) != PackageManager.PERMISSION_GRANTED) {
                    JSONObject result = eventFor(session, "permission_denied", "Call-log access is unavailable. Enter the call result manually.");
                    emitResult(result);
                    return;
                }
                if (session.has("matchedCall")) {
                    emitResult(session.getJSONObject("matchedCall"));
                    return;
                }
                long initiatedAt = parseInstant(session.optString("callInitiatedAt"));
                List<CallLogMatcher.Entry> entries = CallLogMatcher.readOutgoingCalls(getContentResolver(), Math.max(0, initiatedAt - 15_000L));
                Set<String> baseline = CallLogMatcher.jsonArrayToSet(session.optJSONArray("baselineIds") == null ? "[]" : session.getJSONArray("baselineIds").toString());
                Set<String> consumed = CallLogMatcher.jsonArrayToSet(preferences.getString(CONSUMED_KEY, "[]"));
                CallLogMatcher.Entry match = CallLogMatcher.findMatch(entries, session.optString("customerNumber"), initiatedAt, baseline, consumed);
                if (match != null) {
                    String deviceId = preferences.getString(DEVICE_ID_KEY, "");
                    JSONObject result = eventFor(session, "matched", null);
                    result.put("nativeCallLogId", match.id);
                    result.put("nativeCallEntryKey", deviceId + ":" + match.id);
                    result.put("nativeDeviceId", deviceId);
                    result.put("phoneNumber", match.number);
                    result.put("nativeCallType", "OUTGOING");
                    result.put("callStartedAt", isoInstant(match.date));
                    result.put("durationSeconds", match.durationSeconds);
                    result.put("callStatus", match.durationSeconds > 0 ? "Connected" : "Unknown");
                    result.put("phoneAccountId", match.phoneAccountId == null ? JSONObject.NULL : match.phoneAccountId);
                    session.put("matchedCall", result);
                    session.remove("dialerLaunched");
                    writeJson(pendingKey(sessionId), session);
                    writeJson(MATCH_PREFIX + sessionId, result);
                    emitResult(result);
                    return;
                }
                if (attempt >= 4) {
                    JSONObject result = eventFor(session, "not_found", "No matching outgoing call has appeared yet.");
                    result.put("attempts", attempt + 1);
                    emitResult(result);
                    return;
                }
                int[] delays = {1500, 2500, 4000, 6000};
                scheduleSync(sessionId, attempt + 1, delays[Math.min(attempt, delays.length - 1)]);
            } catch (SecurityException denied) {
                JSONObject session = readJson(pendingKey(sessionId));
                if (session != null) emitResult(eventFor(session, "permission_denied", "Call-log permission was denied or revoked."));
            } catch (Exception error) {
                JSONObject session = readJson(pendingKey(sessionId));
                if (session != null) emitResult(eventFor(session, "unsupported", "Could not read the Android call log on this device."));
            } finally {
                synchronized (syncingSessions) { syncingSessions.remove(sessionId); }
            }
        });
    }

    private JSONObject eventFor(JSONObject session, String status, String message) {
        JSONObject result = new JSONObject();
        try {
            result.put("status", status);
            result.put("callSessionId", session.optString("callSessionId"));
            result.put("leadId", session.optString("leadId"));
            result.put("customerNumber", session.optString("customerNumber"));
            if (message != null) result.put("message", message);
        } catch (JSONException ignored) { }
        return result;
    }

    private void emitResult(JSONObject result) {
        if (result == null || webView == null) return;
        String detail = JSONObject.quote(result.toString());
        mainHandler.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('growthora-native-call-result',{detail:" + detail + "}));",
                        null
                );
            }
        });
    }

    private void completeSession(String sessionId, String entryKey) {
        if (sessionId == null || sessionId.isEmpty()) return;
        JSONObject pending = readJson(pendingKey(sessionId));
        if (pending == null) return;
        try {
            if (entryKey != null && !entryKey.isEmpty()) {
                JSONArray values = new JSONArray(preferences.getString(CONSUMED_KEY, "[]"));
                boolean exists = false;
                for (int i = 0; i < values.length(); i++) if (entryKey.equals(values.optString(i))) exists = true;
                if (!exists) values.put(entryKey);
                preferences.edit().putString(CONSUMED_KEY, values.toString()).apply();
            }
        } catch (JSONException ignored) { }
        preferences.edit().remove(pendingKey(sessionId)).remove(MATCH_PREFIX + sessionId).apply();
    }

    private void dispatchBridgeMessage(String raw) {
        try {
            JSONObject message = new JSONObject(raw);
            String action = message.optString("action");
            switch (action) {
                case "startCall": {
                    JSONObject session = message.getJSONObject("session");
                    if (session.optString("callSessionId").isEmpty()
                            || session.optString("customerNumber").isEmpty()
                            || session.optString("callInitiatedAt").isEmpty()) {
                        emitResult(eventFor(session, "unsupported", "The pending call session is missing required data."));
                        return;
                    }
                    session.put("baselineIds", new JSONArray());
                    writeJson(pendingKey(session.optString("callSessionId")), session);
                    mainHandler.post(() -> beginCall(session));
                    break;
                }
                case "syncPendingSessions": {
                    JSONArray sessions = message.optJSONArray("sessions");
                    importServerPending(sessions == null ? "[]" : sessions.toString());
                    break;
                }
                case "retrySync":
                    retrySession(message.optString("callSessionId"));
                    break;
                case "confirmCallSynced":
                    completeSession(message.optString("callSessionId"), message.optString("entryKey"));
                    break;
                case "completeManualSession":
                    completeSession(message.optString("callSessionId"), null);
                    break;
                default:
                    emitSimple("unsupported", "Unknown call-sync request.");
            }
        } catch (Exception error) {
            emitSimple("unsupported", "Could not process the native call-sync request.");
        }
    }

    private void importServerPending(String raw) {
        try {
            JSONArray sessions = new JSONArray(raw);
            for (int i = 0; i < sessions.length(); i++) {
                JSONObject session = sessions.getJSONObject(i);
                String id = session.optString("callSessionId");
                if (id.isEmpty() || !"pending_call".equals(session.optString("syncStatus"))) continue;
                String key = pendingKey(id);
                JSONObject existing = readJson(key);
                if (existing == null) {
                    session.put("baselineIds", new JSONArray());
                    session.put("returnedFromDialer", true);
                    writeJson(key, session);
                }
                scheduleSync(id, 0, 0);
            }
        } catch (JSONException error) {
            emitSimple("unsupported", "Could not restore pending call sessions.");
        }
    }

    private void retrySession(String sessionId) {
        JSONObject session = readJson(pendingKey(sessionId));
        if (session != null) {
            session.remove("matchedCall");
            writeJson(pendingKey(sessionId), session);
            scheduleSync(sessionId, 0, 0);
        }
    }

    private void emitSimple(String status, String message) {
        JSONObject result = new JSONObject();
        try { result.put("status", status); result.put("message", message); }
        catch (JSONException ignored) { }
        emitResult(result);
    }

    private long parseInstant(String value) {
        try { return java.time.Instant.parse(value).toEpochMilli(); }
        catch (Exception ignored) { return 0L; }
    }

    private String isoInstant(long millis) {
        return java.time.Instant.ofEpochMilli(millis).toString();
    }

    private void ensureDeviceId() {
        if (preferences.getString(DEVICE_ID_KEY, null) == null) {
            preferences.edit().putString(DEVICE_ID_KEY, UUID.randomUUID().toString()).apply();
        }
    }

    private String pendingKey(String sessionId) { return PENDING_PREFIX + sessionId; }

    private List<String> pendingKeys() {
        List<String> keys = new ArrayList<>();
        for (String key : preferences.getAll().keySet()) if (key.startsWith(PENDING_PREFIX)) keys.add(key);
        return keys;
    }

    private JSONObject readJson(String key) {
        String encoded = preferences.getString(key, null);
        if (encoded == null) return null;
        try { return new JSONObject(encoded); }
        catch (JSONException ignored) { return null; }
    }

    private void writeJson(String key, JSONObject value) {
        preferences.edit().putString(key, value.toString()).apply();
    }

}
