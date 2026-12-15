package io.github.luobod.gduthelp;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Rect;
import android.graphics.RectF;
import android.os.Bundle;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import java.io.File;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 原生响应式桌面小组件渲染引擎：
 * 1. 根据桌面实际拖拽尺寸（4×1 / 2×2 / 4×2 / 4×3+）自动切换最合适的信息密度排版；
 * 2. 支持自定义卡片底图、底图透明度、卡片底色透明度、4 套主题、6 种强调色及 3 档字号；
 * 3. 完全脱离 WebView 离线运行并按上下课时间点自动刷新，登出/吊销时立即清理快照与私有底图。
 */
public final class WidgetUpdater {
    public static final String PREFS_NAME = "youhelp_widget_v1";
    public static final String KEY_SNAPSHOT = "snapshot_json";
    public static final String BG_IMAGE_FILE = "widget_bg.jpg";
    public static final String ACTION_REFRESH = "io.github.luobod.gduthelp.ACTION_WIDGET_REFRESH";

    private static final int MODE_STRIP = 0;
    private static final int MODE_NEXT_CLASS = 1;
    private static final int MODE_DASHBOARD = 2;
    private static final int MODE_LARGE = 3;

    private static final int ALARM_REQUEST_CODE = 8201;

    private WidgetUpdater() {}

    private static final class SessionItem {
        final String courseName;
        final String location;
        final String timeRange;
        final long startMs;
        final long endMs;
        final boolean isTomorrow;

        SessionItem(String courseName, String location, String timeRange, long startMs, long endMs, boolean isTomorrow) {
            this.courseName = courseName;
            this.location = location;
            this.timeRange = timeRange;
            this.startMs = startMs;
            this.endMs = endMs;
            this.isTomorrow = isTomorrow;
        }
    }

    private static final class StyleSpec {
        final String theme;
        final String accent;
        final float fontDelta;
        final int bgOpacity;
        final int imageOpacity;
        final boolean isLight;
        final int primaryText;
        final int secondaryText;
        final int listText;
        final int accentText;
        final int examText;

        StyleSpec(JSONObject prefsObj) {
            this.theme = prefsObj != null ? prefsObj.optString("theme", "dark") : "dark";
            this.accent = prefsObj != null ? prefsObj.optString("accent", "sky") : "sky";
            String fontSize = prefsObj != null ? prefsObj.optString("fontSize", "normal") : "normal";
            this.fontDelta = "compact".equals(fontSize) ? -1.5f : ("large".equals(fontSize) ? 2.0f : 0f);
            int defaultBg = "transparent".equals(this.theme) ? 22 : 92;
            this.bgOpacity = clamp(prefsObj != null ? prefsObj.optInt("bgOpacity", defaultBg) : defaultBg, 0, 100);
            this.imageOpacity = clamp(prefsObj != null ? prefsObj.optInt("imageOpacity", 65) : 65, 0, 100);

            this.isLight = "light".equals(this.theme);
            this.primaryText = Color.parseColor(this.isLight ? "#0F172A" : "#F8FAFC");
            this.secondaryText = Color.parseColor(this.isLight ? "#475569" : "#94A3B8");
            this.listText = Color.parseColor(this.isLight ? "#1E293B" : "#E2E8F0");
            this.examText = Color.parseColor(this.isLight ? "#B45309" : "#FBBF24");
            this.accentText = resolveAccentColor(this.accent, this.isLight);
        }
    }

    public static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;

        JSONObject root = readSnapshot(context);
        PendingIntent launchIntent = buildLaunchPendingIntent(context);
        long nowMs = System.currentTimeMillis();

        int[] stripIds = manager.getAppWidgetIds(new ComponentName(context, StripWidgetProvider.class));
        int[] nextIds = manager.getAppWidgetIds(new ComponentName(context, NextClassWidgetProvider.class));
        int[] dashIds = manager.getAppWidgetIds(new ComponentName(context, DashboardWidgetProvider.class));

