import { useRef, useState } from 'react';
import { bringClub, canEditWorld, championsByYear, foreignClubs, giveMoney, godSimulate, MAX_YEARS_PER_BATCH, newGodWorld, swapDivision, titleRanking, type SimProgress } from '../engine/god';
import { simLeagues } from '../engine/sim';
import { formatBudget } from '../newgame/format';
import type { GameState } from '../engine/types';
import { ClubBadge } from './ClubBadge';
import { Screen } from './Screen';

const KEY = 'vrfc-god-v1';
const load = (): GameState | null => { try { const s = localStorage.getItem(KEY); return s ? (JSON.parse(s) as GameState) : null; } catch { return null; } };
const store = (g: GameState | null) => { try { if (g) localStorage.setItem(KEY, JSON.stringify(g)); else localStorage.removeItem(KEY); } catch { /* sem espaço: segue sem salvar */ } };

type Tab = 'clubes' | 'simular' | 'campeoes' | 'trazer';
const MONEY = [[1_000_000, '+R$ 1 mi'], [10_000_000, '+R$ 10 mi'], [100_000_000, '+R$ 100 mi'], [1_000_000_000, '+R$ 1 bi']] as const;
const power = (g: GameState, id: string) => { const s = (g.teams[id]?.players ?? []).map((p) => p.strength).sort((a, b) => b - a).slice(0, 14); return s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length) : 0; };

export function GodScreen({ onBack }: { onBack: () => void }) {
  const [g, setG] = useState<GameState | null>(() => load());
  const [tab, setTab] = useState<Tab>('clubes');
  const [lg, setLg] = useState(0);
  const leagues = simLeagues();
  const set = (n: GameState | null) => { setG(n); store(n); };

  if (!g) return (
    <Screen title="Modo Deus" onBack={onBack}>
      <div className="card god-card">
        <p className="hint">Você não tem clube: vê e mexe em todos. Dá dinheiro, troca clubes de divisão e país e simula até 100 anos por vez. Contratar jogadores não é permitido.</p>
        <label className="god-lbl">Liga do mundo
          <select value={lg} onChange={(e) => setLg(Number(e.target.value))}>{leagues.map((l, i) => <option key={l.leagueId} value={i}>{l.label}</option>)}</select>
        </label>
        <button className="btn primary" onClick={() => set(newGodWorld(leagues[lg].countryId, leagues[lg].leagueId))}>Criar mundo</button>
      </div>
    </Screen>
  );

  return (
    <Screen title="Modo Deus" onBack={onBack}>
      <div className="god-top"><b>Temporada {g.season}</b><small>{g.history.length} temporadas simuladas</small>
        <button className="btn small" onClick={() => { if (window.confirm('Apagar este mundo e começar outro?')) set(null); }}>Novo mundo</button></div>
      <div className="chips" role="tablist" aria-label="Modo Deus">
        {([['clubes', 'Clubes'], ['trazer', 'Trazer clube'], ['simular', 'Simular anos'], ['campeoes', 'Campeões']] as const).map(([id, l]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{l}</button>)}
      </div>
      {tab === 'clubes' && <Clubs g={g} onChange={set} />}
      {tab === 'trazer' && <Bring g={g} onChange={set} />}
      {tab === 'simular' && <Simulate g={g} onChange={set} />}
      {tab === 'campeoes' && <Champions g={g} />}
    </Screen>
  );
}

function Clubs({ g, onChange }: { g: GameState; onChange: (g: GameState) => void }) {
  const [div, setDiv] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const [custom, setCustom] = useState('');
  const [swap, setSwap] = useState('');
  const d = g.divisions[div];
  const ids = [...d.clubIds].sort((a, b) => power(g, b) - power(g, a));
  const club = sel ? g.clubs[sel] : null;
  const editable = canEditWorld(g);
  const others = g.divisions.flatMap((x, i) => (i === div || x.format === 'outside' ? [] : x.clubIds.map((id) => ({ id, div: x.name }))));
  return (
    <>
      <div className="chips" role="tablist" aria-label="Divisão">
        {g.divisions.filter((x) => x.format !== 'outside').map((x, i) => <button key={x.id} role="tab" aria-selected={i === div} className={i === div ? 'on' : ''} onClick={() => { setDiv(i); setSel(null); }}>{x.name}</button>)}
      </div>
      <ul className="god-list">
        {ids.map((id) => <li key={id}><button className={sel === id ? 'on' : ''} onClick={() => { setSel(id); setSwap(''); }}>
          <ClubBadge club={g.clubs[id]} size={30} /><span>{g.clubs[id].name}</span><small>⚡{power(g, id)} · {formatBudget(g.budgets[id] ?? 0)}</small></button></li>)}
      </ul>
      {club && sel && (
        <div className="card god-card">
          <h3>{club.name}</h3>
          <p className="hint">{club.city} · Força {power(g, sel)} · Caixa {formatBudget(g.budgets[sel] ?? 0)}</p>
          <div className="god-money">{MONEY.map(([v, l]) => <button key={v} className="btn small" onClick={() => onChange(giveMoney(g, sel, v))}>{l}</button>)}</div>
          <div className="god-row"><input inputMode="numeric" placeholder="Outro valor em R$ mi" value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^\d.,]/g, ''))} />
            <button className="btn small primary" disabled={!custom} onClick={() => { const v = Number(custom.replace(',', '.')); if (v > 0) { onChange(giveMoney(g, sel, v * 1_000_000)); setCustom(''); } }}>Dar</button></div>
          <label className="god-lbl">Trocar de divisão com
            <select value={swap} disabled={!editable} onChange={(e) => setSwap(e.target.value)}>
              <option value="">— escolha um clube de outra divisão —</option>
              {others.map((o) => <option key={o.id} value={o.id}>{g.clubs[o.id].name} ({o.div})</option>)}
            </select></label>
          <button className="btn small" disabled={!swap || !editable} onClick={() => { onChange(swapDivision(g, sel, swap)); setSel(null); setSwap(''); }}>Trocar de lugar</button>
          {!editable && <p className="hint">A troca só vale antes da primeira rodada da temporada.</p>}
        </div>
      )}
    </>
  );
}

