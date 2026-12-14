import { useSyncExternalStore } from 'react';
import type { Audience, Courier, DeclineReason, DB, DeliveryRequest, Neighborhood, ProblemReason, RequestStatus, Restaurant, Role, Settings, Settlement, Stop, User } from './types';
import { canEditValues, canTransition, courierPayFor, stopDone, sumFees } from './logic';
import { quixadaNeighborhoods, seedDB } from './seed';
import { comboCheck, runDispatch } from './dispatch';

/**
 * Banco de dados LOCAL (fica no aparelho, no localStorage).
 * Serve para testar o app inteiro hoje. Para vários celulares conversarem entre si
 * (restaurante ↔ entregador ↔ dono) este arquivo é trocado por um servidor online
 * (ex.: Supabase/Firebase) mantendo as mesmas funções — as telas não mudam.
 */
const KEY = 'rap10.db.v2';
const mem = new Map<string, string>();
const storage = {
  get: (k: string) => (typeof localStorage !== 'undefined' ? localStorage.getItem(k) : mem.get(k) ?? null),
  set: (k: string, v: string) => (typeof localStorage !== 'undefined' ? localStorage.setItem(k, v) : void mem.set(k, v)),
};

function load(): DB {
  try {
    const raw = storage.get(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DB;
      if (parsed && parsed.version === 2) return migrate(parsed);
    }
  } catch {
    /* dado corrompido: volta para a demonstração */
  }
  return seedDB();
}

/** Ajusta dados salvos por versões anteriores do app. */
function migrate(d: DB): DB {
  const s = d.settings as DB['settings'] & { courierSharePct?: number };
  if (!s.courierPayMode) {
    s.courierPayMode = s.courierSharePct !== undefined ? 'percentual' : 'manual';
    s.courierPayValue = s.courierSharePct ?? 0;
    delete s.courierSharePct;
  }
  s.collectedGoesTo ??= 'a_definir';
  s.minFee ??= 0;
  d.prices ??= {};
  d.settlements ??= [];
  d.notices ??= [];
  s.closedMessage ??= 'O Rap10 está fechado no momento. Voltamos em breve!';
  // Distribuição por proximidade (pedido do dono): vira o padrão; limite padrão de 2 corridas que combinem.
  if (s.offerSeconds === undefined) {
    if (!s.dispatchMode || (s.dispatchMode as string) === 'todos') s.dispatchMode = 'proximidade';
    if (!s.maxActivePerCourier || s.maxActivePerCourier === 3) s.maxActivePerCourier = 2;
    s.offerSeconds = 45;
  }
  s.comboEnabled ??= true;
  s.comboKm ??= 1;
  s.maxActivePerCourier ??= 2;
  s.lateMinutes ??= 5;
  s.maintenance ??= false;
  s.maintenanceMessage ??= 'App em manutenção. Volte em alguns minutos.';
  // Dados de demonstração antigos (bairros genéricos) → bairros de Quixadá
  if (d.neighborhoods.some((n) => n.name === 'Jardim América')) {
    d.neighborhoods = quixadaNeighborhoods();
    d.restaurants.forEach((r) => (r.neighborhoodId = 'centro'));
    if (s.city === 'Minha Cidade') s.city = 'Quixadá - CE';
  }
  return d;
}

let db: DB = load();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const getDB = () => db;
export function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
export const useDB = () => useSyncExternalStore(subscribe, getDB);

// Outra aba do mesmo navegador mudou os dados: atualiza esta (permite testar restaurante e entregador lado a lado).
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY && e.newValue) {
      try {
        db = JSON.parse(e.newValue);
        emit();
      } catch {
        /* ignora */
      }
    }
  });
}

let actorId: string | undefined;
export const setActor = (id: string | undefined) => (actorId = id);

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

function update(fn: (d: DB) => void, log?: string) {
  const next = structuredClone(db);
  fn(next);
  // Toda mudança pode liberar/ocupar entregadores: a distribuição automática anda junto.
  commit(next, [log ?? '', ...runDispatch(next, Date.now())]);
}

