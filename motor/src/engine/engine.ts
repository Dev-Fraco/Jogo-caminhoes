import './components';
import { Assets, type AssetData } from './assets';
import { Input } from './input';
import { M4, Quat, Vec3 } from './math';
import { stepParticles, type ParticleState } from './particles';
import { Physics } from './physics';
import { Renderer, type View } from './renderer';
import { Scene, type GameObject, type SceneData } from './scene';
import { Scripts } from './scripting';

export type LogLevel = 'info' | 'aviso' | 'erro';
export interface LogLine { id: number; level: LogLevel; text: string; count: number }
export interface Project { format: 'boleia'; version: 1; name: string; scene: SceneData; assets: AssetData[] }
export type HudSlot = 'topo-esquerda' | 'topo' | 'topo-direita' | 'centro' | 'base-esquerda' | 'base' | 'base-direita';

/** Junta tudo: cena, recursos, desenho, física e scripts. O editor só conversa com esta classe. */
export class Engine {
  scene = new Scene();
  assets = new Assets();
  input = new Input();
  renderer: Renderer | null = null;
  mode: 'edit' | 'play' = 'edit';
  paused = false;
  time = { total: 0, delta: 0, frame: 0 };
  logs: LogLine[] = [];
  hudText = new Map<string, string>();
  onLog = () => {};
  private saved: SceneData | null = null;
  private physics: Physics | null = null;
  private scripts: Scripts | null = null;
  private particles: ParticleState[] = [];
  private logId = 0;

  attach(canvas: HTMLCanvasElement) {
    this.renderer = new Renderer(canvas, this.assets);
    // O celular pode descartar a GPU quando o app vai para o fundo: recria tudo na volta.
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => { this.renderer = new Renderer(canvas, this.assets); });
  }

  log(level: LogLevel, text: string) {
    const last = this.logs[this.logs.length - 1];
    if (last && last.text === text && last.level === level) this.logs[this.logs.length - 1] = { ...last, count: last.count + 1 };
    else this.logs.push({ id: this.logId++, level, text, count: 1 });
    if (this.logs.length > 300) this.logs.splice(0, 100);
    this.onLog();
  }

  play() {
    if (this.mode === 'play') return;
    this.saved = this.scene.toJSON();
    this.scene = Scene.from(this.saved);
    this.mode = 'play'; this.paused = false;
    this.time = { total: 0, delta: 0, frame: 0 };
    this.hudText.clear(); this.particles = [];
    this.input.reset(); this.input.enabled = true;
    this.physics = new Physics(this.scene, this.input);
    this.scripts = new Scripts(this);
    if (!this.scene.components('Camera').length) this.log('aviso', 'A cena não tem câmera. O jogo usa a visão do editor.');
  }
  /** Volta exatamente ao que a cena era antes de Jogar. */
  stop() {
    if (this.mode === 'edit') return;
    this.scene = Scene.from(this.saved!);
    this.saved = this.physics = this.scripts = null;
    this.particles = []; this.hudText.clear();
    this.mode = 'edit'; this.paused = false;
    this.input.enabled = false; this.input.reset();
  }

  update(dt: number) {
    if (this.mode !== 'play') return;
    dt = Math.min(dt, 0.1);
    this.time.total += dt; this.time.delta = dt; this.time.frame++;
    this.scripts!.update(dt);
    for (const c of this.physics!.update(dt)) {
      const hook = c.trigger ? (c.begin ? 'onTrigger' : 'onTriggerExit') : c.begin ? 'onCollision' : null;
      if (hook) { this.scripts!.contact(c.a, c.b, hook); this.scripts!.contact(c.b, c.a, hook); }
    }
    this.followCameras(dt);
    this.scene.updateWorld();
    this.particles = stepParticles(this.scene, dt);
    this.input.endFrame();
  }

  private followCameras(dt: number) {
    for (const c of this.scene.components('CameraFollow')) {
      const t = this.scene.byId(c.props.target), p = c.props;
      if (!t) continue;
      const at = t.worldPosition, f = t.forward, flat = new Vec3(f.x, 0, f.z).normalize();
      const dir: Vec3 = c.rt ? (c.rt as Vec3).lerp(flat, 1 - Math.exp(-p.smooth * dt)).normalize() : flat;
      c.rt = dir;
      c.gameObject.worldPosition = at.sub(dir.scale(p.distance)).add(new Vec3(0, p.height, 0));
      c.gameObject.lookAt(at.add(new Vec3(0, p.lookHeight, 0)));
    }
  }

  /** Visão da câmera do jogo (a primeira ativa na hierarquia). */
  cameraView(): View | null {
    const c = this.scene.components('Camera')[0];
    if (!c) return null;
    const m = c.gameObject.worldMatrix();
    return { position: M4.position(m), rotation: M4.rotationOf(m), fov: c.props.fov, near: c.props.near, far: c.props.far };
  }

  render(view: View, opt: { grid?: boolean; selected?: GameObject[]; pixelRatio: number }) {
    this.scene.updateWorld();
    this.renderer?.render(this.scene, view, this.particles, { ...opt, time: this.time.total });
  }

  // ---- O que os scripts enxergam ----
  readonly hud = {
    set: (slot: HudSlot, text: unknown) => { if (text === '' || text == null) this.hudText.delete(slot); else this.hudText.set(slot, String(text)); },
    clear: () => this.hudText.clear(),
  };
  get scriptScene() {
    const en = this;
    return {
      get env() { return en.scene.env; },
      find: (n: string) => en.scene.find(n),
      findByTag: (t: string) => en.scene.findByTag(t),
      create: (n?: string, parent?: GameObject) => en.scene.create(n, parent ?? null),
      destroy: (g: GameObject) => en.scene.destroy(g),
      /** Copia um objeto da cena ou um prefab (pelo nome). */
      instantiate: (what: GameObject | string, pos?: Vec3, rot?: Quat) => {
        const data = typeof what === 'string' ? (en.assets.list.find((a) => a.kind === 'prefab' && a.name === what)?.data ?? en.scene.find(what)?.toJSON()) : what.toJSON();
        if (!data) throw new Error(`Não existe prefab nem objeto chamado "${what}"`);
        const g = en.scene.instantiate(data);
        g.active = true;
        if (pos) g.position = pos.clone();
        if (rot) g.rotation = rot.clone();
        return g;
      },
      restart: () => { queueMicrotask(() => { en.stop(); en.play(); }); },
    };
  }
  scriptPhysics(self: GameObject) {
    return { raycast: (from: Vec3, dir: Vec3, max?: number) => this.physics?.raycast(from, dir, max, self) ?? null };
  }

  toProject(name: string): Project { return { format: 'boleia', version: 1, name, scene: this.saved ?? this.scene.toJSON(), assets: this.assets.list }; }
  async loadProject(p: Project) {
    if (p?.format !== 'boleia' || !p.scene?.objects) throw new Error('Este arquivo não é um projeto da Boleia.');
    this.stop();
    const errors = await this.assets.load(p.assets ?? []);
    this.scene = Scene.from(p.scene);
    errors.forEach((e) => this.log('erro', `Recurso não carregado: ${e}`));
  }
}
