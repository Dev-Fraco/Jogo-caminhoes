import { describe, expect, it } from 'vitest';
import { addLedger, clubPower, godYear, newGodWorld, stadiumOfClub } from '../src/engine/god';
import { revenueOf, tvMoney } from '../src/engine/godecon';
import { forceElection, presidentsTick, presSignCap, presTweaks, replacePresident, setPresident, type President } from '../src/engine/godpres';
import { loadWorld, saveWorld } from '../src/engine/godstore';
import { coachOf } from '../src/engine/aicoaches';
import type { GameState } from '../src/engine/types';

const ctx = (after: GameState) => ({ revenue: (id: string) => revenueOf(after, id), tv: (id: string) => tvMoney(after, id), stadium: (id: string) => stadiumOfClub(after, id), power: (id: string) => clubPower(after, id), coachName: (id: string) => coachOf(after, id)?.name ?? '', ledger: (x: GameState, id: string, items: { k: never; v: number; t: string }[]) => addLedger(x, id, items, x.season - 1) });
/** Uma virada de temporada só dos presidentes (rápida), para testes de longo prazo. */
const tick = (g: GameState) => { const after = { ...g, season: g.season + 1 }; return presidentsTick(g, after, undefined, ctx(after)); };
const withTraits = (g: GameState, id: string, t: Partial<President['traits']>, a?: Partial<President['attrs']>) => setPresident(g, id, (p) => ({ ...p, traits: { ...p.traits, ...t }, attrs: { ...p.attrs, ...(a ?? {}) } }));
/** Sem eleição nem queda no meio do teste. */
const stable = (g: GameState, id: string) => setPresident({ ...g, godGov: { ...g.godGov, [id]: { ...g.godGov![id], gov: 'proprietario', nextElection: 0 } } }, id, (p) => ({ ...p, age: 50, approval: { torcida: 80, conselho: 80, saude: 80, efic: 80, promessas: 80, estab: 80, desemp: 80 } }));
const base = { amb: 50, eco: 50, form: 30, cons: 50, vis: 30, imp: 30, estr: 50, aut: 40, dem: 40, mod: 30, pop: 40, comp: 50 };

