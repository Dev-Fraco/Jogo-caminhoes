import type { Lot } from '../city/layout';
import type { PieceType, PlanId } from './types';

export interface Plan {
  id: PlanId;
  name: string;
  /** O que o plano inclui, para mostrar antes da compra. */
  features: string[];
  /** Peças que o dono pode usar. */
  pieces: PieceType[];
  maxPieces: number;
  maxModels: number;
  maxModelBytes: number;
  maxModelTriangles: number;
  maxImages: number;
  maxImageBytes: number;
}

const BASE: PieceType[] = ['piso', 'parede', 'vidro', 'laje', 'prateleira', 'balcao', 'produto', 'modelo', 'logo'];
const MB = 1024 * 1024;

export const PLANS: Record<PlanId, Plan> = {
  basico: {
    id: 'basico', name: 'Básico',
    features: ['Montar o estabelecimento', 'Enviar modelos 3D dos produtos', 'Texturas próprias nas paredes', 'Logo da marca'],
    pieces: BASE, maxPieces: 1500, maxModels: 30, maxModelBytes: 15 * MB, maxModelTriangles: 60_000, maxImages: 20, maxImageBytes: 4 * MB,
  },
  premium: {
    id: 'premium', name: 'Premium',
    features: ['Tudo do Básico', 'Lâmpadas com luz de verdade', 'Fitas de LED coloridas', 'Letreiros em neon', 'Mais modelos e modelos mais detalhados'],
    pieces: [...BASE, 'lampada', 'led', 'neon'], maxPieces: 6000, maxModels: 300, maxModelBytes: 60 * MB, maxModelTriangles: 300_000, maxImages: 100, maxImageBytes: 10 * MB,
  },
};

/** A partir deste preço o terreno vem com o plano Premium (o Lote Central sempre é Premium). */
export const PREMIUM_FROM_PRICE = 20_000;

export function planForLot(lot: Pick<Lot, 'price' | 'mega'>): Plan {
  return lot.mega || lot.price >= PREMIUM_FROM_PRICE ? PLANS.premium : PLANS.basico;
}
