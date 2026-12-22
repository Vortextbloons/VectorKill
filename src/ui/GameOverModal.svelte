<script lang="ts">
  import { formatRunTime, hudStore } from '../state/hudStore.svelte';
  import UpgradeIcon from './UpgradeIcon.svelte';

  const hud = $derived(hudStore.state);
  const isNewBest = $derived(
    hud.kills > 0 &&
      (Math.floor(hud.elapsedSeconds) >= Math.floor(hud.bestTimeSeconds) || hud.kills >= hud.bestKills),
  );
  const dps = $derived(Math.floor(hud.damageDealt / Math.max(1, hud.elapsedSeconds)));
  const critRate = $derived(hud.hitsLanded > 0 ? (hud.critHits / hud.hitsLanded) * 100 : 0);
  const avgHit = $derived(hud.hitsLanded > 0 ? Math.round(hud.damageDealt / hud.hitsLanded) : 0);

  const detailStats = $derived([
    {
      label: 'Highest hit dealt',
      value: hud.highestHitDealt.toLocaleString(),
      sub: 'Single damage instance',
      tone: 'text-sky-300',
      bar: 'bg-sky-400',
    },
    {
      label: 'Biggest hit taken',
      value: hud.highestHitTaken.toLocaleString(),
      sub: 'Single damage instance',
      tone: 'text-rose-300',
      bar: 'bg-rose-400',
    },
    {
      label: 'Healing restored',
      value: hud.healingDone.toLocaleString(),
      sub: 'HP recovered',
      tone: 'text-emerald-300',
      bar: 'bg-emerald-400',
    },
    {
      label: 'Crit rate',
      value: `${critRate.toFixed(1)}%`,
      sub: `${hud.critHits.toLocaleString()} critical hits`,
      tone: 'text-amber-300',
      bar: 'bg-amber-400',
    },
    {
      label: 'Average hit',
      value: avgHit.toLocaleString(),
      sub: `${hud.hitsLanded.toLocaleString()} hits landed`,
      tone: 'text-zinc-100',
      bar: 'bg-zinc-400',
    },
    {
      label: 'Hits taken',
      value: hud.hitsTaken.toLocaleString(),
      sub: 'Enemy hits landed',
      tone: 'text-orange-300',
      bar: 'bg-orange-400',
    },
    {
      label: 'Bosses slain',
      value: hud.bossKills.toLocaleString(),
      sub: 'Major threats',
      tone: 'text-fuchsia-300',
      bar: 'bg-fuchsia-400',
    },
    {
      label: 'Elites slain',
      value: hud.eliteKills.toLocaleString(),
      sub: 'Elite enemies',
      tone: 'text-amber-200',
      bar: 'bg-amber-300',
    },
    {
      label: 'Pillars broken',
      value: hud.pillarsBroken.toLocaleString(),
      sub: 'Destructibles',
      tone: 'text-zinc-200',
      bar: 'bg-zinc-300',
    },
    {
      label: 'Shrines activated',
      value: hud.shrinesActivated.toLocaleString(),
      sub: 'Map boons',
      tone: 'text-teal-300',
      bar: 'bg-teal-400',
    },
    {
      label: 'Revives used',
      value: hud.revivesUsed.toLocaleString(),
      sub: 'Second wind',
      tone: 'text-orange-200',
      bar: 'bg-orange-300',
    },
    {
      label: 'Level reached',
      value: hud.level.toLocaleString(),
      sub: hud.zoneName,
      tone: 'text-sky-200',
      bar: 'bg-sky-300',
    },
  ]);
</script>