function commit(next: DB, logs: string[]) {
  for (const text of logs.filter(Boolean)) next.logs.unshift({ id: uid(), at: Date.now(), userId: actorId, text });
  next.logs = next.logs.slice(0, 1000);
  db = next;
  try {
    storage.set(KEY, JSON.stringify(db));
  } catch {
    alert('Memória do aparelho cheia: exporte um backup e limpe pedidos antigos.');
  }
  emit();
}

function upsert<T extends { id: string }>(arr: T[], item: T) {
  const i = arr.findIndex((x) => x.id === item.id);
  if (i >= 0) arr[i] = item;
  else arr.push(item);
}

// ---------- Sessão (por aba: dá para abrir uma aba como restaurante e outra como entregador) ----------

const SKEY = 'rap10.session';
export interface Session {
  userId: string;
  adminId?: string; // quando o ADM está "entrando como" outro usuário
}
export function getSession(): Session | null {
  try {
    return JSON.parse(sessionStorage.getItem(SKEY) ?? 'null');
  } catch {
    return null;
  }
}
export function saveSession(s: Session | null) {
  if (s) sessionStorage.setItem(SKEY, JSON.stringify(s));
  else sessionStorage.removeItem(SKEY);
}

export function login(loginName: string, pin: string): User | string {
  const u = db.users.find((x) => x.login === loginName.trim().toLowerCase());
  if (!u || u.pin !== pin.trim()) return 'Usuário ou senha incorretos';
  if (!u.active) return 'Este acesso está desativado. Fale com o Rap10.';
  if (db.settings.maintenance && u.role !== 'adm') return db.settings.maintenanceMessage || 'App em manutenção.';
  return u;
}

export function loginTaken(loginName: string, exceptUserId?: string) {
  const l = loginName.trim().toLowerCase();
  return db.users.some((u) => u.login === l && u.id !== exceptUserId);
}

// ---------- Corridas ----------

export interface NewRequest {
  restaurantId: string;
  stops: Stop[];
  readyInMin: number;
  notes: string;
  courierPay?: number; // dono/ADM pode definir na hora; senão vale a regra das configurações
}

export function createRequest(input: NewRequest): DeliveryRequest {
  const r = db.restaurants.find((x) => x.id === input.restaurantId);
  const fee = sumFees(input.stops);
  const { courierPay, ...rest } = input;
  const req: DeliveryRequest = {
    ...rest,
    id: uid(),
    number: db.nextNumber,
    status: 'aguardando',
    fee,
    courierPay: courierPay ?? courierPayFor(input.stops, db.settings),
    history: [{ status: 'aguardando', at: Date.now(), by: actorId }],
    createdAt: Date.now(),
  };
  update((d) => {
    d.requests.unshift(req);
    d.nextNumber++;
  }, `Corrida #${req.number} chamada (${r?.name ?? '?'}, ${input.stops.length} entrega(s))`);
  return req;
}

const find = (d: DB, id: string) => d.requests.find((y) => y.id === id)!;

export function setStatus(id: string, to: RequestStatus, role: Role, reason?: string): boolean {
  const r = db.requests.find((x) => x.id === id);
  if (!r || !canTransition(r, to, role)) return false;
  if (to === 'aceita' && !r.courierId) return false; // precisa de entregador
  update((d) => {
    const x = find(d, id);
    x.status = to;
    if (to === 'cancelada') x.cancelReason = reason || 'Sem motivo informado';
    if (to === 'aguardando' && x.courierId) {
      (x.declines ??= []).push({ courierId: x.courierId, at: Date.now(), reason: 'desistiu' }); // não volta para ele
      x.courierId = undefined;
      x.arrivedAt = undefined;
      x.pickup = undefined;
    }
    if (to === 'cancelada') x.offer = undefined;
    if (to === 'entregue') x.stops.forEach((s) => (s.deliveredAt ??= Date.now()));
    x.history.push({ status: to, at: Date.now(), by: actorId, note: reason });
  }, `Corrida #${r.number}: ${r.status} → ${to}${reason ? ` (${reason})` : ''}`);
  return true;
}

