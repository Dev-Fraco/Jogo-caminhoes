import type { Ad, Address, LotState, Order, Piece, PlanId, UploadedAsset, UserProfile } from './types';
import { PLANS } from './plans';
import { AD_PANELS, ADS } from './ads';

export type AdInput = Pick<Ad, 'panelId' | 'slot' | 'lotId' | 'title' | 'slogan' | 'logoAssetId' | 'color'>;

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
  buyLot(lotId: string, priceCents: number, paymentToken: string, plan: PlanId): LotState;
  /** Registra um arquivo enviado (o conteúdo vai para o armazenamento de arquivos). Valida os limites do plano. */
  addUpload(lotId: string, meta: Omit<UploadedAsset, 'id' | 'uploadedAt'>): UploadedAsset;
  /** Apaga o arquivo e tudo que o usava no terreno. */
  removeUpload(lotId: string, assetId: string): LotState;
  updateStore(lotId: string, patch: Partial<Pick<LotState, 'storeName' | 'webhookUrl'>>): LotState;
  savePieces(lotId: string, pieces: Piece[]): LotState;
  placeOrder(lotId: string, sku: string, qty: number, paymentToken: string): Order;
  ordersForLot(lotId: string): Order[];
  myOrders(): Order[];
  advanceOrder(orderId: string): Order;
  /** Anúncios em vigor nos painéis do Shopping. */
  ads(): Ad[];
  /** Aluga um espaço num painel. Só para quem tem terreno; o anúncio divulga um terreno da própria pessoa. */
  placeAd(input: AdInput, paymentToken: string): Ad;
  updateAd(adId: string, patch: Partial<Pick<Ad, 'title' | 'slogan' | 'logoAssetId' | 'color' | 'lotId'>>): Ad;
  removeAd(adId: string): void;
}

export class MarketError extends Error {}

