import { describe, expect, it } from 'vitest';
import { ALL_SKILL_NODES } from '../data/skillTrees';
import { SKILL_NODE_ICONS, getSkillNodeIcon } from './skillNodeIcons';

describe('Skill node icons', () => {
  it('gives every skill node its own icon', () => {
    for (const node of ALL_SKILL_NODES) {
      const icon = getSkillNodeIcon(node.id);
      expect(icon, `missing icon for ${node.id} (${node.name})`).toBeDefined();
      expect(icon![0].length).toBeGreaterThan(0);
      expect(icon![1].length).toBeGreaterThan(0);
      expect(icon![2].length).toBeGreaterThan(0);
    }
  });

  it('keeps every silhouette distinct', () => {
    const silhouettes = ALL_SKILL_NODES.map((n) => getSkillNodeIcon(n.id)![0]);
    expect(new Set(silhouettes).size).toBe(silhouettes.length);
    expect(Object.keys(SKILL_NODE_ICONS).length).toBeGreaterThanOrEqual(ALL_SKILL_NODES.length);
  });

  it('keeps every face and detail distinct (no shared placeholders)', () => {
    const icons = ALL_SKILL_NODES.map((n) => getSkillNodeIcon(n.id)!);
    for (const part of [1, 2] as const) {
      const values = icons.map((icon) => icon[part]!);
      expect(new Set(values).size, `duplicate skill icon part ${part}`).toBe(values.length);
    }
  });
});
