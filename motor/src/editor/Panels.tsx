import { useEffect, useRef, useState } from 'react';
import { BUILTIN_TEXTURES } from '../engine/assets';
import { PRIMITIVES } from '../engine/components';
import { Quat, Vec3 } from '../engine/math';
import { componentDef, componentDefs, type Component, type Field, type GameObject } from '../engine/scene';
import { scriptParams } from '../engine/scripting';
import { SAMPLES } from '../samples';
import { Icon } from './Icon';
import { exportFile } from './storage';
import { editor, useEditor } from './store';

// ---------- Hierarquia ----------
const iconOf = (g: GameObject) => (g.getComponent('Vehicle') ? 'truck' : g.getComponent('Light') ? 'light' : g.getComponent('Camera') ? 'camera' : g.getComponent('Road') ? 'road' : g.getComponent('MeshRenderer') ? 'box' : 'group');
const colliderOf: Record<string, string> = { Esfera: 'Esfera', Cilindro: 'Cilindro', Cone: 'Cilindro', Cápsula: 'Cilindro', Rampa: 'Rampa', Plano: 'Plano' };

function createItem(what: string) {
  const child = editor.selected && !PRIMITIVES.includes(what) && what === 'Objeto vazio' ? editor.selected : null;
  if (PRIMITIVES.includes(what)) editor.create(what, (g) => {
    g.position.y = what === 'Plano' ? 0 : what === 'Cápsula' ? 1 : 0.5;
    g.add('MeshRenderer', { mesh: what, color: '#d9d9d9' }); g.add('Collider', { shape: colliderOf[what] ?? 'Caixa', size: what === 'Cápsula' ? [1, 2, 1] : [1, 1, 1] });
  });
  else if (what === 'Câmera') editor.create(what, (g) => { g.position = editor.camera.position; g.rotation = editor.camera.rotation; g.add('Camera'); });
  else if (what.startsWith('Luz')) editor.create(what, (g) => { g.position.y = 4; const kind = what === 'Luz direcional' ? 'Direcional' : what === 'Luz de holofote' ? 'Holofote' : 'Ponto'; if (kind !== 'Ponto') g.euler = new Vec3(-60, 0, 0); g.add('Light', { kind, intensity: kind === 'Direcional' ? 3 : kind === 'Ponto' ? 8 : 30 }); });
  else if (what === 'Partículas') editor.create(what, (g) => { g.position.y = 0.5; g.add('Particles'); });
  else if (what === 'Estrada') editor.create(what, (g) => {
    g.position.y = 0.04; g.add('Road', { closed: false });
    [[0, 20], [0, 0], [10, -20], [10, -45]].forEach(([x, z], i) => { const p = g.scene!.create(`Ponto ${i + 1}`, g); p.position = new Vec3(x, 0, z); });
    editor.expanded.add(g.id);
  });
  else editor.create('Objeto', () => {}, child);
}

export function Hierarchy() {
  const ed = useEditor(), [q, setQ] = useState(''), roots = ed.engine.scene.roots, [drop, setDrop] = useState('');
  const row = (g: GameObject, depth: number, flat = false): JSX.Element => {
    const open = ed.expanded.has(g.id);
    return (
      <div key={g.id}>
        <div className={`row ${drop === g.id ? 'drop' : ''}`} role="treeitem" aria-selected={ed.selection === g.id} aria-expanded={g.children.length ? open : undefined} data-off={!g.activeInHierarchy || undefined} style={{ paddingLeft: 4 + depth * 14 }}
          draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', g.id); }} onDragOver={(e) => { e.preventDefault(); setDrop(g.id); }} onDragLeave={() => setDrop('')}
          onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setDrop(''); const o = ed.engine.scene.byId(e.dataTransfer.getData('text/plain')); if (o && o !== g) ed.reparent(o, g); }}
          onClick={() => ed.select(g, flat)} onDoubleClick={() => { ed.select(g); ed.focus(); }}>
          {!flat && g.children.length ? <button className="caret" data-open={open || undefined} aria-label={open ? 'Recolher' : 'Expandir'} onClick={(e) => { e.stopPropagation(); if (open) ed.expanded.delete(g.id); else ed.expanded.add(g.id); ed.notify(); }}><Icon name="caret" /></button> : <i className="caret" />}
          <Icon name={iconOf(g)} /><span>{g.name}</span>
        </div>
        {open && !flat && g.children.map((c) => row(c, depth + 1))}
      </div>
    );
  };
  const found = q ? ed.engine.scene.all().filter((g) => g.name.toLowerCase().includes(q.toLowerCase())).slice(0, 150) : [];
  return (
    <div className="panel">
      <div className="bar">
        <select id="criar" className="create" aria-label="Criar objeto" value="" onChange={(e) => createItem(e.target.value)}>
          <option value="" disabled>+ Criar</option>
          <option>Objeto vazio</option>
          <optgroup label="Formas 3D">{PRIMITIVES.map((p) => <option key={p}>{p}</option>)}</optgroup>
          <optgroup label="Luz e câmera">{['Luz de ponto', 'Luz de holofote', 'Luz direcional', 'Câmera'].map((p) => <option key={p}>{p}</option>)}</optgroup>
          <optgroup label="Mundo"><option>Estrada</option><option>Partículas</option></optgroup>
        </select>
        <input id="busca" type="search" placeholder="Buscar" aria-label="Buscar objeto" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="scroll tree" role="tree" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const o = ed.engine.scene.byId(e.dataTransfer.getData('text/plain')); if (o) ed.reparent(o, null); }}>
        {q ? found.map((g) => row(g, 0, true)) : roots.map((g) => row(g, 0))}
        {q && !found.length && <p className="empty">Nenhum objeto com esse nome.</p>}
        {!q && !roots.length && <p className="empty">A cena está vazia. Use Criar para começar.</p>}
      </div>
    </div>
  );
}

