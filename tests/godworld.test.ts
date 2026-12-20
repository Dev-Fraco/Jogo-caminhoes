import { afterEach, describe, expect, it } from 'vitest';
import { godYear, newGodWorld } from '../src/engine/god';
import { GOD_CFG, setGodConfig, tvMoney } from '../src/engine/godecon';
import { acquireClub, econTick, fineFederation, godDealFee, investorTick, lifeTick, punishClub } from '../src/engine/godworld';
import { computeTable } from '../src/engine/table';
import { MATCH_RULES, simulateMatch } from '../src/engine/match';
import { makeRng } from '../src/engine/rng';
import { playCwc } from '../src/engine/godreport';
import type { Universe } from '../src/engine/godstore';

afterEach(() => setGodConfig({}));

describe('Modo Deus — Conselho Mundial, economia, investidores e vida dos clubes', () => {
  const g0 = newGodWorld('BR', 'brasileirao', 51);
  const [a, b] = g0.divisions[0].clubIds;

  it('regras do Conselho: pontos por vitória, desempate e duração do jogo; o padrão volta ao sair', () => {
    const clubs = [{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }];
    const res = [{ homeId: 'x', awayId: 'y', homeGoals: 2, awayGoals: 0 }] as never[];
    setGodConfig({ rules: { winPts: 2, minutes: 120 } });
    expect(computeTable(clubs, res)[0].points).toBe(2);
    expect(MATCH_RULES.minutes).toBe(120);
    const t = g0.teams;
    let goals120 = 0; for (let i = 0; i < 60; i++) { const r = simulateMatch(t[a], t[b], makeRng(i)); goals120 += r.homeGoals + r.awayGoals; }
    setGodConfig({});
    expect(computeTable(clubs, res)[0].points).toBe(3);
    expect(MATCH_RULES.minutes).toBe(90);
    let goals90 = 0; for (let i = 0; i < 60; i++) { const r = simulateMatch(t[a], t[b], makeRng(i)); goals90 += r.homeGoals + r.awayGoals; }
    expect(goals120).toBeGreaterThan(goals90);
  });

  it('economia: crescimento aumenta a TV; inflação alta corrói a renda; impostos saem do caixa com lançamento', () => {
    setGodConfig({ econ: { BR: { gdp: 2, boom: { rate: 8, years: 15, from: g0.season } } } });
    let g = g0; for (let i = 0; i < 5; i++) g = econTick({ ...g, season: g.season + 1 });
    expect(g.godEcon!.gdp).toBeGreaterThan(1.3);
    expect(tvMoney(g, a)).toBeGreaterThan(tvMoney(g0, a));
    setGodConfig({ econ: { BR: { infl: 120 } } });
    const h = econTick({ ...g0, season: g0.season + 1 });
    expect(h.godEcon!.fanMul).toBeLessThan(0.7);
    expect(h.godEcon!.fx).toBeLessThan(1);
  });

  it('investidor compra o clube: dinheiro entra com lançamento, vira SAF e nomeia presidente; conservador quita dívidas', () => {
    const cash0 = g0.budgets[a];
    const old = g0.godPres![a].name;
    let g = acquireClub(g0, a, 'conservador', { name: 'Fundo Teste', fortune: 1e9, stake: 80 });
    expect(g.godOwners![a].name).toBe('Fundo Teste');
    expect(g.budgets[a]).toBeGreaterThan(cash0);
    expect(g.godLedger![a].some((e) => e.k === 'investidor' && e.v > 0)).toBe(true);
    expect(['saf', 'proprietario']).toContain(g.godGov![a].gov);
    expect(g.godPres![a].name).not.toBe(old);
    g = { ...g, godDebt: { ...g.godDebt, [a]: 30_000_000 }, season: g.season + 1 };
    g = investorTick(g);
    expect(g.godDebt?.[a] ?? 0).toBeLessThan(30_000_000);
    // Conselho proíbe investidores: ninguém novo compra
    setGodConfig({ rules: { banned: ['investidores'] } });
    let n = g0; for (let i = 0; i < 20; i++) n = investorTick({ ...n, season: n.season + 1 });
    expect(Object.keys(n.godOwners ?? {}).length).toBe(0);
  });

  it('mercado: cláusula, mínimo/máximo do Conselho e comissão do empresário', () => {
    setGodConfig({ rules: { minFee: 5_000_000, maxFee: 50_000_000, agentPct: 10, auctions: false } });
    const p = g0.teams[a].players[0];
    const d = godDealFee(g0, b, { ...p, star: false }, 1_000_000, () => 0.9);
    expect(d.fee).toBe(5_000_000);
    expect(d.agent).toBe(500_000);
    expect(godDealFee(g0, b, { ...p, star: true }, 100_000_000, () => 0.9).fee).toBe(50_000_000);
  });

  it('falência: clube pequeno quebrado fecha e um clube novo nasce na vaga; recuperação judicial para os outros', () => {
    const last = g0.divisions.filter((d) => d.format !== 'outside').at(-1)!;
    const id = last.clubIds[0];
    let g = { ...g0, season: g0.season + 1, clubs: { ...g0.clubs, [id]: { ...g0.clubs[id], reputation: 1 as const } }, budgets: { ...g0.budgets, [id]: -50_000_000 }, godDebt: { [id]: 500_000_000 }, godBroke: { [id]: 3 } };
    const name = g.clubs[id].name;
    let done = false;
    for (let i = 0; i < 12 && !done; i++) { const t = lifeTick({ ...g, seed: g.seed + i }); if (t.clubs[id].name !== name || (t.godDebt?.[id] ?? 0) < 500_000_000) { g = t; done = true; } }
    expect(done).toBe(true);
    expect(g.godLife!.some((e) => e[1] === 'Falência' || e[1] === 'Recuperação judicial')).toBe(true);
    if (g.clubs[id].name !== name) { expect(g.godDead!.some((d) => d[0] === name)).toBe(true); expect(g.godPres![id].origin).toBe('fundador do clube'); }
  });

  it('punições: multa com lançamento, transferban e multa à federação', () => {
    const r = punishClub(g0, a, 'multa', 10_000_000, 'teste');
    expect(r.g.budgets[a]).toBe(g0.budgets[a] - 10_000_000);
    expect(r.g.godLedger![a].some((e) => e.k === 'multa')).toBe(true);
    expect(punishClub(g0, a, 'ban', 2, 'teste').g.godBans![a].until).toBe(g0.season + 1);
    const f = fineFederation(g0, 10, 'teste');
    expect(f.budgets[b]).toBeLessThan(g0.budgets[b]);
  });

  it('Copa do Mundo com 32 clubes e competição criada pelo Conselho', () => {
    setGodConfig({ rules: { cwcSize: 32, cwcEvery: 4 } });
    const worlds = Array.from({ length: 16 }, (_, i) => ({ id: `W${i}`, countryId: i < 8 ? 'BR' : 'EN', leagueId: 'x', country: `P${i}`, league: `Liga ${i}`, flag: '🏳️', season: 2031, years: 5, divisions: ['A'], clubs: [] as [string, string, number, number][],
      rep: { champs: [], scorers: [], best: [], clubs: [], top: [], expensive: [], coaches: [], legends: [], gone: [], titles: {}, stars: 0, national: 70,
        slots: [2029, 2030].map((season) => ({ season, ids: [[`c${i}a`, `Clube ${i}A`, 70 + (i % 7)], [`c${i}b`, `Clube ${i}B`, 68], [`c${i}c`, `Clube ${i}C`, 66], [`c${i}d`, `Clube ${i}D`, 64]] as [string, string, number][] })) } }));
    const u: Universe = { v: 1, created: 1, seed: 5, worlds, comps: [{ id: 'k', name: 'Supercopa', every: 1, size: 8, prize: 1e8, who: 'campeoes', since: 2029 }] };
    const out = playCwc(u);
    expect(out.cwc![0].clubs).toBe(32);
    expect(out.compRes!.k.length).toBe(2);
    expect(out.compRes!.k[0].clubs).toBe(8);
  });

  it('ano completo com investidores, economia e regras: o caixa de todos fecha com o relatório', async () => {
    setGodConfig({ rules: { agentPct: 8, bTeams: true }, econ: { BR: { tax: 10 } } });
    const g1 = acquireClub(g0, b, 'bilionario', { fortune: 20e9 });
    const g = await godYear(g1);
    expect(GOD_CFG.rules.agentPct).toBe(8);
    for (const id of [a, b, ...g0.divisions[1].clubIds].filter((x) => g1.budgets[x] >= 20_000_000 || g1.godLedger?.[x])) { // clubes com relatório detalhado
      const sum = (g.godLedger?.[id] ?? []).reduce((s, e) => s + e.v, 0) - (g1.godLedger?.[id] ?? []).reduce((s, e) => s + e.v, 0);
      expect(Math.abs(g.budgets[id] - g1.budgets[id] - sum)).toBeLessThan(10);
    }
    expect(g.godLedger![a].some((e) => e.k === 'imposto')).toBe(true);
    expect(g.godStats!.length).toBe(1);
  }, 60_000);
});
