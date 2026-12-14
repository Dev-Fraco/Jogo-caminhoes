/** Valores em dinheiro são sempre em CENTAVOS (inteiros) para não ter erro de arredondamento. */

export type Role = 'adm' | 'dono' | 'restaurante' | 'entregador';

export interface User {
  id: string;
  name: string;
  login: string; // usuário para entrar (minúsculo)
  pin: string; // senha numérica
  role: Role;
  restaurantId?: string;
  courierId?: string;
  active: boolean;
  createdAt: number;
}

export interface Restaurant {
  id: string;
  name: string;
  phone: string;
  address: string; // onde o entregador retira
  neighborhoodId?: string; // bairro do restaurante: define a tabela de preços usada
  active: boolean;
  createdAt: number;
}

export type Vehicle = 'moto' | 'bike' | 'carro';

export interface Courier {
  id: string;
  name: string;
  phone: string;
  vehicle: Vehicle;
  plate: string;
  online: boolean;
  active: boolean;
  createdAt: number;
}

export interface Neighborhood {
  id: string;
  name: string;
  fee: number; // valor padrão para entregar neste bairro (vale quando não há preço específico para a origem); 0 = sem valor
}

/** De onde veio o pedido que o restaurante recebeu. */
export type Platform = 'ifood' | '99food' | 'aiqfome' | 'whatsapp' | 'telefone' | 'outro';
export type CollectMethod = 'nada' | 'dinheiro' | 'cartao' | 'pix';

/** Uma parada da rota: um endereço onde o entregador deixa um pedido. */
export interface Stop {
  id: string;
  platform: Platform;
  orderCode: string; // nº do pedido na plataforma
  address: string;
  neighborhoodId?: string;
  reference: string;
  customerName: string;
  customerPhone: string;
  fee: number; // valor da entrega desta parada
  collect: CollectMethod; // o entregador precisa cobrar do cliente?
  collectAmount: number; // quanto cobrar
  changeFor?: number; // troco para quanto (dinheiro)
  deliveredAt?: number;
}

export type RequestStatus = 'aguardando' | 'aceita' | 'coletada' | 'entregue' | 'cancelada';

export interface StatusChange {
  status: RequestStatus;
  at: number;
  by?: string; // id do usuário
  note?: string;
}

/** Chamada de entregador feita por um restaurante. */
export interface DeliveryRequest {
  id: string;
  number: number;
  restaurantId: string;
  stops: Stop[];
  readyInMin: number; // 0 = já está pronto
  notes: string;
  status: RequestStatus;
  courierId?: string;
  /** Guardados na hora da chamada: mudar a configuração depois não altera corridas antigas. */
  fee: number; // total da corrida (soma das paradas) — o restaurante paga ao Rap10
  courierPay: number; // quanto o entregador recebe (pode ser ajustado pelo dono/ADM)
  cancelReason?: string;
  history: StatusChange[];
  createdAt: number;
}

/**
 * Como o entregador é pago (o dono escolhe e pode mudar quando quiser):
 *  - percentual:   % do valor da corrida
 *  - fixo_entrega: valor fixo por entrega (parada)
 *  - fixo_corrida: valor fixo por corrida
 *  - menos_taxa:   recebe o valor da entrega e o Rap10 fica com um valor fixo por entrega
 *  - manual:       o dono/ADM define o valor em cada corrida
 */
export type CourierPayMode = 'percentual' | 'fixo_entrega' | 'fixo_corrida' | 'menos_taxa' | 'manual';
/** Para quem vai o que o entregador cobra dos clientes. */
export type CollectedDestination = 'restaurante' | 'rap10' | 'a_definir';

export interface Settings {
  appName: string;
  city: string;
  ownerWhatsapp: string;
  courierPayMode: CourierPayMode;
  courierPayValue: number; // % (modo percentual) ou centavos (modos fixos)
  collectedGoesTo: CollectedDestination;
  minFee: number; // valor mínimo de qualquer entrega (centavos)
  acceptingRequests: boolean;
}

export interface LogEntry {
  id: string;
  at: number;
  userId?: string;
  text: string;
}

export interface DB {
  version: 2;
  users: User[];
  restaurants: Restaurant[];
  couriers: Courier[];
  neighborhoods: Neighborhood[];
  /** Tabela do dono: preço da entrega saindo do bairro A para o bairro B. Chave `origem>destino`. */
  prices: Record<string, number>;
  requests: DeliveryRequest[];
  settings: Settings;
  logs: LogEntry[];
  nextNumber: number;
}
