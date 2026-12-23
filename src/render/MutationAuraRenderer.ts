import type { Container, Graphics } from 'pixi.js';
import { Graphics as PixiGraphics } from 'pixi.js';
import type { World } from '../engine/world/World';
import { isCombatPhase } from '../engine/RunPhases';
import { ISO_SCALE_X, ISO_SCALE_Y, worldToScreenInto } from './IsoMath';
import { MUTATION_SIGILS, type MutationSigilShape } from '../data/mutationVisuals';
import { SYNERGY_COLOR_A, SYNERGY_COLOR_B, VISUAL_SYNERGIES, type SynergyGlyph } from '../data/visualSynergies';

const TAU = Math.PI * 2;

/**
 * Draws the mutation identity layer around the player:
 * - an orbiting constellation of per-mutation sigils (ranks grow their size),
 * - combined resonance rings when paired upgrades are active,
 * - compact charge indicators for cadence mutations.
 * Runs after the player rig on the additive vfx layer.
 */
export class MutationAuraRenderer {
  private readonly g = new PixiGraphics();
  private readonly chest = { sx: 0, sy: 0 };
  private readonly ground = { sx: 0, sy: 0 };

  constructor(layer: Container) {
    this.g.blendMode = 'add';
    layer.addChild(this.g);
  }

  update(world: World, timeSec: number): void {
    const g = this.g;
    g.clear();
    if (!isCombatPhase(world.phase)) return;
    const p = world.player;
    if (p.hp <= 0) return;

    const chest = this.chest;
    const ground = this.ground;
    worldToScreenInto(p.x, p.y, p.z + 24, chest);
    worldToScreenInto(p.x, p.y, 2, ground);

    this.drawConstellation(g, world, timeSec, chest.sx, chest.sy);
    this.drawResonances(g, world, timeSec, ground.sx, ground.sy);
    this.drawStateRings(g, world, timeSec, ground.sx, ground.sy);
  }

  private drawConstellation(g: PixiGraphics, world: World, timeSec: number, cx: number, cy: number): void {
    const p = world.player;
    const mutations = world.activeMutations;
    const count = mutations.length;
    if (count === 0) return;

    const motion = Math.min(1, p.speedRatio);
    const rx = 39 + motion * 5;
    const ry = 19.5 + motion * 2.5;
    const speed = 0.72 + motion * 0.32 + (p.dashTimer > 0 ? 1.8 : 0);
    const step = TAU / count;
    // Tilt from the continuous screen-space facing vector, not atan2: the
    // vertical component is periodic, so turning across the ±π wrap (facing
    // screen-left) shifts the constellation smoothly instead of snapping by
    // 0.32π. Amplitude matches the old max tilt (0.16π ≈ 0.5).
    const screenFacingX = (p.facingX - p.facingY) * ISO_SCALE_X;
    const screenFacingY = (p.facingX + p.facingY) * ISO_SCALE_Y;
    const facingLen = Math.hypot(screenFacingX, screenFacingY);
    const facingTilt = facingLen > 0.001 ? (screenFacingY / facingLen) * 0.5 : 0;

    for (let i = 0; i < count; i++) {
      const up = mutations[i]!;
      const sigil = MUTATION_SIGILS[up.id];
      if (!sigil) continue;
      const ang = timeSec * speed + i * step + facingTilt;
      const x = cx + Math.cos(ang) * rx;
      const y = cy + Math.sin(ang) * ry;
      // Front (lower on screen) sigils are brighter, giving a soft 2.5D depth cue.
      const front = Math.sin(ang) * 0.5 + 0.5;
      const depthFade = 0.62 + front * 0.38;
      const pulse = 0.82 + Math.sin(timeSec * 4.6 + i * 1.7) * 0.18;
      const scale = 4.3 + Math.min(1.5, (up.stacks - 1) * 0.16);
      const alpha = depthFade * pulse;

      // Faint colored halo disc behind each sigil.
      g.circle(x, y, scale * 1.9).fill({ color: sigil.color, alpha: 0.1 * depthFade });
      // Trailing mote along the orbit path.
      const trailAng = ang - 0.24;
      g.circle(cx + Math.cos(trailAng) * rx, cy + Math.sin(trailAng) * ry, 1.3).fill({
        color: sigil.color,
        alpha: 0.35 * depthFade,
      });

      drawSigil(g, sigil.shape, x, y, scale, sigil.color, alpha, timeSec * 0.85 + i * 1.13);
    }
  }

