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

  it('never drops Common chests from elites and guarantees at least 1 matching rarity card', () => {
    for (let i = 0; i < 40; i++) {
      expect(rollChestRarity('elite', 0)).not.toBe('common');
    }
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
    expect(rift.description).toContain('every 6 seconds');
    expect(rift.description).toContain('down to 3.5s');
    expect(rift.description).toContain('stalls enemy projectiles');
  });

  it('uncaps all items so they stay eligible at any stack count', () => {
    for (const def of ITEMS) {
      expect(def.infinite).toBe(true);
      expect(isItemEligible(def, [{ id: def.id, stacks: 999 }])).toBe(true);
      expect(isItemEligible(def, [{ id: def.id, stacks: 10000 }])).toBe(true);
    }
    const def = ITEM_MAP.phoenix_ember!;
    expect(isItemEligible(def, [])).toBe(true);
  });
});
