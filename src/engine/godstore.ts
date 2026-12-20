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
export interface WorldMeta { id: string; countryId: string; leagueId: string; country: string; league: string; flag: string; season: number; years: number; clubs: ClubRow[]; divisions: string[] }
export interface Universe { v: 1; created: number; worlds: WorldMeta[] }

export const loadUniverse = async (): Promise<Universe | null> => { const s = await get('universe'); try { return s ? (JSON.parse(s) as Universe) : null; } catch { return null; } };
export const saveUniverse = (u: Universe | null) => put('universe', u ? JSON.stringify(u) : null);
export async function loadWorld(id: string): Promise<GameState | null> {
  const s = await get(`w:${id}`);
  if (!s) return null;
  const j = decompress(s);
  try { return j ? (JSON.parse(j) as GameState) : null; } catch { return null; }
}
export const saveWorld = (id: string, g: GameState | null) => put(`w:${id}`, g ? compress(JSON.stringify(g)) : null);
/** Apaga o universo inteiro. */
export async function clearUniverse(u: Universe | null) {
  for (const w of u?.worlds ?? []) await saveWorld(w.id, null);
  await saveUniverse(null);
}
