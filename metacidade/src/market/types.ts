export type PieceType =
  | 'piso' | 'parede' | 'vidro' | 'laje' | 'prateleira' | 'balcao' | 'produto'
  /** Modelo 3D enviado pelo dono (pode ser vendido como produto). */
  | 'modelo'
  /** Imagem do dono (logo) presa numa parede. */
  | 'logo'
  /** Só no plano Premium: iluminação. */
  | 'lampada' | 'led' | 'neon';
export type PlanId = 'basico' | 'premium';
export type UploadKind = 'model' | 'texture' | 'logo';

/** Arquivo enviado pelo dono do terreno (o conteúdo fica guardado à parte, pelo id). */
export interface UploadedAsset {
  id: string;
  kind: UploadKind;
  name: string;
  /** Extensão original: glb, gltf, fbx, obj, 3ds, png, jpg, webp. */
  ext: string;
  bytes: number;
  /** Modelos: número de triângulos. */
  triangles?: number;
  /** Imagens: largura / altura. */
  aspect?: number;
  /** Modelos: medidas em metros (largura, altura, profundidade) depois de ajustar a escala. */
  size?: [number, number, number];
  uploadedAt: string;
}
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
  /** modelo / logo: id do arquivo enviado. */
  assetId?: string;
  /** Paredes, pisos, lajes e balcões: textura enviada pelo dono no lugar da padrão. */
  skin?: string;
  /** Tamanho relativo (modelo, logo, neon). */
  scale?: number;
  /** Texto do letreiro neon. */
  text?: string;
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
  plan: PlanId;
  pieces: Piece[];
  uploads: UploadedAsset[];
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

/** Anúncio num painel do Shopping (só quem tem terreno pode anunciar). */
export interface Ad {
  id: string;
  panelId: string;
  /** Espaço do painel (0 a 9). */
  slot: number;
  ownerId: string;
  ownerName: string;
  /** Terreno/loja divulgado: o anúncio leva até lá. */
  lotId: string;
  title: string;
  slogan: string;
  /** Logo enviada pelo dono para este terreno (opcional). */
  logoAssetId?: string;
  color: number;
  paidCents: number;
  paymentId: string;
  createdAt: string;
  expiresAt: string;
}
