import { useEffect, useMemo, useRef, useState } from 'react';
import { brClubs, buildRealms, compareRealms, simulateRealms, type RealmSummary } from '../../engine/godrealms';
import type { VerseProgress } from '../../engine/godverse';
import { formatBudget } from '../../newgame/format';
import { GLOBAL_PRIZES, fansOf, isBanned, prizeKey, repOfFans, revenueOf, tvMoney, fanMoney, NON_STAR_MAX } from '../../engine/godecon';
import { rankings, streaks, worldName, type ClubRank } from '../../engine/godreport';
import { createClub, createPlayer } from '../../engine/godcreate';
import { canEditWorld, clubPower } from '../../engine/god';
import type { Universe } from '../../engine/godstore';
import type { GameState, Position } from '../../engine/types';

const money = (v: number) => formatBudget(v);
const seasonsOf = (u: Universe) => [...new Set(u.worlds.flatMap((w) => (w.rep?.champs ?? []).map((c) => c[0])))].sort((a, b) => b - a);

function SeasonPick({ list, value, onChange }: { list: number[]; value: number | null; onChange: (v: number) => void }) {
  if (!list.length) return <p className="gv-dim">Nenhuma temporada simulada ainda. Simule o mundo e volte aqui.</p>;
  return <label className="gv-field"><span>Temporada</span><select value={value ?? list[0]} onChange={(e) => onChange(Number(e.target.value))}>{list.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>;
}
function RankList({ rows, fmt }: { rows: ClubRank[]; fmt?: (v: number) => string }) {
  if (!rows.length) return <p className="gv-dim">Ainda sem dados (simule alguns anos).</p>;
  return <ol className="gv-rank">{rows.map((r, i) => <li key={`${r.world}|${r.id}|${i}`}><span className="gv-pos">{i + 1}</span><span className="gv-rname"><b>{r.name}</b><small>{r.flag} {r.extra ?? ''}</small></span><span className="gv-val">{fmt ? fmt(r.v) : r.v}</span></li>)}</ol>;
}
function Rows({ rows }: { rows: [string, string, string?][] }) {
  if (!rows.length) return <p className="gv-dim">Ainda sem dados (simule alguns anos).</p>;
  return <ul className="gv-rows">{rows.map((r, i) => <li key={i}><b>{r[0]}</b><small>{r[1]}</small>{r[2] !== undefined && <span>{r[2]}</span>}</li>)}</ul>;
}

/* ---------------- Relatórios ---------------- */
type RTab = 'campeoes' | 'artilheiros' | 'melhores' | 'ricos' | 'dividas' | 'transferencias' | 'caros' | 'sequencias' | 'evolucao' | 'sumiram' | 'treinadores' | 'ranking';
const RTABS: [RTab, string][] = [['campeoes', 'Campeões'], ['artilheiros', 'Artilheiros'], ['melhores', 'Melhores do mundo'], ['ricos', 'Mais ricos'], ['dividas', 'Mais endividados'], ['transferencias', 'Maiores transferências'], ['caros', 'Jogadores mais caros'], ['sequencias', 'Sequências de títulos'], ['evolucao', 'Mais evoluíram'], ['sumiram', 'Desapareceram'], ['treinadores', 'Treinadores'], ['ranking', 'Ranking mundial']];
export function Reports({ u }: { u: Universe }) {
  const [tab, setTab] = useState<RTab>('campeoes');
  const [season, setSeason] = useState<number | null>(null);
  const seasons = useMemo(() => seasonsOf(u), [u]);
  const s = season ?? seasons[0] ?? null;
  const rk = useMemo(() => rankings(u), [u]);
  return (
    <>
      <nav className="gv-chips gv-wrap">{RTABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</nav>
      <section className="gv-card">
        {tab === 'campeoes' && <><h3 className="gv-h">🏆 Campeões da temporada</h3><SeasonPick list={seasons} value={s} onChange={setSeason} />
          {s !== null && <Rows rows={[
            ...(u.cwc ?? []).filter((c) => c.season === s).map((c) => [`🌍 Copa do Mundo de Clubes: ${c.champion}`, `vice: ${c.vice} · ${worldName(u, c.championWorld)}`] as [string, string]),
            ...u.worlds.map((w) => { const c = w.rep?.champs.find((x) => x[0] === s); return c ? [`${w.flag} ${w.league}: ${c[1]}`, [c[2] ? `Copa: ${c[2]}` : '', c[3]].filter(Boolean).join(' · ')] as [string, string] : null; }).filter((x): x is [string, string] => !!x)]} />}</>}
        {tab === 'artilheiros' && <><h3 className="gv-h">⚽ Artilheiros de cada competição</h3><SeasonPick list={seasons} value={s} onChange={setSeason} />
          <Rows rows={u.worlds.flatMap((w) => (w.rep?.scorers ?? []).filter((x) => x[0] === s).map((x) => [`${x[2]} (${x[3]})`, `${w.flag} ${x[1]}`, `${x[4]} gols`] as [string, string, string]))} /></>}
        {tab === 'melhores' && <><h3 className="gv-h">🌟 Melhores jogadores do mundo (The Best)</h3><p className="gv-dim">Gol 3 · assistência 1 · amarelo −1 · vermelho −3 · título nacional 5 · copa 3 · título internacional 10 · melhor da liga 10 · melhor internacional 20.</p><SeasonPick list={seasons} value={s} onChange={setSeason} />
          <Rows rows={u.worlds.flatMap((w) => (w.rep?.best.find((b) => b.season === s)?.rows ?? []).map((r) => ({ r, w }))).sort((a, b) => b.r[2] - a.r[2]).slice(0, 25).map(({ r, w }) => [`${r[0]} · ${r[1]}`, `${w.flag} ${r[3]}`, `${r[2]} pts`])} /></>}
        {tab === 'ricos' && <><h3 className="gv-h">💰 Clubes mais ricos</h3><RankList rows={rk.rich} fmt={money} /></>}
        {tab === 'dividas' && <><h3 className="gv-h">🏦 Clubes mais endividados</h3><RankList rows={rk.debt} fmt={money} /></>}
        {tab === 'transferencias' && <><h3 className="gv-h">💸 Maiores transferências da história</h3>
          <Rows rows={u.worlds.flatMap((w) => (w.rep?.top ?? []).map((t) => ({ t, w }))).sort((a, b) => b.t[4] - a.t[4]).slice(0, 30).map(({ t, w }) => [`${t[1]}: ${t[2]} → ${t[3]}`, `${w.flag} ${t[0]}`, money(t[4])])} /></>}
        {tab === 'caros' && <><h3 className="gv-h">💎 Jogadores mais caros hoje</h3>
          <Rows rows={u.worlds.flatMap((w) => (w.rep?.expensive ?? []).map((p) => ({ p, w }))).sort((a, b) => b.p[3] - a.p[3]).slice(0, 30).map(({ p, w }) => [`${p[0]} (${p[2]})`, `${w.flag} ${p[1]}`, money(p[3])])} /></>}
        {tab === 'sequencias' && <><h3 className="gv-h">🔁 Maiores sequências de títulos</h3><Rows rows={streaks(u).map((x) => [`${x.name}: ${x.n} títulos seguidos`, `${x.flag} ${x.from}–${x.to}`])} /></>}
        {tab === 'evolucao' && <><h3 className="gv-h">📈 Clubes que mais evoluíram</h3><RankList rows={rk.evolved} fmt={(v) => `+${v}`} /></>}
        {tab === 'sumiram' && <><h3 className="gv-h">🕳️ Clubes que desapareceram da liga nacional</h3><Rows rows={u.worlds.flatMap((w) => (w.rep?.gone ?? []).map((n) => [n, `${w.flag} ${w.league}`] as [string, string]))} /></>}
        {tab === 'treinadores' && <><h3 className="gv-h">🧑‍💼 Treinadores com mais títulos</h3>
          <Rows rows={u.worlds.flatMap((w) => (w.rep?.coaches ?? []).map((c) => ({ c, w }))).sort((a, b) => b.c[1] - a.c[1]).slice(0, 25).map(({ c, w }) => [c[0], `${w.flag} último: ${c[2]}`, `${c[1]} títulos`])} /></>}
        {tab === 'ranking' && <><h3 className="gv-h">🌐 Ranking mundial de clubes</h3><p className="gv-dim">Força do elenco, reputação, torcida e títulos.</p><RankList rows={rk.world} /></>}
      </section>
    </>
  );
}

/* ---------------- Rankings das potências ---------------- */
type KTab = 'historia' | 'selecoes' | 'nacionais' | 'continentais' | 'mundiais' | 'ricos' | 'reputacao' | 'estadios' | 'treinadores' | 'jogadores';
const KTABS: [KTab, string][] = [['historia', 'Maiores da história'], ['selecoes', 'Seleções'], ['nacionais', 'Campeões nacionais'], ['continentais', 'Continentais'], ['mundiais', 'Mundiais'], ['ricos', 'Mais ricos'], ['reputacao', 'Reputação'], ['estadios', 'Estádios'], ['treinadores', 'Treinadores'], ['jogadores', 'Jogadores de todos os tempos']];
export function Rankings({ u }: { u: Universe }) {
  const [tab, setTab] = useState<KTab>('historia');
  const rk = useMemo(() => rankings(u), [u]);
  return (
    <>
      <nav className="gv-chips gv-wrap">{KTABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</nav>
      <section className="gv-card">
        {tab === 'historia' && <><h3 className="gv-h">👑 Maiores clubes da história</h3><p className="gv-dim">Liga 5 pts · copa 2 · internacional 8 · Copa do Mundo de Clubes 15.</p><RankList rows={rk.history} /></>}
        {tab === 'selecoes' && <><h3 className="gv-h">🏳️ Maiores seleções</h3><p className="gv-dim">Média dos 23 melhores jogadores de cada país.</p><RankList rows={rk.nations} /></>}
        {tab === 'nacionais' && <><h3 className="gv-h">🥇 Maiores campeões nacionais</h3><RankList rows={rk.national} fmt={(v) => `${v} títulos`} /></>}
        {tab === 'continentais' && <><h3 className="gv-h">🌎 Maiores campeões continentais</h3><RankList rows={rk.continental} fmt={(v) => `${v} títulos`} /></>}
        {tab === 'mundiais' && <><h3 className="gv-h">🌍 Campeões da Copa do Mundo de Clubes</h3><RankList rows={rk.mundial} fmt={(v) => `${v} títulos`} /></>}
        {tab === 'ricos' && <><h3 className="gv-h">💰 Clubes mais ricos</h3><RankList rows={rk.rich} fmt={money} /></>}
        {tab === 'reputacao' && <><h3 className="gv-h">⭐ Maior reputação</h3><RankList rows={rk.reputation} fmt={(v) => '★'.repeat(Math.floor(v / 1000))} /></>}
        {tab === 'estadios' && <><h3 className="gv-h">🏟️ Maiores estádios</h3><RankList rows={rk.stadium} fmt={(v) => `${v.toLocaleString('pt-BR')} lugares`} /></>}
        {tab === 'treinadores' && <><h3 className="gv-h">🧑‍💼 Maiores treinadores</h3>
          <Rows rows={u.worlds.flatMap((w) => (w.rep?.coaches ?? []).map((c) => ({ c, w }))).sort((a, b) => b.c[1] - a.c[1]).slice(0, 25).map(({ c, w }) => [c[0], `${w.flag} ${c[2]}`, `${c[1]} títulos`])} /></>}
        {tab === 'jogadores' && <><h3 className="gv-h">🐐 Melhores jogadores de todos os tempos</h3><p className="gv-dim">Soma dos pontos do The Best na carreira.</p>
          <Rows rows={u.worlds.flatMap((w) => (w.rep?.legends ?? []).map((l) => ({ l, w }))).sort((a, b) => b.l[2] - a.l[2]).slice(0, 30).map(({ l, w }) => [l[0], `${w.flag} ${l[1]}${l[3] ? ` · ${l[3]}x no top 3` : ''}`, `${l[2]} pts`])} /></>}
      </section>
    </>
  );
}

/* ---------------- Copa do Mundo de Clubes ---------------- */
export function ClubWorldCup({ u }: { u: Universe }) {
  const list = [...(u.cwc ?? [])].sort((a, b) => b.season - a.season);
  const [open, setOpen] = useState<number | null>(null);
  const e = list.find((x) => x.season === open);
  return (
    <>
      <section className="gv-card"><h3 className="gv-h">🌍 Copa do Mundo de Clubes</h3>
        <p className="gv-dim">48 clubes, a cada 4 anos: os 3 primeiros de cada uma das {u.worlds.length} ligas (mesmo número de vagas por liga). Grupos de 4 e mata-mata. Toque no ano para ver tudo.</p>
        {!list.length && <p className="gv-dim">A primeira edição acontece quando todas as ligas passarem por um ano de Copa (2029, 2033, 2037…).</p>}
        <div className="gv-years-grid">{list.map((x) => <button key={x.season} className={open === x.season ? 'on' : ''} onClick={() => setOpen(open === x.season ? null : x.season)}>{x.season}</button>)}</div>
      </section>
      {e && <>
        <section className="gv-card"><h3 className="gv-h">🏆 {e.season}: {e.champion}</h3>
          <ul className="gv-rows"><li><small>Campeão</small><b>{e.champion} · {worldName(u, e.championWorld)}</b></li><li><small>Vice</small><b>{e.vice} · {worldName(u, e.viceWorld)}</b></li><li><small>Semifinalistas</small><b>{e.semis.join(', ')}</b></li><li><small>Clubes</small><b>{e.clubs}</b></li></ul></section>
        {e.ko.map((r) => <section key={r.round} className="gv-card"><h3 className="gv-h">{r.round}</h3><ul className="gv-rows">{r.games.map((gm, i) => <li key={i}><b>{gm[0]} {gm[2]} × {gm[3]} {gm[1]}</b>{gm[4] && <small>{gm[4]}</small>}</li>)}</ul></section>)}
        <section className="gv-card"><h3 className="gv-h">Grupos</h3>{e.groups.map((gr) => <div key={gr.name}><h4 className="gv-sub">Grupo {gr.name}</h4><ul className="gv-rows">{gr.rows.map((r, i) => <li key={i}><b>{i + 1}. {r[0]}</b><small>{worldName(u, r[1])}</small><span>{r[2]} pts</span></li>)}</ul></div>)}</section>
      </>}
    </>
  );
}

/* ---------------- Premiações ---------------- */
const PRIZE_CHIPS = [[0, 'sem'], [10_000_000, '10 mi'], [100_000_000, '100 mi'], [1_000_000_000, '1 bi'], [5_000_000_000, '5 bi']] as const;
export function Prizes({ u, onSave }: { u: Universe; onSave: (p: Record<string, number>) => void }) {
  const [p, setP] = useState<Record<string, number>>(() => ({ ...(u.prizes ?? {}) }));
  const [custom, setCustom] = useState<Record<string, string>>({});
  const items: { key: string; label: string; flag?: string }[] = [
    ...GLOBAL_PRIZES,
    ...u.worlds.flatMap((w) => [{ key: prizeKey.liga(w.id), label: `${w.league}`, flag: w.flag }, ...(w.countryId === 'BR' ? [{ key: prizeKey.copa(w.id), label: 'Copa nacional', flag: w.flag }] : [])]),
  ];
  const set = (k: string, v: number) => setP((x) => ({ ...x, [k]: v }));
  return (
    <>
      <section className="gv-card"><h3 className="gv-h">🏆 Premiações das competições</h3>
        <p className="gv-dim">O campeão recebe o prêmio no fim da temporada. Com prêmios grandes (a partir de R$ 20 mi), os favoritos pegam empréstimo de 5% do prêmio para reforçar o elenco e brigar pelo título. Dívida demais pode dar transferban.</p>
        <button className="gv-cta" onClick={() => onSave(p)}>Salvar premiações</button></section>
      {items.map((it) => (
        <section key={it.key} className="gv-card gv-prize">
          <div className="gv-inline"><b>{it.flag ?? '🌐'} {it.label}</b><span className="gv-val">{p[it.key] ? money(p[it.key]) : 'sem prêmio extra'}</span></div>
          <div className="gv-money">{PRIZE_CHIPS.map(([v, l]) => <button key={v} className={(p[it.key] ?? 0) === v ? 'on' : ''} onClick={() => set(it.key, v)}>{l}</button>)}</div>
          <div className="gv-inline"><input inputMode="decimal" placeholder="Outro valor (R$ milhões)" value={custom[it.key] ?? ''} onChange={(e) => setCustom((c) => ({ ...c, [it.key]: e.target.value.replace(/[^\d.,]/g, '') }))} />
            <button className="gv-btn" disabled={!custom[it.key]} onClick={() => { const v = Number((custom[it.key] ?? '').replace(',', '.')); if (v >= 0) set(it.key, v * 1_000_000); setCustom((c) => ({ ...c, [it.key]: '' })); }}>Definir</button></div>
        </section>
      ))}
    </>
  );
}

/* ---------------- Ficha econômica e histórico do clube ---------------- */
export function ClubHistory({ g, club }: { g: GameState; club: string }) {
  const [crisis, setCrisis] = useState<number | null>(null);
  if (!g.clubs[club]) return null;
  const f = fansOf(g, club);
  const ban = g.godBans?.[club];
  const banned = isBanned(g, club);
  const hist = [...(g.godHist?.[club] ?? [])].reverse();
  const divs = Object.entries(g.godDivs?.[club] ?? {}).sort((a, b) => b[1] - a[1]);
  const crises = [...(g.godCrisis?.[club] ?? [])].reverse();
  const divName = (i: number) => (i === 9 ? 'Estadual' : g.divisions[i]?.name ?? `${i + 1}ª divisão`);
  const tot = hist.reduce((a, r) => ({ inc: a.inc + r[3], sales: a.sales + r[4], buys: a.buys + r[5] }), { inc: 0, sales: 0, buys: 0 });
  return (
    <>
      <section className="gv-card"><h3 className="gv-h">📣 Torcida e receitas</h3>
        <ul className="gv-rows">
          <li><small>Torcida</small><b>{f.fans.toFixed(0)} de {f.cap.toFixed(0)} possíveis (tamanho da cidade e história) · sustenta até {repOfFans(f.fans)}★</b></li>
          <li><small>Cota de TV por ano</small><b>{money(tvMoney(g, club))}</b></li>
          <li><small>Bilheteria, sócios e camisas por ano</small><b>{money(fanMoney(g, club))}</b></li>
          <li><small>Receita anual estimada</small><b>{money(revenueOf(g, club))}</b></li>
          <li><small>Dívida</small><b className={(g.godDebt?.[club] ?? 0) > 0 ? 'neg' : ''}>{money(g.godDebt?.[club] ?? 0)}</b></li>
          <li><small>Transferban</small><b className={banned ? 'neg' : 'pos'}>{banned && ban ? `Sim, até ${ban.until}: ${ban.reason}` : 'Não'}</b></li>
        </ul>
        <p className="gv-dim">Clubes de cidade pequena lucram pouco com camisas, sócios e bilheteria, e a reputação não passa do que a torcida sustenta (dinheiro grande ajuda só um pouco). Títulos fazem a torcida crescer.</p></section>
      <section className="gv-card"><h3 className="gv-h">📉 Crises financeiras</h3>
        {!crises.length ? <p className="gv-dim">Nenhuma crise até agora.</p> : <ul className="gv-rows">{crises.map((c, i) => <li key={i} className="gv-tap" onClick={() => setCrisis(crisis === i ? null : i)}><b>Crise de {c.season}</b><small>{crisis === i ? `Motivo: ${c.reason}. Prejuízo: ${money(c.loss)}.${c.sold.length ? ` Vendeu ${c.sold.join(' e ')}.` : ''}` : 'toque para ver o motivo'}</small></li>)}</ul>}</section>
      <section className="gv-card"><h3 className="gv-h">📚 Divisões disputadas</h3>
        {divs.length ? <ul className="gv-rows">{divs.map(([d, n]) => <li key={d}><b>{d}</b><span>{n} {n === 1 ? 'vez' : 'vezes'}</span></li>)}</ul> : <p className="gv-dim">Simule anos para montar o histórico.</p>}</section>
      <section className="gv-card"><h3 className="gv-h">🗂️ Temporada a temporada</h3>
        {hist.length > 0 && <p className="gv-dim">Total: receitas {money(tot.inc)} · vendas {money(tot.sales)} · contratações {money(tot.buys)} · lucro no mercado {money(tot.sales - tot.buys)}</p>}
        {hist.length ? <ul className="gv-rows">{hist.map((r) => <li key={r[0]}><b>{r[0]} · {divName(r[1])}{r[2] ? ` · ${r[2]}º` : ''}</b><small>receitas {money(r[3])} · vendas {money(r[4])} · compras {money(r[5])} · lucro {money(r[3] + r[4] - r[5])}</small><span>{money(r[6])}</span></li>)}</ul> : <p className="gv-dim">Ainda sem temporadas registradas.</p>}</section>
    </>
  );
}

/* ---------------- Criar jogador / criar clube ---------------- */
const POS: [Position, string][] = [['GK', 'Goleiro'], ['DEF', 'Defensor'], ['MID', 'Meio-campista'], ['ATT', 'Atacante']];
export function CreatePlayer({ g, club, onDone }: { g: GameState; club: string; onDone: (g: GameState, note: string) => void }) {
  const [name, setName] = useState('');
  const [age, setAge] = useState(19);
  const [height, setHeight] = useState(180);
  const [pos, setPos] = useState<Position>('ATT');
  const [foot, setFoot] = useState<'D' | 'E' | 'A'>('D');
  const [str, setStr] = useState(70);
  const [pot, setPot] = useState(80);
  const [to, setTo] = useState(club);
  const clubs = Object.keys(g.teams).filter((id) => g.clubs[id]).sort((a, b) => g.clubs[a].name.localeCompare(g.clubs[b].name));
  const starsAt = (g.teams[to]?.players ?? []).filter((p) => p.star).length;
  return (
    <section className="gv-card"><h3 className="gv-h">✨ Criar jogador</h3>
      <label className="gv-field"><span>Nome</span><input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Nome do jogador" /></label>
      <label className="gv-field"><span>Idade: {age} anos</span><input type="range" min={15} max={40} value={age} onChange={(e) => setAge(Number(e.target.value))} /></label>
      <label className="gv-field"><span>Altura: {height} cm</span><input type="range" min={150} max={210} value={height} onChange={(e) => setHeight(Number(e.target.value))} /></label>
      <label className="gv-field"><span>Posição</span><select value={pos} onChange={(e) => setPos(e.target.value as Position)}>{POS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="gv-field"><span>Pé</span><select value={foot} onChange={(e) => setFoot(e.target.value as 'D' | 'E' | 'A')}><option value="D">Direito</option><option value="E">Esquerdo</option><option value="A">Ambidestro</option></select></label>
      <label className="gv-field"><span>Overall: {str}{str > NON_STAR_MAX ? ' (estrela)' : ''}</span><input type="range" min={40} max={100} value={str} onChange={(e) => setStr(Number(e.target.value))} /></label>
      <label className="gv-field"><span>Potencial: {Math.max(pot, str)}</span><input type="range" min={40} max={100} value={pot} onChange={(e) => setPot(Number(e.target.value))} /></label>
      <label className="gv-field"><span>Clube</span><select value={to} onChange={(e) => setTo(e.target.value)}>{clubs.map((id) => <option key={id} value={id}>{g.clubs[id].name}</option>)}</select></label>
      {str > NON_STAR_MAX && <p className="gv-dim">Acima de 80 só estrelas: no máximo 2 por clube ({starsAt} no clube escolhido).</p>}
      <button className="gv-btn" disabled={!name.trim()} onClick={() => { const r = createPlayer(g, to, { name, age, height, pos, foot, strength: str, potential: Math.max(pot, str) }); onDone(r.g, r.note); if (r.player) setName(''); }}>Criar jogador</button>
    </section>
  );
}

export function CreateClub({ g, slot, onDone }: { g: GameState; slot: string; onDone: (g: GameState, note: string) => void }) {
  const [name, setName] = useState('');
  const [stadium, setStadium] = useState('');
  const [str, setStr] = useState(65);
  const [cash, setCash] = useState('50');
  const [c1, setC1] = useState('#1e66f5');
  const [c2, setC2] = useState('#ffffff');
  const editable = canEditWorld(g);
  return (
    <section className="gv-card"><h3 className="gv-h">🆕 Criar clube no lugar deste</h3>
      <p className="gv-dim">O clube novo assume esta vaga (divisão, estadual e copas) com elenco gerado pela força escolhida. O {g.clubs[slot]?.name} sai do jogo.</p>
      <label className="gv-field"><span>Nome do clube</span><input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Atlético Horizonte" /></label>
      <label className="gv-field"><span>Nome do estádio</span><input value={stadium} maxLength={40} onChange={(e) => setStadium(e.target.value)} placeholder="Ex.: Arena do Vale" /></label>
      <label className="gv-field"><span>Força: {str} (elenco até 80; reputação {str >= 78 ? 5 : str >= 71 ? 4 : str >= 64 ? 3 : str >= 56 ? 2 : 1}★)</span><input type="range" min={40} max={85} value={str} onChange={(e) => setStr(Number(e.target.value))} /></label>
      <label className="gv-field"><span>Saldo inicial (R$ milhões)</span><input inputMode="decimal" value={cash} onChange={(e) => setCash(e.target.value.replace(/[^\d.,]/g, ''))} /></label>
      <div className="gv-inline"><label className="gv-field"><span>Cor 1</span><input type="color" value={c1} onChange={(e) => setC1(e.target.value)} /></label><label className="gv-field"><span>Cor 2</span><input type="color" value={c2} onChange={(e) => setC2(e.target.value)} /></label></div>
      {!editable && <p className="gv-dim">Só dá para criar clubes no começo da temporada.</p>}
      <button className="gv-btn" disabled={!name.trim() || !editable} onClick={() => { const r = createClub(g, slot, { name, stadium, strength: str, cash: Number(cash.replace(',', '.') || 0) * 1_000_000, primaryColor: c1, secondaryColor: c2 }); onDone(r.g, r.note); }}>Criar clube</button>
    </section>
  );
}

export const powerOf = clubPower;

/* ---------------- Realidades paralelas ---------------- */
export function Realms({ u }: { u: Universe }) {
  const [clubs, setClubs] = useState<[string, string][] | null>(null);
  const [clubB, setClubB] = useState('');
  const [years, setYears] = useState(30);
  const [status, setStatus] = useState('');
  const [prog, setProg] = useState<{ realm: string; p: VerseProgress } | null>(null);
  const [res, setRes] = useState<RealmSummary[] | null>(null);
  const stop = useRef(false);
  useEffect(() => { brClubs().then((l) => { setClubs(l); setClubB((c) => c || (l.find((x) => x[0] === 'ceara') ?? l[0])?.[0] || ''); }); compareRealms().then((r) => { if (r.length) setRes(r); }); }, []);
  const run = async () => {
    stop.current = false; setRes(null);
    setStatus('Criando as três realidades (mesmo ponto de partida)…');
    const ok = await buildRealms(clubB, (u.seed ?? u.created) % 2147483647, setStatus);
    if (!ok) { setStatus('Não deu para criar as realidades.'); return; }
    setStatus('');
    await simulateRealms(years, (realm, p) => setProg({ realm, p }), () => stop.current);
    setProg(null);
    setRes(await compareRealms());
  };
  const busy = !!status && !status.startsWith('Não') || !!prog;
  return (
    <>
      <section className="gv-card"><h3 className="gv-h">🪐 Realidades paralelas</h3>
        <p className="gv-dim">Três universos nascem iguais e mudam num ponto. <b>A</b>: normal. <b>B</b>: um clube recebe R$ 5 bilhões. <b>C</b>: todos os clubes brasileiros recebem R$ 500 milhões. Cada um tem os próprios saves (o seu universo principal não muda).</p>
        <label className="gv-field"><span>Clube que recebe R$ 5 bi (Universo B)</span><select value={clubB} disabled={busy} onChange={(e) => setClubB(e.target.value)}>{(clubs ?? []).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
        <label className="gv-field"><span>Anos: {years}</span><input type="range" min={5} max={100} value={years} disabled={busy} onChange={(e) => setYears(Number(e.target.value))} /></label>
        {!busy && <button className="gv-cta" disabled={!clubB} onClick={run}>Criar e simular {years} anos nas 3 realidades</button>}
        {status && <p className="gv-toast">{status}</p>}
        {prog && <><div className="gv-meter"><i style={{ width: `${(prog.p.done / prog.p.total) * 100}%` }} /></div><p className="gv-dim">{prog.realm}: {prog.p.done} de {prog.p.total} temporadas · {prog.p.label}</p><button className="gv-btn" onClick={() => { stop.current = true; }}>Parar</button></>}
      </section>
      {res && <>
        <section className="gv-card"><h3 className="gv-h">📊 Comparação</h3>
          <ul className="gv-rows">{res.map((r) => <li key={r.r}><b>{r.label} · {r.desc}</b><small>{r.years} anos · {r.legends} lendas · {r.gone.length} clubes sumiram da liga nacional · liga mais forte: {r.bestLeague[0]?.name ?? '—'} ({r.bestLeague[0]?.avg ?? 0})</small></li>)}</ul></section>
        {res.some((r) => r.clubB) && <section className="gv-card"><h3 className="gv-h">🎯 O clube dos R$ 5 bi em cada realidade</h3>
          <ul className="gv-rows">{res.map((r) => r.clubB && <li key={r.r}><b>{r.label}: {r.clubB.name}</b><small>{r.clubB.titles} · força {r.clubB.power} · {r.clubB.rep}★ · caixa {formatBudget(r.clubB.cash)}</small></li>)}</ul></section>}
        {res.map((r) => (
          <details key={r.r} className="gv-card"><summary className="gv-h">{r.label} — {r.desc}</summary>
            <h4 className="gv-sub">Títulos por clube (maiores da história)</h4><RankList rows={r.titles.map((x) => ({ id: x.name, name: x.name, world: '', flag: x.flag, v: x.v, extra: x.extra }))} />
            <h4 className="gv-sub">Quem virou potência (mais evoluíram)</h4><RankList rows={r.powers.map((x) => ({ id: x.name, name: x.name, world: '', flag: x.flag, v: x.v, extra: x.extra }))} fmt={(v) => `+${v}`} />
            <h4 className="gv-sub">Ranking mundial</h4><RankList rows={r.world.map((x) => ({ id: x.name, name: x.name, world: '', flag: x.flag, v: x.v }))} />
            <h4 className="gv-sub">Ligas mais fortes</h4><Rows rows={r.bestLeague.map((l) => [l.name, `média da 1ª divisão`, String(l.avg)])} />
            <h4 className="gv-sub">Clubes que desapareceram ({r.gone.length})</h4><Rows rows={r.gone.slice(0, 30).map((n) => [n, ''])} />
          </details>
        ))}
      </>}
    </>
  );
}
