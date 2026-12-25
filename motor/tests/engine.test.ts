import { describe, expect, it } from 'vitest';
import { Engine } from '../src/engine/engine';
import { primitive, raycastMesh, roadMesh, type MeshData } from '../src/engine/geometry';
import { PRIMITIVES } from '../src/engine/components';
import { M4, Quat, Vec3 } from '../src/engine/math';
import { Scene } from '../src/engine/scene';
import { scriptParams } from '../src/engine/scripting';
import { SAMPLES, truckProject, wallProject } from '../src/samples';

const run = (e: Engine, s: number) => { for (let i = 0; i < s * 60; i++) e.update(1 / 60); };
const errors = (e: Engine) => e.logs.filter((l) => l.level === 'erro').map((l) => l.text);
const info = (e: Engine) => e.logs.filter((l) => l.level === 'info').map((l) => l.text);
const near = (a: Vec3, b: Vec3, eps = 1e-3) => expect(a.distance(b)).toBeLessThan(eps);

/** O shader inverte a normal quando o triângulo está de costas: a ordem dos vértices tem que bater com a normal. */
function windingOk(m: MeshData) {
  const at = (i: number, o: number) => new Vec3(m.vertices[i * 8 + o], m.vertices[i * 8 + o + 1], m.vertices[i * 8 + o + 2]);
  for (let i = 0; i < m.indices.length; i += 3) {
    const [a, b, c] = [m.indices[i], m.indices[i + 1], m.indices[i + 2]], n = at(b, 0).sub(at(a, 0)).cross(at(c, 0).sub(at(a, 0)));
    if (n.length() > 1e-9 && n.dot(at(a, 3).add(at(b, 3)).add(at(c, 3))) <= 0) return false;
  }
  return true;
}

describe('matemática', () => {
  it('Euler vai e volta', () => { const q = Quat.euler(20, -130, 45); near(q.toEuler(), new Vec3(20, -130, 45)); });
  it('inversa desfaz a matriz', () => {
    const m = M4.compose(new Vec3(1, 2, 3), Quat.euler(10, 20, 30), new Vec3(2, 3, 4)), v = new Vec3(5, -6, 7);
    near(M4.point(M4.invert(m), M4.point(m, v)), v); near(M4.scaleOf(m), new Vec3(2, 3, 4)); near(M4.rotationOf(m).toEuler(), new Vec3(10, 20, 30), 1e-2);
  });
  it('look aponta a frente para a direção', () => { const d = new Vec3(1, -0.5, 2).normalize(); near(Quat.look(d).rotate(new Vec3(0, 0, -1)), d); });
});

describe('malhas', () => {
  it.each(PRIMITIVES)('%s tem normais para fora', (n) => { const m = primitive(n)!; expect(m.indices.length).toBeGreaterThan(0); expect(windingOk(m)).toBe(true); });
  it('raio acerta a esfera na distância certa', () => {
    const d = raycastMesh({ origin: new Vec3(0, 0, 5), dir: new Vec3(0, 0, -1) }, primitive('Esfera')!, M4.compose(new Vec3(), new Quat(), new Vec3(2, 2, 2)));
    expect(d).toBeCloseTo(4, 1);
  });
  it('estrada fecha o circuito e olha para cima', () => {
    const s = Scene.from(truckProject().scene), r = s.find('Estrada')!; expect(windingOk(roadMesh(r, r.getComponent('Road')!.props))).toBe(true);
  });
});

describe('cena', () => {
  it('salva e carrega igual', () => { for (const x of SAMPLES) { const p = x.make(); expect(Scene.from(p.scene).toJSON()).toEqual(JSON.parse(JSON.stringify(p.scene))); } });
  it('duplicar gera ids novos e corrige referências internas', () => {
    const s = new Scene(), a = s.create('A'), b = s.create('B', a); a.add('Joint', { target: b.id });
    const c = s.instantiate(a.toJSON()); expect(c.id).not.toBe(a.id); expect(c.getComponent('Joint')!.props.target).toBe(c.children[0].id);
  });
  it('trocar de pai mantendo a pose de mundo', () => {
    const s = new Scene(), a = s.create('A'), b = s.create('B'); a.position.set(3, 1, 0); a.euler = new Vec3(0, 90, 0); a.scale.set(2, 2, 2); b.position.set(1, 1, 1);
    const w = b.worldPosition; b.setParent(a); b.worldPosition = w; near(b.worldPosition, w);
  });
});

