import { describe, expect, it } from 'vitest';
import { estadualOnlyClubs, fundClub, giveMoney, godYear, newGodWorld, RICH_MIN, richTick, stadiumOfClub, swapAcross } from '../src/engine/god';
import { ALL_LEAGUES, createUniverse, simulateUniverse } from '../src/engine/godverse';
import { loadWorld } from '../src/engine/godstore';

describe('Modo Deus — dinheiro dos clubes', () => {
  it('doação aparece no relatório, não compra na hora, contrata ao longo da temporada e o dinheiro não some', async () => {
    let g = newGodWorld('BR', 'brasileirao', 21);
    const id = g.divisions[3].clubIds[2];
    const n0 = g.teams[id].players.map((p) => p.id).join();
    g = giveMoney(g, id, 10_000_000_000);
    const led = g.godLedger![id];
    expect(led.some((e) => e.k === 'doacao' && e.v === 10_000_000_000)).toBe(true);
    expect(led.some((e) => e.k === 'compra')).toBe(false); // nada de sair comprando na hora
    expect(g.teams[id].players.map((p) => p.id).join()).toBe(n0);
    const cash0 = g.budgets[id];
    g = await godYear(g);
    const buys = g.godLedger![id].filter((e) => e.k === 'compra' && e.t.startsWith('Contratou ') && !e.t.includes('treinador'));
    expect(buys.length).toBeGreaterThan(2); // meio do ano + virada
    expect(buys.length).toBeLessThanOrEqual(9);
    // gasta aos poucos (o presidente decide o ritmo: o ambicioso gasta mais), e tudo o que saiu está no relatório
    expect(g.budgets[id]).toBeGreaterThan(cash0 * 0.6);
    const sum = g.godLedger![id].filter((e) => e.k !== 'doacao').reduce((a, e) => a + e.v, 0);
    expect(Math.abs(g.budgets[id] - cash0 - sum)).toBeLessThan(10);
    const kinds = new Set(g.godLedger![id].map((e) => e.k));
    for (const k of ['rendimento', 'operacao']) expect(kinds.has(k as never)).toBe(true);
  }, 120000);
  it('clube com R$ 20 mi ou mais investe em base, estádio e reforços', () => {
    let g = newGodWorld('BR', 'brasileirao', 22);
    const id = g.divisions[1].clubIds[0];
    g = { ...g, budgets: { ...g.budgets, [id]: 300_000_000 } };
    const seats = stadiumOfClub(g, id), ac = g.aiAcademy?.[id]?.[0] ?? 0;
    const h = richTick(g);
    expect(stadiumOfClub(h, id)).toBeGreaterThan(seats);
    if (ac < 20) expect(h.aiAcademy![id][0]).toBe(ac + 1);
    expect(h.godLedger![id].length).toBeGreaterThanOrEqual(3);
    // abaixo de R$ 20 mi: nada muda
    const poor = g.divisions[3].clubIds[0];
    const p = richTick({ ...g, budgets: { ...g.budgets, [poor]: RICH_MIN - 1 } });
    expect(p.godLedger?.[poor]).toBeUndefined();
  });
  it('clube que só joga estadual recebe dinheiro e ganha elenco', () => {
    const g = newGodWorld('BR', 'brasileirao', 23);
    const est = estadualOnlyClubs(g);
    expect(est.length).toBeGreaterThan(5);
    const id = est[0].ids[0];
    const h = fundClub(g, id, 500_000_000);
    expect(h.teams[id].players.length).toBeGreaterThan(15);
    expect(h.patron?.[id]).toBe(500_000_000);
  });
  it('troca clubes entre países', () => {
    const a = newGodWorld('BR', 'brasileirao', 24), b = newGodWorld('ES', 'la-liga', 24);
    const sa = a.divisions[0].clubIds[0], sb = b.divisions[0].clubIds[0];
    const [a2, b2] = swapAcross(a, sa, b, sb);
    expect(a2.clubs[sa].name).toBe(b.clubs[sb].name);
    expect(b2.clubs[sb].name).toBe(a.clubs[sa].name);
    expect(a2.teams[sa].players.length).toBe(b.teams[sb].players.length);
  });
});

describe('Modo Deus — universo com todas as ligas', () => {
  it('cria todas as ligas e simula as escolhidas', async () => {
    const u = await createUniverse(undefined, 5);
    expect(u.worlds.length).toBe(ALL_LEAGUES.length);
    const ids = ['PY:' + ALL_LEAGUES.find((l) => l.countryId === 'PY')!.leagueId, 'VE:' + ALL_LEAGUES.find((l) => l.countryId === 'VE')!.leagueId];
    let n = 0;
    const out = await simulateUniverse(u, ids, 2, () => { n++; });
    expect(n).toBe(4);
    for (const id of ids) { expect(out.worlds.find((w) => w.id === id)!.years).toBe(2); expect((await loadWorld(id))!.history.length).toBe(2); }
    expect(out.worlds.find((w) => w.id.startsWith('BR'))!.years).toBe(0);
  }, 180000);
});
