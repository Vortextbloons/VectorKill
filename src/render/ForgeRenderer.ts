import type { Graphics } from 'pixi.js';
import type { World } from '../engine/world/World';
import { ThrusterMaul } from '../data/weapons/thrusterMaul';
import { ISO_SCALE_X, ISO_SCALE_Y } from './IsoMath';

const orange = 0xff741b, gold = 0xffd166, iron = 0x141d2b, slag = 0xff5a1f, redline = 0xff5252;

export function drawMaul(g: Graphics, x: number, y: number, angle: number, side: number,
  thrust: number, heat: number, t: number, length = 31) {
  const u = Math.cos(angle), v = Math.sin(angle);
  const hx = x + u * length, hy = y + v * length;
  const nx = -v * side, ny = u * side;
  const glow = heat >= 1 ? 0xfff7d3 : heat >= 0.75 ? gold : orange;
  g.moveTo(x - 16*u, y - 16*v).lineTo(hx, hy).stroke({ width: 6, color: iron, cap: 'round' });
  g.moveTo(x - 16*u, y - 16*v).lineTo(hx, hy).stroke({ width: 2.6, color: 0x94a3b8 });
  for (let i = 5; i < length - 8; i += 6) {
    g.moveTo(x + i*u, y + i*v).lineTo(x + (i+3)*u, y + (i+3)*v).stroke({ width: 5, color: 0x263548 });
  }
  const tail = 15 + (thrust * 34 + heat * 7) * (0.9 + 0.1 * Math.sin(t * 65));
  g.moveTo(hx - nx*11 + u*6, hy - ny*11 + v*6)
    .lineTo(hx - nx*tail, hy - ny*tail)
    .lineTo(hx - nx*11 - u*6, hy - ny*11 - v*6).closePath().fill({ color: orange, alpha: 0.85 });
  g.moveTo(hx - nx*11, hy - ny*11).lineTo(hx - nx*tail*0.8, hy - ny*tail*0.8)
    .stroke({ color: 0xfff4bb, width: 3 });
  // Layer transverse strokes so the anvil, striking face and nozzle rotate as one piece.
  g.moveTo(hx - nx*13, hy - ny*13).lineTo(hx + nx*13, hy + ny*13).stroke({ width: 19, color: iron });
  g.moveTo(hx - nx*10, hy - ny*10).lineTo(hx + nx*9, hy + ny*9).stroke({ width: 15, color: 0x52637a });
  g.moveTo(hx - nx*8 + u*6, hy - ny*8 + v*6).lineTo(hx + nx*8 + u*6, hy + ny*8 + v*6)
    .stroke({ width: 2, color: 0xb9cad8 });
  for (let i = -1; i <= 1; i += 2) {
    const a = hx + nx * 12 * i, b = hy + ny * 12 * i;
    g.moveTo(a - u*11, b - v*11).lineTo(a + u*11, b + v*11).stroke({ width: 6, color: iron });
    g.moveTo(a - u*9, b - v*9).lineTo(a + u*9, b + v*9).stroke({ width: 2.8, color: glow });
  }
  g.circle(hx, hy, 10 + heat*6).fill({ color: orange, alpha: 0.21 });
  g.circle(hx, hy, 6).fill(iron).stroke({ width: 1.5, color: glow });
  g.circle(hx, hy, 3.6).fill(glow);
  g.circle(hx, hy, 1.8).fill(0xfff8df);
}