/**
 * Roda a distribuição automática (ofertas que venceram passam para o próximo).
 * Os aparelhos abertos chamam a cada poucos segundos; só grava se algo mudou.
 */
export function tickDispatch(now = Date.now()) {
  const next = structuredClone(db);
  const logs = runDispatch(next, now);
  if (logs.length) commit(next, logs);
}

/** Entregador aceita uma corrida livre. Falha se outro pegou antes. */
export function takeRequest(id: string, courierId: string): boolean {
  const r = db.requests.find((x) => x.id === id);
  if (!r || r.status !== 'aguardando' || r.courierId) return false;
  if (db.settings.dispatchMode === 'dono') return false; // só o dono distribui
  if (db.settings.dispatchMode === 'proximidade' && r.offer?.courierId !== courierId) return false; // está oferecida a outro
  if (!comboCheck(db, courierId, r).ok) return false; // limite de corridas / segunda corrida não combina
  const c = db.couriers.find((x) => x.id === courierId);
  update((d) => {
    const x = find(d, id);
    if (x.courierId !== courierId) { x.pickup = undefined; x.arrivedAt = undefined; }
    x.courierId = courierId;
    x.offer = undefined;
    x.status = 'aceita';
    x.history.push({ status: 'aceita', at: Date.now(), by: actorId });
  }, `Corrida #${r.number}: ${c?.name ?? 'entregador'} aceitou`);
  return true;
}

/** Dono/ADM escolhe (ou tira) o entregador. */
export function assignCourier(id: string, courierId: string | undefined) {
  const r = db.requests.find((x) => x.id === id);
  if (!r || !['aguardando', 'aceita', 'coletada'].includes(r.status)) return;
  const c = db.couriers.find((x) => x.id === courierId);
  update((d) => {
    const x = find(d, id);
    x.courierId = courierId;
    x.offer = undefined;
    if (courierId && x.status === 'aguardando') {
      x.status = 'aceita';
      x.history.push({ status: 'aceita', at: Date.now(), by: actorId });
    }
    if (!courierId && x.status === 'aceita') {
      x.status = 'aguardando';
      x.history.push({ status: 'aguardando', at: Date.now(), by: actorId });
    }
  }, `Corrida #${r.number}: entregador ${c ? c.name : 'removido'}`);
}

/** Dono/ADM ajusta o valor de cada entrega e o pagamento do entregador. */
export function editValues(id: string, role: Role, stopFees: Record<string, number>, courierPay: number): boolean {
  const r = db.requests.find((x) => x.id === id);
  if (!r || !canEditValues(role) || r.status === 'cancelada') return false;
  update((d) => {
    const x = find(d, id);
    x.stops.forEach((s) => (s.fee = stopFees[s.id] ?? s.fee));
    x.fee = sumFees(x.stops);
    x.courierPay = courierPay;
  }, `Corrida #${r.number}: valores alterados (corrida ${(sumFees(r.stops.map((s) => ({ ...s, fee: stopFees[s.id] ?? s.fee }))) / 100).toFixed(2)}, entregador ${(courierPay / 100).toFixed(2)})`);
  return true;
}

/** Restaurante avisa que o pedido ficou pronto. */
export function markReady(id: string) {
  const r = db.requests.find((x) => x.id === id);
  if (!r || r.readyAt || !['aguardando', 'aceita'].includes(r.status)) return;
  update((d) => {
    find(d, id).readyAt = Date.now();
  }, `Corrida #${r.number}: pedido pronto`);
}

/** Entregador avisa que chegou no restaurante. */
export function markArrived(id: string) {
  const r = db.requests.find((x) => x.id === id);
  if (!r || r.arrivedAt || r.status !== 'aceita') return;
  update((d) => {
    const x = find(d, id);
    x.arrivedAt = Date.now();
    const c = d.couriers.find((y) => y.id === x.courierId);
    const nb = d.restaurants.find((y) => y.id === x.restaurantId)?.neighborhoodId;
    if (c && nb) c.lastNeighborhoodId = nb;
  }, `Corrida #${r.number}: entregador chegou no restaurante`);
}

