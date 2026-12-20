import type { HudSnapshot } from '../data/types';
import { createInitialHudSnapshot } from '../engine/HudSnapshotBuilder';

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

const initialSnapshot: HudSnapshot = createInitialHudSnapshot();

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
