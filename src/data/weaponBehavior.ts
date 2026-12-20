import type { SimEventType } from '../engine/Events';
import type { World } from '../engine/world/World';
import type { AbilityProjectileOptions } from './abilities/types';
import type { DamageRequest, DamageResult, Enemy, PillarState, Projectile } from './types';

/** Narrow combat operations exposed to weapon behaviors (no concrete engine classes). */
export interface WeaponCombatPort {
  fireProjectile: (
    x: number,
    y: number,
    z: number,
    angle: number,
    swingIndex: number,
    isEcho?: boolean,
    isAbility?: boolean,
    override?: AbilityProjectileOptions,
    ray?: boolean,
  ) => Projectile | null;
  spawnVolleyArrow: (angleOffset: number, damageMult: number) => void;
  applyDamage: (req: DamageRequest, proj?: Projectile | null, out?: DamageResult) => DamageResult;
  dealRadialBurst: (
    x: number,
    y: number,
    radius: number,
    damage: number,
    color: number,
    excludeId?: number,
    kbXY?: number,
    kbZ?: number,
    skipRing?: boolean,
  ) => void;
  clearSwing: (projId: number) => void;
  consumeBloodOvercharge: (angle: number) => number;
}

export interface WeaponFireContext extends WeaponCombatPort {
  world: World;
  angle: number;
  bloodStacks: number;
  bloodDmgMult: number;
  bloodSizeMult: number;
}

export interface WeaponUpdateContext extends WeaponCombatPort {
  world: World;
  dt: number;
}

export interface WeaponBlockContext {
  world: World;
  amount: number;
  broken: boolean;
  dx: number;
  dy: number;
  dealRadialBurst: WeaponCombatPort['dealRadialBurst'];
}

export interface WeaponDamageContext {
  world: World;
  enemy: Enemy;
  damage: number;
  killed: boolean;
}

export interface WeaponCollisionContext {
  world: World;
  enemy: Enemy;
  other: Enemy | null;
  dx: number;
  dy: number;
  pillar?: PillarState;
}

export interface WeaponBehavior {
  /** Whether auto-fire waits until a target is inside `reach` and the player is not dashing. */
  readonly requiresTargetInRange?: boolean;
  /** True for windup weapons that commit `attackCounter` and Blood Overcharge on swing delivery. */
  readonly defersAttackCommit?: boolean;
  /** Optional audio cue played when previewing this weapon's character. */
  readonly previewSound?: SimEventType;
  onUpdate?(ctx: WeaponUpdateContext): void;
  onFire(ctx: WeaponFireContext): void;
  onBlock?(ctx: WeaponBlockContext): void;
  onDamage?(ctx: WeaponDamageContext): void;
  onCollision?(ctx: WeaponCollisionContext): void;
  shotSpeed?(x: number, y: number): number;
  reach?(world: World): number;
}

export type RamCrashKind = 'none' | 'wall' | 'pillar' | 'brute' | 'elite' | 'boss';

/**
 * Capability port implemented by furnace-style maul weapons so Forge abilities
 * interact through a narrow, checked contract instead of casting to a concrete class.
 */
export interface ForgeWeaponPort extends WeaponBehavior {
  readonly isForgeWeapon: true;
  beginRam(world: World, chainEligible: boolean): { ramId: number; shield: number };
  recordRamCarry(world: World, pressureGain: number): void;
  markRamCrash(kind?: RamCrashKind): void;
  isRamCrashed(): boolean;
  getRamCrashKind(): RamCrashKind;
  getRamId(): number;
  getRamCarried(): number;
  isRamChained(): boolean;
  addRamDriftStack(): number;
  getRamDriftStacks(): number;
  armRamEmpoweredSwing(): void;
  armPiledriver(x: number, y: number, rank: number): void;
  recordPinnedForCarry(world: World, ramId: number): void;
  releaseCarriedPins(world: World): void;
  leaveSlipstream(x: number, y: number, radius: number, life: number, rank: number): void;
  detonateSlagAt(world: World, enemy: Enemy): void;
  triggerAnvilResonance(world: World, x: number, y: number): void;
  addPressure(world: World, amount: number): void;
  consumeRamShield(): number;
  triggerRedirectWindow(): void;
  deployBastion(x: number, y: number, radius: number, duration: number): void;
  isBastionActive(): boolean;
  collapseBastionEarly(world: World): boolean;
}

export function isForgeWeapon(behavior: WeaponBehavior | undefined): behavior is ForgeWeaponPort {
  return !!behavior && 'isForgeWeapon' in behavior && behavior.isForgeWeapon === true;
}
