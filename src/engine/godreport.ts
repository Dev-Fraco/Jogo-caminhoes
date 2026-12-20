import { anyClubName } from './market';
import { clubPower } from './god';
import { GOD_CFG, fansOf, isCwcYear } from './godecon';
import { TRAITS, approvalOf, dominant, intelOf } from './godpres';
import { econOf } from './godworld';
import { marketValue } from './aisales';
import { stadiumOfClub } from './god';
import { hashString, makeRng } from './rng';
import type { CustomComp, CwcEdition, Universe, WorldMeta, WorldReport } from './godstore';
import type { GameState } from './types';

/* =====================================================================
   Modo Deus — relatórios e rankings. Cada mundo guarda um resumo leve (WorldReport) na ficha do universo;
   as telas juntam os resumos de todas as ligas sem abrir os saves.
   ===================================================================== */

export function reportOf(g: GameState): WorldReport {
  const nm = (id?: string) => (id ? anyClubName(g, id) : '');
  const champs: WorldReport['champs'] = g.history.map((h) => {
    const intl = ([['Libertadores', h.libChampionId], ['Sul-Americana', h.sulaChampionId], ['Champions', h.uclChampionId], ['Mundial', h.mundialChampionId]] as const).filter((x) => x[1]).map((x) => `${x[0]}: ${nm(x[1])}`).join(' · ');
    return [h.season, nm(h.divisions[0]?.championId), nm(h.cupChampionId), intl];
  });
  const scorers: WorldReport['scorers'] = [];
  for (const h of g.history) for (const t of h.topScorers ?? []) { const r = t.rows[0]; if (r) scorers.push([h.season, g.divisions.find((d) => d.id === t.divisionId)?.name ?? t.divisionId, r[0], nm(r[1]), r[2]]); }
  const titles: WorldReport['titles'] = {};
  const add = (id: string | undefined, i: 0 | 1 | 2) => { if (!id || !g.clubs[id]) return; const t = (titles[id] ??= [0, 0, 0]); t[i]++; };
  for (const h of g.history) { add(h.divisions[0]?.championId, 0); add(h.cupChampionId, 1); for (const x of [h.libChampionId, h.sulaChampionId, h.uclChampionId, h.mundialChampionId]) add(x, 2); }
  const pyramid = g.divisions.filter((d) => d.format !== 'outside').flatMap((d) => d.clubIds);
  const ids = new Set([...pyramid, ...Object.keys(g.patron ?? {})]);
  const clubs: WorldReport['clubs'] = [...ids].filter((id) => g.clubs[id]).map((id) => {
    const st = g.godStart?.[id];
    return [id, g.clubs[id].name, Math.round(g.budgets[id] ?? 0), Math.round((g.godDebt?.[id] ?? 0) + Math.max(0, -(g.budgets[id] ?? 0))), g.clubs[id].reputation, Math.round(fansOf(g, id).fans), stadiumOfClub(g, id), clubPower(g, id), st?.[0] ?? clubPower(g, id), st?.[1] ?? g.clubs[id].reputation];
  });
  const players = Object.entries(g.teams).flatMap(([id, t]) => t.players.map((p) => ({ id, p })));
  const expensive: WorldReport['expensive'] = players.filter((x) => x.p.strength >= 75).map((x) => [x.p.name, nm(x.id), x.p.strength, marketValue(g, x.id, x.p)] as [string, string, number, number]).sort((a, b) => b[3] - a[3]).slice(0, 15);
  const coaches: WorldReport['coaches'] = Object.entries(g.godCoachT ?? {}).map(([n, v]) => [n, v[0], v[1]] as [string, number, string]).sort((a, b) => b[1] - a[1]).slice(0, 15);
  const legends: WorldReport['legends'] = Object.values(g.godLegends ?? {}).sort((a, b) => b[2] - a[2]).slice(0, 20);
  const gone = [...Object.entries(g.godStart ?? {}).filter(([id]) => !pyramid.includes(id)).map(([id, v]) => g.clubs[id]?.name ?? v[2]), ...(g.godDead ?? []).map((d) => `${d[0]} (${d[2]}, ${d[1]})`)];
  const best = (g.godBest ?? []).map((b) => ({ season: b.season, rows: b.rows.slice(0, 5).map((r) => [r[0], nm(r[1]), r[2], r[3]] as [string, string, number, string]) }));
  const top23 = players.map((x) => x.p.strength).sort((a, b) => b - a).slice(0, 23);
  return {
    champs, scorers: scorers.slice(-400), best: best.slice(-100), clubs, top: (g.godTop ?? []).slice(0, 20), expensive, coaches, legends, gone, slots: g.godSlots ?? [], titles,
    pres: [...ids].filter((id) => g.clubs[id] && g.godPres?.[id]).map((id) => { const p = g.godPres![id]; return [id, g.clubs[id].name, p.name, p.age, p.since, dominant(p, 3).map(([k, v]) => `${TRAITS[k][0]} ${v}`).join(' · '), intelOf(p), approvalOf(p.approval), g.godGov?.[id]?.gov ?? '', p.rec.titles, g.godOwners?.[id]?.name ?? ''] as NonNullable<WorldReport['pres']>[number]; }),
    dec: (g.godDecisions ?? []).slice(-60),
    econ: g.godEcon ? [g.godEcon.gdp, g.godEcon.growth, econOf(g.godCountry ?? 'BR').infl, g.godEcon.fx, econOf(g.godCountry ?? 'BR').cur] : undefined,
    owners: Object.entries(g.godOwners ?? {}).filter(([id]) => g.clubs[id]).map(([id, o]) => [id, g.clubs[id].name, o.name, o.type, o.stake, o.injected, o.taken, o.net] as NonNullable<WorldReport['owners']>[number]),
    life: (g.godLife ?? []).slice(-60), stats: (g.godStats ?? []).slice(-120),
    stars: players.filter((x) => x.p.star).length, national: top23.length ? Math.round(top23.reduce((a, b) => a + b, 0) / top23.length * 10) / 10 : 0,
  };
}

