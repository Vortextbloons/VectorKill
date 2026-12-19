export type RunPhase =
  | 'TITLE'
  | 'CHARACTER_SELECT'
  | 'PLAYING'
  | 'LEVEL_UP'
  | 'CHEST'
  | 'SKILL_TREE'
  | 'CHARACTER_SHEET'
  | 'PAUSED'
  | 'GAME_OVER';

export type EliteModifierId = 'none' | 'armored' | 'explosive';

export type ItemRarity = 'common' | 'rare' | 'legendary';

export type ChestSource = 'kill_threshold' | 'elite' | 'shrine';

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
  critChance: number;
  critMultiplier: number;
  magnetRadius: number;
  moveSpeedMult: number;
  damageReduction: number;
  maxHpBonus: number;
  abilityCooldownMult: number;
}

export interface WeaponConfig {
  id: string;
  name: string;
  kind: WeaponKind;
  description: string;
  color: number;
  coreColor: number;
  stats: WeaponStats;
  tags: WeaponTag[];
}

export interface AbilityConfig {
  id: string;
  slot: 0 | 1;
  name: string;
  keyLabel: string;
  description: string;
  cooldown: number;
  maxCharges: number;
  accentHex: string;
  accentColor: number;
  kind: 'gale_step' | 'tempest_draw' | 'vault_backstep' | 'starfall_volley';
}

export interface CharacterPassiveConfig {
  id: 'momentum' | 'keen_sight';
  name: string;
  shortLabel: string;
  description: string;
  accentHex: string;
  accentColor: number;
  /** Max additive move speed multiplier at full meter */
  maxSpeedBonus: number;
  /** Max additive attack rate multiplier at full meter */
  maxAttackRateBonus: number;
  /** Bonus crit chance when passive state is active / maxed */
  maxCritBonus: number;
  /** Seconds to ramp from 0 -> 1 */
  buildTime: number;
  /** Seconds to decay from 1 -> 0 */
  decayTime: number;
  /** Minimum distance (world px) for Yumi's Longshot bonus */
  longshotRange?: number;
  /** Longshot additive damage bonus */
  longshotDamageBonus?: number;
}

export interface CharacterConfig {
  id: string;
  name: string;
  title: string;
  description: string;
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
  accentHex: string;
  passive: CharacterPassiveConfig;
  abilities: [AbilityConfig, AbilityConfig];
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
  /** Ranged enemy fields (Acolyte) */
  preferredRange?: number;
  attackCooldown?: number;
  attackWindup?: number;
  projectileSpeed?: number;
  projectileDamage?: number;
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
  /** Used by Seismic Anvil item to deal AoE on landing after launch */
  launchAoeDamage: number;
  launchAoeRadius: number;
  /** Bleed DoT state (Crimson Needle item) */
  bleedTimer: number;
  bleedTickTimer: number;
  bleedDps: number;
  bleedStacks: number;
  /** Ruin Mark state (Mark of Ruin mutation) */
  markedTimer: number;
  /** Snare slow state (Yumi Snare Trap keystone) */
  slowTimer: number;
  /** AI state timers for Striker dashes, Brute slams, Acolyte shots, and spawn telegraphs */
  aiTimer: number;
  aiPhase: 'chase' | 'windup' | 'action' | 'recover';
  aimX: number;
  aimY: number;
  spawnDelay: number;
  lastHitByPlayer: boolean;
  wallSlamCooldown: number;
  alpha: number;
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
}

export interface Projectile {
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
}

