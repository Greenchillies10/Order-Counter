package com.personal.counternative;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.KeyguardManager;
import android.content.ComponentName;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.firebase.messaging.FirebaseMessaging;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.CallLog;
import android.provider.Settings;
import android.telephony.TelephonyManager;
import android.text.TextUtils;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

// checkPermissions() and requestPermissions() come from the Plugin base class.
@CapacitorPlugin(
    name = "CounterNative",
    permissions = {
        @Permission(alias = "calls", strings = { Manifest.permission.READ_PHONE_STATE, Manifest.permission.READ_CALL_LOG }),
        @Permission(alias = "bluetooth", strings = { Manifest.permission.BLUETOOTH_CONNECT }),
        @Permission(alias = "notifications", strings = { "android.permission.POST_NOTIFICATIONS" })
    }
)
public class CounterNativePlugin extends Plugin {
    private BroadcastReceiver receiver;
    private boolean ringing = false;
    private String number = "";
    private WebView printView;   // kept so it is not collected while Android is printing
    private boolean askedToNotify = false;
    private volatile JSObject pendingTarget;   // order of the last tapped notification

    @Override
    public void load() {
        takeTarget(getActivity().getIntent());   // app was closed
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        JSObject data = takeTarget(intent);      // app was open or minimised
        if (data != null) notifyListeners("notificationTapped", data);
    }

