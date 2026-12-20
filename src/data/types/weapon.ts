export type WeaponKind = 'slash' | 'arrow';

export type WeaponTag =
  | 'slash'
  | 'arrow'
  | 'melee'
  | 'ranged'
  | 'vacuum'
  | 'orbit'
  | 'split'
  | 'echo'
  | 'launch'
  | 'crit'
  | 'ricochet'
  | 'pierce'
  | 'volley'
  | 'ember'
  | 'mark'
  | 'item'
  | 'lightning'
  | 'bleed'
  | 'defense'
  | 'ability';

export interface WeaponStats {
  damage: number;
  cooldown: number;
  range: number;
  projectileSpeed: number;
  projectileCount: number;
  spreadAngle: number;
  area: number;
  duration: number;
  pierce: number;
  knockbackXY: number;
  knockbackZ: number;
  /** Total critical-hit chance as a fraction; values above 1.0 roll higher crit tiers (see weaponStats). */
  critChance: number;
  critMultiplier: number;
  magnetRadius: number;
  moveSpeedMult: number;
  damageReduction: number;
  /** 0..0.9 — scales down enemy-inflicted displacement (shoves, pulls, launches) on the player. */
  displacementResist: number;
  maxHpBonus: number;
  abilityCooldownMult: number;
}

export interface WeaponProjectileProfile {
  radius: number;
  collisionScale: number;
  trailInterval: number;
  arcWidth: number;
  spawnOffset: number;
  echoRadius: number;
  mirrorRadius: number;
}

export interface WeaponAnimationProfile {
  attackDuration: number;
}

export interface WeaponConfig {
  id: string;
  name: string;
  kind: WeaponKind;
  description: string;
  color: number;
  coreColor: number;
  stats: WeaponStats;
  projectile: WeaponProjectileProfile;
  animation: WeaponAnimationProfile;
  tags: WeaponTag[];
}