const KEY = 'metacidade.v1';
interface Db { profile: UserProfile; lots: Record<string, LotState>; orders: Order[]; ads: Ad[] }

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
  constructor(private storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage, private now: () => number = Date.now) {
    const raw = storage.getItem(KEY);
    this.db = raw ? (JSON.parse(raw) as Db) : { profile: { id: uid('user'), name: 'Visitante', address: null }, lots: {}, orders: [], ads: [] };
    // Dados salvos por versões antigas do protótipo.
    this.db.ads ??= [];
    for (const s of Object.values(this.db.lots)) {
      s.plan ??= 'basico';
      s.uploads ??= [];
      for (const p of s.pieces) if ((p.type as string) === 'luminaria') p.type = 'lampada';
      if (s.plan === 'basico') s.pieces = s.pieces.filter((p) => PLANS.basico.pieces.includes(p.type));
    }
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

  buyLot(lotId: string, priceCents: number, paymentToken: string, plan: PlanId): LotState {
    if (lotId === 'MEGA') throw new MarketError('O Lote Central é o Shopping MetaCidade e não está à venda.');
    if (this.db.lots[lotId]) throw new MarketError('Este terreno já tem dono.');
    if (!paymentToken) throw new MarketError('Pagamento não confirmado.');
    if (!(priceCents > 0)) throw new MarketError('Preço inválido.');
    const st: LotState = {
      lotId, ownerId: this.db.profile.id, ownerName: this.db.profile.name, storeName: `Terreno de ${this.db.profile.name}`,
      webhookUrl: '', boughtAt: new Date().toISOString(), paymentId: paymentToken, plan, pieces: [], uploads: [],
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
  addUpload(lotId: string, meta: Omit<UploadedAsset, 'id' | 'uploadedAt'>): UploadedAsset {
    const s = this.owned(lotId), plan = PLANS[s.plan];
    const mb = (b: number) => `${Math.round(b / 1024 / 1024)} MB`;
    if (meta.kind === 'model') {
      if (!['glb', 'gltf', 'fbx', 'obj', '3ds'].includes(meta.ext)) throw new MarketError('Formato de modelo não aceito. Use GLB, GLTF, FBX, OBJ ou 3DS.');
      if (s.uploads.filter((u) => u.kind === 'model').length >= plan.maxModels) throw new MarketError(`O plano ${plan.name} permite até ${plan.maxModels} modelos 3D.`);
      if (meta.bytes > plan.maxModelBytes) throw new MarketError(`Arquivo grande demais: o plano ${plan.name} aceita modelos de até ${mb(plan.maxModelBytes)}.`);
      if ((meta.triangles ?? 0) > plan.maxModelTriangles) throw new MarketError(`Modelo detalhado demais (${meta.triangles?.toLocaleString('pt-BR')} triângulos). O plano ${plan.name} aceita até ${plan.maxModelTriangles.toLocaleString('pt-BR')}.`);
    } else {
      if (!['png', 'jpg', 'jpeg', 'webp'].includes(meta.ext)) throw new MarketError('Formato de imagem não aceito. Use PNG, JPG ou WEBP.');
      if (s.uploads.filter((u) => u.kind !== 'model').length >= plan.maxImages) throw new MarketError(`O plano ${plan.name} permite até ${plan.maxImages} imagens.`);
      if (meta.bytes > plan.maxImageBytes) throw new MarketError(`Imagem grande demais: o plano ${plan.name} aceita até ${mb(plan.maxImageBytes)}.`);
    }
    const up: UploadedAsset = { ...meta, id: uid('arq'), uploadedAt: new Date().toISOString() };
    s.uploads.push(up);
    this.persist();
    return up;
  }
  removeUpload(lotId: string, assetId: string): LotState {
    const s = this.owned(lotId);
    s.uploads = s.uploads.filter((u) => u.id !== assetId);
    s.pieces = s.pieces.filter((p) => p.assetId !== assetId).map((p) => (p.skin === assetId ? { ...p, skin: undefined } : p));
    for (const a of this.db.ads) if (a.logoAssetId === assetId) a.logoAssetId = undefined;
    this.persist();
    return s;
  }
  savePieces(lotId: string, pieces: Piece[]) {
    const s = this.owned(lotId), plan = PLANS[s.plan];
    const bad = pieces.find((p) => !plan.pieces.includes(p.type));
    if (bad) throw new MarketError(`"${bad.type}" só está disponível no plano Premium.`);
    if (pieces.length > plan.maxPieces) throw new MarketError(`Limite de ${plan.maxPieces} peças no plano ${plan.name}.`);
    const kindOf = new Map(s.uploads.map((u) => [u.id, u.kind]));
    for (const p of pieces) {
      if (p.type === 'modelo' && kindOf.get(p.assetId ?? '') !== 'model') throw new MarketError('Modelo 3D não encontrado nos seus arquivos.');
      if (p.type === 'logo' && kindOf.get(p.assetId ?? '') !== 'logo') throw new MarketError('Logo não encontrada nos seus arquivos.');
      if (p.skin && kindOf.get(p.skin) !== 'texture') throw new MarketError('Textura não encontrada nos seus arquivos.');
    }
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

  ads() {
    const now = this.now();
    return this.db.ads.filter((a) => Date.parse(a.expiresAt) > now);
  }
  private checkAd(a: Pick<Ad, 'lotId' | 'title' | 'slogan' | 'logoAssetId' | 'color'>) {
    const me = this.db.profile.id;
    if (!Object.values(this.db.lots).some((s) => s.ownerId === me)) throw new MarketError('Só quem tem um terreno comprado pode anunciar no Shopping.');
    const s = this.db.lots[a.lotId];
    if (!s || s.ownerId !== me) throw new MarketError('Escolha um terreno seu para divulgar.');
    const title = a.title.trim();
    if (title.length < 2 || title.length > ADS.TITLE_MAX) throw new MarketError(`O nome no anúncio precisa ter de 2 a ${ADS.TITLE_MAX} letras.`);
    if (a.slogan.trim().length > ADS.SLOGAN_MAX) throw new MarketError(`A frase pode ter até ${ADS.SLOGAN_MAX} letras.`);
    if (a.logoAssetId && !s.uploads.some((u) => u.id === a.logoAssetId && u.kind === 'logo')) throw new MarketError('A logo precisa ser uma das enviadas para este terreno.');
    if (!Number.isInteger(a.color) || a.color < 0 || a.color > 0xffffff) throw new MarketError('Cor inválida.');
  }
  placeAd(input: AdInput, paymentToken: string): Ad {
    if (!AD_PANELS.some((p) => p.id === input.panelId)) throw new MarketError('Painel não encontrado.');
    if (!Number.isInteger(input.slot) || input.slot < 0 || input.slot >= ADS.SLOTS) throw new MarketError('Espaço inválido.');
    this.checkAd(input);
    const live = this.ads();
    if (live.some((a) => a.panelId === input.panelId && a.slot === input.slot)) throw new MarketError('Este espaço já está ocupado. Escolha outro.');
    const me = this.db.profile;
    if (live.filter((a) => a.panelId === input.panelId && a.ownerId === me.id).length >= ADS.PER_USER_PER_PANEL) throw new MarketError('Você já tem um anúncio neste painel. Escolha outro painel.');
    if (ADS.PRICE_CENTS > 0 && !paymentToken) throw new MarketError('Pagamento não confirmado.');
    const now = this.now();
    // Espaços vencidos saem da lista.
    this.db.ads = live;
    const ad: Ad = {
      id: uid('anuncio'), panelId: input.panelId, slot: input.slot, ownerId: me.id, ownerName: me.name, lotId: input.lotId,
      title: input.title.trim(), slogan: input.slogan.trim(), logoAssetId: input.logoAssetId || undefined, color: input.color,
      paidCents: ADS.PRICE_CENTS, paymentId: paymentToken, createdAt: new Date(now).toISOString(), expiresAt: new Date(now + ADS.DAYS * 86_400_000).toISOString(),
    };
    this.db.ads.push(ad);
    this.persist();
    return ad;
  }
  private myAd(adId: string) {
    const a = this.ads().find((x) => x.id === adId);
    if (!a) throw new MarketError('Anúncio não encontrado.');
    if (a.ownerId !== this.db.profile.id) throw new MarketError('Só quem fez o anúncio pode mudá-lo.');
    return a;
  }
  updateAd(adId: string, patch: Partial<Pick<Ad, 'title' | 'slogan' | 'logoAssetId' | 'color' | 'lotId'>>) {
    const a = this.myAd(adId);
    const next = { ...a, ...patch };
    this.checkAd(next);
    Object.assign(a, { ...patch, title: next.title.trim(), slogan: next.slogan.trim(), logoAssetId: next.logoAssetId || undefined });
    this.persist();
    return a;
  }
  removeAd(adId: string) {
    const a = this.myAd(adId);
    this.db.ads = this.db.ads.filter((x) => x !== a);
    this.persist();
  }
}

/** Simula a confirmação do provedor de pagamento (Pix / cartão). Na versão real: SDK do provedor + confirmação no servidor. */
export async function mockCharge(amountCents: number, description: string): Promise<string> {
  void description;
  await new Promise((r) => setTimeout(r, 600));
  return `pay_sim_${amountCents}_${Math.random().toString(36).slice(2, 10)}`;
}
