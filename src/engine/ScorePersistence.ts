import type { World } from './world/World';

const STORAGE_KEY = 'vectorkill_best_v1';

export function loadBestScores(world: World): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { time?: number; kills?: number };
    world.bestTimeSeconds = Math.max(0, Number(parsed.time) || 0);
    world.bestKills = Math.max(0, Number(parsed.kills) || 0);
  } catch {
    // Ignore storage access errors
  }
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
      STORAGE_KEY,
      JSON.stringify({ time: Math.floor(world.bestTimeSeconds), kills: world.bestKills }),
    );
  } catch {
    // Ignore storage access errors
  }
}
