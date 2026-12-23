import RAPIER from '@dimforge/rapier3d-compat';
import { LAYER, collisionGroups } from '../config/physics.js';

/** Seções [z, meia-largura, baixo, cima] de cada volume de colisão; acompanham a carenagem, não uma caixa. */
const HULLS = {
  nose: [[2.75, 0.12, 0.14, 0.26], [1.95, 0.2, 0.12, 0.46], [0.75, 0.3, 0.07, 0.6]],
  tub: [[0.75, 0.32, 0.07, 0.6], [-0.35, 0.34, 0.07, 0.95], [-1.2, 0.25, 0.07, 0.8], [-1.95, 0.12, 0.2, 0.5]],
  floor: [[1.05, 0.45, 0.075, 0.12], [0.45, 0.76, 0.05, 0.5], [-0.9, 0.74, 0.05, 0.45], [-1.55, 0.5, 0.09, 0.3]],
  frontWing: [[2.95, 0.5, 0.09, 0.15], [2.75, 0.94, 0.09, 0.26], [2.35, 0.94, 0.09, 0.28]],
  rearWing: [[-1.95, 0.5, 0.5, 0.92], [-2.35, 0.5, 0.5, 0.94]],
};

export const HULL_SECTIONS = HULLS;

/**
 * Roda como prisma de 12 lados: cilindros do Rapier custam cinco vezes mais. Cantos chanfrados para não enganchar.
 */
function wheelPoints({ width, radius }) {
  const points = [];
  for (let i = 0; i < 12; i += 1) {
    const [y, z] = [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)];
    for (const [x, r] of [[width / 2, radius - 0.03], [width / 2 - 0.04, radius], [-width / 2 + 0.04, radius], [-width / 2, radius - 0.03]]) points.push(x, y * r, z * r);
  }
  return new Float32Array(points);
}

/**
 * Corpo rígido do carro. A massa e a inércia vêm dos parâmetros, não do volume dos colisores.
 * As rodas batem em muros e em outros carros, mas não no chão: quem apoia o carro é a suspensão.
 */
export function createChassis(physics, car) {
  // As rodas e o assoalho não tocam o chão pelo Rapier: disso cuidam a suspensão e a prancha, em Vehicle.js.
  const wheelGroup = collisionGroups(LAYER.CAR, LAYER.BARRIER | LAYER.CAR | LAYER.PROP);
  const skin = (desc, friction) => desc.setDensity(0).setFriction(friction).setRestitution(0.08)
    .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
    // Avisa as batidas (som, incidentes); abaixo disto é só raspão.
    .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(4000);
  const colliders = Object.values(HULLS).map((sections) => {
    const points = sections.flatMap(([z, w, y0, y1]) => [w, y0, z, -w, y0, z, w * 0.8, y1, z, -w * 0.8, y1, z]);
    return skin(RAPIER.ColliderDesc.convexHull(new Float32Array(points)), 0.35).setCollisionGroups(wheelGroup);
  });
  const rearArm = car.wheelbase * car.frontWeight;
  for (const [axle, z] of [[car.front, car.wheelbase - rearArm], [car.rear, -rearArm]]) {
    for (const side of [1, -1]) {
      colliders.push(
        skin(RAPIER.ColliderDesc.convexHull(wheelPoints(axle)), 0.6)
          .setTranslation((side * axle.track) / 2, axle.radius, z)
          .setCollisionGroups(wheelGroup),
      );
    }
  }
  const desc = RAPIER.RigidBodyDesc.dynamic()
    .setAdditionalMassProperties(car.mass, { x: 0, y: car.cgHeight, z: 0 }, car.inertia, { x: 0, y: 0, z: 0, w: 1 })
    .setCanSleep(false)
    .setCcdEnabled(true);
  const info = { surface: 'car', car: null, onImpact: null };
  const chassis = physics.createBody(desc, colliders, info);
  chassis.info = info;
  const { body } = chassis;
  const shell = ['nose', 'tub', 'frontWing', 'rearWing'].map((name) => body.collider(Object.keys(HULLS).indexOf(name)));
  const solid = collisionGroups(LAYER.CAR, 0xffff);
  let touching = false;
  /**
   * Liga o contato da carroceria com o chão. Testar a carroceria contra a malha da pista a cada passo custaria metade
   * da física de 22 carros, e só serve quando ela está para encostar (capotagem, voo, bico raspando).
   */
  chassis.touchGround = (on) => {
    if (on === touching) return;
    touching = on;
    for (const c of shell) c.setCollisionGroups(on ? solid : wheelGroup);
  };
  return chassis;
}
