import type { Graphics } from 'pixi.js';
import { isPrismWeapon } from '../data/weaponBehavior';
import { getFacetProfile, PrismLockRifle } from '../data/weapons/prismLock';
import type { World } from '../engine/world/World';
import { type ViewBounds, worldToScreenInto } from './IsoMath';
import { circleVisible, rectVisible, segmentVisible } from './ViewCull';

const sA = { sx: 0, sy: 0 };
const sB = { sx: 0, sy: 0 };
const sC = { sx: 0, sy: 0 };
const sD = { sx: 0, sy: 0 };
const sM = { sx: 0, sy: 0 };

const DETAIL_FULL = 2;
const DETAIL_COMPACT = 1;
const DETAIL_MINIMAL = 0;

// Shared 24-step unit circle (divisible by 1, 2, 3, 4, 8) so rotating
// ticks/motes/dome ribs/rainbow halo use lookups instead of per-item trig.
const RING_STEPS = 24;
const RING_COS = new Float32Array(RING_STEPS);
const RING_SIN = new Float32Array(RING_STEPS);
for (let i = 0; i < RING_STEPS; i++) {
  const a = (i / RING_STEPS) * Math.PI * 2;
  RING_COS[i] = Math.cos(a);
  RING_SIN[i] = Math.sin(a);
}

/**
 * Renders Kyoka's world-space hard-light geometry:
 * Floating Prism Gems with circular 2.5D isometric refraction fields,
 * Prism Corridor resonance beams, Spent-Core Mines, Tethered Wires, Nodes, Decoy, and Triad Lock aura.
 */