  private drawResonances(g: PixiGraphics, world: World, timeSec: number, cx: number, cy: number): void {
    const mask = world.synergyMask;
    if (mask === 0) return;

    let ordinal = 0;
    for (let i = 0; i < VISUAL_SYNERGIES.length; i++) {
      if ((mask & (1 << i)) === 0) continue;
      const def = VISUAL_SYNERGIES[i]!;
      const colA = SYNERGY_COLOR_A[def.id]!;
      const colB = SYNERGY_COLOR_B[def.id]!;
      drawSynergyRing(g, def.glyph, cx, cy, 35 + ordinal * 8, timeSec, i, colA, colB);
      ordinal++;
      if (ordinal >= 3) break;
    }
  }

  private drawStateRings(g: PixiGraphics, world: World, timeSec: number, cx: number, cy: number): void {
    const p = world.player;

    // Phase Pulse: thin charge sweep around the feet counting down to the next pulse.
    const phaseStacks = world.getMutationStacks('phase_shifter');
    if (phaseStacks > 0) {
      const interval = Math.max(2.0, 5.8 - 3.6 * (1 - Math.exp(-(phaseStacks - 1) * 0.3)));
      const progress = Math.min(1, p.phasePulseTimer / interval);
      const ready = progress > 0.82;
      const pulse = ready ? 0.72 + Math.sin(timeSec * 16) * 0.24 : 0.5;
      const a0 = -Math.PI * 0.5;
      const a1 = a0 + progress * TAU;
      if (progress > 0.01) {
        drawIsoArc(g, cx, cy, 27, 13.5, a0, a1, ready ? 2.8 : 1.8, 0x38bdf8, 0.55 + progress * 0.3);
      }
      drawIsoArc(g, cx, cy, 27, 13.5, 0, TAU, 1.1, 0x0ea5e9, 0.2);
      const headA = a1;
      g.circle(cx + Math.cos(headA) * 27, cy + Math.sin(headA) * 13.5, ready ? 3.2 : 2.2).fill({
        color: 0xe0f2fe,
        alpha: 0.65 + pulse * 0.3,
      });
    }

    // Verdant Cadence: four leaf pips charge up around the feet.
    if (world.getMutationStacks('verdant_cadence') > 0) {
      const charge = p.attackCounter % 4;
      for (let k = 0; k < 4; k++) {
        const a = timeSec * 0.9 + (k * TAU) / 4 + Math.PI * 0.25;
        const x = cx + Math.cos(a) * 23;
        const y = cy + Math.sin(a) * 11.5;
        const lit = k < charge;
        const nextUp = k === charge;
        const pulse = nextUp ? 0.65 + Math.sin(timeSec * 8) * 0.35 : 1;
        g.moveTo(x, y - 3.4)
          .quadraticCurveTo(x + 3.6, y - 1, x + 2.4, y + 2.6)
          .quadraticCurveTo(x - 1.6, y + 1.6, x, y - 3.4)
          .closePath()
          .fill({ color: lit ? 0x34d399 : 0x065f46, alpha: (lit ? 0.9 : 0.4) * pulse });
        if (lit || nextUp) {
          g.moveTo(x, y - 3.4)
            .lineTo(x + 2.4, y + 2.6)
            .stroke({ width: 1.1, color: 0xa7f3d0, alpha: (lit ? 0.8 : 0.4) * pulse, cap: 'round' });
        }
      }
    }

    // Twin Tempest: the echo window left after Tempest Draw shows as a rose double ring.
    if (p.tempestEchoWindowTimer > 0 && world.getMutationStacks('twin_tempest') > 0) {
      const fade = Math.min(1, p.tempestEchoWindowTimer * 1.5);
      const spin = timeSec * 1.8;
      drawArcSegments(g, cx, cy, 33, 16.5, spin, 3, 1.15, 1.8, 0xf43f5e, 0.5 * fade);
      drawArcSegments(g, cx, cy, 38, 19, -spin * 1.25 + 0.5, 3, 1.15, 1.4, 0xfef2f2, 0.38 * fade);
    }
  }

  destroy(): void {
    this.g.destroy();
  }
}

