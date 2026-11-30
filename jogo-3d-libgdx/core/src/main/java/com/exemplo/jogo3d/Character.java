package com.exemplo.jogo3d;

import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.graphics.g3d.Model;
import com.badlogic.gdx.graphics.g3d.ModelInstance;
import com.badlogic.gdx.graphics.g3d.loader.G3dModelLoader;
import com.badlogic.gdx.graphics.g3d.model.Animation;
import com.badlogic.gdx.graphics.g3d.model.Node;
import com.badlogic.gdx.graphics.g3d.model.NodeAnimation;
import com.badlogic.gdx.graphics.g3d.model.NodeKeyframe;
import com.badlogic.gdx.math.MathUtils;
import com.badlogic.gdx.math.Matrix4;
import com.badlogic.gdx.math.Quaternion;
import com.badlogic.gdx.math.Vector3;
import com.badlogic.gdx.utils.Array;
import com.badlogic.gdx.utils.JsonReader;

/**
 * Personagem (manequim humano + roupa por cima) com as animações "Idle", "Walk", "Run" e "Crouch",
 * retargetadas da Quaternius Universal Animation Library (CC0) por ferramentas/modelos/retarget_quaternius.py.
 * O clipe é tocado por este código (sem AnimationController): a pose vai direto nos nós a cada quadro.
 *
 * Poses por código, em cima da animação (e desfeitas a cada quadro, para não acumular):
 * - braço esticado (abrir a porteira);
 * - agachado (preparar o pulo para montar);
 */
public class Character {

    // Modelo em metros. Frente do modelo = +z (igual ao Player.facing).
    static final float MODEL_SCALE = 1.12f;   // personagem um pouco maior, para o corpo e a cabeça aparecerem melhor
    static final float STATE_HOLD = 0.12f;       // tempo mínimo para trocar de animação (s)
    static final float WALK_REF_SPEED = 3.6f;    // velocidade de andar do jogo: o ciclo de Walk roda nesse ritmo
    static final float RUN_REF_SPEED = 8f;       // velocidade de correr do jogo: o ciclo de Run roda nesse ritmo
    static final float LIMB_SPEED_SCALE = 1.0f;

    private enum State { IDLE, WALK, RUN, JUMP }

    final Array<ModelInstance> instances = new Array<>();
    private Model model;
    private ModelInstance instance;
    // camada de roupa (skin): mesmo esqueleto do corpo, desenhada por cima; copia as juntas do corpo a cada quadro
    private ModelInstance camada;

    // Poses por código (graus): sinal negativo em X = para a frente
    private float reach = 0f;     // 0..1: braço direito esticado
    private float crouch = 0f;    // 0..1: agachado (pose por código: usada para o pulo de montaria e para o modelo sem clipe)
    // Agachar pelo botão: o clipe "Agachar" desce e segura; "LevantarAgachado" sobe
    private boolean agachadoWant = false;
    private int agachaEstado = 0;   // 0 em pé, 1 agachado (segurando), 2 levantando
    // Animação única (deitar, levantar)
    private String onceClip = null;
    private float onceT = 0f, onceDur = 1f;
    private boolean onceDone = false;
    private boolean onceLoop = false;
    private boolean armed = false;
    private float tiltPitch, tiltRoll, tiltPivot;   // pêndulo do paraquedas (graus) e altura do eixo

    /** Inclina o corpo em torno de um eixo acima dos pés (pendurado no paraquedas). */
    public void setTilt(float pitchDeg, float rollDeg, float pivotY) {
        tiltPitch = pitchDeg;
        tiltRoll = rollDeg;
        tiltPivot = pivotY;
    }      // com arma na mão: parado, fica mirando

    public void setArmed(boolean a) {
        if (armed == a) return;
        armed = a;
        if (onceClip == null) applyClip();
    }

    /** Arma na mão: pistola (true) ou fuzil/espingarda (false). Escolhe os clipes de mira e de correr. */
    public void setArmKind(boolean pistola) {
        if (pistola == pistolaNaMao) return;
        pistolaNaMao = pistola;
        if (onceClip == null) applyClip();
    }