/**
 * Confirmação da retirada. O entregador confirma que pegou os pedidos e o restaurante confirma que entregou;
 * a corrida só sai para entrega (coletada) quando os dois confirmaram. Devolve true se liberou agora.
 */
export function confirmPickup(id: string, side: 'entregador' | 'restaurante'): boolean {
  const r = db.requests.find((x) => x.id === id);
  if (!r || r.status !== 'aceita' || !r.courierId) return false;
  const now = Date.now();
  const both = side === 'entregador' ? !!r.pickup?.restaurantAt : !!r.pickup?.courierAt;
  const courier = db.couriers.find((c) => c.id === r.courierId)?.name ?? 'entregador';
  update((d) => {
    const x = find(d, id);
    x.pickup ??= {};
    if (side === 'entregador') { x.pickup.courierAt ??= now; x.arrivedAt ??= now; }
    else { x.pickup.restaurantAt ??= now; x.readyAt ??= now; }
    if (x.pickup.courierAt && x.pickup.restaurantAt) {
      x.status = 'coletada';
      x.history.push({ status: 'coletada', at: now, by: actorId, note: 'retirada confirmada pelo entregador e pelo restaurante' });
    }
  }, both
    ? `Corrida #${r.number}: retirada confirmada pelos dois, saiu para entrega`
    : side === 'entregador' ? `Corrida #${r.number}: ${courier} diz que pegou os pedidos (aguardando o restaurante)` : `Corrida #${r.number}: restaurante liberou a retirada`);
  return both;
}

/** Desfaz uma confirmação de retirada (o restaurante diz que ainda não entregou, ou o entregador se enganou). */
export function undoPickup(id: string, side: 'entregador' | 'restaurante') {
  const r = db.requests.find((x) => x.id === id);
  if (!r || r.status !== 'aceita' || !r.pickup) return;
  update((d) => {
    const x = find(d, id);
    if (!x.pickup) return;
    if (side === 'entregador') x.pickup.courierAt = undefined;
    else x.pickup.restaurantAt = undefined;
  }, `Corrida #${r.number}: confirmação de retirada desfeita (${side})`);
}

/** Entregador informa uma ocorrência numa parada (ou limpa com reason undefined). */
export function reportProblem(id: string, stopId: string, reason: ProblemReason | undefined, note = '') {
  const r = db.requests.find((x) => x.id === id);
  if (!r) return;
  update((d) => {
    const s = find(d, id).stops.find((y) => y.id === stopId);
    if (s) s.problem = reason ? { reason, note, at: Date.now() } : undefined;
  }, `Corrida #${r.number}: ${reason ? `ocorrência (${reason}${note ? `: ${note}` : ''})` : 'ocorrência resolvida'}`);
}

/** Entregador devolveu o pedido de uma parada ao restaurante. */
export function returnStop(id: string, stopId: string) {
  const r = db.requests.find((x) => x.id === id);
  if (!r || r.status !== 'coletada') return;
  update((d) => {
    const x = find(d, id);
    const s = x.stops.find((y) => y.id === stopId);
    if (s && !stopDone(s)) s.returnedAt = Date.now();
    if (x.stops.every(stopDone)) {
      x.status = 'entregue';
      x.history.push({ status: 'entregue', at: Date.now(), by: actorId, note: 'com devolução' });
    }
  }, `Corrida #${r.number}: pedido devolvido ao restaurante`);
}

/** Restaurante avalia o entregador de uma corrida concluída. */
export function rateRequest(id: string, stars: number, comment: string) {
  const r = db.requests.find((x) => x.id === id);
  if (!r || r.status !== 'entregue') return;
  update((d) => {
    find(d, id).rating = { stars: Math.min(5, Math.max(1, stars)), comment, at: Date.now() };
  }, `Corrida #${r.number}: avaliação ${stars}★`);
}

