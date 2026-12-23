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

export interface WeaponShadowEchoContext extends WeaponCombatPort {
  world: WeaponWorld;
  x: number;
  y: number;
  z: number;
  angle: number;
  damage: number;
  areaMult: number;
  critChance: number;
  critMultiplier: number;
  procCoeff: number;
  color: number;
  coreColor: number;
}

export interface WeaponBehavior {
  /** Whether auto-fire waits until a target is inside `reach` and the player is not dashing. */
  readonly requiresTargetInRange?: boolean;
  /** True for windup weapons that commit `attackCounter` and Blood Overcharge on swing delivery. */
  readonly defersAttackCommit?: boolean;
  /** True when this weapon's launched enemies should run maul-flight collision checks. */
  readonly launchesEnemyCollisions?: boolean;
  /** Optional audio cue played when previewing this weapon's character. */
  readonly previewSound?: SimEventType;
  onEcho?(world: WeaponWorld, port: WeaponCombatPort, angle: number, power: number): void;
  /** Fires a Shadow Echo ghost's weapon action from an arbitrary ghost position. */
  onShadowEcho?(ctx: WeaponShadowEchoContext): void;
  onUpdate?(ctx: WeaponUpdateContext): void;
  /** Per-tick alternate-world pools that belong to this weapon (e.g. curving shurikens). */
  updateAltWorld?(world: WeaponWorld, dt: number): void;
  onFire(ctx: WeaponFireContext): void;
  onBlock?(ctx: WeaponBlockContext): void;
  onDamage?(ctx: WeaponDamageContext): void;
  onCollision?(ctx: WeaponCollisionContext): void;
  /** Per-projectile movement hook called before position integration collision checks. */
  onProjectileUpdate?(world: WeaponWorld, proj: Projectile, dt: number): void;
  /** Per-projectile hit hook called after damage resolves. */
  onProjectileHit?(
    world: WeaponWorld,
    proj: Projectile,
    enemy: Enemy,
    dirX: number,
    dirY: number,
    isCrit: boolean,
    damage: number,
    port: WeaponCombatPort,
  ): void;
  /** Per-projectile kill hook called after a lethal hit. */
  onProjectileKill?(world: WeaponWorld, enemy: Enemy, port: WeaponCombatPort): void;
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

export type PrismFacetId = 0 | 1 | 2;

export interface MirrorLensState {
  active: boolean;
  id: number;
  x: number;
  y: number;
  /** Unit normal perpendicular to the lens pane (faces the player's aim). */
  nx: number;
  ny: number;
  /** Unit tangent along the lens pane. */
  tx: number;
  ty: number;
  halfWidth: number;
  life: number;
  maxLife: number;
  flashTimer: number;
  playerCooldown: number;
  speedBoost: number;
  /** Optional mutation states: Prism Dome circular cage & Mirror Orbit revolving lens. */
  isDome?: boolean;
  isOrbit?: boolean;
  orbitAngle?: number;
  orbitRadius?: number;
}

export interface PrismWireState {
  active: boolean;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  life: number;
  maxLife: number;
  tickTimer: number;
  damage: number;
}

export interface PrismNodeState {
  active: boolean;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  cooldown: number;
  facet: PrismFacetId;
}

export interface PrismDecoyState {
  active: boolean;
  x: number;
  y: number;
  angle: number;
  life: number;
  maxLife: number;
  flashTimer: number;
}

export interface PrismMineState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facet: PrismFacetId;
  timer: number;
  maxTimer: number;
  radius: number;
  damage: number;
  spin: number;
}

/**
 * Capability port implemented by the Prism-Lock Rifle so abilities, combat
 * systems, physics, renderer, and HUD query Kyoka cleanly without concrete casts.
 */
export interface PrismWeaponPort extends WeaponBehavior {
  readonly isPrismWeapon: true;
  readonly lenses: readonly MirrorLensState[];
  readonly mines: readonly PrismMineState[];
  readonly wires?: readonly PrismWireState[];
  readonly nodes?: readonly PrismNodeState[];
  readonly decoy?: PrismDecoyState;
  getPrismCharges?(): number;
  getOverclockHeat?(): number;
  getFacet(): PrismFacetId;
  getAmmo(): number;
  getMaxAmmo(): number;
  isReloading(): boolean;
  getReloadProgress(): number;
  getTriadTimer(): number;
  getActiveLensCount(): number;
  getShiftFlash(): number;
  getParryTimer(): number;
  getCorridorActive(): boolean;
  triggerPrismShift(world: WeaponWorld, port: WeaponCombatPort, angle: number): void;
  plantMirrorLens(world: WeaponWorld, angle: number): void;
  onProjectileStep?(
    world: WeaponWorld,
    proj: Projectile,
    oldX: number,
    oldY: number,
    port: WeaponCombatPort,
  ): void;
  onProjectileWall?(world: WeaponWorld, proj: Projectile, port: WeaponCombatPort): boolean;
  onPillarHit?(
    world: WeaponWorld,
    proj: Projectile,
    pillar: PillarState,
    dx: number,
    dy: number,
  ): void;
  interceptEnemyShot?(
    world: WeaponWorld,
    ep: import('./types').EnemyProjectile,
    oldX: number,
    oldY: number,
    acquireBolt?: () => Projectile | null,
  ): 'none' | 'inverted' | 'parried';
  getEnemyShotSpeedMult?(x: number, y: number): number;
  onEnemyPassThrough?(world: WeaponWorld, enemy: Enemy, oldX: number, oldY: number, port: WeaponCombatPort): void;
  onPlayerPassThrough?(world: WeaponWorld, oldX: number, oldY: number): void;
  reset(): void;
}

export function isPrismWeapon(behavior: WeaponBehavior | undefined): behavior is PrismWeaponPort {
  return !!behavior && 'isPrismWeapon' in behavior && behavior.isPrismWeapon === true;
}
