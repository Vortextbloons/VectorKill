import { describe, expect, it } from 'vitest';
import { MAX_BLEED_STACKS, type Enemy } from '../data/types';
import { SpatialHash } from './SpatialHash';

function makeEnemy(id: number, x: number, y: number, radius = 15, state: Enemy['state'] = 'alive'): Enemy {
  return {
    id,
    active: true,
    archetypeId: 'swarmer',
    x,
    y,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    hp: 20,
    maxHp: 20,
    radius,
    speed: 150,
    damage: 8,
    xpValue: 2,
    displacementResist: 0,
    isElite: false,
    eliteModifier: 'none',
    eliteModifier2: 'none',
    hitFlashTimer: 0,
    state,
    deathTimer: 0,
    deathMaxTime: 0.65,
    deathKind: 'launch',
    deathSplitAngle: 0,
    hitRecoilTimer: 0,
    hitRecoilDirX: 0,
    hitRecoilDirY: 0,
    squash: 0,
    spawnPopTimer: 0,
    bounced: false,
    spinAngle: 0,
    spinSpeed: 0,
    facingX: 1,
    facingY: 0,
    stridePhase: 0,
    launchAoeDamage: 0,
    launchAoeRadius: 0,
    lastLaunchVz: 0,
    lastProcCoeff: 1,
    lastCritTier: 0,
    seismicChainDepth: 0,
    catalystCooldown: 0,
    chimeraProcCooldown: 0,
    bleedTimer: 0,
    bleedTickTimer: 0,
    bleedBaseDps: 0,
    bleedStackBonus: 0,
    bleedStacks: 0,
    bleedDurations: new Float32Array(MAX_BLEED_STACKS),
    burnTimer: 0,
    burnTickTimer: 0,
    burnDps: 0,
    burnStacks: 0,
    burnSpreadCooldown: 0,
    burnRefreshCooldown: 0,
    markedTimer: 0,
    markedJumps: 0,
    hangTimeTimer: 0,
    hangTimeDuration: 0,
    hangTimeArmed: false,
    hangTimeSlamming: false,
    ink: 0,
    airHits: 0,
    launched: false,
    webCd: 0,
    wireCd: 0,
    slowTimer: 0,
    slowStrength: 0,
    weakenTimer: 0,
    weakenStacks: 0,
    weakenPower: 0,
    vitalityTimer: 0,
    floatTime: 0,
    impulseTime: 0,
    stunTimer: 0,
    bountyTimer: 0,
    pinStacks: 0,
    pinTimer: 0,
    pinDamage: 0,
    aiTimer: 0,
    shotsLeft: 0,
    rallyTimer: 0,
    aiPhase: 'chase',
    attackIndex: 0,
    bossPhase: 0,
    modifierTimer: 0,
    modifierTimer2: 0,
    affixCounter: 0,
    enraged: false,
    summonedBy: 0,
    guardAngle: 0,
    aimX: 1,
    aimY: 0,
    spawnDelay: 0,
    lastHitByPlayer: false,
    wallSlamCooldown: 0,
    alpha: 1,
  };
}

