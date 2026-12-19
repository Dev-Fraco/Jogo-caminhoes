import { useEffect, useState } from 'react';
import { audio } from '../audio/audio';
import { MAX_SQUAD } from '../engine/transfers';
import { ensureYouth, promoteProspect, stars, youthOf, youthWage, type Prospect } from '../engine/youth';
import { academyPercent, MAX_ACADEMY_LEVEL, youthCapacity } from '../engine/academy';
import { AcademyScreen } from './AcademyScreen';
import { YouthComps } from './YouthComps';
import { YouthMarket } from './YouthMarket';
import { releaseWithContract } from '../engine/ycontract';
import { ATTRIBUTES, awaitingDecision, canPromoteAge, categoriesOf, categoryDef, CATEGORIES, DECISION_AGE, MIN_PRO_AGE, splitByCategory, type CategoryId } from '../engine/categories';
import { ATTR_KIND, attrsOf, categoryCoach, dedicationLabel, dedicationOf, isStar, SPECIALTIES, specialtyLabel } from '../engine/training';
import { starsOf } from '../engine/coaches';
import { CoachesScreen } from './CoachesScreen';
import type { GameState, Position } from '../engine/types';
import { formatBudget } from '../newgame/format';
import { ovrClass, ScreenTitle, SubTabs } from './FmParts';
import { Face } from './Face';
import { SPOT_LABEL } from '../engine/types';
import { spotOf } from '../engine/squad';

const POS_ICON: Record<Position, string> = { GK: '🧤', DEF: '🛡️', MID: '🏟️', ATT: '⚽' };

const star = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);

