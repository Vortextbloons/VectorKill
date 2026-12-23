import { Graphics, Sprite } from 'pixi.js';
import type { Renderer } from './Renderer';
import type { World } from '../engine/world/World';
import { getEnemyArchetype, getEnemyAttack } from '../data/enemies';
import { GEM_COLORS, RARITY_COLORS } from '../data/items';
import { FLASK_RADIUS } from '../data/relicItems';
import { DOME_RADIUS, PAD_RADIUS } from '../data/travelItems';
import { isAirborne } from '../data/procScaling';
import { isInsideNullField } from '../engine/combat/StatusEffectSystem';
import { depthKey, ISO_SCALE_X, ISO_SCALE_Y, shadowScaleForHeight, worldToScreen } from './IsoMath';
import { drawEnemyStatus } from './EnemyRig';
import { drawLoadoutVfx } from './LoadoutVfxRenderer';
import { getMutationDefinition } from '../data/mutations';
import { MUTATION_SIGILS } from '../data/mutationVisuals';
import { isCombatPhase } from '../engine/RunPhases';
import {
  POOL_BLOOD_ORBS,
  POOL_CHESTS,
  POOL_ENEMIES,
  POOL_MIRROR_SILHOUETTES,
  POOL_STORM_COILS,
  POOL_TIME_GHOSTS,
  POOL_XP_GEMS,
} from '../engine/world/World';

export function renderGems(host: Renderer, world: World): void {
  const active = world.activeGemCount;
  const trails = host.gemTrails.clear();
  for (let i = 0; i < active; i++) {
    const gem = world.xpGems[i]!;
    const g = host.gemSprites[i]!;
    const bob = Math.sin(gem.bobPhase) * 3;
    const sx = (gem.x - gem.y) * ISO_SCALE_X;
    const sy = (gem.x + gem.y) * ISO_SCALE_Y - gem.z - 10 - bob;
    host.showEntity(g, host.view.contains(sx, sy, gem.magnetized ? 128 : 24));
    if (!g.visible) continue;
    g.position.set(sx, sy);
    g.zIndex = depthKey(gem.x, gem.y);
    g.texture = host.textures.gems[gem.tier]!;
    const size = 5 + gem.tier * 1.9;
    const col = GEM_COLORS[gem.tier]!;
    if (gem.magnetized) {
      // Project the last 55 ms of velocity into the gem's local screen space.
      const tx = (gem.vy - gem.vx) * ISO_SCALE_X * 0.055;
      const ty = (gem.vz - (gem.vx + gem.vy) * ISO_SCALE_Y) * 0.055;
      trails
        .moveTo(sx + tx, sy + ty)
        .lineTo(sx, sy)
        .stroke({ width: size * 0.85, color: col, alpha: 0.32 });
      trails
        .moveTo(sx + tx * 0.62, sy + ty * 0.62)
        .lineTo(sx, sy)
        .stroke({ width: 1.6, color: 0xffffff, alpha: 0.72 });
    }
  }
  for (let i = active; i < host.previousGems; i++) host.showEntity(host.gemSprites[i]!, false);
  host.previousGems = active;
}

export function renderBloodOrbs(host: Renderer, world: World): void {
  const active = world.activeBloodOrbCount;
  for (let i = 0; i < active; i++) {
    const o = world.bloodOrbs[i]!;
    const g = host.bloodOrbGraphics[i]!;
    const bob = Math.sin(o.bobPhase) * 3.5;
    const op = worldToScreen(o.x, o.y, o.z + 10 + bob);
    if (!host.view.contains(op.sx, op.sy, 80)) {
      g.visible = false;
      continue;
    }
    g.visible = true;
    g.clear();
    g.position.set(op.sx, op.sy);
    g.zIndex = depthKey(o.x, o.y);

    const blink = o.life < 2 ? 0.55 + Math.sin(host.timeSec * 24 + i) * 0.4 : 1;
    const pulse = 1 + Math.sin(host.timeSec * 7 + o.bobPhase) * 0.14;
    // Outer ruby aura
    g.circle(0, 0, 12.5 * pulse).fill({ color: 0xf43f5e, alpha: 0.22 * blink });
    g.circle(0, 0, 8.5 * pulse).fill({ color: 0xbe123c, alpha: 0.52 * blink });
    // Core glowing blood orb + specular rose glint
    g.circle(0, 0, 6.4)
      .fill({ color: 0xf43f5e, alpha: 0.96 * blink })
      .stroke({ width: 1.4, color: 0xfda4af, alpha: 0.9 * blink });
    g.circle(-2, -2, 2.2).fill({ color: 0xffe4e6, alpha: 0.95 * blink });
    // Orbiting tether ring
    const ang = host.timeSec * 4 + o.bobPhase;
    g.circle(Math.cos(ang) * 9, Math.sin(ang) * 4.5, 1.8).fill({ color: 0xfda4af, alpha: 0.85 * blink });
  }
  for (let i = active; i < host.bloodOrbGraphics.length; i++) {
    const g = host.bloodOrbGraphics[i]!;
    if (g.visible) g.visible = false;
  }
}

