package com.personal.counternative;

import android.Manifest;
import android.app.Activity;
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

// checkPermissions() and requestPermissions() come from the Plugin base class.
@CapacitorPlugin(
    name = "CounterNative",
    permissions = {
        @Permission(alias = "calls", strings = { Manifest.permission.READ_PHONE_STATE, Manifest.permission.READ_CALL_LOG })
    }
)
public class CounterNativePlugin extends Plugin {
    private BroadcastReceiver receiver;
    private boolean ringing = false;
    private String number = "";
    private WebView printView;   // kept so it is not collected while Android is printing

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
