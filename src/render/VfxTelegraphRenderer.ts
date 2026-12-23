import { Container, Graphics } from 'pixi.js';
import { ISO_SCALE_X, ISO_SCALE_Y, type ViewBounds, worldToScreenInto } from './IsoMath';
import { segmentVisible } from './ViewCull';
import type { World } from '../engine/world/World';

function detailCount(trail: number, low: number, mid: number, high: number): number {
  return trail >= 8 ? high : trail >= 5 ? mid : low;
}

/** Renders ground telegraphs and hazard previews on the decal layer. */
export class VfxTelegraphRenderer {
  readonly g = new Graphics();
  private readonly tmpScreen = { sx: 0, sy: 0 };
  private readonly scr0 = { sx: 0, sy: 0 };
  private readonly scr1 = { sx: 0, sy: 0 };
  private readonly scr2 = { sx: 0, sy: 0 };
  private readonly scr3 = { sx: 0, sy: 0 };

  constructor(
    private readonly view: ViewBounds,
    decalLayer: Container,
  ) {
    decalLayer.addChild(this.g);
  }

  private proj(x: number, y: number, z: number): { sx: number; sy: number } {
    worldToScreenInto(x, y, z, this.tmpScreen);
    return this.tmpScreen;
  }

  render(world: World, timeSec: number, trail: number): void {
    const g = this.g;
    g.clear();

    for (let i = 0; i < world.activeTelegraphCount; i++) {
      const tg = world.telegraphs[i]!;
      if (!tg.active) continue;
      const progress = Math.min(1, tg.timer / Math.max(0.01, tg.duration));
      const p = this.proj(tg.x, tg.y, 0);
      // A world-space circle projects to an ellipse with axes scaled by sqrt(2);
      // any smaller factor draws the hazard inside its true radius (1.16 was 18% small).
      const rx = tg.radius * ISO_SCALE_X * Math.SQRT2;
      const ry = tg.radius * ISO_SCALE_Y * Math.SQRT2;
      // Conservative cull: spawn ring grows 1.18x, the hazard lightning bolt
      // reaches ~170px above its ground point; every other glyph stays inside rx/ry.
      const ext =
        Math.max(rx, ry) * (tg.kind === 'enemy_spawn' ? 1.18 : 1) +
        (tg.kind === 'enemy_hazard' && tg.damage <= 0 ? 196 : 8);
      if (!this.view.contains(p.sx, p.sy, ext)) continue;

      if (tg.kind === 'enemy_spawn') {
        // Shrinking arrival ring + crisp inner rotating reticle diamond
        const shrink = 1.18 - progress * 0.8;
        g.ellipse(p.sx, p.sy, rx * shrink, ry * shrink).stroke({
          width: 2.3,
          color: tg.color,
          alpha: 0.28 + progress * 0.68,
        });
        const ds = rx * 0.26 * (0.7 + progress * 0.35);
        g.moveTo(p.sx, p.sy - ds * 0.5)
          .lineTo(p.sx + ds, p.sy)
          .lineTo(p.sx, p.sy + ds * 0.5)
          .lineTo(p.sx - ds, p.sy)
          .closePath()
          .fill({
            color: tg.color,
            alpha: 0.16 + progress * 0.32,
          });
      } else if (tg.kind === 'enemy_hazard') {
        if (tg.damage > 0) {
          const pulse = 0.64 + Math.sin(timeSec * 26) * 0.21;
          g.ellipse(p.sx, p.sy, rx, ry)
            .fill({ color: tg.color, alpha: 0.08 + progress * 0.16 })
            .stroke({ width: 2.8, color: tg.color, alpha: pulse + progress * 0.13 });
          g.ellipse(p.sx, p.sy, rx * progress, ry * progress).stroke({
            width: 1.7,
            color: 0xffffff,
            alpha: progress * 0.72,
          });
          const cross = 6 + progress * 6;
          g.moveTo(p.sx - cross, p.sy)
            .lineTo(p.sx + cross, p.sy)
            .moveTo(p.sx, p.sy - cross * 0.52)
            .lineTo(p.sx, p.sy + cross * 0.52)
            .stroke({ width: 2, color: tg.color, alpha: pulse });
        } else {
          const fade = 1 - progress;
          const bend = Math.sin(tg.x + tg.y) * 16;
          // Ground impact flash disc + shock ring
          g.ellipse(p.sx, p.sy, rx * (0.45 + progress * 0.55), ry * (0.45 + progress * 0.55)).fill({
            color: tg.color,
            alpha: fade * 0.38,
          });
          g.ellipse(p.sx, p.sy, rx * (0.3 + progress * 0.35), ry * (0.3 + progress * 0.35)).fill({
            color: 0xffffff,
            alpha: fade * fade * 0.72,
          });
          g.ellipse(p.sx, p.sy, rx * (0.6 + progress * 0.45), ry * (0.6 + progress * 0.45)).stroke({
            width: 4 * fade + 1,
            color: tg.color,
            alpha: fade * 0.8,
          });
          // Sky bolt with wide electric halo, saturated mid, and bright core
          const topX = p.sx + bend * 1.8;
          const topY = p.sy - 210;
          g.moveTo(topX, topY)
            .lineTo(p.sx - 18, p.sy - 148)
            .lineTo(p.sx + 22, p.sy - 102)
            .lineTo(p.sx - 14, p.sy - 56)
            .lineTo(p.sx + 10, p.sy - 26)
            .lineTo(p.sx, p.sy)
            .stroke({ width: 22 * fade + 3, color: tg.color, alpha: fade * 0.3, cap: 'round', join: 'round' });
          g.moveTo(topX, topY)
            .lineTo(p.sx - 18, p.sy - 148)
            .lineTo(p.sx + 22, p.sy - 102)
            .lineTo(p.sx - 14, p.sy - 56)
            .lineTo(p.sx + 10, p.sy - 26)
            .lineTo(p.sx, p.sy)
            .stroke({ width: 10 * fade + 1.5, color: tg.color, alpha: fade * 0.9, cap: 'round', join: 'round' });
          g.moveTo(topX, topY)
            .lineTo(p.sx - 18, p.sy - 148)
            .lineTo(p.sx + 22, p.sy - 102)
            .lineTo(p.sx - 14, p.sy - 56)
            .lineTo(p.sx + 10, p.sy - 26)
            .lineTo(p.sx, p.sy)
            .stroke({ width: 3.6 * fade + 1, color: 0xffffff, alpha: fade, cap: 'round', join: 'round' });
          // Secondary side fork
          g.moveTo(p.sx + 22, p.sy - 102)
            .lineTo(p.sx + 44, p.sy - 68)
            .lineTo(p.sx + 32, p.sy - 34)
            .stroke({ width: 4.5 * fade + 0.5, color: tg.color, alpha: fade * 0.58, cap: 'round', join: 'round' });
        }
      } else if (tg.kind === 'starfall') {
        const pulse = 0.78 + Math.sin(timeSec * 14) * 0.22;
        const fade = Math.max(0.15, 1 - progress * 0.35);
        // Outer sacred emerald ring + counter-rotating amber dashed arcs
        g.ellipse(p.sx, p.sy, rx, ry)
          .fill({ color: 0x10b981, alpha: 0.08 * fade + (1 - progress) * 0.08 })
          .stroke({ width: 3.0, color: 0x34d399, alpha: 0.78 * pulse * fade });
        g.ellipse(p.sx, p.sy, rx * 0.84, ry * 0.84).stroke({
          width: 1.6,
          color: 0xfbbf24,
          alpha: 0.65 * pulse * fade,
        });
        g.ellipse(p.sx, p.sy, rx * 0.44, ry * 0.44).stroke({
          width: 1.8,
          color: 0xfef08a,
          alpha: 0.52 * fade,
        });

        // Rotating inward-pointing arrow-ring glyphs around the perimeter
        const rot = timeSec * 1.15;
        const glyphs = detailCount(trail, 4, 6, 8);
        for (let k = 0; k < glyphs; k++) {
          const ang = rot + (k / glyphs) * Math.PI * 2;
          const ox = Math.cos(ang) * rx * 0.9;
          const oy = Math.sin(ang) * ry * 0.9;
          const ix = Math.cos(ang) * rx * 0.68;
          const iy = Math.sin(ang) * ry * 0.68;
          const sideX = -Math.sin(ang) * 5;
          const sideY = Math.cos(ang) * 3;
          g.moveTo(p.sx + ox, p.sy + oy)
            .lineTo(p.sx + ix, p.sy + iy)
            .stroke({ width: 2.0, color: k % 2 === 0 ? 0xfbbf24 : 0x6ee7b7, alpha: 0.8 * fade, cap: 'round' });
          g.moveTo(p.sx + ix + sideX + Math.cos(ang) * 4, p.sy + iy + sideY + Math.sin(ang) * 2)
            .lineTo(p.sx + ix, p.sy + iy)
            .lineTo(p.sx + ix - sideX + Math.cos(ang) * 4, p.sy + iy - sideY + Math.sin(ang) * 2)
            .stroke({ width: 1.6, color: 0xfef08a, alpha: 0.82 * fade, cap: 'round' });
        }

        // Center star sigil
        const star = 14 + Math.sin(timeSec * 18) * 3;
        g.moveTo(p.sx - star, p.sy)
          .lineTo(p.sx + star, p.sy)
          .moveTo(p.sx, p.sy - star * 0.55)
          .lineTo(p.sx, p.sy + star * 0.55)
          .stroke({ width: 2.0, color: 0xfef08a, alpha: 0.8 * fade, cap: 'round' });
      } else if (tg.kind === 'snare_ring') {
        const pulse = 0.78 + Math.sin(timeSec * 9) * 0.22;
        g.ellipse(p.sx, p.sy, rx, ry).stroke({
          width: 2.2,
          color: tg.color,
          alpha: (1 - progress * 0.6) * 0.78 * pulse,
        });
      } else if (tg.kind === 'null_field') {
        // Persistent Null Field: inky core, counter-rotating rune arcs and orbiting void shards.
        const remain = Math.max(0, tg.duration - tg.timer);
        const presence = Math.min(1, tg.timer / 0.35) * Math.min(1, remain / 0.35);
        const pulse = 0.7 + Math.sin(timeSec * 5.5) * 0.3;
        const rot = timeSec * 1.15;
        g.ellipse(p.sx, p.sy, rx, ry).fill({ color: 0x1e1b4b, alpha: 0.26 * presence });
        g.ellipse(p.sx, p.sy, rx * 0.62, ry * 0.62).fill({ color: 0x0b0820, alpha: 0.22 * presence });
        g.ellipse(p.sx, p.sy, rx, ry).stroke({ width: 3, color: tg.color, alpha: 0.8 * presence * pulse });
        g.ellipse(p.sx, p.sy, rx * 0.84, ry * 0.84).stroke({ width: 1.4, color: 0xc4b5fd, alpha: 0.46 * presence });
        const arcs = detailCount(trail, 2, 3, 4);
        const arcSegs = detailCount(trail, 4, 5, 6);
        for (let k = 0; k < arcs; k++) {
          const a0 = rot + k * ((Math.PI * 2) / arcs);
          const a1 = a0 + 0.95;
          let first = true;
          for (let s = 0; s <= arcSegs; s++) {
            const ang = a0 + ((a1 - a0) * s) / arcSegs;
            const px = p.sx + Math.cos(ang) * rx * 0.94;
            const py = p.sy + Math.sin(ang) * ry * 0.94;
            if (first) {
              g.moveTo(px, py);
              first = false;
            } else {
              g.lineTo(px, py);
            }
          }
          g.stroke({ width: 2.2, color: 0xd8b4fe, alpha: 0.7 * presence, cap: 'round' });
        }
        const shards = detailCount(trail, 3, 5, 6);
        for (let k = 0; k < shards; k++) {
          const ang = -rot * 1.4 + k * ((Math.PI * 2) / shards);
          const ox = p.sx + Math.cos(ang) * rx * 0.72;
          const oy = p.sy + Math.sin(ang) * ry * 0.72;
          const sz = 5 + Math.sin(timeSec * 7 + k) * 1.6;
          g.moveTo(ox, oy - sz)
            .lineTo(ox + sz * 0.62, oy)
            .lineTo(ox, oy + sz)
            .lineTo(ox - sz * 0.62, oy)
            .closePath()
            .fill({ color: 0x0f0b26, alpha: 0.86 * presence })
            .stroke({ width: 1.3, color: 0xd8b4fe, alpha: 0.88 * presence });
        }
        const core = Math.min(rx, ry) * 0.3 + Math.sin(timeSec * 8) * 1.6;
        g.ellipse(p.sx, p.sy, core * 1.9, core).stroke({ width: 1.9, color: 0xffffff, alpha: 0.46 * presence });
        g.ellipse(p.sx, p.sy, core * 0.62, core * 0.62).fill({ color: 0x05030f, alpha: 0.62 * presence });
        g.moveTo(p.sx - core * 1.2, p.sy)
          .lineTo(p.sx + core * 1.2, p.sy)
          .moveTo(p.sx, p.sy - core * 0.6)
          .lineTo(p.sx, p.sy + core * 0.6)
          .stroke({ width: 1.4, color: 0xd8b4fe, alpha: 0.6 * presence });
      } else if (tg.kind === 'elite_chill') {
        // Chilling elite frost nova: icy warning rings with rotating snowflake spokes.
        const pulse = 0.7 + Math.sin(timeSec * 18) * 0.3;
        g.ellipse(p.sx, p.sy, rx, ry)
          .fill({ color: 0x67e8f9, alpha: 0.08 + progress * 0.14 })
          .stroke({ width: 2.6, color: tg.color, alpha: 0.55 + 0.35 * pulse });
        g.ellipse(p.sx, p.sy, rx * progress, ry * progress).fill({ color: 0x67e8f9, alpha: 0.16 + progress * 0.2 });
        const rot = timeSec * 1.6;
        const spokes = detailCount(trail, 3, 4, 6);
        for (let k = 0; k < spokes; k++) {
          const ang = rot + k * ((Math.PI * 2) / spokes);
          const ex = p.sx + Math.cos(ang) * rx * 0.66;
          const ey = p.sy + Math.sin(ang) * ry * 0.66;
          g.moveTo(p.sx, p.sy).lineTo(ex, ey).stroke({ width: 1.7, color: 0xe0f7ff, alpha: 0.62, cap: 'round' });
          const bx = p.sx + Math.cos(ang) * rx * 0.45;
          const by = p.sy + Math.sin(ang) * ry * 0.45;
          g.moveTo(bx, by)
            .lineTo(bx + Math.cos(ang + 0.9) * 9, by + Math.sin(ang + 0.9) * 5)
            .moveTo(bx, by)
            .lineTo(bx + Math.cos(ang - 0.9) * 9, by + Math.sin(ang - 0.9) * 5)
            .stroke({ width: 1.4, color: 0xbae6fd, alpha: 0.7, cap: 'round' });
        }
      } else {
        // Expanding danger ring (Brute slam / Explosive elite blast / Brazier blast)
        const pulse = 0.72 + Math.sin(timeSec * 24) * 0.28;
        g.ellipse(p.sx, p.sy, rx, ry)
          .fill({ color: tg.color, alpha: 0.08 + progress * 0.18 })
          .stroke({ width: 2.5, color: tg.color, alpha: 0.58 + 0.36 * pulse });
        g.ellipse(p.sx, p.sy, rx * progress, ry * progress).fill({
          color: tg.color,
          alpha: 0.22 + progress * 0.24,
        });
      }
    }

    // Live Piercing Dawn aiming lance telegraph while player is charging
    const p = world.player;
    if (p.chargeTimer > 0 && p.chargeDuration > 0) {
      const progress = Math.min(1, 1 - p.chargeTimer / p.chargeDuration);
      const col = progress > 0.76 ? 0xfef08a : 0x34d399;
      const start = this.proj(p.x + Math.cos(p.chargeAngle) * 26, p.y + Math.sin(p.chargeAngle) * 26, 22);
      const endPt = this.scr0;
      worldToScreenInto(p.x + Math.cos(p.chargeAngle) * 620, p.y + Math.sin(p.chargeAngle) * 620, 22, endPt);
      const spread = (1 - progress) * 28;
      const nx = -(endPt.sy - start.sy);
      const ny = endPt.sx - start.sx;
      const nLen = Math.hypot(nx, ny) || 1;
      const ox = (nx / nLen) * spread;
      const oy = (ny / nLen) * spread;
      // Every lance rail/rim/side-arrow lies within max(620, beamRange) world
      // units of the player, so one player-centred disc test culls safely.
      const lancePad =
        Math.max(620, p.abilities[0].params.horizonSweep ? p.abilities[0].params.beamRange : 0) * 1.202 + 48;
      const lanceC = this.scr3;
      worldToScreenInto(p.x, p.y, 22, lanceC);
      if (this.view.contains(lanceC.sx, lanceC.sy, lancePad)) {
        // Converging guide rails that snap together at 100% charge
        g.moveTo(start.sx, start.sy)
          .lineTo(endPt.sx + ox, endPt.sy + oy)
          .moveTo(start.sx, start.sy)
          .lineTo(endPt.sx - ox, endPt.sy - oy)
          .stroke({ width: 1.8, color: col, alpha: 0.32 + progress * 0.45, cap: 'round' });

        // Wide glowing beam lane intensifying right before release
        g.moveTo(start.sx, start.sy)
          .lineTo(endPt.sx, endPt.sy)
          .stroke({ width: 6 + progress * 22, color: col, alpha: 0.08 + progress * 0.16, cap: 'round' })
          .moveTo(start.sx, start.sy)
          .lineTo(endPt.sx, endPt.sy)
          .stroke({ width: 2 + progress * 4, color: 0xffffff, alpha: 0.25 + progress * 0.65, cap: 'round' });

        // Dawn Lance: gold retrieval arrowhead riding the far end of the lane
        if (p.abilities[0].params.dawnLance) {
          const lx = endPt.sx - start.sx;
          const ly = endPt.sy - start.sy;
          const ll = Math.hypot(lx, ly) || 1;
          const ux = lx / ll;
          const uy = ly / ll;
          g.moveTo(endPt.sx + ux * 14, endPt.sy + uy * 14)
            .lineTo(endPt.sx - ux * 8 - uy * 9, endPt.sy - uy * 8 + ux * 9)
            .lineTo(endPt.sx - ux * 3, endPt.sy - uy * 3)
            .lineTo(endPt.sx - ux * 8 + uy * 9, endPt.sy - uy * 8 - ux * 9)
            .closePath()
            .fill({ color: 0xfef08a, alpha: 0.45 + progress * 0.5 });
        }

        // Triple Dawn: faint side-lance rails fanning out with the live side arrows
        const sidePairs = Math.floor(p.abilities[0].params.chargeExtraSideArrows / 2);
        if (sidePairs > 0) {
          const sideEnd = this.scr1;
          for (let k = 1; k <= sidePairs; k++) {
            for (let sign = -1; sign <= 1; sign += 2) {
              const sideAng = p.chargeAngle + sign * 0.15 * k;
              worldToScreenInto(p.x + Math.cos(sideAng) * 540, p.y + Math.sin(sideAng) * 540, 22, sideEnd);
              g.moveTo(start.sx, start.sy)
                .lineTo(sideEnd.sx, sideEnd.sy)
                .stroke({ width: 1.2 + progress * 1.2, color: 0x6ee7b7, alpha: 0.16 + progress * 0.24, cap: 'round' });
            }
          }
        }

        // Horizon Sweep: golden arc boundaries previewing the wide sweep on release
        if (p.abilities[0].params.horizonSweep) {
          const halfArc = p.abilities[0].params.beamArcRad * 0.5;
          const range = p.abilities[0].params.beamRange;
          const rim = this.scr1;
          for (let sign = -1; sign <= 1; sign += 2) {
            const a = p.chargeAngle + sign * halfArc;
            worldToScreenInto(p.x + Math.cos(a) * range, p.y + Math.sin(a) * range, 22, rim);
            g.moveTo(start.sx, start.sy)
              .lineTo(rim.sx, rim.sy)
              .stroke({ width: 1.6, color: 0xfbbf24, alpha: 0.18 + progress * 0.32, cap: 'round' });
          }
          // Sweeping glint traveling along the outer rim arc
          const sweepA = p.chargeAngle - halfArc + ((timeSec * 1.6) % 1) * halfArc * 2;
          const glowA = sweepA - 0.16;
          worldToScreenInto(p.x + Math.cos(glowA) * range, p.y + Math.sin(glowA) * range, 22, rim);
          const rim2 = this.scr2;
          worldToScreenInto(p.x + Math.cos(sweepA) * range, p.y + Math.sin(sweepA) * range, 22, rim2);
          g.moveTo(rim.sx, rim.sy)
            .lineTo(rim2.sx, rim2.sy)
            .stroke({ width: 2.4, color: 0xfef08a, alpha: 0.35 + progress * 0.35, cap: 'round' });
        }

        // Quick Dawn: emerald charge chevrons orbiting the planted base ring
        if (world.getMutationStacks('rapid_dawn') > 0) {
          const base = this.scr1;
          worldToScreenInto(p.x, p.y, 4, base);
          const pr = 26 + progress * 8;
          const chevrons = detailCount(trail, 2, 3, 3);
          for (let k = 0; k < chevrons; k++) {
            const a = timeSec * 6 + (k * Math.PI * 2) / chevrons;
            const cxp = base.sx + Math.cos(a) * pr;
            const cyp = base.sy + Math.sin(a) * pr * 0.5;
            g.moveTo(cxp - 4, cyp - 2)
              .lineTo(cxp, cyp + 2)
              .lineTo(cxp + 4, cyp - 2)
              .stroke({ width: 2, color: 0x34d399, alpha: 0.45 + progress * 0.5, cap: 'round' });
          }
        }

        // Bastion Draw: gold planted sigil + orbiting motes while charging
        if (world.skillMechanics.bastionDraw) {
          const base = this.proj(p.x, p.y, 4);
          const pulse = 0.82 + Math.sin(timeSec * 16) * 0.18;
          const rx = 40 * pulse;
          const ry = 20 * pulse;
          g.ellipse(base.sx, base.sy, rx, ry)
            .stroke({ width: 2.4, color: 0xfbbf24, alpha: 0.55 + progress * 0.3 })
            .ellipse(base.sx, base.sy, rx * 0.62, ry * 0.62)
            .stroke({ width: 1.3, color: 0xfef08a, alpha: 0.5 + progress * 0.35 });
          const motes = detailCount(trail, 2, 3, 4);
          for (let k = 0; k < motes; k++) {
            const a = timeSec * 2.2 + (k / motes) * Math.PI * 2;
            g.circle(base.sx + Math.cos(a) * rx, base.sy + Math.sin(a) * ry, 2.6).fill({
              color: 0xfef08a,
              alpha: 0.85,
            });
          }
        }
      }
    }

    // Active Curtain Barrage rectangular marching arrow-wall zone
    if (p.curtainTimer > 0) {
      const fade = Math.min(1, p.curtainTimer * 1.4);
      const perpX = -p.curtainDirY;
      const perpY = p.curtainDirX;
      const hw = p.curtainWidth * 0.5;
      const depth = 46;
      const c0 = this.scr0;
      const c1 = this.scr1;
      const c2 = this.scr2;
      const c3 = this.scr3;
      worldToScreenInto(
        p.curtainX - perpX * hw - p.curtainDirX * depth,
        p.curtainY - perpY * hw - p.curtainDirY * depth,
        2,
        c0,
      );
      worldToScreenInto(
        p.curtainX + perpX * hw - p.curtainDirX * depth,
        p.curtainY + perpY * hw - p.curtainDirY * depth,
        2,
        c1,
      );
      worldToScreenInto(
        p.curtainX + perpX * hw + p.curtainDirX * depth,
        p.curtainY + perpY * hw + p.curtainDirY * depth,
        2,
        c2,
      );
      worldToScreenInto(
        p.curtainX - perpX * hw + p.curtainDirX * depth,
        p.curtainY - perpY * hw + p.curtainDirY * depth,
        2,
        c3,
      );
      const curtainC = this.proj(p.curtainX, p.curtainY, 2);
      if (this.view.contains(curtainC.sx, curtainC.sy, (hw + depth) * 1.202 + 24)) {
        g.moveTo(c0.sx, c0.sy)
          .lineTo(c1.sx, c1.sy)
          .lineTo(c2.sx, c2.sy)
          .lineTo(c3.sx, c3.sy)
          .closePath()
          .fill({ color: 0xfacc15, alpha: 0.12 * fade })
          .stroke({ width: 2.6, color: 0xfef08a, alpha: 0.72 * fade });

        // Marching sky-arrow chevrons sweeping across the wall in the barrage direction.
        const dirSx = (p.curtainDirX - p.curtainDirY) * ISO_SCALE_X;
        const dirSy = (p.curtainDirX + p.curtainDirY) * ISO_SCALE_Y;
        const dirLen = Math.hypot(dirSx, dirSy) || 1;
        const ux = dirSx / dirLen;
        const uy = dirSy / dirLen;
        const px2 = -uy;
        const py2 = ux;
        const marshal = this.scr0;
        const rows = detailCount(trail, 2, 3, 4);
        for (let row = 0; row < rows; row++) {
          const frac = ((timeSec * 0.85 + row / rows) % 1) * 2 - 1;
          const along = frac * depth * 0.78;
          for (let col = -1; col <= 1; col++) {
            const lat = col * hw * 0.58;
            worldToScreenInto(
              p.curtainX + perpX * lat + p.curtainDirX * along,
              p.curtainY + perpY * lat + p.curtainDirY * along,
              5,
              marshal,
            );
            const a = (1 - Math.abs(frac)) * 0.78 * fade;
            g.moveTo(marshal.sx + ux * 6, marshal.sy + uy * 6)
              .lineTo(marshal.sx - ux * 3 + px2 * 5, marshal.sy - uy * 3 + py2 * 5)
              .lineTo(marshal.sx - ux * 1, marshal.sy - uy * 1)
              .lineTo(marshal.sx - ux * 3 - px2 * 5, marshal.sy - uy * 3 - py2 * 5)
              .closePath()
              .fill({ color: col === 0 ? 0xffffff : 0xfef08a, alpha: a });
          }
        }
      }
    }

    // Active Orbital Halo ring anchored around Yumi
    if (p.orbitalHaloTimer > 0) {
      const fade = Math.min(1, p.orbitalHaloTimer * 1.2);
      const pp = this.proj(p.x, p.y, 4);
      const rx = p.orbitalHaloRadius * ISO_SCALE_X * Math.SQRT2;
      const ry = p.orbitalHaloRadius * ISO_SCALE_Y * Math.SQRT2;
      if (this.view.contains(pp.sx, pp.sy, Math.max(rx, ry) + 16)) {
        g.ellipse(pp.sx, pp.sy, rx, ry).stroke({ width: 2.4, color: 0xfbbf24, alpha: 0.55 * fade });
        g.ellipse(pp.sx, pp.sy, rx * 0.92, ry * 0.92).stroke({ width: 1.4, color: 0x34d399, alpha: 0.42 * fade });
        const nodeCount = Math.min(6, Math.max(2, Math.round(p.haloNodeCount ?? 2)));
        for (let k = 0; k < nodeCount; k++) {
          const a = p.orbitalHaloAngle + (k * Math.PI * 2) / nodeCount;
          const node = this.scr0;
          worldToScreenInto(p.x + Math.cos(a) * p.orbitalHaloRadius, p.y + Math.sin(a) * p.orbitalHaloRadius, 6, node);
          g.circle(node.sx, node.sy, 7).fill({ color: 0xfef08a, alpha: 0.85 * fade });
          const bob = Math.sin(timeSec * 10 + k * 1.7) * 2;
          g.moveTo(node.sx, node.sy - 5 + bob)
            .lineTo(node.sx + 4, node.sy - 13 + bob)
            .lineTo(node.sx, node.sy - 11 + bob)
            .lineTo(node.sx - 4, node.sy - 13 + bob)
            .closePath()
            .fill({ color: k % 2 === 0 ? 0xfbbf24 : 0x34d399, alpha: 0.88 * fade });
        }
      }
    }

    // Active Dawn Lance retrieval tether (gold rail pulling Yumi toward the beam end)
    if (p.dawnLancePending && p.chargeTimer <= 0) {
      const tx = Math.max(-world.map.halfWidth, Math.min(world.map.halfWidth, p.dawnLanceLastX));
      const ty = Math.max(-world.map.halfHeight, Math.min(world.map.halfHeight, p.dawnLanceLastY));
      const from = this.scr0;
      const to = this.scr1;
      worldToScreenInto(p.x, p.y, 24, from);
      worldToScreenInto(tx, ty, 24, to);
      // Segment test (not endpoints) so a tether crossing the view still draws.
      if (segmentVisible(this.view, from.sx, from.sy, to.sx, to.sy, 16)) {
        const pulse = 0.72 + Math.sin(timeSec * 26) * 0.28;
        g.moveTo(from.sx, from.sy)
          .lineTo(to.sx, to.sy)
          .stroke({ width: 9, color: 0xf59e0b, alpha: 0.2 * pulse, cap: 'round' })
          .moveTo(from.sx, from.sy)
          .lineTo(to.sx, to.sy)
          .stroke({ width: 2.6, color: 0xfef08a, alpha: 0.85, cap: 'round' });
        const lx = to.sx - from.sx;
        const ly = to.sy - from.sy;
        const ll = Math.hypot(lx, ly) || 1;
        const ux = lx / ll;
        const uy = ly / ll;
        const nx = -uy;
        const ny = ux;
        const tetherChevrons = detailCount(trail, 2, 3, 4);
        for (let k = 0; k < tetherChevrons; k++) {
          const f = (timeSec * 2.6 + k / tetherChevrons) % 1;
          const cx = from.sx + lx * f;
          const cy = from.sy + ly * f;
          g.moveTo(cx + ux * 6, cy + uy * 6)
            .lineTo(cx - ux * 2 + nx * 5, cy - uy * 2 + ny * 5)
            .lineTo(cx - ux * 2 - nx * 5, cy - uy * 2 - ny * 5)
            .closePath()
            .fill({ color: k % 2 === 0 ? 0xffffff : 0xfef08a, alpha: 0.85 * pulse });
        }
        g.moveTo(to.sx + ux * 12, to.sy + uy * 12)
          .lineTo(to.sx - ux * 6 - uy * 9, to.sy - uy * 6 + ux * 9)
          .lineTo(to.sx - ux * 2, to.sy - uy * 2)
          .lineTo(to.sx - ux * 6 + uy * 9, to.sy - uy * 6 - ux * 9)
          .closePath()
          .fill({ color: 0xfef08a, alpha: 0.92 });
      }
    }

    // Gale Step dash flourishes: Sky-Step Vault arc + landing reticle, or Stillwater ripples
    if (p.dashTimer > 0 && p.dashKind === 'gale_step') {
      const remaining = p.dashSpeed * p.dashTimer;
      const dashC = this.proj(p.x, p.y, 24);
      if (this.view.contains(dashC.sx, dashC.sy, remaining * 1.202 + p.dashArcHeight + 80)) {
        if (p.dashArcHeight > 0 && world.getMutationStacks('sky_step_vault') > 0) {
          const pr = 1 - p.dashTimer / Math.max(0.01, p.dashDuration);
          const peak = p.dashArcHeight;
          const prev = this.scr3;
          prev.sx = 0;
          prev.sy = 0;
          const arcSegs = detailCount(trail, 8, 10, 12);
          for (let s = 0; s <= arcSegs; s++) {
            const f = s / arcSegs;
            const wf = pr + (1 - pr) * f;
            const cur = this.scr0;
            worldToScreenInto(
              p.x + p.dashDirX * remaining * f,
              p.y + p.dashDirY * remaining * f,
              Math.sin(wf * Math.PI) * peak + 24,
              cur,
            );
            if (s > 0) g.moveTo(prev.sx, prev.sy).lineTo(cur.sx, cur.sy);
            prev.sx = cur.sx;
            prev.sy = cur.sy;
          }
          g.stroke({ width: 2.4, color: 0x22d3ee, alpha: 0.62, cap: 'round', join: 'round' });
          const lp = this.scr0;
          worldToScreenInto(p.x + p.dashDirX * remaining, p.y + p.dashDirY * remaining, 2, lp);
          const rp = 0.8 + Math.sin(timeSec * 18) * 0.2;
          g.ellipse(lp.sx, lp.sy, 26 * rp, 13 * rp).stroke({ width: 2.2, color: 0x06b6d4, alpha: 0.68 });
          g.ellipse(lp.sx, lp.sy, 13 * rp, 6.5 * rp).fill({ color: 0x22d3ee, alpha: 0.22 });
        } else if (world.getMutationStacks('stillwater_step') > 0) {
          const fp = this.scr0;
          worldToScreenInto(p.x, p.y, 2, fp);
          const pulse = 0.72 + Math.sin(timeSec * 16) * 0.28;
          g.ellipse(fp.sx, fp.sy, 30, 15).stroke({ width: 2.2, color: 0x5eead4, alpha: 0.62 * pulse });
          g.ellipse(fp.sx, fp.sy, 19, 9.5).stroke({ width: 1.4, color: 0xccfbf1, alpha: 0.5 * pulse });
          const bp = this.scr1;
          worldToScreenInto(p.x - p.dashDirX * 26, p.y - p.dashDirY * 26, 2, bp);
          g.ellipse(bp.sx, bp.sy, 22, 11).stroke({ width: 1.6, color: 0x2dd4bf, alpha: 0.42 });
        }
      }
    }
  }

  destroy(): void {
    this.g.destroy();
  }
}
