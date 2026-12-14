import type { Courier, DB, DeliveryRequest, Restaurant } from './types';

/**
 * Distribuição automática das corridas ("proximidade"):
 *  1. A corrida é oferecida a UM entregador por vez: o mais perto do restaurante.
 *  2. Ele tem `offerSeconds` para aceitar. Se recusar ou o tempo acabar, vai para o próximo mais perto.
 *  3. Quem já tem corrida só recebe outra (até o limite, padrão 2) se ela COMBINAR com a que ele já leva:
 *     ele ainda não saiu do restaurante, o restaurante é o mesmo (ou fica perto) e as entregas vão para
 *     os mesmos bairros (ou bairros vizinhos).
 *
 * "Perto" usa o GPS do celular do entregador e a localização da loja. Sem GPS, usa os bairros
 * (o último bairro onde o entregador esteve, ou o que ele informou).
 *
 * Tudo aqui é função pura sobre o banco: hoje roda no aparelho; com servidor, roda lá do mesmo jeito.
 */

export const GPS_FRESH_MS = 15 * 60 * 1000;

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const hasPos = (x: { lat?: number; lng?: number }): x is { lat: number; lng: number } => typeof x.lat === 'number' && typeof x.lng === 'number';

export const formatKm = (km: number) => (km < 1 ? `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m` : `${km.toFixed(1).replace('.', ',')} km`);

/** Os bairros são iguais ou vizinhos (a relação vale nos dois sentidos). */
export function nearNeighborhoods(db: DB, a?: string, b?: string): 'mesmo' | 'vizinho' | null {
  if (!a || !b) return null;
  if (a === b) return 'mesmo';
  const na = db.neighborhoods.find((n) => n.id === a);
  const nb = db.neighborhoods.find((n) => n.id === b);
  return na?.neighbors?.includes(b) || nb?.neighbors?.includes(a) ? 'vizinho' : null;
}

const activeList = (db: DB, courierId: string) => db.requests.filter((r) => r.courierId === courierId && (r.status === 'aceita' || r.status === 'coletada'));

/** Onde o entregador está, no melhor palpite: bairro do restaurante para onde já está indo, ou o último bairro. */
function courierNeighborhood(db: DB, c: Courier): string | undefined {
  const going = activeList(db, c.id).find((r) => r.status === 'aceita');
  if (going) return db.restaurants.find((x) => x.id === going.restaurantId)?.neighborhoodId;
  return c.lastNeighborhoodId;
}

/**
 * Distância do entregador até o restaurante. `score` serve para ordenar (km, ou um equivalente por bairro);
 * `label` é o texto que aparece para o entregador e para o dono.
 */
export function courierDistance(db: DB, c: Courier, rest: Restaurant | undefined, now = Date.now()): { score: number; label: string } {
  if (rest && hasPos(rest) && hasPos(c) && c.locAt && now - c.locAt < GPS_FRESH_MS) {
    const km = haversineKm(c, rest);
    return { score: km, label: formatKm(km) };
  }
  const near = nearNeighborhoods(db, courierNeighborhood(db, c), rest?.neighborhoodId);
  if (near === 'mesmo') return { score: 0.8, label: 'mesmo bairro' };
  if (near === 'vizinho') return { score: 2, label: 'bairro vizinho' };
  if (courierNeighborhood(db, c)) return { score: 5, label: '' };
  return { score: 9, label: '' }; // sem nenhuma informação: vai por último
}

/** Restaurantes "perto" um do outro para juntar as retiradas. */
function restaurantsCombine(db: DB, a: Restaurant | undefined, b: Restaurant | undefined): boolean {
  if (!a || !b) return false;
  if (a.id === b.id) return true;
  if (hasPos(a) && hasPos(b)) return haversineKm(a, b) <= db.settings.comboKm;
  return !!nearNeighborhoods(db, a.neighborhoodId, b.neighborhoodId);
}

/**
 * A corrida nova combina com as que o entregador já tem?
 * Retorna `ok` e um texto curto explicando (mostrado na oferta e para o dono).
 */
export function comboCheck(db: DB, courierId: string, req: DeliveryRequest): { ok: boolean; reason: string; withNumber?: number } {
  const mine = activeList(db, courierId).filter((r) => r.id !== req.id);
  const max = db.settings.maxActivePerCourier;
  if (max && mine.length >= max) return { ok: false, reason: `já está com ${mine.length} corrida(s)` };
  if (!mine.length) return { ok: true, reason: '' };
  if (!db.settings.comboEnabled) return { ok: false, reason: 'já está em uma corrida' };
  if (db.couriers.find((c) => c.id === courierId)?.noCombo) return { ok: false, reason: 'pega uma corrida por vez' };
  const rest = db.restaurants.find((x) => x.id === req.restaurantId);
  for (const a of mine) {
    if (a.status !== 'aceita') return { ok: false, reason: 'já saiu para entregar' };
    if (!restaurantsCombine(db, db.restaurants.find((x) => x.id === a.restaurantId), rest)) return { ok: false, reason: 'restaurante fora do caminho' };
    const dests = a.stops.map((s) => s.neighborhoodId);
    const fits = req.stops.every((s) => dests.some((d) => nearNeighborhoods(db, d, s.neighborhoodId)));
    if (!fits) return { ok: false, reason: 'entregas em outra direção' };
  }
  const first = mine[0];
  return { ok: true, reason: first.restaurantId === req.restaurantId ? 'mesmo restaurante e mesma rota' : 'restaurante perto e mesma rota', withNumber: first.number };
}