    /** Puxar a arma (troca ou pegada): toca o clipe "Draw" uma vez, por cima do movimento. */
    public void puxaArma(boolean pistola) {
        setArmKind(pistola);
        setArmed(true);
        playOnce("Draw");
    }

    private boolean pistolaNaMao = false;

    /** O clipe que está tocando já é a mira em pé (fuzil ou pistola). */
    private boolean clipeDeMira() {
        return "AimRifle".equals(clipeLoop) || "AimPistol".equals(clipeLoop);
    }   // animação única que repete (ex.: queda livre)

    private final Quaternion tmpQ = new Quaternion();
    private final Quaternion tmpQ2 = new Quaternion();
    private final Vector3 tmpV = new Vector3();
    // Clipe de movimento (repouso, andar, correr, agachar): nome e tempo dentro do clipe
    private String clipeLoop = null;
    private float loopT = 0f;
    // Todos os nós do corpo por nome (os clipes escrevem neles)
    private final java.util.Map<String, Node> alvos = new java.util.HashMap<>();
    private final java.util.Map<String, Node> nodes = new java.util.HashMap<>();
    private final java.util.Map<String, Quaternion> saved = new java.util.HashMap<>();   // rotação da animação
    private final java.util.Map<String, Quaternion> extra = new java.util.HashMap<>();   // ajuste do quadro

    private State current = State.IDLE;
    private State candidate = State.IDLE;
    private float candidateTime = 0f;

    // Passos: um som por pisada, disparado na fase do clipe Walk/Run (um ciclo tem duas pisadas)
    private static com.badlogic.gdx.audio.Sound[] walkSounds, runSounds;

    // Parado por um tempo: sorteia uma animação de espera e fica alternando até o jogador andar
    private static final float IDLE_WAIT = 3f;
    private static final String[] IDLE_VARIANTS = {"IdleKneel", "IdleTurn", "IdleLook"};
    private float stillTime = 0f;
    private String variant = null;
    private float variantT = 0f, variantDur = 1f;
    private int lastVariant = -1;
    private boolean jumpStanding = false;   // pulou sem se mover: usa o pulo parado

    /** Modelos já carregados (cada personagem entra na memória uma vez só). */
    private static final java.util.Map<String, Model> MODELOS = new java.util.HashMap<>();
    private static final String[] NOS = {"RightUpperArm", "RightForeArm", "Hips", "Spine", "Spine1", "LeftUpperLeg", "RightUpperLeg", "LeftLowerLeg", "RightLowerLeg"};
    private String modelPath = null;

    public void create() {
        trocarModelo();
        loadSounds();
    }

    /** Modelo de um caminho (carregado uma vez e compartilhado). Usado pelos inimigos, que são sempre o Jake. */
    static Model modelo(String caminho) {
        Model m = MODELOS.get(caminho);
        if (m == null) {
            m = ModelIO.load(caminho);
            MODELOS.put(caminho, m);
        }
        return m;
    }

    /** Põe na cena a personagem escolhida (troca sem reiniciar o jogo; vale ao começar a próxima partida). */
    void trocarModelo() {
        String caminho = Personagens.caminho();
        if (caminho.equals(modelPath)) return;
        Model novo = MODELOS.get(caminho);
        if (novo == null) {
            novo = ModelIO.load(caminho);
            MODELOS.put(caminho, novo);
        }
        if (instance != null) instances.removeValue(instance, true);
        if (camada != null) instances.removeValue(camada, true);
        model = novo;
        modelPath = caminho;
        instance = new ModelInstance(model);
        instances.add(instance);
        camada = null;
        String caminhoCamada = Personagens.camada();
        if (caminhoCamada != null) {
            Model roupa = MODELOS.get(caminhoCamada);
            if (roupa == null) {
                roupa = ModelIO.load(caminhoCamada);
                MODELOS.put(caminhoCamada, roupa);
            }
            camada = new ModelInstance(roupa);
            instances.add(camada);
        }
        nodes.clear();
        for (String n : NOS) {
            Node node = instance.getNode(n);
            if (node != null) nodes.put(n, node);
        }
        alvos.clear();
        indexa(instance.nodes);
        clipeLoop = null;
        loopT = 0f;
    }

