import { describe, expect, it } from 'vitest';
import {
  critTierDamageMultiplier,
  deriveCombatSummary,
  getCritTierColor,
  guaranteedCritTier,
  rollCritTier,
} from './weaponStats';
import { getWeaponConfig } from './weapons';

describe('crit tiers', () => {
  it('rolls fractional chance for the next tier and guarantees full hundreds', () => {
    expect(rollCritTier(0, true, 0)).toBe(0);
    expect(rollCritTier(0.5, true, 0.49)).toBe(1);
    expect(rollCritTier(0.5, true, 0.5)).toBe(0);
    expect(rollCritTier(1, true, 0.999)).toBe(1);
    expect(rollCritTier(1.5, true, 0.49)).toBe(2);
    expect(rollCritTier(1.5, true, 0.51)).toBe(1);
    expect(rollCritTier(2, true, 0.999)).toBe(2);
    expect(rollCritTier(2.99, true, 0.98)).toBe(3);
    expect(rollCritTier(3, true, 0.999)).toBe(3);
    // Uncapped: arbitrarily high chance keeps guaranteeing higher tiers.
    expect(rollCritTier(12.25, true, 0.1)).toBe(13);
    expect(rollCritTier(12.25, true, 0.9)).toBe(12);
    // Non-critting sources never tier.
    expect(rollCritTier(5, false, 0)).toBe(0);
  });

  it('multiplies damage by one extra crit bonus per tier', () => {
    expect(critTierDamageMultiplier(0, 2)).toBe(1);
    expect(critTierDamageMultiplier(1, 2)).toBe(2);
    expect(critTierDamageMultiplier(2, 2)).toBe(3);
    expect(critTierDamageMultiplier(3, 2)).toBe(4);
    expect(critTierDamageMultiplier(10, 2)).toBe(11);
    expect(critTierDamageMultiplier(2, 5)).toBe(9);
    expect(critTierDamageMultiplier(4, 1)).toBe(1);
  });

  it('derives guaranteed tiers and cycles tier colors for infinite tiers', () => {
    expect(guaranteedCritTier(0.99)).toBe(0);
    expect(guaranteedCritTier(1)).toBe(1);
    expect(guaranteedCritTier(2.5)).toBe(2);
    expect(guaranteedCritTier(100)).toBe(100);

    const firstCycle = [1, 2, 3, 4, 5, 6].map(getCritTierColor);
    expect(new Set(firstCycle).size).toBe(6);
    expect(getCritTierColor(7)).toBe(firstCycle[0]);
    expect(getCritTierColor(0)).toBe(firstCycle[0]);
  });

  it('keeps expected damage linear in total crit chance at any tier height', () => {
    const base = getWeaponConfig('kinetic_slash').stats;
    const at = (critChance: number) =>
      deriveCombatSummary({ ...base, critChance, critMultiplier: 2 });
    // Expected tier equals total chance, so average crit multiplier is 1 + chance.
    expect(at(0).avgCritMult).toBeCloseTo(1, 5);
    expect(at(1).avgCritMult).toBeCloseTo(2, 5);
    expect(at(2.5).avgCritMult).toBeCloseTo(3.5, 5);
    expect(at(10).avgCritMult).toBeCloseTo(11, 5);
  });
});
