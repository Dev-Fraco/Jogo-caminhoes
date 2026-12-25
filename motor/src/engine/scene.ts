import { M4, Quat, Vec3, type Mat4 } from './math';

/** Descrição de um campo de componente: o Inspetor é montado a partir disto. */
export interface Field {
  key: string;
  label: string;
  type: 'number' | 'bool' | 'color' | 'vec3' | 'enum' | 'text' | 'texture' | 'mesh' | 'ref' | 'code' | 'params';
  def: any;
  min?: number; max?: number; step?: number;
  options?: string[];
  /** Mostra o campo só quando a condição vale. */
  when?: (p: Record<string, any>) => boolean;
}
export interface ComponentDef { type: string; label: string; multiple?: boolean; fields: Field[] }

const registry = new Map<string, ComponentDef>();
export const registerComponent = (d: ComponentDef) => { registry.set(d.type, d); };
export const componentDef = (type: string) => registry.get(type);
export const componentDefs = () => [...registry.values()];

const copy = <T>(v: T): T => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);

export class Component {
  enabled = true;
  props: Record<string, any> = {};
  /** Dados só de execução (corpo físico, partículas...). Nunca são salvos. */
  rt: any = null;
  constructor(public readonly type: string, public readonly gameObject: GameObject, props: Record<string, any> = {}) {
    for (const f of componentDef(type)?.fields ?? []) {
      this.props[f.key] = copy(f.key in props ? props[f.key] : f.def);
      // Atalho para scripts: luz.intensity = 2 em vez de luz.props.intensity = 2
      if (!(f.key in this)) Object.defineProperty(this, f.key, { get: () => this.props[f.key], set: (v) => { this.props[f.key] = v; } });
    }
  }
  [key: string]: any;
}

export interface GameObjectData {
  id: string; name: string; active: boolean; tag?: string;
  pos: number[]; rot: number[]; scl: number[];
  components: { type: string; enabled: boolean; props: Record<string, any> }[];
  children: GameObjectData[];
}

export const newId = () => Math.random().toString(36).slice(2, 10);

export class GameObject {
  id = newId();
  active = true;
  tag = '';
  position = new Vec3();
  rotation = new Quat();
  scale = new Vec3(1, 1, 1);
  parent: GameObject | null = null;
  children: GameObject[] = [];
  components: Component[] = [];
  /** Matriz de mundo do último quadro, atualizada por Scene.updateWorld(). */
  world: Mat4 = M4.identity();
  destroyed = false;
  constructor(public name = 'Objeto', public scene: Scene | null = null) {}

  get transform() { return this; }
  get euler() { return this.rotation.toEuler(); }
  set euler(v: Vec3) { this.rotation = Quat.euler(v.x, v.y, v.z); }
  get forward() { return this.worldRotation.rotate(new Vec3(0, 0, -1)); }
  get right() { return this.worldRotation.rotate(new Vec3(1, 0, 0)); }
  get up() { return this.worldRotation.rotate(new Vec3(0, 1, 0)); }

  localMatrix() { return M4.compose(this.position, this.rotation, this.scale); }
  worldMatrix(): Mat4 { return this.parent ? M4.mul(this.parent.worldMatrix(), this.localMatrix()) : this.localMatrix(); }
  get worldRotation(): Quat { return this.parent ? this.parent.worldRotation.mul(this.rotation) : this.rotation; }
  set worldRotation(q: Quat) { this.rotation = (this.parent ? this.parent.worldRotation.inverse().mul(q) : q).normalize(); }
  get worldPosition(): Vec3 { return M4.position(this.worldMatrix()); }
  set worldPosition(p: Vec3) { this.position = this.parent ? M4.point(M4.invert(this.parent.worldMatrix()), p) : p.clone(); }
  get activeInHierarchy(): boolean { return this.active && (!this.parent || this.parent.activeInHierarchy); }

  translate(x: number, y: number, z: number) { this.position = this.position.add(this.rotation.rotate(new Vec3(x, y, z))); }
  rotate(x: number, y: number, z: number) { this.rotation = this.rotation.mul(Quat.euler(x, y, z)).normalize(); }
  lookAt(p: Vec3) { this.worldRotation = Quat.look(p.sub(this.worldPosition)); }

