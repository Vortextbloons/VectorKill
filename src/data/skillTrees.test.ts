import { describe, expect, it } from 'vitest';
import { World } from '../engine/world/World';
import { canUnlockSkillNode, getSkillTreeForCharacter, getTotalInvestedPoints } from './skillTrees';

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
  });

  it('updates world weapon stats, passive params, and ability charges across multiple ranks', () => {
    const world = new World();
    world.reset('kensei');
    world.player.skillPoints = 4;

    expect(world.player.abilities[0].maxCharges).toBe(3);
    expect(world.unlockSkill('k_ab1_1')).toBe(true);
    expect(world.unlockSkill('k_ab1_2a')).toBe(true);
    expect(world.unlockSkill('k_ab1_2a')).toBe(true);
    expect(world.unlockSkill('k_pas_1')).toBe(true);

    expect(world.player.skillPoints).toBe(0);
    expect(getTotalInvestedPoints(world.player.skillRanks)).toBe(4);
    expect(world.player.abilities[0].maxCharges).toBe(5);
    expect(world.player.abilities[0].charges).toBe(5);
    expect(world.passiveParams.maxSpeedBonus).toBeGreaterThan(world.character.passive.maxSpeedBonus);
  });
});
