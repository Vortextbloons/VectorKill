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
