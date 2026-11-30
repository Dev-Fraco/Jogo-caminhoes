package com.semlimites.desktop;

import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.Files;
import com.badlogic.gdx.backends.lwjgl3.Lwjgl3Application;
import com.badlogic.gdx.backends.lwjgl3.Lwjgl3ApplicationConfiguration;
import com.badlogic.gdx.graphics.Pixmap;
import com.badlogic.gdx.utils.ScreenUtils;
import com.semlimites.SemLimitesGame;
import com.semlimites.screens.TrainingScreen;

/**
 * Execução no computador (desenvolvimento e testes). Com a propriedade {@code smoke.seconds} definida, o jogo
 * roda esse tempo e fecha sozinho, salvando uma captura em {@code smoke.shot} (PNG) e {@code smoke.screen}
 * (lobby ou training), para verificar que a tela abre e desenha.
 */
public final class DesktopLauncher {
    public static void main(String[] args) {
        Lwjgl3ApplicationConfiguration config = new Lwjgl3ApplicationConfiguration();
        config.setTitle("SEM LIMITES - BATTLE ROYALE");
        config.setWindowedMode(1280, 720);
        config.useVsync(true);
        config.setForegroundFPS(60);

        String smoke = System.getProperty("smoke.seconds");
        final float smokeSeconds = smoke == null ? -1f : Float.parseFloat(smoke);
        final String shotPath = System.getProperty("smoke.shot", "smoke.png");
        final String startScreen = System.getProperty("smoke.screen", "lobby");

        SemLimitesGame game = new SemLimitesGame() {
            private float elapsed;
            private boolean shotTaken;
            private int shotsDone;

            @Override
            public void create() {
                super.create();
                if (startScreen.equals("training")) showTraining();
            }

            @Override
            public void render() {
                super.render();
                if (smokeSeconds < 0f) return;
                elapsed += Gdx.graphics.getDeltaTime();
                if (startScreen.equals("training") && getScreen() instanceof TrainingScreen
                        && shotsDone < 4 && elapsed > 1f + shotsDone * 0.5f) {
                    shotsDone++;
                    System.out.println("SMOKE tiro " + shotsDone + ": " + ((TrainingScreen) getScreen()).smokeShot());
                }
                if (!shotTaken && elapsed >= smokeSeconds - 0.2f) {
                    shotTaken = true;
                    Pixmap pm = ScreenUtils.getFrameBufferPixmap(0, 0, Gdx.graphics.getBackBufferWidth(), Gdx.graphics.getBackBufferHeight());
                    Pixmap upright = flipped(pm);
                    pm.dispose();
                    com.badlogic.gdx.graphics.PixmapIO.writePNG(Gdx.files.absolute(shotPath), upright);
                    upright.dispose();
                }
                if (elapsed >= smokeSeconds) Gdx.app.exit();
            }
        };
        new Lwjgl3Application(game, config);
    }

    /** O framebuffer do OpenGL vem de baixo para cima; a captura precisa ficar na ordem da tela. */
    static Pixmap flipped(Pixmap src) {
        int w = src.getWidth(), h = src.getHeight();
        Pixmap dst = new Pixmap(w, h, src.getFormat());
        for (int y = 0; y < h; y++) {
            dst.drawPixmap(src, 0, y, 0, h - 1 - y, w, 1);
        }
        return dst;
    }
}
