import type { Enemy } from '../data/types';

const SPATIAL_CELL_SIZE = 96;
/** Shared world-grid origin: static obstacle indexing uses the same extent. */
export const WORLD_GRID_MIN = -3072;
const GRID_MIN = WORLD_GRID_MIN;
const GRID_COLS = 64; // 64 * 96 = 6144 -> [-3072, +3072], covers full 5600x5600 map
const GRID_ROWS = 64;
const CELL_COUNT = GRID_COLS * GRID_ROWS;
const MAX_ENTITY_RADIUS_PAD = 48;

// In-place quicksort of occupied cell ids: ascending id == row-major traversal
// order, which queryNearest must reproduce exactly (including <= tie-breaks).
function sortCellRange(cells: Int32Array, lo: number, hi: number): void {
  while (hi - lo > 1) {
    if (hi - lo <= 12) {
      for (let i = lo + 1; i < hi; i++) {
        const v = cells[i]!;
        let j = i - 1;
        while (j >= lo && cells[j]! > v) {
          cells[j + 1] = cells[j]!;
          j--;
        }
        cells[j + 1] = v;
      }
      return;
    }
    const mid = (lo + hi) >> 1;
    const last = hi - 1;
    const tmp = cells[mid]!;
    cells[mid] = cells[last]!;
    cells[last] = tmp;
    const pivot = cells[last]!;
    let store = lo;
    for (let i = lo; i < last; i++) {
      if (cells[i]! < pivot) {
        const t = cells[i]!;
        cells[i] = cells[store]!;
        cells[store] = t;
        store++;
      }
    }
    const t2 = cells[store]!;
    cells[store] = cells[last]!;
    cells[last] = t2;
    // Recurse into the smaller side so stack depth stays logarithmic.
    if (store - lo < hi - (store + 1)) {
      sortCellRange(cells, lo, store);
      lo = store + 1;
    } else {
      sortCellRange(cells, store + 1, hi);
      hi = store;
    }
  }
}

/**
 * Zero-allocation 2D ground-plane (x, y) spatial hash.
 * Cleared and rebuilt once per simulation tick from active enemies.
 */
export class SpatialHash {
  readonly cellSize = SPATIAL_CELL_SIZE;
  private readonly buckets: (Enemy | undefined)[][];
  private readonly bucketCounts: Int32Array;
  // Distinct non-empty cells in insertion order; lets queryNearest skip empty
  // cells without changing candidate set or visit order. Sorted lazily at the
  // first nearest query after an out-of-order append (public insert() calls
  // after rebuild/clear included), so frames without nearest queries never pay.
  private readonly occupiedCells = new Int32Array(CELL_COUNT);
  private occupiedCount = 0;
  private occupiedDirty = false;

  constructor(initialBucketCapacity = 16) {
    this.buckets = new Array(CELL_COUNT);
    this.bucketCounts = new Int32Array(CELL_COUNT);
    for (let i = 0; i < CELL_COUNT; i++) {
      this.buckets[i] = new Array<Enemy | undefined>(initialBucketCapacity);
    }
  }

  clear(): void {
    // Every non-zero bucket belongs to occupiedCells, so reset just those
    // cells instead of zero-filling the whole grid on every tick.
    for (let i = 0; i < this.occupiedCount; i++) {
      this.bucketCounts[this.occupiedCells[i]!] = 0;
    }
    this.occupiedCount = 0;
    this.occupiedDirty = false;
  }

  private cellIndexFromCoord(x: number, y: number): number {
    const cx = Math.floor((x - GRID_MIN) / SPATIAL_CELL_SIZE);
    const cy = Math.floor((y - GRID_MIN) / SPATIAL_CELL_SIZE);
    const clampedX = cx < 0 ? 0 : cx >= GRID_COLS ? GRID_COLS - 1 : cx;
    const clampedY = cy < 0 ? 0 : cy >= GRID_ROWS ? GRID_ROWS - 1 : cy;
    return clampedY * GRID_COLS + clampedX;
  }

  private ensureOccupiedSorted(): void {
    if (this.occupiedDirty) {
      if (this.occupiedCount > 1) {
        sortCellRange(this.occupiedCells, 0, this.occupiedCount);
      }
      this.occupiedDirty = false;
    }
  }

  insert(enemy: Enemy): void {
    const idx = this.cellIndexFromCoord(enemy.x, enemy.y);
    const count = this.bucketCounts[idx]!;
    const bucket = this.buckets[idx]!;
    if (count >= bucket.length) {
      // Only ever grows on extreme clumping; stays zero-alloc in steady state
      bucket.length = bucket.length * 2;
    }
    if (count === 0) {
      // Only appends that break ascending order mark the occupied list dirty.
      if (this.occupiedCount > 0 && idx < this.occupiedCells[this.occupiedCount - 1]!) {
        this.occupiedDirty = true;
      }
      this.occupiedCells[this.occupiedCount++] = idx;
    }
    bucket[count] = enemy;
    this.bucketCounts[idx] = count + 1;
  }

  rebuild(enemies: readonly Enemy[], activeCount: number): void {
    this.clear();
    for (let i = 0; i < activeCount; i++) {
      const e = enemies[i]!;
      if (e.active && e.state === 'alive' && e.spawnDelay <= 0) {
        this.insert(e);
      }
    }
    // No sort here: queryNearest sorts lazily only if inserts left the
    // occupied list out of order and a nearest query actually runs.
  }

