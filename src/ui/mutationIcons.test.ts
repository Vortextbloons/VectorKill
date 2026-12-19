import { describe, expect, it } from 'vitest';
import { MUTATIONS } from '../data/mutations';
import { INLINE_MUTATION_ICON_IDS, MUTATION_ICONS, getMutationIcon } from './mutationIcons';

describe('Mutation icons', () => {
  it('gives every mutation an icon (inline branch or filled silhouette)', () => {
    const inline = new Set<string>(INLINE_MUTATION_ICON_IDS);
    for (const def of MUTATIONS) {
      const covered = inline.has(def.id) || getMutationIcon(def.id) !== undefined;
      expect(covered, `missing icon for mutation ${def.id} (${def.name})`).toBe(true);
    }
  });

  it('keeps every filled silhouette distinct and complete', () => {
    const silhouettes = Object.values(MUTATION_ICONS).map((icon) => icon[0]);
    expect(new Set(silhouettes).size).toBe(silhouettes.length);
    for (const icon of Object.values(MUTATION_ICONS)) {
      expect(icon[1].length).toBeGreaterThan(0);
      expect(icon[2].length).toBeGreaterThan(0);
    }
  });
});
