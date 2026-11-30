package com.semlimites.screens;

import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.InputAdapter;
import com.badlogic.gdx.ScreenAdapter;
import com.badlogic.gdx.graphics.Color;
import com.badlogic.gdx.graphics.GL20;
import com.badlogic.gdx.graphics.OrthographicCamera;
import com.badlogic.gdx.graphics.PerspectiveCamera;
import com.badlogic.gdx.graphics.g2d.BitmapFont;
import com.badlogic.gdx.graphics.g2d.GlyphLayout;
import com.badlogic.gdx.graphics.g3d.ModelBatch;
import com.badlogic.gdx.graphics.g2d.SpriteBatch;
import com.badlogic.gdx.graphics.g3d.Environment;
import com.badlogic.gdx.graphics.g3d.Model;
import com.badlogic.gdx.graphics.g3d.ModelInstance;
import com.badlogic.gdx.graphics.g3d.attributes.ColorAttribute;
import com.badlogic.gdx.graphics.g3d.environment.DirectionalLight;
import com.badlogic.gdx.graphics.g3d.utils.ModelBuilder;
import com.badlogic.gdx.graphics.g3d.Material;
import com.badlogic.gdx.graphics.VertexAttributes;
import com.badlogic.gdx.graphics.glutils.ShapeRenderer;
import com.badlogic.gdx.math.Intersector;
import com.badlogic.gdx.math.MathUtils;
import com.badlogic.gdx.math.collision.Ray;
import com.badlogic.gdx.math.Rectangle;
import com.badlogic.gdx.math.Vector2;
import com.badlogic.gdx.math.Vector3;
import com.badlogic.gdx.math.collision.BoundingBox;
import com.badlogic.gdx.utils.Array;
import com.semlimites.SemLimitesGame;
import com.semlimites.camera.ThirdPersonRig;
import com.semlimites.input.VirtualJoystick;
import com.semlimites.training.TrainingBot;
import com.semlimites.weapons.WeaponSpec;
import com.semlimites.weapons.WeaponState;

/**
 * Sala de treinamento jogável: andar com o analógico, girar a câmera arrastando a metade direita, atirar com
 * o botão FOGO, recarregar com RECARREGAR, voltar ao lobby. Geometria do cenário, do bot e dos tiros é
 * TEMPORÁRIA (caixas e cápsula para colisão e teste); o personagem definitivo ainda não foi aprovado.
 */
public class TrainingScreen extends ScreenAdapter {
    private static final float EYE_M = 1.5f;
    private static final float MOVE_MS = 4.0f;
    private static final float ARENA_HALF_M = 28f;
    private static final float BOT_Z_M = 20f;
    private static final float LOOK_SENS = 0.18f;
    private static final float POPUP_S = 1.2f;

    private final SemLimitesGame game;
    private final PerspectiveCamera world = new PerspectiveCamera(67f, 1280f, 720f);
    private final OrthographicCamera hud = new OrthographicCamera();
    private final Environment env = new Environment();
    private final ModelBatch modelBatch = new ModelBatch();
    private final ShapeRenderer shapes = new ShapeRenderer();
    private final SpriteBatch batch = new SpriteBatch();
    private final BitmapFont font = new BitmapFont();
    private final GlyphLayout glyph = new GlyphLayout();

    private final Model floorModel, wallModel, markerModel, coverModel, botModel;
    private final Array<ModelInstance> scene = new Array<>();
    private final ModelInstance botInstance;

    private final ThirdPersonRig rig = new ThirdPersonRig();
    private final VirtualJoystick joystick = new VirtualJoystick(110f, 0.15f);
    private final WeaponState weapon = new WeaponState(WeaponSpec.trainingRifle());
    private final TrainingBot bot = new TrainingBot();

    private final Vector3 player = new Vector3(0f, 0f, 0f);
    private final Vector3 pivot = new Vector3();
    private final Vector3 camPos = new Vector3();
    private final Vector3 fwd = new Vector3();
    private final Vector3 right = new Vector3();
    private final Vector3 flatFwd = new Vector3();
    private final Vector3 tmp = new Vector3();
    private final Vector3 hitPoint = new Vector3();
    private final Vector3 projected = new Vector3();
    private final Ray ray = new Ray();
    private final BoundingBox botBounds = new BoundingBox(
            new Vector3(-0.4f, 0f, BOT_Z_M - 0.4f), new Vector3(0.4f, TrainingBot.HEIGHT_M, BOT_Z_M + 0.4f));