  /**
   * Writes living enemies whose center is within (radius + enemy.radius) into outBuffer.
   * Returns number of matches written.
   */
  queryRadius(x: number, y: number, radius: number, outBuffer: Enemy[], separating?: Enemy): number {
    const scanR = radius + MAX_ENTITY_RADIUS_PAD;
    const minCx = Math.max(0, Math.floor((x - scanR - GRID_MIN) / SPATIAL_CELL_SIZE));
    const maxCx = Math.min(GRID_COLS - 1, Math.floor((x + scanR - GRID_MIN) / SPATIAL_CELL_SIZE));
    const minCy = Math.max(0, Math.floor((y - scanR - GRID_MIN) / SPATIAL_CELL_SIZE));
    const maxCy = Math.min(GRID_ROWS - 1, Math.floor((y + scanR - GRID_MIN) / SPATIAL_CELL_SIZE));

    if (minCx > maxCx || minCy > maxCy || this.occupiedCount === 0) return 0;

    let found = 0;
    const maxOut = outBuffer.length;

    if (separating) {
      const sepRadius = separating.radius;
      for (let cy = minCy; cy <= maxCy; cy++) {
        const rowOffset = cy * GRID_COLS;
        for (let cx = minCx; cx <= maxCx; cx++) {
          const idx = rowOffset + cx;
          const count = this.bucketCounts[idx]!;
          if (count === 0) continue;
          const bucket = this.buckets[idx]!;
          for (let i = 0; i < count; i++) {
            const e = bucket[i]!;
            if (e === separating || e.state !== 'alive') continue;
            const dx = e.x - x;
            const dy = e.y - y;
            const d2 = dx * dx + dy * dy;
            // Only actual overlaps count toward the six pushes consumed by PhysicsSystem.
            if (d2 <= 0.001) continue;
            const sepDist = sepRadius + e.radius;
            if (d2 >= sepDist * sepDist) continue;
            const hitR = radius + e.radius;
            if (d2 <= hitR * hitR) {
              if (found < maxOut) {
                outBuffer[found] = e;
              } else {
                outBuffer.push(e);
              }
              found++;
              if (found === 6) return found;
            }
          }
        }
      }
      return found;
    }

    for (let cy = minCy; cy <= maxCy; cy++) {
      const rowOffset = cy * GRID_COLS;
      for (let cx = minCx; cx <= maxCx; cx++) {
        const idx = rowOffset + cx;
        const count = this.bucketCounts[idx]!;
        if (count === 0) continue;
        const bucket = this.buckets[idx]!;
        for (let i = 0; i < count; i++) {
          const e = bucket[i]!;
          const dx = e.x - x;
          const dy = e.y - y;
          const d2 = dx * dx + dy * dy;
          const hitR = radius + e.radius;
          if (d2 <= hitR * hitR) {
            if (found < maxOut) {
              outBuffer[found] = e;
            } else {
              outBuffer.push(e);
            }
            found++;
          }
        }
      }
    }

    return found;
  }

  /**
   * Exact same result as scanning every cell in the clamped scan rectangle:
   * occupied cells are visited in row-major order and distances are read from
   * live positions, so enemies that moved after rebuild — or were clamped
   * into edge cells — behave exactly as before. No geometric distance
   * pruning: a moved enemy can be nearer than its bucket cell suggests, so
   * only empty cells are skipped.
   */
  queryNearest(x: number, y: number, maxRange: number): Enemy | null {
    const scanR = maxRange + MAX_ENTITY_RADIUS_PAD;
    const minCx = Math.max(0, Math.floor((x - scanR - GRID_MIN) / SPATIAL_CELL_SIZE));
    const maxCx = Math.min(GRID_COLS - 1, Math.floor((x + scanR - GRID_MIN) / SPATIAL_CELL_SIZE));
    const minCy = Math.max(0, Math.floor((y - scanR - GRID_MIN) / SPATIAL_CELL_SIZE));
    const maxCy = Math.min(GRID_ROWS - 1, Math.floor((y + scanR - GRID_MIN) / SPATIAL_CELL_SIZE));

    if (minCx > maxCx || minCy > maxCy || this.occupiedCount === 0) return null;
    this.ensureOccupiedSorted();

    let best: Enemy | null = null;
    let bestDistSq = maxRange * maxRange;
    const cells = this.occupiedCells;
    const occupiedCount = this.occupiedCount;

    // Locate the first occupied cell in the scan rectangle once, then walk
    // rows with a monotonic cursor (same ascending cell order as per-row scans).
    const firstRowLo = minCy * GRID_COLS + minCx;
    let cursor = 0;
    let hi = occupiedCount;
    while (cursor < hi) {
      const mid = (cursor + hi) >> 1;
      if (cells[mid]! < firstRowLo) cursor = mid + 1;
      else hi = mid;
    }

    for (let cy = minCy; cy <= maxCy; cy++) {
      const rowLo = cy * GRID_COLS + minCx;
      const rowHi = cy * GRID_COLS + maxCx;
      while (cursor < occupiedCount && cells[cursor]! < rowLo) cursor++;
      while (cursor < occupiedCount && cells[cursor]! <= rowHi) {
        const idx = cells[cursor++]!;
        const count = this.bucketCounts[idx]!;
        const bucket = this.buckets[idx]!;
        for (let i = 0; i < count; i++) {
          const e = bucket[i]!;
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
  }
}