    /** Indexa todos os nós do corpo (recursivo) pelo nome. */
    private void indexa(Iterable<Node> lista) {
        for (Node n : lista) {
            alvos.put(n.id, n);
            indexa(n.getChildren());
        }
    }

    /** Copia as juntas do corpo para a roupa: as duas camadas usam os mesmos ossos, então se movem juntas. */
    private void sincronizaCamada() {
        if (camada == null) return;
        camada.transform.set(instance.transform);
        for (Node raiz : camada.nodes) {
            copiaJuntas(raiz);
        }
        camada.calculateTransforms();
    }

    /** Copia a pose de cada nó (e dos filhos) do corpo para o mesmo nó da roupa. */
    private void copiaJuntas(Node n) {
        Node origem = instance.getNode(n.id);
        if (origem != null) {
            n.translation.set(origem.translation);
            n.rotation.set(origem.rotation);
            n.scale.set(origem.scale);
        }
        for (Node filho : n.getChildren()) copiaJuntas(filho);
    }

    private static void loadSounds() {
        if (walkSounds != null) return;
        try {
            walkSounds = new com.badlogic.gdx.audio.Sound[]{
                    com.badlogic.gdx.Gdx.audio.newSound(com.badlogic.gdx.Gdx.files.internal("audio/passo1.mp3")),
                    com.badlogic.gdx.Gdx.audio.newSound(com.badlogic.gdx.Gdx.files.internal("audio/passo2.mp3")),
                    com.badlogic.gdx.Gdx.audio.newSound(com.badlogic.gdx.Gdx.files.internal("audio/passo3.mp3"))};
            runSounds = new com.badlogic.gdx.audio.Sound[]{
                    com.badlogic.gdx.Gdx.audio.newSound(com.badlogic.gdx.Gdx.files.internal("audio/corrida1.mp3")),
                    com.badlogic.gdx.Gdx.audio.newSound(com.badlogic.gdx.Gdx.files.internal("audio/corrida2.mp3")),
                    com.badlogic.gdx.Gdx.audio.newSound(com.badlogic.gdx.Gdx.files.internal("audio/corrida3.mp3"))};
        } catch (RuntimeException e) {
            // Sem som: o jogo continua normal
            walkSounds = new com.badlogic.gdx.audio.Sound[0];
            runSounds = new com.badlogic.gdx.audio.Sound[0];
        }
    }

    /**
     * Toca um som a cada pisada. O clipe tem dois passos por ciclo (uma vez em cada metade),
     * então o som sai exatamente no momento em que a animação põe o pé no chão.
     */
    private void footsteps(Player p, float dt) {
        boolean stepping = onceClip == null && p.grounded && (current == State.WALK || current == State.RUN);
        if (!stepping) {
            passoDistancia = 0f;
            return;
        }
        // um passo a cada 1,1 m andados (sem clipe, o som acompanha a distância)
        passoDistancia += p.speed * dt;
        if (passoDistancia < 1.1f) return;
        passoDistancia -= 1.1f;
        com.badlogic.gdx.audio.Sound[] set = current == State.RUN ? runSounds : walkSounds;
        if (set != null && set.length > 0) {
            float vol = 0.5f + 0.4f * MathUtils.clamp(p.speed / 5f, 0f, 1f);
            set[MathUtils.random(set.length - 1)].play(vol, MathUtils.random(0.95f, 1.05f), 0f);
        }
    }

    private float passoDistancia = 0f;

    /** Toca uma animação uma vez (ex.: "LieDown", "GetUp"). Ao terminar, fica na última pose. */
    public void playOnce(String clip) {
        if (model.getAnimation(clip) == null) return;   // este modelo não tem o clipe: não toca (em vez de derrubar o jogo)
        onceClip = clip;
        onceT = 0f;
        onceDone = false;
        onceLoop = false;
        float dur = duracaoClipe(clip);
        onceDur = dur > 0f ? dur : 1.2f;
    }

