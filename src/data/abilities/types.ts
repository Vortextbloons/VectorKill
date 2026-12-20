import type { AbilityParams, DamageRequest, Enemy, Projectile, WeaponStats } from '../types';
import type { World } from '../../engine/world/World';

export interface AbilityProjectileOptions {
  damage: number;
  area: number;
  radius: number;
  speed: number;
  life: number;
  knockbackXY: number;
  knockbackZ: number;
  pierce: number;
  critChance: number;
  critMultiplier: number;
  procCoeff?: number;
  color?: number;
  coreColor?: number;
  isChargedShot?: boolean;
  chargeBlastRadius?: number;
}

export interface AbilityContext {
  world: World;
  slot: 0 | 1;
  params: AbilityParams;
  stats: WeaponStats;
  aimAngle: number;
  nearest: Enemy | null;
  clearDashHits: () => void;
  hasDashHit: (enemyId: number) => boolean;
  recordDashHit: (enemyId: number) => void;
  fireProjectile: (
    x: number,
    y: number,
    z: number,
    angle: number,
    swingIndex: number,
    isEcho: boolean,
    isAbility: boolean,
    override?: AbilityProjectileOptions,
  ) => Projectile | null;
  applyDamage: (req: DamageRequest) => { killed: boolean; finalDamage: number; isCrit: boolean; critTier: number };
  dealRadialBurst: (
    x: number,
    y: number,
    radius: number,
    damage: number,
    color: number,
    excludeId: number,
    kbXY?: number,
    kbZ?: number,
    skipRing?: boolean,
  ) => void;
  getKnockbackSign: () => number;
  getAbilityAccentColor: (defaultColor: number) => number;
}

export interface AbilityBehavior {
  id: string;
  canCast?: (w: World) => boolean;
  /** Optional early-recast hook invoked before checking or spending a charge. */
  tryRecast?: (ctx: AbilityContext) => boolean;
  onCast: (ctx: AbilityContext) => void;
  onDashMove?: (world: World, moveX: number, moveY: number, dt: number) => void;
  onDashTick?: (ctx: AbilityContext, x: number, y: number, dirX: number, dirY: number) => void;
  onDashEnd?: (ctx: AbilityContext, x: number, y: number, dirX: number, dirY: number) => void;
  onChargeTick?: (ctx: AbilityContext, dt: number, progress: number) => void;
  onChargeRelease?: (ctx: AbilityContext) => void;
  onTimeGhostReplay?: (ctx: AbilityContext, x: number, y: number, angle: number, powerMult: number) => void;
}
