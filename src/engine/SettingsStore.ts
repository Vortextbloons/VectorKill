export type QualityPreset = 'auto' | 'low' | 'balanced' | 'ultra';
export type ScreenShakeSetting = 'full' | 'reduced' | 'off';
export type FrameRateSetting = 30 | 60;

export interface GameSettings {
  quality: QualityPreset;
  damageNumbers: boolean;
  screenShake: ScreenShakeSetting;
  frameRate: FrameRateSetting;
  masterVolume: number;
  muted: boolean;
}

export const SETTINGS_STORAGE_KEY = 'vectorkill_settings_v1';

export const DEFAULT_SETTINGS: Readonly<GameSettings> = {
  quality: 'auto',
  damageNumbers: true,
  screenShake: 'full',
  frameRate: 60,
  masterVolume: 100,
  muted: false,
};

const QUALITY_VALUES: readonly QualityPreset[] = ['auto', 'low', 'balanced', 'ultra'];
const SHAKE_VALUES: readonly ScreenShakeSetting[] = ['full', 'reduced', 'off'];

export const QUALITY_TIER: Record<QualityPreset, 0 | 1 | 2 | null> = {
  auto: null,
  low: 0,
  balanced: 1,
  ultra: 2,
};

export const QUALITY_PRESET_LABELS: Record<QualityPreset, string> = {
  auto: 'Auto',
  low: 'Low',
  balanced: 'Balanced',
  ultra: 'Ultra',
};

/** Coerces untrusted persisted/partial data into a complete, safe settings object. */
export function sanitizeSettings(raw: unknown): GameSettings {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const quality = QUALITY_VALUES.includes(source.quality as QualityPreset)
    ? (source.quality as QualityPreset)
    : DEFAULT_SETTINGS.quality;
  const screenShake = SHAKE_VALUES.includes(source.screenShake as ScreenShakeSetting)
    ? (source.screenShake as ScreenShakeSetting)
    : DEFAULT_SETTINGS.screenShake;
  const volumeRaw = Number(source.masterVolume);
  const masterVolume = Number.isFinite(volumeRaw)
    ? Math.round(Math.max(0, Math.min(100, volumeRaw)))
    : DEFAULT_SETTINGS.masterVolume;
  const frameRate = source.frameRate === 30 ? 30 : source.frameRate === 60 ? 60 : DEFAULT_SETTINGS.frameRate;
  return {
    quality,
    damageNumbers:
      typeof source.damageNumbers === 'boolean' ? source.damageNumbers : DEFAULT_SETTINGS.damageNumbers,
    screenShake,
    frameRate,
    masterVolume,
    muted: typeof source.muted === 'boolean' ? source.muted : DEFAULT_SETTINGS.muted,
  };
}

export function parseSettings(raw: string | null): GameSettings {
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function loadSettings(): GameSettings {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_SETTINGS };
    return parseSettings(localStorage.getItem(SETTINGS_STORAGE_KEY));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function persistSettings(settings: GameSettings): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage access errors (private browsing / quota)
  }
}

type SettingsListener = (settings: GameSettings) => void;

let current: GameSettings = loadSettings();
const listeners = new Set<SettingsListener>();

function notify(): void {
  for (const listener of listeners) listener(current);
}

export const settingsStore = {
  get(): GameSettings {
    return current;
  },

  /** Applies a partial update, sanitizes, persists, and notifies subscribers. */
  update(patch: Partial<GameSettings>): GameSettings {
    const next = sanitizeSettings({ ...current, ...patch });
    if (
      next.quality === current.quality &&
      next.damageNumbers === current.damageNumbers &&
      next.screenShake === current.screenShake &&
      next.frameRate === current.frameRate &&
      next.masterVolume === current.masterVolume &&
      next.muted === current.muted
    ) {
      return current;
    }
    current = next;
    persistSettings(current);
    notify();
    return current;
  },

  reset(): GameSettings {
    return this.update({ ...DEFAULT_SETTINGS });
  },

  /** Reloads from storage (used by tests and storage sync). */
  reload(): GameSettings {
    current = loadSettings();
    notify();
    return current;
  },

  subscribe(listener: SettingsListener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
