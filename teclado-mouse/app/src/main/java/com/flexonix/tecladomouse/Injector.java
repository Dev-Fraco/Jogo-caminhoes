package com.flexonix.tecladomouse;

import android.os.SystemClock;
import android.view.InputDevice;
import android.view.InputEvent;
import android.view.MotionEvent;
import java.lang.reflect.Method;

/** Envia toques com vários dedos ao Android. Só funciona com a permissão do shell (via Shizuku). */
final class Injector implements Engine.Fingers {
    interface Problem { void report(String text); }
    private static final int MAX = 32;
    private final Object manager;
    private final Method inject;
    private final Problem problem;
    private final int[] ids = new int[MAX];
    private final float[] xs = new float[MAX], ys = new float[MAX];
    private final MotionEvent.PointerProperties[] props = new MotionEvent.PointerProperties[MAX];
    private final MotionEvent.PointerCoords[] coords = new MotionEvent.PointerCoords[MAX];
    private int count;
    private long downTime;
    private boolean warned;

    Injector(Problem problem) throws ReflectiveOperationException {
        this.problem = problem;
        Class<?> c;
        try { c = Class.forName("android.hardware.input.InputManagerGlobal"); } // Android 14+
        catch (ClassNotFoundException e) { c = Class.forName("android.hardware.input.InputManager"); }
        manager = c.getDeclaredMethod("getInstance").invoke(null);
        inject = c.getMethod("injectInputEvent", InputEvent.class, int.class);
        for (int i = 0; i < MAX; i++) {
            props[i] = new MotionEvent.PointerProperties(); props[i].toolType = MotionEvent.TOOL_TYPE_FINGER;
            coords[i] = new MotionEvent.PointerCoords(); coords[i].pressure = 1; coords[i].size = .05f;
        }
    }
    @Override public void down(int id, float x, float y) {
        if (count == MAX) return;
        int i = count++;
        ids[i] = id; xs[i] = x; ys[i] = y;
        if (i == 0) downTime = SystemClock.uptimeMillis();
        send(i == 0 ? MotionEvent.ACTION_DOWN : MotionEvent.ACTION_POINTER_DOWN | i << MotionEvent.ACTION_POINTER_INDEX_SHIFT);
    }
    @Override public void move(int id, float x, float y) {
        int i = find(id);
        if (i < 0) return;
        xs[i] = x; ys[i] = y; send(MotionEvent.ACTION_MOVE);
    }
    @Override public void up(int id) {
        int i = find(id);
        if (i < 0) return;
        send(count == 1 ? MotionEvent.ACTION_UP : MotionEvent.ACTION_POINTER_UP | i << MotionEvent.ACTION_POINTER_INDEX_SHIFT);
        count--;
        for (; i < count; i++) { ids[i] = ids[i + 1]; xs[i] = xs[i + 1]; ys[i] = ys[i + 1]; }
    }
    private int find(int id) { for (int i = 0; i < count; i++) if (ids[i] == id) return i; return -1; }

    private void send(int action) {
        for (int i = 0; i < count; i++) { props[i].id = ids[i]; coords[i].x = xs[i]; coords[i].y = ys[i]; }
        MotionEvent e = MotionEvent.obtain(downTime, SystemClock.uptimeMillis(), action, count, props, coords, 0, 0, 1, 1, 0, 0, InputDevice.SOURCE_TOUCHSCREEN, 0);
        try { inject.invoke(manager, e, 0); }
        catch (ReflectiveOperationException x) {
            if (!warned) { warned = true; problem.report("O Android não deixou enviar toques. Em Xiaomi, Redmi e POCO, ligue \"Depuração USB (configurações de segurança)\" nas Opções do desenvolvedor e reinicie o celular."); }
        } finally { e.recycle(); }
    }
}
