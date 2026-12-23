import { Group, Vector3 } from 'three';
import { WheelFactory } from '../../geometry/wheelMesh.js';
import { InstancedBodyView, ObjectBodyView } from '../../render/bodyViews.js';
import { ProvingGroundSim } from './ProvingGroundSim.js';
import { WHEELS } from './layout.js';
import {
  buildGround, buildKerbMesh, buildMarkings, buildMaterials, buildRamp, buildRoadTyres, buildSledMesh, buildTrees, buildWall,
} from './visuals.js';
import { downloadImage } from '../../track/loadTrack.js';

/** Sistema da cena da Etapa 1: junta os ensaios físicos (ProvingGroundSim) ao que é desenhado. */
export class ProvingGround {
  name = 'provingGround';
  cameraSetting = 'camera';

  constructor({ physics, graphics }) {
    this.physics = physics;
    this.graphics = graphics;
    this.root = new Group();
    this.views = [];
    this.sledPosition = new Vector3();
  }

  async init() {
    const image = await downloadImage('./textures/trees.webp');
    this.sim = new ProvingGroundSim(this.physics);
    this.sim.build();

    const m = buildMaterials(this.graphics.quality);
    this.wheelFactory = new WheelFactory();
    this.root.add(buildGround(m), buildMarkings(m), buildKerbMesh(m), buildRamp(m), buildWall(m), buildTrees({ image, anisotropy: this.graphics.quality.anisotropy }));

    const tyres = buildRoadTyres(m, this.sim.tyres.length);
    this.views.push(new InstancedBodyView(this.sim.tyres.map((t) => t.track), tyres));
    this.root.add(tyres);
    for (const wheel of this.sim.wheels) {
      const object = this.wheelFactory.create(WHEELS[wheel.kind]);
      this.views.push(new ObjectBodyView(wheel.track, object));
      this.root.add(object);
    }
    const sled = buildSledMesh(m);
    this.sledObject = sled;
    this.views.push(new ObjectBodyView(this.sim.sled.track, sled));
    this.root.add(sled);
    this.graphics.scene.add(this.root);
  }

  /** Chamado depois da física, por ordem de registro no SystemManager. */
  fixedUpdate(dt) {
    this.sim.afterStep(dt);
  }

  update(_frameDt, alpha) {
    for (const view of this.views) view.sync(alpha);
    this.sledPosition.copy(this.sledObject.position);
  }

  dispose() {
    this.sim?.dispose();
    this.graphics.scene.remove(this.root);
    const disposed = new Set();
    this.root.traverse((o) => {
      for (const r of [o.geometry, ...[o.material].flat()]) {
        if (!r || disposed.has(r)) continue;
        disposed.add(r);
        for (const v of Object.values(r)) if (v?.isTexture) v.dispose();
        r.dispose();
      }
    });
    this.wheelFactory?.dispose();
  }
}
