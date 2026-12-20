import { useEffect, useRef, useState } from 'react';
import { academyOfClub, canEditWorld, championsByYear, clubPower, RICH_MIN, stadiumOfClub, type LedgerEntry, estadualOnlyClubs, fundClub, MAX_YEARS_PER_BATCH, swapAcross, swapDivision, titleRanking } from '../../engine/god';
import { ALL_LEAGUES, createUniverse, openUniverse, simThreads, simulateUniverse, SOUTH_AMERICA, storeWorld, type VerseProgress } from '../../engine/godverse';
import { hooks } from '../../engine/hooks';
import { clearUniverse, loadWorld, saveWorld, type Universe } from '../../engine/godstore';
import { estadualClub } from '../../data/estaduais_clubs';
import { clubOf } from '../../engine/lookup';
import { clubProfile } from '../../engine/aiprofile';
import { coachOf } from '../../engine/aicoaches';
import { formatBudget } from '../../newgame/format';
import type { GameState } from '../../engine/types';
import { ClubBadge } from '../ClubBadge';
import { Cups, Estaduais, Players, Squad, Standings } from '../GodExplorer';
import { ClubHistory, ClubWorldCup, CreateClub, CreatePlayer, Prizes, Rankings, Realms, Reports } from './GodPanels';
import { resetGodConfig, setPrizes } from '../../engine/godverse';
import { OwnerPanel, PresidentSheet, Presidents } from './GodPres';
import { Council, Economy, WorldLife } from './GodWorld';
import './god.css';

type Panel = 'reports' | 'rankings' | 'cwc' | 'prizes' | 'realms' | 'presidents' | 'council' | 'economy' | 'life';
type View = { k: 'home' } | { k: 'league'; id: string } | { k: 'club'; id: string; club: string } | { k: 'sim' } | { k: Panel };
const PANELS: [Panel, string, string][] = [['reports', '📑', 'Relatórios'], ['rankings', '👑', 'Rankings das potências'], ['cwc', '🌍', 'Copa do Mundo de Clubes'], ['prizes', '🏆', 'Premiações'], ['realms', '🪐', 'Realidades paralelas'], ['presidents', '🎩', 'Presidentes e decisões'], ['council', '⚖️', 'Conselho Mundial do Futebol'], ['economy', '🌐', 'Economia mundial'], ['life', '🏛️', 'Donos, fusões e falências']];
type LTab = 'tabela' | 'clubes' | 'estaduais' | 'copas' | 'jogadores' | 'campeoes';
const nm = (g: GameState, id: string) => { try { return clubOf(g, id)?.name ?? id; } catch { return id; } };
const stars = (n: number) => '★★★★★'.slice(0, Math.max(1, Math.min(5, n))) + '☆☆☆☆☆'.slice(0, 5 - Math.max(1, Math.min(5, n)));

