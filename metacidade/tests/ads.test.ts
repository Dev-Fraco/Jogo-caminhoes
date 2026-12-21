import { describe, expect, it } from 'vitest';
import { LocalMarketApi } from '../src/market/api';
import { AD_PANELS, ADS, slotShowing } from '../src/market/ads';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
const ad = (lotId: string, extra = {}) => ({ panelId: 'P01', slot: 0, lotId, title: 'Minha Loja', slogan: 'Tênis originais', color: 0x6a1b9a, ...extra });

describe('painéis do Shopping', () => {
  it('são 10 painéis com 10 anúncios cada, girando', () => {
    expect(AD_PANELS).toHaveLength(10);
    expect(ADS.SLOTS).toBe(10);
    const seen = new Set<number>();
    for (let t = 0; t < ADS.SLOTS * ADS.SECONDS; t += ADS.SECONDS) seen.add(slotShowing(0, t));
    expect(seen.size).toBe(10);
  });

  it('o Lote Central não está à venda', () => {
    const api = new LocalMarketApi(mem());
    expect(() => api.buyLot('MEGA', 1, 'pay', 'premium')).toThrow('não está à venda');
  });

  it('só quem tem terreno pode anunciar, e só a própria loja', () => {
    const storage = mem();
    const api = new LocalMarketApi(storage);
    expect(() => api.placeAd(ad('L-0-0-1'), 'pay')).toThrow('Só quem tem um terreno');
    api.buyLot('L-0-0-1', 300000, 'pay', 'basico');
    expect(() => api.placeAd(ad('L-0-0-2'), 'pay')).toThrow('terreno seu');
    const a = api.placeAd(ad('L-0-0-1'), 'pay');
    expect(api.ads()).toHaveLength(1);
    expect(a.ownerId).toBe(api.me().id);
    // Outra pessoa (outro perfil) não pega o mesmo espaço e não mexe no anúncio dos outros.
    const raw = JSON.parse(storage.getItem('metacidade.v1')!);
    raw.profile = { id: 'user_outro', name: 'Outra', address: null };
    storage.setItem('metacidade.v1', JSON.stringify(raw));
    const other = new LocalMarketApi(storage);
    other.buyLot('L-0-0-2', 300000, 'pay', 'basico');
    expect(() => other.placeAd(ad('L-0-0-2'), 'pay')).toThrow('ocupado');
    expect(() => other.removeAd(a.id)).toThrow('Só quem fez');
    expect(other.placeAd(ad('L-0-0-2', { slot: 1 }), 'pay').slot).toBe(1);
  });

  it('valida espaço, painel, texto, logo e limite por pessoa', () => {
    const api = new LocalMarketApi(mem());
    api.buyLot('L-0-0-1', 300000, 'pay', 'basico');
    expect(() => api.placeAd(ad('L-0-0-1', { slot: 10 }), 'pay')).toThrow('Espaço inválido');
    expect(() => api.placeAd(ad('L-0-0-1', { panelId: 'X' }), 'pay')).toThrow('Painel');
    expect(() => api.placeAd(ad('L-0-0-1', { title: 'x'.repeat(ADS.TITLE_MAX + 1) }), 'pay')).toThrow('nome');
    expect(() => api.placeAd(ad('L-0-0-1', { logoAssetId: 'nao_existe' }), 'pay')).toThrow('logo');
    const logo = api.addUpload('L-0-0-1', { kind: 'logo', name: 'logo.png', ext: 'png', bytes: 1000, aspect: 2 });
    const a = api.placeAd(ad('L-0-0-1', { logoAssetId: logo.id }), 'pay');
    expect(() => api.placeAd(ad('L-0-0-1', { slot: 5 }), 'pay')).toThrow('já tem um anúncio neste painel');
    api.placeAd(ad('L-0-0-1', { panelId: 'P02' }), 'pay');
    api.updateAd(a.id, { slogan: 'Promoção de verão' });
    expect(api.ads().find((x) => x.id === a.id)?.slogan).toBe('Promoção de verão');
    // Apagar a logo tira a logo do anúncio.
    api.removeUpload('L-0-0-1', logo.id);
    expect(api.ads().find((x) => x.id === a.id)?.logoAssetId).toBeUndefined();
    api.removeAd(a.id);
    expect(api.ads()).toHaveLength(1);
  });

  it('o espaço vence depois do período e fica livre de novo', () => {
    let now = Date.parse('2026-01-01T00:00:00Z');
    const api = new LocalMarketApi(mem(), () => now);
    api.buyLot('L-0-0-1', 300000, 'pay', 'basico');
    api.placeAd(ad('L-0-0-1'), 'pay');
    now += (ADS.DAYS + 1) * 86_400_000;
    expect(api.ads()).toHaveLength(0);
    expect(() => api.placeAd(ad('L-0-0-1'), 'pay')).not.toThrow();
  });
});
