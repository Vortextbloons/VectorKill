export type RunPhase = 'TITLE' | 'PLAYING' | 'LEVEL_UP' | 'PAUSED' | 'GAME_OVER';

export type EliteModifierId = 'none' | 'armored' | 'explosive';

export type WeaponTag =
  | 'slash'
  | 'melee'
  | 'vacuum'
  | 'orbit'
  | 'split'
  | 'echo'
  | 'launch'
  | 'crit';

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
  critChance: number;
  critMultiplier: number;
  magnetRadius: number;
  moveSpeedMult: number;
}

export interface WeaponConfig {
  id: string;
  name: string;
  description: string;
  color: number;
  coreColor: number;
  stats: WeaponStats;
  tags: WeaponTag[];
}

export interface CharacterConfig {
  id: string;
  name: string;
  title: string;
  description: string;
  passiveName: string;
  passiveDescription: string;
  weaponId: string;
  maxHp: number;
  moveSpeed: number;
  radius: number;
  magnetRadius: number;
  bodyColor: number;
  outlineColor: number;
  headbandColor: number;
  headbandTipColor: number;
  accentColor: number;
  /** Passive ramp while moving: max additive move speed multiplier */
  momentumMaxSpeedBonus: number;
  /** Passive ramp while moving: max additive attack rate multiplier */
  momentumMaxAttackRateBonus: number;
  /** Seconds of continuous movement to reach full momentum */
  momentumBuildTime: number;
  /** Seconds to decay from full momentum to zero when stopped */
  momentumDecayTime: number;
}

export interface EnemyArchetype {
  id: string;
  name: string;
  cost: number;
  minMinutes: number;
  maxHp: number;
  speed: number;
  radius: number;
  damage: number;
  xpValue: number;
  knockbackResist: number;
  bodyColor: number;
  accentColor: number;
  outlineColor: number;
  heightScale: number;
  widthScale: number;
  slamRadius?: number;
  slamCooldown?: number;
  slamWindup?: number;
  dashSpeedMult?: number;
  dashCooldown?: number;
  dashWindup?: number;
  dashDuration?: number;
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
}

export interface PillarConfig {
  id: number;
  x: number;
  y: number;
  radius: number;
  height: number;
  maxHp: number;
}

export interface MapConfig {
  id: string;
  name: string;
  width: number;
  height: number;
  halfWidth: number;
  halfHeight: number;
  tileSize: number;
  palette: {
    voidBg: number;
    floorBase: number;
    floorAlt: number;
    gridLine: number;
    gridAccent: number;
    borderGlow: number;
    borderCore: number;
    cornerLantern: number;
    pillarSideA: number;
    pillarSideB: number;
    pillarTop: number;
    pillarAccent: number;
    pillarCrack: number;
    rubble: number;
  };
  pillars: PillarConfig[];
}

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
  bounced: boolean;
  spinAngle: number;
  spinSpeed: number;
  facingX: number;
  facingY: number;
  stridePhase: number;
  /** Used by Impact Pop to deal AoE on landing after launch */
  launchAoeDamage: number;
  launchAoeRadius: number;
  /** AI state timers for Striker dashes, Brute slams, and spawn telegraphs */
  aiTimer: number;
  aiPhase: 'chase' | 'windup' | 'action' | 'recover';
  spawnDelay: number;
  /** Last weapon swing/projectile id that hit this enemy (for wall-slam bookkeeping) */
  lastHitByPlayer: boolean;
  wallSlamCooldown: number;
  alpha: number;
}

export interface Projectile {
  id: number;
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  angle: number;
  baseAngle: number;
  speed: number;
  radius: number;
  arcWidth: number;
  damage: number;
  critChance: number;
  critMultiplier: number;
  knockbackXY: number;
  knockbackZ: number;
  pierceLeft: number;
  life: number;
  maxLife: number;
  color: number;
  coreColor: number;
  alpha: number;
  scale: number;
  isEcho: boolean;
  isSplitChild: boolean;
  hasSplit: boolean;
  orbitActive: boolean;
  orbitAngle: number;
  orbitRadius: number;
  orbitSpeed: number;
  orbitRadialSpeed: number;
  swingIndex: number;
  vacuumMode: boolean;
  impactPopMode: boolean;
  tags: WeaponTag[];
  /** Fixed-capacity hit tracking (no Set allocation per frame) */
  hitIds: Int32Array;
  hitCount: number;
  trailX: Float32Array;
  trailY: Float32Array;
  trailCount: number;
  trailTimer: number;
}

export interface DelayedSlash {
  active: boolean;
  timer: number;
  x: number;
  y: number;
  z: number;
  angle: number;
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

export interface XpGem {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  value: number;
  tier: number;
  magnetized: boolean;
  spawnOrder: number;
  bobPhase: number;
  isChest: boolean;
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
  kind: 'spark' | 'ring' | 'dust' | 'shard' | 'slashLine' | 'ember';
  angle: number;
  spin: number;
  additive: boolean;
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
  kind: 'ink' | 'scorch' | 'rubble';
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
  kind: 'brute_slam' | 'enemy_spawn' | 'elite_blast' | 'player_slam';
}

export interface PillarState {
  id: number;
  x: number;
  y: number;
  radius: number;
  height: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  hitFlashTimer: number;
  shakeTimer: number;
}

export interface PlayerState {
  characterId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  radius: number;
  facingX: number;
  facingY: number;
  facingAngle: number;
  stridePhase: number;
  speedRatio: number;
  momentum: number; // 0..1
  invulnTimer: number;
  hitFlashTimer: number;
  attackPoseTimer: number;
  attackPoseAngle: number;
  weaponCooldownTimer: number;
  attackCounter: number;
  xp: number;
  xpToNext: number;
  level: number;
  pendingLevelUps: number;
  pendingMutationChests: number;
  magnetRadius: number;
  moveSpeed: number;
}

export interface ActiveUpgrade {
  id: string;
  stacks: number;
}

export interface HudChoice {
  id: string;
  name: string;
  description: string;
  isMutation: boolean;
  tags: string[];
  accentColor: string;
  stacks: number;
  maxStacks: number;
}

export interface HudActiveMutation {
  id: string;
  name: string;
  stacks: number;
  tags: string[];
  isMutation: boolean;
  accentColor: string;
}

export interface HudSnapshot {
  phase: RunPhase;
  characterId: string;
  characterName: string;
  hp: number;
  maxHp: number;
  xp: number;
  xpToNext: number;
  level: number;
  elapsedSeconds: number;
  kills: number;
  eliteKills: number;
  momentum: number;
  isMutationChest: boolean;
  activeMutations: HudActiveMutation[];
  pendingChoices: HudChoice[];
  muted: boolean;
  bestTimeSeconds: number;
  bestKills: number;
  wavePhase: 'lull' | 'burst';
  nextEliteSeconds: number;
  damageDealt: number;
  pillarsBroken: number;
}
