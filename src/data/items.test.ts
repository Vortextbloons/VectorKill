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
    // Minute 0: regular 5/20/75, shrine 5/35/60, elite 10/50/40 (legendary/rare/common %).
    expect(rollChestRarity('kill_threshold', 0, () => 0.03)).toBe('legendary');
    expect(rollChestRarity('kill_threshold', 0, () => 0.2)).toBe('rare');
    expect(rollChestRarity('kill_threshold', 0, () => 0.24)).toBe('rare');
    expect(rollChestRarity('kill_threshold', 0, () => 0.3)).toBe('common');
    expect(rollChestRarity('kill_threshold', 0, () => 0.5)).toBe('common');
    expect(rollChestRarity('shrine', 0, () => 0.04)).toBe('legendary');
    expect(rollChestRarity('shrine', 0, () => 0.08)).toBe('rare');
    expect(rollChestRarity('shrine', 0, () => 0.3)).toBe('rare');
    expect(rollChestRarity('shrine', 0, () => 0.9)).toBe('common');
    expect(rollChestRarity('elite', 0, () => 0.05)).toBe('legendary');
    expect(rollChestRarity('elite', 0, () => 0.5)).toBe('rare');
    expect(rollChestRarity('elite', 0, () => 0.65)).toBe('common');
    expect(rollChestRarity('elite', 0, () => 0.99)).toBe('common');
    // Legendary boost caps at +10pp (minute 10+): regular 15/20/65, elite 20/50/30.
    expect(rollChestRarity('kill_threshold', 10, () => 0.12)).toBe('legendary');
    expect(rollChestRarity('kill_threshold', 10, () => 0.25)).toBe('rare');
    expect(rollChestRarity('kill_threshold', 10, () => 0.4)).toBe('common');
    expect(rollChestRarity('kill_threshold', 10, () => 0.9)).toBe('common');
    expect(rollChestRarity('elite', 10, () => 0.19)).toBe('legendary');
    expect(rollChestRarity('elite', 10, () => 0.22)).toBe('rare');
    expect(rollChestRarity('elite', 10, () => 0.6)).toBe('rare');
    expect(rollChestRarity('elite', 10, () => 0.74)).toBe('common');
    expect(rollChestRarity('elite', 10, () => 0.75)).toBe('common');
    const legChoices = rollItemChoices([], 'legendary', 3);
    expect(legChoices.length).toBe(3);
    expect(legChoices.some((c) => c.rarity === 'legendary')).toBe(true);
    expect(legChoices.every((c) => c.kind === 'item')).toBe(true);
  });

  it('offers common items more often in rare/legendary chests while keeping their guaranteed matching card', () => {
    // Seeded so the counts are deterministic; bounds sit between the old and new weights.
    const mulberry32 = (seed: number) => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const rng = mulberry32(123456789);
    const trials = 500;
    let legendaryCommons = 0;
    let rareCommons = 0;
    for (let i = 0; i < trials; i++) {
      const leg = rollItemChoices([], 'legendary', 3, rng);
      expect(leg.some((c) => c.rarity === 'legendary')).toBe(true);
      legendaryCommons += leg.filter((c) => c.rarity === 'common').length;
      const rare = rollItemChoices([], 'rare', 3, rng);
      expect(rare.some((c) => c.rarity === 'rare')).toBe(true);
      rareCommons += rare.filter((c) => c.rarity === 'common').length;
    }
    // First card is guaranteed, so commons only come from slots 2-3 (1000 slots per chest tier).
    // New weights expect ~175 (legendary) / ~310 (rare); the previous weights gave ~80 / ~215.
    expect(legendaryCommons).toBeGreaterThan(140);
    expect(rareCommons).toBeGreaterThan(270);
  });

  it("keeps Hunter's Compass a Common 15%/rank stat stick and Rift Pendulum a Rare 6s-to-3.5s stall pull", () => {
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
      gamblers_dice: 6,
      resonance_chime: 4,
      smugglers_coin: 6,
      alchemists_crucible: 3,
      cloud_step_sandals: 7,
      red_ink_ledger: 5,
      wayfarers_lantern: 6,
      origami_crane: 8,
      zero_g_biwa: 5,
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
