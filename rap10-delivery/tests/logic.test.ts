import { describe, expect, it } from 'vitest';
import { buildReport, canEditValues, deliveryPrice, fullAddress, gmapsNavLink, wazeLink, canTransition, courierPayFor, parseMoney, periodRange, routeLink, toCollect, waitingRequests, waLink } from '../src/logic';
import { seedDB } from '../src/seed';
import type { DeliveryRequest, Stop } from '../src/types';

const stop = (p: Partial<Stop> = {}): Stop => ({
  id: 's1', platform: 'ifood', orderCode: '', address: 'Rua A, 1', reference: '', customerName: '', customerPhone: '', fee: 700, collect: 'nada', collectAmount: 0, ...p,
});
const req = (p: Partial<DeliveryRequest> = {}): DeliveryRequest => ({
  id: 'r', number: 1, restaurantId: 'r1', stops: [stop()], readyInMin: 0, notes: '', status: 'aguardando', fee: 700, courierPay: 560, history: [], createdAt: Date.now(), ...p,
});

describe('formatação', () => {
  it('lê valores em reais', () => {
    expect(parseMoney('12,50')).toBe(1250);
    expect(parseMoney('12.50')).toBe(1250);
    expect(parseMoney('R$ 1.234,56')).toBe(123456);
    expect(parseMoney('abc')).toBe(0);
  });
  it('link do WhatsApp com DDI 55', () => expect(waLink('(11) 99999-8888')).toBe('https://wa.me/5511999998888'));
  it('rota com paradas intermediárias', () => {
    const url = routeLink('Rua R, 1', ['Rua A, 1', 'Rua B, 2']);
    expect(url).toContain('origin=Rua%20R');
    expect(url).toContain('destination=Rua%20B');
    expect(url).toContain('waypoints=Rua%20A');
  });
  it('soma quanto cobrar dos clientes', () => {
    expect(toCollect([stop({ collect: 'dinheiro', collectAmount: 3000 }), stop({ collect: 'nada', collectAmount: 999 })])).toBe(3000);
  });
});

describe('status da corrida', () => {
  it('restaurante só cancela antes da coleta', () => {
    expect(canTransition(req(), 'cancelada', 'restaurante')).toBe(true);
    expect(canTransition(req({ status: 'coletada' }), 'cancelada', 'restaurante')).toBe(false);
    expect(canTransition(req(), 'aceita', 'restaurante')).toBe(false);
  });
  it('entregador: aceita, desiste; coleta só com o restaurante; só termina com todas as paradas entregues', () => {
    expect(canTransition(req({ status: 'aceita' }), 'aguardando', 'entregador')).toBe(true);
    expect(canTransition(req({ status: 'aceita' }), 'coletada', 'entregador')).toBe(false); // precisa da liberação do restaurante
    expect(canTransition(req({ status: 'coletada' }), 'entregue', 'entregador')).toBe(false);
    expect(canTransition(req({ status: 'coletada', stops: [stop({ deliveredAt: 1 })] }), 'entregue', 'entregador')).toBe(true);
  });
  it('nada sai de entregue', () => expect(canTransition(req({ status: 'entregue' }), 'cancelada', 'adm')).toBe(false));
  it('chamadas livres: aguardando, mais antiga primeiro', () => {
    const list = [req({ id: 'a', createdAt: 2 }), req({ id: 'b', createdAt: 1 }), req({ id: 'c', status: 'aceita', courierId: 'c1' })];
    expect(waitingRequests(list).map((r) => r.id)).toEqual(['b', 'a']);
  });
});

describe('relatório', () => {
  it('soma só concluídas; lucro = valor das corridas − entregadores', () => {
    const db = seedDB();
    db.requests = [
      req({ id: '1', status: 'entregue', courierId: 'c1', stops: [stop(), stop({ id: 's2', collect: 'dinheiro', collectAmount: 4000 })], fee: 1400, courierPay: 1120 }),
      req({ id: '2', status: 'cancelada' }),
      req({ id: '3', status: 'entregue', restaurantId: 'r2', courierId: 'c1' }),
    ];
    const rep = buildReport(db, ...periodRange('hoje'));
    expect(rep.requests).toBe(3);
    expect(rep.done).toBe(2);
    expect(rep.stops).toBe(3);
    expect(rep.fees).toBe(2100);
    expect(rep.courierPay).toBe(1680);
    expect(rep.profit).toBe(420);
    expect(rep.cash).toBe(4000);
    expect(rep.byCourier[0]).toMatchObject({ id: 'c1', stops: 3, pay: 1680, cash: 4000 });
    expect(rep.byRestaurant.find((r) => r.id === 'r1')).toMatchObject({ fees: 1400, collected: 4000 });
  });
});

