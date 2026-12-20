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

/**
 * Critical tiers scale without a cap: every full 100% of total crit chance is one
 * guaranteed tier, and the fractional remainder is the chance at one more tier.
 * So 99% is a 99% shot at tier 1, 150% always lands tier 1 with a 50% shot at
 * tier 2, 200% always lands tier 2, 350% is tier 3 plus a 50% shot at tier 4, etc.
 * Expected tier therefore equals total chance, which keeps DPS linear in crit
 * investment instead of exploding multiplicatively.
 */
export function rollCritTier(totalChance: number, canCrit = true, roll = Math.random()): number {
  if (!canCrit || !(totalChance > 0)) return 0;
  const guaranteed = Math.floor(totalChance + 1e-9);
  const remainder = Math.min(1, Math.max(0, totalChance - guaranteed));
  return guaranteed + (remainder > 1e-9 && roll < remainder ? 1 : 0);
}

/** Damage multiplier for a rolled tier: tier N adds N copies of the crit-damage bonus. */
export function critTierDamageMultiplier(tier: number, critMultiplier: number): number {
  if (tier <= 0) return 1;
  const bonus = Math.max(0, critMultiplier - 1);
  return 1 + tier * bonus;
}

/** Fully guaranteed tiers from a total chance (fractional remainder excluded). */
export function guaranteedCritTier(totalChance: number): number {
  return Math.max(0, Math.floor(totalChance + 1e-9));
}

/**
 * Tier colors cycle so arbitrarily high tiers stay visually distinct in kind:
 * yellow -> orange -> red -> fuchsia -> violet -> sky, then repeats while the
 * exclamation count and damage-number scale keep growing with the tier.
 */
export const CRIT_TIER_COLORS = [0xfef08a, 0xfb923c, 0xfb7185, 0xe879f9, 0xa78bfa, 0x7dd3fc] as const;

export function getCritTierColor(tier: number): number {
  if (tier <= 0) return CRIT_TIER_COLORS[0];
  return CRIT_TIER_COLORS[(tier - 1) % CRIT_TIER_COLORS.length]!;
}
