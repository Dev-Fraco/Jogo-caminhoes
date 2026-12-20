/// <reference lib="webworker" />
import { metaOf, simulateLeague } from './godverse';
import { setGodConfig, type CountryEcon, type GodRules } from './godecon';
import { setRealm, type Realm } from './godstore';

/* Trabalhador do Modo Deus: simula uma liga inteira (vários anos) fora da tela, em paralelo com as outras ligas. */
let stop = false;
let extrasReady: Promise<void> | null = null;
self.onmessage = async (e: MessageEvent<{ type: 'run' | 'stop'; id?: string; years?: number; extras?: boolean; realm?: Realm; prizes?: Record<string, number>; rules?: Partial<GodRules>; econ?: Record<string, Partial<CountryEcon>> }>) => {
  const m = e.data;
  if (m.type === 'stop') { stop = true; return; }
  try {
    if (typeof indexedDB === 'undefined') throw new Error('sem IndexedDB no trabalhador');
    if (m.extras) await (extrasReady ??= import('../premium/extras').then((x) => x.installExtras())); // mesmas competições extras da tela
    stop = false;
    setRealm(m.realm ?? 'A'); setGodConfig({ prizes: m.prizes ?? {}, rules: m.rules, econ: m.econ ?? {} }); // mesma realidade, regras, economia e premiações da tela
    const g = await simulateLeague(m.id!, m.years!, () => postMessage({ type: 'year', id: m.id }), () => stop);
    postMessage({ type: 'done', id: m.id, meta: g ? metaOf(m.id!, g) : null });
  } catch (err) {
    postMessage({ type: 'fail', id: m.id, error: String(err) });
  }
};