// ---------- Campos ----------
const fmt = (v: number) => String(Math.round(v * 1000) / 1000).replace('.', ',');
/** Número com digitação livre e arraste no rótulo para ajustar. */
function Num({ value, onChange, step = 0.1, min = -Infinity, max = Infinity, label, id }: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; label: string; id: string }) {
  const [text, setText] = useState<string | null>(null), start = useRef<{ x: number; v: number } | null>(null);
  const put = (v: number) => onChange(Math.min(max, Math.max(min, v)));
  const done = () => { if (text !== null) { const v = parseFloat(text.replace(',', '.')); if (Number.isFinite(v)) put(v); setText(null); } };
  return (
    <span className="num">
      <label htmlFor={id} title="Arraste para ajustar" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = { x: e.clientX, v: value }; }}
        onPointerMove={(e) => { if (start.current) { const d = Math.round((e.clientX - start.current.x) / 2); if (d) put(Math.round((start.current.v + d * step) * 1e4) / 1e4); } }}
        onPointerUp={() => { start.current = null; }} onPointerCancel={() => { start.current = null; }}>{label}</label>
      <input id={id} inputMode="text" autoComplete="off" value={text ?? fmt(value)} onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} onBlur={done}
        onKeyDown={(e) => { if (e.key === 'Enter') done(); if (e.key === 'Escape') setText(null); if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setText(null); put(value + (e.key === 'ArrowUp' ? step : -step)); } }} />
    </span>
  );
}
const Vec = ({ value, onChange, label, id, step = 0.1 }: { value: number[]; onChange: (v: number[]) => void; label: string; id: string; step?: number }) => (
  <div className="field vec"><span>{label}</span><div>{['X', 'Y', 'Z'].map((a, i) => <Num key={a} id={`${id}-${a}`} label={a} step={step} value={value[i]} onChange={(v) => { const n = [...value]; n[i] = v; onChange(n); }} />)}</div></div>
);

