import type { Component } from 'svelte';

/** Dynamic UI screen loaders; each screen becomes its own lazily fetched chunk. */
export const SCREEN_LOADERS = {
  TitleScreen: () => import('./TitleScreen.svelte'),
  CharacterSelectScreen: () => import('./CharacterSelectScreen.svelte'),
  SettingsModal: () => import('./SettingsModal.svelte'),
  BenchmarkOverlay: () => import('./BenchmarkOverlay.svelte'),
  GameHUD: () => import('./GameHUD.svelte'),
  LevelUpModal: () => import('./LevelUpModal.svelte'),
  SkillTreeModal: () => import('./SkillTreeModal.svelte'),
  CharacterScreen: () => import('./CharacterScreen.svelte'),
  PauseModal: () => import('./PauseModal.svelte'),
  GameOverModal: () => import('./GameOverModal.svelte'),
  TouchControls: () => import('./TouchControls.svelte'),
} satisfies Record<string, () => Promise<{ default: Component }>>;

export type ScreenKey = keyof typeof SCREEN_LOADERS;
