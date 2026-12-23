import { describe, expect, it } from 'vitest';
import { BENCHMARK_SCENARIOS, percentile, runBenchmarkScenario } from './benchmarkScenarios';

/**
 * Hardware-sensitive timing profile (excluded from `pnpm test`, run via
 * `pnpm test:perf`). Correctness/reproducibility assertions live in
 * benchmarkScenarios.test.ts; this file only measures timing under seeded load.
 */
describe('Late-game seeded performance profile', () => {
  it('stays inside the simulation step budget across character/workload scenarios', () => {
    const rows: string[] = [];
    let worstP95 = 0;
    for (const cfg of BENCHMARK_SCENARIOS) {
      // Hardware-sensitive profiling uses a shorter endurance window than the
      // full 60s scene config so shared CI runners do not spend minutes here.
      const ticks = cfg.id === 'endurance-long-run' ? 900 : cfg.ticks;
      const result = runBenchmarkScenario(cfg, ticks);
      const avg = result.simSamplesMs.reduce((s, v) => s + v, 0) / Math.max(1, result.simSamplesMs.length);
      const p95 = percentile(result.simSamplesMs, 0.95);
      const max = percentile(result.simSamplesMs, 1);
      worstP95 = Math.max(worstP95, p95);
      rows.push(
        `${cfg.id.padEnd(24)} ticks=${String(ticks).padStart(4)} avg=${avg.toFixed(3)}ms p95=${p95.toFixed(3)}ms max=${max.toFixed(3)}ms ` +
          `enemies=${result.peaks.enemies} proj=${result.peaks.projectiles} particles=${result.peaks.particles} kills=${result.kills}`,
      );
      // Per-scenario budget: simulation steps should stay inside a 60Hz frame even with render headroom.
      expect(p95, cfg.id).toBeLessThan(12);
    }
    console.log(`\n[stressProfile]\n${rows.join('\n')}\nworst p95=${worstP95.toFixed(3)}ms`);
  });
});
