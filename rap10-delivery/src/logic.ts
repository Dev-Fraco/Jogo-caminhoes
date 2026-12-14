import type { DB, Order, OrderItem, OrderStatus, Payment, OrderSource, Role, Vehicle } from './types';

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

export const STATUS_LABEL: Record<OrderStatus, string> = {
  novo: 'Novo',
  aceito: 'Aceito',
  preparando: 'Em preparo',
  pronto: 'Pronto p/ retirada',
  em_rota: 'Saiu p/ entrega',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
};

export const PAYMENT_LABEL: Record<Payment, string> = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão (maquininha)' };
export const SOURCE_LABEL: Record<OrderSource, string> = { app: 'App', whatsapp: 'WhatsApp', telefone: 'Telefone', balcao: 'Balcão' };
export const ROLE_LABEL: Record<Role, string> = { adm: 'ADM (desenvolvedor)', dono: 'Dono Rap10', restaurante: 'Restaurante', entregador: 'Entregador' };
export const VEHICLE_LABEL: Record<Vehicle, string> = { moto: 'Moto', bike: 'Bicicleta', carro: 'Carro' };

export const ACTIVE_STATUSES: OrderStatus[] = ['novo', 'aceito', 'preparando', 'pronto', 'em_rota'];
export const isActive = (o: Order) => ACTIVE_STATUSES.includes(o.status);

// ---------- Pedido ----------

export function calcTotals(items: OrderItem[], deliveryFee: number) {
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  return { subtotal, total: subtotal + deliveryFee };
}

export const pct = (value: number, percent: number) => Math.round((value * percent) / 100);

/** Quem pode levar o pedido para qual status. ADM e dono podem tudo (exceto voltar de entregue/cancelado). */
export function canTransition(order: Order, to: OrderStatus, role: Role): boolean {
  const from = order.status;
  if (from === 'entregue' || from === 'cancelado' || from === to) return false;
  if (role === 'adm' || role === 'dono') return true;
  if (to === 'cancelado') return role === 'restaurante' && ['novo', 'aceito', 'preparando'].includes(from);
  if (role === 'restaurante') {
    return (from === 'novo' && to === 'aceito') || (from === 'aceito' && to === 'preparando') || (from === 'preparando' && to === 'pronto');
  }
  if (role === 'entregador') {
    return (from === 'pronto' && to === 'em_rota' && !!order.courierId) || (from === 'em_rota' && to === 'entregue');
  }
  return false;
}

/** Próximo passo do restaurante (botão principal). */
export function restaurantNextStep(o: Order): { to: OrderStatus; label: string } | null {
  if (o.status === 'novo') return { to: 'aceito', label: 'Aceitar pedido' };
  if (o.status === 'aceito') return { to: 'preparando', label: 'Iniciar preparo' };
  if (o.status === 'preparando') return { to: 'pronto', label: 'Pedido pronto' };
  return null;
}

