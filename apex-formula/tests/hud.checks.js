import { describe, expect, it } from 'vitest';
import { cleanHud, placeHudItem } from '../src/config/hud.js';
import { sanitizeSettings } from '../src/config/settings.js';
import { DriverInput } from '../src/input/DriverInput.js';
import { MIGRATIONS } from '../src/save/SettingsStore.js';
import { flatRun } from './support/flatRun.js';

const view = { width: 793, height: 271 };
const item = (o) => ({ x: 0, y: 0, size: 1, opacity: 1, ...o });

describe('tela editável', () => {
  it('guarda só o que mudou, dentro dos limites', () => {
    expect(cleanHud({ landscape: { gas: item({ size: 9, opacity: 0 }), brake: item(), invasor: item({ size: 2 }) }, portrait: 3 }))
      .toEqual({ landscape: { gas: item({ size: 2, opacity: 0.1 }) } });
    expect(cleanHud(null)).toEqual({});
  });

  it('em pé, os pedais também crescem a partir da direita', () => {
    const [brake, gas] = [{ left: 221, top: 640, width: 72, height: 190 }, { left: 305, top: 640, width: 72, height: 190 }]
      .map((b) => b.left + b.width / 2 + placeHudItem(b, item({ size: 1.3 }), { width: 390, height: 844 }, 1).x);
    expect(gas - brake).toBeGreaterThan(72 * 1.3);
  });

  it('pedais vizinhos crescem sem se cobrir e nada sai da tela', () => {
    const [brake, gas] = [{ left: 632, top: 90, width: 70, height: 170 }, { left: 712, top: 90, width: 70, height: 170 }];
    const big = item({ size: 1.4 });
    const right = (b) => b.left + b.width / 2 + placeHudItem(b, big, view).x + (b.width * 1.4) / 2;
    expect(right(gas) - right(brake)).toBeGreaterThanOrEqual(70 * 1.4);
    expect(right(gas)).toBeLessThanOrEqual(view.width);
    const nav = { left: 12, top: 46, width: 366, height: 94 };
    expect(placeHudItem(nav, item({ size: 2 }), { width: 390, height: 844 }).size * 366).toBeLessThanOrEqual(390);
    const far = placeHudItem(gas, item({ x: 1, y: -1 }), view);
    expect(gas.left + gas.width + far.x).toBe(view.width);
    expect(gas.top + far.y).toBe(0);
  });

  it('quem já jogava passa para a barra e mantém o tamanho que tinha', () => {
    const s = sanitizeSettings(MIGRATIONS[1]({ steerMode: 'buttons', touchScale: 1.2, volume: 0.4 }));
    expect([s.steerMode, s.volume, s.hud.landscape.steer.size]).toEqual(['slide', 0.4, 1.2]);
    expect(MIGRATIONS[1]({ steerMode: 'gyro' }).steerMode).toBe('gyro');
  });
});

it('barra de direção: esquerda vira à esquerda, sem salto, e soltar endireita', async () => {
  const run = await flatRun();
  const input = new DriverInput();
  run.for(0.5).rolling(100, 3);
  input.touch.wheel = 1;
  input.step(1 / 120, run.car);
  expect(run.car.controls.steer).toBeLessThan(0.05);
  run.for(0.6, () => input.step(1 / 120, run.car));
  expect(run.car.telemetry.yawRate).toBeGreaterThan(0.1);
  input.touch.wheel = -1;
  run.for(1, () => input.step(1 / 120, run.car));
  expect(run.car.telemetry.yawRate).toBeLessThan(-0.1);
  input.touch.wheel = null;
  run.for(0.3, () => input.step(1 / 120, run.car));
  expect(run.car.controls.steer).toBe(0);
  run.dispose();
});
