import { describe, expect, it } from 'vitest';
import { getChestOpenDuration } from '../data/items';
import { getSkillPointCap, getSkillTreeForCharacter } from '../data/skillTrees';
import { Game } from './Game';
import {
  checkKillThresholdChest,
  GEM_MERGE_THRESHOLD,
  grantsMutation,
  grantsSkillPoint,
  LEVEL_UP_HEAL_FRACTION,
  LootSystem,
  mergeExcessGems,
  spawnChest,
  spawnXpGem,
  xpToNextLevel,
} from './LootSystem';
import { World } from './world/World';

describe('LootSystem XP curve, gem merging & kill-threshold chests', () => {
  it('matches the 35% steeper Mutation XP progression curve', () => {
    expect(xpToNextLevel(1)).toBe(24);
    expect(xpToNextLevel(2)).toBe(Math.floor((18 + 12 + Math.pow(1, 1.6) * 6) * 1.35));
    expect(xpToNextLevel(10)).toBeGreaterThan(xpToNextLevel(5));
  });

  it('alternates mutations (even levels) and skill points (odd levels) including past level 15', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 15, 16, 17, 18].map(grantsMutation)).toEqual([
      false,
      true,
      false,
      true,
      false,
      true,
      false,
      true,
      false,
      false,
      true,
      false,
      true,
    ]);
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 15, 16, 17, 18].map(grantsSkillPoint)).toEqual([
      false,
      false,
      true,
      false,
      true,
      false,
      true,
      false,
      true,
      true,
      false,
      true,
      false,
    ]);

    const world = new World();
    world.reset('kensei');
    const loot = new LootSystem();
    const gainLevels = (fromLevel: number, toLevel: number) => {
      for (let lvl = fromLevel; lvl < toLevel; lvl++) {
        spawnXpGem(world, world.player.x, world.player.y, xpToNextLevel(lvl));
        loot.update(world, 1 / 60);
      }
    };

    gainLevels(1, 2); // Lv2: mutation #1, no skill point
    expect(world.player.level).toBe(2);
    expect(world.player.pendingLevelUps).toBe(1);
    expect(world.player.skillPoints).toBe(0);

    gainLevels(2, 3); // Lv3: skill point #1, no extra mutation
    expect(world.player.level).toBe(3);
    expect(world.player.pendingLevelUps).toBe(1);
    expect(world.player.skillPoints).toBe(1);

    gainLevels(3, 18); // Through Lv18: even levels (2..18 = 9) mutations, odd levels (3..17 = 8) skill points
    expect(world.player.level).toBe(18);
    expect(world.player.pendingLevelUps).toBe(9);
    expect(world.player.skillPoints).toBe(8);
  });

  it('caps skill points at two fully completed branches and falls back to mutations', () => {
    const world = new World();
    world.reset('kensei');
    expect(getSkillPointCap('kensei')).toBe(22);
    const tree = getSkillTreeForCharacter('kensei');
    for (const branch of tree.branches.slice(0, 2)) {
      for (const node of branch.nodes) world.player.skillRanks[node.id] = node.maxRank;
    }
    const loot = new LootSystem();
    spawnXpGem(world, world.player.x, world.player.y, xpToNextLevel(1) + xpToNextLevel(2));
    loot.update(world, 1 / 60);

    expect(world.player.level).toBe(3);
    expect(world.player.skillPoints).toBe(0);
    expect(world.player.pendingLevelUps).toBe(2); // Lv2 mutation + Lv3 fallback mutation
  });

  it('falls back to mutation rank-ups on odd levels once the skill tree is maxed out', () => {
    const world = new World();
    world.reset('kensei');
    for (const branch of getSkillTreeForCharacter('kensei').branches) {
      for (const node of branch.nodes) world.player.skillRanks[node.id] = node.maxRank;
    }
    const loot = new LootSystem();
    spawnXpGem(world, world.player.x, world.player.y, xpToNextLevel(1) + xpToNextLevel(2));
    loot.update(world, 1 / 60);

    expect(world.player.level).toBe(3);
    expect(world.player.skillPoints).toBe(0);
    expect(world.player.pendingLevelUps).toBe(2);
  });

  it('paces mutation modals as new x3, upgrade, new, upgrade, new, then upgrades forever', () => {
    const game = new Game();
    const w = game.world;
    w.reset('kensei');
    game.transitionTo('PLAYING', null);

    const observedModes: Array<'new' | 'upgrade' | null> = [];
    for (let i = 0; i < 9; i++) {
      w.player.pendingLevelUps = 1;
      game.checkPendingModals();
      observedModes.push(w.progression.activeMutationRollMode);
      w.levelUpInputGuardTimer = 0;
      game.pickUpgradeByIndex(0);
    }

    expect(observedModes).toEqual(['new', 'new', 'new', 'upgrade', 'new', 'upgrade', 'new', 'upgrade', 'upgrade']);
    expect(w.activeMutations).toHaveLength(5);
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

  it('starts an opening cinematic on touch instead of instantly queuing loot, then bursts', () => {
    const world = new World();
    world.reset('kensei');
    world.player.x = 0;
    world.player.y = 0;
    spawnChest(world, 0, 0, 'elite');
    const chest = world.chests[0]!;
    chest.rarity = 'legendary';
    chest.z = 0;
    chest.vz = 0;

    const loot = new LootSystem();
    loot.update(world, 1 / 60);

    // The chest stays in the world, mid-cinematic — nothing is revealed yet.
    expect(world.activeChestCount).toBe(1);
    expect(chest.state).toBe('opening');
    expect(world.player.pendingChests).toEqual([]);
    expect(getChestOpenDuration('legendary')).toBeGreaterThan(getChestOpenDuration('rare'));
    expect(getChestOpenDuration('rare')).toBeGreaterThan(getChestOpenDuration('common'));
    expect(getChestOpenDuration('common')).toBeLessThan(0.9);
    expect(getChestOpenDuration('legendary')).toBeLessThan(1.4);

    const eventTypes: string[] = [];
    let burst = false;
    for (let i = 0; i < 40 && !burst; i++) {
      burst = loot.updateChestOpening(world, 0.1);
      world.events.drain((ev) => eventTypes.push(ev.type));
    }

    expect(burst).toBe(true);
    expect(world.player.pendingChests).toEqual(['legendary']);
    expect(world.activeChestCount).toBe(0);
    expect(eventTypes).toContain('chest_rattle');
    expect(eventTypes).toContain('chest_charge');
    expect(eventTypes).toContain('chest_open');
  });

  it('hurrying a chest opening advances the cinematic without bursting it early or overflowing', () => {
    const world = new World();
    world.reset('kensei');
    world.player.x = 0;
    world.player.y = 0;
    spawnChest(world, 0, 0, 'elite');
    const chest = world.chests[0]!;
    chest.z = 0;
    chest.vz = 0;

    const loot = new LootSystem();
    loot.update(world, 1 / 60);
    expect(chest.state).toBe('opening');

    const before = chest.openingTimer;
    loot.hurryChestOpening(world);
    expect(chest.openingTimer).toBeGreaterThan(before);
    expect(chest.openingTimer).toBeLessThanOrEqual(chest.openingDuration);
    expect(world.player.pendingChests).toEqual([]);

    // Repeated hurries clamp at the duration; the burst itself still happens in update.
    for (let i = 0; i < 10; i++) loot.hurryChestOpening(world);
    expect(chest.openingTimer).toBeLessThanOrEqual(chest.openingDuration);
    expect(loot.updateChestOpening(world, 0.016)).toBe(true);
  });

  it('keeps chained upgrades visible through the final choice and expires them in play time', () => {
    const game = new Game();
    const w = game.world;
    w.player.pendingLevelUps = 2;
    game.checkPendingModals();
    game.pickUpgradeByIndex(0);
    expect(game.buildSnapshot().recentRewards).toHaveLength(0);

    const ids: string[] = [];
    for (let i = 0; i < 2; i++) {
      w.levelUpInputGuardTimer = 0;
      ids.push(w.pendingChoices[0]!.id);
      game.pickUpgradeByIndex(0);
    }
    expect(w.phase).toBe('PLAYING');
    expect(game.buildSnapshot().recentRewards.map((r) => r.id)).toEqual(ids);
    w.elapsedSeconds += 3;
    expect(game.buildSnapshot().recentRewards).toHaveLength(0);
  });

  it('heals 20% of max HP on level up, capped at max HP', () => {
    expect(LEVEL_UP_HEAL_FRACTION).toBe(0.2);
    const world = new World();
    world.reset('kensei');
    const loot = new LootSystem();
    const healAmount = Math.round(world.player.maxHp * LEVEL_UP_HEAL_FRACTION);

    world.player.hp = world.player.maxHp - healAmount - 10;
    spawnXpGem(world, world.player.x, world.player.y, xpToNextLevel(1));
    loot.update(world, 1 / 60);
    expect(world.player.level).toBe(2);
    expect(world.player.hp).toBe(world.player.maxHp - 10);

    // The mend never overheals past max HP.
    world.player.hp = world.player.maxHp - 3;
    spawnXpGem(world, world.player.x, world.player.y, xpToNextLevel(2));
    loot.update(world, 1 / 60);
    expect(world.player.level).toBe(3);
    expect(world.player.hp).toBe(world.player.maxHp);
  });

  it('grants Raigo +5 permanent max HP per level from Furnace Pressure, and other passives none', () => {
    const world = new World();
    world.reset('raigo');
    const loot = new LootSystem();
    const startBase = world.player.baseMaxHp;
    const startMax = world.player.maxHp;

    // Two levels in one gem: +5 max HP each, surviving stat recompute (baseMaxHp owns it).
    spawnXpGem(world, world.player.x, world.player.y, xpToNextLevel(1) + xpToNextLevel(2));
    loot.update(world, 1 / 60);
    expect(world.player.level).toBe(3);
    expect(world.player.baseMaxHp).toBe(startBase + 10);
    expect(world.player.maxHp).toBe(startMax + 10);
    world.recomputeStats(true);
    expect(world.player.maxHp).toBe(startMax + 10);
    expect(world.player.hp).toBe(world.player.maxHp);

    // The perk is data-driven off the passive, not universal: Kensei gains nothing.
    const other = new World();
    other.reset('kensei');
    const otherBase = other.player.baseMaxHp;
    spawnXpGem(other, other.player.x, other.player.y, xpToNextLevel(1));
    loot.update(other, 1 / 60);
    expect(other.player.level).toBe(2);
    expect(other.player.baseMaxHp).toBe(otherBase);
  });

  it('auto-reveals the single chest item after a short sealed beat, then allows claiming it', () => {
    const game = new Game();
    const world = game.world;
    world.player.pendingChests.push('rare');
    (game as unknown as { checkPendingModals(): boolean }).checkPendingModals();

    expect(world.phase).toBe('CHEST');
    expect(world.chestRevealStage).toBe('sealed');
    expect(world.chestRevealTimer).toBeGreaterThan(0);
    expect(world.chestRevealCount).toBe(0);
    // Chests drop exactly one item — no choice of three — and it still matches the chest rarity.
    expect(world.pendingChoices.length).toBe(1);
    expect(world.pendingChoices[0]!.rarity).toBe('rare');
    expect(world.pendingChoices[0]!.kind).toBe('item');

    const frame = (dt: number) => (game as unknown as { frame(dt: number): void }).frame(dt);

    // Picking while sealed cannot take it sight-unseen — it only advances the reveal.
    const choice = world.pendingChoices[0]!;
    game.pickUpgrade(choice.id);
    expect(world.chestRevealStage).toBe('revealing');
    expect(world.activeItems).toEqual([]);
    expect(world.phase).toBe('CHEST');

    // No further input: the lone card flips face-up on its own.
    for (let i = 0; i < 12 && world.chestRevealStage !== 'revealed'; i++) frame(0.1);
    expect(world.chestRevealStage).toBe('revealed');
    expect(world.chestRevealCount).toBe(1);
    expect(world.activeItems).toEqual([]);

    frame(0.3); // let the post-reveal input guard expire
    game.pickUpgrade(choice.id);
    expect(world.activeItems.length).toBe(1);
    expect(world.activeItems[0]!.id).toBe(choice.id);
    expect(world.phase).toBe('PLAYING');
    // No game.destroy(): InputManager touches `window`, which node tests don't provide.
  });
});
