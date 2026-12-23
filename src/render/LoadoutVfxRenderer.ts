import type { Graphics } from 'pixi.js';
import type { World } from '../engine/world/World';
import { ISO_SCALE_X, ISO_SCALE_Y, worldToScreenInto } from './IsoMath';

const sA = { sx: 0, sy: 0 };
const sB = { sx: 0, sy: 0 };
const sC = { sx: 0, sy: 0 };

/**
 * Renders alternate loadout visual mechanics in 2.5D isometric space:
 * cutting/briar/scorch/snap wires, Frost Panes, Airburst Bomblets, Molten Puddles,
 * Slag Rampart posts, Echo Tethers, Wire Anchor cord, Rivet spikes, and Prism Cage triangle.
 */
export function drawLoadoutVfx(g: Graphics, world: World, timeSec: number): void {
  const p = world.player;

  // 1) Molten crystal puddles (Melting Barrel)
  for (let i = 0; i < world.moltenPuddles.length; i++) {
    const mp = world.moltenPuddles[i]!;
    if (!mp.active) continue;
    const fade = Math.min(1, mp.life / 0.8);
    const pulse = 0.85 + Math.sin(timeSec * 8 + i * 1.7) * 0.15;
    worldToScreenInto(mp.x, mp.y, 0, sA);
    const rx = mp.radius * ISO_SCALE_X * pulse;
    const ry = mp.radius * ISO_SCALE_Y * pulse;
    g.ellipse(sA.sx, sA.sy, rx, ry)
      .fill({ color: 0xd946ef, alpha: 0.24 * fade })
      .stroke({ width: 2.2, color: 0xfef08a, alpha: 0.68 * fade });
    g.ellipse(sA.sx, sA.sy, rx * 0.55, ry * 0.55).fill({ color: 0xff7a18, alpha: 0.35 * fade });
  }

  // 2) Alt wires (Slipknot Saw, Tripwire Briar, Rocket Drift Scorch, Snap cords)
  for (let i = 0; i < world.altWires.length; i++) {
    const w = world.altWires[i]!;
    if (!w.active) continue;
    const fade = Math.min(1, w.life / Math.min(0.28, w.maxLife));
    const zLift = w.kind === 'saw' || w.kind === 'snap' ? 22 : 4;
    worldToScreenInto(w.x1, w.y1, zLift, sA);
    worldToScreenInto(w.x2, w.y2, zLift, sB);
    const shimmer = w.kind === 'saw' ? 2 + Math.sin(timeSec * 42 + i) * 1.5 : 0;
    const baseW = w.kind === 'scorch' ? 14 : w.kind === 'briar' ? 7 : 4.5 + shimmer;
    g.moveTo(sA.sx, sA.sy)
      .lineTo(sB.sx, sB.sy)
      .stroke({ width: baseW + 4, color: w.color, alpha: 0.35 * fade, cap: 'round' })
      .moveTo(sA.sx, sA.sy)
      .lineTo(sB.sx, sB.sy)
      .stroke({
        width: Math.max(1.8, baseW * 0.55),
        color: w.kind === 'briar' ? 0x6ee7b7 : 0xffffff,
        alpha: 0.9 * fade,
        cap: 'round',
      });
    if (w.kind === 'briar') {
      // Spiked thorn pips along the briar line + anchor snare rings
      g.ellipse(sA.sx, sA.sy, 14, 7).stroke({ width: 1.8, color: 0x34d399, alpha: 0.7 * fade });
      g.ellipse(sB.sx, sB.sy, 14, 7).stroke({ width: 1.8, color: 0x10b981, alpha: 0.7 * fade });
      for (let t = 0.2; t <= 0.85; t += 0.2) {
        const tx = sA.sx + (sB.sx - sA.sx) * t;
        const ty = sA.sy + (sB.sy - sA.sy) * t;
        g.poly([tx, ty - 7, tx + 4, ty + 2, tx - 4, ty + 2]).fill({ color: 0x10b981, alpha: 0.88 * fade });
      }
    } else if (w.kind === 'scorch') {
      // Rising glowing ember pips along magma trench / Rocket Drift scorch line
      for (let t = 0.15; t <= 0.9; t += 0.25) {
        const tx = sA.sx + (sB.sx - sA.sx) * t;
        const ty = sA.sy + (sB.sy - sA.sy) * t - ((timeSec * 28 + t * 40 + i * 9) % 16);
        g.circle(tx, ty, 3.2).fill({ color: 0xfef08a, alpha: 0.75 * fade });
      }
    }
  }

  // 3) Shoot-through Frost Panes (Shatter Vault)
  for (let i = 0; i < world.frostPanes.length; i++) {
    const fp = world.frostPanes[i]!;
    if (!fp.active) continue;
    const fade = Math.min(1, fp.life / 0.5);
    const px = -Math.sin(fp.angle) * fp.halfWidth;
    const py = Math.cos(fp.angle) * fp.halfWidth;
    worldToScreenInto(fp.x - px, fp.y - py, 0, sA);
    worldToScreenInto(fp.x + px, fp.y + py, 0, sB);
    worldToScreenInto(fp.x, fp.y, 44, sC);
    const topL = { sx: sA.sx, sy: sA.sy - 44 };
    const topR = { sx: sB.sx, sy: sB.sy - 44 };
    g.poly([sA.sx, sA.sy, sB.sx, sB.sy, topR.sx, topR.sy, topL.sx, topL.sy])
      .fill({ color: 0x67e8f9, alpha: 0.28 * fade })
      .stroke({ width: 2.5, color: 0xecfeff, alpha: 0.9 * fade });
    g.moveTo(sA.sx, sA.sy)
      .lineTo(topR.sx, topR.sy)
      .stroke({ width: 1.4, color: 0xffffff, alpha: 0.55 * fade });
  }

  // 4) Airburst Bomblets (Afterburner Vault) with grounded z=0 shadow
  for (let i = 0; i < world.airburstBombs.length; i++) {
    const b = world.airburstBombs[i]!;
    if (!b.active) continue;
    const u = Math.max(0, Math.min(1, 1 - b.timer / Math.max(0.1, b.maxTimer)));
    const blink = Math.sin(timeSec * (12 + u * 30)) > 0;
    worldToScreenInto(b.x, b.y, 0, sA);
    worldToScreenInto(b.x, b.y, b.z, sB);
    // Ground telegraph ring
    g.ellipse(sA.sx, sA.sy, b.radius * ISO_SCALE_X, b.radius * ISO_SCALE_Y).stroke({
      width: 1.6,
      color: blink ? 0xfef08a : 0xff7a18,
      alpha: 0.35 + u * 0.4,
    });
    // Shadow
    g.ellipse(sA.sx, sA.sy, 8, 4).fill({ color: 0x05060a, alpha: 0.45 });
    // Magma canister
    g.circle(sB.sx, sB.sy, 6.5)
      .fill({ color: blink ? 0xfef08a : 0xff7a18, alpha: 0.95 })
      .stroke({ width: 1.8, color: 0x27120a, alpha: 0.95 });
  }

  // 5) Slag Rampart posts (Afterburner Vault av_ab1_2b) + molten link sparks between posts
  let prevPostX = 0;
  let prevPostY = 0;
  let hasPrevPost = false;
  for (let i = 0; i < world.slagPosts.length; i++) {
    const sp = world.slagPosts[i]!;
    if (!sp.active) continue;
    const fade = Math.min(1, sp.life / 0.8);
    worldToScreenInto(sp.x, sp.y, 0, sA);
    g.ellipse(sA.sx, sA.sy, 16, 8).fill({ color: 0x05060a, alpha: 0.45 * fade });
    g.poly([sA.sx - 12, sA.sy, sA.sx - 8, sA.sy - 32, sA.sx + 2, sA.sy - 40, sA.sx + 10, sA.sy - 28, sA.sx + 12, sA.sy])
      .fill({ color: 0x3b1d12, alpha: 0.95 * fade })
      .stroke({ width: 2.2, color: 0xff7a18, alpha: 0.9 * fade });
    g.circle(sA.sx, sA.sy - 18, 4 + Math.sin(timeSec * 14 + i) * 1.2).fill({ color: 0xfef08a, alpha: 0.9 * fade });
    if (hasPrevPost && Math.hypot(sp.x - prevPostX, sp.y - prevPostY) < 165) {
      worldToScreenInto(prevPostX, prevPostY, 20, sB);
      worldToScreenInto(sp.x, sp.y, 20, sC);
      g.moveTo(sB.sx, sB.sy)
        .lineTo(sC.sx, sC.sy)
        .stroke({ width: 2.2, color: 0xfb923c, alpha: (0.4 + Math.sin(timeSec * 20 + i) * 0.2) * fade });
    }
    prevPostX = sp.x;
    prevPostY = sp.y;
    hasPrevPost = true;
  }

  // 5b) Crater Rim pending outer molten aftershock telegraph ring
  if ((p.craterAftershockTimer ?? 0) > 0) {
    const cx = p.craterAftershockX ?? p.x;
    const cy = p.craterAftershockY ?? p.y;
    const cr = p.craterAftershockRadius ?? 190;
    const u = 1 - Math.max(0, Math.min(1, (p.craterAftershockTimer ?? 0) / 0.28));
    worldToScreenInto(cx, cy, 0, sA);
    g.ellipse(sA.sx, sA.sy, cr * ISO_SCALE_X, cr * ISO_SCALE_Y).stroke({
      width: 2.8,
      color: 0xfef08a,
      alpha: 0.45 + u * 0.5,
    });
    g.ellipse(sA.sx, sA.sy, cr * ISO_SCALE_X * (0.35 + u * 0.65), cr * ISO_SCALE_Y * (0.35 + u * 0.65)).stroke({
      width: 2.2,
      color: 0xff7a18,
      alpha: 0.85,
    });
  }

  // 5c) Decoy Bait suction rays (Shadow Echo se_pas_2a) pulling enemy shots into waiting ghosts
  if (world.getSkillRank('se_pas_2a') > 0 && world.activeEnemyProjectileCount > 0) {
    const pullR = (115 + world.getSkillRank('se_pas_2a') * 20) * 1.65;
    for (let i = 0; i < world.shadowEchoes.length; i++) {
      const gEcho = world.shadowEchoes[i]!;
      if (!gEcho.active) continue;
      worldToScreenInto(gEcho.x, gEcho.y, 26, sA);
      let drawn = 0;
      for (let ei = 0; ei < world.activeEnemyProjectileCount && drawn < 5; ei++) {
        const ep = world.enemyProjectiles[ei]!;
        if (Math.hypot(ep.x - gEcho.x, ep.y - gEcho.y) <= pullR) {
          worldToScreenInto(ep.x, ep.y, ep.z, sB);
          g.moveTo(sA.sx, sA.sy)
            .lineTo(sB.sx, sB.sy)
            .stroke({ width: 1.8, color: 0xc7d2fe, alpha: 0.55 });
          drawn++;
        }
      }
    }
  }

  // 5d) Refractive Overheat visual auras: Sweet-Spot Needle (45-65%) & Redline/Supercharge (90%+)
  if (p.thermalActive && !p.thermalOverheated) {
    const heat = p.thermalHeat ?? 0;
    const isSuper = (p.thermalSuperchargeTimer ?? 0) > 0;
    if (isSuper || (heat >= 90 && world.hasSkill('ro_pas_key'))) {
      worldToScreenInto(p.x, p.y, 0, sA);
      const pulse = 0.88 + Math.sin(timeSec * 24) * 0.12;
      g.ellipse(sA.sx, sA.sy, 48 * pulse, 24 * pulse)
        .fill({ color: 0xd946ef, alpha: isSuper ? 0.22 : 0.1 })
        .stroke({ width: isSuper ? 3.2 : 2.2, color: isSuper ? 0xfef08a : 0xd946ef, alpha: 0.88 });
    } else if (heat >= 45 && heat <= 65 && world.getSkillRank('ro_pas_2a') > 0) {
      worldToScreenInto(p.x, p.y, 0, sA);
      const pulse = 0.92 + Math.sin(timeSec * 12) * 0.08;
      g.ellipse(sA.sx, sA.sy, 42 * pulse, 21 * pulse).stroke({ width: 2.2, color: 0x818cf8, alpha: 0.78 });
      g.ellipse(sA.sx, sA.sy, 32 * pulse, 16 * pulse).stroke({ width: 1.4, color: 0xffffff, alpha: 0.55 });
    }
  }

  // 6) Echo Tethers (live spectral cord between Kensei and waiting Shadow Echo ghosts!)
  if (world.getMutationStacks('echo_severance') > 0) {
    worldToScreenInto(p.x, p.y, 24, sA);
    for (let i = 0; i < world.shadowEchoes.length; i++) {
      const gEcho = world.shadowEchoes[i]!;
      if (!gEcho.active) continue;
      worldToScreenInto(gEcho.x, gEcho.y, 24, sB);
      g.moveTo(sA.sx, sA.sy)
        .lineTo(sB.sx, sB.sy)
        .stroke({ width: 4, color: 0x818cf8, alpha: 0.32 })
        .moveTo(sA.sx, sA.sy)
        .lineTo(sB.sx, sB.sy)
        .stroke({ width: 1.6, color: 0xe0e7ff, alpha: 0.78 });
    }
  }

  // 7) Wire Anchor live cord (Backstep Fan)
  if ((p.wireAnchorTargetId ?? 0) > 0 && (p.wireAnchorTimer ?? 0) > 0) {
    worldToScreenInto(p.x, p.y, 24, sA);
    for (let i = 0; i < world.activeEnemyCount; i++) {
      const e = world.enemies[i]!;
      if (e.state !== 'alive' || e.id !== p.wireAnchorTargetId) continue;
      worldToScreenInto(e.x, e.y, e.z + 24, sB);
      g.moveTo(sA.sx, sA.sy)
        .lineTo(sB.sx, sB.sy)
        .stroke({ width: 5, color: 0x2dd4bf, alpha: 0.4 })
        .moveTo(sA.sx, sA.sy)
        .lineTo(sB.sx, sB.sy)
        .stroke({ width: 2, color: 0xffffff, alpha: 0.92 });
      g.ellipse(sB.sx, sB.sy + 14, 18, 9).stroke({ width: 2.2, color: 0x2dd4bf, alpha: 0.85 });
      break;
    }
  }

  // 8) Rivet Gun spikes & Auto-Fuse glowing bolts on enemies
  const showFuse = world.hasSkill('sr_wpn_key');
  for (let i = 0; i < world.activeEnemyCount; i++) {
    const e = world.enemies[i]!;
    if (e.state !== 'alive') continue;
    if ((e.rivetTimer ?? 0) > 0) {
      worldToScreenInto(e.x, e.y, 0, sA);
      g.moveTo(sA.sx, sA.sy + 4)
        .lineTo(sA.sx, sA.sy - 46)
        .stroke({ width: 5, color: 0xef4444, alpha: 0.88, cap: 'round' })
        .moveTo(sA.sx, sA.sy + 2)
        .lineTo(sA.sx, sA.sy - 44)
        .stroke({ width: 2, color: 0xfef08a, alpha: 0.95, cap: 'round' });
    }
    if (showFuse && (e.repeaterBurstTimer ?? 0) > 0 && (e.repeaterBurstHits ?? 0) > 0) {
      worldToScreenInto(e.x, e.y, e.z + 32, sB);
      const pulse = 5 + Math.sin(timeSec * 24) * 2;
      g.circle(sB.sx, sB.sy, pulse + (e.repeaterBurstHits ?? 0) * 2)
        .fill({ color: 0xfef08a, alpha: 0.35 })
        .stroke({ width: 1.8, color: 0xfef08a, alpha: 0.92 });
    }
  }

  // 9) Prism Cage triangle fill when 3 Conduits are active!
  if (world.hasSkill('pc_ab2_key')) {
    let i0 = -1,
      i1 = -1,
      i2 = -1;
    for (let i = 0; i < world.prismConduits.length; i++) {
      if (!world.prismConduits[i]!.active) continue;
      if (i0 < 0) i0 = i;
      else if (i1 < 0) i1 = i;
      else {
        i2 = i;
        break;
      }
    }
    if (i2 >= 0) {
      worldToScreenInto(world.prismConduits[i0!]!.x, world.prismConduits[i0!]!.y, 8, sA);
      worldToScreenInto(world.prismConduits[i1!]!.x, world.prismConduits[i1!]!.y, 8, sB);
      worldToScreenInto(world.prismConduits[i2!]!.x, world.prismConduits[i2!]!.y, 8, sC);
      const pulse = 0.1 + Math.sin(timeSec * 6) * 0.04;
      const scanT = (timeSec * 1.4) % 1;
      g.poly([sA.sx, sA.sy, sB.sx, sB.sy, sC.sx, sC.sy])
        .fill({ color: 0xe879f9, alpha: pulse })
        .stroke({ width: 3.4, color: 0x22d3ee, alpha: 0.86 });
      g.poly([sA.sx, sA.sy, sB.sx, sB.sy, sC.sx, sC.sy]).stroke({ width: 1.4, color: 0xffffff, alpha: 0.65 });
      // Animated scanning laser crossing the triangle interior
      const sx1 = sA.sx + (sB.sx - sA.sx) * scanT;
      const sy1 = sA.sy + (sB.sy - sA.sy) * scanT;
      const sx2 = sA.sx + (sC.sx - sA.sx) * scanT;
      const sy2 = sA.sy + (sC.sy - sA.sy) * scanT;
      g.moveTo(sx1, sy1)
        .lineTo(sx2, sy2)
        .stroke({ width: 2.2, color: 0xfef08a, alpha: 0.55 });
      // Corner prism flare rings
      g.circle(sA.sx, sA.sy, 8 + Math.sin(timeSec * 10) * 2).stroke({ width: 1.8, color: 0xffffff, alpha: 0.8 });
      g.circle(sB.sx, sB.sy, 8 + Math.sin(timeSec * 10 + 2) * 2).stroke({ width: 1.8, color: 0xffffff, alpha: 0.8 });
      g.circle(sC.sx, sC.sy, 8 + Math.sin(timeSec * 10 + 4) * 2).stroke({ width: 1.8, color: 0xffffff, alpha: 0.8 });
    }
  }
}
