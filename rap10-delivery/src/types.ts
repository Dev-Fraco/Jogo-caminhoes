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
  category: string;
  phone: string;
  address: string;
  neighborhoodId?: string;
  commissionPct: number; // % que o Rap10 cobra sobre o valor dos produtos
  prepMinutes: number;
  open: boolean;
  active: boolean;
  createdAt: number;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  name: string;
  description: string;
  category: string;
  price: number;
  available: boolean;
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
  fee: number; // taxa de entrega cobrada do cliente
}

export interface OrderItem {
  menuItemId?: string;
  name: string;
  price: number;
  qty: number;
  note?: string;
}

export type OrderStatus = 'novo' | 'aceito' | 'preparando' | 'pronto' | 'em_rota' | 'entregue' | 'cancelado';
export type Payment = 'pix' | 'dinheiro' | 'cartao';
export type OrderSource = 'app' | 'whatsapp' | 'telefone' | 'balcao';

export interface StatusChange {
  status: OrderStatus;
  at: number;
  by?: string; // id do usuário
}

export interface Order {
  id: string;
  number: number;
  restaurantId: string;
  customerName: string;
  customerPhone: string;
  address: string;
  reference: string;
  neighborhoodId?: string;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  payment: Payment;
  changeFor?: number; // troco para quanto (dinheiro)
  notes: string;
  source: OrderSource;
  status: OrderStatus;
  courierId?: string;
  /** Guardados no momento do pedido: mudar a configuração depois não altera pedidos antigos. */
  commission: number; // quanto o restaurante deve ao Rap10
  courierPay: number; // quanto o entregador recebe
  cancelReason?: string;
  history: StatusChange[];
  createdAt: number;
}

export interface Settings {
  appName: string;
  city: string;
  ownerWhatsapp: string;
  courierSharePct: number; // % da taxa de entrega que vai para o entregador
  defaultCommissionPct: number;
  acceptingOrders: boolean;
}

export interface LogEntry {
  id: string;
  at: number;
  userId?: string;
  text: string;
}

export interface DB {
  version: 1;
  users: User[];
  restaurants: Restaurant[];
  menu: MenuItem[];
  couriers: Courier[];
  neighborhoods: Neighborhood[];
  orders: Order[];
  settings: Settings;
  logs: LogEntry[];
  nextOrderNumber: number;
}
