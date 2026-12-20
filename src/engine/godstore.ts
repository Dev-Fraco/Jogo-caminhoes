import { compress, decompress } from './lzstore';
import type { GameState } from './types';

/**
 * Armazenamento do Modo Deus: um mundo por liga, comprimido, no IndexedDB (cabe dezenas de MB no celular).
 * Sem IndexedDB (testes, navegador antigo) usa um Map em memória e tenta o localStorage.
 */
const DB = 'vrfc-god', STORE = 'kv';
const mem = new Map<string, string>();

function idb(): Promise<IDBDatabase | null> {
  return new Promise((res) => {
    try {
      if (typeof indexedDB === 'undefined') return res(null);
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch { res(null); }
  });
}
let dbp: Promise<IDBDatabase | null> | null = null;
const db = () => (dbp ??= idb());

/** Realidade (universo paralelo): A usa as chaves de sempre; B e C têm saves próprios. */
export type Realm = 'A' | 'P' | 'B' | 'C';
let REALM: Realm = 'A';
export const setRealm = (r: Realm) => { REALM = r; };
export const getRealm = () => REALM;
const k = (key: string) => (REALM === 'A' ? key : `${REALM}:${key}`);
async function put(key: string, val: string | null): Promise<boolean> {
  const d = await db();
  if (!d) {
    if (val === null) mem.delete(key); else mem.set(key, val);
    try { if (val === null) localStorage.removeItem(`${DB}:${key}`); else localStorage.setItem(`${DB}:${key}`, val); } catch { /* sem espaço: fica só na memória */ }
    return true;
  }
  return new Promise((res) => {
    try {
      const tx = d.transaction(STORE, 'readwrite');
      if (val === null) tx.objectStore(STORE).delete(key); else tx.objectStore(STORE).put(val, key);
      tx.oncomplete = () => res(true);
      tx.onerror = () => res(false);
      tx.onabort = () => res(false);
    } catch { res(false); }
  });
}
async function get(key: string): Promise<string | null> {
  const d = await db();
  if (!d) { if (mem.has(key)) return mem.get(key)!; try { return localStorage.getItem(`${DB}:${key}`); } catch { return null; } }
  return new Promise((res) => {
    try {
      const r = d.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      r.onsuccess = () => res((r.result as string | undefined) ?? null);
      r.onerror = () => res(null);
    } catch { res(null); }
  });
}

/** Ficha leve de cada clube de um mundo (para listar e trocar clubes entre países sem abrir todos os mundos). */
export type ClubRow = [id: string, name: string, divIndex: number, power: number];
export interface WorldMeta { id: string; countryId: string; leagueId: string; country: string; league: string; flag: string; season: number; years: number; clubs: ClubRow[]; divisions: string[]; rep?: WorldReport }
/** Uma edição da Copa do Mundo de Clubes (48 clubes, 3 por liga). */
export interface CwcEdition { season: number; championId: string; champion: string; championWorld: string; vice: string; viceWorld: string; semis: string[]; clubs: number; groups: { name: string; rows: [string, string, number][] }[]; ko: { round: string; games: [string, string, number, number, string?][] }[] }
/** Competição criada pelo Conselho Mundial. */
export interface CustomComp { id: string; name: string; every: number; size: number; prize: number; who: 'ranking' | 'campeoes' | 'sul' | 'europa'; since: number }
export interface Universe {
  v: 1; created: number; worlds: WorldMeta[]; seed?: number; prizes?: Record<string, number>; cwc?: CwcEdition[]; realm?: Realm; note?: string;
  /** Conselho Mundial: regras, economia de cada país, histórico de decisões, competições criadas e seus resultados, ligas excluídas da Copa (até a temporada). */
  rules?: Partial<import('./godecon').GodRules>; econ?: Record<string, Partial<import('./godecon').CountryEcon>>;
  ruleLog?: [number, string][]; comps?: CustomComp[]; compRes?: Record<string, CwcEdition[]>; cwcBan?: Record<string, number>;
}
/** Resumo de um mundo para relatórios e rankings (sem abrir o save inteiro). */
export interface WorldReport {
  /** por temporada: [temporada, campeão da liga, copa, continental (nome da competição: campeão)] */
  champs: [number, string, string, string][];
  /** artilheiros: [temporada, competição, jogador, clube, gols] */
  scorers: [number, string, string, string, number][];
  best: { season: number; rows: [string, string, number, string][] }[];
  /** [id, nome, caixa, dívida, reputação, torcida, estádio, força, força inicial, reputação inicial] */
  clubs: [string, string, number, number, number, number, number, number, number, number][];
  top: [number, string, string, string, number][];
  expensive: [string, string, number, number][];
  coaches: [string, number, string][];
  legends: [string, string, number, number][];
  gone: string[];
  slots: { season: number; ids: [string, string, number][] }[];
  titles: Record<string, [number, number, number]>;
  stars: number;
  national: number;
  /** presidentes: [clube, nome do clube, presidente, idade, desde, traços dominantes, inteligência, aprovação, governança, títulos, dono] */
  pres?: [string, string, string, number, number, string, number, number, string, number, string][];
  /** últimas decisões dos presidentes */
  dec?: import('./godpres').Decision[];
  /** economia: [PIB índice, crescimento, inflação, câmbio, moeda] */
  econ?: [number, number, number, number, string];
  /** donos: [clube, nome do clube, dono, tipo, participação, aportado, retirado, rede] */
  owners?: [string, string, string, string, number, number, number, string][];
  life?: [number, string, string][];
  stats?: [number, number, number, number, number, number][];
}

export const loadUniverse = async (): Promise<Universe | null> => { const s = await get(k('universe')); try { return s ? (JSON.parse(s) as Universe) : null; } catch { return null; } };
export const saveUniverse = (u: Universe | null) => put(k('universe'), u ? JSON.stringify(u) : null);
export async function loadWorld(id: string): Promise<GameState | null> {
  const s = await get(k(`w:${id}`));
  if (!s) return null;
  const j = decompress(s);
  try { return j ? (JSON.parse(j) as GameState) : null; } catch { return null; }
}
export const saveWorld = (id: string, g: GameState | null) => put(k(`w:${id}`), g ? compress(JSON.stringify(g)) : null);
/** Apaga o universo inteiro. */
export async function clearUniverse(u: Universe | null) {
  for (const w of u?.worlds ?? []) await saveWorld(w.id, null);
  await saveUniverse(null);
}
