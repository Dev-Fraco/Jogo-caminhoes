package com.flexonix.tecladomouse;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Peças de tela usadas pelo app e pela janela sobre o jogo. */
final class Ui {
    static final int BG = 0xFF10201C, CARD = 0xFF1D3630, INK = 0xFFF4EFE2, SOFT = 0xFFB5C7BF, ACCENT = 0xFFFF7A59, DARK = 0xFF10201C;
    static int dp(Context c, float v) { return Math.round(v * c.getResources().getDisplayMetrics().density); }

    static GradientDrawable shape(Context c, int color, float radius) { GradientDrawable g = new GradientDrawable(); g.setColor(color); g.setCornerRadius(dp(c, radius)); return g; }
    static TextView text(Context c, String s, float size, int color, boolean bold) {
        TextView t = new TextView(c);
        t.setText(s); t.setTextSize(size); t.setTextColor(color);
        if (bold) t.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return t;
    }
    static TextView button(Context c, String s, boolean main, Runnable r) {
        TextView t = text(c, s, 15, main ? DARK : INK, true);
        t.setGravity(Gravity.CENTER); t.setMinHeight(dp(c, 48)); t.setPadding(dp(c, 16), dp(c, 8), dp(c, 16), dp(c, 8));
        t.setBackground(new RippleDrawable(ColorStateList.valueOf(0x44FFFFFF), shape(c, main ? ACCENT : 0xFF31524A, 12), null));
        t.setClickable(true); t.setFocusable(true); t.setOnClickListener(v -> r.run());
        return t;
    }
    static LinearLayout box(Context c, boolean vertical, View... kids) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(vertical ? LinearLayout.VERTICAL : LinearLayout.HORIZONTAL);
        for (View k : kids) l.addView(k);
        return l;
    }
    static LinearLayout.LayoutParams lp(Context c, int w, int h, float weight, int left, int top) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(w < 0 ? w : dp(c, w), h < 0 ? h : dp(c, h), weight);
        p.leftMargin = dp(c, left); p.topMargin = dp(c, top);
        return p;
    }

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("perfis", Context.MODE_PRIVATE); }
    static Profile load(Context c, String pkg) { String j = prefs(c).getString(pkg, null); return j == null ? null : Profile.fromJson(j); }
    static void save(Context c, String pkg, Profile p) { prefs(c).edit().putString(pkg, p.toJson()).apply(); }
    private Ui() {}
}
