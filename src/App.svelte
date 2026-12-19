<script lang="ts">
  import { onMount } from 'svelte';
  import { Game } from './engine/Game';
  import { Renderer } from './render/Renderer';
  import { hudStore } from './state/hudStore.svelte';
  import GameHUD from './ui/GameHUD.svelte';
  import GameOverModal from './ui/GameOverModal.svelte';
  import LevelUpModal from './ui/LevelUpModal.svelte';
  import PauseModal from './ui/PauseModal.svelte';
  import TitleScreen from './ui/TitleScreen.svelte';

  let canvasEl: HTMLCanvasElement | undefined = $state();
  const phase = $derived(hudStore.state.phase);

  onMount(() => {
    if (!canvasEl) return;

    const game = new Game({
      onSnapshot: (snap) => hudStore.applySnapshot(snap),
    });
    const renderer = new Renderer();

    hudStore.registerHandlers({
      startGame: (characterId) => game.startGame(characterId),
      pickUpgrade: (id) => game.pickUpgrade(id),
      togglePause: () => game.togglePause(),
      restart: () => game.restart(),
      returnToTitle: () => game.returnToTitle(),
      toggleMute: () => game.toggleMute(),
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

<main class="relative h-screen w-screen overflow-hidden bg-[#090b10]">
  <canvas bind:this={canvasEl} class="block h-full w-full"></canvas>

  <div class="pointer-events-none absolute inset-0">
    {#if phase === 'TITLE'}
      <TitleScreen />
    {:else}
      <GameHUD />
      {#if phase === 'LEVEL_UP'}
        <LevelUpModal />
      {:else if phase === 'PAUSED'}
        <PauseModal />
      {:else if phase === 'GAME_OVER'}
        <GameOverModal />
      {/if}
    {/if}
  </div>
</main>
