import type { ItemRarity } from './item';
import type { ShrineKind } from './map';
import type { ChestRevealStage, RunPhase } from './progression';

export interface HudChoice {
  id: string;
  name: string;
  description: string;
  locksOut?: string;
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
  locksOut?: string;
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
  keyLabel: string;
  description: string;
  charges: number;
  maxCharges: number;
  flashing: boolean;
  cooldownLeft: number;
  cooldownMax: number;
  accentHex: string;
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
  recentRewards: readonly HudChoice[];
  shieldHp: number;
  shieldMax: number;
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
  activeChestRarity: ItemRarity | null;
  chestRevealStage: ChestRevealStage;
  /** How many chest cards are face-up so far (0 while sealed). */
  chestRevealCount: number;
  activeMutations: HudActiveUpgrade[];
  activeItems: HudActiveUpgrade[];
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
