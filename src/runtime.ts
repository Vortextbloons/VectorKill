// Lazy-runtime bootstrap: heavy Game + Renderer modules load only when the player
// first interacts (or the benchmark harness explicitly boots the runtime).
import type { HudSnapshot } from './data/types';

export interface RuntimeCallbacks {
  onSnapshot: (snapshot: HudSnapshot) => void;
}

export interface GameRuntime {
  game: import('./engine/Game').Game;
  renderer: import('./render/Renderer').Renderer;
  destroy(): void;
}

export async function createRuntime(canvas: HTMLCanvasElement, callbacks: RuntimeCallbacks): Promise<GameRuntime> {
  const [{ Game }, { Renderer }, { benchmarkActions }] = await Promise.all([
    import('./engine/Game'),
    import('./render/Renderer'),
    import('./state/benchmarkStore.svelte'),
  ]);
  const game = new Game({
    onSnapshot: callbacks.onSnapshot,
    onBenchmarkLive: (live) => benchmarkActions.setLive(live),
    onBenchmarkResult: (result, history) => benchmarkActions.applyResult(result, history),
  });
  const renderer = new Renderer();
  try {
    await renderer.init(canvas, game.world);
  } catch (error) {
    renderer.destroy();
    game.destroy();
    throw error;
  }
  return {
    game,
    renderer,
    destroy(): void {
      game.destroy();
    },
  };
}
