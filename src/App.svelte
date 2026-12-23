<script lang="ts">
  import { onMount } from 'svelte';
  import { Game } from './engine/Game';
  import { Renderer } from './render/Renderer';
  import { benchmarkActions } from './state/benchmarkStore.svelte';
  import { hudStore } from './state/hudStore.svelte';
  import BenchmarkOverlay from './ui/BenchmarkOverlay.svelte';
  import CharacterScreen from './ui/CharacterScreen.svelte';
  import CharacterSelectScreen from './ui/CharacterSelectScreen.svelte';
  import GameHUD from './ui/GameHUD.svelte';
  import GameOverModal from './ui/GameOverModal.svelte';
  import LevelUpModal from './ui/LevelUpModal.svelte';
  import PauseModal from './ui/PauseModal.svelte';
  import SettingsModal from './ui/SettingsModal.svelte';
  import SkillTreeModal from './ui/SkillTreeModal.svelte';
  import TitleScreen from './ui/TitleScreen.svelte';
  import TouchControls from './ui/TouchControls.svelte';

  let canvasEl: HTMLCanvasElement | undefined = $state();
  const phase = $derived(hudStore.state.phase);

  onMount(() => {
    if (!canvasEl) return;

    const game = new Game({
      onSnapshot: (snap) => hudStore.applySnapshot(snap),
      onBenchmarkLive: (live) => benchmarkActions.setLive(live),
      onBenchmarkResult: (result, history) => benchmarkActions.applyResult(result, history),
    });
    const renderer = new Renderer();

    hudStore.registerHandlers({
      startGame: (characterId, loadout) => game.startGame(characterId, loadout),
      openCharacterSelect: () => game.openCharacterSelect(),
      closeCharacterSelect: () => game.closeCharacterSelect(),
      previewCharacter: (characterId, loadout) => game.previewCharacter(characterId, loadout),
      pickUpgrade: (id) => game.pickUpgrade(id),
      revealChest: () => game.revealChest(),
      triggerAbility: (slot) => game.triggerAbility(slot),
      toggleSkillTree: () => game.toggleSkillTree(),
      toggleCharacterSheet: () => game.toggleCharacterSheet(),
      unlockSkill: (nodeId) => game.unlockSkill(nodeId),
      togglePause: () => game.togglePause(),
      restart: () => game.restart(),
      returnToTitle: () => game.returnToTitle(),
      toggleMute: () => game.toggleMute(),
      openSettings: () => game.openSettings(),
      closeSettings: () => game.closeSettings(),
      startBenchmark: (choice) => game.startBenchmark(choice),
      cancelBenchmark: () => game.cancelBenchmark(),
      setMoveVector: (x, y) => game.setTouchMoveVector(x, y),
    });

    let disposed = false;
    void renderer.init(canvasEl, game.world).then(() => {
      if (disposed) {
        renderer.destroy();
        return;
      }
      game.attachRenderer(renderer);
      game.startLoop();
    });

    return () => {
      disposed = true;
      hudStore.registerHandlers(null);
      game.destroy();
    };
  });
</script>

<main class="relative h-dvh w-full overflow-hidden bg-[#090b10]">
  <canvas bind:this={canvasEl} class="block h-full w-full touch-none"></canvas>

  <div class="pointer-events-none absolute inset-0">
    {#if phase === 'TITLE'}
      <TitleScreen />
    {:else if phase === 'CHARACTER_SELECT'}
      <CharacterSelectScreen />
    {:else if phase === 'SETTINGS'}
      <SettingsModal />
    {:else if phase === 'BENCHMARK'}
      <BenchmarkOverlay />
    {:else}
      {#if phase === 'PLAYING'}
        <TouchControls />
      {/if}
      <GameHUD />
      {#if phase === 'LEVEL_UP' || phase === 'CHEST'}
        <LevelUpModal />
      {:else if phase === 'SKILL_TREE'}
        <SkillTreeModal />
      {:else if phase === 'CHARACTER_SHEET'}
        <CharacterScreen />
      {:else if phase === 'PAUSED'}
        <PauseModal />
      {:else if phase === 'GAME_OVER'}
        <GameOverModal />
      {/if}
    {/if}
  </div>
</main>
