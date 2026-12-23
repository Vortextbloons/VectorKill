import type { Graphics } from 'pixi.js';
import type { World } from '../engine/world/World';
import { linked } from '../data/weaponArts';
import { ISO_SCALE_X as X, ISO_SCALE_Y as Y, type ViewBounds } from './IsoMath';
import { circleVisible, segmentVisible } from './ViewCull';
import type { VfxBatch } from './VfxBatch';

function strand(g: Graphics, x: number, y: number, u: number, v: number, c: number, a: number, width = 1.5, halo = true) {
  if (halo) {
    g.moveTo(x, y)
      .lineTo(u, v)
      .stroke({ color: c, width: width * 5, alpha: a * 0.12, cap: 'round' });
  }
  g.moveTo(x, y)
    .lineTo(u, v)
    .stroke({ color: c, width: width * 2, alpha: a * 0.5, cap: 'round' });
  g.moveTo(x, y).lineTo(u, v).stroke({ color: 0xffffff, width, alpha: a, cap: 'round' });
}

// Gravity Well spiral geometry: center + 32 steps, arms 2.094 rad apart (the
// original literals). Canonical per-step offsets are tabled once at load; each
// well then only rotates/scales one reusable arm table by its base angle.
const WELL_STEPS = 32;
const WELL_POINTS = WELL_STEPS + 1;
const WELL_ARM_COUNT = 3;
const WELL_ARM_STEP = 2.094;
// Live anchor scratch capacity matches WeaponArts' fixed 128-slot field pool.
const MAX_ART_FIELDS = 128;
const wellPointCos = new Float32Array(WELL_POINTS);
const wellPointSin = new Float32Array(WELL_POINTS);
const wellPointHalfCos = new Float32Array(WELL_POINTS);
const wellPointHalfSin = new Float32Array(WELL_POINTS);
for (let k = 0; k < WELL_POINTS; k++) {
  const a = k * 0.16,
    c = Math.cos(a),
    s = Math.sin(a),
    r = k * 4;
  wellPointCos[k] = c * r;
  wellPointSin[k] = s * r;
  wellPointHalfCos[k] = c * r * 0.5;
  wellPointHalfSin[k] = s * r * 0.5;
}
const wellArmCos = new Float32Array(WELL_ARM_COUNT);
const wellArmSin = new Float32Array(WELL_ARM_COUNT);
for (let arm = 0; arm < WELL_ARM_COUNT; arm++) {
  wellArmCos[arm] = Math.cos(arm * WELL_ARM_STEP);
  wellArmSin[arm] = Math.sin(arm * WELL_ARM_STEP);
}

// Quality tiers arrive through the caller's trail cap: 3 low, 5 balanced, 8 ultra.
function artQuality(trailLimit: number): 0 | 1 | 2 {
  return trailLimit >= 8 ? 2 : trailLimit >= 5 ? 1 : 0;
}

/**
 * Weapon-art strands on the additive slash layer. Orbit wires, ink marks and
 * echo clones keep the Graphics path and emit at their original early point
 * in the frame (`drawGraphics`). Gravity Well spirals and Spirit Loom
 * anchors/links are instead pushed into the shared `VfxBatch` (the additive
 * slash mesh, same blend and layer slot as the Graphics they replace) by
 * `drawFields`, which the caller invokes only after every original slash
 * consumer (projectiles, trails, lightning, sky arrows) has pushed — those
 * pushes do not check success, so field primitives must never consume their
 * capacity first. Each field primitive falls back to its original Graphics
 * draw whole when the remaining batch is full, so nothing is ever silently
 * dropped or double-drawn.
 */
export class WeaponArtsRenderer {
  // Reusable spiral scratch: screen points plus constant per-point ribbon
  // half-width (stroke width 2) and alpha for the current well.
  private readonly spiralPts = new Float32Array(WELL_POINTS * 2);
  private readonly spiralHalfWidths = new Float32Array(WELL_POINTS).fill(1);
  private readonly spiralAlphas = new Float32Array(WELL_POINTS);
  // Compact live-anchor list (ascending field order) for pair-wise link
  // rendering; screen coords are projected once per anchor per frame.
  private readonly anchorSlots = new Int32Array(MAX_ART_FIELDS);
  private readonly anchorScreenX = new Float32Array(MAX_ART_FIELDS);
  private readonly anchorScreenY = new Float32Array(MAX_ART_FIELDS);

