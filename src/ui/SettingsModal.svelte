<script lang="ts">
  import {
    Activity,
    Check,
    Cpu,
    Gauge,
    Monitor,
    Play,
    RotateCcw,
    ShieldAlert,
    Sparkles,
    Trophy,
    Volume2,
    VolumeX,
    X,
    Zap,
  } from '@lucide/svelte';
  import {
    BENCHMARK_DURATION_SECONDS,
    type BenchmarkPresetChoice,
    type BenchmarkResult,
  } from '../engine/Benchmark';
  import {
    QUALITY_PRESET_LABELS,
    type FrameRateSetting,
    type QualityPreset,
    type ScreenShakeSetting,
  } from '../engine/SettingsStore';
  import { benchmarkState } from '../state/benchmarkStore.svelte';
  import { hudStore } from '../state/hudStore.svelte';
  import { settingsActions, settingsState } from '../state/settingsStore.svelte';

  const settings = $derived(settingsState.current);
  const history = $derived(benchmarkState.history);
  const latest = $derived(history[0] ?? null);

  let testChoice = $state<BenchmarkPresetChoice>('current');
  const resolvedTestPreset = $derived<QualityPreset>(
    testChoice === 'current' ? settings.quality : testChoice,
  );

  const TIER_LABELS = ['Low', 'Balanced', 'Ultra'] as const;
  const GRADE_STYLES: Record<string, string> = {
    S: 'border-amber-300 bg-amber-400/15 text-amber-200',
    A: 'border-emerald-300 bg-emerald-400/15 text-emerald-200',
    B: 'border-sky-300 bg-sky-400/15 text-sky-200',
    C: 'border-orange-300 bg-orange-400/15 text-orange-200',
    D: 'border-red-400 bg-red-500/15 text-red-200',
  };

  const QUALITY_OPTIONS: { id: QualityPreset; label: string; detail: string }[] = [
    { id: 'auto', label: 'Auto', detail: 'Adaptive · scales with load (phones cap at Balanced)' },
    { id: 'low', label: 'Low', detail: '200 particles · 0.85× resolution cap · no bloom' },
    { id: 'balanced', label: 'Balanced', detail: '450 particles · 1.15× resolution cap · no bloom' },
    { id: 'ultra', label: 'Ultra', detail: '900 particles · 2× resolution cap · bloom enabled' },
  ];

  const SHAKE_OPTIONS: { id: ScreenShakeSetting; label: string }[] = [
    { id: 'full', label: 'Full' },
    { id: 'reduced', label: 'Reduced' },
    { id: 'off', label: 'Off' },
  ];

  const FPS_OPTIONS: { id: FrameRateSetting; label: string; detail: string }[] = [
    { id: 60, label: '60 FPS', detail: 'Smooth target' },
    { id: 30, label: '30 FPS', detail: 'Battery saver' },
  ];

  const TEST_OPTIONS: { id: BenchmarkPresetChoice; label: string }[] = [
    { id: 'current', label: 'Current' },
    { id: 'low', label: 'Low' },
    { id: 'balanced', label: 'Balanced' },
    { id: 'ultra', label: 'Ultra' },
  ];

  function setVolume(e: Event): void {
    const value = Number((e.currentTarget as HTMLInputElement).value);
    if (Number.isFinite(value)) settingsActions.update({ masterVolume: value });
  }

  function formatResultTime(timestamp: number): string {
    const d = new Date(timestamp);
    const date = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    return `${date} · ${time}`;
  }

  function applyRecommendation(result: BenchmarkResult): void {
    settingsActions.update({ quality: result.recommendedPreset });
  }
</script>

