import { CAR } from '../config/car.js';
import { FLAGS } from '../config/rules.js';
import { seededRandom } from '../render/textures.js';
import { RacingLine } from '../track/racingLine.js';
import { pilotProfile } from '../vehicle/pilotProfile.js';

/** Largura que um carro precisa ao lado de outro, de eixo a eixo (m), e comprimento de carro. */
const BESIDE = 2.6;
const LENGTH = 5.6;
const THINK = 1 / 30;
/** Volta simulada ÷ volta teórica do perfil. */
const LOSS = 1.018;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** As três trajetórias da pista: a ideal e uma junto a cada borda. Custam caro e são as mesmas para todos os pilotos. */
export function racingPaths(track, ideal = new RacingLine(track)) {
  return { profiles: new Map(), track, ideal, left: new RacingLine(track, { strip: 'left' }), right: new RacingLine(track, { strip: 'right' }) };
}

/**
 * Piloto adversário. Dirige com os mesmos comandos do jogador (volante e pedais) sobre a mesma física.
 *
 * O caminho é uma mistura entre a linha ideal e a linha da borda esquerda ou direita: `lane` vai de -1 (direita) a
 * 1 (esquerda). Cada linha tem sua própria velocidade de curva, então quem disputa por dentro freia antes de verdade.
 */
export class RaceDriver {
  /**
   * @param {ReturnType<typeof racingPaths>} paths
   * @param {{ skill: number, grip?: number, lapses?: number, airDensity: number, seed?: number }} options
   *   skill 0 a 1; grip: fração da aderência usada; lapses: frequência de erros (1 = normal)
   */
  constructor(paths, { skill, grip = 1, lapses = 1, airDensity, seed = 1 }) {
    this.paths = paths;
    this.skill = skill;
    this.lapses = lapses;
    this.airDensity = airDensity;
    this.random = seededRandom(seed);
    this.setPace(grip);
    this.reset();
  }

  /** Recalcula as velocidades: o pior piloto usa 5% menos aderência que o melhor. */
  setPace(grip) {
    this.grip = grip;
    this.feel = 1; // aderência do carro agora em relação ao seco com pneu novo
    this.wing = 1;
    this.#plan();
  }