function Bring({ g, onChange }: { g: GameState; onChange: (g: GameState) => void }) {
  const all = foreignClubs(g);
  const countries = [...new Map(all.map((f) => [f.countryId, `${f.flag} ${f.countryName}`])).entries()];
  const [cty, setCty] = useState(countries[0]?.[0] ?? '');
  const [pick, setPick] = useState('');
  const [div, setDiv] = useState(0);
  const [slot, setSlot] = useState('');
  const list = all.filter((f) => f.countryId === cty);
  const editable = canEditWorld(g);
  const pyramid = g.divisions.filter((x) => x.format !== 'outside');
  return (
    <div className="card god-card">
      <p className="hint">Escolha um clube de qualquer país, a divisão e quem ele substitui. Ele passa a jogar a liga, o estadual e as copas daquele lugar.</p>
      <label className="god-lbl">País<select value={cty} onChange={(e) => { setCty(e.target.value); setPick(''); }}>{countries.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
      <label className="god-lbl">Clube<select value={pick} onChange={(e) => setPick(e.target.value)}><option value="">—</option>{list.map((f) => <option key={f.club.id} value={f.club.id}>{f.club.name} ({f.divisionName})</option>)}</select></label>
      <label className="god-lbl">Divisão<select value={div} onChange={(e) => { setDiv(Number(e.target.value)); setSlot(''); }}>{pyramid.map((x, i) => <option key={x.id} value={i}>{x.name}</option>)}</select></label>
      <label className="god-lbl">Substitui<select value={slot} onChange={(e) => setSlot(e.target.value)}><option value="">—</option>{[...pyramid[div].clubIds].sort((a, b) => power(g, a) - power(g, b)).map((id) => <option key={id} value={id}>{g.clubs[id].name}</option>)}</select></label>
      <button className="btn primary" disabled={!pick || !slot || !editable} onClick={() => { onChange(bringClub(g, pick, slot)); setPick(''); setSlot(''); }}>Trazer clube</button>
      {!editable && <p className="hint">Só antes da primeira rodada da temporada.</p>}
    </div>
  );
}

function Simulate({ g, onChange }: { g: GameState; onChange: (g: GameState) => void }) {
  const [years, setYears] = useState(10);
  const [prog, setProg] = useState<SimProgress | null>(null);
  const stop = useRef(false);
  const run = async () => {
    stop.current = false; setProg({ done: 0, total: years });
    const out = await godSimulate(g, years, setProg, () => stop.current);
    setProg(null); onChange(out);
  };
  return (
    <div className="card god-card">
      <p className="hint">Até {MAX_YEARS_PER_BATCH} anos por vez; depois pode simular mais, sem limite. Cada ano leva alguns segundos.</p>
      <div className="god-row"><input type="number" min={1} max={MAX_YEARS_PER_BATCH} value={years} disabled={!!prog} onChange={(e) => setYears(Math.max(1, Math.min(MAX_YEARS_PER_BATCH, Math.floor(Number(e.target.value) || 1))))} />
        <button className="btn primary" disabled={!!prog} onClick={run}>Simular {years} {years === 1 ? 'ano' : 'anos'}</button></div>
      {prog && <><div className="god-bar"><i style={{ width: `${(prog.done / prog.total) * 100}%` }} /></div><p className="hint">Ano {prog.done} de {prog.total}…</p><button className="btn small" onClick={() => { stop.current = true; }}>Parar</button></>}
    </div>
  );
}

function Champions({ g }: { g: GameState }) {
  const years = championsByYear(g), rank = titleRanking(g);
  if (!years.length) return <div className="card center"><p className="hint">Simule alguns anos para ver os campeões.</p></div>;
  return (
    <>
      <div className="card god-card"><h3>Maiores campeões (1ª divisão)</h3>
        <ol className="god-rank">{rank.map((r) => <li key={r.clubId}><b>{g.clubs[r.clubId]?.name ?? r.clubId}</b> <span>{r.titles}×🏆</span></li>)}</ol></div>
      {years.map((y) => <details key={y.season} className="card god-card"><summary><b>{y.season}</b> — {g.clubs[y.rows[0]?.clubId]?.name}</summary>
        <ul className="hv-champs">{y.rows.map((r) => <li key={r.label}><span>{r.label}</span><b>🏆 {g.clubs[r.clubId]?.name ?? r.clubId}</b></li>)}</ul></details>)}
    </>
  );
}
