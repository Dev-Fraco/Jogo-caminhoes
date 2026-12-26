import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { ConsolePanel, Hierarchy, Inspector, ProjectPanel, ScriptPanel } from './Panels';
import { ScanDialog } from './ScanDialog';
import { Viewport } from './Viewport';
import { useEditor, type Tab } from './store';

const TABS: [Tab, string][] = [['hierarquia', 'Hierarquia'], ['inspetor', 'Inspetor'], ['projeto', 'Projeto'], ['script', 'Script'], ['console', 'Console']];
const PANEL: Record<Tab, () => JSX.Element> = { hierarquia: Hierarchy, inspetor: Inspector, projeto: ProjectPanel, console: ConsolePanel, script: ScriptPanel };
const COMPACT = '(max-width: 920px), (max-height: 520px)';

export function App() {
  const ed = useEditor(), [compact, setCompact] = useState(() => matchMedia(COMPACT).matches);
  useEffect(() => { void ed.init(); const m = matchMedia(COMPACT), f = () => setCompact(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  const errors = ed.engine.logs.filter((l) => l.level === 'erro').length;
  const tabs = (list: [Tab, string][], cur: Tab, pick: (t: Tab) => void) => (
    <div className="tabs" role="tablist">{list.map(([t, n]) => <button key={t} role="tab" aria-selected={cur === t} onClick={() => { pick(t); ed.notify(); }}>{n}{t === 'console' && errors > 0 && <b>{errors}</b>}</button>)}</div>
  );
  const Cur = PANEL[ed.tab], Dock = PANEL[ed.dock];
  return (
    <div className="app" data-compact={compact || undefined} data-playing={ed.playing || undefined}>
      <header className="top">
        <strong>Boleia</strong>
        <input id="projeto" aria-label="Nome do projeto" value={ed.projectName} onChange={(e) => ed.rename(e.target.value)} />
        <div className="play">
          <button className="go" aria-pressed={ed.playing} disabled={!ed.ready} onClick={ed.togglePlay}>{ed.playing ? 'Parar' : 'Jogar'}</button>
          {ed.playing && <><button aria-label="Pausar" title="Pausar" aria-pressed={ed.engine.paused} onClick={ed.togglePause}><Icon name="pause" /></button><button aria-label="Avançar um quadro" title="Avançar um quadro" onClick={ed.step}><Icon name="step" /></button></>}
        </div>
        <div className="hist">
          <button aria-label="Desfazer" title="Desfazer (Ctrl+Z)" disabled={!ed.canUndo} onClick={ed.undo}><Icon name="undo" /></button>
          <button aria-label="Refazer" title="Refazer (Ctrl+Y)" disabled={!ed.canRedo} onClick={ed.redo}><Icon name="redo" /></button>
          <small role="status">{{ salvo: 'Salvo', salvando: 'Salvando', erro: 'Não salvo' }[ed.saveState]}</small>
        </div>
      </header>
      {!compact && <aside className="left"><div className="tabs"><span>Hierarquia</span></div><Hierarchy /></aside>}
      <Viewport />
      {!compact && <aside className="right"><div className="tabs"><span>Inspetor</span></div><Inspector /></aside>}
      <footer className="dock">
        {compact ? tabs(TABS, ed.tab, (t) => { ed.tab = t; }) : tabs(TABS.slice(2), ed.dock, (t) => { ed.dock = t as typeof ed.dock; })}
        {compact ? <Cur /> : <Dock />}
      </footer>
      {ed.scanning && <ScanDialog onClose={() => { ed.scanning = false; ed.notify(); }} />}
      {ed.toast && <div className="toast" role="status">{ed.toast.text}{ed.toast.action && <button onClick={() => { const r = ed.toast!.run; ed.toast = null; ed.notify(); r?.(); }}>{ed.toast.action}</button>}</div>}
    </div>
  );
}
