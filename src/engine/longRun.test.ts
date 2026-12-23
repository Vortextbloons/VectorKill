import { describe, expect, it } from 'vitest';
import { getBenchmarkScenario, percentile, runBenchmarkScenario } from './benchmarkScenarios';

const SIM_SECONDS = 30 * 60;
const TICKS = SIM_SECONDS * 60;

const proc = (
  globalThis as unknown as {
    process?: { memoryUsage(): { heapUsed: number; rss: number } };
  }
).process;

function memory(): { heapUsed: number; rss: number } {
  return proc?.memoryUsage() ?? { heapUsed: 0, rss: 0 };
}

describe('Long simulation benchmark (30 simulated minutes)', () => {
  it('runs 30 simulated minutes with bounded pools and memory', () => {
    const cfg = getBenchmarkScenario('endurance-long-run');
    const startMem = memory();
    let peakHeap = startMem.heapUsed;
    let peakRss = startMem.rss;
    const heapSamples: number[] = [];
    const wall0 = performance.now();
    const result = runBenchmarkScenario(cfg, TICKS, (tick) => {
      if (tick % 6000 !== 0) return;
      const m = memory();
      heapSamples.push(m.heapUsed);
      if (m.heapUsed > peakHeap) peakHeap = m.heapUsed;
      if (m.rss > peakRss) peakRss = m.rss;
    });
    const wallMs = performance.now() - wall0;
    const endMem = memory();
    if (endMem.heapUsed > peakHeap) peakHeap = endMem.heapUsed;
    if (endMem.rss > peakRss) peakRss = endMem.rss;

    expect(result.finite).toBe(true);
    expect(result.ticks).toBe(TICKS);
    expect(result.elapsedSeconds).toBeGreaterThanOrEqual(SIM_SECONDS - 1);
    expect(result.simSamplesMs).toHaveLength(TICKS);
    expect(result.peaks.enemies).toBeLessThanOrEqual(400);
    expect(result.peaks.projectiles).toBeLessThanOrEqual(520);
    expect(result.peaks.particles).toBeLessThanOrEqual(900);
    expect(result.peaks.decals).toBeLessThanOrEqual(96);

    const avg = result.simSamplesMs.reduce((s, v) => s + v, 0) / Math.max(1, result.simSamplesMs.length);
    const p95 = percentile(result.simSamplesMs, 0.95);
    const p99 = percentile(result.simSamplesMs, 0.99);
    const max = percentile(result.simSamplesMs, 1);
    const mb = (n: number): number => Math.round((n / 1024 / 1024) * 10) / 10;
    const earlyHeap = heapSamples.slice(0, Math.max(1, Math.floor(heapSamples.length / 3)));
    const lateHeap = heapSamples.slice(-Math.max(1, Math.floor(heapSamples.length / 3)));
    const avgOf = (values: number[]): number => values.reduce((s, v) => s + v, 0) / Math.max(1, values.length);
    const summary = {
      scene: cfg.id,
      simulatedSeconds: result.elapsedSeconds,
      ticks: TICKS,
      wallMs: Math.round(wallMs),
      simStepMs: {
        avg: Number(avg.toFixed(3)),
        p95: Number(p95.toFixed(3)),
        p99: Number(p99.toFixed(3)),
        max: Number(max.toFixed(3)),
      },
      kills: result.kills,
      damageDealt: Math.round(result.damageDealt),
      peaks: result.peaks,
      memoryMb: {
        heapStart: mb(startMem.heapUsed),
        heapEnd: mb(endMem.heapUsed),
        heapPeak: mb(peakHeap),
        heapEarlyAvg: mb(avgOf(earlyHeap)),
        heapLateAvg: mb(avgOf(lateHeap)),
        rssStart: mb(startMem.rss),
        rssEnd: mb(endMem.rss),
        rssPeak: mb(peakRss),
      },
    };
    console.log('[longSimulation] ' + JSON.stringify(summary));

    // Pools are fixed-size; heap should stay bounded rather than scale with elapsed time.
    expect(peakHeap - startMem.heapUsed).toBeLessThan(160 * 1024 * 1024);
    expect(peakRss).toBeLessThan(600 * 1024 * 1024);
    // Long-run allocations are bounded by fixed pools; fail if late-run heap
    // grows far beyond the early-run baseline (allows normal GC oscillation).
    if (earlyHeap.length > 0 && lateHeap.length > 0) {
      expect(avgOf(lateHeap)).toBeLessThan(Math.max(avgOf(earlyHeap) * 3, avgOf(earlyHeap) + 64 * 1024 * 1024));
    }
  }, 600_000);
});
