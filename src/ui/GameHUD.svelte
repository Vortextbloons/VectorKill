<script lang="ts">
  import { Flame, Pause, Volume2, VolumeX, Wind } from '@lucide/svelte';
  import { formatRunTime, hudStore } from '../state/hudStore.svelte';
  import Minimap from './Minimap.svelte';
  import UpgradeIcon from './UpgradeIcon.svelte';

  const hud = $derived(hudStore.state);
  const hpPct = $derived(Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100)));
  const xpPct = $derived(Math.max(0, Math.min(100, (hud.xp / Math.max(1, hud.xpToNext)) * 100)));
  const momPct = $derived(Math.round(hud.momentum * 100));

  // Trailing ghost HP bar & micro-pop counters for crisp damage/KO feedback
  let trailHpPct = $state(100);
  let killPopKey = $state(0);
  let levelPopKey = $state(0);
  let prevKills = 0;
  let prevLevel = 1;

  $effect(() => {
    const target = hpPct;
    if (target >= trailHpPct) {
      trailHpPct = target;
      return;
    }
    const timer = setTimeout(() => {
      trailHpPct = target;
    }, 220);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    if (hud.kills > prevKills) {
      killPopKey++;
    }
    prevKills = hud.kills;
  });

  $effect(() => {
    if (hud.level > prevLevel) {
      levelPopKey++;
    }
    prevLevel = hud.level;
  });
</script>

