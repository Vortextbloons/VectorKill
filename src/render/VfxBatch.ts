import { worldToScreenInto } from './IsoMath';

/**
 * CPU-side triangle batch for VFX: callers push screen-space primitives into
 * pre-allocated typed arrays (no per-frame allocation, no Graphics path
 * rebuilding/triangulation) and `BatchedVfxMesh` uploads the used prefix.
 * Primitives that would overflow capacity are dropped whole, never clipped.
 */
export const CRESCENT_SEGS = 12;

/** Detail tier by trail budget: high at full quality, mid/compressed below. */
export function detailCount(trail: number, low: number, mid: number, high: number): number {
  return trail >= 8 ? high : trail >= 5 ? mid : low;
}
const CRESCENT_POINTS = CRESCENT_SEGS + 1;
const CRESCENT_VERTS = CRESCENT_POINTS * 2;
const CRESCENT_INDICES = CRESCENT_SEGS * 6;

// Cached unit-circle trig for ellipse fans/rings: segment counts are fixed by
// callers, so per-frame cos/sin for every decal/ring vertex is pure waste.
interface TrigTable {
  cos: Float32Array;
  sin: Float32Array;
}
const trigTables = new Map<number, TrigTable>();
function unitCircleTrig(seg: number): TrigTable {
  let t = trigTables.get(seg);
  if (!t) {
    const cos = new Float32Array(seg);
    const sin = new Float32Array(seg);
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      cos[i] = Math.cos(a);
      sin[i] = Math.sin(a);
    }
    t = { cos, sin };
    trigTables.set(seg, t);
  }
  return t;
}
for (const seg of [12, 20, 24, 28, 32]) unitCircleTrig(seg);

export class VfxBatch {
  readonly positions: Float32Array;
  readonly colors: Float32Array;
  readonly indices: Uint32Array;
  private vertCount = 0;
  private idxCount = 0;
  // AABB of actually-pushed vertices this frame (reset in begin()).
  private boundsMinX = Infinity;
  private boundsMinY = Infinity;
  private boundsMaxX = -Infinity;
  private boundsMaxY = -Infinity;
  private readonly cresCos = new Float32Array(CRESCENT_POINTS);
  private readonly cresSin = new Float32Array(CRESCENT_POINTS);
  private readonly cresTaper = new Float32Array(CRESCENT_POINTS);
  private readonly pt = { sx: 0, sy: 0 };

  constructor(maxVerts: number, maxIndices: number) {
    this.positions = new Float32Array(maxVerts * 2);
    this.colors = new Float32Array(maxVerts * 4);
    this.indices = new Uint32Array(maxIndices);
  }

  get vertexCount(): number {
    return this.vertCount;
  }

  get indexCount(): number {
    return this.idxCount;
  }

  /** Used-prefix AABB in batch space; 0-extent when nothing was pushed. */
  get minX(): number {
    return this.vertCount > 0 ? this.boundsMinX : 0;
  }

  get minY(): number {
    return this.vertCount > 0 ? this.boundsMinY : 0;
  }

  get maxX(): number {
    return this.vertCount > 0 ? this.boundsMaxX : 0;
  }

  get maxY(): number {
    return this.vertCount > 0 ? this.boundsMaxY : 0;
  }

  begin(): void {
    this.vertCount = 0;
    this.idxCount = 0;
    this.boundsMinX = Infinity;
    this.boundsMinY = Infinity;
    this.boundsMaxX = -Infinity;
    this.boundsMaxY = -Infinity;
  }

  /** Whole-primitive fit test so multi-pass callers can fall back atomically instead of drawing a partial glow. */
  canFit(verts: number, indices: number): boolean {
    return this.vertCount + verts <= this.positions.length / 2 && this.idxCount + indices <= this.indices.length;
  }

  private vert(x: number, y: number, r: number, g: number, b: number, a: number): void {
    if (x < this.boundsMinX) this.boundsMinX = x;
    if (x > this.boundsMaxX) this.boundsMaxX = x;
    if (y < this.boundsMinY) this.boundsMinY = y;
    if (y > this.boundsMaxY) this.boundsMaxY = y;
    const vi = this.vertCount * 2;
    this.positions[vi] = x;
    this.positions[vi + 1] = y;
    const ci = this.vertCount * 4;
    this.colors[ci] = r;
    this.colors[ci + 1] = g;
    this.colors[ci + 2] = b;
    this.colors[ci + 3] = a;
    this.vertCount++;
  }