export function drawPrismWorld(g: Graphics, world: World, view: ViewBounds, timeSec: number): void {
  if (!isPrismWeapon(world.weaponBehavior)) return;
  const prism = world.weaponBehavior;

  // Density-adaptive decorative LOD: active prism geometry plus swarm pressure.
  // Gameplay cues (field rings, gem cores, danger rings, beams, wires, nodes,
  // decoy, triad halo) always draw; only minor ornament is thinned.
  let activeLenses = 0;
  let activeMines = 0;
  let activeWires = 0;
  let activeNodes = 0;
  for (let i = 0; i < prism.lenses.length; i++) if (prism.lenses[i]!.active) activeLenses++;
  for (let i = 0; i < prism.mines.length; i++) if (prism.mines[i]!.active) activeMines++;
  if (prism.wires) for (let i = 0; i < prism.wires.length; i++) if (prism.wires[i]!.active) activeWires++;
  if (prism.nodes) for (let i = 0; i < prism.nodes.length; i++) if (prism.nodes[i]!.active) activeNodes++;
  const density =
    activeLenses * 2 +
    activeMines +
    activeWires +
    activeNodes +
    (prism.decoy?.active ? 1 : 0) +
    (world.activeEnemyCount >> 4);
  const detail = density > 14 ? DETAIL_MINIMAL : density > 6 ? DETAIL_COMPACT : DETAIL_FULL;

  // 1) Floating Prism Gems + Circular Refraction Fields
  for (let i = 0; i < prism.lenses.length; i++) {
    const lens = prism.lenses[i]!;
    if (!lens.active) continue;

    worldToScreenInto(lens.x, lens.y, 0, sM);
    const r = lens.halfWidth;
    if (!rectVisible(view, sM.sx - r - 40, sM.sy - r * 0.7 - 90, sM.sx + r + 40, sM.sy + r * 0.7 + 80)) continue;

    const fade = Math.min(1, lens.life / 0.85);
    const flash = Math.min(1, lens.flashTimer * 4);
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.8 + i * 1.7);
    const isoRx = r * 0.72;
    const isoRy = r * 0.36;
    const bob = Math.sin(timeSec * 3.4 + i * 2.1) * 5;
    const gemZ = (lens.isDome ? 48 : lens.isOrbit ? 32 : 38) + bob;

    // Ground circular refraction field (true 2:1 isometric ellipse)
    g.ellipse(sM.sx, sM.sy, isoRx, isoRy)
      .fill({
        color: flash > 0.2 ? 0xe0f2fe : lens.isDome ? 0x38bdf8 : 0x22d3ee,
        alpha: (0.09 + pulse * 0.04 + flash * 0.16) * fade,
      })
      .stroke({
        width: 2.2 + flash * 1.5,
        color: flash > 0.2 ? 0xffffff : 0x22d3ee,
        alpha: (0.78 + flash * 0.2) * fade,
      });

    // Subtle secondary inner violet ring + orbiting rim motes
    if (detail !== DETAIL_MINIMAL) {
      g.ellipse(sM.sx, sM.sy, isoRx * 0.74, isoRy * 0.74).stroke({
        width: 1.2,
        color: 0xc084fc,
        alpha: (0.38 + pulse * 0.18) * fade,
      });
    }
    // Inner cyan core ring + rotating crystal ticks on the rim (counter-rotate against the motes)
    g.ellipse(sM.sx, sM.sy, isoRx * 0.52, isoRy * 0.52).stroke({
      width: 1.1,
      color: 0x67e8f9,
      alpha: (0.3 + pulse * 0.16) * fade,
    });

    const baseTicks = lens.isOrbit ? 4 : 8;
    const tickCount = detail === DETAIL_FULL ? baseTicks : detail === DETAIL_COMPACT ? Math.max(2, baseTicks >> 1) : 2;
    const tickStep = RING_STEPS / tickCount;
    const tickBase = -timeSec * 0.8 + i * 0.7;
    const tickBaseCos = Math.cos(tickBase);
    const tickBaseSin = Math.sin(tickBase);
    const ts = (4 + flash * 2) * (lens.isDome ? 1.25 : 1);
    for (let k = 0; k < tickCount; k++) {
      const idx = k * tickStep;
      const c = RING_COS[idx]!;
      const s = RING_SIN[idx]!;
      const ca = tickBaseCos * c - tickBaseSin * s;
      const sa = tickBaseSin * c + tickBaseCos * s;
      const tx = sM.sx + ca * isoRx;
      const ty = sM.sy + sa * isoRy;
      const colorK = Math.round((k * baseTicks) / tickCount);
      const tcol = colorK % 3 === 0 ? 0xf472b6 : colorK % 3 === 1 ? 0x67e8f9 : 0xe0f2fe;
      g.moveTo(tx, ty - ts)
        .lineTo(tx + ts * 0.62, ty)
        .lineTo(tx, ty + ts)
        .lineTo(tx - ts * 0.62, ty)
        .closePath()
        .fill({ color: tcol, alpha: (0.75 + pulse * 0.2) * fade })
        .stroke({ width: 1.1, color: 0xffffff, alpha: 0.8 * fade });
    }

    const baseMotes = lens.isOrbit ? 2 : 3;
    const moteCount = detail === DETAIL_FULL ? baseMotes : detail === DETAIL_COMPACT ? Math.min(2, baseMotes) : 1;
    const moteStep = RING_STEPS / moteCount;
    const moteBase = timeSec * (lens.isDome ? 1.4 : 2.1) + i;
    const moteBaseCos = Math.cos(moteBase);
    const moteBaseSin = Math.sin(moteBase);
    for (let k = 0; k < moteCount; k++) {
      const idx = k * moteStep;
      const c = RING_COS[idx]!;
      const s = RING_SIN[idx]!;
      const ca = moteBaseCos * c - moteBaseSin * s;
      const sa = moteBaseSin * c + moteBaseCos * s;
      const mx = sM.sx + ca * isoRx;
      const my = sM.sy + sa * isoRy;
      const colorK = Math.round((k * baseMotes) / moteCount);
      g.circle(mx, my, 2.8 + flash * 1.2).fill({ color: colorK % 2 === 0 ? 0xe0f2fe : 0xd946ef, alpha: 0.9 * fade });
    }

    // Prism Dome mutation adds a raised translucent crystal crown ring
    if (lens.isDome) {
      g.ellipse(sM.sx, sM.sy - 56, isoRx * 0.96, isoRy * 0.96).stroke({
        width: 2.0,
        color: 0xc084fc,
        alpha: 0.62 * fade,
      });
      const ribCount = detail === DETAIL_FULL ? 4 : 2;
      const ribStep = RING_STEPS / ribCount;
      const ribBase = timeSec * 0.45;
      const ribBaseCos = Math.cos(ribBase);
      const ribBaseSin = Math.sin(ribBase);
      for (let k = 0; k < ribCount; k++) {
        const idx = k * ribStep;
        const c = RING_COS[idx]!;
        const s = RING_SIN[idx]!;
        const ca = ribBaseCos * c - ribBaseSin * s;
        const sa = ribBaseSin * c + ribBaseCos * s;
        const px = sM.sx + ca * isoRx;
        const py = sM.sy + sa * isoRy;
        g.moveTo(px, py)
          .lineTo(px, py - 56)
          .stroke({ width: 1.5, color: 0x67e8f9, alpha: 0.48 * fade });
      }
    }

    // Grounded shadow + thin vertical tether to floating gem core (z = 0 anchor!)
    worldToScreenInto(lens.x, lens.y, gemZ, sA);
    const gemScale = lens.isDome ? 1.38 : lens.isOrbit ? 0.78 : 1.0;
    g.ellipse(sM.sx, sM.sy, 11 * gemScale, 5.5 * gemScale).fill({ color: 0x0f172a, alpha: 0.48 * fade });
    g.moveTo(sM.sx, sM.sy)
      .lineTo(sA.sx, sA.sy + 12 * gemScale)
      .stroke({ width: 1.4, color: 0x67e8f9, alpha: (0.4 + flash * 0.4) * fade });

    // Spinning faceted Prism Gem (cyan + violet split diamond octahedron)
    const spin = timeSec * 3.2 + i * 1.1;
    const hw = (11 + Math.abs(Math.sin(spin)) * 3.5) * gemScale;
    const hh = 19 * gemScale;
    // Outer soft aura
    g.circle(sA.sx, sA.sy, (19 + pulse * 4 + flash * 8) * gemScale).fill({
      color: flash > 0.2 ? 0xffffff : 0x22d3ee,
      alpha: (0.18 + flash * 0.22) * fade,
    });
    // Left bright cyan facet
    g.moveTo(sA.sx, sA.sy - hh)
      .lineTo(sA.sx - hw, sA.sy)
      .lineTo(sA.sx, sA.sy + hh)
      .lineTo(sA.sx - hw * 0.12, sA.sy)
      .closePath()
      .fill({ color: flash > 0.25 ? 0xe0f2fe : 0x22d3ee, alpha: 0.94 * fade });
    // Right violet-magenta facet
    g.moveTo(sA.sx, sA.sy - hh)
      .lineTo(sA.sx + hw, sA.sy)
      .lineTo(sA.sx, sA.sy + hh)
      .lineTo(sA.sx - hw * 0.12, sA.sy)
      .closePath()
      .fill({ color: flash > 0.25 ? 0xf5d0fe : 0xa855f7, alpha: 0.9 * fade });
    // Specular white ridge & crisp outline
    g.moveTo(sA.sx, sA.sy - hh)
      .lineTo(sA.sx + hw, sA.sy)
      .lineTo(sA.sx, sA.sy + hh)
      .lineTo(sA.sx - hw, sA.sy)
      .closePath()
      .stroke({ width: 1.8, color: 0xffffff, alpha: 0.95 * fade });
    g.moveTo(sA.sx - hw, sA.sy)
      .lineTo(sA.sx + hw, sA.sy)
      .moveTo(sA.sx, sA.sy - hh)
      .lineTo(sA.sx, sA.sy + hh)
      .stroke({ width: 1.1, color: 0xe0f2fe, alpha: 0.72 * fade });
  }

  // 2) Prism Corridor Resonance Beam linking two lenses
  if (prism instanceof PrismLockRifle && prism.getCorridorActive()) {
    const linked = prism.getLinkedLenses();
    const la = prism.lenses[linked[0]];
    const lb = prism.lenses[linked[1]];
    if (la?.active && lb?.active) {
      worldToScreenInto(la.x, la.y, 34, sA);
      worldToScreenInto(lb.x, lb.y, 34, sB);
      // Segment tests keep beams and ground reflections that cross the view alive.
      if (segmentVisible(view, sA.sx, sA.sy, sB.sx, sB.sy, 24)) {
        const wave = Math.sin(timeSec * 22) * 3;
        g.moveTo(sA.sx, sA.sy + wave * 0.3)
          .lineTo(sB.sx, sB.sy - wave * 0.3)
          .stroke({ width: 9, color: 0xa855f7, alpha: 0.32, cap: 'round' })
          .moveTo(sA.sx, sA.sy)
          .lineTo(sB.sx, sB.sy)
          .stroke({ width: 4, color: 0x22d3ee, alpha: 0.78, cap: 'round' })
          .moveTo(sA.sx, sA.sy)
          .lineTo(sB.sx, sB.sy)
          .stroke({ width: 1.5, color: 0xffffff, alpha: 0.95, cap: 'round' });
      }
      worldToScreenInto(la.x, la.y, 0, sC);
      worldToScreenInto(lb.x, lb.y, 0, sD);
      if (segmentVisible(view, sC.sx, sC.sy, sD.sx, sD.sy, 8)) {
        g.moveTo(sC.sx, sC.sy).lineTo(sD.sx, sD.sy).stroke({ width: 2.2, color: 0xd946ef, alpha: 0.35, cap: 'round' });
      }
    }
  }

  // 3) Spent-Core Mines (floating rotating crystal octahedrons)
  for (let i = 0; i < prism.mines.length; i++) {
    const m = prism.mines[i]!;
    if (!m.active) continue;
    worldToScreenInto(m.x, m.y, 0, sA);
    // Conservative AABB covers the ground danger ring, shadow, and airborne crystal.
    const extentX = Math.max(m.radius * 0.22, 18) + 16;
    const extentDown = Math.max(m.radius * 0.11, 12) + 12;
    if (!rectVisible(view, sA.sx - extentX, sA.sy - m.z - 40, sA.sx + extentX, sA.sy + extentDown)) continue;
    const prof = getFacetProfile(m.facet);
    const urgency = 1 - m.timer / Math.max(0.05, m.maxTimer);
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * (10 + urgency * 24));
    worldToScreenInto(m.x, m.y, m.z, sB);

    // Ground danger ring & shadow
    g.ellipse(sA.sx, sA.sy, m.radius * 0.22 * (0.6 + urgency * 0.4), m.radius * 0.11 * (0.6 + urgency * 0.4)).stroke({
      width: 1.8,
      color: prof.color,
      alpha: 0.35 + pulse * 0.4,
    });
    g.ellipse(sA.sx, sA.sy, 11, 5.5).fill({ color: 0x0f172a, alpha: 0.5 });

    // Rotating crystal octahedron
    const r = 11 + pulse * 3;
    const dx = Math.cos(m.spin) * r;
    const dy = Math.sin(m.spin) * r * 0.45;
    g.moveTo(sB.sx, sB.sy - r * 1.2)
      .lineTo(sB.sx + dx, sB.sy + dy)
      .lineTo(sB.sx, sB.sy + r * 1.2)
      .lineTo(sB.sx - dx, sB.sy - dy)
      .closePath()
      .fill({ color: prof.color, alpha: 0.85 })
      .stroke({ width: 1.8, color: 0xffffff, alpha: 0.95 });
    g.circle(sB.sx, sB.sy, 3.8 + pulse * 2).fill({ color: 0xffffff, alpha: 0.95 });
  }

  // 4) Tethered Shards slicing wires
  if (prism.wires) {
    for (let i = 0; i < prism.wires.length; i++) {
      const w = prism.wires[i]!;
      if (!w.active) continue;
      worldToScreenInto(w.ax, w.ay, 20, sA);
      worldToScreenInto(w.bx, w.by, 20, sB);
      if (!segmentVisible(view, sA.sx, sA.sy, sB.sx, sB.sy, 12)) continue;
      const a = Math.min(1, w.life / 0.6);
      g.moveTo(sA.sx, sA.sy)
        .lineTo(sB.sx, sB.sy)
        .stroke({ width: 3.6, color: 0x22d3ee, alpha: 0.45 * a, cap: 'round' })
        .moveTo(sA.sx, sA.sy)
        .lineTo(sB.sx, sB.sy)
        .stroke({ width: 1.4, color: 0xffffff, alpha: 0.9 * a, cap: 'round' });
    }
  }

  // 5) Shatter Resonance floating prism nodes
  if (prism.nodes) {
    for (let i = 0; i < prism.nodes.length; i++) {
      const n = prism.nodes[i]!;
      if (!n.active) continue;
      const bob = Math.sin(timeSec * 6 + i) * 4;
      worldToScreenInto(n.x, n.y, 0, sA);
      worldToScreenInto(n.x, n.y, 26 + bob, sB);
      if (!circleVisible(view, sA.sx, sA.sy - 12, 40)) continue;
      const col = getFacetProfile(n.facet).color;
      g.ellipse(sA.sx, sA.sy, 10, 5).fill({ color: 0x0f172a, alpha: 0.45 });
      g.moveTo(sB.sx, sB.sy - 11)
        .lineTo(sB.sx + 7, sB.sy)
        .lineTo(sB.sx, sB.sy + 11)
        .lineTo(sB.sx - 7, sB.sy)
        .closePath()
        .fill({ color: col, alpha: 0.88 })
        .stroke({ width: 1.5, color: 0xffffff, alpha: 0.95 });
    }
  }

  // 6) Blink Shift glass decoy silhouette
  if (prism.decoy?.active) {
    const d = prism.decoy;
    worldToScreenInto(d.x, d.y, 0, sA);
    if (circleVisible(view, sA.sx, sA.sy - 17, 46)) {
      const f = Math.min(1, d.life / 0.5);
      worldToScreenInto(d.x, d.y, 34, sB);
      g.ellipse(sA.sx, sA.sy, 14, 7).fill({ color: 0x38bdf8, alpha: 0.25 * f });
      g.moveTo(sA.sx, sA.sy)
        .lineTo(sB.sx, sB.sy + 12)
        .stroke({ width: 5, color: d.flashTimer > 0 ? 0xffffff : 0x38bdf8, alpha: 0.65 * f, cap: 'round' });
      g.circle(sB.sx, sB.sy, 8)
        .fill({ color: 0xe0f2fe, alpha: 0.55 * f })
        .stroke({ width: 1.6, color: 0xa855f7, alpha: 0.85 * f });
    }
  }

  // 7) Triad Lock rainbow prism halo around Kyoka
  if (prism.getTriadTimer() > 0) {
    worldToScreenInto(world.player.x, world.player.y, 18, sM);
    if (circleVisible(view, sM.sx, sM.sy, 68)) {
      const rot = timeSec * 4.5;
      const rx = 44;
      const ry = 22;
      const rotCos = Math.cos(rot);
      const rotSin = Math.sin(rot);
      for (let k = 0; k < 3; k++) {
        const idx = k * 8;
        const c = RING_COS[idx]!;
        const s = RING_SIN[idx]!;
        const ca = rotCos * c - rotSin * s;
        const sa = rotSin * c + rotCos * s;
        const col = getFacetProfile(k).color;
        const px = sM.sx + ca * rx;
        const py = sM.sy + sa * ry;
        g.moveTo(px, py - 8)
          .lineTo(px + 5, py)
          .lineTo(px, py + 8)
          .lineTo(px - 5, py)
          .closePath()
          .fill({ color: col, alpha: 0.95 })
          .stroke({ width: 1.4, color: 0xffffff, alpha: 0.95 });
      }
      g.ellipse(sM.sx, sM.sy, rx, ry).stroke({ width: 2.2, color: 0x22d3ee, alpha: 0.55 });
    }
  }

  // 8) Prism Conduit spinning crystalline tuning-fork relays + Conduit-to-Conduit relay beams
  for (let i = 0; i < world.prismConduits.length; i++) {
    const c = world.prismConduits[i]!;
    if (!c.active) continue;
    worldToScreenInto(c.x, c.y, 0, sM);
    const isoRx = c.radius * 0.72;
    const isoRy = c.radius * 0.36;
    const fade = Math.min(1, c.life / 0.8);
    const flash = Math.min(1, c.flashTimer * 3.5);
    const col = getFacetProfile(c.facet).color;
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 5 + i * 2);

    // Relay radius field on ground
    g.ellipse(sM.sx, sM.sy, isoRx, isoRy)
      .fill({ color: col, alpha: (0.06 + pulse * 0.03 + flash * 0.14) * fade })
      .stroke({ width: 2.0 + flash * 1.4, color: flash > 0.2 ? 0xffffff : col, alpha: (0.68 + flash * 0.25) * fade });

    // Conduit-to-Conduit ambient link beam
    for (let j = i + 1; j < world.prismConduits.length; j++) {
      const p2 = world.prismConduits[j]!;
      if (!p2.active) continue;
      worldToScreenInto(p2.x, p2.y, 44, sB);
      worldToScreenInto(c.x, c.y, 44, sA);
      const hot = Math.max(c.relayFlashTimer, p2.relayFlashTimer) > 0;
      g.moveTo(sA.sx, sA.sy)
        .lineTo(sB.sx, sB.sy)
        .stroke({ width: hot ? 7 : 2.2, color: col, alpha: (hot ? 0.72 : 0.28) * fade, cap: 'round' })
        .moveTo(sA.sx, sA.sy)
        .lineTo(sB.sx, sB.sy)
        .stroke({ width: hot ? 2.6 : 1, color: 0xffffff, alpha: (hot ? 0.95 : 0.4) * fade, cap: 'round' });
    }

    // Vertical tuning-fork pylon anchored at z=0 with twin vibrating crystalline tines
    worldToScreenInto(c.x, c.y, 18, sA);
    worldToScreenInto(c.x, c.y, 62, sB);
    const spread = 9 + Math.sin(c.spin * 2) * 2 + flash * 4;
    g.ellipse(sM.sx, sM.sy, 13, 6.5).fill({ color: 0x05060a, alpha: 0.48 * fade });
    // Stem
    g.moveTo(sM.sx, sM.sy)
      .lineTo(sA.sx, sA.sy)
      .stroke({ width: 6, color: 0x1e1b4b, alpha: fade, cap: 'round' })
      .moveTo(sM.sx, sM.sy)
      .lineTo(sA.sx, sA.sy)
      .stroke({ width: 2.8, color: col, alpha: fade, cap: 'round' });
    // Fork crossbar + twin vibrating tines
    const wobble = Math.cos(c.spin) * spread;
    g.moveTo(sA.sx - wobble, sA.sy)
      .lineTo(sA.sx + wobble, sA.sy)
      .stroke({ width: 4.5, color: 0x1e1b4b, alpha: fade, cap: 'round' });
    g.moveTo(sA.sx - wobble, sA.sy)
      .lineTo(sB.sx - wobble * 1.15, sB.sy)
      .moveTo(sA.sx + wobble, sA.sy)
      .lineTo(sB.sx + wobble * 1.15, sB.sy)
      .stroke({ width: 5, color: 0x1e1b4b, alpha: fade, cap: 'round' })
      .moveTo(sA.sx - wobble, sA.sy)
      .lineTo(sB.sx - wobble * 1.15, sB.sy)
      .moveTo(sA.sx + wobble, sA.sy)
      .lineTo(sB.sx + wobble * 1.15, sB.sy)
      .stroke({ width: 2.4, color: flash > 0.2 ? 0xffffff : col, alpha: fade, cap: 'round' });
    // Resonating crystal core floating between the tines
    const midY = (sA.sy + sB.sy) * 0.52;
    g.circle(sA.sx, midY, 5 + flash * 4).fill({ color: col, alpha: 0.85 * fade });
    g.circle(sA.sx, midY, 2.5 + flash * 2).fill({ color: 0xffffff, alpha: 0.96 * fade });
  }
}
