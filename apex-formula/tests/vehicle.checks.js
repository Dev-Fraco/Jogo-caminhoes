import { afterEach, describe, expect, it } from 'vitest';
import { CAR, DEFAULT_SETUP, SETUP_LIMITS, sanitizeSetup } from '../src/config/car.js';
import { airDensityAt } from '../src/config/physics.js';
import { DriverInput } from '../src/input/DriverInput.js';
import { LapTimer, formatLap } from '../src/race/LapTimer.js';
import { Engine } from '../src/vehicle/Engine.js';
import { prepareTyre, tyreForce, tyreGrip } from '../src/vehicle/tyre.js';
import { cornering, flatRun } from './support/flatRun.js';

let run;
afterEach(() => { run?.dispose(); run = null; });
const start = async (options) => { run = await flatRun(options); run.for(1); return run; };

describe('pneu', () => {
  const tyre = prepareTyre(CAR.front.tyre);
  const at = (slip, angle, load = 4000, surface = 1) => ({ ...tyreForce({}, tyre, slip, angle, load, 0, surface) });

  it('a força cresce até o pico, cai depois e segue o lado do escorregamento', () => {
    const curve = [0.02, 0.05, tyre.peakAngle, 0.25, 0.8].map((a) => at(0, a).fy);
    expect(curve[0]).toBeLessThan(curve[1]);
    expect(curve[1]).toBeLessThan(curve[2]);
    expect(curve[3]).toBeLessThan(curve[2]);
    expect(curve[4]).toBeGreaterThan(curve[2] * (1 - tyre.falloff) * 0.98);
    expect(at(0, -0.05).fy).toBeCloseTo(-at(0, 0.05).fy, 6);
  });

  it('frear em curva tira aderência lateral', () => {
    const corner = at(0, tyre.peakAngle);
    const both = at(-tyre.peakSlip, tyre.peakAngle);
    expect(both.fy).toBeLessThan(corner.fy * 0.8);
    expect(Math.hypot(both.fx, both.fy)).toBeLessThan(corner.fy * 1.05);
  });

  it('o atrito cai com a carga, então transferir peso custa aderência', () => {
    expect(tyreGrip(tyre, 7000)).toBeLessThan(tyreGrip(tyre, 3000));
    expect(at(0, 0.1, 2000).fy + at(0, 0.1, 6000).fy).toBeLessThan(2 * at(0, 0.1, 4000).fy);
  });
});

describe('motor', () => {
  it('potência máxima perto de 11.500 rpm e corte de giro', () => {
    const engine = new Engine(CAR.engine);
    let best = [0, 0];
    for (let r = 4000; r < 13000; r += 50) {
      const w = (r * Math.PI) / 30;
      const kw = (engine.fullTorque(w) * w) / 1000;
      if (kw > best[0]) best = [kw, r];
    }
    console.log(`potência ${best[0].toFixed(0)} kW (${(best[0] * 1.3596).toFixed(0)} cv) a ${best[1]} rpm`);
    expect(best[0]).toBeGreaterThan(590);
    expect(best[0]).toBeLessThan(660);
    // Solto, sem carga, o motor fica preso no limite.
    let top = 0;
    for (let i = 0; i < 2000; i += 1) {
      engine.speed += (engine.update(1 / 960, 1) / CAR.engine.inertia) / 960;
      top = Math.max(top, engine.rpm);
    }
    expect(top).toBeLessThan(12800);
    expect(engine.rpm).toBeGreaterThan(12000);
  });
});

