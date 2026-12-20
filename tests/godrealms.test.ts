import { describe, expect, it } from 'vitest';
import { BR_WORLD, buildRealms, compareRealms, simulateRealms } from '../src/engine/godrealms';
import { getRealm, loadWorld, setRealm } from '../src/engine/godstore';

describe('Realidades paralelas', () => {
  it('cria A, B e C com saves próprios, aplica o dinheiro e compara', async () => {
    const setup = await buildRealms('', 7);
    expect(setup).toBeNull(); // clube inválido: não cria B
    const s = await (async () => { setRealm('P'); const g = await loadWorld(BR_WORLD); setRealm('A'); return g!.divisions[0].clubIds[3]; })();
    const ok = await buildRealms(s, 7);
    expect(ok?.clubB).toBe(s);
    expect(getRealm()).toBe('A');
    setRealm('B'); const b = await loadWorld(BR_WORLD); setRealm('C'); const c = await loadWorld(BR_WORLD); setRealm('P'); const a = await loadWorld(BR_WORLD); setRealm('A');
    expect(b!.patron?.[s]).toBe(5_000_000_000);
    expect(a!.patron?.[s]).toBeUndefined();
    expect(Object.keys(c!.patron ?? {}).length).toBeGreaterThan(40);
    await simulateRealms(1);
    const res = await compareRealms();
    expect(res.map((r) => r.r)).toEqual(['P', 'B', 'C']);
    expect(res.every((r) => r.years === 1)).toBe(true);
    expect(res[1].clubB?.name).toBeTruthy();
  }, 240_000);
});
