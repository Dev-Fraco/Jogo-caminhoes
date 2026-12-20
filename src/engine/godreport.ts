import { anyClubName } from './market';
import { clubPower } from './god';
import { fansOf, isCwcYear } from './godecon';
import { marketValue } from './aisales';
import { stadiumOfClub } from './god';
import { hashString, makeRng } from './rng';
import type { CwcEdition, Universe, WorldMeta, WorldReport } from './godstore';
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
  const gone = Object.entries(g.godStart ?? {}).filter(([id]) => !pyramid.includes(id)).map(([id, v]) => g.clubs[id]?.name ?? v[2]);
  const best = (g.godBest ?? []).map((b) => ({ season: b.season, rows: b.rows.slice(0, 5).map((r) => [r[0], nm(r[1]), r[2], r[3]] as [string, string, number, string]) }));
  const top23 = players.map((x) => x.p.strength).sort((a, b) => b - a).slice(0, 23);
  return {
    champs, scorers: scorers.slice(-400), best: best.slice(-100), clubs, top: (g.godTop ?? []).slice(0, 20), expensive, coaches, legends, gone, slots: g.godSlots ?? [], titles,
    stars: players.filter((x) => x.p.star).length, national: top23.length ? Math.round(top23.reduce((a, b) => a + b, 0) / top23.length * 10) / 10 : 0,
  };
}

/* ---------- Copa do Mundo de Clubes: 48 clubes (3 por liga), a cada 4 anos ---------- */
/** Joga as edições ainda não disputadas com os clubes classificados de cada liga (força do elenco no ano da Copa). */
export function playCwc(u: Universe): Universe {
  const done = new Set((u.cwc ?? []).map((c) => c.season));
  const seasons = new Set<number>();
  for (const w of u.worlds) for (const s of w.rep?.slots ?? []) if (!done.has(s.season) && isCwcYear(s.season)) seasons.add(s.season);
  const editions: CwcEdition[] = [];
  for (const season of [...seasons].sort((a, b) => a - b)) {
    // só disputa quando todas as ligas já jogaram aquele ano
    if (u.worlds.some((w) => w.season <= season)) continue;
    const field: { id: string; name: string; power: number; world: string }[] = [];
    for (const w of u.worlds) { const s = w.rep?.slots.find((x) => x.season === season); for (const [id, name, power] of s?.ids ?? []) field.push({ id, name, power, world: w.id }); }
    if (field.length < 8) continue;
    const rng = makeRng(hashString(`cwc:${u.seed ?? u.created}:${season}`));
    const play = (a: typeof field[number], b: typeof field[number], ko: boolean): [number, number, string?] => {
      const diff = (a.power - b.power) / 6;
      const ga = Math.max(0, Math.round(1.3 + diff * 0.5 + (rng() - 0.5) * 2.4)), gb = Math.max(0, Math.round(1.3 - diff * 0.5 + (rng() - 0.5) * 2.4));
      if (!ko || ga !== gb) return [ga, gb];
      return [ga, gb, rng() < 0.5 + diff * 0.08 ? a.id : b.id];
    };
    // fase de grupos: grupos de 4 (os 2 melhores avançam), sorteio com cabeças de chave pela força
    const pots = [...field].sort((a, b) => b.power - a.power);
    const nG = Math.floor(pots.length / 4);
    const groups: { name: string; teams: typeof field; pts: Map<string, number> }[] = Array.from({ length: nG }, (_, i) => ({ name: String.fromCharCode(65 + i), teams: [], pts: new Map() }));
    pots.slice(0, nG * 4).forEach((t, i) => { const pot = Math.floor(i / nG); const order = groups.map((_, k) => k).sort(() => rng() - 0.5); const gi = order.find((k) => groups[k].teams.length === pot) ?? (i % nG); groups[gi].teams.push(t); });
    for (const gr of groups) for (let i = 0; i < gr.teams.length; i++) for (let j = i + 1; j < gr.teams.length; j++) {
      const [a, b] = [gr.teams[i], gr.teams[j]]; const [x, y] = play(a, b, false);
      gr.pts.set(a.id, (gr.pts.get(a.id) ?? 0) + (x > y ? 3 : x === y ? 1 : 0) + x * 0.01); gr.pts.set(b.id, (gr.pts.get(b.id) ?? 0) + (y > x ? 3 : x === y ? 1 : 0) + y * 0.01);
    }
    let alive = groups.flatMap((gr) => [...gr.teams].sort((a, b) => (gr.pts.get(b.id) ?? 0) - (gr.pts.get(a.id) ?? 0)).slice(0, 2));
    // completa uma chave de potência de 2 com os melhores terceiros (ou corta os piores)
    let size = 1; while (size * 2 <= alive.length) size *= 2;
    alive = alive.sort((a, b) => b.power - a.power).slice(0, size).sort(() => rng() - 0.5);
    const ko: CwcEdition['ko'] = [];
    const roundName = (n: number) => (n === 2 ? 'Final' : n === 4 ? 'Semifinal' : n === 8 ? 'Quartas' : n === 16 ? 'Oitavas' : `${n} clubes`);
    let semis: string[] = [], vice = alive[0];
    while (alive.length > 1) {
      const next: typeof field = []; const games: CwcEdition['ko'][number]['games'] = [];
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
    editions.push({ season, championId: champ.id, champion: champ.name, championWorld: champ.world, vice: vice.name, viceWorld: vice.world, semis, clubs: field.length,
      groups: groups.map((gr) => ({ name: gr.name, rows: [...gr.teams].sort((a, b) => (gr.pts.get(b.id) ?? 0) - (gr.pts.get(a.id) ?? 0)).map((t) => [t.name, t.world, Math.floor(gr.pts.get(t.id) ?? 0)] as [string, string, number]) })), ko });
  }
  return editions.length ? { ...u, cwc: [...(u.cwc ?? []), ...editions] } : u;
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
