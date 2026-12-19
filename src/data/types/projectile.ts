import type { Enemy } from './enemy';
import type { WeaponKind, WeaponTag } from './weapon';

export interface Projectile {
  body: Enemy | null;
  uppercut: boolean;
  bounces: number;
  refreshed: boolean;
  id: number;
  active: boolean;
  kind: WeaponKind;
  x: number;
  y: number;
  z: number;
  startX: number;
  startY: number;
  vx: number;
  vy: number;
  angle: number;
  baseAngle: number;
  speed: number;
  radius: number;
  collisionScale: number;
  trailInterval: number;
  arcWidth: number;
  damage: number;
  critChance: number;
  critMultiplier: number;
  knockbackXY: number;
  knockbackZ: number;
  pierceLeft: number;
  ricochetLeft: number;
  life: number;
  maxLife: number;
  color: number;
  coreColor: number;
  alpha: number;
  scale: number;
  isEcho: boolean;
  isSplitChild: boolean;
  isAbility: boolean;
  hasSplit: boolean;
  orbitActive: boolean;
  orbitAngle: number;
  orbitRadius: number;
  orbitSpeed: number;
  orbitRadialSpeed: number;
  swingIndex: number;
  vacuumMode: boolean;
  impactPopMode: boolean;
  emberMode: boolean;
  isChargedShot: boolean;
  /** Over-Pierce Refraction spirit shard: curves toward the nearest enemy every frame. */
  homing: boolean;
  frostMode: boolean;
  bindingMode: boolean;
  chargeBlastRadius: number;
  tags: WeaponTag[];
  /** Fixed-capacity hit tracking (no Set allocation per frame) */
  hitIds: Int32Array;
  hitCount: number;
  trailX: Float32Array;
  trailY: Float32Array;
  trailCount: number;
  trailTimer: number;
}

export interface EnemyProjectile {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  life: number;
  maxLife: number;
  color: number;
  /** Seconds remaining frozen in place by Rift Pendulum; while > 0 the bolt does not move, age, or hit. */
  stallTimer: number;
  /** Seconds remaining slowed by Brass Hourglass time dilation. */
  slowTimer: number;
  slowMult: number;
}

export interface DelayedSlash {
  active: boolean;
  timer: number;
  x: number;
  y: number;
  z: number;
  angle: number;
  kind: WeaponKind;
  damage: number;
  radius: number;
  speed: number;
  life: number;
  area: number;
  knockbackXY: number;
  knockbackZ: number;
  pierce: number;
  critChance: number;
  critMultiplier: number;
  swingIndex: number;
  vacuumMode: boolean;
  impactPopMode: boolean;
  orbitActive: boolean;
}

export interface SkyArrow {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vz: number;
  radius: number;
  damage: number;
  critChance: number;
  critMultiplier: number;
  isFinal: boolean;
  color: number;
  delay: number;
  slowDuration: number;
  burnDuration: number;
  implodePull: boolean;
}