    private final Rectangle backBtn = new Rectangle(20f, 0f, 170f, 52f);
    private final Rectangle fireBtn = new Rectangle();
    private final Rectangle reloadBtn = new Rectangle();
    private final Vector2 joyCenter = new Vector2();
    private final Vector2 joyKnob = new Vector2();

    private int joyPointer = -1, lookPointer = -1;
    private float lookLastX, lookLastY;

    private final Array<Popup> popups = new Array<>();
    private String lastInfo = "";

    private static final class Popup {
        final String text;
        final Vector3 at;
        float timeS = POPUP_S;

        Popup(String text, Vector3 at) {
            this.text = text;
            this.at = new Vector3(at);
        }
    }

    private final InputAdapter input = new InputAdapter() {
        @Override
        public boolean touchDown(int x, int y, int pointer, int button) {
            float sy = Gdx.graphics.getHeight() - y;
            if (backBtn.contains(x, sy)) {
                game.showLobby();
                return true;
            }
            if (inCircle(x, sy, fireBtn)) {
                if (weapon.tryFire()) onShot();
                firePointer = pointer;
                return true;
            }
            if (inRect(x, sy, reloadBtn)) {
                weapon.startReload();
                return true;
            }
            if (x < Gdx.graphics.getWidth() * 0.5f && joyPointer == -1) {
                joyPointer = pointer;
                joyCenter.set(x, sy);
                return true;
            }
            if (x >= Gdx.graphics.getWidth() * 0.5f && lookPointer == -1) {
                lookPointer = pointer;
                lookLastX = x;
                lookLastY = sy;
            }
            return true;
        }

        @Override
        public boolean touchDragged(int x, int y, int pointer) {
            float sy = Gdx.graphics.getHeight() - y;
            if (pointer == joyPointer) {
                joyKnob.set(x, sy);
                joystick.setOffset(x - joyCenter.x, sy - joyCenter.y);
            } else if (pointer == lookPointer) {
                rig.rotate((x - lookLastX) * LOOK_SENS, -(sy - lookLastY) * LOOK_SENS);
                lookLastX = x;
                lookLastY = sy;
            }
            return true;
        }

        @Override
        public boolean touchUp(int x, int y, int pointer, int button) {
            if (pointer == joyPointer) {
                joyPointer = -1;
                joystick.reset();
            }
            if (pointer == lookPointer) lookPointer = -1;
            if (pointer == firePointer) firePointer = -1;
            return true;
        }
    };
    private int firePointer = -1;

    public TrainingScreen(SemLimitesGame game) {
        this.game = game;
        env.set(new ColorAttribute(ColorAttribute.AmbientLight, 0.45f, 0.45f, 0.48f, 1f));
        env.add(new DirectionalLight().set(0.85f, 0.82f, 0.75f, -0.4f, -1f, -0.35f));

        ModelBuilder mb = new ModelBuilder();
        long attrs = VertexAttributes.Usage.Position | VertexAttributes.Usage.Normal;
        floorModel = mb.createBox(60f, 0.1f, 60f, new Material(ColorAttribute.createDiffuse(0.30f, 0.33f, 0.28f, 1f)), attrs);
        wallModel = mb.createBox(60f, 3f, 0.5f, new Material(ColorAttribute.createDiffuse(0.42f, 0.42f, 0.40f, 1f)), attrs);
        markerModel = mb.createBox(0.4f, 0.03f, 1.6f, new Material(ColorAttribute.createDiffuse(0.9f, 0.75f, 0.1f, 1f)), attrs);
        coverModel = mb.createBox(2.4f, 1.2f, 0.7f, new Material(ColorAttribute.createDiffuse(0.36f, 0.27f, 0.18f, 1f)), attrs);
        botModel = mb.createCapsule(0.35f, 1.1f, 16, new Material(ColorAttribute.createDiffuse(0.55f, 0.2f, 0.18f, 1f)), attrs);

        scene.add(new ModelInstance(floorModel, 0f, -0.05f, 0f));
        scene.add(new ModelInstance(wallModel, 0f, 1.5f, -30f));
        scene.add(new ModelInstance(wallModel, 0f, 1.5f, 30f));
        ModelInstance west = new ModelInstance(wallModel, -30f, 1.5f, 0f);
        west.transform.rotate(Vector3.Y, 90f);
        scene.add(west);
        ModelInstance east = new ModelInstance(wallModel, 30f, 1.5f, 0f);
        east.transform.rotate(Vector3.Y, 90f);
        scene.add(east);
        for (float d = 10f; d <= 50f; d += 10f) {
            scene.add(new ModelInstance(markerModel, -2f, 0.02f, d));
            scene.add(new ModelInstance(markerModel, 2f, 0.02f, d));
        }
        scene.add(new ModelInstance(coverModel, -6f, 0.6f, 8f));
        scene.add(new ModelInstance(coverModel, 6f, 0.6f, 12f));
        scene.add(new ModelInstance(coverModel, -4f, 0.6f, 34f));

        botInstance = new ModelInstance(botModel, 0f, 0.9f, BOT_Z_M);
        scene.add(botInstance);

        world.near = 0.1f;
        world.far = 200f;
    }