/** Entregador marca uma parada como entregue; na última a corrida termina. */
export function deliverStop(id: string, stopId: string): boolean {
  const r = db.requests.find((x) => x.id === id);
  if (!r || r.status !== 'coletada') return false;
  update((d) => {
    const x = find(d, id);
    const s = x.stops.find((y) => y.id === stopId);
    if (s && !s.deliveredAt) s.deliveredAt = Date.now();
    const c = d.couriers.find((y) => y.id === x.courierId);
    if (c && s?.neighborhoodId) c.lastNeighborhoodId = s.neighborhoodId; // sem GPS: sabemos onde ele está
    if (x.stops.every(stopDone)) {
      x.status = 'entregue';
      x.history.push({ status: 'entregue', at: Date.now(), by: actorId });
    }
  }, `Corrida #${r.number}: entrega ${r.stops.findIndex((y) => y.id === stopId) + 1} feita`);
  return true;
}

/** Guarda a posição (no mapa) de uma parada, achada pelo endereço. Não entra no registro de atividades. */
export function setStopLocation(id: string, stopId: string, pos: { lat: number; lng: number }) {
  if (!db.requests.some((x) => x.id === id)) return;
  update((d) => {
    const s = find(d, id).stops.find((y) => y.id === stopId);
    if (s) Object.assign(s, pos);
  });
}

/** Entregador recusou a oferta (ou deixou o tempo acabar): passa para o próximo mais perto. */
export function declineOffer(id: string, courierId: string, reason: DeclineReason = 'recusou') {
  const r = db.requests.find((x) => x.id === id);
  if (!r || r.offer?.courierId !== courierId) return;
  const c = db.couriers.find((x) => x.id === courierId);
  update((d) => {
    const x = find(d, id);
    x.offer = undefined;
    (x.declines ??= []).push({ courierId, at: Date.now(), reason });
  }, `Corrida #${r.number}: ${c?.name ?? 'entregador'} ${reason === 'tempo' ? 'não respondeu' : 'recusou'}`);
}

/** Dono: oferecer de novo a quem já recusou (ex.: todos recusaram). */
export function resetOffers(id: string) {
  const r = db.requests.find((x) => x.id === id);
  if (!r || r.status !== 'aguardando') return;
  update((d) => {
    const x = find(d, id);
    x.declines = [];
    x.offer = undefined;
  }, `Corrida #${r.number}: oferecida de novo a todos`);
}

/** Posição do GPS do entregador (o app manda enquanto ele está online). */
export function setCourierLocation(courierId: string, lat: number, lng: number) {
  update((d) => {
    const c = d.couriers.find((x) => x.id === courierId);
    if (c) Object.assign(c, { lat, lng, locAt: Date.now() });
  });
}

/** Entregador sem GPS informa em que bairro está. */
export function setCourierNeighborhood(courierId: string, neighborhoodId: string | undefined) {
  update((d) => {
    const c = d.couriers.find((x) => x.id === courierId);
    if (c) c.lastNeighborhoodId = neighborhoodId;
  });
}

/** Localização da loja (o restaurante salva estando na loja, ou o dono cola do Google Maps). */
export function setRestaurantLocation(restaurantId: string, pos: { lat: number; lng: number } | null) {
  const r = db.restaurants.find((x) => x.id === restaurantId);
  if (!r) return;
  update((d) => {
    const x = d.restaurants.find((y) => y.id === restaurantId)!;
    x.lat = pos?.lat;
    x.lng = pos?.lng;
  }, `Localização de ${r.name} ${pos ? 'salva' : 'removida'}`);
}

// ---------- Cadastros ----------

/** Cria ou atualiza o acesso (login) ligado a um restaurante ou entregador. */
function upsertAccount(d: DB, role: Role, link: { restaurantId?: string; courierId?: string }, name: string, loginName: string, pin: string) {
  const existing = d.users.find((u) => (link.restaurantId && u.restaurantId === link.restaurantId) || (link.courierId && u.courierId === link.courierId));
  if (existing) {
    existing.name = name;
    if (loginName) existing.login = loginName.trim().toLowerCase();
    if (pin) existing.pin = pin;
  } else if (loginName && pin) {
    d.users.push({ id: uid(), name, login: loginName.trim().toLowerCase(), pin, role, ...link, active: true, createdAt: Date.now() });
  }
}

