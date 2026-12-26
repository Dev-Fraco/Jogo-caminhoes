package com.flexonix.tecladomouse;

import android.os.Process;
import android.os.RemoteException;
import android.os.SystemClock;
import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;
import android.system.StructPollfd;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileDescriptor;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Queue;
import java.util.Set;
import java.util.concurrent.ConcurrentLinkedQueue;

/**
 * Roda fora do app, com a permissão do shell dada pelo Shizuku: lê teclado e mouse e envia os toques.
 * Tudo acontece numa thread só; as chamadas do app entram pela fila "calls".
 */
public class InputService extends IInputService.Stub {
    private static final int EVIOCGRAB = 0x40044590, TICK_MS = 8, SCAN_MS = 2000, FLAGS = OsConstants.O_RDONLY | OsConstants.O_NONBLOCK;
    private static final int EVENT_SIZE = Process.is64Bit() ? 24 : 16; // struct input_event

    private static final class Reader {
        final Devices.Device device; FileDescriptor fd; boolean grabbed;
        final Set<Integer> pressed = new HashSet<>();
        Reader(Devices.Device d) throws ErrnoException { device = d; fd = Os.open(d.path, FLAGS, 0); }
    }

    private final Queue<Runnable> calls = new ConcurrentLinkedQueue<>();
    private final FileDescriptor wakeIn, wakeOut;
    private final List<Reader> readers = new ArrayList<>();
    private final byte[] buf = new byte[EVENT_SIZE * 64];
    private final Engine engine;
    private Profile profile = new Profile();
    private IKeyCallback callback;
    private boolean active, learning, warnedGrab;
    private String lastScan = "";

    public InputService() throws ReflectiveOperationException, ErrnoException {
        FileDescriptor[] pipe = Os.pipe();
        wakeIn = pipe[0]; wakeOut = pipe[1];
        engine = new Engine(new Injector(this::problem));
        new Thread(this::loop, "entrada").start();
    }

    // ----- chamadas do app -----
    private void call(Runnable r) { calls.add(r); try { Os.write(wakeOut, new byte[1], 0, 1); } catch (ErrnoException | InterruptedIOException ignored) { } }
    @Override public void destroy() { call(() -> { engine.releaseAll(); System.exit(0); }); }
    @Override public void setCallback(IKeyCallback cb) {
        call(() -> {
            callback = cb;
            // Se o app fechar ou cair, devolve o teclado e o mouse ao Android
            try { cb.asBinder().linkToDeath(() -> call(() -> { if (callback == cb) { callback = null; learning = false; activate(false); } }), 0); }
            catch (RemoteException e) { callback = null; }
            announce();
        });
    }
    @Override public void setProfile(String json) { call(() -> { profile = Profile.fromJson(json); engine.setProfile(profile); }); }
    @Override public void setDisplay(int w, int h) { call(() -> engine.setDisplay(w, h)); }
    @Override public void setActive(boolean on) { call(() -> activate(on)); }
    @Override public void learn(boolean on) { call(() -> { engine.releaseAll(); learning = on; }); }