describe('física e scripts', () => {
  it('cubo cai e para sobre o chão; Parar restaura a cena', async () => {
    const e = new Engine(); await e.loadProject(SAMPLES[2].make());
    const g = e.scene.find('Cubo')!; g.position.set(0, 4, 0); g.add('Rigidbody');
    e.play(); run(e, 4); expect(e.scene.find('Cubo')!.position.y).toBeCloseTo(0.5, 1);
    e.stop(); expect(e.scene.find('Cubo')!.position.y).toBe(4);
  });
  it('erro no script é relatado uma vez, com a linha, e não derruba o jogo', () => {
    const e = new Engine(), g = e.scene.create('X'); g.add('Script', { name: 'Ruim', code: 'let a;\nfunction update() {\n  a.b.c = 1;\n}' });
    e.play(); run(e, 0.2); expect(errors(e)).toHaveLength(1); expect(errors(e)[0]).toContain('linha 3');
  });
  it('erro de sintaxe também', () => { const e = new Engine(); e.scene.create('X').add('Script', { code: 'function (' }); e.play(); run(e, 0.1); expect(errors(e)).toHaveLength(1); });
  it('param() lê o Inspetor', () => {
    expect(scriptParams("const a = param('vel', -2.5), b = param(\"on\", true), c = param('t', 'oi')")).toEqual([{ name: 'vel', def: -2.5 }, { name: 'on', def: true }, { name: 't', def: 'oi' }]);
    const e = new Engine(); e.scene.create('X').add('Script', { params: { v: 7 }, code: "log(param('v', 1))" }); e.play(); run(e, 0.1); expect(info(e)).toEqual(['7']);
  });
  it('gatilho avisa entrada e saída', () => {
    const e = new Engine(), z = e.scene.create('Zona'), b = e.scene.create('Bola'); z.add('Collider', { trigger: true });
    z.add('Script', { code: "function onTrigger(o){log('entrou '+o.name)} function onTriggerExit(o){log('saiu '+o.name)}" });
    b.position.set(0, 3, 0); b.add('Rigidbody'); b.add('Collider', { shape: 'Esfera' }); e.play(); run(e, 3);
    expect(info(e)).toEqual(['entrou Bola', 'saiu Bola']);
  });
  it('raycast ignora o próprio objeto', () => {
    const e = new Engine(), a = e.scene.create('A'); a.add('Collider'); const b = e.scene.create('B'); b.position.set(0, 0, -5); b.add('Collider'); e.play();
    const h = e.scriptPhysics(e.scene.find('A')!).raycast(new Vec3(), new Vec3(0, 0, -1))!; expect(h.object.name).toBe('B'); expect(h.distance).toBeCloseTo(4.5, 3);
  });
  it('objetos destruídos no jogo somem da física', () => {
    const e = new Engine(), a = e.scene.create('A'); a.add('Rigidbody'); a.add('Collider'); a.add('Script', { code: 'function update(){ if(time.total>0.1) scene.destroy(self) }' });
    e.play(); run(e, 0.5); expect(e.scene.roots).toHaveLength(0); expect((e as any).physics.world.bodies).toHaveLength(0);
  });
});

describe('caminhão', () => {
  const start = async () => { const e = new Engine(); await e.loadProject(truckProject()); e.play(); run(e, 2); return e; };
  const T = (e: Engine) => e.scene.find('Caminhão')!;
  it('fica parado, em pé e na altura certa', async () => {
    const e = await start(), y = T(e).position.y, z = T(e).position.z; run(e, 3);
    expect(errors(e)).toEqual([]); expect(Math.abs(T(e).position.y - y)).toBeLessThan(0.02); expect(Math.abs(T(e).position.z - z)).toBeLessThan(0.1);
    expect(T(e).up.y).toBeGreaterThan(0.999); expect(T(e).position.y).toBeGreaterThan(0.9); expect(T(e).position.y).toBeLessThan(1.15);
  });
  it('acelera para a frente, puxa o reboque e freia', async () => {
    const e = await start(), z = T(e).position.z; e.input.set('w', true); run(e, 5);
    const v = T(e).getComponent('Vehicle')!.speed; expect(v).toBeGreaterThan(25); expect(T(e).position.z).toBeLessThan(z - 10);
    const hitch = M4.point(T(e).worldMatrix(), new Vec3(0, 0.28, 1.8)), king = M4.point(e.scene.find('Reboque')!.worldMatrix(), new Vec3(0, 0.3, -4.3)); expect(hitch.distance(king)).toBeLessThan(0.15);
    e.input.reset(); e.input.set('space', true); run(e, 4); expect(Math.abs(T(e).getComponent('Vehicle')!.speed)).toBeLessThan(1);
  });
  it('vira para o lado pedido sem tombar', async () => {
    const e = await start(); e.input.set('w', true); run(e, 3); e.input.set('d', true); run(e, 2.5);
    expect(T(e).forward.x).toBeGreaterThan(0.2); expect(T(e).up.y).toBeGreaterThan(0.97); expect(e.scene.find('Reboque')!.up.y).toBeGreaterThan(0.95);
  });
  it('dá ré', async () => { const e = await start(), z = T(e).position.z; e.input.set('s', true); run(e, 3); expect(T(e).position.z).toBeGreaterThan(z + 2); });
});

it('parede fica em pé sozinha e cai com o canhão', async () => {
  const e = new Engine(); await e.loadProject(wallProject()); e.play(); run(e, 2);
  const top = () => Math.max(...e.scene.find('Parede')!.children.map((c) => c.position.y)); expect(top()).toBeGreaterThan(5);
  e.input.set('space', true); run(e, 3); expect(errors(e)).toEqual([]); expect(e.scene.find('Parede')!.children.filter((c) => c.position.z < -9.5).length).toBeGreaterThan(5);
}, 30000);

it('parar o caminhão na zona conclui a entrega', async () => {
  const e = new Engine(); await e.loadProject(truckProject()); const t = e.scene.find('Caminhão')!, r = e.scene.find('Reboque')!;
  t.position = new Vec3(14, 1.1, -75); r.position = new Vec3(14, 1.08, -68.9);
  e.play(); run(e, 2); expect(errors(e)).toEqual([]); expect(info(e)).toContain('Entrega concluída'); expect(e.hudText.get('centro')).toContain('Entrega concluída');
});
