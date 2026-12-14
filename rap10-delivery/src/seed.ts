import type { DB, MenuItem } from './types';

/** Dados de demonstração. Tudo aqui pode ser apagado/alterado pelo dono ou ADM. */
export function seedDB(now = Date.now()): DB {
  const menu: MenuItem[] = [];
  const add = (restaurantId: string, category: string, items: [string, string, number][]) => {
    for (const [name, description, price] of items) {
      menu.push({ id: `m${menu.length + 1}`, restaurantId, name, description, category, price, available: true });
    }
  };
  add('r1', 'Lanches', [
    ['X-Burguer', 'Pão, carne 120g, queijo, alface e tomate', 1800],
    ['X-Bacon', 'Pão, carne 120g, queijo, bacon e salada', 2200],
    ['X-Tudo', 'Carne, frango, bacon, ovo, presunto, queijo e salada', 2900],
  ]);
  add('r1', 'Porções', [['Batata frita', 'Porção 400g', 2000]]);
  add('r1', 'Bebidas', [['Refrigerante lata', '350ml', 600], ['Refrigerante 2L', '', 1300]]);
  add('r2', 'Pizzas', [
    ['Pizza Calabresa G', '8 fatias', 4500],
    ['Pizza Frango c/ Catupiry G', '8 fatias', 5200],
    ['Pizza Portuguesa G', '8 fatias', 5200],
  ]);
  add('r2', 'Bebidas', [['Refrigerante 2L', '', 1400]]);
  add('r3', 'Açaí', [
    ['Açaí 300ml', '2 complementos', 1500],
    ['Açaí 500ml', '3 complementos', 2200],
    ['Açaí 700ml', '4 complementos', 2800],
  ]);

  return {
    version: 1,
    settings: {
      appName: 'Rap10 Delivery',
      city: 'Minha Cidade',
      ownerWhatsapp: '',
      courierSharePct: 80,
      defaultCommissionPct: 10,
      acceptingOrders: true,
    },
    neighborhoods: [
      { id: 'b1', name: 'Centro', fee: 500 },
      { id: 'b2', name: 'Jardim América', fee: 700 },
      { id: 'b3', name: 'Vila Nova', fee: 800 },
      { id: 'b4', name: 'Zona Rural (perto)', fee: 1500 },
    ],
    restaurants: [
      { id: 'r1', name: 'Lanchonete do Zé', category: 'Lanches', phone: '', address: 'Rua Principal, 100', neighborhoodId: 'b1', commissionPct: 10, prepMinutes: 25, open: true, active: true, createdAt: now },
      { id: 'r2', name: 'Pizzaria Bella', category: 'Pizzas', phone: '', address: 'Av. Brasil, 250', neighborhoodId: 'b2', commissionPct: 12, prepMinutes: 40, open: true, active: true, createdAt: now },
      { id: 'r3', name: 'Açaí Point', category: 'Açaí e sobremesas', phone: '', address: 'Praça da Matriz, 12', neighborhoodId: 'b1', commissionPct: 8, prepMinutes: 10, open: false, active: true, createdAt: now },
    ],
    menu,
    couriers: [
      { id: 'c1', name: 'Carlos', phone: '', vehicle: 'moto', plate: 'ABC1D23', online: true, active: true, createdAt: now },
      { id: 'c2', name: 'João', phone: '', vehicle: 'moto', plate: 'XYZ9K87', online: false, active: true, createdAt: now },
    ],
    users: [
      { id: 'u1', name: 'Desenvolvedor', login: 'adm', pin: '1234', role: 'adm', active: true, createdAt: now },
      { id: 'u2', name: 'Dono Rap10', login: 'dono', pin: '1234', role: 'dono', active: true, createdAt: now },
      { id: 'u3', name: 'Lanchonete do Zé', login: 'lanchonete', pin: '1234', role: 'restaurante', restaurantId: 'r1', active: true, createdAt: now },
      { id: 'u4', name: 'Pizzaria Bella', login: 'pizzaria', pin: '1234', role: 'restaurante', restaurantId: 'r2', active: true, createdAt: now },
      { id: 'u5', name: 'Açaí Point', login: 'acai', pin: '1234', role: 'restaurante', restaurantId: 'r3', active: true, createdAt: now },
      { id: 'u6', name: 'Carlos', login: 'carlos', pin: '1234', role: 'entregador', courierId: 'c1', active: true, createdAt: now },
      { id: 'u7', name: 'João', login: 'joao', pin: '1234', role: 'entregador', courierId: 'c2', active: true, createdAt: now },
    ],
    orders: [],
    logs: [{ id: 'l0', at: now, text: 'Sistema criado com dados de demonstração' }],
    nextOrderNumber: 1001,
  };
}