<div class="pointer-events-none absolute inset-0 flex flex-col justify-between">
  <!-- Full-width razor XP Bar -->
  <div class="relative h-[5px] w-full bg-black/75">
    <div
      class="h-full bg-gradient-to-r from-sky-500 via-cyan-400 to-white/90 shadow-[0_0_12px_rgba(56,189,248,0.6)] transition-[width] duration-100"
      style:width={`${xpPct}%`}
    ></div>
  </div>

  <!-- Top HUD Row -->
  <div class="flex items-start justify-between px-4 pt-3 sm:px-6">
    <!-- Left: Level, HP, Momentum -->
    <div class="vk-chamfer-sm w-64 border border-white/12 bg-[#090c12]/80 px-3.5 py-2.5 backdrop-blur-md">
      <div class="flex items-baseline justify-between">
        <div class="flex items-baseline gap-2">
          {#key levelPopKey}
            <span class="vk-pop inline-block font-mono text-xs font-black tracking-wider text-sky-400 tabular-nums">
              LV {hud.level}
            </span>
          {/key}
          <span class="text-[11px] font-bold tracking-[0.18em] text-zinc-200 uppercase">
            {hud.characterName}
          </span>
        </div>
        <span class="font-mono text-xs font-bold text-zinc-200 tabular-nums">
          {hud.hp}<span class="text-zinc-500">/{hud.maxHp}</span>
        </span>
      </div>

      <!-- Crisp angular HP bar with delayed white/rose drain trail -->
      <div class="relative mt-2 h-2 w-full overflow-hidden bg-zinc-900">
        <div
          class="absolute inset-y-0 left-0 bg-rose-200/80 transition-[width] duration-350 ease-out"
          style:width={`${trailHpPct}%`}
        ></div>
        <div
          class="relative h-full transition-[width] duration-75 {hpPct < 30
            ? 'vk-low-hp bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.75)]'
            : 'bg-emerald-400'}"
          style:width={`${hpPct}%`}
        ></div>
      </div>

      <!-- Momentum ramp bar -->
      <div class="mt-2 flex items-center gap-2">
        <span class="text-[9px] font-bold tracking-[0.2em] text-zinc-400 uppercase">Mom</span>
        <div class="h-1 flex-1 overflow-hidden bg-zinc-900">
          <div
            class="h-full transition-[width] duration-75 {momPct >= 95
              ? 'bg-cyan-200 shadow-[0_0_8px_rgba(103,232,249,0.85)]'
              : momPct >= 80
                ? 'bg-cyan-300'
                : 'bg-sky-500'}"
            style:width={`${momPct}%`}
          ></div>
        </div>
        <span class="w-8 text-right font-mono text-[10px] font-bold text-zinc-300 tabular-nums">
          {momPct}%
        </span>
      </div>
    </div>

    <!-- Center: Timer & Wave Cadence + Active Shrine/Windstream Buffs -->
    <div class="flex flex-col items-center gap-1.5">
      <div class="vk-chamfer-sm border border-white/12 bg-[#090c12]/80 px-5 py-2 backdrop-blur-md">
        <div class="text-center font-mono text-2xl font-black tracking-tight text-white tabular-nums">
          {formatRunTime(hud.elapsedSeconds)}
        </div>
        <div class="mt-0.5 flex items-center justify-center gap-2 text-[9px] font-bold tracking-[0.22em] uppercase">
          <span class={hud.wavePhase === 'burst' ? 'text-red-400' : 'text-zinc-400'}>
            {hud.wavePhase === 'burst' ? 'Burst' : 'Lull'}
          </span>
          <span class="text-zinc-600">/</span>
          <span class="font-mono text-amber-300 tabular-nums">
            Elite {Math.ceil(hud.nextEliteSeconds)}s
          </span>
        </div>
      </div>

      {#if hud.wrathBuffSeconds > 0 || hud.slipstreamSeconds > 0}
        <div class="flex items-center gap-1.5">
          {#if hud.wrathBuffSeconds > 0}
            <div class="vk-chamfer-sm flex items-center gap-1 border border-orange-400/50 bg-orange-950/75 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-orange-200 uppercase backdrop-blur-sm">
              <Flame size={11} class="text-orange-400" />
              <span>Wrath</span>
              <span class="font-mono text-orange-300 tabular-nums">{hud.wrathBuffSeconds.toFixed(1)}s</span>
            </div>
          {/if}
          {#if hud.slipstreamSeconds > 0}
            <div class="vk-chamfer-sm flex items-center gap-1 border border-sky-400/50 bg-sky-950/75 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-sky-200 uppercase backdrop-blur-sm">
              <Wind size={11} class="text-sky-400" />
              <span>Gale</span>
              <span class="font-mono text-sky-300 tabular-nums">{hud.slipstreamSeconds.toFixed(1)}s</span>
            </div>
          {/if}
        </div>
      {/if}
    </div>

    <!-- Right: Kills + Crisp Controls -->
    <div class="flex items-start gap-2">
      <div class="vk-chamfer-sm flex items-baseline gap-2 border border-white/12 bg-[#090c12]/80 px-3.5 py-2 backdrop-blur-md">
        <span class="text-[10px] font-bold tracking-[0.2em] text-zinc-400 uppercase">KO</span>
        {#key killPopKey}
          <span class="vk-pop inline-block font-mono text-xl font-black text-white tabular-nums">{hud.kills}</span>
        {/key}
      </div>

      <button
        type="button"
        class="pointer-events-auto vk-chamfer-sm inline-flex h-[42px] w-[42px] cursor-pointer items-center justify-center border border-white/12 bg-[#090c12]/80 text-zinc-200 backdrop-blur-md transition hover:border-white/35 hover:bg-[#151c29]"
        onclick={() => hudStore.toggleMute()}
        aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
      >
        {#if hud.muted}
          <VolumeX size={16} />
        {:else}
          <Volume2 size={16} />
        {/if}
      </button>

      <button
        type="button"
        class="pointer-events-auto vk-chamfer-sm inline-flex h-[42px] w-[42px] cursor-pointer items-center justify-center border border-white/12 bg-[#090c12]/80 text-zinc-200 backdrop-blur-md transition hover:border-white/35 hover:bg-[#151c29]"
        onclick={() => hudStore.togglePause()}
        aria-label="Pause game"
      >
        <Pause size={16} />
      </button>
    </div>
  </div>

  <!-- Bottom Active Build Icon Strip + Isometric Tactical Minimap -->
  <div class="mt-auto flex items-end justify-between gap-4 px-4 pb-4 sm:px-6">
    <div class="flex flex-wrap gap-1.5">
      {#each hud.activeMutations as item (item.id)}
        <div
          class="relative flex h-10 w-10 items-center justify-center border bg-[#090c12]/86 backdrop-blur-sm"
          style:border-color={`${item.accentColor}66`}
          title={`${item.name} ×${item.stacks}`}
        >
          <span
            class="absolute top-0 right-0 left-0 h-[2px]"
            style:background-color={item.accentColor}
          ></span>
          <UpgradeIcon id={item.id} size={24} color={item.accentColor} />
          {#if item.stacks > 1}
            <span class="absolute right-0.5 bottom-0 font-mono text-[9px] font-black text-white drop-shadow tabular-nums">
              {item.stacks}
            </span>
          {/if}
        </div>
      {/each}
    </div>

    <div class="hidden sm:block">
      <Minimap />
    </div>
  </div>
</div>
