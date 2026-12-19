<script lang="ts">
  import { Volume2, VolumeX } from '@lucide/svelte';
  import { CHARACTERS } from '../data/characters';
  import { formatRunTime, hudStore } from '../state/hudStore.svelte';

  let selectedId = $state(CHARACTERS[0]?.id ?? 'kensei');
  const selected = $derived(CHARACTERS.find((c) => c.id === selectedId) ?? CHARACTERS[0]!);
  const hud = $derived(hudStore.state);
</script>

<div class="pointer-events-auto absolute inset-0 overflow-hidden select-none">
  <!-- Dramatic asymmetrical left-to-right dark ink scrim so right side shows live dojo -->
  <div
    class="pointer-events-none absolute inset-0"
    style:background="linear-gradient(102deg, rgba(6,8,13,0.96) 0%, rgba(7,9,15,0.88) 38%, rgba(7,9,15,0.34) 68%, rgba(6,8,13,0.52) 100%)"
  ></div>

  <!-- Subtle top & bottom letterbox vignette -->
  <div
    class="pointer-events-none absolute inset-0"
    style:background="linear-gradient(180deg, rgba(5,7,11,0.72) 0%, transparent 20%, transparent 80%, rgba(5,7,11,0.82) 100%)"
  ></div>

  <!-- Crisp vermilion blade edge rule on left margin -->
  <div class="pointer-events-none absolute top-0 bottom-0 left-0 w-[3px] bg-gradient-to-b from-red-500 via-red-500/45 to-transparent"></div>

  <!-- Top-Right Utility Bar -->
  <div class="absolute top-6 right-7 z-20 flex items-center gap-3 sm:top-8 sm:right-10">
    {#if hud.bestKills > 0 || hud.bestTimeSeconds > 0}
      <div class="hidden items-center gap-3 border-r border-white/12 pr-4 font-mono text-[11px] tracking-[0.16em] text-zinc-400 uppercase sm:flex">
        <span>Best</span>
        <span class="font-bold text-amber-300 tabular-nums">{formatRunTime(hud.bestTimeSeconds)}</span>
        <span class="text-zinc-600">/</span>
        <span class="font-bold text-white tabular-nums">{hud.bestKills} KO</span>
      </div>
    {/if}

    <button
      type="button"
      class="flex h-10 cursor-pointer items-center gap-2 border border-white/15 bg-[#0b0e16]/75 px-3.5 text-[10px] font-bold tracking-[0.22em] text-zinc-200 uppercase backdrop-blur-sm transition hover:border-white/40 hover:bg-[#141a26]"
      onclick={() => hudStore.toggleMute()}
      aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
    >
      {#if hud.muted}
        <VolumeX size={14} class="text-zinc-400" />
        <span class="font-mono text-zinc-400">Muted</span>
      {:else}
        <Volume2 size={14} class="text-emerald-400" />
        <span class="font-mono text-zinc-200">SFX On</span>
      {/if}
    </button>
  </div>

  <!-- Main Left-Docked Editorial Composition -->
  <div class="relative z-10 flex h-full w-full flex-col justify-between p-8 sm:p-14 lg:p-16">
    <!-- Top Kicker -->
    <div class="flex items-center gap-3">
      <span class="h-[2px] w-8 bg-red-500"></span>
      <span class="font-mono text-[11px] font-bold tracking-[0.34em] text-zinc-400 uppercase">
        Obsidian Dojo
      </span>
    </div>

    <!-- Center Hero Stack: Wordmark + Primary Action + Active Fighter Line -->
    <div class="max-w-xl">
      <!-- Diagonal crimson slash graphic behind wordmark -->
      <div class="relative inline-block">
        <svg
          class="pointer-events-none absolute -top-6 -left-8 h-32 w-[118%] opacity-90 sm:-top-8 sm:h-40"
          viewBox="0 0 560 140"
          fill="none"
          aria-hidden="true"
        >
          <path d="M22 126L524 14" stroke="#ef4444" stroke-width="2" opacity="0.55" />
          <path d="M6 132L490 22L506 28L12 136Z" fill="#ef4444" opacity="0.18" />
        </svg>

        <h1 class="relative text-6xl leading-[0.88] font-black tracking-[-0.04em] text-white uppercase drop-shadow-[0_12px_40px_rgba(0,0,0,0.85)] sm:text-8xl lg:text-[6.8rem]">
          Vector<br />
          <span class="text-red-500">Kill</span>
        </h1>
      </div>

      <p class="mt-5 max-w-sm text-sm leading-relaxed font-medium text-zinc-300/90">
        Fast isometric stickman survival. Carve through escalating waves and mutate a single signature blade.
      </p>

      <!-- Command Buttons -->
      <div class="mt-8 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-4">
        <button
          type="button"
          class="vk-chamfer-btn group flex min-w-[230px] cursor-pointer items-center justify-between bg-red-500 px-8 py-4 text-sm font-black tracking-[0.28em] text-white uppercase shadow-[0_14px_40px_rgba(239,68,68,0.38)] transition duration-150 hover:bg-red-400 active:scale-[0.98]"
          onclick={() => hudStore.startGame(selected.id)}
        >
          <span>Play</span>
          <span class="font-mono text-base transition-transform duration-150 group-hover:translate-x-1.5">→</span>
        </button>

        <div class="border-l border-white/15 pl-4">
          <div class="text-[10px] font-bold tracking-[0.24em] text-zinc-500 uppercase">
            Fighter
          </div>
          <div class="mt-0.5 flex items-baseline gap-2">
            <span class="text-sm font-black tracking-[0.14em] text-white uppercase">{selected.name}</span>
            <span class="font-mono text-[10px] text-sky-400 uppercase">Kinetic Slash</span>
          </div>
        </div>
      </div>

      <!-- Integrated Fighter Specs (Clean Hairline Layout — Zero Clipped Borders) -->
      <div class="mt-9 max-w-md border-t border-white/12 pt-5">
        {#if CHARACTERS.length > 1}
          <div class="mb-4 flex items-center gap-4">
            {#each CHARACTERS as char (char.id)}
              <button
                type="button"
                class="cursor-pointer border-b-2 pb-1 text-[11px] font-bold tracking-[0.22em] uppercase transition {selectedId === char.id
                  ? 'border-red-500 text-white'
                  : 'border-transparent text-zinc-500 hover:text-zinc-300'}"
                onclick={() => (selectedId = char.id)}
              >
                {char.name}
              </button>
            {/each}
          </div>
        {/if}

        <div class="grid grid-cols-[1fr_auto] items-start gap-6">
          <div>
            <div class="text-[10px] font-bold tracking-[0.24em] text-red-400 uppercase">
              Passive · {selected.passiveName}
            </div>
            <p class="mt-1 text-xs leading-relaxed text-zinc-400">
              {selected.passiveDescription}
            </p>
          </div>
          <div class="flex flex-col gap-1.5 border-l border-white/10 pl-5 font-mono text-[11px] tabular-nums">
            <div class="flex items-center justify-between gap-4">
              <span class="text-zinc-500">HP</span>
              <span class="font-bold text-white">{selected.maxHp}</span>
            </div>
            <div class="flex items-center justify-between gap-4">
              <span class="text-zinc-500">SPD</span>
              <span class="font-bold text-white">{selected.moveSpeed}</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Bottom Minimal Keycaps -->
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div class="flex flex-wrap items-center gap-x-5 gap-y-2 text-[10px] font-semibold tracking-[0.2em] text-zinc-400 uppercase">
        <span class="flex items-center gap-2">
          <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-zinc-200">WASD</span>
          Move
        </span>
        <span class="flex items-center gap-2">
          <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-sky-300">AUTO</span>
          Slash
        </span>
        <span class="flex items-center gap-2">
          <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-zinc-200">ESC</span>
          Pause
        </span>
        <span class="flex items-center gap-2">
          <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-zinc-200">1–3</span>
          Upgrade
        </span>
      </div>

      <div class="hidden font-mono text-[10px] tracking-[0.22em] text-zinc-500 uppercase sm:block">
        2400×2400 Arena · Milestone 1
      </div>
    </div>
  </div>
</div>
