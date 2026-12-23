import type { WeaponDrawContext, WeaponHandOut } from './weaponPresentations';

export const jointOut = { x: 0, y: 0 };
export const summonOffsetOut = { dx: 0, dy: 0 };
export const weaponHandOut: WeaponHandOut = { lHandX: 0, lHandY: 0, rHandX: 0, rHandY: 0, aimAngle: 0, pull: 0 };
export const weaponDrawCtx: WeaponDrawContext = {
  player: null!,
  char: null!,
  neckX: 0,
  neckY: 0,
  hipX: 0,
  hipY: 0,
  headX: 0,
  headY: 0,
  fDir: 1,
  fallDir: 1,
  facingX: 1,
  adx: 1,
  ady: 0,
  swing: 0,
  lift: 0,
  reach: 0,
  attackT: 0,
  sweepProg: 0,
  backhand: false,
  curAtkAngle: 0,
  baseAtkAngle: 0,
  isCharging: false,
  chargeP: 0,
  timeSec: 0,
  blinkAlpha: 1,
  rHandX: 0,
  rHandY: 0,
  lHandX: 0,
  lHandY: 0,
  aimAngle: 0,
  pull: 0,
  bodyCol: 0,
  outCol: 0,
  fall: 0,
  weaponTint: 0,
};

/**
 * Analytic 2D two-bone IK solver (writes knee/elbow position into `out`).
 * `bendSign` (+1 or -1) picks which side of the line A->B the joint bends toward.
 */
export function solveJoint2D(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  len1: number,
  len2: number,
  bendSign: number,
  out: { x: number; y: number },
): void {
  const dx = bx - ax;
  const dy = by - ay;
  const rawDist = Math.hypot(dx, dy);
  const maxDist = len1 + len2 - 0.01;
  const minDist = Math.abs(len1 - len2) + 0.01;
  const dist = Math.max(minDist, Math.min(maxDist, rawDist || 0.001));

  // Law of cosines: projection along AB and perpendicular offset
  const along = (len1 * len1 - len2 * len2 + dist * dist) / (2 * dist);
  const hSq = len1 * len1 - along * along;
  const perp = Math.sqrt(hSq > 0 ? hSq : 0) * bendSign;

  const inv = rawDist > 0.001 ? 1 / rawDist : 1;
  const ux = rawDist > 0.001 ? dx * inv : 1;
  const uy = rawDist > 0.001 ? dy * inv : 0;

  out.x = ax + ux * along - uy * perp;
  out.y = ay + uy * along + ux * perp;
}
