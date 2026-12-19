import { describe, expect, it } from 'vitest';
import { presidentPlan, type PlanInput } from '../src/engine/president';
import { clubProfile } from '../src/engine/aiprofile';
import { makeCareer } from './helpers';

const base: PlanInput = { tier: 'medio', financial: 'saudavel', moment: 'estavel', ambition: 0.4, squadQuality: 0.5, avgAge: 26, trajectory: 0, wageLoad: 0.6 };
describe('presidente IA', () => {
  it('escolhe a estratégia certa para cada situação', () => {
    expect(presidentPlan({ ...base, financial: 'crise' }).strategy).toBe('austeridade');
    expect(presidentPlan({ ...base, wageLoad: 1.3 }).strategy).toBe('austeridade');
    expect(presidentPlan({ ...base, tier: 'gigante', avgAge: 30 }).strategy).toBe('renovacao');
    expect(presidentPlan({ ...base, tier: 'gigante' }).strategy).toBe('hegemonia');
    expect(presidentPlan({ ...base, tier: 'pequeno', ambition: 0.7 }).strategy).toBe('ascensao');
    expect(presidentPlan({ ...base, financial: 'rico', ambition: 0.6 }).strategy).toBe('investida');
    expect(presidentPlan(base).strategy).toBe('equilibrio');
  });
  it('pequeno ambicioso gasta mais que o equilibrado; clube em crise gasta bem menos', () => {
    expect(presidentPlan({ ...base, tier: 'pequeno', ambition: 0.7 }).tweaks.spendMul).toBeGreaterThan(1);
    expect(presidentPlan({ ...base, financial: 'crise' }).tweaks.spendMul).toBeLessThan(0.7);
  });
  it('todo clube da IA tem plano e o perfil continua dentro dos limites', () => {
    const g = makeCareer('palmeiras', 3);
    const seen = new Set<string>();
    for (const id of Object.keys(g.teams)) {
      const p = clubProfile(g, id);
      expect(p.plan).toBeDefined(); seen.add(p.plan!.strategy);
      expect(p.spendShare).toBeLessThanOrEqual(0.65); expect(p.minUpgrade).toBeGreaterThanOrEqual(1);
      expect(p.prefersYouth).toBeLessThanOrEqual(1); expect(p.sellPressure).toBeGreaterThanOrEqual(0);
      expect(p.traits.some((t) => t.startsWith('plano: '))).toBe(true);
    }
    expect(seen.size).toBeGreaterThan(1);
  });
});
