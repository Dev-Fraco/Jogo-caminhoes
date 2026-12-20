import { COUNTRY_ORDER, WORLD_DATA } from '../data/world';
import { addLedger, clubPower, godYear, newGodWorld } from './god';
import { DEFAULT_RULES, GOD_CFG, setGodConfig, type CountryEcon, type GodRules } from './godecon';
import { playCwc, reportOf } from './godreport';
import { getRealm, loadUniverse, loadWorld, saveUniverse, saveWorld, setRealm, type CustomComp, type CwcEdition, type Realm, type Universe, type WorldMeta } from './godstore';
import type { GameState } from './types';

/** Todas as ligas do jogo (cada uma vira um mundo do Modo Deus). */
export const ALL_LEAGUES = COUNTRY_ORDER.flatMap((c) => WORLD_DATA[c].leagues.map((l) => ({ id: `${c}:${l.id}`, countryId: c, leagueId: l.id, country: WORLD_DATA[c].name, league: l.name, flag: WORLD_DATA[c].flag })));
export const SOUTH_AMERICA = new Set(['BR', 'AR', 'BO', 'CL', 'CO', 'EC', 'PY', 'PE', 'UY', 'VE']);

/** Ficha do mundo para a tela inicial e para trocar clubes entre países. */
export function metaOf(id: string, g: GameState): WorldMeta {
  const l = ALL_LEAGUES.find((x) => x.id === id)!;
  const pyramid = g.divisions.filter((d) => d.format !== 'outside');
  return {
    id, countryId: l.countryId, leagueId: l.leagueId, country: l.country, league: l.league, flag: l.flag, season: g.season, years: g.history.length,
    divisions: pyramid.map((d) => d.name),
    clubs: pyramid.flatMap((d, i) => d.clubIds.map((c) => [c, g.clubs[c]?.name ?? c, i, clubPower(g, c)] as [string, string, number, number])),
    rep: reportOf(g),
  };
}

