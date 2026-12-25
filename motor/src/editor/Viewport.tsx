import { useEffect, useRef, useState } from 'react';
import { Vec3 } from '../engine/math';
import { Icon } from './Icon';
import { Gizmo, Projector, pick } from './gizmo';
import { useEditor, type Editor, type Tool } from './store';

const TOOLS: [Tool, string, string][] = [['move', 'Mover', 'W'], ['rotate', 'Girar', 'E'], ['scale', 'Escalar', 'R']];

export function Viewport() {
  const ed = useEditor(), gl = useRef<HTMLCanvasElement>(null), over = useRef<HTMLCanvasElement>(null), stats = useRef<HTMLDivElement>(null), [error, setError] = useState('');
  useEffect(() => {
    try { ed.engine.attach(gl.current!); } catch (e) { setError((e as Error).message); return; }
    return run(ed, gl.current!, over.current!, stats.current!, setError);
  }, []);
  const scene = ed.view === 'cena', noCam = !scene && !ed.engine.scene.components('Camera').length;
  return (
    <section className="viewport" aria-label="Área de cena">
      <canvas ref={gl} />
      <canvas ref={over} className="overlay" />
      <div className="views" role="tablist">
        {(['cena', 'jogo'] as const).map((v) => <button key={v} role="tab" aria-selected={ed.view === v} onClick={() => { ed.view = v; ed.notify(); }}>{v === 'cena' ? 'Cena' : 'Jogo'}</button>)}
      </div>
      {scene && (
        <div className="tools" role="toolbar" aria-label="Ferramentas">
          {TOOLS.map(([t, label, key]) => <button key={t} title={`${label} (${key})`} aria-label={label} aria-pressed={ed.tool === t} onClick={() => { ed.tool = t; ed.notify(); }}><Icon name={t} /></button>)}
          <button title={ed.local ? 'Eixos do objeto' : 'Eixos do mundo'} aria-label="Eixos do objeto" aria-pressed={ed.local} onClick={() => { ed.local = !ed.local; ed.notify(); }}><Icon name={ed.local ? 'local' : 'globe'} /></button>
          <button title="Encaixe: 0,5 m, 15 graus" aria-label="Encaixe" aria-pressed={ed.snap} onClick={() => { ed.snap = !ed.snap; ed.notify(); }}><Icon name="magnet" /></button>
          <button title="Focar na seleção (F)" aria-label="Focar na seleção" disabled={!ed.selection} onClick={ed.focus}><Icon name="focus" /></button>
        </div>
      )}
      <div className="stats" ref={stats} />
      {!scene && [...ed.engine.hudText].map(([slot, text]) => <div key={slot} className={`hud ${slot}`}>{text}</div>)}
      {ed.playing && !scene && <TouchControls ed={ed} />}
      {noCam && <p className="notice">A cena não tem câmera. Crie uma em Criar, Câmera.</p>}
      {error && <p className="notice">{error}</p>}
    </section>
  );
}

