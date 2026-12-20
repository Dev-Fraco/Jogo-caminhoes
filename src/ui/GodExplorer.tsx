import { useMemo, useState } from 'react';
import { divisionTable } from '../engine/game';
import { estadualRanking, estadualTable } from '../engine/estadual';
import { clubOf } from '../engine/lookup';
import type { GameState, Position, TableRow } from '../engine/types';
import { ClubBadge } from './ClubBadge';

const nm = (g: GameState, id: string) => { try { return clubOf(g, id)?.name ?? id; } catch { return id; } };

function Table({ g, rows, zones }: { g: GameState; rows: TableRow[]; zones?: { up: number; down: number } }) {
  return (
    <div className="god-scroll"><table className="tb god-tb"><thead><tr><th>#</th><th>Clube</th><th>Pts</th><th>J</th><th>V</th><th>E</th><th>D</th><th>SG</th></tr></thead>
      <tbody>{rows.map((r, i) => <tr key={r.clubId} className={zones && i < zones.up ? 'up' : zones && i >= rows.length - zones.down ? 'down' : ''}>
        <td>{i + 1}</td><td className="l">{nm(g, r.clubId)}</td><td><b>{r.points}</b></td><td>{r.played}</td><td>{r.won}</td><td>{r.drawn}</td><td>{r.lost}</td><td>{r.gd}</td></tr>)}</tbody></table></div>
  );
}

