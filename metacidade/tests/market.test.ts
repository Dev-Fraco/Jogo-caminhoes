import { describe, expect, it } from 'vitest';
import { LocalMarketApi, MarketError } from '../src/market/api';
import type { Address } from '../src/market/types';
import { fitsInLot } from '../src/market/builder';
import { buildLayout } from '../src/city/layout';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }; };
const addr: Address = { fullName: 'Maria Silva', cpf: '', cep: '01310-100', street: 'Av. Paulista', number: '1000', complement: '', district: 'Bela Vista', city: 'São Paulo', state: 'SP', phone: '' };

describe('mercado', () => {
  it('terreno só pode ser vendido uma vez e só o dono constrói', () => {
    const store = mem();
    const api = new LocalMarketApi(store);
    api.buyLot('L-0-0-1', 250000, 'pay_1', 'basico');
    expect(() => api.buyLot('L-0-0-1', 250000, 'pay_2', 'basico')).toThrow(MarketError);
    // Outro jogador (outro perfil) não pode mexer.
    const raw = JSON.parse(store.m.get('metacidade.v1')!);
    raw.profile.id = 'outro';
    store.setItem('metacidade.v1', JSON.stringify(raw));
    const other = new LocalMarketApi(store);
    expect(() => other.savePieces('L-0-0-1', [])).toThrow('Só o dono');
  });

  it('pedido exige endereço válido, baixa estoque e chega na loja', () => {
    const store = mem();
    const owner = new LocalMarketApi(store);
    owner.buyLot('L-1-1-2', 100000, 'pay', 'basico');
    owner.savePieces('L-1-1-2', [{ id: 'p1', type: 'produto', x: 0, y: 0, z: 0, rot: 0, product: { sku: 'TV1', name: 'TV', priceCents: 199900, stock: 1, description: '', shape: 'tela', color: 0 } }]);
    expect(() => owner.placeOrder('L-1-1-2', 'TV1', 1, 'pay')).toThrow('endereço');
    expect(() => owner.saveProfile({ address: { ...addr, cep: '123' } })).toThrow('CEP');
    owner.saveProfile({ address: addr });
    const o = owner.placeOrder('L-1-1-2', 'TV1', 1, 'pay_x');
    expect(o.priceCents).toBe(199900);
    expect(o.shipTo.city).toBe('São Paulo');
    expect(() => owner.placeOrder('L-1-1-2', 'TV1', 1, 'pay_y')).toThrow('estoque');
    expect(owner.ordersForLot('L-1-1-2')).toHaveLength(1);
    expect(owner.advanceOrder(o.id).status).toBe('enviado_ao_lojista');
  });

  it('peça precisa caber inteira no terreno', () => {
    const lot = buildLayout().lotById.get('L-0-0-1')!;
    expect(fitsInLot({ type: 'parede', x: lot.cx, y: 0.15, z: lot.cz, rot: 0 }, lot)).toBe(true);
    expect(fitsInLot({ type: 'parede', x: lot.x1 - 0.5, y: 0.15, z: lot.cz, rot: 0 }, lot)).toBe(false);
    expect(fitsInLot({ type: 'parede', x: lot.x1 - 0.5, y: 0.15, z: lot.cz, rot: 1 }, lot)).toBe(true);
  });
});
