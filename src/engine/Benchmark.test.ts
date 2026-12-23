import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BENCHMARK_STORAGE_KEY,
  computeBenchmarkMetrics,
  gradeBenchmark,
  parseBenchmarkHistory,
  prepareBenchmarkScenario,
  recommendPreset,
  saveBenchmarkResult,
  type BenchmarkResult,
} from './Benchmark';
import { Game } from './Game';
import { settingsStore } from './SettingsStore';
import { getSkillTreeForCharacter } from '../data/skillTrees';

function makeResult(overrides: Partial<BenchmarkResult> = {}): BenchmarkResult {
  return {
    id: 'run-1',
    timestamp: 1000,
    characterId: 'kensei',
    preset: 'balanced',
    presetLabel: 'Balanced',
    requestedPreset: 'balanced',
    qualityTier: 1,
    gpuParticles: true,
    viewport: { width: 1280, height: 720, dpr: 1 },
    durationSeconds: 8,
    metrics: computeBenchmarkMetrics([16.67, 16.67, 33.34], [2, 2, 4], [0.5, 0.5, 1]),
    peaks: {
      enemies: 280,
      projectiles: 120,
      enemyProjectiles: 30,
      particles: 450,
      damageNumbers: 70,
      gems: 100,
    },
    kills: 250,
    damageDealt: 1_000_000,
    score: 90,
    grade: 'A',
    verdict: 'Smooth under heavy swarm',
    recommendedPreset: 'ultra',
    recommendationNote: 'Strong result',
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  settingsStore.reset();
});

describe('benchmark metrics', () => {
  it('computes frame pacing percentiles and 1% low from worst frames', () => {
    const frames = new Array(100).fill(16.67);
    for (let i = 95; i < 100; i++) frames[i] = 50; // tail spike in the worst 5%
    const metrics = computeBenchmarkMetrics(frames, [2, 2, 3], [0.5, 0.75, 1.25]);
    expect(metrics.frames).toBe(100);
    expect(metrics.avgFps).toBeCloseTo(1000 / ((95 * 16.67 + 5 * 50) / 100), 5);
    expect(metrics.low1Fps).toBeCloseTo(20, 5);
    expect(metrics.minFps).toBeCloseTo(20, 5);
    expect(metrics.maxMs).toBe(50);
    expect(metrics.p99Ms).toBe(50);
    expect(metrics.p95Ms).toBe(16.67);
    expect(metrics.simAvgMs).toBeCloseTo(0.833333, 4);
    expect(metrics.simP95Ms).toBe(1.25);
  });

  it('returns zeroed metrics rather than NaN when no frames rendered', () => {
    const metrics = computeBenchmarkMetrics([], [], []);
    expect(metrics.frames).toBe(0);
    expect(metrics.avgFps).toBe(0);
    expect(metrics.low1Fps).toBe(0);
    expect(gradeBenchmark(metrics.avgFps, metrics.low1Fps, metrics.frames).grade).toBe('D');
  });

  it('grades and recommends presets from measured headroom', () => {
    expect(gradeBenchmark(60, 55, 400).grade).toBe('S');
    expect(gradeBenchmark(55, 42, 400).grade).toBe('A');
    expect(gradeBenchmark(46, 30, 400).grade).toBe('B');
    expect(gradeBenchmark(32, 20, 400).grade).toBe('C');
    expect(gradeBenchmark(20, 10, 400).grade).toBe('D');

    expect(recommendPreset('ultra', 35, 18, 400).preset).toBe('balanced');
    expect(recommendPreset('balanced', 35, 18, 400).preset).toBe('low');
    expect(recommendPreset('auto', 50, 30, 400).preset).toBe('auto');
    expect(recommendPreset('balanced', 59, 52, 400).preset).toBe('ultra');
    expect(recommendPreset('auto', 59, 52, 400).preset).toBe('auto');
    expect(recommendPreset('ultra', 59, 52, 400).preset).toBe('ultra');
  });

  it('persists a bounded, sanitized history newest first', () => {
    const map = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => map.set(key, value),
    });
    const first = makeResult({ id: 'first', timestamp: 1000 });
    const history = saveBenchmarkResult(first);
    expect(history).toHaveLength(1);
    const second = saveBenchmarkResult(makeResult({ id: 'second', timestamp: 2000 }));
    expect(second.map((r) => r.id)).toEqual(['second', 'first']);
    expect(parseBenchmarkHistory('garbage')).toEqual([]);
    expect(parseBenchmarkHistory(JSON.stringify([{ id: 'broken' }, first]))).toHaveLength(1);
    expect(map.get(BENCHMARK_STORAGE_KEY)).toBeTruthy();
  });
});

describe('benchmark scenario', () => {
  it('starts a maxed late-game stress run without triggering a modal or wiping settings', () => {
    const game = new Game();
    game.startBenchmark('low');
    expect(game.world.phase).toBe('BENCHMARK');
    expect(game.world.returnPhase).toBe('SETTINGS');
    expect(game.world.activeEnemyCount).toBeGreaterThanOrEqual(280);
    const tree = getSkillTreeForCharacter(game.world.character.id);
    for (const branch of tree.branches) {
      for (const node of branch.nodes) {
        expect(game.world.player.skillRanks[node.id]).toBe(node.maxRank);
      }
    }
    expect(game.world.activeItems.length).toBeGreaterThan(5);
    expect(game.world.activeMutations.length).toBeGreaterThan(3);
    expect(game.world.player.pendingLevelUps).toBe(0);
    expect(game.world.player.xpToNext).toBeGreaterThan(1e12);

    game.cancelBenchmark();
    expect(game.world.phase).toBe('SETTINGS');
    game.closeSettings();
    expect(game.world.phase).toBe('TITLE');
    expect(game.world.activeEnemyCount).toBe(0);
    game.destroy();
  });

  it('prepareBenchmarkScenario is deterministic in shape across characters', () => {
    const game = new Game();
    game.previewCharacter('yumi');
    game.world.reset('yumi');
    prepareBenchmarkScenario(game);
    expect(game.world.player.level).toBe(25);
    expect(game.world.activeEnemyCount).toBe(280);
    expect(game.world.player.skillRanks['y_wpn_1']).toBeGreaterThan(0);
    game.destroy();
  });

  it('completes a driven run, saves the result, and returns to settings over the title', () => {
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    let result: BenchmarkResult | null = null;
    let liveUpdates = 0;
    const game = new Game({
      onBenchmarkLive: (live) => {
        if (live) liveUpdates++;
      },
      onBenchmarkResult: (r) => {
        result = r;
      },
    });
    const loop = game as unknown as { running: boolean; lastTimestamp: number; rafTick(now: number): void };
    try {
      game.startBenchmark('low');
      loop.running = true;
      loop.lastTimestamp = 0;
      // 200ms ticks: 9.5s benchmark window in 48 ticks (bounded sim steps per tick).
      for (let i = 1; i <= 50; i++) loop.rafTick(i * 200);
      game.closeSettings();
    } finally {
      game.destroy();
      vi.unstubAllGlobals();
    }
    expect(result).not.toBeNull();
    expect(result!.preset).toBe('low');
    expect(result!.metrics.frames).toBeGreaterThan(10);
    expect(Number.isFinite(result!.metrics.avgFps)).toBe(true);
    expect(result!.metrics.avgFps).toBeLessThanOrEqual(60);
    expect(result!.peaks.enemies).toBeGreaterThan(100);
    expect(['S', 'A', 'B', 'C', 'D']).toContain(result!.grade);
    expect(liveUpdates).toBeGreaterThan(0);
    expect(game.world.phase).toBe('TITLE');
  });
});