/* ---------- Copa do Mundo de Clubes: 48 clubes (3 por liga), a cada 4 anos ---------- */
/** Joga as edições ainda não disputadas com os clubes classificados de cada liga (força do elenco no ano da Copa). */
type Entrant = { id: string; name: string; power: number; world: string };
/** Disputa um torneio (fase de grupos de 4 quando há clubes suficientes, depois mata-mata) e devolve a edição. */
export function playTournament(field: Entrant[], seedKey: string, season: number, groupsOn = field.length >= 16): CwcEdition {
  const rng = makeRng(hashString(seedKey));
  const play = (a: Entrant, b: Entrant, ko: boolean): [number, number, string?] => {
    const diff = (a.power - b.power) / 6;
    const ga = Math.max(0, Math.round(1.3 + diff * 0.5 + (rng() - 0.5) * 2.4)), gb = Math.max(0, Math.round(1.3 - diff * 0.5 + (rng() - 0.5) * 2.4));
    if (!ko || ga !== gb) return [ga, gb];
    return [ga, gb, rng() < 0.5 + diff * 0.08 ? a.id : b.id];
  };
  const pots = [...field].sort((a, b) => b.power - a.power);
  const nG = groupsOn ? Math.floor(pots.length / 4) : 0;
  const groups: { name: string; teams: Entrant[]; pts: Map<string, number> }[] = Array.from({ length: nG }, (_, i) => ({ name: String.fromCharCode(65 + i), teams: [], pts: new Map() }));
  pots.slice(0, nG * 4).forEach((t, i) => { const pot = Math.floor(i / nG); const order = groups.map((_, k) => k).sort(() => rng() - 0.5); const gi = order.find((k) => groups[k].teams.length === pot) ?? (i % nG); groups[gi].teams.push(t); });
  for (const gr of groups) for (let i = 0; i < gr.teams.length; i++) for (let j = i + 1; j < gr.teams.length; j++) {
    const [a, b] = [gr.teams[i], gr.teams[j]]; const [x, y] = play(a, b, false);
    gr.pts.set(a.id, (gr.pts.get(a.id) ?? 0) + (x > y ? 3 : x === y ? 1 : 0) + x * 0.01); gr.pts.set(b.id, (gr.pts.get(b.id) ?? 0) + (y > x ? 3 : x === y ? 1 : 0) + y * 0.01);
  }
  let alive = nG ? groups.flatMap((gr) => [...gr.teams].sort((a, b) => (gr.pts.get(b.id) ?? 0) - (gr.pts.get(a.id) ?? 0)).slice(0, 2)) : [...field];
  let size = 1; while (size * 2 <= alive.length) size *= 2;
  alive = alive.sort((a, b) => b.power - a.power).slice(0, size).sort(() => rng() - 0.5);
  const ko: CwcEdition['ko'] = [];
  const roundName = (n: number) => (n === 2 ? 'Final' : n === 4 ? 'Semifinal' : n === 8 ? 'Quartas' : n === 16 ? 'Oitavas' : `${n} clubes`);
  let semis: string[] = [], vice = alive[0];
  while (alive.length > 1) {
    const next: Entrant[] = []; const games: CwcEdition['ko'][number]['games'] = [];
    if (alive.length === 4) semis = alive.map((t) => t.name);
    for (let i = 0; i < alive.length; i += 2) {
      const [a, b] = [alive[i], alive[i + 1]]; const [x, y, pen] = play(a, b, true);
      const win = x > y ? a : y > x ? b : pen === a.id ? a : b;
      if (alive.length === 2) vice = win === a ? b : a;
      games.push([a.name, b.name, x, y, pen ? `pênaltis: ${win.name}` : undefined]); next.push(win);
    }
    ko.push({ round: roundName(alive.length), games }); alive = next;
  }
  const champ = alive[0];
  return { season, championId: champ.id, champion: champ.name, championWorld: champ.world, vice: vice.name, viceWorld: vice.world, semis, clubs: field.length,
    groups: groups.map((gr) => ({ name: gr.name, rows: [...gr.teams].sort((a, b) => (gr.pts.get(b.id) ?? 0) - (gr.pts.get(a.id) ?? 0)).map((t) => [t.name, t.world, Math.floor(gr.pts.get(t.id) ?? 0)] as [string, string, number]) })), ko };
}
const SA = new Set(['BR', 'AR', 'BO', 'CL', 'CO', 'EC', 'PY', 'PE', 'UY', 'VE']);
const slotField = (u: Universe, season: number, perLeague: number, filter: (w: WorldMeta) => boolean = () => true): Entrant[] => {
  const field: Entrant[] = [];
  for (const w of u.worlds) { if (!filter(w) || (u.cwcBan?.[w.id] ?? -1) >= season) continue; const s = w.rep?.slots.find((x) => x.season === season); for (const [id, name, power] of (s?.ids ?? []).slice(0, perLeague)) field.push({ id, name, power, world: w.id }); }
  return field;
};
/** Joga as Copas do Mundo de Clubes pendentes (tamanho e frequência do Conselho) e as competições criadas pelo Conselho. */
export function playCwc(u: Universe): Universe {
  const done = new Set((u.cwc ?? []).map((c) => c.season));
  const ready = (season: number) => !u.worlds.some((w) => w.season <= season); // só quando todas as ligas já jogaram aquele ano
  const allSeasons = [...new Set(u.worlds.flatMap((w) => (w.rep?.slots ?? []).map((s) => s.season)))].sort((a, b) => a - b);
  const editions: CwcEdition[] = [];
  const per = Math.max(1, Math.min(4, Math.round((GOD_CFG.rules.cwcSize || 48) / 16)));
  for (const season of allSeasons) {
    if (done.has(season) || !isCwcYear(season) || !ready(season)) continue;
    const field = slotField(u, season, per);
    if (field.length < 8) continue;
    editions.push(playTournament(field, `cwc:${u.seed ?? u.created}:${season}`, season));
  }
  let next: Universe = editions.length ? { ...u, cwc: [...(u.cwc ?? []), ...editions] } : u;
  for (const c of u.comps ?? []) {
    const res = next.compRes?.[c.id] ?? [];
    const played = new Set(res.map((e) => e.season));
    const fresh: CwcEdition[] = [];
    for (const season of allSeasons) {
      if (season < c.since || (season - c.since) % Math.max(1, c.every) !== 0 || played.has(season) || !ready(season)) continue;
      const field = compField(next, c, season);
      if (field.length < 4) continue;
      fresh.push(playTournament(field, `comp:${c.id}:${u.seed ?? u.created}:${season}`, season));
    }
    if (fresh.length) next = { ...next, compRes: { ...next.compRes, [c.id]: [...res, ...fresh].slice(-100) } };
  }
  return next;
}
function compField(u: Universe, c: CustomComp, season: number): Entrant[] {
  const filter = (w: WorldMeta) => (c.who === 'sul' ? SA.has(w.countryId) : c.who === 'europa' ? !SA.has(w.countryId) : true);
  const all = slotField(u, season, c.who === 'campeoes' ? 1 : 4, filter).sort((a, b) => b.power - a.power);
  let n = 4; while (n * 2 <= Math.min(c.size, all.length)) n *= 2;
  return all.slice(0, n);
}

