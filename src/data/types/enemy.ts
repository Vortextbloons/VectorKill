export type EliteModifierId = 'none' | 'armored' | 'explosive' | 'warded' | 'stormbound';

export type EnemyDeathKind = 'launch' | 'bisect' | 'shatter';

export interface EnemyMovementBehavior {
  kind: 'chase' | 'skirmish' | 'flank';
  preferredRange?: number;
}

export interface EnemyAttackBehavior {
  kind: 'none' | 'dash' | 'slam' | 'ranged' | 'hazard';
  cooldown?: number;
  windup?: number;
  duration?: number;
  recover?: number;
  radius?: number;
  speedMult?: number;
  triggerRange?: number;
  minTriggerRange?: number;
  projectileSpeed?: number;
  projectileDamage?: number;
  projectileColor?: number;
  projectileCount?: number;
  spread?: number;
  hazardCount?: number;
  hazardSpacing?: number;
  hazardStagger?: number;
}

export interface EnemyAppearanceProfile {
  bodyColor: number;
  accentColor: number;
  outlineColor: number;
  heightScale: number;
  widthScale: number;
  strokeWidth: number;
  headRadius: number;
  headAccessory: 'none' | 'horns_side' | 'horns_up' | 'hood_orb' | 'visor' | 'halo';
  shoulderBar?: boolean;
  showHpBarWhenDamaged?: boolean;
}

export interface EnemySpawnProfile {
  cost: number;
  minMinutes: number;
  baseWeight: number;
  weightRampPerMin: number;
  weightRampDelayMin: number;
  weightRampCap: number;
}

export interface EnemyDeathProfile {
  preferredKind: EnemyDeathKind;
  baseDuration: number;
}

export interface EnemyLootProfile {
  xpValue: number;
}

export interface EnemyArchetype {
  id: string;
  name: string;
  maxHp: number;
  speed: number;
  radius: number;
  damage: number;
  knockbackResist: number;
  movement: EnemyMovementBehavior;
  attack: EnemyAttackBehavior;
  appearance: EnemyAppearanceProfile;
  spawn: EnemySpawnProfile;
  death: EnemyDeathProfile;
  loot: EnemyLootProfile;
  boss?: BossEncounter;
}

export interface BossEncounter {
  earliestSeconds: number;
  playerLevel: number;
  fallbackSeconds: number;
  phases: readonly BossPhase[];
}

export interface BossPhase {
  name: string;
  healthThreshold: number;
  attacks: readonly EnemyAttackBehavior[];
}

export interface EliteModifierConfig {
  id: Exclude<EliteModifierId, 'none'>;
  name: string;
  hpMult: number;
  speedMult: number;
  scaleMult: number;
  damageMult: number;
  xpMult: number;
  armorDamageReduction: number;
  explosionRadius: number;
  explosionDamage: number;
  ringColor: number;
  guard?: { reduction: number; duration: number; opening: number };
  storm?: { cooldown: number; windup: number; radius: number; damage: number };
}

/** Capacity of each enemy's pooled bleed ring buffer (practical infinity; overflow refreshes the soonest-expiring stack). */
export const MAX_BLEED_STACKS = 64;

export interface Enemy {
  id: number;
  active: boolean;
  archetypeId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  hp: number;
  maxHp: number;
  radius: number;
  speed: number;
  damage: number;
  xpValue: number;
  knockbackResist: number;
  isElite: boolean;
  eliteModifier: EliteModifierId;
  hitFlashTimer: number;
  state: 'alive' | 'dying';
  deathTimer: number;
  deathMaxTime: number;
  deathKind: EnemyDeathKind;
  deathSplitAngle: number;
  hitRecoilTimer: number;
  hitRecoilDirX: number;
  hitRecoilDirY: number;
  squash: number;
  spawnPopTimer: number;
  bounced: boolean;
  spinAngle: number;
  spinSpeed: number;
  facingX: number;
  facingY: number;
  stridePhase: number;
  /** Used by onEnemyLaunch / onEnemyLanding hooks (e.g. Seismic Anvil) */
  launchAoeDamage: number;
  launchAoeRadius: number;
  /** Bleed DoT state: max remaining stack duration (derived), tick cadence, strongest single application, per-stack bonus, packed per-stack remaining durations */
  bleedTimer: number;
  bleedTickTimer: number;
  bleedBaseDps: number;
  bleedStackBonus: number;
  bleedStacks: number;
  bleedDurations: Float32Array;
  /** Burn DoT state: shared timer refreshed on apply, tick cadence, strongest single application, stack count */
  burnTimer: number;
  burnTickTimer: number;
  burnDps: number;
  burnStacks: number;
  /** Ruin Mark state */
  markedTimer: number;
  /** Slow state */
  slowTimer: number;
  /** AI state timers */
  aiTimer: number;
  aiPhase: 'chase' | 'windup' | 'action' | 'recover';
  attackIndex: number;
  bossPhase: number;
  modifierTimer: number;
  guardAngle: number;
  aimX: number;
  aimY: number;
  spawnDelay: number;
  lastHitByPlayer: boolean;
  wallSlamCooldown: number;
  alpha: number;
}
