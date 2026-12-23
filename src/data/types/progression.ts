import type { ChestSource, ItemRarity } from './item';

export type RunPhase =
  | 'TITLE'
  | 'CHARACTER_SELECT'
  | 'SETTINGS'
  | 'BENCHMARK'
  | 'PLAYING'
  | 'LEVEL_UP'
  | 'CHEST_OPENING'
  | 'CHEST'
  | 'SKILL_TREE'
  | 'CHARACTER_SHEET'
  | 'PAUSED'
  | 'GAME_OVER';

/** Staged loot reveal after a chest bursts open: sealed for a short beat, then cards flip face-up on their own. */
export type ChestRevealStage = 'none' | 'sealed' | 'revealing' | 'revealed';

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
  merged: boolean;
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
  /** 'idle' chests can be picked up; 'opening' chests are mid-cinematic and locked to the world. */
  state: 'idle' | 'opening';
  openingTimer: number;
  openingDuration: number;
  /** Last staged opening beat fired (rattle -> charge -> crack -> burst), avoids re-firing FX/SFX. */
  openStage: number;
  fxTimer: number;
}
