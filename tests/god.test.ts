import { describe, expect, it } from 'vitest';
import { bringClub, canEditWorld, championsByYear, foreignClubs, giveMoney, godSimulate, newGodWorld, swapDivision, titleRanking } from '../src/engine/god';

describe('Modo Deus', () => {
  const g0 = newGodWorld('BR', 'brasileirao', 7);
  it('nasce sem clube e editável', () => {
    expect(g0.god && g0.unemployed && g0.observer).toBeTruthy();
    expect(canEditWorld(g0)).toBe(true);
  });
  it('dá dinheiro ao clube', () => {
    const id = g0.divisions[3].clubIds[0];
    const g = giveMoney(g0, id, 50_000_000);
    const ledger = (g.godLedger?.[id] ?? []).reduce((a, e) => a + e.v, 0); // tudo o que entrou e saiu está no relatório
    expect(g.budgets[id]).toBe(g0.budgets[id] + ledger);
    expect(g.patron?.[id]).toBe(50_000_000);
    expect(giveMoney(g0, id, -5)).toBe(g0);
  });
  it('traz clube de fora para a Série A e troca de divisão', () => {
    const f = foreignClubs(g0).find((x) => x.countryId !== 'BR')!;
    const slot = g0.divisions[0].clubIds[0];
    const g = bringClub(g0, f.club.id, slot);
    expect(g.clubs[slot].name).toBe(f.club.name);
    expect(g.teams[slot].players.length).toBeGreaterThan(15);
    expect(g.fixtures.length).toBeGreaterThan(0);
    const a = g.divisions[0].clubIds[1], b = g.divisions[1].clubIds[1];
    const h = swapDivision(g, a, b);
    expect(h.divisions[0].clubIds).toContain(b);
    expect(h.divisions[1].clubIds).toContain(a);
  });
  it('simula anos em lote e lista campeões', async () => {
    const f = foreignClubs(g0).find((x) => x.countryId === 'AR')!;
    const g1 = bringClub(g0, f.club.id, g0.divisions[0].clubIds[0]);
    const seen: number[] = [];
    const g = await godSimulate(g1, 3, (p) => seen.push(p.done));
    expect(seen).toEqual([1, 2, 3]);
    expect(g.season).toBe(g1.season + 3);
    expect(championsByYear(g)).toHaveLength(3);
    expect(titleRanking(g).length).toBeGreaterThan(0);
    expect(canEditWorld(g)).toBe(true);
  }, 120000);
});

describe('Mecenas (Modo Deus)', () => {
  it('clube da Série D que recebe fortuna contrata, guarda o dinheiro e sobe', async () => {
    let g = newGodWorld('BR', 'brasileirao', 7);
    const id = g.divisions[3].clubIds[0];
    const xi = (x: typeof g) => { const s = x.teams[id].players.map((p) => p.strength).sort((a, b) => b - a).slice(0, 11); return s.reduce((a, b) => a + b, 0) / 11; };
    const before = xi(g);
    g = giveMoney(g, id, 5_000_000_000);
    expect(xi(g)).toBe(before); // a doação não vira contratação na hora
    g = await godSimulate(g, 2);
    expect(xi(g)).toBeGreaterThan(before + 10);
    expect(g.transfers.some((t) => t.toClubId === id)).toBe(true);
    expect(g.teams[id].players.length).toBeLessThanOrEqual(30);
    expect(g.budgets[id]).toBeGreaterThan(1_000_000_000); // a virada não queima o dinheiro doado
    expect(g.divisions.findIndex((d) => d.clubIds.includes(id))).toBeLessThan(3);
  }, 180000);
});