  add(type: string, props: Record<string, any> = {}) {
    if (!componentDef(type)) throw new Error(`Componente desconhecido: ${type}`);
    const c = new Component(type, this, props);
    this.components.push(c);
    return c;
  }
  getComponent(type: string) { return this.components.find((c) => c.type === type); }
  setParent(p: GameObject | null, index = -1) {
    const siblings = this.parent ? this.parent.children : this.scene!.roots;
    const at = siblings.indexOf(this);
    if (at >= 0) siblings.splice(at, 1);
    this.parent = p;
    const list = p ? p.children : this.scene!.roots;
    list.splice(index < 0 ? list.length : index, 0, this);
  }
  isInside(o: GameObject): boolean { return this === o || (!!this.parent && this.parent.isInside(o)); }
  walk(fn: (g: GameObject) => void) { fn(this); for (const c of [...this.children]) c.walk(fn); }
  find(name: string): GameObject | undefined {
    if (this.name === name) return this;
    for (const c of this.children) { const r = c.find(name); if (r) return r; }
    return undefined;
  }
  toJSON(): GameObjectData {
    return {
      id: this.id, name: this.name, active: this.active, tag: this.tag || undefined,
      pos: this.position.toArray(), rot: this.rotation.toArray(), scl: this.scale.toArray(),
      components: this.components.map((c) => ({ type: c.type, enabled: c.enabled, props: copy(c.props) })),
      children: this.children.map((c) => c.toJSON()),
    };
  }
}

export interface Environment {
  zenith: string; horizon: string; ground: string; ambient: number; clouds: number; stars: number;
  fogDensity: number; exposure: number; bloom: number; gravity: number;
}
export const defaultEnv = (): Environment => ({
  zenith: '#2f6fc4', horizon: '#bcd6ea', ground: '#5b5a50', ambient: 1, clouds: 0.45, stars: 0,
  fogDensity: 0.0022, exposure: 1, bloom: 0.35, gravity: 9.81,
});
export interface SceneData { name: string; env: Environment; objects: GameObjectData[] }

export class Scene {
  name = 'Cena';
  env = defaultEnv();
  roots: GameObject[] = [];

  create(name = 'Objeto', parent: GameObject | null = null) {
    const g = new GameObject(name, this);
    g.parent = parent;
    (parent ? parent.children : this.roots).push(g);
    return g;
  }
  walk(fn: (g: GameObject) => void) { for (const r of [...this.roots]) r.walk(fn); }
  all() { const o: GameObject[] = []; this.walk((g) => o.push(g)); return o; }
  byId(id: string | null | undefined): GameObject | undefined {
    if (!id) return undefined;
    let r: GameObject | undefined;
    this.walk((g) => { if (g.id === id) r = g; });
    return r;
  }
  find(name: string) { for (const r of this.roots) { const f = r.find(name); if (f) return f; } return undefined; }
  findByTag(tag: string) { return this.all().filter((g) => g.tag === tag); }
  destroy(g: GameObject) {
    if (g.destroyed) return;
    g.walk((o) => { o.destroyed = true; });
    const list = g.parent ? g.parent.children : this.roots, i = list.indexOf(g);
    if (i >= 0) list.splice(i, 1);
  }
  /** Componentes ativos de um tipo. */
  components(type: string) {
    const out: Component[] = [];
    const visit = (g: GameObject) => {
      if (!g.active) return;
      for (const c of g.components) if (c.type === type && c.enabled) out.push(c);
      g.children.forEach(visit);
    };
    this.roots.forEach(visit);
    return out;
  }
  updateWorld() {
    const visit = (g: GameObject, p: Mat4 | null) => {
      const l = g.localMatrix();
      g.world = p ? M4.mul(p, l) : l;
      for (const c of g.children) visit(c, g.world);
    };
    for (const r of this.roots) visit(r, null);
  }

  /** Cria objetos a partir de dados salvos. Com `fresh`, gera ids novos e corrige as referências internas (duplicar, prefab). */
  instantiate(data: GameObjectData, parent: GameObject | null = null, fresh = true) {
    const ids = new Map<string, string>();
    const build = (d: GameObjectData, p: GameObject | null): GameObject => {
      const g = this.create(d.name, p);
      if (fresh) ids.set(d.id, g.id); else g.id = d.id;
      g.active = d.active !== false;
      g.tag = d.tag ?? '';
      g.position = Vec3.from(d.pos);
      g.rotation = new Quat(d.rot[0], d.rot[1], d.rot[2], d.rot[3]);
      g.scale = Vec3.from(d.scl);
      for (const c of d.components) if (componentDef(c.type)) g.add(c.type, c.props).enabled = c.enabled !== false;
      d.children.forEach((c) => build(c, g));
      return g;
    };
    const root = build(data, parent);
    if (fresh) root.walk((g) => {
      for (const c of g.components) for (const f of componentDef(c.type)!.fields)
        if (f.type === 'ref' && ids.has(c.props[f.key])) c.props[f.key] = ids.get(c.props[f.key]);
    });
    return root;
  }
  toJSON(): SceneData { return { name: this.name, env: { ...this.env }, objects: this.roots.map((r) => r.toJSON()) }; }
  static from(d: SceneData) {
    const s = new Scene();
    s.name = d.name;
    s.env = { ...defaultEnv(), ...d.env };
    d.objects.forEach((o) => s.instantiate(o, null, false));
    return s;
  }
}