describe('carro no plano', () => {
  it('parado: assenta na altura do acerto, com o peso certo, e não anda', async () => {
    await start();
    run.for(3);
    const { car } = run;
    const load = car.wheels.reduce((sum, w) => sum + w.load, 0);
    expect(Math.abs(load / (CAR.mass * 9.81) - 1)).toBeLessThan(0.01);
    expect((car.wheels[0].load + car.wheels[1].load) / load).toBeCloseTo(CAR.frontWeight, 2);
    expect(car.telemetry.rideFront).toBeCloseTo(DEFAULT_SETUP.rideHeightFront, 3);
    expect(car.telemetry.rideRear).toBeCloseTo(DEFAULT_SETUP.rideHeightRear, 3);
    const p = car.body.translation();
    expect(Math.hypot(p.x, p.z)).toBeLessThan(0.02);
    expect(car.telemetry.speed).toBeLessThan(0.003);
    expect(Math.abs(car.rpm - 4000)).toBeLessThan(150);
  });

  it('acelera, troca de marcha e chega à velocidade máxima esperada', async () => {
    const { car } = await start();
    car.controls.throttle = 1;
    const t100 = run.until((r) => r.kmh > 100, 5);
    const t200 = t100 + run.until((r) => r.kmh > 200, 6);
    const t300 = t200 + run.until((r) => r.kmh > 300, 15);
    run.for(25);
    console.log(`0-100 ${t100.toFixed(2)} s, 0-200 ${t200.toFixed(2)} s, 0-300 ${t300.toFixed(2)} s, máxima ${run.kmh.toFixed(0)} km/h`);
    expect(t100).toBeGreaterThan(2.2);
    expect(t100).toBeLessThan(3.1);
    expect(t200).toBeGreaterThan(4.3);
    expect(t200).toBeLessThan(5.8);
    expect(run.kmh).toBeGreaterThan(315);
    expect(run.kmh).toBeLessThan(345);
    expect(car.gear).toBe(8);
    // Em linha reta, sem tocar no volante, segue reto.
    expect(Math.abs(car.body.translation().x)).toBeLessThan(15);
  });

  it('freia forte em alta e menos em baixa, porque a pressão aerodinâmica some', async () => {
    const { car } = await start();
    run.rolling(320, 8);
    car.controls.brake = 1;
    const from = car.body.translation().z;
    let peak = 0;
    let slow = 0;
    const time = run.until((r) => r.kmh < 1, 8, () => {
      const g = -car.telemetry.accelLong / 9.81;
      peak = Math.max(peak, g);
      if (run.kmh < 80 && run.kmh > 60) slow = Math.max(slow, g);
    });
    const distance = car.body.translation().z - from;
    console.log(`320-0 km/h em ${distance.toFixed(0)} m e ${time.toFixed(2)} s; pico ${peak.toFixed(1)} g, ${slow.toFixed(1)} g a 70 km/h`);
    expect(distance).toBeGreaterThan(80);
    expect(distance).toBeLessThan(140);
    expect(peak).toBeGreaterThan(4.8);
    expect(peak).toBeLessThan(7.2);
    expect(slow).toBeLessThan(peak * 0.55);
  });

  it('sem ABS a roda trava, a freada fica mais longa e o volante para de responder', async () => {
    const stop = async (abs) => {
      const r = await flatRun({ assists: { abs } });
      r.for(1).rolling(150, 3);
      r.car.controls.brake = 1;
      let locked = 0;
      const from = r.car.body.translation().z;
      r.until((k) => k.kmh < 40, 10, (k) => { if (k.car.wheels[0].spin === 0) locked += 1; });
      const out = { distance: r.car.body.translation().z - from, locked };
      r.dispose();
      return out;
    };
    const [on, off] = [await stop(true), await stop(false)];
    console.log(`150-40 km/h: ${on.distance.toFixed(1)} m com ABS, ${off.distance.toFixed(1)} m com as rodas travadas`);
    expect(on.locked).toBe(0);
    expect(off.locked).toBeGreaterThan(20);
    expect(off.distance).toBeGreaterThan(on.distance * 1.05);
  });

  it('sem controle de tração, pé no fundo na saída faz as rodas patinarem', async () => {
    const launch = async (traction) => {
      const r = await flatRun({ assists: { traction } });
      r.for(1).car.controls.throttle = 1;
      let spin = 0;
      const time = r.until((k) => k.kmh > 100, 12, (k) => { spin = Math.max(spin, k.car.wheels[2].slip); });
      r.dispose();
      return { time, spin };
    };
    const [on, off] = [await launch(true), await launch(false)];
    console.log(`0-100 km/h: ${on.time.toFixed(2)} s com controle, ${off.time.toFixed(2)} s sem`);
    expect(off.spin).toBeGreaterThan(0.5);
    expect(on.spin).toBeLessThan(0.25);
    expect(on.time).toBeLessThan(off.time);
  });

  it('a aderência lateral cresce com a velocidade', async () => {
    const [slow, mid, fast] = await Promise.all([80, 160, 250].map((v) => cornering(v)));
    console.log(`lateral: ${slow.g.toFixed(2)} g a 80, ${mid.g.toFixed(2)} g a 160, ${fast.g.toFixed(2)} g a 250 km/h`);
    expect(slow.g).toBeGreaterThan(1.7);
    expect(slow.g).toBeLessThan(2.5);
    expect(fast.g).toBeGreaterThan(3.5);
    expect(fast.g).toBeLessThan(5.5);
    expect(mid.g).toBeGreaterThan(slow.g);
  });

  it('na grama tudo piora muito', async () => {
    const [road, grass] = await Promise.all([cornering(80), cornering(80, { surface: 'grass' })]);
    expect(grass.g).toBeLessThan(road.g * 0.5);
  });

  it('marcha: automática, manual, recusa estourar o motor e engata ré parado', async () => {
    const { car } = await start({ assists: { automatic: false } });
    car.controls.throttle = 1;
    run.for(6);
    expect(car.gear).toBe(1); // no manual ninguém troca por você: fica no corte de giro
    expect(car.rpm).toBeGreaterThan(11800);
    expect(car.shift(1)).toBe(true);
    const before = car.rpm;
    run.for(0.1);
    expect(car.gear).toBe(2);
    console.log(`1ª para 2ª: de ${before.toFixed(0)} para ${car.rpm.toFixed(0)} rpm`);
    expect(car.rpm).toBeLessThan(before - 1200);
    run.until((r) => r.kmh > 125, 5);
    expect(car.shift(-1)).toBe(false);
    car.controls.throttle = 0;
    car.controls.brake = 1;
    run.until((r) => r.kmh < 0.5, 6);
    run.for(0.5);
    car.shift(-1);
    run.for(0.2);
    car.shift(-1);
    run.for(0.2);
    car.shift(-1);
    run.for(0.2);
    expect(car.gear).toBe(-1);
    Object.assign(car.controls, { throttle: 0.4, brake: 0 });
    run.for(2);
    expect(run.kmh).toBeLessThan(-5);
  });
});

