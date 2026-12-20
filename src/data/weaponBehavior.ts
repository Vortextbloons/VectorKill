import type { SimEventType } from '../engine/Events';
import type { WeaponWorld } from '../engine/world/WorldPorts';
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
    procCoeff?: number,
  ) => void;
  clearSwing: (projId: number) => void;
  commitAttack: (angle: number) => number;
}

export interface WeaponFireContext extends WeaponCombatPort {
  world: WeaponWorld;
  angle: number;
  bloodStacks: number;
  bloodDmgMult: number;
  bloodSizeMult: number;
}

export interface WeaponUpdateContext extends WeaponCombatPort {
  world: WeaponWorld;
  dt: number;
}

export interface WeaponBlockContext {
  world: WeaponWorld;
  amount: number;
  broken: boolean;
  dx: number;
  dy: number;
  dealRadialBurst: WeaponCombatPort['dealRadialBurst'];
}

export interface WeaponDamageContext {
  world: WeaponWorld;
  enemy: Enemy;
  damage: number;
  killed: boolean;
}

export interface WeaponCollisionContext {
  world: WeaponWorld;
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
  onEcho?(world: WeaponWorld, port: WeaponCombatPort, angle: number, power: number): void;
  onUpdate?(ctx: WeaponUpdateContext): void;
  onFire(ctx: WeaponFireContext): void;
  onBlock?(ctx: WeaponBlockContext): void;
  onDamage?(ctx: WeaponDamageContext): void;
  onCollision?(ctx: WeaponCollisionContext): void;
  shotSpeed?(x: number, y: number): number;
  reach?(world: WeaponWorld): number;
}

export type RamCrashKind = 'none' | 'wall' | 'pillar' | 'brute' | 'elite' | 'boss';

/**
 * Capability port implemented by furnace-style maul weapons so Forge abilities
 * interact through a narrow, checked contract instead of casting to a concrete class.
 */
export interface ForgeWeaponPort extends WeaponBehavior {
  readonly isForgeWeapon: true;
  beginRam(world: WeaponWorld, chainEligible: boolean): { ramId: number; shield: number };
  recordRamCarry(world: WeaponWorld, pressureGain: number): void;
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
  recordPinnedForCarry(world: WeaponWorld, ramId: number): void;
  releaseCarriedPins(world: WeaponWorld): void;
  leaveSlipstream(x: number, y: number, radius: number, life: number, rank: number): void;
  detonateSlagAt(world: WeaponWorld, enemy: Enemy): void;
  triggerAnvilResonance(world: WeaponWorld, x: number, y: number): void;
  addPressure(world: WeaponWorld, amount: number): void;
  consumeRamShield(): number;
  triggerRedirectWindow(): void;
  deployBastion(x: number, y: number, radius: number, duration: number): void;
  deployConveyor(x: number, y: number, angle: number, length: number, width: number, duration: number, rank: number): void;
  deploySmeltingPit(x: number, y: number, radius: number, duration: number, rank: number): void;
  getBastionMode(): 'ring' | 'conveyor' | 'pit';
  launchHarpoon(world: WeaponWorld, angle: number, rank: number): void;
  beginTetherTow(world: WeaponWorld, angle: number, rank: number): { x: number; y: number; radius: number; sign: number };
  getTetherAnchor(): { active: boolean; x: number; y: number; radius: number; sign: number };
  endTetherTow(): void;
  ventOverpressure(world: WeaponWorld): void;
  isThrownMaulOut(): boolean;
  isBastionActive(): boolean;
  collapseBastionEarly(world: WeaponWorld): boolean;
}

export function isForgeWeapon(behavior: WeaponBehavior | undefined): behavior is ForgeWeaponPort {
  return !!behavior && 'isForgeWeapon' in behavior && behavior.isForgeWeapon === true;
}
