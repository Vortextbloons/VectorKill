import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  parseSettings,
  sanitizeSettings,
  settingsStore,
} from './SettingsStore';
import { RenderQuality } from '../render/RenderQuality';
import { resolveRenderHzWithSetting } from './GameTiming';

function stubStorage() {
  const map = new Map<string, string>();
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

afterEach(() => {
  settingsStore.reset();
  vi.unstubAllGlobals();
});

describe('settings sanitization and persistence', () => {
  it('coerces malformed stored values onto safe defaults', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('not-json')).toEqual(DEFAULT_SETTINGS);
    const parsed = parseSettings(
      JSON.stringify({
        quality: 'mega',
        damageNumbers: 'yes',
        screenShake: 'wild',
        frameRate: 144,
        masterVolume: 999,
        muted: 'no',
      }),
    );
    expect(parsed).toEqual({
      quality: 'auto',
      damageNumbers: true,
      screenShake: 'full',
      frameRate: 60,
      masterVolume: 100,
      muted: false,
    });
    expect(sanitizeSettings({ quality: 'ultra', masterVolume: -5, frameRate: 30 })).toEqual({
      ...DEFAULT_SETTINGS,
      quality: 'ultra',
      masterVolume: 0,
      frameRate: 30,
    });
  });

  it('persists updates and notifies subscribers until they unsubscribe', () => {
    const { map } = stubStorage();
    settingsStore.reload();
    const seen: string[] = [];
    const unsub = settingsStore.subscribe((s) => seen.push(`${s.quality}:${s.masterVolume}:${s.muted}`));
    settingsStore.update({ quality: 'low', masterVolume: 55 });
    settingsStore.update({ muted: true });
    unsub();
    settingsStore.update({ screenShake: 'reduced' });
    expect(seen).toEqual(['low:55:false', 'low:55:true']);
    const saved = JSON.parse(map.get(SETTINGS_STORAGE_KEY) ?? '{}');
    expect(saved.quality).toBe('low');
    expect(saved.masterVolume).toBe(55);
    expect(saved.muted).toBe(true);
    expect(saved.screenShake).toBe('reduced');
    settingsStore.reset();
    expect(settingsStore.get()).toEqual(DEFAULT_SETTINGS);
  });

  it('lets an explicit URL renderHz override win over the stored cadence', () => {
    expect(resolveRenderHzWithSetting(30, '')).toBe(30);
    expect(resolveRenderHzWithSetting(30, '?renderHz=60')).toBe(60);
    expect(resolveRenderHzWithSetting(60, '?renderHz=30')).toBe(30);
  });
});

describe('RenderQuality presets', () => {
  it('locks fixed presets and restores adaptive sampling on auto', () => {
    const quality = new RenderQuality();
    quality.init(false);
    expect(quality.tier).toBe(1);
    expect(quality.adaptive).toBe(true);

    quality.applyPreset('low', false);
    expect(quality.tier).toBe(0);
    expect(quality.adaptive).toBe(false);
    expect(quality.sample(0.05)).toBe(false);
    expect(quality.tier).toBe(0);

    quality.applyPreset('ultra', true);
    expect(quality.tier).toBe(2);
    expect(quality.bloom).toBe(true);

    quality.applyPreset('auto', true);
    expect(quality.tier).toBe(1);
    expect(quality.adaptive).toBe(true);
    // Auto on touch caps promotion at Balanced.
    quality.applyPreset('balanced', true);
    quality.applyPreset('auto', true);
    let changed = false;
    for (let i = 0; i < 60 * 10; i++) changed = quality.sample(1 / 60) || changed;
    expect(changed).toBe(false);
    expect(quality.tier).toBe(1);
  });
});
