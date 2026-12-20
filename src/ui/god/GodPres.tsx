import { useMemo, useState } from 'react';
import { ATTRS, DEPTS, GOVS, TRAITS, approvalOf, dominant, forceElection, intelOf, replacePresident, setGovernance, setPresident, type AttrKey, type Goal, type Gov, type TraitKey } from '../../engine/godpres';
import { OWNER_TYPES, acquireClub, ownerExit, punishClub, sellStake, type OwnerType } from '../../engine/godworld';
import { formatBudget } from '../../newgame/format';
import type { Universe } from '../../engine/godstore';
import type { GameState } from '../../engine/types';

/* Telas da IA dos presidentes, dos donos e das punições do Conselho (Modo Deus). */

const money = (v: number) => formatBudget(v);
const Bar = ({ label, v, sub }: { label: string; v: number; sub?: string }) => (
  <div className="gv-mrow"><span>{label}{sub && <small> · {sub}</small>}</span><i><b style={{ width: `${Math.max(2, Math.min(100, v))}%`, background: v >= 70 ? 'var(--gv-good, #22c55e)' : v >= 40 ? 'var(--gv-gold, #f5c542)' : 'var(--gv-bad, #ef4444)' }} /></i><em>{v}</em></div>
);
const GOAL_TPL: [string, string, Goal['area']][] = [['titulo', 'Conquistar o campeonato nacional', 'esportivo'], ['acesso', 'Conquistar o acesso', 'esportivo'], ['permanecer', 'Evitar o rebaixamento', 'esportivo'], ['vaga', 'Classificar para o continental', 'esportivo'], ['elenco', 'Melhorar o nível do elenco', 'esportivo'], ['divida', 'Reduzir a dívida', 'financeiro'], ['reservas', 'Aumentar as reservas financeiras', 'financeiro'], ['estadio', 'Ampliar o estádio', 'estrutural'], ['base', 'Expandir as categorias de base', 'estrutural'], ['torcida', 'Aumentar a torcida', 'comercial']];

