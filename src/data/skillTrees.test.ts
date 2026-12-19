import { describe, expect, it } from 'vitest';
import { World } from '../engine/world/World';
import { canUnlockSkillNode, getSkillTreeForCharacter } from './skillTrees';

describe('Character Skill Trees', () => {
  it('defines distinct 3-branch x 3-tier trees for both Kensei and Yumi', () => {
    const kenseiTree = getSkillTreeForCharacter('kensei');
    const yumiTree = getSkillTreeForCharacter('yumi');
    expect(kenseiTree.branches.length).toBe(3);
    expect(yumiTree.branches.length).toBe(3);
    expect(kenseiTree.branches.every((b) => b.nodes.length === 3)).toBe(true);
    expect(yumiTree.branches.every((b) => b.nodes.length === 3)).toBe(true);
  });

  it('enforces prerequisites, skill points, and character isolation', () => {
    // Cannot unlock tier 1 before tier 0
    expect(canUnlockSkillNode('kensei', 'k_blade_2', [], 2)).toBe(false);
    // Cannot unlock Kensei node on Yumi
    expect(canUnlockSkillNode('yumi', 'k_blade_1', [], 2)).toBe(false);
    // Cannot unlock without skill points
    expect(canUnlockSkillNode('kensei', 'k_blade_1', [], 0)).toBe(false);
    // Can unlock tier 0 then tier 1
    expect(canUnlockSkillNode('kensei', 'k_blade_1', [], 1)).toBe(true);
    expect(canUnlockSkillNode('kensei', 'k_blade_2', ['k_blade_1'], 1)).toBe(true);
  });

  it('updates world weapon stats and ability charges immediately when unlocking nodes', () => {
    const world = new World();
    world.reset('kensei');
    world.player.skillPoints = 2;

    expect(world.player.abilities[0].maxCharges).toBe(1);
    expect(world.unlockSkill('k_gale_1')).toBe(true);
    expect(world.unlockSkill('k_gale_2')).toBe(true);
    expect(world.player.skillPoints).toBe(0);
    expect(world.player.abilities[0].maxCharges).toBe(2);
    expect(world.player.abilities[0].charges).toBe(2);
  });
});