export interface Chest {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rarity: ItemRarity;
  source: ChestSource;
  bobPhase: number;
  spawnTime: number;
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
  /** Optional end point for jagged lightning bolts (relative to x,y,z) */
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
  kind: 'brute_slam' | 'enemy_spawn' | 'elite_blast' | 'player_slam' | 'brazier_blast' | 'starfall' | 'snare_ring';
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

export interface AbilityRuntimeState {
  id: string;
  charges: number;
  maxCharges: number;
  cooldownLeft: number;
  cooldownMax: number;
  flashTimer: number;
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
  baseMaxHp: number;
  radius: number;
  facingX: number;
  facingY: number;
  facingAngle: number;
  stridePhase: number;
  speedRatio: number;
  /** Generic passive meter (0..1): Momentum for Kensei, Focus for Yumi */
  momentum: number;
  passiveOverdriveTimer: number;
  /** Active dash burst state (Gale Step / Vault Backstep) */
  dashTimer: number;
  dashDuration: number;
  dashDirX: number;
  dashDirY: number;
  dashSpeed: number;
  dashTrailTimer: number;
  dashKind: '' | 'gale_step' | 'vault_backstep';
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
  pendingChests: ItemRarity[];
  skillPoints: number;
  unlockedSkills: string[];
  /** Item runtime counters (zero alloc) */
  staticCharge: number; // 0..1 Static Anklet
  critHealCounter: number; // Vampiric Knot
  phoenixCooldown: number; // Phoenix Ember
  magnetRadius: number;
  moveSpeed: number;
  slipstreamTimer: number;
  wrathBuffTimer: number;
  currentZoneId: string;
  abilities: [AbilityRuntimeState, AbilityRuntimeState];
}

export interface ActiveUpgrade {
  id: string;
  stacks: number;
}

export interface HudChoice {
  id: string;
  name: string;
  description: string;
  kind: 'mutation' | 'item';
  isMutation: boolean;
  rarity?: ItemRarity;
  synergyHint?: string;
  tags: string[];
  accentColor: string;
  stacks: number;
  maxStacks: number;
}

export interface HudActiveUpgrade {
  id: string;
  name: string;
  description: string;
  synergyHint?: string;
  stacks: number;
  maxStacks: number;
  tags: string[];
  isMutation: boolean;
  rarity?: ItemRarity;
  accentColor: string;
}

export interface HudComputedStats {
  damage: number;
  attackRate: number;
  dpsEstimate: number;
  critChance: number;
  critMultiplier: number;
  projectileCount: number;
  pierce: number;
  area: number;
  range: number;
  projectileSpeed: number;
  knockbackXY: number;
  knockbackZ: number;
  moveSpeed: number;
  magnetRadius: number;
  damageReduction: number;
  abilityCooldownMult: number;
  phoenixCooldown: number;
  hasPhoenix: boolean;
}

export interface HudAbilityState {
  id: string;
  slot: 0 | 1;
  name: string;
  keyLabel: string;
  description: string;
  charges: number;
  maxCharges: number;
  cooldownLeft: number;
  cooldownMax: number;
  accentHex: string;
}

export interface HudSkillNode {
  id: string;
  branchId: string;
  tier: 0 | 1 | 2;
  name: string;
  description: string;
  isKeystone: boolean;
  unlocked: boolean;
  canUnlock: boolean;
  prereqId?: string;
  accentHex: string;
}

export interface HudSkillBranch {
  id: string;
  name: string;
  accentHex: string;
  nodes: HudSkillNode[];
}

export interface HudMinimapPoint {
  x: number;
  y: number;
  rarity?: ItemRarity;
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
  weaponName: string;
  passiveName: string;
  passiveShortLabel: string;
  passiveAccentHex: string;
  passiveOverdrive: boolean;
  hp: number;
  maxHp: number;
  xp: number;
  xpToNext: number;
  level: number;
  elapsedSeconds: number;
  kills: number;
  eliteKills: number;
  nextChestKills: number;
  prevChestKills: number;
  momentum: number;
  skillPoints: number;
  skillTreeName: string;
  skillBranches: HudSkillBranch[];
  abilities: [HudAbilityState, HudAbilityState];
  isItemChest: boolean;
  activeChestRarity: ItemRarity | null;
  activeMutations: HudActiveUpgrade[];
  activeItems: HudActiveUpgrade[];
  stats: HudComputedStats;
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
