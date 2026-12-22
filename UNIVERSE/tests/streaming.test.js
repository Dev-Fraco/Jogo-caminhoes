import test from 'node:test';
import assert from 'node:assert/strict';
import { StreamingManager } from '../src/core/StreamingManager.js';

const tick = () => new Promise((r) => setImmediate(r));
const item = (id, priority, extra = {}) => ({ id, priority, bytes: 10, load: () => id, ...extra });

test('carrega por prioridade e respeita a concorrência', async () => {
  const order = [], release = [];
  const m = new StreamingManager({ maxConcurrent: 2 });
  const it = (id, p) => item(id, p, { load: () => { order.push(id); return new Promise((r) => release.push(() => r(id))); } });
  m.demand('g', [it('a', 1), it('b', 3), it('c', 2)]);
  m.update(0);
  assert.deepEqual(order, ['b', 'c']);
  release[0](); await tick(); m.update(0);
  assert.deepEqual(order, ['b', 'c', 'a']);
  assert.equal(m.get('b'), 'b');
});
test('cargas síncronas param no orçamento de tempo do quadro', () => {
  let clock = 0; const m = new StreamingManager({ clock: () => clock });
  m.demand('g', Array.from({ length: 10 }, (_, i) => item(`i${i}`, i, { load: () => { clock += 2; return i; } })));
  m.update(0, 5);
  assert.equal(m.stats().ready, 3);
  m.update(0, 5); assert.equal(m.stats().ready, 6);
});
test('sem demanda: espera a histerese, depois descarta uma única vez', () => {
  let disposed = 0; const m = new StreamingManager({ keepAlive: 5 });
  const a = item('a', 1, { dispose: () => disposed++ });
  m.demand('g', [a]); m.update(0);
  m.demand('g', []); m.update(3); assert.equal(m.get('a'), 'a');
  m.demand('g', [a]); m.update(4); m.demand('g', []); m.update(8); assert.equal(disposed, 0);
  m.update(20); assert.equal(disposed, 1); assert.equal(m.get('a'), null);
});
test('acima do orçamento descarta ociosos, nunca o que está em uso', () => {
  const m = new StreamingManager({ memoryBudget: 25, keepAlive: 1e9 });
  m.demand('g', [item('a', 1), item('b', 1), item('c', 1)]); m.update(0);
  assert.equal(m.stats().ready, 3);
  m.demand('g', [item('b', 1), item('c', 1)]); m.update(1);
  assert.equal(m.get('a'), null); assert.ok(m.isReady('b') && m.isReady('c'));
});
test('cancelado durante a carga: resultado é descartado, sem vazar', async () => {
  let go, disposed = 0; const m = new StreamingManager();
  m.demand('g', [item('a', 1, { load: () => new Promise((r) => (go = r)), dispose: () => disposed++ })]);
  m.update(0); m.demand('g', []); m.update(1); go('x'); await tick();
  assert.equal(disposed, 1); assert.equal(m.stats().ready, 0);
});
test('falha: tenta de novo com espera crescente e desiste no limite', async () => {
  let n = 0; const errors = [];
  const m = new StreamingManager({ maxRetries: 2, onError: (e) => errors.push(e) });
  m.demand('g', [item('a', 1, { load: () => { n++; return Promise.reject(new Error('rede')); } })]);
  m.update(0); await tick(); m.update(1); await tick(); assert.equal(n, 1);
  m.update(3); await tick(); assert.equal(n, 2);
  m.update(100); await tick(); m.update(1000); await tick();
  assert.equal(n, 3); assert.equal(m.stats().failed, 1); assert.equal(errors.length, 3);
});