describe('SpatialHash', () => {
  it('finds enemies inside radius across cell boundaries and excludes distant ones', () => {
    const hash = new SpatialHash();
    const enemies = [
      makeEnemy(1, 90, 90), // right beside 96u cell edge
      makeEnemy(2, 108, 102), // adjacent cell, within radius
      makeEnemy(3, 500, 500), // far away
      makeEnemy(4, 96, 96, 15, 'dying'), // excluded because dying
    ];

    hash.rebuild(enemies, enemies.length);

    const out: Enemy[] = new Array(16);
    const count = hash.queryRadius(96, 96, 40, out);
    const ids = out
      .slice(0, count)
      .map((e) => e.id)
      .sort((a, b) => a - b);

    expect(ids).toEqual([1, 2]);
  });

  it('includes large-radius enemies whose center sits in an adjacent cell', () => {
    const hash = new SpatialHash();
    const brute = makeEnemy(10, 145, 0, 35); // edge touches x = 110
    hash.rebuild([brute], 1);

    const out: Enemy[] = new Array(8);
    const count = hash.queryRadius(90, 0, 25, out); // distance is 55 <= 25 + 35
    expect(count).toBe(1);
    expect(out[0]?.id).toBe(10);
  });

  it('bounds separation to six actual overlaps without truncating combat queries', () => {
    const hash = new SpatialHash();
    const self = makeEnemy(1, 10, 10);
    const enemies = [self, makeEnemy(2, 10, 10), makeEnemy(3, 41, 10)];
    for (let i = 0; i < 9; i++) enemies.push(makeEnemy(4 + i, 12 + i, 10));
    hash.rebuild(enemies, enemies.length);
    const out: Enemy[] = [];
    expect(hash.queryRadius(10, 10, 16.5, out, self)).toBe(6);
    expect(out.map((e) => e.id)).toEqual([4, 5, 6, 7, 8, 9]);
    expect(hash.queryRadius(10, 10, 16.5, out)).toBe(enemies.length);
  });

  it('returns nearest living enemy within maxRange and null beyond', () => {
    const hash = new SpatialHash();
    const enemies = [makeEnemy(1, 200, 0), makeEnemy(2, 85, 0), makeEnemy(3, -120, 0)];
    hash.rebuild(enemies, enemies.length);

    expect(hash.queryNearest(0, 0, 150)?.id).toBe(2);
    expect(hash.queryNearest(0, 0, 50)).toBeNull();
  });

  it('handles expanded outer arena boundary coordinates cleanly and clears between rebuilds', () => {
    const hash = new SpatialHash();
    const enemies = [makeEnemy(1, -2760, -2760), makeEnemy(2, 2760, 2760)];
    hash.rebuild(enemies, enemies.length);

    const out: Enemy[] = new Array(8);
    expect(hash.queryRadius(-2760, -2760, 20, out)).toBe(1);
    expect(out[0]?.id).toBe(1);
    expect(hash.queryRadius(2760, 2760, 20, out)).toBe(1);
    expect(out[0]?.id).toBe(2);

    // Clearing removes old entries
    hash.rebuild([], 0);
    expect(hash.queryRadius(-2760, -2760, 200, out)).toBe(0);
  });

  it('queryNearest tie-breaks to the last enemy in row-major cell order (baseline <= semantics)', () => {
    const hash = new SpatialHash();
    // Equal distances, inserted right-cell first: traversal visits the left
    // cell (smaller cx, same row) first, so the right enemy wins the tie.
    const enemies = [makeEnemy(1, 50, 0), makeEnemy(2, -50, 0)];
    hash.rebuild(enemies, enemies.length);
    expect(hash.queryNearest(0, 0, 150)?.id).toBe(1);

    // Same-cell tie (both inside cell [0,96)x[0,96), equidistant from its
    // center): later insertion within the bucket wins.
    const hash2 = new SpatialHash();
    hash2.rebuild([makeEnemy(5, 48, 88), makeEnemy(6, 88, 48)], 2);
    expect(hash2.queryNearest(48, 48, 150)?.id).toBe(6);
  });

  it('queryNearest stays exact after out-of-order public inserts post-rebuild and post-clear', () => {
    // All three enemies are exactly 50u from the origin; baseline traversal
    // order is (0,-50) [cy31] -> (-50,0) [cy32,cx31] -> (50,0) [cy32,cx32],
    // so the last of them, id 1, must win every tie below.
    const hash = new SpatialHash();
    hash.rebuild([makeEnemy(1, 50, 0)], 1);
    expect(hash.queryNearest(0, 0, 150)?.id).toBe(1);
    // Out-of-order appends after rebuild (and after that first query):
    // occupied order becomes [2080, 2079, 2016] until the lazy sort runs.
    hash.insert(makeEnemy(2, -50, 0));
    hash.insert(makeEnemy(3, 0, -50));
    expect(hash.queryNearest(0, 0, 150)?.id).toBe(1);

    // Same problem from a cleared hash, inserts in descending cell order.
    const hash2 = new SpatialHash();
    hash2.rebuild([makeEnemy(9, 2000, 2000)], 1);
    hash2.clear();
    hash2.insert(makeEnemy(1, 50, 0));
    hash2.insert(makeEnemy(2, -50, 0));
    hash2.insert(makeEnemy(3, 0, -50));
    expect(hash2.queryNearest(0, 0, 150)?.id).toBe(1);

    // Ascending appends need no sort but must give the identical answer.
    const hash3 = new SpatialHash();
    hash3.insert(makeEnemy(3, 0, -50));
    hash3.insert(makeEnemy(2, -50, 0));
    hash3.insert(makeEnemy(1, 50, 0));
    expect(hash3.queryNearest(0, 0, 150)?.id).toBe(1);
    // A later out-of-order insert into a fresh cell (appended after the list
    // was already sorted by the query above) re-dirties it: id 4 at (-30,-30)
    // is nearer (42u) in a brand-new cell and must be found.
    hash3.insert(makeEnemy(4, -30, -30));
    expect(hash3.queryNearest(0, 0, 150)?.id).toBe(4);
  });

  it('queryNearest is inclusive of maxRange and null just beyond it', () => {
    const hash = new SpatialHash();
    hash.rebuild([makeEnemy(1, 100, 0)], 1);
    expect(hash.queryNearest(0, 0, 100)?.id).toBe(1);
    expect(hash.queryNearest(0, 0, 99)).toBeNull();
  });

  it('queryNearest reads live positions for post-rebuild moves (no geometric early exit)', () => {
    // Enemy inserted far away moves next to the query after rebuild. A
    // ring-expansion search that stops at the snapshot-nearest enemy (id 1
    // at 50u) would miss id 2, whose live distance is 10u.
    const near = makeEnemy(1, 50, 0);
    const far = makeEnemy(2, 600, 0);
    const hash = new SpatialHash();
    hash.rebuild([near, far], 2);
    far.x = 10;
    expect(hash.queryNearest(0, 0, 700)?.id).toBe(2);

    // Baseline quirk preserved: an enemy whose *bucket* lies outside the
    // scan rectangle is invisible even if it moved into range afterwards.
    const moved = makeEnemy(4, 1000, 0);
    const hash3 = new SpatialHash();
    hash3.rebuild([makeEnemy(5, 50, 0), moved], 2);
    moved.x = 10;
    expect(hash3.queryNearest(0, 0, 700)?.id).toBe(5);

    // And an enemy that moved far away from its near bucket no longer wins.
    const fleeing = makeEnemy(6, 50, 0);
    const staying = makeEnemy(7, 200, 0);
    const hash4 = new SpatialHash();
    hash4.rebuild([fleeing, staying], 2);
    fleeing.x = 5000;
    expect(hash4.queryNearest(0, 0, 300)?.id).toBe(7);
    expect(hash4.queryNearest(0, 0, 60)).toBeNull();
  });

  it('queryNearest keeps clamped out-of-grid enemies in edge cells exactly like the rectangle scan', () => {
    const hash = new SpatialHash();
    const outside = makeEnemy(1, 4000, 0); // clamped into the +x edge cell at insert
    hash.rebuild([outside], 1);
    // Edge cell is inside this scan rectangle and live distance 1100 <= 1200.
    expect(hash.queryNearest(2900, 0, 1200)?.id).toBe(1);
    // From the origin the edge cell is outside the rectangle: invisible.
    expect(hash.queryNearest(0, 0, 100)).toBeNull();
  });

  it('queryNearest matches the baseline rectangle-scan algorithm on randomized stale snapshots', () => {
    // Deterministic RNG so the case is reproducible.
    let state = 0x9e3779b9;
    const rnd = () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 0x100000000;
    };

    const enemies: Enemy[] = [];
    // Engineered exact ties around the origin (dx*dx+dy*dy is an exact integer).
    const tiePoints: Array<[number, number]> = [
      [200, 0],
      [-200, 0],
      [0, 200],
      [0, -200],
      [120, 160],
      [-120, 160],
      [120, -160],
      [-120, -160],
      [160, 120],
      [-160, -120],
      [160, -120],
      [-160, 120],
    ];
    tiePoints.forEach(([x, y], i) => enemies.push(makeEnemy(1000 + i, x, y)));
    for (let i = 0; i < 120; i++) {
      enemies.push(makeEnemy(i + 1, -3200 + rnd() * 6400, -3200 + rnd() * 6400, 10 + rnd() * 30));
    }

    // Snapshot buckets exactly as rebuild() saw them, in insertion order.
    const CELL = 96,
      MIN = -3072,
      COLS = 64,
      PAD = 48;
    const snapshotCell = (e: Enemy) => {
      let cx = Math.floor((e.x - MIN) / CELL),
        cy = Math.floor((e.y - MIN) / CELL);
      cx = cx < 0 ? 0 : cx >= COLS ? COLS - 1 : cx;
      cy = cy < 0 ? 0 : cy >= COLS ? COLS - 1 : cy;
      return cy * COLS + cx;
    };
    const buckets: Enemy[][] = Array.from({ length: COLS * COLS }, () => []);
    for (const e of enemies) buckets[snapshotCell(e)]!.push(e);

    // Baseline reference: the pre-optimization rectangle scan, verbatim logic.
    const baselineNearest = (x: number, y: number, maxRange: number): Enemy | null => {
      const scanR = maxRange + PAD;
      const minCx = Math.max(0, Math.floor((x - scanR - MIN) / CELL));
      const maxCx = Math.min(COLS - 1, Math.floor((x + scanR - MIN) / CELL));
      const minCy = Math.max(0, Math.floor((y - scanR - MIN) / CELL));
      const maxCy = Math.min(COLS - 1, Math.floor((y + scanR - MIN) / CELL));
      let best: Enemy | null = null;
      let bestDistSq = maxRange * maxRange;
      for (let cy = minCy; cy <= maxCy; cy++) {
        for (let cx = minCx; cx <= maxCx; cx++) {
          for (const e of buckets[cy * COLS + cx]!) {
            const dx = e.x - x;
            const dy = e.y - y;
            const dSq = dx * dx + dy * dy;
            if (dSq <= bestDistSq) {
              bestDistSq = dSq;
              best = e;
            }
          }
        }
      }
      return best;
    };

    const hash = new SpatialHash();
    hash.rebuild(enemies, enemies.length);

    // Stale the snapshot: move a random subset after rebuild (live reads).
    for (const e of enemies) {
      if (rnd() < 0.4) {
        e.x = -3200 + rnd() * 6400;
        e.y = -3200 + rnd() * 6400;
      }
    }

    const ranges = [0, 32, 100, 200, 420, 720, 2000, 5000];
    for (let q = 0; q < 400; q++) {
      const x = -3000 + rnd() * 6000;
      const y = -3000 + rnd() * 6000;
      const range = ranges[q % ranges.length]!;
      expect(hash.queryNearest(x, y, range)?.id ?? null).toBe(baselineNearest(x, y, range)?.id ?? null);
    }
    // Include the engineered tie queries (post-move live positions still
    // flow through both implementations identically).
    expect(hash.queryNearest(0, 0, 200)?.id ?? null).toBe(baselineNearest(0, 0, 200)?.id ?? null);
    expect(hash.queryNearest(0, 0, 720)?.id ?? null).toBe(baselineNearest(0, 0, 720)?.id ?? null);
  });

  it('queryRadius matches the baseline rectangle scan for live and separating queries', () => {
    let state = 0x1234567;
    const rnd = () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 0x100000000;
    };
    const enemies: Enemy[] = [];
    for (let i = 0; i < 160; i++) {
      enemies.push(makeEnemy(i + 1, -3300 + rnd() * 6600, -3300 + rnd() * 6600, 10 + rnd() * 38));
    }
    // Engineered overlaps and exclusions for the separating filter.
    const self = enemies[0]!;
    self.x = 0;
    self.y = 0;
    const dying = enemies[1]!;
    dying.x = 5;
    dying.y = 0;
    const twin = enemies[2]!;
    twin.x = 12;
    twin.y = 0;

    const CELL = 96,
      MIN = -3072,
      COLS = 64,
      PAD = 48;
    const snapshotCell = (e: Enemy) => {
      let cx = Math.floor((e.x - MIN) / CELL),
        cy = Math.floor((e.y - MIN) / CELL);
      cx = cx < 0 ? 0 : cx >= COLS ? COLS - 1 : cx;
      cy = cy < 0 ? 0 : cy >= COLS ? COLS - 1 : cy;
      return cy * COLS + cx;
    };
    const buckets: Enemy[][] = Array.from({ length: COLS * COLS }, () => []);
    for (const e of enemies) buckets[snapshotCell(e)]!.push(e);

    const baselineRadius = (x: number, y: number, radius: number, separating?: Enemy): number[] => {
      const out: Enemy[] = [];
      const scanR = radius + PAD;
      const minCx = Math.max(0, Math.floor((x - scanR - MIN) / CELL));
      const maxCx = Math.min(COLS - 1, Math.floor((x + scanR - MIN) / CELL));
      const minCy = Math.max(0, Math.floor((y - scanR - MIN) / CELL));
      const maxCy = Math.min(COLS - 1, Math.floor((y + scanR - MIN) / CELL));
      for (let cy = minCy; cy <= maxCy; cy++) {
        for (let cx = minCx; cx <= maxCx; cx++) {
          for (const e of buckets[cy * COLS + cx]!) {
            const dx = e.x - x;
            const dy = e.y - y;
            const hitR = radius + e.radius;
            const d2 = dx * dx + dy * dy;
            if (
              separating &&
              (e === separating || e.state !== 'alive' || d2 <= 0.001 || d2 >= (separating.radius + e.radius) ** 2)
            )
              continue;
            if (d2 <= hitR * hitR) {
              out.push(e);
              if (separating && out.length === 6) return out.map((v) => v.id);
            }
          }
        }
      }
      return out.map((v) => v.id);
    };

    const hash = new SpatialHash();
    hash.rebuild(enemies, enemies.length);

    // Stale snapshot: move a subset and kill another after rebuild.
    for (let i = 3; i < enemies.length; i++) {
      const e = enemies[i]!;
      if (rnd() < 0.35) {
        e.x = -3300 + rnd() * 6600;
        e.y = -3300 + rnd() * 6600;
      }
    }
    dying.state = 'dying';

    const out: Enemy[] = new Array(4);
    const ranges = [0, 18, 64, 180, 420, 900, 2200, 6000];
    const points: Array<[number, number]> = [
      [0, 0],
      [10, 0],
      [-3000, -3000],
      [3000, 3000],
      [0, 2800],
    ];
    for (let q = 0; q < 240; q++) {
      points.push([-3200 + rnd() * 6400, -3200 + rnd() * 6400]);
    }
    for (let q = 0; q < points.length; q++) {
      const [x, y] = points[q]!;
      const radius = ranges[q % ranges.length]!;
      const expected = baselineRadius(x, y, radius);
      const count = hash.queryRadius(x, y, radius, out);
      expect(out.slice(0, count).map((e) => e.id)).toEqual(expected);
      // Separating against engine enemies reads live state; self/dying excluded.
      const sep = enemies[q % enemies.length]!;
      const sepCount = hash.queryRadius(sep.x, sep.y, sep.radius * 1.1, out, sep);
      expect(out.slice(0, sepCount).map((e) => e.id)).toEqual(baselineRadius(sep.x, sep.y, sep.radius * 1.1, sep));
    }
    // Explicit overlap query from `self`: dying neighbor is filtered live.
    const explicit = hash.queryRadius(0, 0, self.radius * 1.1, out, self);
    const explicitIds = out.slice(0, explicit).map((e) => e.id);
    expect(explicitIds).toEqual(baselineRadius(0, 0, self.radius * 1.1, self));
    expect(explicitIds).not.toContain(self.id);
    expect(explicitIds).not.toContain(dying.id);
    expect(explicitIds).toContain(twin.id);
  });

  it('clear resets only occupied buckets and leaves later inserts exact', () => {
    const hash = new SpatialHash();
    const out: Enemy[] = new Array(8);
    const a = makeEnemy(1, -2700, -2700);
    const b = makeEnemy(2, 2700, 2700);
    hash.rebuild([a, b], 2);
    expect(hash.queryRadius(-2700, -2700, 20, out)).toBe(1);
    expect(hash.queryRadius(2700, 2700, 20, out)).toBe(1);

    hash.clear();
    expect(hash.queryRadius(-2700, -2700, 20, out)).toBe(0);
    expect(hash.queryRadius(2700, 2700, 20, out)).toBe(0);
    expect(hash.queryNearest(0, 0, 6000)).toBeNull();

    hash.insert(makeEnemy(3, 0, 0));
    expect(hash.queryRadius(0, 0, 20, out)).toBe(1);
    expect(out[0]?.id).toBe(3);
    expect(hash.queryRadius(-2700, -2700, 20, out)).toBe(0);
  });
});
