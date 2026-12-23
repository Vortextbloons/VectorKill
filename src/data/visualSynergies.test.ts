import { describe, expect, it } from 'vitest';
import { CHARACTER_MAP } from './characters';
import { getItemDefinition } from './items';
import { MUTATIONS, getMutationDefinition } from './mutations';
import { MUTATION_SIGILS } from './mutationVisuals';
import { SKILL_NODE_MAP } from './skillTrees';
import {
  MAX_VISUAL_SYNERGIES,
  SYNERGY_COLOR_A,
  SYNERGY_COLOR_B,
  VISUAL_SYNERGIES,
  activeSynergyDefs,
  computeSynergyMask,
  firstActiveSynergyFor,
  isSynergyActive,
} from './visualSynergies';

describe('visual mutation & resonance registry', () => {
  it('gives every mutation a distinct vector sigil and color', () => {
    for (const mutation of MUTATIONS) {
      const sigil = MUTATION_SIGILS[mutation.id];
      expect(sigil, `missing sigil for mutation ${mutation.id}`).toBeDefined();
      expect(sigil!.shape, `sigil shape for ${mutation.id}`).toBeTruthy();
      expect(Number.isInteger(sigil!.color), `sigil color for ${mutation.id}`).toBe(true);
    }
  });

  it('keeps resonance ids unique and within the bitmask budget', () => {
    expect(VISUAL_SYNERGIES.length).toBeLessThanOrEqual(MAX_VISUAL_SYNERGIES);
    const ids = new Set<string>();
    for (const def of VISUAL_SYNERGIES) {
      expect(ids.has(def.id), `duplicate synergy id ${def.id}`).toBe(false);
      ids.add(def.id);
      expect(Number.isInteger(SYNERGY_COLOR_A[def.id])).toBe(true);
      expect(Number.isInteger(SYNERGY_COLOR_B[def.id])).toBe(true);
      const reqCount =
        (def.requiresMutations?.length ?? 0) + (def.requiresItems?.length ?? 0) + (def.requiresSkills?.length ?? 0);
      expect(reqCount, `${def.id} should require at least two pieces`).toBeGreaterThanOrEqual(2);
    }
  });

  it('references real mutations, items, and skills with compatible character kits', () => {
    for (const def of VISUAL_SYNERGIES) {
      const mutationDefs = (def.requiresMutations ?? []).map((id) => {
        const m = getMutationDefinition(id);
        expect(m, `${def.id}: missing mutation ${id}`).toBeDefined();
        return m!;
      });
      for (const itemId of def.requiresItems ?? []) {
        expect(getItemDefinition(itemId), `${def.id}: missing item ${itemId}`).toBeDefined();
      }
      const skillNodes = (def.requiresSkills ?? []).map((id) => {
        const node = SKILL_NODE_MAP[id];
        expect(node, `${def.id}: missing skill ${id}`).toBeDefined();
        return node!;
      });

      // No two required mutations may be mutually exclusive.
      for (const a of mutationDefs) {
        for (const b of mutationDefs) {
          if (a.id === b.id) continue;
          expect(a.incompatibleWith?.includes(b.id) ?? false, `${def.id}: ${a.id} incompatible with ${b.id}`).toBe(
            false,
          );
        }
      }

      // Every requirement must be obtainable by at most one character.
      const chars = new Set<string>();
      if (def.characterId) chars.add(def.characterId);
      for (const m of mutationDefs) {
        if (m.characterId) chars.add(m.characterId);
        if (m.weaponId) {
          for (const char of Object.values(CHARACTER_MAP)) {
            if (char.weaponId === m.weaponId) chars.add(char.id);
          }
        }
      }
      for (const node of skillNodes) {
        chars.add(node.characterId);
      }
      expect(chars.size, `${def.id} spans multiple characters: ${[...chars].join(', ')}`).toBeLessThanOrEqual(1);
    }
  });

  it('computes resonance masks from owned mutations, items, and skills', () => {
    const maelstrom = VISUAL_SYNERGIES.find((s) => s.id === 'maelstrom')!;
    const mask = computeSynergyMask(
      [
        { id: 'vacuum_cut', stacks: 1 },
        { id: 'orbiting_edge', stacks: 2 },
      ],
      [],
      {},
      'kensei',
    );
    expect(isSynergyActive(mask, maelstrom.id)).toBe(true);
    expect(firstActiveSynergyFor(mask, 'vacuum_cut')?.id).toBe('maelstrom');
    expect(firstActiveSynergyFor(mask, 'orbiting_edge')?.id).toBe('maelstrom');
    // Missing one half turns the resonance off.
    expect(isSynergyActive(computeSynergyMask([{ id: 'vacuum_cut', stacks: 1 }], [], {}, 'kensei'), maelstrom.id)).toBe(
      false,
    );
    // Wrong character does not inherit the Kensei-only resonance.
    expect(
      isSynergyActive(
        computeSynergyMask(
          [
            { id: 'vacuum_cut', stacks: 1 },
            { id: 'orbiting_edge', stacks: 1 },
          ],
          [],
          {},
          'yumi',
        ),
        maelstrom.id,
      ),
    ).toBe(false);

    // Mixed item + skill + mutation resonances resolve and allocate distinct bits.
    const mixed = computeSynergyMask(
      [
        { id: 'titan_frame', stacks: 1 },
        { id: 'slipstream_surge', stacks: 1 },
      ],
      [{ id: 'jade_ward', stacks: 1 }],
      { k_pas_key: 1 },
      'kensei',
    );
    expect(isSynergyActive(mixed, 'jade_fortress')).toBe(true);
    expect(isSynergyActive(mixed, 'endless_gale')).toBe(true);
    expect(
      activeSynergyDefs(mixed)
        .map((d) => d.id)
        .sort(),
    ).toEqual(['endless_gale', 'jade_fortress']);
  });
});