/** Classificação de todas as divisões do mundo, da temporada atual e das últimas guardadas. */
export function Standings({ g, year: yearProp, onYear }: { g: GameState; year?: number | null; onYear?: (y: number | null) => void }) {
  const pyramid = g.divisions.filter((d) => d.format !== 'outside');
  const [div, setDiv] = useState(0);
  // o ano escolhido só muda quando você muda (trocar de divisão ou de liga mantém o ano)
  const [own, setOwn] = useState<number | null>(null);
  const year = yearProp !== undefined ? yearProp : own;
  const setYear = onYear ?? setOwn;
  const d = pyramid[Math.min(div, pyramid.length - 1)];
  const seasons = [...new Set(g.history.filter((h) => h.tables?.length).map((h) => h.season))].sort((x, y) => y - x);
  const isCurrent = year === null || year === g.season;
  const old = !isCurrent ? g.history.find((h) => h.season === year)?.tables?.find((t) => t.id === d.id) : undefined;
  let rows: TableRow[] = [];
  try { rows = divisionTable(g, d.id); } catch { rows = []; }
  const slots = g.slots ?? 4;
  return (
    <>
      <div className="chips" role="tablist" aria-label="Divisão">{pyramid.map((x, i) => <button key={x.id} role="tab" aria-selected={i === div} className={i === div ? 'on' : ''} onClick={() => setDiv(i)}>{x.name}</button>)}</div>
      <label className="god-lbl">Temporada
        <select value={isCurrent ? '' : String(year)} onChange={(e) => setYear(e.target.value ? Number(e.target.value) : null)}>
          <option value="">{g.season} (atual)</option>
          {year !== null && year !== g.season && !seasons.includes(year) && <option value={year}>{year}</option>}
          {seasons.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>
      {isCurrent
        ? <Table g={g} rows={rows} zones={d.format === 'groups' ? undefined : { up: div === 0 ? 0 : slots, down: div === pyramid.length - 1 ? 0 : slots }} />
        : old
          ? <div className="god-scroll"><table className="tb god-tb"><thead><tr><th>#</th><th>Clube</th><th>Pts</th><th>J</th><th>SG</th></tr></thead><tbody>{old.rows.map((r, i) => <tr key={r[0]}><td>{i + 1}</td><td className="l">{nm(g, r[0])}</td><td><b>{r[1]}</b></td><td>{r[2]}</td><td>{r[3]}</td></tr>)}</tbody></table></div>
          : <div className="card center"><p className="hint">Esta liga não tem a tabela de {d.name} em {year}{year! > g.season ? ' (ainda não foi simulada até esse ano)' : ''}. Troque o ano para ver outra temporada.</p></div>}
    </>
  );
}

/** Estaduais (Série A e B de cada estado). */
export function Estaduais({ g }: { g: GameState }) {
  const comps = g.estadual?.comps ?? [];
  const [c, setC] = useState(0);
  const [d, setD] = useState(0);
  if (!comps.length) return <div className="card center"><p className="hint">Este mundo não tem estaduais (eles existem no mundo do Brasil).</p></div>;
  const comp = comps[Math.min(c, comps.length - 1)];
  const div = comp.divisions[Math.min(d, comp.divisions.length - 1)];
  const rank = estadualRanking(g, div);
  return (
    <>
      <label className="god-lbl">Estado<select value={c} onChange={(e) => { setC(Number(e.target.value)); setD(0); }}>{comps.map((x, i) => <option key={x.uf} value={i}>{x.name}</option>)}</select></label>
      <div className="chips">{comp.divisions.map((x, i) => <button key={x.name} className={i === d ? 'on' : ''} onClick={() => setD(i)}>{x.name}</button>)}</div>
      {g.estadual?.done && rank[0] && <p className="hint">🏆 Campeão: <b>{nm(g, rank[0])}</b></p>}
      <Table g={g} rows={estadualTable(g, div)} />
    </>
  );
}

/** Copas e continentais da temporada atual. */
export function Cups({ g }: { g: GameState }) {
  type C = { name: string; championId?: string; alive?: string[] };
  const list: C[] = ([g.cup, g.lib, g.sula, g.ucl, g.mundial, g.superMundial, ...Object.values(g.regionais ?? {})] as (C | undefined)[]).filter((x): x is C => !!x);
  if (!list.length) return <div className="card center"><p className="hint">Este mundo não tem copas nem continentais nesta temporada.</p></div>;
  return <>{list.map((c) => (
    <div key={c.name} className="card god-card"><h3>🏆 {c.name}</h3>
      {c.championId ? <p>Campeão: <b>{nm(g, c.championId)}</b></p> : <p className="hint">Em andamento{c.alive ? ` · ${c.alive.length} clubes vivos` : ''}</p>}
      {!c.championId && c.alive && <p className="hint">{c.alive.slice(0, 16).map((id) => nm(g, id)).join(', ')}{c.alive.length > 16 ? '…' : ''}</p>}
    </div>
  ))}</>;
}

const POS: (Position | 'ALL')[] = ['ALL', 'GK', 'DEF', 'MID', 'ATT'];
/** Busca e ranking de jogadores de todos os clubes; artilheiros. */
export function Players({ g }: { g: GameState }) {
  const [q, setQ] = useState('');
  const [pos, setPos] = useState<Position | 'ALL'>('ALL');
  const [sort, setSort] = useState<'strength' | 'age' | 'young'>('strength');
  const [scorers, setScorers] = useState(false);
  const all = useMemo(() => Object.entries(g.teams).flatMap(([cid, t]) => t.players.map((p) => ({ p, cid }))), [g.teams]);
  const term = q.trim().toLowerCase();
  const rows = all.filter((x) => (pos === 'ALL' || x.p.pos === pos) && (!term || x.p.name.toLowerCase().includes(term) || nm(g, x.cid).toLowerCase().includes(term)))
    .sort((a, b) => (sort === 'age' ? b.p.age - a.p.age : sort === 'young' ? a.p.age - b.p.age || b.p.strength - a.p.strength : b.p.strength - a.p.strength)).slice(0, 60);
  const top = Object.values(g.scorers ?? {}).sort((a, b) => b[3] - a[3]).slice(0, 25);
  return (
    <>
      <div className="chips"><button className={!scorers ? 'on' : ''} onClick={() => setScorers(false)}>Jogadores</button><button className={scorers ? 'on' : ''} onClick={() => setScorers(true)}>Artilheiros</button></div>
      {scorers ? (top.length ? <ol className="god-rank">{top.map((s, i) => <li key={i}><b>{s[0]}</b> · {nm(g, s[1])} <span>{s[3]} gols</span></li>)}</ol> : <div className="card center"><p className="hint">Nenhum gol marcado ainda nesta temporada.</p></div>) : (
        <>
          <input className="god-search" placeholder="Buscar jogador ou clube" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="chips">{POS.map((x) => <button key={x} className={pos === x ? 'on' : ''} onClick={() => setPos(x)}>{x === 'ALL' ? 'Todos' : x}</button>)}</div>
          <div className="chips">{([['strength', 'Melhores'], ['young', 'Mais novos'], ['age', 'Mais velhos']] as const).map(([k, l]) => <button key={k} className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>{l}</button>)}</div>
          <p className="hint">{all.length} jogadores no mundo · mostrando {rows.length}</p>
          <ul className="god-list">{rows.map(({ p, cid }) => <li key={p.id}><div className="god-pl"><b>{p.strength}</b><span>{p.name}</span><small>{p.pos} · {p.age}a · {nm(g, cid)}</small></div></li>)}</ul>
        </>
      )}
    </>
  );
}

/** Elenco de um clube. */
export function Squad({ g, id }: { g: GameState; id: string }) {
  const ps = [...(g.teams[id]?.players ?? [])].sort((a, b) => b.strength - a.strength);
  return <ul className="god-list">{ps.map((p) => <li key={p.id}><div className="god-pl"><b>{p.strength}</b><span>{p.name}</span><small>{p.pos} · {p.age}a</small></div></li>)}</ul>;
}
export { ClubBadge };
