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

export type ShrineKind = 'wrath' | 'renewal' | 'gale' | 'bounty';

export interface PillarConfig {
  id: number;
  x: number;
  y: number;
  radius: number;
  height: number;
  maxHp: number;
  sideAColor?: number;
  sideBColor?: number;
  topColor?: number;
  accentColor?: number;
}

export interface MapZoneConfig {
  id: string;
  name: string;
  accentHex: string;
  accentColor: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  floorBase: number;
  floorAlt: number;
  gridLine: number;
  gridAccent: number;
  ambientKind: 'ember' | 'firefly' | 'spark' | 'gold' | 'arcane';
}

export interface ToriiGateConfig {
  id: number;
  x: number;
  y: number;
  /** 'x' spans along X axis (blocks north/south road), 'y' spans along Y axis */
  axis: 'x' | 'y';
  span: number;
  height: number;
  color: number;
  accentColor: number;
}

export interface ShrineConfig {
  id: string;
  name: string;
  kind: ShrineKind;
  x: number;
  y: number;
  radius: number;
  chargeTime: number;
  cooldown: number;
  color: number;
  accentHex: string;
}

export interface WindstreamConfig {
  id: number;
  x: number;
  y: number;
  radius: number;
  boostDuration: number;
  cooldown: number;
  color: number;
}

export interface BrazierConfig {
  id: number;
  x: number;
  y: number;
  radius: number;
  maxHp: number;
  blastRadius: number;
  blastDamage: number;
  respawnTime: number;
}

export interface WaterPoolConfig {
  x: number;
  y: number;
  halfW: number;
  halfH: number;
}

export interface MagmaChannelConfig {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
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
  zones: MapZoneConfig[];
  pillars: PillarConfig[];
  toriiGates: ToriiGateConfig[];
  shrines: ShrineConfig[];
  windstreams: WindstreamConfig[];
  braziers: BrazierConfig[];
  waterPools: WaterPoolConfig[];
  magmaChannels: MagmaChannelConfig[];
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
  deathKind: 'launch' | 'bisect' | 'shatter';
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
  kind: 'brute_slam' | 'enemy_spawn' | 'elite_blast' | 'player_slam' | 'brazier_blast';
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
  sideAColor: number;
  sideBColor: number;
  topColor: number;
  accentColor: number;
}

export interface ShrineState {
  id: string;
  name: string;
  kind: ShrineKind;
  x: number;
  y: number;
  radius: number;
  chargeTime: number;
  chargeProgress: number; // 0..1
  cooldown: number;
  cooldownLeft: number;
  color: number;
  accentHex: string;
  pulseTimer: number;
  tickSoundTimer: number;
}

export interface WindstreamState {
  id: number;
  x: number;
  y: number;
  radius: number;
  boostDuration: number;
  cooldown: number;
  cooldownLeft: number;
  color: number;
}

export interface BrazierState {
  id: number;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  blastRadius: number;
  blastDamage: number;
  respawnTime: number;
  respawnLeft: number;
  destroyed: boolean;
  hitFlashTimer: number;
  ignited: boolean;
  igniteTimer: number;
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
  slipstreamTimer: number;
  wrathBuffTimer: number;
  currentZoneId: string;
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

export interface HudMinimapPoint {
  x: number;
  y: number;
}

export interface HudShrineDot {
  id: string;
  kind: ShrineKind;
  x: number;
  y: number;
  ready: boolean;
  progress: number;
  accentHex: string;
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
  zoneId: string;
  zoneName: string;
  zoneAccentHex: string;
  wrathBuffSeconds: number;
  slipstreamSeconds: number;
  mapHalfWidth: number;
  mapHalfHeight: number;
  playerX: number;
  playerY: number;
  playerFacingAngle: number;
  shrineDots: HudShrineDot[];
  eliteDots: HudMinimapPoint[];
  chestDots: HudMinimapPoint[];
  brazierDots: HudMinimapPoint[];
  shrinesActivated: number;
}