export function renderStormCoils(host: Renderer, world: World): void {
  const link = host.itemLinkG;
  link.clear();

  const active = world.activeStormCoilCount;
  for (let i = 0; i < active; i++) {
    const c = world.stormCoils[i]!;
    const g = host.stormCoilGraphics[i]!;
    const cp = worldToScreen(c.x, c.y, c.dropZ);
    const rx = c.blastRadius * ISO_SCALE_X * Math.SQRT2;
    const ry = c.blastRadius * ISO_SCALE_Y * Math.SQRT2;
    if (!host.view.contains(cp.sx, cp.sy, Math.max(rx, ry) + 80)) {
      g.visible = false;
      continue;
    }
    g.visible = true;
    g.clear();
    g.position.set(cp.sx, cp.sy);
    g.zIndex = depthKey(c.x, c.y);

    const ready = c.triggerCooldown <= 0;
    const lifeRatio = Math.max(0, c.life / Math.max(0.01, c.maxLife));
    const flash = c.pulseFlashTimer > 0;
    const pulse = 0.78 + Math.sin(host.timeSec * 12 + c.bobPhase) * 0.22;

    // Subtle floor thunderclap radius ring + duration sweep
    g.ellipse(0, 0, rx, ry).stroke({
      width: flash ? 2.6 : 1.4,
      color: ready ? 0x38bdf8 : 0x64748b,
      alpha: flash ? 0.65 : 0.24 * pulse,
    });
    // Remaining life arc at base
    g.ellipse(0, 0, 22, 11).stroke({ width: 2.2, color: 0x38bdf8, alpha: 0.28 });
    const endAng = -Math.PI * 0.5 + lifeRatio * Math.PI * 2;
    g.arc(0, 0, 18, -Math.PI * 0.5, endAng, false).stroke({ width: 2.4, color: 0x7dd3fc, alpha: 0.85 });

    // Tripod base
    g.moveTo(-12, 3)
      .lineTo(0, -10)
      .lineTo(12, 3)
      .moveTo(0, 6)
      .lineTo(0, -10)
      .stroke({ width: 3.4, color: 0x334155, alpha: 0.96, cap: 'round' });
    // Central steel rod
    g.moveTo(0, -4).lineTo(0, -48).stroke({ width: 4.4, color: 0x94a3b8, alpha: 0.98, cap: 'round' });
    // Stacked glowing copper/cyan toroidal coils
    const coilCol = flash ? 0xffffff : ready ? 0x38bdf8 : 0x64748b;
    for (let k = 0; k < 3; k++) {
      const y = -18 - k * 9.5;
      const w = 10 - k * 1.2;
      g.ellipse(0, y, w, 3.6).stroke({ width: 2.6, color: coilCol, alpha: 0.95 });
    }
    // Capacitor sphere orb on top
    g.circle(0, -50, flash ? 14 : 10 * pulse).fill({ color: 0x38bdf8, alpha: flash ? 0.5 : 0.28 });
    g.circle(0, -50, 6.2).fill({ color: flash ? 0xffffff : coilCol, alpha: 0.98 });
    g.circle(0, -50, 3.0).fill({ color: 0xffffff, alpha: 0.98 });
  }
  for (let i = active; i < host.stormCoilGraphics.length; i++) {
    const g = host.stormCoilGraphics[i]!;
    if (g.visible) g.visible = false;
  }

  // Electric trap grid plasma tether between 2 active coils within 380px
  if (active >= 2) {
    const a = world.stormCoils[0]!;
    const b = world.stormCoils[1]!;
    if (a.active && b.active && Math.hypot(b.x - a.x, b.y - a.y) <= 380) {
      const sa = worldToScreen(a.x, a.y, a.dropZ + 48);
      const sb = worldToScreen(b.x, b.y, b.dropZ + 48);
      const j1 = Math.sin(host.timeSec * 38) * 6;
      const j2 = Math.cos(host.timeSec * 44) * 6;
      const mx1 = sa.sx + (sb.sx - sa.sx) * 0.33 + j1;
      const my1 = sa.sy + (sb.sy - sa.sy) * 0.33 - j1 * 0.6;
      const mx2 = sa.sx + (sb.sx - sa.sx) * 0.66 - j2;
      const my2 = sa.sy + (sb.sy - sa.sy) * 0.66 + j2 * 0.6;
      link
        .moveTo(sa.sx, sa.sy)
        .lineTo(mx1, my1)
        .lineTo(mx2, my2)
        .lineTo(sb.sx, sb.sy)
        .stroke({ width: 3.6, color: 0x38bdf8, alpha: 0.35, cap: 'round', join: 'round' })
        .moveTo(sa.sx, sa.sy)
        .lineTo(mx1, my1)
        .lineTo(mx2, my2)
        .lineTo(sb.sx, sb.sy)
        .stroke({ width: 1.4, color: 0xe0f2fe, alpha: 0.72, cap: 'round', join: 'round' });
    }
  }
}

