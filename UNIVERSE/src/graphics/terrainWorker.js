/** Prepara blocos de relevo e o ruído das nuvens fora da thread principal: baixar, descomprimir, normais e sombras. */
import { createReliefBuilder } from './reliefBuilder.js';
const build = createReliefBuilder();
self.onmessage = async ({ data }) => {
  try {
    const r = await build(data);
    self.postMessage({ id: data.id, ...r }, [r.map, r.h, r.noise].filter(Boolean).map((a) => a.buffer));
  } catch (e) { self.postMessage({ id: data.id, error: String(e?.message ?? e) }); }
};
