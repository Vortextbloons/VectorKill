import type { Enemy, PassiveParams, PlayerState, Projectile } from '../types';

export interface PassiveStatBonuses {
  attackRateBonus: number;
  moveSpeedBonus: number;
  critBonus: number;
}

export interface PassiveHitModifier {
  damageBonus: number;
  critBonus: number;
  isLongshot: boolean;
}

export interface PassiveContext {
  player: PlayerState;
  params: PassiveParams;
  markStatsDirty: () => void;
}

export interface PassiveBehavior {
  shieldBonus?: (player: PlayerState) => number;
  rechargeRate?: (player: PlayerState) => number;
  id: string;
  onUpdate?: (ctx: PassiveContext, moveMagnitude: number, dt: number) => void;
  getAbilityCooldownRate?: (ctx: PassiveContext) => number;
  getStatBonuses?: (ctx: PassiveContext, out: PassiveStatBonuses) => void;
  onBeforeProjectileHit?: (
    ctx: PassiveContext,
    proj: Projectile,
    enemy: Enemy,
    out: PassiveHitModifier,
  ) => void;
  onProjectileCrit?: (ctx: PassiveContext) => void;
  /** Fired once per level gained, before the level-up heal is applied. */
  onLevelUp?: (ctx: PassiveContext) => void;
}
