import { expect, it, vi } from 'vitest';
import { FIXED_DT, Game } from './Game';
import { buildHudSnapshot } from './HudSnapshotBuilder';
import { resolveRenderHz } from './GameTiming';
import { RenderQuality } from '../render/RenderQuality';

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

it('keeps the hit-stop impact frame immediate but bounds freeze-frame submits on a 120Hz display', () => {
  const { game, dts } = makeGameWithRenderer();
  vi.stubGlobal('requestAnimationFrame', () => 1);
  let index = 0;
  let beforeImpact = 0;
  try {
    game.startGame();
    index = driveTicks(game, 120, 0.5, index);
    // Isolate the scripted hit-stop from random combat impacts for a deterministic cadence count.
    (game.world as unknown as { addHitStop: (duration: number) => void }).addHitStop = () => {};
    (game.world.run as unknown as { addImpactStop: () => void }).addImpactStop = () => {};
    game.world.hitStopTimer = 0;
    index = driveTicks(game, 120, 1 / 120, index);
    beforeImpact = dts.length;
    game.world.run.addHitStop(0.08);
    index = driveTicks(game, 120, 1 / 120, index);
    // Impact frame must submit on the very next RAF tick even if the 60Hz grid was not due.
    expect(dts.length).toBe(beforeImpact + 1);
    index = driveTicks(game, 120, 0.08 - 1 / 120, index);
  } finally {
    vi.unstubAllGlobals();
  }
  const submittedDuringFreeze = dts.length - beforeImpact;
  // 10 high-refresh ticks in the freeze window, but only ~5 submits at the 60Hz cadence (old path forced all 10).
  expect(submittedDuringFreeze).toBeGreaterThanOrEqual(4);
  expect(submittedDuringFreeze).toBeLessThanOrEqual(7);
});

it('keeps immediate phase-transition submits and modal throttling in opt-in 30Hz mode', () => {
  vi.stubGlobal('location', { search: '?renderHz=30' });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  let index = 0;
  try {
    const { game, dts } = makeGameWithRenderer();
    game.startGame();
    index = driveTicks(game, 120, 0.5, index);
    const beforePause = dts.length;
    game.togglePause();
    index = driveTicks(game, 120, 1 / 120, index);
    expect(game.world.phase).toBe('PAUSED');
    expect(dts.length).toBe(beforePause + 1);

    const pausedCount = dts.length;
    index = driveTicks(game, 120, 0.5, index);
    // Paused modal still only ticks its 0.25s heartbeat regardless of 30Hz opt-in.
    expect(dts.length - pausedCount).toBeGreaterThanOrEqual(1);
    expect(dts.length - pausedCount).toBeLessThanOrEqual(3);

    const beforeResume = dts.length;
    game.togglePause();
    index = driveTicks(game, 120, 1 / 120, index);
    expect(game.world.phase).toBe('PLAYING');
    expect(dts.length).toBe(beforeResume + 1);
  } finally {
    vi.unstubAllGlobals();
  }
});

