<script lang="ts">
  import { Dna, Gift } from '@lucide/svelte';
  import { RARITY_COLORS } from '../data/items';
  import { MAX_EQUIPPED_MUTATIONS } from '../data/mutations';
  import { hudStore } from '../state/hudStore.svelte';
  import LootDisplay from './LootDisplay.svelte';
  import UpgradeIcon from './UpgradeIcon.svelte';

  const hud = $derived(hudStore.state);
  const chestColor = $derived(
    hud.activeChestRarity ? RARITY_COLORS[hud.activeChestRarity].hex : '#fbbf24',
  );
  const chestLabel = $derived(
    hud.activeChestRarity ? `${RARITY_COLORS[hud.activeChestRarity].label} chest` : 'Item chest',
  );
  const isSealed = $derived(hud.isItemChest && hud.chestRevealStage === 'sealed');
  const isRevealing = $derived(hud.isItemChest && hud.chestRevealStage === 'revealing');
  const isSingle = $derived(hud.pendingChoices.length === 1);
  const modalTitle = $derived(
    isSealed || isRevealing
      ? 'Revealing…'
      : hud.isItemChest
        ? isSingle
          ? 'Your item'
          : 'Choose an item'
        : hud.mutationRollMode === 'upgrade'
          ? 'Rank up a mutation'
          : hud.mutationRollMode === 'new'
            ? 'New mutation'
            : 'Select a mutation',
  );
  const isMutationUpgrade = $derived(!hud.isItemChest && hud.mutationRollMode === 'upgrade');
  const headerAccent = $derived(hud.isItemChest ? chestColor : '#ef4444');
  let inputReady = $state(false);

  $effect(() => {
    const _len = hud.pendingChoices.length;
    inputReady = false;
    const t = setTimeout(() => {
      inputReady = true;
    }, 250);
    return () => clearTimeout(t);
  });
</script>

<!-- Bottom sheet on phones (thumb-height choices), centered panel on larger screens.
     The panel hugs its content: a single chest drop presents as one hero relic,
     three mutation offers present as a card row. -->
<div
  class="pointer-events-auto vk-scrim vk-fade-in absolute inset-0 flex items-end justify-center backdrop-blur-md sm:items-center sm:p-6"