/** Cria o universo com todas as ligas do mundo (uma vez; depois só carrega). */
export async function createUniverse(onProgress?: (done: number, total: number) => void, seed = Date.now() % 2147483647): Promise<Universe> {
  const worlds: WorldMeta[] = [];
  setGodConfig({});
  for (let i = 0; i < ALL_LEAGUES.length; i++) {
    const l = ALL_LEAGUES[i];
    const g = newGodWorld(l.countryId, l.leagueId, (seed + i * 7919) % 2147483647);
    await saveWorld(l.id, g);
    worlds.push(metaOf(l.id, g));
    onProgress?.(i + 1, ALL_LEAGUES.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  const u: Universe = { v: 1, created: Date.now(), worlds, seed, realm: getRealm() };
  await saveUniverse(u);
  return u;
}

export async function openUniverse(): Promise<Universe | null> {
  const u = await loadUniverse();
  if (!u) return null;
  applyUniverseConfig(u);
  // ligas novas que entraram no jogo depois que o universo foi criado
  const missing = ALL_LEAGUES.filter((l) => !u.worlds.some((w) => w.id === l.id));
  if (!missing.length) return u;
  const worlds = [...u.worlds];
  for (const l of missing) { const g = newGodWorld(l.countryId, l.leagueId); await saveWorld(l.id, g); worlds.push(metaOf(l.id, g)); }
  const next = { ...u, worlds: ALL_LEAGUES.map((l) => worlds.find((w) => w.id === l.id)!).filter(Boolean) };
  await saveUniverse(next);
  return next;
}

/** Salva um mundo e atualiza a ficha dele no universo. */
export async function storeWorld(u: Universe, id: string, g: GameState): Promise<Universe> {
  await saveWorld(id, g);
  const next = { ...u, worlds: u.worlds.map((w) => (w.id === id ? metaOf(id, g) : w)) };
  await saveUniverse(next);
  return next;
}

export interface VerseProgress { done: number; total: number; label: string; threads: number }

/** Simula uma liga por `years` anos (no próprio processo). Salva a cada 5 anos: parar no meio não perde o que já foi feito. */
export async function simulateLeague(id: string, years: number, onYear?: () => void, cancelled?: () => boolean): Promise<GameState | null> {
  let g = await loadWorld(id);
  if (!g) return null;
  if (!g.godLeague) g = { ...g, godLeague: ALL_LEAGUES.find((x) => x.id === id)?.leagueId }; // mundos antigos
  for (let y = 0; y < years; y++) {
    if (cancelled?.()) break;
    g = await godYear(g);
    onYear?.();
    if ((y + 1) % 5 === 0) await saveWorld(id, g);
    await new Promise((r) => setTimeout(r, 0));
  }
  await saveWorld(id, g);
  return g;
}

type WorkerMsg = { type: 'year'; id: string } | { type: 'done'; id: string; meta: WorldMeta | null } | { type: 'fail'; id: string; error: string };

/** Quantas ligas simular ao mesmo tempo (um "trabalhador" por núcleo do processador, até 6). */
export const simThreads = () => (typeof Worker === 'undefined' ? 1 : Math.max(1, Math.min(6, (globalThis.navigator?.hardwareConcurrency ?? 2) - 1)));

/**
 * Simula `years` anos (1 a 100) nas ligas escolhidas. As ligas são independentes: cada núcleo do celular simula uma liga inteira por vez,
 * em paralelo (Web Workers). Sem Workers, simula uma liga depois da outra. Parar guarda tudo o que já foi simulado.
 */
export async function simulateUniverse(u: Universe, ids: string[], years: number, onProgress?: (p: VerseProgress) => void, cancelled?: () => boolean, extras = false): Promise<Universe> {
  const n = Math.max(1, Math.min(100, Math.floor(years)));
  const total = ids.length * n;
  let done = 0, cur = u;
  const label = (id: string) => { const w = u.worlds.find((x) => x.id === id); return w ? `${w.flag} ${w.league}` : id; };
  const threads = Math.min(simThreads(), ids.length);
  const metas = new Map<string, WorldMeta>();
  const queue = [...ids];
  const runInline = async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      if (cancelled?.()) break;
      const g = await simulateLeague(id, n, () => { done++; onProgress?.({ done, total, label: label(id!), threads: 1 }); }, cancelled);
      if (g) metas.set(id, metaOf(id, g));
    }
  };
  let ok = threads > 1;
  let failed = false;
  if (ok) {
    try {
      const r = await Promise.allSettled(Array.from({ length: threads }, () => new Promise<void>((resolve, reject) => {
        const w = new Worker(new URL('./godworker.ts', import.meta.url), { type: 'module' });
        let current: string | undefined;
        const stopTimer = setInterval(() => { if (cancelled?.()) w.postMessage({ type: 'stop' }); }, 300);
        const next = () => {
          current = cancelled?.() || failed ? undefined : queue.shift();
          if (!current) { clearInterval(stopTimer); w.terminate(); resolve(); return; }
          w.postMessage({ type: 'run', id: current, years: n, extras, realm: getRealm(), prizes: GOD_CFG.prizes, rules: GOD_CFG.rules, econ: GOD_CFG.econ });
        };
        w.onmessage = (e: MessageEvent<WorkerMsg>) => {
          const m = e.data;
          if (m.type === 'year') { done++; onProgress?.({ done, total, label: label(m.id), threads }); }
          else if (m.type === 'done') { if (m.meta) metas.set(m.id, m.meta); next(); }
          else { clearInterval(stopTimer); w.terminate(); if (current) queue.unshift(current); failed = true; reject(new Error(m.error)); }
        };
        w.onerror = (ev) => { ev.preventDefault?.(); clearInterval(stopTimer); w.terminate(); if (current) queue.unshift(current); failed = true; reject(new Error('worker')); };
        next();
      })));
      if (r.some((x) => x.status === 'rejected')) ok = false;
    } catch { ok = false; }
  }
  if (!ok) await runInline(); // sem Workers (ou se algum falhar): continua no próprio processo, de onde parou
  if (metas.size) { cur = { ...cur, worlds: cur.worlds.map((w) => metas.get(w.id) ?? w) }; await saveUniverse(cur); }
  return finishCwc(cur);
}

/** Disputa as Copas do Mundo de Clubes e as competições do Conselho pendentes e paga os prêmios aos campeões (no mundo deles). */
export async function finishCwc(u: Universe): Promise<Universe> {
  const before = new Set((u.cwc ?? []).map((c) => c.season));
  const beforeC = new Map((u.comps ?? []).map((c) => [c.id, new Set((u.compRes?.[c.id] ?? []).map((e) => e.season))]));
  let cur = playCwc(u);
  const pay: { e: CwcEdition; prize: number; label: string }[] = (cur.cwc ?? []).filter((c) => !before.has(c.season)).map((e) => ({ e, prize: cur.prizes?.cwc ?? 0, label: 'Copa do Mundo de Clubes' }));
  for (const c of cur.comps ?? []) for (const e of cur.compRes?.[c.id] ?? []) if (!beforeC.get(c.id)?.has(e.season)) pay.push({ e, prize: c.prize, label: c.name });
  if (!pay.length) return u;
  for (const { e, prize, label } of pay) {
    let g = await loadWorld(e.championWorld);
    if (!g || !g.clubs[e.championId]) continue;
    g = { ...g, news: [{ season: g.season, round: 1, text: `🌍🏆 ${e.champion} é campeão: ${label} ${e.season}!`, tone: 'good' as const }, ...g.news].slice(0, 60) };
    if (prize > 0) g = addLedger({ ...g, budgets: { ...g.budgets, [e.championId]: (g.budgets[e.championId] ?? 0) + prize } }, e.championId, [{ k: 'premio', v: prize, t: `Prêmio: ${label} ${e.season}` }]);
    await saveWorld(e.championWorld, g);
    cur = { ...cur, worlds: cur.worlds.map((w) => (w.id === e.championWorld ? metaOf(w.id, g!) : w)) };
  }
  await saveUniverse(cur);
  return cur;
}