describe('Modo Deus — IA dos presidentes', () => {
  const g0 = newGodWorld('BR', 'brasileirao', 41);
  const [a, b] = g0.divisions[0].clubIds;

  it('todo clube da pirâmide tem presidente, governança e perfis diferentes', () => {
    const ids = g0.divisions.filter((d) => d.format !== 'outside').flatMap((d) => d.clubIds);
    expect(ids.every((id) => g0.godPres?.[id] && g0.godGov?.[id])).toBe(true);
    const profiles = new Set(ids.map((id) => JSON.stringify(g0.godPres![id].traits)));
    expect(profiles.size).toBeGreaterThan(ids.length * 0.9);
    expect(new Set(ids.map((id) => g0.godGov![id].gov)).size).toBeGreaterThan(1);
  });

  it('presidentes diferentes tomam decisões diferentes: o econômico gasta menos que o ambicioso', () => {
    let g = stable(withTraits(g0, a, { ...base, amb: 95, imp: 80, eco: 10, cons: 10 }), a);
    g = stable(withTraits(g, b, { ...base, amb: 10, imp: 10, eco: 95, cons: 90 }), b);
    g = { ...g, budgets: { ...g.budgets, [a]: 100_000_000, [b]: 100_000_000 }, godDebt: {} };
    const t = tick(g);
    expect(t.godPres![a].policy.spend).toBeGreaterThan(t.godPres![b].policy.spend + 0.4);
    // consequência real: o perfil de mercado da IA lê a política
    expect(presTweaks(t, a)!.spendMul).toBeGreaterThan(presTweaks(t, b)!.spendMul);
    expect(t.godPres![b].policy.debtPay).toBeGreaterThan(t.godPres![a].policy.debtPay);
  });

  it('presidente formador investe na base com dinheiro de verdade', () => {
    let g = stable(withTraits(g0, a, { ...base, form: 95, estr: 80 }, { fin: 60 }), a);
    g = { ...g, budgets: { ...g.budgets, [a]: 400_000_000 } };
    const ac0 = g.aiAcademy?.[a]?.[0] ?? 0;
    const cash0 = g.budgets[a];
    const t = tick(g);
    expect(t.godPres![a].policy.youth).toBeGreaterThan(0.5);
    if (ac0 < 20) expect(t.aiAcademy![a][0]).toBe(ac0 + 1);
    const led = (t.godLedger?.[a] ?? []).filter((e) => e.s === g.season);
    expect(led.some((e) => e.k === 'base')).toBe(true);
    expect(t.godDecisions!.some((d) => d[1] === a && d[3] === 'Base')).toBe(true);
    // o caixa muda exatamente o que foi lançado no relatório
    expect(Math.abs(t.budgets[a] - cash0 - led.reduce((s, e) => s + e.v, 0))).toBeLessThan(5);
  });

  it('inteligência financeira alta não arrisca o clube numa contratação só', () => {
    const g = withTraits(withTraits(g0, a, { ...base, imp: 10, amb: 30 }, { fin: 95 }), b, { ...base, imp: 95, amb: 95 }, { fin: 10 });
    expect(presSignCap(g, a)).toBeLessThan(0.2);
    expect(presSignCap(g, b)).toBeGreaterThan(presSignCap(g, a) * 2);
  });

  it('aprende devagar com os erros (com teto: presidente ruim não vira gênio)', () => {
    let g = setPresident(g0, a, (p) => ({ ...p, attrs: { ...p.attrs, merc: 20, neg: 20 }, mem: { ...p.mem, badBuys: 5 } }));
    g = { ...g, godGov: { ...g.godGov, [a]: { ...g.godGov![a], gov: 'proprietario', nextElection: 0 } } };
    for (let i = 0; i < 40; i++) { g = tick(g); g = setPresident(g, a, (p) => ({ ...p, approval: { ...p.approval, torcida: 80, conselho: 80 }, age: 50 })); }
    const p = g.godPres![a];
    expect(p.learned).toBeLessThanOrEqual(12);
    expect(p.attrs.merc + p.attrs.neg).toBeGreaterThan(40);
    expect(p.attrs.merc + p.attrs.neg).toBeLessThanOrEqual(40 + 24);
  });

  it('diretores fracos são trocados (presidente autoritário troca mais)', () => {
    let g = stable(withTraits(g0, a, { ...base, aut: 95, dem: 5 }), a);
    g = setPresident(g, a, (p) => ({ ...p, depts: Object.fromEntries(Object.entries(p.depts).map(([k, d]) => [k, { ...d, comp: 15, since: g0.season - 5 }])) as President['depts'] }));
    for (let i = 0; i < 3; i++) g = tick(g);
    expect(g.godDecisions!.filter((d) => d[1] === a && d[3] === 'Diretoria').length).toBeGreaterThan(0);
    expect(Object.values(g.godPres![a].depts).some((d) => d.comp > 15)).toBe(true);
  });

  it('eleições seguem a governança: associação elege, SAF não tem eleição; aprovação baixa derruba', () => {
    let g = { ...g0, godGov: { ...g0.godGov, [a]: { ...g0.godGov![a], gov: 'associativo' as const }, [b]: { ...g0.godGov![b], gov: 'saf' as const, nextElection: 0 } } };
    g = forceElection(g, a);
    const name = g.godPres![a].name;
    g = setPresident(g, a, (p) => ({ ...p, approval: { torcida: 5, conselho: 5, saude: 5, efic: 5, promessas: 5, estab: 5, desemp: 5 } }));
    const t = tick(g);
    expect(t.godDecisions!.some((d) => d[1] === a && (d[3] === 'Eleição' || d[3] === 'Sucessão'))).toBe(true);
    expect(t.godGov![a].nextElection).toBeGreaterThan(g.season);
    expect(t.godGov![b].nextElection).toBe(0);
    if (t.godPres![a].name !== name) expect(t.godGov![a].past.some((x) => x[0] === name)).toBe(true);
  });

  it('o Modo Deus troca o presidente; o novo herda a memória do clube; tudo sobrevive a salvar e carregar', async () => {
    let g = { ...g0, godGov: { ...g0.godGov, [a]: { ...g0.godGov![a], memory: { crises: 3, badEras: 1, titles: 0 } } } };
    const old = g.godPres![a].name;
    g = replacePresident(g, a, 'nomeado pelo Modo Deus', { form: 90 }, 70, 'Fulano de Teste');
    expect(g.godPres![a].name).toBe('Fulano de Teste');
    expect(g.godPres![a].traits.form).toBe(90);
    expect(g.godPres![a].traits.cons).toBeGreaterThanOrEqual(10); // clube com crises escolhe gente mais cautelosa
    expect(g.godGov![a].past.at(-1)![0]).toBe(old);
    await saveWorld('teste:pres', g);
    const back = (await loadWorld('teste:pres'))!;
    expect(back.godPres![a]).toEqual(g.godPres![a]);
    expect(back.godGov![a]).toEqual(g.godGov![a]);
  });

  it('100 anos de presidentes: sem erros, sucessões acontecem, memória e decisões ficam compactas', () => {
    let g = g0;
    for (let i = 0; i < 100; i++) g = tick(g);
    const ids = g.divisions[0].clubIds;
    expect(ids.every((id) => g.godPres![id].age < 80)).toBe(true);
    expect(ids.some((id) => g.godGov![id].past.length > 0)).toBe(true);
    expect(g.godDecisions!.length).toBeLessThanOrEqual(900);
    expect(ids.every((id) => g.godPres![id].mem.ev.length <= 14 && g.godPres![id].goals.length <= 6)).toBe(true);
    expect(ids.every((id) => Object.values(g.godPres![id].attrs).every((v) => v >= 0 && v <= 100))).toBe(true);
    expect(Number.isFinite(Object.values(g.budgets).reduce((s, v) => s + v, 0))).toBe(true);
  });

  it('um ano completo: as decisões mexem no caixa e o relatório fecha com o caixa (sem dinheiro duplicado)', async () => {
    const g = await godYear(g0);
    for (const id of g0.divisions[0].clubIds.slice(0, 6)) {
      const sum = (g.godLedger?.[id] ?? []).reduce((s, e) => s + e.v, 0);
      expect(Math.abs(g.budgets[id] - g0.budgets[id] - sum)).toBeLessThan(10);
    }
    expect(g.godDecisions!.length).toBeGreaterThan(0);
  }, 60_000);
});
