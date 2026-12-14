import type { Audience, CollectedDestination, CollectMethod, CourierPayMode, DB, DeliveryRequest, Notice, Platform, ProblemReason, RequestStatus, Role, Settings, Stop, Vehicle } from './types';

// ---------- Formatação ----------

export function money(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Aceita "12,50", "12.50", "R$ 1.234,56" → centavos. */
export function parseMoney(s: string): number {
  let t = s.trim().replace(/R\$|\s/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
}

export const centsToInput = (c: number) => (c / 100).toFixed(2).replace('.', ',');

export const onlyDigits = (s: string) => s.replace(/\D/g, '');

export function formatPhone(s: string): string {
  const d = onlyDigits(s);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return s;
}

export function waLink(phone: string, text = ''): string {
  let d = onlyDigits(phone);
  if (d.length <= 11) d = '55' + d;
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

export function mapsLink(address: string, city: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${address}, ${city}`)}`;
}

/** Rota completa no Google Maps: restaurante → paradas na ordem. */
/** Rota completa no Google Maps (endereços já completos). */
export function routeLink(origin: string, stops: string[]): string {
  const q = (s: string) => encodeURIComponent(s);
  if (!stops.length) return gmapsNavLink(origin);
  const dest = stops[stops.length - 1];
  const way = stops.slice(0, -1).map(q).join('%7C');
  return `https://www.google.com/maps/dir/?api=1&origin=${q(origin)}&destination=${q(dest)}${way ? `&waypoints=${way}` : ''}&travelmode=driving`;
}

export function time(at: number): string {
  return new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function dateTime(at: number): string {
  return new Date(at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function minutesSince(at: number, now = Date.now()): number {
  return Math.max(0, Math.floor((now - at) / 60000));
}

// ---------- Rótulos ----------

export const STATUS_LABEL: Record<RequestStatus, string> = {
  aguardando: 'Procurando entregador',
  aceita: 'Entregador a caminho',
  coletada: 'Em rota de entrega',
  entregue: 'Entregue',
  cancelada: 'Cancelada',
};

export const PLATFORM_LABEL: Record<Platform, string> = { ifood: 'iFood', '99food': '99Food', aiqfome: 'aiqfome', whatsapp: 'WhatsApp', telefone: 'Telefone', outro: 'Outro' };
export const COLLECT_LABEL: Record<CollectMethod, string> = { nada: 'Já está pago', dinheiro: 'Cobrar em dinheiro', cartao: 'Cobrar no cartão (maquininha)', pix: 'Cobrar no Pix' };
export const ROLE_LABEL: Record<Role, string> = { adm: 'ADM (desenvolvedor)', dono: 'Dono Rap10', restaurante: 'Restaurante', entregador: 'Entregador' };
export const VEHICLE_LABEL: Record<Vehicle, string> = { moto: 'Moto', bike: 'Bicicleta', carro: 'Carro' };
export const READY_OPTIONS: [number, string][] = [[0, 'Já está pronto'], [5, 'Em 5 min'], [10, 'Em 10 min'], [15, 'Em 15 min'], [20, 'Em 20 min'], [30, 'Em 30 min']];

export const PROBLEM_LABEL: Record<ProblemReason, string> = {
  cliente_ausente: 'Cliente não atende / ausente',
  endereco_errado: 'Endereço errado ou não encontrado',
  cliente_recusou: 'Cliente recusou o pedido',
  pagamento: 'Problema com o pagamento',
  pedido_danificado: 'Pedido danificado',
  acidente: 'Acidente / problema na moto',
  outro: 'Outro',
};
export const AUDIENCE_LABEL: Record<Audience, string> = { todos: 'Todos', restaurantes: 'Restaurantes', entregadores: 'Entregadores' };

/** Parada encerrada: entregue ou devolvida ao restaurante. */
export const stopDone = (s: Stop) => !!(s.deliveredAt || s.returnedAt);
export const hasProblem = (r: DeliveryRequest) => r.stops.some((s) => s.problem && !stopDone(s));

/** Avisos ativos para um perfil. */
export function noticesFor(notices: Notice[], role: Role): Notice[] {
  if (role === 'adm' || role === 'dono') return [];
  const aud: Audience = role === 'restaurante' ? 'restaurantes' : 'entregadores';
  return notices.filter((n) => n.active && (n.audience === 'todos' || n.audience === aud));
}

/** Média das avaliações de um entregador (0 se nenhuma). */
export function courierRating(db: DB, courierId: string): { avg: number; count: number } {
  const rs = db.requests.filter((r) => r.courierId === courierId && r.rating);
  if (!rs.length) return { avg: 0, count: 0 };
  return { avg: rs.reduce((s, r) => s + r.rating!.stars, 0) / rs.length, count: rs.length };
}

/** Corridas em andamento de um entregador. */
export const activeOf = (db: DB, courierId: string) => db.requests.filter((r) => r.courierId === courierId && isActive(r)).length;

/** Endereços já usados por um restaurante (mais recentes primeiro), para preencher rápido. */
export function knownAddresses(db: DB, restaurantId: string): Stop[] {
  const seen = new Set<string>();
  const out: Stop[] = [];
  for (const r of db.requests) {
    if (r.restaurantId !== restaurantId) continue;
    for (const s of r.stops) {
      const k = s.address.toLowerCase();
      if (!seen.has(k)) { seen.add(k); out.push(s); }
    }
  }
  return out.slice(0, 200);
}

// ---------- Financeiro (acertos) ----------

/** Quanto cada um deve/tem a receber desde sempre, descontando os lançamentos já feitos. */
export function balances(db: DB) {
  const done = db.requests.filter((r) => r.status === 'entregue');
  const paid = (kind: string, id: string) => db.settlements.filter((x) => x.kind === kind && x.partyId === id).reduce((s, x) => s + x.amount, 0);
  const viaRap10 = db.settings.collectedGoesTo === 'rap10';
  return {
    restaurants: db.restaurants.map((x) => {
      const rs = done.filter((r) => r.restaurantId === x.id);
      const owed = rs.reduce((s, r) => s + r.fee - (viaRap10 ? toCollect(r.stops) : 0), 0);
      const received = paid('recebimento_restaurante', x.id);
      return { id: x.id, name: x.name, phone: x.phone, owed, received, balance: owed - received };
    }),
    couriers: db.couriers.map((c) => {
      const rs = done.filter((r) => r.courierId === c.id);
      const earned = rs.reduce((s, r) => s + r.courierPay, 0);
      const paidOut = paid('pagamento_entregador', c.id);
      return { id: c.id, name: c.name, phone: c.phone, earned, paid: paidOut, balance: earned - paidOut };
    }),
  };
}

export const ACTIVE: RequestStatus[] = ['aguardando', 'aceita', 'coletada'];
export const isActive = (r: DeliveryRequest) => ACTIVE.includes(r.status);

// ---------- Corrida ----------

export const pct = (value: number, percent: number) => Math.round((value * percent) / 100);
export const sumFees = (stops: Stop[]) => stops.reduce((s, x) => s + x.fee, 0);
/** Quanto o entregador precisa cobrar dos clientes nesta corrida. */
export const toCollect = (stops: Stop[]) => stops.reduce((s, x) => s + (x.collect === 'nada' ? 0 : x.collectAmount), 0);
export const cashToCollect = (stops: Stop[]) => stops.reduce((s, x) => s + (x.collect === 'dinheiro' ? x.collectAmount : 0), 0);

/** Chave da tabela de preços (origem → destino). */
export const priceKey = (origin: string, dest: string) => `${origin}>${dest}`;

/**
 * Valor da entrega pela tabela do dono:
 * preço específico saindo do bairro do restaurante → senão valor padrão do bairro de destino → nunca abaixo do mínimo.
 * Retorna 0 se não houver bairro de destino.
 */
export function deliveryPrice(db: DB, originId: string | undefined, destId: string | undefined): number {
  if (!destId) return 0;
  const specific = originId ? db.prices[priceKey(originId, destId)] : undefined;
  const base = specific ?? db.neighborhoods.find((n) => n.id === destId)?.fee ?? 0;
  return Math.max(base, db.settings.minFee);
}

/** Endereço completo para os apps de mapa (rua, bairro, cidade). */
export function fullAddress(db: DB, address: string, neighborhoodId?: string): string {
  const n = db.neighborhoods.find((x) => x.id === neighborhoodId);
  return [address, n?.name.replace(/^Distrito /, ''), db.settings.city].filter(Boolean).join(', ');
}

/** Abre o app Google Maps já navegando até o endereço. */
export const gmapsNavLink = (full: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(full)}&travelmode=driving`;
/** Abre o app Waze já navegando até o endereço. */
export const wazeLink = (full: string) => `https://waze.com/ul?q=${encodeURIComponent(full)}&navigate=yes`;

/** Só o dono do Rap10 e o ADM mexem em valores. */
export const canEditValues = (role: Role) => role === 'adm' || role === 'dono';

export const PAY_MODE_LABEL: Record<CourierPayMode, string> = {
  manual: 'Definir em cada corrida (dono/ADM)',
  percentual: 'Porcentagem do valor da corrida',
  fixo_entrega: 'Valor fixo por entrega',
  fixo_corrida: 'Valor fixo por corrida',
  menos_taxa: 'Valor da entrega menos taxa fixa do Rap10',
};
export const isPercentMode = (m: CourierPayMode) => m === 'percentual';

export const COLLECTED_LABEL: Record<CollectedDestination, string> = {
  a_definir: 'Ainda não definido',
  restaurante: 'Entregador devolve ao restaurante',
  rap10: 'Entregador repassa ao Rap10',
};
export const collectedDest = (s: Settings) => (s.collectedGoesTo === 'rap10' ? 'ao Rap10' : s.collectedGoesTo === 'restaurante' ? 'ao restaurante' : 'conforme combinado');

/** Quanto o entregador recebe por uma corrida, pela regra atual do dono. */
export function courierPayFor(stops: Stop[], s: Settings): number {
  const total = sumFees(stops);
  const v = s.courierPayValue;
  switch (s.courierPayMode) {
    case 'percentual': return pct(total, v);
    case 'fixo_entrega': return v * stops.length;
    case 'fixo_corrida': return stops.length ? v : 0;
    case 'menos_taxa': return Math.max(0, total - v * stops.length);
    case 'manual': return 0;
  }
}

export function payRuleText(s: Settings): string {
  const v = s.courierPayValue;
  switch (s.courierPayMode) {
    case 'percentual': return `${v}% do valor da corrida`;
    case 'fixo_entrega': return `${money(v)} por entrega`;
    case 'fixo_corrida': return `${money(v)} por corrida`;
    case 'menos_taxa': return `valor da entrega menos ${money(v)} por entrega`;
    case 'manual': return 'definido pelo Rap10 em cada corrida';
  }
}

/** Quem pode levar a corrida para qual status. Dono e ADM podem tudo (menos reabrir entregue/cancelada). */
export function canTransition(r: DeliveryRequest, to: RequestStatus, role: Role): boolean {
  const from = r.status;
  if (from === 'entregue' || from === 'cancelada' || from === to) return false;
  if (role === 'adm' || role === 'dono') return true;
  if (role === 'restaurante') return to === 'cancelada' && (from === 'aguardando' || from === 'aceita');
  if (role === 'entregador') {
    return (
      (from === 'aguardando' && to === 'aceita') ||
      (from === 'aceita' && to === 'aguardando') || // desistir
      // aceita → coletada só pela confirmação dupla (confirmPickup), com o restaurante liberando
      (from === 'coletada' && to === 'entregue' && r.stops.every(stopDone))
    );
  }
  return false;
}

/** Corridas sem entregador, mais antigas primeiro. */
export const waitingRequests = (list: DeliveryRequest[]) =>
  list.filter((r) => r.status === 'aguardando' && !r.courierId).sort((a, b) => a.createdAt - b.createdAt);

export function requestText(r: DeliveryRequest, db: DB): string {
  const rest = db.restaurants.find((x) => x.id === r.restaurantId);
  const lines = [`*${db.settings.appName} — Corrida #${r.number}*`, `Retirar em: ${rest?.name} — ${rest?.address}`];
  r.stops.forEach((s, i) => {
    const n = db.neighborhoods.find((x) => x.id === s.neighborhoodId);
    lines.push(
      '',
      `*Entrega ${i + 1}*${s.platform !== 'outro' ? ` (${PLATFORM_LABEL[s.platform]}${s.orderCode ? ` #${s.orderCode}` : ''})` : s.orderCode ? ` (pedido #${s.orderCode})` : ''}`,
      `${s.address}${n ? ` — ${n.name}` : ''}${s.reference ? ` (${s.reference})` : ''}`,
      s.customerName ? `Cliente: ${s.customerName}` : '',
      s.collect !== 'nada' ? `${COLLECT_LABEL[s.collect]}: ${money(s.collectAmount)}${s.changeFor ? ` (troco p/ ${money(s.changeFor)})` : ''}` : 'Pago',
    );
  });
  if (r.notes) lines.push('', `Obs: ${r.notes}`);
  return lines.filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
}

// ---------- Relatórios ----------

export const DAY = 24 * 60 * 60 * 1000;

export function startOfDay(at = Date.now()): number {
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export type PeriodKey = 'hoje' | 'ontem' | '7d' | '30d' | 'mes';
export const PERIOD_LABEL: Record<PeriodKey, string> = { hoje: 'Hoje', ontem: 'Ontem', '7d': '7 dias', '30d': '30 dias', mes: 'Este mês' };

export function periodRange(p: PeriodKey, now = Date.now()): [number, number] {
  const today = startOfDay(now);
  switch (p) {
    case 'hoje': return [today, today + DAY];
    case 'ontem': return [today - DAY, today];
    case '7d': return [today - 6 * DAY, today + DAY];
    case '30d': return [today - 29 * DAY, today + DAY];
    case 'mes': {
      const d = new Date(now);
      return [new Date(d.getFullYear(), d.getMonth(), 1).getTime(), today + DAY];
    }
  }
}

export interface Report {
  requests: number;
  done: number;
  cancelled: number;
  stops: number; // entregas (paradas) feitas
  fees: number; // total cobrado dos restaurantes
  courierPay: number;
  profit: number; // fica com o Rap10
  collected: number; // cobrado de clientes pelos entregadores
  cash: number; // em dinheiro
  avgMinutes: number; // tempo médio da chamada até a última entrega
  /** balance > 0: restaurante deve ao Rap10; < 0: Rap10 deve ao restaurante (quando o cobrado vai para o Rap10). */
  byRestaurant: { id: string; name: string; requests: number; stops: number; fees: number; collected: number; balance: number }[];
  byCourier: { id: string; name: string; requests: number; stops: number; pay: number; cash: number }[];
}

export function buildReport(db: DB, from: number, to: number, filter?: (r: DeliveryRequest) => boolean): Report {
  const list = db.requests.filter((r) => r.createdAt >= from && r.createdAt < to && (!filter || filter(r)));
  const done = list.filter((r) => r.status === 'entregue');
  const sum = (f: (r: DeliveryRequest) => number, arr = done) => arr.reduce((s, r) => s + f(r), 0);
  const durations = done.map((r) => (r.history.find((h) => h.status === 'entregue')?.at ?? r.createdAt) - r.createdAt);

  const byRestaurant = db.restaurants
    .map((x) => {
      const rs = done.filter((r) => r.restaurantId === x.id);
      const fees = sum((r) => r.fee, rs);
      const collected = sum((r) => toCollect(r.stops), rs);
      return { id: x.id, name: x.name, requests: rs.length, stops: sum((r) => r.stops.length, rs), fees, collected, balance: fees - (db.settings.collectedGoesTo === 'rap10' ? collected : 0) };
    })
    .filter((x) => x.requests > 0)
    .sort((a, b) => b.fees - a.fees);

  const byCourier = db.couriers
    .map((c) => {
      const rs = done.filter((r) => r.courierId === c.id);
      return { id: c.id, name: c.name, requests: rs.length, stops: sum((r) => r.stops.length, rs), pay: sum((r) => r.courierPay, rs), cash: sum((r) => cashToCollect(r.stops), rs) };
    })
    .filter((x) => x.requests > 0)
    .sort((a, b) => b.stops - a.stops);

  const fees = sum((r) => r.fee);
  const courierPay = sum((r) => r.courierPay);
  return {
    requests: list.length,
    done: done.length,
    cancelled: list.filter((r) => r.status === 'cancelada').length,
    stops: sum((r) => r.stops.length),
    fees,
    courierPay,
    profit: fees - courierPay,
    collected: sum((r) => toCollect(r.stops)),
    cash: sum((r) => cashToCollect(r.stops)),
    avgMinutes: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length / 60000) : 0,
    byRestaurant,
    byCourier,
  };
}

export function requestsCsv(db: DB, list: DeliveryRequest[]): string {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const head = ['Corrida', 'Data', 'Restaurante', 'Status', 'Entregador', 'Parada', 'Plataforma', 'Pedido', 'Endereco', 'Bairro', 'Cliente', 'Valor entrega', 'Cobrar', 'Forma', 'Total corrida', 'Pago ao entregador'];
  const rows = list.flatMap((r) =>
    r.stops.map((s, i) => [
      r.number,
      dateTime(r.createdAt),
      db.restaurants.find((x) => x.id === r.restaurantId)?.name ?? '',
      STATUS_LABEL[r.status],
      db.couriers.find((c) => c.id === r.courierId)?.name ?? '',
      i + 1,
      PLATFORM_LABEL[s.platform],
      s.orderCode,
      s.address,
      db.neighborhoods.find((n) => n.id === s.neighborhoodId)?.name ?? '',
      s.customerName,
      centsToInput(s.fee),
      s.collect === 'nada' ? '' : centsToInput(s.collectAmount),
      s.collect === 'nada' ? 'Pago' : COLLECT_LABEL[s.collect],
      i === 0 ? centsToInput(r.fee) : '',
      i === 0 ? centsToInput(r.courierPay) : '',
    ]),
  );
  return [head, ...rows].map((r) => r.map(esc).join(';')).join('\n');
}
