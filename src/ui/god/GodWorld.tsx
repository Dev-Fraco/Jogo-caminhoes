import { useMemo, useState } from 'react';
import { DEFAULT_RULES, type CountryEcon, type GodRules } from '../../engine/godecon';
import { ECON_DEFAULT, OWNER_TYPES, fineFederation, type OwnerType } from '../../engine/godworld';
import { banFederation, saveComps, setEcon, setRules, storeWorld } from '../../engine/godverse';
import { loadWorld, saveWorld, type CustomComp, type Universe } from '../../engine/godstore';
import { worldName } from '../../engine/godreport';
import { formatBudget } from '../../newgame/format';

/* Conselho Mundial do Futebol, economia dos países e a vida dos clubes (Modo Deus). */

const BANNABLE: [string, string][] = [['emprestimos', 'Empréstimos bancários para reforçar o elenco'], ['investidores', 'Compra de clubes por investidores'], ['multi', 'Vários clubes com o mesmo dono (redes)'], ['saf', 'Clube-empresa (SAF): investidor fica com no máximo 49%'], ['dividas', 'Dívida acima de 3x a receita (rebaixamento administrativo)']];
const lastSeason = (u: Universe) => Math.max(...u.worlds.map((w) => w.season));

export function Council({ u, onU }: { u: Universe; onU: (u: Universe) => void }) {
  const [tab, setTab] = useState<'regras' | 'mercado' | 'competicoes' | 'punicoes' | 'efeitos'>('regras');
  const [r, setR] = useState<GodRules>({ ...DEFAULT_RULES, ...(u.rules ?? {}) });
  const [msg, setMsg] = useState('');
  const dirty = JSON.stringify(r) !== JSON.stringify({ ...DEFAULT_RULES, ...(u.rules ?? {}) });
  const set = <K extends keyof GodRules>(k: K, v: GodRules[K]) => setR((x) => ({ ...x, [k]: v }));
  const save = async () => { onU(await setRules(u, r)); setMsg('Regras aprovadas pelo Conselho. Valem a partir da próxima simulação, em todas as ligas.'); };
  const num = ({ k, label, min, max, step = 1 }: { k: keyof GodRules; label: string; min: number; max: number; step?: number }) => <label className="gv-field"><span>{label}: {String(r[k])}</span><input type="range" min={min} max={max} step={step} value={r[k] as number} onChange={(e) => set(k, Number(e.target.value) as never)} /></label>;
  const yes = ({ k, label }: { k: keyof GodRules; label: string }) => <label className="gv-check"><input type="checkbox" checked={!!r[k]} onChange={(e) => set(k, e.target.checked as never)} /> {label}</label>;
  return (
    <>
      <nav className="gv-chips gv-wrap">{([['regras', 'Regras do jogo'], ['mercado', 'Mercado e finanças'], ['competicoes', 'Competições'], ['punicoes', 'Punições'], ['efeitos', 'Consequências']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</nav>
      {msg && <p className="gv-toast">{msg}</p>}
      {tab === 'regras' && <section className="gv-card"><h3 className="gv-h">📜 Regras do futebol mundial</h3>
        {num({ k: "minutes", label: "Duração da partida (minutos)", min: 60, max: 120, step: 10 })}
        {num({ k: "subs", label: "Substituições por jogo", min: 3, max: 7 })}
        <p className="gv-dim">Menos substituições: mais cansaço e mais gols no fim. Jogo mais longo: mais gols e mais público.</p>
        {num({ k: "winPts", label: "Pontos por vitória", min: 2, max: 4 })}
        <label className="gv-field"><span>Primeiro critério de desempate</span><select value={r.order} onChange={(e) => set('order', e.target.value as GodRules['order'])}><option value="vitorias">Número de vitórias</option><option value="saldo">Saldo de gols</option></select></label>
        <h4 className="gv-sub">Calendário internacional</h4>
        {yes({ k: "midWindow", label: "Janela de transferências no meio do ano" })}
        <label className="gv-field"><span>Copa do Mundo de Clubes</span><select value={r.cwcEvery} onChange={(e) => set('cwcEvery', Number(e.target.value))}><option value={0}>Não existe</option><option value={1}>Todo ano</option><option value={2}>A cada 2 anos</option><option value={4}>A cada 4 anos</option><option value={8}>A cada 8 anos</option></select></label>
        <label className="gv-field"><span>Formato da Copa do Mundo de Clubes</span><select value={r.cwcSize} onChange={(e) => set('cwcSize', Number(e.target.value))}><option value={16}>16 clubes (1 por liga)</option><option value={32}>32 clubes (2 por liga)</option><option value={48}>48 clubes (3 por liga)</option><option value={64}>64 clubes (4 por liga)</option></select></label>
        <h4 className="gv-sub">Proibir regras</h4>
        {BANNABLE.map(([k, l]) => <label key={k} className="gv-check"><input type="checkbox" checked={r.banned.includes(k)} onChange={(e) => set('banned', e.target.checked ? [...r.banned, k] : r.banned.filter((x) => x !== k))} /> Proibir: {l}</label>)}
        <button className="gv-cta" disabled={!dirty} onClick={save}>✅ Aprovar as regras</button>
      </section>}
      {tab === 'mercado' && <section className="gv-card"><h3 className="gv-h">💱 Mercado mundial e fair play</h3>
        <label className="gv-field"><span>Fair play financeiro</span><select value={r.ffp} onChange={(e) => set('ffp', e.target.value as GodRules['ffp'])}><option value="livre">Livre (sem punição por gastos)</option><option value="moderado">Moderado</option><option value="rigido">Rígido</option></select></label>
        {num({ k: "foreignMax", label: "Limite de estrangeiros por clube (0 = sem limite)", min: 0, max: 15 })}
        <label className="gv-field"><span>Taxa mínima de transferência (R$ milhões)</span><input inputMode="numeric" value={Math.round(r.minFee / 1e6)} onChange={(e) => set('minFee', (Number(e.target.value.replace(/\D/g, '')) || 0) * 1e6)} /></label>
        <label className="gv-field"><span>Taxa máxima (R$ milhões, 0 = sem teto)</span><input inputMode="numeric" value={Math.round(r.maxFee / 1e6)} onChange={(e) => set('maxFee', (Number(e.target.value.replace(/\D/g, '')) || 0) * 1e6)} /></label>
        {num({ k: "agentPct", label: "Comissão dos empresários (%)", min: 0, max: 30 })}
        {num({ k: "inflation", label: "Inflação do mercado (x)", min: 0.5, max: 3, step: 0.1 })}
        {yes({ k: "auctions", label: "Leilões: clubes ricos disputam o mesmo jogador e o preço sobe" })}
        {yes({ k: "clauses", label: "Cláusulas de rescisão: estrelas só saem pagando a multa" })}
        <h4 className="gv-sub">Vida dos clubes</h4>
        {yes({ k: "bankrupt", label: "Clubes pequenos podem falir e desaparecer" })}
        {yes({ k: "mergers", label: "Fusões entre clubes da mesma cidade" })}
        {yes({ k: "bTeams", label: "Times B (clubes grandes compram vaga na última divisão)" })}
        <button className="gv-cta" disabled={!dirty} onClick={save}>✅ Aprovar as regras</button>
      </section>}
      {tab === 'competicoes' && <Comps u={u} onU={onU} />}
      {tab === 'punicoes' && <Federations u={u} onU={onU} onMsg={setMsg} />}
      {tab === 'efeitos' && <Effects u={u} />}
    </>
  );
}

function Comps({ u, onU }: { u: Universe; onU: (u: Universe) => void }) {
  const [name, setName] = useState('');
  const [every, setEvery] = useState(2);
  const [size, setSize] = useState(16);
  const [prize, setPrize] = useState('100');
  const [who, setWho] = useState<CustomComp['who']>('ranking');
  const [open, setOpen] = useState('');
  const add = async () => { if (!name.trim()) return; const c: CustomComp = { id: `c${Date.now().toString(36)}`, name: name.trim().slice(0, 40), every, size, prize: (Number(prize) || 0) * 1e6, who, since: lastSeason(u) }; onU(await saveComps(u, [...(u.comps ?? []), c])); setName(''); };
  return (
    <>
      <section className="gv-card"><h3 className="gv-h">🏆 Criar competição</h3>
        <label className="gv-field"><span>Nome</span><input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Supercopa Intercontinental" /></label>
        <label className="gv-field"><span>Quem joga</span><select value={who} onChange={(e) => setWho(e.target.value as CustomComp['who'])}><option value="ranking">Os mais fortes do mundo</option><option value="campeoes">Os campeões nacionais</option><option value="sul">Só América do Sul</option><option value="europa">Só Europa</option></select></label>
        <label className="gv-field"><span>Clubes</span><select value={size} onChange={(e) => setSize(Number(e.target.value))}>{[4, 8, 16, 32].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <label className="gv-field"><span>Frequência</span><select value={every} onChange={(e) => setEvery(Number(e.target.value))}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n === 1 ? 'Todo ano' : `A cada ${n} anos`}</option>)}</select></label>
        <label className="gv-field"><span>Prêmio ao campeão (R$ milhões)</span><input inputMode="numeric" value={prize} onChange={(e) => setPrize(e.target.value.replace(/\D/g, ''))} /></label>
        <button className="gv-cta" disabled={!name.trim()} onClick={add}>➕ Criar competição</button>
      </section>
      {(u.comps ?? []).map((c) => { const res = u.compRes?.[c.id] ?? []; return (
        <section key={c.id} className="gv-card"><div className="gv-inline"><h3 className="gv-h">🏆 {c.name}</h3><button className="gv-link danger" onClick={async () => onU(await saveComps(u, (u.comps ?? []).filter((x) => x.id !== c.id)))}>Extinguir</button></div>
          <p className="gv-dim">{c.size} clubes · {c.every === 1 ? 'todo ano' : `a cada ${c.every} anos`} desde {c.since} · prêmio {formatBudget(c.prize)}</p>
          {res.length ? <ul className="gv-rows">{[...res].reverse().map((e) => <li key={e.season}><button className="gv-tap" onClick={() => setOpen(open === `${c.id}${e.season}` ? '' : `${c.id}${e.season}`)}><small>{e.season}</small><b>{e.champion}</b><span>vice: {e.vice}</span></button>
            {open === `${c.id}${e.season}` && <div className="gv-dim">{e.ko.map((k) => <p key={k.round}><b>{k.round}</b>: {k.games.map((x) => `${x[0]} ${x[2]}×${x[3]} ${x[1]}${x[4] ? ` (${x[4]})` : ''}`).join(' · ')}</p>)}</div>}</li>)}</ul> : <p className="gv-dim">A primeira edição acontece depois da próxima simulação.</p>}
        </section>); })}
    </>
  );
}

function Federations({ u, onU, onMsg }: { u: Universe; onU: (u: Universe) => void; onMsg: (m: string) => void }) {
  const [w, setW] = useState(u.worlds[0]?.id ?? '');
  const [pct, setPct] = useState(5);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const fine = async () => { setBusy(true); const g = await loadWorld(w); if (g) { const x = fineFederation(g, pct, why.trim() || 'decisão do Conselho'); await saveWorld(w, x); onU(await storeWorld(u, w, x)); onMsg(`Federação multada: cada clube pagou ${pct}% do caixa.`); } setBusy(false); };
  const ban = async (n: number) => { onU(await banFederation(u, w, lastSeason(u) + n)); onMsg(`Federação excluída da Copa do Mundo de Clubes por ${n} anos.`); };
  return (
    <section className="gv-card"><h3 className="gv-h">⚖️ Punir federações</h3>
      <p className="gv-dim">Para punir um clube, abra o clube e use a aba “Dono e Conselho”.</p>
      <label className="gv-field"><span>Federação (liga)</span><select value={w} onChange={(e) => setW(e.target.value)}>{u.worlds.map((x) => <option key={x.id} value={x.id}>{x.flag} {x.league}</option>)}</select></label>
      <label className="gv-field"><span>Motivo</span><input value={why} maxLength={80} onChange={(e) => setWhy(e.target.value)} /></label>
      <label className="gv-field"><span>Multa: {pct}% do caixa de cada clube</span><input type="range" min={1} max={30} value={pct} onChange={(e) => setPct(Number(e.target.value))} /></label>
      <div className="gv-money"><button disabled={busy} onClick={fine}>💸 Multar a federação</button><button onClick={() => ban(4)}>🚫 Excluir da Copa do Mundo (4 anos)</button><button onClick={() => ban(8)}>🚫 Excluir (8 anos)</button></div>
      {Object.entries(u.cwcBan ?? {}).filter(([, s]) => s >= lastSeason(u)).map(([id, s]) => <p key={id} className="gv-dim">🚫 {worldName(u, id)} fora da Copa do Mundo até {s}</p>)}
    </section>
  );
}

function Effects({ u }: { u: Universe }) {
  const bySeason = useMemo(() => {
    const m = new Map<number, number[][]>();
    for (const w of u.worlds) for (const s of w.rep?.stats ?? []) { const a = m.get(s[0]) ?? []; a.push(s); m.set(s[0], a); }
    return [...m.entries()].sort((a, b) => b[0] - a[0]).slice(0, 40).map(([season, rows]) => { const avg = (i: number) => rows.reduce((a, r) => a + r[i], 0) / rows.length; return { season, gpg: avg(1), draws: avg(2), gap: avg(3), fans: avg(4), pop: avg(5) }; });
  }, [u]);
  const log = [...(u.ruleLog ?? [])].reverse();
  return (
    <>
      <section className="gv-card"><h3 className="gv-h">🗒️ Decisões do Conselho</h3>{log.length ? <ul className="gv-rows">{log.map((x, i) => <li key={i}><small>{x[0]}</small><b>{x[1]}</b></li>)}</ul> : <p className="gv-dim">Nenhuma regra mudou ainda.</p>}</section>
      <section className="gv-card"><h3 className="gv-h">📈 Consequências no mundo</h3><p className="gv-dim">Médias de todas as ligas por temporada: estilo de jogo (gols e empates), competitividade (pontos entre 1º e 2º), popularidade (torcida média) e o efeito das regras no público. Compare os anos antes e depois de cada decisão.</p>
        {bySeason.length ? <ul className="gv-rows">{bySeason.map((s) => <li key={s.season}><small>{s.season}</small><b>{s.gpg.toFixed(2)} gols/jogo · {s.draws.toFixed(0)}% empates · {s.gap.toFixed(1)} pts 1º-2º</b><span className={s.pop < 0 ? 'neg' : 'pos'}>torcida {s.fans.toFixed(1)} ({s.pop >= 0 ? '+' : ''}{s.pop.toFixed(1)}%)</span></li>)}</ul> : <p className="gv-dim">Simule alguns anos para ver os efeitos.</p>}
      </section>
    </>
  );
}

/* ---------------- Economia mundial ---------------- */
const ECON_FIELDS: [keyof CountryEcon, string, number, number, number][] = [['gdp', 'Crescimento do PIB (% ao ano)', -5, 10, 0.5], ['infl', 'Inflação (% ao ano)', 0, 200, 0.5], ['tax', 'Impostos sobre TV e torcida (%)', 0, 40, 1], ['power', 'Poder de compra (índice)', 10, 250, 5], ['tv', 'Direitos de TV (índice)', 10, 300, 5], ['priv', 'Investimento privado (índice)', 0, 250, 5], ['ticket', 'Preço dos ingressos (índice)', 10, 250, 5], ['infra', 'Infraestrutura (índice)', 10, 250, 5]];
export function Economy({ u, onU }: { u: Universe; onU: (u: Universe) => void }) {
  const countries = [...new Map(u.worlds.map((w) => [w.countryId, w])).values()];
  const [c, setC] = useState(countries[0]?.countryId ?? 'BR');
  const base = { ...(ECON_DEFAULT[c] ?? ECON_DEFAULT.BR), ...(u.econ?.[c] ?? {}) };
  const [e, setE] = useState<CountryEcon>(base);
  const [boomRate, setBoomRate] = useState(String(base.boom?.rate ?? 5));
  const [boomYears, setBoomYears] = useState(String(base.boom?.years ?? 15));
  const [msg, setMsg] = useState('');
  const pick = (id: string) => { setC(id); const b = { ...(ECON_DEFAULT[id] ?? ECON_DEFAULT.BR), ...(u.econ?.[id] ?? {}) }; setE(b); setBoomRate(String(b.boom?.rate ?? 5)); setBoomYears(String(b.boom?.years ?? 15)); setMsg(''); };
  const w = countries.find((x) => x.countryId === c);
  return (
    <>
      <section className="gv-card"><h3 className="gv-h">🌐 Economia dos países</h3>
        <ul className="gv-rows">{countries.map((x) => { const r = x.rep?.econ; return <li key={x.countryId}><button className="gv-tap" onClick={() => pick(x.countryId)}><b>{x.flag} {x.country}</b><small>{r ? `PIB ${r[0].toFixed(2)}x · cresceu ${r[1]}% · inflação ${r[2]}% · câmbio R$ ${r[3] >= 0.01 ? r[3].toFixed(2) : r[3].toFixed(5)} (${r[4]})` : 'simule para ver os índices'}</small></button></li>; })}</ul>
      </section>
      <section className="gv-card"><h3 className="gv-h">{w?.flag} Economia: {w?.country}</h3>
        {msg && <p className="gv-toast">{msg}</p>}
        <p className="gv-dim">Moeda: {e.cur} · câmbio inicial R$ {e.fx}. O PIB e o poder de compra mexem na bilheteria e na TV; a inflação alta corrói a renda e desvaloriza a moeda; impostos saem do caixa dos clubes; investimento privado atrai donos; infraestrutura barateia obras.</p>
        {ECON_FIELDS.map(([k, label, min, max, step]) => <label key={k} className="gv-field"><span>{label}: {String(e[k])}</span><input type="range" min={min} max={max} step={step} value={e[k] as number} onChange={(ev) => setE({ ...e, [k]: Number(ev.target.value) })} /></label>)}
        <h4 className="gv-sub">Ciclo de crescimento</h4>
        <div className="gv-inline"><label className="gv-field"><span>+% ao ano</span><input inputMode="decimal" value={boomRate} onChange={(ev) => setBoomRate(ev.target.value.replace(/[^\d.]/g, ''))} /></label><label className="gv-field"><span>por quantos anos</span><input inputMode="numeric" value={boomYears} onChange={(ev) => setBoomYears(ev.target.value.replace(/\D/g, ''))} /></label></div>
        <div className="gv-money">
          <button onClick={async () => { onU(await setEcon(u, c, { ...e, boom: undefined })); setMsg('Economia aplicada. Vale a partir da próxima simulação.'); }}>✅ Aplicar</button>
          <button onClick={async () => { const boom = { rate: Number(boomRate) || 0, years: Math.max(1, Number(boomYears) || 1), from: lastSeason(u) }; onU(await setEcon(u, c, { ...e, boom })); setE({ ...e, boom }); setMsg(`Ciclo de crescimento: +${boom.rate}% ao ano por ${boom.years} anos.`); }}>🚀 Aplicar com ciclo de crescimento</button>
          <button onClick={async () => { onU(await setEcon(u, c, null)); pick(c); setMsg('Economia voltou ao padrão.'); }}>↩️ Padrão</button>
        </div>
      </section>
    </>
  );
}

/* ---------------- Vida dos clubes e donos ---------------- */
export function WorldLife({ u }: { u: Universe }) {
  const [tab, setTab] = useState<'eventos' | 'donos' | 'redes'>('eventos');
  const [kind, setKind] = useState('');
  const events = u.worlds.flatMap((w) => (w.rep?.life ?? []).map((e) => ({ e, w }))).filter((x) => !kind || x.e[1] === kind).sort((a, b) => b.e[0] - a.e[0]).slice(0, 120);
  const kinds = [...new Set(u.worlds.flatMap((w) => (w.rep?.life ?? []).map((e) => e[1])))];
  const owners = u.worlds.flatMap((w) => (w.rep?.owners ?? []).map((o) => ({ o, w }))).sort((a, b) => b.o[5] - a.o[5]);
  const nets = [...owners.reduce((m, x) => m.set(x.o[7], [...(m.get(x.o[7]) ?? []), x]), new Map<string, typeof owners>()).entries()].filter(([, l]) => l.length > 1);
  return (
    <>
      <nav className="gv-chips"><button className={tab === 'eventos' ? 'on' : ''} onClick={() => setTab('eventos')}>Nascimentos e mortes</button><button className={tab === 'donos' ? 'on' : ''} onClick={() => setTab('donos')}>Donos ({owners.length})</button><button className={tab === 'redes' ? 'on' : ''} onClick={() => setTab('redes')}>Redes de clubes</button></nav>
      <section className="gv-card">
        {tab === 'eventos' && <><label className="gv-field"><span>Tipo</span><select value={kind} onChange={(e) => setKind(e.target.value)}><option value="">Todos</option>{kinds.map((k) => <option key={k} value={k}>{k}</option>)}</select></label>
          {events.length ? <ul className="gv-rows">{events.map(({ e, w }, i) => <li key={i}><small>{w.flag} {e[0]} · {e[1]}</small><b>{e[2]}</b></li>)}</ul> : <p className="gv-dim">Nada aconteceu ainda: falências, fusões, fundações, times B, compras e mudanças aparecem aqui conforme o tempo passa.</p>}</>}
        {tab === 'donos' && (owners.length ? <ul className="gv-rows">{owners.map(({ o, w }) => <li key={`${w.id}|${o[0]}`}><b>{o[2]} — {o[1]}</b><small>{w.flag} {OWNER_TYPES[o[3] as OwnerType]?.[0]} · {o[4]}% · retirou {formatBudget(o[6])}</small><span className="pos">{formatBudget(o[5])}</span></li>)}</ul> : <p className="gv-dim">Nenhum clube tem dono ainda. Investidores aparecem com o tempo (ou coloque um na aba “Dono e Conselho” do clube).</p>)}
        {tab === 'redes' && (nets.length ? <ul className="gv-rows">{nets.map(([n, l]) => <li key={n}><b>{n}</b><small>{l.map(({ o, w }) => `${w.flag} ${o[1]} (${o[4]}%)`).join(' · ')}</small></li>)}</ul> : <p className="gv-dim">Nenhuma rede de clubes ainda (consórcios e bilionários compram outros clubes com o tempo).</p>)}
      </section>
    </>
  );
}
