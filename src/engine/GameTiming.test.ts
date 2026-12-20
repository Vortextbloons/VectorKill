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

// --- Render cadence: one schedule on Game's RAF, ~60Hz submission at any display rate ---

function makeGameWithRenderer() {
  const game = new Game();
  const dts: number[] = [];
  game.attachRenderer({
    render: (_world, dt) => {
      dts.push(dt);
    },
    resetCamera: () => {},
    destroy: () => {},
  });
  return { game, dts };
}

function driveTicks(game: Game, hz: number, seconds: number, startIndex = 0): number {
  const loop = game as unknown as { running: boolean; lastTimestamp: number; rafTick(now: number): void };
  loop.running = true;
  // Rebase the fake clock (phase transitions reset lastTimestamp to real performance.now()).
  loop.lastTimestamp = startIndex * (1000 / hz);
  const ticks = Math.round(hz * seconds);
  for (let i = 1; i <= ticks; i++) {
    loop.rafTick((startIndex + i) * (1000 / hz));
  }
  return startIndex + ticks;
}

for (const hz of [60, 90, 120, 144]) {
  it(`submits at a steady ~60Hz with real elapsed dt on a ${hz}Hz display`, () => {
    const { game, dts } = makeGameWithRenderer();
    game.startGame();
    vi.stubGlobal('requestAnimationFrame', () => 1);
    try {
      driveTicks(game, hz, 2);
    } finally {
      vi.unstubAllGlobals();
    }
    // Carried cadence grid: ~120 submits in 2s at every refresh rate (never the old 40/48Hz collapse).
    expect(dts.length).toBeGreaterThanOrEqual(116);
    expect(dts.length).toBeLessThanOrEqual(124);
    const total = dts.reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(1.9);
    expect(total / dts.length).toBeLessThan(0.018);
    expect(dts.every((dt) => dt > 0 && dt < 0.05)).toBe(true);
    // Game speed is unchanged: fixed-step simulation consumed the same 2 seconds.
    expect(game.world.elapsedSeconds).toBeGreaterThan(1.9);
    expect(game.world.elapsedSeconds).toBeLessThanOrEqual(2.01);
  });
}

it('keeps the title showcase submitting at ~60Hz on a 120Hz display', () => {
  const { game, dts } = makeGameWithRenderer();
  vi.stubGlobal('requestAnimationFrame', () => 1);
  try {
    driveTicks(game, 120, 1);
  } finally {
    vi.unstubAllGlobals();
  }
  expect(dts.length).toBeGreaterThanOrEqual(56);
  expect(dts.length).toBeLessThanOrEqual(64);
  expect(dts.reduce((a, b) => a + b, 0)).toBeGreaterThan(0.95);
});

it('throttles a paused game even while a hit-stop timer is still pending', () => {
  const { game, dts } = makeGameWithRenderer();
  game.startGame();
  game.world.player.skillPoints = 0;
  game.world.addHitStop(5);
  game.togglePause();
  expect(game.world.phase).toBe('PAUSED');
  vi.stubGlobal('requestAnimationFrame', () => 1);
  let ticks: number;
  try {
    ticks = driveTicks(game, 120, 1);
  } finally {
    vi.unstubAllGlobals();
  }
  // Entry frame + 0.25s heartbeat only — the pending hit-stop must not pin the modal at 120Hz.
  expect(game.world.hitStopTimer).toBeGreaterThan(0);
  expect(dts.length).toBeGreaterThanOrEqual(3);
  expect(dts.length).toBeLessThanOrEqual(8);

  // Resuming restores the dynamic cadence immediately (hit-stop cleared so it cannot force live submits).
  dts.length = 0;
  game.world.hitStopTimer = 0;
  game.togglePause();
  expect(game.world.phase).toBe('PLAYING');
  vi.stubGlobal('requestAnimationFrame', () => 1);
  try {
    driveTicks(game, 120, 0.5, ticks);
  } finally {
    vi.unstubAllGlobals();
  }
  expect(dts.length).toBeGreaterThanOrEqual(26);
  expect(dts.length).toBeLessThanOrEqual(34);
  // The modal heartbeat gap must not leak into the first PLAYING submit (quality-sample hygiene).
  expect(dts[0]).toBeLessThanOrEqual(0.02);
  expect(dts.every((dt) => dt <= 0.05)).toBe(true);
});