/** Categorias de base: Sub-13, Sub-15, Sub-17 e Sub-21 (faixas de idade sobre a mesma lista de jovens); promova a partir dos 16 anos. */
export function YouthScreen({ game, onChange }: { game: GameState; onChange: (g: GameState) => void }) {
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [cat, setCatRaw] = useState<CategoryId>('sub13');
  const [shown, setShown] = useState(50); // a lista mostra 50 por vez
  const setCat = (c: CategoryId) => { setCatRaw(c); setShown(50); };
  const [open, setOpen] = useState<string | null>(null);
  type SortKey = 'ovr' | 'pot' | 'stars' | 'age' | 'pos';
  const [sortBy, setSortBy] = useState<SortKey>('ovr'); // filtro: ordem da lista (começa pelos de maior overall)
  const [posF, setPosF] = useState<Position | 'ALL'>('ALL');
  const [minStars, setMinStars] = useState(1);
  const [onlyPro, setOnlyPro] = useState(false);
  const [q, setQ] = useState('');
  const [view, setView] = useState<'jovens' | 'treinadores' | 'academia' | 'competicoes' | 'mercado'>('jovens');
  useEffect(() => { if (!game.youth && !game.unemployed) onChange(ensureYouth(game)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const y = youthOf(game);
  const squad = game.teams[game.userClubId].players.length;
  const POS_ORDER: Position[] = ['GK', 'DEF', 'MID', 'ATT'];
  const byCat = splitByCategory(y.prospects);
  const SORTERS: Record<SortKey, (a: Prospect, b: Prospect) => number> = {
    ovr: (a, b) => b.player.strength - a.player.strength || b.potential - a.potential,
    pot: (a, b) => b.potential - a.potential || b.player.strength - a.player.strength,
    stars: (a, b) => stars(b.potential) - stars(a.potential) || b.player.strength - a.player.strength,
    age: (a, b) => b.player.age - a.player.age || b.player.strength - a.player.strength,
    pos: (a, b) => POS_ORDER.indexOf(a.player.pos) - POS_ORDER.indexOf(b.player.pos) || b.player.strength - a.player.strength,
  };
  const passes = (p: Prospect) => (posF === 'ALL' || p.player.pos === posF) && stars(p.potential) >= minStars && (!onlyPro || canPromoteAge(p.player.age)) && (!q.trim() || p.player.name.toLowerCase().includes(q.trim().toLowerCase()));
  const sortList = (l: Prospect[]) => l.filter(passes).sort(SORTERS[sortBy]);
  const list = sortList(byCat[cat]);
  // promoção rápida: os melhores de 16+ que já têm nível para brigar por vaga no profissional (overall perto do 15º do elenco)
  const pros = [...game.teams[game.userClubId].players].map((x) => x.strength).sort((a, b) => b - a);
  const bar = (pros[Math.min(14, pros.length - 1)] ?? 0) - 4;
  const ready = y.prospects.filter((p) => canPromoteAge(p.player.age) && !p.loanedTo && !p.loanFrom && p.player.strength >= bar).sort(SORTERS.ovr).slice(0, 4);
  const decide = [...awaitingDecision(y.prospects)].sort(SORTERS[sortBy]); // quem aguarda decisão nunca fica escondido pelos filtros

  const promote = (id: string) => {
    const r = promoteProspect(game, id);
    if (!r.ok) { setMsg({ text: r.error, ok: false }); audio.sfx('error'); return; }
    onChange(r.state); audio.sfx('cash'); setMsg({ text: 'Jovem promovido ao elenco principal!', ok: true });
  };
  return (
    <>
      <ScreenTitle icon="🌱" title="Categorias de base" />
      <div className="ym-tabs wrap"><SubTabs items={[{ icon: '👦', label: 'Jovens', on: view === 'jovens', onClick: () => setView('jovens') }, { icon: '🧑‍🏫', label: 'Treinadores', on: view === 'treinadores', onClick: () => setView('treinadores') }, { icon: '🏫', label: 'Academia', on: view === 'academia', onClick: () => setView('academia') }, { icon: '🏆', label: 'Competições', on: view === 'competicoes', onClick: () => setView('competicoes') }, { icon: '🔁', label: 'Mercado', on: view === 'mercado', onClick: () => setView('mercado') }]} /></div>
      {view === 'treinadores' ? <CoachesScreen game={game} onChange={onChange} /> : view === 'academia' ? <AcademyScreen game={game} onChange={onChange} /> : view === 'competicoes' ? <YouthComps game={game} /> : view === 'mercado' ? <YouthMarket game={game} onChange={onChange} /> : <>
      <section className="card mk-card yt-hero2">
        <img className="yt-art" src="assets/ui/academy.jpg" alt="" />
        <div className="yt-hero2-r">
          <div className="yt-lv"><b>Academia</b><span>Nível {y.level} / {MAX_ACADEMY_LEVEL}</span></div>
          <div className="cp-bar" role="progressbar" aria-valuenow={academyPercent(y)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${academyPercent(y)}%` }} /></div>
          <p>Academia de {MAX_ACADEMY_LEVEL} níveis: safras maiores, treino mais rápido e treinadores melhores. Toda temporada chega uma safra de jovens de 12 anos. Promoção ao profissional só a partir dos 16; aos 21 o clube decide.</p>
        </div>
        <button className="primary mk-big" onClick={() => setView('academia')}>🏫 Gerenciar academia e instalações</button>
        <div className="yt-info"><span>🏦 Caixa: <b>{formatBudget(game.budgets[game.userClubId])}</b></span><span>👥 Elenco principal: <b>{squad}/{MAX_SQUAD}</b></span></div>
        {msg && <p className={`shop-msg ${msg.ok ? 'ok' : 'bad'}`} role="status">{msg.text}</p>}
      </section>

      <section className="mk-sec">
        <h3><span className="yt-bar2" aria-hidden="true" />Jovens na base ({y.prospects.length}/{youthCapacity(y)})</h3>
        <SubTabs items={CATEGORIES.map((c) => ({ label: `${c.label} (${byCat[c.id].length})`, on: cat === c.id, onClick: () => setCat(c.id) }))} />
        <div className="yt-filter" role="group" aria-label="Filtros da base">
          <label>Ordenar por <select value={sortBy} onChange={(e) => { setSortBy(e.target.value as SortKey); setShown(50); }}>
            <option value="ovr">Maior overall</option><option value="pot">Maior potencial</option><option value="stars">Mais estrelas</option><option value="age">Mais velhos</option><option value="pos">Posição</option>
          </select></label>
          <label>Posição <select value={posF} onChange={(e) => { setPosF(e.target.value as Position | 'ALL'); setShown(50); }}>
            <option value="ALL">Todas</option><option value="GK">Goleiros</option><option value="DEF">Defensores</option><option value="MID">Meias</option><option value="ATT">Atacantes</option>
          </select></label>
          <label>Estrelas <select value={minStars} onChange={(e) => { setMinStars(Number(e.target.value)); setShown(50); }}>
            <option value={1}>Todas</option><option value={2}>2★ ou mais</option><option value={3}>3★ ou mais</option><option value={4}>4★ ou mais</option><option value={5}>Só 5★</option>
          </select></label>
          <label className="yt-chk"><input type="checkbox" checked={onlyPro} onChange={(e) => { setOnlyPro(e.target.checked); setShown(50); }} /> Só quem já pode subir ({MIN_PRO_AGE}+ anos)</label>
          <input type="search" className="yt-search" placeholder="Buscar pelo nome" value={q} onChange={(e) => { setQ(e.target.value); setShown(50); }} />
        </div>
        {ready.length > 0 && (
          <div className="yt-ready" role="group" aria-label="Prontos para subir">
            <h4>⭐ Prontos para subir ao profissional</h4>
            {ready.map((p) => <div key={p.player.id} className="yt-ready-row"><span>{POS_ICON[p.player.pos]} <b>{p.player.name}</b> · {p.player.age} anos · {p.player.strength}/{p.potential} {star(stars(p.potential))}</span><button className="primary" onClick={() => promote(p.player.id)}>Subir</button></div>)}
          </div>
        )}
        <p className="hint yt-rule">{categoryDef(cat).label}: jogadores de {categoryDef(cat).minAge} a {categoryDef(cat).maxAge} anos · {byCat[cat].length} na categoria{cat === 'sub21' ? ' (inclui os de 16 e 17 anos, que também são Sub-17)' : cat === 'sub17' ? ' (os de 16 e 17 anos também podem jogar o Sub-21)' : ''}.</p>
        {(() => { const c = y.coaches?.[cat]; return <p className="hint yt-rule">🧑‍🏫 Treinador do {categoryDef(cat).label}: {c ? <><b>{c.name}</b> <span className="stars">{starsOf(c.rating)}★</span></> : <b>vaga aberta</b>} — quem decide o treino é ele; veja a aba Treinadores.</p>; })()}
        {list.length === 0 && byCat[cat].length > 0 && <p className="hint">Nenhum jovem com esses filtros. Mude os filtros acima.</p>}
        {byCat[cat].length === 0 && <p className="hint">Nenhum jovem no {categoryDef(cat).label} agora. {cat === 'sub13' ? 'A próxima safra chega no início da temporada.' : 'Os jovens sobem de categoria conforme a idade, a cada temporada.'}</p>}
        <ul className="yt-grid">
          {list.slice(0, shown).map((p) => <YouthCard key={p.player.id} game={game} y={y} p={p} open={open === p.player.id} onOpen={() => setOpen(open === p.player.id ? null : p.player.id)} onPromote={() => promote(p.player.id)} onRelease={() => { const r = releaseWithContract(game, p.player.id); if (!r.ok) { setMsg({ text: r.error, ok: false }); audio.sfx('error'); return; } onChange(r.state); }} onLoan={() => setView('mercado')} />)}
        </ul>
        {list.length > 0 && <small className="hint">{list.length} jovem(ns) na lista</small>}
        {list.length > shown && <button className="btn" onClick={() => setShown(shown + 50)}>Mostrar mais ({list.length - shown} restantes)</button>}
      </section>

      {decide.length > 0 && (
        <section className="mk-sec">
          <h3><span className="yt-bar2" aria-hidden="true" />Decisão do clube — {DECISION_AGE} anos ou mais ({decide.length})</h3>
          <p className="hint yt-rule">Esses jovens completaram {DECISION_AGE} anos e deixaram as categorias. Escolha: profissional, empréstimo ou dispensa.</p>
          <ul className="yt-grid">
            {decide.map((p) => <YouthCard key={p.player.id} game={game} y={y} p={p} decision open={open === p.player.id} onOpen={() => setOpen(open === p.player.id ? null : p.player.id)} onPromote={() => promote(p.player.id)} onRelease={() => { const r = releaseWithContract(game, p.player.id); if (!r.ok) { setMsg({ text: r.error, ok: false }); audio.sfx('error'); return; } onChange(r.state); }} onLoan={() => setView('mercado')} />)}
          </ul>
        </section>
      )}
    </>}
    </>
  );
}

function YouthCard({ game, y, p, open, decision, onOpen, onPromote, onRelease, onLoan }: { game: GameState; y: ReturnType<typeof youthOf>; p: Prospect; open: boolean; decision?: boolean; onOpen: () => void; onPromote: () => void; onRelease: () => void; onLoan: () => void }) {
  const age = p.player.age;
  const cats = categoriesOf(age).map((c) => categoryDef(c).label).join(' · ');
  return (
    <li className="mk-card yt-card">
      <button type="button" className="yt-face yt-open" onClick={onOpen} aria-expanded={open} aria-label={`Detalhes de ${p.player.name}`}><Face id={p.player.id} age={Math.min(age, 20)} size={64} /><em className={`yt-ovr ${ovrClass(p.player.strength)}`}>{p.player.strength}</em></button>
      <b className="yt-n">{p.player.name}</b>
      <small>{POS_ICON[p.player.pos]} {SPOT_LABEL[spotOf(p.player)]} · {age} anos</small>
      <small className="yt-cats">{decision ? 'Aguardando decisão' : cats}</small>
      <small className="yt-pot" title={`Potencial ${p.potential}`}>Potencial <span className="stars">{star(stars(p.potential))}</span> ({p.potential})</small>
      {isStar(p) && <small className="yt-star">⭐ Estrela</small>}
      <span className="yt-bar yt-train" role="progressbar" aria-label="Barra de treino" aria-valuenow={Math.round(p.train ?? 0)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.min(100, p.train ?? 0)}%` }} /></span>
      <small className="yt-trl">{p.player.strength >= p.potential ? 'No potencial máximo' : `Treino ${Math.floor(p.train ?? 0)}% → +1`}</small>
      {open && (
        <div className="yt-det">
          <small>{p.focus ? `Foco definido pelo treinador: ${SPECIALTIES.find((sp) => sp.id === p.focus)!.label}. ${SPECIALTIES.find((sp) => sp.id === p.focus)!.hint}` : 'Sem treinador na categoria: treino equilibrado e mais lento.'}</small>
          <ul>{attrsOf(p).map((v, i) => <li key={i} className={p.focus && ATTR_KIND[p.player.pos][i] === p.focus ? 'on' : ''}><span>{ATTRIBUTES[p.player.pos][i]}</span><b>{v}</b></li>)}</ul>
          <small>Dedicação: <b>{dedicationLabel(dedicationOf(p.player.id))}</b> · Treinador: {categoryCoach(y, age)?.name ?? '—'} · Foco: {specialtyLabel(p.focus)}</small>
          <small>Contrato: {p.player.contract ? `${Math.round(p.player.contract.wage / 1000)} mil/ano até ${p.player.contract.until}` : '—'} · humor {Math.round(p.sat ?? 70)}/100{p.loanedTo ? ` · emprestado ao ${game.clubs[p.loanedTo.club]?.name ?? p.loanedTo.club}` : p.loanFrom ? ' · por empréstimo' : ''}</small>
          <small>Na base desde {p.joined ?? '—'}{p.origin === 'anterior' ? ' (já estava antes das categorias)' : ''}.</small>
          {(p.history ?? []).slice(-4).map((h, i) => <small key={i}>{h.season}: {h.text}</small>)}
        </div>
      )}
      <button className="primary yt-pro" disabled={!canPromoteAge(age)} onClick={onPromote}>{canPromoteAge(age) ? <>⏫ Promover<small>{formatBudget(youthWage(game, p))}/ano</small></> : <>🔒 Aos {MIN_PRO_AGE} anos</>}</button>
      {decision && <button className="btn yt-del" onClick={onLoan}>🤝 Emprestar (aba Mercado)</button>}
      <button className="btn yt-del" onClick={onRelease}>🗑️ Dispensar</button>
    </li>
  );
}
