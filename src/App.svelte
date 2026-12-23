<script lang="ts">
  import { onMount } from 'svelte';
  import type { Component } from 'svelte';
  import { phaseState, setRuntimeStatus } from './state/phaseStore.svelte';
  import { hudStore, type GameIntentHandlers } from './state/hudStore.svelte';
  import { SCREEN_LOADERS, type ScreenKey } from './ui/lazyScreens';
  import TitleFallbackCanvas from './ui/TitleFallbackCanvas.svelte';
  import type { GameRuntime } from './runtime';
  import type { RunPhase } from './data/types';

  // Single phase -> screens table driving lazy loading, error routing, and rendering.
  // Order is DOM order (touch pads under the HUD, modal over the HUD).
  const PHASE_SCREENS: Record<RunPhase, readonly ScreenKey[]> = {
    TITLE: ['TitleScreen'],
    CHARACTER_SELECT: ['CharacterSelectScreen'],
    SETTINGS: ['SettingsModal'],
    BENCHMARK: ['BenchmarkOverlay'],
    PLAYING: ['TouchControls', 'GameHUD'],
    LEVEL_UP: ['GameHUD', 'LevelUpModal'],
    CHEST_OPENING: ['GameHUD'],
    CHEST: ['GameHUD', 'LevelUpModal'],
    SKILL_TREE: ['GameHUD', 'SkillTreeModal'],
    CHARACTER_SHEET: ['GameHUD', 'CharacterScreen'],
    PAUSED: ['GameHUD', 'PauseModal'],
    GAME_OVER: ['GameHUD', 'GameOverModal'],
  };

  const ERROR_STYLES = {
    red: {
      eyebrow: 'text-red-300',
      border: 'border-red-400/35',
      button: 'bg-red-500 text-white hover:bg-red-400',
    },
    amber: {
      eyebrow: 'text-amber-300',
      border: 'border-amber-400/35',
      button: 'bg-amber-400 text-zinc-950 hover:bg-amber-300',
    },
  } as const;

  let canvasEl: HTMLCanvasElement | undefined = $state();
  const phase = $derived(phaseState.phase);
  const runtimeStatus = $derived(phaseState.runtimeStatus);
  let screens = $state<Partial<Record<ScreenKey, Component>>>({});
  let screenErrors = $state<Partial<Record<ScreenKey, string>>>({});

  let disposed = false;
  let runtime: GameRuntime | null = null;
  let runtimePromise: Promise<void> | null = null;
  const pendingIntents: ((game: GameRuntime['game']) => void)[] = [];
  const loadingScreens = new Set<ScreenKey>();
  const screenTokens = new Map<ScreenKey, number>();

  function errorMessage(err: unknown): string {
    if (err instanceof Error) return err.message || err.name;
    return String(err);
  }

  function loadScreen(key: ScreenKey): void {
    if (screens[key] || loadingScreens.has(key)) return;
    const token = (screenTokens.get(key) ?? 0) + 1;
    screenTokens.set(key, token);
    loadingScreens.add(key);
    const nextErrors = { ...screenErrors };
    delete nextErrors[key];
    screenErrors = nextErrors;
    void SCREEN_LOADERS[key]()
      .then((mod) => {
        if (disposed || screenTokens.get(key) !== token) return;
        loadingScreens.delete(key);
        screens[key] = mod.default;
      })
      .catch((err) => {
        if (disposed || screenTokens.get(key) !== token) return;
        loadingScreens.delete(key);
        screenErrors = { ...screenErrors, [key]: errorMessage(err) };
      });
  }

  function retryScreen(key: ScreenKey): void {
    loadingScreens.delete(key);
    const nextErrors = { ...screenErrors };
    delete nextErrors[key];
    screenErrors = nextErrors;
    loadScreen(key);
  }

  function need(key: ScreenKey): void {
    if (screens[key] || loadingScreens.has(key) || screenErrors[key]) return;
    loadScreen(key);
  }

  const activeScreenError = $derived.by(() => {
    for (const key of PHASE_SCREENS[phase]) {
      const message = screenErrors[key];
      if (message) return { key, message };
    }
    return null;
  });

  // One startup-failure surface for runtime and screen load errors (runtime wins).
  const startupError = $derived.by(() => {
    if (runtimeStatus === 'error') {
      return {
        eyebrow: 'Startup failed',
        heading: 'Could not load VectorKill',
        body: 'A game module failed to load. Check your connection and retry — your last click will be applied when it succeeds.',
        detail: phaseState.runtimeError,
        styles: ERROR_STYLES.red,
        retry: retryRuntime,
      };
    }
    if (activeScreenError) {
      const { key, message } = activeScreenError;
      return {
        eyebrow: 'Screen failed',
        heading: 'Could not load this screen',
        body: 'The interface chunk failed to download. Retry to fetch it again.',
        detail: message,
        styles: ERROR_STYLES.amber,
        retry: () => retryScreen(key),
      };
    }
    return null;
  });

  async function ensureRuntime(): Promise<void> {
    if (runtime || disposed) return;
    if (runtimePromise) return runtimePromise;
    if (!canvasEl) {
      setRuntimeStatus('error', 'Canvas is not ready yet.');
      return;
    }
    setRuntimeStatus('loading');
    let created: GameRuntime | null = null;
    const run = (async () => {
      try {
        const { createRuntime } = await import('./runtime');
        if (disposed) return;
        created = await createRuntime(canvasEl!, {
          onSnapshot: (snap) => hudStore.applySnapshot(snap),
        });
        if (disposed) {
          created.destroy();
          return;
        }
        runtime = created;
        created.game.attachRenderer(created.renderer);
        // Replay intents queued while the runtime chunk was loading (in click order).
        const queued = pendingIntents.splice(0);
        for (let i = 0; i < queued.length; i++) queued[i]!(created.game);
        created.game.startLoop();
        setRuntimeStatus('ready');
      } catch (err) {
        runtimePromise = null;
        runtime = null;
        if (created) {
          try {
            created.destroy();
          } catch {
            /* best-effort cleanup after partial init */
          }
        }
        if (!disposed) setRuntimeStatus('error', errorMessage(err));
      }
    })();
    runtimePromise = run;
    await run;
  }

  function retryRuntime(): void {
    runtimePromise = null;
    setRuntimeStatus('idle');
    void ensureRuntime();
  }

  function withGame(action: (game: GameRuntime['game']) => void): void {
    if (runtime) {
      action(runtime.game);
      return;
    }
    pendingIntents.push(action);
    void ensureRuntime();
  }

  const handlers: GameIntentHandlers = {
    startGame: (characterId, loadout) => withGame((game) => game.startGame(characterId, loadout)),
    openCharacterSelect: () => withGame((game) => game.openCharacterSelect()),
    closeCharacterSelect: () => withGame((game) => game.closeCharacterSelect()),
    previewCharacter: (characterId, loadout) => withGame((game) => game.previewCharacter(characterId, loadout)),
    pickUpgrade: (id) => withGame((game) => game.pickUpgrade(id)),
    revealChest: () => withGame((game) => game.revealChest()),
    triggerAbility: (slot) => withGame((game) => game.triggerAbility(slot)),
    toggleSkillTree: () => withGame((game) => game.toggleSkillTree()),
    toggleCharacterSheet: () => withGame((game) => game.toggleCharacterSheet()),
    unlockSkill: (nodeId) => withGame((game) => game.unlockSkill(nodeId)),
    togglePause: () => withGame((game) => game.togglePause()),
    restart: () => withGame((game) => game.restart()),
    returnToTitle: () => withGame((game) => game.returnToTitle()),
    toggleMute: () => withGame((game) => game.toggleMute()),
    openSettings: () => withGame((game) => game.openSettings()),
    closeSettings: () => withGame((game) => game.closeSettings()),
    startBenchmark: (choice) => withGame((game) => game.startBenchmark(choice)),
    cancelBenchmark: () => withGame((game) => game.cancelBenchmark()),
    setMoveVector: (x, y) => withGame((game) => game.setTouchMoveVector(x, y)),
  };

  // Register bridge handlers before any screen can dispatch an intent.
  hudStore.registerHandlers(handlers);

  $effect(() => {
    for (const key of PHASE_SCREENS[phase]) need(key);
  });

  onMount(() => {
    // __VK_BENCH_BOOT__
    // Progressive boot: let the lightweight fallback title paint first, then
    // fetch the heavy runtime chunk in idle time so the original Pixi title
    // takes over without waiting for a click. Explicit intents queue via
    // withGame() and dedupe against runtimePromise.
    let cancelScheduledBoot: (() => void) | null = null;
    let raf1 = 0;
    let raf2 = 0;
    let idleId = 0;
    let timeoutId = 0;
    let bootCancelled = false;

    const bootRuntime = (): void => {
      if (bootCancelled || disposed) return;
      if (phaseState.phase !== 'TITLE' || phaseState.runtimeStatus !== 'idle') return;
      void ensureRuntime();
    };

    cancelScheduledBoot = (): void => {
      bootCancelled = true;
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
      if (idleId) {
        if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleId);
        idleId = 0;
      }
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = 0;
      }
    };

    if (phaseState.phase === 'TITLE' && phaseState.runtimeStatus === 'idle') {
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          if (bootCancelled || disposed) return;
          if (typeof window.requestIdleCallback === 'function') {
            idleId = window.requestIdleCallback(bootRuntime, { timeout: 350 });
          } else {
            timeoutId = window.setTimeout(bootRuntime, 60);
          }
        });
      });
    }

    return () => {
      cancelScheduledBoot?.();
      cancelScheduledBoot = null;
      disposed = true;
      hudStore.registerHandlers(null);
      screenTokens.clear();
      loadingScreens.clear();
      runtime?.destroy();
      runtime = null;
      runtimePromise = null;
    };
  });
