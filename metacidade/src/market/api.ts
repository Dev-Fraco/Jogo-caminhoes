import type { Address, LotState, Order, Piece, UserProfile } from './types';

/**
 * Tudo que o jogo precisa do "servidor". No protótipo roda no próprio navegador (localStorage).
 * Na versão real esta interface vira chamadas HTTPS para o backend (ver docs/ARQUITETURA.md):
 * o servidor é quem confirma pagamentos, garante que um terreno só tem um dono e repassa pedidos às lojas.
 */
export interface MarketApi {
  me(): UserProfile;
  saveProfile(p: Partial<Pick<UserProfile, 'name' | 'address'>>): UserProfile;
  lots(): Map<string, LotState>;
  /** Compra do terreno. `paymentToken` viria do provedor de pagamento (Pix/cartão) na versão real. */
  buyLot(lotId: string, priceCents: number, paymentToken: string): LotState;
  updateStore(lotId: string, patch: Partial<Pick<LotState, 'storeName' | 'webhookUrl'>>): LotState;
  savePieces(lotId: string, pieces: Piece[]): LotState;
  placeOrder(lotId: string, sku: string, qty: number, paymentToken: string): Order;
  ordersForLot(lotId: string): Order[];
  myOrders(): Order[];
  advanceOrder(orderId: string): Order;
}

export class MarketError extends Error {}

const KEY = 'metacidade.v1';
interface Db { profile: UserProfile; lots: Record<string, LotState>; orders: Order[] }

const uid = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function validateAddress(a: Address | null): string | null {
  if (!a) return 'Cadastre seu endereço de entrega.';
  if (a.fullName.trim().length < 3) return 'Informe o nome completo.';
  if (!/^\d{5}-?\d{3}$/.test(a.cep.trim())) return 'CEP inválido (use 00000-000).';
  if (!a.street.trim() || !a.number.trim() || !a.city.trim()) return 'Rua, número e cidade são obrigatórios.';
  if (!/^[A-Za-z]{2}$/.test(a.state.trim())) return 'Estado com 2 letras (ex.: SP).';
  return null;
}

const NEXT: Record<Order['status'], Order['status']> = {
  pago: 'enviado_ao_lojista', enviado_ao_lojista: 'despachado', despachado: 'entregue', entregue: 'entregue', cancelado: 'cancelado',
};

export class LocalMarketApi implements MarketApi {
  private db: Db;
  constructor(private storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
    const raw = storage.getItem(KEY);
    this.db = raw ? (JSON.parse(raw) as Db) : { profile: { id: uid('user'), name: 'Visitante', address: null }, lots: {}, orders: [] };
    this.persist();
  }
  private persist() { this.storage.setItem(KEY, JSON.stringify(this.db)); }
  private owned(lotId: string): LotState {
    const s = this.db.lots[lotId];
    if (!s) throw new MarketError('Terreno ainda não foi vendido.');
    if (s.ownerId !== this.db.profile.id) throw new MarketError('Só o dono pode alterar este terreno.');
    return s;
  }

  me() { return this.db.profile; }
  saveProfile(p: Partial<Pick<UserProfile, 'name' | 'address'>>) {
    if (p.address !== undefined) { const err = validateAddress(p.address); if (err) throw new MarketError(err); }
    Object.assign(this.db.profile, p);
    this.persist();
    return this.db.profile;
  }
  lots() { return new Map(Object.entries(this.db.lots)); }

  buyLot(lotId: string, priceCents: number, paymentToken: string): LotState {
    if (this.db.lots[lotId]) throw new MarketError('Este terreno já tem dono.');
    if (!paymentToken) throw new MarketError('Pagamento não confirmado.');
    if (!(priceCents > 0)) throw new MarketError('Preço inválido.');
    const st: LotState = {
      lotId, ownerId: this.db.profile.id, ownerName: this.db.profile.name, storeName: `Terreno de ${this.db.profile.name}`,
      webhookUrl: '', boughtAt: new Date().toISOString(), paymentId: paymentToken, pieces: [],
    };
    this.db.lots[lotId] = st;
    this.persist();
    return st;
  }
  updateStore(lotId: string, patch: Partial<Pick<LotState, 'storeName' | 'webhookUrl'>>) {
    const s = this.owned(lotId);
    if (patch.webhookUrl && !/^https:\/\//.test(patch.webhookUrl)) throw new MarketError('O endereço de integração precisa começar com https://');
    Object.assign(s, patch);
    this.persist();
    return s;
  }
  savePieces(lotId: string, pieces: Piece[]) {
    const s = this.owned(lotId);
    s.pieces = pieces;
    this.persist();
    return s;
  }
  placeOrder(lotId: string, sku: string, qty: number, paymentToken: string): Order {
    const s = this.db.lots[lotId];
    const piece = s?.pieces.find((p) => p.product?.sku === sku);
    const prod = piece?.product;
    if (!s || !prod) throw new MarketError('Produto não encontrado.');
    const addrErr = validateAddress(this.db.profile.address);
    if (addrErr) throw new MarketError(addrErr);
    if (!Number.isInteger(qty) || qty < 1) throw new MarketError('Quantidade inválida.');
    if (prod.stock < qty) throw new MarketError('Sem estoque suficiente.');
    if (!paymentToken) throw new MarketError('Pagamento não confirmado.');
    prod.stock -= qty;
    const order: Order = {
      id: uid('ped'), lotId, storeName: s.storeName, sku, productName: prod.name, priceCents: prod.priceCents * qty, qty,
      buyerId: this.db.profile.id, shipTo: { ...this.db.profile.address! }, status: 'pago', paymentId: paymentToken,
      createdAt: new Date().toISOString(),
    };
    this.db.orders.push(order);
    this.persist();
    return order;
  }
  ordersForLot(lotId: string) { this.owned(lotId); return this.db.orders.filter((o) => o.lotId === lotId); }
  myOrders() { return this.db.orders.filter((o) => o.buyerId === this.db.profile.id); }
  advanceOrder(orderId: string) {
    const o = this.db.orders.find((x) => x.id === orderId);
    if (!o) throw new MarketError('Pedido não encontrado.');
    this.owned(o.lotId);
    o.status = NEXT[o.status];
    this.persist();
    return o;
  }
}

/** Simula a confirmação do provedor de pagamento (Pix / cartão). Na versão real: SDK do provedor + confirmação no servidor. */
export async function mockCharge(amountCents: number, description: string): Promise<string> {
  void description;
  await new Promise((r) => setTimeout(r, 600));
  return `pay_sim_${amountCents}_${Math.random().toString(36).slice(2, 10)}`;
}