  /**
   * Velocidades para a aderência que o piloto sente. Os perfis são guardados em degraus de 1%, comuns a todos: calcular um
   * custa quase 2 ms, e 22 pilotos sentindo a chuva chegar pediriam centenas. O resto do degrau entra em `fine`.
   */
  #plan() {
    const k = this.grip * (0.985 - 0.09 * (1 - this.skill)) * this.feel;
    const [grip, wing] = [Math.max(20, Math.round(k * 100)), Math.max(2, Math.round(this.wing * 10))];
    this.fine = Math.sqrt((k * 100) / grip);
    const { profiles } = this.paths;
    const key = `${grip}/${wing}/${this.airDensity.toFixed(4)}`;
    if (!profiles.has(key)) {
      const base = pilotProfile(this.airDensity, { grip: 0.0172 * grip, brakeGrip: 0.0162 * grip });
      const profile = { ...base, downforce: (base.downforce * wing) / 10 };
      if (profiles.size > 160) profiles.delete(profiles.keys().next().value);
      profiles.set(key, Object.fromEntries(['ideal', 'left', 'right'].map((id) => [id, this.paths[id].speedProfile(profile)])));
    }
    this.speeds = profiles.get(key);
  }

  /** Duas vezes por segundo o piloto reavalia pneus, pista, danos e peso, e muda o ritmo. */
  adapt(dt, vehicle) {
    this.sense -= dt;
    if (this.sense > 0) return;
    this.sense += 0.5;
    const now = vehicle.gripAt(45) * Math.sqrt(CAR.mass / vehicle.mass);
    // Percebe a perda de aderência depressa e confia na volta dela devagar.
    this.feel += (now - this.feel) * (now < this.feel ? 0.6 : 0.25);
    const { damage } = vehicle;
    this.wing = 1 - 0.35 * damage.frontWing - 0.3 * damage.rearWing - 0.3 * damage.floor;
    this.#plan();
  }

  /** Bateria: ataca com alguém à frente ao alcance ou colado atrás; poupa quando está quase vazia. */
  energyMode(level, straight, near) {
    if (level < 0.12) this.saving = true;
    else if (level > 0.35) this.saving = false;
    if (this.saving) return 0;
    return straight && near && level > 0.2 ? 2 : 1;
  }

  reset() {
    /** Fração do ritmo nas voltas de aquecer e de voltar; `toPits`: vai entrar nos boxes nesta volta. */
    this.tempo = 1;
    this.toPits = false;
    this.sense = this.random() * 0.5;
    this.near = false;
    this.lane = 0;
    this.wanted = 0;
    this.lo = -Infinity;
    this.hi = Infinity;
    this.shift = 0;
    this.cap = Infinity;
    this.pass = null;
    this.lapse = 0;
    this.giving = 0;
    this.wait = this.random() * THINK;
    this.caution = 0;
    this.defended = 0;
    this.dived = 0;
    /** Já recebeu avisos de limite de pista: guarda mais margem. */
    this.wary = false;
    this.stuck = 0;
    this.still = 0;
  }

  /** Tempo de volta provável (s): o teórico do perfil mais o que se perde na pilotagem, medido em voltas simuladas. */
  estimate() {
    const { ideal } = this.paths;
    let t = 0;
    for (let i = 0; i < ideal.count; i += 1) t += (2 * ideal.segment[i]) / (this.speeds.ideal[i] + this.speeds.ideal[(i + 1) % ideal.count]);
    return (t * LOSS) / this.fine;
  }

  /** Posição lateral do caminho em `s` com a faixa dada. */
  lateral(s, lane = this.lane) {
    const { ideal, left, right } = this.paths;
    const a = ideal.sample(ideal.offset, s);
    if (lane === 0) return a;
    const side = lane > 0 ? left : right;
    return a + (side.sample(side.offset, s) - a) * Math.abs(lane);
  }

  speedAt(s) {
    const { ideal } = this.paths;
    const a = ideal.sample(this.speeds.ideal, s);
    if (this.lane === 0) return a * this.fine;
    const id = this.lane > 0 ? 'left' : 'right';
    return (a + (this.paths[id].sample(this.speeds[id], s) - a) * Math.min(1, Math.abs(this.lane) * 1.15)) * this.fine;
  }

  /** Faixa que leva o carro à lateral pedida. */
  #laneFor(s, lateral) {
    const { ideal, left, right } = this.paths;
    const a = ideal.sample(ideal.offset, s);
    const edge = lateral > a ? left.sample(left.offset, s) : right.sample(right.offset, s);
    const span = Math.abs(edge - a);
    return span < 0.15 ? 0 : Math.sign(lateral - a) * Math.min(1, Math.abs(lateral - a) / span);
  }

  /**
   * Decide a faixa e o teto de velocidade olhando os outros carros.
   * @param {{ s: number, lateral: number, speed: number, progress: number }} me
   *   `me.flag` e `me.blue` vêm da direção de prova
   * @param {typeof me[]} others todos os carros na pista
   */
  think(dt, me, others, racing = true, caution = 0) {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait += THINK;
    const { track, ideal } = this.paths;
    const { s, speed } = me;
    this.flag = me.flag ?? 'green';
    if (this.flag === 'vsc' || this.flag === 'yellow') racing = false;
    const half = track.length / 2;
    this.cap = Infinity;
    // Engarrafado há um tempo: aceita passar mais rente, senão uma fila parada nunca se desfaz.
    this.still = speed < 3 && racing ? this.still + THINK : 0;
    const beside = this.still > 1 ? 2.05 : BESIDE;
    // Em curva fechada o carro corta por dentro da linha visada: quem tem um vizinho do lado de dentro reserva esse tanto.
    const bend = ideal.sample(ideal.curvature, s + 4);
    const sag = Math.min(1.1, ((5 + 0.24 * speed) ** 2 * Math.abs(bend)) / 8);
    const straight = Math.abs(ideal.sample(ideal.curvature, s + speed * 0.4)) < 0.0045;
    const braking = ideal.sample(this.speeds.ideal, s + speed * 1.1) < speed - 5;
    // Direito à curva: emparelhado por dentro (meio carro ao lado), a curva é dele; numa reta, de quem está à frente.
    const turn = straight && !braking ? 0 : this.#nextTurn(s - 20, speed);
    const mustYield = (side, ds) => ds > (turn === 0 ? -1 : side * turn > 0 ? -3.4 : 3.4);
    let squeeze = Infinity;
    let lo = -Infinity;
    let hi = Infinity;
    let target = null;
    let front = null;
    let frontGap = Infinity;
    let chaser = Infinity;
    let [left, right] = [null, null];
    const ahead = (this.ahead ??= []);
    ahead.length = 0;
    const reach = 25 + speed * 1.3;
    for (const o of others) {
      if (o === me || o.out || o.pit != null || o.run?.stage === 'box') continue;
      const ds = track.wrap(o.s - s + half) - half;
      if (ds < -40 || ds > reach) continue;
      const side = o.lateral - me.lateral;
      const closing = ds > 0 ? speed - o.speed : o.speed - speed;
      if (Math.abs(ds) < LENGTH + 0.8 + Math.max(0, closing) * 0.45) {
        // Lado a lado: deixa espaço. A previsão de meio segundo evita que os dois fechem juntos.
        if (Math.abs(side) > 1.4) {
          const drift = clamp(o.drift ?? 0, -3, 3) * 0.35;
          const room = beside + (side * bend > 0 ? sag : 0);
          const limit = side > 0 ? o.lateral + Math.min(0, drift) - room : o.lateral + Math.max(0, drift) + room;
          if (side > 0 && limit < hi) [hi, left] = [limit, mustYield(side, ds) ? o : null];
          else if (side < 0 && limit > lo) [lo, right] = [limit, mustYield(side, ds) ? o : null];
          // Quem está atrás cede quando o espaço some; à frente ou empatado, mantém a sua linha.
          if (ds > 0.5 && Math.abs(side) < BESIDE - 0.25) squeeze = Math.min(squeeze, o.speed - 1.5 - 4 * (BESIDE - 0.25 - Math.abs(side)));
          continue;
        }
        if (ds < 0) continue; // já está em cima de quem vem atrás: a responsabilidade é dele
      }
      if (ds < 0) {
        if (o.speed > speed - 2 && Math.abs(side) < 3.5) chaser = Math.min(chaser, -ds);
        continue;
      }
      // Alguém à frente: importa se vai estar no caminho.
      const inWay = Math.min(Math.abs(side), Math.abs(o.lateral - this.lateral(o.s))) < beside - 0.3;
      if (this.pass?.car === o) target = o;
      if (inWay) ahead.push(o, ds);
      if (inWay && ds < frontGap) [front, frontGap] = [o, ds];
    }

    const mine = Math.min(ideal.sample(this.speeds.ideal, s + speed * 0.6), speed + 6);
    // Quer passar quem anda mais rápido que o da frente, ou quem está preso atrás há um tempo.
    if (front) {
      const gap = frontGap - LENGTH;
      this.stuck = racing && gap < 6 + speed * 0.3 ? Math.min(6, this.stuck + THINK) : Math.max(0, this.stuck - THINK);
      const faster = mine - front.speed;
      this.near = gap < 8 + speed * 0.9;
      const closing = speed - front.speed;
      const clear = racing && !me.blue && this.caution < 0.5;
      // Parado ou dando passagem: desvia de longe. Na reta: fica no vácuo e só sai para o lado perto do bote.
      const easy = racing && !me.blue && gap < 5 + speed * 0.45 && (front.speed < 9 || front.blue);
      const strike = clear && straight && !braking && ((closing > 0.8 && gap < closing * 1.7 + 2) || (gap < 3 + speed * 0.07 && (faster > 1 || this.stuck > 1.2)));
      // Na freada: mergulha por dentro se já está colado, uma tentativa por curva e só nas freadas fortes.
      const dive = clear && braking && speed > 52 && gap < 2 + speed * 0.075 && this.dived <= 0;
      if (!this.pass && (easy || strike || dive)) {
        let side = this.#openSide(front, lo, hi);
        if (dive && !strike && side !== this.#nextTurn(front.s, front.speed)) side = 0;
        if (dive) this.dived = 4;
        if (side) this.pass = { car: front, side, time: 0 };
      }
    } else {
      this.stuck = Math.max(0, this.stuck - THINK);
      this.near = false;
    }
    this.straight = straight;
    this.dived = Math.max(0, this.dived - THINK);
    if (chaser < 14 + speed * 0.25) this.near = true;

    if (this.pass) {
      const { car, side } = this.pass;
      const ds = track.wrap(car.s - s + half) - half;
      this.pass.time += THINK;
      // Sem ter emparelhado, a curva é de quem está na frente: recolhe para o traçado e tenta de novo depois.
      const behind = ds > LENGTH * 0.75 && car.speed > 9 && !car.blue;
      const lost = behind && (ds > LENGTH + 6 + speed * 0.22 || (!straight && speed < 60));
      if (ds < -LENGTH - 1.5 || ds > reach || this.pass.time > 12 || car.out || lost) this.pass = null;
      else {
        target = car;
        this.wanted = this.#laneFor(s + speed * 0.5, car.lateral + side * (BESIDE + 0.35));
      }
    }
    if (!target) {
      this.wanted = 0;
      // Defesa: um único movimento por reta, para o lado de dentro da próxima curva, com alguém colado.
      this.defended = Math.max(0, this.defended - THINK);
      if (racing && straight && speed > 45 && chaser < 14 && !front) {
        if (this.defended === 0 && this.random() < 0.02 + 0.03 * this.skill) this.defended = 5;
        if (this.defended > 1) this.wanted = 0.55 * this.#nextTurn(s, speed);
      }
    }
    // Bandeira azul: deixa livre o lado por onde passa o traçado e tira o pé até o outro passar.
    if (me.blue) {
      const at = s + 20 + speed;
      const middle = (ideal.sample(ideal.min, at) + ideal.sample(ideal.max, at)) / 2;
      // Não troca de lado à toa: só quando o traçado já cruzou bem para o outro.
      const off = ideal.sample(ideal.offset, at) - middle;
      if (!this.giving || Math.abs(off) > 1.2) this.giving = off > 0 ? -1 : 1;
      this.wanted = 0.85 * this.giving;
      // Alivia, mas nunca abaixo de um ritmo seguro: parar no meio da reta seria pior que atrapalhar.
      this.cap = Math.min(this.cap, Math.max(speed - 1.5, this.speedAt(s) * 0.66));
    }
    if (!me.blue) this.giving = 0;
    // Respeito às laterais ocupadas, sempre por último. O volante também obedece a estes limites (ver drive).
    const [edgeLo, edgeHi] = [ideal.sample(ideal.min, s) - 0.3, ideal.sample(ideal.max, s) + 0.3];
    // Sem espaço entre o vizinho e a borda, cede quem não tem direito à curva, e só até ficar um pouco mais lento que ele.
    if (hi < edgeLo && left) squeeze = Math.min(squeeze, left.speed - 2.5);
    if (lo > edgeHi && right) squeeze = Math.min(squeeze, right.speed - 2.5);
    this.lo = Math.min(lo, edgeHi);
    this.hi = Math.max(hi, edgeLo);
    const at = s + 4 + speed * 0.25;
    const planned = this.lateral(at, this.wanted);
    if (lo > hi) this.wanted = this.#laneFor(at, (lo + hi) / 2);
    else if (planned < lo || planned > hi) this.wanted = this.#laneFor(at, clamp(planned, lo, hi));

    // Teto de velocidade: conseguir igualar a do carro da frente antes de encostar. Ele também está andando, então conta a
    // velocidade de um em relação ao outro, com folga para o caso de ele frear mais.
    // Vale para todos os que estão no caminho: o mais próximo pode estar livre ao lado e esconder outro que freia.
    const slowing = 9 + 0.0022 * speed * speed;
    for (let i = 0; i < ahead.length; i += 2) {
      const [o, ds] = [ahead[i], ahead[i + 1]];
      if (Math.abs(o.lateral - me.lateral) > beside - 0.2 && Math.abs(o.lateral - this.lateral(o.s)) > BESIDE - 0.5) continue;
      const gap = ds - LENGTH - 0.8 - caution * 2 - speed * ((this.pass ? 0.02 : braking ? 0.05 : straight ? 0.03 : 0.045) + 0.05 * caution);
      const most = gap > 0 ? o.speed + Math.sqrt((braking ? 1.05 : 1.2) * slowing * gap) : Math.max(0, o.speed + gap * 1.2);
      this.cap = Math.min(this.cap, most);
    }

    this.cap = Math.min(this.cap, Math.max(14, squeeze));
    if (this.toPits) {
      // Encosta à esquerda e chega à faixa na velocidade em que ela pode ser feita.
      const { pit } = track;
      const room = track.wrap(pit.entryS - s);
      if (room < 380) {
        this.wanted = this.#laneFor(s + speed * 0.5, 5);
        this.cap = Math.min(this.cap, Math.sqrt(44 ** 2 + 2 * 9 * room));
      }
    }
    this.caution = caution;

    // Erros: de vez em quando o piloto chega forte demais numa curva. O resto é a física que resolve.
    if (this.lapse > 0) this.lapse -= THINK;
    else if (this.random() < THINK * this.lapses * (chaser < 14 + speed * 0.25 ? 2 : 1) * (0.0012 + 0.006 * (1 - this.skill))) this.lapse = 1.6; // sob pressão erra mais
  }

  /** Lado com espaço para passar: 1 esquerda, -1 direita, 0 nenhum. Prefere o lado de dentro da próxima curva. */
  #openSide(o, lo, hi) {
    const { ideal } = this.paths;
    const at = o.s + 15;
    const left = Math.min(hi, ideal.sample(ideal.max, at)) - (o.lateral + BESIDE);
    const right = o.lateral - BESIDE - Math.max(lo, ideal.sample(ideal.min, at));
    if (left < 0.1 && right < 0.1) return 0;
    const inside = this.#nextTurn(o.s, o.speed);
    return left + inside * 1.5 > right - inside * 1.5 ? (left >= 0.1 ? 1 : -1) : (right >= 0.1 ? -1 : 1);
  }

  /** Sentido da próxima curva de verdade: 1 esquerda, -1 direita. */
  #nextTurn(s, speed) {
    const { ideal } = this.paths;
    for (let d = 20; d < 120 + speed * 4; d += 12) {
      const k = ideal.sample(ideal.curvature, s + d);
      if (Math.abs(k) > 0.007) return Math.sign(k);
    }
    return 0;
  }

  /** Volante e pedais deste passo. `here`: projeção do carro na pista, já calculada pela corrida. */
  drive(dt, vehicle, here, out = vehicle.controls) {
    const { track } = this.paths;
    if (!here) return Object.assign(out, { steer: 0, throttle: 0.2, brake: 0 });
    const p = vehicle.body.translation();
    const q = vehicle.body.rotation();
    const speed = Math.max(0, vehicle.telemetry.forward);
    // Troca de faixa em ritmo humano: cerca de 3 m por segundo em velocidade.
    const rate = dt * (0.25 + 0.5 * Math.min(1, speed / 40));
    this.lane += clamp(this.wanted - this.lane, -rate, rate);

    // Direção: arco até o ponto visado, com a deriva dos pneus dianteiros compensada.
    const s = here.s + 5 + speed * 0.24;
    const f = track.at(s, (this.frame ??= {}));
    const planned = this.lateral(s);
    // Limite do vizinho entra e sai do volante aos poucos, senão o carro daria um tranco.
    const forced = this.lo > this.hi ? (this.lo + this.hi) / 2 : clamp(planned, this.lo, this.hi);
    this.shift += clamp(forced - planned - this.shift, -7 * dt, 7 * dt);
    const offset = planned + this.shift;
    const dx = f.x + f.tz * offset - p.x;
    const dz = f.z - f.tx * offset - p.z;
    const fx = 2 * (q.x * q.z + q.w * q.y);
    const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    const arc = (2 * (dx * fz - dz * fx)) / (dx * dx + dz * dz);
    const limit = (9.81 * 1.7 + 0.011 * speed * speed) * this.feel;
    const slip = clamp(((arc * speed * speed) / limit) * 0.055, -0.075, 0.075);
    const spin = vehicle.telemetry.yawRate - arc * speed;
    out.steer = clamp((Math.atan(arc * CAR.wheelbase) + slip - 0.05 * spin) / CAR.steering.maxAngle, -1, 1);

    let target = Math.min(this.speedAt(here.s + speed * 0.05), this.speedAt(here.s + speed * 0.12));
    if (this.lapse > 0) target *= 1.05;
    target *= this.wary ? this.tempo * 0.985 : this.tempo;
    // Fora da sua linha a curva fica mais fechada; no pelotão da largada todos entram com folga.
    target *= 1 - 0.03 * Math.min(2, Math.abs(this.shift)) - 0.12 * (this.caution ?? 0);
    // Ar sujo tira pressão aerodinâmica: pesa nas curvas rápidas e quase nada nas lentas.
    const pressed = 0.011 * target * target;
    target *= Math.sqrt(1 - (0.2 * vehicle.wake * pressed) / (16.7 + pressed));
    // Ao lado de quem quer passar, freia no limite.
    if (this.pass) target *= 1.02;
    // Preso atrás de alguém mais lento, usa a margem que guarda no resto do tempo.
    else if (this.stuck > 2) target *= 1.012;
    // Reta livre: pé embaixo. O teto do perfil não conta o vácuo nem a asa aberta, que é onde se ganha a posição.
    const { ideal } = this.paths;
    const open = this.speedAt(here.s + speed * 0.35) >= this.speedAt(here.s) - 0.3 && Math.abs(ideal.sample(ideal.curvature, here.s + speed * 0.2)) < 0.0025;
    if (open && this.tempo === 1 && this.caution < 0.5) target = Math.max(target, speed + 4);
    if (this.flag === 'vsc') target *= FLAGS.vscPace;
    else if (this.flag === 'yellow') target *= 0.86;
    // Fora do asfalto a aderência é outra: volta devagar.
    if (!here.inside) target = Math.min(target, 28 * Math.sqrt(Math.min(1, this.feel)));
    const error = Math.min(target, this.cap) - speed;
    if (error >= -0.4) {
      out.throttle = clamp(0.35 + error * 0.45, 0, 1);
      out.brake = 0;
    } else {
      out.throttle = 0;
      out.brake = Math.min(1, (-error - 0.4) * 0.28);
    }
    return out;
  }
}
