import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventBus } from '../src/core/EventBus.js';
import { DEEP_SKY } from '../src/data/deepsky.js';
import { DESKS, JOBS, ShipWork } from '../src/spacecraft/ShipWork.js';

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
/** De frente para o aparelho, um passo atrás. */
const facing = ([x, z]) => ({ x, z: z + 0.8, yaw: 0 }), none = { tubes: new Set() };
const job = (id) => JOBS.find((j) => j.id === id);

test('o filtro pede troca com o uso, e a troca leva alguns segundos e fica gravada', () => {
  const said = [], bus = new EventBus(), storage = store(), w = new ShipWork(bus, storage), at = facing(job('filtro').at); bus.on('ship:work', (e) => said.push(e.state));
  for (let i = 0; i < 600; i++) w.update(1, null);
  assert.ok(w.due('filtro')); assert.deepEqual(said, ['pendente'], 'avisa uma vez só');
  w.action(at, none).run(); w.update(2, at); assert.ok(w.due('filtro')); w.update(3.1, at); assert.equal(w.wear.filtro, 0);
  assert.equal(w.action(at, none).run, undefined, 'em dia: nada para fazer');
  assert.equal(new ShipWork(null, storage).wear.filtro, 0);
});

test('sair de perto interrompe a manutenção', () => {
  const w = new ShipWork(new EventBus()), at = facing(job('filtro').at); w.wear.filtro = 1; w.action(at, none).run(); w.update(1, { x: 0, z: -5, yaw: 0 });
  assert.equal(w.busy, null); assert.ok(w.due('filtro'));
});

test('reator: três toques no ponto certo; fora do ponto perde um acerto; atrasado, a dobra acelera pela metade', () => {
  const w = new ShipWork(new EventBus()), at = facing(job('reator').at); w.wear.reator = 1; assert.equal(w.warpTune, 0.5);
  w.action(at, none).run(); const hit = () => w.action(at, none).run();
  w.busy.t = 0; hit(); assert.equal(w.busy.hits, 1); w.busy.t = Math.PI / 2 / 2.1; hit(); assert.equal(w.busy.hits, 0);
  w.busy.t = 0; hit(); hit(); hit(); assert.equal(w.busy, null); assert.equal(w.warpTune, 1);
});

test('telescópio percorre todas as fotos e a estante mostra só o que está a bordo', () => {
  const w = new ShipWork(new EventBus()), t = facing(DESKS.telescopio), s = facing(DESKS.amostras), seen = new Set();
  for (let i = 0; i < DEEP_SKY.length; i++) { w.action(t, none).run(); seen.add(w.photo); } assert.equal(seen.size, DEEP_SKY.length);
  assert.equal(w.action(s, none).run, undefined); const m = { tubes: new Set([2, 7]) };
  w.action(s, m).run(); assert.equal(w.sample, 2); w.action(s, m).run(); assert.equal(w.sample, 7); w.action(s, m).run(); assert.equal(w.sample, 2);
});

test('gravação estragada não impede a partida', () => { assert.equal(new ShipWork(null, { getItem: () => '{x', setItem() {} }).wear.filtro, job('filtro').wear); });