function drawIsoArc(
  g: Graphics,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  a0: number,
  a1: number,
  width: number,
  color: number,
  alpha: number,
  segs = 12,
): void {
  for (let i = 0; i <= segs; i++) {
    const a = a0 + ((a1 - a0) * i) / segs;
    const x = cx + Math.cos(a) * rx;
    const y = cy + Math.sin(a) * ry;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.stroke({ width, color, alpha, cap: 'round' });
}

function drawArcSegments(
  g: Graphics,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  start: number,
  count: number,
  span: number,
  width: number,
  color: number,
  alpha: number,
): void {
  const step = TAU / count;
  const perSeg = 6;
  for (let s = 0; s < count; s++) {
    const a0 = start + s * step;
    const a1 = a0 + span;
    for (let k = 0; k <= perSeg; k++) {
      const a = a0 + ((a1 - a0) * k) / perSeg;
      const x = cx + Math.cos(a) * rx;
      const y = cy + Math.sin(a) * ry;
      if (k === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
  }
  g.stroke({ width, color, alpha, cap: 'round' });
}

function drawSynergyRing(
  g: Graphics,
  glyph: SynergyGlyph,
  cx: number,
  cy: number,
  radius: number,
  timeSec: number,
  seed: number,
  colA: number,
  colB: number,
): void {
  const rx = radius;
  const ry = radius * 0.5;
  const pulse = 0.8 + Math.sin(timeSec * 4 + seed * 1.3) * 0.2;
  const spin = timeSec * 0.66 * (seed % 2 === 0 ? 1 : -1) + seed;

  // Outer rotating 4-arc ring in color A, inner counter-rotating 3-arc ring in color B.
  drawArcSegments(g, cx, cy, rx, ry, spin, 4, 0.72, 2.1, colA, 0.6 * pulse);
  drawArcSegments(g, cx, cy, rx * 0.72, ry * 0.72, -spin * 1.25 + 0.4, 3, 0.84, 1.5, colB, 0.52 * pulse);
  drawIsoArc(g, cx, cy, rx * 0.46, ry * 0.46, -spin * 0.6, -spin * 0.6 + TAU, 1.0, colA, 0.22 * pulse);

  drawSynergyGlyph(g, glyph, cx, cy, rx, ry, timeSec, seed, colA, colB, 0.78 * pulse);

  // Two counter-orbiting motes riding the outer ring.
  for (let k = 0; k < 2; k++) {
    const a = spin * 1.7 + k * Math.PI;
    g.circle(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, 2.1).fill({
      color: k === 0 ? colA : colB,
      alpha: 0.88 * pulse,
    });
  }
}

function drawSynergyGlyph(
  g: Graphics,
  glyph: SynergyGlyph,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  timeSec: number,
  seed: number,
  colA: number,
  colB: number,
  alpha: number,
): void {
  switch (glyph) {
    case 'vortex': {
      for (let arm = 0; arm < 3; arm++) {
        for (let k = 0; k <= 8; k++) {
          const f = k / 8;
          const a = timeSec * 2.1 + arm * (TAU / 3) + seed + f * 2.6;
          const x = cx + Math.cos(a) * rx * f * 0.86;
          const y = cy + Math.sin(a) * ry * f * 0.86;
          if (k === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
      }
      g.stroke({ width: 1.7, color: colB, alpha, cap: 'round' });
      drawSatelliteDiamonds(g, cx, cy, rx * 0.88, ry * 0.88, timeSec * -1.5 + seed, 3, 2.6, colA, alpha);
      break;
    }
    case 'well': {
      for (let k = 0; k < 10; k++) {
        const a = timeSec * 0.5 + (k * TAU) / 10 + seed;
        const c = Math.cos(a);
        const s = Math.sin(a);
        g.moveTo(cx + c * rx * 0.9, cy + s * ry * 0.9)
          .lineTo(cx + c * rx * 0.58, cy + s * ry * 0.58)
          .stroke({ width: 1.3, color: k % 2 === 0 ? colA : colB, alpha: alpha * 0.8, cap: 'round' });
      }
      drawIsoArc(g, cx, cy, rx * 0.45, ry * 0.45, 0, TAU, 1.4, colB, alpha * 0.9);
      break;
    }
    case 'tempest': {
      for (let arm = 0; arm < 3; arm++) {
        const base = timeSec * 2.4 + (arm * TAU) / 3 + seed;
        drawIsoArc(
          g,
          cx,
          cy,
          rx * (0.55 + arm * 0.13),
          ry * (0.55 + arm * 0.13),
          base,
          base + 2.1,
          1.8,
          arm % 2 === 0 ? colA : colB,
          alpha,
        );
      }
      break;
    }
    case 'prism': {
      g.moveTo(cx, cy - ry * 0.82)
        .lineTo(cx + rx * 0.6, cy + ry * 0.42)
        .lineTo(cx - rx * 0.6, cy + ry * 0.42)
        .closePath()
        .stroke({ width: 1.7, color: colA, alpha, join: 'round' });
      g.moveTo(cx - rx * 0.6, cy + ry * 0.42)
        .lineTo(cx + rx * 0.16, cy + ry * 0.08)
        .lineTo(cx, cy - ry * 0.82)
        .moveTo(cx + rx * 0.16, cy + ry * 0.08)
        .lineTo(cx + rx * 0.6, cy + ry * 0.42)
        .stroke({ width: 1.1, color: colB, alpha: alpha * 0.85, join: 'round' });
      break;
    }
    case 'gale': {
      for (let arm = 0; arm < 3; arm++) {
        const base = timeSec * 3.2 * (arm % 2 === 0 ? 1 : -1) + arm * 2.1 + seed;
        const r = 0.58 + arm * 0.15;
        drawIsoArc(g, cx, cy, rx * r, ry * r, base, base + 1.55, 1.9, arm === 1 ? colB : colA, alpha * 0.9);
      }
      break;
    }
    case 'stasis': {
      const spin = timeSec * 0.6 + seed;
      for (let k = 0; k < 4; k++) {
        const a = spin + (k * TAU) / 4;
        const c = Math.cos(a);
        const s = Math.sin(a);
        g.moveTo(cx + c * rx * 0.58, cy + s * ry * 0.58)
          .lineTo(cx + c * rx * 0.9, cy + s * ry * 0.9)
          .stroke({ width: 2.0, color: k % 2 === 0 ? colA : colB, alpha, cap: 'round' });
      }
      g.moveTo(cx, cy)
        .lineTo(cx + Math.cos(timeSec * 1.4 + seed) * rx * 0.34, cy + Math.sin(timeSec * 1.4 + seed) * ry * 0.34)
        .stroke({ width: 1.6, color: colB, alpha, cap: 'round' });
      drawIsoArc(g, cx, cy, rx * 0.36, ry * 0.36, 0, TAU, 1.3, colA, alpha * 0.85);
      break;
    }
    case 'echo': {
      drawIsoArc(g, cx, cy, rx * 0.82, ry * 0.82, 0.25, 1.45, 2.0, colA, alpha * 0.9);
      drawIsoArc(g, cx, cy, rx * 0.82, ry * 0.82, 0.25 + Math.PI, 1.45 + Math.PI, 2.0, colA, alpha * 0.9);
      drawIsoArc(g, cx, cy, rx * 0.62, ry * 0.62, 0.55, 1.75, 1.7, colB, alpha * 0.85);
      drawIsoArc(g, cx, cy, rx * 0.62, ry * 0.62, 0.55 + Math.PI, 1.75 + Math.PI, 1.7, colB, alpha * 0.85);
      break;
    }
    case 'lattice': {
      const spin = timeSec * 0.35 + seed;
      for (let k = 0; k < 6; k++) {
        const a0 = spin + (k * TAU) / 6;
        const a1 = spin + ((k + 1) * TAU) / 6;
        const x0 = cx + Math.cos(a0) * rx * 0.76;
        const y0 = cy + Math.sin(a0) * ry * 0.76;
        const x1 = cx + Math.cos(a1) * rx * 0.76;
        const y1 = cy + Math.sin(a1) * ry * 0.76;
        g.moveTo(x0, y0)
          .lineTo(x1, y1)
          .stroke({ width: 1.5, color: k % 2 === 0 ? colA : colB, alpha, join: 'round' });
        if (k % 2 === 0) {
          g.moveTo(x0, y0)
            .lineTo(cx, cy)
            .stroke({ width: 1.0, color: colB, alpha: alpha * 0.55 });
        }
      }
      break;
    }
    case 'reticle': {
      const spin = timeSec * 0.5 + seed;
      for (let k = 0; k < 4; k++) {
        const a = spin + (k * TAU) / 4;
        const c = Math.cos(a);
        const s = Math.sin(a);
        g.moveTo(cx + c * rx * 0.52, cy + s * ry * 0.52)
          .lineTo(cx + c * rx * 0.92, cy + s * ry * 0.92)
          .stroke({ width: 1.9, color: colA, alpha, cap: 'round' });
      }
      g.moveTo(cx - rx * 0.28, cy)
        .lineTo(cx + rx * 0.28, cy)
        .moveTo(cx, cy - ry * 0.48)
        .lineTo(cx, cy + ry * 0.48)
        .stroke({ width: 1.5, color: colB, alpha: alpha * 0.85, cap: 'round' });
      drawIsoArc(g, cx, cy, rx * 0.4, ry * 0.4, 0, TAU, 1.4, colB, alpha * 0.85);
      break;
    }
    case 'radiance': {
      const spin = timeSec * 0.55 + seed;
      for (let k = 0; k < 12; k++) {
        const a = spin + (k * TAU) / 12;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const inner = k % 2 === 0 ? 0.5 : 0.64;
        g.moveTo(cx + c * rx * inner, cy + s * ry * inner)
          .lineTo(cx + c * rx * 0.9, cy + s * ry * 0.9)
          .stroke({
            width: k % 2 === 0 ? 1.9 : 1.2,
            color: k % 2 === 0 ? colA : colB,
            alpha: alpha * (k % 2 === 0 ? 1 : 0.78),
            cap: 'round',
          });
      }
      break;
    }
    case 'orbit': {
      const spin = timeSec * 1.9 + seed;
      for (let k = 0; k < 3; k++) {
        const a = spin + (k * TAU) / 3;
        const x = cx + Math.cos(a) * rx * 0.82;
        const y = cy + Math.sin(a) * ry * 0.82;
        const s = 4.2;
        g.moveTo(x, y - s * 1.25)
          .lineTo(x + s * 0.72, y)
          .lineTo(x, y + s * 1.25)
          .lineTo(x - s * 0.72, y)
          .closePath()
          .fill({ color: k === 0 ? colA : colB, alpha: alpha * 0.92 });
      }
      drawIsoArc(g, cx, cy, rx * 0.82, ry * 0.82, 0, TAU, 1.2, colA, alpha * 0.55);
      break;
    }
    case 'bulwark': {
      const spin = timeSec * 0.45 + seed;
      for (let k = 0; k < 6; k++) {
        const a = spin + (k * TAU) / 6;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const nx = c * rx * 0.66;
        const ny = s * ry * 0.66;
        const ox = c * rx * 0.92;
        const oy = s * ry * 0.92;
        const px = -s * (rx * 0.09);
        const py = c * (ry * 0.09);
        g.moveTo(nx - px, ny - py)
          .lineTo(ox, oy)
          .lineTo(nx + px, ny + py)
          .stroke({ width: 2.2, color: k % 2 === 0 ? colA : colB, alpha, cap: 'round', join: 'round' });
      }
      break;
    }
    case 'bloom': {
      const spin = timeSec * 0.4 + seed;
      for (let k = 0; k < 6; k++) {
        const a = spin + (k * TAU) / 6;
        const bx = cx + Math.cos(a) * rx * 0.5;
        const by = cy + Math.sin(a) * ry * 0.5;
        const tx = Math.cos(a + 0.9) * rx * 0.22;
        const ty = Math.sin(a + 0.9) * ry * 0.22;
        g.moveTo(bx, by)
          .quadraticCurveTo(bx + tx, by + ty, bx + Math.cos(a) * rx * 0.24, by + Math.sin(a) * ry * 0.24)
          .stroke({ width: 1.7, color: k % 2 === 0 ? colA : colB, alpha, cap: 'round' });
      }
      break;
    }
    case 'ember': {
      for (let k = 0; k < 6; k++) {
        const a = (k * TAU) / 6 + seed + timeSec * 0.4;
        const phase = (timeSec * 0.8 + k * 0.37) % 1;
        const x = cx + Math.cos(a) * rx * 0.7;
        const y = cy + Math.sin(a) * ry * 0.7 - phase * 14;
        const s = 2.8 * (1 - phase * 0.5);
        g.moveTo(x, y - s * 1.4)
          .lineTo(x + s * 0.72, y)
          .lineTo(x, y + s * 1.1)
          .lineTo(x - s * 0.72, y)
          .closePath()
          .fill({ color: k % 2 === 0 ? colA : colB, alpha: alpha * (1 - phase * 0.65) });
      }
      break;
    }
  }
}

function drawSatelliteDiamonds(
  g: Graphics,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  start: number,
  count: number,
  size: number,
  color: number,
  alpha: number,
): void {
  for (let k = 0; k < count; k++) {
    const a = start + (k * TAU) / count;
    const x = cx + Math.cos(a) * rx;
    const y = cy + Math.sin(a) * ry;
    g.moveTo(x, y - size)
      .lineTo(x + size * 0.65, y)
      .lineTo(x, y + size)
      .lineTo(x - size * 0.65, y)
      .closePath()
      .fill({ color, alpha });
  }
}

/** Small vector glyphs shared by the orbit constellation (drawn on the additive layer). */
function drawSigil(
  g: Graphics,
  shape: MutationSigilShape,
  x: number,
  y: number,
  r: number,
  color: number,
  alpha: number,
  spin: number,
): void {
  const cs = Math.cos(spin);
  const sn = Math.sin(spin);
  switch (shape) {
    case 'blade':
      g.moveTo(x - cs * r, y - sn * r)
        .lineTo(x + cs * r, y + sn * r)
        .stroke({ width: 2.2, color, alpha, cap: 'round' })
        .moveTo(x + cs * r, y + sn * r)
        .lineTo(x + cs * r * 0.35 - sn * r * 0.42, y + sn * r * 0.35 + cs * r * 0.42)
        .stroke({ width: 1.2, color: 0xffffff, alpha: alpha * 0.8, cap: 'round' });
      break;
    case 'crescent':
      for (let k = 0; k <= 6; k++) {
        const a = spin + -1.15 + (k * 2.3) / 6;
        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r;
        if (k === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.stroke({ width: 2.2, color, alpha, cap: 'round' });
      break;
    case 'vortex':
      for (let arm = 0; arm < 2; arm++) {
        for (let k = 0; k <= 5; k++) {
          const a = spin + arm * Math.PI + k * 0.6;
          const rr = r * (0.25 + k * 0.16);
          const px = x + Math.cos(a) * rr;
          const py = y + Math.sin(a) * rr;
          if (k === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
      }
      g.stroke({ width: 1.7, color, alpha, cap: 'round', join: 'round' });
      break;
    case 'arrow':
      g.moveTo(x + cs * r, y + sn * r)
        .lineTo(x - cs * r * 0.7 - sn * r * 0.72, y - sn * r * 0.7 + cs * r * 0.72)
        .lineTo(x - cs * r * 0.3, y - sn * r * 0.3)
        .lineTo(x - cs * r * 0.7 + sn * r * 0.72, y - sn * r * 0.7 - cs * r * 0.72)
        .closePath()
        .fill({ color, alpha });
      g.moveTo(x - cs * r * 0.95, y - sn * r * 0.95)
        .lineTo(x + cs * r * 0.2, y + sn * r * 0.2)
        .stroke({ width: 1.5, color: 0xffffff, alpha: alpha * 0.7, cap: 'round' });
      break;
    case 'bow':
      for (let k = 0; k <= 5; k++) {
        const a = spin + -1.2 + (k * 2.4) / 5;
        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r;
        if (k === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.stroke({ width: 2.0, color, alpha, cap: 'round' });
      g.moveTo(x + Math.cos(spin - 1.2) * r, y + Math.sin(spin - 1.2) * r)
        .lineTo(x + Math.cos(spin + 1.2) * r, y + Math.sin(spin + 1.2) * r)
        .stroke({ width: 1.0, color: 0xffffff, alpha: alpha * 0.7 });
      break;
    case 'web':
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI) / 3;
        const c = Math.cos(a) * r;
        const s = Math.sin(a) * r * 0.72;
        g.moveTo(x - c, y - s).lineTo(x + c, y + s);
      }
      g.stroke({ width: 1.4, color, alpha, cap: 'round' });
      break;
    case 'well':
      g.ellipse(x, y, r * 1.05, r * 0.58).stroke({ width: 1.6, color, alpha });
      g.ellipse(x, y, r * 0.58, r * 0.32).stroke({ width: 1.2, color: 0xffffff, alpha: alpha * 0.7 });
      break;
    case 'echo':
      g.moveTo(x - r, y - r * 0.45)
        .lineTo(x - r * 0.25, y)
        .lineTo(x - r, y + r * 0.45)
        .moveTo(x + r * 0.15, y - r * 0.45)
        .lineTo(x + r * 0.9, y)
        .lineTo(x + r * 0.15, y + r * 0.45)
        .stroke({ width: 1.8, color, alpha, cap: 'round', join: 'round' });
      break;
    case 'mark':
      g.moveTo(x, y - r)
        .lineTo(x + r * 0.76, y)
        .lineTo(x, y + r)
        .lineTo(x - r * 0.76, y)
        .closePath()
        .stroke({ width: 1.8, color, alpha, join: 'round' });
      break;
    case 'droplet':
      g.moveTo(x, y - r * 1.05)
        .quadraticCurveTo(x + r, y + r * 0.15, x, y + r * 0.92)
        .quadraticCurveTo(x - r, y + r * 0.15, x, y - r * 1.05)
        .closePath()
        .fill({ color, alpha });
      break;
    case 'bolt':
      g.moveTo(x + r * 0.25, y - r * 1.08)
        .lineTo(x - r * 0.55, y + r * 0.05)
        .lineTo(x + r * 0.05, y + r * 0.05)
        .lineTo(x - r * 0.3, y + r * 1.08)
        .lineTo(x + r * 0.62, y - r * 0.12)
        .lineTo(x - r * 0.02, y - r * 0.12)
        .closePath()
        .fill({ color, alpha });
      break;
    case 'shield':
      g.moveTo(x - r * 0.82, y - r * 0.72)
        .lineTo(x + r * 0.82, y - r * 0.72)
        .lineTo(x + r * 0.72, y + r * 0.22)
        .lineTo(x, y + r * 1.02)
        .lineTo(x - r * 0.72, y + r * 0.22)
        .closePath()
        .fill({ color, alpha: alpha * 0.25 })
        .stroke({ width: 1.8, color, alpha, join: 'round' });
      break;
    case 'launch':
      g.moveTo(x - r * 0.8, y + r * 0.15)
        .lineTo(x, y - r * 0.85)
        .lineTo(x + r * 0.8, y + r * 0.15)
        .moveTo(x - r * 0.55, y + r * 0.8)
        .lineTo(x, y + r * 0.15)
        .lineTo(x + r * 0.55, y + r * 0.8)
        .stroke({ width: 1.8, color, alpha, cap: 'round', join: 'round' });
      break;
    case 'ricochet':
      g.moveTo(x - r, y + r * 0.65)
        .lineTo(x - r * 0.2, y - r * 0.55)
        .lineTo(x + r * 0.3, y + r * 0.3)
        .lineTo(x + r, y - r * 0.65)
        .stroke({ width: 1.9, color, alpha, cap: 'round', join: 'round' });
      break;
    case 'eye':
      g.moveTo(x - r * 1.05, y)
        .quadraticCurveTo(x, y - r * 0.92, x + r * 1.05, y)
        .quadraticCurveTo(x, y + r * 0.92, x - r * 1.05, y)
        .closePath()
        .stroke({ width: 1.6, color, alpha, join: 'round' });
      break;
    case 'frost':
      for (let k = 0; k < 3; k++) {
        const a = spin * 0.3 + (k * Math.PI) / 3;
        const c = Math.cos(a) * r;
        const s = Math.sin(a) * r;
        g.moveTo(x - c, y - s).lineTo(x + c, y + s);
      }
      g.stroke({ width: 1.5, color, alpha, cap: 'round' });
      break;
    case 'clock':
      g.circle(x, y, r * 0.95).stroke({ width: 1.6, color, alpha });
      g.moveTo(x, y)
        .lineTo(x + Math.cos(spin) * r * 0.62, y + Math.sin(spin) * r * 0.62)
        .stroke({ width: 1.5, color: 0xffffff, alpha: alpha * 0.85, cap: 'round' });
      break;
    case 'orbit':
      g.ellipse(x, y, r * 1.1, r * 0.52).stroke({ width: 1.5, color, alpha });
      g.circle(x + Math.cos(spin * 1.6) * r * 1.1, y + Math.sin(spin * 1.6) * r * 0.52, r * 0.28).fill({
        color: 0xffffff,
        alpha: alpha * 0.95,
      });
      break;
    case 'boomerang':
      g.moveTo(x - r * 0.7, y - r * 0.75)
        .quadraticCurveTo(x + r * 0.9, y - r * 0.5, x + r * 0.55, y + r * 0.85)
        .quadraticCurveTo(x + r * 0.15, y + r * 0.1, x - r * 0.35, y + r * 0.2)
        .closePath()
        .fill({ color, alpha });
      break;
    case 'spike':
      g.moveTo(x, y - r * 1.15)
        .lineTo(x + r * 0.36, y)
        .lineTo(x, y + r * 1.15)
        .lineTo(x - r * 0.36, y)
        .closePath()
        .fill({ color, alpha });
      break;
    case 'wind':
      g.moveTo(x - r, y - r * 0.45)
        .lineTo(x + r * 0.65, y - r * 0.45)
        .moveTo(x - r * 0.7, y)
        .lineTo(x + r, y)
        .moveTo(x - r, y + r * 0.45)
        .lineTo(x + r * 0.45, y + r * 0.45)
        .stroke({ width: 1.6, color, alpha, cap: 'round' });
      break;
    case 'tempest':
      for (let arm = 0; arm < 3; arm++) {
        const a0 = spin + (arm * TAU) / 3;
        for (let k = 0; k <= 4; k++) {
          const a = a0 + k * 0.34;
          const rr = r * (0.3 + k * 0.15);
          const px = x + Math.cos(a) * rr;
          const py = y + Math.sin(a) * rr;
          if (k === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
      }
      g.stroke({ width: 1.5, color, alpha, cap: 'round' });
      break;
    case 'fan':
      for (let k = -1; k <= 1; k++) {
        const a = spin * 0.2 + k * 0.45;
        g.moveTo(x - Math.sin(a) * r * 0.9, y + Math.cos(a) * r * 0.9)
          .lineTo(x + Math.sin(a) * r * 0.9, y - Math.cos(a) * r * 0.9)
          .stroke({ width: k === 0 ? 1.9 : 1.4, color, alpha, cap: 'round' });
      }
      break;
    case 'flame':
      g.moveTo(x, y - r * 1.15)
        .quadraticCurveTo(x + r * 0.9, y - r * 0.15, x + r * 0.38, y + r * 0.82)
        .lineTo(x, y + r * 0.55)
        .lineTo(x - r * 0.42, y + r * 0.82)
        .quadraticCurveTo(x - r * 0.9, y - r * 0.1, x, y - r * 1.15)
        .closePath()
        .fill({ color, alpha });
      break;
    case 'anchor':
      g.circle(x, y - r * 0.72, r * 0.3).stroke({ width: 1.4, color, alpha });
      g.moveTo(x, y - r * 0.42)
        .lineTo(x, y + r * 0.85)
        .moveTo(x - r * 0.7, y + r * 0.45)
        .lineTo(x, y + r * 0.9)
        .lineTo(x + r * 0.7, y + r * 0.45)
        .stroke({ width: 1.8, color, alpha, cap: 'round', join: 'round' });
      break;
    case 'leaf':
      g.moveTo(x - r * 0.85, y + r * 0.65)
        .quadraticCurveTo(x - r * 0.25, y - r * 1.05, x + r * 0.95, y - r * 0.65)
        .quadraticCurveTo(x + r * 0.25, y + r * 1.05, x - r * 0.85, y + r * 0.65)
        .closePath()
        .fill({ color, alpha: alpha * 0.85 });
      break;
    case 'ripple':
      g.ellipse(x, y + r * 0.35, r * 1.0, r * 0.45).stroke({ width: 1.5, color, alpha });
      g.ellipse(x, y + r * 0.35, r * 0.56, r * 0.25).stroke({ width: 1.2, color: 0xffffff, alpha: alpha * 0.7 });
      break;
    case 'pulse':
      g.circle(x, y, r * 0.95).stroke({ width: 1.6, color, alpha });
      g.circle(x, y, r * 0.42).fill({ color, alpha });
      break;
    case 'wall':
      for (let k = -1; k <= 1; k++) {
        const px = x + k * r * 0.62;
        g.moveTo(px, y - r * 0.85).lineTo(px, y + r * 0.85);
      }
      g.stroke({ width: 1.8, color, alpha, cap: 'round' });
      break;
  }
  // Bright core pip unifies every sigil at small sizes.
  g.circle(x, y, Math.max(1.1, r * 0.26)).fill({ color: 0xffffff, alpha: alpha * 0.9 });
}