export function GodVerse({ onBack }: { onBack: () => void }) {
  const [u, setU] = useState<Universe | null>(null);
  const [boot, setBoot] = useState<'loading' | 'empty' | 'ready'>('loading');
  const [creating, setCreating] = useState<number | null>(null);
  const [view, setView] = useState<View>({ k: 'home' });
  const [world, setWorld] = useState<{ id: string; g: GameState } | null>(null);
  const [busy, setBusy] = useState(false);
  const [year, setYear] = useState<number | null>(null); // ano escolhido: vale para todas as ligas e divisões até você trocar

  useEffect(() => { try { for (const k of Object.keys(localStorage)) if (k.startsWith('vrfc-god-')) localStorage.removeItem(k); } catch { /* sem acesso */ } }, []); // mundos da versão antiga (um por vez)
  useEffect(() => () => resetGodConfig(), []); // ao sair do Modo Deus, o modo carreira volta às regras padrão
  useEffect(() => { openUniverse().then((x) => { setU(x); setBoot(x ? 'ready' : 'empty'); }).catch(() => setBoot('empty')); }, []);
  // abre (carrega) o mundo da liga visitada
  const wid = view.k === 'league' || view.k === 'club' ? view.id : null;
  useEffect(() => { if (wid && world?.id !== wid) { setBusy(true); loadWorld(wid).then((g) => { if (g) setWorld({ id: wid, g }); setBusy(false); }); } }, [wid, world?.id]);
  const commit = async (id: string, g: GameState) => { setWorld({ id, g }); if (u) setU(await storeWorld(u, id, g)); };

  const create = async () => { setCreating(0); const x = await createUniverse((d) => setCreating(d)); setU(x); setCreating(null); setBoot('ready'); };

  const back = () => { if (view.k === 'club') setView({ k: 'league', id: view.id }); else if (view.k === 'home') onBack(); else setView({ k: 'home' }); };
  const title = view.k === 'home' ? 'Modo Deus' : view.k === 'sim' ? 'Simular o mundo' : view.k === 'league' || view.k === 'club' ? u?.worlds.find((w) => w.id === view.id)?.league ?? '' : PANELS.find((p) => p[0] === view.k)?.[2] ?? '';

  return (
    <div className="gv">
      <div className="gv-sky" aria-hidden="true" />
      <header className="gv-bar">
        <button className="gv-back" onClick={back} aria-label="Voltar">‹</button>
        <h1>{title}</h1>
        <span className="gv-crown" aria-hidden="true">👑</span>
      </header>
      <main className="gv-main" key={view.k + (wid ?? '')}>
        {boot === 'loading' && <div className="gv-empty"><div className="gv-spin" />Abrindo o universo…</div>}
        {boot === 'empty' && (
          <section className="gv-intro">
            <div className="gv-orb">🌍</div>
            <h2>O mundo inteiro nas suas mãos</h2>
            <p>Todas as ligas de todos os países, de uma vez. Sem clube e sem contratar: você dá dinheiro, muda clubes de divisão e de país e simula até 100 anos por vez.</p>
            {creating === null
              ? <button className="gv-cta" onClick={create}>Criar o universo ({ALL_LEAGUES.length} ligas)</button>
              : <><div className="gv-meter"><i style={{ width: `${(creating / ALL_LEAGUES.length) * 100}%` }} /></div><p className="gv-dim">Criando ligas… {creating}/{ALL_LEAGUES.length}</p></>}
          </section>
        )}
        {boot === 'ready' && u && view.k === 'reports' && <Reports u={u} />}
        {boot === 'ready' && u && view.k === 'rankings' && <Rankings u={u} />}
        {boot === 'ready' && u && view.k === 'cwc' && <ClubWorldCup u={u} />}
        {boot === 'ready' && u && view.k === 'prizes' && <Prizes u={u} onSave={async (p) => { setU(await setPrizes(u, p)); setView({ k: 'home' }); }} />}
        {boot === 'ready' && u && view.k === 'realms' && <Realms u={u} />}
        {boot === 'ready' && u && view.k === 'presidents' && <Presidents u={u} />}
        {boot === 'ready' && u && view.k === 'council' && <Council u={u} onU={setU} />}
        {boot === 'ready' && u && view.k === 'economy' && <Economy u={u} onU={setU} />}
        {boot === 'ready' && u && view.k === 'life' && <WorldLife u={u} />}
        {boot === 'ready' && u && view.k === 'home' && <Home u={u} onPanel={(k) => setView({ k })} onOpen={(id) => setView({ k: 'league', id })} onSim={() => setView({ k: 'sim' })} onReset={async () => { if (window.confirm('Apagar o universo inteiro e começar do zero?')) { await clearUniverse(u); setU(null); setWorld(null); setBoot('empty'); } }} />}
        {boot === 'ready' && u && view.k === 'sim' && <Sim u={u} onDone={(x) => { setU(x); setWorld(null); }} />}
        {boot === 'ready' && u && (view.k === 'league' || view.k === 'club') && (busy || !world || world.id !== view.id
          ? <div className="gv-empty"><div className="gv-spin" />Carregando liga…</div>
          : view.k === 'league'
            ? <League u={u} g={world.g} year={year} onYear={setYear} onClub={(club) => setView({ k: 'club', id: view.id, club })} />
            : <Club u={u} id={view.id} g={world.g} club={view.club} onChange={(g) => commit(view.id, g)} onUniverse={async (x) => { setU(x); setWorld({ id: view.id, g: (await loadWorld(view.id))! }); }} onGone={() => setView({ k: 'league', id: view.id })} />)}
      </main>
    </div>
  );
}