/** Laço de desenho e gestos da área de cena. */
function run(ed: Editor, canvas: HTMLCanvasElement, over: HTMLCanvasElement, stats: HTMLElement, fail: (m: string) => void) {
  const ctx = over.getContext('2d')!, gizmo = new Gizmo(ed), keys = new Set<string>(), en = ed.engine;
  let raf = 0, last = performance.now(), quality = 1, frames = 0, spent = 0, hudKey = '';
  const coarse = matchMedia('(pointer: coarse)').matches;
  const projector = () => new Projector(ed.camera.view(), over.clientWidth || 1, over.clientHeight || 1);

  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min((now - last) / 1000, 0.25); last = now;
    if (!ed.ready) return;
    const live = ed.playing && !en.paused;
    if (keys.size && ed.view === 'cena') {
      const k = (a: string, b: string) => (keys.has(a) ? 1 : 0) - (keys.has(b) ? 1 : 0), v = (keys.has('shift') ? 40 : 12) * dt;
      ed.camera.fly(k('d', 'a') * v, k('e', 'q') * v, k('s', 'w') * v); ed.dirty = 3;
    }
    if (live) {
      en.update(dt);
      const h = JSON.stringify([...en.hudText]); if (h !== hudKey) { hudKey = h; ed.notify(); }
      // Aparelho lento: baixa a resolução aos poucos em vez de travar
      frames++; spent += dt;
      if (frames >= 45) {
        const ms = (spent / frames) * 1000; stats.textContent = `${Math.round(1000 / ms)} qps`;
        if (ms > 27 && quality > 0.5) quality = Math.max(0.5, quality * 0.8); frames = spent = 0;
      }
    } else { frames = spent = 0; if (!ed.playing) quality = 1; }
    if (!live && ed.dirty <= 0) return;
    ed.dirty--;
    const game = ed.view === 'jogo', view = (game && en.cameraView()) || ed.camera.view(), sel = ed.selected;
    try {
      en.render(view, { grid: !game && !ed.playing, selected: !game && sel ? [sel] : [], pixelRatio: Math.min(devicePixelRatio, coarse ? 1.5 : 2) * quality });
    } catch (e) { cancelAnimationFrame(raf); fail(`O desenho parou: ${(e as Error).message}`); return; }
    if (!live) { const s = en.renderer!.stats; stats.textContent = `${s.objects} malhas, ${(s.triangles / 1000).toFixed(0)} mil triângulos, ${s.drawCalls} chamadas`; }
    const r = Math.min(devicePixelRatio, 2), W = over.clientWidth, H = over.clientHeight;
    if (over.width !== Math.round(W * r) || over.height !== Math.round(H * r)) { over.width = Math.round(W * r); over.height = Math.round(H * r); }
    ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, W, H);
    if (!game) gizmo.draw(ctx, projector());
  };
  raf = requestAnimationFrame(loop);

  // Gestos: esquerdo/1 dedo gira, direito olha em volta, meio/2 dedos arrasta e aproxima
  const ptr = new Map<number, [number, number]>();
  let mode: 'orbit' | 'look' | 'pan' | 'gizmo' | null = null, moved = 0, pinch = 0;
  const at = (e: PointerEvent | WheelEvent): [number, number] => { const b = over.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const spread = () => { const [a, b] = [...ptr.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; };
  const down = (e: PointerEvent) => {
    if (ed.view !== 'cena') return;
    (document.activeElement as HTMLElement)?.blur?.();
    const p = at(e); over.setPointerCapture(e.pointerId); ptr.set(e.pointerId, p);
    if (ptr.size === 2) { if (mode === 'gizmo') { gizmo.drag = null; ed.commit(); } mode = 'pan'; pinch = spread(); moved = 99; return; }
    moved = 0;
    const g = ed.selected, h = e.button === 0 && !e.altKey && g ? gizmo.hit(projector(), g, p, e.pointerType === 'touch' ? 24 : 11) : null;
    if (h) { gizmo.begin(projector(), g!, h, p); mode = 'gizmo'; } else mode = e.button === 2 ? 'look' : e.button === 1 || e.shiftKey ? 'pan' : 'orbit';
    ed.dirty = 3;
  };
  const move = (e: PointerEvent) => {
    const p = at(e), q = ptr.get(e.pointerId);
    if (!q) {
      if (ed.view !== 'cena' || e.pointerType === 'touch') return;
      const g = ed.selected, h = g ? gizmo.hit(projector(), g, p, 11) : null;
      if (h !== gizmo.hover) { gizmo.hover = h; ed.dirty = 3; over.style.cursor = h ? 'grab' : ''; }
      return;
    }
    ptr.set(e.pointerId, p);
    const n = ptr.size, dx = (p[0] - q[0]) / n, dy = (p[1] - q[1]) / n;
    moved += Math.abs(dx) + Math.abs(dy);
    if (mode === 'gizmo') { const g = ed.selected; if (g) { gizmo.move(projector(), g, p); ed.notify(); } return; }
    if (moved < 4) return;
    if (mode === 'pan') { ed.camera.pan(dx, dy, over.clientHeight); if (n === 2) { const s = spread(); ed.camera.zoom(pinch / s); pinch = s; } }
    else if (mode === 'look') ed.camera.look(dx, dy); else if (mode === 'orbit') ed.camera.orbit(dx, dy);
    ed.dirty = 3;
  };
  const up = (e: PointerEvent) => {
    if (!ptr.delete(e.pointerId)) return;
    if (mode === 'gizmo') { gizmo.drag = null; ed.commit(); ed.dirty = 3; }
    else if (mode === 'orbit' && moved < 6 && e.type === 'pointerup') { en.scene.updateWorld(); ed.select(pick(ed, projector(), ...at(e))); }
    if (ptr.size === 0) { mode = null; keys.clear(); } else { mode = 'orbit'; moved = 99; }
  };
  const wheel = (e: WheelEvent) => { if (ed.view !== 'cena') return; e.preventDefault(); ed.camera.zoom(Math.exp(e.deltaY * (e.deltaMode ? 0.04 : 0.0012))); ed.dirty = 3; };
  const menu = (e: Event) => e.preventDefault();
  over.addEventListener('pointerdown', down); over.addEventListener('pointermove', move); over.addEventListener('pointerup', up); over.addEventListener('pointercancel', up);
  over.addEventListener('wheel', wheel, { passive: false }); over.addEventListener('contextmenu', menu);

  const typing = (e: KeyboardEvent) => /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName);
  const keydown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && k === 's') { e.preventDefault(); ed.commit(); ed.say('Projeto salvo neste navegador'); return; }
    if (ctrl && k === 'p') { e.preventDefault(); ed.togglePlay(); return; }
    if (typing(e)) return;
    if (ctrl && k === 'z') { e.preventDefault(); if (e.shiftKey) ed.redo(); else ed.undo(); return; }
    if (ctrl && k === 'y') { e.preventDefault(); ed.redo(); return; }
    if (ctrl && k === 'd') { e.preventDefault(); ed.duplicate(); return; }
    if (ctrl || ed.view !== 'cena') return;
    if (mode === 'look') { if ('wasdqe'.includes(k) || k === 'shift') keys.add(k); return; }
    if (k === 'delete' || k === 'backspace') ed.remove();
    else if (k === 'f') ed.focus();
    else if (k === 'escape') ed.select(null);
    else { const t = ({ w: 'move', e: 'rotate', r: 'scale' } as Record<string, Tool>)[k]; if (t) { ed.tool = t; ed.notify(); } }
  };
  const keyup = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
  window.addEventListener('keydown', keydown); window.addEventListener('keyup', keyup);
  en.input.attach(window);
  const ro = new ResizeObserver(() => { ed.dirty = 3; }); ro.observe(canvas);
  const show = () => { ed.dirty = 3; last = performance.now(); }; document.addEventListener('visibilitychange', show);
  return () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('keydown', keydown); window.removeEventListener('keyup', keyup); document.removeEventListener('visibilitychange', show); };
}

