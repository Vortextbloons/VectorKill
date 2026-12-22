import type { Graphics } from 'pixi.js';
import { isPrismWeapon } from '../data/weaponBehavior';
import { getFacetProfile, PrismLockRifle } from '../data/weapons/prismLock';
import type { World } from '../engine/world/World';
import { type ViewBounds, worldToScreenInto } from './IsoMath';
import { rectVisible } from './ViewCull';

const sA = { sx: 0, sy: 0 };
const sB = { sx: 0, sy: 0 };
const sC = { sx: 0, sy: 0 };
const sD = { sx: 0, sy: 0 };
const sM = { sx: 0, sy: 0 };

/**
 * Renders Kyoka's world-space hard-light geometry:
 * Floating Prism Gems with circular 2.5D isometric refraction fields,
 * Prism Corridor resonance beams, Spent-Core Mines, Tethered Wires, Nodes, Decoy, and Triad Lock aura.
 */
export function drawPrismWorld(
  g: Graphics,
  world: World,
  view: ViewBounds,
  timeSec: number,
): void {
  if (!isPrismWeapon(world.weaponBehavior)) return;
  const prism = world.weaponBehavior;

  // 1) Floating Prism Gems + Circular Refraction Fields
  for (let i = 0; i < prism.lenses.length; i++) {
    const lens = prism.lenses[i]!;
    if (!lens.active) continue;

    worldToScreenInto(lens.x, lens.y, 0, sM);
    const r = lens.halfWidth;
    if (!rectVisible(view, sM.sx - r - 40, sM.sy - r * 0.7 - 90, (r + 40) * 2, r * 1.4 + 170)) continue;

    const fade = Math.min(1, lens.life / 0.85);
    const flash = Math.min(1, lens.flashTimer * 4);
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.8 + i * 1.7);
    const isoRx = r * 0.72;
    const isoRy = r * 0.36;
    const bob = Math.sin(timeSec * 3.4 + i * 2.1) * 5;
    const gemZ = (lens.isDome ? 48 : lens.isOrbit ? 32 : 38) + bob;

    // Ground circular refraction field (true 2:1 isometric ellipse)
    g.ellipse(sM.sx, sM.sy, isoRx, isoRy)
      .fill({ color: flash > 0.2 ? 0xe0f2fe : lens.isDome ? 0x38bdf8 : 0x22d3ee, alpha: (0.09 + pulse * 0.04 + flash * 0.16) * fade })
      .stroke({ width: 2.2 + flash * 1.5, color: flash > 0.2 ? 0xffffff : 0x22d3ee, alpha: (0.78 + flash * 0.2) * fade });

    // Subtle secondary inner violet ring + orbiting rim motes
    g.ellipse(sM.sx, sM.sy, isoRx * 0.74, isoRy * 0.74)
      .stroke({ width: 1.2, color: 0xc084fc, alpha: (0.38 + pulse * 0.18) * fade });
    // Inner cyan core ring + rotating crystal ticks on the rim (counter-rotate against the motes)
    g.ellipse(sM.sx, sM.sy, isoRx * 0.52, isoRy * 0.52)
      .stroke({ width: 1.1, color: 0x67e8f9, alpha: (0.3 + pulse * 0.16) * fade });
    const tickCount = lens.isOrbit ? 4 : 8;
    for (let k = 0; k < tickCount; k++) {
      const a = -timeSec * 0.8 + (k / tickCount) * Math.PI * 2 + i * 0.7;
      const tx = sM.sx + Math.cos(a) * isoRx;
      const ty = sM.sy + Math.sin(a) * isoRy;
      const ts = (4 + flash * 2) * (lens.isDome ? 1.25 : 1);
      const tcol = k % 3 === 0 ? 0xf472b6 : k % 3 === 1 ? 0x67e8f9 : 0xe0f2fe;
      g.moveTo(tx, ty - ts)
        .lineTo(tx + ts * 0.62, ty)
        .lineTo(tx, ty + ts)
        .lineTo(tx - ts * 0.62, ty)
        .closePath()
        .fill({ color: tcol, alpha: (0.75 + pulse * 0.2) * fade })
        .stroke({ width: 1.1, color: 0xffffff, alpha: 0.8 * fade });
    }
    const moteCount = lens.isOrbit ? 2 : 3;
    for (let k = 0; k < moteCount; k++) {
      const a = timeSec * (lens.isDome ? 1.4 : 2.1) + (k / moteCount) * Math.PI * 2 + i;
      const mx = sM.sx + Math.cos(a) * isoRx;
      const my = sM.sy + Math.sin(a) * isoRy;
      g.circle(mx, my, 2.8 + flash * 1.2).fill({ color: k % 2 === 0 ? 0xe0f2fe : 0xd946ef, alpha: 0.9 * fade });
    }

    // Prism Dome mutation adds a raised translucent crystal crown ring
    if (lens.isDome) {
      g.ellipse(sM.sx, sM.sy - 56, isoRx * 0.96, isoRy * 0.96)
        .stroke({ width: 2.0, color: 0xc084fc, alpha: 0.62 * fade });
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + timeSec * 0.45;
        const px = sM.sx + Math.cos(a) * isoRx;
        const py = sM.sy + Math.sin(a) * isoRy;
        g.moveTo(px, py).lineTo(px, py - 56)
          .stroke({ width: 1.5, color: 0x67e8f9, alpha: 0.48 * fade });
      }
    }

    // Grounded shadow + thin vertical tether to floating gem core (z = 0 anchor!)
    worldToScreenInto(lens.x, lens.y, gemZ, sA);
    const gemScale = lens.isDome ? 1.38 : lens.isOrbit ? 0.78 : 1.0;
    g.ellipse(sM.sx, sM.sy, 11 * gemScale, 5.5 * gemScale)
      .fill({ color: 0x0f172a, alpha: 0.48 * fade });
    g.moveTo(sM.sx, sM.sy)
      .lineTo(sA.sx, sA.sy + 12 * gemScale)
      .stroke({ width: 1.4, color: 0x67e8f9, alpha: (0.4 + flash * 0.4) * fade });

    // Spinning faceted Prism Gem (cyan + violet split diamond octahedron)
    const spin = timeSec * 3.2 + i * 1.1;
    const hw = (11 + Math.abs(Math.sin(spin)) * 3.5) * gemScale;
    const hh = 19 * gemScale;
    // Outer soft aura
    g.circle(sA.sx, sA.sy, (19 + pulse * 4 + flash * 8) * gemScale)
      .fill({ color: flash > 0.2 ? 0xffffff : 0x22d3ee, alpha: (0.18 + flash * 0.22) * fade });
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
    const [ia, ib] = prism.getLinkedLenses();
    const la = prism.lenses[ia];
    const lb = prism.lenses[ib];
    if (la?.active && lb?.active) {
      const wave = Math.sin(timeSec * 22) * 3;
      worldToScreenInto(la.x, la.y, 34, sA);
      worldToScreenInto(lb.x, lb.y, 34, sB);
      g.moveTo(sA.sx, sA.sy + wave * 0.3)
        .lineTo(sB.sx, sB.sy - wave * 0.3)
        .stroke({ width: 9, color: 0xa855f7, alpha: 0.32, cap: 'round' })
        .moveTo(sA.sx, sA.sy)
        .lineTo(sB.sx, sB.sy)
        .stroke({ width: 4, color: 0x22d3ee, alpha: 0.78, cap: 'round' })
        .moveTo(sA.sx, sA.sy)
        .lineTo(sB.sx, sB.sy)
        .stroke({ width: 1.5, color: 0xffffff, alpha: 0.95, cap: 'round' });
      // Ground reflection line
      worldToScreenInto(la.x, la.y, 0, sC);
      worldToScreenInto(lb.x, lb.y, 0, sD);
      g.moveTo(sC.sx, sC.sy)
        .lineTo(sD.sx, sD.sy)
        .stroke({ width: 2.2, color: 0xd946ef, alpha: 0.35, cap: 'round' });
    }
  }

  // 3) Spent-Core Mines (floating rotating crystal octahedrons)
  for (let i = 0; i < prism.mines.length; i++) {
    const m = prism.mines[i]!;
    if (!m.active) continue;
    const prof = getFacetProfile(m.facet);
    const urgency = 1 - m.timer / Math.max(0.05, m.maxTimer);
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * (10 + urgency * 24));
    worldToScreenInto(m.x, m.y, 0, sA);
    worldToScreenInto(m.x, m.y, m.z, sB);

    // Ground danger ring & shadow
    g.ellipse(sA.sx, sA.sy, m.radius * 0.22 * (0.6 + urgency * 0.4), m.radius * 0.11 * (0.6 + urgency * 0.4))
      .stroke({ width: 1.8, color: prof.color, alpha: 0.35 + pulse * 0.4 });
    g.ellipse(sA.sx, sA.sy, 11, 5.5)
      .fill({ color: 0x0f172a, alpha: 0.5 });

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
      const a = Math.min(1, w.life / 0.6);
      worldToScreenInto(w.ax, w.ay, 20, sA);
      worldToScreenInto(w.bx, w.by, 20, sB);
      g.moveTo(sA.sx, sA.sy).lineTo(sB.sx, sB.sy)
        .stroke({ width: 3.6, color: 0x22d3ee, alpha: 0.45 * a, cap: 'round' })
        .moveTo(sA.sx, sA.sy).lineTo(sB.sx, sB.sy)
        .stroke({ width: 1.4, color: 0xffffff, alpha: 0.9 * a, cap: 'round' });
    }
  }

  // 5) Shatter Resonance floating prism nodes
  if (prism.nodes) {
    for (let i = 0; i < prism.nodes.length; i++) {
      const n = prism.nodes[i]!;
      if (!n.active) continue;
      const col = getFacetProfile(n.facet).color;
      const bob = Math.sin(timeSec * 6 + i) * 4;
      worldToScreenInto(n.x, n.y, 0, sA);
      worldToScreenInto(n.x, n.y, 26 + bob, sB);
      g.ellipse(sA.sx, sA.sy, 10, 5).fill({ color: 0x0f172a, alpha: 0.45 });
      g.moveTo(sB.sx, sB.sy - 11).lineTo(sB.sx + 7, sB.sy).lineTo(sB.sx, sB.sy + 11).lineTo(sB.sx - 7, sB.sy).closePath()
        .fill({ color: col, alpha: 0.88 }).stroke({ width: 1.5, color: 0xffffff, alpha: 0.95 });
    }
  }

  // 6) Blink Shift glass decoy silhouette
  if (prism.decoy?.active) {
    const d = prism.decoy;
    const f = Math.min(1, d.life / 0.5);
    worldToScreenInto(d.x, d.y, 0, sA);
    worldToScreenInto(d.x, d.y, 34, sB);
    g.ellipse(sA.sx, sA.sy, 14, 7).fill({ color: 0x38bdf8, alpha: 0.25 * f });
    g.moveTo(sA.sx, sA.sy).lineTo(sB.sx, sB.sy + 12)
      .stroke({ width: 5, color: d.flashTimer > 0 ? 0xffffff : 0x38bdf8, alpha: 0.65 * f, cap: 'round' });
    g.circle(sB.sx, sB.sy, 8).fill({ color: 0xe0f2fe, alpha: 0.55 * f }).stroke({ width: 1.6, color: 0xa855f7, alpha: 0.85 * f });
  }

  // 7) Triad Lock rainbow prism halo around Kyoka
  if (prism.getTriadTimer() > 0) {
    worldToScreenInto(world.player.x, world.player.y, 18, sM);
    const rot = timeSec * 4.5;
    const rx = 44;
    const ry = 22;
    for (let k = 0; k < 3; k++) {
      const a = rot + (k / 3) * Math.PI * 2;
      const col = getFacetProfile(k).color;
      const px = sM.sx + Math.cos(a) * rx;
      const py = sM.sy + Math.sin(a) * ry;
      g.moveTo(px, py - 8)
        .lineTo(px + 5, py)
        .lineTo(px, py + 8)
        .lineTo(px - 5, py)
        .closePath()
        .fill({ color: col, alpha: 0.95 })
        .stroke({ width: 1.4, color: 0xffffff, alpha: 0.95 });
    }
    g.ellipse(sM.sx, sM.sy, rx, ry)
      .stroke({ width: 2.2, color: 0x22d3ee, alpha: 0.55 });
  }
}