    private JSObject takeTarget(Intent intent) {
        // Reopening from Recents repeats the old intent, so it is ignored.
        if (intent == null || !intent.hasExtra("orderId")
                || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return null;
        JSObject data = new JSObject();
        for (String name : new String[] { "orderId", "orderType", "tableNumber", "seat" }) {
            String value = intent.getStringExtra(name);
            data.put(name, value == null ? "" : value);
            intent.removeExtra(name);
        }
        pendingTarget = data;
        return data;
    }

    @PluginMethod
    public void consumePendingNotificationTarget(PluginCall call) {
        JSObject data = pendingTarget;
        pendingTarget = null;
        call.resolve(data == null ? new JSObject() : data);
    }

    @Override
    protected void handleOnResume() {
        OrderStore.appVisible = true;
    }

    @Override
    protected void handleOnStop() {
        OrderStore.appVisible = false;
    }

    // ---- closed-app orders (see OrderPushService)

    @PluginMethod
    public void syncBackgroundConfig(PluginCall call) {
        Context context = getContext();
        if (call.getData().optBoolean("signedOut")) {
            OrderStore.prefs(context).edit().remove("idToken").remove("refreshToken")
                    .remove("config").remove("jobs").remove("pending").commit();
            call.resolve();
            return;
        }
        try {
            JSONObject config = new JSONObject(call.getData().toString());
            // The push service signs in with the refresh token to use the shared counter and order list.
            String refresh = config.optString("refreshToken");
            config.remove("idToken");
            config.remove("refreshToken");
            OrderStore.prefs(context).edit().remove("idToken").putString("refreshToken", refresh).commit();
            OrderStore.saveConfig(context, config);
        } catch (JSONException e) {
            call.reject("Bad settings", e);
            return;
        }
        if (Build.VERSION.SDK_INT >= 33 && !askedToNotify && getPermissionState("notifications") != PermissionState.GRANTED) {
            askedToNotify = true;
            requestPermissionForAlias("notifications", call, "notificationResult");
            return;
        }
        call.resolve();
    }

    @PermissionCallback
    private void notificationResult(PluginCall call) {
        call.resolve();
    }

    @PluginMethod
    public void getPushToken(PluginCall call) {
        FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
            if (task.isSuccessful()) call.resolve(new JSObject().put("token", task.getResult()));
            else call.reject("No push token", task.getException());
        });
    }

    /** Called before the app saves an order. printKot is false if a push already printed it. */
    @PluginMethod
    public void claimOrder(PluginCall call) {
        boolean print = OrderStore.claimForApp(getContext(), call.getString("key", ""));
        call.resolve(new JSObject().put("printKot", print).put("allocated", OrderStore.get(getContext(), "allocated")));
    }

    /** Bill numbers issued for pushes that the app does not have yet. */
    @PluginMethod
    public void backgroundState(PluginCall call) {
        call.resolve(new JSObject().put("allocated", OrderStore.get(getContext(), "allocated")));
    }

    // ---- UPI payments (see PaymentVerifierService)

    /** Fingerprint, face or device PIN. Answers method "pin" when the phone has no screen lock. */
    @PluginMethod
    public void authenticateOwner(PluginCall call) {
        KeyguardManager guard = (KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE);
        if (guard == null || !guard.isDeviceSecure()) {
            call.resolve(new JSObject().put("method", "pin"));
            return;
        }
        // Android 9 and 10 do not accept the strong class together with the device PIN.
        int strength = Build.VERSION.SDK_INT == 28 || Build.VERSION.SDK_INT == 29
                ? BiometricManager.Authenticators.BIOMETRIC_WEAK : BiometricManager.Authenticators.BIOMETRIC_STRONG;
        getActivity().runOnUiThread(() -> {
            try {
                FragmentActivity activity = (FragmentActivity) getActivity();
                BiometricPrompt prompt = new BiometricPrompt(activity, ContextCompat.getMainExecutor(activity),
                        new BiometricPrompt.AuthenticationCallback() {
                            @Override
                            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                                call.resolve(new JSObject().put("method", "device"));
                            }

                            @Override
                            public void onAuthenticationError(int code, CharSequence message) {
                                call.reject(message.toString());
                            }
                        });
                prompt.authenticate(new BiometricPrompt.PromptInfo.Builder()
                        .setTitle("Change UPI ID")
                        .setSubtitle("Confirm that you are the owner")
                        .setAllowedAuthenticators(strength | BiometricManager.Authenticators.DEVICE_CREDENTIAL)
                        .build());
            } catch (Exception e) {
                call.reject("Could not check the screen lock", e);
            }
        });
    }

    @PluginMethod
    public void setUpiVerify(PluginCall call) {
        PaymentStore.enable(getContext(), call.getBoolean("enabled", false));
        call.resolve();
    }

    @PluginMethod
    public void upiStatus(PluginCall call) {
        String allowed = Settings.Secure.getString(getContext().getContentResolver(), "enabled_notification_listeners");
        ComponentName mine = new ComponentName(getContext(), PaymentVerifierService.class);
        boolean access = false;
        if (allowed != null) for (String name : allowed.split(":")) {
            if (mine.equals(ComponentName.unflattenFromString(name))) access = true;
        }
        call.resolve(new JSObject().put("access", access));
    }

    @PluginMethod
    public void openNotificationAccess(PluginCall call) {
        try {
            getContext().startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("Open Android settings and search Notification access", e);
        }
    }

    @PluginMethod
    public void upiPayments(PluginCall call) {
        call.resolve(new JSObject().put("payments", PaymentStore.list(getContext())));
    }

    // ---- calls

    private boolean allowed() {
        return getPermissionState("calls") == PermissionState.GRANTED;
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (!allowed()) {
            call.reject("Permission not granted");
            return;
        }
        if (receiver == null) {
            receiver = new BroadcastReceiver() {
                @Override
                @SuppressWarnings("deprecation")
                public void onReceive(Context context, Intent intent) {
                    String state = intent.getStringExtra(TelephonyManager.EXTRA_STATE);
                    String incoming = intent.getStringExtra(TelephonyManager.EXTRA_INCOMING_NUMBER);
                    if (TelephonyManager.EXTRA_STATE_RINGING.equals(state)) {
                        ringing = true;
                        // Android sends this twice; only one copy carries the number.
                        if (incoming != null && !incoming.equals(number)) {
                            number = incoming;
                            emit("ringing");
                        }
                    } else if (TelephonyManager.EXTRA_STATE_IDLE.equals(state) && ringing) {
                        emit("ended");
                        ringing = false;
                        number = "";
                    }
                }
            };
            IntentFilter filter = new IntentFilter(TelephonyManager.ACTION_PHONE_STATE_CHANGED);
            if (Build.VERSION.SDK_INT >= 33) {
                getContext().registerReceiver(receiver, filter, Context.RECEIVER_EXPORTED);
            } else {
                getContext().registerReceiver(receiver, filter);
            }
        }
        call.resolve();
    }

    private void emit(String state) {
        JSObject data = new JSObject();
        data.put("state", state);
        data.put("number", number);
        notifyListeners("call", data, true);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        unregister();
        call.resolve();
    }

    private void unregister() {
        if (receiver != null) {
            getContext().unregisterReceiver(receiver);
            receiver = null;
        }
        ringing = false;
        number = "";
    }

    @Override
    protected void handleOnDestroy() {
        OrderStore.appVisible = false;
        unregister();
    }

    @PluginMethod
    public void latestCall(PluginCall call) {
        if (!allowed()) {
            call.reject("Permission not granted");
            return;
        }
        String[] columns = { CallLog.Calls.NUMBER };
        try (Cursor c = getContext().getContentResolver()
                .query(CallLog.Calls.CONTENT_URI, columns, null, null, CallLog.Calls.DATE + " DESC")) {
            JSObject data = new JSObject();
            data.put("number", c != null && c.moveToFirst() ? c.getString(0) : "");
            call.resolve(data);
        } catch (Exception e) {
            call.reject("Could not read the call log", e);
        }
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", getContext().getPackageName(), null));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    // Android's WebView cannot download files, so the backup is saved through the system file picker.
    @PluginMethod
    public void saveFile(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, call.getString("name", "order-counter-backup.json"));
        startActivityForResult(call, intent, "saved");
    }

    @ActivityCallback
    private void saved(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.reject("cancelled");
            return;
        }
        try (OutputStream out = getContext().getContentResolver().openOutputStream(data.getData(), "wt")) {
            out.write(call.getString("data", "").getBytes(StandardCharsets.UTF_8));
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not write the file", e);
        }
    }

    @PluginMethod
    public void rawbt(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("rawbt:base64," + call.getString("data", "")));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("RawBT is not installed", e);
        }
    }

    // Built-in ESC/POS printing over classic Bluetooth (SPP). See Printer.java.
    private final ExecutorService printing = Executors.newSingleThreadExecutor();

    // Android 12+ asks the user before the app may use paired devices.
    private boolean asksFirst(PluginCall call) {
        if (Build.VERSION.SDK_INT < 31 || getPermissionState("bluetooth") == PermissionState.GRANTED) return false;
        requestPermissionForAlias("bluetooth", call, "bluetoothResult");
        return true;
    }

    @PermissionCallback
    private void bluetoothResult(PluginCall call) {
        if (getPermissionState("bluetooth") != PermissionState.GRANTED) call.reject("Allow Nearby devices permission for Order Counter");
        else if ("printers".equals(call.getMethodName())) printers(call);
        else printDirect(call);
    }

    private BluetoothAdapter adapter() {
        BluetoothManager manager = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return manager == null ? null : manager.getAdapter();
    }

    @PluginMethod
    @SuppressLint("MissingPermission")
    public void printers(PluginCall call) {
        if (asksFirst(call)) return;
        BluetoothAdapter bt = adapter();
        if (bt == null || !bt.isEnabled()) { call.reject("Turn Bluetooth on"); return; }
        JSArray list = new JSArray();
        for (BluetoothDevice d : bt.getBondedDevices()) {
            list.put(new JSObject().put("name", d.getName()).put("address", d.getAddress()));
        }
        call.resolve(new JSObject().put("devices", list));
    }

    // Opens and closes the printer socket. Nothing is printed.
    @PluginMethod
    public void ping(PluginCall call) {
        if (asksFirst(call)) return;
        BluetoothAdapter bt = adapter();
        if (bt == null || !bt.isEnabled()) { call.reject("Turn Bluetooth on"); return; }
        printing.execute(() -> {
            try {
                Printer.ping(bt, call.getString("address", ""));
                call.resolve();
            } catch (Exception e) {
                call.reject("Printer not reached", e);
            }
        });
    }

    @PluginMethod
    public void printDirect(PluginCall call) {
        if (asksFirst(call)) return;
        BluetoothAdapter bt = adapter();
        if (bt == null || !bt.isEnabled()) { call.reject("Turn Bluetooth on"); return; }
        printing.execute(() -> {
            try {
                Printer.print(bt, call.getString("address", ""), Base64.decode(call.getString("data", ""), Base64.DEFAULT));
                call.resolve();
            } catch (Exception e) {
                call.reject("Printer not reached. Check that it is on and nearby", e);
            }
        });
    }

    @PluginMethod
    public void bluetoothSettings(PluginCall call) {
        getContext().startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        call.resolve();
    }

    // window.print() does nothing in an Android WebView, so use the system print service.
    @PluginMethod
    public void printText(PluginCall call) {
        String name = call.getString("name", "Receipt");
        String html = "<pre style=\"font:11px monospace\">" + TextUtils.htmlEncode(call.getString("text", "")) + "</pre>";
        getActivity().runOnUiThread(() -> {
            printView = new WebView(getActivity());
            printView.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView view, String url) {
                    PrintManager manager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                    manager.print(name, view.createPrintDocumentAdapter(name), new PrintAttributes.Builder().build());
                    call.resolve();
                }
            });
            printView.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
        });
    }
}
