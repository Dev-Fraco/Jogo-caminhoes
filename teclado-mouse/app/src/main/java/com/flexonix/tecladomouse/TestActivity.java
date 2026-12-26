package com.flexonix.tecladomouse;

import android.app.Activity;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;

/** Tela de treino: mostra os dedos que o teclado e o mouse estão criando. */
public class TestActivity extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams p = getWindow().getAttributes();
            p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(p);
        }
        setContentView(new View(this) {
            final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            MotionEvent last;
            @Override public boolean onTouchEvent(MotionEvent e) {
                if (last != null) last.recycle();
                last = MotionEvent.obtain(e);
                if (BuildConfig.DEBUG) {
                    StringBuilder s = new StringBuilder(MotionEvent.actionToString(e.getAction()));
                    for (int i = 0; i < e.getPointerCount(); i++) s.append(" ").append(e.getPointerId(i)).append(":").append((int) e.getX(i)).append(",").append((int) e.getY(i));
                    Log.i("TesteToque", s.toString());
                }
                invalidate();
                return true;
            }
            @Override protected void onDraw(Canvas g) {
                paint.setColor(Ui.INK); paint.setTextAlign(Paint.Align.CENTER); paint.setTextSize(Ui.dp(getContext(), 18));
                g.drawText("Aperte W, A, S, D, espaço, mexa o mouse e clique", getWidth() / 2f, Ui.dp(getContext(), 40), paint);
                if (last == null) return;
                boolean up = last.getActionMasked() == MotionEvent.ACTION_UP || last.getActionMasked() == MotionEvent.ACTION_CANCEL;
                int gone = last.getActionMasked() == MotionEvent.ACTION_POINTER_UP ? last.getActionIndex() : -1;
                paint.setColor(Ui.ACCENT);
                if (!up) for (int i = 0; i < last.getPointerCount(); i++) if (i != gone) g.drawCircle(last.getX(i), last.getY(i), Ui.dp(getContext(), 22), paint);
            }
        });
    }
    @Override public void onWindowFocusChanged(boolean focus) {
        if (focus) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }
}