    @Override
    public void show() {
        Gdx.input.setInputProcessor(input);
    }

    @Override
    public void resize(int width, int height) {
        world.viewportWidth = width;
        world.viewportHeight = height;
        world.update();
        hud.setToOrtho(false, width, height);
        float s = Math.min(width, height);
        fireBtn.set(width - 180f, 40f, 130f, 130f);
        reloadBtn.set(width - 180f, 200f, 130f, 60f);
        backBtn.set(20f, height - 72f, 170f, 52f);
    }

    @Override
    public void render(float delta) {
        float dt = Math.min(delta, 0.05f);
        update(dt);

        Gdx.gl.glViewport(0, 0, Gdx.graphics.getWidth(), Gdx.graphics.getHeight());
        Gdx.gl.glClearColor(0.42f, 0.58f, 0.74f, 1f);
        Gdx.gl.glClear(GL20.GL_COLOR_BUFFER_BIT | GL20.GL_DEPTH_BUFFER_BIT);
        Gdx.gl.glEnable(GL20.GL_DEPTH_TEST);

        pivot.set(player).add(0f, EYE_M, 0f);
        rig.cameraPosition(pivot, camPos);
        world.position.set(camPos);
        rig.forward(fwd);
        world.direction.set(fwd);
        world.up.set(0f, 1f, 0f);
        world.update();

        modelBatch.begin(world);
        modelBatch.render(scene, env);
        modelBatch.end();

        Gdx.gl.glDisable(GL20.GL_DEPTH_TEST);
        drawHud();
    }

    private void update(float dt) {
        weapon.update(dt);
        if (joyPointer != -1 && (joystick.x() != 0f || joystick.y() != 0f)) {
            rig.forwardFlat(flatFwd);
            rig.rightFlat(right);
            tmp.set(right).scl(joystick.x()).mulAdd(flatFwd, joystick.y()).nor();
            float speed = MOVE_MS * Math.min(1f, (float) Math.sqrt(joystick.x() * joystick.x() + joystick.y() * joystick.y()));
            player.mulAdd(tmp, speed * dt);
            player.x = MathUtils.clamp(player.x, -ARENA_HALF_M, ARENA_HALF_M);
            player.z = MathUtils.clamp(player.z, -ARENA_HALF_M, ARENA_HALF_M);
        }
        for (int i = popups.size - 1; i >= 0; i--) {
            popups.get(i).timeS -= dt;
            if (popups.get(i).timeS <= 0f) popups.removeIndex(i);
        }
    }

    /** Dispara uma vez, como o botão FOGO (só para o teste automático do desktop). Devolve o placar. */
    public String smokeShot() {
        if (weapon.tryFire()) onShot();
        return "acertos=" + bot.hits() + " dano=" + (int) bot.totalDamage() + " cabecas=" + bot.headshots()
                + " ultimo=" + lastInfo;
    }

