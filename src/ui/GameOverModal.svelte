<script lang="ts">
  import { formatRunTime, hudStore } from '../state/hudStore.svelte';
  import UpgradeIcon from './UpgradeIcon.svelte';

  const hud = $derived(hudStore.state);
  const isNewBest = $derived(
    hud.kills > 0 &&
      (Math.floor(hud.elapsedSeconds) >= Math.floor(hud.bestTimeSeconds) || hud.kills >= hud.bestKills),
  );
</script>

<div class="pointer-events-auto vk-scrim vk-fade-in vk-gutter vk-scroll absolute inset-0 flex justify-center overflow-y-auto backdrop-blur-md">
  <div class="vk-modal-in m-auto w-full max-w-3xl">
    <!-- Top Crimson Accent Rule -->
    <div class="h-[3px] w-full bg-gradient-to-r from-red-500 via-red-500/70 to-transparent"></div>

    <div class="border-b border-white/12 bg-[#0b0e15]/92 px-5 py-6 min-[480px]:px-7 sm:px-10 sm:py-9">
      <!-- Header -->
      <div class="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div class="flex items-stretch gap-4">
          <div class="w-1.5 bg-red-500"></div>
          <div>
            <div class="flex items-center gap-3 text-[11px] font-bold tracking-[0.26em] uppercase">
              <span class="text-red-400">Run over</span>
              {#if isNewBest}
                <span class="border border-amber-400/50 bg-amber-400/12 px-2 py-0.5 text-[9px] text-amber-300">
                  Personal best
                </span>
              {/if}
            </div>
            <h2 class="mt-1 text-4xl font-black tracking-tight text-white uppercase min-[480px]:text-5xl sm:text-6xl">
              Defeated
            </h2>
          </div>
        </div>

        <div class="text-right">
          <div class="text-xs font-bold tracking-[0.2em] text-zinc-200 uppercase">
            {hud.characterName}
          </div>
          <div class="mt-0.5 font-mono text-[11px] font-semibold tracking-wider text-zinc-400 uppercase tabular-nums">
            Level {hud.level} · Best {formatRunTime(hud.bestTimeSeconds)} and {hud.bestKills} kills
          </div>
        </div>
      </div>

      <!-- Structured Telemetry Strip (Hairline Dividers, Zero Box Soup) -->
      <div class="grid grid-cols-2 divide-y divide-white/10 border-b border-white/10 sm:grid-cols-5 sm:divide-x sm:divide-y-0">
        <div class="px-3 py-5 sm:px-5 sm:pr-5">
          <div class="text-[10px] font-bold tracking-[0.24em] text-zinc-500 uppercase">Survived</div>
          <div class="mt-1.5 font-mono text-3xl font-black text-white tabular-nums">
            {formatRunTime(hud.elapsedSeconds)}
          </div>
        </div>
        <div class="px-3 py-5 sm:px-5">
          <div class="text-[10px] font-bold tracking-[0.24em] text-zinc-500 uppercase">Kills</div>
          <div class="mt-1.5 font-mono text-3xl font-black text-red-400 tabular-nums">
            {hud.kills}
          </div>
        </div>
        <div class="px-3 py-5 sm:px-5">
          <div class="text-[10px] font-bold tracking-[0.24em] text-zinc-500 uppercase">Damage</div>
          <div class="mt-1.5 font-mono text-2xl font-black text-sky-300 tabular-nums">
            {hud.damageDealt.toLocaleString()}
          </div>
        </div>
        <div class="px-3 py-5 sm:px-5">
          <div class="text-[10px] font-bold tracking-[0.24em] text-zinc-500 uppercase">Elites</div>
          <div class="mt-1.5 font-mono text-2xl font-black text-amber-300 tabular-nums">
            {hud.eliteKills}
          </div>
        </div>
        <div class="col-span-2 px-3 py-5 sm:col-span-1 sm:px-5 sm:pl-5">
          <div class="text-[10px] font-bold tracking-[0.24em] text-zinc-500 uppercase">Pillars</div>
          <div class="mt-1.5 font-mono text-2xl font-black text-zinc-200 tabular-nums">
            {hud.pillarsBroken}
          </div>
        </div>
      </div>

      <!-- Loadout Debrief with Mutations & Rarity-Tinted Items -->
      {#if hud.activeMutations.length > 0 || hud.activeItems.length > 0}
        <div class="border-b border-white/10 py-5">
          <div class="mb-3 text-[10px] font-bold tracking-[0.24em] text-zinc-500 uppercase">
            Final loadout
          </div>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
            {#each hud.activeMutations as item (item.id)}
              <div class="flex items-center gap-3 border border-red-400/20 bg-[#111520]/85 px-3 py-2">
                <div
                  class="flex h-8 w-8 shrink-0 items-center justify-center border bg-black/40"
                  style:border-color={`${item.accentColor}55`}
                >
                  <UpgradeIcon id={item.id} size={22} color={item.accentColor} />
                </div>
                <div class="min-w-0 flex-1">
                  <div class="truncate text-xs font-bold text-white">{item.name}</div>
                  <div class="text-[9px] font-bold tracking-[0.18em] uppercase" style:color={item.accentColor}>
                    Mutation
                  </div>
                </div>
                <span class="font-mono text-xs font-bold text-zinc-300 tabular-nums">
                  ×{item.stacks}
                </span>
              </div>
            {/each}
            {#each hud.activeItems as item (item.id)}
              <div
                class="flex items-center gap-3 border bg-[#111520]/85 px-3 py-2"
                style:border-color={`${item.accentColor}40`}
              >
                <div
                  class="flex h-8 w-8 shrink-0 items-center justify-center border bg-black/40"
                  style:border-color={`${item.accentColor}55`}
                >
                  <UpgradeIcon id={item.id} size={22} color={item.accentColor} />
                </div>
                <div class="min-w-0 flex-1">
                  <div class="truncate text-xs font-bold text-white">{item.name}</div>
                  <div class="text-[9px] font-bold tracking-[0.18em] uppercase" style:color={item.accentColor}>
                    {item.rarity} Item
                  </div>
                </div>
                <span class="font-mono text-xs font-bold text-zinc-300 tabular-nums">
                  ×{item.stacks}
                </span>
              </div>
            {/each}
          </div>
          {#if hud.activeSynergies.length > 0}
            <div class="mt-3 flex flex-wrap items-center gap-1.5">
              <span class="mr-1 text-[10px] font-bold tracking-[0.22em] text-fuchsia-300 uppercase">
                Resonances
              </span>
              {#each hud.activeSynergies as syn (syn.id)}
                <span
                  class="inline-flex items-center gap-1.5 border px-2 py-1 text-[11px] font-semibold text-zinc-100"
                  style:border-color={`${syn.accentA}55`}
                  style:background={`linear-gradient(120deg, ${syn.accentA}1c, ${syn.accentB}12)`}
                  title={syn.description}
                >
                  <span class="inline-block h-2 w-2 rotate-45" style:background={syn.accentA}></span>
                  {syn.name}
                  <span class="inline-block h-2 w-2 rotate-45" style:background={syn.accentB}></span>
                </span>
              {/each}
            </div>
          {/if}
        </div>
      {/if}

      <!-- Action Footer -->
      <div class="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div class="text-[11px] font-medium tracking-[0.18em] text-zinc-500 uppercase">
          {hud.weaponName} · Ready to play again
        </div>

        <div class="flex w-full items-center gap-3 sm:w-auto">
          <button
            type="button"
            class="vk-chamfer-sm vk-tap flex-1 cursor-pointer border border-white/15 bg-transparent px-6 py-3.5 text-xs font-bold tracking-[0.22em] text-zinc-300 uppercase transition hover:border-white/35 hover:bg-white/5 hover:text-white sm:flex-none"
            onclick={() => hudStore.returnToTitle()}
          >
            Main menu
          </button>
          <button
            type="button"
            class="vk-chamfer-btn vk-tap flex-1 cursor-pointer bg-red-500 px-9 py-3.5 text-sm font-black tracking-[0.22em] text-white uppercase shadow-[0_10px_28px_rgba(239,68,68,0.28)] transition hover:bg-red-400 active:scale-[0.98] sm:flex-none"
            onclick={() => hudStore.restart()}
          >
            Play again
          </button>
        </div>
      </div>
    </div>
  </div>
</div>
