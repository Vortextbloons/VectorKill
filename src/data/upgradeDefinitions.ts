/**
 * Shared normalization for upgrade registries (items & mutations).
 *
 * Registry sources omit the fields this helper derives:
 * - `id` is derived from the registry key, so it can never drift from the key.
 * - Stacking defaults to infinite (`maxStacks: 999, infinite: true`) when a
 *   definition specifies neither field. Finite definitions must specify both
 *   `maxStacks` and `infinite: false` explicitly; specifying only one is a
 *   programming error and throws at load time instead of guessing.
 *
 * The resulting map preserves source key order and narrows each entry's `id`
 * to its literal key, keeping `keyof typeof REGISTRY` unions intact.
 */

/** Percentage label for description text (one decimal place when needed). */
export const pct = (v: number): string => `${Math.round(v * 1000) / 10}%`;

/** Knockback overrides an `onHit` hook may return. */
interface HitOverride {
  overrideKnockbackXY?: number;
  overrideKnockbackZ?: number;
}

/**
 * Shared no-op `onHit` result. Existing consumers (CombatHooks) only read
 * `overrideKnockbackXY/Z` from the returned object and never mutate it, so a
 * single frozen instance is safe and avoids allocating per hit.
 */
export const NO_HIT_OVERRIDE: HitOverride = Object.freeze({});

/** Stacking values applied when a definition omits both stacking fields. */
const INFINITE_MAX_STACKS = 999;

interface StackableDefinition {
  id: string;
  maxStacks: number;
  infinite: boolean;
}

/** Definition shape as written in a registry source: no `id`, stacking optional. */
type RawUpgradeDefinition<Def extends StackableDefinition> = Omit<
  Def,
  'id' | 'maxStacks' | 'infinite'
> & {
  maxStacks?: number;
  infinite?: boolean;
};

// Curried so callers fix `Def` in the first call: the registry argument then
// gets contextual typing from `Def` while its literal keys are inferred in the
// second call (a single call supplying only `Def` would lose both).
export function normalizeUpgradeRegistry<Def extends StackableDefinition>() {
  return function normalizeRegistry<Raw extends Record<string, RawUpgradeDefinition<Def>>>(
    raw: Raw & Record<keyof Raw, RawUpgradeDefinition<Def>>,
  ): { [K in keyof Raw]: Def & { id: K } } {
    const out: Record<string, Def> = {};
    for (const key of Object.keys(raw)) {
      const def = raw[key]!;
      if ((def.maxStacks === undefined) !== (def.infinite === undefined)) {
        throw new Error(
          `Upgrade "${key}" must specify both maxStacks and infinite, or neither (infinite defaults).`,
        );
      }
      out[key] = {
        ...(def as Omit<Def, 'id' | 'maxStacks' | 'infinite'>),
        maxStacks: def.maxStacks ?? INFINITE_MAX_STACKS,
        infinite: def.infinite ?? true,
        // Last so a spread-in `id` can never overwrite the registry key.
        id: key,
      } as Def;
    }
    return out as { [K in keyof Raw]: Def & { id: K } };
  };
}