/* ---------- Rankings do universo inteiro ---------- */
export interface ClubRank { id: string; name: string; world: string; flag: string; v: number; extra?: string }
const allClubs = (u: Universe) => u.worlds.flatMap((w) => (w.rep?.clubs ?? []).map((c) => ({ w, c })));
const cwcTitles = (u: Universe) => { const m = new Map<string, number>(); for (const e of u.cwc ?? []) m.set(`${e.championWorld}|${e.championId}`, (m.get(`${e.championWorld}|${e.championId}`) ?? 0) + 1); return m; };
export function rankings(u: Universe) {
  const cw = cwcTitles(u);
  const rows = allClubs(u).map(({ w, c }) => {
    const t = w.rep?.titles[c[0]] ?? [0, 0, 0];
    const world = cw.get(`${w.id}|${c[0]}`) ?? 0;
    return { id: c[0], name: c[1], world: w.id, flag: w.flag, cash: c[2], debt: c[3], rep: c[4], fans: c[5], stadium: c[6], power: c[7], power0: c[8], rep0: c[9], nat: t[0], cup: t[1], intl: t[2], cwc: world };
  });
  type R = typeof rows[number];
  const pick = (f: (r: R) => number, extra?: (r: R) => string, n = 20): ClubRank[] => [...rows].filter((r) => f(r) > 0).sort((a, b) => f(b) - f(a)).slice(0, n).map((r) => ({ id: r.id, name: r.name, world: r.world, flag: r.flag, v: f(r), extra: extra?.(r) }));
  const histScore = (r: R) => r.nat * 5 + r.cup * 2 + r.intl * 8 + r.cwc * 15;
  return {
    history: pick(histScore, (r) => `${r.nat} ligas · ${r.cup} copas · ${r.intl} internacionais · ${r.cwc} Copas do Mundo`),
    world: pick((r) => Math.round(r.power * 10 + r.rep * 15 + Math.sqrt(r.fans) * 5 + histScore(r) * 0.5), (r) => `força ${r.power} · ${r.rep}★`),
    national: pick((r) => r.nat), continental: pick((r) => r.intl), mundial: pick((r) => r.cwc),
    rich: pick((r) => r.cash), debt: pick((r) => r.debt), reputation: pick((r) => r.rep * 1000 + r.fans, (r) => `${r.rep}★ · torcida ${r.fans}`),
    stadium: pick((r) => r.stadium), evolved: pick((r) => r.power - r.power0, (r) => `força ${r.power0} → ${r.power} · ${r.rep0}★ → ${r.rep}★`),
    nations: [...u.worlds].map((w) => ({ id: w.id, name: `${w.flag} ${w.country}`, world: w.id, flag: w.flag, v: w.rep?.national ?? 0, extra: `${w.rep?.stars ?? 0} estrelas na liga` })).sort((a, b) => b.v - a.v),
  };
}
/** Sequências de títulos de liga (maior número de anos seguidos campeão). */
export function streaks(u: Universe): { name: string; flag: string; n: number; from: number; to: number }[] {
  const out: { name: string; flag: string; n: number; from: number; to: number }[] = [];
  for (const w of u.worlds) {
    let cur = '', n = 0, from = 0;
    for (const [season, champ] of w.rep?.champs ?? []) {
      if (champ && champ === cur) n++; else { if (n >= 2) out.push({ name: cur, flag: w.flag, n, from, to: from + n - 1 }); cur = champ; n = 1; from = season; }
    }
    if (n >= 2) out.push({ name: cur, flag: w.flag, n, from, to: from + n - 1 });
  }
  return out.sort((a, b) => b.n - a.n).slice(0, 20);
}
export const worldName = (u: Universe, id: string) => { const w = u.worlds.find((x) => x.id === id); return w ? `${w.flag} ${w.league}` : id; };
export type { WorldMeta };
