import type { HudSnapshot } from '../data/types';

export interface GameIntentHandlers {
  startGame: (characterId: string) => void;
  pickUpgrade: (id: string) => void;
  togglePause: () => void;
  restart: () => void;
  returnToTitle: () => void;
  toggleMute: () => void;
}

const initialSnapshot: HudSnapshot = {
  phase: 'TITLE',
  characterId: 'kensei',
  characterName: 'Kensei',
  hp: 110,
  maxHp: 110,
  xp: 0,
  xpToNext: 12,
  level: 1,
  elapsedSeconds: 0,
  kills: 0,
  eliteKills: 0,
  momentum: 0,
  isMutationChest: false,
  activeMutations: [],
  pendingChoices: [],
  muted: false,
  bestTimeSeconds: 0,
  bestKills: 0,
  wavePhase: 'burst',
  nextEliteSeconds: 90,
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

  pickUpgrade(id: string): void {
    handlers?.pickUpgrade(id);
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
};

export function formatRunTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
