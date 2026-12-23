import type { Graphics } from 'pixi.js';
import type { World } from '../engine/world/World';
import { ThrusterMaul } from '../data/weapons/thrusterMaul';
import { ISO_SCALE_X, ISO_SCALE_Y, type ViewBounds } from './IsoMath';
import { circleVisible, segmentVisible } from './ViewCull';

const orange = 0xff741b,
  gold = 0xffd166,
  iron = 0x141d2b,
  slag = 0xff5a1f,
  redline = 0xff5252;

const DETAIL_FULL = 2;
const DETAIL_COMPACT = 1;
const DETAIL_MINIMAL = 0;

// 36-step unit circle for Bastion ring ticks (rotated by one base cos/sin).
const RING_STEPS = 36;
const RING_COS = new Float32Array(RING_STEPS);
const RING_SIN = new Float32Array(RING_STEPS);
for (let i = 0; i < RING_STEPS; i++) {
  const a = (i * Math.PI) / 18;
  RING_COS[i] = Math.cos(a);
  RING_SIN[i] = Math.sin(a);
}

export function drawMaul(
  g: Graphics,
  x: number,
  y: number,
  angle: number,
  side: number,
  thrust: number,
  heat: number,
  t: number,
  length = 31,
) {
  drawMaulDetailed(g, x, y, angle, side, thrust, heat, t, length, DETAIL_FULL);
}

function drawMaulDetailed(
  g: Graphics,
  x: number,
  y: number,
  angle: number,
  side: number,
  thrust: number,
  heat: number,
  t: number,
  length: number,
  detail: number,
) {
  const u = Math.cos(angle),
    v = Math.sin(angle);
  const hx = x + u * length,
    hy = y + v * length;
  const nx = -v * side,
    ny = u * side;
  const glow = heat >= 1 ? 0xfff7d3 : heat >= 0.75 ? gold : orange;
  g.moveTo(x - 16 * u, y - 16 * v)
    .lineTo(hx, hy)
    .stroke({ width: 6, color: iron, cap: 'round' });
  g.moveTo(x - 16 * u, y - 16 * v)
    .lineTo(hx, hy)
    .stroke({ width: 2.6, color: 0x94a3b8 });
  if (detail > DETAIL_MINIMAL) {
    const gripStep = detail === DETAIL_FULL ? 6 : 12;
    for (let i = 5; i < length - 8; i += gripStep) {
      g.moveTo(x + i * u, y + i * v)
        .lineTo(x + (i + 3) * u, y + (i + 3) * v)
        .stroke({ width: 5, color: 0x263548 });
    }
  }
  const tail = 15 + (thrust * 34 + heat * 7) * (0.9 + 0.1 * Math.sin(t * 65));
  g.moveTo(hx - nx * 11 + u * 6, hy - ny * 11 + v * 6)
    .lineTo(hx - nx * tail, hy - ny * tail)
    .lineTo(hx - nx * 11 - u * 6, hy - ny * 11 - v * 6)
    .closePath()
    .fill({ color: orange, alpha: 0.85 });
  g.moveTo(hx - nx * 11, hy - ny * 11)
    .lineTo(hx - nx * tail * 0.8, hy - ny * tail * 0.8)
    .stroke({ color: 0xfff4bb, width: 3 });
  // Layer transverse strokes so the anvil, striking face and nozzle rotate as one piece.
  g.moveTo(hx - nx * 13, hy - ny * 13)
    .lineTo(hx + nx * 13, hy + ny * 13)
    .stroke({ width: 19, color: iron });
  g.moveTo(hx - nx * 10, hy - ny * 10)
    .lineTo(hx + nx * 9, hy + ny * 9)
    .stroke({ width: 15, color: 0x52637a });
  if (detail > DETAIL_MINIMAL) {
    g.moveTo(hx - nx * 8 + u * 6, hy - ny * 8 + v * 6)
      .lineTo(hx + nx * 8 + u * 6, hy + ny * 8 + v * 6)
      .stroke({ width: 2, color: 0xb9cad8 });
  }
  for (let i = -1; i <= 1; i += 2) {
    const a = hx + nx * 12 * i,
      b = hy + ny * 12 * i;
    if (detail === DETAIL_FULL) {
      g.moveTo(a - u * 11, b - v * 11)
        .lineTo(a + u * 11, b + v * 11)
        .stroke({ width: 6, color: iron });
    }
    g.moveTo(a - u * 9, b - v * 9)
      .lineTo(a + u * 9, b + v * 9)
      .stroke({ width: 2.8, color: glow });
  }
  if (detail > DETAIL_MINIMAL) g.circle(hx, hy, 10 + heat * 6).fill({ color: orange, alpha: 0.21 });
  g.circle(hx, hy, 6).fill(iron).stroke({ width: 1.5, color: glow });
  g.circle(hx, hy, 3.6).fill(glow);
  if (detail > DETAIL_MINIMAL) g.circle(hx, hy, 1.8).fill(0xfff8df);
}

