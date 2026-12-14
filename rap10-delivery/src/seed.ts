import type { DB, Neighborhood } from './types';

/** Bairros de Quixadá (lista dos Correios) e distritos. O dono pode renomear, apagar e adicionar. */
export const QUIXADA_BAIRROS = [
  'Centro', 'Alto da Boa Vista', 'Alto São Francisco', 'Baviera', 'Boto', 'Campo Novo', 'Campo Velho', 'Carrascal', 'Cedro', 'Cohab',
  'Combate', 'Curicaca', 'Herval', 'Irajá', 'Jardim dos Monólitos', 'Monte Alegre', 'Nova Jerusalém', 'Planalto Renascer',
  'Planalto Universitário', 'Putiú', 'São João', 'Triângulo',
];
export const QUIXADA_DISTRITOS = [
  'Califórnia', 'Cipó dos Anjos', 'Custódio', 'Daniel de Queiroz', 'Dom Maurício', 'Juatama', 'Riacho Verde', 'São Bento', 'São João dos Queiroz', 'Tapuiará',
];

export const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function quixadaNeighborhoods(): Neighborhood[] {
  return [
    ...QUIXADA_BAIRROS.map((name) => ({ id: slug(name), name, fee: 0 })),
    ...QUIXADA_DISTRITOS.map((name) => ({ id: slug(name), name: `Distrito ${name}`, fee: 0 })),
    { id: 'zona-rural', name: 'Zona rural', fee: 0 },
  ];
}

/** Dados de demonstração. Tudo aqui pode ser apagado/alterado pelo dono ou ADM. */
export function seedDB(now = Date.now()): DB {
  return {
    version: 2,
    settings: {
      appName: 'Rap10 Delivery',
      city: 'Quixadá - CE',
      ownerWhatsapp: '',
      courierPayMode: 'manual',
      courierPayValue: 0,
      collectedGoesTo: 'a_definir',
      minFee: 500,
      closedMessage: 'O Rap10 está fechado no momento. Voltamos em breve!',
      dispatchMode: 'proximidade',
      offerSeconds: 45,
      maxActivePerCourier: 2,
      comboEnabled: true,
      comboKm: 1,
      lateMinutes: 5,
      maintenance: false,
      maintenanceMessage: 'App em manutenção. Volte em alguns minutos.',
      acceptingRequests: true,
    },
    neighborhoods: quixadaNeighborhoods(),
    prices: {},
    restaurants: [
      { id: 'r1', name: 'Lanchonete do Zé', phone: '', address: 'Rua Principal, 100', neighborhoodId: 'centro', lat: -4.9712, lng: -39.0148, active: true, createdAt: now },
      { id: 'r2', name: 'Pizzaria Bella', phone: '', address: 'Av. Brasil, 250', neighborhoodId: 'campo-novo', lat: -4.9598, lng: -39.0236, active: true, createdAt: now },
      { id: 'r3', name: 'Açaí Point', phone: '', address: 'Praça da Matriz, 12', neighborhoodId: 'centro', lat: -4.9701, lng: -39.0161, active: true, createdAt: now },
    ],
    couriers: [
      { id: 'c1', name: 'Carlos', phone: '', vehicle: 'moto', plate: 'ABC1D23', online: true, active: true, createdAt: now, lastNeighborhoodId: 'centro' },
      { id: 'c2', name: 'João', phone: '', vehicle: 'moto', plate: 'XYZ9K87', online: false, active: true, createdAt: now, lastNeighborhoodId: 'campo-novo' },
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
    settlements: [],
    notices: [],
    logs: [{ id: 'l0', at: now, text: 'Sistema criado com dados de demonstração' }],
    nextNumber: 1,
  };
}
