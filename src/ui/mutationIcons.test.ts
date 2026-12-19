import { describe, expect, it } from 'vitest';
import { MUTATIONS } from '../data/mutations';
import { MUTATION_ICONS, getMutationIcon } from './mutationIcons';

describe('Mutation icons', () => {
  it('gives every mutation a filled-silhouette icon', () => {
    for (const def of MUTATIONS) {
      expect(getMutationIcon(def.id), `missing icon for mutation ${def.id} (${def.name})`).toBeDefined();
    }
    expect(Object.keys(MUTATION_ICONS).length).toBe(MUTATIONS.length);
  });

  it('keeps every silhouette, face, and detail distinct and complete', () => {
    const icons = Object.values(MUTATION_ICONS);
    for (let part = 0; part < 3; part++) {
      const values = icons.map((icon) => icon[part]!);
      expect(new Set(values).size, `duplicate icon part ${part}`).toBe(values.length);
      for (const value of values) expect(value.length).toBeGreaterThan(0);
    }
  });
});