export function renderTimeGhosts(host: Renderer, world: World): void {
  const active = world.activeTimeGhostCount;
  for (let i = 0; i < active; i++) {
    const tg = world.timeGhosts[i]!;
    const g = host.timeGhostGraphics[i]!;
    const gp = worldToScreen(tg.x, tg.y, 0);
    if (!host.view.contains(gp.sx, gp.sy, tg.slowRadius * 1.3 + 80)) {
      g.visible = false;
      continue;
    }
    g.visible = true;
    g.clear();
    g.position.set(gp.sx, gp.sy);
    g.zIndex = depthKey(tg.x, tg.y) - 0.2;

    const prog = 1 - Math.max(0, tg.timer / Math.max(0.01, tg.duration));
    const pulse = 0.72 + Math.sin(host.timeSec * 16 + i) * 0.28;
    const rx = tg.slowRadius * ISO_SCALE_X * Math.SQRT2;
    const ry = tg.slowRadius * ISO_SCALE_Y * Math.SQRT2;

    // Temporal dilation bubble ring
    g.ellipse(0, 0, rx, ry).stroke({ width: 1.8, color: 0xfbbf24, alpha: 0.22 * (1 - prog * 0.4) });
    // Shrinking golden clock ring at feet
    const clockR = 34 - prog * 18;
    g.ellipse(0, 0, clockR, clockR * 0.5).stroke({ width: 2.6, color: 0xfef08a, alpha: 0.75 * pulse });
    // Rotating clock hand
    const handA = -Math.PI * 0.5 + prog * Math.PI * 2;
    g.moveTo(0, 0)
      .lineTo(Math.cos(handA) * 20, Math.sin(handA) * 10)
      .stroke({ width: 2.2, color: 0xfbbf24, alpha: 0.9, cap: 'round' });

    // Translucent golden-cyan stickman ghost figure
    const a = 0.48 + prog * 0.35;
    g.moveTo(-7, 0)
      .lineTo(0, -18)
      .lineTo(7, 0)
      .moveTo(0, -18)
      .lineTo(0, -37)
      .moveTo(-11, -24)
      .lineTo(0, -34)
      .lineTo(12, -25)
      .stroke({ width: 4.2, color: 0xfbbf24, alpha: a, cap: 'round', join: 'round' });
    g.circle(0, -46, 7.6).fill({ color: 0xfef08a, alpha: a });
    // Brass Hourglass glyph + falling golden sand motes above the ghost.
    const hy = -68;
    g.poly([-7, hy - 8, 7, hy - 8, 0, hy, 7, hy + 8, -7, hy + 8, 0, hy])
      .fill({ color: 0xfbbf24, alpha: 0.25 + prog * 0.35 })
      .stroke({ width: 1.5, color: 0xfef08a, alpha: 0.85 });
    const sandY = hy + ((host.timeSec * 22 + i * 3) % 7);
    g.circle(0, sandY, 1.5).fill({ color: 0xffffff, alpha: 0.92 });
  }
  for (let i = active; i < host.timeGhostGraphics.length; i++) {
    const g = host.timeGhostGraphics[i]!;
    if (g.visible) g.visible = false;
  }
}

