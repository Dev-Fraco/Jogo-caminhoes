import test from 'node:test';
import assert from 'node:assert/strict';
import { Edges, WalkInput, flightInput } from '../src/vr/controls.js';

const pad = (axes = [0, 0, 0, 0], down = {}) => ({ axes, buttons: Array.from({ length: 7 }, (_, i) => ({ pressed: (down[i] ?? 0) > 0.5, value: down[i] ?? 0 })) });
test('controles Touch viram comandos de voo', () => {
  assert.deepEqual(flightInput(), { pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, throttleRate: 0, throttleSet: null, brake: false });
  const i = flightInput(pad([0, 0, 0.1, -1], { 0: 1, 1: 1 }), pad([0, 0, 1, 0.05]));
  assert.equal(i.yaw, 1); assert.equal(i.pitch, 0, 'zona morta'); assert.equal(i.throttleRate, 1); assert.equal(i.lift, 1); assert.equal(i.brake, true);
  assert.equal(flightInput(pad([0, 0, 0, 0], { 0: 1 }), undefined, true).brake, false, 'com o painel aberto o gatilho só escolhe');
  const r = flightInput(pad([0, 0, 1, -0.4])); assert.equal(r.roll, 1); assert.equal(r.throttleRate, 0);
});
test('andar segue o olhar e o giro é em saltos de 30°', () => {
  const w = new WalkInput(), near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);
  const f = w.sample(pad([0, 0, 0, -1]), pad(), Math.PI / 2); near(f.x, -1); near(f.z, 0);      // olhando para a esquerda, frente é a esquerda do corpo
  near(w.sample(pad(), pad([0, 0, 1, 0])).yaw, -Math.PI / 6); assert.equal(w.sample(pad(), pad([0, 0, 1, 0])).yaw, 0, 'um salto por toque');
  w.sample(pad(), pad()); near(w.sample(pad(), pad([0, 0, -1, 0])).yaw, Math.PI / 6);
});
test('botão conta uma vez por aperto', () => {
  const e = new Edges(), p = pad(undefined, { 4: 1 });
  assert.deepEqual(e.sample('left', p), [4]); assert.deepEqual(e.sample('left', p), []); assert.deepEqual(e.sample('left', pad()), []); assert.deepEqual(e.sample('left', p), [4]);
});