    /** Toca uma animação repetindo, fora do andar/parado, até endOnce() (ex.: "Falling" na queda livre). */
    public void playLoop(String clip) {
        if (model.getAnimation(clip) == null) return;   // sem o clipe neste modelo
        onceClip = clip;
        onceT = 0f;
        onceDone = false;
        onceLoop = true;
    }

    public boolean onceFinished() {
        return onceClip == null || onceDone;
    }

    /** Sai da animação única e volta ao estado normal (andar, parado...). */
    public void endOnce() {
        onceClip = null;
        onceDone = false;
        onceLoop = false;
        current = State.IDLE;
        candidate = State.IDLE;
        applyClip();
    }

    /** Modelo do personagem (os moradores da cidade usam o mesmo, com roupas de outras cores). */
    Model model() { return model; }

    /** Posição da mão (osso da mão) no mundo; usada para as rédeas chegarem na mão. */
    public Vector3 handWorld(boolean left, Vector3 out) {
        Node n = instance.getNode(left ? "LeftHand" : "RightHand");
        if (n == null) return instance.transform.getTranslation(out).add(0f, 1.2f, 0f);
        return out.set(0f, 0f, 0f).mul(n.globalTransform).mul(instance.transform);
    }

    /**
     * Atualiza pose e animação a partir do estado do Player.
     */
    public void update(Player p, float dt) {
        smoothArm(dt);
        if (p.speed >= 0.25f && agachadoPeloBotao) {   // andar levanta na hora (sem clipe de levantar)
            crouch = 0f;
            agachadoPeloBotao = false;
        }
        instance.transform.setToTranslation(p.pos.x, p.pos.y, p.pos.z)
                .rotate(Vector3.Y, p.facing * MathUtils.radiansToDegrees);
        if (tiltPitch != 0f || tiltRoll != 0f) {
            // pendurado no paraquedas: balança em torno do centro do velame
            instance.transform.translate(0f, tiltPivot, 0f).rotate(Vector3.X, -tiltPitch).rotate(Vector3.Z, tiltRoll)
                    .translate(0f, -tiltPivot, 0f);
        }
        instance.transform.scale(MODEL_SCALE, MODEL_SCALE, MODEL_SCALE);

        atualizaAgachar(p);
        // "Puxar a arma" é um gesto curto: ao terminar, volta sozinho ao movimento. Sem isso, o clipe ficava como
        // animação única (segurando a última pose) e o boneco parava de andar, correr e pular até outra ação.
        if (onceClip != null && onceDone && "Draw".equals(onceClip)) endOnce();
        if (onceClip == null) {
            State wanted;
            if (!p.grounded) wanted = State.JUMP;
            else if (p.speed < 0.25f) wanted = State.IDLE;
            else if (p.speed < 5.8f) wanted = State.WALK;   // entre andar (3,6) e correr (8): o meio é o limite
            else wanted = State.RUN;

            // Histerese: só troca depois de ficar estável por STATE_HOLD segundos
            if (wanted != current) {
                if (wanted != candidate) {
                    candidate = wanted;
                    candidateTime = 0f;
                }
                candidateTime += dt;
                if (candidateTime >= STATE_HOLD) {
                    current = wanted;
                    candidateTime = 0f;
                    jumpStanding = p.speed < 0.25f;
                    applyClip();
                }
            } else {
                candidate = current;
                candidateTime = 0f;
            }

            // o clipe do estado vale a cada quadro: agachar ou levantar troca na hora (sem esperar o estado)
            applyClip();

            updateVariants(dt, p);

        }
        // 1) desfaz o ajuste do quadro anterior; 2) toca a animação; 3) aplica as poses por código
        for (java.util.Map.Entry<String, Vector3> e : savedT.entrySet()) nodes.get(e.getKey()).translation.set(e.getValue());
        savedT.clear();
        for (java.util.Map.Entry<String, Quaternion> e : saved.entrySet()) {
            nodes.get(e.getKey()).rotation.set(e.getValue());
        }
        saved.clear();
        if (onceClip != null) {
            if (onceLoop) {
                onceT += dt;
            } else if (!onceDone) {
                onceT += dt;
                if (onceT >= onceDur) onceDone = true;   // segura a última pose
            }
            amostra(onceClip, onceT, onceLoop);
        } else {
            footsteps(p, dt);
            loopT += dt * taxaClipe(p);
            amostra(clipeLoop, loopT, true);
        }
        applyPoses();
        instance.calculateTransforms();
        sincronizaCamada();
    }

