import type { ItemRarity } from './item';
import type { ShrineKind } from './map';
import type { ChestRevealStage, RunPhase } from './progression';

export interface HudChoice {
  id: string;
  name: string;
  description: string;
  category?: 'weapon' | 'passive' | 'ability' | 'universal';
  slotBadge?: string;
  kind: 'mutation' | 'item';
  isMutation: boolean;
  rarity?: ItemRarity;
  synergyHint?: string;
  tags: string[];
  accentColor: string;
  stacks: number;
  maxStacks: number;
  infinite?: boolean;
}

export interface HudActiveUpgrade {
  id: string;
  name: string;
  description: string;
  slotBadge?: string;
  synergyHint?: string;
  stacks: number;
  maxStacks: number;
  infinite?: boolean;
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
  displacementResist: number;
  abilityCooldownMult: number;
  phoenixCooldown: number;
  hasPhoenix: boolean;
}

export interface HudAbilityState {
  id: string;
  slot: 0 | 1;
  name: string;
  iconId: string;
  keyLabel: string;
  description: string;
  charges: number;
  maxCharges: number;
  flashing: boolean;
  cooldownLeft: number;
  cooldownMax: number;
  accentHex: string;
}

export type HudBuffIcon =
  | 'flame'
  | 'wind'
  | 'zap'
  | 'swords'
  | 'crosshair'
  | 'timer'
  | 'sparkles'
  | 'shield'
  | 'snowflake'
  | 'anchor'
  | 'activity'
  | 'ban';

export interface HudBuffDefinition {
  id: string;
  name: string;
  icon: HudBuffIcon;
  accentHex: string;
  kind: 'buff' | 'ready' | 'debuff';
  /** Nominal duration used to scale the drain bar; 0 for untimed ready procs. */
  duration: number;
}

export interface HudBuff {
  id: string;
  name: string;
  icon: HudBuffIcon;
  accentHex: string;
  kind: 'buff' | 'ready' | 'debuff';
  /** Remaining seconds for timed effects, null for binary ready procs. */
  secondsLeft: number | null;
  /** 0..1 remaining fraction for the drain bar (1 for ready procs). */
  fraction: number;
}

export type PassiveGaugeKind = 'chevrons' | 'reticle' | 'furnace' | 'prism' | 'echo' | 'thermal';

export interface PassiveHudSpec {
  title: string;
  activeTitle: string;
  /** Skill-node icon glyph id reused for the passive signet. */
  icon: string;
  gauge: PassiveGaugeKind;
  states: {
    building: string;
    holding: string;
    decaying: string;
    idle: string;
    active: string;
  };
  /** One-line explanation shown in the character sheet. */
  tip: string;
}

export interface HudSkillNode {
  id: string;
  branchId: string;
  tier: 0 | 1 | 2 | 3;
  name: string;
  description: string;
  shape: 'origin' | 'minor' | 'major' | 'keystone';
  isKeystone: boolean;
  rank: number;
  maxRank: number;
  currentEffect: string;
  nextEffect: string;
  unlocked: boolean;
  maxed: boolean;
  canUnlock: boolean;
  prereqIds: string[];
  prereqMode: 'any' | 'all';
  x: number;
  y: number;
  accentHex: string;
}

export interface HudSkillBranch {
  id: string;
  name: string;
  slotLabel: string;
  accentHex: string;
  investedPoints: number;
  maxPoints: number;
  nodes: HudSkillNode[];
}

export interface HudMinimapPoint {
  x: number;
  y: number;
  rarity?: ItemRarity;
  opening?: boolean;
}

export interface HudSynergy {
  id: string;
  name: string;
  description: string;
  accentA: string;
  accentB: string;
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
  passiveId: string;
  passiveName: string;
  passiveAccentHex: string;
  passiveActiveTitle: string;
  passiveOverdrive: boolean;
  /** Remaining timed overdrive seconds (0 when Flow State is sustained by movement/standing). */
  passiveOverdriveSeconds: number;
  /** 1 = filling, -1 = decaying, 0 = holding. */
  passiveTrend: 1 | 0 | -1;
  recentRewards: readonly HudChoice[];
  shieldHp: number;
  shieldMax: number;
  shieldRecharging: boolean;
  shieldDelaySeconds: number;
  /** Raigo Meltdown redline heat (0..1). */
  redlineHeat: number;
  /** Optional Kyoka Prism-Lock magazine / facet readout. */
  prismFacet?: 0 | 1 | 2;
  prismAmmo?: number;
  prismMaxAmmo?: number;
  prismReloadProgress?: number;
  prismReloading?: boolean;
  prismTriadSeconds?: number;
  prismActiveLenses?: number;
  /** Optional Kensei Shadow Echo beat count (0..2). */
  shadowEchoCount?: number;
  /** Optional Kyoka Refractive Overheat readout. */
  thermalHeat?: number;
  thermalOverheated?: boolean;
  thermalBand?: 0 | 1 | 2;
  thermalBandLockSeconds?: number;
  thermalSupercharged?: boolean;
  /** Active loadout selection ids for character sheet / HUD sync. */
  loadout?: {
    weapon: string;
    passive: string;
    ability1: string;
    ability2: string;
  };
  buffs: readonly HudBuff[];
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
  skillTreeOriginName: string;
  skillTreeOriginX: number;
  skillTreeOriginY: number;
  totalSkillPointsInvested: number;
  totalSkillPointsMax: number;
  skillBranches: HudSkillBranch[];
  abilities: [HudAbilityState, HudAbilityState];
  isItemChest: boolean;
  mutationRollMode: 'new' | 'upgrade' | null;
  activeChestRarity: ItemRarity | null;
  chestRevealStage: ChestRevealStage;
  /** How many chest cards are face-up so far (0 while sealed). */
  chestRevealCount: number;
  activeMutations: HudActiveUpgrade[];
  activeItems: HudActiveUpgrade[];
  /** Active visual resonances formed by paired mutations, items, and skills. */
  activeSynergies: HudSynergy[];
  stats: HudComputedStats;
  pendingChoices: HudChoice[];
  muted: boolean;
  bestTimeSeconds: number;
  bestKills: number;
  wavePhase: 'lull' | 'burst';
  nextEliteSeconds: number;
  enemyLevel: number;
  difficultyLabel: string;
  boss: {
    name: string;
    phase: number;
    phaseName: string;
    phaseCount: number;
    phaseBreaks: number[];
    health: number;
    arriving: boolean;
    color: string;
  } | null;
  nextBoss: {
    name: string;
    earliestSeconds: number;
    requiredLevel: number;
    arrivalSeconds: number;
  } | null;
  damageDealt: number;
  highestHitDealt: number;
  damageTaken: number;
  highestHitTaken: number;
  healingDone: number;
  hitsLanded: number;
  critHits: number;
  hitsTaken: number;
  bossKills: number;
  revivesUsed: number;
  pillarsBroken: number;
  zoneId: string;
  zoneName: string;
  zoneAccentHex: string;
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
