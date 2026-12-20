import type { Enemy } from '../data/types';

export const SPATIAL_CELL_SIZE = 96;
const GRID_MIN = -3072;
const GRID_COLS = 64; // 64 * 96 = 6144 -> [-3072, +3072], covers full 5600x5600 map
const GRID_ROWS = 64;
const CELL_COUNT = GRID_COLS * GRID_ROWS;
const MAX_ENTITY_RADIUS_PAD = 48;

/**
 * Zero-allocation 2D ground-plane (x, y) spatial hash.
 * Cleared and rebuilt once per simulation tick from active enemies.
 */
export class SpatialHash {
  readonly cellSize = SPATIAL_CELL_SIZE;
  private readonly buckets: (Enemy | undefined)[][];
  private readonly bucketCounts: Int32Array;

  constructor(initialBucketCapacity = 16) {
    this.buckets = new Array(CELL_COUNT);
    this.bucketCounts = new Int32Array(CELL_COUNT);
    for (let i = 0; i < CELL_COUNT; i++) {
      this.buckets[i] = new Array<Enemy | undefined>(initialBucketCapacity);
    }
  }

  clear(): void {
    this.bucketCounts.fill(0);
  }

  private cellIndexFromCoord(x: number, y: number): number {
    const cx = Math.floor((x - GRID_MIN) / this.cellSize);
    const cy = Math.floor((y - GRID_MIN) / this.cellSize);
    const clampedX = cx < 0 ? 0 : cx >= GRID_COLS ? GRID_COLS - 1 : cx;
    const clampedY = cy < 0 ? 0 : cy >= GRID_ROWS ? GRID_ROWS - 1 : cy;
    return clampedY * GRID_COLS + clampedX;
  }

  insert(enemy: Enemy): void {
    const idx = this.cellIndexFromCoord(enemy.x, enemy.y);
    const count = this.bucketCounts[idx]!;
    const bucket = this.buckets[idx]!;
    if (count >= bucket.length) {
      // Only ever grows on extreme clumping; stays zero-alloc in steady state
      bucket.length = bucket.length * 2;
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
  }

  /**
   * Writes living enemies whose center is within (radius + enemy.radius) into outBuffer.
   * Returns number of matches written.
   */
  queryRadius(x: number, y: number, radius: number, outBuffer: Enemy[], separating?: Enemy): number {
    const scanR = radius + MAX_ENTITY_RADIUS_PAD;
    const minCx = Math.max(0, Math.floor((x - scanR - GRID_MIN) / this.cellSize));
    const maxCx = Math.min(GRID_COLS - 1, Math.floor((x + scanR - GRID_MIN) / this.cellSize));
    const minCy = Math.max(0, Math.floor((y - scanR - GRID_MIN) / this.cellSize));
    const maxCy = Math.min(GRID_ROWS - 1, Math.floor((y + scanR - GRID_MIN) / this.cellSize));

    let found = 0;
    const maxOut = outBuffer.length;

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
          const hitR = radius + e.radius;
          const d2 = dx * dx + dy * dy;
          // Only actual overlaps count toward the six pushes consumed by PhysicsSystem.
          if (separating && (e === separating || e.state !== 'alive' || d2 <= 0.001 ||
            d2 >= (separating.radius + e.radius) ** 2)) continue;
          if (d2 <= hitR * hitR) {
            if (found < maxOut) {
              outBuffer[found] = e;
            } else {
              outBuffer.push(e);
            }
            found++;
            if (separating && found === 6) return found;
          }
        }
      }
    }

    return found;
  }

  queryNearest(x: number, y: number, maxRange: number): Enemy | null {
    const scanR = maxRange + MAX_ENTITY_RADIUS_PAD;
    const minCx = Math.max(0, Math.floor((x - scanR - GRID_MIN) / this.cellSize));
    const maxCx = Math.min(GRID_COLS - 1, Math.floor((x + scanR - GRID_MIN) / this.cellSize));
    const minCy = Math.max(0, Math.floor((y - scanR - GRID_MIN) / this.cellSize));
    const maxCy = Math.min(GRID_ROWS - 1, Math.floor((y + scanR - GRID_MIN) / this.cellSize));

    let best: Enemy | null = null;
    let bestDistSq = maxRange * maxRange;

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
