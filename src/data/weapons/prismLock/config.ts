import type { MirrorLensState, PrismFacetId } from '../../weaponBehavior';

export const MAX_MIRROR_LENSES = 4;
export const MAX_PRISM_MINES = 3;

export const PRISM_BASE_MAG = 30;
/** Overclocked Spool magazine bonus: +20 shards at rank 1, +10 shards per extra stack (added before Single-Bore halving). */
export const PRISM_OVERCLOCKED_SPOOL_BASE_AMMO = 20;
export const PRISM_OVERCLOCKED_SPOOL_AMMO_PER_EXTRA_STACK = 10;
export const PRISM_BASE_RELOAD = 1.2;
export const PRISM_FRACTURE_DURATION = 5.0;
export const PRISM_FRACTURE_BASE_CAP = 10;
export const PRISM_FRACTURE_DMG_PER_STACK = 0.05;
export const PRISM_FRACTURE_CRIT_PER_STACK = 0.035;
export const PRISM_FRACTURE_PROC_PER_STACK = 0.05;

export const PRISM_REFRACT_DURATION = 3.5;
export const PRISM_REFRACT_SLOW = 0.35;
export const PRISM_REFRACT_KB_MULT = 1.45;
export const PRISM_REFRACT_SHOT_SPEED = 0.65;

export const PRISM_DETONATOR_BASE_RADIUS = 68;
/** Prism Gem field radius: 150 * sqrt(1.25) ≈ 168 for ~25% more field area. */
export const PRISM_LENS_BASE_HALF_WIDTH = 168;
export const PRISM_LENS_BASE_DURATION = 6.5;
export const PRISM_LENS_BASE_MAX = 2;
export const PRISM_LENS_PLACE_DIST = 155;
export const PRISM_LENS_CORRIDOR_RANGE = 540;

export interface FacetProfile {
  readonly id: PrismFacetId;
  readonly name: string;
  readonly shortName: string;
  readonly color: number;
  readonly coreColor: number;
  readonly hex: string;
  readonly damageMult: number;
  readonly procCoeff: number;
  readonly critMult: number;
  readonly critAdd: number;
  readonly pierceAdd: number;
  readonly speedMult: number;
  readonly radius: number;
  readonly kbXYMult: number;
  readonly kbZMult: number;
}

export const PRISM_FACETS: readonly [FacetProfile, FacetProfile, FacetProfile] = [
  {
    id: 0,
    name: 'Primer',
    shortName: 'PRM',
    color: 0x22d3ee,
    coreColor: 0xe0f2fe,
    hex: '#22d3ee',
    damageMult: 0.55,
    procCoeff: 0.25,
    critMult: 0.5,
    critAdd: 0,
    pierceAdd: 0,
    speedMult: 1.0,
    radius: 17,
    kbXYMult: 0.7,
    kbZMult: 0.6,
  },
  {
    id: 1,
    name: 'Detonator',
    shortName: 'DET',
    color: 0xd946ef,
    coreColor: 0xfdf4ff,
    hex: '#d946ef',
    damageMult: 1.25,
    procCoeff: 0.25,
    critMult: 0.5,
    critAdd: 0,
    pierceAdd: 0,
    speedMult: 0.92,
    radius: 22,
    kbXYMult: 1.35,
    kbZMult: 1.35,
  },
  {
    id: 2,
    name: 'Lance',
    shortName: 'LNC',
    color: 0x818cf8,
    coreColor: 0xffffff,
    hex: '#818cf8',
    damageMult: 0.35,
    procCoeff: 0.35,
    critMult: 1.0,
    critAdd: 0.15,
    pierceAdd: 2,
    speedMult: 1.24,
    radius: 16,
    kbXYMult: 0.85,
    kbZMult: 0.7,
  },
];

export function getFacetProfile(facet: number): FacetProfile {
  if (facet === 1) return PRISM_FACETS[1];
  if (facet === 2) return PRISM_FACETS[2];
  return PRISM_FACETS[0];
}

/**
 * Exact segment-vs-oriented-lens crossing test.
 * Returns true if segment (x0,y0)->(x1,y1) crosses the lens plane within its aperture.
 */
export function segmentCrossesLens(
  lens: MirrorLensState,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  padWidth = 8,
  thickness = 16,
): boolean {
  const dx0 = x0 - lens.x;
  const dy0 = y0 - lens.y;
  const dx1 = x1 - lens.x;
  const dy1 = y1 - lens.y;

  const d0 = dx0 * lens.nx + dy0 * lens.ny;
  const d1 = dx1 * lens.nx + dy1 * lens.ny;

  // Did it cross the plane or end up right inside its thin crystal band?
  const crossed = (d0 <= 0 && d1 >= 0) || (d0 >= 0 && d1 <= 0);
  const inside = Math.abs(d1) <= thickness && Math.abs(d0) > thickness * 0.5;
  if (!crossed && !inside) return false;

  const denom = d0 - d1;
  const t = Math.abs(denom) > 0.0001 ? Math.max(0, Math.min(1, d0 / denom)) : 1;
  const ix = x0 + (x1 - x0) * t;
  const iy = y0 + (y1 - y0) * t;
  const along = (ix - lens.x) * lens.tx + (iy - lens.y) * lens.ty;
  return Math.abs(along) <= lens.halfWidth + padWidth;
}

/** Distance from point (px,py) to line segment (ax,ay)-(bx,by). */
export function distToSegmentSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 0.0001) {
    const dx = px - ax;
    const dy = py - ay;
    return dx * dx + dy * dy;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy;
}
