package com.flexonix.tecladomouse;

import android.content.ComponentName;
import android.content.Context;
import android.content.ServiceConnection;
import android.content.pm.PackageManager;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.RemoteException;
import java.util.ArrayList;
import java.util.List;
import rikka.shizuku.Shizuku;

/** Ligação única entre o app e o InputService que roda pelo Shizuku. */
final class Link {
    interface Listener { default void onChange() {} default void onLearned(int code) {} default void onProblem(String text) {} }
    interface Call { void on(IInputService s) throws RemoteException; }

    static final Handler MAIN = new Handler(Looper.getMainLooper());
    static final List<Listener> LISTENERS = new ArrayList<>();
    static IInputService service;
    static boolean active;
    static String devices = "Procurando teclado e mouse";
    private static boolean binding;

    static boolean shizukuRunning() { try { return Shizuku.pingBinder(); } catch (RuntimeException e) { return false; } }
    static boolean allowed() { try { return shizukuRunning() && !Shizuku.isPreV11() && Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED; } catch (RuntimeException e) { return false; } }

    static void connect(Context c) {
        if (service != null || binding || !allowed()) return;
        binding = true;
        Shizuku.UserServiceArgs args = new Shizuku.UserServiceArgs(new ComponentName(c.getPackageName(), InputService.class.getName()))
            .daemon(false).processNameSuffix("entrada").debuggable(BuildConfig.DEBUG).version(BuildConfig.VERSION_CODE);
        try { Shizuku.bindUserService(args, CONNECTION); } catch (RuntimeException e) { binding = false; }
        MAIN.postDelayed(() -> binding = false, 10000);
    }
    private static final ServiceConnection CONNECTION = new ServiceConnection() {
        @Override public void onServiceConnected(ComponentName n, IBinder b) {
            binding = false;
            if (b == null || !b.pingBinder()) return;
            service = IInputService.Stub.asInterface(b);
            call(s -> s.setCallback(CALLBACK));
            changed();
        }
        @Override public void onServiceDisconnected(ComponentName n) { service = null; active = false; binding = false; changed(); }
    };
    private static final IKeyCallback CALLBACK = new IKeyCallback.Stub() {
        @Override public void onLearned(int code) { MAIN.post(() -> { for (Listener l : new ArrayList<>(LISTENERS)) l.onLearned(code); }); }
        @Override public void onActive(boolean on) { MAIN.post(() -> { active = on; changed(); }); }
        @Override public void onDevices(String text) { MAIN.post(() -> { devices = text; changed(); }); }
        @Override public void onProblem(String text) { MAIN.post(() -> { for (Listener l : new ArrayList<>(LISTENERS)) l.onProblem(text); }); }
    };
    static void changed() { for (Listener l : new ArrayList<>(LISTENERS)) l.onChange(); }
    static void call(Call c) { if (service != null) try { c.on(service); } catch (RemoteException e) { service = null; active = false; changed(); } }
    private Link() {}
}
