import { isAirborne } from './procScaling';
import type { Enemy } from './types';

/**
 * Unified enemy status registry: the single definition of every debuff/damage
 * effect, its category tags, and how to query/extend it. Items, mutations,
 * skills, and weapons ask this registry (`enemyHasTag`, `countAilments`,
 * `extendAilments`) instead of hand-listing timer fields, so a new effect
 * counts everywhere it is tagged. Storage stays as pooled numeric fields on
 * the enemy (zero-allocation hot paths); this registry only maps ids to them.
 */
export type StatusTag = 'ailment' | 'dot' | 'slow' | 'mark' | 'control';

export type StatusId =
  | 'burn'
  | 'bleed'
  | 'slow'
  | 'pin'
  | 'fracture'
  | 'refract'
  | 'weaken'
  | 'marked'
  | 'airborne'
  | 'stun';

export interface StatusDef {
  id: StatusId;
  tags: readonly StatusTag[];
  isActive: (enemy: Enemy) => boolean;
  /** Contribution to stacked ailment counting: damage-over-time stacks count in full, everything else counts 1 while active. */
  stacks: (enemy: Enemy) => number;
  extend: (enemy: Enemy, seconds: number) => void;
}

const presence =
  (isActive: (enemy: Enemy) => boolean) =>
  (enemy: Enemy): number =>
    isActive(enemy) ? 1 : 0;

const extendTimer =
  (
    get: (enemy: Enemy) => number,
    set: (enemy: Enemy, seconds: number) => void,
  ) =>
  (enemy: Enemy, seconds: number): void => {
    if (get(enemy) > 0) set(enemy, get(enemy) + seconds);
  };

export const STATUS_DEFS: readonly StatusDef[] = [
  {
    id: 'burn',
    tags: ['ailment', 'dot'],
    isActive: (e) => e.burnTimer > 0,
    stacks: (e) => (e.burnTimer > 0 ? Math.max(1, e.burnStacks) : 0),
    extend: extendTimer(
      (e) => e.burnTimer,
      (e, v) => {
        e.burnTimer = v;
      },
    ),
  },
  {
    id: 'bleed',
    tags: ['ailment', 'dot'],
    isActive: (e) => e.bleedTimer > 0 || e.bleedStacks > 0,
    stacks: (e) => (e.bleedTimer > 0 || e.bleedStacks > 0 ? Math.max(1, e.bleedStacks) : 0),
    // Bleed stacks each carry their own expiry in bleedDurations; extending only
    // the aggregate timer is overwritten on the next tick, so age every stack.
    extend: (e, seconds) => {
      if (seconds <= 0) return;
      const n = Math.min(e.bleedStacks, e.bleedDurations.length);
      if (n <= 0) return;
      let maxRemaining = 0;
      for (let i = 0; i < n; i++) {
        const next = (e.bleedDurations[i] ?? 0) + seconds;
        e.bleedDurations[i] = next;
        if (next > maxRemaining) maxRemaining = next;
      }
      e.bleedTimer = Math.max(e.bleedTimer, maxRemaining);
    },
  },
  {
    id: 'slow',
    tags: ['ailment', 'slow'],
    isActive: (e) => e.slowTimer > 0,
    stacks: presence((e) => e.slowTimer > 0),
    extend: extendTimer(
      (e) => e.slowTimer,
      (e, v) => {
        e.slowTimer = v;
      },
    ),
  },
  {
    id: 'pin',
    tags: ['ailment', 'slow'],
    isActive: (e) => e.pinStacks > 0,
    stacks: presence((e) => e.pinStacks > 0),
    extend: extendTimer(
      (e) => e.pinTimer,
      (e, v) => {
        e.pinTimer = v;
      },
    ),
  },
  {
    id: 'fracture',
    tags: ['ailment', 'mark'],
    isActive: (e) => (e.fractureMarks ?? 0) > 0,
    stacks: presence((e) => (e.fractureMarks ?? 0) > 0),
    extend: (e, seconds) => {
      if ((e.fractureMarks ?? 0) > 0 && e.fractureTimer !== undefined && e.fractureTimer > 0) {
        e.fractureTimer += seconds;
      }
    },
  },
  {
    id: 'refract',
    tags: ['ailment', 'slow'],
    isActive: (e) => (e.refractTimer ?? 0) > 0,
    stacks: presence((e) => (e.refractTimer ?? 0) > 0),
    extend: extendTimer(
      (e) => e.refractTimer ?? 0,
      (e, v) => {
        e.refractTimer = v;
      },
    ),
  },
  {
    id: 'weaken',
    tags: ['ailment', 'slow'],
    isActive: (e) => e.weakenTimer > 0,
    stacks: presence((e) => e.weakenTimer > 0),
    extend: extendTimer(
      (e) => e.weakenTimer,
      (e, v) => {
        e.weakenTimer = v;
      },
    ),
  },
  {
    id: 'marked',
    tags: ['ailment', 'mark'],
    isActive: (e) => e.markedTimer > 0,
    stacks: presence((e) => e.markedTimer > 0),
    extend: extendTimer(
      (e) => e.markedTimer,
      (e, v) => {
        e.markedTimer = v;
      },
    ),
  },
  {
    id: 'airborne',
    tags: ['ailment', 'control'],
    isActive: (e) => isAirborne(e),
    stacks: presence((e) => isAirborne(e)),
    extend: () => {},
  },
  {
    id: 'stun',
    tags: ['control'],
    isActive: (e) => e.stunTimer > 0,
    stacks: presence((e) => e.stunTimer > 0),
    extend: extendTimer(
      (e) => e.stunTimer,
      (e, v) => {
        e.stunTimer = v;
      },
    ),
  },
];

export const STATUS_DEF_MAP: Record<StatusId, StatusDef> = Object.fromEntries(
  STATUS_DEFS.map((def) => [def.id, def]),
) as Record<StatusId, StatusDef>;

export function getStatusDef(id: StatusId): StatusDef {
  return STATUS_DEF_MAP[id];
}

export function enemyHasStatus(enemy: Enemy, id: StatusId): boolean {
  return STATUS_DEF_MAP[id].isActive(enemy);
}

export function enemyHasTag(enemy: Enemy, tag: StatusTag): boolean {
  for (const def of STATUS_DEFS) {
    if (def.tags.includes(tag) && def.isActive(enemy)) return true;
  }
  return false;
}

/** Stacked ailment count: burn/bleed stacks in full, every other ailment counts 1 while active. */
export function countAilments(enemy: Enemy): number {
  let count = 0;
  for (const def of STATUS_DEFS) {
    if (def.tags.includes('ailment')) count += def.stacks(enemy);
  }
  return count;
}

/** Presence count of distinct ailments (Catalyst Core conditions): each active ailment-tagged effect counts once. */
export function countStatusConditions(enemy: Enemy): number {
  let count = 0;
  for (const def of STATUS_DEFS) {
    if (def.tags.includes('ailment') && def.isActive(enemy)) count++;
  }
  return count;
}

export function extendStatus(enemy: Enemy, id: StatusId, seconds: number): void {
  STATUS_DEF_MAP[id].extend(enemy, seconds);
}

/** Extends every active ailment on the enemy by the same number of seconds (Mercury Compass feeding). */
export function extendAilments(enemy: Enemy, seconds: number): void {
  if (seconds <= 0) return;
  for (const def of STATUS_DEFS) {
    if (def.tags.includes('ailment') && def.isActive(enemy)) def.extend(enemy, seconds);
  }
}
