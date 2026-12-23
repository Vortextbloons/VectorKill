import type { Enemy } from '../../../data/types';
import type { World } from '../../world/World';

export function findNearestOtherEnemy(
  world: World,
  x: number,
  y: number,
  radius: number,
  excludeId: number,
): Enemy | null {
  const cnt = world.spatialHash.queryRadius(x, y, radius, world.queryScratch);
  let best: Enemy | null = null;
  let bestDistSq = radius * radius;
  for (let i = 0; i < cnt; i++) {
    const e = world.queryScratch[i]!;
    if (e.state !== 'alive' || e.id === excludeId) continue;
    const dSq = (e.x - x) ** 2 + (e.y - y) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = e;
    }
  }
  return best;
}

export function distToSegmentSq(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 0.0001) return (px - x1) ** 2 + (py - y1) ** 2;
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / lenSq));
  const cx = x1 + vx * t;
  const cy = y1 + vy * t;
  return (px - cx) ** 2 + (py - cy) ** 2;
}

export function pointInTriangle(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): boolean {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}