    /** Parado por IDLE_WAIT segundos: toca uma animação de espera; ao acabar, sorteia outra (sem repetir a anterior). */
    private void updateVariants(float dt, Player p) {
        boolean still = !armed && p.grounded && current == State.IDLE && p.speed < 0.25f
                && crouch <= 0.001f && reach <= 0.001f;
        if (!still) {
            stillTime = 0f;
            if (variant != null) {
                variant = null;
                applyClip();
            }
            return;
        }
        if (variant == null) {
            stillTime += dt;
            if (stillTime >= IDLE_WAIT) pickVariant();
            return;
        }
        variantT += dt;
        if (variantT >= variantDur) pickVariant();
    }

    private void pickVariant() {
        int i;
        do {
            i = MathUtils.random(IDLE_VARIANTS.length - 1);
        } while (IDLE_VARIANTS.length > 1 && i == lastVariant);
        lastVariant = i;
        variant = IDLE_VARIANTS[i];
        variantT = 0f;
        com.badlogic.gdx.graphics.g3d.model.Animation a = model.getAnimation(variant);
        variantDur = a != null && a.duration > 0f ? a.duration : 2f;
    }

    private void applyPoses() {
        extra.clear();
        if (reach > 0.001f) addX("RightUpperArm", -reach * 69f);
        // Braço da arma: mirar (à frente), coice (antebraço), recarga (ao peito), guardar/sacar (baixo).
        // Os ossos animados são escritos pela animação a cada quadro: a pose vai sobre a transformação local.
        // Com o clipe de mira tocando, o braço já aponta para a frente: a pose de código não soma por cima
        if (armAim > 0.001f && !clipeDeMira()) localRot("RightUpperArm", ARM_AIM_AXIS, armAim * ARM_AIM_DEG);
        if (armKick > 0.001f) localRot("RightForeArm", ARM_KICK_AXIS, armKick * ARM_KICK_DEG);
        if (armReload > 0.001f) localRot("RightUpperArm", ARM_RELOAD_AXIS, armReload * ARM_RELOAD_DEG);
        // armLower (braço baixo): sem efeito por código. Com o clipe Idle o braço já cai ao lado do corpo;
        // qualquer giro do ombro o levanta, então guardar/sacar fica na pose do clipe.
        if (lean > 0.001f) addX("Spine1", -lean * 16f);   // corpo inclina para trás ao levar tiro (eixo do pai, como a agachada)
        if (crouch > 0.001f && !"Crouch".equals(clipeLoop)) {   // agachado sem o clipe Crouch: o quadril desce e as pernas dobram por código
            float c = crouch;
            Node quadril = nodes.get("Hips");
            if (quadril != null) {
                if (!savedT.containsKey("Hips")) savedT.put("Hips", new Vector3(quadril.translation));
                quadril.translation.z -= 34f * c;   // modelo em centímetros: 34 cm, a altura do quadril está no eixo Z local
            }
            addX("Hips", -25f * c);
            addX("Spine", 10f * c);
            addX("LeftUpperLeg", -62f * c);
            addX("RightUpperLeg", -62f * c);
            addX("LeftLowerLeg", 70f * c);
            addX("RightLowerLeg", 70f * c);
        }
        for (java.util.Map.Entry<String, Quaternion> e : extra.entrySet()) {
            Node node = nodes.get(e.getKey());
            if (node == null) continue;
            if (!saved.containsKey(e.getKey())) saved.put(e.getKey(), new Quaternion(node.rotation));
            node.rotation.mulLeft(e.getValue());
        }
    }

