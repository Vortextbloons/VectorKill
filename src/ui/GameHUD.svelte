<script lang="ts">
  import { Flame, Gift, Pause, Sparkles, User, Volume2, VolumeX, Wind } from '@lucide/svelte';
  import { formatRunTime, hudStore } from '../state/hudStore.svelte';
  import Minimap from './Minimap.svelte';
  import LootDisplay from './LootDisplay.svelte';
  import SkillNodeIcon from './SkillNodeIcon.svelte';
  import UpgradeIcon from './UpgradeIcon.svelte';

  const hud = $derived(hudStore.state);
  const furnace = $derived(hud.characterId === 'raigo');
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

<div class="pointer-events-none vk-safe-frame absolute inset-0 flex flex-col justify-between">
  <!-- Full-width razor XP Bar -->
  <div class="relative h-[5px] w-full bg-black/75">
    <div
      class="h-full bg-gradient-to-r from-sky-500 via-cyan-400 to-white/90 shadow-[0_0_12px_rgba(56,189,248,0.6)] transition-[width] duration-100"
      style:width={`${xpPct}%`}
    ></div>
  </div>

  <!-- Top HUD Row: HP card + buttons on row 1, timer drops to its own row on phones -->
  <div class="flex flex-wrap items-start gap-x-2 gap-y-2 px-3 pt-2.5 min-[480px]:px-4 sm:justify-between sm:px-6 sm:pt-3">
    <!-- Left: Level, HP, Passive Meter, Kill Chest Progress (click to open Character Sheet) -->
    <button
      type="button"
      onclick={() => hudStore.toggleCharacterSheet()}
      class="pointer-events-auto vk-chamfer-sm min-w-0 flex-1 cursor-pointer border border-white/12 bg-[#090c12]/80 px-3 py-2.5 text-left backdrop-blur-md transition hover:border-white/35 min-[480px]:max-w-[240px] sm:w-64 sm:flex-none sm:px-3.5"
      title="Open Character Sheet (C)"
    >
      <div class="flex items-baseline justify-between">
        <div class="flex items-baseline gap-2">
          {#key levelPopKey}
            <span class="vk-pop inline-block font-mono text-xs font-black tracking-wider text-sky-400 tabular-nums">
              LV {hud.level}
            </span>
          {/key}
          <span class="truncate text-[11px] font-bold tracking-[0.18em] text-zinc-200 uppercase">
            {hud.characterName}
          </span>
        </div>
        <span class="font-mono text-xs font-bold text-zinc-200 tabular-nums">
          {Math.ceil(hud.hp)}<span class="text-zinc-500">/{hud.maxHp}</span>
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

      {#if hud.shieldMax > 0}
        <div class="mt-1 flex items-center gap-2 text-teal-200">
          <span class="text-[9px] font-bold tracking-widest uppercase">{furnace ? 'Shield' : 'Ward'}</span>
          <div class="h-1 flex-1 bg-teal-950">
            <div class="h-full bg-teal-300 transition-[width] duration-100"
              style:width={Math.min(100, 100 * hud.shieldHp / hud.shieldMax) + '%'}></div>
          </div>
          <span class="font-mono text-[10px] font-bold">{Math.ceil(hud.shieldHp)}/{hud.shieldMax}</span>
        </div>
      {/if}

      <!-- Character passive meter -->
      <div class="mt-2 flex items-center gap-2">
        <span
          class="text-[9px] font-bold tracking-[0.18em] uppercase"
          style:color={hud.passiveOverdrive ? hud.passiveAccentHex : '#94a3b8'}
        >
          {furnace && hud.passiveOverdrive ? 'Overdrive' : hud.passiveShortLabel}
        </span>
        <div class={['h-1 flex-1 overflow-hidden bg-zinc-900', { furnace, venting: furnace && hud.passiveOverdrive }]}>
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

    <!-- Center: Timer & Wave Cadence + Buffs (own centered row under the top bar on phones) -->
    <div class="order-3 flex w-full flex-col items-center gap-1.5 sm:order-none sm:w-auto">
      <div class="vk-chamfer-sm border border-white/12 bg-[#090c12]/80 px-3.5 py-1.5 backdrop-blur-md sm:px-5 sm:py-2">
        <div class="text-center font-mono text-lg leading-none font-black tracking-tight text-white tabular-nums min-[480px]:text-2xl">
          {formatRunTime(hud.elapsedSeconds)}
        </div>
        <div class="mt-0.5 flex items-center justify-center gap-2 text-[9px] font-bold tracking-[0.22em] uppercase">
          <span class={hud.wavePhase === 'burst' ? 'text-red-400' : 'text-zinc-400'}>
            {hud.wavePhase === 'burst' ? 'Burst' : 'Lull'}
          </span>
          <span class="text-zinc-600">/</span>
          <span class="font-mono text-amber-300 tabular-nums">
            {#if hud.boss}Boss encounter{:else}Elite {Math.ceil(hud.nextEliteSeconds)}s{/if}
          </span>
        </div>
        <div class="mt-1.5 hidden items-center justify-center gap-2 border-t border-white/10 pt-1.5 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap min-[480px]:flex [@media(max-height:520px)]:hidden">
          <span class={hud.enemyLevel >= 11 ? 'text-rose-300' : 'text-orange-300'}>{hud.difficultyLabel}</span>
          <span class="font-mono text-zinc-200 tabular-nums">Enemy LV {hud.enemyLevel}</span>
        </div>
      </div>

      {#if hud.boss}
        <div class="vk-chamfer-sm w-52 border px-3 py-2 text-center backdrop-blur-md sm:w-72"
          style:border-color={hud.boss.color} style:background-color="#090c12e8">
          <div class="text-xs font-black uppercase tracking-[0.15em] text-white">{hud.boss.name}</div>
          <div class="mt-1 text-[10px] font-semibold" style:color={hud.boss.color}>
            {hud.boss.arriving ? 'Arriving' : `Phase ${hud.boss.phase}/${hud.boss.phaseCount} · ${hud.boss.phaseName}`}
          </div>
          <div class="relative mt-2 h-1.5 overflow-hidden bg-zinc-800"
            role="progressbar" aria-label={`${hud.boss.name} health`} aria-valuemin={0}
            aria-valuemax={100} aria-valuenow={Math.ceil(hud.boss.health * 100)}>
            <div class="h-full transition-[width] duration-150" style:width={`${hud.boss.health * 100}%`}
              style:background-color={hud.boss.color}></div>
            {#each hud.boss.phaseBreaks as threshold (threshold)}
              <div class="absolute inset-y-0 w-px bg-zinc-950" style:left={`${threshold * 100}%`}></div>
            {/each}
          </div>
        </div>
      {:else if hud.nextBoss}
        <div class="vk-chamfer-sm border border-white/10 bg-[#090c12]/85 px-2.5 py-1 text-center text-[10px] text-zinc-300">
          <div class="font-bold">{hud.nextBoss.name}</div>
          <div class="font-mono text-zinc-300 tabular-nums">
            {#if hud.level < hud.nextBoss.requiredLevel && hud.elapsedSeconds < hud.nextBoss.arrivalSeconds}
              LV {hud.nextBoss.requiredLevel} + {formatRunTime(hud.nextBoss.earliestSeconds)}
              <span class="text-zinc-400">or {formatRunTime(hud.nextBoss.arrivalSeconds)}</span>
            {:else}
              {formatRunTime(hud.nextBoss.arrivalSeconds)}
            {/if}
          </div>
        </div>
      {/if}

      {#if hud.phase === 'CHEST_OPENING'}
        <button
          type="button"
          onclick={() => {
            if (navigator.vibrate) navigator.vibrate(10);
            hudStore.triggerAbility(0);
          }}
          class="pointer-events-auto vk-chamfer-sm flex cursor-pointer items-center gap-1.5 border border-amber-300/50 bg-[#0d1017]/85 px-2.5 py-1.5 text-[10px] font-bold tracking-wider text-amber-200 uppercase backdrop-blur-sm transition hover:border-amber-200"
        >
          <Gift size={11} class="animate-pulse" />
          <span>Cracking the seal…</span>
          <span class="vk-no-touch font-mono text-[9px] font-bold text-zinc-400 normal-case">Space to burst it open</span>
          <span class="vk-touch-only font-mono text-[9px] font-bold text-zinc-400 normal-case">Tap to burst it open</span>
        </button>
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
    <div class="ml-auto flex items-start gap-1.5 sm:ml-0 sm:gap-2">
      <!-- Redundant with the HP card on phones — only shown where there is room -->
      <button
        type="button"
        class="pointer-events-auto vk-chamfer-sm hidden h-11 cursor-pointer items-center gap-1.5 border border-white/12 bg-[#090c12]/80 px-3 text-zinc-300 backdrop-blur-md transition hover:border-white/35 hover:bg-[#151c29] hover:text-white min-[540px]:flex"
        onclick={() => hudStore.toggleCharacterSheet()}
        aria-label="Open Character Sheet"
      >
        <User size={14} class="text-zinc-300" />
        <span class="hidden font-mono text-[11px] font-black tracking-wider uppercase sm:inline">Hero</span>
        <span class="vk-no-touch border border-white/15 bg-black/40 px-1 font-mono text-[9px] text-zinc-400">C</span>
      </button>

      <button
        type="button"
        class="pointer-events-auto vk-chamfer-sm flex h-11 cursor-pointer items-center gap-1.5 border px-3 backdrop-blur-md transition {hud.skillPoints > 0
          ? 'animate-pulse border-amber-300/80 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
          : 'border-white/12 bg-[#090c12]/80 text-zinc-300 hover:border-white/35 hover:bg-[#151c29]'}"
        onclick={() => hudStore.toggleSkillTree()}
        aria-label="Open Skill Tree"
      >
        <Sparkles size={14} class={hud.skillPoints > 0 ? 'text-amber-300' : 'text-zinc-400'} />
        <span class="font-mono text-[11px] font-black tracking-wider uppercase">
          {hud.skillPoints > 0 ? `${hud.skillPoints} SP` : 'Tree'}
        </span>
        <span class="vk-no-touch border border-white/15 bg-black/40 px-1 font-mono text-[9px] text-zinc-400">T</span>
      </button>

      <div class="vk-chamfer-sm hidden h-11 items-baseline gap-2 border border-white/12 bg-[#090c12]/80 px-3.5 pt-2 backdrop-blur-md lg:flex">
        <span class="text-[10px] font-bold tracking-[0.2em] text-zinc-400 uppercase">KO</span>
        {#key killPopKey}
          <span class="vk-pop inline-block font-mono text-xl font-black text-white tabular-nums">{hud.kills}</span>
        {/key}
      </div>

      <button
        type="button"
        class="pointer-events-auto vk-chamfer-sm inline-flex h-11 w-11 cursor-pointer items-center justify-center border border-white/12 bg-[#090c12]/80 text-zinc-200 backdrop-blur-md transition hover:border-white/35 hover:bg-[#151c29]"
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
        class="pointer-events-auto vk-chamfer-sm inline-flex h-11 w-11 cursor-pointer items-center justify-center border border-white/12 bg-[#090c12]/80 text-zinc-200 backdrop-blur-md transition hover:border-white/35 hover:bg-[#151c29]"
        onclick={() => hudStore.togglePause()}
        aria-label="Pause game"
      >
        <Pause size={16} />
      </button>
    </div>
  </div>

  <!-- Bottom Row: Active Build Strips + 2 Active Ability Slots + Minimap -->
  <div class="mt-auto flex items-end justify-between gap-2 px-3 pb-3 min-[480px]:gap-4 min-[480px]:px-4 sm:px-6 sm:pb-4">
    <!-- Left: Active Mutations & Rarity-Tinted Items -->
    <div class="relative flex max-w-[29vw] flex-col gap-1.5 min-[480px]:max-w-[36vw]">
      <div class="absolute bottom-full left-0 mb-3 flex flex-col gap-1" aria-live="polite">
        {#each hud.recentRewards as reward (reward.id + ':' + reward.stacks)}
          {@const rank = reward.stacks + 1}
          {@const maxed = !reward.infinite && rank >= reward.maxStacks}
          <div class="reward {reward.isMutation ? 'vk-chamfer-sm' : 'rounded-xl border'} flex w-max max-w-[66vw] items-center gap-3 overflow-hidden border-l-2 bg-[#080e19]/95 px-3 py-2 min-[480px]:max-w-[36vw]"
            style:color={reward.accentColor} style:border-color={reward.accentColor}
            style:animation-play-state={hud.phase === 'PLAYING' ? 'running' : 'paused'}>
            {#if reward.isMutation}
              <UpgradeIcon id={reward.id} size={25} color={reward.accentColor} />
            {:else}
              <LootDisplay id={reward.id} color={reward.accentColor} compact />
            {/if}
            <div class="min-w-0">
              <div class="text-[9px] font-black tracking-[0.16em] uppercase">
                {reward.isMutation ? 'Mutation' : reward.rarity + ' item collected'} &middot; {maxed ? 'Maxed' : rank === 1 ? 'New' : 'Stack ' + rank}
              </div>
              <div class="truncate text-sm font-black text-white">{reward.name}</div>
            </div>
          </div>
        {/each}
      </div>
      {#if hud.activeMutations.length > 0}
        <div class="flex flex-wrap gap-1.5">
          {#each hud.activeMutations as item (item.id + ':' + item.stacks)}
            <div
              class="build-chip vk-chamfer-sm flex items-center gap-1.5 border border-red-400/25 bg-[#090c12]/82 px-2 py-1 backdrop-blur-md"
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
          {#each hud.activeItems as item (item.id + ':' + item.stacks)}
            <div
              class="build-chip vk-chamfer-sm flex items-center gap-1.5 border bg-[#090c12]/82 px-2 py-1 backdrop-blur-md"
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

    <!-- Center: 2 Active Ability Slots (SPACE / E · tap on touch) -->
    <div class="flex items-center gap-2 sm:gap-2.5">
      {#each hud.abilities as ab (ab.id)}
        {@const ready = ab.charges > 0}
        {@const cdPct = ready ? 0 : Math.min(100, (ab.cooldownLeft / Math.max(0.01, ab.cooldownMax)) * 100)}
        <button
          type="button"
          onclick={() => {
            if (navigator.vibrate) navigator.vibrate(12);
            hudStore.triggerAbility(ab.slot);
          }}
          aria-label={`${ab.name} ability`}
          class="pointer-events-auto vk-chamfer-sm relative flex h-16 w-[104px] cursor-pointer flex-col justify-between overflow-hidden border bg-[#090c12]/85 px-2.5 py-1.5 text-left backdrop-blur-md transition min-[480px]:w-30 sm:h-14 lg:w-36 {ready
            ? 'hover:brightness-125'
            : 'opacity-75'}"
          style:border-color={ready ? ab.accentHex : 'rgba(255,255,255,0.12)'}
        >
          {#if furnace}
            <SkillNodeIcon id={ab.slot === 0 ? 'r_ab1_1' : 'r_ab2_1'} size={48} color={ab.accentHex}
              class="pointer-events-none absolute -right-1 -bottom-1 opacity-25" />
          {/if}
          {#key ab.charges}
            {#if ab.flashing}
              <span class="charge-glint pointer-events-none absolute inset-0" style:background-color={ab.accentHex}></span>
            {/if}
          {/key}
          {#if !ready}
            <div
              class="pointer-events-none absolute inset-x-0 bottom-0 bg-black/65"
              style:height={`${cdPct}%`}
            ></div>
          {/if}

          <div class="relative flex items-center justify-between">
            <span class="vk-no-touch border border-white/20 bg-black/55 px-1.5 py-0.5 font-mono text-[9px] font-black text-zinc-200">
              {ab.keyLabel}
            </span>
            <span class="vk-touch-only border border-white/20 bg-black/55 px-1.5 py-0.5 font-mono text-[9px] font-black text-zinc-200">
              TAP
            </span>
            {#if ab.maxCharges > 1}
              <div class="flex items-center gap-1">
                {#each { length: ab.maxCharges } as _, ci (ci)}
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

          <div class="relative truncate text-[9px] font-black tracking-[0.02em] text-white uppercase min-[480px]:text-[11px] min-[480px]:tracking-wide">
            {ab.name}
          </div>
        </button>
      {/each}
    </div>

    <div class="hidden shrink-0 min-[480px]:block">
      <Minimap />
    </div>
  </div>
</div>

<style>
  .furnace {
    height: 6px;
    background-color: #3e211a;
    mask-image: repeating-linear-gradient(to right, black 0 calc(25% - 2px), transparent calc(25% - 2px) 25%);
  }
  .furnace > div {
    background-image: linear-gradient(to right, #d94811, transparent 70%, #ffd166);
  }
  .venting > div {
    background-image: linear-gradient(to right, #ff8e1d, #fff5cf);
  }
  @media (prefers-reduced-motion: no-preference) {
    .reward { animation: reward-in 2.2s ease-out both; }
    .build-chip { animation: stamp 380ms ease-out; }
    .charge-glint { animation: sweep 240ms ease-out both; }
    @keyframes reward-in {
      0% { opacity: 0; transform: translateX(-18px); }
      9%, 82% { opacity: 1; transform: translateX(0); }
      100% { opacity: 0; transform: translateY(-8px); }
    }
    @keyframes stamp {
      0% { transform: scale(1.22); filter: brightness(3); }
      55% { transform: scale(0.95); }
    }
    @keyframes sweep {
      from { opacity: 0.65; transform: translateX(-85%) skewX(-20deg); }
      to { opacity: 0; transform: translateX(85%) skewX(-20deg); }
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .charge-glint { opacity: 0.15; }
  }
</style>