function FieldRow({ f, value, set, id }: { f: Field; value: any; set: (v: any) => void; id: string }) {
  const ed = editor, assets = ed.engine.assets;
  if (f.type === 'vec3') return <Vec id={id} label={f.label} value={value} onChange={set} />;
  if (f.type === 'number') {
    const slide = f.max !== undefined && f.max - (f.min ?? 0) <= 4;
    return (
      <div className="field"><label htmlFor={slide ? `${id}-s` : id}>{f.label}</label><div>
        {slide && <input id={`${id}-s`} type="range" min={f.min} max={f.max} step={f.step} value={value} onChange={(e) => set(Number(e.target.value))} />}
        <Num id={id} label={slide ? '' : '↔'} value={value} step={f.step} min={f.min} max={f.max} onChange={set} /></div></div>
    );
  }
  if (f.type === 'bool') return <div className="field"><label htmlFor={id}>{f.label}</label><div><input id={id} type="checkbox" checked={!!value} onChange={(e) => set(e.target.checked)} /></div></div>;
  if (f.type === 'color') return <div className="field"><label htmlFor={id}>{f.label}</label><div><input id={id} type="color" value={value} onChange={(e) => set(e.target.value)} /><code>{value}</code></div></div>;
  if (f.type === 'text') return <div className="field"><label htmlFor={id}>{f.label}</label><div><input id={id} value={value} onChange={(e) => set(e.target.value)} /></div></div>;
  if (f.type === 'enum') return <div className="field"><label htmlFor={id}>{f.label}</label><div><select id={id} value={value} onChange={(e) => set(e.target.value)}>{f.options!.map((o) => <option key={o}>{o}</option>)}</select></div></div>;
  if (f.type === 'mesh') return <div className="field"><label htmlFor={id}>{f.label}</label><div><select id={id} value={value} onChange={(e) => set(e.target.value)}>{!PRIMITIVES.includes(value) && <option value={value}>{assets.meshName(value)}</option>}{PRIMITIVES.map((o) => <option key={o}>{o}</option>)}</select></div></div>;
  if (f.type === 'texture') return (
    <div className="field"><label htmlFor={id}>{f.label}</label><div>
      <select id={id} value={value} onChange={(e) => set(e.target.value)}>
        <option value="">Nenhuma</option>
        <optgroup label="Do motor">{BUILTIN_TEXTURES.map((o) => <option key={o}>{o}</option>)}</optgroup>
        <optgroup label="Do projeto">{assets.list.filter((a) => a.kind === 'texture').map((a) => <option key={a.id} value={`tex:${a.id}`}>{a.name}</option>)}{value.startsWith('glb:') && <option value={value}>Do modelo</option>}</optgroup>
      </select>
      <FileButton label="Enviar" accept="image/*" onFile={async (x) => { const a = await ed.importFile(x); if (a) set(`tex:${a}`); }} />
    </div></div>
  );
  if (f.type === 'ref') {
    // Peças que são só malha ficam de fora, senão a lista teria milhares de itens
    const list = ed.engine.scene.all().filter((g) => g.id === value || g.components.some((c) => c.type !== 'MeshRenderer' && c.type !== 'Wheel'));
    return <div className="field"><label htmlFor={id}>{f.label}</label><div><select id={id} value={value} onChange={(e) => set(e.target.value)}><option value="">Nenhum</option>{list.slice(0, 400).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></div></div>;
  }
  return null;
}
function FileButton({ label, accept, onFile }: { label: string; accept: string; onFile: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return <><button onClick={() => ref.current!.click()}>{label}</button><input ref={ref} type="file" hidden accept={accept} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} /></>;
}

// ---------- Inspetor ----------
function ComponentCard({ c, index }: { c: Component; index: number }) {
  const ed = editor, def = componentDef(c.type)!, [open, setOpen] = useState(true), id = `c${index}`;
  const set = (k: string) => (v: any) => { c.props[k] = v; ed.touch(); };
  return (
    <section className="card">
      <header>
        <button className="caret" data-open={open || undefined} aria-label="Mostrar campos" onClick={() => setOpen(!open)}><Icon name="caret" /></button>
        <input type="checkbox" aria-label={`Ativar ${def.label}`} checked={c.enabled} onChange={(e) => { c.enabled = e.target.checked; ed.touch(); }} />
        <h3>{c.type === 'Script' ? c.props.name : def.label}</h3>
        <button aria-label={`Remover ${def.label}`} title="Remover componente" onClick={() => { c.gameObject.components.splice(index, 1); ed.commit(); ed.notify(); }}><Icon name="x" /></button>
      </header>
      {open && <div className="fields">
        {def.fields.map((f) => {
          if (f.when && !f.when(c.props)) return null;
          if (f.type === 'code') return <button key={f.key} className="wide" onClick={() => ed.editScript(c)}>Editar código</button>;
          if (f.type === 'params') return scriptParams(c.props.code).map((p) => (
            <FieldRow key={p.name} id={`${id}-p-${p.name}`} value={c.props.params[p.name] ?? p.def} set={(v) => { c.props.params = { ...c.props.params, [p.name]: v }; ed.touch(); }}
              f={{ key: p.name, label: p.name, def: p.def, type: typeof p.def === 'number' ? 'number' : typeof p.def === 'boolean' ? 'bool' : 'text', step: 0.5 }} />
          ));
          return <FieldRow key={f.key} f={f} id={`${id}-${f.key}`} value={c.props[f.key]} set={set(f.key)} />;
        })}
      </div>}
    </section>
  );
}

/** Guarda o Euler digitado: o mesmo giro tem várias escritas, e o campo não deve pular enquanto a pessoa edita. */
const typed = new WeakMap<GameObject, { q: Quat; e: number[] }>();
function eulerOf(g: GameObject) {
  const t = typed.get(g), q = g.rotation;
  if (t && Math.abs(t.q.x * q.x + t.q.y * q.y + t.q.z * q.z + t.q.w * q.w) > 0.9999999) return t.e;
  return g.euler.toArray().map((v) => Math.round(v * 100) / 100);
}

const ENV: Field[] = [
  { key: 'zenith', label: 'Céu no alto', type: 'color', def: '' }, { key: 'horizon', label: 'Horizonte', type: 'color', def: '' }, { key: 'ground', label: 'Reflexo do chão', type: 'color', def: '' },
  { key: 'ambient', label: 'Luz ambiente', type: 'number', def: 1, min: 0, max: 3, step: 0.05 }, { key: 'clouds', label: 'Nuvens', type: 'number', def: 0, min: 0, max: 1, step: 0.01 }, { key: 'stars', label: 'Estrelas', type: 'number', def: 0, min: 0, max: 2, step: 0.05 },
  { key: 'fogDensity', label: 'Neblina', type: 'number', def: 0, min: 0, max: 0.05, step: 0.0005 }, { key: 'exposure', label: 'Exposição', type: 'number', def: 1, min: 0.1, max: 4, step: 0.05 }, { key: 'bloom', label: 'Brilho (bloom)', type: 'number', def: 0, min: 0, max: 2, step: 0.05 }, { key: 'gravity', label: 'Gravidade (m/s²)', type: 'number', def: 9.81, min: -20, max: 30, step: 0.1 },
];
const SKIES: Record<string, { env: Record<string, any>; sun: [number, number, number]; color: string; power: number }> = {
  Dia: { env: { zenith: '#2f6fc4', horizon: '#bcd6ea', stars: 0, ambient: 1, clouds: 0.45 }, sun: [-50, -128, 0], color: '#fff3e0', power: 3.4 },
  'Fim de tarde': { env: { zenith: '#2e4f94', horizon: '#f2b27a', stars: 0, ambient: 0.9, clouds: 0.55 }, sun: [-10, -128, 0], color: '#ffa860', power: 3.6 },
  Noite: { env: { zenith: '#060b1c', horizon: '#15233f', stars: 1, ambient: 0.8, clouds: 0.2 }, sun: [-35, 60, 0], color: '#9fb8ff', power: 0.25 },
  Nublado: { env: { zenith: '#8f9aa5', horizon: '#c5cace', stars: 0, ambient: 1.15, clouds: 0.95 }, sun: [-55, -128, 0], color: '#eef2f5', power: 0.7 },
};

export function Inspector() {
  const ed = useEditor(), g = ed.selected, scene = ed.engine.scene;
  if (!g) return (
    <div className="panel"><div className="scroll">
      <h2>Ambiente da cena</h2>
      <div className="chips">{Object.entries(SKIES).map(([n, s]) => <button key={n} onClick={() => {
        Object.assign(scene.env, s.env); const sun = scene.components('Light').find((l) => l.props.kind === 'Direcional');
        if (sun) { sun.gameObject.euler = new Vec3(...s.sun); sun.props.color = s.color; sun.props.intensity = s.power; } ed.commit(); ed.notify();
      }}>{n}</button>)}</div>
      <div className="fields">{ENV.map((f) => <FieldRow key={f.key} f={f} id={`env-${f.key}`} value={(scene.env as any)[f.key]} set={(v) => { (scene.env as any)[f.key] = v; ed.touch(); }} />)}</div>
      <p className="empty">Toque em um objeto da cena para editar o que ele tem.</p>
    </div></div>
  );
  const have = new Set(g.components.map((c) => c.type));
  const parents = scene.all().filter((o) => o === g.parent || (!o.isInside(g) && (o.children.length > 0 || !o.getComponent('MeshRenderer'))));
  return (
    <div className="panel" key={g.id}><div className="scroll">
      <div className="title">
        <input type="checkbox" aria-label="Objeto ativo" checked={g.active} onChange={(e) => { g.active = e.target.checked; ed.touch(); }} />
        <input id="nome" aria-label="Nome" value={g.name} onChange={(e) => { g.name = e.target.value; ed.touch(); }} />
        <button aria-label="Duplicar" title="Duplicar (Ctrl+D)" onClick={ed.duplicate}><Icon name="copy" /></button>
        <button aria-label="Excluir" title="Excluir (Delete)" onClick={ed.remove}><Icon name="trash" /></button>
      </div>
      <section className="card"><header><h3>Transformação</h3></header><div className="fields">
        <Vec id="pos" label="Posição" value={g.position.toArray()} onChange={(v) => { g.position = Vec3.from(v); ed.touch(); }} />
        <Vec id="rot" label="Rotação" step={1} value={eulerOf(g)} onChange={(v) => { g.euler = Vec3.from(v); typed.set(g, { q: g.rotation.clone(), e: v }); ed.touch(); }} />
        <Vec id="esc" label="Escala" step={0.05} value={g.scale.toArray()} onChange={(v) => { g.scale = Vec3.from(v); ed.touch(); }} />
        <div className="field"><label htmlFor="pai">Pai</label><div><select id="pai" value={g.parent?.id ?? ''} onChange={(e) => ed.reparent(g, scene.byId(e.target.value) ?? null)}><option value="">Nenhum (raiz)</option>{parents.slice(0, 400).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div></div>
        <div className="field"><label htmlFor="tag">Etiqueta</label><div><input id="tag" value={g.tag} onChange={(e) => { g.tag = e.target.value; ed.touch(); }} /></div></div>
      </div></section>
      {g.components.map((c, i) => <ComponentCard key={`${c.type}${i}`} c={c} index={i} />)}
      <select id="add-comp" className="create wide" aria-label="Adicionar componente" value="" onChange={(e) => { const c = g.add(e.target.value); ed.commit(); if (c.type === 'Script') ed.editScript(c); ed.notify(); }}>
        <option value="" disabled>+ Adicionar componente</option>
        {componentDefs().filter((d) => d.multiple || !have.has(d.type)).map((d) => <option key={d.type} value={d.type}>{d.label}</option>)}
      </select>
      <button className="wide" onClick={ed.savePrefab}>Salvar como prefab</button>
    </div></div>
  );
}

// ---------- Projeto ----------
export function ProjectPanel() {
  const ed = useEditor(), list = ed.engine.assets.list;
  const save = async () => {
    ed.commit();
    try { if (!(await exportFile(`${ed.projectName}.boleia.json`, JSON.stringify(ed.engine.toProject(ed.projectName))))) ed.say('Este visualizador não permite baixar arquivos'); } catch { ed.say('O arquivo não foi salvo'); }
  };
  return (
    <div className="panel"><div className="scroll">
      <div className="bar">
        <FileButton label="Importar" accept=".glb,.json,.boleia,image/*" onFile={(f) => ed.importFile(f)} />
        <button onClick={ed.openScan}>Fotos para 3D</button>
        <button onClick={save}>Exportar projeto</button>
      </div>
      <h2>Recursos</h2>
      {list.length ? <ul className="assets">{list.map((a) => (
        <li key={a.id}>
          <button onClick={() => (a.kind === 'texture' ? ed.say('Escolha esta imagem no campo Textura de uma malha') : ed.place(a))}>
            {a.kind === 'texture' ? <img src={a.data} alt="" /> : <Icon name={a.kind === 'model' ? 'box' : 'group'} />}<b>{a.name}</b><small>{{ texture: 'Imagem', model: 'Modelo 3D', prefab: 'Prefab' }[a.kind]}</small>
          </button>
          <button aria-label={`Excluir ${a.name}`} onClick={() => ed.removeAsset(a.id)}><Icon name="x" /></button>
        </li>))}</ul>
        : <p className="empty">Importe modelos .glb e imagens, ou salve um objeto como prefab pelo Inspetor.</p>}
      <h2>Exemplos</h2>
      <ul className="assets">{SAMPLES.map((s) => <li key={s.name}><button onClick={() => ed.open(s.make())}><b>{s.name}</b><small>{s.about}</small></button></li>)}</ul>
    </div></div>
  );
}

// ---------- Console ----------
export function ConsolePanel() {
  const ed = useEditor(), end = useRef<HTMLDivElement>(null), logs = ed.engine.logs;
  useEffect(() => { end.current?.scrollTo(0, end.current.scrollHeight); }, [logs.length]);
  return (
    <div className="panel">
      <div className="bar"><button onClick={() => { ed.engine.logs = []; ed.notify(); }}>Limpar</button></div>
      <div className="scroll logs" ref={end}>{logs.map((l) => <p key={l.id} className={l.level}>{l.text}{l.count > 1 && <b>{l.count}</b>}</p>)}{!logs.length && <p className="empty">Mensagens de log() e erros dos scripts aparecem aqui.</p>}</div>
    </div>
  );
}

// ---------- Script ----------
const TOKENS = /(\/\/.*|\/\*[\s\S]*?\*\/)|('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)|\b(const|let|var|function|return|if|else|for|while|of|in|new|true|false|null|undefined|typeof)\b|\b(self|scene|input|time|physics|hud|log|param|Vec3|Quat)\b|\b(\d[\d.]*)\b/g;
function highlight(code: string) {
  const out: (string | JSX.Element)[] = []; let at = 0;
  for (const m of code.matchAll(TOKENS)) { out.push(code.slice(at, m.index)); const k = ['c', 's', 'k', 'a', 'n'][m.slice(1).findIndex((x) => x !== undefined)]; out.push(<i key={m.index} className={`t-${k}`}>{m[0]}</i>); at = m.index! + m[0].length; }
  out.push(code.slice(at) + '\n'); return out;
}
const API = [
  ['self.position, self.euler, self.scale', 'posição, giro em graus e tamanho'], ['self.translate(x, y, z), self.rotate(x, y, z)', 'move e gira nos eixos do objeto'], ["self.getComponent('Light').intensity = 5", 'lê e muda qualquer componente'],
  ["const v = param('velocidade', 5)", 'cria um campo no Inspetor'], ["input.axis('horizontal'), input.key('space'), input.keyDown('e')", 'teclado, controle e toque'], ["scene.find('Nome'), scene.instantiate('Prefab', posição), scene.destroy(objeto)", 'busca, cria e remove'],
  ["corpo.velocity, corpo.addImpulse(new Vec3(0, 5, 0))", "corpo = self.getComponent('Rigidbody')"], ['physics.raycast(origem, direção, distância)', 'devolve object, point, normal, distance'], ["hud.set('topo', 'Pontos: 3')", 'texto na tela: topo, centro, base, com -esquerda ou -direita'],
  ['onCollision(outro), onTrigger(outro), onTriggerExit(outro)', 'funções chamadas pela física'],
];
export function ScriptPanel() {
  const ed = useEditor(), all = ed.engine.scene.components('Script'), c = ed.script, pre = useRef<HTMLPreElement>(null);
  const code: string = c?.props.code ?? '';
  const set = (v: string) => { c!.props.code = v; ed.touch(); };
  return (
    <div className="panel">
      <div className="bar">
        <select id="script" aria-label="Script aberto" value={c ? `${c.gameObject.id}/${c.gameObject.components.indexOf(c)}` : ''} onChange={(e) => { const [go, i] = e.target.value.split('/'); ed.scriptAt = { go, index: Number(i) }; ed.notify(); }}>
          <option value="" disabled>{all.length ? 'Escolha um script' : 'Nenhum script na cena'}</option>
          {all.map((s) => { const k = `${s.gameObject.id}/${s.gameObject.components.indexOf(s)}`; return <option key={k} value={k}>{s.props.name} em {s.gameObject.name}</option>; })}
        </select>
      </div>
      {c ? <div className="code"><pre ref={pre} aria-hidden="true">{highlight(code)}</pre>
        <textarea id="codigo" aria-label="Código do script" spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off" value={code} onChange={(e) => set(e.target.value)} onScroll={(e) => { pre.current!.scrollTop = e.currentTarget.scrollTop; pre.current!.scrollLeft = e.currentTarget.scrollLeft; }}
          onKeyDown={(e) => { if (e.key !== 'Tab') return; e.preventDefault(); const t = e.currentTarget, s = t.selectionStart; set(code.slice(0, s) + '  ' + code.slice(t.selectionEnd)); requestAnimationFrame(() => t.setSelectionRange(s + 2, s + 2)); }} /></div>
        : <p className="empty">Selecione um objeto, adicione o componente Script e escreva aqui o comportamento dele.</p>}
      <details className="api"><summary>Comandos disponíveis</summary><dl>{API.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></details>
      {ed.playing && c && <p className="empty">Mudanças feitas durante o jogo somem ao parar.</p>}
    </div>
  );
}