    // Eixos e ângulos da pose do braço (medidos no modelo: ver testes-mira/AnimTests)
    static final Vector3 ARM_AIM_AXIS = new Vector3(1f, 0f, 0f), ARM_KICK_AXIS = new Vector3(1f, 0f, 0f),
            ARM_RELOAD_AXIS = new Vector3(0f, 0f, 1f);
    // Mirar: -75° em X leva a mão para a frente no personagem atual (sem o sinal invertido, o braço vai para trás).
    // Medido no sem_limites.g3dj: +X a +75° dá delta -0,22 m em Z (para trás); +X a -75° dá +0,22 m (para frente).
    static final float ARM_AIM_DEG = -75f, ARM_KICK_DEG = 12f, ARM_RELOAD_DEG = 30f;   // recarga: 30° leva a mão ao peito sem atravessar o corpo (com o Idle)

    private final java.util.HashMap<String, Vector3> savedT = new java.util.HashMap<>();   // translações de repouso (agachar)
    /** Gira o osso em torno do eixo LOCAL dele, sobre a rotação de repouso (desfeito no quadro seguinte). */
    private void localRot(String name, Vector3 axis, float deg) {
        Node node = nodes.get(name);
        if (node == null) return;
        if (!saved.containsKey(name)) saved.put(name, new Quaternion(node.rotation));
        tmpQ.setFromAxisRad(axis.x, axis.y, axis.z, deg * MathUtils.degreesToRadians);
        node.rotation.mul(tmpQ);
    }

    private void addX(String node, float deg) {
        if (!nodes.containsKey(node)) return;
        Quaternion q = extra.get(node);
        if (q == null) {
            q = new Quaternion();
            extra.put(node, q);
        }
        tmpQ.setFromAxisRad(Vector3.X, deg * MathUtils.degreesToRadians);
        q.mulLeft(tmpQ);
    }

    // Pose do braço e do corpo, suavizada: os alvos vêm do jogo a cada quadro
    private float armAim, armKick, armReload, armLower, lean;
    private float tAim, tKick, tReload, tLower, tLean;

    /**
     * aim: 0..1 braço da arma à frente (mirando); kick: 0..1 coice do tiro (antebraço); reload: 0..1 arma ao peito;
     * lower: 0..1 braço baixo (guardar, ou sacar no começo); lean: 0..1 corpo para trás (levou tiro).
     */
    public void setArmPose(float aim, float kick, float reload, float lower, float leanBack) {
        tAim = MathUtils.clamp(aim, 0f, 1f);
        tKick = MathUtils.clamp(kick, 0f, 1f);
        tReload = MathUtils.clamp(reload, 0f, 1f);
        tLower = MathUtils.clamp(lower, 0f, 1f);
        tLean = MathUtils.clamp(leanBack, 0f, 1f);
    }

    /** Suaviza a pose: os braços não pulam de um quadro para o outro. */
    private void smoothArm(float dt) {
        float k = Math.min(1f, dt * 10f), kk = Math.min(1f, dt * 25f);   // coice é rápido; o resto é suave
        armAim += (tAim - armAim) * k;
        armKick += (tKick - armKick) * kk;
        armReload += (tReload - armReload) * k;
        armLower += (tLower - armLower) * k;
        lean += (tLean - lean) * k;
    }

    /** Instância do modelo (testes). */
    ModelInstance instance() { return instance; }

    /** Posição mundial de um osso (testes e efeitos). */
    public Vector3 nodeWorld(String name, Vector3 out) {
        Node n = instance.getNode(name);
        if (n == null) return out.set(0f, 0f, 0f);
        return out.set(0f, 0f, 0f).mul(n.globalTransform).mul(instance.transform);
    }

