package com.flexonix.tecladomouse;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;

/** Desenha os controles sobre o jogo e, no modo de edição, deixa mover, criar e trocar teclas. */
final class EditorView extends FrameLayout {
    interface Host { void close(boolean save); void learn(boolean on); void quit(); }

    final Profile profile;
    private final boolean editing;
    private final Host host;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final int[] origin = new int[2];
    private Profile.Control picked;
    private int slot = -1; // qual tecla do controle está sendo aprendida
    private float grabX, grabY;
    private final LinearLayout bar;

    EditorView(Context c, Profile p, boolean editing, Host host) {
        super(c);
        this.profile = p; this.editing = editing; this.host = host;
        setWillNotDraw(false);
        bar = Ui.box(c, true);
        if (!editing) return;
        setBackgroundColor(0x99000000);
        bar.setPadding(Ui.dp(c, 12), Ui.dp(c, 8), Ui.dp(c, 12), Ui.dp(c, 8));
        bar.setBackground(Ui.shape(c, Ui.BG, 16));
        bar.setClickable(true);
        LayoutParams at = new LayoutParams(-2, -2, Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        at.setMargins(Ui.dp(c, 12), Ui.dp(c, 12), Ui.dp(c, 12), Ui.dp(c, 12));
        addView(bar, at);
        drawBar();
    }

    // ----- barra de ferramentas -----
    private void drawBar() {
        Context c = getContext();
        bar.removeAllViews();
        TextView tip = Ui.text(c, tip(), 14, Ui.INK, false);
        tip.setPadding(0, 0, 0, Ui.dp(c, 8));
        bar.addView(tip);
        LinearLayout row = Ui.box(c, false);
        if (slot >= 0) {
            button(row, "Clique esquerdo", false, () -> learned(Keys.MOUSE_LEFT));
            button(row, "Clique direito", false, () -> learned(Keys.MOUSE_RIGHT));
            button(row, "Cancelar", false, () -> { stopLearning(); drawBar(); });
        } else if (picked != null) {
            if (picked.type != Profile.AIM) button(row, picked.keys.length > 1 ? "Trocar teclas" : "Trocar tecla", true, () -> learn(0));
            if (picked.type == Profile.STICK || picked.type == Profile.SWIPE) {
                button(row, "Menor", false, () -> resize(-.02f));
                button(row, "Maior", false, () -> resize(.02f));
            }
            button(row, "Apagar", false, () -> { profile.controls.remove(picked); pick(null); });
            button(row, "Voltar", false, () -> pick(null));
        } else {
            button(row, "Salvar e jogar", true, () -> host.close(true));
            button(row, "+ Botão", false, () -> create(new Profile.Control(Profile.TAP, .5f, .5f, 0, 0)));
            button(row, "+ Analógico", false, () -> create(new Profile.Control(Profile.STICK, .2f, .65f, .16f, Keys.W, Keys.S, Keys.A, Keys.D)));
            if (!has(Profile.AIM)) button(row, "+ Mira do mouse", false, () -> create(new Profile.Control(Profile.AIM, .6f, .45f, 0)));
            button(row, "+ Deslizar", false, () -> create(new Profile.Control(Profile.SWIPE, .5f, .6f, .15f, Keys.UP, Keys.DOWN, Keys.LEFT, Keys.RIGHT)));
            button(row, "Mover barra", false, () -> { LayoutParams at = (LayoutParams) bar.getLayoutParams(); at.gravity ^= Gravity.TOP ^ Gravity.BOTTOM; bar.setLayoutParams(at); });
            button(row, "Descartar", false, () -> host.close(false));
            button(row, "Encerrar", false, host::quit);
        }
        HorizontalScrollView scroll = new HorizontalScrollView(c);
        scroll.addView(row);
        bar.addView(scroll);
        if (slot < 0 && (picked != null ? picked.type == Profile.AIM : has(Profile.AIM))) {
            TextView label = Ui.text(c, sens(), 14, Ui.INK, false);
            SeekBar seek = new SeekBar(c);
            seek.setMax(58); // 0,1 a 3,0
            seek.setProgress(Math.round(profile.sensitivity * 20) - 2);
            seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
                @Override public void onProgressChanged(SeekBar s, int v, boolean user) { profile.sensitivity = (v + 2) / 20f; label.setText(sens()); }
                @Override public void onStartTrackingTouch(SeekBar s) {}
                @Override public void onStopTrackingTouch(SeekBar s) {}
            });
            LinearLayout line = Ui.box(c, false);
            line.setGravity(Gravity.CENTER_VERTICAL);
            line.addView(label, Ui.lp(c, 170, -2, 0, 0, 0));
            line.addView(seek, Ui.lp(c, 220, 44, 0, 0, 0));
            bar.addView(line);
        }
        invalidate();
    }
    private String sens() { return String.format(java.util.Locale.getDefault(), "Velocidade da mira: %.2f", profile.sensitivity); }
    private String tip() {
        if (slot >= 0) {
            String[] ways = {"para cima", "para baixo", "para a esquerda", "para a direita"};
            return picked.keys.length > 1 ? "Aperte a tecla " + ways[slot] : "Aperte uma tecla ou um botão do mouse";
        }
        if (picked == null) return "Arraste cada círculo para cima do botão do jogo. Toque num círculo para mudar a tecla.";
        return picked.type == Profile.AIM ? "Coloque a mira numa área livre, longe dos botões do jogo." : "Arraste para mover.";
    }
    private void button(LinearLayout row, String s, boolean main, Runnable r) { row.addView(Ui.button(getContext(), s, main, r), Ui.lp(getContext(), -2, -2, 0, row.getChildCount() == 0 ? 0 : 8, 0)); }
    private boolean has(int type) { for (Profile.Control c : profile.controls) if (c.type == type) return true; return false; }

    private void create(Profile.Control c) { profile.controls.add(c); pick(c); if (c.type == Profile.TAP) learn(0); }
    private void pick(Profile.Control c) { stopLearning(); picked = c; drawBar(); }
    private void resize(float by) { picked.r = Math.max(.06f, Math.min(.4f, picked.r + by)); invalidate(); }
    private void learn(int which) { slot = which; host.learn(true); drawBar(); }
    private void stopLearning() { if (slot >= 0) { slot = -1; host.learn(false); } }
    void learned(int code) {
        if (slot < 0 || picked == null) return;
        picked.keys[slot] = code;
        if (slot + 1 < picked.keys.length) learn(slot + 1); else { stopLearning(); pick(null); }
    }

    // ----- toque e desenho -----
    private float radius(Profile.Control c) {
        int d = Ui.dp(getContext(), 24);
        return c.type == Profile.STICK || c.type == Profile.SWIPE ? Math.max(d, c.r * Math.min(getWidth(), getHeight())) : d;
    }
    // As posições são da tela inteira; a janela pode começar um pouco depois (câmera, barras)
    private float px(Profile.Control c) { return c.x * getWidth() - origin[0]; }
    private float py(Profile.Control c) { return c.y * getHeight() - origin[1]; }

    @Override public boolean onTouchEvent(MotionEvent e) {
        if (!editing) return false;
        float x = e.getX(), y = e.getY();
        if (e.getAction() == MotionEvent.ACTION_DOWN) {
            if (slot >= 0) return true;
            Profile.Control best = null;
            for (Profile.Control c : profile.controls) // na sobreposição, o menor ganha
                if (Math.hypot(px(c) - x, py(c) - y) <= radius(c) + Ui.dp(getContext(), 6) && (best == null || radius(c) < radius(best))) best = c;
            pick(best);
            if (best != null) { grabX = px(best) - x; grabY = py(best) - y; }
        } else if (e.getAction() == MotionEvent.ACTION_MOVE && picked != null && slot < 0) {
            picked.x = Math.max(.01f, Math.min(.99f, (x + grabX + origin[0]) / getWidth()));
            picked.y = Math.max(.01f, Math.min(.99f, (y + grabY + origin[1]) / getHeight()));
            bar.setVisibility(INVISIBLE); // libera a vista enquanto arrasta
            invalidate();
        } else if (e.getAction() == MotionEvent.ACTION_UP || e.getAction() == MotionEvent.ACTION_CANCEL) bar.setVisibility(VISIBLE);
        return true;
    }
    @Override protected void onDraw(Canvas g) {
        getLocationOnScreen(origin);
        paint.setTextAlign(Paint.Align.CENTER);
        for (Profile.Control c : profile.controls) {
            float x = px(c), y = py(c), r = radius(c);
            if (c.type == Profile.AIM && !editing) continue; // a mira não precisa de dica
            paint.setStyle(Paint.Style.FILL); paint.setColor(c == picked ? 0xDDFF7A59 : 0xAA10201C); g.drawCircle(x, y, r, paint);
            paint.setStyle(Paint.Style.STROKE); paint.setStrokeWidth(Ui.dp(getContext(), 2)); paint.setColor(Ui.INK); g.drawCircle(x, y, r, paint);
            if (c.type == Profile.AIM) label(g, "Mira", x, y, r);
            else if (c.keys.length == 1) label(g, Keys.name(c.keys[0]), x, y, r);
            else {
                float d = r * .62f, s = r * .42f;
                label(g, Keys.name(c.keys[0]), x, y - d, s); label(g, Keys.name(c.keys[1]), x, y + d, s);
                label(g, Keys.name(c.keys[2]), x - d, y, s); label(g, Keys.name(c.keys[3]), x + d, y, s);
            }
        }
    }
    private void label(Canvas g, String s, float x, float y, float r) {
        paint.setStyle(Paint.Style.FILL); paint.setColor(Ui.INK); paint.setFakeBoldText(true);
        paint.setTextSize(Ui.dp(getContext(), 16));
        float max = r * 1.75f, w = paint.measureText(s);
        if (w > max) paint.setTextSize(paint.getTextSize() * max / w);
        g.drawText(s, x, y - (paint.ascent() + paint.descent()) / 2, paint);
    }
}