</script>

<main class="relative h-dvh w-full overflow-hidden bg-[#090b10]">
  <canvas bind:this={canvasEl} class="block h-full w-full touch-none"></canvas>

  {#if phase === 'TITLE' && runtimeStatus !== 'ready'}
    <TitleFallbackCanvas />
  {/if}

  <div class="pointer-events-none absolute inset-0">
    {#each PHASE_SCREENS[phase] as key (key)}
      {#if screens[key]}{@const Comp = screens[key]}<Comp />{/if}
    {/each}
  </div>

  {#if startupError}
    {@const err = startupError}
    <div
      class="vk-fade-in pointer-events-auto absolute inset-0 z-50 flex items-center justify-center bg-[#05070b]/88 p-5 backdrop-blur-sm"
    >
      <div
        class="vk-chamfer-sm w-full max-w-md border bg-[#0b0e16]/95 p-6 text-left shadow-[0_24px_80px_rgba(0,0,0,0.8)] {err.styles.border}"
      >
        <div class="font-mono text-[10px] font-bold tracking-[0.28em] uppercase {err.styles.eyebrow}">{err.eyebrow}</div>
        <h2 class="mt-2 text-xl font-black tracking-tight text-white uppercase">{err.heading}</h2>
        <p class="mt-3 text-sm leading-relaxed text-zinc-300">{err.body}</p>
        {#if err.detail}
          <p class="mt-3 max-h-24 overflow-y-auto font-mono text-[11px] break-words text-zinc-500">
            {err.detail}
          </p>
        {/if}
        <button
          type="button"
          class="vk-chamfer-btn vk-tap mt-5 w-full cursor-pointer px-5 py-3 text-xs font-black tracking-[0.24em] uppercase transition {err.styles.button}"
          onclick={err.retry}
        >
          Retry
        </button>
      </div>
    </div>
  {:else if runtimeStatus === 'loading'}
    <div
      class="pointer-events-none absolute bottom-5 left-1/2 z-40 -translate-x-1/2 border border-white/15 bg-[#0b0e16]/88 px-4 py-2 font-mono text-[10px] font-bold tracking-[0.22em] text-zinc-300 uppercase shadow-lg backdrop-blur-sm"
    >
      Loading runtime…
    </div>
  {/if}
</main>
