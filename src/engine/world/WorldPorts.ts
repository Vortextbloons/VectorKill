import type {
  BrazierState,
  DamageNumber,
  Enemy,
  EnemyProjectile,
  GroundDecal,
  MapConfig,
  MirrorSilhouette,
  Particle,
  PassiveParams,
  PillarState,
  PlayerState,
  Projectile,
  Telegraph,
  WeaponConfig,
  WeaponStats,
} from '../../data/types';
import type { SkillMechanics } from '../../data/types';
import type { WeaponBehavior } from '../../data/weaponBehavior';
import type { EventQueue } from '../Events';
import type { GameRng } from '../rng';
import type { SpatialHash } from '../SpatialHash';

/** Entities and pools a weapon/ability simulation reads or returns to. */
export interface WorldEntityPort {
  readonly enemies: Enemy[];
  readonly activeEnemyCount: number;
  readonly enemyProjectiles: EnemyProjectile[];
  readonly activeEnemyProjectileCount: number;
  readonly projectiles: Projectile[];
  readonly activeProjectileCount: number;
  readonly mirrorSilhouettes: MirrorSilhouette[];
  readonly activeMirrorSilhouetteCount: number;
  readonly pillars: PillarState[];
  readonly braziers: BrazierState[];
  readonly map: MapConfig;
  readonly spatialHash: SpatialHash;
  readonly queryScratch: Enemy[];
  acquireProjectile(): Projectile | null;
  releaseEnemyProjectile(index: number): void;
  releaseProjectile(index: number): void;
}

/** Presentation-facing simulation feedback accessible to data behaviors. */
export interface WorldEffectPort {
  readonly events: EventQueue;
  addHitStop(duration: number): void;
  addShake(magnitude: number, dirX?: number, dirY?: number): void;
  addScreenFlash(color: number, alpha: number): void;
  acquireDamageNumber(
    x: number,
    y: number,
    z: number,
    value: number,
    isCrit?: boolean,
    isWallSlam?: boolean,
    isHeal?: boolean,
    critTier?: number,
    enemyId?: number,
  ): DamageNumber;
  spawnDecal(
    x: number,
    y: number,
    radius: number,
    color: number,
    kind: GroundDecal['kind'],
    maxLife?: number,
    alpha?: number,
  ): void;
  spawnTelegraph(
    x: number,
    y: number,
    radius: number,
    duration: number,
    color: number,
    kind: Telegraph['kind'],
    damage?: number,
    casterId?: number,
  ): void;
  spawnParticleBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    color: number,
    speedMin: number,
    speedMax: number,
    sizeMin: number,
    sizeMax: number,
    lifeMin: number,
    lifeMax: number,
    gravity?: number,
    kind?: Particle['kind'],
    additive?: boolean,
  ): void;
  spawnRingParticle(
    x: number,
    y: number,
    z: number,
    startRadius: number,
    endRadius: number,
    color: number,
    life?: number,
    additive?: boolean,
  ): void;
  spawnSlashLine(x: number, y: number, z: number, angle: number, length: number, color: number, life?: number): void;
  spawnLightningBolt(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    color?: number,
    life?: number,
  ): void;
}

/** Player stats, build lookups and run totals read by weapon/upgrade behaviors. */
export interface WorldStatsPort {
  readonly player: PlayerState;
  readonly weapon: WeaponConfig;
  readonly weaponBehavior: WeaponBehavior;
  readonly computedWeaponStats: WeaponStats;
  readonly passiveParams: PassiveParams;
  readonly skillMechanics: SkillMechanics;
  readonly kills: number;
  getMutationStacks(id: string): number;
  getItemStacks(id: string): number;
  getSkillRank(id: string): number;
  hasSkill(id: string): boolean;
  recomputeStats(forcePermanent?: boolean): void;
}

/** Minimal world surface needed by pillar/brazier damage helpers. */
export interface ObstacleWorldPort extends WorldEffectPort {
  readonly map: MapConfig;
  pillarsBroken: number;
}

/** Narrow world surface exposed to weapon behaviors and Forge modules. */
export interface WeaponWorld extends WorldEntityPort, WorldEffectPort, WorldStatsPort {
  readonly rng: GameRng;
  readonly prismConduits: readonly {
    active: boolean;
    x: number;
    y: number;
    radius: number;
    life: number;
    maxLife: number;
    procCooldown: number;
    storedCharges: number;
  }[];
  readonly ordnance: import('../../data/ordnanceItems').OrdnanceItems;
  readonly relics: import('../../data/relicItems').RelicItems;
  readonly artsScratch: Enemy[];
  readonly moltenPuddles: {
    active: boolean;
    x: number;
    y: number;
    radius: number;
    life: number;
    maxLife: number;
    tickTimer: number;
    damage: number;
  }[];
  spawnAltWire(
    kind: 'saw' | 'briar' | 'scorch' | 'snap',
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    life: number,
    damage: number,
    color: number,
    width?: number,
    tickInterval?: number,
  ): void;
  spawnMoltenPuddle(x: number, y: number, radius: number, life: number, damage: number): void;
  pillarsBroken: number;
}
