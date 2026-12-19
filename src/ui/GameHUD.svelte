<script lang="ts">
  import { Flame, Pause, Skull, Volume2, VolumeX, Wind } from '@lucide/svelte';
  import { formatRunTime, hudStore } from '../state/hudStore.svelte';

  const hud = $derived(hudStore.state);
  const hpPct = $derived(Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100)));
  const xpPct = $derived(Math.max(0, Math.min(100, (hud.xp / Math.max(1, hud.xpToNext)) * 100)));
  const momPct = $derived(Math.round(hud.momentum * 100));
</script>

<div class="pointer-events-none absolute inset-0 flex flex-col justify-between">
  <!-- Top XP Bar spanning full width -->
  <div class="relative h-2 w-full bg-zinc-950/85">
    <div
      class="h-full bg-gradient-to-r from-sky-500 via-cyan-400 to-sky-300 shadow-[0_0_12px_rgba(56,189,248,0.65)] transition-[width] duration-100"
      style:width={`${xpPct}%`}
    ></div>
  </div>

  <!-- Top HUD Row -->
  <div class="flex items-start justify-between px-4 pt-3 sm:px-6">
    <!-- Left: Level, HP, Momentum -->
    <div class="w-64 space-y-2 rounded-xl border border-white/10 bg-zinc-950/70 p-3 backdrop-blur-md">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2">
          <span class="rounded-md bg-sky-500/20 px-2 py-0.5 text-xs font-black tracking-wide text-sky-300 ring-1 ring-sky-400/35 tabular-nums">
            LV {hud.level}
          </span>
          <span class="text-xs font-bold tracking-wider text-zinc-200 uppercase">{hud.characterName}</span>
        </div>
        <span class="text-xs font-semibold text-zinc-300 tabular-nums">
          {hud.hp}<span class="text-zinc-500">/{hud.maxHp}</span>
        </span>
      </div>

      <!-- HP bar -->
      <div class="h-2.5 w-full overflow-hidden rounded-full bg-zinc-900 ring-1 ring-white/10">
        <div
          class="h-full rounded-full transition-[width] duration-100 {hpPct < 30
            ? 'bg-gradient-to-r from-red-600 to-rose-400'
            : 'bg-gradient-to-r from-emerald-500 to-teal-300'}"
          style:width={`${hpPct}%`}
        ></div>
      </div>

      <!-- Momentum meter -->
      <div class="flex items-center gap-2 pt-0.5">
        <Wind size={12} class={momPct >= 80 ? 'text-sky-300' : 'text-zinc-400'} />
        <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-900">
          <div
            class="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-200 transition-[width] duration-75"
            style:width={`${momPct}%`}
          ></div>
        </div>
        <span class="w-8 text-right text-[10px] font-bold tracking-wide text-zinc-300 tabular-nums">
          {momPct}%
        </span>
      </div>
    </div>

    <!-- Center: Timer & Elite Countdown -->
    <div class="flex flex-col items-center">
      <div class="rounded-xl border border-white/12 bg-zinc-950/70 px-5 py-2 backdrop-blur-md">
        <div class="text-center text-2xl font-black tracking-tight text-white tabular-nums">
          {formatRunTime(hud.elapsedSeconds)}
        </div>
        <div class="mt-0.5 flex items-center justify-center gap-2 text-[10px] font-bold tracking-[0.18em] uppercase">
          <span class={hud.wavePhase === 'burst' ? 'text-red-400' : 'text-zinc-400'}>
            {hud.wavePhase === 'burst' ? 'WAVE BURST' : 'LULL'}
          </span>
          <span class="text-zinc-600">·</span>
          <span class="inline-flex items-center gap-1 text-amber-300 tabular-nums">
            <Flame size={10} />
            {Math.ceil(hud.nextEliteSeconds)}s
          </span>
        </div>
      </div>
    </div>

    <!-- Right: Kills + Action Buttons -->
    <div class="flex items-start gap-2">
      <div class="flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-950/70 px-3.5 py-2.5 backdrop-blur-md">
        <Skull size={16} class="text-rose-400" />
        <span class="text-lg font-black text-white tabular-nums">{hud.kills}</span>
      </div>

      <button
        type="button"
        class="pointer-events-auto inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-zinc-950/70 text-zinc-200 backdrop-blur-md transition hover:border-white/25 hover:bg-zinc-800/85"
        onclick={() => hudStore.toggleMute()}
        aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
      >
        {#if hud.muted}
          <VolumeX size={18} />
        {:else}
          <Volume2 size={18} />
        {/if}
      </button>

      <button
        type="button"
        class="pointer-events-auto inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-zinc-950/70 text-zinc-200 backdrop-blur-md transition hover:border-white/25 hover:bg-zinc-800/85"
        onclick={() => hudStore.togglePause()}
        aria-label="Pause game"
      >
        <Pause size={18} />
      </button>
    </div>
  </div>

  <!-- Bottom Active Mutations Strip -->
  <div class="mt-auto flex items-end justify-between px-4 pb-4 sm:px-6">
    <div class="flex flex-wrap gap-1.5">
      {#each hud.activeMutations as item (item.id)}
        <div
          class="flex items-center gap-1.5 rounded-lg border bg-zinc-950/80 px-2.5 py-1 text-[11px] font-bold backdrop-blur-md"
          style:border-color={`${item.accentColor}66`}
          style:color={item.isMutation ? item.accentColor : '#e2e8f0'}
        >
          <span class="h-1.5 w-1.5 rounded-full" style:background-color={item.accentColor}></span>
          <span>{item.name}</span>
          {#if item.stacks > 1}
            <span class="rounded bg-white/10 px-1 text-[10px] text-white tabular-nums">×{item.stacks}</span>
          {/if}
        </div>
      {/each}
    </div>
  </div>
</div>
