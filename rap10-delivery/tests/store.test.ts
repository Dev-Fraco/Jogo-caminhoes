import { describe, expect, it } from 'vitest';
import { createOrder, getDB, login, resetDemo, setStatus, takeDelivery } from '../src/store';

describe('fluxo completo de um pedido', () => {
  it('cliente pede, restaurante prepara, entregador entrega', () => {
    resetDemo();
    expect(typeof login('dono', '1234')).toBe('object');
    expect(login('dono', '0000')).toBe('Usuário ou senha incorretos');

    const o = createOrder({
      restaurantId: 'r1', customerName: 'Ana', customerPhone: '11999998888', address: 'Rua A, 1', reference: '', neighborhoodId: 'b1',
      deliveryFee: 500, items: [{ name: 'X-Burguer', price: 1800, qty: 2 }], payment: 'dinheiro', changeFor: 5000, notes: '', source: 'app',
    });
    expect(o.number).toBe(1001);
    expect(o.total).toBe(4100);
    expect(o.commission).toBe(360); // 10% de 36,00
    expect(o.courierPay).toBe(400); // 80% de 5,00

    expect(setStatus(o.id, 'aceito', 'restaurante')).toBe(true);
    expect(takeDelivery(o.id, 'c1')).toBe(true);
    expect(takeDelivery(o.id, 'c2')).toBe(false); // já pego
    expect(setStatus(o.id, 'em_rota', 'entregador')).toBe(false); // ainda não está pronto
    setStatus(o.id, 'preparando', 'restaurante');
    setStatus(o.id, 'pronto', 'restaurante');
    expect(setStatus(o.id, 'em_rota', 'entregador')).toBe(true);
    expect(setStatus(o.id, 'entregue', 'entregador')).toBe(true);

    const saved = getDB().orders.find((x) => x.id === o.id)!;
    expect(saved.status).toBe('entregue');
    expect(saved.history.map((h) => h.status)).toEqual(['novo', 'aceito', 'preparando', 'pronto', 'em_rota', 'entregue']);
    expect(getDB().nextOrderNumber).toBe(1002);
  });
});
