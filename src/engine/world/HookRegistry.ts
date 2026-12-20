import type { ActiveUpgrade } from '../../data/types';

export interface ActiveHookEntry<T> {
  def: T;
  stacks: number;
}

/**
 * One cached hook bucket (e.g. all active items implementing `onHit`).
 * A definition is registered when any of its listed hook keys is defined,
 * keeping cache clear/populate logic in one place instead of per-hook loops.
 */
export class HookBucket<T> {
  readonly hooks: ActiveHookEntry<T>[] = [];
  private readonly keys: readonly (keyof T)[];

  constructor(...keys: (keyof T)[]) {
    this.keys = keys;
  }

  clear(): void {
    this.hooks.length = 0;
  }

  add(def: T, stacks: number): void {
    for (let i = 0; i < this.keys.length; i++) {
      if (def[this.keys[i]!]) {
        this.hooks.push({ def, stacks });
        return;
      }
    }
  }
}

/** Clears every bucket and repopulates them from the active upgrades in one pass. */
export function rebuildHookBuckets<T>(
  buckets: readonly HookBucket<T>[],
  active: readonly ActiveUpgrade[],
  getDef: (id: string) => T | undefined,
): void {
  for (let i = 0; i < buckets.length; i++) buckets[i]!.clear();
  for (let i = 0; i < active.length; i++) {
    const entry = active[i]!;
    const def = getDef(entry.id);
    if (!def) continue;
    for (let b = 0; b < buckets.length; b++) buckets[b]!.add(def, entry.stacks);
  }
}
