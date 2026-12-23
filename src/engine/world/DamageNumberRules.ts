import type { DamageNumber } from '../../data/types';
import { POOL_DAMAGE_NUMBERS } from './EntityFactories';

/** Rapid ordinary hits on one enemy collapse into a single number for this long after it spawns. */
export const DAMAGE_NUMBER_AGGREGATION_WINDOW = 0.12;

/** Pool pressure at which same-enemy ordinary hits start merging (half the number pool). */
export const DAMAGE_NUMBER_AGGREGATION_THRESHOLD = Math.ceil(POOL_DAMAGE_NUMBERS * 0.5);

/** Crit, wall-slam and heal numbers are always distinct feedback and never aggregate. */
export function isOrdinaryDamageNumber(
  d: Pick<DamageNumber, 'isCrit' | 'isWallSlam' | 'isHeal'>,
): boolean {
  return !d.isCrit && !d.isWallSlam && !d.isHeal;
}

export function isDamageNumberMergeable(d: DamageNumber, enemyId: number): boolean {
  if (enemyId <= 0 || !d.active || d.enemyId !== enemyId || !isOrdinaryDamageNumber(d) || d.life <= 0) {
    return false;
  }
  const age = d.maxLife - d.life;
  return age >= 0 && age <= DAMAGE_NUMBER_AGGREGATION_WINDOW;
}
