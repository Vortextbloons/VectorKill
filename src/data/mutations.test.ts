import { describe, expect, it } from 'vitest';
import {
  ALL_UPGRADES,
  isUpgradeEligible,
  resolveWeaponStats,
  rollUpgradeChoices,
  UPGRADE_MAP,
} from './mutations';
import { getWeaponConfig } from './weapons';

describe('Weapon mutations & stat resolution', () => {
  const base = getWeaponConfig('kinetic_slash').stats;

  it('applies flat bonuses before multipliers deterministically', () => {
    // edge_weight adds +2 * stacks flat damage, then multiplies by (1 + 0.22 * stacks)
    const active = [{ id: 'edge_weight', stacks: 2 }];
    const stats = resolveWeaponStats(base, active);
    const expected = (base.damage + 4) * (1 + 0.44);
    expect(stats.damage).toBeCloseTo(expected, 5);
  });

  it('enforces safe clamps on cooldown and area', () => {
    const extreme = [
      { id: 'tempo', stacks: 50 },
      { id: 'wide_arc', stacks: 50 },
    ];
    const stats = resolveWeaponStats(base, extreme, 1, 1);
    expect(stats.cooldown).toBe(0.08);
    expect(stats.area).toBe(3.5);
  });

  it('filters out incompatible mutations (Orbiting Edge vs Splitting Wave)', () => {
    const orbit = UPGRADE_MAP.orbiting_edge!;
    const split = UPGRADE_MAP.splitting_wave!;

    expect(isUpgradeEligible(split, [{ id: 'orbiting_edge', stacks: 1 }], 'kinetic_slash', false)).toBe(false);
    expect(isUpgradeEligible(orbit, [{ id: 'splitting_wave', stacks: 1 }], 'kinetic_slash', false)).toBe(false);

    // Rolled choices never contain Splitting Wave once Orbiting Edge is active
    for (let i = 0; i < 20; i++) {
      const choices = rollUpgradeChoices([{ id: 'orbiting_edge', stacks: 1 }], 'kinetic_slash', 3, true);
      expect(choices.some((c) => c.id === 'splitting_wave')).toBe(false);
    }
  });

  it('respects maxStacks cap and offers only mutations for Elite Mutation Chests', () => {
    const tuner = UPGRADE_MAP.edge_weight!;
    expect(isUpgradeEligible(tuner, [{ id: 'edge_weight', stacks: 5 }], 'kinetic_slash', false)).toBe(false);

    const chestChoices = rollUpgradeChoices([], 'kinetic_slash', 3, true);
    expect(chestChoices.length).toBe(3);
    expect(chestChoices.every((c) => c.isMutation)).toBe(true);

    // Sanity check registry contents: 6 mutations + 4 stat tuners
    expect(ALL_UPGRADES.filter((u) => u.isMutation).length).toBe(6);
    expect(ALL_UPGRADES.filter((u) => !u.isMutation).length).toBe(4);
  });
});
