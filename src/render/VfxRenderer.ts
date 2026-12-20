import type { RenderQuality } from './RenderQuality';
import { drawForge } from './ForgeRenderer';
import { drawWeaponArts } from './WeaponArtsRenderer';
import { Graphics, type Container } from 'pixi.js';
import { SpritePool, type EffectTextures } from './SpritePool';
import { POOL_PARTICLES, PROJ_TRAIL_LENGTH, type World } from '../engine/world/World';
import { ISO_SCALE_X, ISO_SCALE_Y, type ViewBounds, worldToScreenInto } from './IsoMath';

const SLASH_SEGS = 12;
const SLASH_VERTS = (SLASH_SEGS + 1) * 2;

export class VfxRenderer {
  private readonly decalG = new Graphics();
  private readonly telegraphG = new Graphics();
  private readonly dust: SpritePool;
  private readonly sparks: SpritePool;
  private readonly slashG = new Graphics();
  private readonly particleG = new Graphics();
  private readonly endpoint = { sx: 0, sy: 0 };
  private readonly tmpScreen = { sx: 0, sy: 0 };
  // Reusable screen-space scratch points (worldToScreen allocates a fresh object per call)
  private readonly scr0 = { sx: 0, sy: 0 };
  private readonly scr1 = { sx: 0, sy: 0 };
  private readonly scr2 = { sx: 0, sy: 0 };
  private readonly scr3 = { sx: 0, sy: 0 };

  // Pre-allocated flat vertex buffer for tapered crescent slashes (zero per-frame alloc)
  private readonly slashPoly = new Float32Array(SLASH_VERTS * 2);

  constructor(decalLayer: Container, vfxLayer: Container,
    private readonly textures: EffectTextures, private readonly view: ViewBounds) {
    decalLayer.addChild(this.decalG);
    decalLayer.addChild(this.telegraphG);
    // Soft non-additive dust layer sits just below glowing slashes
    this.dust = new SpritePool(vfxLayer, POOL_PARTICLES);

    this.slashG.blendMode = 'add';
    this.particleG.blendMode = 'add';
    vfxLayer.addChild(this.slashG);
    vfxLayer.addChild(this.particleG);
    this.sparks = new SpritePool(vfxLayer, POOL_PARTICLES, true);
  }

  private proj(x: number, y: number, z: number): { sx: number; sy: number } {
    worldToScreenInto(x, y, z, this.tmpScreen);
    return this.tmpScreen;
  }

  update(world: World, timeSec: number, quality: RenderQuality['current']): void {
    this.renderDecals(world);
    this.renderTelegraphs(world, timeSec);
    this.renderSlashes(world, quality.trail);
    this.renderParticles(world, timeSec, quality.particles);
  }

  private renderDecals(world: World): void {
    const g = this.decalG;
    g.clear();

    for (let i = 0; i < world.activeDecalCount; i++) {
      const dc = world.decals[i]!;
      if (!dc.active) continue;
      const p = this.proj(dc.x, dc.y, 0);
      if (!this.view.contains(p.sx, p.sy, dc.radius * 2 + 16)) continue;
      const fade = dc.kind === 'rubble' ? 1 : Math.min(1, dc.life / Math.min(2.5, dc.maxLife));
      const rx = dc.radius * ISO_SCALE_X * 1.1;
      const ry = dc.radius * ISO_SCALE_Y * 1.1;

      if (dc.kind === 'rubble') {
        g.ellipse(p.sx, p.sy, rx, ry).fill({ color: 0x0f1218, alpha: 0.56 });
        for (let s = 0; s < 6; s++) {
          const ang = dc.angle + s * 1.05;
          const ox = Math.cos(ang) * rx * (0.28 + (s % 2) * 0.34);
          const oy = Math.sin(ang) * ry * (0.28 + (s % 2) * 0.34);
          const sz = 6 + (s % 3) * 4;
          g.rect(p.sx + ox - sz * 0.5, p.sy + oy - sz * 0.35, sz, sz * 0.7).fill({
            color: s % 2 === 0 ? dc.color : 0x262c3a,
            alpha: 0.9,
          });
        }
      } else if (dc.kind === 'scorch') {
        g.ellipse(p.sx, p.sy, rx, ry).fill({ color: dc.color, alpha: dc.alpha * fade });
        // Radial fracture lines from impact epicenter
        for (let s = 0; s < 6; s++) {
          const ang = dc.angle + s * 1.047 + (s % 2) * 0.18;
          const len = 0.65 + (s % 3) * 0.28;
          g.moveTo(p.sx, p.sy)
            .lineTo(p.sx + Math.cos(ang) * rx * len, p.sy + Math.sin(ang) * ry * len)
            .stroke({ width: 2.0, color: 0x05060a, alpha: dc.alpha * fade * 0.95, cap: 'round' });
        }
      } else if (dc.kind === 'snare') {
        g.ellipse(p.sx, p.sy, rx, ry)
          .fill({ color: dc.color, alpha: dc.alpha * fade * 0.24 })
          .stroke({ width: 2.2, color: dc.color, alpha: dc.alpha * fade * 0.8 });
      } else {
        // Multi-droplet ink splatter decal
        g.ellipse(p.sx, p.sy, rx * 0.78, ry * 0.78).fill({ color: dc.color, alpha: dc.alpha * fade });
        for (let s = 0; s < 4; s++) {
          const ang = dc.angle + s * 1.57 + (s & 1) * 0.45;
          const dist = 0.68 + (s % 3) * 0.25;
          const ox = Math.cos(ang) * rx * dist;
          const oy = Math.sin(ang) * ry * dist;
          const dr = Math.max(3, dc.radius * (0.16 + (s % 2) * 0.08));
          g.ellipse(p.sx + ox, p.sy + oy, dr * ISO_SCALE_X * 1.1, dr * ISO_SCALE_Y * 1.1).fill({
            color: dc.color,
            alpha: dc.alpha * fade * 0.85,
          });
        }
      }
    }
  }

