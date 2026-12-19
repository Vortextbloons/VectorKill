<script lang="ts">
  import { Play, Sparkles, Sword, Volume2, VolumeX, Wind } from '@lucide/svelte';
  import { CHARACTERS } from '../data/characters';
  import { formatRunTime, hudStore } from '../state/hudStore.svelte';

  let selectedId = $state(CHARACTERS[0]?.id ?? 'kensei');
  const selected = $derived(CHARACTERS.find((c) => c.id === selectedId) ?? CHARACTERS[0]!);
  const hud = $derived(hudStore.state);
</script>

<div class="pointer-events-auto absolute inset-0 flex flex-col justify-between bg-gradient-to-b from-zinc-950/65 via-zinc-950/35 to-zinc-950/88 p-6 sm:p-10">
  <!-- Top Bar -->
  <div class="flex items-start justify-between">
    <div>
      <div class="inline-flex items-center gap-2 rounded-full border border-red-500/35 bg-red-500/10 px-3 py-1 text-[11px] font-semibold tracking-[0.22em] text-red-300 uppercase">
        <span class="h-1.5 w-1.5 rounded-full bg-red-400"></span>
        Obsidian Dojo · Milestone 1
      </div>
      <h1 class="mt-3 text-5xl font-black tracking-tight text-white drop-shadow-[0_4px_24px_rgba(239,68,68,0.28)] sm:text-7xl">
        VECTOR<span class="text-red-500">KILL</span>
      </h1>
      <p class="mt-1.5 text-sm font-medium tracking-wide text-zinc-300/90">
        Isometric stickman survivor. One signature blade. Infinite kinetic mutations.
      </p>
    </div>

    <button
      type="button"
      class="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-zinc-900/75 text-zinc-200 backdrop-blur transition hover:border-white/30 hover:bg-zinc-800/90"
      onclick={() => hudStore.toggleMute()}
      aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
    >
      {#if hud.muted}
        <VolumeX size={18} />
      {:else}
        <Volume2 size={18} />
      {/if}
    </button>
  </div>

  <!-- Bottom Character Select & Launch -->
  <div class="flex flex-col items-stretch justify-between gap-6 lg:flex-row lg:items-end">
    <div class="max-w-xl space-y-3">
      <div class="flex flex-wrap gap-2">
        {#each CHARACTERS as char (char.id)}
          <button
            type="button"
            class="group flex items-center gap-3 rounded-xl border px-4 py-3 text-left backdrop-blur-md transition {selectedId === char.id
              ? 'border-red-500/80 bg-zinc-900/90 shadow-[0_0_24px_rgba(239,68,68,0.2)]'
              : 'border-white/12 bg-zinc-900/60 hover:border-white/25'}"
            onclick={() => (selectedId = char.id)}
          >
            <div class="flex h-10 w-10 items-center justify-center rounded-lg bg-red-500/15 text-red-400 ring-1 ring-red-500/35">
              <Sword size={20} />
            </div>
            <div>
              <div class="text-sm font-bold text-white">{char.name}</div>
              <div class="text-[11px] font-medium tracking-wider text-zinc-400 uppercase">{char.title}</div>
            </div>
          </button>
        {/each}
      </div>

      <div class="rounded-2xl border border-white/12 bg-zinc-950/78 p-5 backdrop-blur-md">
        <p class="text-sm leading-relaxed text-zinc-200">{selected.description}</p>
        <div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="rounded-xl border border-sky-400/20 bg-sky-500/10 p-3">
            <div class="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-sky-300 uppercase">
              <Sparkles size={13} />
              Signature Auto-Weapon
            </div>
            <div class="mt-1 text-sm font-bold text-white">Kinetic Slash</div>
            <div class="mt-0.5 text-xs text-zinc-300">Auto-targeted crescent blade wave.</div>
          </div>
          <div class="rounded-xl border border-red-400/20 bg-red-500/10 p-3">
            <div class="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-red-300 uppercase">
              <Wind size={13} />
              Passive · {selected.passiveName}
            </div>
            <div class="mt-1 text-xs leading-snug text-zinc-200">{selected.passiveDescription}</div>
          </div>
        </div>
        <div class="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-zinc-400">
          <span>HP <strong class="text-zinc-100">{selected.maxHp}</strong></span>
          <span>Speed <strong class="text-zinc-100">{selected.moveSpeed}</strong></span>
          <span>Controls <strong class="text-zinc-100">WASD / Arrows</strong></span>
          <span>Pause <strong class="text-zinc-100">ESC</strong></span>
          {#if hud.bestKills > 0 || hud.bestTimeSeconds > 0}
            <span class="ml-auto text-amber-300/90 tabular-nums">
              Best {formatRunTime(hud.bestTimeSeconds)} · {hud.bestKills} KO
            </span>
          {/if}
        </div>
      </div>
    </div>

    <div class="flex flex-col items-stretch gap-2.5 sm:items-end">
      <button
        type="button"
        class="inline-flex cursor-pointer items-center justify-center gap-3 rounded-xl bg-red-500 px-10 py-4 text-lg font-black tracking-wider text-white uppercase shadow-[0_10px_34px_rgba(239,68,68,0.4)] transition hover:scale-[1.02] hover:bg-red-400 active:scale-[0.98]"
        onclick={() => hudStore.startGame(selected.id)}
      >
        <Play size={20} fill="currentColor" />
        Enter Dojo
      </button>
    </div>
  </div>
</div>
