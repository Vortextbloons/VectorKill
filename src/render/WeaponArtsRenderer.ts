import type { Graphics } from 'pixi.js';
import type { World } from '../engine/world/World';
import { linked } from '../data/weaponArts';
import { ISO_SCALE_X as X, ISO_SCALE_Y as Y, type ViewBounds } from './IsoMath';
import { circleVisible, segmentVisible } from './ViewCull';

function strand(g: Graphics, x: number, y: number, u: number, v: number, c: number, a: number, width = 1.5) {
  g.moveTo(x, y)
    .lineTo(u, v)
    .stroke({ color: c, width: width * 5, alpha: a * 0.12, cap: 'round' });
  g.moveTo(x, y)
    .lineTo(u, v)
    .stroke({ color: c, width: width * 2, alpha: a * 0.5, cap: 'round' });
  g.moveTo(x, y).lineTo(u, v).stroke({ color: 0xffffff, width, alpha: a, cap: 'round' });
}

export function drawWeaponArts(g: Graphics, w: World, view?: ViewBounds) {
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
    if (f.life <= 0) continue;
    const x = (f.x - f.y) * X,
      y = (f.x + f.y) * Y,
      a = Math.min(1, f.life * 4),
      u = (f.u - f.v) * X,
      v = (f.u + f.v) * Y;
    if (f.kind === 'anchor') {
      if (!view || circleVisible(view, x, y, 40)) {
        g.ellipse(x, y, 8, 4).stroke({ color: 0x34d399, width: 2, alpha: a });
        strand(g, x, y, x - 5, y - 21, 0x34d399, a);
      }
      for (let j = 0; j < i; j++) {
        const b = fields[j]!;
        if (!linked(f, b)) continue;
        const bx = (b.x - b.y) * X,
          by = (b.x + b.y) * Y;
        // Segment test keeps anchor links that cross the view alive.
        if (view && !segmentVisible(view, x, y - 7, bx, by - 7, 12)) continue;
        strand(
          g,
          x,
          y - 7,
          bx,
          by - 7,
          f.charge ? 0x60a5fa : 0x34d399,
          Math.min(a, b.life * 4) * (f.charge ? 1 : 0.55),
          f.charge ? 2 : 1,
        );
        if (f.charge) {
          const s = (t * 3 + i * 0.12) % 1;
          g.circle(x + (bx - x) * s, y + (by - y) * s - 7, 3).fill(0xe0f2fe);
        }
      }
    }
    if (f.kind === 'well' && (!view || circleVisible(view, x, y, 140))) {
      // Growth tracks elapsed time since spawn (maxLife - life), not a fixed
      // 2s life: stacked wells live longer than 2s and must never go negative.
      const grow = Math.max(0, Math.min(1, (f.maxLife - f.life) * 5, a));
      for (let arm = 0; arm < 3; arm++) {
        g.moveTo(x, y);
        for (let k = 1; k <= 32; k++) {
          const angle = t * 7 + arm * 2.094 - k * 0.16,
            r = grow * k * 4;
          g.lineTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r * 0.5);
        }
        g.stroke({ width: 2, color: 0xc084fc, alpha: a * 0.65 });
      }
      g.ellipse(x, y, 18 * grow, 10 * grow)
        .fill(0x100924)
        .stroke({ color: 0xddd6fe, width: 2, alpha: a });
    }
    if (f.kind === 'clone' && (!view || circleVisible(view, x, y - 28, 52))) {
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