export function saveRestaurant(r: Restaurant, account?: { login: string; pin: string }) {
  update((d) => {
    upsert(d.restaurants, r);
    if (account) upsertAccount(d, 'restaurante', { restaurantId: r.id }, r.name, account.login, account.pin);
    d.users.filter((u) => u.restaurantId === r.id).forEach((u) => (u.active = r.active));
  }, `Restaurante salvo: ${r.name}`);
}

export function saveCourier(c: Courier, account?: { login: string; pin: string }) {
  update((d) => {
    upsert(d.couriers, c);
    if (account) upsertAccount(d, 'entregador', { courierId: c.id }, c.name, account.login, account.pin);
    d.users.filter((u) => u.courierId === c.id).forEach((u) => (u.active = c.active));
  }, `Entregador salvo: ${c.name}`);
}

export function setCourierOnline(id: string, online: boolean) {
  const c = db.couriers.find((x) => x.id === id);
  update((d) => {
    const x = d.couriers.find((y) => y.id === id)!;
    if (online && !x.online) x.onlineSince = Date.now();
    x.online = online;
    x.pauseUntil = undefined;
  }, `${c?.name}: ${online ? 'online' : 'offline'}`);
}

/** Intervalo: continua online mas sai da fila por alguns minutos (null = voltar agora). */
export function pauseCourier(id: string, minutes: number | null) {
  const c = db.couriers.find((x) => x.id === id);
  update((d) => {
    d.couriers.find((x) => x.id === id)!.pauseUntil = minutes ? Date.now() + minutes * 60000 : undefined;
  }, minutes ? `${c?.name}: pausa de ${minutes} min` : `${c?.name}: voltou da pausa`);
}

/** O próprio entregador muda os dados dele (telefone, veículo, Pix e preferências de corrida). */
export type CourierSelfPatch = Partial<Pick<Courier, 'phone' | 'vehicle' | 'plate' | 'pix' | 'noCombo' | 'maxKm' | 'dailyGoal'>>;
export function updateCourierSelf(id: string, patch: CourierSelfPatch) {
  const c = db.couriers.find((x) => x.id === id);
  update((d) => {
    Object.assign(d.couriers.find((x) => x.id === id)!, patch);
  }, `${c?.name} atualizou o próprio cadastro`);
}

export function saveNeighborhood(n: Neighborhood) {
  update((d) => upsert(d.neighborhoods, n), `Bairro salvo: ${n.name}`);
}
/** Marca/desmarca dois bairros como vizinhos (vale nos dois sentidos). */
export function setNeighbors(a: string, b: string, on: boolean) {
  if (a === b) return;
  const na = db.neighborhoods.find((n) => n.id === a);
  const nb = db.neighborhoods.find((n) => n.id === b);
  if (!na || !nb) return;
  update((d) => {
    for (const [x, y] of [[a, b], [b, a]]) {
      const n = d.neighborhoods.find((z) => z.id === x)!;
      const set = new Set(n.neighbors ?? []);
      if (on) set.add(y);
      else set.delete(y);
      n.neighbors = [...set];
    }
  }, `Bairros ${na.name} e ${nb.name}: ${on ? 'vizinhos' : 'não vizinhos'}`);
}
export function deleteNeighborhood(id: string) {
  update((d) => {
    d.neighborhoods.forEach((n) => (n.neighbors = n.neighbors?.filter((x) => x !== id)));
    d.neighborhoods = d.neighborhoods.filter((x) => x.id !== id);
    for (const k of Object.keys(d.prices)) if (k.startsWith(`${id}>`) || k.endsWith(`>${id}`)) delete d.prices[k];
  }, 'Bairro removido');
}

/** Dono/ADM: preço saindo de `origin` para `dest`. `undefined` apaga (volta ao valor padrão do bairro). */
export function setPrice(origin: string, dest: string, cents: number | undefined) {
  update((d) => {
    const k = `${origin}>${dest}`;
    if (cents === undefined) delete d.prices[k];
    else d.prices[k] = cents;
  });
}

