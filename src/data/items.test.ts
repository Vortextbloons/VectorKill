import { describe, expect, it } from 'vitest';
import {
  getKillThresholdForChestIndex,
  isItemEligible,
  ITEM_MAP,
  ITEMS,
  rollChestRarity,
  rollItemChoices,
} from './items';

describe('Item rarity system & chest thresholds', () => {
  it('contains Common, Rare, and Legendary items across all 3 tiers', () => {
    expect(ITEMS.some((i) => i.rarity === 'common')).toBe(true);
    expect(ITEMS.some((i) => i.rarity === 'rare')).toBe(true);
    expect(ITEMS.some((i) => i.rarity === 'legendary')).toBe(true);
  });

  it('escalates kill thresholds cleanly (20, 50, 90, 140...)', () => {
    expect(getKillThresholdForChestIndex(0)).toBe(20);
    expect(getKillThresholdForChestIndex(1)).toBe(50);
    expect(getKillThresholdForChestIndex(2)).toBe(90);
    expect(getKillThresholdForChestIndex(3)).toBe(140);
  });

  it('rolls chest rarities with common as the heavy favorite and guarantees at least 1 matching rarity card', () => {
    // Minute 0: regular 4/22/74, shrine 9/39/52, elite 12/56/32 (legendary/rare/common %).
    expect(rollChestRarity('kill_threshold', 0, () => 0.03)).toBe('legendary');
    expect(rollChestRarity('kill_threshold', 0, () => 0.2)).toBe('rare');
    expect(rollChestRarity('kill_threshold', 0, () => 0.5)).toBe('common');
    expect(rollChestRarity('shrine', 0, () => 0.05)).toBe('legendary');
    expect(rollChestRarity('shrine', 0, () => 0.3)).toBe('rare');
    expect(rollChestRarity('shrine', 0, () => 0.9)).toBe('common');
    expect(rollChestRarity('elite', 0, () => 0.05)).toBe('legendary');
    expect(rollChestRarity('elite', 0, () => 0.5)).toBe('rare');
    expect(rollChestRarity('elite', 0, () => 0.99)).toBe('common');
    // Time boost caps at +0.22 (minute ~7.3+): regular 12.8/19.8/67.4, elite 23/51.6/25.4.
    expect(rollChestRarity('kill_threshold', 10, () => 0.12)).toBe('legendary');
    expect(rollChestRarity('kill_threshold', 10, () => 0.3)).toBe('rare');
    expect(rollChestRarity('kill_threshold', 10, () => 0.9)).toBe('common');
    expect(rollChestRarity('elite', 10, () => 0.22)).toBe('legendary');
    expect(rollChestRarity('elite', 10, () => 0.74)).toBe('rare');
    expect(rollChestRarity('elite', 10, () => 0.75)).toBe('common');
    const legChoices = rollItemChoices([], 'legendary', 3);
    expect(legChoices.length).toBe(3);
    expect(legChoices.some((c) => c.rarity === 'legendary')).toBe(true);
    expect(legChoices.every((c) => c.kind === 'item')).toBe(true);
  });

  it('keeps Hunter\'s Compass a Common 15%/rank stat stick and Rift Pendulum a Rare 6s-to-3.5s stall pull', () => {
    const compass = ITEM_MAP.hunters_compass!;
    expect(compass.rarity).toBe('common');
    expect(compass.description).toContain('15%');
    expect(compass.getTargetDamageMult!({ slowTimer: 0, bleedTimer: 1, burnTimer: 0 } as never, 2)).toBeCloseTo(1.3);
    expect(compass.getTargetDamageMult!({ slowTimer: 0, bleedTimer: 0, burnTimer: 0 } as never, 2)).toBe(1);

    const rift = ITEM_MAP.rift_pendulum!;
    expect(rift.rarity).toBe('rare');
    expect(rift.description).toContain('6 seconds');
    expect(rift.description).toContain('3.5');
    expect(rift.description).toMatch(/stall|slowed/);
  });

  it('keeps scaling items eligible and retires upgrades once their effect stops growing', () => {
    const caps: Record<string, number> = {
      cloud_step_sandals: 7, red_ink_ledger: 5, wayfarers_lantern: 6, origami_crane: 8, zero_g_biwa: 5,
    };
    for (const def of ITEMS) {
      const cap = caps[def.id];
      if (cap) {
        expect(isItemEligible(def, [{ id: def.id, stacks: cap - 1 }])).toBe(true);
        expect(isItemEligible(def, [{ id: def.id, stacks: cap }])).toBe(false);
        continue;
      }
      expect(def.infinite).toBe(true);
      expect(isItemEligible(def, [{ id: def.id, stacks: 999 }])).toBe(true);
      expect(isItemEligible(def, [{ id: def.id, stacks: 10000 }])).toBe(true);
    }
    const def = ITEM_MAP.phoenix_ember!;
    expect(isItemEligible(def, [])).toBe(true);
  });
});
