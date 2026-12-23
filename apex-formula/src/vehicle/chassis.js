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
 * Corpo rígido do carro. A massa e a inércia vêm dos parâmetros, não do volume dos colisores.
 * As rodas batem em muros e em outros carros, mas não no chão: quem apoia o carro é a suspensão.
 */
export function createChassis(physics, car) {
  const solid = collisionGroups(LAYER.CAR, 0xffff);
  // As rodas e o assoalho não tocam o chão pelo Rapier: disso cuidam a suspensão e a prancha, em Vehicle.js.
  const wheelGroup = collisionGroups(LAYER.CAR, LAYER.BARRIER | LAYER.CAR | LAYER.PROP);
  const skin = (desc, friction) => desc.setDensity(0).setFriction(friction).setRestitution(0.08)
    .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
  const colliders = Object.entries(HULLS).map(([name, sections]) => {
    const points = sections.flatMap(([z, w, y0, y1]) => [w, y0, z, -w, y0, z, w * 0.8, y1, z, -w * 0.8, y1, z]);
    return skin(RAPIER.ColliderDesc.convexHull(new Float32Array(points)), 0.35).setCollisionGroups(name === 'floor' ? wheelGroup : solid);
  });
  const rearArm = car.wheelbase * car.frontWeight;
  for (const [axle, z] of [[car.front, car.wheelbase - rearArm], [car.rear, -rearArm]]) {
    for (const side of [1, -1]) {
      colliders.push(
        skin(RAPIER.ColliderDesc.roundCylinder(axle.width / 2 - 0.03, axle.radius - 0.04, 0.03), 0.6)
          .setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 })
          .setTranslation((side * axle.track) / 2, axle.radius, z)
          .setCollisionGroups(wheelGroup),
      );
    }
  }
  const desc = RAPIER.RigidBodyDesc.dynamic()
    .setAdditionalMassProperties(car.mass, { x: 0, y: car.cgHeight, z: 0 }, car.inertia, { x: 0, y: 0, z: 0, w: 1 })
    .setCanSleep(false)
    .setCcdEnabled(true);
  return physics.createBody(desc, colliders, { surface: 'car' });
}
