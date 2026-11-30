package com.semlimites.screens;

import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.InputAdapter;
import com.badlogic.gdx.ScreenAdapter;
import com.badlogic.gdx.graphics.GL20;
import com.badlogic.gdx.graphics.OrthographicCamera;
import com.badlogic.gdx.graphics.g2d.BitmapFont;
import com.badlogic.gdx.graphics.g2d.GlyphLayout;
import com.badlogic.gdx.graphics.g2d.SpriteBatch;
import com.badlogic.gdx.graphics.glutils.ShapeRenderer;
import com.badlogic.gdx.math.Rectangle;
import com.badlogic.gdx.math.Vector3;
import com.badlogic.gdx.utils.viewport.FitViewport;
import com.semlimites.SemLimitesGame;

/**
 * Lobby. Só TREINAMENTO está ligado. Os demais botões aparecem como "EM BREVE" e não fazem nada, para não
 * fingir funcionalidade que ainda não existe. O personagem entrará no pedestal quando houver modelo aprovado.
 */
public class LobbyScreen extends ScreenAdapter {
    private static final String[] LABELS = {"JOGAR", "TREINAMENTO", "PERSONAGEM", "INVENTARIO", "ARMAS", "LOJA", "CONFIGURACOES"};
    private static final boolean[] AVAILABLE = {false, true, false, false, false, false, false};
    private static final int TRAINING = 1;

    private final SemLimitesGame game;
    private final OrthographicCamera cam = new OrthographicCamera();
    private final FitViewport viewport = new FitViewport(1280, 720, cam);
    private final ShapeRenderer shapes = new ShapeRenderer();
    private final SpriteBatch batch = new SpriteBatch();
    private final BitmapFont font = new BitmapFont();
    private final GlyphLayout glyph = new GlyphLayout();
    private final Rectangle[] buttons = new Rectangle[LABELS.length];
    private final Vector3 touch = new Vector3();

    private final InputAdapter input = new InputAdapter() {
        @Override
        public boolean touchUp(int screenX, int screenY, int pointer, int button) {
            touch.set(screenX, screenY, 0f);
            viewport.unproject(touch);
            for (int i = 0; i < buttons.length; i++) {
                if (AVAILABLE[i] && buttons[i].contains(touch.x, touch.y)) {
                    if (i == TRAINING) game.showTraining();
                    return true;
                }
            }
            return true;
        }
    };

    public LobbyScreen(SemLimitesGame game) {
        this.game = game;
        for (int i = 0; i < LABELS.length; i++) {
            buttons[i] = new Rectangle(70f, 500f - i * 80f, 380f, 62f);
        }
    }

    @Override
    public void show() {
        Gdx.input.setInputProcessor(input);
    }

    @Override
    public void resize(int width, int height) {
        viewport.update(width, height, true);
    }

    @Override
    public void render(float delta) {
        Gdx.gl.glClearColor(0.03f, 0.03f, 0.04f, 1f);
        Gdx.gl.glClear(GL20.GL_COLOR_BUFFER_BIT);
        viewport.apply();
        shapes.setProjectionMatrix(cam.combined);
        batch.setProjectionMatrix(cam.combined);

        shapes.begin(ShapeRenderer.ShapeType.Filled);
        // Pedestal de apresentação do personagem (lugar reservado)
        shapes.setColor(0.10f, 0.11f, 0.13f, 1f);
        shapes.ellipse(820f, 120f, 360f, 90f, 64);
        shapes.setColor(0.94f, 0.80f, 0.12f, 1f);
        shapes.rect(40f, 690f, 480f, 4f);
        for (int i = 0; i < buttons.length; i++) {
            Rectangle b = buttons[i];
            if (AVAILABLE[i]) {
                shapes.setColor(0.94f, 0.80f, 0.12f, 1f);
            } else {
                shapes.setColor(0.14f, 0.14f, 0.16f, 1f);
            }
            shapes.rect(b.x, b.y, b.width, b.height);
        }
        shapes.end();

        batch.begin();
        font.getData().setScale(3.2f);
        font.setColor(1f, 1f, 1f, 1f);
        font.draw(batch, "SEM LIMITES", 70f, 660f);
        font.getData().setScale(1.5f);
        font.setColor(0.8f, 0.8f, 0.8f, 1f);
        font.draw(batch, "BATTLE ROYALE", 70f, 640f);
        font.getData().setScale(1.6f);
        for (int i = 0; i < buttons.length; i++) {
            Rectangle b = buttons[i];
            font.setColor(AVAILABLE[i] ? new com.badlogic.gdx.graphics.Color(0.05f, 0.05f, 0.05f, 1f)
                    : new com.badlogic.gdx.graphics.Color(0.5f, 0.5f, 0.5f, 1f));
            drawCentered(LABELS[i], b);
        }
        font.getData().setScale(1.2f);
        font.setColor(0.6f, 0.6f, 0.6f, 1f);
        font.draw(batch, "Personagem definitivo: aguardando modelo aprovado", 820f, 260f);
        batch.end();
    }

    private void drawCentered(String text, Rectangle r) {
        glyph.setText(font, text);
        font.draw(batch, text, r.x + (r.width - glyph.width) / 2f, r.y + (r.height + glyph.height) / 2f);
    }

    @Override
    public void hide() {
        Gdx.input.setInputProcessor(null);
    }

    @Override
    public void dispose() {
        shapes.dispose();
        batch.dispose();
        font.dispose();
    }
}
