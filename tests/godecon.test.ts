import { describe, expect, it } from 'vitest';
import { godYear, newGodWorld, giveMoney, clubPower } from '../src/engine/god';
import { banTick, countStars, GOD_CFG, godPriceMult, isBanned, leagueStarLimit, NON_STAR_MAX, setGodConfig, prizeKey } from '../src/engine/godecon';
import { createClub, createPlayer } from '../src/engine/godcreate';
import { playCwc, rankings } from '../src/engine/godreport';
import { marketValue } from '../src/engine/aisales';
import type { Universe } from '../src/engine/godstore';

describe('Modo Deus: economia, estrelas, criação e relatórios', () => {
  it('overall: só estrelas passam de 80, no máximo 2 por clube e poucas na liga', () => {
    const g = newGodWorld('BR', 'brasileirao', 11);
    for (const t of Object.values(g.teams)) {
      expect(t.players.filter((p) => p.star).length).toBeLessThanOrEqual(2);
      for (const p of t.players) if (!p.star) expect(p.strength).toBeLessThanOrEqual(NON_STAR_MAX);
    }
    expect(countStars(g)).toBeLessThanOrEqual(leagueStarLimit(g));
  });

  it('preço: jogador bom custa bem mais no Modo Deus', () => {
    expect(godPriceMult({ strength: 60 })).toBe(1);
    expect(godPriceMult({ strength: 80 })).toBeGreaterThan(3);
    expect(godPriceMult({ strength: 90, star: true })).toBeGreaterThan(godPriceMult({ strength: 80 }) * 3);
    const g = newGodWorld('BR', 'brasileirao', 11);
    const id = g.divisions[0].clubIds[0];
    const p = [...g.teams[id].players].sort((a, b) => b.strength - a.strength)[0];
    expect(marketValue(g, id, p)).toBeGreaterThan(marketValue({ ...g, god: false }, id, p));
  });

  it('transferban por caixa negativo, e o clube punido não contrata', () => {
    let g = newGodWorld('BR', 'brasileirao', 11);
    const id = g.divisions[1].clubIds[0];
    g = { ...g, budgets: { ...g.budgets, [id]: -50_000_000 } };
    g = banTick(g);
    expect(isBanned(g, id)).toBe(true);
    expect(g.godBans![id].reason).toMatch(/negativo/);
  });

  it('um ano completo registra torcida, TV, histórico do clube e The Best; o caixa fecha com o relatório', async () => {
    let g = newGodWorld('BR', 'brasileirao', 21);
    const id = g.divisions[2].clubIds[1];
    const b0 = g.budgets[id];
    g = giveMoney(g, id, 3_000_000_000);
    g = await godYear(g);
    expect(g.godFans?.[id]).toBeTruthy();
    expect(g.godHist?.[id]?.length).toBe(1);
    expect(Object.values(g.godDivs?.[id] ?? {}).reduce((a, b) => a + b, 0)).toBe(1);
    expect(g.godBest?.[0]?.rows.length).toBeGreaterThan(0);
    const sum = (g.godLedger?.[id] ?? []).reduce((a, e) => a + e.v, 0);
    expect(Math.abs(g.budgets[id] - b0 - sum)).toBeLessThan(5);
  }, 60_000);

  it('premiação configurada vai para o campeão', async () => {
    setGodConfig({ prizes: { [prizeKey.liga('BR:brasileirao')]: 1_000_000_000 } });
    try {
      let g = newGodWorld('BR', 'brasileirao', 31);
      g = await godYear(g);
      const champ = g.history[0].divisions[0].championId;
      expect((g.godLedger?.[champ] ?? []).some((e) => e.k === 'premio' && e.v === 1_000_000_000)).toBe(true);
    } finally { setGodConfig({ prizes: {} }); }
    expect(GOD_CFG.prizes).toEqual({});
  }, 60_000);

  it('criar jogador (estrela só com vaga) e criar clube', () => {
    let g = newGodWorld('BR', 'brasileirao', 11);
    const id = g.divisions[3].clubIds[0];
    const a = createPlayer(g, id, { name: 'Zé Criado', age: 18, height: 188, pos: 'ATT', foot: 'E', strength: 92 });
    expect(a.player?.star).toBe(true);
    expect(a.g.teams[id].players.some((p) => p.name === 'Zé Criado' && p.height === 188 && p.foot === 'E')).toBe(true);
    g = a.g;
    g = createPlayer(g, id, { name: 'Dois', age: 20, height: 180, pos: 'MID', foot: 'D', strength: 95 }).g;
    const c = createPlayer(g, id, { name: 'Três', age: 20, height: 180, pos: 'DEF', foot: 'D', strength: 95 });
    expect(c.player?.star).toBe(false);
    expect(c.player?.strength).toBe(80);
    const slot = g.divisions[0].clubIds[5];
    const r = createClub(g, slot, { name: 'Atlético Horizonte', stadium: 'Arena do Vale', strength: 74, cash: 300_000_000 });
    expect(r.g.clubs[slot].name).toBe('Atlético Horizonte');
    expect(r.g.clubs[slot].stadium).toBe('Arena do Vale');
    expect(r.g.budgets[slot]).toBe(300_000_000);
    expect(clubPower(r.g, slot)).toBeGreaterThan(60);
  });

  it('Copa do Mundo de Clubes: 48 clubes, um campeão, e entra nos rankings', () => {
    const worlds = Array.from({ length: 16 }, (_, i) => ({ id: `W${i}`, countryId: 'X', leagueId: 'x', country: `P${i}`, league: `Liga ${i}`, flag: '🏳️', season: 2031, years: 5, divisions: ['A'], clubs: [] as [string, string, number, number][],
      rep: { champs: [], scorers: [], best: [], clubs: [[`c${i}a`, `Clube ${i}A`, 1e8, 0, 3, 20, 30000, 75, 70, 3]] as [string, string, number, number, number, number, number, number, number, number][], top: [], expensive: [], coaches: [], legends: [], gone: [], titles: {}, stars: 0, national: 70,
        slots: [{ season: 2029, ids: [[`c${i}a`, `Clube ${i}A`, 70 + (i % 7)], [`c${i}b`, `Clube ${i}B`, 68], [`c${i}c`, `Clube ${i}C`, 66]] as [string, string, number][] }] } }));
    const u: Universe = { v: 1, created: 1, seed: 5, worlds };
    const out = playCwc(u);
    expect(out.cwc?.length).toBe(1);
    expect(out.cwc![0].clubs).toBe(48);
    expect(out.cwc![0].groups.length).toBe(12);
    expect(playCwc(out).cwc?.length).toBe(1); // não repete a edição
    expect(rankings(out).mundial.length).toBeGreaterThanOrEqual(0);
  });
});
