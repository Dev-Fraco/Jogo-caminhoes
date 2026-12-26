import { useSyncExternalStore } from 'react';
import type { AssetData } from '../engine/assets';
import { Engine, type Project } from '../engine/engine';
import { DEG, Quat, Vec3, clamp } from '../engine/math';
import type { View } from '../engine/renderer';
import { Scene, newId, type Component, type GameObject } from '../engine/scene';
import { truckProject } from '../samples';
import { loadLocal, saveLocal } from './storage';

export type Tool = 'move' | 'rotate' | 'scale';
export type Tab = 'hierarquia' | 'inspetor' | 'projeto' | 'console' | 'script';

/** Câmera do editor: gira em volta de um ponto. */
export class OrbitCamera {
  target = new Vec3(0, 1.5, 34); yaw = 35; pitch = -16; dist = 17; fov = 55;
  get rotation() { return Quat.euler(this.pitch, this.yaw, 0); }
  get position() { return this.target.sub(this.rotation.rotate(new Vec3(0, 0, -1)).scale(this.dist)); }
  view(): View { return { position: this.position, rotation: this.rotation, fov: this.fov, near: Math.max(0.03, this.dist * 0.004), far: 3000 }; }
  orbit(dx: number, dy: number) { this.yaw -= dx * 0.35; this.pitch = clamp(this.pitch - dy * 0.35, -89, 89); }
  /** Gira a cabeça sem sair do lugar. */
  look(dx: number, dy: number) { const p = this.position; this.orbit(dx * 0.6, dy * 0.6); this.target = p.add(this.rotation.rotate(new Vec3(0, 0, -1)).scale(this.dist)); }
  pan(dx: number, dy: number, height: number) { const k = (2 * this.dist * Math.tan((this.fov * DEG) / 2)) / height; this.target = this.target.add(this.rotation.rotate(new Vec3(-dx * k, dy * k, 0))); }
  zoom(f: number) { this.dist = clamp(this.dist * f, 0.3, 1500); }
  fly(x: number, y: number, z: number) { this.target = this.target.add(this.rotation.rotate(new Vec3(x, 0, z))).add(new Vec3(0, y, 0)); }
}

export class Editor {
  engine = new Engine();
  camera = new OrbitCamera();
  selection: string | null = null;
  tool: Tool = 'move';
  local = false;
  snap = false;
  view: 'cena' | 'jogo' = 'cena';
  tab: Tab = 'hierarquia';
  dock: 'projeto' | 'console' | 'script' = 'projeto';
  scriptAt: { go: string; index: number } | null = null;
  projectName = 'Projeto';
  expanded = new Set<string>();
  toast: { text: string; action?: string; run?: () => void } | null = null;
  saveState: 'salvo' | 'salvando' | 'erro' = 'salvo';
  ready = false;
  /** Quadros que ainda precisam ser desenhados no modo de edição. */
  dirty = 3;
  scanning = false;
  private version = 0;
  private subs = new Set<() => void>();
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private last = '';
  private timer = 0; private saveTimer = 0; private toastTimer = 0;

  constructor() { this.engine.onLog = () => queueMicrotask(this.notify); }

  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  snapshot = () => this.version;
  notify = () => { this.version++; this.dirty = 3; this.subs.forEach((f) => f()); };

