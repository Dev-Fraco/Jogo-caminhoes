import { useEffect, useState } from 'react';
import type { DB, DeliveryRequest } from './types';
import { setStopLocation } from './store';

/**
 * Endereço → coordenadas, para mostrar as entregas no mapa.
 * Usa o Nominatim (OpenStreetMap, grátis). Regras de uso respeitadas: no máximo 1 busca por segundo
 * e cada endereço é buscado uma vez só (fica guardado no aparelho).
 */
export interface LatLng { lat: number; lng: number }

export const QUIXADA: LatLng = { lat: -4.9708, lng: -39.0153 };

const KEY = 'rap10.geo.v1';
type Cache = Record<string, LatLng | null>;
let cache: Cache = {};
try {
  cache = JSON.parse(localStorage.getItem(KEY) ?? '{}');
} catch {
  cache = {};
}
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* sem espaço: tudo bem, só não guarda */
  }
};

const norm = (q: string) => q.trim().toLowerCase().replace(/\s+/g, ' ');

// fila: uma busca por vez, com 1,1 s entre elas
let chain: Promise<unknown> = Promise.resolve();
const inflight = new Map<string, Promise<LatLng | null>>();

async function fetchOne(q: string): Promise<LatLng | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&accept-language=pt-BR&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(String(res.status));
  const data = (await res.json()) as { lat: string; lon: string }[];
  return data[0] ? { lat: Number(data[0].lat), lng: Number(data[0].lon) } : null;
}

/** Busca um endereço (já com bairro e cidade). `null` = não encontrado. */
export function geocode(query: string): Promise<LatLng | null> {
  const k = norm(query);
  if (!k) return Promise.resolve(null);
  if (k in cache) return Promise.resolve(cache[k]);
  const running = inflight.get(k);
  if (running) return running;
  const p = (chain = chain.then(() => new Promise((r) => setTimeout(r, 1100)))).then(async () => {
    try {
      const v = await fetchOne(query);
      cache[k] = v;
      save();
      return v;
    } catch {
      return null; // sem internet: tenta de novo depois (não guarda)
    } finally {
      inflight.delete(k);
    }
  });
  inflight.set(k, p);
  return p;
}

/** Tenta as buscas em ordem (ex.: rua+bairro, depois só o bairro) e devolve a primeira encontrada. */
export async function geocodeFirst(queries: string[]): Promise<LatLng | null> {
  for (const q of queries) {
    const v = await geocode(q);
    if (v) return v;
  }
  return null;
}

/** "Quixadá - CE" → "Quixadá, CE, Brasil" (formato que o Nominatim entende melhor). */
export const cityQuery = (city: string) => `${city.replace(/\s*-\s*/g, ', ')}, Brasil`;

/** Hook: posição de um endereço (tenta várias formas). Atualiza quando chega a resposta. */
export function useGeocode(queries: (string | undefined | false)[]): LatLng | null {
  const list = queries.filter(Boolean) as string[];
  const key = list.join('|');
  const cached = list.map((q) => cache[norm(q)]).find(Boolean) ?? null;
  const [pos, setPos] = useState<LatLng | null>(cached);
  useEffect(() => {
    let alive = true;
    setPos(cached);
    if (!list.length) return;
    geocodeFirst(list).then((v) => alive && setPos(v));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return pos;
}

/** Hook para vários endereços de uma vez (ex.: as paradas de uma corrida). */
export function useGeocodeMany(items: (string | undefined | false)[][]): (LatLng | null)[] {
  const lists = items.map((qs) => qs.filter(Boolean) as string[]);
  const key = JSON.stringify(lists);
  const fromCache = () => lists.map((qs) => qs.map((q) => cache[norm(q)]).find(Boolean) ?? null);
  const [res, setRes] = useState<(LatLng | null)[]>(fromCache);
  useEffect(() => {
    let alive = true;
    setRes(fromCache());
    Promise.all(lists.map((qs) => geocodeFirst(qs))).then((v) => alive && setRes(v));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return res;
}

/** Buscas para achar um endereço: rua + bairro + cidade; se não achar, o centro do bairro. */
export function addrQueries(db: DB, address: string | undefined, nbId: string | undefined): string[] {
  const city = cityQuery(db.settings.city);
  const nb = db.neighborhoods.find((n) => n.id === nbId)?.name.replace(/^Distrito /, '');
  return [address && `${address}, ${nb ? `${nb}, ` : ''}${city}`, nb && `${nb}, ${city}`].filter(Boolean) as string[];
}

/**
 * Logo depois de chamar o entregador, o aparelho do restaurante acha as entregas no mapa e guarda na corrida.
 * Assim cada endereço é buscado uma vez só, e os entregadores já recebem as posições prontas.
 */
export function locateStops(db: DB, req: DeliveryRequest) {
  for (const s of req.stops) {
    if (typeof s.lat === 'number') continue;
    geocodeFirst(addrQueries(db, s.address, s.neighborhoodId)).then((pos) => pos && setStopLocation(req.id, s.id, pos));
  }
}
