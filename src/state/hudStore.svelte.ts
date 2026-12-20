import type { HudSnapshot } from '../data/types';

export interface GameIntentHandlers {
  startGame: (characterId: string) => void;
  openCharacterSelect: () => void;
  closeCharacterSelect: () => void;
  previewCharacter: (characterId: string) => void;
  pickUpgrade: (id: string) => void;
  revealChest: () => void;
  triggerAbility: (slot: 0 | 1) => void;
  toggleSkillTree: () => void;
  toggleCharacterSheet: () => void;
  unlockSkill: (nodeId: string) => void;
  togglePause: () => void;
  restart: () => void;
  returnToTitle: () => void;
  toggleMute: () => void;
  /** Virtual touch-stick deflection in screen space (x right, y down, -1..1). */
  setMoveVector: (x: number, y: number) => void;
}

const initialSnapshot: HudSnapshot = {
  phase: 'TITLE',
  characterId: 'kensei',
  characterName: 'Kensei',
  weaponName: 'Kinetic Slash',
  passiveName: 'Momentum',
  passiveShortLabel: 'Mom',
  passiveAccentHex: '#38bdf8',
  passiveOverdrive: false,
  hp: 80,
  maxHp: 80,
  xp: 0,
  xpToNext: 18,
  level: 1,
  recentRewards: [],
  shieldHp: 0,
  shieldMax: 0,
  elapsedSeconds: 0,
  kills: 0,
  eliteKills: 0,
  nextChestKills: 20,
  prevChestKills: 0,
  momentum: 0,
  skillPoints: 0,
  skillTreeName: 'Ronin Mastery',
  skillTreeOriginName: 'Ronin Core',
  skillTreeOriginX: 500,
  skillTreeOriginY: 68,
  totalSkillPointsInvested: 0,
  totalSkillPointsMax: 38,
  skillBranches: [],
  abilities: [
    {
      id: 'gale_step',
      slot: 0,
      name: 'Gale Step',
      keyLabel: 'SPACE',
      description: '3-charge wind dash with brief i-frames and wind-burst AoE.',
      charges: 3,
      maxCharges: 3,
      flashing: false,
      cooldownLeft: 0,
      cooldownMax: 4.5,
      accentHex: '#38bdf8',
    },
    {
      id: 'tempest_draw',
      slot: 1,
      name: 'Tempest Draw',
      keyLabel: 'E',
      description: 'Massive 360° iaijutsu AoE shockwave.',
      charges: 1,
      maxCharges: 1,
      flashing: false,
      cooldownLeft: 0,
      cooldownMax: 6.8,
      accentHex: '#f43f5e',
    },
  ],
  isItemChest: false,
  activeChestRarity: null,
  chestRevealStage: 'none',
  chestRevealCount: 0,
  activeMutations: [],
  activeItems: [],
  stats: {
    damage: 20,
    attackRate: 2.0,
    dpsEstimate: 44,
    critChance: 0.1,
    critMultiplier: 2.0,
    projectileCount: 1,
    pierce: 3,
    area: 1,
    range: 275,
    projectileSpeed: 600,
    knockbackXY: 220,
    knockbackZ: 70,
    moveSpeed: 310,
    magnetRadius: 120,
    damageReduction: 0,
    displacementResist: 0,
    abilityCooldownMult: 1,
    phoenixCooldown: 0,
    hasPhoenix: false,
  },
  pendingChoices: [],
  muted: false,
  bestTimeSeconds: 0,
  bestKills: 0,
  wavePhase: 'burst',
  nextEliteSeconds: 0,
  enemyLevel: 1,
  difficultyLabel: '',
  boss: null,
  nextBoss: null,
  damageDealt: 0,
  pillarsBroken: 0,
  zoneId: 'courtyard',
  zoneName: 'Sovereign Courtyard',
  zoneAccentHex: '#ef4444',
  wrathBuffSeconds: 0,
  slipstreamSeconds: 0,
  mapHalfWidth: 2800,
  mapHalfHeight: 2800,
  playerX: 0,
  playerY: 0,
  playerFacingAngle: 0,
  shrineDots: [],
  eliteDots: [],
  chestDots: [],
  brazierDots: [],
  shrinesActivated: 0,
};

let snapshot = $state<HudSnapshot>({ ...initialSnapshot });
let handlers: GameIntentHandlers | null = null;

export const hudStore = {
  get state(): HudSnapshot {
    return snapshot;
  },

  registerHandlers(next: GameIntentHandlers | null): void {
    handlers = next;
  },

  applySnapshot(next: HudSnapshot): void {
    snapshot = next;
  },

  startGame(characterId = 'kensei'): void {
    handlers?.startGame(characterId);
  },

  openCharacterSelect(): void {
    handlers?.openCharacterSelect();
  },

  closeCharacterSelect(): void {
    handlers?.closeCharacterSelect();
  },

  previewCharacter(characterId: string): void {
    handlers?.previewCharacter(characterId);
  },

  pickUpgrade(id: string): void {
    handlers?.pickUpgrade(id);
  },

  revealChest(): void {
    handlers?.revealChest();
  },

  triggerAbility(slot: 0 | 1): void {
    handlers?.triggerAbility(slot);
  },

  toggleSkillTree(): void {
    handlers?.toggleSkillTree();
  },

  toggleCharacterSheet(): void {
    handlers?.toggleCharacterSheet();
  },

  unlockSkill(nodeId: string): void {
    handlers?.unlockSkill(nodeId);
  },

  togglePause(): void {
    handlers?.togglePause();
  },

  restart(): void {
    handlers?.restart();
  },

  returnToTitle(): void {
    handlers?.returnToTitle();
  },

  toggleMute(): void {
    handlers?.toggleMute();
  },

  setMoveVector(x: number, y: number): void {
    handlers?.setMoveVector(x, y);
  },
};

export function formatRunTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