describe('o acerto muda a física', () => {
  const top = async (setup) => {
    const r = await flatRun({ setup });
    r.for(0.5).rolling(290, 7).car.controls.throttle = 1;
    r.for(22);
    const v = r.kmh;
    r.dispose();
    return v;
  };

  it('mais asa: menos velocidade máxima e mais aderência em curva rápida', async () => {
    const low = { frontWing: 5, rearWing: 5 };
    const high = { frontWing: 45, rearWing: 45 };
    const [vLow, vHigh, gLow, gHigh] = await Promise.all([top(low), top(high), cornering(220, { setup: low }), cornering(220, { setup: high })]);
    console.log(`asa 5: ${vLow.toFixed(0)} km/h, ${gLow.g.toFixed(2)} g; asa 45: ${vHigh.toFixed(0)} km/h, ${gHigh.g.toFixed(2)} g`);
    expect(vLow).toBeGreaterThan(vHigh + 6);
    expect(gHigh.g).toBeGreaterThan(gLow.g + 0.15);
  });

  it('asa dianteira e barra traseira soltam a traseira; barra dianteira prende', async () => {
    // Sobra da traseira = quanto o eixo dianteiro trabalha a mais que o traseiro no limite.
    const balance = async (setup) => { const r = await cornering(180, { setup }); return r.front - r.rear; };
    const [base, wing, front, rear] = await Promise.all([{}, { frontWing: 50 }, { antiRollFront: 260e3, antiRollRear: 0 }, { antiRollFront: 0, antiRollRear: 200e3 }].map(balance));
    console.log(`saída de frente: base ${base.toFixed(2)}, asa ${wing.toFixed(2)}, barra dianteira ${front.toFixed(2)}, barra traseira ${rear.toFixed(2)}`);
    expect(wing).toBeLessThan(base);
    expect(front).toBeGreaterThan(rear + 0.02);
  });

  it('distribuição de freio escolhe qual eixo trava primeiro', async () => {
    const first = async (brakeBias) => {
      const r = await flatRun({ setup: { brakeBias }, assists: { abs: false } });
      r.for(1).rolling(160, 4);
      let axle = null;
      r.for(3, ({ car }) => {
        car.controls.brake = Math.min(1, car.controls.brake + 0.004);
        if (!axle && car.wheels[0].slip < -0.5) axle = 'front';
        if (!axle && car.wheels[2].slip < -0.5) axle = 'rear';
      });
      r.dispose();
      return axle;
    };
    expect(await first(0.7)).toBe('front');
    expect(await first(0.5)).toBe('rear');
  });

  it('relação final mais longa: menos giro na mesma velocidade', async () => {
    const rpm = async (finalDrive) => {
      const r = await flatRun({ setup: { finalDrive }, assists: { automatic: false } });
      r.for(1).rolling(200, 5).car.controls.throttle = 0.4;
      r.for(0.5);
      const v = r.car.rpm;
      r.dispose();
      return v;
    };
    expect(await rpm(0.88)).toBeLessThan((await rpm(1.12)) * 0.85);
  });

  it('valores absurdos voltam para o limite', () => {
    const s = sanitizeSetup({ brakeBias: 3, frontWing: -10, springFront: NaN, gears: [1, 2] });
    expect(s.brakeBias).toBe(SETUP_LIMITS.brakeBias[1]);
    expect(s.frontWing).toBe(0);
    expect(s.springFront).toBe(DEFAULT_SETUP.springFront);
    expect(s.gears).toHaveLength(8);
  });
});

