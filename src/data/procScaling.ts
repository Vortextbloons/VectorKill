import type { DamageSource } from './types';

/**
 * RoR2-style proc coefficients: the single rule that replaces boolean cascade bans.
 *
 * Every DamageRequest carries a procCoeff (default 1.0 for primary weapon hits).
 * A hit may spawn further procs only while its coefficient is at/above the floor,
 * and every spawned proc multiplies its parent's coefficient by its own factor:
 *   child = parent * own   (e.g. 1.0 primary -> 0.5 lightning -> 0.3 shatter -> stops)
 * Because the series is geometric it always terminates in a few generations, so
 * items never need killDepth/source bans — they check canProc(ctx.procCoeff) once.
 */
export const PROC_COEFF_DEFAULT = 1.0;
/** Below this an effect stops cascading (its damage still applies, it just spawns nothing). */
export const PROC_COEFF_FLOOR = 0.15;
/** Full-passive (Momentum/Focus/Pressure) amplification of the effective coefficient. */
export const PROC_COEFF_FULL_PASSIVE_BONUS = 1.5;
/** Per-jump decay inside one chain-lightning cast. */
export const CHAIN_HOP_DECAY = 0.85;

/**
 * This source's own coefficient factor when spawned by a parent proc.
 * Tuned by trigger frequency: wall slams and generic radial bursts fire
 * constantly in launch/AoE builds so they sit low; the Phoenix revive blast
 * (once per hundreds of kills, while dying) is the rarest damage event in a
 * run and earns a stronger-than-primary cascade.
 */
export const SOURCE_PROC_COEFF: Record<DamageSource, number> = {
  projectile: 1.0,
  ability: 0.7,
  shatter: 0.6,
  chain_lightning: 0.5,
  landing_aoe: 0.5,
  brazier: 0.5,
  shrine: 0.5,
  wall_slam: 0.55,
  radial_burst: 0.5,
  elite_blast: 0.6,
  crossfire: 0,
  snare: 0.5,
  dot: 0.35,
  revive: 1.1,
};

/** Normalize any stored coefficient: undefined/NaN -> 1.0, clamped to [0, 1.5]. */
export function normalizeProcCoeff(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return PROC_COEFF_DEFAULT;
  return Math.max(0, Math.min(1.5, value));
}

/** Coefficient carried by a request (requests built by hand may omit it -> primary 1.0). */
export function procCoeffOf(req: { procCoeff?: number }): number {
  return normalizeProcCoeff(req.procCoeff);
}

/** True while a hit at this coefficient may still cascade into child procs. */
export function canProc(coeff: number | undefined): boolean {
  return normalizeProcCoeff(coeff) >= PROC_COEFF_FLOOR;
}

/** Child coefficient for a proc spawned by `parent` with its own factor (default 0.5). */
export function childProcCoeff(parent: number | undefined, own = 0.5): number {
  return normalizeProcCoeff(parent) * normalizeProcCoeff(own);
}

/** Optional-stochastic proc roll for future binary effects (existing hooks are deterministic). */
export function rollProc(coeff: number | undefined, roll = Math.random()): boolean {
  return canProc(coeff) && roll < Math.min(1, normalizeProcCoeff(coeff));
}

/**
 * Effective coefficient after full-passive amplification: while Momentum/Focus/
 * Pressure is full, every item proc you trigger carries 50% more coefficient
 * (capped at 1.0, so primaries are unchanged but secondaries gain a generation).
 */
export function boostedProcCoeff(coeff: number | undefined, isFullPassive: boolean): number {
  const base = normalizeProcCoeff(coeff);
  if (!isFullPassive || base <= 0) return base;
  // Primaries and rare >1.0 procs keep their coefficient; the boost only lifts
  // diminished secondaries toward (never past) primary strength.
  if (base >= PROC_COEFF_DEFAULT) return base;
  return Math.min(PROC_COEFF_DEFAULT, base * PROC_COEFF_FULL_PASSIVE_BONUS);
}

/**
 * Crit tier seen by proc scaling: a proc that already crit at full passive
 * counts one tier higher ("+1 guaranteed crit tier on procs"), so chasing
 * 200%+ crit while in Flow/Focus/Pressure transforms every cascade.
 */
export function procCritTier(rawTier: number, isFullPassive: boolean): number {
  const tier = Math.max(0, Math.round(rawTier));
  return tier > 0 && isFullPassive ? tier + 1 : tier;
}

/** Multiplier for proc counts/magnitudes: tier 1 = 1x, tier 2 = 2x, tier 0 (no crit) = 1x. */
export function critProcScale(effectiveTier: number): number {
  return Math.max(1, Math.round(effectiveTier));
}

/** Airborne check shared by Seismic Anvil, Lead Weight, Skybreaker, Catalyst Core:
 *  launched/floating enemies qualify — including Zero-G Biwa floaters (floatTime !== 0)
 *  even on the first frame before their z has risen past the threshold. */
export function isAirborne(enemy: { z: number; floatTime?: number }): boolean {
  return enemy.z > 8 || (enemy.floatTime ?? 0) !== 0;
}
