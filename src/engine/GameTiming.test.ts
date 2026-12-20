import { expect, it, vi } from 'vitest';
import { FIXED_DT, Game } from './Game';
import { buildHudSnapshot } from './HudSnapshotBuilder';

it('keeps the unfrozen part of slow frames and bounds catch-up after a stall', () => {
  const game = new Game();
  game.startGame();
  const loop = game as unknown as { running: boolean; lastTimestamp: number; rafTick(now: number): void };
  loop.running = true;
  loop.lastTimestamp = 0;
  vi.stubGlobal('requestAnimationFrame', () => 1);
  try {
    game.world.addHitStop(0.008);
    loop.rafTick(1000 / 15);
    expect(game.world.elapsedSeconds).toBeCloseTo(3 * FIXED_DT);
    loop.rafTick(1000 / 15 + 9);
    expect(game.world.elapsedSeconds).toBeCloseTo(4 * FIXED_DT);
    loop.rafTick(2000);
    expect(game.world.elapsedSeconds).toBeCloseTo(8 * FIXED_DT);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('updates progression snapshots after stacking rewards and restarting', () => {
  const game = new Game();
  game.startGame();
  const snapshot = () => buildHudSnapshot(game.world, game.waves, false, [], 0);
  game.world.addItem('chain_spark');
  const first = snapshot();
  game.world.addItem('chain_spark');
  game.world.addMutation('pinball_edge');
  expect(snapshot().activeItems[0]?.stacks).toBe(2);
  expect(first.activeItems[0]?.stacks).toBe(1);
  expect(snapshot().activeMutations).toHaveLength(1);
  game.restart();
  expect(snapshot().activeItems).toHaveLength(0);
  expect(snapshot().activeMutations).toHaveLength(0);
});
