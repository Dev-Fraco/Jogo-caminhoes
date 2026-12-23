import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/EventBus.js';
import { FixedClock } from '../src/core/FixedClock.js';
import { SystemManager } from '../src/core/SystemManager.js';
import { defaultSettings, sanitizeSettings } from '../src/config/settings.js';
import { AdaptiveQuality } from '../src/render/AdaptiveQuality.js';
import { QUALITY, pixelRatioFor } from '../src/config/quality.js';
import { Storage, createMemoryBackend } from '../src/save/Storage.js';
import { SettingsStore } from '../src/save/SettingsStore.js';

const makeClock = () => new FixedClock({ step: 1 / 120, maxStepsPerFrame: 8 });

describe('FixedClock', () => {
  it.each([24, 30, 48, 60, 90, 120, 144])('a %i FPS simula o mesmo tempo', (fps) => {
    const clock = makeClock();
    let steps = 0;
    for (let i = 0; i < fps * 10; i += 1) steps += clock.advance(1 / fps, () => {});
    expect(Math.abs(steps - 1200)).toBeLessThanOrEqual(1);
    expect(clock.droppedTime).toBe(0);
  });

  it('entrega alpha entre 0 e 1', () => {
    const clock = makeClock();
    for (let i = 0; i < 500; i += 1) {
      clock.advance(0.0031 + (i % 7) * 0.004, () => {});
      expect(clock.alpha).toBeGreaterThanOrEqual(0);
      expect(clock.alpha).toBeLessThan(1.0001);
    }
  });

  it('limita os passos num travamento e contabiliza o tempo descartado', () => {
    const clock = makeClock();
    expect(clock.advance(1, () => {})).toBe(8);
    expect(clock.droppedTime).toBeCloseTo(1 - 8 / 120, 2);
    expect(clock.accumulator).toBeLessThan(clock.step);
  });

  it('respeita pausa e câmera lenta', () => {
    const clock = makeClock();
    clock.paused = true;
    expect(clock.advance(0.05, () => {})).toBe(0);
    clock.paused = false;
    clock.timeScale = 0.25;
    let steps = 0;
    for (let i = 0; i < 60; i += 1) steps += clock.advance(1 / 60, () => {});
    expect(Math.abs(steps - 30)).toBeLessThanOrEqual(1);
  });
});

describe('EventBus e SystemManager', () => {
  it('permite remover um ouvinte durante o envio', () => {
    const bus = new EventBus();
    const second = vi.fn();
    const off = bus.on('x', () => off());
    bus.on('x', second);
    bus.emit('x');
    bus.emit('x');
    expect(second).toHaveBeenCalledTimes(2);
  });

  it('inicia na ordem, encerra na ordem inversa e recusa nomes repetidos', async () => {
    const log = [];
    const make = (name) => ({ name, init: async () => log.push(`+${name}`), dispose: () => log.push(`-${name}`) });
    const m = new SystemManager().add(make('a')).add(make('b'));
    expect(() => m.add(make('a'))).toThrow(/repetido/);
    await m.init({});
    m.dispose();
    expect(log).toEqual(['+a', '+b', '-b', '-a']);
  });

  it('diz qual sistema falhou ao iniciar', async () => {
    const m = new SystemManager().add({ name: 'pneus', init: () => { throw new Error('sem dados'); } });
    await expect(m.init({})).rejects.toThrow(/"pneus": sem dados/);
  });
});

