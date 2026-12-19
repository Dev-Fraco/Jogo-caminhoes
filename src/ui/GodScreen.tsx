import { useRef, useState } from 'react';
import { bringClub, canEditWorld, championsByYear, foreignClubs, giveMoney, godSimulate, MAX_YEARS_PER_BATCH, newGodWorld, swapDivision, titleRanking, type SimProgress } from '../engine/god';
import { simLeagues } from '../engine/sim';
import { anyClubName } from '../engine/market';
import { formatBudget } from '../newgame/format';
import type { GameState } from '../engine/types';
import { ClubBadge } from './ClubBadge';
import { Screen } from './Screen';
import { Cups, Estaduais, Players, Squad, Standings } from './GodExplorer';

const IDX = 'vrfc-god-index', LEGACY = 'vrfc-god-v1';
const wkey = (id: string) => `vrfc-god-w:${id}`;
const rd = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const worldIds = (): string[] => { try { const l = JSON.parse(rd(IDX) ?? '[]') as string[]; if (!l.length && rd(LEGACY)) return ['antigo']; return l; } catch { return []; } };
const loadWorld = (id: string): GameState | null => { try { const s = rd(wkey(id)) ?? (id === 'antigo' ? rd(LEGACY) : null); return s ? (JSON.parse(s) as GameState) : null; } catch { return null; } };
/** Salva o mundo; devolve false se o aparelho não tiver espaço. */
const storeWorld = (id: string, g: GameState | null): boolean => {
  try {
    const ids = worldIds().filter((x) => x !== id);
    if (g) { localStorage.setItem(wkey(id), JSON.stringify(g)); ids.push(id); } else { localStorage.removeItem(wkey(id)); if (id === 'antigo') localStorage.removeItem(LEGACY); }
    localStorage.setItem(IDX, JSON.stringify(ids));
    return true;
  } catch { return false; }
};

type Tab = 'tabela' | 'estaduais' | 'copas' | 'jogadores' | 'clubes' | 'trazer' | 'simular' | 'campeoes';
const MONEY = [[1_000_000, '+R$ 1 mi'], [10_000_000, '+R$ 10 mi'], [100_000_000, '+R$ 100 mi'], [1_000_000_000, '+R$ 1 bi']] as const;
const power = (g: GameState, id: string) => { const s = (g.teams[id]?.players ?? []).map((p) => p.strength).sort((a, b) => b - a).slice(0, 14); return s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length) : 0; };

