import { afterEach, describe, expect, it, vi } from 'vitest';
import { BEST_SCORES_STORAGE_KEY } from '../engine/ScorePersistence';
import { SETTINGS_STORAGE_KEY } from '../engine/SettingsStore';

function stubStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  vi.stubGlobal('localStorage', {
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
  });
  return map;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('hudStore cold shell hydration', () => {
  it('shows persisted mute state and best scores before the runtime boots', async () => {
    stubStorage({
      [SETTINGS_STORAGE_KEY]: JSON.stringify({ muted: true }),
      [BEST_SCORES_STORAGE_KEY]: JSON.stringify({ time: 97.5, kills: 41 }),
    });
    vi.resetModules();
    const { hudStore } = await import('./hudStore.svelte');
    expect(hudStore.state.phase).toBe('TITLE');
    expect(hudStore.state.muted).toBe(true);
    expect(hudStore.state.bestTimeSeconds).toBe(97.5);
    expect(hudStore.state.bestKills).toBe(41);
  });

  it('tracks shared settings updates even before gameplay snapshots arrive', async () => {
    stubStorage({ [SETTINGS_STORAGE_KEY]: JSON.stringify({ muted: true }) });
    vi.resetModules();
    const { settingsStore } = await import('../engine/SettingsStore');
    const { hudStore } = await import('./hudStore.svelte');
    expect(hudStore.state.muted).toBe(true);
    settingsStore.update({ muted: false });
    expect(hudStore.state.muted).toBe(false);
    settingsStore.update({ muted: true });
    expect(hudStore.state.muted).toBe(true);
  });
});
