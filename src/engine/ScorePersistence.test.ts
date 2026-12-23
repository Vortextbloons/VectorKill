import { afterEach, describe, expect, it, vi } from 'vitest';
import type { World } from './world/World';
import {
  BEST_SCORES_STORAGE_KEY,
  loadBestScores,
  parseBestScores,
  readBestScores,
  saveBestScores,
} from './ScorePersistence';

function stubStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => map.clear(),
    key: () => null,
    length: 0,
  };
  vi.stubGlobal('localStorage', storage);
  return { map, storage };
}

function fakeWorld(values: Partial<Pick<World, 'elapsedSeconds' | 'kills' | 'bestTimeSeconds' | 'bestKills'>>): World {
  return {
    elapsedSeconds: 0,
    kills: 0,
    bestTimeSeconds: 0,
    bestKills: 0,
    ...values,
  } as unknown as World;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('best score persistence', () => {
  it('parses stored scores safely onto non-negative defaults', () => {
    expect(parseBestScores(null)).toEqual({ time: 0, kills: 0 });
    expect(parseBestScores('not-json')).toEqual({ time: 0, kills: 0 });
    expect(parseBestScores('null')).toEqual({ time: 0, kills: 0 });
    expect(parseBestScores(JSON.stringify({ time: -12, kills: 'many' }))).toEqual({ time: 0, kills: 0 });
    expect(parseBestScores(JSON.stringify({ time: 183.6, kills: 78 }))).toEqual({ time: 183.6, kills: 78 });
  });

  it('reads and writes through the single shared storage key', () => {
    const { map } = stubStorage({
      [BEST_SCORES_STORAGE_KEY]: JSON.stringify({ time: 95.4, kills: 34 }),
      vectorkill_unrelated: JSON.stringify({ time: 999, kills: 999 }),
    });
    expect(readBestScores()).toEqual({ time: 95.4, kills: 34 });

    const world = fakeWorld({ elapsedSeconds: 120.9, kills: 40, bestTimeSeconds: 95.4, bestKills: 34 });
    const loaded = fakeWorld({});
    loadBestScores(loaded);
    expect(loaded.bestTimeSeconds).toBe(95.4);
    expect(loaded.bestKills).toBe(34);

    saveBestScores(world);
    expect(world.bestTimeSeconds).toBe(120.9);
    expect(world.bestKills).toBe(40);
    const keys = [...map.keys()].filter((key) => key.includes('best'));
    expect(keys).toEqual([BEST_SCORES_STORAGE_KEY]);
    expect(JSON.parse(map.get(BEST_SCORES_STORAGE_KEY) ?? '{}')).toEqual({ time: 120, kills: 40 });
  });

  it('falls back to zero scores without storage access', () => {
    expect(readBestScores()).toEqual({ time: 0, kills: 0 });
  });
});
