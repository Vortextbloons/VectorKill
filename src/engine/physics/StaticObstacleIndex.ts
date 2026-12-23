import type { BrazierState, PillarState } from '../../data/types';
import { WORLD_GRID_MIN } from '../SpatialHash';

/**
 * Broad phase for the static arena obstacles (pillars / braziers).
 * Obstacle centers and radii never change during a run, so they are indexed
 * once into a coarse grid; callers still run their exact distance check
 * (and destroyed/ignited checks) on every candidate, in original array
 * order, exactly as the old linear scans did.
 *
 * ensure*() revalidates a cheap (x, y, radius) snapshot per obstacle, so a
 * pillar/brazier moved or resized between (or during) updates rebuilds the
 * affected grid instead of silently going stale. Callers validate once per
 * system update and revalidate after obstacle-phase callbacks.
 *
 * Candidate buffers are owned by the index (grown only when an obstacle
 * array outgrows them at rebuild). A query's buffer is valid until the next
 * query of the same kind on this index; callers re-query after any callback
 * that runs between candidate iterations.
 */
const CELL_SIZE = 192;
const GRID_MIN = WORLD_GRID_MIN;
const COLS = 32; // 32 * 192 = 6144 -> [-3072, +3072], same extent as SpatialHash
const ROWS = 32;
const CELL_COUNT = COLS * ROWS;

interface ObstacleLike {
  x: number;
  y: number;
  radius: number;
}

class ObstacleGrid {
  readonly head = new Int32Array(CELL_COUNT);
  next = new Int32Array(0);
  candidates = new Int32Array(0);
  snapX = new Float64Array(0);
  snapY = new Float64Array(0);
  snapRadius = new Float64Array(0);
  src: readonly ObstacleLike[] | null = null;
  count = 0;
  maxRadius = 0;
  degenerate = false;
}

function clampCell(raw: number, max: number): number {
  // Raw may be +/-Infinity for huge scan radii; comparisons clamp it to the edge.
  return raw < 0 ? 0 : raw > max ? max : raw;
}

function cellIndexOf(x: number, y: number): number {
  const cx = clampCell(Math.floor((x - GRID_MIN) / CELL_SIZE), COLS - 1);
  const cy = clampCell(Math.floor((y - GRID_MIN) / CELL_SIZE), ROWS - 1);
  return cy * COLS + cx;
}

function rebuildGrid(grid: ObstacleGrid, list: readonly ObstacleLike[]): void {
  const n = list.length;
  grid.src = list;
  grid.count = n;
  if (grid.next.length < n) {
    grid.next = new Int32Array(n);
    grid.snapX = new Float64Array(n);
    grid.snapY = new Float64Array(n);
    grid.snapRadius = new Float64Array(n);
  }
  if (grid.candidates.length < n) {
    grid.candidates = new Int32Array(n);
  }
  grid.head.fill(-1);
  let maxRadius = 0;
  let degenerate = false;
  // Link each obstacle at the head of its center cell, scanning reverse so
  // in-cell order would be ascending even before the caller's sort.
  for (let i = n - 1; i >= 0; i--) {
    const o = list[i]!;
    grid.snapX[i] = o.x;
    grid.snapY[i] = o.y;
    grid.snapRadius[i] = o.radius;
    if (!Number.isFinite(o.x) || !Number.isFinite(o.y) || !Number.isFinite(o.radius) || o.radius < 0) {
      degenerate = true;
    } else if (o.radius > maxRadius) {
      maxRadius = o.radius;
    }
    const cell = cellIndexOf(o.x, o.y);
    grid.next[i] = grid.head[cell]!;
    grid.head[cell] = i;
  }
  if (degenerate) {
    maxRadius = 0;
  }
  grid.maxRadius = maxRadius;
  grid.degenerate = degenerate;
}

