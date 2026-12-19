import { describe, expect, it } from 'vitest';
import {
  isMutationEligible,
  MUTATION_MAP,
  MUTATIONS,
  resolveWeaponStats,
  rollMutationChoices,
} from './mutations';
import { getWeaponConfig } from './weapons';

describe('Weapon mutations & decoupled stat resolution', () => {
  const slashBase = getWeaponConfig('kinetic_slash').stats;
  const bowBase = getWeaponConfig('spirit_bow').stats;

  it('applies flat bonuses before multipliers deterministically across items & skills', () => {
    const activeItems = [{ id: 'weighted_whetstone', stacks: 2 }];
    const stats = resolveWeaponStats(slashBase, [], activeItems, {});
    // weighted_whetstone adds +2 * stacks flat damage, then multiplies by (1 + 0.18 * stacks)
    const expected = (slashBase.damage + 4) * (1 + 0.36);
    expect(stats.damage).toBeCloseTo(expected, 5);
  });

  it('enforces safe clamps on cooldown and area', () => {
    const extremeItems = [
      { id: 'quicksilver_charm', stacks: 50 },
      { id: 'broadened_seal', stacks: 50 },
    ];
    const stats = resolveWeaponStats(slashBase, [], extremeItems, {}, 1, 1, 0.2);
    expect(stats.cooldown).toBe(0.08);
    expect(stats.area).toBe(3.5);
  });

  it('filters incompatible mutations for both Kensei and Yumi', () => {
    expect(
      isMutationEligible(MUTATION_MAP.splitting_wave!, [{ id: 'orbiting_edge', stacks: 1 }], 'kinetic_slash'),
    ).toBe(false);
    expect(
      isMutationEligible(MUTATION_MAP.orbiting_edge!, [{ id: 'splitting_wave', stacks: 1 }], 'kinetic_slash'),
    ).toBe(false);
    expect(
      isMutationEligible(MUTATION_MAP.piercing_gale!, [{ id: 'ricochet_fletching', stacks: 1 }], 'spirit_bow'),
    ).toBe(false);
    expect(
      isMutationEligible(MUTATION_MAP.ricochet_fletching!, [{ id: 'piercing_gale', stacks: 1 }], 'spirit_bow'),
    ).toBe(false);

    for (let i = 0; i < 15; i++) {
      const bowChoices = rollMutationChoices([{ id: 'ricochet_fletching', stacks: 1 }], 'spirit_bow', 3);
      expect(bowChoices.some((c) => c.id === 'piercing_gale')).toBe(false);
      expect(bowChoices.some((c) => c.id === 'orbiting_edge')).toBe(false);
    }
  });

  it('applies rebalanced bow tradeoffs and expanded multi-slot mutation pools cleanly', () => {
    const bowStats = resolveWeaponStats(
      bowBase,
      [{ id: 'piercing_gale', stacks: 1 }],
      [],
      { y_wpn_1: 1, y_wpn_3: 1 },
    );
    expect(bowStats.projectileCount).toBe(bowBase.projectileCount + 1);
    expect(bowStats.pierce).toBe(bowBase.pierce + 2);
    // Piercing Gale carries a heavier cooldown tradeoff
    expect(bowStats.cooldown).toBeGreaterThan(bowBase.cooldown);

    expect(MUTATIONS.filter((m) => m.weaponId === 'kinetic_slash').length).toBe(7);
    expect(MUTATIONS.filter((m) => m.weaponId === 'spirit_bow').length).toBe(7);
    expect(MUTATIONS.filter((m) => m.category === 'passive').length).toBe(4);
    expect(MUTATIONS.filter((m) => m.category === 'ability').length).toBe(6);
    expect(MUTATIONS.filter((m) => !m.weaponId && !m.characterId).length).toBe(4);
  });

  it('reflects Kensei range/lifespan nerfs and Yumi slower single-target baseline', () => {
    expect(slashBase.range).toBeLessThanOrEqual(290);
    expect(slashBase.duration).toBeLessThanOrEqual(0.32);
    expect(bowBase.cooldown).toBeGreaterThanOrEqual(0.85);
    expect(bowBase.pierce).toBe(1);
  });
});