  async init() {
    let p: Project | null = null;
    try { p = await loadLocal(); } catch { /* sem armazenamento: começa do exemplo */ }
    try { await this.load(p ?? truckProject()); } catch (e) { this.engine.log('erro', (e as Error).message); await this.load(truckProject()); }
    this.ready = true;
    this.notify();
  }
  private async load(p: Project) {
    await this.engine.loadProject(p);
    this.projectName = p.name;
    this.selection = null; this.scriptAt = null; this.view = 'cena';
    this.undoStack = []; this.redoStack = [];
    this.last = this.json();
  }
  /** Troca de projeto, com volta: nada se perde sem querer. */
  async open(p: Project) {
    const before = this.engine.toProject(this.projectName);
    try { await this.load(p); } catch (e) { await this.load(before); this.say((e as Error).message); return; }
    this.frameAll(); this.save(); this.notify();
    this.say(`"${p.name}" aberto`, 'Voltar ao anterior', async () => { await this.load(before); this.save(); this.notify(); });
  }
  say(text: string, action?: string, run?: () => void) {
    this.toast = { text, action, run };
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { this.toast = null; this.notify(); }, action ? 9000 : 4500);
    this.notify();
  }

  // ---- Histórico: guarda a cena inteira em texto; simples e sempre correto ----
  private json = () => JSON.stringify(this.engine.scene.toJSON());
  /** Avisa que a cena mudou. Mudanças seguidas (arrastar um controle) viram um passo só. */
  touch = () => { this.notify(); if (this.playing) return; clearTimeout(this.timer); this.timer = window.setTimeout(this.commit, 350); };
  commit = () => {
    clearTimeout(this.timer);
    if (this.playing) return;
    const now = this.json();
    if (now === this.last) return;
    this.undoStack.push(this.last); if (this.undoStack.length > 80) this.undoStack.shift();
    this.redoStack = []; this.last = now;
    this.save(); this.notify();
  };
  get canUndo() { return !this.playing && this.undoStack.length > 0; }
  get canRedo() { return !this.playing && this.redoStack.length > 0; }
  undo = () => { this.commit(); this.travel(this.undoStack, this.redoStack); };
  redo = () => { this.commit(); this.travel(this.redoStack, this.undoStack); };
  private travel(from: string[], to: string[]) {
    if (this.playing || !from.length) return;
    to.push(this.last); this.last = from.pop()!;
    this.engine.scene = Scene.from(JSON.parse(this.last));
    this.save(); this.notify();
  }
  private save() {
    this.saveState = 'salvando';
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(async () => {
      try { await saveLocal(this.engine.toProject(this.projectName)); this.saveState = 'salvo'; } catch { this.saveState = 'erro'; }
      this.notify();
    }, 600);
  }
  rename(n: string) { this.projectName = n; this.save(); this.notify(); }

  // ---- Jogar ----
  get playing() { return this.engine.mode === 'play'; }
  openScan = () => { if (this.playing) this.togglePlay(); this.scanning = true; this.toast = null; this.notify(); };
  togglePlay = () => {
    if (this.playing) { this.engine.stop(); this.view = 'cena'; }
    else { this.commit(); this.engine.play(); if (this.engine.scene.components('Camera').length) this.view = 'jogo'; (document.activeElement as HTMLElement)?.blur?.(); }
    this.notify();
  };
  togglePause = () => { this.engine.paused = !this.engine.paused; this.notify(); };
  step = () => { this.engine.paused = true; this.engine.update(1 / 60); this.notify(); };

  // ---- Seleção e objetos ----
  get selected(): GameObject | undefined { return this.engine.scene.byId(this.selection); }
  select(g: GameObject | null | undefined, reveal = true) {
    this.selection = g?.id ?? null;
    if (g && reveal) for (let p = g.parent; p; p = p.parent) this.expanded.add(p.id);
    this.notify();
  }
  create(name: string, setup: (g: GameObject) => void, parent: GameObject | null = null) {
    const g = this.engine.scene.create(name, parent);
    if (!parent) { const t = this.camera.target; g.position = new Vec3(Math.round(t.x * 10) / 10, 0, Math.round(t.z * 10) / 10); }
    setup(g);
    this.select(g); this.commit();
    return g;
  }
  duplicate = () => {
    const g = this.selected; if (!g) return;
    const c = this.engine.scene.instantiate(g.toJSON(), g.parent);
    c.name = g.name.replace(/( \d+)?$/, (m) => ` ${(parseInt(m) || 1) + 1}`);
    this.select(c); this.commit();
  };
  remove = () => {
    const g = this.selected; if (!g) return;
    this.engine.scene.destroy(g); this.select(g.parent); this.commit();
  };
  reparent(g: GameObject, p: GameObject | null, index = -1) {
    if (p?.isInside(g)) { this.say('Um objeto não pode entrar dentro dele mesmo'); return; }
    const pos = g.worldPosition, rot = g.worldRotation;
    if (g.parent === p && index > (p ? p.children : this.engine.scene.roots).indexOf(g)) index--;
    g.setParent(p, index); g.worldPosition = pos; g.worldRotation = rot;
    if (p) this.expanded.add(p.id);
    this.commit(); this.notify();
  }
  /** Centro e raio do que está desenhado a partir do objeto. */
  bounds(g: GameObject): { center: Vec3; radius: number } {
    this.engine.scene.updateWorld();
    const min = new Vec3(Infinity, Infinity, Infinity), max = new Vec3(-Infinity, -Infinity, -Infinity);
    g.walk((o) => {
      const pts: Vec3[] = [], r = o.getComponent('MeshRenderer'), m = r && this.engine.assets.mesh(r.props.mesh);
      if (m) for (let i = 0; i < 8; i++) pts.push(new Vec3(i & 1 ? m.max.x : m.min.x, i & 2 ? m.max.y : m.min.y, i & 4 ? m.max.z : m.min.z)); else pts.push(new Vec3());
      const w = o.world;
      for (const { x, y, z } of pts) {
        const a = w[0] * x + w[4] * y + w[8] * z + w[12], b = w[1] * x + w[5] * y + w[9] * z + w[13], c = w[2] * x + w[6] * y + w[10] * z + w[14];
        min.set(Math.min(min.x, a), Math.min(min.y, b), Math.min(min.z, c)); max.set(Math.max(max.x, a), Math.max(max.y, b), Math.max(max.z, c));
      }
    });
    return { center: min.add(max).scale(0.5), radius: Math.max(0.5, max.sub(min).length() / 2) };
  }
  focus = () => {
    const g = this.selected; if (!g) return;
    const b = this.bounds(g); this.camera.target = b.center; this.camera.dist = b.radius * 2.4; this.notify();
  };
  private frameAll() {
    const c = this.engine.cameraView(); if (!c) return;
    const e = c.rotation.toEuler(); this.camera.yaw = e.y; this.camera.pitch = clamp(e.x, -89, 89); this.camera.dist = 14;
    this.camera.target = c.position.add(c.rotation.rotate(new Vec3(0, 0, -1)).scale(14));
  }

  // ---- Scripts ----
  editScript(c: Component) {
    this.scriptAt = { go: c.gameObject.id, index: c.gameObject.components.indexOf(c) };
    this.dock = 'script'; this.tab = 'script'; this.notify();
  }
  get script(): Component | undefined { const c = this.scriptAt && this.engine.scene.byId(this.scriptAt.go)?.components[this.scriptAt.index]; return c && c.type === 'Script' ? c : undefined; }

  // ---- Recursos ----
  async importFile(f: File): Promise<string | null> {
    try {
      if (/\.(json|boleia)$/i.test(f.name)) { await this.open(JSON.parse(await f.text())); return null; }
      if (/\.gltf$/i.test(f.name)) throw new Error('Use o formato .glb (um arquivo só) em vez de .gltf.');
      const kind = /\.glb$/i.test(f.name) ? 'model' : f.type.startsWith('image/') ? 'texture' : null;
      if (!kind) throw new Error('Formato não aceito. Use .glb, imagem ou projeto .json.');
      const data = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(f); });
      const a: AssetData = { id: newId(), name: f.name, kind, data };
      await this.engine.assets.add(a);
      this.save(); this.say(kind === 'model' ? `${f.name} importado. Toque nele para pôr na cena` : `${f.name} importada`);
      return a.id;
    } catch (e) { this.say(`${f.name}: ${(e as Error).message}`); return null; }
  }
  savePrefab = () => {
    const g = this.selected; if (!g) return;
    this.engine.assets.list = [...this.engine.assets.list.filter((a) => !(a.kind === 'prefab' && a.name === g.name)), { id: newId(), name: g.name, kind: 'prefab', data: g.toJSON() }];
    this.save(); this.say(`Prefab "${g.name}" salvo no Projeto`);
  };
  place(a: AssetData) {
    const data = a.kind === 'prefab' ? a.data : this.engine.assets.model(a.id);
    if (!data) return;
    const g = this.engine.scene.instantiate(data), t = this.camera.target;
    g.position = new Vec3(t.x, a.kind === 'prefab' ? g.position.y : 0, t.z);
    this.select(g); this.commit();
  }
  removeAsset(id: string) { this.engine.assets.remove(id); this.save(); this.notify(); }
}

export const editor = new Editor();
export const useEditor = () => { useSyncExternalStore(editor.subscribe, editor.snapshot); return editor; };
