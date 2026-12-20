import type { WeaponStats } from './types';

export interface CombatStatSummary {
  attackRate: number;
  avgCritMult: number;
  dpsEstimate: number;
}

/**
 * Shared attack-rate and expected-DPS derivation used by both live HUD snapshots
 * and character-select previews so numbers never drift between views.
 */
export function deriveCombatSummary(stats: WeaponStats): CombatStatSummary {
  const attackRate = 1 / Math.max(0.01, stats.cooldown);
  const avgCritMult = 1 + stats.critChance * (stats.critMultiplier - 1);
  const dpsEstimate = stats.damage * stats.projectileCount * attackRate * avgCritMult;
  return { attackRate, avgCritMult, dpsEstimate };
}
