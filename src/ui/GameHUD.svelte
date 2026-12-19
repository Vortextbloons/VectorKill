<script lang="ts">
  import { Flame, Gift, Pause, Sparkles, User, Volume2, VolumeX, Wind } from '@lucide/svelte';
  import { formatRunTime, hudStore } from '../state/hudStore.svelte';
  import Minimap from './Minimap.svelte';
  import UpgradeIcon from './UpgradeIcon.svelte';

  const hud = $derived(hudStore.state);
  const hpPct = $derived(Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100)));
  const xpPct = $derived(Math.max(0, Math.min(100, (hud.xp / Math.max(1, hud.xpToNext)) * 100)));
  const momPct = $derived(Math.round(hud.momentum * 100));
  const chestSpan = $derived(Math.max(1, hud.nextChestKills - hud.prevChestKills));
  const chestPct = $derived(
    Math.max(0, Math.min(100, ((hud.kills - hud.prevChestKills) / chestSpan) * 100)),
  );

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
    if (hud.kills > prevKills) killPopKey++;
    prevKills = hud.kills;
  });

  $effect(() => {
    if (hud.level > prevLevel) levelPopKey++;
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
    <!-- Left: Level, HP, Passive Meter, Kill Chest Progress (click to open Character Sheet) -->
    <button
      type="button"
      onclick={() => hudStore.toggleCharacterSheet()}
      class="pointer-events-auto vk-chamfer-sm w-64 cursor-pointer border border-white/12 bg-[#090c12]/80 px-3.5 py-2.5 text-left backdrop-blur-md transition hover:border-white/35"
      title="Open Character Sheet (C)"
    >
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

      <!-- HP bar -->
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

      <!-- Character Passive Meter (Momentum / Focus) -->
      <div class="mt-2 flex items-center gap-2">
        <span
          class="text-[9px] font-bold tracking-[0.18em] uppercase"
          style:color={hud.passiveOverdrive ? hud.passiveAccentHex : '#94a3b8'}
        >
          {hud.passiveShortLabel}
        </span>
        <div class="h-1 flex-1 overflow-hidden bg-zinc-900">
          <div
            class="h-full transition-[width] duration-75"
            style:width={`${momPct}%`}
            style:background-color={hud.passiveAccentHex}
            style:box-shadow={hud.passiveOverdrive ? `0 0 8px ${hud.passiveAccentHex}` : undefined}
          ></div>
        </div>
        <span class="w-8 text-right font-mono text-[10px] font-bold text-zinc-300 tabular-nums">
          {momPct}%
        </span>
      </div>

      <!-- Next Kill-Threshold Item Chest Progress -->
      <div class="mt-1.5 flex items-center gap-2">
        <Gift size={11} class="shrink-0 text-amber-400" />
        <div class="h-1 flex-1 overflow-hidden bg-zinc-900">
          <div
            class="h-full bg-amber-400 transition-[width] duration-150"
            style:width={`${chestPct}%`}
          ></div>
        </div>
        <span class="font-mono text-[9px] font-bold text-amber-300 tabular-nums">
          {hud.kills}/{hud.nextChestKills}
        </span>
      </div>
    </button>

    <!-- Center: Timer & Wave Cadence + Buffs -->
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

      {#if hud.phase === 'CHEST_OPENING'}
        <div class="vk-chamfer-sm flex items-center gap-1.5 border border-amber-300/50 bg-[#0d1017]/85 px-2.5 py-1 text-[10px] font-bold tracking-wider text-amber-200 uppercase backdrop-blur-sm">
          <Gift size={11} class="animate-pulse" />
          <span>Cracking the seal…</span>
          <span class="font-mono text-[9px] font-bold text-zinc-400 normal-case">Space to burst it open</span>
        </div>
      {/if}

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

    <!-- Right: Kills + Character Sheet + Skill Tree Button + Controls -->
    <div class="flex items-start gap-2">
      <button
        type="button"
        class="pointer-events-auto vk-chamfer-sm flex h-[42px] cursor-pointer items-center gap-1.5 border border-white/12 bg-[#090c12]/80 px-3 text-zinc-300 backdrop-blur-md transition hover:border-white/35 hover:bg-[#151c29] hover:text-white"
        onclick={() => hudStore.toggleCharacterSheet()}
        aria-label="Open Character Sheet"
      >
        <User size={14} class="text-zinc-300" />
        <span class="hidden font-mono text-[11px] font-black tracking-wider uppercase sm:inline">Hero</span>
        <span class="border border-white/15 bg-black/40 px-1 font-mono text-[9px] text-zinc-400">C</span>
      </button>

      <button
        type="button"
        class="pointer-events-auto vk-chamfer-sm flex h-[42px] cursor-pointer items-center gap-1.5 border px-3 backdrop-blur-md transition {hud.skillPoints > 0
          ? 'animate-pulse border-amber-300/80 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
          : 'border-white/12 bg-[#090c12]/80 text-zinc-300 hover:border-white/35 hover:bg-[#151c29]'}"
        onclick={() => hudStore.toggleSkillTree()}
        aria-label="Open Skill Tree"
      >
        <Sparkles size={14} class={hud.skillPoints > 0 ? 'text-amber-300' : 'text-zinc-400'} />
        <span class="font-mono text-[11px] font-black tracking-wider uppercase">
          {hud.skillPoints > 0 ? `${hud.skillPoints} SP` : 'Tree'}
        </span>
        <span class="border border-white/15 bg-black/40 px-1 font-mono text-[9px] text-zinc-400">T</span>
      </button>

      <div class="vk-chamfer-sm flex h-[42px] items-baseline gap-2 border border-white/12 bg-[#090c12]/80 px-3.5 pt-2 backdrop-blur-md">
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

  <!-- Bottom Row: Active Build Strips + 2 Active Ability Slots + Minimap -->
  <div class="mt-auto flex items-end justify-between gap-4 px-4 pb-4 sm:px-6">
    <!-- Left: Active Mutations & Rarity-Tinted Items -->
    <div class="flex max-w-[36vw] flex-col gap-1.5">
      {#if hud.activeMutations.length > 0}
        <div class="flex flex-wrap gap-1.5">
          {#each hud.activeMutations as item (item.id)}
            <div
              class="vk-chamfer-sm flex items-center gap-1.5 border border-red-400/25 bg-[#090c12]/82 px-2 py-1 backdrop-blur-md"
              title={`${item.name} (Mutation ×${item.stacks})`}
            >
              <UpgradeIcon id={item.id} size={16} color={item.accentColor} />
              <span class="font-mono text-[10px] font-bold text-zinc-200 tabular-nums">×{item.stacks}</span>
            </div>
          {/each}
        </div>
      {/if}

      {#if hud.activeItems.length > 0}
        <div class="flex flex-wrap gap-1.5">
          {#each hud.activeItems as item (item.id)}
            <div
              class="vk-chamfer-sm flex items-center gap-1.5 border bg-[#090c12]/82 px-2 py-1 backdrop-blur-md"
              style:border-color={`${item.accentColor}55`}
              title={`${item.name} (${item.rarity} ×${item.stacks})`}
            >
              <UpgradeIcon id={item.id} size={16} color={item.accentColor} />
              <span class="font-mono text-[10px] font-bold tabular-nums" style:color={item.accentColor}>
                ×{item.stacks}
              </span>
            </div>
          {/each}
        </div>
      {/if}
    </div>

    <!-- Center: 2 Active Ability Slots (SPACE / E) -->
    <div class="flex items-center gap-2.5">
      {#each hud.abilities as ab (ab.id)}
        {@const ready = ab.charges > 0}
        {@const cdPct = ready ? 0 : Math.min(100, (ab.cooldownLeft / Math.max(0.01, ab.cooldownMax)) * 100)}
        <button
          type="button"
          onclick={() => hudStore.triggerAbility(ab.slot)}
          class="pointer-events-auto vk-chamfer-sm relative flex h-14 w-36 cursor-pointer flex-col justify-between overflow-hidden border bg-[#090c12]/85 px-2.5 py-1.5 text-left backdrop-blur-md transition {ready
            ? 'hover:brightness-125'
            : 'opacity-75'}"
          style:border-color={ready ? ab.accentHex : 'rgba(255,255,255,0.12)'}
        >
          {#if !ready}
            <div
              class="pointer-events-none absolute inset-x-0 bottom-0 bg-black/65"
              style:height={`${cdPct}%`}
            ></div>
          {/if}

          <div class="relative flex items-center justify-between">
            <span class="border border-white/20 bg-black/55 px-1.5 py-0.5 font-mono text-[9px] font-black text-zinc-200">
              {ab.keyLabel}
            </span>
            {#if ab.maxCharges > 1}
              <div class="flex items-center gap-1">
                {#each Array.from({ length: ab.maxCharges }) as _, ci}
                  <span
                    class="h-2 w-2 rotate-45 border"
                    style:border-color={ab.accentHex}
                    style:background-color={ci < ab.charges ? ab.accentHex : 'transparent'}
                  ></span>
                {/each}
              </div>
            {:else if !ready}
              <span class="font-mono text-[11px] font-black text-zinc-200 tabular-nums">
                {ab.cooldownLeft.toFixed(1)}s
              </span>
            {:else}
              <span class="font-mono text-[9px] font-black uppercase" style:color={ab.accentHex}>
                Ready
              </span>
            {/if}
          </div>

          <div class="relative truncate text-[11px] font-black tracking-wide text-white uppercase">
            {ab.name}
          </div>
        </button>
      {/each}
    </div>

    <div class="shrink-0">
      <Minimap />
    </div>
  </div>
</div>
