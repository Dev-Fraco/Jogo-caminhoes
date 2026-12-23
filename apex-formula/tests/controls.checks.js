import { describe, expect, it } from 'vitest';
import { SETTINGS_SCHEMA, defaultSettings, sanitizeSettings } from '../src/config/settings.js';
import { GamepadInput, GamepadWizard } from '../src/input/GamepadInput.js';
import { GyroSteering, wheelTilt } from '../src/input/GyroSteering.js';
import { allowMotion } from '../src/input/hostPermission.js';
import { shapeAxis, shapePedal, steeringRange } from '../src/input/shaping.js';

describe('giroscópio', () => {
  it('mede o giro do aparelho nas três posições da tela, esquerda positivo', () => {
    // Em pé, na vertical, inclinado 20° para os lados.
    expect(wheelTilt(90, 0, 0)).toBeCloseTo(0, 5);
    // Deitado nos dois sentidos, de frente para o rosto: reto = 0.
    expect(wheelTilt(0, -90, 90)).toBeCloseTo(0, 5);
    expect(wheelTilt(0, 90, 270)).toBeCloseTo(0, 5);
    // Deitado, topo do aparelho à esquerda: girar como volante para a esquerda abaixa o topo do aparelho.
    expect(wheelTilt(-20, -90, 90)).toBeCloseTo(20, 4);
    expect(wheelTilt(20, -90, 90)).toBeCloseTo(-20, 4);
    expect(wheelTilt(20, 90, 270)).toBeCloseTo(20, 4);
  });

  it('pede permissão, avisa quando negada e quando o sensor não responde', async () => {
    const make = (Sensor) => ({ DeviceOrientationEvent: Sensor, addEventListener(type, f) { this.f = f; }, removeEventListener() {} });
    expect(await new GyroSteering({ target: {} }).enable()).toBe('unsupported');
    expect(await new GyroSteering({ target: make({ requestPermission: async () => 'denied' }) }).enable()).toBe('denied');
    const target = make({ requestPermission: async () => 'granted' });
    const gyro = new GyroSteering({ target });
    expect(await gyro.enable()).toBe('waiting');
    target.f({ beta: null, gamma: null });
    expect(gyro.state).toBe('waiting');
    target.f({ beta: 90, gamma: 0 });
    expect(gyro.state).toBe('active');
    gyro.disable();
    // Hospedeiro que não oferece o sensor.
    expect(await new GyroSteering({ target, authorize: async () => false }).enable()).toBe('silent');
  });

  it('pede o sensor ao claude.ai só quando está dentro dele', async () => {
    const host = (state) => {
      const asked = [];
      return { asked, use: async () => ({ state: () => state, request: async (names) => { asked.push(...names); } }) };
    };
    expect(await allowMotion(undefined)).toBe(true);
    const [app, web] = [host('unavailable'), host('prompt')];
    expect([await allowMotion(app), app.asked]).toEqual([false, []]);
    expect([await allowMotion(web), web.asked]).toEqual([true, ['motion']]);
    expect(await allowMotion({ use: () => new Promise(() => {}) }, 5)).toBe(true);
  });
});

describe('curvas de comando', () => {
  it('zona morta não cria salto e os extremos não mudam', () => {
    expect(shapeAxis(0.05, 0.05)).toBe(0);
    expect(shapeAxis(0.051, 0.05)).toBeLessThan(0.01);
    expect(shapeAxis(-1, 0.05, 1.7)).toBe(-1);
    expect(shapePedal(1, 2)).toBe(1);
    expect(shapePedal(0, 2)).toBe(0);
    expect(shapePedal(0.3, 2)).toBeGreaterThan(0.3);
    expect(steeringRange(0)).toBe(1);
    expect(steeringRange(80)).toBeCloseTo(0.38, 5);
  });
});

describe('volante USB', () => {
  const pad = (axes, buttons = [0, 0, 0]) => ({ id: 'Volante X', mapping: '', connected: true, axes, buttons: buttons.map((value) => ({ value, pressed: value > 0.5 })) });

  it('o assistente descobre eixos e botões, e o mapa funciona depois', () => {
    const rest = [0, 1, 1];
    const wizard = new GamepadWizard(pad(rest));
    const hold = (state) => { let map; for (let i = 0; i < 50; i += 1) map = wizard.update(1 / 60, state); return map; };
    hold(pad([-1, 1, 1]));
    hold(pad(rest));
    hold(pad([0, -1, 1]));
    hold(pad(rest));
    hold(pad([0, 1, -1]));
    hold(pad(rest));
    hold(pad(rest, [0, 1, 0]));
    const map = hold(pad(rest, [0, 0, 1]));
    expect(map).toMatchObject({ left: { axis: 0, full: -1 }, throttle: { axis: 1, rest: 1, full: -1 }, brake: { axis: 2 }, up: { button: 1 }, down: { button: 2 } });
    expect(sanitizeSettings({ gamepads: { 'Volante X': map } }).gamepads['Volante X']).toEqual(map);

    let now = pad([0, 0, 0]);
    const input = new GamepadInput({ list: () => [now], maps: () => ({ 'Volante X': map }) });
    expect(input.read().throttle).toBe(0); // pedal ainda não mexido: zero do navegador não é meio curso
    now = pad([-0.5, 0, 1], [0, 1, 0]);
    expect(input.read()).toMatchObject({ up: true });
    now = pad([-0.5, -1, 1], [0, 1, 0]);
    const out = input.read();
    expect(out.steer).toBeCloseTo(0.5, 1);
    expect(out.throttle).toBe(1);
    expect(out.up).toBe(false); // segurar a borboleta troca uma marcha só
  });
});

it('ajustes inválidos voltam ao padrão ou ao limite', () => {
  const s = sanitizeSettings({ gyroSensitivity: 99, shake: 'x', gamepads: { a: { left: {} } }, cameraFov: { chase: 900, roll: 'a' } });
  expect(s.gyroSensitivity).toBe(SETTINGS_SCHEMA.gyroSensitivity.max);
  expect(s.shake).toBe(defaultSettings().shake);
  expect(s.gamepads).toEqual({});
  expect(s.cameraFov).toEqual({ chase: 20 });
});