function ensureGrid(grid: ObstacleGrid, list: readonly ObstacleLike[]): void {
  if (grid.src === list && grid.count === list.length && !grid.degenerate) {
    let unchanged = true;
    for (let i = 0; i < list.length; i++) {
      const o = list[i]!;
      if (grid.snapX[i] !== o.x || grid.snapY[i] !== o.y || grid.snapRadius[i] !== o.radius) {
        unchanged = false;
        break;
      }
    }
    if (unchanged) return;
  }
  rebuildGrid(grid, list);
}

/**
 * Writes candidate obstacle indices (ascending original order, > minIndexExclusive)
 * into the grid's candidate buffer and returns the count. The scan square uses
 * `extraRadius + maxObstacleRadius + 1`, a superset of every possible exact
 * hit, so the caller's own distance check decides the outcome bit-for-bit as
 * the linear scan did. Degenerate inputs (non-finite query or extra radius,
 * negative extra radius, invalid obstacles) fall back to "every index in
 * order" — again exactly the linear scan's candidate set.
 */
function queryGrid(grid: ObstacleGrid, x: number, y: number, extraRadius: number, minIndexExclusive: number): number {
  if (!grid.src) return 0;
  const n = grid.count;
  const out = grid.candidates;
  const start = minIndexExclusive + 1;

  if (
    grid.degenerate ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(extraRadius) ||
    extraRadius < 0
  ) {
    let count = 0;
    for (let i = start > 0 ? start : 0; i < n; i++) {
      out[count++] = i;
    }
    return count;
  }

  const scanR = extraRadius + grid.maxRadius + 1;
  const minCx = clampCell(Math.floor((x - scanR - GRID_MIN) / CELL_SIZE), COLS - 1);
  const maxCx = clampCell(Math.floor((x + scanR - GRID_MIN) / CELL_SIZE), COLS - 1);
  const minCy = clampCell(Math.floor((y - scanR - GRID_MIN) / CELL_SIZE), ROWS - 1);
  const maxCy = clampCell(Math.floor((y + scanR - GRID_MIN) / CELL_SIZE), ROWS - 1);

  let count = 0;
  for (let cy = minCy; cy <= maxCy; cy++) {
    const rowOffset = cy * COLS;
    for (let cx = minCx; cx <= maxCx; cx++) {
      let idx = grid.head[rowOffset + cx]!;
      while (idx !== -1) {
        if (idx > minIndexExclusive) {
          out[count++] = idx;
        }
        idx = grid.next[idx]!;
      }
    }
  }

  // Restore original array order (cell traversal is unordered). Candidate
  // counts are tiny in practice; insertion sort allocates nothing.
  for (let i = 1; i < count; i++) {
    const v = out[i]!;
    let j = i - 1;
    while (j >= 0 && out[j]! > v) {
      out[j + 1] = out[j]!;
      j--;
    }
    out[j + 1] = v;
  }
  return count;
}

export class StaticObstacleIndex {
  private readonly pillarGrid = new ObstacleGrid();
  private readonly brazierGrid = new ObstacleGrid();

  /** Candidate buffer from the latest queryPillarsNear call on this index. */
  get pillarCandidates(): Int32Array {
    return this.pillarGrid.candidates;
  }

  /** Candidate buffer from the latest queryBraziersNear call on this index. */
  get brazierCandidates(): Int32Array {
    return this.brazierGrid.candidates;
  }

  ensurePillars(pillars: readonly PillarState[]): void {
    ensureGrid(this.pillarGrid, pillars);
  }

  ensureBraziers(braziers: readonly BrazierState[]): void {
    ensureGrid(this.brazierGrid, braziers);
  }

  ensureCurrent(pillars: readonly PillarState[], braziers: readonly BrazierState[]): void {
    ensureGrid(this.pillarGrid, pillars);
    ensureGrid(this.brazierGrid, braziers);
  }

  queryPillarsNear(x: number, y: number, extraRadius: number, minIndexExclusive = -1): number {
    return queryGrid(this.pillarGrid, x, y, extraRadius, minIndexExclusive);
  }

  queryBraziersNear(x: number, y: number, extraRadius: number, minIndexExclusive = -1): number {
    return queryGrid(this.brazierGrid, x, y, extraRadius, minIndexExclusive);
  }
}
