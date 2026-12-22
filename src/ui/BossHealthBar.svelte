<script lang="ts">
  import { hudStore } from '../state/hudStore.svelte';

  const hud = $derived(hudStore.state);

  // Delayed "chip" trail behind boss health, mirroring the player vitals bar.
  let trailPct = $state(100);
  $effect(() => {
    const target = hud.boss ? Math.max(0, Math.min(100, hud.boss.health * 100)) : 100;
    if (target >= trailPct) {
      trailPct = target;
      return;
    }
    const timer = setTimeout(() => {
      trailPct = target;
    }, 280);
    return () => clearTimeout(timer);
  });
</script>

{#if hud.boss}
  {@const boss = hud.boss}
  {@const pct = Math.max(0, Math.min(100, boss.health * 100))}
  <div class="pointer-events-none mt-2.5 flex justify-center px-4 sm:mt-3">
    <div class="w-full max-w-[22rem] min-[420px]:max-w-[26rem] sm:max-w-[36rem]">
      <!-- Centered boss title with flanking ornamental rules -->
      <div class="mb-1.5 flex items-center justify-center gap-2.5">
        <span
          class="h-px w-7 shrink-0 sm:w-14"
          style:background={`linear-gradient(to right, transparent, ${boss.color}bb)`}
          aria-hidden="true"
        ></span>
        <span
          class="truncate text-center text-[11px] font-black tracking-[0.22em] text-white uppercase drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] sm:text-[13px]"
        >
          {boss.name}
        </span>
        <span
          class="h-px w-7 shrink-0 sm:w-14"
          style:background={`linear-gradient(to left, transparent, ${boss.color}bb)`}
          aria-hidden="true"
        ></span>
      </div>

      <!-- Bounded health track: dark bevel, chip trail, gradient fill, phase notches -->
      <div
        class="vk-chamfer-sm relative h-3 w-full overflow-hidden border bg-[#05070c]/95 sm:h-3.5"
        style:border-color={`${boss.color}99`}
        style:box-shadow={`0 0 20px ${boss.color}30, inset 0 1px 0 rgba(255,255,255,0.08)`}
        role="progressbar"
        aria-label={`${boss.name} health`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.ceil(pct)}
      >
        <div
          class="absolute inset-y-0 left-0 bg-white/40 transition-[width] duration-300 ease-out"
          style:width={`${trailPct}%`}
        ></div>
        <div
          class="relative h-full transition-[width] duration-150 ease-out {pct <= 25 ? 'vk-boss-low' : ''}"
          style:width={`${pct}%`}
          style:background={`linear-gradient(90deg, ${boss.color}b8 0%, ${boss.color} 55%, ${boss.color} 100%)`}
          style:box-shadow={`0 0 12px ${boss.color}aa`}
        ></div>
        {#each boss.phaseBreaks as threshold (threshold)}
          <div
            class="absolute inset-y-0 z-10 w-[2px] -translate-x-1/2 bg-black/85 shadow-[0_0_0_1px_rgba(255,255,255,0.14)]"
            style:left={`${threshold * 100}%`}
          ></div>
        {/each}
        <div class="pointer-events-none absolute inset-x-0 top-0 z-20 h-1/2 bg-gradient-to-b from-white/22 to-transparent"></div>
      </div>

      <!-- Phase + percentage strip -->
      <div
        class="mt-1 flex items-center justify-between gap-3 text-[9px] font-bold tracking-[0.16em] uppercase sm:text-[10px]"
      >
        <span class="min-w-0 truncate" style:color={boss.color}>
          {#if boss.arriving}
            Arriving
          {:else}
            Phase {boss.phase}/{boss.phaseCount} · {boss.phaseName}
          {/if}
        </span>
        <span class="shrink-0 font-mono text-zinc-100 tabular-nums">
          {Math.ceil(pct)}<span class="text-zinc-500">%</span>
        </span>
      </div>
    </div>
  </div>
{/if}

<style>
  @media (prefers-reduced-motion: no-preference) {
    .vk-boss-low {
      animation: vk-boss-pulse 680ms ease-in-out infinite;
    }
    @keyframes vk-boss-pulse {
      0%,
      100% {
        filter: brightness(1);
      }
      50% {
        filter: brightness(1.45);
      }
    }
  }
</style>