export function GodScreen({ onBack }: { onBack: () => void }) {
  const leagues = simLeagues();
  const [ids, setIds] = useState<string[]>(() => worldIds());
  const [cur, setCur] = useState<string | null>(() => worldIds()[0] ?? null);
  const [g, setG] = useState<GameState | null>(() => { const i = worldIds()[0]; return i ? loadWorld(i) : null; });
  const [tab, setTab] = useState<Tab>('tabela');
  const [lg, setLg] = useState(0);
  const [creating, setCreating] = useState(false);
  const [warn, setWarn] = useState(false);
  const set = (n: GameState | null) => { setG(n); if (cur) { setWarn(!storeWorld(cur, n)); setIds(worldIds()); } };
  const open = (id: string) => { setCur(id); setG(loadWorld(id)); setCreating(false); setTab('tabela'); };
  const label = (id: string) => leagues.find((l) => `${l.countryId}:${l.leagueId}` === id)?.label ?? (id === 'antigo' ? 'Mundo salvo' : id);

  if (!g || creating) return (
    <Screen title="Modo Deus" onBack={creating && g ? () => setCreating(false) : onBack}>
      <div className="card god-card">
        <p className="hint">Você não tem clube: vê e mexe em todos. Dá dinheiro, troca clubes de divisão e país, vê classificações, estaduais, copas e jogadores e simula até 100 anos por vez. Contratar não é permitido. Cada país/liga é um mundo separado; crie quantos quiser.</p>
        <label className="god-lbl">Liga do mundo
          <select value={lg} onChange={(e) => setLg(Number(e.target.value))}>{leagues.map((l, i) => <option key={l.leagueId} value={i}>{l.label}{ids.includes(`${l.countryId}:${l.leagueId}`) ? ' ✔' : ''}</option>)}</select>
        </label>
        <button className="btn primary" onClick={() => {
          const id = `${leagues[lg].countryId}:${leagues[lg].leagueId}`;
          if (ids.includes(id) && !window.confirm('Esse mundo já existe. Recomeçar do zero?')) { open(id); return; }
          const w = newGodWorld(leagues[lg].countryId, leagues[lg].leagueId);
          setWarn(!storeWorld(id, w)); setIds(worldIds()); setCur(id); setG(w); setCreating(false); setTab('tabela');
        }}>Criar mundo</button>
      </div>
    </Screen>
  );

  return (
    <Screen title="Modo Deus" onBack={onBack}>
      <div className="god-top">
        <select value={cur ?? ''} onChange={(e) => open(e.target.value)} aria-label="Mundo">{ids.map((id) => <option key={id} value={id}>{label(id)}</option>)}</select>
        <button className="btn small" onClick={() => setCreating(true)}>➕ Mundo</button>
        <button className="btn small" onClick={() => { if (cur && window.confirm('Apagar este mundo?')) { storeWorld(cur, null); const rest = worldIds(); setIds(rest); if (rest[0]) open(rest[0]); else { setCur(null); setG(null); } } }}>🗑️</button>
      </div>
      <p className="hint"><b>Temporada {g.season}</b> · {g.history.length} simuladas</p>
      {warn && <div className="card"><p className="hint">⚠️ Sem espaço no aparelho: este mundo não foi salvo. Apague outros mundos.</p></div>}
      <div className="chips" role="tablist" aria-label="Modo Deus">
        {([['tabela', 'Classificação'], ['estaduais', 'Estaduais'], ['copas', 'Copas'], ['jogadores', 'Jogadores'], ['clubes', 'Clubes'], ['trazer', 'Trazer clube'], ['simular', 'Simular anos'], ['campeoes', 'Campeões']] as const).map(([id, l]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{l}</button>)}
      </div>
      {tab === 'tabela' && <Standings g={g} />}
      {tab === 'estaduais' && <Estaduais g={g} />}
      {tab === 'copas' && <Cups g={g} />}
      {tab === 'jogadores' && <Players g={g} />}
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
  const [squad, setSquad] = useState(false);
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
          <button className="btn small" onClick={() => setSquad(!squad)}>{squad ? 'Esconder elenco' : 'Ver elenco'}</button>
          {squad && <Squad g={g} id={sel} />}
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
      <div className="god-slider">
        <div className="god-years-n"><b>{years}</b> {years === 1 ? 'ano' : 'anos'}</div>
        <input type="range" min={1} max={MAX_YEARS_PER_BATCH} step={1} value={years} disabled={!!prog} aria-label="Quantos anos simular" onChange={(e) => setYears(Math.max(1, Math.min(MAX_YEARS_PER_BATCH, Math.floor(Number(e.target.value) || 1))))} />
        <div className="god-slider-ends"><span>◀ 1</span><span>{MAX_YEARS_PER_BATCH} ▶</span></div>
      </div>
      <button className="btn primary" disabled={!!prog} onClick={run}>Simular {years} {years === 1 ? 'ano' : 'anos'}</button>
      {prog && <><div className="god-bar"><i style={{ width: `${(prog.done / prog.total) * 100}%` }} /></div><p className="hint">Ano {prog.done} de {prog.total}…</p><button className="btn small" onClick={() => { stop.current = true; }}>Parar</button></>}
    </div>
  );
}

export function Champions({ g }: { g: GameState }) {
  const [year, setYear] = useState<number | null>(null);
  const rank = titleRanking(g);
  const list = [...g.history].reverse();
  if (!list.length) return <div className="card center"><p className="hint">Simule alguns anos para ver os campeões.</p></div>;
  const h = list.find((x) => x.season === year);
  const nm = (id: string) => g.clubs[id]?.name ?? anyClubName(g, id);
  if (h) {
    const cups = championsByYear(g).find((y) => y.season === h.season)?.rows.slice(h.divisions.length) ?? [];
    return (
      <>
        <button className="btn small" onClick={() => setYear(null)}>← Todos os anos</button>
        <div className="card god-card"><h3>Temporada {h.season}</h3>
          <ul className="hv-champs">
            {h.divisions.map((d, i) => <li key={d.id}><span>{g.divisions[i]?.name ?? d.id}</span><b>🏆 {nm(d.championId)}</b></li>)}
            {cups.map((r) => <li key={r.label}><span>{r.label}</span><b>🏆 {nm(r.clubId)}</b></li>)}
          </ul>
          {h.divisions.map((d) => (d.promoted.length || d.relegated.length) ? <p key={d.id} className="hint">{g.divisions.find((x) => x.id === d.id)?.name ?? d.id}: {d.promoted.length ? `⬆️ ${d.promoted.map(nm).join(', ')}` : ''} {d.relegated.length ? `⬇️ ${d.relegated.map(nm).join(', ')}` : ''}</p> : null)}
        </div>
        {h.estadualChampions && h.estadualChampions.length > 0 && <details className="card god-card"><summary><b>Campeões estaduais</b></summary>
          <ul className="hv-champs">{h.estadualChampions.map((c) => <li key={c.uf}><span>{c.name}</span><b>{c.divisions.map((d) => `${d.name}: ${d.championId ? nm(d.championId) : '—'}`).join(' · ')}</b></li>)}</ul></details>}
        {(h.tables ?? []).map((t, i) => (
          <details key={t.id} className="card god-card" open={i === 0}><summary><b>Classificação — {g.divisions.find((x) => x.id === t.id)?.name ?? t.id}</b></summary>
            <div className="god-scroll"><table className="tb god-tb"><thead><tr><th>#</th><th>Clube</th><th>Pts</th><th>J</th><th>SG</th></tr></thead>
              <tbody>{t.rows.map((r, k) => <tr key={r[0]}><td>{k + 1}</td><td className="l">{nm(r[0])}</td><td><b>{r[1]}</b></td><td>{r[2]}</td><td>{r[3]}</td></tr>)}</tbody></table></div></details>
        ))}
        {!h.tables && <p className="hint">As tabelas deste ano não foram guardadas (simulação antiga).</p>}
        {(h.topScorers ?? []).map((t) => <details key={t.divisionId} className="card god-card"><summary><b>Artilheiros — {g.divisions.find((x) => x.id === t.divisionId)?.name ?? t.divisionId}</b></summary>
          <ol className="god-rank">{t.rows.map((r, k) => <li key={k}><b>{r[0]}</b> · {nm(r[1])} <span>{r[2]} gols</span></li>)}</ol></details>)}
      </>
    );
  }
  return (
    <>
      <p className="hint">Toque num ano para ver campeões, classificações, estaduais e artilheiros.</p>
      <div className="god-years">{list.map((y) => <button key={y.season} className="btn" onClick={() => setYear(y.season)}>{y.season}</button>)}</div>
      <details className="card god-card"><summary><b>Ver maiores campeões (1ª divisão)</b></summary>
        <ol className="god-rank">{rank.map((r) => <li key={r.clubId}><b>{nm(r.clubId)}</b> <span>{r.titles}×🏆</span></li>)}</ol></details>
    </>
  );
}