function Home({ u, onOpen, onSim, onReset, onPanel }: { u: Universe; onOpen: (id: string) => void; onSim: () => void; onReset: () => void; onPanel: (k: Panel) => void }) {
  const clubs = u.worlds.reduce((a, w) => a + w.clubs.length, 0);
  const years = Math.max(...u.worlds.map((w) => w.years), 0);
  const groups: [string, typeof u.worlds][] = [['América do Sul', u.worlds.filter((w) => SOUTH_AMERICA.has(w.countryId))], ['Europa', u.worlds.filter((w) => !SOUTH_AMERICA.has(w.countryId))]];
  return (
    <>
      <section className="gv-hero">
        <small>Universo</small>
        <h2>Você controla o futebol</h2>
        <div className="gv-stats">
          <div><b>{u.worlds.length}</b><span>ligas</span></div>
          <div><b>{clubs}</b><span>clubes</span></div>
          <div><b>{years}</b><span>anos</span></div>
        </div>
        <button className="gv-cta" onClick={onSim}>⏩ Simular o mundo</button>
      </section>
      <section className="gv-grid gv-panels">{PANELS.map(([k, icon, label]) => <button key={k} className="gv-league" onClick={() => onPanel(k)}><span className="gv-flag">{icon}</span><span className="gv-lname"><b>{label}</b></span></button>)}</section>
      {groups.map(([name, list]) => (
        <section key={name}>
          <h3 className="gv-h">{name}</h3>
          <div className="gv-grid">
            {list.map((w) => (
              <button key={w.id} className="gv-league" onClick={() => onOpen(w.id)}>
                <span className="gv-flag">{w.flag}</span>
                <span className="gv-lname"><b>{w.league}</b><small>{w.country}</small></span>
                <span className="gv-season">{w.season}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
      <button className="gv-link danger" onClick={onReset}>Apagar universo</button>
    </>
  );
}

function League({ u, g, onClub, year, onYear }: { u: Universe; g: GameState; onClub: (id: string) => void; year: number | null; onYear: (y: number | null) => void }) {
  const [tab, setTab] = useState<LTab>('tabela');
  const hasEst = !!g.estadual?.comps.length;
  const tabs: [LTab, string][] = [['tabela', 'Tabela'], ['clubes', 'Clubes'], ...(hasEst ? [['estaduais', 'Estaduais'] as [LTab, string]] : []), ['copas', 'Copas'], ['jogadores', 'Jogadores'], ['campeoes', 'Campeões']];
  void u;
  return (
    <>
      <div className="gv-season-line">Temporada <b>{g.season}</b> · {g.history.length} anos simulados</div>
      <nav className="gv-tabs">{tabs.map(([id, l]) => <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{l}</button>)}</nav>
      <div className="gv-panel">
        {tab === 'tabela' && <Standings g={g} year={year} onYear={onYear} />}
        {tab === 'clubes' && <Clubs g={g} onClub={onClub} />}
        {tab === 'estaduais' && <Estaduais g={g} />}
        {tab === 'copas' && <Cups g={g} />}
        {tab === 'jogadores' && <Players g={g} />}
        {tab === 'campeoes' && <Champions g={g} year={year} onYear={onYear} />}
      </div>
    </>
  );
}

function Clubs({ g, onClub }: { g: GameState; onClub: (id: string) => void }) {
  const pyramid = g.divisions.filter((d) => d.format !== 'outside');
  const est = estadualOnlyClubs(g);
  const [div, setDiv] = useState(0); // índice; pyramid.length = estaduais
  const [uf, setUf] = useState(0);
  const isEst = div === pyramid.length;
  const ids = isEst ? (est[uf]?.ids ?? []) : [...pyramid[div].clubIds].sort((a, b) => clubPower(g, b) - clubPower(g, a));
  const power = (id: string) => (g.teams[id] ? clubPower(g, id) : estadualClub(id)?.rating ?? 0);
  return (
    <>
      <nav className="gv-chips">
        {pyramid.map((d, i) => <button key={d.id} className={i === div ? 'on' : ''} onClick={() => setDiv(i)}>{d.name}</button>)}
        {est.length > 0 && <button className={isEst ? 'on' : ''} onClick={() => setDiv(pyramid.length)}>🏟️ Clubes de estaduais</button>}
      </nav>
      {isEst && <label className="gv-field"><span>Estado / divisão</span><select value={uf} onChange={(e) => setUf(Number(e.target.value))}>{est.map((x, i) => <option key={x.comp + x.div} value={i}>{x.comp} — {x.div}</option>)}</select></label>}
      <ul className="gv-clubs">
        {ids.map((id, i) => { const c = clubOf(g, id); return (
          <li key={id}><button onClick={() => onClub(id)}>
            <span className="gv-rank">{i + 1}</span><ClubBadge club={c} size={34} />
            <span className="gv-cname"><b>{c.name}</b><small>{formatBudget(g.budgets[id] ?? 0)}{g.patron?.[id] ? ' · 💰 mecenas' : ''}</small></span>
            <span className="gv-pow">{power(id)}</span>
          </button></li>
        ); })}
      </ul>
    </>
  );
}

const MONEY = [[10_000_000, '10 mi'], [100_000_000, '100 mi'], [1_000_000_000, '1 bi'], [5_000_000_000, '5 bi']] as const;
function Club({ u, id, g, club, onChange, onUniverse, onGone }: { u: Universe; id: string; g: GameState; club: string; onChange: (g: GameState) => void; onUniverse: (u: Universe) => void; onGone: () => void }) {
  const info = clubOf(g, club);
  const [custom, setCustom] = useState('');
  const [swap, setSwap] = useState('');
  const [toW, setToW] = useState('');
  const [toDiv, setToDiv] = useState(0);
  const [toClub, setToClub] = useState('');
  const [msg, setMsg] = useState('');
  const [page, setPage] = useState<'acoes' | 'plano' | 'gastos' | 'elenco' | 'historia' | 'criar' | 'presidente' | 'dono'>('acoes');
  const pyramid = g.divisions.filter((d) => d.format !== 'outside');
  const divIdx = pyramid.findIndex((d) => d.clubIds.includes(club));
  const inPyramid = divIdx >= 0;
  const editable = canEditWorld(g);
  const hasTeam = !!g.teams[club];
  const give = (v: number) => { onChange(fundClub(g, club, v)); setMsg(`💸 ${formatBudget(v)} doados. O clube vai investir aos poucos, nas janelas de transferência de cada temporada.`); };
  const target = u.worlds.find((w) => w.id === toW);
  const moveAbroad = async () => {
    if (!toW || !toClub) return;
    const other = await loadWorld(toW);
    if (!other) return;
    const [a, b] = swapAcross(g, club, other, toClub);
    if (a === g) { setMsg('Não deu: as duas ligas precisam estar no começo da temporada.'); return; }
    await saveWorld(toW, b);
    let nu = await storeWorld(u, toW, b);
    nu = await storeWorld(nu, id, a);
    onUniverse(nu);
    onGone();
  };
  const ins = g.transfers.filter((t) => t.toClubId === club).slice(-8).reverse();
  return (
    <>
      <section className="gv-club-hero" style={{ background: `linear-gradient(135deg, ${info.primaryColor}, ${info.secondaryColor})` }}>
        <div className="gv-club-shade" />
        <ClubBadge club={info} size={76} />
        <div className="gv-club-id"><h2>{info.name}</h2><small>{inPyramid ? pyramid[divIdx].name : 'Só estadual'} · {info.city}</small><span className="gv-stars">{stars(info.reputation)}</span></div>
      </section>
      <div className="gv-tiles">
        <div><span>Caixa</span><b>{formatBudget(g.budgets[club] ?? 0)}</b></div>
        <div><span>Força</span><b>{hasTeam ? clubPower(g, club) : estadualClub(club)?.rating ?? '—'}</b></div>
        <div><span>Doado</span><b>{formatBudget(g.patron?.[club] ?? 0)}</b></div>
      </div>
      {msg && <p className="gv-toast">{msg}</p>}
      <nav className="gv-chips">
        <button className={page === 'acoes' ? 'on' : ''} onClick={() => setPage('acoes')}>Ações</button>
        <button className={page === 'plano' ? 'on' : ''} onClick={() => setPage('plano')}>Plano do clube</button>
        <button className={page === 'gastos' ? 'on' : ''} onClick={() => setPage('gastos')}>Relatório de gastos</button>
        <button className={page === 'elenco' ? 'on' : ''} onClick={() => setPage('elenco')}>Elenco</button>
        <button className={page === 'historia' ? 'on' : ''} onClick={() => setPage('historia')}>Finanças e história</button>
        <button className={page === 'presidente' ? 'on' : ''} onClick={() => setPage('presidente')}>Presidente</button>
        <button className={page === 'dono' ? 'on' : ''} onClick={() => setPage('dono')}>Dono e Conselho</button>
        <button className={page === 'criar' ? 'on' : ''} onClick={() => setPage('criar')}>Criar</button>
      </nav>
      {page === 'presidente' && <PresidentSheet g={g} club={club} onChange={(x, note) => { onChange(x); setMsg(note); }} />}
      {page === 'dono' && <OwnerPanel g={g} club={club} onChange={(x, note) => { onChange(x); setMsg(note); }} />}
      {page === 'historia' && <ClubHistory g={g} club={club} />}
      {page === 'criar' && <>{hasTeam && <CreatePlayer g={g} club={club} onDone={(x, note) => { onChange(x); setMsg(note); }} />}{inPyramid && <CreateClub g={g} slot={club} onDone={(x, note) => { onChange(x); setMsg(note); }} />}</>}
      {page === 'plano' && <Plan g={g} club={club} />}
      {page === 'gastos' && <Report entries={g.godLedger?.[club] ?? []} />}
      {page === 'elenco' && <section className="gv-card"><h3 className="gv-h">👥 Elenco</h3>
        {hasTeam ? <Squad g={g} id={club} /> : <p className="gv-dim">Clube pequeno de estadual: o elenco aparece quando ele receber dinheiro.</p>}</section>}
      {page === 'acoes' && <>
      <section className="gv-card">
        <h3 className="gv-h">💰 Dar dinheiro</h3>
        <p className="gv-dim">Quanto mais dinheiro, maior o clube. Ele não gasta tudo de uma vez: a cada temporada sobe um patamar, contrata o melhor treinador e reforços do país e de fora (a maior parte na virada e alguns no meio do ano), investe na base e no estádio e aplica o resto. Tudo aparece no relatório de gastos.</p>
        <div className="gv-money">{MONEY.map(([v, l]) => <button key={v} onClick={() => give(v)}>+ R$ {l}</button>)}</div>
        <div className="gv-inline"><input inputMode="decimal" placeholder="Outro valor (R$ milhões)" value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^\d.,]/g, ''))} />
          <button className="gv-btn" disabled={!custom} onClick={() => { const v = Number(custom.replace(',', '.')); if (v > 0) { give(v * 1_000_000); setCustom(''); } }}>Doar</button></div>
      </section>

      {inPyramid && (
        <section className="gv-card">
          <h3 className="gv-h">↕️ Mudar de divisão</h3>
          <label className="gv-field"><span>Trocar de lugar com</span><select value={swap} disabled={!editable} onChange={(e) => setSwap(e.target.value)}>
            <option value="">Escolha um clube de outra divisão</option>
            {pyramid.map((d, i) => i === divIdx ? null : <optgroup key={d.id} label={d.name}>{d.clubIds.map((c) => <option key={c} value={c}>{nm(g, c)}</option>)}</optgroup>)}
          </select></label>
          <button className="gv-btn" disabled={!swap || !editable} onClick={() => { onChange(swapDivision(g, club, swap)); setSwap(''); setMsg('↕️ Clubes trocados de divisão.'); }}>Trocar</button>
        </section>
      )}

      {inPyramid && (
        <section className="gv-card">
          <h3 className="gv-h">✈️ Levar para outro país</h3>
          <p className="gv-dim">Ele assume a vaga de um clube de lá (com liga, copas e estadual), e esse clube vem para cá no lugar dele.</p>
          <label className="gv-field"><span>País</span><select value={toW} disabled={!editable} onChange={(e) => { setToW(e.target.value); setToDiv(0); setToClub(''); }}>
            <option value="">Escolha a liga</option>{u.worlds.filter((w) => w.id !== id).map((w) => <option key={w.id} value={w.id}>{w.flag} {w.league}</option>)}</select></label>
          {target && <label className="gv-field"><span>Divisão</span><select value={toDiv} onChange={(e) => { setToDiv(Number(e.target.value)); setToClub(''); }}>{target.divisions.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>}
          {target && <label className="gv-field"><span>No lugar de</span><select value={toClub} onChange={(e) => setToClub(e.target.value)}><option value="">Escolha o clube</option>{target.clubs.filter((c) => c[2] === toDiv).sort((a, b) => b[3] - a[3]).map((c) => <option key={c[0]} value={c[0]}>{c[1]} (⚡{c[3]})</option>)}</select></label>}
          <button className="gv-btn" disabled={!toClub || !editable} onClick={moveAbroad}>Levar</button>
        </section>
      )}
      {!editable && <p className="gv-dim">Mudanças de divisão e de país só valem no começo da temporada (simule o ano até o fim).</p>}

      {ins.length > 0 && (
        <section className="gv-card"><h3 className="gv-h">🧾 Contratações</h3>
          <ul className="gv-rows">{ins.map((t, i) => <li key={i}><b>{t.playerName}</b><small>{t.pos} · {t.strength} · {t.fromClubId ? `do ${nm(g, t.fromClubId)}` : 'do exterior'}</small><span>{formatBudget(t.fee)}</span></li>)}</ul></section>
      )}
      </>}
    </>
  );
}

/** O que o presidente do clube pretende fazer (estratégia da IA e, com caixa, o plano de investimento). */
function Plan({ g, club }: { g: GameState; club: string }) {
  let prof: ReturnType<typeof clubProfile> | null = null;
  try { prof = g.teams[club] && g.divisions.some((d) => d.clubIds.includes(club)) ? clubProfile(g, club) : null; } catch { prof = null; }
  const cash = g.budgets[club] ?? 0, rich = cash >= RICH_MIN || !!g.patron?.[club];
  const OBJ: Record<string, string> = { titulo: 'Ser campeão', 'vaga-continental': 'Vaga continental', 'meio-de-tabela': 'Meio de tabela', 'evitar-queda': 'Fugir do rebaixamento', acesso: 'Subir de divisão' };
  return (
    <>
      <section className="gv-card">
        <h3 className="gv-h">🧠 Estratégia da presidência</h3>
        {prof ? <>
          <p className="gv-plan"><b>{prof.plan?.label ?? prof.label}</b>{prof.plan?.why ? ` — ${prof.plan.why}` : ''}</p>
          <ul className="gv-rows">
            <li><small>Objetivo</small><b>{OBJ[prof.objective] ?? prof.objective}</b></li>
            <li><small>Porte e finanças</small><b>{prof.tier} · {prof.financial}</b></li>
            <li><small>Momento</small><b>{prof.moment}</b></li>
            {prof.needs.length > 0 && <li><small>Posições que precisam de reforço</small><b>{prof.needs.slice(0, 3).map((n) => n.pos).join(', ')}</b></li>}
          </ul>
          {prof.traits.length > 0 && <p className="gv-dim">{prof.traits.join(' · ')}</p>}
        </> : <p className="gv-dim">Clube de estadual: sem plano para a liga nacional. Com dinheiro, passa a montar elenco e brigar pelo acesso.</p>}
      </section>
      <section className="gv-card">
        <h3 className="gv-h">📈 Plano de investimento</h3>
        {rich ? <ul className="gv-rows">
          <li><small>Treinador</small><b>{coachOf(g, club) ? `${coachOf(g, club)!.name} ${'★'.repeat(Math.round(coachOf(g, club)!.rep))}` : 'sem treinador'}{(g.budgets[club] ?? 0) >= 50_000_000 && g.patron?.[club] ? ' · busca o melhor do mercado' : ''}</b></li>
          <li><small>Competir</small><b>Contratar para subir o nível do elenco, sempre na posição mais fraca{g.patron?.[club] ? ' — no Brasil e no exterior, aos poucos: até 6 reforços na virada e 3 no meio do ano' : (g.budgets[club] ?? 0) >= 200_000_000 ? ' — no país e no exterior, até 25% do caixa por janela' : ' — até 25% do caixa por janela'}</b></li>
          <li><small>Categoria de base</small><b>Nível {academyOfClub(g, club)} de 20 · sobe um nível por ano</b></li>
          <li><small>Estádio</small><b>{stadiumOfClub(g, club).toLocaleString('pt-BR')} lugares · amplia 10% por ano até 80 mil</b></li>
          <li><small>Dinheiro rendendo</small><b>Aplicações a 6% ao ano sobre o caixa</b></li>
        </ul> : <p className="gv-dim">Caixa abaixo de {formatBudget(RICH_MIN)}: o clube segura gastos e só contrata o essencial. Com R$ 20 mi ou mais, passa a competir, investir na base e no estádio e aplicar o dinheiro.</p>}
      </section>
    </>
  );
}

const KIND: Record<LedgerEntry['k'], string> = { doacao: '💸 Doações', compra: '🛒 Contratações', venda: '🤝 Vendas', base: '🌱 Base', estadio: '🏟️ Estádio e obras', bilheteria: '🎟️ Bilheteria extra', rendimento: '📈 Rendimentos', operacao: '🧾 Temporada (receitas, salários e despesas)', tv: '📺 Cota de TV', torcida: '📣 Torcida (bilheteria, sócios, camisas)', premio: '🏆 Prêmios', crise: '📉 Crises', emprestimo: '🏦 Empréstimos e dívidas', investidor: '🤵 Investidores e donos', imposto: '🏛️ Impostos', agente: '🕴️ Empresários (comissões)', multa: '⚖️ Multas do Conselho' };
/** Para onde foi o dinheiro: totais por tipo e o extrato de cada temporada. */
function Report({ entries }: { entries: LedgerEntry[] }) {
  if (!entries.length) return <section className="gv-card"><p className="gv-dim">Nada registrado ainda. O relatório começa quando o clube recebe dinheiro ou tem R$ 20 mi ou mais em caixa, e cresce a cada temporada simulada.</p></section>;
  const tot = new Map<string, number>();
  for (const e of entries) tot.set(e.k, (tot.get(e.k) ?? 0) + e.v);
  const seasons = [...new Set(entries.map((e) => e.s))].sort((a, b) => b - a);
  const sign = (v: number) => (v >= 0 ? `+${formatBudget(v)}` : `−${formatBudget(-v)}`);
  return (
    <>
      <section className="gv-card"><h3 className="gv-h">💼 Para onde foi o dinheiro</h3>
        <ul className="gv-rows">{[...tot.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([k, v]) => <li key={k}><b>{KIND[k as LedgerEntry['k']]}</b><span className={v < 0 ? 'neg' : 'pos'}>{sign(v)}</span></li>)}</ul></section>
      {seasons.map((s, i) => { const list = entries.filter((e) => e.s === s); const sum = list.reduce((a, e) => a + e.v, 0); return (
        <details key={s} className="gv-card" open={i === 0}><summary className="gv-h">Temporada {s} · <span className={sum < 0 ? 'neg' : 'pos'}>{sign(sum)}</span></summary>
          <ul className="gv-rows">{list.map((e, k) => <li key={k}><small>{KIND[e.k]}</small><b>{e.t}</b><span className={e.v < 0 ? 'neg' : 'pos'}>{sign(e.v)}</span></li>)}</ul></details>
      ); })}
    </>
  );
}

function Sim({ u, onDone }: { u: Universe; onDone: (u: Universe) => void }) {
  const [years, setYears] = useState(10);
  const [pick, setPick] = useState<Set<string>>(() => new Set(u.worlds.map((w) => w.id)));
  const [prog, setProg] = useState<VerseProgress | null>(null);
  const [done, setDone] = useState(false);
  const stop = useRef(false);
  const run = async () => {
    stop.current = false; setDone(false);
    const ids = u.worlds.map((w) => w.id).filter((x) => pick.has(x));
    setProg({ done: 0, total: ids.length * years, label: '', threads: simThreads() });
    const out = await simulateUniverse(u, ids, years, setProg, () => stop.current, !!hooks.installed);
    setProg(null); setDone(true); onDone(out);
  };
  const toggle = (id: string) => setPick((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const pct = prog ? (prog.done / prog.total) * 100 : 0;
  return (
    <>
      <section className="gv-card gv-simcard">
        <div className="gv-years"><b>{years}</b><span>{years === 1 ? 'ano' : 'anos'}</span></div>
        <input className="gv-range" type="range" min={1} max={MAX_YEARS_PER_BATCH} value={years} disabled={!!prog} onChange={(e) => setYears(Number(e.target.value))} aria-label="Quantos anos simular" />
        <div className="gv-range-ends"><span>◀ menos</span><span>mais ▶</span></div>
        {!prog && <button className="gv-cta" disabled={!pick.size} onClick={run}>Simular {years} {years === 1 ? 'ano' : 'anos'} em {pick.size} {pick.size === 1 ? 'liga' : 'ligas'}</button>}
        {prog && <>
          <div className="gv-meter"><i style={{ width: `${pct}%` }} /></div>
          <p className="gv-dim">{prog.done} de {prog.total} temporadas · {prog.label}{prog.threads > 1 ? ` · ${prog.threads} ligas ao mesmo tempo` : ''}</p>
          <button className="gv-btn" onClick={() => { stop.current = true; }}>Parar (guarda o que já foi simulado)</button>
        </>}
        {done && <p className="gv-toast">✅ Simulação concluída. Abra uma liga e veja os campeões.</p>}
        <p className="gv-dim">As ligas são simuladas ao mesmo tempo ({simThreads()} por vez neste aparelho). Para ir ainda mais rápido, desmarque as ligas que não quer simular.</p>
      </section>
      <section className="gv-card">
        <div className="gv-inline"><h3 className="gv-h">Ligas</h3><button className="gv-link" onClick={() => setPick(new Set(u.worlds.map((w) => w.id)))}>Todas</button><button className="gv-link" onClick={() => setPick(new Set())}>Nenhuma</button></div>
        <ul className="gv-checks">{u.worlds.map((w) => <li key={w.id}><label><input type="checkbox" checked={pick.has(w.id)} disabled={!!prog} onChange={() => toggle(w.id)} /> {w.flag} {w.league} <small>{w.season}</small></label></li>)}</ul>
      </section>
    </>
  );
}

export function Champions({ g, year, onYear: setYear }: { g: GameState; year: number | null; onYear: (y: number | null) => void }) {
  const list = [...g.history].reverse();
  if (!list.length) return <div className="gv-empty">Simule alguns anos para ver os campeões.</div>;
  const h = list.find((x) => x.season === year);
  const name = (id: string) => nm(g, id);
  if (year !== null && !h && year !== g.season) return (
    <>
      <button className="gv-link" onClick={() => setYear(null)}>‹ Todos os anos</button>
      <div className="gv-empty">Esta liga ainda não tem a temporada {year}{year > g.season ? ' (não foi simulada até esse ano)' : ''}.</div>
    </>
  );
  if (h) {
    const cups = championsByYear(g).find((y) => y.season === h.season)?.rows.slice(h.divisions.length) ?? [];
    return (
      <>
        <button className="gv-link" onClick={() => setYear(null)}>‹ Todos os anos</button>
        <section className="gv-card"><h3 className="gv-h">🏆 Temporada {h.season}</h3>
          <ul className="gv-rows">
            {h.divisions.map((d, i) => <li key={d.id}><small>{g.divisions[i]?.name ?? d.id}</small><b>{name(d.championId)}</b></li>)}
            {cups.map((r) => <li key={r.label}><small>{r.label}</small><b>{name(r.clubId)}</b></li>)}
          </ul>
          {h.divisions.map((d) => (d.promoted.length || d.relegated.length) ? <p key={d.id} className="gv-dim">{g.divisions.find((x) => x.id === d.id)?.name ?? d.id}: {d.promoted.length ? `⬆️ ${d.promoted.map(name).join(', ')}` : ''} {d.relegated.length ? `⬇️ ${d.relegated.map(name).join(', ')}` : ''}</p> : null)}
        </section>
        {h.estadualChampions && h.estadualChampions.length > 0 && <details className="gv-card"><summary className="gv-h">Campeões estaduais</summary>
          <ul className="gv-rows">{h.estadualChampions.map((c) => <li key={c.uf}><small>{c.name}</small><b>{c.divisions.map((d) => `${d.name}: ${d.championId ? name(d.championId) : '—'}`).join(' · ')}</b></li>)}</ul></details>}
        {(h.tables ?? []).map((t, i) => (
          <details key={t.id} className="gv-card" open={i === 0}><summary className="gv-h">Classificação — {g.divisions.find((x) => x.id === t.id)?.name ?? t.id}</summary>
            <div className="god-scroll"><table className="tb god-tb"><thead><tr><th>#</th><th>Clube</th><th>Pts</th><th>J</th><th>SG</th></tr></thead>
              <tbody>{t.rows.map((r, k) => <tr key={r[0]}><td>{k + 1}</td><td className="l">{name(r[0])}</td><td><b>{r[1]}</b></td><td>{r[2]}</td><td>{r[3]}</td></tr>)}</tbody></table></div></details>
        ))}
        {(h.topScorers ?? []).map((t) => <details key={t.divisionId} className="gv-card"><summary className="gv-h">Artilheiros — {g.divisions.find((x) => x.id === t.divisionId)?.name ?? t.divisionId}</summary>
          <ul className="gv-rows">{t.rows.map((r, k) => <li key={k}><b>{r[0]}</b><small>{name(r[1])}</small><span>{r[2]} gols</span></li>)}</ul></details>)}
      </>
    );
  }
  return (
    <>
      <p className="gv-dim">Toque num ano para ver campeões, classificações, estaduais e artilheiros.</p>
      <div className="gv-yeargrid">{list.map((y) => <button key={y.season} onClick={() => setYear(y.season)}>{y.season}</button>)}</div>
      <details className="gv-card"><summary className="gv-h">Ver maiores campeões</summary>
        <ul className="gv-rows">{titleRanking(g).map((r) => <li key={r.clubId}><b>{name(r.clubId)}</b><span>{r.titles}× 🏆</span></li>)}</ul></details>
    </>
  );
}
