import { describe, expect, it } from 'vitest';
import { assignCourier, createRequest, deliverStop, editValues, getDB, login, resetDemo, saveSettings, setStatus, takeRequest } from '../src/store';
import type { Stop } from '../src/types';

const stop = (id: string, fee: number, p: Partial<Stop> = {}): Stop => ({
  id, platform: 'ifood', orderCode: '', address: `Rua ${id}`, reference: '', customerName: '', customerPhone: '', fee, collect: 'nada', collectAmount: 0, ...p,
});

describe('fluxo de uma corrida', () => {
  it('restaurante chama, entregador aceita, coleta e entrega cada parada', () => {
    resetDemo();
    saveSettings({ ...getDB().settings, courierPayMode: 'percentual', courierPayValue: 80 });
    expect(typeof login('lanchonete', '1234')).toBe('object');
    expect(login('lanchonete', '0000')).toBe('Usuário ou senha incorretos');

    const r = createRequest({ restaurantId: 'r1', stops: [stop('a', 500), stop('b', 800, { collect: 'dinheiro', collectAmount: 4500, changeFor: 5000 })], readyInMin: 10, notes: '' });
    expect(r.number).toBe(1);
    expect(r.fee).toBe(1300);
    expect(r.courierPay).toBe(1040); // 80%

    expect(takeRequest(r.id, 'c1')).toBe(true);
    expect(takeRequest(r.id, 'c2')).toBe(false); // já pega
    expect(setStatus(r.id, 'aguardando', 'entregador', 'desistiu')).toBe(true);
    expect(getDB().requests[0].courierId).toBeUndefined();
    expect(takeRequest(r.id, 'c2')).toBe(true);

    expect(deliverStop(r.id, 'a')).toBe(false); // ainda não coletou
    expect(setStatus(r.id, 'coletada', 'entregador')).toBe(true);
    expect(deliverStop(r.id, 'a')).toBe(true);
    expect(getDB().requests[0].status).toBe('coletada');
    expect(deliverStop(r.id, 'b')).toBe(true);

    const saved = getDB().requests[0];
    expect(saved.status).toBe('entregue');
    expect(saved.history.map((h) => h.status)).toEqual(['aguardando', 'aceita', 'aguardando', 'aceita', 'coletada', 'entregue']);
  });

  it('dono atribui e retira entregador', () => {
    resetDemo();
    const r = createRequest({ restaurantId: 'r2', stops: [stop('a', 700)], readyInMin: 0, notes: '' });
    assignCourier(r.id, 'c2');
    expect(getDB().requests[0]).toMatchObject({ status: 'aceita', courierId: 'c2' });
    assignCourier(r.id, undefined);
    expect(getDB().requests[0]).toMatchObject({ status: 'aguardando', courierId: undefined });
    expect(setStatus(r.id, 'cancelada', 'restaurante', 'cliente desistiu')).toBe(true);
    expect(getDB().requests[0].cancelReason).toBe('cliente desistiu');
  });

  it('valores: começa em aberto e só dono/ADM alteram', () => {
    resetDemo();
    const r = createRequest({ restaurantId: 'r1', stops: [stop('a', 500), stop('b', 800)], readyInMin: 0, notes: '' });
    expect(r.courierPay).toBe(0); // modo padrão: definido em cada corrida
    expect(editValues(r.id, 'restaurante', { a: 100 }, 999)).toBe(false);
    expect(editValues(r.id, 'entregador', { a: 100 }, 999)).toBe(false);
    expect(editValues(r.id, 'dono', { a: 600 }, 1000)).toBe(true);
    expect(getDB().requests[0]).toMatchObject({ fee: 1400, courierPay: 1000 });
    expect(editValues(r.id, 'adm', {}, 1100)).toBe(true);
    expect(getDB().requests[0]).toMatchObject({ fee: 1400, courierPay: 1100 });
  });

  it('dono/ADM podem definir o pagamento na hora da chamada', () => {
    resetDemo();
    const r = createRequest({ restaurantId: 'r1', stops: [stop('a', 500)], readyInMin: 0, notes: '', courierPay: 450 });
    expect(r.courierPay).toBe(450);
  });
});