    /** Tiro do botão FOGO: raio do centro da câmera, contra o bot. */
    private void onShot() {
        world.direction.set(fwd);
        ray.set(camPos, fwd);
        if (Intersector.intersectRayBounds(ray, botBounds, hitPoint)) {
            float damage = bot.hit(weapon.spec().damage, hitPoint.y);
            TrainingBot.Region region = bot.lastRegion();
            popups.add(new Popup(region.label + " -" + (int) damage, hitPoint));
            lastInfo = "ULTIMO: " + region.label + " -" + (int) damage;
        } else {
            lastInfo = "ERROU";
        }
    }

    private void drawHud() {
        int w = Gdx.graphics.getWidth(), h = Gdx.graphics.getHeight();
        hud.update();
        shapes.setProjectionMatrix(hud.combined);
        shapes.begin(ShapeRenderer.ShapeType.Filled);
        shapes.setColor(0f, 0f, 0f, 0.5f);
        shapes.rect(backBtn.x, backBtn.y, backBtn.width, backBtn.height);
        shapes.rect(reloadBtn.x, reloadBtn.y, reloadBtn.width, reloadBtn.height);
        shapes.setColor(0.8f, 0.2f, 0.15f, 0.7f);
        shapes.ellipse(fireBtn.x, fireBtn.y, fireBtn.width, fireBtn.height, 48);
        if (joyPointer != -1) {
            shapes.setColor(1f, 1f, 1f, 0.25f);
            shapes.ellipse(joyCenter.x - 110f, joyCenter.y - 110f, 220f, 220f, 48);
            shapes.setColor(1f, 1f, 1f, 0.6f);
            shapes.ellipse(joyKnob.x - 30f, joyKnob.y - 30f, 60f, 60f, 24);
        }
        // Mira central
        shapes.setColor(1f, 1f, 1f, 0.9f);
        shapes.rect(w / 2f - 12f, h / 2f - 1f, 24f, 2f);
        shapes.rect(w / 2f - 1f, h / 2f - 12f, 2f, 24f);
        shapes.end();

        batch.setProjectionMatrix(hud.combined);
        batch.begin();
        font.getData().setScale(1.4f);
        font.setColor(Color.WHITE);
        drawCentered("VOLTAR", backBtn);
        drawCentered("RECARREGAR", reloadBtn);
        drawCentered("FOGO", fireBtn);
        font.getData().setScale(1.5f);
        font.draw(batch, "PENTE " + weapon.magazine() + " / RESERVA " + weapon.reserve()
                + (weapon.isReloading() ? "  RECARREGANDO" : ""), 20f, h - 100f);
        font.draw(batch, "ACERTOS " + bot.hits() + "   DANO TOTAL " + (int) bot.totalDamage()
                + "   CABECAS " + bot.headshots(), 20f, h - 130f);
        font.draw(batch, "BOT: VIDA INFINITA (NUNCA MORRE)", 20f, h - 160f);
        font.draw(batch, lastInfo, 20f, h - 190f);
        font.getData().setScale(1.8f);
        for (int i = 0; i < popups.size; i++) {
            Popup p = popups.get(i);
            projected.set(p.at);
            world.project(projected);
            font.setColor(1f, 0.9f, 0.2f, Math.min(1f, p.timeS / POPUP_S * 2f));
            font.draw(batch, p.text, projected.x, h - projected.y);
        }
        batch.end();
    }

    private void drawCentered(String text, Rectangle r) {
        glyph.setText(font, text);
        font.draw(batch, text, r.x + (r.width - glyph.width) / 2f, r.y + (r.height + glyph.height) / 2f);
    }

    private static boolean inRect(float x, float y, Rectangle r) {
        return r.contains(x, y);
    }

    private static boolean inCircle(float x, float y, Rectangle r) {
        float cx = r.x + r.width / 2f, cy = r.y + r.height / 2f;
        float dx = x - cx, dy = y - cy;
        return dx * dx + dy * dy <= (r.width / 2f) * (r.width / 2f);
    }

    @Override
    public void hide() {
        Gdx.input.setInputProcessor(null);
    }

    @Override
    public void dispose() {
        modelBatch.dispose();
        shapes.dispose();
        batch.dispose();
        font.dispose();
        floorModel.dispose();
        wallModel.dispose();
        markerModel.dispose();
        coverModel.dispose();
        botModel.dispose();
    }
}