<div class="pointer-events-auto vk-scrim vk-fade-in vk-gutter absolute inset-0 flex items-center justify-center backdrop-blur-md">
  <div class="vk-modal-in flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden border border-white/14 bg-[#070a11]/97 shadow-[0_28px_90px_rgba(0,0,0,0.92)]">
    <!-- Header -->
    <div class="flex items-center justify-between gap-3 border-b border-white/12 bg-[#0a0f18]/90 px-4 py-3 sm:px-6 sm:py-4">
      <div class="flex min-w-0 items-center gap-3">
        <div class="vk-chamfer-sm flex h-10 w-10 shrink-0 items-center justify-center border border-sky-400/40 bg-sky-500/10 text-sky-300">
          <Gauge size={19} />
        </div>
        <div class="min-w-0">
          <div class="font-mono text-[10px] font-bold tracking-[0.26em] text-zinc-400 uppercase">
            VectorKill · System
          </div>
          <h2 class="truncate text-2xl leading-tight font-black tracking-tight text-white uppercase sm:text-3xl">
            Settings
          </h2>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <button
          type="button"
          onclick={() => settingsActions.reset()}
          class="vk-chamfer-sm hidden min-h-11 cursor-pointer items-center gap-1.5 border border-white/14 bg-black/40 px-3 py-2 text-[10px] font-bold tracking-[0.18em] text-zinc-300 uppercase transition hover:border-white/35 hover:text-white sm:flex"
          title="Restore default settings"
        >
          <RotateCcw size={13} />
          Defaults
        </button>
        <button
          type="button"
          onclick={() => hudStore.closeSettings()}
          class="vk-chamfer-sm flex h-11 w-11 cursor-pointer items-center justify-center border border-white/15 bg-white/5 text-zinc-300 transition hover:border-white/40 hover:text-white"
          aria-label="Close settings"
        >
          <X size={18} />
        </button>
      </div>
    </div>

    <div class="vk-scroll min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
      <div class="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_1.05fr] lg:gap-6">
        <!-- LEFT: Graphics + Audio -->
        <div class="space-y-5">
          <!-- Graphics -->
          <section class="border border-white/12 bg-[#0a0f18]/80 p-4">
            <div class="mb-3 flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <Monitor size={15} class="text-sky-300" />
                <h3 class="text-xs font-black tracking-[0.22em] text-white uppercase">Graphics</h3>
              </div>
              <span class="font-mono text-[9px] font-bold tracking-[0.16em] text-zinc-500 uppercase">
                Saved automatically
              </span>
            </div>

            <div class="mb-2 text-[10px] font-bold tracking-[0.2em] text-zinc-400 uppercase">
              Quality preset
            </div>
            <div class="grid grid-cols-2 gap-2">
              {#each QUALITY_OPTIONS as option (option.id)}
                {@const active = settings.quality === option.id}
                <button
                  type="button"
                  onclick={() => settingsActions.update({ quality: option.id })}
                  aria-pressed={active}
                  class="vk-chamfer-sm vk-tap flex cursor-pointer flex-col items-start gap-0.5 border px-3 py-2.5 text-left transition {active
                    ? 'border-sky-300/70 bg-sky-500/15 text-white shadow-[0_0_18px_rgba(56,189,248,0.16)]'
                    : 'border-white/10 bg-black/35 text-zinc-300 hover:border-white/30 hover:bg-white/5'}"
                >
                  <span class="flex w-full items-center justify-between gap-2">
                    <span class="text-xs font-black tracking-[0.16em] uppercase">{option.label}</span>
                    {#if active}
                      <Check size={13} class="text-sky-300" />
                    {/if}
                  </span>
                  <span class="text-[10px] leading-snug text-zinc-400">{option.detail}</span>
                </button>
              {/each}
            </div>

            <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div class="mb-2 text-[10px] font-bold tracking-[0.2em] text-zinc-400 uppercase">
                  Screen shake
                </div>
                <div class="grid grid-cols-3 gap-1.5">
                  {#each SHAKE_OPTIONS as option (option.id)}
                    {@const active = settings.screenShake === option.id}
                    <button
                      type="button"
                      onclick={() => settingsActions.update({ screenShake: option.id })}
                      aria-pressed={active}
                      class="vk-chamfer-sm vk-tap cursor-pointer border px-2 py-2 text-[10px] font-black tracking-[0.12em] uppercase transition {active
                        ? 'border-sky-300/70 bg-sky-500/15 text-white'
                        : 'border-white/10 bg-black/35 text-zinc-400 hover:border-white/25 hover:text-zinc-200'}"
                    >
                      {option.label}
                    </button>
                  {/each}
                </div>
              </div>

              <div>
                <div class="mb-2 text-[10px] font-bold tracking-[0.2em] text-zinc-400 uppercase">
                  Frame rate cap
                </div>
                <div class="grid grid-cols-2 gap-1.5">
                  {#each FPS_OPTIONS as option (option.id)}
                    {@const active = settings.frameRate === option.id}
                    <button
                      type="button"
                      onclick={() => settingsActions.update({ frameRate: option.id })}
                      aria-pressed={active}
                      title={option.detail}
                      class="vk-chamfer-sm vk-tap cursor-pointer border px-2 py-2 text-[10px] font-black tracking-[0.1em] uppercase transition {active
                        ? 'border-sky-300/70 bg-sky-500/15 text-white'
                        : 'border-white/10 bg-black/35 text-zinc-400 hover:border-white/25 hover:text-zinc-200'}"
                    >
                      {option.label}
                    </button>
                  {/each}
                </div>
                <div class="mt-1.5 text-[9px] font-semibold tracking-[0.12em] text-zinc-500 uppercase">
                  Simulation stays at 60Hz
                </div>
              </div>
            </div>

            <div class="mt-4 flex items-center justify-between gap-3 border-t border-white/10 pt-3.5">
              <div>
                <div class="text-[11px] font-bold tracking-[0.16em] text-zinc-200 uppercase">
                  Damage numbers
                </div>
                <div class="text-[10px] text-zinc-400">
                  Floating hit numbers over enemies. Turn off for a cleaner, lighter scene.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.damageNumbers}
                aria-label="Toggle damage numbers"
                onclick={() => settingsActions.update({ damageNumbers: !settings.damageNumbers })}
                class="vk-chamfer-sm flex h-9 min-w-[74px] shrink-0 cursor-pointer items-center justify-center border px-2.5 font-mono text-[10px] font-black tracking-[0.14em] uppercase transition {settings.damageNumbers
                  ? 'border-emerald-300/60 bg-emerald-500/15 text-emerald-200'
                  : 'border-white/15 bg-black/40 text-zinc-500'}"
              >
                {settings.damageNumbers ? 'ON' : 'OFF'}
              </button>
            </div>
          </section>

          <!-- Audio -->
          <section class="border border-white/12 bg-[#0a0f18]/80 p-4">
            <div class="mb-3 flex items-center gap-2">
              <Volume2 size={15} class="text-emerald-300" />
              <h3 class="text-xs font-black tracking-[0.22em] text-white uppercase">Audio</h3>
            </div>

            <div class="flex items-center justify-between gap-3">
              <div class="min-w-0 flex-1">
                <div class="mb-1.5 flex items-center justify-between gap-2">
                  <span class="text-[10px] font-bold tracking-[0.2em] text-zinc-400 uppercase">
                    Master volume
                  </span>
                  <span class="font-mono text-[11px] font-bold text-zinc-100 tabular-nums">
                    {settings.masterVolume}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={settings.masterVolume}
                  oninput={setVolume}
                  aria-label="Master volume"
                  class="h-2 w-full cursor-pointer accent-sky-400"
                />
              </div>
              <button
                type="button"
                onclick={() => settingsActions.update({ muted: !settings.muted })}
                aria-pressed={settings.muted}
                class="vk-chamfer-sm flex h-11 shrink-0 cursor-pointer items-center gap-2 border px-3 text-[10px] font-black tracking-[0.14em] uppercase transition {settings.muted
                  ? 'border-red-400/50 bg-red-500/15 text-red-200'
                  : 'border-emerald-300/45 bg-emerald-500/10 text-emerald-200 hover:border-emerald-300/70'}"
              >
                {#if settings.muted}
                  <VolumeX size={14} />
                  Muted
                {:else}
                  <Volume2 size={14} />
                  Sound on
                {/if}
              </button>
            </div>
          </section>

          <!-- Device info note (mobile) -->
          <div class="border border-white/10 bg-black/25 px-3.5 py-3 text-[10px] leading-relaxed text-zinc-400 sm:hidden">
            Settings are stored on this device. If the game feels heavy late-run, try <strong class="text-zinc-200">Low</strong> quality and the <strong class="text-zinc-200">30 FPS</strong> cap, or run the benchmark below.
          </div>
        </div>

        <!-- RIGHT: Benchmark -->
        <section class="flex flex-col border border-amber-400/25 bg-[#0a0d14]/85 p-4">
          <div class="mb-2 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <Activity size={15} class="text-amber-300" />
              <h3 class="text-xs font-black tracking-[0.22em] text-white uppercase">Stress benchmark</h3>
            </div>
            <span class="border border-amber-400/35 bg-amber-500/10 px-2 py-0.5 font-mono text-[9px] font-bold tracking-[0.16em] text-amber-200 uppercase">
              Late game
            </span>
          </div>
          <p class="text-[11px] leading-relaxed text-zinc-400">
            Runs a {BENCHMARK_DURATION_SECONDS}-second live simulation of a maxed build with full skills,
            mutations and items against ~280 enemies. Measures rendered FPS, 1% lows, frame pacing and simulation cost.
          </p>

          <div class="mt-3.5">
            <div class="mb-1.5 text-[10px] font-bold tracking-[0.2em] text-zinc-400 uppercase">
              Test preset
            </div>
            <div class="grid grid-cols-4 gap-1.5">
              {#each TEST_OPTIONS as option (option.id)}
                {@const active = testChoice === option.id}
                <button
                  type="button"
                  onclick={() => (testChoice = option.id)}
                  aria-pressed={active}
                  class="vk-chamfer-sm vk-tap cursor-pointer border px-1.5 py-2 text-[10px] font-black tracking-[0.08em] uppercase transition {active
                    ? 'border-amber-300/70 bg-amber-400/15 text-amber-100'
                    : 'border-white/10 bg-black/35 text-zinc-400 hover:border-white/25 hover:text-zinc-200'}"
                >
                  {option.label}
                </button>
              {/each}
            </div>
            <div class="mt-1.5 font-mono text-[10px] text-zinc-500">
              Will run:
              <span class="font-bold text-amber-200">
                {resolvedTestPreset === 'auto' ? 'Auto (adaptive)' : QUALITY_PRESET_LABELS[resolvedTestPreset]}
              </span>
              · 60 FPS target
            </div>
          </div>

          <button
            type="button"
            onclick={() => hudStore.startBenchmark(testChoice)}
            class="vk-chamfer-btn vk-tap mt-3.5 flex min-h-[50px] w-full cursor-pointer items-center justify-between bg-amber-400 px-5 py-3 text-xs font-black tracking-[0.22em] text-black uppercase shadow-[0_10px_28px_rgba(251,191,36,0.22)] transition hover:bg-amber-300 active:scale-[0.99]"
          >
            <span class="flex items-center gap-2">
              <Play size={15} />
              Run benchmark
            </span>
            <span class="font-mono text-[10px] font-bold tracking-normal opacity-70">~{BENCHMARK_DURATION_SECONDS + 1.5}s</span>
          </button>
          <div class="mt-2 flex items-start gap-1.5 text-[10px] leading-snug text-amber-200/70">
            <ShieldAlert size={12} class="mt-0.5 shrink-0" />
            <span>Starts a fresh stress scene. If you opened this from a paused run, that run will be replaced.</span>
          </div>

          <!-- Latest result -->
          {#if latest}
            {@const tier = TIER_LABELS[Math.max(0, Math.min(2, latest.qualityTier))] ?? 'Balanced'}
            <div class="mt-4 border-t border-white/10 pt-4">
              <div class="mb-2 flex items-center justify-between gap-2">
                <span class="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.2em] text-zinc-400 uppercase">
                  <Trophy size={12} class="text-amber-300" />
                  Latest result
                </span>
                <span class="font-mono text-[9px] tracking-wider text-zinc-500 uppercase">
                  {formatResultTime(latest.timestamp)}
                </span>
              </div>

              <div class="border border-white/12 bg-black/35 p-3">
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-[9px] font-bold tracking-[0.16em] text-zinc-200 uppercase">
                        {latest.preset === 'auto' ? 'Auto' : QUALITY_PRESET_LABELS[latest.preset]}
                      </span>
                      <span class="font-mono text-[9px] font-bold tracking-[0.14em] text-zinc-500 uppercase">
                        Tier: {tier} · {latest.peaks.enemies} enemies peak
                      </span>
                    </div>
                    <div class="mt-1 text-sm leading-tight font-black text-white">{latest.verdict}</div>
                    <div class="mt-0.5 font-mono text-[9px] tracking-wider text-zinc-500 uppercase">
                      {latest.characterId} · {latest.durationSeconds.toFixed(0)}s · score {latest.score}/100
                    </div>
                  </div>
                  <div
                    class="flex h-14 w-14 shrink-0 items-center justify-center border-2 font-mono text-3xl font-black {GRADE_STYLES[latest.grade] ?? GRADE_STYLES.B}"
                    title={`Benchmark grade ${latest.grade}`}
                  >
                    {latest.grade}
                  </div>
                </div>

                <div class="mt-3 grid grid-cols-3 gap-1.5 font-mono tabular-nums">
                  <div class="border border-white/8 bg-white/[0.03] px-2 py-1.5">
                    <div class="text-[8px] font-bold tracking-[0.16em] text-zinc-500 uppercase">Avg FPS</div>
                    <div class="text-base font-black text-emerald-300">{latest.metrics.avgFps.toFixed(1)}</div>
                  </div>
                  <div class="border border-white/8 bg-white/[0.03] px-2 py-1.5">
                    <div class="text-[8px] font-bold tracking-[0.16em] text-zinc-500 uppercase">1% low</div>
                    <div class="text-base font-black {latest.metrics.low1Fps >= 40 ? 'text-sky-300' : latest.metrics.low1Fps >= 25 ? 'text-amber-300' : 'text-red-300'}">
                      {latest.metrics.low1Fps.toFixed(1)}
                    </div>
                  </div>
                  <div class="border border-white/8 bg-white/[0.03] px-2 py-1.5">
                    <div class="text-[8px] font-bold tracking-[0.16em] text-zinc-500 uppercase">Worst</div>
                    <div class="text-base font-black text-zinc-200">{latest.metrics.minFps.toFixed(0)}</div>
                  </div>
                  <div class="border border-white/8 bg-white/[0.03] px-2 py-1.5">
                    <div class="text-[8px] font-bold tracking-[0.16em] text-zinc-500 uppercase">Frame avg</div>
                    <div class="text-xs font-bold text-zinc-200">{latest.metrics.avgFrameMs.toFixed(1)} ms</div>
                  </div>
                  <div class="border border-white/8 bg-white/[0.03] px-2 py-1.5">
                    <div class="text-[8px] font-bold tracking-[0.16em] text-zinc-500 uppercase">99th pct</div>
                    <div class="text-xs font-bold text-zinc-200">{latest.metrics.p99Ms.toFixed(1)} ms</div>
                  </div>
                  <div class="border border-white/8 bg-white/[0.03] px-2 py-1.5">
                    <div class="text-[8px] font-bold tracking-[0.16em] text-zinc-500 uppercase">Sim p95</div>
                    <div class="text-xs font-bold text-zinc-200">{latest.metrics.simP95Ms.toFixed(2)} ms</div>
                  </div>
                </div>

                <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[9px] text-zinc-500">
                  <span class="flex items-center gap-1"><Cpu size={10} /> CPU p95 {latest.metrics.cpuP95Ms.toFixed(1)} ms</span>
                  <span class="flex items-center gap-1"><Zap size={10} /> proj {latest.peaks.projectiles} · particles {latest.peaks.particles}</span>
                  <span>{latest.kills} kills</span>
                  <span>{latest.viewport.width}×{latest.viewport.height} @{latest.viewport.dpr.toFixed(1)}×</span>
                  <span>{latest.gpuParticles ? 'GPU particles' : 'CPU particles'}</span>
                </div>

                <div class="mt-3 border border-amber-400/30 bg-amber-500/8 px-3 py-2.5">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center gap-1.5 text-[9px] font-bold tracking-[0.18em] text-amber-300 uppercase">
                        <Sparkles size={11} />
                        Suggested preset: {latest.recommendedPreset === 'auto' ? 'Auto' : QUALITY_PRESET_LABELS[latest.recommendedPreset]}
                      </div>
                      <div class="mt-0.5 text-[10px] leading-snug text-amber-100/80">{latest.recommendationNote}</div>
                    </div>
                    {#if latest.recommendedPreset !== settings.quality}
                      <button
                        type="button"
                        onclick={() => applyRecommendation(latest)}
                        class="vk-chamfer-sm vk-tap shrink-0 cursor-pointer border border-amber-300/70 bg-amber-400/20 px-3 py-2 text-[10px] font-black tracking-[0.14em] text-amber-100 uppercase transition hover:bg-amber-400/30"
                      >
                        Apply preset
                      </button>
                    {:else}
                      <span class="flex shrink-0 items-center gap-1 text-[10px] font-bold tracking-[0.12em] text-emerald-300 uppercase">
                        <Check size={12} /> Active
                      </span>
                    {/if}
                  </div>
                </div>
              </div>
            </div>
          {:else}
            <div class="mt-4 border border-dashed border-white/12 bg-black/20 px-3 py-4 text-center text-[10px] leading-relaxed text-zinc-500">
              No benchmark runs yet. Pick a preset and run the stress test to see how this device handles a maxed late-game swarm.
            </div>
          {/if}

          <!-- History / comparison -->
          {#if history.length > 0}
            <div class="mt-4 border-t border-white/10 pt-3.5">
              <div class="mb-2 flex items-center justify-between gap-2">
                <span class="text-[10px] font-bold tracking-[0.2em] text-zinc-400 uppercase">
                  Saved results ({history.length})
                </span>
                <span class="font-mono text-[9px] text-zinc-600 uppercase">Latest first</span>
              </div>
              <div class="vk-scroll max-h-48 space-y-1.5 overflow-y-auto pr-0.5">
                {#each history as run (run.id)}
                  <div class="flex items-center gap-2 border border-white/8 bg-black/25 px-2.5 py-1.5 font-mono text-[10px] tabular-nums">
                    <span class="flex h-6 w-6 shrink-0 items-center justify-center border text-[11px] font-black {GRADE_STYLES[run.grade] ?? GRADE_STYLES.B}">
                      {run.grade}
                    </span>
                    <span class="w-16 shrink-0 truncate font-sans text-[10px] font-black tracking-[0.08em] text-zinc-200 uppercase">
                      {run.preset === 'auto' ? 'Auto' : QUALITY_PRESET_LABELS[run.preset]}
                    </span>
                    <span class="flex-1 truncate text-zinc-300">
                      <strong class="text-emerald-300">{run.metrics.avgFps.toFixed(1)}</strong> avg ·
                      <strong class="text-sky-300">{run.metrics.low1Fps.toFixed(1)}</strong> 1% low
                    </span>
                    <span class="hidden shrink-0 text-zinc-500 sm:inline">
                      {run.metrics.simP95Ms.toFixed(1)}ms sim
                    </span>
                    <span class="shrink-0 text-[9px] text-zinc-600">{formatResultTime(run.timestamp)}</span>
                  </div>
                {/each}
              </div>
            </div>
          {/if}
        </section>
      </div>
    </div>

    <!-- Footer -->
    <div class="flex items-center justify-between gap-2 border-t border-white/10 bg-[#0a0f18]/90 px-4 py-2.5 text-[10px] font-semibold tracking-[0.2em] text-zinc-500 uppercase sm:px-6">
      <span class="truncate">Changes apply immediately · stored on this device</span>
      <span class="flex shrink-0 items-center gap-2">
        <span class="vk-no-touch border border-white/20 bg-white/5 px-1.5 py-0.5 font-mono text-zinc-300">ESC</span>
        <span class="vk-no-touch">Close</span>
        <button
          type="button"
          onclick={() => hudStore.closeSettings()}
          class="vk-chamfer-sm vk-touch-only cursor-pointer border border-white/20 bg-white/5 px-3 py-1.5 font-black text-zinc-200 uppercase"
        >
          Done
        </button>
      </span>
    </div>
  </div>
</div>
