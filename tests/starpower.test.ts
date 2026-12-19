import { describe, expect, it } from 'vitest';
import { isStarInPrime, minClubReputation, starAccepts } from '../src/engine/starpower';
import { contractFactor, playerValue } from '../src/engine/transfers';

const clubs = { grande: { reputation: 5 }, medio: { reputation: 3 }, pequeno: { reputation: 1.5 } } as never;
const divisions = [{ clubIds: ['grande', 'medio'] }, { clubIds: ['pequeno'] }] as never;
const g = { clubs, divisions } as never;
describe('estrelas e prestígio', () => {
  it('só é estrela na fase boa (80+ e 23 a 32 anos)', () => {
    expect(isStarInPrime({ strength: 86, age: 27 })).toBe(true);
    expect(isStarInPrime({ strength: 86, age: 34 })).toBe(false);
    expect(isStarInPrime({ strength: 86, age: 20 })).toBe(false);
    expect(isStarInPrime({ strength: 70, age: 27 })).toBe(false);
    expect(minClubReputation({ strength: 92, age: 27 })).toBeGreaterThan(minClubReputation({ strength: 82, age: 27 }));
  });
  it('estrela só aceita clube à altura; dinheiro sozinho não compra', () => {
    const star = { strength: 90, age: 27 };
    expect(starAccepts(g, star, 'grande', 1).ok).toBe(true);
    expect(starAccepts(g, star, 'medio', 1).ok).toBe(false);
    expect(starAccepts(g, star, 'pequeno', 3).ok).toBe(false);
    expect(starAccepts(g, { strength: 70, age: 27 }, 'pequeno', 1).ok).toBe(true);
  });
  it('craque custa muito mais e contrato curto barateia', () => {
    expect(playerValue({ strength: 90, age: 27 } as never)).toBeGreaterThan(playerValue({ strength: 80, age: 27 } as never) * 5);
    const p = (until: number) => ({ contract: { wage: 1, until } }) as never;
    expect(contractFactor({ season: 2026 }, p(2026))).toBeLessThan(contractFactor({ season: 2026 }, p(2027)));
    expect(contractFactor({ season: 2026 }, p(2029))).toBe(1);
  });
});
