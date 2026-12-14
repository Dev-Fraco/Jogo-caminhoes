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

import { addSettlement, changeOwnPin, markArrived, markReady, purgeOld, rateRequest, reportProblem, returnStop } from '../src/store';
import { balances, courierRating, hasProblem, knownAddresses, noticesFor } from '../src/logic';

describe('novas opções', () => {
  it('pronto, chegou, ocorrência, devolução e avaliação', () => {
    resetDemo();
    const r = createRequest({ restaurantId: 'r1', stops: [stop('a', 500), stop('b', 700)], readyInMin: 15, notes: '', courierPay: 900 });
    markReady(r.id);
    expect(getDB().requests[0].readyAt).toBeTruthy();
    takeRequest(r.id, 'c1');
    markArrived(r.id);
    expect(getDB().requests[0].arrivedAt).toBeTruthy();
    setStatus(r.id, 'coletada', 'entregador');
    deliverStop(r.id, 'a');
    reportProblem(r.id, 'b', 'cliente_ausente', 'ninguém atende');
    expect(hasProblem(getDB().requests[0])).toBe(true);
    expect(setStatus(r.id, 'entregue', 'entregador')).toBe(false); // falta a parada b
    returnStop(r.id, 'b');
    expect(getDB().requests[0].status).toBe('entregue');
    expect(hasProblem(getDB().requests[0])).toBe(false);
    rateRequest(r.id, 4, 'rápido');
    expect(courierRating(getDB(), 'c1')).toEqual({ avg: 4, count: 1 });
    expect(knownAddresses(getDB(), 'r1').map((s) => s.address)).toEqual(['Rua a', 'Rua b']);
  });

  it('limite de corridas e distribuição só pelo dono', () => {
    resetDemo();
    saveSettings({ ...getDB().settings, maxActivePerCourier: 1 });
    const a = createRequest({ restaurantId: 'r1', stops: [stop('a', 500)], readyInMin: 0, notes: '' });
    const b = createRequest({ restaurantId: 'r1', stops: [stop('b', 500)], readyInMin: 0, notes: '' });
    expect(takeRequest(a.id, 'c1')).toBe(true);
    expect(takeRequest(b.id, 'c1')).toBe(false); // limite 1
    saveSettings({ ...getDB().settings, maxActivePerCourier: 0, dispatchMode: 'dono' });
    expect(takeRequest(b.id, 'c1')).toBe(false); // só o dono distribui
    assignCourier(b.id, 'c1');
    expect(getDB().requests.find((x) => x.id === b.id)!.courierId).toBe('c1');
  });

  it('financeiro: saldos descontam os acertos', () => {
    resetDemo();
    const r = createRequest({ restaurantId: 'r1', stops: [stop('a', 1000)], readyInMin: 0, notes: '', courierPay: 800 });
    assignCourier(r.id, 'c1');
    setStatus(r.id, 'coletada', 'dono');
    setStatus(r.id, 'entregue', 'dono');
    addSettlement({ kind: 'recebimento_restaurante', partyId: 'r1', amount: 400, note: '' });
    addSettlement({ kind: 'pagamento_entregador', partyId: 'c1', amount: 800, note: 'pix' });
    const b = balances(getDB());
    expect(b.restaurants.find((x) => x.id === 'r1')).toMatchObject({ owed: 1000, received: 400, balance: 600 });
    expect(b.couriers.find((x) => x.id === 'c1')).toMatchObject({ earned: 800, paid: 800, balance: 0 });
  });

  it('avisos por público, manutenção, senha própria e limpeza', () => {
    resetDemo();
    const db = getDB();
    const notices = [
      { id: '1', text: 'todos', audience: 'todos' as const, active: true, at: 0 },
      { id: '2', text: 'rest', audience: 'restaurantes' as const, active: true, at: 0 },
      { id: '3', text: 'off', audience: 'entregadores' as const, active: false, at: 0 },
    ];
    expect(noticesFor(notices, 'restaurante').map((n) => n.id)).toEqual(['1', '2']);
    expect(noticesFor(notices, 'entregador').map((n) => n.id)).toEqual(['1']);

    saveSettings({ ...db.settings, maintenance: true, maintenanceMessage: 'Volta já' });
    expect(login('dono', '1234')).toBe('Volta já');
    expect(typeof login('adm', '1234')).toBe('object');
    saveSettings({ ...getDB().settings, maintenance: false });

    expect(changeOwnPin('u2', '0000', '5678')).toBe('Senha atual incorreta');
    expect(changeOwnPin('u2', '1234', '5678')).toBeNull();
    expect(typeof login('dono', '5678')).toBe('object');

    const old = createRequest({ restaurantId: 'r1', stops: [stop('a', 500)], readyInMin: 0, notes: '' });
    setStatus(old.id, 'cancelada', 'dono');
    expect(purgeOld(30)).toBe(0); // é de hoje
  });
});
