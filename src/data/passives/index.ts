import { keenSightPassive } from './keenSight';
import { momentumPassive } from './momentum';
import type { PassiveBehavior } from './types';

export * from './types';

export const PASSIVE_BEHAVIORS = {
  momentum: momentumPassive,
  keen_sight: keenSightPassive,
} as const satisfies Record<string, PassiveBehavior>;

export function getPassiveBehavior(id: string): PassiveBehavior {
  return (PASSIVE_BEHAVIORS as Record<string, PassiveBehavior>)[id] ?? momentumPassive;
}