export function drawForge(g: Graphics, w: World) {
  const m = w.weaponBehavior;
  if (!(m instanceof ThrusterMaul)) return;
  const t = w.elapsedSeconds;
  const p = w.player;
  // Meltdown Redline pulsing heat aura around Raigo
  if (m.currentRedlineHeat > 0) {
    const px = (p.x - p.y) * ISO_SCALE_X, py = (p.x + p.y) * ISO_SCALE_Y;
    const h = m.currentRedlineHeat;
    const pulse = 0.8 + 0.2 * Math.sin(t * (10 + h * 18));
    const ar = (34 + h * 26) * pulse;
    g.ellipse(px, py, ar, ar * 0.5).stroke({ width: 2 + h * 2.5, color: redline, alpha: 0.4 + h * 0.45 });
    g.ellipse(px, py, ar * 0.72, ar * 0.36).stroke({ width: 1.5, color: 0xfff5cc, alpha: 0.25 + h * 0.4 });
  }
  // Home Run batted enemy comet trails
  for (let i = 0; i < w.activeEnemyCount; i++) {
    const e = w.enemies[i]!;
    if (!e.maulHomeRun || e.state === 'dying' && e.bounced) continue;
    const spd = Math.hypot(e.vx, e.vy);
    if (spd < 100) continue;
    const ex = (e.x - e.y) * ISO_SCALE_X, ey = (e.x + e.y) * ISO_SCALE_Y - e.z - 16;
    const ux = ((e.vx - e.vy) / spd) * ISO_SCALE_X;
    const uy = ((e.vx + e.vy) / spd) * ISO_SCALE_Y;
    g.moveTo(ex, ey).lineTo(ex - ux * 42, ey - uy * 42).stroke({ width: 7, color: orange, alpha: 0.45, cap: 'round' });
    g.moveTo(ex, ey).lineTo(ex - ux * 26, ey - uy * 26).stroke({ width: 3, color: 0xfff4c4, alpha: 0.85, cap: 'round' });
    g.ellipse(ex, ey, e.radius * 0.9, e.radius * 0.55).stroke({ width: 2, color: gold, alpha: 0.75 });
  }
  if (m.windingUp && p.dashTimer <= 0) {
    const r = m.swingReach(w), half = m.swingHalfAngle(w);
    if (m.isWorldBreakerSwing) {
      const px = (p.x - p.y) * ISO_SCALE_X, py = (p.x + p.y) * ISO_SCALE_Y - 2;
      const rx = r * Math.SQRT2 * ISO_SCALE_X;
      g.ellipse(px, py, rx, rx * 0.5).fill({ color: orange, alpha: 0.14 }).stroke({ width: 2.2, color: gold, alpha: 0.85 });
    } else {
      // Highlight only the outer quarter where Perfect Impact will connect.
      for (let i = 0; i <= 33; i++) {
        const k = i <= 16 ? i : 33 - i;
        const a = p.attackPoseAngle + half * (k / 8 - 1);
        const radius = i <= 16 ? r : r * 0.75;
        const x = p.x + Math.cos(a) * radius, y = p.y + Math.sin(a) * radius;
        const sx = (x - y) * ISO_SCALE_X, sy = (x + y) * ISO_SCALE_Y - 2;
        if (i === 0) g.moveTo(sx, sy);
        else g.lineTo(sx, sy);
      }
      g.closePath().fill({ color: gold, alpha: 0.17 }).stroke({ width: 1.4, color: gold, alpha: 0.72 });
    }
  }
  if (p.dashTimer > 0) {
    const x = (p.x - p.y) * ISO_SCALE_X, y = (p.x + p.y) * ISO_SCALE_Y;
    const dx = p.dashDirX, dy = p.dashDirY;
    const u = (dx - dy) * ISO_SCALE_X, v = (dx + dy) * ISO_SCALE_Y;
    const boost = Math.min(1, p.dashSpeed / p.abilities[0].params.dashSpeed);
    const pulse = 0.7 + Math.sin(t * 28) * 0.2;
    // Parallel exhaust plumes sit to either side of the dash axis in world space.
    for (let sign = -1; sign <= 1; sign += 2) {
      const sx = x - sign * (dx + dy) * 12 * ISO_SCALE_X;
      const sy = y + sign * (dx - dy) * 12 * ISO_SCALE_Y - 19;
      const length = 15 + boost * (46 + pulse * 32);
      g.moveTo(sx, sy).lineTo(sx - u * length, sy - v * length)
        .stroke({ width: 10, color: orange, alpha: pulse * 0.41, cap: 'round' });
      g.moveTo(sx, sy).lineTo(sx - u * length * 0.73, sy - v * length * 0.73)
        .stroke({ width: 3, color: gold, alpha: pulse, cap: 'round' });
      const ax = sx + u * 57, ay = sy + v * 57 + 17;
      g.moveTo(ax, ay).lineTo(ax - u * 17 - sign * (dx + dy) * 10, ay - v * 17 + sign * (dx - dy) * 5)
        .stroke({ width: 2.5, color: gold, alpha: pulse });
    }
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.ramId !== m.getRamId() || (e.ramSlot ?? -1) < 0 || e.state !== 'alive') continue;
      const cx = (e.x - e.y) * ISO_SCALE_X, cy = (e.x + e.y) * ISO_SCALE_Y;
      g.ellipse(cx, cy, e.radius * 1.45, e.radius * 0.72).stroke({ width: 2, color: gold, alpha: pulse });
      for (let sign = -1; sign <= 1; sign += 2) {
        const edge = cx + sign * (e.radius + pulse * 5);
        g.moveTo(edge - sign * 7, cy - 39).lineTo(edge, cy - 39)
          .lineTo(edge, cy - 16).lineTo(edge - sign * 7, cy - 16)
          .stroke({ width: 2.5, color: gold, alpha: pulse });
      }
    }
  }
  if (m.bastionTime > 0) {
    const x = (m.bastionX - m.bastionY) * ISO_SCALE_X, y = (m.bastionX + m.bastionY) * ISO_SCALE_Y;
    // Project the world circle onto the two diagonal isometric axes.
    const r = m.bastionRadius * Math.SQRT2 * ISO_SCALE_X, h = r * 0.5;
    const a = Math.min(1, m.bastionTime * 4);
    g.ellipse(x, y, r, h).fill({ color: orange, alpha: 0.075*a }).stroke({ color: orange, width: 8, alpha: 0.22*a });
    g.ellipse(x, y, r, h).stroke({ color: gold, width: 2.2, alpha: 0.92*a });
    g.ellipse(x, y, r*0.91, h*0.91).stroke({ color: orange, width: 1, alpha: 0.8*a });
    const thunder = w.hasSkill('r_ab2_2a');
    for (let i = 0; i < 36; i++) {
      const angle = i * Math.PI / 18 + t*0.36;
      const u = Math.cos(angle)*r, v = Math.sin(angle)*h, big = i%3 === 0;
      const inner = big ? 0.83 : 0.94;
      g.moveTo(x + u*inner, y + v*inner).lineTo(x + u, y + v)
        .stroke({ width: big ? 4 : 1.5, color: big ? gold : orange, alpha: a });
      if (big) {
        g.moveTo(x + u*0.8, y + v*0.8).lineTo(x + u*0.63 - v*0.1, y + v*0.63 + u*0.025)
          .lineTo(x + u*0.51, y + v*0.51).stroke({ width: 1.5, color: orange, alpha: a*0.6 });
        const z = (thunder ? 32 : 13) + 9*Math.sin(i + t*6);
        g.moveTo(x + u, y + v).lineTo(x + u, y + v - z).stroke({ width: thunder ? 3.4 : 3, color: thunder ? gold : orange, alpha: a*(thunder ? 0.72 : 0.5) });
      }
    }
  }
  for (let i = 0; i < m.fields.length; i++) {
    const f = m.fields[i]!;
    if (f.life <= 0) continue;
    const x = (f.x - f.y)*ISO_SCALE_X, y = (f.x + f.y)*ISO_SCALE_Y;
    const u = f.life / f.duration;
    if (f.kind === 'echo') continue;
    if (f.kind === 'slag') {
      const r = f.radius * 1.18;
      const fade = Math.min(1, u * 3);
      g.ellipse(x, y, r, r * 0.5).fill({ color: slag, alpha: 0.24 * fade }).stroke({ width: 1.8, color: gold, alpha: 0.42 * fade });
      const bubble = 4 + 3 * Math.sin(t * 9 + i);
      g.circle(x + Math.cos(i + t * 2) * r * 0.35, y + Math.sin(i + t * 2) * r * 0.16, bubble).fill({ color: 0xffc864, alpha: 0.45 * fade });
      continue;
    }
    if (f.kind === 'slipstream') {
      const r = f.radius * 1.1;
      const fade = Math.min(1, u * 3);
      g.ellipse(x, y, r, r * 0.5).fill({ color: orange, alpha: 0.18 * fade }).stroke({ width: 1.6, color: gold, alpha: 0.36 * fade });
      continue;
    }
    if (f.kind === 'slag_orb') {
      const z = 24 + 5 * Math.sin(t * 6 + i);
      g.ellipse(x, y, 12, 6).fill({ color: iron, alpha: 0.42 });
      g.circle(x, y - z, 15).fill({ color: slag, alpha: 0.26 });
      g.circle(x, y - z, 10).stroke({ width: 1.8, color: gold, alpha: 0.85 });
      g.circle(x, y - z, 6.5).fill(slag).stroke({ width: 1.4, color: 0xfff5cc });
      continue;
    }
    if (f.kind === 'shrapnel' || f.kind === 'ember') {
      const z = f.kind === 'ember' ? 22 : 20;
      const a = Math.cos(f.angle), b = Math.sin(f.angle);
      const len = f.kind === 'shrapnel' ? 30 : 24;
      const col = f.kind === 'shrapnel' ? slag : gold;
      g.moveTo(x, y - z).lineTo(x - (a - b) * len, y - z - (a + b) * (len * 0.5)).stroke({ color: orange, width: 6, alpha: 0.68, cap: 'round' });
      g.moveTo(x, y - z).lineTo(x - (a - b) * len * 0.55, y - z - (a + b) * (len * 0.275)).stroke({ color: 0xfff6d2, width: 3, cap: 'round' });
      g.circle(x, y - z, f.kind === 'ember' ? 7 : 5).fill(col).stroke({ color: 0xfff9e4, width: 1.4 });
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
      g.circle(x, y - z, 11).fill({ color: slag, alpha: 0.3 });
      g.circle(x, y - z, 5.5).fill(gold).stroke({ color: 0xfff8df, width: 1.5 });
      continue;
    }
    if (f.kind === 'flame' || f.kind === 'well') {
      const r = f.radius * 1.2;
      g.ellipse(x, y, r, r/2).fill({ color: f.kind === 'well' ? 0x903ec9 : orange, alpha: 0.15 * Math.min(1,u*4) });
      continue;
    }
    if (f.kind === 'blast' && f.duration < 0.1) continue;
    const z = f.kind === 'hammer' ? u*110 : f.kind === 'rain' ? 120*4*u*(1-u) :
      f.kind === 'rocket' ? 24 : f.kind === 'charge' ? (f.target?.z ?? 0)+24 : 10 + 3*Math.sin(t*7);
    g.ellipse(x, y, 11, 5).fill({ color: iron, alpha: 0.4 });
    if (f.kind !== 'rocket' && f.kind !== 'scrap') {
      g.ellipse(x, y, f.radius, f.radius/2).stroke({ width: 1.5, color: orange, alpha: 0.55 });
      g.ellipse(x, y, f.radius*u, f.radius*u/2).stroke({ width: 2, color: gold, alpha: 0.75 });
    }
    if (f.kind === 'hammer') {
      drawMaul(g, x-24, y-z-20, 0, 1, 0.62, 1, t, 24);
      continue;
    }
    if (f.kind === 'rocket') {
      const a = Math.cos(f.angle), b = Math.sin(f.angle);
      g.moveTo(x, y-z).lineTo(x - (a-b)*26, y-z - (a+b)*13).stroke({ color: orange, width: 5, alpha: 0.66 });
      g.moveTo(x, y-z).lineTo(x - (a-b)*12, y-z - (a+b)*6).stroke({ color: 0xfff4cb, width: 3 });
    }
    const color = f.kind === 'scrap' ? 0x5eead4 : orange;
    g.circle(x, y-z, 10).fill({ color, alpha: 0.25 });
    g.circle(x, y-z, 4.5).fill(color).stroke({ color: 0xfff9e4, width: 1.4 });
  }
}