    // ----- tudo abaixo roda na thread "entrada" -----
    private void loop() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_DISPLAY);
        long nextScan = 0, nextTick = 0;
        while (true) {
            for (Runnable r; (r = calls.poll()) != null; ) r.run();
            long now = SystemClock.uptimeMillis();
            if (now >= nextScan) { scan(); nextScan = now + SCAN_MS; }
            updateGrabs();
            if (active && now >= nextTick) { engine.tick(now); nextTick = now + TICK_MS; }
            long wait = active ? Math.max(1, nextTick - now) : Math.max(1, nextScan - now);

            StructPollfd[] fds = new StructPollfd[readers.size() + 1];
            for (int i = 0; i < fds.length; i++) {
                fds[i] = new StructPollfd();
                fds[i].fd = i == 0 ? wakeIn : readers.get(i - 1).fd;
                fds[i].events = (short) OsConstants.POLLIN;
            }
            try { if (Os.poll(fds, (int) wait) <= 0) continue; } catch (ErrnoException e) { continue; }
            if (fds[0].revents != 0) try { Os.read(wakeIn, buf, 0, buf.length); } catch (ErrnoException | InterruptedIOException ignored) { }
            for (Reader r : new ArrayList<>(readers)) for (StructPollfd p : fds) if (p.fd == r.fd && p.revents != 0) { read(r); break; }
        }
    }

    private void read(Reader r) {
        try {
            int n = Os.read(r.fd, buf, 0, buf.length);
            ByteBuffer b = ByteBuffer.wrap(Arrays.copyOf(buf, Math.max(0, n))).order(ByteOrder.nativeOrder());
            for (int at = EVENT_SIZE - 8; at < n; at += EVENT_SIZE) event(r, b.getShort(at) & 0xffff, b.getShort(at + 2) & 0xffff, b.getInt(at + 4));
        } catch (ErrnoException e) {
            if (e.errno != OsConstants.EAGAIN && e.errno != OsConstants.EINTR) drop(r); // desconectado
        } catch (InterruptedIOException ignored) { }
    }
    private void drop(Reader r) { readers.remove(r); close(r); engine.releaseAll(); lastScan = ""; announce(); }

    private void event(Reader r, int type, int code, int value) {
        long now = SystemClock.uptimeMillis();
        if (type == 1) { // tecla ou botão; valor 2 = repetição automática
            if (value == 2) return;
            boolean down = value == 1;
            if (down) r.pressed.add(code); else r.pressed.remove(code);
            if (code == Keys.F1) { if (!down && !learning) activate(!active); } // ao soltar, para a tecla não ficar presa no Android
            else if (learning) { if (down) learned(code); }
            else if (active) engine.key(code, down, now);
        } else if (type == 2) {
            if (code == 8 && value != 0) {
                int wheel = value > 0 ? Keys.WHEEL_UP : Keys.WHEEL_DOWN;
                if (learning) learned(wheel); else if (active) engine.wheel(wheel, now);
            } else if (active && !learning && code < 2) engine.mouse(code == 0 ? value : 0, code == 1 ? value : 0);
        }
    }
    private void activate(boolean on) {
        engine.releaseAll();
        active = on;
        if (callback != null) try { callback.onActive(on); } catch (RemoteException ignored) { }
    }
    private void learned(int code) {
        learning = false;
        if (callback != null) try { callback.onLearned(code); } catch (RemoteException ignored) { }
    }

    /** Procura dispositivos novos, para aceitar conectar no meio do jogo. */
    private void scan() {
        String[] files = new File("/dev/input").list();
        if (files != null) Arrays.sort(files);
        String now = Arrays.toString(files);
        if (now.equals(lastScan)) return;
        lastScan = now;
        try {
            java.lang.Process p = new ProcessBuilder("getevent", "-p").redirectErrorStream(true).start();
            // getevent -p não termina sozinho em todas as versões: para quando a saída acaba
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = p.getInputStream()) {
                long end = SystemClock.uptimeMillis() + 1500, quiet = 0;
                while (SystemClock.uptimeMillis() < end) {
                    if (in.available() > 0) { int n = in.read(buf); if (n < 0) break; out.write(buf, 0, n); quiet = 0; }
                    else if (!p.isAlive() || out.size() > 0 && ++quiet > 20) break;
                    else SystemClock.sleep(10);
                }
            }
            p.destroy();
            next: for (Devices.Device d : Devices.parse(out.toString())) {
                for (Reader r : readers) if (r.device.path.equals(d.path)) continue next;
                try { readers.add(new Reader(d)); } catch (ErrnoException e) { problem("O Android não deixou ler \"" + d.name + "\": " + e.getMessage()); }
            }
        } catch (IOException e) { problem("Não consegui procurar o teclado e o mouse: " + e.getMessage()); }
        announce();
    }

    /** Ligado, o Android deixa de receber o teclado (e o mouse, se o perfil usa). Só troca com todas as teclas soltas. */
    private void updateGrabs() {
        for (Reader r : new ArrayList<>(readers)) {
            boolean want = learning || active && (r.device.keyboard || profile.usesMouse());
            if (want == r.grabbed || !r.pressed.isEmpty()) continue;
            if (want) {
                r.grabbed = true;
                if (!grab(r.fd) && !warnedGrab) { warnedGrab = true; problem("Este celular não deixou reservar o teclado e o mouse. Dá para jogar, mas o cursor pode aparecer."); }
            } else { // fechar é o jeito de devolver
                close(r);
                r.grabbed = false;
                try { r.fd = Os.open(r.device.path, FLAGS, 0); } catch (ErrnoException e) { drop(r); }
            }
        }
    }
    private static boolean grab(FileDescriptor fd) {
        // O kernel só olha se o argumento é diferente de zero, então o ponteiro que o Java passa serve.
        // A assinatura muda: (fd, cmd) no Android 12+, (fd, cmd, referência a um int) nos anteriores.
        try {
            java.lang.reflect.Method m = null;
            for (java.lang.reflect.Method x : Os.class.getMethods()) if (x.getName().equals("ioctlInt")) m = x;
            if (m == null) throw new NoSuchMethodException("ioctlInt");
            if (m.getParameterCount() == 2) m.invoke(null, fd, EVIOCGRAB);
            else m.invoke(null, fd, EVIOCGRAB, m.getParameterTypes()[2].getConstructor(int.class).newInstance(1));
            return true;
        } catch (ReflectiveOperationException e) { android.util.Log.w("TecladoMouse", "EVIOCGRAB", e); return false; }
    }
    private static void close(Reader r) { try { Os.close(r.fd); } catch (ErrnoException ignored) { } }

    private void announce() {
        if (callback == null) return;
        boolean k = false, m = false;
        for (Reader r : readers) { k |= r.device.keyboard; m |= r.device.mouse; }
        try { callback.onDevices((k ? "Teclado conectado" : "Sem teclado") + (m ? ", mouse conectado" : ", sem mouse")); } catch (RemoteException ignored) { }
    }
    private void problem(String text) {
        android.util.Log.w("TecladoMouse", text);
        if (callback != null) try { callback.onProblem(text); } catch (RemoteException ignored) { }
    }
}
