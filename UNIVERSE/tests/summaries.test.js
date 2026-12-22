import test from 'node:test';
import assert from 'node:assert/strict';
import { CelestialSystem } from '../src/celestial/CelestialSystem.js';
import { EventBus } from '../src/core/EventBus.js';
import { SimulationClock } from '../src/core/SimulationClock.js';
import { UniversalPosition } from '../src/core/UniversalPosition.js';
import { GROUPS, Summaries } from '../src/data/summaries.js';
import { FlightModel } from '../src/travel/FlightModel.js';
import { Navigation } from '../src/travel/Navigation.js';

function ship() {
  const ms = Date.parse('2026-12-22T13:00:00Z'), bus = new EventBus(), system = new CelestialSystem(ms), flight = new FlightModel(system, bus), navigation = new Navigation(system, bus), clock = new SimulationClock(ms);
  flight.landed = null; flight.frameId = 'mars'; flight.offset = UniversalPosition.fromMeters([1.2e7, 0, 0]); flight.velocity = [0, 0, 0];
  return { system, flight, navigation, summaries: new Summaries({ system, flight, navigation, clock }) };
}
const fact = (t, name) => t.facts.find(([k]) => k === name)?.[1];
test('todo assunto tem resumo completo, em qualquer sistema', () => {
  const { system, summaries } = ship(), seen = new Set();
  const visit = (id) => {
    if (seen.has(id)) return; seen.add(id); const t = summaries.topic(id);
    assert.ok(t.title && t.kind && t.text.length && t.text.every((x) => x.length > 25), id);
    assert.ok(!/undefined|NaN|null|—/.test(JSON.stringify([t.title, t.kind, t.text, t.facts, t.note ?? ''])), `${id}: ${JSON.stringify(t)}`);
    assert.ok(GROUPS.some(([g]) => g === t.group), id); t.links.forEach(visit);
  };
  for (const s of Object.keys(system.origins)) { system.enter(s); seen.clear(); for (const [g] of GROUPS) for (const [, ids] of summaries.group(g)) ids.forEach(visit); }
  assert.ok(seen.size > 100);
});
test('números conferem com valores conhecidos', () => {
  const { summaries } = ship();
  assert.match(fact(summaries.topic('astro:earth'), 'Velocidade de escape'), /^11,2/);
  assert.match(fact(summaries.topic('astro:titan'), 'Uma volta'), /^15,9/); assert.match(fact(summaries.topic('astro:triton'), 'Uma volta'), /^5,9/); assert.match(fact(summaries.topic('astro:phobos'), 'Uma volta'), /^7 h 39/);
  assert.match(fact(summaries.topic('velocidade:luz'), 'Do Sol à Terra'), /^8 min 19/);
  assert.match(fact(summaries.topic('sistema:trappist1'), 'Travessia a partir daqui'), /^26/);
});
test('o assunto acompanha a situação', () => {
  const { system, flight, navigation, summaries } = ship(), first = () => summaries.situation()[0];
  assert.equal(first(), 'astro:mars'); assert.ok(summaries.situation().includes('velocidade:atmosferico'));
  navigation.setTarget('jupiter'); assert.ok(summaries.situation().includes('astro:jupiter'));
  flight.warp = { speed: 1.5e9 }; assert.equal(first(), 'velocidade:dobra'); flight.warp = null;
  const w = system.place('wh-marte'); flight.offset = UniversalPosition.fromMeters(w.offset.map((c, i) => c + (i ? 0 : 5 * w.radius))); assert.equal(first(), 'buraco:wh-marte');
  flight.transit = { from: 'wh-marte', to: 'wh-netuno', t: 3, duration: 15 }; assert.equal(first(), 'buraco:travessia'); assert.equal(fact(summaries.topic(first()), 'Saída em'), '12 segundos'); flight.transit = null;
  flight.frameId = 'sun'; flight.offset = UniversalPosition.fromMeters([9.46e15, 0, 0]); assert.equal(first(), 'galaxia:via-lactea');
  navigation.setTarget(null); system.enter('sirius'); flight.frameId = 'sirius-b'; flight.offset = UniversalPosition.fromMeters([1e9, 0, 0]); assert.equal(first(), 'sistema:sirius');
});