  private tri(a: number, b: number, c: number): void {
    this.indices[this.idxCount++] = a;
    this.indices[this.idxCount++] = b;
    this.indices[this.idxCount++] = c;
  }

  private quadIndices(base: number): void {
    this.tri(base, base + 1, base + 2);
    this.tri(base, base + 2, base + 3);
  }

  /** Convex quad from four perimeter corners (open or closed winding both render). */
  pushQuad(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x3: number,
    y3: number,
    color: number,
    alpha: number,
  ): boolean {
    if (!this.canFit(4, 6)) return false;
    const r = ((color >> 16) & 255) / 255;
    const g = ((color >> 8) & 255) / 255;
    const b = (color & 255) / 255;
    const base = this.vertCount;
    this.vert(x0, y0, r, g, b, alpha);
    this.vert(x1, y1, r, g, b, alpha);
    this.vert(x2, y2, r, g, b, alpha);
    this.vert(x3, y3, r, g, b, alpha);
    this.quadIndices(base);
    return true;
  }

  /** Thick line as a quad; ends extend by half width like a round-cap stroke. */
  pushThickLine(x0: number, y0: number, x1: number, y1: number, width: number, color: number, alpha: number): boolean {
    let dx = x1 - x0;
    let dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) {
      dx = 1;
      dy = 0;
    } else {
      dx /= len;
      dy /= len;
    }
    const hw = width * 0.5;
    const ax = x0 - dx * hw;
    const ay = y0 - dy * hw;
    const bx = x1 + dx * hw;
    const by = y1 + dy * hw;
    const px = -dy * hw;
    const py = dx * hw;
    return this.pushQuad(ax + px, ay + py, bx + px, by + py, bx - px, by - py, ax - px, ay - py, color, alpha);
  }

  /**
   * Continuous tapered ribbon through interleaved screen points. `halfWidths`
   * and `alphas` are per-point (index 0 = first point); end points extend by
   * their half width along the end direction to approximate round caps.
   */
  pushStrip(
    pts: Float32Array,
    ptOffset: number,
    count: number,
    halfWidths: Float32Array,
    alphas: Float32Array,
    color: number,
  ): boolean {
    if (count < 2 || !this.canFit(count * 2, (count - 1) * 6)) return false;
    const r = ((color >> 16) & 255) / 255;
    const g = ((color >> 8) & 255) / 255;
    const b = (color & 255) / 255;
    const base = this.vertCount;
    for (let i = 0; i < count; i++) {
      const pi = ptOffset + i * 2;
      const px = pts[pi]!;
      const py = pts[pi + 1]!;
      let dx: number;
      let dy: number;
      if (i === 0) {
        dx = pts[pi + 2]! - px;
        dy = pts[pi + 3]! - py;
      } else if (i === count - 1) {
        dx = px - pts[pi - 2]!;
        dy = py - pts[pi - 1]!;
      } else {
        dx = pts[pi + 2]! - pts[pi - 2]!;
        dy = pts[pi + 3]! - pts[pi - 1]!;
      }
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) {
        dx = 1;
        dy = 0;
      } else {
        dx /= len;
        dy /= len;
      }
      const hw = halfWidths[i]!;
      let cx = px;
      let cy = py;
      if (i === 0) {
        cx -= dx * hw;
        cy -= dy * hw;
      } else if (i === count - 1) {
        cx += dx * hw;
        cy += dy * hw;
      }
      const ox = -dy * hw;
      const oy = dx * hw;
      const a = alphas[i]!;
      this.vert(cx + ox, cy + oy, r, g, b, a);
      this.vert(cx - ox, cy - oy, r, g, b, a);
    }
    for (let i = 0; i < count - 1; i++) {
      const q = base + i * 2;
      this.tri(q, q + 1, q + 2);
      this.tri(q + 1, q + 3, q + 2);
    }
    return true;
  }

  /** Filled ellipse as a triangle fan (center + perimeter). */
  pushEllipseDisc(cx: number, cy: number, rx: number, ry: number, color: number, alpha: number, seg = 20): boolean {
    if (!this.canFit(seg + 1, seg * 3)) return false;
    const r = ((color >> 16) & 255) / 255;
    const g = ((color >> 8) & 255) / 255;
    const b = (color & 255) / 255;
    const base = this.vertCount;
    const trig = unitCircleTrig(seg);
    this.vert(cx, cy, r, g, b, alpha);
    for (let i = 0; i < seg; i++) {
      this.vert(cx + trig.cos[i]! * rx, cy + trig.sin[i]! * ry, r, g, b, alpha);
    }
    for (let i = 0; i < seg; i++) {
      this.tri(base, base + 1 + i, base + 1 + ((i + 1) % seg));
    }
    return true;
  }

  /** Ellipse outline as an annulus ribbon of the given screen-space width. */
  pushEllipseRing(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    width: number,
    color: number,
    alpha: number,
    seg = 24,
  ): boolean {
    if (!this.canFit(seg * 2, seg * 6)) return false;
    const r = ((color >> 16) & 255) / 255;
    const g = ((color >> 8) & 255) / 255;
    const b = (color & 255) / 255;
    // Stroke is centered on the (rx, ry) path like Graphics ellipse().stroke:
    // outer/inner radii extend half the width to either side of the path.
    const orx = Math.max(0.5, rx + width * 0.5);
    const ory = Math.max(0.5, ry + width * 0.5);
    const irx = Math.max(0.05, rx - width * 0.5);
    const iry = Math.max(0.05, ry - width * 0.5);
    const base = this.vertCount;
    const trig = unitCircleTrig(seg);
    for (let i = 0; i < seg; i++) {
      const ca = trig.cos[i]!;
      const sa = trig.sin[i]!;
      this.vert(cx + ca * orx, cy + sa * ory, r, g, b, alpha);
      this.vert(cx + ca * irx, cy + sa * iry, r, g, b, alpha);
    }
    for (let i = 0; i < seg; i++) {
      const q = base + i * 2;
      const n = base + ((i + 1) % seg) * 2;
      this.tri(q, q + 1, n);
      this.tri(q + 1, n + 1, n);
    }
    return true;
  }

  pushRect(cx: number, cy: number, w: number, h: number, color: number, alpha: number): boolean {
    const hw = w * 0.5;
    const hh = h * 0.5;
    return this.pushQuad(cx - hw, cy - hh, cx + hw, cy - hh, cx + hw, cy + hh, cx - hw, cy + hh, color, alpha);
  }

  /**
   * Tapered crescent in the world plane, projected to screen space exactly as
   * the former Graphics path did: outer arc forward, inner arc back with the
   * thickness tapered by sin^2 so both tips close to razor points.
   */
  pushCrescent(
    wx: number,
    wy: number,
    wz: number,
    angle: number,
    arcWidth: number,
    outerR: number,
    thickness: number,
    color: number,
    alpha: number,
  ): boolean {
    if (!this.canFit(CRESCENT_VERTS, CRESCENT_INDICES)) return false;
    const r = ((color >> 16) & 255) / 255;
    const g = ((color >> 8) & 255) / 255;
    const b = (color & 255) / 255;
    const halfArc = arcWidth * 0.5;
    const pt = this.pt;
    const base = this.vertCount;
    for (let s = 0; s <= CRESCENT_SEGS; s++) {
      const u = s / CRESCENT_SEGS;
      const ang = angle - halfArc + u * arcWidth;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      this.cresCos[s] = ca;
      this.cresSin[s] = sa;
      const tap = Math.sin(u * Math.PI);
      this.cresTaper[s] = tap * tap;
      worldToScreenInto(wx + ca * outerR, wy + sa * outerR, wz, pt);
      this.vert(pt.sx, pt.sy, r, g, b, alpha);
    }
    for (let s = 0; s <= CRESCENT_SEGS; s++) {
      const innerR = Math.max(4, outerR - thickness * this.cresTaper[s]!);
      worldToScreenInto(wx + this.cresCos[s]! * innerR, wy + this.cresSin[s]! * innerR, wz, pt);
      this.vert(pt.sx, pt.sy, r, g, b, alpha);
    }
    for (let s = 0; s < CRESCENT_SEGS; s++) {
      const o0 = base + s;
      const o1 = base + s + 1;
      const i0 = base + CRESCENT_POINTS + s;
      const i1 = i0 + 1;
      this.tri(o0, i0, i1);
      this.tri(o0, i1, o1);
    }
    return true;
  }
}
