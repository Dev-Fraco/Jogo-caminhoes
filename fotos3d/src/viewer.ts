import '../../motor/src/engine/components';
import { Assets } from '../../motor/src/engine/assets';
import { M4, Quat, Vec3, clamp } from '../../motor/src/engine/math';
import { Renderer } from '../../motor/src/engine/renderer';
import { Puppet } from './anima';
import { Scene, type GameObject } from '../../motor/src/engine/scene';

const SIZE = 2; // o modelo é mostrado sempre deste tamanho, seja uma caneca ou um caminhão

/** Mostra um .glb em cima de uma base giratória. Um dedo gira, dois aproximam. */
export class Viewer {
  private renderer: Renderer; private assets = new Assets(); private scene: Scene;
  private puppet: Puppet | null = null; private clip = -1; private clock = 0;
  private raf = 0; private last = 0; private dirty = true; private spin = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  private yaw = 30; private pitch = -16; private dist = 5.2; private mid = 1; private off = new AbortController(); private watch: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement, private fail: (m: string) => void) {
    this.renderer = new Renderer(canvas, this.assets);
    this.scene = Scene.from({ name: 'Estúdio', env: { zenith: '#ffffff', horizon: '#e9e4e2', ground: '#cfc6c4', ambient: 0.9, clouds: 0, stars: 0, fogDensity: 0, exposure: 1, bloom: 0, gravity: 9.81 }, objects: [] });
    const sun = this.scene.create('Luz'); sun.rotation = Quat.euler(-52, 35, 0); sun.add('Light', { kind: 'Direcional', intensity: 1.5, color: '#ffffff' });
    this.gestures();
    this.watch = new ResizeObserver(() => { this.dirty = true; }); this.watch.observe(canvas);
  }

  async show(glb: ArrayBuffer) {
    const data = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(new Blob([glb])); });
    await this.assets.add({ id: 'm', name: 'modelo', kind: 'model', data });
    if (this.off.signal.aborted) return;
    const g = this.scene.instantiate(this.assets.model('m')!); this.scene.updateWorld();
    const m = this.bounds(g), size = m.max.sub(m.min), k = SIZE / Math.max(size.x, size.y, size.z), wide = (Math.hypot(size.x, size.z) * k) / 2;
    g.scale = new Vec3(k, k, k);
    g.position = new Vec3((-(m.min.x + m.max.x) / 2) * k, -m.min.y * k, (-(m.min.z + m.max.z) / 2) * k);
    this.puppet = Puppet.from(glb, this.part); if (this.puppet) { this.play(0); this.yaw = 18; this.pitch = -6; this.dist = 4; }
    const base = this.scene.create('Base'); base.position = new Vec3(0, -0.06, 0); base.scale = new Vec3(wide * 2.3, 0.12, wide * 2.3); base.add('MeshRenderer', { mesh: 'Cilindro', color: '#f4f0ee', roughness: 0.7 });
    this.mid = (size.y * k) / 2; this.dirty = true; this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  private part = (i: number) => this.assets.mesh(`glb:m:${i}:0`);
  /** Nomes das animações do personagem; vazio quando o modelo é um objeto parado. */
  get clips() { return this.puppet?.clips.map((c) => c.name) ?? []; }
  /** Toca uma animação; -1 mostra a pose de repouso. */
  play(i: number) { this.clip = i; this.clock = 0; this.puppet?.pose(i, 0, this.part); this.dirty = true; }

  /** Aproxima no rosto, de frente, ou volta para o corpo inteiro. */
  close(face: boolean) { this.mid = face ? SIZE * 0.94 : SIZE / 2; this.dist = face ? 0.85 : 4; this.yaw = face ? 0 : 18; this.pitch = face ? -5 : -6; this.spin = false; this.dirty = true; }

  /** Caixa em volta de todas as partes: o arquivo da IA pode vir em pedaços e com a sua própria posição. */
  private bounds(g: GameObject) {
    let min = new Vec3(Infinity, Infinity, Infinity), max = new Vec3(-Infinity, -Infinity, -Infinity);
    g.walk((o) => { const c = o.getComponent('MeshRenderer'), m = c && this.assets.mesh(c.props.mesh); if (m) for (let i = 0; i < 8; i++) { const p = M4.point(o.world, new Vec3(i & 1 ? m.max.x : m.min.x, i & 2 ? m.max.y : m.min.y, i & 4 ? m.max.z : m.min.z)); min = new Vec3(Math.min(min.x, p.x), Math.min(min.y, p.y), Math.min(min.z, p.z)); max = new Vec3(Math.max(max.x, p.x), Math.max(max.y, p.y), Math.max(max.z, p.z)); } });
    if (min.x > max.x) throw new Error('O arquivo veio sem nenhum objeto.');
    return { min, max };
  }

  private draw() {
    const a = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight), rot = Quat.euler(this.pitch, this.yaw, 0), far = this.dist * Math.max(1, 1 / a); // tela em pé: afasta para caber na largura
    const position = new Vec3(0, this.mid, 0).sub(rot.rotate(new Vec3(0, 0, -1)).scale(far));
    this.scene.updateWorld();
    this.renderer.render(this.scene, { position, rotation: rot, fov: 36, near: 0.05, far: 100 }, [], { time: 0, pixelRatio: Math.min(devicePixelRatio, 2) });
  }
  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    const moving = this.puppet !== null && this.clip >= 0; if (moving) { this.clock += dt; this.puppet!.pose(this.clip, this.clock, this.part); }
    if (this.spin) this.yaw += dt * 22; else if (!this.dirty && !moving) return;
    this.dirty = false;
    try { this.draw(); } catch (e) { cancelAnimationFrame(this.raf); this.fail(`O desenho parou: ${(e as Error).message}`); }
  };

  /** Miniatura para a lista de modelos. */
  thumb() {
    this.draw(); // no mesmo quadro: depois dele o navegador limpa a tela
    const c = document.createElement('canvas'), s = Math.min(this.canvas.width, this.canvas.height); c.width = c.height = 240;
    c.getContext('2d')!.drawImage(this.canvas, (this.canvas.width - s) / 2, (this.canvas.height - s) / 2, s, s, 0, 0, 240, 240);
    return c.toDataURL('image/jpeg', 0.85);
  }

  private gestures() {
    const c = this.canvas, ptr = new Map<number, [number, number]>(), o = { signal: this.off.signal };
    const zoom = (f: number) => { this.dist = clamp(this.dist * f, this.puppet ? 0.7 : 1.6, 12); this.spin = false; this.dirty = true; };
    const turn = (dx: number, dy: number) => { this.yaw -= dx * 0.4; this.pitch = clamp(this.pitch - dy * 0.4, -89, 0); this.spin = false; this.dirty = true; };
    const gap = () => { const [a, b] = [...ptr.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; };
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); this.spin = false; }, o);
    c.addEventListener('pointermove', (e) => {
      const p = ptr.get(e.pointerId); if (!p) return;
      const before = ptr.size === 2 ? gap() : 0; ptr.set(e.pointerId, [e.clientX, e.clientY]);
      if (before) zoom(before / gap()); else turn(e.clientX - p[0], e.clientY - p[1]);
    }, o);
    for (const t of ['pointerup', 'pointercancel'] as const) c.addEventListener(t, (e) => { ptr.delete(e.pointerId); }, o);
    c.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0012)); }, { ...o, passive: false });
    c.addEventListener('keydown', (e) => {
      const k = ({ ArrowLeft: [-25, 0], ArrowRight: [25, 0], ArrowUp: [0, -25], ArrowDown: [0, 25] } as Record<string, number[]>)[e.key];
      if (k) { e.preventDefault(); turn(k[0], k[1]); } else if (e.key === '+' || e.key === '=') zoom(0.85); else if (e.key === '-') zoom(1.18);
    }, o);
  }
  dispose() { cancelAnimationFrame(this.raf); this.off.abort(); this.watch.disconnect(); this.renderer.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
