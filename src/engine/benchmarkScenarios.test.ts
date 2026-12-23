import { describe, expect, it } from 'vitest';
import { BENCHMARK_SCENARIOS, getBenchmarkScenario, runBenchmarkScenario } from './benchmarkScenarios';

describe('Seeded benchmark scenarios (correctness, no timing assertions)', () => {
  it('covers every playable character', () => {
    const chars = new Set(BENCHMARK_SCENARIOS.map((s) => s.character));
    expect(chars).toEqual(new Set(['kensei', 'yumi', 'raigo', 'kyoka']));
  });

  it('matches the browser benchmark catalog for every shared scene definition', async () => {
    // @ts-ignore Node ESM test module without declarations.
    const catalog = await import('../../scripts/bench/pageProgram.mjs');
    const scenes = catalog.SCENES as Record<string, Record<string, unknown>>;
    const shared = BENCHMARK_SCENARIOS.filter((cfg) => cfg.id in scenes);
    expect(shared.map((s) => s.id).sort()).toEqual([
      'chain-storm',
      'dense-late',
      'endurance-long-run',
      'kyoka-lenses',
      'particle-decal-heavy',
      'projectile-heavy',
      'raigo-launch',
    ]);
    for (const cfg of shared) {
      const browser = scenes[cfg.id]!;
      expect(cfg.character, cfg.id).toBe(browser.character);
      expect(cfg.seed, cfg.id).toBe(browser.seed);
      expect(cfg.enemies, cfg.id).toBe(browser.enemies);
      expect(cfg.projectiles ?? 0, cfg.id).toBe(browser.projectiles);
      expect(cfg.particles ?? 0, cfg.id).toBe(browser.particles);
      expect(cfg.decals ?? 0, cfg.id).toBe(browser.decals);
      expect(cfg.numbers ?? 0, cfg.id).toBe(browser.numbers);
      expect(cfg.abilityEveryTicks ?? 0, cfg.id).toBe(browser.abilityEverySteps);
      const build = browser.build as { mutations: string[]; items: string[] } | null;
      expect(cfg.mutations, cfg.id).toEqual(build ? build.mutations : []);
      expect(cfg.items, cfg.id).toEqual(build ? build.items : []);
    }
  });

  it('runs every scenario cleanly and keeps heavy workload peaks alive', () => {
    for (const cfg of BENCHMARK_SCENARIOS) {
      const ticks = cfg.id === 'endurance-long-run' ? 420 : Math.min(cfg.ticks, 150);
      const result = runBenchmarkScenario(cfg, ticks);
      expect(result.finite, cfg.id).toBe(true);
      expect(Number.isFinite(result.damageDealt), cfg.id).toBe(true);
      expect(result.kills, cfg.id).toBeGreaterThan(0);

      if (cfg.id === 'dense-late') expect(result.peaks.enemies).toBeGreaterThanOrEqual(200);
      if (cfg.id === 'projectile-heavy') expect(result.peaks.projectiles).toBeGreaterThanOrEqual(120);
      if (cfg.id === 'particle-decal-heavy') {
        expect(result.peaks.particles).toBeGreaterThanOrEqual(150);
        expect(result.peaks.decals).toBeGreaterThanOrEqual(20);
      }
      if (cfg.id === 'chain-storm') expect(result.kills).toBeGreaterThan(10);
      if (cfg.id === 'endurance-long-run') expect(result.elapsedSeconds).toBeGreaterThan(5);
    }
  });

  it('is reproducible for the same seed and cannot leak allocator state between runs', () => {
    const cfg = getBenchmarkScenario('dense-late');
    const a = runBenchmarkScenario(cfg, 90);
    const b = runBenchmarkScenario(cfg, 90);
    expect(b.digest).toBe(a.digest);
    expect(b.kills).toBe(a.kills);
    expect(b.damageDealt).toBeCloseTo(a.damageDealt, 5);
    expect(b.peaks).toEqual(a.peaks);

    const otherSeed = runBenchmarkScenario({ ...cfg, seed: cfg.seed + 1 }, 90);
    expect(otherSeed.digest).not.toBe(a.digest);
  });
});
