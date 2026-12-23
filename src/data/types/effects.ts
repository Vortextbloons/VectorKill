import type { Enemy, EnemyDeathKind } from './enemy';
import type { WeaponKind } from './weapon';

export type DamageSource =
  | 'projectile'
  | 'ability'
  | 'dot'
  | 'shatter'
  | 'chain_lightning'
  | 'landing_aoe'
  | 'brazier'
  | 'crossfire'
  | 'elite_blast'
  | 'shrine'
  | 'wall_slam'
  | 'radial_burst'
  | 'snare'
  | 'revive';

export interface DamageRequest {
  source: DamageSource;
  target: Enemy;
  baseDamage: number;
  dirX: number;
  dirY: number;
  fromPlayer: boolean;
  canCrit: boolean;
  critChance?: number;
  critMultiplier?: number;
  bonusCritChance?: number;
  dmgMultiplier?: number;
  isLongshot?: boolean;
  isExecute?: boolean;
  knockbackXY?: number;
  knockbackZ?: number;
  color?: number;
  coreColor?: number;
  preferredDeathKind?: EnemyDeathKind;
  applySourceModifiers: boolean;
  applyTargetModifiers: boolean;
  triggerOnHitHooks: boolean;
  triggerOnKillHooks: boolean;
  triggerPassiveHit: boolean;
  showDamageNumber: boolean;
  isWallSlam?: boolean;
  /**
   * RoR2-style proc coefficient (default 1.0 for primary hits): this hit may spawn
   * child procs only while >= 0.15, and each child multiplies this value by its own
   * factor (see data/procScaling.ts). Always written by createDamageRequest.
   */
  procCoeff?: number;
  /**
   * Raw crit tier of the originating hit, propagated through secondary procs so
   * their onKill hooks scale by the tier that spawned them (damage is not re-rolled).
   * The full-passive +1 is applied exactly once, in CombatHooks context acquisition.
   */
  inheritedCritTier?: number;
  /** True for Gale Step dash-pass damage (Skybreaker crits airborne targets on dash strikes). */
  isDashStrike?: boolean;
  emitHitVfx?: boolean;
  emitHitEvent?: boolean;
  forceCritDisplay?: boolean;
  /** Split-Reed Whistle micro-echo: rolls procs but cannot fracture into more echoes. */
  isMicroEcho?: boolean;
}

export interface DamageResult {
  applied: boolean;
  finalDamage: number;
  isCrit: boolean;
  /** Rolled critical tier (0 = no crit, 1 = 100%+ chance, 2 = 200%+, ... uncapped). */
  critTier: number;
  killed: boolean;
  knockbackXY: number;
  knockbackZ: number;
  /** Effective (full-passive boosted) proc coefficient this hit carried into its hooks. */
  procCoeff: number;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  life: number;
  maxLife: number;
  size: number;
  endSize: number;
  color: number;
  alpha: number;
  drag: number;
  kind: 'spark' | 'ring' | 'dust' | 'shard' | 'slashLine' | 'ember' | 'lightning';
  angle: number;
  spin: number;
  additive: boolean;
  tx?: number;
  ty?: number;
  tz?: number;
}

export interface DamageNumber {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  value: number;
  isCrit: boolean;
  /** Critical tier for coloring/scaling the number; 0 when not a crit. */
  critTier: number;
  isHeal: boolean;
  isWallSlam: boolean;
  /** Enemy id for short-window ordinary-hit merging; 0 = unowned (never merged). */
  enemyId: number;
  life: number;
  maxLife: number;
  scale: number;
}

export interface GroundDecal {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  color: number;
  alpha: number;
  life: number;
  maxLife: number;
  kind: 'ink' | 'scorch' | 'rubble' | 'snare';
  angle: number;
}

export interface Telegraph {
  casterId: number;
  active: boolean;
  x: number;
  y: number;
  radius: number;
  timer: number;
  duration: number;
  color: number;
  damage: number;
  kind:
    | 'brute_slam'
    | 'enemy_spawn'
    | 'elite_blast'
    | 'elite_chill'
    | 'null_field'
    | 'enemy_hazard'
    | 'player_slam'
    | 'brazier_blast'
    | 'starfall'
    | 'snare_ring';
}

export interface StormCoil {
  active: boolean;
  id: number;
  x: number;
  y: number;
  dropZ: number;
  life: number;
  maxLife: number;
  triggerCooldown: number;
  pulseFlashTimer: number;
  hitRadius: number;
  blastRadius: number;
  damage: number;
  bobPhase: number;
  spawnOrder: number;
  /** Content item id that planted this coil (used for proc-bridge attribution). */
  sourceItemId: string;
}

export interface BloodOrb {
  active: boolean;
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  healAmount: number;
  life: number;
  maxLife: number;
  bobPhase: number;
  magnetized: boolean;
  spawnOrder: number;
}

export interface TimeGhost {
  active: boolean;
  id: number;
  x: number;
  y: number;
  angle: number;
  abilityKind: string;
  slot: 0 | 1;
  timer: number;
  duration: number;
  powerMult: number;
  slowRadius: number;
  spawnOrder: number;
}

export interface MirrorSilhouette {
  active: boolean;
  id: number;
  x: number;
  y: number;
  angle: number;
  life: number;
  maxLife: number;
  damageMult: number;
  reflectMult: number;
  flashTimer: number;
  attackPoseTimer: number;
  spawnOrder: number;
}

/** Pooled delayed micro-echo spawned by Split-Reed Whistle. */
export interface MicroEcho {
  active: boolean;
  id: number;
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirY: number;
  targetId: number;
  timer: number;
  damage: number;
  procCoeff: number;
  critTier: number;
  kind: WeaponKind;
  color: number;
}