    /** 0 = braço solto, 1 = braço totalmente esticado para a frente. */
    public void setReach(float r) {
        reach = MathUtils.clamp(r, 0f, 1f);
    }

    /** 0 = em pé, 1 = agachado (para o pulo de montaria). */
    public void setCrouch(float c) {
        crouch = MathUtils.clamp(c, 0f, 1f);
        agachadoPeloBotao = false;
    }

    /** O agachar veio do botão (setAgachado) e não de setCrouch: só ele é desfeito por setAgachado(false). */
    private boolean agachadoPeloBotao = false;

    /**
     * Agachar pelo botão: usa o clipe "Agachar" do modelo (desce e segura; sobe com "LevantarAgachado").
     * Sem o clipe no modelo, cai na pose por código.
     */
    public void setAgachado(boolean want) {
        agachadoWant = want;
        if (want) {
            crouch = 1f;   // agachar é pose do código (sem clipe)
            agachadoPeloBotao = true;
        } else if (agachadoPeloBotao) {
            crouch = 0f;
            agachadoPeloBotao = false;
        }
    }

    /** O modelo deste personagem tem o clipe (ex.: um emote)? */
    public boolean temClipe(String nome) {
        return model != null && model.getAnimation(nome) != null;
    }

    private boolean temClipeAgachar() {
        return false;   // os clipes de agachar foram removidos: o agachar é só a pose do código
    }

    private static boolean ehClipeAgachar(String clip) {
        return "Agachar".equals(clip) || "LevantarAgachado".equals(clip);
    }

    /** Fica agachado enquanto parado; ao andar, levanta na hora; ao parar de agachar, sobe pelo clipe. */
    private void atualizaAgachar(Player p) {
        if (!temClipeAgachar()) return;
        if (agachaEstado != 0 && !ehClipeAgachar(onceClip)) agachaEstado = 0;   // outra animação única (morrer, deitar) tomou conta
        boolean parado = p.grounded && p.speed < 0.25f;
        switch (agachaEstado) {
            case 0:
                if (agachadoWant && parado && onceClip == null) {
                    agachaEstado = 1;
                    playOnce("Agachar");
                }
                break;
            case 1:
                if (!agachadoWant || !parado) {
                    if (parado) {                 // parou de agachar: sobe pelo clipe
                        agachaEstado = 2;
                        playOnce("LevantarAgachado");
                    } else {                      // andou: levanta na hora
                        agachaEstado = 0;
                        endOnce();
                    }
                }
                break;
            case 2:
                if (agachadoWant || !parado) {    // voltou a agachar ou andou: corta o levantar
                    agachaEstado = 0;
                    endOnce();
                } else if (onceFinished()) {
                    agachaEstado = 0;
                    endOnce();
                }
                break;
            default:
                agachaEstado = 0;
        }
    }

    /**
     * Clipe de movimento do estado atual. Parado e agachado: "Crouch". Sem clipe de pulo, o pulo fica na
     * pose de repouso. Ao trocar de clipe, o ciclo recomeça do zero.
     */
    private void applyClip() {
        // Escolhe o clipe pelo estado: armado (pistola ou fuzil), agachado e andando/correndo.
        // Os nomes vêm de ferramentas/modelos/retarget_mixamo.py e retarget_quaternius.py.
        boolean agachado = crouch > 0.5f;
        String clip;
        switch (current) {
            case JUMP:
                clip = armed ? "JumpArmed" : "JumpSemArma";
                break;
            case WALK:
                clip = agachado ? (armed ? "CrouchWalkArmed" : "CrouchWalk") : (armed ? "WalkArmed" : "Walk");
                break;
            case RUN:
                if (agachado) clip = armed ? "CrouchWalkArmed" : "CrouchWalk";
                else if (armed) clip = pistolaNaMao ? "RunPistol" : "RunRifle";
                else clip = "Run";
                break;
            default:
                if (armed) clip = pistolaNaMao ? "AimPistol" : "AimRifle";
                else clip = agachado ? "Crouch" : "Idle";
                break;
        }
        if (!clip.equals(clipeLoop)) {
            clipeLoop = clip;
            loopT = 0f;
        }
    }