/** Dono/ADM: preencher vários preços de uma vez (mesma origem). */
export function setPrices(origin: string, values: Record<string, number | undefined>, log: string) {
  update((d) => {
    for (const [dest, cents] of Object.entries(values)) {
      const k = `${origin}>${dest}`;
      if (cents === undefined) delete d.prices[k];
      else d.prices[k] = cents;
    }
  }, log);
}

export function saveSettings(s: Settings) {
  update((d) => {
    d.settings = s;
  }, 'Configurações alteradas');
}

export function saveUser(u: User) {
  update((d) => upsert(d.users, u), `Usuário salvo: ${u.login}`);
}
export function deleteUser(id: string) {
  const u = db.users.find((x) => x.id === id);
  update((d) => {
    d.users = d.users.filter((x) => x.id !== id);
  }, `Usuário removido: ${u?.login}`);
}

// ---------- Financeiro e avisos (dono) ----------

export function addSettlement(x: Omit<Settlement, 'id' | 'at' | 'by'>) {
  update((d) => {
    d.settlements.unshift({ ...x, id: uid(), at: Date.now(), by: actorId });
  }, `${x.kind === 'pagamento_entregador' ? 'Pagamento a entregador' : 'Recebimento de restaurante'}: ${(x.amount / 100).toFixed(2)}`);
}
export function deleteSettlement(id: string) {
  update((d) => {
    d.settlements = d.settlements.filter((x) => x.id !== id);
  }, 'Lançamento financeiro apagado');
}

export function addNotice(text: string, audience: Audience) {
  update((d) => {
    d.notices.unshift({ id: uid(), text, audience, active: true, at: Date.now() });
  }, `Aviso publicado (${audience})`);
}
export function setNoticeActive(id: string, active: boolean) {
  update((d) => {
    const n = d.notices.find((x) => x.id === id);
    if (n) n.active = active;
  });
}
export function deleteNotice(id: string) {
  update((d) => {
    d.notices = d.notices.filter((x) => x.id !== id);
  }, 'Aviso apagado');
}

/** Troca a própria senha (dono/ADM). */
export function changeOwnPin(userId: string, oldPin: string, newPin: string): string | null {
  const u = db.users.find((x) => x.id === userId);
  if (!u || u.pin !== oldPin) return 'Senha atual incorreta';
  if (newPin.length < 4) return 'A nova senha precisa ter pelo menos 4 números';
  update((d) => {
    d.users.find((x) => x.id === userId)!.pin = newPin;
  }, `${u.login} trocou a própria senha`);
  return null;
}

// ---------- Dados (ADM) ----------

export const exportJSON = () => JSON.stringify(db, null, 2);

export function importJSON(text: string): string | null {
  try {
    const parsed = JSON.parse(text) as DB;
    if (parsed.version !== 2 || !Array.isArray(parsed.users) || !Array.isArray(parsed.requests)) return 'Arquivo não é um backup do Rap10';
    update((d) => Object.assign(d, migrate(parsed)), 'Backup importado');
    return null;
  } catch {
    return 'Arquivo inválido';
  }
}

export function resetDemo() {
  update((d) => Object.assign(d, seedDB()), 'Dados resetados para a demonstração');
}

/** Apaga corridas encerradas com mais de `days` dias. Retorna quantas. */
export function purgeOld(days: number): number {
  const limit = Date.now() - days * 24 * 60 * 60 * 1000;
  const n = db.requests.filter((r) => (r.status === 'entregue' || r.status === 'cancelada') && r.createdAt < limit).length;
  update((d) => {
    d.requests = d.requests.filter((r) => !((r.status === 'entregue' || r.status === 'cancelada') && r.createdAt < limit));
  }, `${n} corrida(s) com mais de ${days} dias apagadas`);
  return n;
}

export function clearRequests() {
  update((d) => {
    d.requests = [];
  }, 'Todas as corridas apagadas');
}
