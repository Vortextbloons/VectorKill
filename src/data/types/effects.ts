import type { Enemy, EnemyDeathKind } from './enemy';

export type DamageSource =
  | 'projectile'
  | 'ability'
  | 'dot'
  | 'chain_lightning'
  | 'landing_aoe'
  | 'brazier'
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
  emitHitVfx?: boolean;
  emitHitEvent?: boolean;
  forceCritDisplay?: boolean;
}

export interface DamageResult {
  applied: boolean;
  finalDamage: number;
  isCrit: boolean;
  killed: boolean;
  knockbackXY: number;
  knockbackZ: number;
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
  isHeal: boolean;
  isWallSlam: boolean;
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
  active: boolean;
  x: number;
  y: number;
  radius: number;
  timer: number;
  duration: number;
  color: number;
  damage: number;
  kind: 'brute_slam' | 'enemy_spawn' | 'elite_blast' | 'enemy_hazard' | 'player_slam' | 'brazier_blast' | 'starfall' | 'snare_ring';
}