/** Ficha completa do presidente do clube, com tudo que o Modo Deus pode mudar. */
export function PresidentSheet({ g, club, onChange }: { g: GameState; club: string; onChange: (g: GameState, note: string) => void }) {
  const p = g.godPres?.[club], gv = g.godGov?.[club];
  const [edit, setEdit] = useState<'' | 'traits' | 'attrs' | 'gestao' | 'trocar'>('');
  const [nm, setNm] = useState('');
  const [arch, setArch] = useState<TraitKey | ''>('');
  const [q, setQ] = useState(60);
  if (!p || !gv) return <section className="gv-card"><p className="gv-dim">Este clube ainda não tem presidente (clube só de estadual). Ele ganha um quando entrar na pirâmide ou receber dinheiro.</p></section>;
  const ap = approvalOf(p.approval);
  const decisions = (g.godDecisions ?? []).filter((d) => d[1] === club).slice(-40).reverse();
  const upd = (f: Parameters<typeof setPresident>[2], note: string) => onChange(setPresident(g, club, f), note);
  return (
    <>
      <section className="gv-card">
        <div className="gv-inline"><h3 className="gv-h">🎩 {p.name}</h3><button className={`gv-chip-btn${p.followed ? ' on' : ''}`} onClick={() => upd((x) => ({ ...x, followed: !x.followed }), p.followed ? 'Você deixou de acompanhar o presidente.' : 'Presidente marcado para acompanhar.')}>{p.followed ? '★ Acompanhando' : '☆ Acompanhar'}</button></div>
        <p className="gv-dim">{p.age} anos · {p.nat} · presidente desde {p.since} ({p.origin}) · {GOVS[gv.gov]}{gv.nextElection ? ` · próxima eleição: ${gv.nextElection}` : ''}</p>
        <div className="gv-tiles"><div><span>Inteligência</span><b>{intelOf(p)}</b></div><div><span>Aprovação</span><b>{ap}%</b></div><div><span>Autonomia</span><b>{p.autonomy}</b></div></div>
        <p className="gv-dim">Perfil: {dominant(p, 4).map(([k, v]) => `${TRAITS[k][0]} ${v}%`).join(' · ')}</p>
        {p.promises.length > 0 && <p className="gv-dim">Promessas de campanha: {p.promises.join(' · ')}</p>}
      </section>
      <section className="gv-card"><h3 className="gv-h">🧭 Política desta temporada</h3>
        <ul className="gv-rows">
          <li><b>Verba de contratações</b><span>x{p.policy.spend.toFixed(2)}</span></li>
          <li><b>Aposta em jovens</b><span>{Math.round(p.policy.youth * 100)}</span></li>
          <li><b>Obras e estrutura</b><span>{Math.round(p.policy.infra * 100)}</span></li>
          <li><b>Dívida paga por ano</b><span>{Math.round(p.policy.debtPay * 100)}% do caixa</span></li>
          <li><b>Disposição para vender</b><span>{Math.round(p.policy.sell * 100)}</span></li>
          <li><b>Centro de treinamento</b><span>nível {gv.ct}</span></li>
        </ul></section>
      <section className="gv-card"><h3 className="gv-h">🎯 Objetivos</h3>
        {p.goals.length ? <ul className="gv-rows">{p.goals.map((x, i) => <li key={i}><b>{x.label}</b><small>{x.area} · prioridade {Math.round(x.prio)} · até {x.until} · dificuldade {x.diff}</small><span className={x.state === 'falhou' ? 'neg' : x.state === 'cumprido' ? 'pos' : ''}>{x.state}</span></li>)}</ul> : <p className="gv-dim">Os objetivos aparecem na primeira virada de temporada.</p>}
      </section>
      <section className="gv-card"><h3 className="gv-h">📊 Aprovação</h3>
        <Bar label="Torcida" v={p.approval.torcida} /><Bar label="Conselho" v={p.approval.conselho} /><Bar label="Saúde financeira" v={p.approval.saude} /><Bar label="Eficiência" v={p.approval.efic} />
        <Bar label="Promessas cumpridas" v={p.approval.promessas} /><Bar label="Estabilidade" v={p.approval.estab} /><Bar label="Desempenho esportivo" v={p.approval.desemp} />
      </section>
      <section className="gv-card"><h3 className="gv-h">🧠 Personalidade (combinada)</h3>{(Object.keys(TRAITS) as TraitKey[]).map((k) => <Bar key={k} label={TRAITS[k][0]} sub={TRAITS[k][1]} v={p.traits[k]} />)}</section>
      <section className="gv-card"><h3 className="gv-h">🎓 Inteligência administrativa</h3>{(Object.keys(ATTRS) as AttrKey[]).map((k) => <Bar key={k} label={ATTRS[k]} v={p.attrs[k]} />)}<p className="gv-dim">Aprendeu {p.learned} ponto(s) com a experiência (o limite é 12: presidente ruim não vira gênio).</p></section>
      <section className="gv-card"><h3 className="gv-h">🏢 Diretoria</h3><ul className="gv-rows">{(Object.keys(DEPTS) as (keyof typeof DEPTS)[]).map((d) => <li key={d}><b>{DEPTS[d]}: {p.depts[d].name}</b><small>desde {p.depts[d].since}</small><span>{p.depts[d].comp}</span></li>)}</ul></section>
      <section className="gv-card"><h3 className="gv-h">🧑‍💼 Relação com o treinador</h3>
        {p.coach.name ? <><p className="gv-dim">{p.coach.name}, desde {p.coach.since}</p><Bar label="Confiança do presidente" v={p.coach.conf} /><Bar label="Satisfação do treinador" v={p.coach.sat} /></> : <p className="gv-dim">Sem treinador registrado ainda.</p>}</section>
      <section className="gv-card"><h3 className="gv-h">🧾 Histórico e memória</h3>
        <ul className="gv-rows">
          <li><b>Títulos</b><span>{p.rec.titles}</span></li><li><b>Contratações</b><span>{p.rec.buys} ({money(p.rec.spent)})</span></li><li><b>Vendas</b><span>{money(p.rec.sales)}</span></li><li><b>Investido em estrutura</b><span>{money(p.rec.invested)}</span></li>
          <li><b>Contratações certas / erradas</b><span>{p.mem.goodBuys} / {p.mem.badBuys}</span></li><li><b>Crises vividas</b><span>{p.mem.crises}</span></li><li><b>Treinadores demitidos</b><span>{p.mem.coachFired}</span></li><li><b>Promessas cumpridas / quebradas</b><span>{p.mem.kept} / {p.mem.broken}</span></li>
        </ul>
        {p.mem.ev.length > 0 && <ul className="gv-rows">{[...p.mem.ev].reverse().map((e, i) => <li key={i}><small>{e[0]}</small><b>{e[1]}</b></li>)}</ul>}
        <p className="gv-dim">Memória do clube: {gv.memory.titles} títulos, {gv.memory.crises} crises, {gv.memory.badEras} gestões ruins — o próximo presidente herda isso.</p>
        {gv.past.length > 0 && <><h4 className="gv-sub">Presidentes anteriores</h4><ul className="gv-rows">{[...gv.past].reverse().map((x, i) => <li key={i}><b>{x[0]}</b><small>{x[1]}–{x[2]} · {x[4]}</small><span>{x[3]} títulos</span></li>)}</ul></>}
      </section>
      <section className="gv-card"><h3 className="gv-h">🗂️ Decisões do presidente</h3><Decisions rows={decisions} /></section>
      <section className="gv-card"><h3 className="gv-h">👑 Poderes do Modo Deus</h3>
        <nav className="gv-chips gv-wrap">
          <button className={edit === 'traits' ? 'on' : ''} onClick={() => setEdit(edit === 'traits' ? '' : 'traits')}>Personalidade</button>
          <button className={edit === 'attrs' ? 'on' : ''} onClick={() => setEdit(edit === 'attrs' ? '' : 'attrs')}>Inteligência</button>
          <button className={edit === 'gestao' ? 'on' : ''} onClick={() => setEdit(edit === 'gestao' ? '' : 'gestao')}>Gestão e objetivos</button>
          <button className={edit === 'trocar' ? 'on' : ''} onClick={() => setEdit(edit === 'trocar' ? '' : 'trocar')}>Trocar presidente</button>
        </nav>
        {edit === 'traits' && (Object.keys(TRAITS) as TraitKey[]).map((k) => <label key={k} className="gv-field"><span>{TRAITS[k][0]}: {p.traits[k]}</span><input type="range" min={0} max={100} value={p.traits[k]} onChange={(e) => upd((x) => ({ ...x, traits: { ...x.traits, [k]: Number(e.target.value) } }), 'Personalidade alterada.')} /></label>)}
        {edit === 'attrs' && (Object.keys(ATTRS) as AttrKey[]).map((k) => <label key={k} className="gv-field"><span>{ATTRS[k]}: {p.attrs[k]}</span><input type="range" min={0} max={100} value={p.attrs[k]} onChange={(e) => upd((x) => ({ ...x, attrs: { ...x.attrs, [k]: Number(e.target.value) } }), 'Inteligência alterada.')} /></label>)}
        {edit === 'gestao' && <>
          <label className="gv-field"><span>Autonomia: {p.autonomy}</span><input type="range" min={0} max={100} value={p.autonomy} onChange={(e) => upd((x) => ({ ...x, autonomy: Number(e.target.value) }), 'Autonomia alterada.')} /></label>
          <label className="gv-field"><span>Aprovação: {ap}%</span><input type="range" min={0} max={100} value={ap} onChange={(e) => { const v = Number(e.target.value); upd((x) => ({ ...x, approval: { torcida: v, conselho: v, saude: v, efic: v, promessas: v, estab: v, desemp: v } }), 'Aprovação alterada.'); }} /></label>
          <label className="gv-field"><span>Governança</span><select value={gv.gov} onChange={(e) => onChange(setGovernance(g, club, e.target.value as Gov), 'Governança alterada.')}>{(Object.keys(GOVS) as Gov[]).map((k) => <option key={k} value={k}>{GOVS[k]}</option>)}</select></label>
          <h4 className="gv-sub">Objetivos (toque para tirar)</h4>
          <div className="gv-money">{p.goals.map((x, i) => <button key={i} onClick={() => upd((y) => ({ ...y, goals: y.goals.filter((_, k) => k !== i) }), 'Objetivo removido.')}>✕ {x.label}</button>)}</div>
          <h4 className="gv-sub">Dar um objetivo</h4>
          <div className="gv-money">{GOAL_TPL.filter((t) => !p.goals.some((x) => x.k === t[0] && x.state === 'ativo')).map(([k, label, area]) => <button key={k} onClick={() => upd((y) => ({ ...y, goals: [...y.goals, { k, label, area, prio: 90, until: g.season + 1, diff: 60, prog: k === 'divida' ? g.godDebt?.[club] ?? 0 : 0, state: 'ativo' as const }].slice(-6) }), `Objetivo: ${label}.`)}>+ {label}</button>)}</div>
          {gv.gov === 'associativo' || gv.gov === 'conselho' ? <button className="gv-cta" onClick={() => onChange(forceElection(g, club), 'Eleição marcada: acontece na próxima virada de temporada.')}>🗳️ Forçar eleição</button> : <p className="gv-dim">Clube-empresa ou com dono: não há eleição; troque o presidente abaixo.</p>}
        </>}
        {edit === 'trocar' && <>
          <label className="gv-field"><span>Nome do novo presidente (opcional)</span><input value={nm} maxLength={40} onChange={(e) => setNm(e.target.value)} placeholder="Gerado automaticamente" /></label>
          <label className="gv-field"><span>Perfil principal</span><select value={arch} onChange={(e) => setArch(e.target.value as TraitKey | '')}><option value="">Sorteado</option>{(Object.keys(TRAITS) as TraitKey[]).map((k) => <option key={k} value={k}>{TRAITS[k][0]}</option>)}</select></label>
          <label className="gv-field"><span>Capacidade administrativa: {q}</span><input type="range" min={10} max={95} value={q} onChange={(e) => setQ(Number(e.target.value))} /></label>
          <div className="gv-money">
            <button onClick={() => { onChange(replacePresident(g, club, 'nomeado pelo Modo Deus', arch ? { [arch]: 90 } : undefined, q, nm), 'Novo presidente nomeado.'); setNm(''); }}>✨ Criar e nomear</button>
            <button onClick={() => onChange(replacePresident(g, club, 'demitido pelo Modo Deus', undefined, undefined), 'Presidente demitido; um substituto assumiu.')}>🚪 Demitir</button>
          </div>
        </>}
      </section>
    </>
  );
}

