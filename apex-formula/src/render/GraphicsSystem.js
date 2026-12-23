import {
  ACESFilmicToneMapping,
  Color,
  CubeCamera,
  DirectionalLight,
  Fog,
  HalfFloatType,
  HemisphereLight,
  NoToneMapping,
  PCFShadowMap,
  PMREMGenerator,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  Vector3,
  WebGLCubeRenderTarget,
  WebGLRenderer,
} from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { QUALITY, guessQuality } from '../config/quality.js';
import { AdaptiveQuality } from './AdaptiveQuality.js';

const SUN_DIRECTION = new Vector3(-0.55, 0.62, 0.42).normalize();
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
    this.scene.fog = new Fog(HAZE, 180, 1500);
    this.scene.environmentIntensity = 0.2;
    this.scene.backgroundIntensity = 1;
  }

  /**
   * Fotografa o céu num cubo e gera dele o fundo e os reflexos. As nuvens são volumétricas, caras demais para
   * recalcular a cada quadro no celular; assim custam uma leitura de textura. O clima (Etapa 6) só precisará chamar isto de novo.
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
  }

  #buildLights() {
    this.sun = new DirectionalLight(0xfff0d8, 5.2);
    // O bias é uma fração do alcance (near..far): com 220 m, 0,00005 equivale a 1 cm. Mais que isso descola a sombra do objeto.
    this.sun.shadow.bias = -0.00005;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);
    // Luz que o chão devolve: o céu capturado não tem solo.
    this.scene.add(new HemisphereLight(0xece6da, 0x8a8474, 0.45));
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
    this.pixelRatio = Math.min(devicePixelRatio || 1, this.quality.maxPixelRatio) * this.scale;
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

  sampleFrame(frameMs) {
    this.adaptive?.sample(frameMs);
  }

  render() {
    if (!this.contextLost) this.renderer.render(this.scene, this.camera);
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
