<script lang="ts">
  import { Activity, Cpu, Square, Users, Gauge, Zap } from '@lucide/svelte';
  import {
    BENCHMARK_DURATION_SECONDS,
    BENCHMARK_WARMUP_SECONDS,
  } from '../engine/Benchmark';
  import { benchmarkState } from '../state/benchmarkStore.svelte';
  import { hudStore } from '../state/hudStore.svelte';

  const live = $derived(benchmarkState.live);
  const progressPct = $derived(Math.min(100, Math.max(0, (live?.progress ?? 0) * 100)));
  const warmupPct = (BENCHMARK_WARMUP_SECONDS / (BENCHMARK_WARMUP_SECONDS + BENCHMARK_DURATION_SECONDS)) * 100;
  const measuring = $derived(live?.stage === 'measure');
</script>

<div
  class="vk-safe-frame pointer-events-none absolute inset-0 flex flex-col justify-between"
  style:background="linear-gradient(180deg, rgba(5,7,11,0.92) 0%, rgba(5,7,11,0.35) 18%, transparent 34%, transparent 64%, rgba(5,7,11,0.88) 100%)"
>
  <!-- Top status -->
  <div class="flex flex-col gap-3 p-4 sm:p-6">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <div class="flex items-center gap-2 font-mono text-[10px] font-bold tracking-[0.26em] text-amber-300 uppercase">
          <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300"></span>
          Live stress test
          {#if live}
            <span class="text-zinc-500">·</span>
            <span class="text-zinc-300">{live.presetLabel}</span>
          {/if}
        </div>
        <h2 class="mt-1 text-2xl leading-none font-black tracking-tight text-white uppercase sm:text-4xl">
          Late-game benchmark
        </h2>
        <p class="mt-1.5 max-w-md text-[11px] leading-snug text-zinc-300/85">
          Maxed skills, mutations and items versus a 280-enemy swarm at 60 FPS target. Audio muted during test.
        </p>
      </div>

      <button
        type="button"
        onclick={() => hudStore.cancelBenchmark()}
        class="vk-chamfer-sm pointer-events-auto flex min-h-11 shrink-0 cursor-pointer items-center gap-2 border border-white/20 bg-black/55 px-3.5 py-2 text-[10px] font-black tracking-[0.18em] text-zinc-200 uppercase backdrop-blur-sm transition hover:border-red-400/60 hover:bg-red-500/15 hover:text-red-100"
      >
        <Square size={12} />
        Cancel
      </button>
    </div>

    <!-- Progress -->
    <div class="border border-white/12 bg-black/55 px-3 py-2.5 backdrop-blur-sm sm:px-4">
      <div class="mb-1.5 flex items-center justify-between gap-2 font-mono text-[10px] font-bold tracking-[0.16em] uppercase">
        <span class={measuring ? 'text-emerald-300' : 'text-amber-300'}>
          {measuring ? 'Measuring frame pacing' : 'Warming up shaders & crowd'}
        </span>
        <span class="text-zinc-300 tabular-nums">
          {#if live}
            {live.elapsedSeconds.toFixed(1)}s / {(BENCHMARK_WARMUP_SECONDS + BENCHMARK_DURATION_SECONDS).toFixed(1)}s
          {:else}
            0.0s
          {/if}
        </span>
      </div>
      <div class="relative h-2.5 overflow-hidden border border-white/10 bg-white/5">
        <div
          class="h-full transition-[width] duration-100 {measuring ? 'bg-emerald-400' : 'bg-amber-400'}"
          style:width={`${progressPct}%`}
        ></div>
        <div class="absolute inset-y-0 w-px bg-black/70" style:left={`${warmupPct}%`} title="Measure phase starts"></div>
      </div>
      <div class="mt-1 flex justify-between font-mono text-[8px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
        <span>Warm-up</span>
        <span>Measure {BENCHMARK_DURATION_SECONDS}s</span>
      </div>
    </div>
  </div>

  <!-- Bottom live telemetry -->
  <div class="flex flex-col gap-2 p-4 sm:p-6">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div class="flex items-end gap-4 sm:gap-6">
        <div class="border border-white/14 bg-black/55 px-4 py-2.5 backdrop-blur-sm">
          <div class="flex items-center gap-1.5 font-mono text-[9px] font-bold tracking-[0.2em] text-zinc-400 uppercase">
            <Gauge size={11} class="text-emerald-300" /> Live FPS
          </div>
          <div class="font-mono text-4xl leading-none font-black text-emerald-300 tabular-nums sm:text-5xl">
            {live ? live.liveFps.toFixed(0) : '--'}
          </div>
        </div>

        <div class="grid grid-cols-2 gap-1.5 font-mono tabular-nums sm:grid-cols-4">
          <div class="border border-white/10 bg-black/45 px-2.5 py-2">
            <div class="flex items-center gap-1 text-[8px] font-bold tracking-[0.16em] text-zinc-500 uppercase">
              <Users size={10} /> Enemies
            </div>
            <div class="text-lg leading-tight font-black text-white">{live?.enemies ?? 0}</div>
          </div>
          <div class="border border-white/10 bg-black/45 px-2.5 py-2">
            <div class="flex items-center gap-1 text-[8px] font-bold tracking-[0.16em] text-zinc-500 uppercase">
              <Zap size={10} /> Projectiles
            </div>
            <div class="text-lg leading-tight font-black text-sky-300">{live?.projectiles ?? 0}</div>
          </div>
          <div class="border border-white/10 bg-black/45 px-2.5 py-2">
            <div class="flex items-center gap-1 text-[8px] font-bold tracking-[0.16em] text-zinc-500 uppercase">
              <Activity size={10} /> Particles
            </div>
            <div class="text-lg leading-tight font-black text-amber-300">{live?.particles ?? 0}</div>
          </div>
          <div class="border border-white/10 bg-black/45 px-2.5 py-2">
            <div class="flex items-center gap-1 text-[8px] font-bold tracking-[0.16em] text-zinc-500 uppercase">
              <Cpu size={10} /> Sim avg
            </div>
            <div class="text-lg leading-tight font-black text-zinc-200">{live ? live.simAvgMs.toFixed(2) : '--'}<span class="text-[10px] text-zinc-500">ms</span></div>
          </div>
        </div>
      </div>

      <div class="hidden text-right font-mono text-[10px] font-bold tracking-[0.18em] text-zinc-400 uppercase sm:block">
        <div>Quality locked for test</div>
        <div class="mt-0.5 text-zinc-500">{live?.presetLabel ?? 'Preparing…'} · 60 Hz render</div>
      </div>
    </div>
  </div>
</div>
