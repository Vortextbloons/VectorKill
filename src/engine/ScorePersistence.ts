import type { World } from './world/World';

export const BEST_SCORES_STORAGE_KEY = 'vectorkill_best_v1';

export interface BestScores {
  time: number;
  kills: number;
}

const EMPTY_BEST_SCORES: Readonly<BestScores> = { time: 0, kills: 0 };

/** Coerces stored/partial score data into safe non-negative numbers. */
export function parseBestScores(raw: string | null): BestScores {
  if (!raw) return { ...EMPTY_BEST_SCORES };
  try {
    const parsed = JSON.parse(raw) as { time?: number; kills?: number } | null;
    if (!parsed || typeof parsed !== 'object') return { ...EMPTY_BEST_SCORES };
    const time = Number(parsed.time);
    const kills = Number(parsed.kills);
    return {
      time: Number.isFinite(time) ? Math.max(0, time) : 0,
      kills: Number.isFinite(kills) ? Math.max(0, kills) : 0,
    };
  } catch {
    return { ...EMPTY_BEST_SCORES };
  }
}

/** Reads persisted best scores without constructing the game world/runtime. */
export function readBestScores(): BestScores {
  try {
    if (typeof localStorage === 'undefined') return { ...EMPTY_BEST_SCORES };
    return parseBestScores(localStorage.getItem(BEST_SCORES_STORAGE_KEY));
  } catch {
    // Ignore storage access errors
    return { ...EMPTY_BEST_SCORES };
  }
}

export function loadBestScores(world: World): void {
  const best = readBestScores();
  world.bestTimeSeconds = best.time;
  world.bestKills = best.kills;
}

export function saveBestScores(world: World): void {
  let changed = false;
  if (world.elapsedSeconds > world.bestTimeSeconds) {
    world.bestTimeSeconds = world.elapsedSeconds;
    changed = true;
  }
  if (world.kills > world.bestKills) {
    world.bestKills = world.kills;
    changed = true;
  }
  if (!changed) return;
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      BEST_SCORES_STORAGE_KEY,
      JSON.stringify({ time: Math.floor(world.bestTimeSeconds), kills: world.bestKills }),
    );
  } catch {
    // Ignore storage access errors
  }
}
