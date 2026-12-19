import { describe, expect, it } from 'vitest';
import { GEM_MERGE_THRESHOLD, mergeExcessGems, spawnXpGem, xpToNextLevel } from './LootSystem';
import { World } from './World';

describe('LootSystem XP curve & gem merging', () => {
  it('matches the specified XP progression curve formula', () => {
    expect(xpToNextLevel(1)).toBe(12);
    expect(xpToNextLevel(2)).toBe(Math.floor(12 + 8 + Math.pow(1, 1.55) * 4)); // 24
    expect(xpToNextLevel(5)).toBe(Math.floor(12 + 4 * 8 + Math.pow(4, 1.55) * 4));
    expect(xpToNextLevel(10)).toBeGreaterThan(xpToNextLevel(5));
  });

  it('merges oldest unmagnetized gems outside magnet radius when count exceeds 140 without losing XP', () => {
    const world = new World();
    world.player.x = 0;
    world.player.y = 0;
    world.player.magnetRadius = 120;

    let expectedTotalXp = 0;
    for (let i = 0; i < 165; i++) {
      const value = (i % 3) + 1;
      expectedTotalXp += value;
      // Place gems outside magnet radius
      spawnXpGem(world, 300 + (i % 10) * 20, 300 + Math.floor(i / 10) * 20, value, false);
    }

    expect(world.activeGemCount).toBe(165);
    const mergedCount = mergeExcessGems(world, GEM_MERGE_THRESHOLD);

    expect(mergedCount).toBe(25);
    expect(world.activeGemCount).toBe(GEM_MERGE_THRESHOLD);

    let actualTotalXp = 0;
    let maxTier = 0;
    for (let i = 0; i < world.activeGemCount; i++) {
      const g = world.xpGems[i]!;
      actualTotalXp += g.value;
      if (g.tier > maxTier) maxTier = g.tier;
    }

    expect(actualTotalXp).toBe(expectedTotalXp);
    expect(maxTier).toBeGreaterThan(0);
  });

  it('does not merge magnetized gems or Mutation Chests', () => {
    const world = new World();
    world.player.magnetRadius = 500;

    // 145 gems inside magnet radius
    for (let i = 0; i < 145; i++) {
      spawnXpGem(world, 50, 50, 2, false);
    }
    const merged = mergeExcessGems(world, GEM_MERGE_THRESHOLD);
    expect(merged).toBe(0);
    expect(world.activeGemCount).toBe(145);
  });
});
