import test from 'node:test';
import assert from 'node:assert/strict';
import { DOORS, FLOOR, FURNITURE, PROFILE, ROOMS, Walker, free } from '../src/spacecraft/interior.js';

const go = (w, seconds, c) => { for (let i = 0; i < seconds * 30; i++) w.update(1 / 30, { x: 0, z: 0, run: false, yaw: 0, pitch: 0, ...c }); };
test('do cockpit ao dormitório e ao reator, em linha reta, passando pelas portas', () => {
  const w = new Walker(); w.stand();
  const seen = new Set();
  for (let i = 0; i < 14; i++) { go(w, 1, { z: 1 }); seen.add(w.room.id); }
  assert.deepEqual([...seen], ROOMS.map((r) => r.id));
  assert.ok(w.z < 5.9 && w.z > 5.4, `parou antes do reator: ${w.z}`);
  assert.ok(!w.canSit);
  w.yaw = 0; go(w, 16, { z: 1 });
  assert.ok(w.canSit && w.z > -5.75, `voltou: ${w.z}`);
});
test('nenhum caminho atravessa parede ou móvel, nem com quadros longos', () => {
  const w = new Walker(); w.stand(); let s = 9;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 6000; i++) {
    w.update(i % 7 ? 1 / 60 : 0.1, { x: rnd() * 2 - 1, z: rnd() * 2 - 0.6, run: rnd() > 0.5, yaw: (rnd() - 0.5) * 0.9, pitch: rnd() - 0.5 });
    assert.ok(free(w.x, w.z), `${w.x} ${w.z}`); assert.ok(Math.abs(w.pitch) <= 1.35);
  }
});
test('a porta fechada segura e depois abre', () => {
  const w = new Walker(); w.stand(); w.z = -4.2; w.doors.fill(0);
  w.update(0.05, { x: 0, z: 1, run: true, yaw: 0, pitch: 0 }); assert.ok(w.z < DOORS[0].z);
  go(w, 2, { z: 1 }); assert.ok(w.z > DOORS[0].z);
});
test('móveis e cômodos cabem no casco', () => {
  const inHull = (x, y) => (x / 2.46) ** 2 + (y / 2.02) ** 2 < 1;
  for (const [x, y] of PROFILE) assert.ok(inHull(x, y), `${x} ${y}`);
  for (const [k, x0, x1, y0, y1] of FURNITURE) { assert.ok(y0 >= FLOOR && y1 > y0, k); assert.ok(inHull(Math.max(-x0, x1), y1), k); }
});
