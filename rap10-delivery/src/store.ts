import { useSyncExternalStore } from 'react';
import type { Courier, DB, MenuItem, Neighborhood, Order, OrderItem, OrderSource, OrderStatus, Payment, Restaurant, Role, Settings, User } from './types';
import { calcTotals, canTransition, pct } from './logic';
import { seedDB } from './seed';

/**
 * Banco de dados LOCAL (fica no aparelho, no localStorage).
 * Serve para testar o app inteiro hoje. Para vários celulares conversarem entre si
 * (restaurante ↔ entregador ↔ dono) este arquivo é trocado por um servidor online
 * (ex.: Supabase/Firebase) mantendo as mesmas funções — as telas não mudam.
 */
const KEY = 'rap10.db.v1';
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
      if (parsed && parsed.version === 1) return parsed;
    }
  } catch {
    /* dado corrompido: volta para a demonstração */
  }
  return seedDB();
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
  if (log) {
    next.logs.unshift({ id: uid(), at: Date.now(), userId: actorId, text: log });
    next.logs = next.logs.slice(0, 1000);
  }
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
  return u;
}

export function loginTaken(loginName: string, exceptUserId?: string) {
  const l = loginName.trim().toLowerCase();
  return db.users.some((u) => u.login === l && u.id !== exceptUserId);
}

// ---------- Pedidos ----------

export interface NewOrder {
  restaurantId: string;
  customerName: string;
  customerPhone: string;
  address: string;
  reference: string;
  neighborhoodId?: string;
  deliveryFee: number;
  items: OrderItem[];
  payment: Payment;
  changeFor?: number;
  notes: string;
  source: OrderSource;
}

export function createOrder(input: NewOrder): Order {
  const r = db.restaurants.find((x) => x.id === input.restaurantId);
  const { subtotal, total } = calcTotals(input.items, input.deliveryFee);
  const order: Order = {
    ...input,
    id: uid(),
    number: db.nextOrderNumber,
    subtotal,
    total,
    status: 'novo',
    commission: pct(subtotal, r?.commissionPct ?? db.settings.defaultCommissionPct),
    courierPay: pct(input.deliveryFee, db.settings.courierSharePct),
    history: [{ status: 'novo', at: Date.now(), by: actorId }],
    createdAt: Date.now(),
  };
  update((d) => {
    d.orders.unshift(order);
    d.nextOrderNumber++;
  }, `Pedido #${order.number} criado (${r?.name ?? '?'})`);
  return order;
}

export function setStatus(orderId: string, to: OrderStatus, role: Role, reason?: string): boolean {
  const o = db.orders.find((x) => x.id === orderId);
  if (!o || !canTransition(o, to, role)) return false;
  update((d) => {
    const x = d.orders.find((y) => y.id === orderId)!;
    x.status = to;
    if (to === 'cancelado') x.cancelReason = reason || 'Sem motivo informado';
    x.history.push({ status: to, at: Date.now(), by: actorId });
  }, `Pedido #${o.number}: ${o.status} → ${to}${reason ? ` (${reason})` : ''}`);
  return true;
}

/** Dono/ADM escolhe (ou tira) o entregador. */
export function assignCourier(orderId: string, courierId: string | undefined) {
  const o = db.orders.find((x) => x.id === orderId);
  if (!o) return;
  const c = db.couriers.find((x) => x.id === courierId);
  update((d) => {
    d.orders.find((y) => y.id === orderId)!.courierId = courierId;
  }, `Pedido #${o.number}: entregador ${c ? c.name : 'removido'}`);
}

/** Entregador pega uma entrega livre. Falha se outro entregador pegou antes. */
export function takeDelivery(orderId: string, courierId: string): boolean {
  const o = db.orders.find((x) => x.id === orderId);
  if (!o || o.courierId || o.status === 'cancelado' || o.status === 'entregue') return false;
  const c = db.couriers.find((x) => x.id === courierId);
  update((d) => {
    d.orders.find((y) => y.id === orderId)!.courierId = courierId;
  }, `Pedido #${o.number}: ${c?.name ?? 'entregador'} aceitou a entrega`);
  return true;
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

export function setRestaurantOpen(id: string, open: boolean) {
  const r = db.restaurants.find((x) => x.id === id);
  update((d) => {
    d.restaurants.find((x) => x.id === id)!.open = open;
  }, `${r?.name}: loja ${open ? 'aberta' : 'fechada'}`);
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
    d.couriers.find((x) => x.id === id)!.online = online;
  }, `${c?.name}: ${online ? 'online' : 'offline'}`);
}

export function saveMenuItem(m: MenuItem) {
  update((d) => upsert(d.menu, m), `Cardápio: ${m.name} salvo`);
}
export function deleteMenuItem(id: string) {
  const m = db.menu.find((x) => x.id === id);
  update((d) => {
    d.menu = d.menu.filter((x) => x.id !== id);
  }, `Cardápio: ${m?.name} removido`);
}

export function saveNeighborhood(n: Neighborhood) {
  update((d) => upsert(d.neighborhoods, n), `Bairro salvo: ${n.name}`);
}
export function deleteNeighborhood(id: string) {
  update((d) => {
    d.neighborhoods = d.neighborhoods.filter((x) => x.id !== id);
  }, 'Bairro removido');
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

// ---------- Dados (ADM) ----------

export const exportJSON = () => JSON.stringify(db, null, 2);

export function importJSON(text: string): string | null {
  try {
    const parsed = JSON.parse(text) as DB;
    if (parsed.version !== 1 || !Array.isArray(parsed.users) || !Array.isArray(parsed.orders)) return 'Arquivo não é um backup do Rap10';
    update((d) => Object.assign(d, parsed), 'Backup importado');
    return null;
  } catch {
    return 'Arquivo inválido';
  }
}

export function resetDemo() {
  update((d) => Object.assign(d, seedDB()), 'Dados resetados para a demonstração');
}

export function clearOrders() {
  update((d) => {
    d.orders = [];
  }, 'Todos os pedidos apagados');
}