>
  <!-- Rarity light spilling from behind the panel -->
  <div
    class="pointer-events-none absolute inset-0"
    style:background={`radial-gradient(ellipse 62% 52% at 50% 46%, ${headerAccent}2b, transparent 72%)`}
  ></div>

  <div
    class="vk-modal-in relative flex max-h-[94dvh] w-full flex-col overflow-hidden border border-white/16 bg-[#070a11]/97 shadow-[0_-18px_60px_rgba(0,0,0,0.8)] [padding-bottom:env(safe-area-inset-bottom)] sm:shadow-[0_28px_90px_rgba(0,0,0,0.92)] sm:[padding-bottom:0] {isSingle
      ? 'sm:max-w-[600px]'
      : 'sm:max-w-5xl'}"
  >
    <!-- Accent hairline, brightest at the center like light through a seal -->
    <div
      class="h-[2px] w-full shrink-0"
      style:background={`linear-gradient(90deg, transparent, ${headerAccent}, transparent)`}
    ></div>

    <!-- Header -->
    <div class="relative flex shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-white/[0.02] px-4 py-3 sm:px-6 sm:py-4">
      <div class="flex min-w-0 items-center gap-3">
        <span
          class="vk-chamfer-sm flex h-10 w-10 shrink-0 items-center justify-center border sm:h-11 sm:w-11"
          style:color={headerAccent}
          style:border-color={`${headerAccent}66`}
          style:background-color={`${headerAccent}14`}
        >
          {#if hud.isItemChest}
            <Gift size={20} />
          {:else}
            <Dna size={20} />
          {/if}
        </span>
        <div class="min-w-0">
          <div
            class="truncate text-[10px] font-bold tracking-[0.24em] uppercase"
            style:color={hud.isItemChest ? chestColor : '#f87171'}
          >
            {#if hud.isItemChest}
              {chestLabel}
            {:else if hud.mutationRollMode === 'new'}
              Level {hud.level} · New mutation · Slot {Math.min(MAX_EQUIPPED_MUTATIONS, hud.activeMutations.length + 1)}/{MAX_EQUIPPED_MUTATIONS}
            {:else if isMutationUpgrade}
              Level {hud.level} · Mutation rank-up · {hud.activeMutations.length}/{MAX_EQUIPPED_MUTATIONS} slots
            {:else}
              Level {hud.level} · Mutation slots {hud.activeMutations.length}/{MAX_EQUIPPED_MUTATIONS}
            {/if}
          </div>
          <h2 class="mt-0.5 truncate text-[20px] leading-none font-black tracking-tight text-white uppercase sm:text-[26px]">
            {modalTitle}
          </h2>
          <p class="mt-1 text-[11px] leading-snug font-medium text-zinc-400 sm:text-xs">
            {#if isSealed || isRevealing}
              Tap the seal to reveal it sooner.
            {:else if hud.isItemChest}
              {isSingle
                ? 'Claim it — it stays for the rest of the run.'
                : 'Tap a card to take the item. It stays for the rest of the run.'}
            {:else if isMutationUpgrade}
              Tap a card to strengthen a mutation you already carry.
            {:else}
              Tap a card to take the mutation. It changes how your {hud.weaponName} behaves.
            {/if}
          </p>
          {#if !hud.isItemChest}
            <div class="mt-1.5 flex items-center gap-1" aria-label="{hud.activeMutations.length} of {MAX_EQUIPPED_MUTATIONS} mutation slots filled">
              {#each { length: MAX_EQUIPPED_MUTATIONS } as _, i (i)}
                <span
                  class="h-2 w-2 rotate-45 border"
                  style:border-color={i < hud.activeMutations.length ? '#f87171' : 'rgba(255,255,255,0.2)'}
                  style:background-color={i < hud.activeMutations.length ? '#ef4444' : 'transparent'}
                ></span>
              {/each}
            </div>
          {/if}
        </div>
      </div>

      <div class="vk-no-touch hidden shrink-0 items-center gap-1.5 sm:flex" aria-label="Quick pick keys">
        {#each { length: hud.pendingChoices.length } as _, i (i)}
          <kbd class="vk-chamfer-sm border border-white/20 bg-black/50 px-2 py-1 font-mono text-[11px] font-bold text-zinc-200">
            {i + 1}
          </kbd>
        {/each}
      </div>
    </div>

    <!-- Sealed beat (multi-card chests only; a lone item reveals inside its own card) -->
    {#if !isSingle && isSealed}
      <div class="flex shrink-0 items-center justify-center gap-2.5 px-4 py-2.5">
        <span class="vk-sealed-rattle inline-flex" style:color={chestColor}>
          <Gift size={16} />
        </span>
        <span class="text-[11px] font-black tracking-[0.22em] text-white uppercase">Revealing items</span>
        <span class="text-[10px] font-semibold tracking-[0.14em] text-zinc-500 uppercase">Reveals on its own. Tap to reveal sooner.</span>
      </div>
    {:else if !isSingle && isRevealing}
      <p class="shrink-0 px-4 py-2 text-center text-[10px] font-semibold tracking-[0.18em] text-zinc-500 uppercase">
        Revealing one card at a time.
      </p>
    {/if}

    <!-- Choices live in their own scroll region; the loadout below never scrolls away -->
    <div
      class="vk-scroll vk-grid-surface min-h-0 flex-1 overflow-y-auto"
      style:background-image={`radial-gradient(ellipse 80% 60% at 50% 0%, ${headerAccent}12, transparent 70%), linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)`}
      style:background-size="auto, 20px 20px, 20px 20px"
    >
      <div
        class="grid grid-cols-1 gap-2.5 px-4 py-3 sm:px-6 sm:py-5 md:gap-4 {isSingle
          ? 'md:mx-auto md:max-w-[520px] md:grid-cols-1'
          : 'md:grid-cols-3'}"
      >
        {#each hud.pendingChoices as choice, idx (choice.id)}
          {@const faceUp = !hud.isItemChest || hud.chestRevealStage === 'revealed' || idx < hud.chestRevealCount}
          {@const hero = isSingle}
          <button
            type="button"
            disabled={faceUp && !inputReady}
            aria-label={faceUp
              ? choice.kind === 'item'
                ? `Claim ${choice.name}`
                : `${isMutationUpgrade ? 'Rank up' : 'Take'} ${choice.name}`
              : 'Reveal chest item'}
            class="{faceUp && choice.kind === 'item' ? 'loot-card' : 'vk-chamfer vk-grid-surface'} vk-card-in group relative flex cursor-pointer flex-col overflow-hidden border bg-[#0d1017]/95 text-left transition duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:cursor-wait {hero
              ? 'min-h-[400px] p-0 active:scale-[0.995] md:min-h-[460px]'
              : `min-h-[118px] justify-between p-3 active:scale-[0.99] md:min-h-[300px] md:p-5 ${faceUp ? 'hover:-translate-y-1 hover:bg-[#131823] md:hover:-translate-y-1.5' : 'hover:brightness-110'}`} {faceUp && !hero
              ? 'hover:shadow-[0_18px_50px_-12px_rgba(0,0,0,0.9)]'
              : ''}"
            style:--metal={choice.accentColor}
            style:border-color={faceUp
              ? `${choice.accentColor}73`
              : `${chestColor}66`}
            style:animation-delay={`${idx * 55}ms`}
            onclick={() => {
              if (navigator.vibrate) navigator.vibrate(faceUp ? 14 : 8);
              if (faceUp) hudStore.pickUpgrade(choice.id);
              else hudStore.revealChest();
            }}
          >
            {#if faceUp && hero}
              <!-- Single reward: the relic presented on its seal, claimed from the band below -->
              <div class={isRevealing ? 'vk-card-flip flex flex-1 flex-col' : 'flex flex-1 flex-col'}>
                <div
                  class="hero-shaft pointer-events-none absolute inset-x-[16%] top-0 h-[62%]"
                  style:background={`linear-gradient(to bottom, ${choice.accentColor}30, transparent)`}
                ></div>
                <span class="pointer-events-none absolute top-2.5 left-2.5 z-10 h-5 w-5 border-t-2 border-l-2 opacity-70" style:border-color={choice.accentColor}></span>
                <span class="pointer-events-none absolute top-2.5 right-2.5 z-10 h-5 w-5 border-t-2 border-r-2 opacity-70" style:border-color={choice.accentColor}></span>
                <span class="pointer-events-none absolute right-2.5 bottom-14 z-10 h-5 w-5 border-r-2 border-b-2 opacity-70" style:border-color={choice.accentColor}></span>
                <span class="pointer-events-none absolute bottom-14 left-2.5 z-10 h-5 w-5 border-b-2 border-l-2 opacity-70" style:border-color={choice.accentColor}></span>

                <div class="relative flex flex-1 flex-col items-center px-5 pt-6 text-center sm:px-8">
                  <div class="flex w-full items-center gap-3" aria-hidden="true">
                    <span class="h-px flex-1" style:background={`linear-gradient(90deg, transparent, ${choice.accentColor}66)`}></span>
                    <span class="h-2 w-2 rotate-45" style:background-color={choice.accentColor}></span>
                    <span class="text-[10px] font-black tracking-[0.3em] uppercase" style:color={choice.accentColor}>
                      {#if choice.kind === 'item' && choice.rarity}
                        {RARITY_COLORS[choice.rarity].label} item
                      {:else if choice.slotBadge && choice.slotBadge !== 'UNIVERSAL'}
                        {choice.slotBadge} mutation
                      {:else}
                        Mutation
                      {/if}
                    </span>
                    <span class="h-2 w-2 rotate-45" style:background-color={choice.accentColor}></span>
                    <span class="h-px flex-1" style:background={`linear-gradient(90deg, ${choice.accentColor}66, transparent)`}></span>
                  </div>

                  <div class="relative mt-2 flex items-center justify-center">
                    <span
                      class="vk-spin-slow pointer-events-none absolute inset-0 m-auto h-[172px] w-[172px] rounded-full border border-dashed opacity-45"
                      style:border-color={choice.accentColor}
                    ></span>
                    {#if choice.kind === 'item'}
                      <LootDisplay id={choice.id} color={choice.accentColor} hero />
                    {:else}
                      <span class="relative grid h-[184px] w-[184px] place-items-center">
                        <span
                          class="vk-chamfer-sm grid h-28 w-28 place-items-center border bg-black/50 transition-transform duration-200 group-hover:scale-105"
                          style:border-color={`${choice.accentColor}80`}
                        >
                          <UpgradeIcon id={choice.id} size={58} color={choice.accentColor} />
                        </span>
                      </span>
                    {/if}
                  </div>
                  <div class="h-2.5 w-36 rounded-[50%] bg-black/70 blur-[3px]" aria-hidden="true"></div>

                  <h3 class="mt-4 text-[26px] leading-[1.05] font-black tracking-tight text-white uppercase md:text-3xl">
                    {choice.name}
                  </h3>

                  <div class="mt-3 flex items-center gap-2" aria-hidden="true">
                    <span class="h-px w-12" style:background-color={`${choice.accentColor}88`}></span>
                    <span class="h-1.5 w-1.5 rotate-45" style:background-color={choice.accentColor}></span>
                    <span class="h-px w-12" style:background-color={`${choice.accentColor}88`}></span>
                  </div>

                  {#if choice.kind === 'mutation' && choice.tags.length > 0}
                    <div class="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                      {#each choice.tags as tag (tag)}
                        <span
                          class="vk-chamfer-sm border px-2 py-0.5 text-[9px] font-black tracking-[0.18em] uppercase"
                          style:border-color={`${choice.accentColor}55`}
                          style:color={choice.accentColor}
                          style:background-color={`${choice.accentColor}14`}
                        >
                          {tag}
                        </span>
                      {/each}
                    </div>
                  {/if}

                  <p class="mt-3 max-w-md text-[13.5px] leading-relaxed text-zinc-200 md:text-sm">
                    {choice.description}
                  </p>

                  {#if choice.locksOut}
                    <p class="mt-2 text-[11px] font-medium text-amber-300/90">
                      Can't combine with {choice.locksOut}
                    </p>
                  {/if}

                  <div class="mt-4 mb-5 flex items-center gap-2">
                    {#if choice.infinite}
                      <span
                        class="vk-chamfer-sm border px-2.5 py-1 font-mono text-[11px] font-black tabular-nums"
                        style:border-color={`${choice.accentColor}77`}
                        style:color={choice.accentColor}
                        style:background-color={`${choice.accentColor}1a`}
                      >
                        {choice.stacks === 0 ? 'NEW · Rank 1' : `Rank ${choice.stacks} → Rank ${choice.stacks + 1}`}
                      </span>
                      <span class="text-sm font-bold text-zinc-500" title="Stacks infinitely">∞</span>
                    {:else}
                      <div class="flex items-center gap-1">
                        {#each Array.from({ length: choice.maxStacks }) as _, sIdx (sIdx)}
                          <span
                            class="h-2.5 w-3.5 -skew-x-12 border transition md:h-3"
                            style:border-color={sIdx <= choice.stacks ? choice.accentColor : 'rgba(255,255,255,0.18)'}
                            style:background-color={
                              sIdx < choice.stacks
                                ? choice.accentColor
                                : sIdx === choice.stacks
                                  ? `${choice.accentColor}44`
                                  : 'transparent'
                            }
                          ></span>
                        {/each}
                      </div>
                      <span class="font-mono text-[11px] font-bold text-zinc-300 tabular-nums">
                        {choice.stacks === 0 ? 'NEW' : `Rank ${choice.stacks + 1}/${choice.maxStacks}`}
                      </span>
                    {/if}
                  </div>
                </div>

                <span
                  class="relative flex w-full shrink-0 items-center justify-center gap-2 px-4 py-3.5 text-[12px] font-black tracking-[0.24em] text-[#0a0d13] uppercase transition group-hover:brightness-110"
                  style:background={`linear-gradient(90deg, ${choice.accentColor}b8, ${choice.accentColor}, ${choice.accentColor}b8)`}
                >
                  {choice.kind === 'item' ? 'Claim item' : isMutationUpgrade ? 'Rank up' : 'Take mutation'}
                  <span class="transition-transform duration-150 group-hover:translate-x-1">→</span>
                  <kbd class="vk-no-touch absolute right-3 hidden border border-black/35 bg-black/15 px-1.5 py-0.5 font-mono text-[10px] font-black sm:block">1</kbd>
                </span>
              </div>
            {:else if faceUp}
              <div class={isRevealing ? 'vk-card-flip flex flex-1 flex-col justify-between' : 'flex flex-1 flex-col justify-between'}>
                <div
                  class="absolute top-0 right-0 left-0 h-[3px] transition-all duration-150 group-hover:h-[5px]"
                  style:background-color={choice.accentColor}
                ></div>
                <div
                  class="pointer-events-none absolute -top-10 -left-10 h-32 w-32 rounded-full blur-2xl transition-opacity duration-200 {choice.rarity === 'legendary'
                    ? 'opacity-25 group-hover:opacity-40'
                    : 'opacity-10 group-hover:opacity-25'}"
                  style:background-color={choice.accentColor}
                ></div>
                <span class="pointer-events-none absolute top-2 left-2 h-4 w-4 border-t-2 border-l-2 opacity-0 transition-opacity duration-150 group-hover:opacity-80" style:border-color={choice.accentColor}></span>
                <span class="pointer-events-none absolute top-2 right-2 h-4 w-4 border-t-2 border-r-2 opacity-0 transition-opacity duration-150 group-hover:opacity-80" style:border-color={choice.accentColor}></span>

                <!-- Horizontal row on phones, stacked plate on desktop -->
                <div class="relative flex flex-1 gap-3 md:flex-col md:gap-0">
                  <div class="shrink-0">
                    {#if choice.kind === 'item'}
                      <div class="hidden md:block">
                        <LootDisplay id={choice.id} color={choice.accentColor} />
                      </div>
                      <div
                        class="vk-chamfer-sm relative flex h-14 w-14 items-center justify-center border bg-black/45 md:hidden"
                        style:border-color={`${choice.accentColor}65`}
                      >
                        <span class="absolute top-0 left-0 h-2 w-2 border-t border-l" style:border-color={choice.accentColor}></span>
                        <span class="absolute right-0 bottom-0 h-2 w-2 border-r border-b" style:border-color={choice.accentColor}></span>
                        <UpgradeIcon id={choice.id} size={34} color={choice.accentColor} />
                      </div>
                    {:else}
                      <div
                        class="vk-chamfer-sm relative flex h-14 w-14 items-center justify-center border bg-black/45 transition-transform duration-150 group-hover:scale-105 md:h-16 md:w-16"
                        style:border-color={`${choice.accentColor}65`}
                      >
                        <span class="absolute top-0 left-0 h-2 w-2 border-t border-l" style:border-color={choice.accentColor}></span>
                        <span class="absolute right-0 bottom-0 h-2 w-2 border-r border-b" style:border-color={choice.accentColor}></span>
                        <UpgradeIcon id={choice.id} size={36} color={choice.accentColor} />
                      </div>
                    {/if}
                  </div>

                  <div class="min-w-0 flex-1">
                    <div class="flex items-center justify-between gap-2">
                      <span
                        class="text-[9px] font-black tracking-[0.22em] uppercase md:text-[10px]"
                        style:color={choice.accentColor}
                      >
                        {#if choice.kind === 'item' && choice.rarity}
                          {RARITY_COLORS[choice.rarity].label} Item
                        {:else if choice.slotBadge && choice.slotBadge !== 'UNIVERSAL'}
                          {choice.slotBadge} Mutation
                        {:else}
                          Mutation
                        {/if}
                      </span>
                      <span class="vk-no-touch border border-white/15 bg-black/40 px-2 py-0.5 font-mono text-[11px] font-bold text-zinc-300 transition group-hover:border-white/40 group-hover:text-white">
                        {idx + 1}
                      </span>
                    </div>

                    <h3 class="mt-1 text-[16px] leading-tight font-black tracking-tight text-white md:mt-2 md:text-xl {choice.kind === 'item' ? 'md:text-center' : ''}">
                      {choice.name}
                    </h3>

                    {#if choice.kind === 'mutation'}
                      <div class="mt-0.5 flex flex-wrap items-center gap-1.5">
                        {#each choice.tags as tag, ti (tag)}
                          {#if ti > 0}
                            <span class="text-[9px] text-zinc-600">/</span>
                          {/if}
                          <span class="text-[9px] font-semibold tracking-[0.16em] text-zinc-400 uppercase">
                            {tag}
                          </span>
                        {/each}
                      </div>
                    {/if}

                    <p class="mt-1.5 text-[12.5px] leading-snug text-zinc-200 line-clamp-3 md:mt-3 md:text-[13.5px] md:leading-relaxed md:line-clamp-none {choice.kind === 'item' ? 'md:text-center' : ''}">
                      {choice.description}
                    </p>

                    {#if choice.locksOut}
                      <p class="mt-1.5 text-[10px] font-medium text-amber-300/90">
                        Can't combine with {choice.locksOut}
                      </p>
                    {/if}
                  </div>
                </div>

                <div class="relative mt-2.5 flex items-center justify-between gap-2 border-t border-white/10 pt-2.5 md:mt-6 md:pt-3.5">
                  <div class="flex min-w-0 items-center gap-2">
                    {#if choice.infinite}
                      <span
                        class="vk-chamfer-sm border px-2 py-0.5 font-mono text-[10px] font-black tabular-nums md:text-[11px]"
                        style:border-color={`${choice.accentColor}77`}
                        style:color={choice.accentColor}
                        style:background-color={`${choice.accentColor}1a`}
                      >
                        {choice.stacks === 0 ? 'NEW · Rank 1' : `Rank ${choice.stacks} → Rank ${choice.stacks + 1}`}
                      </span>
                      <span class="text-[11px] font-bold text-zinc-500">∞</span>
                    {:else}
                      <div class="flex items-center gap-1">
                        {#each Array.from({ length: choice.maxStacks }) as _, sIdx (sIdx)}
                          <span
                            class="h-2.5 w-3 -skew-x-12 border transition md:w-3.5"
                            style:border-color={sIdx <= choice.stacks ? choice.accentColor : 'rgba(255,255,255,0.18)'}
                            style:background-color={
                              sIdx < choice.stacks
                                ? choice.accentColor
                                : sIdx === choice.stacks
                                  ? `${choice.accentColor}44`
                                  : 'transparent'
                            }
                          ></span>
                        {/each}
                      </div>
                      <span class="font-mono text-[10px] font-bold text-zinc-300 tabular-nums md:text-[11px]">
                        {choice.stacks === 0 ? 'NEW' : `Rank ${choice.stacks + 1}/${choice.maxStacks}`}
                      </span>
                    {/if}
                  </div>

                  <span
                    class="shrink-0 text-[10px] font-black tracking-[0.2em] uppercase transition group-hover:brightness-150"
                    style:color={choice.accentColor}
                  >
                    <span class="inline-block transition-transform duration-150 group-hover:translate-x-0.5">
                      {choice.kind === 'item' ? 'Take item →' : isMutationUpgrade ? 'Rank up →' : 'Take mutation →'}
                    </span>
                  </span>
                </div>
              </div>
            {:else if hero}
              <!-- Sealed single: the chest's light hanging in the dark, waiting on its seal -->
              <div class="hero-shaft pointer-events-none absolute inset-x-[16%] top-0 h-[70%]" style:background={`linear-gradient(to bottom, ${chestColor}33, transparent)`}></div>
              <span class="pointer-events-none absolute top-2.5 left-2.5 z-10 h-5 w-5 border-t-2 border-l-2 opacity-70" style:border-color={chestColor}></span>
              <span class="pointer-events-none absolute top-2.5 right-2.5 z-10 h-5 w-5 border-t-2 border-r-2 opacity-70" style:border-color={chestColor}></span>
              <span class="pointer-events-none absolute right-2.5 bottom-14 z-10 h-5 w-5 border-r-2 border-b-2 opacity-70" style:border-color={chestColor}></span>
              <span class="pointer-events-none absolute bottom-14 left-2.5 z-10 h-5 w-5 border-b-2 border-l-2 opacity-70" style:border-color={chestColor}></span>

              <div class="relative flex flex-1 flex-col items-center justify-center px-5 pt-8 pb-6 text-center">
                <div class="relative grid h-[184px] w-[184px] place-items-center">
                  <span class="vk-spin-slow pointer-events-none absolute inset-0 m-auto h-[172px] w-[172px] rounded-full border border-dashed opacity-45" style:border-color={chestColor}></span>
                  <span
                    class="vk-chamfer-sm vk-sealed-rattle relative grid h-24 w-24 place-items-center border bg-black/55"
                    style:border-color={`${chestColor}99`}
                    style:color={chestColor}
                    style:box-shadow={`0 0 34px ${chestColor}40`}
                  >
                    <Gift size={44} />
                  </span>
                </div>
                <div class="mt-1 h-2.5 w-36 rounded-[50%] bg-black/70 blur-[3px]" aria-hidden="true"></div>
                <div class="mt-5 text-[12px] font-black tracking-[0.34em] uppercase" style:color={chestColor}>
                  Sealed
                </div>
                <div class="mt-1 font-mono text-2xl font-black text-zinc-500">?</div>
                <p class="mt-2 max-w-[260px] text-[11px] leading-snug font-medium text-zinc-400">
                  The seal breaks on its own in a moment — tap to break it sooner.
                </p>
              </div>
              <span
                class="relative flex w-full shrink-0 items-center justify-center gap-2 px-4 py-3.5 text-[12px] font-black tracking-[0.24em] text-[#0a0d13] uppercase transition group-hover:brightness-110"
                style:background={`linear-gradient(90deg, ${chestColor}b8, ${chestColor}, ${chestColor}b8)`}
              >
                Tap to reveal
              </span>
            {:else}
              <!-- Sealed back: uniform chest-tier dressing, no hint of the card inside -->
              <div class="absolute top-0 right-0 left-0 h-[3px]" style:background-color={chestColor}></div>
              <div class="relative flex flex-1 items-center gap-3.5 py-3 md:flex-col md:justify-center md:gap-0 md:py-8">
                <div
                  class="vk-seal-glow pointer-events-none absolute bottom-0 h-32 w-20 blur-2xl md:h-40 md:w-24"
                  style:background={`linear-gradient(to top, ${chestColor}44, transparent)`}
                ></div>
                <div
                  class="vk-chamfer-sm vk-sealed-rattle relative flex h-14 w-14 shrink-0 items-center justify-center border bg-black/50 md:h-20 md:w-20"
                  style:border-color={`${chestColor}88`}
                >
                  <span class="absolute top-0 left-0 h-2.5 w-2.5 border-t border-l" style:border-color={chestColor}></span>
                  <span class="absolute right-0 bottom-0 h-2.5 w-2.5 border-r border-b" style:border-color={chestColor}></span>
                  <span style:color={chestColor}><Gift size={28} class="md:hidden" /><Gift size={36} class="hidden md:block" /></span>
                </div>
                <div class="min-w-0 md:mt-5 md:text-center">
                  <div class="text-[10px] font-black tracking-[0.3em] uppercase" style:color={chestColor}>
                    Sealed
                  </div>
                  <div class="mt-0.5 font-mono text-xl font-black text-zinc-500 md:mt-1 md:text-2xl">?</div>
                </div>
              </div>
              <div class="relative flex items-center justify-center border-t border-white/10 pt-2.5 md:pt-3.5">
                <span class="text-[10px] font-bold tracking-[0.22em] text-zinc-500 uppercase">
                  Tap to reveal
                </span>
              </div>
            {/if}
          </button>
        {/each}
      </div>
    </div>

    <!-- Sticky loadout strip (never scrolls away) -->
    {#if hud.activeMutations.length > 0 || hud.activeItems.length > 0}
      <div class="shrink-0 border-t border-white/10 bg-[#0a0d14]/97 px-4 py-2.5 sm:px-6">
        <div class="flex items-center gap-2.5">
          <span class="shrink-0 text-[9px] font-black tracking-[0.24em] text-zinc-500 uppercase">
            Loadout <span class="text-zinc-600 tabular-nums">{hud.activeMutations.length + hud.activeItems.length}</span>
          </span>
          <div class="vk-scroll flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
            {#each hud.activeMutations as m (m.id)}
              <div class="vk-chamfer-sm flex shrink-0 items-center gap-1.5 border border-red-400/25 bg-[#0d1017]/80 px-2 py-1" title={m.description}>
                <UpgradeIcon id={m.id} size={14} color={m.accentColor} />
                <span class="text-[11px] font-semibold whitespace-nowrap text-zinc-200">{m.name}</span>
                {#if m.stacks > 1}
                  <span class="font-mono text-[10px] font-bold text-zinc-400 tabular-nums">×{m.stacks}</span>
                {/if}
              </div>
            {/each}
            {#each hud.activeItems as it (it.id)}
              <div class="vk-chamfer-sm flex shrink-0 items-center gap-1.5 border bg-[#0d1017]/80 px-2 py-1" style:border-color={`${it.accentColor}44`} title={it.description}>
                <UpgradeIcon id={it.id} size={14} color={it.accentColor} />
                <span class="text-[11px] font-semibold whitespace-nowrap text-zinc-200">{it.name}</span>
                {#if it.stacks > 1}
                  <span class="font-mono text-[10px] font-bold tabular-nums" style:color={it.accentColor}>×{it.stacks}</span>
                {/if}
              </div>
            {/each}
          </div>
        </div>
      </div>
    {/if}
  </div>
</div>

<style>
  .loot-card {
    border-radius: 14px;
    background-image: radial-gradient(ellipse at 50% 30%, color-mix(in srgb, var(--metal) 17%, transparent), transparent 65%);
    outline: 1px solid color-mix(in srgb, var(--metal) 28%, transparent);
    outline-offset: -6px;
  }
  /* Trapezoid of chest-light falling onto the relic */
  .hero-shaft {
    clip-path: polygon(38% 0, 62% 0, 82% 100%, 18% 100%);
  }
  .vk-spin-slow {
    animation: vk-spin-slow 32s linear infinite;
  }
  @keyframes vk-spin-slow {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
  @media (prefers-reduced-motion: reduce) {
    .vk-spin-slow { animation: none; }
  }
</style>
