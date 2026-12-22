/** Modelos 3D da NASA (public/models), carregados só quando a nave chega perto. */
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
/** @returns {Promise<import('three').Group>} */
export async function loadModel(name) {
  const { scene } = await loader.loadAsync(new URL(`models/${name}.glb`, document.baseURI).href);
  scene.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; for (const m of [o.material].flat()) m.envMapIntensity = 0.9; } });
  return scene;
}
