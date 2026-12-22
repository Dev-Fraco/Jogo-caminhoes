import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AsteroidField, ASTEROID_INFO } from '../src/celestial/AsteroidField.js';
import { CelestialSystem } from '../src/celestial/CelestialSystem.js';
import { EventBus } from '../src/core/EventBus.js';
import { SimulationClock } from '../src/core/SimulationClock.js';
import { AU } from '../src/core/constants.js';
import { FACTS } from '../src/data/facts.js';
import { Orion } from '../src/orion/Orion.js';
import { FlightModel } from '../src/travel/FlightModel.js';
import { Navigation } from '../src/travel/Navigation.js';
import { UniversalPosition } from '../src/core/UniversalPosition.js';

function ship() {
  const ms = Date.parse('2026-12-22T13:00:00Z'), bus = new EventBus(), system = new CelestialSystem(ms), flight = new FlightModel(system, bus), navigation = new Navigation(system, bus), clock = new SimulationClock(ms);
  flight.landed = null; flight.frameId = 'mars'; flight.offset = UniversalPosition.fromMeters([1.2e7, 0, 0]); flight.velocity = [0, 0, 0];
  const sent = []; for (const e of ['command:gate-set', 'command:target-set', 'command:align-target', 'command:map-toggle', 'command:warp-toggle', 'command:throttle-zero', 'orion:say']) bus.on(e, (d) => sent.push([e, d]));
  bus.on('command:target-set', ({ id }) => navigation.setTarget(id));
  return { sent, bus, system, orion: new Orion({ system, flight, navigation, clock, bus, aligning: () => false, walking: () => false, launching: () => false }) };
}
test('ORION executa pedidos e responde com dados', () => {
  const { orion, sent } = ship();
  assert.match(orion.ask('Leve-me a Titã'), /Titã.*Alinhando/); assert.deepEqual(sent.splice(0).map((s) => s[0]), ['command:target-set', 'command:align-target']);
  assert.match(orion.ask('onde estou?'), /vizinhança de Marte/);
  assert.match(orion.ask('Fale sobre Júpiter'), /Grande Mancha/);
  assert.match(orion.ask('quanto pesa 100 kg na lua?'), /16,\d kg/);
  assert.match(orion.ask('quais as luas de saturno'), /Mimas.*Titã.*Jápeto/);
  assert.match(orion.ask('Qual a distância até a Terra?'), /UA da Terra/);
  assert.match(orion.ask('onde tem buraco de minhoca?'), /Netuno.*ficção/);
  assert.match(orion.ask('pousar em marte'), /não pousa/);
  assert.match(orion.ask('leve-me ao buraco de minhoca'), /Destino: o buraco de minhoca para Netuno/);
  assert.match(orion.ask('xyzzy'), /Não entendi/);
  assert.match(orion.ask('quem é você?'), /sem modelo de linguagem/);
});
test('ORION leva a outras estrelas pela boca estelar', () => {
  const { orion, sent, system } = ship();
  const gate = sent; assert.match(orion.ask('Leve-me a TRAPPIST-1'), /leva a TRAPPIST-1, a 40,\d anos-luz.*26 segundos.*Alinhando/);
  assert.deepEqual(gate.splice(0).map((s) => s[0]), ['command:gate-set', 'command:target-set', 'command:align-target']);
  assert.match(orion.ask('leve-me a Kepler-186 f'), /Kepler-186, a 5\d\d anos-luz/);
  assert.match(orion.ask('fale de Alfa Centauri'), /4,3 anos-luz.*80 anos/);
  assert.match(orion.ask('que estrelas posso visitar?'), /34 lugares.*Proxima/);
  assert.match(orion.ask('fale de Proxima Centauri b'), /Massa.*Descoberto em 2016/);
  assert.match(orion.ask('voltar para casa'), /Já estamos no Sistema Solar/);
  assert.match(orion.ask('quais os planetas de trappist-1?'), /TRAPPIST-1 b.*TRAPPIST-1 h/);
  assert.match(orion.ask('quais os planetas?'), /Mercúrio.*Netuno/);
  assert.match(orion.ask('leve-me a um buraco negro'), /leva a Sagitário A\*, a 26\.\d+ anos-luz.*55 segundos/);
  assert.match(orion.ask('leve-me a Andrômeda'), /leva a Andrômeda.*60 segundos/); assert.match(orion.ask('leve-me aos Pilares da Criação'), /Pilares/);
  assert.match(orion.ask('fale de Cygnus X-1'), /Hawking/); assert.match(orion.ask('leve-me ao buraco de minhoca'), /minhoca|[Bb]oca/);
  system.enter('sirius');
  assert.match(orion.ask('leve-me a Marte'), /leva ao Sistema Solar/);
});
test('ORION se apresenta uma vez a cada astro novo', () => {
  const { bus, sent } = ship();
  bus.emit('flight:frame-changed', { from: 'sun', to: 'io' }); bus.emit('flight:frame-changed', { from: 'sun', to: 'io' });
  assert.equal(sent.filter((s) => s[0] === 'orion:say').length, 1); assert.match(sent[0][1].text, /Io.*vulcões/);
});
test('todo astro tem ficha', () => { for (const b of new CelestialSystem(0).bodies) assert.ok(FACTS[b.id]?.length > 30, b.id); });
test('asteroides: cinturão no lugar certo e quase nenhum visível a olho nu', () => {
  const raw = readFileSync(new URL('../public/data/asteroids.bin', import.meta.url)), f = new AsteroidField(new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4));
  assert.equal(f.n, ASTEROID_INFO.count);
  f.update(9852);
  const r = []; for (let k = 0; k < f.n; k++) r.push(Math.hypot(...f.position.subarray(k * 3, k * 3 + 3)) / AU);
  assert.ok(r.every((x) => x > 0.5 && x < 130), 'raio');
  assert.ok(r.filter((x) => x > 1.8 && x < 4).length > 0.65 * f.n);
  assert.ok(f.visible([AU, 0, 0]).length < 6);
});
