import type { ItemRarity } from './item';
import type { ShrineKind } from './map';
import type { ChestRevealStage, RunPhase } from './progression';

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