describe('comandos e cronômetro', () => {
  it('segurar o botão de virar a fundo não derruba o carro em alta', async () => {
    const { car } = await start();
    run.rolling(230, 6);
    const input = new DriverInput();
    let slide = 0;
    run.for(4, () => {
      input.touch.left = run.time > 1.3;
      input.touch.throttle = 0.6;
      input.step(1 / 120, car);
      slide = Math.max(slide, Math.abs(car.telemetry.slide));
    });
    expect(slide).toBeLessThan(0.14);
    expect(car.telemetry.yawRate).toBeGreaterThan(0.25);
    input.release();
    input.step(1 / 120, car);
    expect(car.controls.throttle).toBe(0);
  });

  it('só fecha volta completa, no instante exato da linha', () => {
    const timer = new LapTimer(4300);
    const speed = 61.7;
    let s = 100;
    let laps = [];
    for (let i = 0; i < 120 * 160; i += 1) {
      const lap = timer.step(1 / 120, s, speed);
      if (lap) laps.push(lap);
      s = (s + speed / 120) % 4300;
    }
    expect(laps).toHaveLength(2);
    expect(laps[1]).toBeCloseTo(4300 / speed, 3);
    // Ficar indo e voltando sobre a linha não conta.
    timer.reset();
    laps = [];
    for (let i = 0; i < 4000; i += 1) if (timer.step(1 / 120, (4300 + 40 * Math.sin(i / 60)) % 4300, 10)) laps.push(1);
    expect(laps).toHaveLength(0);
    expect(formatLap(72.8504)).toBe('1:12,850');
  });

  it('ar mais fino em Interlagos do que no nível do mar', () => {
    expect(airDensityAt(0, 15)).toBeCloseTo(1.225, 3);
    expect(airDensityAt(765, 22)).toBeCloseTo(1.09, 2);
  });
});