    /** Ritmo do ciclo: acompanha a velocidade do jogador (1 = velocidade de referência do clipe). */
    private float taxaClipe(Player p) {
        if (current == State.WALK) return MathUtils.clamp(p.speed / WALK_REF_SPEED, 0.5f, 1.6f);
        if (current == State.RUN) return MathUtils.clamp(p.speed / RUN_REF_SPEED, 0.5f, 1.6f);
        return 1f;
    }

    /**
     * Grava no corpo a pose do clipe no tempo t: translação, rotação e escala de cada osso do clipe.
     * Repete (loop) ou segura a última pose (uma vez só).
     */
    private void amostra(String clip, float t, boolean repete) {
        if (clip == null || model == null) return;
        Animation a = model.getAnimation(clip);
        float dur = duracaoClipe(clip);
        if (a == null || dur <= 0f) return;
        float tt = repete ? t % dur : Math.min(t, dur);
        for (NodeAnimation na : a.nodeAnimations) {
            Node alvo = alvos.get(na.node.id);
            if (alvo == null) continue;
            if (na.translation != null && na.translation.size > 0) valorVec(na.translation, tt, alvo.translation);
            if (na.rotation != null && na.rotation.size > 0) valorQuat(na.rotation, tt, alvo.rotation);
            if (na.scaling != null && na.scaling.size > 0) valorVec(na.scaling, tt, alvo.scale);
        }
    }

    /**
     * Duração do clipe em segundos (o maior tempo-chave). O modelo lido do .mdl não traz a duração pronta,
     * então ela é calculada a partir dos quadros-chave. 0 se o clipe não existe.
     */
    public float duracaoClipe(String nome) {
        Animation a = model == null ? null : model.getAnimation(nome);
        if (a == null) return 0f;
        float fim = a.duration;
        for (NodeAnimation na : a.nodeAnimations) {
            fim = Math.max(fim, ultimoQuadro(na.translation));
            fim = Math.max(fim, ultimoQuadro(na.rotation));
            fim = Math.max(fim, ultimoQuadro(na.scaling));
        }
        return fim;
    }

    private static float ultimoQuadro(Array<? extends NodeKeyframe<?>> ks) {
        return ks == null || ks.size == 0 ? 0f : ks.get(ks.size - 1).keytime;
    }

    /** Interpola entre os quadros-chave de translação (ou escala), no tempo t, gravando em out. */
    private static void valorVec(Array<NodeKeyframe<Vector3>> ks, float t, Vector3 out) {
        int n = ks.size;
        if (t <= ks.get(0).keytime) { out.set(ks.get(0).value); return; }
        if (t >= ks.get(n - 1).keytime) { out.set(ks.get(n - 1).value); return; }
        int i = 0;
        while (i < n - 2 && ks.get(i + 1).keytime <= t) i++;
        NodeKeyframe<Vector3> a = ks.get(i), b = ks.get(i + 1);
        float k = (t - a.keytime) / (b.keytime - a.keytime);
        out.set(a.value).lerp(b.value, k);
    }

    /** Interpola entre os quadros-chave de rotação (slerp), no tempo t, gravando em out. */
    private static void valorQuat(Array<NodeKeyframe<Quaternion>> ks, float t, Quaternion out) {
        int n = ks.size;
        if (t <= ks.get(0).keytime) { out.set(ks.get(0).value); return; }
        if (t >= ks.get(n - 1).keytime) { out.set(ks.get(n - 1).value); return; }
        int i = 0;
        while (i < n - 2 && ks.get(i + 1).keytime <= t) i++;
        NodeKeyframe<Quaternion> a = ks.get(i), b = ks.get(i + 1);
        float k = (t - a.keytime) / (b.keytime - a.keytime);
        out.set(a.value).slerp(b.value, k);
    }

    public void dispose() {
        for (Model m : MODELOS.values()) m.dispose();
        MODELOS.clear();
        model = null;
        modelPath = null;
    }
}
