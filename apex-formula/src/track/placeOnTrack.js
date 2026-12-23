import { CAR } from '../config/car.js';

/** Assenta o carro num ponto, com o bico em (hx, hz) e a inclinação lida do piso em volta. */
function settle(vehicle, { x, z, hx, hz }, height) {
  const across = (height(x + hz * 0.8, z - hx * 0.8) - height(x - hz * 0.8, z + hx * 0.8)) / 1.6;
  const along = (height(x + hx * 1.7, z + hz * 1.7) - height(x - hx * 1.7, z - hz * 1.7)) / 3.4;
  // Normal do piso: perpendicular às direções "frente" e "esquerda" (hz, -hx).
  const n = [-(hx * along + hz * across), 1, -(hz * along - hx * across)];
  const k = 1 / Math.hypot(...n);
  vehicle.place({ x, y: height(x, z), z, tx: hx, tz: hz, up: { x: n[0] * k, y: n[1] * k, z: n[2] * k } });
}

/** Põe um carro parado em (s, lateral), assentado na inclinação do piso. */
export function placeOnTrack(vehicle, track, s, lateral) {
  const f = track.point(s, lateral);
  const across = (track.roadHeight(s, lateral + 0.8) - track.roadHeight(s, lateral - 0.8)) / 1.6;
  const along = (track.roadHeight(s + 1.7, lateral) - track.roadHeight(s - 1.7, lateral)) / 3.4;
  const n = [-(f.tx * along + f.tz * across), 1, -(f.tz * along - f.tx * across)];
  const k = 1 / Math.hypot(...n);
  vehicle.place({ x: f.px, y: track.roadHeight(s, lateral), z: f.pz, tx: f.tx, tz: f.tz, up: { x: n[0] * k, y: n[1] * k, z: n[2] * k } });
}

/** Ângulo dos carros diante das garagens em relação à faixa: já apontados para sair. */
const PARKED = (35 * Math.PI) / 180;

/** Lugar de um dos 22 carros nos boxes: dois por equipe, um de cada lado da vaga de parada. */
export function garageOf(pit, slot) {
  const at = pit.stalls[Math.floor(slot / 2) % pit.stalls.length].at + (slot % 2 ? -6.5 : 6.5);
  return { at, lateral: pit.at(at).left + 2.6 };
}

/** Estaciona o carro diante da garagem, na diagonal. */
export function parkInPits(vehicle, pit, slot) {
  const { at, lateral } = garageOf(pit, slot);
  placeInPits(vehicle, pit, at, lateral, PARKED);
}

/** Carro parado na faixa de boxes; `turn` gira o bico para a direita, para o lado da faixa. */
export function placeInPits(vehicle, pit, at, lateral, turn = 0) {
  const f = pit.at(at);
  const p = pit.point(at, lateral);
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  // Direita é (-tz, tx).
  settle(vehicle, { x: p.px, z: p.pz, hx: f.tx * c - f.tz * s, hz: f.tz * c + f.tx * s }, (x, z) => {
    const q = pit.project(x, z);
    return pit.height(q.a, q.lateral);
  });
}

/** Dá velocidade a um carro recém-colocado, com rodas, motor e marcha de acordo: usado quando o tempo é adiantado. */
export function setRolling(vehicle, speed) {
  const { body, wheels, transmission: t, engine } = vehicle;
  const q = body.rotation();
  const forward = { x: 2 * (q.x * q.z + q.w * q.y), y: 2 * (q.y * q.z - q.w * q.x), z: 1 - 2 * (q.x * q.x + q.y * q.y) };
  body.setLinvel({ x: forward.x * speed, y: forward.y * speed, z: forward.z * speed }, true);
  for (const w of wheels) w.spin = speed / w.radius;
  const spin = speed / CAR.rear.radius;
  let gear = 1;
  while (gear < t.setup.gears.length && spin * t.ratioOf(gear) > CAR.engine.limiter * 0.92) gear += 1;
  t.gear = t.target = gear;
  engine.speed = Math.max(engine.speed, spin * t.ratioOf(gear));
}
