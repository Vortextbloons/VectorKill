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
  verdant: boolean;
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
  /** Committed attack sequence (player.attackCounter snapshot at spawn); child spawns inherit it. Spirit Loom anchors at most one arrow per attack. */
  attackId: number;
  vacuumMode: boolean;
  impactPopMode: boolean;
  emberMode: boolean;
  isChargedShot: boolean;
  /** Over-Pierce Refraction spirit shard: curves toward the nearest enemy every frame. */
  homing: boolean;
  /** Boomerang Arc state: pauses at max range and snaps back toward player. */
  boomerangMode: boolean;
  boomerangState: 0 | 1 | 2 | 3;
  boomerangPauseTimer: number;
  boomerangReturnCritBonus: number;
  /** Soul Reaper Overkill Conduit piercing spirit bolt. */
  isOverkillBolt: boolean;
  /** Cascade coefficient this projectile's hits carry: 1.0 primary, diminished for spawned/echo projectiles. */
  procCoeff: number;
  /** Pinball Edge cumulative bounce multipliers (capped); dividing them out restores base values on dash-refresh. */
  pinballDamageMult: number;
  pinballScaleMult: number;
  /** Dawn Lance primary beam tracking for forward pull on completion. */
  isDawnLance: boolean;
  /** Rolling Squall traveling tornado projectile. */
  isSquall: boolean;
  squallTickTimer: number;
  /** Kills scored by this squall/cyclone cast (Chain Draw refunds at 3). */
  squallKills: number;
  bindingMode: boolean;
  chargeBlastRadius: number;
  /** Kyoka Prism-Lock metadata (0 = primer, 1 = detonator, 2 = lance; -1 = non-prism). */
  prismFacet?: -1 | 0 | 1 | 2;
  /** Bitmask of Mirror Lenses this projectile has already refracted through. */
  lensMask?: number;
  /** True for shots spawned by Prism Corridor or Harmonic Echo / Overflow Dump. */
  prismBoosted?: boolean;
  /** Number of enemies this Lance shard has already pierced (for Siege Crystal scaling). */
  prismPierceHits?: number;
  /** Optional angle-bend target id for Tri-Facet Optics Lance redirect. */
  prismCorridorChild?: boolean;
  /** Kensei Gale Shuriken: curving arc projectile steered by player strafing. */
  isShuriken?: boolean;
  curveFactor?: number;
  shurikenSpin?: number;
  shurikenReturning?: boolean;
  shurikenChakram?: boolean;
  shurikenLaunchAngle?: number;
  shurikenOrbitTimer?: number;
  shurikenOrbitAngle?: number;
  shurikenOrbitDone?: boolean;
  shurikenWhipTimer?: number;
  shurikenChakramResetDone?: boolean;
  shurikenChakramPulseTimer?: number;
  shurikenReturnDone?: boolean;
  shurikenPincer?: boolean;
  shurikenSawCd?: number;
  shurikenPaneMask?: number;
  shurikenTriangleBounces?: number;
  shurikenTriangleCd?: number;
  /** Yumi Spirit Repeater crossbow bolt marker for 3-hit Spirit Rupture. */
  isRepeaterBolt?: boolean;
  splinterNeedle?: boolean;
  /** Yumi Backstep Fan peel bolt marker. */
  isBackstepArrow?: boolean;
  /** Yumi Recoil Surf empowered piercing slug marker. */
  isSurfSlug?: boolean;
  /** Raigo Furnace Pilebunker linear concussive blast marker. */
  isPilebunker?: boolean;
  tags: WeaponTag[];
  /** Fixed-capacity hit tracking (no Set allocation per frame) */
  hitIds: Int32Array;
  hitCount: number;
  trailX: Float32Array;
  trailY: Float32Array;
  trailStart: number;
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
  /** Seconds remaining frozen in place by Rift Pendulum or Shutter Freeze; while > 0 the bolt does not move, age, or hit. */
  stallTimer: number;
  /** True when frozen by Shutter Freeze so walking through erases it and shaves Piercing Dawn cooldown. */
  atBorder: boolean;
  grazed: boolean;
  frozenByShutter: boolean;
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
