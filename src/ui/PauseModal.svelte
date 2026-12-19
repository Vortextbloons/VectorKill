<script lang="ts">
  import { Home, Play, RotateCcw, Volume2, VolumeX } from '@lucide/svelte';
  import { formatRunTime, hudStore } from '../state/hudStore.svelte';

  const hud = $derived(hudStore.state);
</script>

<div class="pointer-events-auto absolute inset-0 flex items-center justify-center bg-zinc-950/70 p-4 backdrop-blur-sm">
  <div class="w-full max-w-sm rounded-2xl border border-white/12 bg-zinc-900/95 p-6 shadow-2xl">
    <div class="text-center">
      <div class="text-[11px] font-bold tracking-[0.24em] text-zinc-400 uppercase">Paused</div>
      <h2 class="mt-1 text-3xl font-black tracking-tight text-white">Dojo Halted</h2>
      <div class="mt-3 flex justify-center gap-4 text-xs text-zinc-400 tabular-nums">
        <span>Time <strong class="text-zinc-100">{formatRunTime(hud.elapsedSeconds)}</strong></span>
        <span>LV <strong class="text-zinc-100">{hud.level}</strong></span>
        <span>KO <strong class="text-zinc-100">{hud.kills}</strong></span>
      </div>
    </div>

    <div class="mt-6 flex flex-col gap-2.5">
      <button
        type="button"
        class="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-3 text-sm font-black tracking-wider text-zinc-950 uppercase transition hover:bg-sky-400"
        onclick={() => hudStore.togglePause()}
      >
        <Play size={16} fill="currentColor" />
        Resume
      </button>

      <button
        type="button"
        class="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/12 bg-zinc-800/80 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-zinc-700"
        onclick={() => hudStore.restart()}
      >
        <RotateCcw size={16} />
        Restart Run
      </button>

      <button
        type="button"
        class="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/12 bg-zinc-800/80 px-4 py-2.5 text-sm font-bold text-zinc-200 transition hover:bg-zinc-700"
        onclick={() => hudStore.toggleMute()}
      >
        {#if hud.muted}
          <VolumeX size={16} />
          Unmute Audio
        {:else}
          <Volume2 size={16} />
          Mute Audio
        {/if}
      </button>

      <button
        type="button"
        class="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/10 bg-transparent px-4 py-2.5 text-sm font-semibold text-zinc-400 transition hover:bg-white/5 hover:text-zinc-100"
        onclick={() => hudStore.returnToTitle()}
      >
        <Home size={16} />
        Title Screen
      </button>
    </div>
  </div>
</div>
