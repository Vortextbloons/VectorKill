import type { CharacterLoadoutSelection, HudSnapshot } from '../data/types';
import type { BenchmarkPresetChoice } from '../engine/Benchmark';
import { readBestScores } from '../engine/ScorePersistence';
import { settingsStore } from '../engine/SettingsStore';
import { setShellPhase } from './phaseStore.svelte';

export interface GameIntentHandlers {
  startGame: (characterId: string, loadout?: Partial<CharacterLoadoutSelection>) => void;
  openCharacterSelect: () => void;
  closeCharacterSelect: () => void;
  previewCharacter: (characterId: string, loadout?: Partial<CharacterLoadoutSelection>) => void;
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
  openSettings: () => void;
  closeSettings: () => void;
  startBenchmark: (choice: BenchmarkPresetChoice) => void;
  cancelBenchmark: () => void;
  /** Virtual touch-stick deflection in screen space (x right, y down, -1..1). */
  setMoveVector: (x: number, y: number) => void;
}

// Placeholder snapshot for the shell/title before the lazy runtime's first push.
// Persisted fields come from their shared owners; gameplay defaults come from
// HudSnapshotBuilder once Game is constructed.
const NO_CHOICES: never[] = [];
const initialBestScores = readBestScores();
const initialSnapshot: HudSnapshot = {
  phase: 'TITLE',
  characterId: 'kensei',
  characterName: 'Kensei',
  weaponName: 'Kinetic Slash',
  passiveId: 'momentum',
  passiveName: 'Momentum',
  passiveAccentHex: '#38bdf8',
  passiveActiveTitle: 'Flow State',
  passiveOverdrive: false,
  passiveOverdriveSeconds: 0,
  passiveTrend: 0,
  recentRewards: NO_CHOICES,
  shieldHp: 0,
  shieldMax: 0,
  shieldRecharging: false,
  shieldDelaySeconds: 0,
  redlineHeat: 0,
  buffs: [],
  hp: 100,
  maxHp: 100,
  xp: 0,
  xpToNext: 5,
  level: 1,
  elapsedSeconds: 0,
  kills: 0,
  eliteKills: 0,
  nextChestKills: 20,
  prevChestKills: 0,
  momentum: 0,
  skillPoints: 0,
  skillTreeName: 'Ronin Mastery',
  skillTreeOriginName: '',
  skillTreeOriginX: 0,
  skillTreeOriginY: 0,
  totalSkillPointsInvested: 0,
  totalSkillPointsMax: 0,
  skillBranches: [],
  abilities: [
    {
      id: 'gale_step',
      slot: 0,
      name: 'Gale Step',
      iconId: 'gale_step',
      keyLabel: 'SPACE',
      description: '',
      charges: 3,
      maxCharges: 3,
      flashing: false,
      cooldownLeft: 0,
      cooldownMax: 1,
      accentHex: '#38bdf8',
    },
    {
      id: 'tempest_draw',
      slot: 1,
      name: 'Tempest Draw',
      iconId: 'tempest_draw',
      keyLabel: 'E',
      description: '',
      charges: 1,
      maxCharges: 1,
      flashing: false,
      cooldownLeft: 0,
      cooldownMax: 1,
      accentHex: '#a78bfa',
    },
  ],
  isItemChest: false,
  mutationRollMode: null,
  activeChestRarity: null,
  chestRevealStage: 'none',
  chestRevealCount: 0,
  activeMutations: [],
  activeItems: [],
  activeSynergies: [],
  stats: {
    damage: 0,
    attackRate: 0,
    dpsEstimate: 0,
    critChance: 0,
    critMultiplier: 1,
    projectileCount: 1,
    pierce: 0,
    area: 1,
    range: 0,
    projectileSpeed: 0,
    knockbackXY: 0,
    knockbackZ: 0,
    moveSpeed: 0,
    magnetRadius: 0,
    damageReduction: 0,
    displacementResist: 0,
    abilityCooldownMult: 1,
    phoenixCooldown: 0,
    hasPhoenix: false,
  },
  pendingChoices: [],
  muted: settingsStore.get().muted,
  bestTimeSeconds: initialBestScores.time,
  bestKills: initialBestScores.kills,
  wavePhase: 'burst',
  nextEliteSeconds: 0,
  enemyLevel: 1,
  difficultyLabel: '',
  boss: null,
  nextBoss: null,
  damageDealt: 0,
  highestHitDealt: 0,
  damageTaken: 0,
  highestHitTaken: 0,
  healingDone: 0,
  hitsLanded: 0,
  critHits: 0,
  hitsTaken: 0,
  bossKills: 0,
  revivesUsed: 0,
  pillarsBroken: 0,
  zoneId: '',
  zoneName: '',
  zoneAccentHex: '#38bdf8',
  mapHalfWidth: 0,
  mapHalfHeight: 0,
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

settingsStore.subscribe((settings) => {
  if (snapshot.muted === settings.muted) return;
  snapshot = { ...snapshot, muted: settings.muted };
});

type Intent = (h: GameIntentHandlers) => void;
const pendingIntents: Intent[] = [];

function dispatch(intent: Intent): void {
  if (handlers) {
    intent(handlers);
    return;
  }
  // Never drop an early click while the runtime/handlers are still booting.
  pendingIntents.push(intent);
}

export const hudStore = {
  get state(): HudSnapshot {
    return snapshot;
  },

  registerHandlers(next: GameIntentHandlers | null): void {
    handlers = next;
    if (!next || pendingIntents.length === 0) return;
    const queued = pendingIntents.splice(0);
    for (let i = 0; i < queued.length; i++) queued[i]!(next);
  },

  applySnapshot(next: HudSnapshot): void {
    snapshot = next;
    setShellPhase(next.phase);
  },

  startGame(characterId = 'kensei', loadout?: Partial<CharacterLoadoutSelection>): void {
    dispatch((h) => h.startGame(characterId, loadout));
  },

  openCharacterSelect(): void {
    dispatch((h) => h.openCharacterSelect());
  },

  closeCharacterSelect(): void {
    dispatch((h) => h.closeCharacterSelect());
  },

  previewCharacter(characterId: string, loadout?: Partial<CharacterLoadoutSelection>): void {
    dispatch((h) => h.previewCharacter(characterId, loadout));
  },

  pickUpgrade(id: string): void {
    dispatch((h) => h.pickUpgrade(id));
  },

  revealChest(): void {
    dispatch((h) => h.revealChest());
  },

  triggerAbility(slot: 0 | 1): void {
    dispatch((h) => h.triggerAbility(slot));
  },

  toggleSkillTree(): void {
    dispatch((h) => h.toggleSkillTree());
  },

  toggleCharacterSheet(): void {
    dispatch((h) => h.toggleCharacterSheet());
  },

  unlockSkill(nodeId: string): void {
    dispatch((h) => h.unlockSkill(nodeId));
  },

  togglePause(): void {
    dispatch((h) => h.togglePause());
  },

  restart(): void {
    dispatch((h) => h.restart());
  },

  returnToTitle(): void {
    dispatch((h) => h.returnToTitle());
  },

  toggleMute(): void {
    dispatch((h) => h.toggleMute());
  },

  openSettings(): void {
    dispatch((h) => h.openSettings());
  },

  closeSettings(): void {
    dispatch((h) => h.closeSettings());
  },

  startBenchmark(choice: BenchmarkPresetChoice): void {
    dispatch((h) => h.startBenchmark(choice));
  },

  cancelBenchmark(): void {
    dispatch((h) => h.cancelBenchmark());
  },

  setMoveVector(x: number, y: number): void {
    dispatch((h) => h.setMoveVector(x, y));
  },
};

export function formatRunTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