describe('Salvamento', () => {
  it('descarta valores inválidos das configurações', () => {
    expect(sanitizeSettings({ quality: 'nasa', targetFps: 30, camera: 7, showStats: 'sim', lixo: 1 })).toEqual({
      ...defaultSettings(),
      targetFps: 30,
    });
    expect(sanitizeSettings('corrompido')).toEqual(defaultSettings());
  });

  it('grava e lê as configurações numa nova sessão', async () => {
    const storage = new Storage(createMemoryBackend());
    const a = new SettingsStore(storage, new EventBus());
    await a.load();
    a.set('quality', 'low');
    a.set('targetFps', 30);
    await a.pendingSave;
    const b = new SettingsStore(storage, new EventBus());
    await b.load();
    expect(b.get('quality')).toBe('low');
    expect(b.get('targetFps')).toBe(30);
  });

  it('quem ouve uma mudança já encontra a gravação agendada', async () => {
    const storage = new Storage(createMemoryBackend());
    const bus = new EventBus();
    const store = new SettingsStore(storage, bus);
    let saved;
    bus.on('settings:changed', async () => { await store.pendingSave; saved = (await storage.load('settings', { version: 2 }))?.scene; });
    store.set('scene', 'provingGround');
    await new Promise((r) => setTimeout(r));
    expect(saved).toBe('provingGround');
  });

  it('migra versões antigas e recusa versões futuras', async () => {
    const storage = new Storage(createMemoryBackend());
    await storage.save('career', 1, { money: 5 });
    const migrations = { 1: (d) => ({ ...d, reputation: 0 }), 2: (d) => ({ ...d, contracts: [] }) };
    expect(await storage.load('career', { version: 3, migrations })).toEqual({ money: 5, reputation: 0, contracts: [] });
    await storage.save('career', 9, {});
    expect(await storage.load('career', { version: 3, migrations })).toBeUndefined();
  });
});

describe('AdaptiveQuality', () => {
  const feed = (q, ms, seconds) => {
    for (let t = 0; t < seconds * 1000; t += ms) q.sample(ms);
  };

  it('reduz a resolução e depois o perfil quando falta desempenho', () => {
    const q = new AdaptiveQuality({ level: 'high', targetFps: 60 });
    feed(q, 40, 30);
    expect(q.level).toBe('low');
    expect(q.scale).toBeCloseTo(0.7, 5); // nunca abaixo disso: a pista ao longe viraria borrão
  });

  it('não borra a imagem quando quem atrasa é o processador', () => {
    const q = new AdaptiveQuality({ level: 'medium', targetFps: 60 });
    for (let t = 0; t < 20_000; t += 30) q.sample(30, 28);
    expect([q.level, q.scale]).toEqual(['low', 1]);
  });

  it('tela pequena usa a densidade do aparelho; tela grande não fica abaixo de 1 px por ponto', () => {
    expect(pixelRatioFor(QUALITY.medium, 793, 271, 3)).toBeGreaterThan(2.5);
    expect(pixelRatioFor(QUALITY.low, 793, 271, 3)).toBeGreaterThan(2);
    expect(pixelRatioFor(QUALITY.low, 1920, 1080, 1)).toBe(1);
    expect(pixelRatioFor(QUALITY.ultra, 393, 760, 2)).toBe(2);
  });

  it('não mexe em nada quando o aparelho acompanha', () => {
    const q = new AdaptiveQuality({ level: 'medium', targetFps: 60, maxLevel: 'medium' });
    feed(q, 16.7, 60);
    expect([q.level, q.scale]).toEqual(['medium', 1]);
  });

  it('ignora um engasgo isolado', () => {
    const q = new AdaptiveQuality({ level: 'high', targetFps: 60 });
    feed(q, 16.7, 3);
    q.sample(900);
    feed(q, 16.7, 3);
    expect([q.level, q.scale]).toEqual(['high', 1]);
  });

  it('recupera a resolução, mas não fica oscilando no limite', () => {
    const q = new AdaptiveQuality({ level: 'medium', targetFps: 60 });
    let changes = 0;
    q.onChange = () => { changes += 1; };
    // Aparelho que só acompanha até 85% da resolução.
    for (let t = 0; t < 600_000;) {
      const ms = q.scale > 0.86 ? 24 : 16.7;
      q.sample(ms);
      t += ms;
    }
    expect(q.scale).toBeCloseTo(0.85, 2);
    expect(changes).toBeLessThan(20);
  });
});