describe('regras de pagamento do entregador (escolhidas pelo dono)', () => {
  const base = seedDB().settings;
  const stops = [stop({ fee: 500 }), stop({ id: 's2', fee: 800 })];
  it('cada forma de pagamento', () => {
    expect(courierPayFor(stops, { ...base, courierPayMode: 'manual', courierPayValue: 0 })).toBe(0);
    expect(courierPayFor(stops, { ...base, courierPayMode: 'percentual', courierPayValue: 80 })).toBe(1040);
    expect(courierPayFor(stops, { ...base, courierPayMode: 'fixo_entrega', courierPayValue: 400 })).toBe(800);
    expect(courierPayFor(stops, { ...base, courierPayMode: 'fixo_corrida', courierPayValue: 900 })).toBe(900);
    expect(courierPayFor(stops, { ...base, courierPayMode: 'menos_taxa', courierPayValue: 100 })).toBe(1100);
    expect(courierPayFor([stop({ fee: 50 })], { ...base, courierPayMode: 'menos_taxa', courierPayValue: 100 })).toBe(0);
  });
  it('só dono e ADM mexem em valores', () => {
    expect(canEditValues('adm')).toBe(true);
    expect(canEditValues('dono')).toBe(true);
    expect(canEditValues('restaurante')).toBe(false);
    expect(canEditValues('entregador')).toBe(false);
  });
  it('saldo do restaurante quando o cobrado vai para o Rap10', () => {
    const db = seedDB();
    db.settings.collectedGoesTo = 'rap10';
    db.requests = [req({ status: 'entregue', fee: 700, stops: [stop({ collect: 'dinheiro', collectAmount: 4000 })] })];
    expect(buildReport(db, ...periodRange('hoje')).byRestaurant[0].balance).toBe(700 - 4000);
    db.settings.collectedGoesTo = 'restaurante';
    expect(buildReport(db, ...periodRange('hoje')).byRestaurant[0].balance).toBe(700);
  });
});

describe('preço por bairro (origem → destino) com mínimo', () => {
  it('específico da origem > padrão do destino > mínimo', () => {
    const db = seedDB();
    db.settings.minFee = 500;
    db.neighborhoods.find((n) => n.id === 'campo-novo')!.fee = 700;
    db.prices['centro>campo-novo'] = 600;
    db.prices['centro>combate'] = 300; // abaixo do mínimo
    expect(deliveryPrice(db, 'centro', 'campo-novo')).toBe(600);
    expect(deliveryPrice(db, 'baviera', 'campo-novo')).toBe(700); // sem preço específico: padrão
    expect(deliveryPrice(db, 'centro', 'combate')).toBe(500); // mínimo
    expect(deliveryPrice(db, 'centro', 'herval')).toBe(500); // sem nada: mínimo
    expect(deliveryPrice(db, 'centro', undefined)).toBe(0);
    db.settings.minFee = 0;
    expect(deliveryPrice(db, 'centro', 'herval')).toBe(0);
  });
  it('tem os bairros e distritos de Quixadá', () => {
    const names = seedDB().neighborhoods.map((n) => n.name);
    expect(names).toContain('Planalto Universitário');
    expect(names).toContain('Distrito Juatama');
    expect(new Set(seedDB().neighborhoods.map((n) => n.id)).size).toBe(names.length);
  });
});

describe('Maps e Waze', () => {
  it('endereço completo e links de navegação', () => {
    const db = seedDB();
    const full = fullAddress(db, 'Rua José Jucá, 100', 'campo-novo');
    expect(full).toBe('Rua José Jucá, 100, Campo Novo, Quixadá - CE');
    expect(gmapsNavLink(full)).toMatch(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=Rua%20Jos/);
    expect(wazeLink(full)).toMatch(/^https:\/\/waze\.com\/ul\?q=.*&navigate=yes$/);
    expect(fullAddress(db, 'Sítio X', 'juatama')).toBe('Sítio X, Juatama, Quixadá - CE');
  });
});