for (const hz of [120, 144]) {
  it(`opts into stable 30Hz render with 60Hz simulation on a ${hz}Hz display`, () => {
    vi.stubGlobal('location', { search: '?renderHz=30' });
    vi.stubGlobal('requestAnimationFrame', () => 1);
    let game: Game;
    let dts: number[];
    try {
      ({ game, dts } = makeGameWithRenderer());
      game.startGame();
      (game.world as unknown as { addHitStop: (duration: number) => void }).addHitStop = () => {};
      (game.world.run as unknown as { addImpactStop: () => void }).addImpactStop = () => {};
      driveTicks(game, hz, 2);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(dts.length).toBeGreaterThanOrEqual(56);
    expect(dts.length).toBeLessThanOrEqual(64);
    const total = dts.reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(1.9);
    expect(total / dts.length).toBeGreaterThan(0.03);
    expect(dts.slice(1).every((dt) => dt > 0.025 && dt < 0.045)).toBe(true);
    // Fixed-step simulation keeps running at 60 steps per simulated second.
    expect(game.world.elapsedSeconds).toBeGreaterThan(1.95);
    expect(game.world.elapsedSeconds).toBeLessThanOrEqual(2.02);
  });
}

it('resolves opt-in 30Hz render from ?renderHz=30 and defaults to 60Hz', () => {
  expect(resolveRenderHz('?renderHz=30')).toBe(30);
  expect(resolveRenderHz('?renderHz=60')).toBe(60);
  expect(resolveRenderHz('?other=1')).toBe(60);
  expect(resolveRenderHz('')).toBe(60);

  vi.stubGlobal('location', { search: '?renderHz=30' });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  try {
    const { game, dts } = makeGameWithRenderer();
    game.startGame();
    driveTicks(game, 120, 1);
    expect(dts.length).toBeGreaterThanOrEqual(26);
    expect(dts.length).toBeLessThanOrEqual(34);
  } finally {
    vi.unstubAllGlobals();
  }
});

// --- RenderQuality: adaptive cadence-relative averages and tail-latency demotion ---

function driveQuality(quality: RenderQuality, frames: number, dt: number): boolean {
  let changed = false;
  for (let i = 0; i < frames; i++) {
    if (quality.sample(dt)) changed = true;
  }
  return changed;
}

it('preserves benchmark RenderQuality tier caps and trail values', () => {
  const quality = new RenderQuality();
  const raw = quality as unknown as { level: number; ceiling: number };
  quality.init(false);
  expect(raw.ceiling).toBe(2);
  expect(quality.current).toEqual({ resolution: 1.15, particles: 450, numbers: 70, trail: 5 });
  raw.level = 0;
  expect(quality.current).toEqual({ resolution: 0.85, particles: 200, numbers: 35, trail: 3 });
  raw.level = 2;
  expect(quality.current).toEqual({ resolution: 2, particles: 900, numbers: 120, trail: 8 });
  quality.init(true);
  expect(raw.ceiling).toBe(1);
  expect(raw.level).toBe(1);
});

it('demotes on slow average frames and promotes only after 8 fast seconds', () => {
  const slow = new RenderQuality();
  slow.init(false);
  expect(driveQuality(slow, 40, 0.025)).toBe(true);
  expect(slow.tier).toBe(0);

  const recovering = new RenderQuality();
  recovering.init(false);
  for (let second = 0; second < 7; second++) {
    expect(driveQuality(recovering, 60, 1 / 60)).toBe(false);
  }
  expect(recovering.tier).toBe(1);
  expect(driveQuality(recovering, 60, 1 / 60)).toBe(true);
  expect(recovering.tier).toBe(2);
});

it('demotes on a latency tail even when the window average is under budget', () => {
  const tail = new RenderQuality();
  tail.init(false);
  let changed = false;
  for (let i = 0; i < 56; i++) changed = tail.sample(0.0155) || changed;
  for (let i = 0; i < 4; i++) changed = tail.sample(0.033) || changed;
  expect(changed).toBe(true);
  expect(tail.tier).toBe(0);

  const severe = new RenderQuality();
  severe.init(false);
  changed = false;
  for (let i = 0; i < 59; i++) changed = severe.sample(0.016) || changed;
  changed = severe.sample(0.06) || changed;
  expect(changed).toBe(true);
  expect(severe.tier).toBe(0);
});

it('does not treat opt-in 30Hz cadence as load or promote on throttled headroom', () => {
  vi.stubGlobal('location', { search: '?renderHz=30' });
  try {
    const stable = new RenderQuality();
    stable.init(false);
    let changed = false;
    for (let second = 0; second < 8; second++) {
      changed = driveQuality(stable, 30, 1 / 30) || changed;
    }
    expect(changed).toBe(false);
    expect(stable.tier).toBe(1);

    const tail = new RenderQuality();
    tail.init(false);
    changed = false;
    for (let i = 0; i < 28; i++) changed = tail.sample(1 / 30) || changed;
    for (let i = 0; i < 2; i++) changed = tail.sample(0.06) || changed;
    expect(changed).toBe(true);
    expect(tail.tier).toBe(0);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('reads the render cadence once at init and keeps instances isolated from later URL changes', () => {
  const location = { search: '?renderHz=30' };
  vi.stubGlobal('location', location);
  try {
    const quality = new RenderQuality();
    quality.init(false);
    location.search = '?renderHz=60';
    let changed = false;
    for (let second = 0; second < 8; second++) {
      changed = driveQuality(quality, 30, 1 / 30) || changed;
    }
    expect(changed).toBe(false);
    expect(quality.tier).toBe(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
