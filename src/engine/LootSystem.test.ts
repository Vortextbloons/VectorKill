import { describe, expect, it } from 'vitest';
import {
  checkKillThresholdChest,
  GEM_MERGE_THRESHOLD,
  mergeExcessGems,
  spawnXpGem,
  xpToNextLevel,
} from './LootSystem';
import { World } from './World';

describe('LootSystem XP curve, gem merging & kill-threshold chests', () => {
  it('matches the steeper Mutation XP progression curve', () => {
    expect(xpToNextLevel(1)).toBe(18);
    expect(xpToNextLevel(2)).toBe(Math.floor(18 + 12 + Math.pow(1, 1.62) * 6));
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
      spawnXpGem(world, 300 + (i % 10) * 20, 300 + Math.floor(i / 10) * 20, value);
    }

    expect(world.activeGemCount).toBe(165);
    const mergedCount = mergeExcessGems(world, GEM_MERGE_THRESHOLD);

    expect(mergedCount).toBe(25);
    expect(world.activeGemCount).toBe(GEM_MERGE_THRESHOLD);

    let actualTotalXp = 0;
    for (let i = 0; i < world.activeGemCount; i++) {
      actualTotalXp += world.xpGems[i]!.value;
    }
    expect(actualTotalXp).toBe(expectedTotalXp);
  });

  it('does not merge magnetized gems', () => {
    const world = new World();
    world.player.magnetRadius = 500;
    for (let i = 0; i < 145; i++) {
      spawnXpGem(world, 50, 50, 2);
    }
    expect(mergeExcessGems(world, GEM_MERGE_THRESHOLD)).toBe(0);
  });

  it('spawns World Chests automatically when crossing kill thresholds', () => {
    const world = new World();
    world.reset('yumi');
    expect(world.activeChestCount).toBe(0);
    expect(world.nextChestKills).toBe(20);

    world.kills = 20;
    checkKillThresholdChest(world);
    expect(world.activeChestCount).toBe(1);
    expect(world.prevChestKills).toBe(20);
    expect(world.nextChestKills).toBe(50);

    world.kills = 95;
    checkKillThresholdChest(world);
    expect(world.activeChestCount).toBe(3); // crossed 50 and 90!
    expect(world.nextChestKills).toBe(140);
  });
});
