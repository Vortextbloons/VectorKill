import { prismChamberPassive } from './prismChamber';
import { keenSightPassive } from './keenSight';
import { momentumPassive } from './momentum';
import { shadowEchoPassive } from './shadowEcho';
import { refractiveOverheatPassive } from './refractiveOverheat';
import type { PassiveBehavior } from './types';

export * from './types';

export const PASSIVE_BEHAVIORS = {
  furnace_pressure: {
    id: 'furnace_pressure',
    onUpdate({ player, params }) {
      if (player.passiveOverdriveTimer > 0) {
        player.momentum =
          player.redlineHeat > 0 || (player.skillRanks.r_pas_key ?? 0) > 0
            ? 1
            : player.passiveOverdriveTimer / params.decayTime;
      }
    },
    shieldBonus: (p) => 15 * (p.skillRanks.r_pas_1 ?? 0),
    rechargeRate: (p) => (p.momentum >= 0.5 || p.passiveOverdriveTimer > 0 ? 0.32 : 0.18),
    // Furnace Pressure thickens Raigo's hull: +5 permanent max HP per level (heals the gained amount too).
    onLevelUp({ player, params }) {
      const bonus = Math.round(params.levelUpMaxHpBonus ?? 0);
      if (bonus <= 0) return;
      player.baseMaxHp += bonus;
      player.maxHp += bonus;
      player.hp = Math.min(player.maxHp, player.hp + bonus);
    },
  },
  momentum: momentumPassive,
  keen_sight: keenSightPassive,
  prism_chamber: prismChamberPassive,
  shadow_echo: shadowEchoPassive,
  refractive_overheat: refractiveOverheatPassive,
} as const satisfies Record<string, PassiveBehavior>;

export function getPassiveBehavior(id: string): PassiveBehavior {
  return (PASSIVE_BEHAVIORS as Record<string, PassiveBehavior>)[id] ?? momentumPassive;
}