<div class="pointer-events-auto vk-scrim vk-fade-in vk-gutter vk-scroll absolute inset-0 flex justify-center overflow-y-auto backdrop-blur-md">
  <div class="vk-modal-in m-auto w-full max-w-4xl">
    <!-- Top Crimson Accent Rule -->
    <div class="h-[3px] w-full bg-gradient-to-r from-red-500 via-red-500/70 to-transparent shadow-[0_0_18px_rgba(239,68,68,0.45)]"></div>

    <div class="relative overflow-hidden border-b border-white/12 bg-[#0b0e15]/94 px-5 py-6 min-[480px]:px-7 sm:px-10 sm:py-9">
      <div
        class="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_15%_-10%,rgba(239,68,68,0.2),transparent_52%),radial-gradient(ellipse_at_100%_100%,rgba(56,189,248,0.07),transparent_48%)]"
        aria-hidden="true"
      ></div>
      <div class="vk-grid-surface pointer-events-none absolute inset-0 opacity-60" aria-hidden="true"></div>

      <div class="relative">
        <!-- Header -->
        <div class="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
          <div class="flex items-stretch gap-4">
            <div class="w-1.5 bg-gradient-to-b from-red-400 via-red-500 to-red-700 shadow-[0_0_18px_rgba(239,68,68,0.5)]"></div>
            <div>
              <div class="flex items-center gap-3 text-[11px] font-bold tracking-[0.26em] uppercase">
                <span class="text-red-400">Run over</span>
                {#if isNewBest}
                  <span class="border border-amber-400/50 bg-amber-400/12 px-2 py-0.5 text-[9px] text-amber-300">
                    Personal best
                  </span>
                {/if}
              </div>
              <h2 class="mt-1 bg-gradient-to-b from-white via-red-50 to-zinc-400 bg-clip-text text-4xl font-black tracking-tight text-transparent uppercase drop-shadow-[0_4px_18px_rgba(239,68,68,0.24)] min-[480px]:text-5xl sm:text-6xl">
                Defeated
              </h2>
            </div>
          </div>

          <div class="text-right">
            <div class="text-xs font-bold tracking-[0.2em] text-zinc-200 uppercase">
              {hud.characterName}
            </div>
            <div class="mt-0.5 font-mono text-[11px] font-semibold tracking-wider text-zinc-400 uppercase tabular-nums">
              {hud.weaponName} · Best {formatRunTime(hud.bestTimeSeconds)} / {hud.bestKills} kills
            </div>
          </div>
        </div>

        <!-- Primary Run Summary -->
        <div class="grid grid-cols-2 divide-x divide-y divide-white/10 border-b border-white/10 sm:grid-cols-4 sm:divide-y-0">
          <div class="px-3 py-5 sm:px-5">
            <div class="text-[10px] font-bold tracking-[0.22em] text-zinc-500 uppercase">Survived</div>
            <div class="mt-1.5 font-mono text-3xl font-black text-white tabular-nums sm:text-4xl">
              {formatRunTime(hud.elapsedSeconds)}
            </div>
            <div class="mt-1 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
              Level {hud.level}
            </div>
          </div>
          <div class="px-3 py-5 sm:px-5">
            <div class="text-[10px] font-bold tracking-[0.22em] text-zinc-500 uppercase">Kills</div>
            <div class="mt-1.5 font-mono text-3xl font-black text-red-400 tabular-nums sm:text-4xl">
              {hud.kills.toLocaleString()}
            </div>
            <div class="mt-1 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
              {hud.eliteKills} elites · {hud.bossKills} bosses
            </div>
          </div>
          <div class="px-3 py-5 sm:px-5">
            <div class="text-[10px] font-bold tracking-[0.22em] text-zinc-500 uppercase">Damage dealt</div>
            <div class="mt-1.5 font-mono text-2xl font-black text-sky-300 tabular-nums sm:text-3xl">
              {hud.damageDealt.toLocaleString()}
            </div>
            <div class="mt-1 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
              {dps.toLocaleString()} DPS
            </div>
          </div>
          <div class="px-3 py-5 sm:px-5">
            <div class="text-[10px] font-bold tracking-[0.22em] text-zinc-500 uppercase">Damage taken</div>
            <div class="mt-1.5 font-mono text-2xl font-black text-rose-400 tabular-nums sm:text-3xl">
              {hud.damageTaken.toLocaleString()}
            </div>
            <div class="mt-1 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
              {hud.hitsTaken} hits taken
            </div>
          </div>
        </div>

        <!-- Detailed Telemetry Grid -->
        <div class="border-b border-white/10 py-6">
          <div class="mb-3 flex items-center justify-between gap-3">
            <div class="text-[10px] font-bold tracking-[0.24em] text-zinc-500 uppercase">
              Combat telemetry
            </div>
            <div class="h-px flex-1 bg-gradient-to-r from-white/10 to-transparent"></div>
          </div>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {#each detailStats as stat, index (stat.label)}
              <div
                class="vk-stat-in relative overflow-hidden border border-white/8 bg-[#0c1018]/85 px-3.5 py-3"
                style:animation-delay={`${60 + index * 26}ms`}
              >
                <div class="h-[2px] w-5 {stat.bar} opacity-80"></div>
                <div class="mt-2 truncate text-[9px] font-bold tracking-[0.18em] text-zinc-500 uppercase">
                  {stat.label}
                </div>
                <div class="mt-1 font-mono text-xl leading-none font-black tabular-nums sm:text-2xl {stat.tone}">
                  {stat.value}
                </div>
                <div class="mt-1.5 truncate text-[10px] font-medium text-zinc-500">
                  {stat.sub}
                </div>
              </div>
            {/each}
          </div>
        </div>

        <!-- Loadout Debrief with Mutations & Rarity-Tinted Items -->
        {#if hud.activeMutations.length > 0 || hud.activeItems.length > 0}
          <div class="border-b border-white/10 py-5">
            <div class="mb-3 flex items-center justify-between gap-3">
              <div class="text-[10px] font-bold tracking-[0.24em] text-zinc-500 uppercase">
                Final loadout
              </div>
              <div class="h-px flex-1 bg-gradient-to-r from-white/10 to-transparent"></div>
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
</div>

<style>
  @media (prefers-reduced-motion: no-preference) {
    .vk-stat-in {
      animation: vk-stat-in 320ms cubic-bezier(0.16, 1, 0.3, 1) both;
    }
    @keyframes vk-stat-in {
      from {
        opacity: 0;
        transform: translateY(8px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
  }
</style>
