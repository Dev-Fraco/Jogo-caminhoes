package com.flexonix.tecladomouse;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.PixelFormat;
import android.graphics.Point;
import android.hardware.display.DisplayManager;
import android.os.Build;
import android.os.IBinder;
import android.view.Display;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.TextView;
import android.widget.Toast;

/** Janelas sobre o jogo: botão flutuante, dicas das teclas e o editor. */
public class OverlayService extends Service implements Link.Listener, DisplayManager.DisplayListener {
    private WindowManager wm;
    private DisplayManager displays;
    private String pkg;
    private Profile profile;
    private TextView bubble;
    private EditorView hints, editor;
    private WindowManager.LayoutParams bubbleAt;
    private boolean sent;
    private final Point size = new Point();
    private final BroadcastReceiver screenOff = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { Link.call(s -> s.setActive(false)); } };

    @Override public IBinder onBind(Intent i) { return null; }
    @Override public void onCreate() {
        super.onCreate();
        wm = getSystemService(WindowManager.class);
        displays = getSystemService(DisplayManager.class);
        displays.registerDisplayListener(this, Link.MAIN);
        registerReceiver(screenOff, new IntentFilter(Intent.ACTION_SCREEN_OFF));
        Link.LISTENERS.add(this);
    }
    @Override public int onStartCommand(Intent i, int flags, int id) {
        foreground();
        if (i == null || "parar".equals(i.getAction()) || i.getStringExtra("pkg") == null) { stopSelf(); return START_NOT_STICKY; }
        closeEditor(false);
        pkg = i.getStringExtra("pkg");
        profile = Ui.load(this, pkg);
        if (profile == null) profile = new Profile();
        sent = false;
        if (bubble == null) addBubble();
        showHints();
        Link.connect(this);
        onChange();
        if (profile.controls.isEmpty()) edit();
        return START_NOT_STICKY;
    }
    private void foreground() {
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("jogo", "Controles no jogo", NotificationManager.IMPORTANCE_LOW));
        PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, OverlayService.class).setAction("parar"), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent home = PendingIntent.getActivity(this, 2, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, "jogo").setSmallIcon(android.R.drawable.ic_menu_compass).setContentTitle("Teclado e mouse prontos")
            .setContentText("F1 liga e desliga os controles").setContentIntent(home).setOngoing(true)
            .addAction(new Notification.Action.Builder(null, "Encerrar", stop).build()).build();
        if (Build.VERSION.SDK_INT >= 34) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE); else startForeground(1, n);
    }
    @Override public void onDestroy() {
        Link.call(s -> s.setActive(false));
        Link.LISTENERS.remove(this);
        displays.unregisterDisplayListener(this);
        unregisterReceiver(screenOff);
        remove(editor); remove(hints); remove(bubble);
        super.onDestroy();
    }
    private void remove(View v) { if (v != null && v.isAttachedToWindow()) wm.removeViewImmediate(v); }

    // ----- ligação com o InputService -----
    private void send() {
        wm.getDefaultDisplay().getRealSize(size);
        int w = size.x, h = size.y;
        String json = profile.toJson();
        Link.call(s -> { s.setDisplay(w, h); s.setProfile(json); });
    }
    @Override public void onChange() {
        if (bubble == null) return;
        if (editor != null && Link.active) Link.call(s -> s.setActive(false)); // F1 não vale durante a edição
        if (Link.service == null) sent = false;
        else if (!sent) { sent = true; send(); if (editor == null) Link.call(s -> s.setActive(true)); }
        bubble.setText(Link.active ? "ON" : "F1");
        bubble.setBackground(Ui.shape(this, Link.active ? Ui.ACCENT : 0xFF31524A, 22));
        bubble.setTextColor(Link.active ? Ui.DARK : Ui.INK);
        if (hints != null) hints.setVisibility(Link.active && editor == null ? View.VISIBLE : View.GONE);
    }
    @Override public void onLearned(int code) { if (editor != null) editor.learned(code); }
    @Override public void onProblem(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }
    @Override public void onDisplayAdded(int id) {}
    @Override public void onDisplayRemoved(int id) {}
    @Override public void onDisplayChanged(int id) {
        if (id != Display.DEFAULT_DISPLAY || profile == null) return;
        Point now = new Point();
        wm.getDefaultDisplay().getRealSize(now);
        if (!now.equals(size)) send(); // o celular girou
    }

    // ----- janelas -----
    private WindowManager.LayoutParams params(int w, int h, int flags) {
        WindowManager.LayoutParams p = new WindowManager.LayoutParams(w, h, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            flags | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS, PixelFormat.TRANSLUCENT);
        p.gravity = Gravity.TOP | Gravity.LEFT;
        if (Build.VERSION.SDK_INT >= 30) { p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS; p.setFitInsetsTypes(0); }
        else if (Build.VERSION.SDK_INT >= 28) p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        return p;
    }
    private void addBubble() {
        bubble = Ui.text(this, "F1", 13, Ui.INK, true);
        bubble.setGravity(Gravity.CENTER);
        bubble.setContentDescription("Ajustar controles");
        bubble.setAlpha(.8f);
        int d = Ui.dp(this, 44);
        bubbleAt = params(d, d, 0);
        bubbleAt.x = Ui.dp(this, 8); bubbleAt.y = Ui.dp(this, 90);
        bubble.setOnTouchListener(new View.OnTouchListener() {
            float x, y; int px, py; boolean drag;
            @Override public boolean onTouch(View v, MotionEvent e) {
                if (e.getAction() == MotionEvent.ACTION_DOWN) { x = e.getRawX(); y = e.getRawY(); px = bubbleAt.x; py = bubbleAt.y; drag = false; }
                else if (e.getAction() == MotionEvent.ACTION_MOVE) {
                    float dx = e.getRawX() - x, dy = e.getRawY() - y;
                    if (drag |= Math.hypot(dx, dy) > Ui.dp(OverlayService.this, 10)) { bubbleAt.x = px + (int) dx; bubbleAt.y = py + (int) dy; wm.updateViewLayout(bubble, bubbleAt); }
                } else if (e.getAction() == MotionEvent.ACTION_UP && !drag) edit();
                return true;
            }
        });
        wm.addView(bubble, bubbleAt);
    }
    private void showHints() {
        remove(hints);
        hints = new EditorView(this, profile, false, null);
        WindowManager.LayoutParams p = params(-1, -1, WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE);
        p.alpha = .5f; // acima de 0,8 o Android 12+ bloqueia os toques que passam por baixo
        wm.addView(hints, p);
        hints.setVisibility(View.GONE);
    }
    private void edit() {
        if (editor != null) return;
        Link.call(s -> s.setActive(false));
        editor = new EditorView(this, Profile.fromJson(profile.toJson()), true, new EditorView.Host() {
            @Override public void close(boolean save) { closeEditor(save); }
            @Override public void learn(boolean on) { if (Link.service == null) onProblem("O Shizuku não está rodando."); Link.call(s -> s.learn(on)); }
            @Override public void quit() { stopSelf(); }
        });
        wm.addView(editor, params(-1, -1, 0));
        onChange();
    }
    private void closeEditor(boolean save) {
        if (editor == null) return;
        if (save) { profile = editor.profile; Ui.save(this, pkg, profile); }
        remove(editor);
        editor = null;
        Link.call(s -> s.learn(false));
        send();
        showHints();
        Link.call(s -> s.setActive(true));
        onChange();
    }
}
