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
  /** Ocorrência informada pelo entregador (cliente ausente, endereço errado…). */
  problem?: { reason: ProblemReason; note: string; at: number };
  returnedAt?: number; // pedido devolvido ao restaurante (conta como parada encerrada)
}

export type ProblemReason = 'cliente_ausente' | 'endereco_errado' | 'cliente_recusou' | 'pagamento' | 'pedido_danificado' | 'acidente' | 'outro';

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
  readyAt?: number; // restaurante avisou que o pedido ficou pronto
  arrivedAt?: number; // entregador avisou que chegou no restaurante
  rating?: { stars: number; comment: string; at: number }; // restaurante avalia o entregador
  history: StatusChange[];
  createdAt: number;
}

/** Lançamento financeiro do dono: pagou um entregador ou recebeu de um restaurante. */
export interface Settlement {
  id: string;
  kind: 'pagamento_entregador' | 'recebimento_restaurante';
  partyId: string; // id do entregador ou do restaurante
  amount: number;
  note: string;
  at: number;
  by?: string;
}

export type Audience = 'todos' | 'restaurantes' | 'entregadores';

/** Aviso do Rap10 que aparece no topo do app de restaurantes e/ou entregadores. */
export interface Notice {
  id: string;
  text: string;
  audience: Audience;
  active: boolean;
  at: number;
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
  closedMessage: string; // aparece para o restaurante quando as chamadas estão pausadas
  dispatchMode: 'todos' | 'dono'; // chamada vai para todos os entregadores online, ou o dono escolhe quem leva
  maxActivePerCourier: number; // corridas ao mesmo tempo por entregador (0 = sem limite)
  lateMinutes: number; // depois de quantos minutos sem entregador a corrida fica em alerta
  maintenance: boolean; // ADM: bloqueia o acesso de todos menos o ADM
  maintenanceMessage: string;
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
  settlements: Settlement[];
  notices: Notice[];
  settings: Settings;
  logs: LogEntry[];
  nextNumber: number;
}
