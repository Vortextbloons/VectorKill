<script lang="ts">
  import { onMount } from 'svelte';
  import { ChevronRight, Gift, Pause, Sparkles, User, Volume2, VolumeX } from '@lucide/svelte';
  import { formatRunTime, hudStore } from '../state/hudStore.svelte';
  import BuffBar from './BuffBar.svelte';
  import Minimap from './Minimap.svelte';
  import LootDisplay from './LootDisplay.svelte';
  import PassiveGauge from './PassiveGauge.svelte';
  import SkillNodeIcon from './SkillNodeIcon.svelte';
  import UpgradeIcon from './UpgradeIcon.svelte';

  const hud = $derived(hudStore.state);
  const hpPct = $derived(Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100)));
  const xpPct = $derived(Math.max(0, Math.min(100, (hud.xp / Math.max(1, hud.xpToNext)) * 100)));
  const chestSpan = $derived(Math.max(1, hud.nextChestKills - hud.prevChestKills));
  const chestPct = $derived(
    Math.max(0, Math.min(100, ((hud.kills - hud.prevChestKills) / chestSpan) * 100)),
  );

  const BUILD_SLOTS_DESKTOP = 5;
  const BUILD_SLOTS_MOBILE = 3;
  let narrow = $state(
    typeof window !== 'undefined' && window.matchMedia('(max-width: 479px)').matches,
  );

  onMount(() => {
    const mq = window.matchMedia('(max-width: 479px)');
    const sync = () => {
      narrow = mq.matches;
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  });

  const buildSlots = $derived(narrow ? BUILD_SLOTS_MOBILE : BUILD_SLOTS_DESKTOP);
  const visibleMutations = $derived(hud.activeMutations.slice(0, buildSlots));
  const hiddenMutations = $derived(hud.activeMutations.slice(visibleMutations.length));
  const visibleItems = $derived(hud.activeItems.slice(0, buildSlots));
  const hiddenItems = $derived(hud.activeItems.slice(visibleItems.length));

  // Cast on press (pointerdown), not release (click): the free thumb can fire an
  // ability mid-stick-drag without a precise lift, and touch-none on the pads stops
  // the browser stealing the two-thumb pair as a pinch gesture (which cancelled
  // the stick and swallowed the tap). preventDefault keeps focus off the pad so
  // Space/E stay on their player bindings instead of re-clicking a focused pad.
  function pressPad(e: PointerEvent, slot: 0 | 1, buzzMs: number): void {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    if (navigator.vibrate) navigator.vibrate(buzzMs);
    hudStore.triggerAbility(slot);
  }

  // Enter still activates a keyboard-focused pad (Space belongs to InputManager).
  function enterPad(e: KeyboardEvent, slot: 0 | 1, buzzMs: number): void {
    if (e.key !== 'Enter' || e.repeat) return;
    e.preventDefault();
    if (navigator.vibrate) navigator.vibrate(buzzMs);
    hudStore.triggerAbility(slot);
  }

  let trailHpPct = $state(100);
  let levelPopKey = $state(0);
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
    if (hud.level > prevLevel) levelPopKey++;
    prevLevel = hud.level;
  });
</script>