  private renderTelegraphs(world: World, timeSec: number): void {
    const g = this.telegraphG;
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
          .lineTo(p.sx + ds, p.sy).lineTo(p.sx, p.sy + ds * 0.5).lineTo(p.sx - ds, p.sy)
          .closePath().fill({
            color: tg.color,
            alpha: 0.16 + progress * 0.32,
          });
      } else if (tg.kind === 'enemy_hazard') {
        if (tg.damage > 0) {
          const pulse = 0.64 + Math.sin(timeSec * 26) * 0.21;
          g.ellipse(p.sx, p.sy, rx, ry)
            .fill({ color: tg.color, alpha: 0.08 + progress * 0.16 })
            .stroke({ width: 2.8, color: tg.color, alpha: pulse + progress * 0.13 });
          g.ellipse(p.sx, p.sy, rx * progress, ry * progress)
            .stroke({ width: 1.7, color: 0xffffff, alpha: progress * 0.72 });
          const cross = 6 + progress * 6;
          g.moveTo(p.sx - cross, p.sy).lineTo(p.sx + cross, p.sy)
            .moveTo(p.sx, p.sy - cross * 0.52).lineTo(p.sx, p.sy + cross * 0.52)
            .stroke({ width: 2, color: tg.color, alpha: pulse });
        } else {
          const fade = 1 - progress;
          const bend = Math.sin(tg.x + tg.y) * 16;
          g.moveTo(p.sx + bend * 1.8, p.sy - 170)
            .lineTo(p.sx - 13, p.sy - 115).lineTo(p.sx + 16, p.sy - 72)
            .lineTo(p.sx - 9, p.sy - 35).lineTo(p.sx, p.sy)
            .stroke({ width: 9 * fade + 1, color: tg.color, alpha: fade * 0.85, cap: 'round' });
          g.moveTo(p.sx + bend * 1.8, p.sy - 170)
            .lineTo(p.sx - 13, p.sy - 115).lineTo(p.sx + 16, p.sy - 72)
            .lineTo(p.sx - 9, p.sy - 35).lineTo(p.sx, p.sy)
            .stroke({ width: 2.6, color: 0xffffff, alpha: fade, cap: 'round' });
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

        // 8 rotating inward-pointing arrow-ring glyphs around the perimeter
        const rot = timeSec * 1.15;
        for (let k = 0; k < 8; k++) {
          const ang = rot + (k / 8) * Math.PI * 2;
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
        for (let k = 0; k < 4; k++) {
          const a0 = rot + k * Math.PI * 0.5;
          const a1 = a0 + 0.95;
          let first = true;
          for (let s = 0; s <= 6; s++) {
            const ang = a0 + (a1 - a0) * s / 6;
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
        for (let k = 0; k < 6; k++) {
          const ang = -rot * 1.4 + k * Math.PI / 3;
          const ox = p.sx + Math.cos(ang) * rx * 0.72;
          const oy = p.sy + Math.sin(ang) * ry * 0.72;
          const sz = 5 + Math.sin(timeSec * 7 + k) * 1.6;
          g.moveTo(ox, oy - sz)
            .lineTo(ox + sz * 0.62, oy).lineTo(ox, oy + sz).lineTo(ox - sz * 0.62, oy)
            .closePath()
            .fill({ color: 0x0f0b26, alpha: 0.86 * presence })
            .stroke({ width: 1.3, color: 0xd8b4fe, alpha: 0.88 * presence });
        }
        const core = Math.min(rx, ry) * 0.3 + Math.sin(timeSec * 8) * 1.6;
        g.ellipse(p.sx, p.sy, core * 1.9, core).stroke({ width: 1.9, color: 0xffffff, alpha: 0.46 * presence });
        g.ellipse(p.sx, p.sy, core * 0.62, core * 0.62).fill({ color: 0x05030f, alpha: 0.62 * presence });
        g.moveTo(p.sx - core * 1.2, p.sy).lineTo(p.sx + core * 1.2, p.sy)
          .moveTo(p.sx, p.sy - core * 0.6).lineTo(p.sx, p.sy + core * 0.6)
          .stroke({ width: 1.4, color: 0xd8b4fe, alpha: 0.6 * presence });
      } else if (tg.kind === 'elite_chill') {
        // Chilling elite frost nova: icy warning rings with rotating snowflake spokes.
        const pulse = 0.7 + Math.sin(timeSec * 18) * 0.3;
        g.ellipse(p.sx, p.sy, rx, ry)
          .fill({ color: 0x67e8f9, alpha: 0.08 + progress * 0.14 })
          .stroke({ width: 2.6, color: tg.color, alpha: 0.55 + 0.35 * pulse });
        g.ellipse(p.sx, p.sy, rx * progress, ry * progress).fill({ color: 0x67e8f9, alpha: 0.16 + progress * 0.2 });
        const rot = timeSec * 1.6;
        for (let k = 0; k < 6; k++) {
          const ang = rot + k * Math.PI / 3;
          const ex = p.sx + Math.cos(ang) * rx * 0.66;
          const ey = p.sy + Math.sin(ang) * ry * 0.66;
          g.moveTo(p.sx, p.sy).lineTo(ex, ey)
            .stroke({ width: 1.7, color: 0xe0f7ff, alpha: 0.62, cap: 'round' });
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
      worldToScreenInto(
        p.x + Math.cos(p.chargeAngle) * 620,
        p.y + Math.sin(p.chargeAngle) * 620,
        22,
        endPt,
      );
      const spread = (1 - progress) * 28;
      const nx = -(endPt.sy - start.sy);
      const ny = endPt.sx - start.sx;
      const nLen = Math.hypot(nx, ny) || 1;
      const ox = (nx / nLen) * spread;
      const oy = (ny / nLen) * spread;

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
        for (let k = 0; k < 4; k++) {
          const a = timeSec * 2.2 + (k / 4) * Math.PI * 2;
          g.circle(base.sx + Math.cos(a) * rx, base.sy + Math.sin(a) * ry, 2.6).fill({
            color: 0xfef08a,
            alpha: 0.85,
          });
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
      worldToScreenInto(p.curtainX - perpX * hw - p.curtainDirX * depth, p.curtainY - perpY * hw - p.curtainDirY * depth, 2, c0);
      worldToScreenInto(p.curtainX + perpX * hw - p.curtainDirX * depth, p.curtainY + perpY * hw - p.curtainDirY * depth, 2, c1);
      worldToScreenInto(p.curtainX + perpX * hw + p.curtainDirX * depth, p.curtainY + perpY * hw + p.curtainDirY * depth, 2, c2);
      worldToScreenInto(p.curtainX - perpX * hw + p.curtainDirX * depth, p.curtainY - perpY * hw + p.curtainDirY * depth, 2, c3);
      g.moveTo(c0.sx, c0.sy).lineTo(c1.sx, c1.sy).lineTo(c2.sx, c2.sy).lineTo(c3.sx, c3.sy)
        .closePath()
        .fill({ color: 0xfacc15, alpha: 0.12 * fade })
        .stroke({ width: 2.6, color: 0xfef08a, alpha: 0.72 * fade });
    }

    // Active Orbital Halo ring anchored around Yumi
    if (p.orbitalHaloTimer > 0) {
      const fade = Math.min(1, p.orbitalHaloTimer * 1.2);
      const pp = this.proj(p.x, p.y, 4);
      const rx = p.orbitalHaloRadius * ISO_SCALE_X * Math.SQRT2;
      const ry = p.orbitalHaloRadius * ISO_SCALE_Y * Math.SQRT2;
      g.ellipse(pp.sx, pp.sy, rx, ry).stroke({ width: 2.4, color: 0xfbbf24, alpha: 0.55 * fade });
      g.ellipse(pp.sx, pp.sy, rx * 0.92, ry * 0.92).stroke({ width: 1.4, color: 0x34d399, alpha: 0.42 * fade });
      for (let k = 0; k < 2; k++) {
        const a = p.orbitalHaloAngle + k * Math.PI;
        const node = this.scr0;
        worldToScreenInto(p.x + Math.cos(a) * p.orbitalHaloRadius, p.y + Math.sin(a) * p.orbitalHaloRadius, 6, node);
        g.circle(node.sx, node.sy, 7).fill({ color: 0xfef08a, alpha: 0.85 * fade });
      }
    }
  }

  private renderCrescentPoly(
    g: Graphics,
    wx: number,
    wy: number,
    wz: number,
    angle: number,
    arcWidth: number,
    outerR: number,
    thickness: number,
    color: number,
    alpha: number,
  ): void {
    const halfArc = arcWidth * 0.5;
    const verts = this.slashPoly;

    const pt = this.tmpScreen;
    // Outer curve forward (index 0..SLASH_SEGS)
    for (let s = 0; s <= SLASH_SEGS; s++) {
      const u = s / SLASH_SEGS;
      const ang = angle - halfArc + u * arcWidth;
      worldToScreenInto(wx + Math.cos(ang) * outerR, wy + Math.sin(ang) * outerR, wz, pt);
      const idx = s * 2;
      verts[idx] = pt.sx;
      verts[idx + 1] = pt.sy;
    }
    // Inner curve backward tapering smoothly to razor tips at u=0 and u=1
    for (let s = SLASH_SEGS; s >= 0; s--) {
      const u = s / SLASH_SEGS;
      const taper = Math.sin(u * Math.PI);
      const innerR = Math.max(4, outerR - thickness * taper * taper);
      const ang = angle - halfArc + u * arcWidth;
      worldToScreenInto(wx + Math.cos(ang) * innerR, wy + Math.sin(ang) * innerR, wz, pt);
      const revIdx = (SLASH_SEGS + 1 + (SLASH_SEGS - s)) * 2;
      verts[revIdx] = pt.sx;
      verts[revIdx + 1] = pt.sy;
    }

    // Graphics.poly accepts number[] or array-like; trace path directly to stay zero-alloc
    g.moveTo(verts[0]!, verts[1]!);
    for (let i = 1; i < SLASH_VERTS; i++) {
      g.lineTo(verts[i * 2]!, verts[i * 2 + 1]!);
    }
    g.closePath().fill({ color, alpha });
  }

  private renderSlashes(world: World, trailLimit: number): void {
    const g = this.slashG;
    g.clear();
    if (world.weaponBehavior) drawForge(g, world);
    if (world.activeMutations.length) drawWeaponArts(g, world);

    // Active Horizon Sweep 75-degree sweeping scythe beam
    const pl = world.player;
    if (pl.beamSweepTimer > 0 && pl.beamSweepDuration > 0) {
      const fade = Math.min(1, pl.beamSweepTimer / Math.max(0.01, pl.beamSweepDuration) + 0.25);
      const start = this.scr0;
      worldToScreenInto(pl.x, pl.y, 26, start);
      const curA = pl.beamSweepLastAngle;
      const end = this.scr1;
      worldToScreenInto(
        pl.x + Math.cos(curA) * pl.beamSweepRange,
        pl.y + Math.sin(curA) * pl.beamSweepRange,
        26,
        end,
      );
      g.moveTo(start.sx, start.sy)
        .lineTo(end.sx, end.sy)
        .stroke({ width: 30, color: 0x10b981, alpha: 0.28 * fade, cap: 'round' })
        .moveTo(start.sx, start.sy)
        .lineTo(end.sx, end.sy)
        .stroke({ width: 12, color: 0x6ee7b7, alpha: 0.72 * fade, cap: 'round' })
        .moveTo(start.sx, start.sy)
        .lineTo(end.sx, end.sy)
        .stroke({ width: 4.5, color: 0xfef9c3, alpha: 0.98 * fade, cap: 'round' });
      this.renderCrescentPoly(
        g,
        pl.x,
        pl.y,
        26,
        curA - 0.16,
        0.38,
        pl.beamSweepRange * 0.96,
        28,
        0x34d399,
        0.32 * fade,
      );
    }

    for (let i = 0; i < world.activeProjectileCount; i++) {
      const proj = world.projectiles[i]!;
      if (!proj.active) continue;

      const lifeRatio = Math.max(0, proj.life / Math.max(0.01, proj.maxLife));
      const alpha = proj.alpha * Math.min(1, lifeRatio * 1.75);
      const sScale = Math.min(2.1, proj.scale);

      // Glowing ribbon smear trail connecting previous projectile positions
      if (proj.trailCount >= 2) {
        const count = Math.min(trailLimit, proj.trailCount);
        for (let t = 0; t < count - 1; t++) {
          const frac = (t + 1) / count;
          const a = (proj.trailStart + proj.trailCount - count + t) % PROJ_TRAIL_LENGTH;
          const b = (a + 1) % PROJ_TRAIL_LENGTH;
          const ax = proj.trailX[a]!, ay = proj.trailY[a]!;
          const bx = proj.trailX[b]!, by = proj.trailY[b]!;
          g.moveTo((ax - ay) * ISO_SCALE_X, (ax + ay) * ISO_SCALE_Y - proj.z)
            .lineTo((bx - by) * ISO_SCALE_X, (bx + by) * ISO_SCALE_Y - proj.z)
            .stroke({
              width: 12 * sScale * frac * 0.58,
              color: proj.color,
              alpha: alpha * frac * 0.34,
              cap: 'round',
            });
        }
      }

      // Rolling Squall: multi-tiered swirling traveling tornado funnel
      if (proj.isSquall) {
        for (let tier = 0; tier < 5; tier++) {
          const zOff = 8 + tier * 20;
          const r = proj.radius * (0.42 + tier * 0.16);
          const wobble = Math.sin(proj.angle * 1.4 + tier * 1.2) * 8;
          const sp = this.scr0;
          worldToScreenInto(proj.x + wobble, proj.y, zOff, sp);
          g.ellipse(sp.sx, sp.sy, r * ISO_SCALE_X, r * ISO_SCALE_Y).stroke({
            width: 3.4 - tier * 0.3,
            color: tier % 2 === 0 ? proj.color : 0xfef2f2,
            alpha: alpha * (0.72 - tier * 0.08),
          });
        }
        continue;
      }

      if (proj.kind === 'arrow') {
        if (proj.isOverkillBolt) {
          // Soul Reaper Overkill Conduit: thick crimson-white piercing spirit bolt
          const tip = this.scr0;
          const tail = this.scr1;
          worldToScreenInto(
            proj.x + Math.cos(proj.angle) * 28,
            proj.y + Math.sin(proj.angle) * 28,
            proj.z,
            tip,
          );
          worldToScreenInto(
            proj.x - Math.cos(proj.angle) * 42,
            proj.y - Math.sin(proj.angle) * 42,
            proj.z,
            tail,
          );
          g.moveTo(tail.sx, tail.sy)
            .lineTo(tip.sx, tip.sy)
            .stroke({ width: 14, color: 0xef4444, alpha: alpha * 0.42, cap: 'round' })
            .moveTo(tail.sx, tail.sy)
            .lineTo(tip.sx, tip.sy)
            .stroke({ width: 6, color: 0xfca5a5, alpha: alpha * 0.85, cap: 'round' })
            .moveTo(tail.sx, tail.sy)
            .lineTo(tip.sx, tip.sy)
            .stroke({ width: 2.8, color: 0xffffff, alpha: alpha * 0.99, cap: 'round' });
          g.circle(tip.sx, tip.sy, 5.5).fill({ color: 0xfecaca, alpha: alpha * 0.95 });
          continue;
        }
        if (proj.homing) {
          // Over-Pierce Refraction spirit shard: luminous rotating diamond with a curved light tail.
          const sp = this.proj(proj.x, proj.y, proj.z);
          const size = 8.5 * Math.min(1.35, proj.scale + 0.35);
          const spin = proj.angle + proj.life * 9;
          const cs = Math.cos(spin);
          const sn = Math.sin(spin) * 0.62;
          const tx = -Math.cos(proj.angle) * 18;
          const ty = Math.sin(proj.angle) * 9 - Math.sin(proj.angle) * 6;
          g.moveTo(sp.sx + tx, sp.sy + ty)
            .lineTo(sp.sx, sp.sy)
            .stroke({ width: size * 0.9, color: 0x34d399, alpha: alpha * 0.32, cap: 'round' });
          g.circle(sp.sx, sp.sy, size * 2.1).fill({ color: proj.color, alpha: alpha * 0.18 });
          g.moveTo(sp.sx + cs * size * 1.45, sp.sy + sn * size * 1.45)
            .lineTo(sp.sx - sn * size * 0.95, sp.sy + cs * size * 0.62)
            .lineTo(sp.sx - cs * size * 1.45, sp.sy - sn * size * 1.45)
            .lineTo(sp.sx + sn * size * 0.95, sp.sy - cs * size * 0.62)
            .closePath().fill({ color: proj.color, alpha: alpha * 0.92 });
          g.circle(sp.sx, sp.sy, size * 0.42).fill({ color: 0xffffff, alpha: alpha * 0.98 });
          continue;
        }
        if (proj.isChargedShot) {
          // Massive Piercing Dawn spirit lance with wide luminous aura & diamond arrowhead
          const headX = proj.x + Math.cos(proj.angle) * 34;
          const headY = proj.y + Math.sin(proj.angle) * 34;
          const tailX = proj.x - Math.cos(proj.angle) * 68;
          const tailY = proj.y - Math.sin(proj.angle) * 68;
          const tip = this.scr0;
          const tail = this.scr1;
          worldToScreenInto(headX, headY, proj.z, tip);
          worldToScreenInto(tailX, tailY, proj.z, tail);
          const dx = tip.sx - tail.sx;
          const dy = tip.sy - tail.sy;
          const len = Math.hypot(dx, dy) || 1;
          const px = (-dy / len) * 12;
          const py = (dx / len) * 12;
          g.moveTo(tail.sx, tail.sy)
            .lineTo(tip.sx, tip.sy)
            .stroke({ width: 26, color: proj.color, alpha: alpha * 0.28, cap: 'round' })
            .moveTo(tail.sx, tail.sy)
            .lineTo(tip.sx, tip.sy)
            .stroke({ width: 12, color: 0x6ee7b7, alpha: alpha * 0.65, cap: 'round' })
            .moveTo(tail.sx, tail.sy)
            .lineTo(tip.sx, tip.sy)
            .stroke({ width: 4.5, color: 0xffffff, alpha: alpha * 0.99, cap: 'round' });
          g.moveTo(tip.sx + (dx / len) * 14, tip.sy + (dy / len) * 14)
            .lineTo(tip.sx + px, tip.sy + py)
            .lineTo(tip.sx - (dx / len) * 8, tip.sy - (dy / len) * 8)
            .lineTo(tip.sx - px, tip.sy - py)
            .closePath().fill({ color: 0xfef9c3, alpha: alpha * 0.95 });
          continue;
        }
        // Sleek glowing spirit arrow with tapered tip & longshot golden-emerald flare
        const isLongshot =
          world.passiveParams.longshotRange > 0 &&
          !proj.isSplitChild &&
          (proj.x - proj.startX) ** 2 + (proj.y - proj.startY) ** 2 >=
            world.passiveParams.longshotRange * world.passiveParams.longshotRange;
        const tip = this.scr0;
        const tail = this.scr1;
        worldToScreenInto(
          proj.x + Math.cos(proj.angle) * (isLongshot ? 24 : 20) * sScale,
          proj.y + Math.sin(proj.angle) * (isLongshot ? 24 : 20) * sScale,
          proj.z,
          tip,
        );
        worldToScreenInto(
          proj.x - Math.cos(proj.angle) * (isLongshot ? 34 : 24) * sScale,
          proj.y - Math.sin(proj.angle) * (isLongshot ? 34 : 24) * sScale,
          proj.z,
          tail,
        );
        g.moveTo(tail.sx, tail.sy)
          .lineTo(tip.sx, tip.sy)
          .stroke({
            width: (isLongshot ? 9 : 5.5) * Math.min(1.5, proj.scale),
            color: isLongshot ? 0xfef08a : proj.color,
            alpha: alpha * (isLongshot ? 0.58 : 0.5),
            cap: 'round',
          })
          .moveTo(tail.sx, tail.sy)
          .lineTo(tip.sx, tip.sy)
          .stroke({
            width: (isLongshot ? 3.2 : 2.2) * Math.min(1.4, proj.scale),
            color: isLongshot ? 0xffffff : proj.coreColor,
            alpha: alpha * 0.98,
            cap: 'round',
          });
        g.circle(tip.sx, tip.sy, (isLongshot ? 4.8 : 3.2) * Math.min(1.4, proj.scale)).fill({
          color: isLongshot ? 0xfef08a : proj.coreColor,
          alpha: alpha * 0.96,
        });
        continue;
      }

      const outerR = proj.radius * 0.82;
      // 1) Wide soft outer aura crescent
      this.renderCrescentPoly(
        g,
        proj.x,
        proj.y,
        proj.z,
        proj.angle,
        proj.arcWidth * 1.04,
        outerR + 4 * sScale,
        24 * sScale,
        proj.color,
        alpha * 0.38,
      );

      // 2) Crisp saturated primary crescent wave
      this.renderCrescentPoly(
        g,
        proj.x,
        proj.y,
        proj.z,
        proj.angle,
        proj.arcWidth,
        outerR,
        15 * sScale,
        proj.color,
        alpha * 0.78,
      );

      // 3) Razor-sharp white-hot leading edge crescent
      this.renderCrescentPoly(
        g,
        proj.x,
        proj.y,
        proj.z,
        proj.angle,
        proj.arcWidth * 0.9,
        outerR + 1.5,
        6.2 * Math.min(1.6, proj.scale),
        proj.coreColor,
        alpha * 0.98,
      );

      // Vacuum Cut inner vortex accent arc
      if (proj.vacuumMode) {
        this.renderCrescentPoly(
          g,
          proj.x,
          proj.y,
          proj.z,
          proj.angle + Math.PI * 0.04,
          proj.arcWidth * 0.65,
          outerR * 0.62,
          6 * sScale,
          0xc084fc,
          alpha * 0.45,
        );
      }
    }
    // Hostile bolts carry a streak opposite their travel direction.
    for (let i = 0; i < world.activeEnemyProjectileCount; i++) {
      const ep = world.enemyProjectiles[i]!;
      if (!ep.active) continue;
      const sp = this.proj(ep.x, ep.y, ep.z);
      const stalled = ep.stallTimer > 0;
      if (!stalled) {
        const tailX = (ep.vx - ep.vy) * ISO_SCALE_X * 0.07;
        const tailY = (ep.vx + ep.vy) * ISO_SCALE_Y * 0.07;
        g.moveTo(sp.sx - tailX, sp.sy - tailY).lineTo(sp.sx, sp.sy)
          .stroke({ width: ep.radius * 0.85, color: ep.color, alpha: 0.45, cap: 'round' });
      }
      g.circle(sp.sx, sp.sy, ep.radius * 1.45).fill({ color: ep.color, alpha: 0.36 });
      g.circle(sp.sx, sp.sy, ep.radius * 0.9).fill({ color: ep.color, alpha: 0.92 });
      g.circle(sp.sx, sp.sy, ep.radius * 0.45).fill({ color: 0xffffff, alpha: 0.98 });
      // Shutter Freeze & Rift-stalled bolts sit frozen inside distinct containment rings.
      if (stalled && ep.frozenByShutter) {
        const cr = ep.radius * 2.5;
        g.moveTo(sp.sx, sp.sy - cr)
          .lineTo(sp.sx + cr, sp.sy).lineTo(sp.sx, sp.sy + cr).lineTo(sp.sx - cr, sp.sy)
          .closePath()
          .fill({ color: 0x38bdf8, alpha: 0.16 })
          .stroke({ width: 2.4, color: 0x7dd3fc, alpha: 0.96 });
        g.circle(sp.sx, sp.sy, ep.radius * 1.9).stroke({ width: 1.4, color: 0xe0f2fe, alpha: 0.85 });
      } else if (stalled) {
        g.circle(sp.sx, sp.sy, ep.radius * 2.3).stroke({ width: 2.5, color: 0xc084fc, alpha: 0.95 });
        g.circle(sp.sx, sp.sy, ep.radius * 2.9).stroke({ width: 1.4, color: 0xa855f7, alpha: 0.5 });
      } else if (ep.slowTimer > 0) {
        // Brass Hourglass time-dilated bolts shimmer inside a golden clock ring.
        g.circle(sp.sx, sp.sy, ep.radius * 1.9).stroke({ width: 2.0, color: 0xfbbf24, alpha: 0.85 });
      }
    }

    // Render Starfall Volley vertical plunging spirit arrows with sky shafts & feathered tips
    for (let i = 0; i < world.activeSkyArrowCount; i++) {
      const sa = world.skyArrows[i]!;
      if (!sa.active) continue;
      if (sa.delay > 0) {
        // Subtle vertical warning beam shaft right before the arrow drops
        if (sa.delay < 0.42) {
          const beamAlpha = (1 - sa.delay / 0.42) * (sa.isFinal ? 0.38 : 0.22);
          const ground = this.scr0;
          const sky = this.scr1;
          worldToScreenInto(sa.x, sa.y, 0, ground);
          worldToScreenInto(sa.x, sa.y, 320, sky);
          g.moveTo(ground.sx, ground.sy)
            .lineTo(sky.sx, sky.sy)
            .stroke({ width: sa.isFinal ? 22 : 6, color: sa.color, alpha: beamAlpha, cap: 'round' });
        }
        continue;
      }
      const head = this.scr0;
      const tailLen = sa.isFinal ? 165 : 88;
      const tail = this.scr1;
      worldToScreenInto(sa.x, sa.y, sa.z, head);
      worldToScreenInto(sa.x, sa.y, sa.z + tailLen, tail);
      const wings = sa.isFinal ? 15 : 7;
      g.moveTo(tail.sx, tail.sy)
        .lineTo(head.sx, head.sy)
        .stroke({ width: sa.isFinal ? 16 : 7, color: sa.color, alpha: 0.42, cap: 'round' })
        .moveTo(tail.sx, tail.sy)
        .lineTo(head.sx, head.sy)
        .stroke({ width: sa.isFinal ? 5.5 : 2.5, color: 0xffffff, alpha: 0.98, cap: 'round' });
      // Arrowhead diamond + feathered fletching wings
      g.moveTo(head.sx, head.sy + wings * 0.9)
        .lineTo(head.sx + wings * 0.72, head.sy - wings * 0.6)
        .lineTo(head.sx, head.sy - wings * 0.15)
        .lineTo(head.sx - wings * 0.72, head.sy - wings * 0.6)
        .closePath().fill({ color: 0xffffff, alpha: 0.95 });
      g.moveTo(tail.sx - wings, tail.sy - 6)
        .lineTo(tail.sx, tail.sy + 4)
        .lineTo(tail.sx + wings, tail.sy - 6)
        .stroke({ width: sa.isFinal ? 3.2 : 1.8, color: sa.color, alpha: 0.85, cap: 'round' });
    }
  }

  private renderParticles(world: World, timeSec: number, remaining: number): void {
    const g = this.particleG;
    g.clear();

    for (let i = 0; i < world.activeParticleCount; i++) {
      const pt = world.particles[i]!;
      if (!pt.active) continue;
      const t = 1 - pt.life / Math.max(0.01, pt.maxLife);
      const size = pt.size + (pt.endSize - pt.size) * t;
      const s = this.proj(pt.x, pt.y, pt.z);

      if (pt.kind !== 'lightning' && !this.view.contains(s.sx, s.sy, size * 2 + 64)) continue;
      // Preserve impact cues and lightning even when decorative sparks saturate the pool.
      if (pt.kind !== 'lightning' && pt.kind !== 'ring' && pt.kind !== 'slashLine') {
        if (remaining <= 0) continue;
        remaining--;
      }
      if (pt.kind === 'dust') {
        // Soft expanding smoke/dust puff on non-additive layer
        const expand = pt.size + pt.size * 0.9 * Math.pow(t, 0.7);
        this.dust.draw(this.textures.disc, s.sx, s.sy, expand * 2, expand * 1.24, pt.color, pt.alpha * 0.38);
      } else if (pt.kind === 'ring') {
        const rx = size * ISO_SCALE_X;
        const ry = size * ISO_SCALE_Y;
        g.ellipse(s.sx, s.sy, Math.max(2, rx), Math.max(1, ry)).stroke({
          width: Math.max(1.0, 2.8 * (1 - t)),
          color: pt.color,
          alpha: pt.alpha * 0.85,
        });
        // Subtle inner ripple only for larger AoE shockwaves
        if (Math.max(pt.size, pt.endSize) >= 70 && t < 0.55) {
          g.ellipse(s.sx, s.sy, Math.max(1.5, rx * 0.78), Math.max(1, ry * 0.78)).stroke({
            width: Math.max(0.8, 1.5 * (1 - t)),
            color: 0xffffff,
            alpha: pt.alpha * (1 - t / 0.55) * 0.38,
          });
        }
      } else if (pt.kind === 'slashLine') {
        // Razor tapered cross-cut hit flare
        const len = size * (0.65 + t * 0.45);
        const cs = Math.cos(pt.angle);
        const sn = Math.sin(pt.angle) * 0.55;
        const thick = Math.max(0.8, (1 - t) * 3.4);
        const ax = s.sx - cs * len;
        const ay = s.sy - sn * len;
        const bx = s.sx + cs * len;
        const by = s.sy + sn * len;
        const nx = -sn * thick;
        const ny = cs * thick * 0.6;
        g.moveTo(ax, ay)
          .lineTo(s.sx + nx, s.sy + ny)
          .lineTo(bx, by)
          .lineTo(s.sx - nx, s.sy - ny)
          .closePath()
          .fill({ color: pt.color, alpha: pt.alpha * 0.85 });
        g.moveTo(ax * 0.72 + s.sx * 0.28, ay * 0.72 + s.sy * 0.28)
          .lineTo(bx * 0.72 + s.sx * 0.28, by * 0.72 + s.sy * 0.28)
          .stroke({ width: Math.max(1, thick * 0.45), color: 0xffffff, alpha: pt.alpha, cap: 'round' });
      } else if (pt.kind === 'shard') {
        // Spinning angular vector splinter diamond
        const r = Math.max(1.6, size);
        this.sparks.draw(this.textures.diamond, s.sx, s.sy, r * 3.9, r * 1.36, pt.color, pt.alpha * 0.94, pt.angle);
      } else if (pt.kind === 'ember') {
        const flicker = 0.72 + Math.sin(timeSec * 30 + pt.angle * 5) * 0.28;
        const r = Math.max(1.2, size * 1.25);
        this.sparks.draw(this.textures.diamond, s.sx, s.sy, r * 1.5, r * 2, pt.color, pt.alpha * flicker);
      } else if (pt.kind === 'lightning') {
        const ex = pt.tx ?? 0;
        const ey = pt.ty ?? 0;
        const ez = pt.tz ?? 0;
        const end = this.endpoint;
        worldToScreenInto(pt.x + ex, pt.y + ey, pt.z + ez, end);
        const mx1 = s.sx + (end.sx - s.sx) * 0.33 + (Math.random() - 0.5) * 18;
        const my1 = s.sy + (end.sy - s.sy) * 0.33 + (Math.random() - 0.5) * 18;
        const mx2 = s.sx + (end.sx - s.sx) * 0.66 + (Math.random() - 0.5) * 18;
        const my2 = s.sy + (end.sy - s.sy) * 0.66 + (Math.random() - 0.5) * 18;
        g.moveTo(s.sx, s.sy)
          .lineTo(mx1, my1)
          .lineTo(mx2, my2)
          .lineTo(end.sx, end.sy)
          .stroke({ width: 4.8 * (1 - t * 0.4), color: pt.color, alpha: pt.alpha * 0.55, cap: 'round', join: 'round' })
          .moveTo(s.sx, s.sy)
          .lineTo(mx1, my1)
          .lineTo(mx2, my2)
          .lineTo(end.sx, end.sy)
          .stroke({ width: 2.0 * (1 - t * 0.4), color: 0xffffff, alpha: pt.alpha, cap: 'round', join: 'round' });
      } else {
        // Velocity-stretched glowing spark
        const dx = (pt.vx - pt.vy) * 0.028;
        const dy = (pt.vx + pt.vy) * 0.014 - pt.vz * 0.02;
        const width = Math.max(1.2, size);
        this.sparks.draw(this.textures.streak, s.sx, s.sy, 2 * Math.hypot(dx, dy) + width,
          width, pt.color, pt.alpha, Math.atan2(dy, dx));
      }
    }
    this.dust.finish();
    this.sparks.finish();
  }

  destroy(): void {
    this.decalG.destroy();
    this.telegraphG.destroy();
    this.slashG.destroy();
    this.particleG.destroy();
  }
}
