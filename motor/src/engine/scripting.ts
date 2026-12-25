import type { Engine } from './engine';
import { Quat, Vec3 } from './math';
import type { Component, GameObject } from './scene';

export const DEFAULT_SCRIPT = `// "self" é o objeto que tem este script.
// param() cria um campo que aparece no Inspetor.
const velocidade = param('velocidade', 90);

function start() {
  log('Olá de ' + self.name);
}

function update(dt) {
  self.rotate(0, velocidade * dt, 0);
}
`;

export interface ScriptHooks { start?: () => void; update?: (dt: number) => void; onCollision?: (o: GameObject) => void; onTrigger?: (o: GameObject) => void; onTriggerExit?: (o: GameObject) => void }

/** Parâmetros declarados com param('nome', padrão), na ordem do código. */
export function scriptParams(code: string): { name: string; def: number | string | boolean }[] {
  const out: { name: string; def: any }[] = [], re = /\bparam\(\s*(['"])(.+?)\1\s*,\s*(-?[\d.]+|true|false|'[^']*'|"[^"]*")\s*\)/g;
  for (const m of code.replace(/^\s*\/\/.*$/gm, '').matchAll(re)) {
    const raw = m[3], def = raw === 'true' ? true : raw === 'false' ? false : /^['"]/.test(raw) ? raw.slice(1, -1) : Number(raw);
    if (!out.some((p) => p.name === m[2])) out.push({ name: m[2], def });
  }
  return out;
}

const NAMES = ['self', 'scene', 'input', 'time', 'physics', 'hud', 'log', 'param', 'Vec3', 'Quat'];
const HOOKS = ['start', 'update', 'onCollision', 'onTrigger', 'onTriggerExit'];

/** Compila o código do usuário. Se a página proíbe eval, usa uma tag <script>, que costuma ser permitida. */
function compile(code: string, file: string): { fn: (...a: any[]) => ScriptHooks; offset: number } {
  const tail = `\n;return {${HOOKS.map((h) => `${h}: typeof ${h} === 'function' ? ${h} : undefined`).join(',')}};\n`;
  try {
    return { fn: new Function(...NAMES, `"use strict";${code}${tail}//# sourceURL=${file}`) as any, offset: 2 };
  } catch (e) {
    if (e instanceof SyntaxError || typeof document === 'undefined') throw e;
  }
  const w = window as any;
  let err = '';
  const onError = (ev: ErrorEvent) => { err = ev.message; ev.preventDefault(); };
  w.__boleia = undefined;
  window.addEventListener('error', onError);
  const s = document.createElement('script');
  s.textContent = `window.__boleia=function(${NAMES.join(',')}){"use strict";${code}${tail}}\n//# sourceURL=${file}`;
  document.head.append(s); s.remove();
  window.removeEventListener('error', onError);
  if (!w.__boleia) throw new SyntaxError(err || 'Não foi possível compilar o script.');
  return { fn: w.__boleia, offset: 0 };
}

export class Scripts {
  private live = new Map<Component, { hooks: ScriptHooks; started: boolean; offset: number }>();
  private dead = new Set<Component>();
  constructor(private engine: Engine) {}

  private file = (c: Component) => `${String(c.props.name).replace(/[^\p{L}\w-]/gu, '_')}.js`;
  private fail(c: Component, e: unknown, offset = 0) {
    this.dead.add(c);
    const err = e as Error, line = err.stack?.split(this.file(c) + ':')[1]?.match(/^\d+/)?.[0];
    this.engine.log('erro', `${c.props.name}${line ? ` (linha ${Number(line) - offset})` : ''} em "${c.gameObject.name}": ${err.message}. O script foi parado.`);
  }
  private run(c: Component, fn: (h: ScriptHooks) => void) {
    const l = this.live.get(c);
    if (!l || this.dead.has(c) || c.gameObject.destroyed) return;
    try { fn(l.hooks); } catch (e) { this.fail(c, e, l.offset); }
  }

  update(dt: number) {
    const en = this.engine, list = en.scene.components('Script');
    for (const c of list) if (!this.live.has(c) && !this.dead.has(c)) {
      let offset = 0;
      try {
        const { fn, offset: o } = compile(c.props.code, this.file(c)); offset = o;
        const param = (n: string, d: any) => c.props.params?.[n] ?? d;
        const hooks = fn(c.gameObject, en.scriptScene, en.input, en.time, en.scriptPhysics(c.gameObject), en.hud, (...a: unknown[]) => en.log('info', a.map(show).join(' ')), param, Vec3, Quat);
        this.live.set(c, { hooks, started: false, offset });
      } catch (e) { this.fail(c, e, offset); }
    }
    for (const c of list) { const l = this.live.get(c); if (l && !l.started) { l.started = true; this.run(c, (h) => h.start?.()); } }
    for (const c of list) this.run(c, (h) => h.update?.(dt));
  }
  contact(target: GameObject, other: GameObject, hook: 'onCollision' | 'onTrigger' | 'onTriggerExit') {
    target.walk((g) => { for (const c of g.components) if (c.type === 'Script' && c.enabled) this.run(c, (h) => h[hook]?.(other)); });
  }
}

function show(v: unknown): string {
  if (typeof v === 'number') return String(Math.round(v * 1000) / 1000);
  if (v instanceof Vec3) return `(${[v.x, v.y, v.z].map((n) => n.toFixed(2)).join(', ')})`;
  if (v && typeof v === 'object') { if ('name' in v) return String((v as any).name); try { return JSON.stringify(v); } catch { return String(v); } }
  return String(v);
}