/** Pedidos que ainda não têm entregador e já foram aceitos pelo restaurante. */
export function availableForCourier(orders: Order[]): Order[] {
  return orders
    .filter((o) => !o.courierId && ['aceito', 'preparando', 'pronto'].includes(o.status))
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function orderText(o: Order, db: DB): string {
  const r = db.restaurants.find((x) => x.id === o.restaurantId);
  const n = db.neighborhoods.find((x) => x.id === o.neighborhoodId);
  const lines = [
    `*${db.settings.appName} — Pedido #${o.number}*`,
    `Restaurante: ${r?.name ?? '-'}`,
    '',
    ...o.items.map((i) => `${i.qty}x ${i.name} — ${money(i.price * i.qty)}${i.note ? ` (${i.note})` : ''}`),
    '',
    `Produtos: ${money(o.subtotal)}`,
    `Entrega: ${money(o.deliveryFee)}`,
    `*Total: ${money(o.total)}*`,
    `Pagamento: ${PAYMENT_LABEL[o.payment]}${o.payment === 'dinheiro' && o.changeFor ? ` (troco p/ ${money(o.changeFor)})` : ''}`,
    '',
    `Endereço: ${o.address}${n ? ` — ${n.name}` : ''}`,
    o.reference ? `Referência: ${o.reference}` : '',
    o.notes ? `Obs: ${o.notes}` : '',
    `Status: ${STATUS_LABEL[o.status]}`,
  ];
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
  orders: number;
  delivered: number;
  cancelled: number;
  active: number;
  sales: number; // produtos vendidos (entregues)
  deliveryFees: number;
  commission: number; // receita do Rap10 vinda dos restaurantes
  courierPay: number;
  platformRevenue: number; // comissão + parte da taxa de entrega que fica com o Rap10
  avgTicket: number;
  byRestaurant: { id: string; name: string; orders: number; sales: number; commission: number; net: number }[];
  byCourier: { id: string; name: string; deliveries: number; fees: number; pay: number }[];
}

export function buildReport(db: DB, from: number, to: number, filter?: (o: Order) => boolean): Report {
  const list = db.orders.filter((o) => o.createdAt >= from && o.createdAt < to && (!filter || filter(o)));
  const done = list.filter((o) => o.status === 'entregue');
  const sum = (f: (o: Order) => number, arr = done) => arr.reduce((s, o) => s + f(o), 0);

  const byRestaurant = db.restaurants
    .map((r) => {
      const ro = done.filter((o) => o.restaurantId === r.id);
      const sales = sum((o) => o.subtotal, ro);
      const commission = sum((o) => o.commission, ro);
      return { id: r.id, name: r.name, orders: ro.length, sales, commission, net: sales - commission };
    })
    .filter((x) => x.orders > 0)
    .sort((a, b) => b.sales - a.sales);

  const byCourier = db.couriers
    .map((c) => {
      const co = done.filter((o) => o.courierId === c.id);
      return { id: c.id, name: c.name, deliveries: co.length, fees: sum((o) => o.deliveryFee, co), pay: sum((o) => o.courierPay, co) };
    })
    .filter((x) => x.deliveries > 0)
    .sort((a, b) => b.deliveries - a.deliveries);

  const sales = sum((o) => o.subtotal);
  const deliveryFees = sum((o) => o.deliveryFee);
  const commission = sum((o) => o.commission);
  const courierPay = sum((o) => o.courierPay);
  return {
    orders: list.length,
    delivered: done.length,
    cancelled: list.filter((o) => o.status === 'cancelado').length,
    active: list.filter(isActive).length,
    sales,
    deliveryFees,
    commission,
    courierPay,
    platformRevenue: commission + deliveryFees - courierPay,
    avgTicket: done.length ? Math.round(sum((o) => o.total) / done.length) : 0,
    byRestaurant,
    byCourier,
  };
}

export function ordersCsv(db: DB, orders: Order[]): string {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const head = ['Numero', 'Data', 'Restaurante', 'Cliente', 'Telefone', 'Bairro', 'Status', 'Origem', 'Pagamento', 'Produtos', 'Entrega', 'Total', 'Comissao Rap10', 'Entregador', 'Pago ao entregador'];
  const rows = orders.map((o) => [
    o.number,
    dateTime(o.createdAt),
    db.restaurants.find((r) => r.id === o.restaurantId)?.name ?? '',
    o.customerName,
    o.customerPhone,
    db.neighborhoods.find((n) => n.id === o.neighborhoodId)?.name ?? '',
    STATUS_LABEL[o.status],
    SOURCE_LABEL[o.source],
    PAYMENT_LABEL[o.payment],
    centsToInput(o.subtotal),
    centsToInput(o.deliveryFee),
    centsToInput(o.total),
    centsToInput(o.commission),
    db.couriers.find((c) => c.id === o.courierId)?.name ?? '',
    centsToInput(o.courierPay),
  ]);
  return [head, ...rows].map((r) => r.map(esc).join(';')).join('\n');
}
