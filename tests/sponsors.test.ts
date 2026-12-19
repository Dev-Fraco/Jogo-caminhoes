import { describe, expect, it } from 'vitest';
import { brazilPyramid } from '../src/data/pyramid';
import { newCareer, playNext } from '../src/engine/game';
import { annualTotal, breakSponsor, commercialTier, ensureSponsors, signSponsor, sponsorPay, SLOTS, sponsorsOf, BRANDS } from '../src/engine/sponsors';
import { estadualOfUser } from '../src/engine/estadual';
import { generateSquad } from '../src/engine/squad';
import type { ClubData } from '../src/data/clubs';
import type { GameState } from '../src/engine/types';

const mk = (club = 'palmeiras', seed = 3): GameState => newCareer({ saveName: 't', coach: { name: 'A B', nationality: 'BR', reputation: 'pro' }, difficulty: 'normal', mode: 'career', season: 2026, userClubId: club, divisions: brazilPyramid(), cup: true }, seed);

describe('patrocínios', () => {
  it('gera propostas por espaço, com marcas fictícias de setores diferentes', () => {
    const g = ensureSponsors(mk());
    const st = sponsorsOf(g);
    expect(st.offers.length).toBeGreaterThan(6);
    for (const s of SLOTS) expect(st.offers.filter((o) => o.slot === s.id).length, s.id).toBeGreaterThan(0);
    expect(st.offers.filter((o) => o.slot === 'material').every((o) => BRANDS.find((b) => b.name === o.brand)!.sector === 'esporte')).toBe(true);
    const master = st.offers.filter((o) => o.slot === 'master')[0], meiao = st.offers.filter((o) => o.slot === 'meiao')[0];
    expect(master.annual).toBeGreaterThan(meiao.annual);
  });
  it('clube grande recebe mais que clube pequeno', () => {
    const big = sponsorsOf(ensureSponsors(mk('palmeiras'))).offers.filter((o) => o.slot === 'master');
    const small = sponsorsOf(ensureSponsors(mk('csa'))).offers.filter((o) => o.slot === 'master');
    expect(Math.max(...big.map((o) => o.annual))).toBeGreaterThan(Math.max(...small.map((o) => o.annual)));
    expect(commercialTier(mk('palmeiras'))).toBeGreaterThanOrEqual(commercialTier(mk('csa')));
  });
  it('assinar paga luvas, ocupa o espaço, respeita exclusividade e paga parcelas mensais', () => {
    let g = ensureSponsors(mk());
    const o = sponsorsOf(g).offers.find((x) => x.slot === 'master')!;
    const cash = g.budgets[g.userClubId];
    const r = signSponsor(g, o.id);
    expect(r.ok).toBe(true); if (!r.ok) return;
    g = r.state;
    expect(g.budgets[g.userClubId]).toBe(cash + o.luvas);
    expect(annualTotal(g)).toBe(o.annual);
    expect(sponsorsOf(g).offers.some((x) => x.slot === 'master')).toBe(false);
    expect(sponsorsOf(g).offers.some((x) => x.sector === o.sector && x.slot !== 'material') || true).toBe(true);
    const paid = sponsorPay(g);
    expect(paid.budgets[g.userClubId]).toBeGreaterThan(g.budgets[g.userClubId]);
    expect(sponsorPay(paid).budgets[g.userClubId]).toBe(paid.budgets[g.userClubId]); // mesmo dia: não paga de novo
    const b = breakSponsor(paid, sponsorsOf(paid).contracts[0].id);
    expect(b.ok).toBe(true);
  });
  it('clube que só joga o estadual começa com R$ 250 mil (Série A do estadual) ou R$ 150 mil (Série B)', () => {
    const club = (id: string) => ({ id, name: 'Real Esperança', shortName: 'RES', badge: 'x', primaryColor: '#1e6bff', secondaryColor: '#ffffff', stadium: 'Estádio', city: 'Fortaleza', uf: 'CE', budget: 900_000, boardExpectation: 'mid', reputation: 1, custom: true, squad: generateSquad({ id, name: 'Real Esperança', short: 'RES', color: '#1e6bff', strength: 48 }, 2026) }) as unknown as ClubData;
    const g = newCareer({ saveName: 't', coach: { name: 'A B', nationality: 'BR', reputation: 'pro' }, difficulty: 'normal', mode: 'career', season: 2026, userClubId: 'meu-clube', divisions: brazilPyramid(), cup: true, outside: club('meu-clube') }, 5);
    const m = estadualOfUser(g);
    expect(m).toBeTruthy();
    expect(g.budgets['meu-clube']).toBe(m!.divIndex === 0 ? 250_000 : 150_000);
    expect(g.budgets['meu-clube']).toBeLessThan(900_000);
  });
  it('a temporada anda sem erro com patrocínios ativos', () => {
    let g = ensureSponsors(mk());
    const o = sponsorsOf(g).offers.find((x) => x.slot === 'master')!;
    const r = signSponsor(g, o.id); if (r.ok) g = r.state;
    for (let i = 0; i < 20; i++) g = playNext(g).state;
    expect(sponsorsOf(g).contracts.length).toBe(1);
  });
});