export function Decisions({ rows }: { rows: import('../../engine/godpres').Decision[] }) {
  if (!rows.length) return <p className="gv-dim">Nenhuma decisão registrada ainda (as decisões acontecem na virada de cada temporada).</p>;
  return <ul className="gv-rows">{rows.map((d, i) => (
    <li key={i}><details><summary><small>{d[0]} · {d[3]}</small> <b>{d[4]}</b></summary>
      <p className="gv-dim">Presidente: {d[2]}<br />Motivo: {d[5] || '—'}<br />Situação antes: {d[6] || '—'}<br />Consequência: {d[7] || '—'}<br />Resultado depois: {d[8] || 'ainda em andamento'}</p></details></li>))}</ul>;
}

/** Dono/investidor do clube e punições do Conselho Mundial. */
export function OwnerPanel({ g, club, onChange }: { g: GameState; club: string; onChange: (g: GameState, note: string) => void }) {
  const o = g.godOwners?.[club];
  const [type, setType] = useState<OwnerType>('bilionario');
  const [name, setName] = useState('');
  const [fortune, setFortune] = useState('5000');
  const [why, setWhy] = useState('');
  const [fine, setFine] = useState('10');
  const net = o ? Object.entries(g.godOwners ?? {}).filter(([id, x]) => x.net === o.net && id !== club).map(([id]) => g.clubs[id]?.name ?? id) : [];
  const hasTeam = !!g.teams[club];
  const punish = (k: 'multa' | 'ban' | 'rebaixa', v: number) => { const r = punishClub(g, club, k, v, why.trim() || 'decisão do Conselho Mundial'); onChange(r.g, r.note); };
  return (
    <>
      <section className="gv-card"><h3 className="gv-h">🤵 Dono e investidores</h3>
        {o ? <>
          <ul className="gv-rows">
            <li><b>{o.name}</b><small>{OWNER_TYPES[o.type][0]} — {OWNER_TYPES[o.type][1]}</small><span>{o.stake}%</span></li>
            <li><b>Dono desde</b><span>{o.since}</span></li><li><b>Já colocou no clube</b><span className="pos">{money(o.injected)}</span></li><li><b>Já retirou</b><span className="neg">{money(o.taken)}</span></li><li><b>Fortuna</b><span>{money(o.fortune)}</span></li>
          </ul>
          {net.length > 0 && <p className="gv-dim">Rede de clubes do mesmo dono: {net.join(', ')}</p>}
          <div className="gv-money"><button onClick={() => onChange(sellStake(g, club, 20), 'O dono vendeu 20% da participação.')}>Vender 20%</button><button onClick={() => onChange(ownerExit(g, club, 'saída forçada pelo Modo Deus'), 'O dono saiu do clube.')}>🚪 Tirar o dono</button></div>
        </> : <p className="gv-dim">Sem dono: o clube é administrado pelo presidente{g.godGov?.[club]?.gov === 'associativo' ? ' eleito pelos sócios' : ''}.</p>}
        {hasTeam && <>
          <h4 className="gv-sub">{o ? 'Vender o clube a outro investidor' : 'Colocar um investidor'}</h4>
          <label className="gv-field"><span>Tipo</span><select value={type} onChange={(e) => setType(e.target.value as OwnerType)}>{(Object.keys(OWNER_TYPES) as OwnerType[]).map((k) => <option key={k} value={k}>{OWNER_TYPES[k][0]} — {OWNER_TYPES[k][1]}</option>)}</select></label>
          <label className="gv-field"><span>Nome (opcional)</span><input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
          <label className="gv-field"><span>Fortuna (R$ milhões)</span><input inputMode="numeric" value={fortune} onChange={(e) => setFortune(e.target.value.replace(/\D/g, ''))} /></label>
          <button className="gv-cta" onClick={() => { const base = o ? ownerExit(g, club, 'vendeu o clube') : g; onChange(acquireClub(base, club, type, { name, fortune: Math.max(10, Number(fortune) || 10) * 1e6 }), 'Investidor entrou no clube.'); setName(''); }}>🤝 Fechar a compra</button>
        </>}
      </section>
      <section className="gv-card"><h3 className="gv-h">⚖️ Punir o clube (Conselho Mundial)</h3>
        <label className="gv-field"><span>Motivo</span><input value={why} maxLength={80} onChange={(e) => setWhy(e.target.value)} placeholder="Ex.: manipulação de resultados" /></label>
        <label className="gv-field"><span>Multa (R$ milhões)</span><input inputMode="numeric" value={fine} onChange={(e) => setFine(e.target.value.replace(/\D/g, ''))} /></label>
        <div className="gv-money"><button onClick={() => punish('multa', (Number(fine) || 0) * 1e6)}>💸 Multar</button><button onClick={() => punish('ban', 1)}>⛔ Transferban 1 ano</button><button onClick={() => punish('ban', 3)}>⛔ Transferban 3 anos</button><button onClick={() => punish('rebaixa', 0)}>⬇️ Rebaixar</button></div>
      </section>
    </>
  );
}

