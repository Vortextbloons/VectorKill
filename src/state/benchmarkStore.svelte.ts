import {
  loadBenchmarkHistory,
  type BenchmarkLiveState,
  type BenchmarkResult,
} from '../engine/Benchmark';

/** Reactive benchmark state for the overlay + settings results panel. */
export const benchmarkState = $state<{
  live: BenchmarkLiveState | null;
  history: BenchmarkResult[];
}>({
  live: null,
  history: loadBenchmarkHistory(),
});

export const benchmarkActions = {
  setLive(live: BenchmarkLiveState | null): void {
    benchmarkState.live = live;
  },
  applyResult(_result: BenchmarkResult, history: BenchmarkResult[]): void {
    benchmarkState.live = null;
    benchmarkState.history = history;
  },
  clearLive(): void {
    benchmarkState.live = null;
  },
};