export function renderMirrors(host: Renderer, world: World): void {
  const active = world.activeMirrorSilhouetteCount;
  const pScreen = worldToScreen(world.player.x, world.player.y, 24);
  for (let i = 0; i < active; i++) {
    const m = world.mirrorSilhouettes[i]!;
    const g = host.mirrorGraphics[i]!;
    const mp = worldToScreen(m.x, m.y, 0);
    if (!host.view.contains(mp.sx, mp.sy, 110)) {
      g.visible = false;
      continue;
    }
    g.visible = true;
    g.clear();
    g.position.set(mp.sx, mp.sy);
    g.zIndex = depthKey(m.x, m.y);

    const flash = m.flashTimer > 0;
    const lifeRatio = Math.max(0, m.life / Math.max(0.01, m.maxLife));
    const alpha = lifeRatio < 0.15 ? (lifeRatio / 0.15) * 0.85 : 0.85;
    const pulse = 0.8 + Math.sin(host.timeSec * 10 + i) * 0.2;

    // Reflective tether shimmer line connecting player and Mirror Silhouette
    host.itemLinkG
      .moveTo(pScreen.sx, pScreen.sy)
      .lineTo(mp.sx, mp.sy - 24)
      .stroke({ width: 1.5, color: 0xe2e8f0, alpha: 0.22 * alpha });

    // Rotating crystalline diamond mirror halo at feet
    g.ellipse(0, 0, 28, 14).stroke({ width: 2.0, color: flash ? 0xffffff : 0x38bdf8, alpha: 0.65 * alpha });
    g.poly([0, -56, 20 * pulse, -28, 0, 0, -20 * pulse, -28]).stroke({
      width: flash ? 2.6 : 1.4,
      color: 0xe2e8f0,
      alpha: 0.45 * alpha,
    });

    // Crystalline silver-cyan mirrored stickman silhouette
    const bodyCol = flash ? 0xffffff : 0xe2e8f0;
    const outCol = 0x38bdf8;
    g.moveTo(-8, 0)
      .lineTo(0, -18)
      .lineTo(8, 0)
      .moveTo(0, -18)
      .lineTo(0, -37)
      .moveTo(-12, -26)
      .lineTo(0, -34)
      .lineTo(13, -24)
      .stroke({ width: 6.2, color: outCol, alpha: 0.45 * alpha, cap: 'round', join: 'round' })
      .moveTo(-8, 0)
      .lineTo(0, -18)
      .lineTo(8, 0)
      .moveTo(0, -18)
      .lineTo(0, -37)
      .moveTo(-12, -26)
      .lineTo(0, -34)
      .lineTo(13, -24)
      .stroke({ width: 3.4, color: bodyCol, alpha: alpha * 0.92, cap: 'round', join: 'round' });
    g.circle(0, -46, 7.6)
      .fill({ color: bodyCol, alpha: alpha * 0.9 })
      .stroke({ width: 2.0, color: outCol, alpha: alpha * 0.85 });
  }
  for (let i = active; i < host.mirrorGraphics.length; i++) {
    const g = host.mirrorGraphics[i]!;
    if (g.visible) g.visible = false;
  }
}