function TouchControls({ ed }: { ed: Editor }) {
  const base = useRef<HTMLDivElement>(null), knob = useRef<HTMLDivElement>(null), { input } = ed.engine;
  const move = (e: React.PointerEvent) => {
    if (!base.current!.hasPointerCapture(e.pointerId)) return;
    const b = base.current!.getBoundingClientRect(), r = b.width / 2, v = new Vec3((e.clientX - b.left - r) / (r * 0.7), -(e.clientY - b.top - r) / (r * 0.7)), l = Math.max(1, v.length());
    const x = v.x / l, y = v.y / l; input.stick = { x: Math.abs(x) < 0.12 ? 0 : x, y: Math.abs(y) < 0.18 ? 0 : y };
    knob.current!.style.transform = `translate(${x * r * 0.6}px, ${-y * r * 0.6}px)`;
  };
  const end = () => { input.stick = { x: 0, y: 0 }; knob.current!.style.transform = ''; };
  const hold = (k: string) => ({ onPointerDown: (e: React.PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); input.set(k, true); }, onPointerUp: () => input.set(k, false), onPointerCancel: () => input.set(k, false) });
  return (
    <div className="touch">
      <div className="stick" ref={base} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }} onPointerMove={move} onPointerUp={end} onPointerCancel={end}><div ref={knob} /></div>
      <div className="pads"><button {...hold('c')}>C</button><button {...hold('l')}>L</button><button {...hold('r')}>R</button><button className="big" {...hold('space')}>Freio</button></div>
    </div>
  );
}
