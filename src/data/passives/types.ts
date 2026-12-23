import type { DamageSource, Enemy, PassiveParams, PlayerState, Projectile } from '../types';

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

/** Content-owned lifecycle context for character combat reactions. */
export interface CharacterCombatHookContext {
  enemy: Enemy;
  player: PlayerState;
  source: DamageSource;
  isCrit: boolean;
  color: number;
  weaponDamage: number;
  /** Engine-supplied content action: fires the character's prism conduit reaction. */
  triggerPrismConduit: (x: number, y: number, z: number, color: number, baseDamage: number) => void;
}

export interface CharacterStatusHookContext {
  enemy: Enemy;
  player: PlayerState;
  status: 'burn' | 'bleed';
  color: number;
  weaponDamage: number;
  triggerPrismConduit: (x: number, y: number, z: number, color: number, baseDamage: number) => void;
}

export interface PassiveBehavior {
  shieldBonus?: (player: PlayerState) => number;
  rechargeRate?: (player: PlayerState) => number;
  id: string;
  /** Content-owned reaction fired after a rolled player critical hit. */
  onPlayerCrit?: (ctx: CharacterCombatHookContext) => void;
  /** Content-owned reaction fired whenever a burn/bleed status is applied. */
  onStatusApplied?: (ctx: CharacterStatusHookContext) => void;
  onUpdate?: (ctx: PassiveContext, moveMagnitude: number, dt: number) => void;
  getAbilityCooldownRate?: (ctx: PassiveContext) => number;
  getStatBonuses?: (ctx: PassiveContext, out: PassiveStatBonuses) => void;
  onBeforeProjectileHit?: (ctx: PassiveContext, proj: Projectile, enemy: Enemy, out: PassiveHitModifier) => void;
  onProjectileCrit?: (ctx: PassiveContext) => void;
  /** Fired once per level gained, before the level-up heal is applied. */
  onLevelUp?: (ctx: PassiveContext) => void;
}
