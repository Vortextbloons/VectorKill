import { settingsStore as engineSettingsStore, type GameSettings } from '../engine/SettingsStore';

/** Reactive mirror of the engine settings store for Svelte components. */
export const settingsState = $state<{ current: GameSettings }>({
  current: engineSettingsStore.get(),
});

engineSettingsStore.subscribe((next) => {
  settingsState.current = next;
});

export const settingsActions = {
  update(patch: Partial<GameSettings>): void {
    engineSettingsStore.update(patch);
  },
  reset(): void {
    engineSettingsStore.reset();
  },
};
