export type PieceType = 'piso' | 'parede' | 'vidro' | 'laje' | 'prateleira' | 'balcao' | 'luminaria' | 'produto';
export type ProductShape = 'caixa' | 'garrafa' | 'bola' | 'tela';

export interface Product {
  sku: string;
  name: string;
  /** Preço em centavos (evita erro de arredondamento com dinheiro). */
  priceCents: number;
  stock: number;
  description: string;
  shape: ProductShape;
  color: number;
}

export interface Piece {
  id: string;
  type: PieceType;
  x: number; y: number; z: number;
  /** Rotação em passos de 90°. */
  rot: number;
  color?: number;
  product?: Product;
}

export interface Address {
  fullName: string;
  cpf: string;
  cep: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
  phone: string;
}

export interface UserProfile { id: string; name: string; address: Address | null }

export interface LotState {
  lotId: string;
  ownerId: string;
  ownerName: string;
  storeName: string;
  /** Endpoint do sistema da empresa que recebe os pedidos (ex.: integração da loja). */
  webhookUrl: string;
  boughtAt: string;
  paymentId: string;
  pieces: Piece[];
}

export type OrderStatus = 'pago' | 'enviado_ao_lojista' | 'despachado' | 'entregue' | 'cancelado';

export interface Order {
  id: string;
  lotId: string;
  storeName: string;
  sku: string;
  productName: string;
  priceCents: number;
  qty: number;
  buyerId: string;
  shipTo: Address;
  status: OrderStatus;
  paymentId: string;
  createdAt: string;
}

export const fmtCents = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