export interface Candidate {
  courier: Courier;
  score: number;
  distance: string;
  combo: ReturnType<typeof comboCheck>;
}

/** Online, ativo e fora de pausa: pode receber corridas novas. */
export function isPaused(c: Courier, now = Date.now()) {
  return !!c.pauseUntil && c.pauseUntil > now;
}
export function canReceive(c: Courier, now = Date.now()) {
  return c.active && c.online && !isPaused(c, now);
}

/** Passa do limite de distância que o próprio entregador escolheu? (só quando a distância é medida pelo GPS) */
function beyondMaxKm(db: DB, c: Courier, req: DeliveryRequest, now: number) {
  if (!c.maxKm) return false;
  const rest = db.restaurants.find((x) => x.id === req.restaurantId);
  if (!(rest && hasPos(rest) && hasPos(c) && c.locAt && now - c.locAt < GPS_FRESH_MS)) return false;
  return haversineKm(c, rest) > c.maxKm;
}

/** Entregadores que podem receber a corrida, do mais perto para o mais longe. */
export function rankCouriers(db: DB, req: DeliveryRequest, now = Date.now(), busyWithOffer = new Set<string>()): Candidate[] {
  const rest = db.restaurants.find((x) => x.id === req.restaurantId);
  const declined = new Set((req.declines ?? []).map((d) => d.courierId));
  const lastDone = (id: string) => db.requests.find((r) => r.courierId === id && r.status === 'entregue')?.history.slice(-1)[0]?.at ?? 0;
  return db.couriers
    .filter((c) => canReceive(c, now) && !declined.has(c.id) && !busyWithOffer.has(c.id) && !beyondMaxKm(db, c, req, now))
    .map((c) => ({ courier: c, ...courierDistance(db, c, rest, now), combo: comboCheck(db, c.id, req) }))
    .filter((x) => x.combo.ok)
    .map(({ courier, score, label, combo }) => ({ courier, score, distance: label, combo }))
    // mais perto primeiro; empate: quem está há mais tempo sem corrida
    .sort((a, b) => a.score - b.score || lastDone(a.courier.id) - lastDone(b.courier.id));
}

/**
 * Avança a distribuição: vence ofertas sem resposta e oferece as corridas livres ao próximo mais perto.
 * Muda `d` no lugar e devolve textos para o registro de atividades (vazio = nada mudou).
 */
export function runDispatch(d: DB, now = Date.now()): string[] {
  const logs: string[] = [];
  const waiting = d.requests
    .filter((r) => r.status === 'aguardando' && !r.courierId)
    .sort((a, b) => a.createdAt - b.createdAt || a.number - b.number);
  if (d.settings.dispatchMode !== 'proximidade') {
    for (const r of waiting) if (r.offer) { r.offer = undefined; logs.push(''); }
    return logs;
  }
  const name = (id: string) => d.couriers.find((c) => c.id === id)?.name ?? 'entregador';
  const holding = new Set<string>(); // entregador com oferta na tela: uma de cada vez
  // 1º: ofertas em andamento (vencidas passam adiante; as válidas seguram o entregador)
  for (const r of waiting) {
    if (!r.offer) continue;
    const c = d.couriers.find((x) => x.id === r.offer!.courierId);
    if (now - r.offer.at >= d.settings.offerSeconds * 1000) {
      (r.declines ??= []).push({ courierId: r.offer.courierId, at: now, reason: 'tempo' });
      logs.push(`Corrida #${r.number}: ${name(r.offer.courierId)} não respondeu`);
      r.offer = undefined;
    } else if (!c || !canReceive(c, now) || beyondMaxKm(d, c, r, now) || holding.has(c.id) || !comboCheck(d, c.id, r).ok) {
      r.offer = undefined; // ficou offline, pegou outra… passa adiante sem contar como recusa
      logs.push('');
    } else holding.add(c.id);
  }
  // 2º: corridas sem oferta vão para o mais perto disponível (a mais antiga escolhe primeiro)
  for (const r of waiting) {
    if (r.offer) continue;
    const best = rankCouriers(d, r, now, holding)[0];
    if (best) {
      r.offer = { courierId: best.courier.id, at: now, distance: best.distance };
      holding.add(best.courier.id);
      logs.push(`Corrida #${r.number} oferecida a ${best.courier.name}${best.distance ? ` (${best.distance})` : ''}`);
    }
  }
  return logs;
}

/** Lê "lat, lng" ou um link do Google Maps (…@-4.97,-39.01… / ?q=-4.97,-39.01). */
export function parseLatLng(text: string): { lat: number; lng: number } | null {
  const m = text.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}
