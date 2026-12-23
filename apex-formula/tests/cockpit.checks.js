import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { ENGINE_BASES, engineLoop, engineWeights, firingFrequency, noiseLoop } from '../src/audio/synth.js';
import { buildCuff, buildHand, buildSleeve, buildSteeringWheel } from '../src/geometry/car/steeringWheel.js';
import { buildCarGeometry } from '../src/geometry/car/carGeometry.js';
import { LapTrace } from '../src/race/LapTrace.js';
import { ReplayRecorder } from '../src/race/ReplayRecorder.js';
import { createCarState, packState } from '../src/render/carState.js';
import { solveElbow } from '../src/render/cockpit/CockpitView.js';
import { fitFov, shakeOffset } from '../src/world/drive/driveCameras.js';

const volume = (geometry) => {
  const p = geometry.index ? geometry.toNonIndexed().attributes.position : geometry.attributes.position;
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  let sum = 0;
  for (let i = 0; i < p.count; i += 3) sum += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2))) / 6;
  return sum;
};

describe('cockpit', () => {
  it('as peças fechadas têm as faces para fora', () => {
    const wheel = buildSteeringWheel();
    const hand = buildHand();
    const car = buildCarGeometry({ detail: 0.5 });
    const parts = { grips: wheel.grips, paddle: wheel.paddle, hand: hand.hand, fingers: hand.fingers, sleeve: buildSleeve(0.05, 0.04), cuff: buildCuff(), arms: car.arms };
    for (const [name, geometry] of Object.entries(parts)) expect(volume(geometry), name).toBeGreaterThan(0);
  });

  it('o cotovelo mantém o comprimento do braço e do antebraço', () => {
    const elbow = new Vector3();
    for (const to of [[0.13, 0.5, 0.3], [-0.12, 0.65, 0.33], [0.05, 0.45, 0.35]]) {
      const from = new Vector3(0.185, 0.525, -0.09);
      const target = new Vector3(...to);
      solveElbow(elbow, from, target, 1);
      expect(elbow.distanceTo(from)).toBeCloseTo(0.29, 2);
      expect(elbow.distanceTo(target)).toBeCloseTo(0.27, 2);
      expect(elbow.y).toBeLessThan(Math.max(from.y, target.y));
    }
  });

  it('a câmera não treme parada e o tremor respeita o ajuste', () => {
    const out = new Vector3();
    expect(shakeOffset(out, 3, 0, 0, 1).length()).toBe(0);
    expect(shakeOffset(out, 3, 5, 80, 0).length()).toBe(0);
    let most = 0;
    for (let t = 0; t < 5; t += 0.01) most = Math.max(most, shakeOffset(out, t, 5, 90, 1).length());
    expect(most).toBeGreaterThan(0.004);
    expect(most).toBeLessThan(0.02);
  });
});

describe('replay', () => {
  it('devolve a posição gravada, interpola e guarda só os últimos segundos', () => {
    const recorder = new ReplayRecorder({ seconds: 4, rate: 10 });
    const state = createCarState();
    const size = recorder.data.length / recorder.capacity;
    for (let i = 0; i < 100; i += 1) {
      state.position.set(i, 0, 1234.5678);
      state.gear = i < 80 ? 3 : 4;
      state.wheels[2].angle = i * 0.5;
      packState(state, recorder.data, recorder.head * size);
      recorder.head = (recorder.head + 1) % recorder.capacity;
      recorder.count = Math.min(recorder.capacity, recorder.count + 1);
    }
    expect(recorder.duration).toBeCloseTo(3.9);
    const out = createCarState();
    recorder.read(out, 0);
    expect(out.position.x).toBeCloseTo(60);
    recorder.read(out, 0.55);
    expect(out.position.x).toBeCloseTo(65.5);
    expect(out.wheels[2].angle).toBeCloseTo(32.75);
    expect(out.position.z).toBeCloseTo(1234.5678, 6);
    recorder.read(out, 99);
    expect([out.position.x, out.gear]).toEqual([99, 4]);
  });
});

