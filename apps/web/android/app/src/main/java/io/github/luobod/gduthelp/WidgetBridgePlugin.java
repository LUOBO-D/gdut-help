package io.github.luobod.gduthelp;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.CookieManager;
import android.widget.RemoteViews;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;

/**
 * 原生桌面小组件与 WebView Cookie 落盘桥接插件：
 * 1. flushCookies：强制把 WebView CookieManager 内存中的广工登录态持久化写入磁盘；
 * 2. syncSnapshot / clearSnapshot：同步或清空仅含展示摘要的小组件快照及私有背景图；
 * 3. setBackgroundImage / clearBackgroundImage：安全写入与清除裁剪后的自定义卡片底图；
 * 4. getWidgetStatus / requestPinWidget / openAppSettings：查询桌面已固定数量、发起系统添加与一键直达应用权限页。
 */
@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {
    private static final int MAX_PAYLOAD_CHARS = 65536;
    private static final int MAX_BG_BYTES = 400 * 1024;

    @PluginMethod
    public void flushCookies(PluginCall call) {
        try {
            CookieManager cm = CookieManager.getInstance();
            if (cm != null) cm.flush();
        } catch (Exception ignored) {
            // 忽略未初始化场景
        }
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void syncSnapshot(PluginCall call) {
        String payload = call.getString("payload");
        if (payload == null || payload.isEmpty() || payload.length() > MAX_PAYLOAD_CHARS) {
            call.reject("Invalid widget payload");
            return;
        }
        SharedPreferences prefs = getContext().getSharedPreferences(WidgetUpdater.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(WidgetUpdater.KEY_SNAPSHOT, payload).apply();
        WidgetUpdater.updateAll(getContext());

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void clearSnapshot(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(WidgetUpdater.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().remove(WidgetUpdater.KEY_SNAPSHOT).apply();
        deleteBgFile();
        WidgetUpdater.cancelScheduledRefresh(getContext());
        WidgetUpdater.updateAll(getContext());

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void setBackgroundImage(PluginCall call) {
        String base64 = call.getString("base64");
        if (base64 == null || base64.isEmpty()) {
            call.reject("Missing image data");
            return;
        }
        int commaIdx = base64.indexOf(',');
        if (commaIdx >= 0) {
            base64 = base64.substring(commaIdx + 1);
        }

        byte[] raw;
        try {
            raw = Base64.decode(base64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Invalid base64 image");
            return;
        }

        if (raw.length == 0 || raw.length > MAX_BG_BYTES) {
            call.reject("Image exceeds size limit");
            return;
        }

        Bitmap decoded = BitmapFactory.decodeByteArray(raw, 0, raw.length);
        if (decoded == null) {
            call.reject("Unsupported image format");
            return;
        }

        File outFile = new File(getContext().getFilesDir(), WidgetUpdater.BG_IMAGE_FILE);
        try (FileOutputStream fos = new FileOutputStream(outFile)) {
            decoded.compress(Bitmap.CompressFormat.JPEG, 86, fos);
            fos.flush();
        } catch (Exception e) {
            decoded.recycle();
            call.reject("Failed to save background image");
            return;
        }
        decoded.recycle();

        WidgetUpdater.updateAll(getContext());
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void clearBackgroundImage(PluginCall call) {
        deleteBgFile();
        WidgetUpdater.updateAll(getContext());
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void getWidgetStatus(PluginCall call) {
        AppWidgetManager manager = AppWidgetManager.getInstance(getContext());
        int stripCount = countWidgets(manager, StripWidgetProvider.class);
        int nextClassCount = countWidgets(manager, NextClassWidgetProvider.class);
        int dashboardCount = countWidgets(manager, DashboardWidgetProvider.class);
        boolean hasBackgroundImage = new File(getContext().getFilesDir(), WidgetUpdater.BG_IMAGE_FILE).exists();

        JSObject ret = new JSObject();
        ret.put("pinnedCount", stripCount + nextClassCount + dashboardCount);
        ret.put("stripCount", stripCount);
        ret.put("nextClassCount", nextClassCount);
        ret.put("dashboardCount", dashboardCount);
        ret.put("hasBackgroundImage", hasBackgroundImage);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPinWidget(PluginCall call) {
        final String type = call.getString("type", "next_class");
        Activity activity = getActivity();
        if (activity == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            JSObject ret = new JSObject();
            ret.put("supported", false);
            ret.put("requested", false);
            call.resolve(ret);
            return;
        }

        activity.runOnUiThread(() -> {
            boolean supported = false;
            boolean requested = false;
            AppWidgetManager manager = AppWidgetManager.getInstance(getContext());
            if (manager != null && manager.isRequestPinAppWidgetSupported()) {
                supported = true;
                Class<?> targetClass = "strip".equals(type)
                        ? StripWidgetProvider.class
                        : ("dashboard".equals(type) ? DashboardWidgetProvider.class : NextClassWidgetProvider.class);
                ComponentName provider = new ComponentName(getContext(), targetClass);
                Bundle extras = new Bundle();
                try {
                    RemoteViews preview = WidgetUpdater.buildPreviewRemoteViews(getContext(), type);
                    extras.putParcelable(AppWidgetManager.EXTRA_APPWIDGET_PREVIEW, preview);
                } catch (Exception ignored) {
                    // 预览构建失败时降级为空 extras
                }
                try {
                    requested = manager.requestPinAppWidget(provider, extras, null);
                } catch (Exception ignored) {
                    requested = false;
                }
            }

            JSObject ret = new JSObject();
            ret.put("supported", supported);
            ret.put("requested", requested);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Intent intent = new Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", getContext().getPackageName(), null)
        );
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
        } catch (Exception ignored) {
            // 忽略异常
        }
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    private void deleteBgFile() {
        File bgFile = new File(getContext().getFilesDir(), WidgetUpdater.BG_IMAGE_FILE);
        if (bgFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            bgFile.delete();
        }
    }

    private int countWidgets(AppWidgetManager manager, Class<?> providerClass) {
        if (manager == null) return 0;
        int[] ids = manager.getAppWidgetIds(new ComponentName(getContext(), providerClass));
        return ids != null ? ids.length : 0;
    }
}