/* ---------------- Painel do universo: todos os presidentes e a central de decisões ---------------- */
type PRow = { world: string; flag: string; country: string; id: string; club: string; name: string; age: number; since: number; traits: string; intel: number; ap: number; gov: string; titles: number; owner: string };
export function Presidents({ u }: { u: Universe }) {
  const [tab, setTab] = useState<'lista' | 'decisoes'>('lista');
  const [country, setCountry] = useState('');
  const [trait, setTrait] = useState('');
  const [sort, setSort] = useState<'intel' | 'ap' | 'tempo' | 'titulos'>('intel');
  const [min, setMin] = useState(0);
  const [q, setQ] = useState('');
  const [area, setArea] = useState('');
  const season = Math.max(...u.worlds.map((w) => w.season));
  const rows = useMemo<PRow[]>(() => u.worlds.flatMap((w) => (w.rep?.pres ?? []).map((r) => ({ world: w.id, flag: w.flag, country: w.countryId, id: r[0], club: r[1], name: r[2], age: r[3], since: r[4], traits: r[5], intel: r[6], ap: r[7], gov: r[8], titles: r[9], owner: r[10] }))), [u]);
  const list = rows.filter((r) => (!country || r.country === country) && (!trait || r.traits.split(' · ')[0]?.startsWith(trait)) && r.intel >= min && (!q || `${r.club} ${r.name}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (sort === 'intel' ? b.intel - a.intel : sort === 'ap' ? b.ap - a.ap : sort === 'tempo' ? a.since - b.since : b.titles - a.titles)).slice(0, 80);
  const decs = useMemo(() => u.worlds.flatMap((w) => (w.rep?.dec ?? []).map((d) => ({ d, w }))).filter((x) => !area || x.d[3] === area).sort((a, b) => b.d[0] - a.d[0]).slice(0, 80), [u, area]);
  const areas = [...new Set(u.worlds.flatMap((w) => (w.rep?.dec ?? []).map((d) => d[3])))];
  if (!rows.length) return <section className="gv-card"><p className="gv-dim">Os presidentes aparecem aqui depois da primeira simulação (cada liga guarda um resumo ao simular).</p></section>;
  return (
    <>
      <nav className="gv-chips"><button className={tab === 'lista' ? 'on' : ''} onClick={() => setTab('lista')}>Presidentes ({rows.length})</button><button className={tab === 'decisoes' ? 'on' : ''} onClick={() => setTab('decisoes')}>Central de decisões</button></nav>
      {tab === 'lista' && <section className="gv-card">
        <label className="gv-field"><span>Buscar clube ou presidente</span><input value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <label className="gv-field"><span>País</span><select value={country} onChange={(e) => setCountry(e.target.value)}><option value="">Todos</option>{[...new Map(u.worlds.map((w) => [w.countryId, `${w.flag} ${w.country}`])).entries()].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="gv-field"><span>Personalidade dominante</span><select value={trait} onChange={(e) => setTrait(e.target.value)}><option value="">Todas</option>{Object.values(TRAITS).map(([l]) => <option key={l} value={l}>{l}</option>)}</select></label>
        <label className="gv-field"><span>Inteligência mínima: {min}</span><input type="range" min={0} max={90} value={min} onChange={(e) => setMin(Number(e.target.value))} /></label>
        <nav className="gv-chips gv-wrap">{([['intel', 'Inteligência'], ['ap', 'Aprovação'], ['tempo', 'Tempo no cargo'], ['titulos', 'Títulos']] as const).map(([k, l]) => <button key={k} className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>{l}</button>)}</nav>
        <ol className="gv-rank">{list.map((r, i) => <li key={`${r.world}|${r.id}`}><span className="gv-pos">{i + 1}</span><span className="gv-rname"><b>{r.name}</b><small>{r.flag} {r.club} · {r.age} anos · desde {r.since} ({season - r.since} anos) · {r.traits}{r.owner ? ` · dono: ${r.owner}` : ''}</small></span><span className="gv-val">🧠{r.intel}<br /><small>{r.ap}%</small></span></li>)}</ol>
        <p className="gv-dim">Para editar um presidente, abra o clube e toque em “Presidente”.</p>
      </section>}
      {tab === 'decisoes' && <section className="gv-card">
        <label className="gv-field"><span>Área</span><select value={area} onChange={(e) => setArea(e.target.value)}><option value="">Todas</option>{areas.map((a) => <option key={a} value={a}>{a}</option>)}</select></label>
        <ul className="gv-rows">{decs.map(({ d, w }, i) => <li key={i}><details><summary><small>{w.flag} {d[0]} · {d[3]}</small> <b>{d[4]}</b></summary><p className="gv-dim">Clube: {w.rep?.pres?.find((r) => r[0] === d[1])?.[1] ?? d[1]} · presidente {d[2]}<br />Motivo: {d[5] || '—'}<br />Antes: {d[6] || '—'}<br />Consequência: {d[7] || '—'}<br />Depois: {d[8] || 'em andamento'}</p></details></li>)}</ul>
      </section>}
    </>
  );
}
