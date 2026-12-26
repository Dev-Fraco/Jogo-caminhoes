package com.flexonix.tecladomouse;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.List;

/** Controles de um jogo. Posições de 0 a 1, relativas à tela, para valer em qualquer resolução. */
final class Profile {
    static final int TAP = 0, STICK = 1, AIM = 2, SWIPE = 3;

    static final class Control {
        int type; float x, y;
        float r; // raio relativo à altura da tela (só analógico e deslizar)
        int[] keys; // TAP: 1 tecla. STICK e SWIPE: cima, baixo, esquerda, direita. AIM: nenhuma.
        Control(int type, float x, float y, float r, int... keys) { this.type = type; this.x = x; this.y = y; this.r = r; this.keys = keys; }
    }

    final List<Control> controls = new ArrayList<>();
    float sensitivity = 1f;

    Profile add(int type, double x, double y, double r, int... keys) { controls.add(new Control(type, (float) x, (float) y, (float) r, keys)); return this; }

    /** O mouse só é tomado do Android se o perfil usa mira ou botões dele. */
    boolean usesMouse() {
        for (Control c : controls) { if (c.type == AIM) return true; for (int k : c.keys) if (Keys.isMouse(k)) return true; }
        return false;
    }

    String toJson() {
        try {
            JSONArray list = new JSONArray();
            for (Control c : controls) {
                JSONArray keys = new JSONArray();
                for (int k : c.keys) keys.put(k);
                list.put(new JSONObject().put("t", c.type).put("x", (double) c.x).put("y", (double) c.y).put("r", (double) c.r).put("k", keys));
            }
            return new JSONObject().put("s", (double) sensitivity).put("c", list).toString();
        } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    static Profile fromJson(String json) {
        Profile p = new Profile();
        try {
            JSONObject o = new JSONObject(json);
            p.sensitivity = (float) o.optDouble("s", 1);
            JSONArray list = o.getJSONArray("c");
            for (int i = 0; i < list.length(); i++) {
                JSONObject c = list.getJSONObject(i);
                JSONArray k = c.getJSONArray("k");
                int[] keys = new int[k.length()];
                for (int j = 0; j < keys.length; j++) keys[j] = k.getInt(j);
                p.add(c.getInt("t"), c.getDouble("x"), c.getDouble("y"), c.getDouble("r"), keys);
            }
        } catch (JSONException e) { return new Profile(); }
        return p;
    }

    static Profile shooter() {
        return new Profile()
            .add(STICK, .17, .70, .16, Keys.W, Keys.S, Keys.A, Keys.D)
            .add(AIM, .62, .42, 0)
            .add(TAP, .86, .66, 0, Keys.MOUSE_LEFT)
            .add(TAP, .93, .42, 0, Keys.MOUSE_RIGHT)
            .add(TAP, .94, .60, 0, Keys.SPACE)
            .add(TAP, .88, .88, 0, Keys.C)
            .add(TAP, .76, .88, 0, Keys.R)
            .add(TAP, .66, .62, 0, Keys.F);
    }
    static Profile action() {
        return new Profile()
            .add(STICK, .17, .70, .16, Keys.W, Keys.S, Keys.A, Keys.D)
            .add(TAP, .90, .80, 0, Keys.SPACE)
            .add(TAP, .78, .85, 0, Keys.Q)
            .add(TAP, .81, .64, 0, Keys.E)
            .add(TAP, .91, .54, 0, Keys.R);
    }
    static Profile runner() { return new Profile().add(SWIPE, .5, .6, .15, Keys.UP, Keys.DOWN, Keys.LEFT, Keys.RIGHT).add(TAP, .5, .45, 0, Keys.SPACE); }
}
