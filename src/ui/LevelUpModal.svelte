<script lang="ts">
  import { hudStore } from '../state/hudStore.svelte';
  import UpgradeIcon from './UpgradeIcon.svelte';

  const hud = $derived(hudStore.state);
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
          style:background-color={hud.isMutationChest ? '#f59e0b' : '#ef4444'}
        ></div>
        <div>
          <div
            class="text-[11px] font-bold tracking-[0.28em] uppercase"
            style:color={hud.isMutationChest ? '#fbbf24' : '#f87171'}
          >
            {hud.isMutationChest ? 'Elite Drop · Weapon Mutation' : `Level ${hud.level} · Field Upgrade`}
          </div>
          <h2 class="mt-1 text-3xl font-black tracking-tight text-white uppercase sm:text-5xl">
            {hud.isMutationChest ? 'Select Mutation' : 'Choose Upgrade'}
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

    <!-- 3 Sharp Chamfered Upgrade Plates -->
    <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
      {#each hud.pendingChoices as choice, idx (choice.id)}
        <button
          type="button"
          disabled={!inputReady}
          class="vk-chamfer vk-grid-surface vk-card-in group relative flex min-h-[296px] cursor-pointer flex-col justify-between overflow-hidden border border-white/10 bg-[#0d1017]/95 p-6 text-left transition duration-150 hover:-translate-y-1.5 hover:border-white/30 hover:bg-[#131823] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:cursor-wait disabled:opacity-80"
          style:animation-delay={`${idx * 55}ms`}
          onclick={() => hudStore.pickUpgrade(choice.id)}
        >
          <!-- Razor top accent stripe -->
          <div
            class="absolute top-0 right-0 left-0 h-[3px] transition-all duration-150 group-hover:h-[4px]"
            style:background-color={choice.accentColor}
          ></div>

          <!-- Subtle corner hover bloom behind emblem -->
          <div
            class="pointer-events-none absolute -top-10 -left-10 h-36 w-36 rounded-full opacity-10 blur-2xl transition-opacity duration-200 group-hover:opacity-25"
            style:background-color={choice.accentColor}
          ></div>

          <div class="relative">
            <!-- Top Row: Type label + Hotkey cap -->
            <div class="flex items-center justify-between">
              <span
                class="text-[10px] font-bold tracking-[0.26em] uppercase"
                style:color={choice.isMutation ? choice.accentColor : '#94a3b8'}
              >
                {choice.isMutation ? 'Mutation' : 'Stat Tuner'}
              </span>
              <span class="border border-white/15 bg-black/40 px-2 py-0.5 font-mono text-[11px] font-bold text-zinc-300 transition group-hover:border-white/40 group-hover:text-white">
                {idx + 1}
              </span>
            </div>

            <!-- Bespoke Vector Emblem Frame -->
            <div class="mt-5 flex items-center gap-4">
              <div
                class="vk-chamfer-sm relative flex h-16 w-16 shrink-0 items-center justify-center border bg-black/45 transition-transform duration-150 group-hover:scale-105"
                style:border-color={`${choice.accentColor}55`}
              >
                <!-- Corner reticle ticks -->
                <span class="absolute top-0 left-0 h-2 w-2 border-t border-l" style:border-color={choice.accentColor}></span>
                <span class="absolute right-0 bottom-0 h-2 w-2 border-r border-b" style:border-color={choice.accentColor}></span>
                <UpgradeIcon id={choice.id} size={40} color={choice.accentColor} />
              </div>

              <div>
                <h3 class="text-xl font-black tracking-tight text-white transition group-hover:text-white">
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

            <!-- Description -->
            <p class="mt-5 text-[13.5px] leading-relaxed text-zinc-300">
              {choice.description}
            </p>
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

            <span
              class="text-[10px] font-bold tracking-[0.22em] text-zinc-500 uppercase transition group-hover:text-white"
            >
              Equip →
            </span>
          </div>
        </button>
      {/each}
    </div>

    <!-- Current Loadout Reference Strip -->
    {#if hud.activeMutations.length > 0}
      <div class="mt-7 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
        <span class="mr-2 text-[10px] font-bold tracking-[0.24em] text-zinc-500 uppercase">
          Equipped
        </span>
        {#each hud.activeMutations as item (item.id)}
          <div class="flex items-center gap-2 border border-white/10 bg-[#0d1017]/80 px-2.5 py-1">
            <UpgradeIcon id={item.id} size={16} color={item.accentColor} />
            <span class="text-[11px] font-semibold text-zinc-200">{item.name}</span>
            {#if item.stacks > 1}
              <span class="font-mono text-[10px] font-bold text-zinc-400 tabular-nums">×{item.stacks}</span>
            {/if}
          </div>
        {/each}
      </div>
    {/if}
  </div>
</div>