export function renderChests(host: Renderer, world: World): void {
  const active = world.activeChestCount;
  for (let i = 0; i < active; i++) {
    const ch = world.chests[i]!;
    const g = host.chestGraphics[i]!;
    g.visible = true;
    g.clear();

    const col = RARITY_COLORS[ch.rarity].num;
    const isOpening = ch.state === 'opening';
    const progress = isOpening ? Math.min(1, Math.max(0, ch.openingTimer / Math.max(0.01, ch.openingDuration))) : 0;
    // Opening beats: 0-.22 rattle, .22-.55 charge, .55-.8 crack, .8-1 lid burst.
    const charge = Math.max(0, Math.min(1, (progress - 0.22) / 0.33));
    const crack = Math.max(0, Math.min(1, (progress - 0.55) / 0.25));
    const burstT = Math.max(0, Math.min(1, (progress - 0.8) / 0.2));
    const burstEase = 1 - Math.pow(1 - burstT, 3);
    const overshoot = burstT > 0 ? Math.sin(burstT * Math.PI) * 0.35 : 0;
    const rattle = isOpening && progress < 0.55 ? Math.sin(host.timeSec * 72 + i * 1.7) * 1.6 * (0.4 + progress) : 0;

    const bob = isOpening ? charge * -4 + burstEase * -6 : Math.sin(ch.bobPhase) * 3.5;
    const cp = worldToScreen(ch.x, ch.y, ch.z + 10 + bob);
    // Beam peaks at 390 * 1.55 = 605px upward (full charge + burst): cull
    // only when neither chest nor its tallest beam can enter the viewport.
    if (
      Math.abs(cp.sx - host.view.x) > host.view.halfWidth + 160 ||
      cp.sy - 605 > host.view.y + host.view.halfHeight ||
      cp.sy < host.view.y - host.view.halfHeight - 60
    ) {
      g.visible = false;
      continue;
    }
    g.position.set(cp.sx + rattle, cp.sy);
    g.zIndex = depthKey(ch.x, ch.y);

    const scale = (ch.rarity === 'legendary' ? 1.22 : ch.rarity === 'rare' ? 1.1 : 1) * (1 + burstEase * 0.08);
    const beamBoost = 1 + charge * 0.9 + burstEase * 0.9;
    const beamAlpha = (ch.rarity === 'legendary' ? 0.16 : 0.11) * (1 + charge * 1.1 + burstEase * 1.4);
    const beamH = 390 * (1 + charge * 0.25 + burstEase * 0.3);

    // Layered sky beam, segmented so it fades with height (visible from across the dojo).
    const segs = 4;
    for (let s = 0; s < segs; s++) {
      const f0 = s / segs;
      const f1 = (s + 1) / segs;
      const w0 = (26 - f0 * 18) * scale * beamBoost;
      const w1 = (26 - f1 * 18) * scale * beamBoost;
      const y0 = 6 - f0 * beamH;
      const y1 = 6 - f1 * beamH;
      g.poly([-w0, y0, w0, y0, w1, y1, -w1, y1]).fill({
        color: col,
        alpha: beamAlpha * (1 - f0 * 0.72),
      });
    }
    // White-hot core thread, breathing with the seal.
    const corePulse = 0.75 + Math.sin(host.timeSec * 7 + ch.bobPhase) * 0.25;
    g.poly([-3.2 * beamBoost, 4, 3.2 * beamBoost, 4, 1.2, -beamH, -1.2, -beamH]).fill({
      color: 0xffffff,
      alpha: (ch.rarity === 'legendary' ? 0.34 : 0.22) * corePulse * (1 + charge + burstEase),
    });

    // Ground rings: idle beacon pulses outward; while charging, a contraction ring reels energy in.
    const pulse = 1 + Math.sin(host.timeSec * 6.5 + i) * 0.16;
    g.ellipse(0, 4, 24 * scale * pulse, 12 * scale * pulse).stroke({ width: 2.2, color: col, alpha: 0.65 });
    for (let r = 0; r < 2; r++) {
      const phase = (host.timeSec * 0.5 + i * 0.31 + r * 0.5) % 1;
      const rr = (20 + phase * 34) * scale;
      g.ellipse(0, 4, rr, rr * 0.5).stroke({
        width: 1.8 * (1 - phase) + 0.4,
        color: col,
        alpha: (1 - phase) * 0.5 * (1 - charge * 0.6),
      });
    }
    if (isOpening && charge > 0) {
      const rr = (54 - charge * 28) * scale;
      g.ellipse(0, 4, rr, rr * 0.5).stroke({ width: 2.6, color: 0xffffff, alpha: 0.75 * charge });
    }

    // Orbiting diamond sparks + motes spiralling up the beam.
    const orbitSpeed = 1.9 + charge * 3.4 + burstEase * 4;
    for (let k = 0; k < 4; k++) {
      const ang = host.timeSec * orbitSpeed + k * (Math.PI * 0.5) + ch.bobPhase;
      const ox = Math.cos(ang) * 27 * scale;
      const oy = Math.sin(ang) * 13 * scale - 2;
      g.poly([ox, oy - 3.4, ox + 2.6, oy, ox, oy + 3.4, ox - 2.6, oy]).fill({
        color: k % 2 === 0 ? col : 0xffffff,
        alpha: 0.85,
      });
    }
    for (let m = 0; m < 3; m++) {
      const cyc = (host.timeSec * (0.16 + charge * 0.22) + m / 3 + ch.bobPhase * 0.06) % 1;
      const my = -8 - cyc * (105 + charge * 45);
      const mx = Math.sin(host.timeSec * 3.2 + m * 2.1 + ch.bobPhase) * (8 + cyc * 11);
      g.circle(mx, my, 1.6 + (1 - cyc) * 1.6).fill({
        color: m === 0 ? 0xffffff : col,
        alpha: (1 - cyc) * (0.45 + charge * 0.5),
      });
    }

    // Beveled 2.5D isometric chest box.
    g.poly([-14 * scale, -4, 0, 4, 0, 14, -14 * scale, 6])
      .fill({ color: 0x1e2433 })
      .stroke({ width: 1.5, color: col, alpha: 0.9 });
    g.poly([0, 4, 14 * scale, -4, 14 * scale, 6, 0, 14])
      .fill({ color: 0x141926 })
      .stroke({ width: 1.5, color: col, alpha: 0.9 });

    // Light leaking through the cracking seam, then blasting out at the burst.
    const leak = Math.max(crack, burstEase);
    if (leak > 0.02) {
      g.ellipse(0, 0 - crack * 3, (12 + burstEase * 8) * scale, 2.5 + crack * 2 + burstEase * 5).fill({
        color: 0xffffff,
        alpha: leak * 0.9,
      });
      g.ellipse(0, -2 - crack * 3, (17 + burstEase * 12) * scale, 5 + burstEase * 7).fill({
        color: col,
        alpha: leak * 0.55,
      });
    }

    // Lid: lifts, tilts back on its hinge, and pops with an overshoot at the burst.
    const lidLift = crack * 5 + burstEase * 17 + overshoot * 5;
    const lidTilt = burstEase * -0.42;
    const lidCx = -burstEase * 4;
    const lidCy = -4 - lidLift;
    const cosT = Math.cos(lidTilt);
    const sinT = Math.sin(lidTilt);
    const lx0 = 0,
      ly0 = -12,
      lx1 = 14 * scale,
      ly1 = -4,
      lx2 = 0,
      ly2 = 4,
      lx3 = -14 * scale,
      ly3 = -4;
    const rx0 = lidCx + (lx0 - 0) * cosT - (ly0 + 4) * sinT;
    const ry0 = lidCy + (lx0 - 0) * sinT + (ly0 + 4) * cosT;
    const rx1 = lidCx + (lx1 - 0) * cosT - (ly1 + 4) * sinT;
    const ry1 = lidCy + (lx1 - 0) * sinT + (ly1 + 4) * cosT;
    const rx2 = lidCx + (lx2 - 0) * cosT - (ly2 + 4) * sinT;
    const ry2 = lidCy + (lx2 - 0) * sinT + (ly2 + 4) * cosT;
    const rx3 = lidCx + (lx3 - 0) * cosT - (ly3 + 4) * sinT;
    const ry3 = lidCy + (lx3 - 0) * sinT + (ly3 + 4) * cosT;
    g.poly([rx0, ry0, rx1, ry1, rx2, ry2, rx3, ry3])
      .fill({ color: col, alpha: 0.92 })
      .stroke({ width: 1.6, color: 0xfefce8, alpha: 0.9 });

    // Latch clasp: rattles, then flies off as the lid pops.
    const latchX = rattle * 0.6 + burstEase * 5;
    const latchY = -1 + burstEase * 13;
    g.rect(-3 + latchX, latchY, 6, 7).fill({ color: 0xfefce8, alpha: 0.95 - burstEase * 0.45 });
  }

  for (let i = active; i < host.chestGraphics.length; i++) {
    const g = host.chestGraphics[i]!;
    if (g.visible) g.visible = false;
  }
}
