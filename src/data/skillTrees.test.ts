import { describe, expect, it } from 'vitest';
import { World } from '../engine/world/World';
import {
  canUnlockSkillNode,
  getSkillPointCap,
  getSkillTreeForCharacter,
  getTotalInvestedPoints,
  hasRemainingSkillTreeCapacity,
} from './skillTrees';

describe('Character Skill Trees (4 Dedicated Kit Paths)', () => {
  it('defines 4 distinct kit paths (weapon, passive, space, e) for both Kensei and Yumi', () => {
    const kenseiTree = getSkillTreeForCharacter('kensei');
    const yumiTree = getSkillTreeForCharacter('yumi');
    expect(kenseiTree.branches.map((b) => b.slotLabel)).toEqual(['WEAPON', 'PASSIVE', 'SPACE', 'E']);
    expect(yumiTree.branches.map((b) => b.slotLabel)).toEqual(['WEAPON', 'PASSIVE', 'SPACE', 'E']);

    const kNodes = kenseiTree.branches.flatMap((b) => b.nodes);
    const yNodes = yumiTree.branches.flatMap((b) => b.nodes);
    expect(kNodes.length).toBeGreaterThanOrEqual(16);
    expect(yNodes.length).toBeGreaterThanOrEqual(16);
    expect(kNodes.reduce((s, n) => s + n.maxRank, 0)).toBeGreaterThanOrEqual(36);
    expect(yNodes.reduce((s, n) => s + n.maxRank, 0)).toBeGreaterThanOrEqual(36);
  });

  it('caps earnable skill points at two fully completed branches', () => {
    expect(getSkillPointCap('kensei')).toBe(22);
    expect(getSkillPointCap('yumi')).toBe(22);
    expect(getSkillPointCap('raigo')).toBe(24);
    expect(getSkillPointCap('kyoka')).toBe(24);

    const ranks: Record<string, number> = {};
    const tree = getSkillTreeForCharacter('kensei');
    for (const branch of tree.branches.slice(0, 2)) {
      for (const node of branch.nodes) ranks[node.id] = node.maxRank;
    }
    expect(getTotalInvestedPoints(ranks)).toBe(22);
    // Level-up points stop at the cap, but bonus points can still be spent beyond it.
    expect(hasRemainingSkillTreeCapacity('kensei', ranks, 0)).toBe(false);
    expect(canUnlockSkillNode('kensei', 'k_ab1_1', ranks, 1)).toBe(true);
  });

  it('keeps the shared branch layout with only the tier-2 rank differing per character', () => {
    const tier2RankByCharacter: Record<string, number> = { raigo: 3, kyoka: 3, kensei: 2, yumi: 2 };
    for (const [characterId, tier2Rank] of Object.entries(tier2RankByCharacter)) {
      const tree = getSkillTreeForCharacter(characterId);
      expect(tree.branches).toHaveLength(4);
      for (const branch of tree.branches) {
        expect(branch.nodes.map((n) => n.tier)).toEqual([0, 1, 1, 2, 3]);
        expect(branch.nodes.map((n) => n.maxRank)).toEqual([4, 2, 2, tier2Rank, 1]);
      }
      expect(getSkillPointCap(characterId)).toBe(2 * (4 + 2 + 2 + tier2Rank + 1));
    }
  });

  it('enforces prerequisites, multi-rank caps, skill points, and character isolation', () => {
    expect(canUnlockSkillNode('kensei', 'k_wpn_2a', {}, 2)).toBe(false);
    expect(canUnlockSkillNode('yumi', 'k_wpn_1', {}, 2)).toBe(false);
    expect(canUnlockSkillNode('kensei', 'k_wpn_1', {}, 0)).toBe(false);

    // Can rank up starter node up to maxRank (4), then blocked
    expect(canUnlockSkillNode('kensei', 'k_wpn_1', {}, 1)).toBe(true);
    expect(canUnlockSkillNode('kensei', 'k_wpn_1', { k_wpn_1: 3 }, 1)).toBe(true);
    expect(canUnlockSkillNode('kensei', 'k_wpn_1', { k_wpn_1: 4 }, 1)).toBe(false);

    // Passive & Ability path starters are immediately investable
    expect(canUnlockSkillNode('kensei', 'k_pas_1', {}, 1)).toBe(true);
    expect(canUnlockSkillNode('kensei', 'k_ab1_1', {}, 1)).toBe(true);
    expect(canUnlockSkillNode('kensei', 'k_ab2_1', {}, 1)).toBe(true);

    // Tier-descent gates: a met prerequisite alone is not enough — the same
    // branch must already hold 1 / 3 / 5 invested points for Tier 1 / 2 / 3.
    // Tier 1 opens after a single starter point, so a splash unlocks a mechanic right away.
    expect(canUnlockSkillNode('kensei', 'k_wpn_2a', { k_wpn_1: 1 }, 5)).toBe(true);
    expect(canUnlockSkillNode('kensei', 'k_wpn_3', { k_wpn_1: 1, k_wpn_2a: 1 }, 5)).toBe(false);
    expect(canUnlockSkillNode('kensei', 'k_wpn_3', { k_wpn_1: 1, k_wpn_2a: 1, k_wpn_2b: 1 }, 5)).toBe(true);
    expect(canUnlockSkillNode('kensei', 'k_wpn_key', { k_wpn_1: 1, k_wpn_2a: 1, k_wpn_2b: 1, k_wpn_3: 1 }, 5)).toBe(
      false,
    );
    expect(canUnlockSkillNode('kensei', 'k_wpn_key', { k_wpn_1: 2, k_wpn_2a: 1, k_wpn_2b: 1, k_wpn_3: 1 }, 5)).toBe(
      true,
    );
    // Investment in another branch does not count toward the gate.
    expect(canUnlockSkillNode('kensei', 'k_wpn_3', { k_wpn_1: 1, k_wpn_2a: 1, k_pas_1: 4 }, 5)).toBe(false);
  });

  it('updates world weapon stats, passive params, and ability charges across multiple ranks', () => {
    const world = new World();
    world.reset('kensei');
    world.player.skillPoints = 5;

    expect(world.player.abilities[0].maxCharges).toBe(3);
    expect(world.unlockSkill('k_ab1_1')).toBe(true);
    expect(world.unlockSkill('k_ab1_1')).toBe(true); // Tier 1 gate: 1 branch point (already met)
    expect(world.unlockSkill('k_ab1_2a')).toBe(true);
    expect(world.unlockSkill('k_ab1_2a')).toBe(true);
    expect(world.unlockSkill('k_pas_1')).toBe(true);

    expect(world.player.skillPoints).toBe(0);
    expect(getTotalInvestedPoints(world.player.skillRanks)).toBe(5);
    expect(world.player.abilities[0].maxCharges).toBe(5);
    expect(world.player.abilities[0].charges).toBe(5);
    expect(world.passiveParams.maxSpeedBonus).toBeGreaterThan(world.character.passive.maxSpeedBonus);
    expect(world.skillMechanics.storedKinetic).toBe(true);
  });

  it('activates cross-kit and keystone mechanics on both Kensei and Yumi', () => {
    const kWorld = new World();
    kWorld.reset('kensei');
    kWorld.player.skillPoints = 10;
    expect(kWorld.unlockSkill('k_wpn_1')).toBe(true);
    expect(kWorld.unlockSkill('k_wpn_1')).toBe(true);
    expect(kWorld.unlockSkill('k_wpn_2a')).toBe(true);
    expect(kWorld.unlockSkill('k_wpn_2b')).toBe(true);
    expect(kWorld.unlockSkill('k_wpn_3')).toBe(true);
    expect(kWorld.unlockSkill('k_wpn_3')).toBe(true);
    expect(kWorld.unlockSkill('k_wpn_key')).toBe(true);
    expect(kWorld.skillMechanics.riposteParry).toBe(true);
    expect(kWorld.skillMechanics.momentumSheathe).toBe(true);
    expect(kWorld.skillMechanics.momentumCashout).toBe(true);

    const yWorld = new World();
    yWorld.reset('yumi');
    yWorld.player.skillPoints = 10;
    expect(yWorld.unlockSkill('y_ab1_1')).toBe(true);
    expect(yWorld.unlockSkill('y_ab1_1')).toBe(true);
    expect(yWorld.unlockSkill('y_ab1_2a')).toBe(true);
    expect(yWorld.unlockSkill('y_ab1_2b')).toBe(true);
    expect(yWorld.unlockSkill('y_ab1_3')).toBe(true);
    expect(yWorld.unlockSkill('y_ab1_3')).toBe(true);
    expect(yWorld.unlockSkill('y_ab1_key')).toBe(true);
    expect(yWorld.skillMechanics.overPierceRefraction).toBe(true);
    expect(yWorld.skillMechanics.ghostAnchor).toBe(true);
    expect(yWorld.skillMechanics.dawnMoveCharge).toBe(true);
  });
});
