import type { DB } from './types';

/** Dados de demonstração. Tudo aqui pode ser apagado/alterado pelo dono ou ADM. */
export function seedDB(now = Date.now()): DB {
  return {
    version: 2,
    settings: {
      appName: 'Rap10 Delivery',
      city: 'Minha Cidade',
      ownerWhatsapp: '',
      courierPayMode: 'manual',
      courierPayValue: 0,
      collectedGoesTo: 'a_definir',
      acceptingRequests: true,
    },
    neighborhoods: [
      { id: 'b1', name: 'Centro', fee: 500 },
      { id: 'b2', name: 'Jardim América', fee: 700 },
      { id: 'b3', name: 'Vila Nova', fee: 800 },
      { id: 'b4', name: 'Zona Rural (perto)', fee: 1500 },
    ],
    restaurants: [
      { id: 'r1', name: 'Lanchonete do Zé', phone: '', address: 'Rua Principal, 100', neighborhoodId: 'b1', active: true, createdAt: now },
      { id: 'r2', name: 'Pizzaria Bella', phone: '', address: 'Av. Brasil, 250', neighborhoodId: 'b2', active: true, createdAt: now },
      { id: 'r3', name: 'Açaí Point', phone: '', address: 'Praça da Matriz, 12', neighborhoodId: 'b1', active: true, createdAt: now },
    ],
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
    requests: [],
    logs: [{ id: 'l0', at: now, text: 'Sistema criado com dados de demonstração' }],
    nextNumber: 1,
  };
}
