import { DEG, M4, Quat, Vec3, hexToLinear } from './math';
import type { Component, Scene } from './scene';

interface Particle { pos: Vec3; vel: Vec3; age: number; life: number; spin: number }
export interface ParticleState { props: Record<string, any>; colors: number[][]; items: Particle[]; debt: number }

/** Emissores por CPU. As partículas vivem em espaço de mundo e saem pela direção "para cima" do objeto. */
export function stepParticles(scene: Scene, dt: number): ParticleState[] {
  return scene.components('Particles').map((c: Component) => {
    const p = c.props, s: ParticleState = (c.rt ??= { items: [], debt: 0 });
    s.props = p;
    s.colors = [hexToLinear(p.colorStart), hexToLinear(p.colorEnd)];
    for (const q of s.items) { q.age += dt; q.vel.y -= p.gravity * 9.81 * dt; q.pos = q.pos.add(q.vel.scale(dt)); }
    s.items = s.items.filter((q) => q.age < q.life);
    s.debt = Math.min(s.debt + p.rate * dt, 50);
    const m = c.gameObject.world, rot = M4.rotationOf(m), at = M4.position(m);
    while (s.debt >= 1 && s.items.length < 1500) {
      s.debt--;
      const tilt = Math.sqrt(Math.random()) * p.spread * DEG, dir = Quat.axisAngle(new Vec3(0, 1, 0), Math.random() * 6.28).rotate(new Vec3(Math.sin(tilt), Math.cos(tilt), 0));
      s.items.push({ pos: at, vel: rot.rotate(dir).scale(p.speed * (0.7 + Math.random() * 0.6)), age: 0, life: p.life * (0.7 + Math.random() * 0.6), spin: Math.random() * 6.28 });
    }
    return s;
  });
}
