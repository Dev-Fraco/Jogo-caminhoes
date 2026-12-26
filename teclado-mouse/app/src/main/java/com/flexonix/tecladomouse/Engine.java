package com.flexonix.tecladomouse;

import java.util.HashSet;
import java.util.Set;

/**
 * Transforma teclas e mouse em dedos na tela. Não depende do Android, para poder ser testado sozinho.
 * Cada controle do perfil tem o próprio dedo (id = posição na lista).
 */
final class Engine {
    interface Fingers { void down(int id, float x, float y); void move(int id, float x, float y); void up(int id); }

    private static final class Finger { boolean down; float x, y; long since; int dir = -1; boolean release; }

    private static final int TAP_MIN_MS = 35, SWIPE_MS = 70, AIM_IDLE_MS = 400;
    private final Fingers out;
    private Profile profile = new Profile();
    private Finger[] fingers = {};
    private final Set<Integer> held = new HashSet<>();
    private int w = 1, h = 1;
    private float mx, my;

    Engine(Fingers out) { this.out = out; }

    void setProfile(Profile p) {
        releaseAll();
        profile = p;
        fingers = new Finger[Math.min(p.controls.size(), 32)];
        for (int i = 0; i < fingers.length; i++) fingers[i] = new Finger();
    }
    void setDisplay(int width, int height) { releaseAll(); w = width; h = height; }

    void releaseAll() {
        held.clear(); mx = my = 0;
        for (int i = 0; i < fingers.length; i++) { lift(i); fingers[i].dir = -1; fingers[i].release = false; }
    }

    void key(int code, boolean down, long now) {
        if (down ? !held.add(code) : !held.remove(code)) return;
        for (int i = 0; i < fingers.length; i++) {
            Profile.Control c = profile.controls.get(i);
            Finger f = fingers[i];
            if (c.type == Profile.TAP && c.keys[0] == code) {
                if (down) { if (f.down) lift(i); f.release = false; press(i, c.x * w, c.y * h, now); }
                else f.release = true; // sobe no tick, depois do tempo mínimo que os jogos reconhecem
            } else if (c.type == Profile.SWIPE && down) {
                for (int d = 0; d < 4; d++) if (c.keys[d] == code) { lift(i); f.dir = d; press(i, c.x * w, c.y * h, now); }
            }
        }
        tick(now);
    }
    /** Rodinha: não tem "soltar", então vira um toque curto. */
    void wheel(int code, long now) { key(code, true, now); key(code, false, now); }

    void mouse(int dx, int dy) { mx += dx; my += dy; }

    /** Chamado a cada ~8 ms enquanto está ligado. */
    void tick(long now) {
        for (int i = 0; i < fingers.length; i++) {
            Profile.Control c = profile.controls.get(i);
            Finger f = fingers[i];
            switch (c.type) {
                case Profile.TAP: if (f.down && f.release && now - f.since >= TAP_MIN_MS) { lift(i); f.release = false; } break;
                case Profile.STICK: stick(i, c, f, now); break;
                case Profile.AIM: aim(i, c, f, now); break;
                case Profile.SWIPE: swipe(i, c, f, now); break;
            }
        }
        mx = my = 0;
    }

    private void stick(int i, Profile.Control c, Finger f, long now) {
        int dx = (held.contains(c.keys[3]) ? 1 : 0) - (held.contains(c.keys[2]) ? 1 : 0);
        int dy = (held.contains(c.keys[1]) ? 1 : 0) - (held.contains(c.keys[0]) ? 1 : 0);
        if (dx == 0 && dy == 0) { lift(i); return; }
        // Primeiro encosta no centro e só depois arrasta: é assim que os analógicos de toque funcionam
        if (!f.down) { press(i, c.x * w, c.y * h, now); return; }
        float len = (float) Math.hypot(dx, dy), r = c.r * Math.min(w, h);
        float tx = c.x * w + dx / len * r, ty = c.y * h + dy / len * r, gx = tx - f.x, gy = ty - f.y, gap = (float) Math.hypot(gx, gy);
        if (gap < .5f) return;
        float step = Math.min(1, r * .5f / gap);
        shift(i, f.x + gx * step, f.y + gy * step);
    }

    private void aim(int i, Profile.Control c, Finger f, long now) {
        float cx = c.x * w, cy = c.y * h;
        if (mx == 0 && my == 0) {
            if (f.down && now - f.since > AIM_IDLE_MS) lift(i); // parado: solta e volta ao centro sem mexer a mira
            return;
        }
        float dx = mx * profile.sensitivity, dy = my * profile.sensitivity;
        float half = Math.min(w, h) * .3f;
        if (f.down && (Math.abs(f.x + dx - cx) > half || Math.abs(f.y + dy - cy) > half)) lift(i); // acabou o espaço: recomeça do centro
        if (!f.down) press(i, cx, cy, now);
        f.since = now;
        shift(i, f.x + dx, f.y + dy);
    }

    private void swipe(int i, Profile.Control c, Finger f, long now) {
        if (!f.down || f.dir < 0) return;
        float t = Math.min(1, (now - f.since) / (float) SWIPE_MS), d = c.r * Math.min(w, h) * t;
        shift(i, c.x * w + (f.dir == 3 ? d : f.dir == 2 ? -d : 0), c.y * h + (f.dir == 1 ? d : f.dir == 0 ? -d : 0));
        if (t >= 1) { lift(i); f.dir = -1; }
    }

    private void press(int i, float x, float y, long now) { Finger f = fingers[i]; f.down = true; f.x = clamp(x, w); f.y = clamp(y, h); f.since = now; out.down(i, f.x, f.y); }
    private void shift(int i, float x, float y) {
        Finger f = fingers[i];
        x = clamp(x, w); y = clamp(y, h);
        if (x == f.x && y == f.y) return;
        f.x = x; f.y = y; out.move(i, x, y);
    }
    private void lift(int i) { if (fingers[i].down) { fingers[i].down = false; out.up(i); } }
    private static float clamp(float v, int max) { return Math.max(0, Math.min(max - 1, v)); }
}
