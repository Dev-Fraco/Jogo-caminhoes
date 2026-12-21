import { describe, expect, it } from 'vitest';
import { LocalMarketApi } from '../src/market/api';
import { planForLot, PLANS, PREMIUM_FROM_PRICE } from '../src/market/plans';
import { buildLayout } from '../src/city/layout';
import type { Piece } from '../src/market/types';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
const piece = (type: Piece['type'], extra: Partial<Piece> = {}): Piece => ({ id: Math.random().toString(36), type, x: 0, y: 0, z: 0, rot: 0, ...extra });

describe('planos', () => {
  it('terreno caro é Premium e barato é Básico', () => {
    const lots = buildLayout().lots.filter((l) => !l.mega);
    expect(lots.some((l) => planForLot(l).id === 'premium')).toBe(true);
    expect(lots.some((l) => planForLot(l).id === 'basico')).toBe(true);
    for (const l of lots) expect(planForLot(l).id).toBe(l.price >= PREMIUM_FROM_PRICE ? 'premium' : 'basico');
  });

  it('Básico: modelos 3D, textura e logo sim; lâmpada, LED e neon não', () => {
    const api = new LocalMarketApi(mem());
    api.buyLot('L-0-0-1', 300000, 'pay', 'basico');
    const model = api.addUpload('L-0-0-1', { kind: 'model', name: 'tenis.glb', ext: 'glb', bytes: 2e6, triangles: 20000, size: [0.3, 0.12, 0.1] });
    const tex = api.addUpload('L-0-0-1', { kind: 'texture', name: 'parede.jpg', ext: 'jpg', bytes: 5e5, aspect: 1 });
    const logo = api.addUpload('L-0-0-1', { kind: 'logo', name: 'logo.png', ext: 'png', bytes: 1e5, aspect: 2 });
    api.savePieces('L-0-0-1', [piece('parede', { skin: tex.id }), piece('modelo', { assetId: model.id }), piece('logo', { assetId: logo.id })]);
    for (const t of ['lampada', 'led', 'neon'] as const) expect(() => api.savePieces('L-0-0-1', [piece(t)])).toThrow('Premium');
  });

  it('Premium libera iluminação; limites de arquivo dependem do plano', () => {
    const api = new LocalMarketApi(mem());
    api.buyLot('L-5-4-1', 4000000, 'pay', 'premium');
    api.savePieces('L-5-4-1', [piece('lampada'), piece('led', { color: 0xff00ff }), piece('neon', { text: 'ABERTO' })]);
    const heavy = { kind: 'model' as const, name: 'galpao.fbx', ext: 'fbx', bytes: 30e6, triangles: 200_000 };
    expect(() => api.addUpload('L-5-4-1', heavy)).not.toThrow();
    api.buyLot('L-0-0-2', 300000, 'pay', 'basico');
    expect(() => api.addUpload('L-0-0-2', heavy)).toThrow(/grande demais|detalhado demais/);
    expect(() => api.addUpload('L-0-0-2', { kind: 'model', name: 'x.stl', ext: 'stl', bytes: 10 })).toThrow('Formato');
    expect(PLANS.premium.maxModels).toBeGreaterThan(PLANS.basico.maxModels);
  });

  it('apagar um arquivo tira do terreno tudo que o usava', () => {
    const api = new LocalMarketApi(mem());
    api.buyLot('L-0-0-1', 300000, 'pay', 'basico');
    const m = api.addUpload('L-0-0-1', { kind: 'model', name: 'a.glb', ext: 'glb', bytes: 10, triangles: 10, size: [1, 1, 1] });
    const t = api.addUpload('L-0-0-1', { kind: 'texture', name: 't.png', ext: 'png', bytes: 10, aspect: 1 });
    api.savePieces('L-0-0-1', [piece('modelo', { assetId: m.id }), piece('parede', { skin: t.id })]);
    api.removeUpload('L-0-0-1', m.id);
    const st = api.removeUpload('L-0-0-1', t.id);
    expect(st.pieces).toHaveLength(1);
    expect(st.pieces[0].skin).toBeUndefined();
  });
});
