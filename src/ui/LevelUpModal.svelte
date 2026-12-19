<script lang="ts">
  import { Gift } from '@lucide/svelte';
  import { RARITY_COLORS } from '../data/items';
  import { hudStore } from '../state/hudStore.svelte';
  import UpgradeIcon from './UpgradeIcon.svelte';

  const hud = $derived(hudStore.state);
  const chestColor = $derived(
    hud.activeChestRarity ? RARITY_COLORS[hud.activeChestRarity].hex : '#fbbf24',
  );
  const chestLabel = $derived(
    hud.activeChestRarity ? `${RARITY_COLORS[hud.activeChestRarity].label} Chest` : 'Item Chest',
  );
  const isSealed = $derived(hud.isItemChest && hud.chestRevealStage === 'sealed');
  const isRevealing = $derived(hud.isItemChest && hud.chestRevealStage === 'revealing');
  const modalTitle = $derived(
    isSealed
      ? 'Break the Seal'
      : isRevealing
        ? 'Revealing…'
        : hud.isItemChest
          ? 'Choose Item'
          : 'Select Mutation',
  );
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

<div class="pointer-events-auto vk-scrim vk-fade-in absolute inset-0 flex items-center justify-center p-5 backdrop-blur-md">
  <div class="vk-modal-in w-full max-w-5xl">
    <!-- Architectural Header -->
    <div class="mb-8 flex items-end justify-between border-b border-white/12 pb-5">
      <div class="flex items-stretch gap-4">
        <div
          class="w-1.5"
          style:background-color={hud.isItemChest ? chestColor : '#ef4444'}
        ></div>
        <div>
          <div
            class="text-[11px] font-bold tracking-[0.28em] uppercase"
            style:color={hud.isItemChest ? chestColor : '#f87171'}
          >
            {hud.isItemChest ? `${chestLabel} · Universal Artifact` : `Level ${hud.level} · Weapon Mutation`}
          </div>
          <h2 class="mt-1 text-3xl font-black tracking-tight text-white uppercase sm:text-5xl">
            {modalTitle}
          </h2>
        </div>
      </div>

      <div class="hidden items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-zinc-400 uppercase sm:flex">
        <span>Quick Pick</span>
        <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-zinc-200">1</span>
        <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-zinc-200">2</span>
        <span class="border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-zinc-200">3</span>
      </div>
    </div>

    <!-- Sealed reveal prompt: the loot stays a mystery until the player breaks the seal -->
    {#if isSealed}
      <div class="mb-6 flex flex-col items-center">
        <button
          type="button"
          onclick={() => hudStore.revealChest()}
          class="vk-chamfer group relative cursor-pointer overflow-hidden border bg-[#0d1017]/95 px-8 py-4 transition hover:brightness-125 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          style:border-color={`${chestColor}88`}
        >
          <span
            class="vk-seal-glow pointer-events-none absolute inset-x-10 bottom-0 h-full opacity-60 blur-md"
            style:background={`linear-gradient(to top, ${chestColor}55, transparent)`}
          ></span>
          <span class="relative flex items-center gap-3">
            <span class="vk-sealed-rattle inline-flex" style:color={chestColor}>
              <Gift size={20} />
            </span>
            <span class="text-sm font-black tracking-[0.22em] text-white uppercase">
              Break the Seal
            </span>
            <span class="font-mono text-[10px] font-bold text-zinc-400">SPACE / 1</span>
          </span>
        </button>
        <p class="mt-3 text-[11px] font-semibold tracking-[0.18em] text-zinc-500 uppercase">
          Three artifacts stir inside — the chest has not decided what you get
        </p>
      </div>
    {:else if isRevealing}
      <p class="mb-6 text-center text-[11px] font-semibold tracking-[0.18em] text-zinc-500 uppercase">
        One by one…
      </p>
    {/if}

    <!-- 3 Sharp Chamfered Plates (face-down while the chest is sealed) -->
    <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
      {#each hud.pendingChoices as choice, idx (choice.id)}
        {@const faceUp = !hud.isItemChest || hud.chestRevealStage === 'revealed' || idx < hud.chestRevealCount}
        <button
          type="button"
          disabled={faceUp && !inputReady}
          class="vk-chamfer vk-grid-surface vk-card-in group relative flex min-h-[304px] cursor-pointer flex-col justify-between overflow-hidden border bg-[#0d1017]/95 p-6 text-left transition duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:cursor-wait {faceUp
            ? 'hover:-translate-y-1.5 hover:bg-[#131823] disabled:opacity-80'
            : 'hover:brightness-110'}"
          style:border-color={faceUp
            ? choice.rarity === 'legendary'
              ? 'rgba(251,191,36,0.45)'
              : choice.rarity === 'rare'
                ? 'rgba(56,189,248,0.38)'
                : 'rgba(255,255,255,0.12)'
            : `${chestColor}66`}
          style:animation-delay={`${idx * 55}ms`}
          onclick={() => (faceUp ? hudStore.pickUpgrade(choice.id) : hudStore.revealChest())}
        >
          {#if faceUp}
            <div class={isRevealing ? 'vk-card-flip flex flex-1 flex-col justify-between' : 'flex flex-1 flex-col justify-between'}>
              <div
                class="absolute top-0 right-0 left-0 h-[3px] transition-all duration-150 group-hover:h-[4px]"
                style:background-color={choice.accentColor}
              ></div>

              <div
                class="pointer-events-none absolute -top-10 -left-10 h-36 w-36 rounded-full blur-2xl transition-opacity duration-200 {choice.rarity === 'legendary'
                  ? 'opacity-25 group-hover:opacity-40'
                  : 'opacity-10 group-hover:opacity-25'}"
                style:background-color={choice.accentColor}
              ></div>

              <div class="relative">
                <!-- Top Row: Rarity/Type badge + Hotkey cap -->
                <div class="flex items-center justify-between">
                  <span
                    class="text-[10px] font-black tracking-[0.26em] uppercase"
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
                  <span class="border border-white/15 bg-black/40 px-2 py-0.5 font-mono text-[11px] font-bold text-zinc-300 transition group-hover:border-white/40 group-hover:text-white">
                    {idx + 1}
                  </span>
                </div>

                <!-- Vector Emblem Frame -->
                <div class="mt-5 flex items-center gap-4">
                  <div
                    class="vk-chamfer-sm relative flex h-16 w-16 shrink-0 items-center justify-center border bg-black/45 transition-transform duration-150 group-hover:scale-105"
                    style:border-color={`${choice.accentColor}65`}
                  >
                    <span class="absolute top-0 left-0 h-2 w-2 border-t border-l" style:border-color={choice.accentColor}></span>
                    <span class="absolute right-0 bottom-0 h-2 w-2 border-r border-b" style:border-color={choice.accentColor}></span>
                    <UpgradeIcon id={choice.id} size={40} color={choice.accentColor} />
                  </div>

                  <div>
                    <h3 class="text-xl font-black tracking-tight text-white">
                      {choice.name}
                    </h3>
                    <div class="mt-1 flex items-center gap-1.5">
                      {#each choice.tags as tag, ti}
                        {#if ti > 0}
                          <span class="text-[9px] text-zinc-600">/</span>
                        {/if}
                        <span class="text-[10px] font-semibold tracking-[0.18em] text-zinc-400 uppercase">
                          {tag}
                        </span>
                      {/each}
                    </div>
                  </div>
                </div>

                <p class="mt-5 text-[13.5px] leading-relaxed text-zinc-200">
                  {choice.description}
                </p>

                {#if choice.downside}
                  <div class="mt-3 flex items-start gap-2 rounded-xs border border-rose-500/25 bg-rose-950/35 px-2.5 py-1.5 text-[11.5px] font-medium leading-snug text-rose-300">
                    <span class="mt-px font-mono font-black text-rose-400">−</span>
                    <span>{choice.downside}</span>
                  </div>
                {/if}

                {#if choice.locksOut}
                  <p class="mt-2 text-[11px] font-medium text-amber-300/80">
                    Can't combine with {choice.locksOut}
                  </p>
                {/if}
              </div>

              <!-- Footer: Rank Pips & Action Cue -->
              <div class="relative mt-6 flex items-center justify-between border-t border-white/10 pt-3.5">
                <div class="flex items-center gap-2.5">
                  <div class="flex items-center gap-1">
                    {#each Array.from({ length: choice.maxStacks }) as _, sIdx}
                      <span
                        class="h-2.5 w-3.5 -skew-x-12 border transition"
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
                  <span class="font-mono text-[11px] font-bold text-zinc-400 tabular-nums">
                    {choice.stacks === 0 ? 'NEW' : `RK ${choice.stacks + 1}/${choice.maxStacks}`}
                  </span>
                </div>

                <span class="text-[10px] font-bold tracking-[0.22em] text-zinc-500 uppercase transition group-hover:text-white">
                  {choice.kind === 'item' ? 'Take →' : 'Mutate →'}
                </span>
              </div>
            </div>
          {:else}
            <!-- Sealed back: uniform chest-tier dressing, no hint of the card inside -->
            <div
              class="absolute top-0 right-0 left-0 h-[3px]"
              style:background-color={chestColor}
            ></div>
            <div class="relative flex flex-1 flex-col items-center justify-center py-8">
              <div
                class="vk-seal-glow pointer-events-none absolute bottom-0 h-40 w-24 blur-2xl"
                style:background={`linear-gradient(to top, ${chestColor}44, transparent)`}
              ></div>
              <div
                class="vk-chamfer-sm vk-sealed-rattle relative flex h-20 w-20 items-center justify-center border bg-black/50"
                style:border-color={`${chestColor}88`}
              >
                <span class="absolute top-0 left-0 h-2.5 w-2.5 border-t border-l" style:border-color={chestColor}></span>
                <span class="absolute right-0 bottom-0 h-2.5 w-2.5 border-r border-b" style:border-color={chestColor}></span>
                <span style:color={chestColor}><Gift size={36} /></span>
              </div>
              <div class="mt-5 text-[10px] font-black tracking-[0.3em] uppercase" style:color={chestColor}>
                Sealed
              </div>
              <div class="mt-1 font-mono text-2xl font-black text-zinc-600">?</div>
            </div>
            <div class="relative flex items-center justify-center border-t border-white/10 pt-3.5">
              <span class="text-[10px] font-bold tracking-[0.22em] text-zinc-500 uppercase">
                Break the seal to reveal
              </span>
            </div>
          {/if}
        </button>
      {/each}
    </div>

    <!-- Loadout Strip -->
    {#if hud.activeMutations.length > 0 || hud.activeItems.length > 0}
      <div class="mt-7 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
        {#each hud.activeMutations as m (m.id)}
          <div class="flex items-center gap-1.5 border border-red-400/25 bg-[#0d1017]/80 px-2.5 py-1">
            <UpgradeIcon id={m.id} size={14} color={m.accentColor} />
            <span class="text-[11px] font-semibold text-zinc-200">{m.name}</span>
            {#if m.stacks > 1}
              <span class="font-mono text-[10px] font-bold text-zinc-400 tabular-nums">×{m.stacks}</span>
            {/if}
          </div>
        {/each}
        {#each hud.activeItems as it (it.id)}
          <div
            class="flex items-center gap-1.5 border bg-[#0d1017]/80 px-2.5 py-1"
            style:border-color={`${it.accentColor}44`}
          >
            <UpgradeIcon id={it.id} size={14} color={it.accentColor} />
            <span class="text-[11px] font-semibold text-zinc-200">{it.name}</span>
            {#if it.stacks > 1}
              <span class="font-mono text-[10px] font-bold text-zinc-400 tabular-nums">×{it.stacks}</span>
            {/if}
          </div>
        {/each}
      </div>
    {/if}
  </div>
</div>
