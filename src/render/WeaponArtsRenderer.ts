import type { Graphics } from 'pixi.js';
import type { World } from '../engine/world/World';
import { linked } from '../data/weaponArts';
import { ISO_SCALE_X as X, ISO_SCALE_Y as Y, type ViewBounds } from './IsoMath';
import { circleVisible, segmentVisible } from './ViewCull';
import type { VfxBatch } from './VfxBatch';

function strand(g: Graphics, x: number, y: number, u: number, v: number, c: number, a: number, width = 1.5) {
  g.moveTo(x, y)
    .lineTo(u, v)
    .stroke({ color: c, width: width * 5, alpha: a * 0.12, cap: 'round' });
  g.moveTo(x, y)
    .lineTo(u, v)
    .stroke({ color: c, width: width * 2, alpha: a * 0.5, cap: 'round' });
  g.moveTo(x, y).lineTo(u, v).stroke({ color: 0xffffff, width, alpha: a, cap: 'round' });
}

// Gravity Well spiral geometry: center + 32 steps, arms 2.094 rad apart (the
// original literals). Per-step trig is tabled once at load; each arm then
// needs only its base cos/sin, with cos/sin(base - k*0.16) expanded per step.
const WELL_STEPS = 32;
const WELL_POINTS = WELL_STEPS + 1;
const WELL_ARM_STEP = 2.094;
const wellStepCos = new Float32Array(WELL_POINTS);
const wellStepSin = new Float32Array(WELL_POINTS);
for (let k = 0; k < WELL_POINTS; k++) {
  wellStepCos[k] = Math.cos(k * 0.16);
  wellStepSin[k] = Math.sin(k * 0.16);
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

  /** Graphics-path artwork (orbit wires, ink marks, clones) at its original early frame position. */
  drawGraphics(g: Graphics, w: World, view?: ViewBounds) {
    const p = w.player,
      t = w.elapsedSeconds,
      px = (p.x - p.y) * X,
      py = (p.x + p.y) * Y - 24;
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
        strand(g, px, py, x, y, 0x22d3ee, Math.min(1, q.life * 5));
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
          strand(g, a - 4, y - e.z - 17, a + 4, y - e.z - 34, 0xff326b, 0.85, 1.3);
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
        g.moveTo(x + 13 * dir, y - 43)
          .quadraticCurveTo(x + 26 * dir, y - 27, x + 13 * dir, y - 11)
          .lineTo(x - 8 * dir, y - 25)
          .closePath()
          .stroke({ width: 1.6, color: 0xe0e7ff, alpha: a * 0.85 });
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
  drawFields(g: Graphics, b: VfxBatch, w: World, view?: ViewBounds) {
    const t = w.elapsedSeconds;
    const fields = w.arts.fields;
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i]!;
      if (f.life <= 0) continue;
      const x = (f.x - f.y) * X,
        y = (f.x + f.y) * Y,
        a = Math.min(1, f.life * 4);
      if (f.kind === 'anchor') {
        if (!view || circleVisible(view, x, y, 40)) {
          if (!b.pushEllipseRing(x, y, 8, 4, 2, 0x34d399, a, 20)) {
            g.ellipse(x, y, 8, 4).stroke({ color: 0x34d399, width: 2, alpha: a });
          }
          this.strandBatched(g, b, x, y, x - 5, y - 21, 0x34d399, a);
        }
        for (let j = 0; j < i; j++) {
          const bField = fields[j]!;
          if (!linked(f, bField)) continue;
          const bx = (bField.x - bField.y) * X,
            by = (bField.x + bField.y) * Y;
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
      }
      if (f.kind === 'well' && (!view || circleVisible(view, x, y, 140))) {
        // Growth tracks elapsed time since spawn (maxLife - life), not a fixed
        // 2s life: stacked wells live longer than 2s and must never go negative.
        const grow = Math.max(0, Math.min(1, (f.maxLife - f.life) * 5, a));
        this.drawWell(g, b, x, y, grow, a, t);
      }
    }
  }

  /** Three-pass glow strand (halo/mid/white core) as thick-line quads, atomic against batch capacity. */
  private strandBatched(
    g: Graphics, b: VfxBatch,
    x: number, y: number, u: number, v: number,
    c: number, a: number, width = 1.5,
  ): void {
    // 3 quads = 12 verts / 18 indices; pre-check so a near-full batch takes the
    // intact Graphics strand instead of a partially drawn glow.
    if (!b.canFit(12, 18)) {
      strand(g, x, y, u, v, c, a, width);
      return;
    }
    b.pushThickLine(x, y, u, v, width * 5, c, a * 0.12);
    b.pushThickLine(x, y, u, v, width * 2, c, a * 0.5);
    b.pushThickLine(x, y, u, v, width, 0xffffff, a);
  }

  private drawWell(g: Graphics, b: VfxBatch, x: number, y: number, grow: number, a: number, t: number): void {
    // Zero growth collapses every spiral point and the center ellipse onto
    // the well origin: the Graphics original drew nothing visible there.
    if (grow <= 0) return;
    const alpha = a * 0.65;
    this.spiralAlphas.fill(alpha);
    const pts = this.spiralPts;
    for (let arm = 0; arm < 3; arm++) {
      const base = t * 7 + arm * WELL_ARM_STEP;
      const baseCos = Math.cos(base);
      const baseSin = Math.sin(base);
      pts[0] = x;
      pts[1] = y;
      for (let k = 1; k <= WELL_STEPS; k++) {
        const ck = wellStepCos[k]!;
        const sk = wellStepSin[k]!;
        const r = grow * k * 4;
        // cos/sin(base - k*0.16) via angle subtraction on the tabled step trig.
        pts[k * 2] = x + (baseCos * ck + baseSin * sk) * r;
        pts[k * 2 + 1] = y + (baseSin * ck - baseCos * sk) * r * 0.5;
      }
      if (!b.pushStrip(pts, 0, WELL_POINTS, this.spiralHalfWidths, this.spiralAlphas, 0xc084fc)) {
        g.moveTo(pts[0]!, pts[1]!);
        for (let k = 1; k <= WELL_STEPS; k++) g.lineTo(pts[k * 2]!, pts[k * 2 + 1]!);
        g.stroke({ width: 2, color: 0xc084fc, alpha });
      }
    }
    if (!b.pushEllipseDisc(x, y, 18 * grow, 10 * grow, 0x100924, 1, 20)) {
      g.ellipse(x, y, 18 * grow, 10 * grow).fill(0x100924);
    }
    if (!b.pushEllipseRing(x, y, 18 * grow, 10 * grow, 2, 0xddd6fe, a, 24)) {
      g.ellipse(x, y, 18 * grow, 10 * grow).stroke({ color: 0xddd6fe, width: 2, alpha: a });
    }
  }
}
