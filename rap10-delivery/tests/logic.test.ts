import { describe, expect, it } from 'vitest';
import { availableForCourier, buildReport, calcTotals, canTransition, parseMoney, periodRange, waLink } from '../src/logic';
import { seedDB } from '../src/seed';
import type { Order } from '../src/types';

const order = (p: Partial<Order> = {}): Order => ({
  id: 'o1', number: 1, restaurantId: 'r1', customerName: 'Ana', customerPhone: '11999998888', address: 'Rua A, 1', reference: '',
  items: [{ name: 'X', price: 2000, qty: 2 }], subtotal: 4000, deliveryFee: 500, total: 4500, payment: 'pix', notes: '',
  source: 'app', status: 'novo', commission: 400, courierPay: 400, history: [], createdAt: Date.now(), ...p,
});

describe('dinheiro', () => {
  it('lê valores em reais', () => {
    expect(parseMoney('12,50')).toBe(1250);
    expect(parseMoney('12.50')).toBe(1250);
    expect(parseMoney('R$ 1.234,56')).toBe(123456);
    expect(parseMoney('abc')).toBe(0);
  });
  it('soma o pedido', () => {
    expect(calcTotals([{ name: 'a', price: 1000, qty: 3 }], 500)).toEqual({ subtotal: 3000, total: 3500 });
  });
  it('link do WhatsApp com DDI 55', () => {
    expect(waLink('(11) 99999-8888')).toBe('https://wa.me/5511999998888');
  });
});

describe('status', () => {
  it('restaurante segue o fluxo', () => {
    expect(canTransition(order(), 'aceito', 'restaurante')).toBe(true);
    expect(canTransition(order(), 'pronto', 'restaurante')).toBe(false);
    expect(canTransition(order({ status: 'em_rota' }), 'cancelado', 'restaurante')).toBe(false);
  });
  it('entregador só retira com entrega atribuída e pedido pronto', () => {
    expect(canTransition(order({ status: 'pronto' }), 'em_rota', 'entregador')).toBe(false);
    expect(canTransition(order({ status: 'pronto', courierId: 'c1' }), 'em_rota', 'entregador')).toBe(true);
    expect(canTransition(order({ status: 'preparando', courierId: 'c1' }), 'em_rota', 'entregador')).toBe(false);
    expect(canTransition(order({ status: 'em_rota', courierId: 'c1' }), 'entregue', 'entregador')).toBe(true);
  });
  it('nada sai de entregue', () => {
    expect(canTransition(order({ status: 'entregue' }), 'cancelado', 'adm')).toBe(false);
  });
  it('entregas livres: aceitas e sem entregador', () => {
    const list = [order({ id: 'a', status: 'novo' }), order({ id: 'b', status: 'preparando' }), order({ id: 'c', status: 'pronto', courierId: 'c1' })];
    expect(availableForCourier(list).map((o) => o.id)).toEqual(['b']);
  });
});

describe('relatório', () => {
  it('soma só entregues e calcula receita do Rap10', () => {
    const db = seedDB();
    db.orders = [
      order({ id: '1', status: 'entregue', courierId: 'c1' }),
      order({ id: '2', status: 'cancelado' }),
      order({ id: '3', status: 'entregue', restaurantId: 'r2', courierId: 'c1' }),
    ];
    const rep = buildReport(db, ...periodRange('hoje'));
    expect(rep.orders).toBe(3);
    expect(rep.delivered).toBe(2);
    expect(rep.sales).toBe(8000);
    expect(rep.commission).toBe(800);
    expect(rep.courierPay).toBe(800);
    expect(rep.platformRevenue).toBe(800 + 1000 - 800);
    expect(rep.byCourier[0]).toMatchObject({ id: 'c1', deliveries: 2, pay: 800 });
    expect(rep.byRestaurant).toHaveLength(2);
  });
});