/** Aplica no processo (e nos trabalhadores) as regras, a economia e as premiações deste universo. */
export function applyUniverseConfig(u: Universe | null) { setGodConfig({ prizes: u?.prizes ?? {}, rules: { ...DEFAULT_RULES, ...(u?.rules ?? {}) }, econ: u?.econ ?? {} }); }
/** Ao sair do Modo Deus, o jogo normal volta às regras padrão (90 minutos, 3 pontos...). */
export function resetGodConfig() { setGodConfig({}); }
const RULE_LABEL: Partial<Record<keyof GodRules, string>> = { minutes: 'Duração da partida (min)', subs: 'Substituições', winPts: 'Pontos por vitória', order: 'Primeiro desempate', cwcEvery: 'Copa do Mundo a cada (anos)', cwcSize: 'Clubes na Copa do Mundo', midWindow: 'Janela do meio do ano', foreignMax: 'Limite de estrangeiros', ffp: 'Fair play financeiro', minFee: 'Taxa mínima', maxFee: 'Taxa máxima', agentPct: 'Comissão de empresários (%)', auctions: 'Leilões', clauses: 'Cláusulas de rescisão', inflation: 'Inflação do mercado', bankrupt: 'Clubes pequenos podem desaparecer', mergers: 'Fusões', bTeams: 'Times B', banned: 'Regras proibidas' };
const shown = (v: unknown) => (typeof v === 'boolean' ? (v ? 'sim' : 'não') : Array.isArray(v) ? v.join(', ') || 'nenhuma' : String(v));
/** O Conselho Mundial muda as regras: vale para todas as ligas na próxima simulação; fica registrado no histórico. */
export async function setRules(u: Universe, rules: Partial<GodRules>): Promise<Universe> {
  const old = { ...DEFAULT_RULES, ...(u.rules ?? {}) }, nu = { ...old, ...rules };
  const season = Math.max(...u.worlds.map((w) => w.season));
  const changes = (Object.keys(nu) as (keyof GodRules)[]).filter((k) => JSON.stringify(nu[k]) !== JSON.stringify(old[k])).map((k) => `${RULE_LABEL[k] ?? k}: ${shown(old[k])} → ${shown(nu[k])}`);
  const next: Universe = { ...u, rules: nu, ruleLog: [...(u.ruleLog ?? []), ...changes.map((c) => [season, c] as [number, string])].slice(-200) };
  applyUniverseConfig(next);
  await saveUniverse(next);
  return next;
}
/** Economia de um país (mudanças do jogador por cima do padrão). */
export async function setEcon(u: Universe, country: string, e: Partial<CountryEcon> | null): Promise<Universe> {
  const econ = { ...(u.econ ?? {}) };
  if (e) econ[country] = { ...(econ[country] ?? {}), ...e }; else delete econ[country];
  const season = Math.max(...u.worlds.map((w) => w.season));
  const next: Universe = { ...u, econ, ruleLog: [...(u.ruleLog ?? []), [season, e ? `Economia de ${country}: ${Object.entries(e).map(([k, v]) => `${k} ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ')}` : `Economia de ${country} volta ao padrão`] as [number, string]].slice(-200) };
  applyUniverseConfig(next);
  await saveUniverse(next);
  return next;
}
export async function saveComps(u: Universe, comps: CustomComp[]): Promise<Universe> { const next = { ...u, comps }; await saveUniverse(next); return next; }
/** Exclui uma federação das Copas do Mundo de Clubes até a temporada informada. */
export async function banFederation(u: Universe, world: string, until: number): Promise<Universe> {
  const next: Universe = { ...u, cwcBan: { ...u.cwcBan, [world]: until }, ruleLog: [...(u.ruleLog ?? []), [Math.max(...u.worlds.map((w) => w.season)), `Federação ${world} excluída da Copa do Mundo de Clubes até ${until}`] as [number, string]].slice(-200) };
  await saveUniverse(next);
  return next;
}

/** Troca de realidade (A, B ou C): cada uma tem os próprios saves. */
export function useRealm(r: Realm) { setRealm(r); }
/** Aplica as premiações do universo (também vão para os trabalhadores). */
export async function setPrizes(u: Universe, prizes: Record<string, number>): Promise<Universe> {
  const clean = Object.fromEntries(Object.entries(prizes).filter(([, v]) => Number.isFinite(v) && v > 0).map(([k, v]) => [k, Math.min(1e12, Math.round(v))]));
  setGodConfig({ prizes: clean });
  const next = { ...u, prizes: clean };
  await saveUniverse(next);
  return next;
}
