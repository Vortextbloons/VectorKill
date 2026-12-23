import { afterEach, describe, expect, it } from 'vitest';
import { hudStore, type GameIntentHandlers } from './hudStore.svelte';

function makeHandlers(log: string[]): GameIntentHandlers {
  const noop = (): void => {};
  return {
    startGame: (characterId, loadout) => log.push(`start:${characterId}:${loadout?.weapon ?? ''}`),
    openCharacterSelect: () => log.push('openCharacterSelect'),
    closeCharacterSelect: noop,
    previewCharacter: noop,
    pickUpgrade: noop,
    revealChest: noop,
    triggerAbility: noop,
    toggleSkillTree: noop,
    toggleCharacterSheet: noop,
    unlockSkill: noop,
    togglePause: noop,
    restart: noop,
    returnToTitle: noop,
    toggleMute: noop,
    openSettings: () => log.push('openSettings'),
    closeSettings: noop,
    startBenchmark: noop,
    cancelBenchmark: noop,
    setMoveVector: noop,
  };
}

afterEach(() => {
  hudStore.registerHandlers(null);
});

describe('hudStore intent queue', () => {
  it('queues early title intents and replays them in order once handlers register', () => {
    hudStore.registerHandlers(null);
    const log: string[] = [];
    hudStore.startGame('yumi', { weapon: 'spirit_repeater' });
    hudStore.openSettings();
    hudStore.registerHandlers(makeHandlers(log));
    expect(log).toEqual(['start:yumi:spirit_repeater', 'openSettings']);
    hudStore.openSettings();
    expect(log).toEqual(['start:yumi:spirit_repeater', 'openSettings', 'openSettings']);
  });
});