        long nextWakeMs = 0L;
        if (root != null) {
            List<SessionItem> upcoming = parseUpcomingSessions(root.optJSONArray("sessions"), nowMs);
            if (!upcoming.isEmpty()) {
                SessionItem primary = upcoming.get(0);
                long boundary = primary.startMs <= nowMs ? primary.endMs : primary.startMs;
                if (boundary > nowMs) {
                    long intervalCap = nowMs + 15 * 60_000L;
                    nextWakeMs = (boundary - nowMs <= 2 * 3600_000L) ? Math.min(boundary, intervalCap) : boundary;
                }
            }
        }

        renderProviderIds(context, manager, stripIds, MODE_STRIP, root, nowMs, launchIntent);
        renderProviderIds(context, manager, nextIds, MODE_NEXT_CLASS, root, nowMs, launchIntent);
        renderProviderIds(context, manager, dashIds, MODE_DASHBOARD, root, nowMs, launchIntent);
        scheduleNextRefresh(context, nextWakeMs);
    }

    public static RemoteViews buildPreviewRemoteViews(Context context, String type) {
        int mode = "strip".equals(type) ? MODE_STRIP : ("dashboard".equals(type) ? MODE_DASHBOARD : MODE_NEXT_CLASS);
        JSONObject root = readSnapshot(context);
        return buildRemoteViewsForMode(context, mode, root, System.currentTimeMillis(), buildLaunchPendingIntent(context));
    }

    public static void cancelScheduledRefresh(Context context) {
        try {
            AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (alarmManager == null) return;
            PendingIntent pi = buildRefreshPendingIntent(context);
            alarmManager.cancel(pi);
        } catch (Exception ignored) {
            // 忽略部分系统限制
        }
    }

    private static JSONObject readSnapshot(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_SNAPSHOT, null);
        if (TextUtils.isEmpty(raw)) return null;
        try {
            return new JSONObject(raw);
        } catch (Exception ignored) {
            return null;
        }
    }

    private static void renderProviderIds(
            Context context,
            AppWidgetManager manager,
            int[] ids,
            int defaultMode,
            JSONObject root,
            long nowMs,
            PendingIntent launchIntent
    ) {
        if (ids == null) return;
        for (int id : ids) {
            int mode = resolveResponsiveMode(manager, id, defaultMode);
            RemoteViews rv = buildRemoteViewsForMode(context, mode, root, nowMs, launchIntent);
            manager.updateAppWidget(id, rv);
        }
    }

    private static int resolveResponsiveMode(AppWidgetManager manager, int widgetId, int defaultMode) {
        Bundle opts = manager.getAppWidgetOptions(widgetId);
        if (opts == null) return defaultMode;
        int minW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
        int minH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0);
        if (minW <= 0 || minH <= 0) return defaultMode;
        if (minH < 85 && minW >= 180) return MODE_STRIP;
        if (minW < 185) return MODE_NEXT_CLASS;
        if (minH >= 200) return MODE_LARGE;
        return MODE_DASHBOARD;
    }

    private static RemoteViews buildRemoteViewsForMode(
            Context context,
            int mode,
            JSONObject root,
            long nowMs,
            PendingIntent launchIntent
    ) {
        JSONObject prefsObj = root != null ? root.optJSONObject("prefs") : null;
        StyleSpec style = new StyleSpec(prefsObj);
        int layoutId = layoutForMode(mode);
        RemoteViews rv = new RemoteViews(context.getPackageName(), layoutId);

        Bitmap bgBmp = buildBackgroundBitmap(context, mode, style, root != null);
        if (bgBmp != null) {
            rv.setImageViewBitmap(R.id.iv_bg, bgBmp);
        } else {
            rv.setImageViewResource(R.id.iv_bg, style.isLight ? R.drawable.widget_bg_light : R.drawable.widget_bg_dark);
        }

        if (root == null) {
            applyEmptyState(context, rv, mode, style);
            rv.setOnClickPendingIntent(R.id.widget_root, launchIntent);
            return rv;
        }

        boolean showNextClass = prefsObj == null || prefsObj.optBoolean("showNextClass", true);
        boolean showUpcomingList = prefsObj == null || prefsObj.optBoolean("showUpcomingList", true);
        boolean showWeather = prefsObj == null || prefsObj.optBoolean("showWeather", true);
        boolean showExam = prefsObj == null || prefsObj.optBoolean("showExam", true);
        boolean showTodo = prefsObj == null || prefsObj.optBoolean("showTodo", true);
        boolean showVacation = prefsObj != null && prefsObj.optBoolean("showVacation", false);
        boolean showCustomNote = prefsObj != null && prefsObj.optBoolean("showCustomNote", false);

        String weekLabel = root.optString("weekLabel", "YouHelp 今日课表");
        String weatherText = showWeather ? root.optString("weatherText", "") : "";
        String examText = showExam ? root.optString("examText", "") : "";
        String todoText = showTodo ? root.optString("todoText", "") : "";
        String vacationText = showVacation ? root.optString("vacationText", "") : "";
        String customNote = showCustomNote ? root.optString("customNote", "") : "";

        String extraLine = joinNonEmpty(vacationText, customNote, " · ");

        List<SessionItem> upcoming = parseUpcomingSessions(root.optJSONArray("sessions"), nowMs);
        SessionItem primary = upcoming.isEmpty() ? null : upcoming.get(0);

        String statusText;
        String courseText;
        String locationText;
        String timeText;
        if (primary != null) {
            statusText = formatStatus(primary, nowMs);
            courseText = primary.courseName;
            locationText = TextUtils.isEmpty(primary.location) ? "未填教室" : primary.location;
            timeText = (primary.isTomorrow ? "明日 " : "") + primary.timeRange;
        } else {
            statusText = "今明无课";
            courseText = "今明暂无排课";
            locationText = mode == MODE_STRIP ? "" : "可开启自定义便签/考试";
            timeText = mode == MODE_STRIP ? "" : weekLabel;
        }

        if (mode == MODE_STRIP) {
            applyStrip(rv, style, statusText, courseText, locationText, timeText, weatherText);
        } else if (mode == MODE_NEXT_CLASS) {
            applyNextClass(rv, style, statusText, courseText, locationText, timeText, weatherText, extraLine);
        } else {
            int maxUpcoming = (mode == MODE_LARGE) ? 4 : 2;
            applyBoard(
                    rv,
                    mode,
                    style,
                    weekLabel,
                    weatherText,
                    showNextClass,
                    showUpcomingList,
                    statusText,
                    courseText,
                    locationText,
                    timeText,
                    upcoming,
                    maxUpcoming,
                    examText,
                    todoText,
                    extraLine
            );
        }

        rv.setOnClickPendingIntent(R.id.widget_root, launchIntent);
        return rv;
    }

    private static int layoutForMode(int mode) {
        if (mode == MODE_STRIP) return R.layout.widget_strip;
        if (mode == MODE_NEXT_CLASS) return R.layout.widget_next_class;
        if (mode == MODE_LARGE) return R.layout.widget_large;
        return R.layout.widget_dashboard;
    }

    private static void applyEmptyState(Context context, RemoteViews rv, int mode, StyleSpec style) {
        String hint = context.getString(R.string.widget_empty_hint);
        rv.setTextColor(R.id.tv_status, style.accentText);
        rv.setTextColor(R.id.tv_course, style.primaryText);
        if (mode == MODE_STRIP) {
            rv.setTextViewText(R.id.tv_status, "YouHelp");
            rv.setTextViewText(R.id.tv_course, hint);
            rv.setViewVisibility(R.id.tv_location, View.GONE);
            rv.setViewVisibility(R.id.tv_time, View.GONE);
            rv.setViewVisibility(R.id.tv_weather, View.GONE);
        } else if (mode == MODE_NEXT_CLASS) {
            rv.setTextViewText(R.id.tv_status, "YouHelp");
            rv.setTextViewText(R.id.tv_course, hint);
            rv.setViewVisibility(R.id.tv_location, View.GONE);
            rv.setViewVisibility(R.id.tv_time, View.GONE);
            rv.setViewVisibility(R.id.tv_weather, View.GONE);
            rv.setViewVisibility(R.id.tv_extra, View.GONE);
        } else {
            rv.setTextViewText(R.id.tv_header, "YouHelp 校园看板");
            rv.setTextColor(R.id.tv_header, style.secondaryText);
            rv.setViewVisibility(R.id.tv_weather, View.GONE);
            rv.setViewVisibility(R.id.row_content, View.GONE);
            rv.setViewVisibility(R.id.tv_empty, View.VISIBLE);
            rv.setTextColor(R.id.tv_empty, style.listText);
            rv.setTextViewText(R.id.tv_empty, hint);
        }
    }

    private static void applyStrip(
            RemoteViews rv,
            StyleSpec style,
            String statusText,
            String courseText,
            String locationText,
            String timeText,
            String weatherText
    ) {
        setTextAndStyle(rv, R.id.tv_status, statusText, style.accentText, 10f + style.fontDelta);
        setTextAndStyle(rv, R.id.tv_course, courseText, style.primaryText, 13f + style.fontDelta);

        if (!TextUtils.isEmpty(locationText)) {
            rv.setViewVisibility(R.id.tv_location, View.VISIBLE);
            setTextAndStyle(rv, R.id.tv_location, locationText, style.accentText, 13f + style.fontDelta);
        } else {
            rv.setViewVisibility(R.id.tv_location, View.GONE);
        }

        if (!TextUtils.isEmpty(timeText)) {
            rv.setViewVisibility(R.id.tv_time, View.VISIBLE);
            setTextAndStyle(rv, R.id.tv_time, timeText, style.secondaryText, 11f + style.fontDelta);
        } else {
            rv.setViewVisibility(R.id.tv_time, View.GONE);
        }

        if (!TextUtils.isEmpty(weatherText)) {
            rv.setViewVisibility(R.id.tv_weather, View.VISIBLE);
            setTextAndStyle(rv, R.id.tv_weather, weatherText, style.listText, 11f + style.fontDelta);
        } else {
            rv.setViewVisibility(R.id.tv_weather, View.GONE);
        }
    }

    private static void applyNextClass(
            RemoteViews rv,
            StyleSpec style,
            String statusText,
            String courseText,
            String locationText,
            String timeText,
            String weatherText,
            String extraLine
    ) {
        setTextAndStyle(rv, R.id.tv_status, statusText, style.accentText, 11f + style.fontDelta);
        setTextAndStyle(rv, R.id.tv_course, courseText, style.primaryText, 15f + style.fontDelta);
        rv.setViewVisibility(R.id.tv_location, View.VISIBLE);
        setTextAndStyle(rv, R.id.tv_location, locationText, style.accentText, 17f + style.fontDelta);
        rv.setViewVisibility(R.id.tv_time, View.VISIBLE);
        setTextAndStyle(rv, R.id.tv_time, timeText, style.secondaryText, 11f + style.fontDelta);

        if (!TextUtils.isEmpty(weatherText)) {
            rv.setViewVisibility(R.id.tv_weather, View.VISIBLE);
            setTextAndStyle(rv, R.id.tv_weather, weatherText, style.secondaryText, 11f + style.fontDelta);
        } else {
            rv.setViewVisibility(R.id.tv_weather, View.GONE);
        }

        if (!TextUtils.isEmpty(extraLine)) {
            rv.setViewVisibility(R.id.tv_extra, View.VISIBLE);
            setTextAndStyle(rv, R.id.tv_extra, extraLine, style.listText, 10f + style.fontDelta);
        } else {
            rv.setViewVisibility(R.id.tv_extra, View.GONE);
        }
    }

    private static void applyBoard(
            RemoteViews rv,
            int mode,
            StyleSpec style,
            String weekLabel,
            String weatherText,
            boolean showNextClass,
            boolean showUpcomingList,
            String statusText,
            String courseText,
            String locationText,
            String timeText,
            List<SessionItem> upcoming,
            int maxUpcoming,
            String examText,
            String todoText,
            String extraLine
    ) {
        float baseHdr = (mode == MODE_LARGE) ? 12f : 11f;
        setTextAndStyle(rv, R.id.tv_header, weekLabel, style.secondaryText, baseHdr + style.fontDelta);

        if (!TextUtils.isEmpty(weatherText)) {
            rv.setViewVisibility(R.id.tv_weather, View.VISIBLE);
            setTextAndStyle(rv, R.id.tv_weather, weatherText, style.listText, baseHdr + style.fontDelta);
        } else {
            rv.setViewVisibility(R.id.tv_weather, View.GONE);
        }

        int upcomingStartIdx = showNextClass ? 1 : 0;
        boolean hasUpcoming = showUpcomingList && upcoming.size() > upcomingStartIdx;
        boolean hasRightColumn =
                hasUpcoming || !TextUtils.isEmpty(examText) || !TextUtils.isEmpty(todoText) || !TextUtils.isEmpty(extraLine);

        if (!showNextClass && !hasRightColumn) {
            rv.setViewVisibility(R.id.row_content, View.GONE);
            rv.setViewVisibility(R.id.tv_empty, View.VISIBLE);
            setTextAndStyle(rv, R.id.tv_empty, "已在 App 中隐藏所有模块，前往「我的」开启", style.listText, 13f + style.fontDelta);
            return;
        }

        rv.setViewVisibility(R.id.tv_empty, View.GONE);
        rv.setViewVisibility(R.id.row_content, View.VISIBLE);

        if (showNextClass) {
            rv.setViewVisibility(R.id.box_next_class, View.VISIBLE);
            setTextAndStyle(rv, R.id.tv_status, statusText, style.accentText, ((mode == MODE_LARGE) ? 11f : 10f) + style.fontDelta);
            setTextAndStyle(rv, R.id.tv_course, courseText, style.primaryText, ((mode == MODE_LARGE) ? 16f : 14f) + style.fontDelta);
            setTextAndStyle(rv, R.id.tv_location, locationText, style.accentText, ((mode == MODE_LARGE) ? 16f : 15f) + style.fontDelta);
            setTextAndStyle(rv, R.id.tv_time, timeText, style.secondaryText, 11f + style.fontDelta);
        } else {
            rv.setViewVisibility(R.id.box_next_class, View.GONE);
        }

        if (!hasRightColumn) {
            rv.setViewVisibility(R.id.box_right_stack, View.GONE);
            return;
        }
        rv.setViewVisibility(R.id.box_right_stack, View.VISIBLE);

        int[] rowIds = (mode == MODE_LARGE)
                ? new int[]{R.id.tv_upcoming_1, R.id.tv_upcoming_2, R.id.tv_upcoming_3, R.id.tv_upcoming_4}
                : new int[]{R.id.tv_upcoming_1, R.id.tv_upcoming_2};
        float listSp = ((mode == MODE_LARGE) ? 12f : 11f) + style.fontDelta;

        for (int i = 0; i < rowIds.length; i++) {
            int dataIdx = upcomingStartIdx + i;
            if (showUpcomingList && i < maxUpcoming && dataIdx < upcoming.size()) {
                rv.setViewVisibility(rowIds[i], View.VISIBLE);
                setTextAndStyle(rv, rowIds[i], formatCompactSession(upcoming.get(dataIdx)), style.listText, listSp);
            } else {
                rv.setViewVisibility(rowIds[i], View.GONE);
            }
        }

        if (!TextUtils.isEmpty(examText)) {
            rv.setViewVisibility(R.id.tv_exam, View.VISIBLE);
            setTextAndStyle(rv, R.id.tv_exam, "考试 · " + examText, style.examText, listSp);
        } else {
            rv.setViewVisibility(R.id.tv_exam, View.GONE);
        }

        if (!TextUtils.isEmpty(todoText)) {
            rv.setViewVisibility(R.id.tv_todo, View.VISIBLE);
            setTextAndStyle(rv, R.id.tv_todo, "待办 · " + todoText, style.listText, listSp);
        } else {
            rv.setViewVisibility(R.id.tv_todo, View.GONE);
        }

        if (!TextUtils.isEmpty(extraLine)) {
            rv.setViewVisibility(R.id.tv_extra, View.VISIBLE);
            setTextAndStyle(rv, R.id.tv_extra, extraLine, style.secondaryText, (listSp - 0.5f));
        } else {
            rv.setViewVisibility(R.id.tv_extra, View.GONE);
        }
    }

    private static void setTextAndStyle(RemoteViews rv, int viewId, String text, int color, float sp) {
        rv.setTextViewText(viewId, text);
        rv.setTextColor(viewId, color);
        rv.setTextViewTextSize(viewId, TypedValue.COMPLEX_UNIT_SP, clampFloat(sp, 9f, 22f));
    }

    private static Bitmap buildBackgroundBitmap(Context context, int mode, StyleSpec style, boolean hasSnapshot) {
        int w;
        int h;
        float radius;
        if (mode == MODE_STRIP) {
            w = 300;
            h = 90;
            radius = 20f;
        } else if (mode == MODE_NEXT_CLASS) {
            w = 220;
            h = 220;
            radius = 28f;
        } else if (mode == MODE_LARGE) {
            w = 300;
            h = 260;
            radius = 28f;
        } else {
            w = 300;
            h = 150;
            radius = 26f;
        }

        Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(out);
        RectF bounds = new RectF(0f, 0f, w, h);
        Path clip = new Path();
        clip.addRoundRect(bounds, radius, radius, Path.Direction.CW);
        canvas.save();
        canvas.clipPath(clip);

        int baseRgb = "light".equals(style.theme)
                ? Color.rgb(255, 255, 255)
                : ("amoled".equals(style.theme) ? Color.rgb(0, 0, 0) : Color.rgb(15, 23, 42));
        int bgAlpha = Math.round(style.bgOpacity * 2.55f);
        if (bgAlpha > 0) {
            Paint fillPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            fillPaint.setColor(Color.argb(bgAlpha, Color.red(baseRgb), Color.green(baseRgb), Color.blue(baseRgb)));
            canvas.drawRect(bounds, fillPaint);
        }

        File bgFile = new File(context.getFilesDir(), BG_IMAGE_FILE);
        if (hasSnapshot && bgFile.exists() && style.imageOpacity > 0) {
            Bitmap src = decodeSampledBitmap(bgFile, w, h);
            if (src != null) {
                Rect srcRect = centerCropRect(src.getWidth(), src.getHeight(), w, h);
                Rect dstRect = new Rect(0, 0, w, h);
                Paint imgPaint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
                imgPaint.setAlpha(Math.round(style.imageOpacity * 2.55f));
                canvas.drawBitmap(src, srcRect, dstRect, imgPaint);
                src.recycle();

                // 文字可读性保护遮罩（保证亮图/暗图下教室号均清晰可读）
                int scrimAlpha = Math.round((style.imageOpacity / 100f) * (style.isLight ? 75f : 95f));
                Paint scrim = new Paint();
                scrim.setColor(style.isLight ? Color.argb(scrimAlpha, 255, 255, 255) : Color.argb(scrimAlpha, 15, 23, 42));
                canvas.drawRect(bounds, scrim);
            }
        }

        canvas.restore();

        Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeWidth(1.5f);
        stroke.setColor(style.isLight ? Color.argb(40, 15, 23, 42) : Color.argb(48, 255, 255, 255));
        RectF inset = new RectF(0.75f, 0.75f, w - 0.75f, h - 0.75f);
        canvas.drawRoundRect(inset, radius, radius, stroke);
        return out;
    }

    private static Bitmap decodeSampledBitmap(File file, int reqW, int reqH) {
        try {
            BitmapFactory.Options boundsOpts = new BitmapFactory.Options();
            boundsOpts.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(file.getAbsolutePath(), boundsOpts);
            int inSampleSize = 1;
            int halfH = boundsOpts.outHeight / 2;
            int halfW = boundsOpts.outWidth / 2;
            while (halfH / inSampleSize >= reqH && halfW / inSampleSize >= reqW) {
                inSampleSize *= 2;
            }
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = inSampleSize;
            return BitmapFactory.decodeFile(file.getAbsolutePath(), opts);
        } catch (Exception ignored) {
            return null;
        }
    }

    private static Rect centerCropRect(int srcW, int srcH, int dstW, int dstH) {
        float targetRatio = (float) dstW / (float) dstH;
        float srcRatio = (float) srcW / (float) srcH;
        if (srcRatio > targetRatio) {
            int cropW = Math.round(srcH * targetRatio);
            int left = Math.max(0, (srcW - cropW) / 2);
            return new Rect(left, 0, Math.min(srcW, left + cropW), srcH);
        } else {
            int cropH = Math.round(srcW / targetRatio);
            int top = Math.max(0, (srcH - cropH) / 2);
            return new Rect(0, top, srcW, Math.min(srcH, top + cropH));
        }
    }

    private static int resolveAccentColor(String accent, boolean isLight) {
        switch (accent) {
            case "emerald":
                return Color.parseColor(isLight ? "#059669" : "#34D399");
            case "amber":
                return Color.parseColor(isLight ? "#D97706" : "#FBBF24");
            case "violet":
                return Color.parseColor(isLight ? "#7C3AED" : "#A78BFA");
            case "rose":
                return Color.parseColor(isLight ? "#E11D48" : "#FB7185");
            case "mono":
                return Color.parseColor(isLight ? "#0F172A" : "#F8FAFC");
            case "sky":
            default:
                return Color.parseColor(isLight ? "#0284C7" : "#38BDF8");
        }
    }

    private static List<SessionItem> parseUpcomingSessions(JSONArray arr, long nowMs) {
        List<SessionItem> out = new ArrayList<>();
        if (arr == null) return out;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject obj = arr.optJSONObject(i);
            if (obj == null) continue;
            long startMs = obj.optLong("startMs", 0L);
            long endMs = obj.optLong("endMs", 0L);
            if (endMs <= nowMs) continue;
            String courseName = obj.optString("courseName", "");
            if (TextUtils.isEmpty(courseName)) continue;
            String location = obj.optString("location", "");
            String timeRange = obj.optString("timeRange", "");
            boolean isTomorrow = obj.optBoolean("isTomorrow", false);
            out.add(new SessionItem(courseName, location, timeRange, startMs, endMs, isTomorrow));
        }
        Collections.sort(out, new Comparator<SessionItem>() {
            @Override
            public int compare(SessionItem a, SessionItem b) {
                return Long.compare(a.startMs, b.startMs);
            }
        });
        return out;
    }

    private static String formatStatus(SessionItem s, long nowMs) {
        if (s.startMs <= nowMs) {
            long leftMin = Math.max(1L, (s.endMs - nowMs) / 60_000L);
            return "进行中 · 剩" + formatDurationMin(leftMin);
        }
        if (s.isTomorrow) {
            return "明日首节";
        }
        long waitMin = Math.max(1L, (s.startMs - nowMs) / 60_000L);
        return formatDurationMin(waitMin) + "后上课";
    }

    private static String formatDurationMin(long totalMin) {
        if (totalMin < 60L) return totalMin + "分";
        long hours = totalMin / 60L;
        long mins = totalMin % 60L;
        return mins == 0L ? (hours + "小时") : (hours + "h" + mins + "m");
    }

    private static String formatCompactSession(SessionItem s) {
        String loc = TextUtils.isEmpty(s.location) ? "" : (" @" + s.location);
        String prefix = s.isTomorrow ? "明 " : "";
        String startHm = s.timeRange;
        int dashIdx = startHm.indexOf('-');
        if (dashIdx > 0) startHm = startHm.substring(0, dashIdx);
        return prefix + startHm + " " + s.courseName + loc;
    }

    private static String joinNonEmpty(String a, String b, String sep) {
        if (TextUtils.isEmpty(a)) return b;
        if (TextUtils.isEmpty(b)) return a;
        return a + sep + b;
    }

    private static int clamp(int val, int min, int max) {
        return Math.max(min, Math.min(max, val));
    }

    private static float clampFloat(float val, float min, float max) {
        return Math.max(min, Math.min(max, val));
    }

    private static PendingIntent buildLaunchPendingIntent(Context context) {
        Intent launch = new Intent(context, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(
                context,
                8200,
                launch,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static PendingIntent buildRefreshPendingIntent(Context context) {
        Intent refresh = new Intent(context, NextClassWidgetProvider.class);
        refresh.setAction(ACTION_REFRESH);
        return PendingIntent.getBroadcast(
                context,
                ALARM_REQUEST_CODE,
                refresh,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static void scheduleNextRefresh(Context context, long targetMs) {
        if (targetMs <= System.currentTimeMillis()) {
            cancelScheduledRefresh(context);
            return;
        }
        try {
            AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (alarmManager == null) return;
            PendingIntent pi = buildRefreshPendingIntent(context);
            alarmManager.set(AlarmManager.RTC, targetMs, pi);
        } catch (Exception ignored) {
            // 不使用 exact 闹钟
        }
    }
}
