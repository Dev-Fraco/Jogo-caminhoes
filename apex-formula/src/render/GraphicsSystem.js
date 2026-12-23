import {
  ACESFilmicToneMapping,
  Color,
  CubeCamera,
  DirectionalLight,
  Fog,
  HalfFloatType,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  NoToneMapping,
  OrthographicCamera,
  PCFShadowMap,
  PMREMGenerator,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLCubeRenderTarget,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { QUALITY, guessQuality, pixelRatioFor } from '../config/quality.js';
import { AdaptiveQuality } from './AdaptiveQuality.js';

const SUN_DIRECTION = new Vector3(-0.55, 0.62, 0.42).normalize();
const SKY_OUTPUT = 'gl_FragColor = vec4( texColor, 1.0 );';
/** Brilho máximo do céu. Muito acima do branco da tela e muito abaixo do teto dos números de 16 bits. */
const SKY_LIMIT = '40.0';
const HAZE = new Color(0xb4c4d2);

function deviceProfile() {
  return {
    mobile: matchMedia('(pointer: coarse)').matches,
    cores: navigator.hardwareConcurrency ?? 4,
    memoryGb: navigator.deviceMemory, // só existe em navegadores Chromium
  };
}

/** Renderizador, cena, luz do sol, céu e qualidade adaptativa. */
export class GraphicsSystem {
  name = 'graphics';

  constructor({ canvas, settings, bus }) {
    this.canvas = canvas;
    this.settings = settings;
    this.bus = bus;
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(55, 1, 0.1, 6000);
    /** Ponto em torno do qual as sombras são calculadas; a câmera ativa o atualiza. */
    this.focus = new Vector3();
    this.contextLost = false;
    /** Cena desenhada no lugar da pista ({ scene, camera }), como o salão do menu. */
    this.stage = null;
    this.ambient = new HemisphereLight(0xffffff, 0xffffff, 0.45);
  }

  init() {
    this.renderer = new WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.56;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.#buildSky();
    this.#buildLights();
    this.#startQuality();

    this.cleanup = [
      this.bus.on('settings:changed', ({ key }) => {
        if (key === 'quality' || key === 'targetFps') this.#startQuality();
      }),
    ];
    this.onResize = () => this.resize();
    addEventListener('resize', this.onResize);
    // O Android pode tomar a GPU do navegador em segundo plano. O Three.js recria os recursos quando o contexto volta.
    this.onLost = (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.bus.emit('graphics:context', { lost: true });
    };
    this.onRestored = () => {
      this.contextLost = false;
      // Os alvos antigos morreram com o contexto anterior: descarta a referência, sem apagar.
      this.skyTarget = this.environment = null;
      this.bakeSky();
      this.bus.emit('graphics:context', { lost: false });
    };
    this.canvas.addEventListener('webglcontextlost', this.onLost);
    this.canvas.addEventListener('webglcontextrestored', this.onRestored);
  }

  #buildSky() {
    this.sky = new Sky();
    this.sky.scale.setScalar(5000);
    const u = this.sky.material.uniforms;
    u.rayleigh.value = 1.3;
    u.mieCoefficient.value = 0.005;
    u.mieDirectionalG.value = 0.8;
    u.cloudCoverage.value = 0.32;
    u.sunPosition.value.copy(SUN_DIRECTION);
    // O disco do sol passa de 60.000 e o céu é gravado em números de 16 bits, cujo teto é 65.504. Em algumas placas de
    // celular a redução da imagem estoura esse teto, vira infinito e deixa preta toda superfície voltada para o sol.
    // O brilho direto do sol não se perde: ele é uma luz à parte.
    const material = this.sky.material;
    material.fragmentShader = material.fragmentShader.replace(SKY_OUTPUT, `gl_FragColor = vec4( clamp( texColor, 0.0, ${SKY_LIMIT} ), 1.0 );`);
    if (material.fragmentShader.includes(SKY_OUTPUT)) throw new Error('O céu do Three.js mudou: rever o limite de brilho');
    this.scene.fog = new Fog(HAZE, 180, 1500);
    this.scene.environmentIntensity = 0.2;
    this.scene.backgroundIntensity = 1;
  }

  /**
   * Fotografa o céu num cubo e gera dele o fundo e os reflexos. As nuvens são volumétricas, caras demais para
   * recalcular a cada quadro no celular; assim custam uma leitura de textura. `setSky` chama isto quando o tempo muda.
   */
  bakeSky() {
    const target = new WebGLCubeRenderTarget(this.quality.skySize, { type: HalfFloatType });
    const skyScene = new Scene();
    skyScene.add(this.sky);
    const cube = new CubeCamera(1, 10000, target);
    const { toneMapping } = this.renderer;
    this.renderer.toneMapping = NoToneMapping;
    cube.update(this.renderer, skyScene);
    this.renderer.toneMapping = toneMapping;
    const pmrem = new PMREMGenerator(this.renderer);
    const environment = pmrem.fromCubemap(target.texture);
    pmrem.dispose();
    this.skyTarget?.dispose();
    this.environment?.dispose();
    this.skyTarget = target;
    this.environment = environment;
    this.scene.background = target.texture;
    this.scene.environment = environment.texture;
    this.environmentOk = this.#reflectsLight(environment.texture);
    if (!this.environmentOk) {
      // Melhor sem reflexos do que com a pista preta.
      console.info('Reflexos do céu inválidos nesta placa de vídeo; usando luz ambiente simples.');
      this.scene.environment = null;
    }
    this.ambient.intensity = (this.environmentOk ? 0.45 : 2.2) * (this.daylight ?? 1);
  }

  /** Reflexos gerados de uma cena qualquer, ou null se a placa de vídeo não os calcula direito. */
  reflectionsOf(scene) {
    const pmrem = new PMREMGenerator(this.renderer);
    const target = pmrem.fromScene(scene, 0.04);
    pmrem.dispose();
    if (this.#reflectsLight(target.texture)) return target;
    target.dispose();
    return null;
  }

  /** Desenha uma esfera branca, fosca e depois brilhante, iluminada só pelos reflexos, e confere se nenhuma direção saiu preta.
   * Um valor inválido no céu (infinito ou NaN) aparece como preto na tela em parte das placas de celular. */
  #reflectsLight(texture) {
    const size = 32;
    const target = new WebGLRenderTarget(size, size);
    const ball = new Mesh(new SphereGeometry(1, 24, 16), new MeshStandardMaterial({ roughness: 1, envMap: texture }));
    const scene = new Scene();
    scene.add(ball);
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    const pixels = new Uint8Array(size * size * 4);
    let ok = true;
    for (const [x, y, z, roughness] of [[0, 4, 0.01, 1], [-3, 3, 2, 1], [3, 1, -3, 1], [0, 4, 0.01, 0.35], [-3, 3, 2, 0.35]]) {
      ball.material.roughness = roughness;
      camera.position.set(x, y, z);
      camera.lookAt(0, 0, 0);
      this.renderer.setRenderTarget(target);
      this.renderer.render(scene, camera);
      this.renderer.setRenderTarget(null);
      this.renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
      for (let j = 8; j < 24; j += 1) for (let i = 8; i < 24; i += 1) if (pixels[(j * size + i) * 4 + 1] < 3) ok = false;
    }
    ball.geometry.dispose();
    ball.material.dispose();
    target.dispose();
    return ok;
  }

  /** Nebulosidade de 0 a 1. Refotografa o céu, então chamar só quando a diferença aparece. */
  setSky(cloud) {
    const u = this.sky.material.uniforms;
    const grey = Math.min(1, Math.max(0, (cloud - 0.1) / 0.9));
    u.cloudCoverage.value = 0.32 + 0.68 * grey;
    if (u.cloudDensity) u.cloudDensity.value = (this.cloudDensity ??= u.cloudDensity.value) + 0.5 * grey;
    u.rayleigh.value = 1.3 - 0.9 * grey;
    this.bakeSky();
  }

  /** Intensidade do sol, da luz do chão e dos reflexos, relativas a um dia claro. */
  setDaylight({ sun, ambient, environment }) {
    this.sun.intensity = 5.2 * sun;
    this.daylight = ambient;
    this.ambient.intensity = (this.environmentOk ? 0.45 : 2.2) * ambient;
    this.scene.environmentIntensity = 0.2 * environment;
  }

  #buildLights() {
    this.sun = new DirectionalLight(0xfff0d8, 5.2);
    // O bias é uma fração do alcance (near..far): com 220 m, 0,00005 equivale a 1 cm. Mais que isso descola a sombra do objeto.
    this.sun.shadow.bias = -0.00005;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);
    // Luz que o chão devolve: o céu capturado não tem solo.
    this.ambient.color.setHex(0xece6da);
    this.ambient.groundColor.setHex(0x8a8474);
    this.scene.add(this.ambient);
  }

  #startQuality() {
    const wanted = this.settings.get('quality');
    const auto = wanted === 'auto';
    const level = auto ? guessQuality(deviceProfile()) : wanted;
    this.adaptive = auto ? new AdaptiveQuality({ level, targetFps: this.settings.get('targetFps') }) : null;
    if (this.adaptive) this.adaptive.onChange = (q) => this.#applyQuality(q.level, q.scale);
    this.#applyQuality(level, 1);
  }

  #applyQuality(level, scale) {
    const previous = this.level;
    this.level = level;
    this.quality = QUALITY[level];
    this.scale = scale;
    if (previous !== level) {
      const { shadowMap, shadowRange } = this.quality;
      this.renderer.shadowMap.enabled = shadowMap > 0;
      this.sun.castShadow = shadowMap > 0;
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      if (shadowMap > 0) {
        this.sun.shadow.mapSize.set(shadowMap, shadowMap);
        Object.assign(this.sun.shadow.camera, {
          left: -shadowRange, right: shadowRange, top: shadowRange, bottom: -shadowRange, near: 1, far: 220,
        });
        this.sun.shadow.camera.updateProjectionMatrix();
      }
      // Ligar ou desligar sombras muda o programa de cada material.
      this.scene.traverse((o) => {
        for (const m of [o.material].flat()) if (m) m.needsUpdate = true;
      });
      this.bakeSky();
      this.bus.emit('graphics:quality', { level, quality: this.quality });
    }
    this.resize();
  }

  resize() {
    const width = Math.max(1, innerWidth);
    const height = Math.max(1, innerHeight);
    this.pixelRatio = pixelRatioFor(this.quality, width, height, devicePixelRatio || 1) * this.scale;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  update() {
    if (!this.quality.shadowMap) return;
    // A área de sombra anda em saltos do tamanho de um texel; sem isso as bordas cintilam com a câmera em movimento.
    const texel = (this.quality.shadowRange * 2) / this.quality.shadowMap;
    const snap = (v) => Math.round(v / (texel * 8)) * texel * 8;
    this.sun.target.position.set(snap(this.focus.x), snap(this.focus.y), snap(this.focus.z));
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN_DIRECTION, 90);
  }

  sampleFrame({ frameMs, simMs, renderMs }) {
    this.adaptive?.sample(frameMs, simMs + renderMs);
  }

  render() {
    const { scene, camera } = this.stage ?? this;
    if (!this.contextLost) this.renderer.render(scene, camera);
  }

  dispose() {
    this.cleanup?.forEach((off) => off());
    removeEventListener('resize', this.onResize);
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    this.skyTarget?.dispose();
    this.environment?.dispose();
    this.sky?.material.dispose();
    this.renderer?.dispose();
  }
}