describe('setores e diferença', () => {
  const length = 3000;
  /** Volta com velocidade constante. */
  const lap = (trace, speed, start) => {
    const dt = 1 / 120;
    const closed = [];
    for (let i = 1; i * dt * speed < length; i += 1) {
      const done = trace.step(i * dt * speed, i * dt, speed, i === 1 ? start : null);
      if (done) closed.push(done);
    }
    return closed;
  };

  it('mede contra a melhor volta no mesmo ponto', () => {
    const trace = new LapTrace(length);
    trace.previous = length - 1;
    expect(lap(trace, 50, null).map((v) => v.sector)).toEqual([0, 1]);
    expect(trace.delta).toBeNull();
    const second = lap(trace, 60, 60);
    expect(second[0]).toMatchObject({ sector: 2, state: 'best' });
    expect(second[0].time).toBeCloseTo(20, 1);
    expect(second.slice(1).every((v) => v.state === 'best')).toBe(true);
    // Quase no fim da volta: 50 s contra 60 s.
    expect(trace.delta).toBeCloseTo(-10, 1);
    const third = lap(trace, 40, 50);
    expect(third.slice(1).every((v) => v.state === 'slower')).toBe(true);
    expect(trace.delta).toBeCloseTo(25, 1);
  });

  it('volta começada no meio não vira referência', () => {
    const trace = new LapTrace(length);
    trace.restart(false);
    trace.previous = 1500;
    for (let i = 1; i < 1000; i += 1) trace.step(1500 + i, i / 50, 50);
    expect(trace.delta).toBeNull();
    trace.step(2, 0, 50, null);
    expect(trace.best).toBeNull();
  });
});

describe('som', () => {
  const sampleRate = 24000;
  const level = (data, f) => {
    let [re, im] = [0, 0];
    data.forEach((v, i) => { re += v * Math.cos((2 * Math.PI * f * i) / sampleRate); im += v * Math.sin((2 * Math.PI * f * i) / sampleRate); });
    return Math.hypot(re, im) / data.length;
  };

  it('a nota mais forte do motor é múltipla da frequência das explosões', () => {
    for (const rpm of [5600, 11200]) {
      const data = engineLoop({ rpm, loaded: true, sampleRate });
      const fire = firingFrequency(rpm);
      expect(fire).toBeCloseTo(rpm / 20);
      const fires = Math.max(...[1, 2, 3].map((k) => level(data, k * fire)));
      const between = Math.max(...[1, 2, 3].map((k) => level(data, (k + 1 / 3) * fire)));
      expect(fires).toBeGreaterThan(between * 3);
    }
  });

  it('os laços emendam sem estalo e não estouram', () => {
    for (const data of [...ENGINE_BASES.slice(0, 3).map((rpm) => engineLoop({ rpm, loaded: false, sampleRate })), noiseLoop({ sampleRate, seconds: 1 })]) {
      let step = 0;
      for (let i = 1; i < data.length; i += 1) step = Math.max(step, Math.abs(data[i] - data[i - 1]));
      expect(Math.abs(data[0] - data.at(-1))).toBeLessThanOrEqual(step * 1.05);
      expect(Math.max(...data.map(Math.abs))).toBeLessThanOrEqual(1.5);
    }
  });

  it('a mistura dos laços mantém a potência em qualquer rotação', () => {
    for (let rpm = 3000; rpm < 14000; rpm += 230) {
      const w = engineWeights(rpm);
      expect(w.reduce((sum, v) => sum + v * v, 0)).toBeCloseTo(1, 5);
    }
  });
});

describe('Campo de visão', () => {
  const horizontal = (vertical, aspect) => (Math.atan(Math.tan((vertical * Math.PI) / 360) * aspect) * 360) / Math.PI;

  it('tela larga e baixa não abre demais, para a curva não encolher ao longe', () => {
    expect(horizontal(58, 793 / 271)).toBeGreaterThan(110); // como era
    expect(horizontal(fitFov(58, 793 / 271), 793 / 271)).toBeCloseTo(92, 5);
  });

  it('tela comum fica como estava', () => {
    expect(fitFov(58, 16 / 9)).toBe(58);
    expect(fitFov(58, 0.5)).toBe(58);
  });
});