<div class="pointer-events-none vk-safe-frame absolute inset-0 flex flex-col">
  <!-- Razor XP bar with decile ticks -->
  <div class="relative h-[6px] w-full shrink-0 bg-black/75">
    <div
      class="h-full bg-gradient-to-r from-sky-500 via-cyan-400 to-white/90 shadow-[0_0_12px_rgba(56,189,248,0.6)] transition-[width] duration-100"
      style:width={`${xpPct}%`}
    ></div>
    <div
      class="absolute inset-0"
      style:background="repeating-linear-gradient(to right, transparent 0 calc(10% - 1px), rgba(9,11,16,0.55) calc(10% - 1px) 10%)"
      aria-hidden="true"
    ></div>
  </div>

  <!-- Compact top row: vitals card | timer chip | system buttons. One row tall on phones. -->
  <div class="flex items-start gap-2 px-3 pt-2 min-[480px]:gap-2.5 min-[480px]:px-4 sm:px-5">
    <!-- Vitals card — tap opens the character sheet -->
    <button
      type="button"
      onclick={() => hudStore.toggleCharacterSheet()}
      class="pointer-events-auto vk-chamfer-sm group min-w-0 flex-1 cursor-pointer border border-white/12 bg-[#090c12]/82 px-3 py-2 text-left backdrop-blur-md transition hover:border-white/35 min-[480px]:max-w-[280px] sm:max-w-[330px]"
      title="Open character sheet (C)"
      aria-label="Open character sheet"
    >
      <div class="flex items-baseline justify-between gap-2">
        <div class="flex min-w-0 items-baseline gap-1.5">
          {#key levelPopKey}
            <span class="vk-pop inline-block shrink-0 font-mono text-[11px] font-black tracking-wider text-sky-400 tabular-nums">
              LV {hud.level}
            </span>
          {/key}
          <span class="hidden truncate text-[10px] font-bold tracking-[0.18em] text-zinc-200 uppercase min-[480px]:inline">
            {hud.characterName}
          </span>
        </div>
        <span class="flex shrink-0 items-center gap-1">
          <span class="font-mono text-[11px] font-bold text-zinc-100 tabular-nums">
            {Math.ceil(hud.hp)}<span class="text-zinc-500">/{hud.maxHp}</span>
          </span>
          <ChevronRight
            size={12}
            class="text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-zinc-200"
          />
        </span>
      </div>

      <div class="relative mt-1.5 h-[9px] w-full overflow-hidden bg-zinc-900">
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

      <!-- Next-chest progress -->
      <div class="mt-1.5 flex items-center gap-1.5" title="Kills until the next item chest">
        <Gift size={11} class="shrink-0 text-amber-400" />
        <div class="h-[4px] min-w-0 flex-1 bg-zinc-900">
          <div class="h-full bg-amber-400 transition-[width] duration-150" style:width={`${chestPct}%`}></div>
        </div>
        <span class="shrink-0 font-mono text-[8px] font-bold text-amber-300 tabular-nums sm:text-[9px]">
          {hud.kills}/{hud.nextChestKills}
        </span>
      </div>
    </button>

    <!-- Timer chip -->
    <div class="vk-chamfer-sm shrink-0 border border-white/12 bg-[#090c12]/82 px-2.5 py-2 text-center backdrop-blur-md min-[480px]:px-3.5">
      <div class="font-mono text-base leading-none font-black tracking-tight text-white tabular-nums min-[480px]:text-xl sm:text-2xl">
        {formatRunTime(hud.elapsedSeconds)}
      </div>
      <div class="mt-1 flex items-center justify-center gap-1 text-[8px] font-bold tracking-[0.18em] uppercase min-[480px]:text-[9px]">
        <span class="h-1.5 w-1.5 shrink-0 rotate-45 {hud.wavePhase === 'burst' ? 'animate-pulse bg-red-500' : 'bg-zinc-500'}"></span>
        <span class={hud.wavePhase === 'burst' ? 'text-red-400' : 'text-zinc-400'}>
          {hud.wavePhase === 'burst' ? 'Burst' : 'Lull'}
        </span>
        <span class="text-zinc-600">/</span>
        <span class="font-mono text-amber-300 tabular-nums">
          {#if hud.boss}Boss{:else}Elite {Math.ceil(hud.nextEliteSeconds)}s{/if}
        </span>
      </div>
      <div class="mt-1 flex items-center justify-center gap-1.5 border-t border-white/10 pt-1 text-[8px] font-bold tracking-wider whitespace-nowrap uppercase min-[480px]:text-[9px]">
        <span class={hud.enemyLevel >= 11 ? 'text-rose-300' : 'text-orange-300'}>{hud.difficultyLabel}</span>
        <span class="font-mono text-zinc-200 tabular-nums">Enemy LV {hud.enemyLevel}</span>
      </div>
    </div>

    <!-- System buttons (mute + hero sheet duplicate live in the pause menu / vitals card on small screens) -->
    <div class="ml-auto flex shrink-0 items-start gap-1.5 min-[480px]:gap-2">
      <button
        type="button"
        class="pointer-events-auto vk-chamfer-sm hidden h-11 cursor-pointer items-center gap-1.5 border border-white/12 bg-[#090c12]/82 px-3 text-zinc-300 backdrop-blur-md transition hover:border-white/35 hover:bg-[#151c29] hover:text-white lg:flex"
        onclick={() => hudStore.toggleCharacterSheet()}
        aria-label="Open character sheet"
      >
        <User size={14} />
        <span class="font-mono text-[11px] font-black tracking-wider uppercase">Sheet</span>
        <span class="vk-no-touch border border-white/15 bg-black/40 px-1 font-mono text-[9px] text-zinc-400">C</span>
      </button>

      <div class="relative shrink-0">
        <button
          type="button"
          class="pointer-events-auto vk-chamfer-sm relative flex h-11 w-11 cursor-pointer items-center justify-center border backdrop-blur-md transition sm:h-12 sm:w-auto sm:gap-1.5 sm:px-3 {hud.skillPoints > 0
            ? 'border-amber-300/80 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
            : 'border-white/12 bg-[#090c12]/82 text-zinc-300 hover:border-white/35 hover:bg-[#151c29]'}"
          onclick={() => hudStore.toggleSkillTree()}
          aria-label={hud.skillPoints > 0 ? `Open skill tree, ${hud.skillPoints} points available` : 'Open skill tree'}
        >
          <Sparkles size={15} class={hud.skillPoints > 0 ? 'text-amber-300' : 'text-zinc-400'} />
          <span class="hidden font-mono text-[11px] font-black tracking-wider uppercase sm:inline">Skills</span>
          <span class="vk-no-touch hidden border border-white/15 bg-black/40 px-1 font-mono text-[9px] text-zinc-400 sm:inline">T</span>
        </button>
        {#if hud.skillPoints > 0}
          <span class="vk-pop pointer-events-none absolute -top-1.5 -right-1.5 z-10 flex h-5 min-w-5 items-center justify-center border border-amber-100 bg-amber-400 px-1 font-mono text-[10px] font-black text-black tabular-nums">
            {hud.skillPoints}
          </span>
        {/if}
      </div>

      <button
        type="button"
        class="pointer-events-auto vk-chamfer-sm hidden h-11 w-11 cursor-pointer items-center justify-center border border-white/12 bg-[#090c12]/82 text-zinc-200 backdrop-blur-md transition hover:border-white/35 hover:bg-[#151c29] lg:inline-flex"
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
        class="pointer-events-auto vk-chamfer-sm inline-flex h-11 w-11 cursor-pointer items-center justify-center border border-white/12 bg-[#090c12]/82 text-zinc-200 backdrop-blur-md transition hover:border-white/35 hover:bg-[#151c29] sm:h-12 sm:w-12"
        onclick={() => hudStore.togglePause()}
        aria-label="Pause game"
      >
        <Pause size={16} />
      </button>
    </div>
  </div>

  <!-- Signature passive gauge: front-and-center directly under the vitals card -->
  <div class="mx-3 mt-2 flex min-w-0 min-[480px]:mx-4 sm:mx-5">
    <PassiveGauge />
  </div>

  <!-- Boss bar: slim strip under the vitals instead of a floating center card -->
  {#if hud.boss}
    <div
      class="vk-chamfer-sm pointer-events-none mx-3 mt-2 flex items-center gap-3 border bg-[#090c12]/88 px-3 py-2 backdrop-blur-md min-[480px]:mx-4 sm:mx-5"
      style:border-color={hud.boss.color}
    >
      <div class="min-w-0 shrink-0">
        <div class="truncate text-[11px] font-black tracking-[0.14em] text-white uppercase">{hud.boss.name}</div>
        <div class="text-[9px] font-semibold" style:color={hud.boss.color}>
          {hud.boss.arriving ? 'Arriving' : `Phase ${hud.boss.phase}/${hud.boss.phaseCount} · ${hud.boss.phaseName}`}
        </div>
      </div>
      <div
        class="relative h-2.5 min-w-0 flex-1 bg-zinc-800"
        role="progressbar"
        aria-label={`${hud.boss.name} health`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.ceil(hud.boss.health * 100)}
      >
        <div
          class="h-full transition-[width] duration-150"
          style:width={`${hud.boss.health * 100}%`}
          style:background-color={hud.boss.color}
        ></div>
        {#each hud.boss.phaseBreaks as threshold (threshold)}
          <div class="absolute inset-y-0 w-px bg-zinc-950" style:left={`${threshold * 100}%`}></div>
        {/each}
      </div>
      <span class="shrink-0 font-mono text-xs font-black text-white tabular-nums">
        {Math.ceil(hud.boss.health * 100)}<span class="text-zinc-500">%</span>
      </span>
    </div>
  {:else if hud.nextBoss}
    <div class="vk-next-boss-chip mx-3 mt-2 flex justify-center min-[480px]:mx-4 sm:mx-5">
      <div class="vk-chamfer-sm border border-white/10 bg-[#090c12]/80 px-2.5 py-1 text-center text-[9px] text-zinc-300 backdrop-blur-md">
        <span class="font-bold text-zinc-100">{hud.nextBoss.name}</span>
        <span class="font-mono tabular-nums">
          {#if hud.level < hud.nextBoss.requiredLevel && hud.elapsedSeconds < hud.nextBoss.arrivalSeconds}
            · LV {hud.nextBoss.requiredLevel} + {formatRunTime(hud.nextBoss.earliestSeconds)}
            <span class="text-zinc-500">or {formatRunTime(hud.nextBoss.arrivalSeconds)}</span>
          {:else}
            · {formatRunTime(hud.nextBoss.arrivalSeconds)}
          {/if}
        </span>
      </div>
    </div>
  {/if}

  <!-- Buffs, chest prompt, and the loot feed stack on the left edge -->
  <div class="mx-3 mt-2 flex flex-col items-start gap-1.5 min-[480px]:mx-4 sm:mx-5">
    {#if hud.phase === 'CHEST_OPENING'}
      <button
        type="button"
        onpointerdown={(e) => pressPad(e, 0, 10)}
        onkeydown={(e) => enterPad(e, 0, 10)}
        oncontextmenu={(e) => e.preventDefault()}
        class="pointer-events-auto touch-none vk-chamfer-sm flex min-h-11 cursor-pointer items-center gap-2 border border-amber-300/70 bg-[#0d1017]/92 px-3 py-2 text-[11px] font-black tracking-[0.12em] text-amber-200 uppercase shadow-[0_0_18px_rgba(251,191,36,0.22)] backdrop-blur-md transition hover:border-amber-200 active:scale-[0.99]"
      >
        <Gift size={14} class="animate-pulse" />
        <span>Opening chest</span>
        <span class="vk-no-touch font-mono text-[9px] font-bold text-zinc-400 normal-case">Press Space to open it now</span>
        <span class="vk-touch-only font-mono text-[9px] font-bold text-zinc-400 normal-case">Tap to open it now</span>
      </button>
    {/if}

    <BuffBar />

    <div class="flex flex-col items-start gap-1" aria-live="polite">
      {#each hud.recentRewards as reward (reward.id + ':' + reward.stacks)}
        {@const rank = reward.stacks + 1}
        {@const maxed = !reward.infinite && rank >= reward.maxStacks}
        <div
          class="reward vk-chamfer-sm flex w-max max-w-[250px] items-center gap-2.5 overflow-hidden border-l-2 bg-[#080e19]/95 px-2.5 py-1.5 min-[480px]:max-w-[300px]"
          style:color={reward.accentColor}
          style:border-color={reward.accentColor}
          style:animation-play-state={hud.phase === 'PLAYING' ? 'running' : 'paused'}
        >
          {#if reward.isMutation}
            <UpgradeIcon id={reward.id} size={24} color={reward.accentColor} />
          {:else}
            <LootDisplay id={reward.id} color={reward.accentColor} compact />
          {/if}
          <div class="min-w-0">
            <div class="text-[8px] font-black tracking-[0.16em] uppercase">
              {reward.isMutation ? 'Mutation' : reward.rarity + ' item collected'} · {maxed ? 'Maxed' : rank === 1 ? 'New' : 'Stack ' + rank}
            </div>
            <div class="truncate text-[13px] leading-tight font-black text-white">{reward.name}</div>
          </div>
        </div>
      {/each}
    </div>
  </div>

  <div class="flex-1"></div>

  <!-- Bottom cluster: build rail (left thumb lane) + ability pads & minimap (right thumb lane) -->
  <div
    class="flex items-end justify-between gap-2 px-3 min-[480px]:px-4 sm:px-5"
    style:padding-bottom="max(0.75rem, env(safe-area-inset-bottom))"
  >
    <!-- Build rail: bounded two-row icon rail; full names live in the sheet / level-up loadout -->
    <div
      class="pointer-events-none flex min-w-0 max-w-[calc(100vw-190px)] flex-col gap-1 min-[480px]:max-w-[260px]"
      aria-label="Active build"
    >
      {#if hud.activeMutations.length > 0}
        <div class="flex items-center gap-1">
          {#each visibleMutations as item (item.id)}
            <div
              class="relative h-[30px] w-[30px] shrink-0 min-[480px]:h-[34px] min-[480px]:w-[34px]"
              title={`${item.name} (Mutation ×${item.stacks})`}
            >
              <div class="vk-chamfer-sm absolute inset-0 flex items-center justify-center border border-red-400/35 bg-[#090c12]/85 backdrop-blur-md">
                <UpgradeIcon id={item.id} size={19} color={item.accentColor} />
              </div>
              {#if item.stacks > 1}
                {#key item.stacks}
                  <span class="build-chip absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center border border-red-300/70 bg-black px-0.5 font-mono text-[8px] font-black text-red-200 tabular-nums">
                    {item.stacks > 99 ? '99' : item.stacks}
                  </span>
                {/key}
              {/if}
            </div>
          {/each}
          {#if hiddenMutations.length > 0}
            <span
              class="vk-chamfer-sm flex h-[30px] min-w-[26px] items-center justify-center border border-red-400/35 bg-black/65 px-1 font-mono text-[9px] font-black text-red-200 tabular-nums min-[480px]:h-[34px]"
              title={hiddenMutations.map((m) => m.name).join(', ')}
            >
              +{hiddenMutations.length}
            </span>
          {/if}
        </div>
      {/if}
      {#if hud.activeItems.length > 0}
        <div class="flex items-center gap-1">
          {#each visibleItems as item (item.id)}
            <div
              class="relative h-[30px] w-[30px] shrink-0 min-[480px]:h-[34px] min-[480px]:w-[34px]"
              title={`${item.name} (${item.rarity} ×${item.stacks})`}
            >
              <div
                class="vk-chamfer-sm absolute inset-0 flex items-center justify-center border bg-[#090c12]/85 backdrop-blur-md"
                style:border-color={`${item.accentColor}66`}
              >
                <UpgradeIcon id={item.id} size={19} color={item.accentColor} />
              </div>
              {#if item.stacks > 1}
                {#key item.stacks}
                  <span
                    class="build-chip absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center border bg-black px-0.5 font-mono text-[8px] font-black tabular-nums"
                    style:border-color={`${item.accentColor}88`}
                    style:color={item.accentColor}
                  >
                    {item.stacks > 99 ? '99' : item.stacks}
                  </span>
                {/key}
              {/if}
            </div>
          {/each}
          {#if hiddenItems.length > 0}
            <span
              class="vk-chamfer-sm flex h-[30px] min-w-[26px] items-center justify-center border border-white/15 bg-black/65 px-1 font-mono text-[9px] font-black text-zinc-200 tabular-nums min-[480px]:h-[34px]"
              title={hiddenItems.map((i) => i.name).join(', ')}
            >
              +{hiddenItems.length}
            </span>
          {/if}
        </div>
      {/if}
    </div>

    <!-- Right thumb lane: minimap above the ability pads -->
    <div class="flex shrink-0 flex-col items-end gap-2">
      <div class="pointer-events-none">
        <Minimap />
      </div>
      <div class="flex items-end gap-2 min-[480px]:gap-2.5" aria-label="Abilities">
        {#each hud.abilities as ab (ab.id)}
          {@const ready = ab.charges > 0}
          {@const cdPct = ready ? 0 : Math.min(100, (ab.cooldownLeft / Math.max(0.01, ab.cooldownMax)) * 100)}
          <button
            type="button"
            onpointerdown={(e) => pressPad(e, ab.slot, ready ? 12 : 5)}
            onkeydown={(e) => enterPad(e, ab.slot, ready ? 12 : 5)}
            oncontextmenu={(e) => e.preventDefault()}
            aria-label={`${ab.name} ability${ready ? ', ready' : `, ${ab.cooldownLeft.toFixed(1)} seconds`}`}
            class="pointer-events-auto touch-none vk-chamfer-sm relative flex h-[76px] w-[76px] shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 overflow-hidden border-2 bg-[#090c12]/88 px-1 py-1.5 backdrop-blur-md transition active:scale-95 min-[480px]:h-[84px] min-[480px]:w-[84px] min-[480px]:gap-1 min-[480px]:px-1.5 min-[480px]:py-2 sm:h-[80px] sm:w-[96px]"
            style:border-color={ready ? ab.accentHex : 'rgba(255,255,255,0.14)'}
            style:box-shadow={ready ? `0 0 14px ${ab.accentHex}45, inset 0 0 14px ${ab.accentHex}26` : 'none'}
          >
            {#key ab.charges}
              {#if ab.flashing}
                <span class="charge-glint pointer-events-none absolute inset-0" style:background-color={ab.accentHex}></span>
              {/if}
            {/key}
            {#if !ready}
              <div class="pointer-events-none absolute inset-x-0 bottom-0 bg-black/65" style:height={`${cdPct}%`}></div>
            {/if}

            <span class="vk-no-touch absolute top-1 left-1 border border-white/20 bg-black/55 px-1 py-px font-mono text-[7px] font-black text-zinc-200">
              {ab.keyLabel}
            </span>
            {#if ab.maxCharges > 1}
              <div class="absolute top-1.5 right-1.5 flex items-center gap-1">
                {#each { length: ab.maxCharges } as _, ci (ci)}
                  <span
                    class="h-[7px] w-[7px] rotate-45 border"
                    style:border-color={ab.accentHex}
                    style:background-color={ci < ab.charges ? ab.accentHex : 'transparent'}
                  ></span>
                {/each}
              </div>
            {/if}

            <span class={ready ? 'ability-ready-icon relative flex shrink-0' : 'relative flex shrink-0 opacity-40 saturate-0'}>
              <SkillNodeIcon id={ab.iconId} size={29} color={ab.accentHex} />
            </span>
            <span
              class="relative line-clamp-2 max-w-full text-center text-[9px] leading-[1.05] font-black tracking-wide uppercase"
              style:color={ready ? '#fff' : '#a1a1aa'}
            >
              {ab.name}
            </span>

            {#if !ready}
              <span class="absolute inset-0 flex items-center justify-center font-mono text-xl font-black text-white tabular-nums drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
                {ab.cooldownLeft.toFixed(1)}
              </span>
            {/if}
          </button>
        {/each}
      </div>
    </div>
  </div>
</div>

<style>
  @media (prefers-reduced-motion: no-preference) {
    .reward {
      animation: reward-in 2.2s ease-out both;
    }
    .build-chip {
      animation: stamp 380ms ease-out;
    }
    .charge-glint {
      animation: sweep 240ms ease-out both;
    }
    .ability-ready-icon {
      animation: ability-ready 1.4s ease-in-out infinite;
    }
    @keyframes reward-in {
      0% {
        opacity: 0;
        transform: translateX(-18px);
      }
      9%,
      82% {
        opacity: 1;
        transform: translateX(0);
      }
      100% {
        opacity: 0;
        transform: translateY(-8px);
      }
    }
    @keyframes stamp {
      0% {
        transform: scale(1.35);
        filter: brightness(3);
      }
      55% {
        transform: scale(0.94);
      }
    }
    @keyframes sweep {
      from {
        opacity: 0.65;
        transform: translateX(-85%) skewX(-20deg);
      }
      to {
        opacity: 0;
        transform: translateX(85%) skewX(-20deg);
      }
    }
    @keyframes ability-ready {
      0%,
      100% {
        filter: brightness(1);
      }
      50% {
        filter: brightness(1.35);
      }
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .charge-glint {
      opacity: 0.15;
    }
  }
  /* Short landscape phones: keep the preview chip from covering the actor. */
  @media (max-height: 480px) {
    .vk-next-boss-chip {
      display: none;
    }
  }
</style>