export function drawForge(g: Graphics, w: World, view?: ViewBounds) {
  const m = w.weaponBehavior;
  if (!(m instanceof ThrusterMaul)) return;
  const t = w.elapsedSeconds;
  const p = w.player;
  let activeFields = 0;
  for (let i = 0; i < m.fields.length; i++) if (m.fields[i]!.life > 0) activeFields++;
  // Density-adaptive decoration: swipe/pool telegraphs stay complete, while
  // hatching, glow layers, and ornamental ticks thin out under heavy load.
  const density = activeFields + w.activeEnemyCount;
  const detail = density > 80 ? DETAIL_MINIMAL : density > 24 ? DETAIL_COMPACT : DETAIL_FULL;
  const px = (p.x - p.y) * ISO_SCALE_X,
    py = (p.x + p.y) * ISO_SCALE_Y;
  // Meltdown Redline & Overpressure pulsing heat aura around Raigo
  const auraHeat = Math.max(m.currentRedlineHeat, m.currentOverpressure);
  if (auraHeat > 0) {
    const h = auraHeat;
    const pulse = 0.8 + 0.2 * Math.sin(t * (10 + h * 18));
    const ar = (34 + h * 28) * pulse;
    if (!view || circleVisible(view, px, py, ar + 10)) {
      g.ellipse(px, py, ar, ar * 0.5).stroke({
        width: 2 + h * 2.5,
        color: m.currentOverpressure > m.currentRedlineHeat ? gold : redline,
        alpha: 0.4 + h * 0.45,
      });
      if (detail > DETAIL_MINIMAL) {
        g.ellipse(px, py, ar * 0.72, ar * 0.36).stroke({ width: 1.5, color: 0xfff5cc, alpha: 0.25 + h * 0.4 });
      }
    }
  }
  // Tether Tow glowing steel cable linking Raigo to the anchor pillar/point
  const tether = m.getTetherAnchor();
  if (tether.active) {
    const ax = (tether.x - tether.y) * ISO_SCALE_X,
      ay = (tether.x + tether.y) * ISO_SCALE_Y;
    // Segment test (pad covers the anchor ellipse below the cable attach point).
    if (!view || segmentVisible(view, ax, ay - 22, px, py - 22, 40)) {
      g.moveTo(ax, ay - 22)
        .lineTo(px, py - 22)
        .stroke({ width: 7, color: orange, alpha: 0.42, cap: 'round' });
      g.moveTo(ax, ay - 22)
        .lineTo(px, py - 22)
        .stroke({ width: 2.5, color: 0xfff6d2, alpha: 0.95, cap: 'round' });
      if (!view || circleVisible(view, ax, ay - 12, 32)) {
        g.ellipse(ax, ay, 18, 9).stroke({ width: 2.5, color: gold, alpha: 0.9 });
        g.circle(ax, ay - 22, 8)
          .fill(gold)
          .stroke({ width: 2, color: iron });
      }
    }
  }
  // Home Run & Ricochet Maul batted enemy comet trails
  for (let i = 0; i < w.activeEnemyCount; i++) {
    const e = w.enemies[i]!;
    const bounces = e.maulBounces ?? 0;
    if ((!e.maulHomeRun && bounces <= 0) || (e.state === 'dying' && e.bounced)) continue;
    const spdSq = e.vx * e.vx + e.vy * e.vy;
    if (spdSq < 10000) continue;
    const spd = Math.sqrt(spdSq);
    const ex = (e.x - e.y) * ISO_SCALE_X,
      ey = (e.x + e.y) * ISO_SCALE_Y - e.z - 16;
    const ux = ((e.vx - e.vy) / spd) * ISO_SCALE_X;
    const uy = ((e.vx + e.vy) / spd) * ISO_SCALE_Y;
    const trailCol = bounces > 0 ? gold : orange;
    const tailLen = 36 + Math.min(28, bounces * 8);
    if (
      view &&
      !segmentVisible(view, ex, ey, ex - ux * tailLen, ey - uy * tailLen, 16) &&
      !circleVisible(view, ex, ey, e.radius + 10)
    )
      continue;
    if (detail > DETAIL_MINIMAL) {
      g.moveTo(ex, ey)
        .lineTo(ex - ux * tailLen, ey - uy * tailLen)
        .stroke({ width: 7, color: trailCol, alpha: 0.48, cap: 'round' });
    }
    g.moveTo(ex, ey)
      .lineTo(ex - ux * (tailLen * 0.6), ey - uy * (tailLen * 0.6))
      .stroke({ width: 3, color: 0xfff4c4, alpha: 0.88, cap: 'round' });
    g.ellipse(ex, ey, e.radius * 0.95, e.radius * 0.58).stroke({ width: 2, color: gold, alpha: 0.8 });
  }
  if (m.windingUp && p.dashTimer <= 0) {
    const r = m.swingReach(w),
      half = m.swingHalfAngle(w);
    if (!view || circleVisible(view, px, py, r * 1.202 + 64)) {
      if (m.isWorldBreakerSwing) {
        const px = (p.x - p.y) * ISO_SCALE_X,
          py = (p.x + p.y) * ISO_SCALE_Y - 2;
        const rx = r * Math.SQRT2 * ISO_SCALE_X;
        g.ellipse(px, py, rx, rx * 0.5)
          .fill({ color: orange, alpha: 0.14 })
          .stroke({ width: 2.2, color: gold, alpha: 0.85 });
      } else {
        // Highlight only the outer quarter where Perfect Impact will connect.
        for (let i = 0; i <= 33; i++) {
          const k = i <= 16 ? i : 33 - i;
          const a = p.attackPoseAngle + half * (k / 8 - 1);
          const radius = i <= 16 ? r : r * 0.75;
          const x = p.x + Math.cos(a) * radius,
            y = p.y + Math.sin(a) * radius;
          const sx = (x - y) * ISO_SCALE_X,
            sy = (x + y) * ISO_SCALE_Y - 2;
          if (i === 0) g.moveTo(sx, sy);
          else g.lineTo(sx, sy);
        }
        g.closePath().fill({ color: gold, alpha: 0.17 }).stroke({ width: 1.4, color: gold, alpha: 0.72 });
      }
      // Reverse Thrust: golden inward-pulling eddy around the sweet spot while winding up.
      const reverse = w.getMutationStacks('reverse_thrust');
      if (reverse > 0) {
        const cx =
          (p.x + Math.cos(p.attackPoseAngle) * r * 0.62 - (p.y + Math.sin(p.attackPoseAngle) * r * 0.62)) * ISO_SCALE_X;
        const cy =
          (p.x + Math.cos(p.attackPoseAngle) * r * 0.62 + p.y + Math.sin(p.attackPoseAngle) * r * 0.62) * ISO_SCALE_Y -
          3;
        const spin = t * 7;
        const baseR = 30 + Math.min(26, reverse * 4);
        for (let k = 0; k < 3; k++) {
          const a0 = spin + k * ((Math.PI * 2) / 3);
          for (let s = 0; s <= 6; s++) {
            const f = s / 6;
            const aa = a0 - f * 1.0;
            const rr = baseR * (1 - f * 0.62);
            const px2 = cx + Math.cos(aa) * rr;
            const py2 = cy + Math.sin(aa) * rr * 0.5;
            if (s === 0) g.moveTo(px2, py2);
            else g.lineTo(px2, py2);
          }
        }
        g.stroke({ width: 2.1, color: 0xffd166, alpha: 0.62, cap: 'round' });
      }
    }
  }
  if (p.dashTimer > 0) {
    const x = (p.x - p.y) * ISO_SCALE_X,
      y = (p.x + p.y) * ISO_SCALE_Y;
    const dx = p.dashDirX,
      dy = p.dashDirY;
    const u = (dx - dy) * ISO_SCALE_X,
      v = (dx + dy) * ISO_SCALE_Y;
    const boost = Math.min(1, p.dashSpeed / p.abilities[0].params.dashSpeed);
    const pulse = 0.7 + Math.sin(t * 28) * 0.2;
    if (!view || circleVisible(view, x, y, 240)) {
      // Parallel exhaust plumes sit to either side of the dash axis in world space.
      for (let sign = -1; sign <= 1; sign += 2) {
        const sx = x - sign * (dx + dy) * 12 * ISO_SCALE_X;
        const sy = y + sign * (dx - dy) * 12 * ISO_SCALE_Y - 19;
        const length = 15 + boost * (46 + pulse * 32);
        g.moveTo(sx, sy)
          .lineTo(sx - u * length, sy - v * length)
          .stroke({ width: 10, color: orange, alpha: pulse * 0.41, cap: 'round' });
        g.moveTo(sx, sy)
          .lineTo(sx - u * length * 0.73, sy - v * length * 0.73)
          .stroke({ width: 3, color: gold, alpha: pulse, cap: 'round' });
        if (detail > DETAIL_MINIMAL) {
          const ax = sx + u * 57,
            ay = sy + v * 57 + 17;
          g.moveTo(ax, ay)
            .lineTo(ax - u * 17 - sign * (dx + dy) * 10, ay - v * 17 + sign * (dx - dy) * 5)
            .stroke({ width: 2.5, color: gold, alpha: pulse });
        }
      }
    }
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.ramId !== m.getRamId() || (e.ramSlot ?? -1) < 0 || e.state !== 'alive') continue;
      const cx = (e.x - e.y) * ISO_SCALE_X,
        cy = (e.x + e.y) * ISO_SCALE_Y;
      if (view && !circleVisible(view, cx, cy, e.radius * 1.45 + 24)) continue;
      g.ellipse(cx, cy, e.radius * 1.45, e.radius * 0.72).stroke({ width: 2, color: gold, alpha: pulse });
      for (let sign = -1; sign <= 1; sign += 2) {
        const edge = cx + sign * (e.radius + pulse * 5);
        g.moveTo(edge - sign * 7, cy - 39)
          .lineTo(edge, cy - 39)
          .lineTo(edge, cy - 16)
          .lineTo(edge - sign * 7, cy - 16)
          .stroke({ width: 2.5, color: gold, alpha: pulse });
      }
    }
  }
  if (m.bastionTime > 0 && m.getBastionMode() !== 'conveyor') {
    const x = (m.bastionX - m.bastionY) * ISO_SCALE_X,
      y = (m.bastionX + m.bastionY) * ISO_SCALE_Y;
    // Project the world circle onto the two diagonal isometric axes.
    const r = m.bastionRadius * Math.SQRT2 * ISO_SCALE_X,
      h = r * 0.5;
    const a = Math.min(1, m.bastionTime * 4);
    const isPit = m.getBastionMode() === 'pit';
    if (!view || circleVisible(view, x, y, r + 48)) {
      g.ellipse(x, y, r, h)
        .fill({ color: isPit ? 0x5c1808 : orange, alpha: (isPit ? 0.28 : 0.075) * a })
        .stroke({ color: isPit ? slag : orange, width: isPit ? 12 : 8, alpha: 0.28 * a });
      if (isPit) {
        g.ellipse(x, y, r * 0.72, h * 0.72).fill({ color: 0x1a0906, alpha: 0.34 * a });
        g.ellipse(x, y, r * 0.52, h * 0.52).stroke({ color: slag, width: 2, alpha: 0.55 * a });
      }
      g.ellipse(x, y, r, h).stroke({ color: gold, width: isPit ? 3.5 : 2.2, alpha: 0.94 * a });
      g.ellipse(x, y, r * 0.91, h * 0.91).stroke({ color: orange, width: 1, alpha: 0.8 * a });
      const thunder = w.hasSkill('r_ab2_2a') || isPit;
      const tickCount = detail === DETAIL_FULL ? RING_STEPS : detail === DETAIL_COMPACT ? 18 : 12;
      const tickStride = RING_STEPS / tickCount;
      const rotBase = t * 0.36;
      const rotCos = Math.cos(rotBase);
      const rotSin = Math.sin(rotBase);
      for (let i = 0; i < tickCount; i++) {
        const idx = i * tickStride;
        const c = RING_COS[idx]!,
          s = RING_SIN[idx]!;
        const u = (rotCos * c - rotSin * s) * r;
        const v = (rotSin * c + rotCos * s) * h;
        const big = i % 3 === 0;
        const inner = big ? 0.83 : 0.94;
        g.moveTo(x + u * inner, y + v * inner)
          .lineTo(x + u, y + v)
          .stroke({ width: big ? 4 : 1.5, color: big ? gold : orange, alpha: a });
        if (big) {
          if (detail > DETAIL_MINIMAL) {
            g.moveTo(x + u * 0.8, y + v * 0.8)
              .lineTo(x + u * 0.63 - v * 0.1, y + v * 0.63 + u * 0.025)
              .lineTo(x + u * 0.51, y + v * 0.51)
              .stroke({ width: 1.5, color: orange, alpha: a * 0.6 });
          }
          const z = (thunder ? 32 : 13) + 9 * Math.sin(idx + t * 6);
          g.moveTo(x + u, y + v)
            .lineTo(x + u, y + v - z)
            .stroke({ width: thunder ? 3.4 : 3, color: thunder ? gold : orange, alpha: a * (thunder ? 0.72 : 0.5) });
        }
      }
    }
  }
  for (let i = 0; i < m.fields.length; i++) {
    const f = m.fields[i]!;
    if (f.life <= 0) continue;
    const x = (f.x - f.y) * ISO_SCALE_X,
      y = (f.x + f.y) * ISO_SCALE_Y;
    const u = f.life / f.duration;
    // Per-field conservative cull (thrown maul/harpoon chains are segment-tested
    // in their branch so a cable crossing the view is never dropped).
    if (view && f.kind !== 'thrown_maul' && f.kind !== 'harpoon') {
      let fieldPad = f.radius * 1.3 + 64;
      if (f.kind === 'charge') fieldPad += f.target?.z ?? 0;
      else if (f.kind === 'conveyor') fieldPad = Math.hypot(f.radius, f.aux) * 1.202 + 24;
      if (!circleVisible(view, x, y, fieldPad)) continue;
    }
    if (f.kind === 'monolith') {
      const r = f.radius * 1.1;
      const h = 44 + 14 * Math.min(1, u * 4);
      const fade = Math.min(1, u * 3);
      g.ellipse(x, y, r * 1.1, r * 0.55).fill({ color: iron, alpha: 0.48 * fade });
      g.ellipse(x, y, r, r * 0.5)
        .fill({ color: 0x2b1510, alpha: 0.95 * fade })
        .stroke({ width: 2.2, color: slag, alpha: 0.9 * fade });
      // Tapered slag column rising from z = 0
      g.moveTo(x - r * 0.82, y)
        .lineTo(x - r * 0.52, y - h)
        .lineTo(x + r * 0.52, y - h)
        .lineTo(x + r * 0.82, y)
        .closePath()
        .fill({ color: 0x3b221e, alpha: 0.96 * fade })
        .stroke({ width: 2.2, color: iron, alpha: fade });
      // Glowing molten cracks & cap
      g.moveTo(x - r * 0.2, y - h * 0.1)
        .lineTo(x + r * 0.08, y - h * 0.52)
        .lineTo(x - r * 0.18, y - h * 0.88)
        .stroke({ width: 2.6, color: gold, alpha: 0.92 * fade });
      if (detail > DETAIL_MINIMAL) {
        g.moveTo(x + r * 0.35, y - h * 0.15)
          .lineTo(x + r * 0.12, y - h * 0.6)
          .stroke({ width: 2, color: slag, alpha: 0.85 * fade });
      }
      g.ellipse(x, y - h, r * 0.52, r * 0.24)
        .fill({ color: slag, alpha: 0.9 * fade })
        .stroke({ width: 1.6, color: 0xfff5cc, alpha: fade });
      continue;
    }
    if (f.kind === 'thrown_maul' || f.kind === 'harpoon') {
      const z = 22;
      const isHarpoon = f.kind === 'harpoon';
      // Glowing rocket chain back to Raigo (segment test keeps crossing chains)
      if (!view || segmentVisible(view, px, py - z, x, y - z, 90)) {
        g.moveTo(px, py - z)
          .lineTo(x, y - z)
          .stroke({ width: isHarpoon ? 6 : 5, color: orange, alpha: 0.38, cap: 'round' });
        g.moveTo(px, py - z)
          .lineTo(x, y - z)
          .stroke({ width: 2, color: 0xfff4c4, alpha: 0.9, cap: 'round' });
        if (!view || circleVisible(view, x, y - z, 60)) {
          g.ellipse(x, y, 18, 9).fill({ color: iron, alpha: 0.4 });
          const spin = f.kind === 'thrown_maul' ? t * 26 : f.angle;
          drawMaulDetailed(g, x, y - z, spin, 1, 1, 1, t, isHarpoon ? 36 : 30, detail);
        }
      }
      continue;
    }
    if (f.kind === 'conveyor') {
      const dx = Math.cos(f.angle),
        dy = Math.sin(f.angle);
      const nx = -dy,
        ny = dx;
      const hl = f.radius,
        hw = f.aux;
      const fade = Math.min(1, u * 4);
      // Project the field's local axes once; corners/chevrons stay allocation-free.
      const ox = x,
        oy = y;
      const ax = (dx - dy) * ISO_SCALE_X,
        ay = (dx + dy) * ISO_SCALE_Y;
      const bx = (nx - ny) * ISO_SCALE_X,
        by = (nx + ny) * ISO_SCALE_Y;
      const c0x = ox - hl * ax - hw * bx,
        c0y = oy - hl * ay - hw * by;
      const c1x = ox + hl * ax - hw * bx,
        c1y = oy + hl * ay - hw * by;
      const c2x = ox + hl * ax + hw * bx,
        c2y = oy + hl * ay + hw * by;
      const c3x = ox - hl * ax + hw * bx,
        c3y = oy - hl * ay + hw * by;
      g.moveTo(c0x, c0y)
        .lineTo(c1x, c1y)
        .lineTo(c2x, c2y)
        .lineTo(c3x, c3y)
        .closePath()
        .fill({ color: 0x26140c, alpha: 0.55 * fade })
        .stroke({ width: 3, color: gold, alpha: 0.9 * fade });
      // Scrolling directional chevrons inside the magnetic belt
      const count = detail === DETAIL_FULL ? 6 : detail === DETAIL_COMPACT ? 4 : 2;
      const side = hw * 0.62;
      for (let c = 0; c < count; c++) {
        const frac = ((c / count + t * 0.85) % 1) * 2 - 1;
        const along = frac * hl * 0.9;
        const left = along - 18;
        const mid = along + 16;
        g.moveTo(ox + left * ax - side * bx, oy + left * ay - side * by)
          .lineTo(ox + mid * ax, oy + mid * ay)
          .lineTo(ox + left * ax + side * bx, oy + left * ay + side * by)
          .stroke({ width: 3, color: c % 2 === 0 ? gold : orange, alpha: 0.78 * fade });
      }
      continue;
    }
    if (f.kind === 'slag') {
      const r = f.radius * 1.18;
      const fade = Math.min(1, u * 3);
      g.ellipse(x, y, r, r * 0.5)
        .fill({ color: 0x3b1206, alpha: 0.48 * fade })
        .stroke({ width: 1.8, color: slag, alpha: 0.72 * fade });
      // Cracked molten magma veins across the pool.
      const veins = detail === DETAIL_FULL ? 4 : detail === DETAIL_COMPACT ? 3 : 2;
      for (let v = 0; v < veins; v++) {
        const a = f.angle + v * 1.57 + 0.3;
        g.moveTo(x, y)
          .lineTo(x + Math.cos(a) * r * 0.42, y + Math.sin(a) * r * 0.21)
          .lineTo(x + Math.cos(a + 0.28) * r * 0.82, y + Math.sin(a + 0.28) * r * 0.41)
          .stroke({ width: 2.0, color: v % 2 === 0 ? gold : slag, alpha: 0.78 * fade });
      }
      const bubble = 4 + 3 * Math.sin(t * 9 + i);
      g.circle(x + Math.cos(i + t * 2) * r * 0.35, y + Math.sin(i + t * 2) * r * 0.16, bubble).fill({
        color: 0xffc864,
        alpha: 0.65 * fade,
      });
      continue;
    }
    if (f.kind === 'slipstream') {
      const r = f.radius * 1.1;
      const fade = Math.min(1, u * 3);
      g.ellipse(x, y, r, r * 0.5)
        .fill({ color: orange, alpha: 0.18 * fade })
        .stroke({ width: 1.6, color: gold, alpha: 0.42 * fade });
      // Directional rocket-exhaust chevron streaks along the slipstream.
      const chevrons = detail === DETAIL_FULL ? 3 : detail === DETAIL_COMPACT ? 2 : 1;
      for (let c = 0; c < chevrons; c++) {
        const cx = x + (c - (chevrons - 1) * 0.5) * r * 0.38;
        g.moveTo(cx - 6, y - 5)
          .lineTo(cx + 5, y)
          .lineTo(cx - 6, y + 5)
          .stroke({ width: 2.2, color: gold, alpha: 0.62 * fade, cap: 'round', join: 'round' });
      }
      continue;
    }
    if (f.kind === 'slag_orb') {
      const z = 24 + 5 * Math.sin(t * 6 + i);
      g.ellipse(x, y, 12, 6).fill({ color: iron, alpha: 0.42 });
      if (detail > DETAIL_MINIMAL) g.circle(x, y - z, 15).fill({ color: slag, alpha: 0.26 });
      g.circle(x, y - z, 10).stroke({ width: 1.8, color: gold, alpha: 0.85 });
      g.circle(x, y - z, 6.5)
        .fill(slag)
        .stroke({ width: 1.4, color: 0xfff5cc });
      continue;
    }
    if (f.kind === 'shrapnel' || f.kind === 'ember') {
      const z = f.kind === 'ember' ? 22 : 20;
      const a = Math.cos(f.angle),
        b = Math.sin(f.angle);
      const len = f.kind === 'shrapnel' ? 30 : 24;
      const col = f.kind === 'shrapnel' ? slag : gold;
      if (detail > DETAIL_MINIMAL) {
        g.moveTo(x, y - z)
          .lineTo(x - (a - b) * len, y - z - (a + b) * (len * 0.5))
          .stroke({ color: orange, width: 6, alpha: 0.68, cap: 'round' });
      }
      g.moveTo(x, y - z)
        .lineTo(x - (a - b) * len * 0.55, y - z - (a + b) * (len * 0.275))
        .stroke({ color: 0xfff6d2, width: 3, cap: 'round' });
      g.circle(x, y - z, f.kind === 'ember' ? 7 : 5)
        .fill(col)
        .stroke({ color: 0xfff9e4, width: 1.4 });
      continue;
    }
    if (f.kind === 'anvil_wave') {
      const expand = 1 - u;
      const rx = f.radius * Math.SQRT2 * ISO_SCALE_X * (0.2 + 0.8 * expand);
      g.ellipse(x, y, rx, rx * 0.5).stroke({ width: 4 * u + 1.5, color: gold, alpha: 0.85 * Math.min(1, u * 2) });
      continue;
    }
    if (f.kind === 'siphon') {
      const z = 18 + 6 * Math.sin(t * 14 + i);
      if (detail > DETAIL_MINIMAL) g.circle(x, y - z, 11).fill({ color: slag, alpha: 0.3 });
      g.circle(x, y - z, 5.5)
        .fill(gold)
        .stroke({ color: 0xfff8df, width: 1.5 });
      continue;
    }
    if (f.kind === 'flame' || f.kind === 'well') {
      const r = f.radius * 1.2;
      g.ellipse(x, y, r, r / 2).fill({
        color: f.kind === 'well' ? 0x903ec9 : orange,
        alpha: 0.15 * Math.min(1, u * 4),
      });
      continue;
    }
    if (f.kind === 'blast' && f.duration < 0.1) continue;
    const z = f.kind === 'charge' ? (f.target?.z ?? 0) + 24 : 10 + 3 * Math.sin(t * 7);
    g.ellipse(x, y, 11, 5).fill({ color: iron, alpha: 0.4 });
    if (f.kind !== 'scrap') {
      g.ellipse(x, y, f.radius, f.radius / 2).stroke({ width: 1.5, color: orange, alpha: 0.55 });
      g.ellipse(x, y, f.radius * u, (f.radius * u) / 2).stroke({ width: 2, color: gold, alpha: 0.75 });
    }
    const color = f.kind === 'scrap' ? 0x5eead4 : orange;
    if (detail > DETAIL_MINIMAL) g.circle(x, y - z, 10).fill({ color, alpha: 0.25 });
    g.circle(x, y - z, 4.5)
      .fill(color)
      .stroke({ color: 0xfff9e4, width: 1.4 });
  }
}
