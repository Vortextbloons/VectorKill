import { keenSightPassive } from './keenSight';
import { momentumPassive } from './momentum';
import type { PassiveBehavior } from './types';

export * from './types';

export const PASSIVE_BEHAVIORS = {
  furnace_pressure: {
    id: 'furnace_pressure',
    onUpdate({ player, params }) {
      if (player.passiveOverdriveTimer > 0) {
        player.momentum = player.redlineHeat > 0 || (player.skillRanks.r_pas_key ?? 0) > 0
          ? 1
          : player.passiveOverdriveTimer / params.decayTime;
      }
    },
    shieldBonus: p => 10 * (p.skillRanks.r_pas_1 ?? 0),
    rechargeRate: p => p.momentum >= 0.5 || p.passiveOverdriveTimer > 0 ? 0.32 : 0.18,
  },
  momentum: momentumPassive,
  keen_sight: keenSightPassive,
} as const satisfies Record<string, PassiveBehavior>;

export function getPassiveBehavior(id: string): PassiveBehavior {
  return (PASSIVE_BEHAVIORS as Record<string, PassiveBehavior>)[id] ?? momentumPassive;
}