  /** Graphics-path artwork (orbit wires, ink marks, clones) at its original early frame position. */
  drawGraphics(g: Graphics, w: World, view?: ViewBounds, trailLimit = 5): void {
    const p = w.player,
      t = w.elapsedSeconds,
      px = (p.x - p.y) * X,
      py = (p.x + p.y) * Y - 24;
    const tier = artQuality(trailLimit);
    // Low quality or crowded scenes shed the faint outer halo only; cores and
    // telegraph geometry stay intact at every tier/density.
    const denseEntities =
      tier === 2
        ? w.activeProjectileCount > 360 || w.activeEnemyCount > 190
        : w.activeProjectileCount > 200 || w.activeEnemyCount > 130;
    const halo = tier > 0 && !denseEntities;
    for (let i = 0; i < w.activeProjectileCount; i++) {
      const q = w.projectiles[i]!;
      // Ground shadow is tested independently so it survives strand culling.
      if (q.z > 32) {
        const gx = (q.x - q.y) * X;
        const gy = (q.x + q.y) * Y;
        if (!view || circleVisible(view, gx, gy, 24)) {
          g.ellipse(gx, gy, 18, 7).fill({ color: 0x050913, alpha: 0.34 });
        }
      }
      if (!q.orbitActive || q.life > 1.5) continue;
      const x = (q.x - q.y) * X,
        y = (q.x + q.y) * Y - q.z;
      if (!view || segmentVisible(view, px, py, x, y, 16)) {
        strand(g, px, py, x, y, 0x22d3ee, Math.min(1, q.life * 5), 1.5, halo);
        const s = (t * 2) % 1;
        g.circle(px + (x - px) * s, py + (y - py) * s, 3).fill(0xcffafe);
      }
      if (!view || circleVisible(view, x, y + q.z, 24)) {
        g.ellipse(x, y + q.z, 19, 8).fill({ color: 0x080a12, alpha: 0.44 });
      }
    }
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.state !== 'alive' || (!e.ink && !e.launched)) continue;
      const x = (e.x - e.y) * X,
        y = (e.x + e.y) * Y;
      if (e.launched && (!view || circleVisible(view, x, y, 70 * (1 + 0.4 * e.airHits) + 10)))
        g.ellipse(x, y, 70 * (1 + 0.4 * e.airHits), 35 * (1 + 0.4 * e.airHits)).stroke({
          width: 1.3,
          color: 0x67e8f9,
          alpha: 0.42,
        });
      if (e.ink && (!view || circleVisible(view, x, y - e.z - 24, 64))) {
        const count = Math.min(5, Math.ceil(e.ink / w.computedWeaponStats.damage));
        for (let k = 0; k < count; k++) {
          const a = x + (k - (count - 1) / 2) * 4;
          strand(g, a - 4, y - e.z - 17, a + 4, y - e.z - 34, 0xff326b, 0.85, 1.3, halo);
        }
      }
    }
    const fields = w.arts.fields;
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i]!;
      if (f.kind !== 'clone' || f.life <= 0) continue;
      const x = (f.x - f.y) * X,
        y = (f.x + f.y) * Y,
        a = Math.min(1, f.life * 4);
      if (!view || circleVisible(view, x, y - 28, 52)) {
        const c = 0xa5b4fc,
          bob = Math.sin(t * 4 + i) * 2,
          dir = f.u >= f.v ? 1 : -1;
        g.ellipse(x, y, 18, 7).fill({ color: c, alpha: 0.26 * a });
        g.circle(x, y - 42 + bob, 7).fill({ color: c, alpha: a * 0.72 });
        g.moveTo(x - 11, y)
          .lineTo(x, y - 16)
          .lineTo(x + 11, y)
          .moveTo(x, y - 16)
          .lineTo(x, y - 34 + bob)
          .moveTo(x - 8 * dir, y - 25)
          .lineTo(x, y - 32 + bob)
          .lineTo(x + 17 * dir, y - 27)
          .stroke({ width: 4, color: c, alpha: a * 0.7, cap: 'round' });
        if (tier > 0) {
          g.moveTo(x + 13 * dir, y - 43)
            .quadraticCurveTo(x + 26 * dir, y - 27, x + 13 * dir, y - 11)
            .lineTo(x - 8 * dir, y - 25)
            .closePath()
            .stroke({ width: 1.6, color: 0xe0e7ff, alpha: a * 0.85 });
        }
      }
    }
  }

  /**
   * Batched field primitives (Spirit Loom anchors/links, Gravity Wells).
   * Emitted by the caller only after every original slash-batch consumer has
   * pushed, so fields can never starve unchecked projectile/trail/lightning/
   * sky-arrow pushes; whatever capacity remains is theirs, with whole-
   * primitive Graphics fallback on overflow.
   */
  drawFields(g: Graphics, b: VfxBatch, w: World, view?: ViewBounds, trailLimit = 5) {
    const t = w.elapsedSeconds;
    const fields = w.arts.fields;
    const tier = artQuality(trailLimit);
    // Live field counts choose decorative density once per frame so every
    // well/link in the frame uses the same complexity (no per-field popping).
    let liveAnchors = 0,
      liveWells = 0;
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i]!;
      if (f.life <= 0) continue;
      if (f.kind === 'anchor') liveAnchors++;
      else if (f.kind === 'well') liveWells++;
    }
    const linkHalo = tier > 0 && liveAnchors < (tier === 2 ? 48 : 32);
    const anchorRingSeg = tier === 0 || liveAnchors >= (tier === 2 ? 48 : 24) ? 12 : 20;
    let wellStride = tier === 0 ? 2 : 1;
    if (liveWells >= (tier === 2 ? 32 : 16)) wellStride = Math.max(wellStride, 2);
    if (liveWells >= 64) wellStride = 4;
    const wellDense = tier === 0 || liveWells >= (tier === 2 ? 64 : 48);
    const wellDiscSeg = wellDense ? 12 : 20;
    const wellRingSeg = wellDense ? 20 : 24;
    // Shared rotation base for every well this frame; arms fold their 2.094
    // offsets through the precomputed arm trig table.
    const wellBaseAngle = t * 7,
      wellBaseCos = Math.cos(wellBaseAngle),
      wellBaseSin = Math.sin(wellBaseAngle);
    let anchorCount = 0;
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i]!;
      if (f.life <= 0) continue;
      const x = (f.x - f.y) * X,
        y = (f.x + f.y) * Y,
        a = Math.min(1, f.life * 4);
      if (f.kind === 'anchor') {
        if (!view || circleVisible(view, x, y, 40)) {
          if (!b.pushEllipseRing(x, y, 8, 4, 2, 0x34d399, a, anchorRingSeg)) {
            g.ellipse(x, y, 8, 4).stroke({ color: 0x34d399, width: 2, alpha: a });
          }
          this.strandBatched(g, b, x, y, x - 5, y - 21, 0x34d399, a, 1.5, linkHalo);
        }
        // Prior live anchors in ascending slot order; screen coords cached once.
        for (let k = 0; k < anchorCount; k++) {
          const bField = fields[this.anchorSlots[k]!]!;
          if (!linked(f, bField)) continue;
          const bx = this.anchorScreenX[k]!,
            by = this.anchorScreenY[k]!;
          // Segment test keeps anchor links that cross the view alive.
          if (view && !segmentVisible(view, x, y - 7, bx, by - 7, 12)) continue;
          this.strandBatched(
            g,
            b,
            x,
            y - 7,
            bx,
            by - 7,
            f.charge ? 0x60a5fa : 0x34d399,
            Math.min(a, bField.life * 4) * (f.charge ? 1 : 0.55),
            f.charge ? 2 : 1,
            linkHalo,
          );
          if (f.charge) {
            const s = (t * 3 + i * 0.12) % 1;
            const dotX = x + (bx - x) * s,
              dotY = y + (by - y) * s - 7;
            if (!b.pushEllipseDisc(dotX, dotY, 3, 3, 0xe0f2fe, 1, 12)) {
              g.circle(dotX, dotY, 3).fill(0xe0f2fe);
            }
          }
        }
        this.anchorSlots[anchorCount] = i;
        this.anchorScreenX[anchorCount] = x;
        this.anchorScreenY[anchorCount] = y;
        anchorCount++;
      }
      if (f.kind === 'well' && (!view || circleVisible(view, x, y, 140))) {
        // Growth tracks elapsed time since spawn (maxLife - life), not a fixed
        // 2s life: stacked wells live longer than 2s and must never go negative.
        const grow = Math.max(0, Math.min(1, (f.maxLife - f.life) * 5, a));
        this.drawWell(
          g,
          b,
          x,
          y,
          grow,
          a,
          wellBaseCos,
          wellBaseSin,
          wellStride,
          wellDiscSeg,
          wellRingSeg,
        );
      }
    }
  }

  /** Optional halo/mid/white-core glow strand as thick-line quads, atomic against batch capacity. */
  private strandBatched(
    g: Graphics, b: VfxBatch,
    x: number, y: number, u: number, v: number,
    c: number, a: number, width = 1.5, halo = true,
  ): void {
    // 2/3 quads = 8/12 verts, 12/18 indices; pre-check so a near-full batch
    // takes the intact Graphics strand instead of a partially drawn glow.
    const passes = halo ? 3 : 2;
    if (!b.canFit(passes * 4, passes * 6)) {
      strand(g, x, y, u, v, c, a, width, halo);
      return;
    }
    if (halo) b.pushThickLine(x, y, u, v, width * 5, c, a * 0.12);
    b.pushThickLine(x, y, u, v, width * 2, c, a * 0.5);
    b.pushThickLine(x, y, u, v, width, 0xffffff, a);
  }

  private drawWell(
    g: Graphics, b: VfxBatch, x: number, y: number, grow: number, a: number,
    baseCos: number, baseSin: number, stride: number, discSeg: number, ringSeg: number,
  ): void {
    // Zero growth collapses every spiral point and the center ellipse onto
    // the well origin: the Graphics original drew nothing visible there.
    if (grow <= 0) return;
    const alpha = a * 0.65;
    const count = WELL_STEPS / stride + 1;
    this.spiralAlphas.fill(alpha, 0, count);
    const pts = this.spiralPts;
    const widths = this.spiralHalfWidths;
    for (let arm = 0; arm < WELL_ARM_COUNT; arm++) {
      const armCos = baseCos * wellArmCos[arm]! - baseSin * wellArmSin[arm]!;
      const armSin = baseSin * wellArmCos[arm]! + baseCos * wellArmSin[arm]!;
      const gx = armCos * grow,
        gy = armSin * grow;
      pts[0] = x;
      pts[1] = y;
      let o = 2;
      for (let k = stride; k <= WELL_STEPS; k += stride) {
        // cos/sin(B - k*0.16) rotated from canonical arm offsets (y is iso 0.5).
        pts[o++] = x + gx * wellPointCos[k]! + gy * wellPointSin[k]!;
        pts[o++] = y + gy * wellPointHalfCos[k]! - gx * wellPointHalfSin[k]!;
      }
      if (!b.pushStrip(pts, 0, count, widths, this.spiralAlphas, 0xc084fc)) {
        g.moveTo(pts[0]!, pts[1]!);
        for (let j = 1; j < count; j++) g.lineTo(pts[j * 2]!, pts[j * 2 + 1]!);
        g.stroke({ width: 2, color: 0xc084fc, alpha });
      }
    }
    if (!b.pushEllipseDisc(x, y, 18 * grow, 10 * grow, 0x100924, 1, discSeg)) {
      g.ellipse(x, y, 18 * grow, 10 * grow).fill(0x100924);
    }
    if (!b.pushEllipseRing(x, y, 18 * grow, 10 * grow, 2, 0xddd6fe, a, ringSeg)) {
      g.ellipse(x, y, 18 * grow, 10 * grow).stroke({ color: 0xddd6fe, width: 2, alpha: a });
    }
  }
}
