import { fundClub, giveMoney } from './god';
import { setGodConfig } from './godecon';
import { rankings } from './godreport';
import { clearUniverse, getRealm, loadUniverse, loadWorld, saveWorld, setRealm, type Realm, type Universe } from './godstore';
import { createUniverse, metaOf, simulateUniverse, type VerseProgress } from './godverse';

/* =====================================================================
   Realidades paralelas: três universos que nascem iguais (mesma semente) e mudam num ponto.
   A = normal · B = um clube recebe R$ 5 bi · C = todos os clubes brasileiros recebem R$ 500 mi.
   Cada realidade tem os próprios saves (não mexe no seu universo principal).
   ===================================================================== */

export const REALMS: { r: Realm; label: string; desc: string }[] = [
  { r: 'P', label: 'Universo A', desc: 'Normal' },
  { r: 'B', label: 'Universo B', desc: 'Um clube recebe R$ 5 bilhões' },
  { r: 'C', label: 'Universo C', desc: 'Todos os clubes brasileiros recebem R$ 500 milhões' },
];
export const BR_WORLD = 'BR:brasileirao';
export interface RealmSetup { clubB: string; clubName: string; seed: number; years: number }

async function inRealm<T>(r: Realm, f: () => Promise<T>): Promise<T> {
  const prev = getRealm();
  setRealm(r);
  try { return await f(); } finally { setRealm(prev); }
}

/** Cria (ou recria) as três realidades a partir da mesma semente. */
export async function buildRealms(clubB: string, seed: number, onProgress?: (label: string) => void): Promise<RealmSetup | null> {
  let clubName = clubB;
  for (const { r, label } of REALMS) {
    const ok = await inRealm(r, async () => {
      await clearUniverse(await loadUniverse());
      onProgress?.(`${label}: criando ligas…`);
      let u = await createUniverse(undefined, seed);
      const g0 = await loadWorld(BR_WORLD);
      if (!g0) return false;
      let g = g0;
      if (r === 'B') { if (!g.clubs[clubB]) return false; clubName = g.clubs[clubB].name; g = fundClub(g, clubB, 5_000_000_000); }
      if (r === 'C') for (const id of g.divisions.filter((d) => d.format !== 'outside').flatMap((d) => d.clubIds)) g = giveMoney(g, id, 500_000_000);
      await saveWorld(BR_WORLD, g);
      u = { ...u, worlds: u.worlds.map((w) => (w.id === BR_WORLD ? metaOf(w.id, g) : w)), note: JSON.stringify({ clubB, seed }) };
      const { saveUniverse } = await import('./godstore');
      await saveUniverse(u);
      return true;
    });
    if (!ok) return null;
  }
  return { clubB, clubName, seed, years: 0 };
}

/** Simula `years` anos nas três realidades, uma depois da outra (cada uma usa todos os núcleos). */
export async function simulateRealms(years: number, onProgress?: (realm: string, p: VerseProgress) => void, cancelled?: () => boolean): Promise<void> {
  for (const { r, label } of REALMS) {
    if (cancelled?.()) break;
    await inRealm(r, async () => {
      const u = await loadUniverse();
      if (!u) return;
      setGodConfig({ prizes: u.prizes ?? {} });
      await simulateUniverse(u, u.worlds.map((w) => w.id), years, (p) => onProgress?.(label, p), cancelled);
    });
  }
}

export interface RealmSummary {
  r: Realm; label: string; desc: string; years: number;
  titles: { name: string; flag: string; v: number; extra?: string }[];
  gone: string[];
  powers: { name: string; flag: string; v: number; extra?: string }[];
  legends: number;
  bestLeague: { name: string; avg: number }[];
  world: { name: string; flag: string; v: number }[];
  clubB?: { name: string; titles: string; power: number; rep: number; cash: number };
}

export async function compareRealms(): Promise<RealmSummary[]> {
  const out: RealmSummary[] = [];
  for (const { r, label, desc } of REALMS) {
    const u: Universe | null = await inRealm(r, () => loadUniverse());
    if (!u) continue;
    const rk = rankings(u);
    const setup = (() => { try { return JSON.parse(u.note ?? '{}') as { clubB?: string }; } catch { return {}; } })();
    const br = u.worlds.find((w) => w.id === BR_WORLD);
    const cb = setup.clubB ? br?.rep?.clubs.find((c) => c[0] === setup.clubB) : undefined;
    const t = setup.clubB ? br?.rep?.titles[setup.clubB] ?? [0, 0, 0] : [0, 0, 0];
    out.push({
      r, label, desc, years: Math.max(0, ...u.worlds.map((w) => w.years)),
      titles: rk.history.slice(0, 10),
      gone: u.worlds.flatMap((w) => (w.rep?.gone ?? []).map((n) => `${w.flag} ${n}`)),
      powers: rk.evolved.slice(0, 8),
      legends: u.worlds.reduce((a, w) => a + (w.rep?.legends ?? []).filter((l) => l[2] >= 150).length, 0),
      bestLeague: u.worlds.map((w) => { const top = w.clubs.filter((c) => c[2] === 0).map((c) => c[3]); return { name: `${w.flag} ${w.league}`, avg: top.length ? Math.round(top.reduce((a, b) => a + b, 0) / top.length * 10) / 10 : 0 }; }).sort((a, b) => b.avg - a.avg).slice(0, 5),
      world: rk.world.slice(0, 10),
      clubB: cb ? { name: cb[1], titles: `${t[0]} ligas · ${t[1]} copas · ${t[2]} internacionais`, power: cb[7], rep: cb[4], cash: cb[2] } : undefined,
    });
  }
  return out;
}

/** Clubes do Brasil para escolher quem recebe os R$ 5 bi (lê o universo principal ou a realidade B). */
export async function brClubs(): Promise<[string, string][]> {
  const u = await loadUniverse();
  const w = u?.worlds.find((x) => x.id === BR_WORLD);
  return (w?.clubs ?? []).map((c) => [c[0], c[1]] as [string, string]).sort((a, b) => a[1].localeCompare(b[1]));
}
