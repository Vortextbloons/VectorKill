import type { RenderQuality } from './RenderQuality';
import { drawForge } from './ForgeRenderer';
import { drawPrismWorld } from './PrismRenderer';
import { WeaponArtsRenderer } from './WeaponArtsRenderer';
import { Graphics, type Container } from 'pixi.js';
import { SpritePool, type EffectTextures } from './SpritePool';
import { BatchedVfxMesh } from './BatchedVfxMesh';
import { CRESCENT_SEGS, type VfxBatch } from './VfxBatch';
import { isGpuParticleKind } from './GpuParticles';
import { GpuParticleMesh } from './GpuParticleMesh';
import {
  POOL_DECALS,
  POOL_ENEMY_PROJECTILES,
  POOL_PARTICLES,
  PROJ_TRAIL_LENGTH,
  type World,
} from '../engine/world/World';
import { ISO_SCALE_X, ISO_SCALE_Y, type ViewBounds, worldToScreenInto } from './IsoMath';
import { rectVisible, segmentVisible } from './ViewCull';
import { SYNERGY_COLOR_A, SYNERGY_COLOR_B, firstActiveSynergy, firstActiveSynergyFor } from '../data/visualSynergies';

// Batch capacities stay bounded for mobile (~3.3 MiB CPU + GPU for the slash
// batch) and cover normal worst cases; every slash primitive checks capacity
// and falls back whole to Graphics on overflow (e.g. hundreds of simultaneous
// Squall rings), so no cue is silently dropped. Decals peak at 73 verts/216
// indices each x96; particles at 900 large rings with ripple (28-seg outer +
// 20-seg inner) = 86,400 verts / 259,200 indices.
const DECAL_MAX_VERTS = POOL_DECALS * 86;
const DECAL_MAX_INDICES = POOL_DECALS * 256;
const SLASH_MAX_VERTS = 110_000;
const SLASH_MAX_INDICES = 204_800;
const PARTICLE_MAX_VERTS = 98_304;
const PARTICLE_MAX_INDICES = 262_144;

// quality.trail is 3/5/8 across low/balanced/ultra tiers; scale only decorative
// counts/maintenance detail with it, never the geometry of gameplay cues.
function detailCount(trail: number, low: number, mid: number, high: number): number {
  return trail >= 8 ? high : trail >= 5 ? mid : low;
}

export class VfxRenderer {
  private readonly decalMesh = new BatchedVfxMesh(DECAL_MAX_VERTS, DECAL_MAX_INDICES, 'normal');
  private readonly telegraphG = new Graphics();
  // Sprite pools exist only on the CPU fallback path (never built when GPU meshes are live).
  // Mutable so a later world.gpuParticles toggle off can lazily build them (see ensureCpuPools).
  private dust: SpritePool | null;
  private sparks: SpritePool | null;
  // GPU instanced decorative particles; null when unsupported/disabled.
  // dustGpu is the normal-blend mesh and sparkGpu the additive one; both render
  // every decorative kind, routed per particle by pt.additive (not by kind).
  private readonly dustGpu: GpuParticleMesh | null;
  private readonly sparkGpu: GpuParticleMesh | null;
  private readonly vfxLayer: Container;
  readonly gpuParticlesActive: boolean;
  private readonly enemyGlow: SpritePool;
  private readonly slashG = new Graphics();
  private readonly slashMesh = new BatchedVfxMesh(SLASH_MAX_VERTS, SLASH_MAX_INDICES, 'add');
  private readonly particleMesh = new BatchedVfxMesh(PARTICLE_MAX_VERTS, PARTICLE_MAX_INDICES, 'add');
  private readonly weaponArts = new WeaponArtsRenderer();
  // Fallback only: drawn when the particle batch saturates on important cues.
  private readonly particleG = new Graphics();
  private readonly endpoint = { sx: 0, sy: 0 };
  private readonly tmpScreen = { sx: 0, sy: 0 };
  // Reusable screen-space scratch points (worldToScreen allocates a fresh object per call)
  private readonly scr0 = { sx: 0, sy: 0 };
  private readonly scr1 = { sx: 0, sy: 0 };
  private readonly scr2 = { sx: 0, sy: 0 };
  private readonly scr3 = { sx: 0, sy: 0 };
  private readonly playerScr = { sx: 0, sy: 0 };
  // Screen-space trail points (oldest..newest) + per-point ribbon widths/alphas
  private readonly trailPts = new Float32Array(PROJ_TRAIL_LENGTH * 2);
  private readonly ribbonWidths = new Float32Array(PROJ_TRAIL_LENGTH);
  private readonly ribbonAlphas = new Float32Array(PROJ_TRAIL_LENGTH);
  // Lightning polyline scratch (start, four jitter mids, end)
  private readonly boltPts = new Float32Array(12);
  private readonly boltWidths = new Float32Array(6);
  private readonly boltAlphas = new Float32Array(6);
  // Sampled boomerang return-guide scratch (up to 11 points)
  private readonly curvePts = new Float32Array(22);
  private readonly curveWidths = new Float32Array(11);
  private readonly curveAlphas = new Float32Array(11);
  // Graphics crescent fallback outline (outer arc forward, inner arc back)
  private readonly crescentPoly = new Float32Array((CRESCENT_SEGS + 1) * 4);
  // Separate visual-only RNG stream so lightning jitter never consumes gameplay rolls.
  private visualRngState = 0x811c9dc5;

  constructor(decalLayer: Container, vfxLayer: Container,
    private readonly textures: EffectTextures, private readonly view: ViewBounds,
    gpuParticles: boolean) {
    this.vfxLayer = vfxLayer;
    decalLayer.addChild(this.decalMesh.mesh);
    decalLayer.addChild(this.telegraphG);
    // GPU meshes take the same layer slots as the pools they replace when
    // active; the 900-sprite pools are constructed only on the CPU fallback.
    let dustGpu: GpuParticleMesh | null = null;
    let sparkGpu: GpuParticleMesh | null = null;
    if (gpuParticles) {
      try {
        dustGpu = new GpuParticleMesh(POOL_PARTICLES, 'normal');
        sparkGpu = new GpuParticleMesh(POOL_PARTICLES, 'add');
      } catch {
        dustGpu?.destroy();
        sparkGpu?.destroy();
        dustGpu = null;
        sparkGpu = null;
      }
    }
    this.dustGpu = dustGpu;
    this.sparkGpu = sparkGpu;
    this.gpuParticlesActive = dustGpu !== null && sparkGpu !== null;
    // Soft non-additive dust layer sits just below glowing slashes
    this.dust = this.gpuParticlesActive ? null : new SpritePool(vfxLayer, POOL_PARTICLES);
    if (dustGpu) vfxLayer.addChild(dustGpu.mesh);

    this.slashG.blendMode = 'add';
    this.particleG.blendMode = 'add';
    vfxLayer.addChild(this.slashMesh.mesh);
    vfxLayer.addChild(this.slashG);
    vfxLayer.addChild(this.particleMesh.mesh);
    vfxLayer.addChild(this.particleG);
    this.enemyGlow = new SpritePool(vfxLayer, POOL_ENEMY_PROJECTILES * 4, true);
    this.sparks = this.gpuParticlesActive ? null : new SpritePool(vfxLayer, POOL_PARTICLES, true);
    if (sparkGpu) vfxLayer.addChild(sparkGpu.mesh);
  }

  // Builds the CPU sprite pools on first use after world.gpuParticles is
  // toggled off on a GPU-mesh build (they are skipped at construction there).
  private ensureCpuPools(): void {
    if (!this.dust) this.dust = new SpritePool(this.vfxLayer, POOL_PARTICLES);
    if (!this.sparks) this.sparks = new SpritePool(this.vfxLayer, POOL_PARTICLES, true);
  }

  private nextVisualRandom(): number {
    let t = (this.visualRngState = (this.visualRngState + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private proj(x: number, y: number, z: number): { sx: number; sy: number } {
    worldToScreenInto(x, y, z, this.tmpScreen);
    return this.tmpScreen;
  }

  // Batched Graphics replacements: each primitive pushes into the additive
  // slash mesh and falls back whole to slashG when the batch cannot fit it.
  private pushCircle(
    g: Graphics, b: VfxBatch, cx: number, cy: number,
    r: number, color: number, alpha: number, seg: number,
  ): void {
    if (!b.pushEllipseDisc(cx, cy, r, r, color, alpha, seg)) {
      g.circle(cx, cy, r).fill({ color, alpha });
    }
  }

  private pushEllipseStroke(
    g: Graphics, b: VfxBatch, cx: number, cy: number, rx: number, ry: number,
    width: number, color: number, alpha: number, seg: number,
  ): void {
    if (!b.pushEllipseRing(cx, cy, rx, ry, width, color, alpha, seg)) {
      g.ellipse(cx, cy, rx, ry).stroke({ width, color, alpha });
    }
  }

  private pushCircleStroke(
    g: Graphics, b: VfxBatch, cx: number, cy: number, r: number,
    width: number, color: number, alpha: number, seg: number,
  ): void {
    if (!b.pushEllipseRing(cx, cy, r, r, width, color, alpha, seg)) {
      g.circle(cx, cy, r).stroke({ width, color, alpha });
    }
  }

  private pushLine(
    g: Graphics, b: VfxBatch,
    x0: number, y0: number, x1: number, y1: number,
    width: number, color: number, alpha: number, roundCap = true,
  ): void {
    if (!b.pushThickLine(x0, y0, x1, y1, width, color, alpha)) {
      if (roundCap) g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width, color, alpha, cap: 'round' });
      else g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width, color, alpha });
    }
  }

  // 3-point round-joined stroke (fletching wings); atomic so a wing never
  // splits across mesh and Graphics layers on overflow.
  private pushWing(
    g: Graphics, b: VfxBatch,
    x0: number, y0: number, x1: number, y1: number, x2: number, y2: number,
    width: number, color: number, alpha: number,
  ): void {
    if (!b.canFit(8, 12)) {
      g.moveTo(x0, y0).lineTo(x1, y1).lineTo(x2, y2).stroke({
        width, color, alpha, cap: 'round', join: 'round',
      });
      return;
    }
    b.pushThickLine(x0, y0, x1, y1, width, color, alpha);
    b.pushThickLine(x1, y1, x2, y2, width, color, alpha);
  }

  private pushFilledQuad(
    g: Graphics, b: VfxBatch,
    x0: number, y0: number, x1: number, y1: number,
    x2: number, y2: number, x3: number, y3: number,
    color: number, alpha: number,
  ): void {
    if (!b.pushQuad(x0, y0, x1, y1, x2, y2, x3, y3, color, alpha)) {
      g.moveTo(x0, y0).lineTo(x1, y1).lineTo(x2, y2).lineTo(x3, y3)
        .closePath().fill({ color, alpha });
    }
  }

  private pushCrescent(
    g: Graphics, b: VfxBatch,
    wx: number, wy: number, wz: number, angle: number, arcWidth: number,
    outerR: number, thickness: number, color: number, alpha: number,
  ): void {
    if (b.pushCrescent(wx, wy, wz, angle, arcWidth, outerR, thickness, color, alpha)) return;
    const halfArc = arcWidth * 0.5;
    const verts = this.crescentPoly;
    const pt = this.tmpScreen;
    for (let s = 0; s <= CRESCENT_SEGS; s++) {
      const u = s / CRESCENT_SEGS;
      const ang = angle - halfArc + u * arcWidth;
      worldToScreenInto(wx + Math.cos(ang) * outerR, wy + Math.sin(ang) * outerR, wz, pt);
      verts[s * 2] = pt.sx;
      verts[s * 2 + 1] = pt.sy;
    }
    for (let s = CRESCENT_SEGS; s >= 0; s--) {
      const u = s / CRESCENT_SEGS;
      const taper = Math.sin(u * Math.PI);
      const innerR = Math.max(4, outerR - thickness * taper * taper);
      const ang = angle - halfArc + u * arcWidth;
      worldToScreenInto(wx + Math.cos(ang) * innerR, wy + Math.sin(ang) * innerR, wz, pt);
      const revIdx = (CRESCENT_SEGS + 1 + (CRESCENT_SEGS - s)) * 2;
      verts[revIdx] = pt.sx;
      verts[revIdx + 1] = pt.sy;
    }
    g.moveTo(verts[0]!, verts[1]!);
    for (let i = 1; i < (CRESCENT_SEGS + 1) * 2; i++) {
      g.lineTo(verts[i * 2]!, verts[i * 2 + 1]!);
    }
    g.closePath().fill({ color, alpha });
  }

  private pushTrailStrip(
    g: Graphics, b: VfxBatch,
    pts: Float32Array, ptOffset: number, count: number,
    halfWidths: Float32Array, alphas: Float32Array, color: number,
  ): void {
    if (b.pushStrip(pts, ptOffset, count, halfWidths, alphas, color) || count < 2) return;
    for (let i = 0; i < count - 1; i++) {
      const p = ptOffset + i * 2;
      g.moveTo(pts[p]!, pts[p + 1]!)
        .lineTo(pts[p + 2]!, pts[p + 3]!)
        .stroke({ width: Math.max(1, halfWidths[i]! * 2), color, alpha: alphas[i]!, cap: 'round' });
    }
  }

  update(world: World, timeSec: number, quality: RenderQuality['current']): void {
    this.renderDecals(world, quality.trail);
    this.renderTelegraphs(world, timeSec, quality.trail);
    this.renderSlashes(world, quality.trail, timeSec);
    this.renderParticles(world, timeSec, quality.particles);
  }

  private renderDecals(world: World, trail: number): void {
    const b = this.decalMesh;
    b.begin();

    for (let i = 0; i < world.activeDecalCount; i++) {
      const dc = world.decals[i]!;
      if (!dc.active) continue;
      const p = this.proj(dc.x, dc.y, 0);
      if (!this.view.contains(p.sx, p.sy, dc.radius * 2 + 16)) continue;
      const fade = dc.kind === 'rubble' ? 1 : Math.min(1, dc.life / Math.min(2.5, dc.maxLife));
      const rx = dc.radius * ISO_SCALE_X * 1.1;
      const ry = dc.radius * ISO_SCALE_Y * 1.1;

      if (dc.kind === 'rubble') {
        b.pushEllipseDisc(p.sx, p.sy, rx, ry, 0x0f1218, 0.56, 20);
        const chunks = detailCount(trail, 3, 5, 6);
        for (let s = 0; s < chunks; s++) {
          const ang = dc.angle + (s * Math.PI * 2) / chunks;
          const ox = Math.cos(ang) * rx * (0.28 + (s % 2) * 0.34);
          const oy = Math.sin(ang) * ry * (0.28 + (s % 2) * 0.34);
          const sz = 6 + (s % 3) * 4;
          b.pushRect(p.sx + ox, p.sy + oy, sz, sz * 0.7, s % 2 === 0 ? dc.color : 0x262c3a, 0.9);
        }
      } else if (dc.kind === 'scorch') {
        b.pushEllipseDisc(p.sx, p.sy, rx, ry, dc.color, dc.alpha * fade, 20);
        // Radial fracture lines from impact epicenter
        const cracks = detailCount(trail, 3, 4, 6);
        for (let s = 0; s < cracks; s++) {
          const ang = dc.angle + (s * Math.PI * 2) / cracks + (s % 2) * 0.18;
          const len = 0.65 + (s % 3) * 0.28;
          b.pushThickLine(
            p.sx, p.sy,
            p.sx + Math.cos(ang) * rx * len, p.sy + Math.sin(ang) * ry * len,
            2.0, 0x05060a, dc.alpha * fade * 0.95,
          );
        }
      } else if (dc.kind === 'snare') {
        b.pushEllipseDisc(p.sx, p.sy, rx, ry, dc.color, dc.alpha * fade * 0.24, 24);
        b.pushEllipseRing(p.sx, p.sy, rx, ry, 2.2, dc.color, dc.alpha * fade * 0.8, 24);
      } else {
        // Multi-droplet ink splatter decal
        b.pushEllipseDisc(p.sx, p.sy, rx * 0.78, ry * 0.78, dc.color, dc.alpha * fade, 20);
        const drops = detailCount(trail, 2, 3, 4);
        for (let s = 0; s < drops; s++) {
          const ang = dc.angle + (s * Math.PI * 2) / drops + (s & 1) * 0.45;
          const dist = 0.68 + (s % 3) * 0.25;
          const ox = Math.cos(ang) * rx * dist;
          const oy = Math.sin(ang) * ry * dist;
          const dr = Math.max(3, dc.radius * (0.16 + (s % 2) * 0.08));
          b.pushEllipseDisc(
            p.sx + ox, p.sy + oy, dr * ISO_SCALE_X * 1.1, dr * ISO_SCALE_Y * 1.1,
            dc.color, dc.alpha * fade * 0.85, 12,
          );
        }
      }
    }
    b.finish();
  }

  private renderTelegraphs(world: World, timeSec: number, trail: number): void {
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
      // Conservative cull: spawn ring grows 1.18x, the hazard lightning bolt
      // reaches ~170px above its ground point; every other glyph stays inside rx/ry.
      const ext = Math.max(rx, ry) * (tg.kind === 'enemy_spawn' ? 1.18 : 1) +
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
          // Ground impact flash disc + shock ring
          g.ellipse(p.sx, p.sy, rx * (0.45 + progress * 0.55), ry * (0.45 + progress * 0.55))
            .fill({ color: tg.color, alpha: fade * 0.38 });
          g.ellipse(p.sx, p.sy, rx * (0.3 + progress * 0.35), ry * (0.3 + progress * 0.35))
            .fill({ color: 0xffffff, alpha: fade * fade * 0.72 });
          g.ellipse(p.sx, p.sy, rx * (0.6 + progress * 0.45), ry * (0.6 + progress * 0.45))
            .stroke({ width: 4 * fade + 1, color: tg.color, alpha: fade * 0.8 });
          // Sky bolt with wide electric halo, saturated mid, and bright core
          const topX = p.sx + bend * 1.8;
          const topY = p.sy - 210;
          g.moveTo(topX, topY)
            .lineTo(p.sx - 18, p.sy - 148).lineTo(p.sx + 22, p.sy - 102)
            .lineTo(p.sx - 14, p.sy - 56).lineTo(p.sx + 10, p.sy - 26).lineTo(p.sx, p.sy)
            .stroke({ width: 22 * fade + 3, color: tg.color, alpha: fade * 0.3, cap: 'round', join: 'round' });
          g.moveTo(topX, topY)
            .lineTo(p.sx - 18, p.sy - 148).lineTo(p.sx + 22, p.sy - 102)
            .lineTo(p.sx - 14, p.sy - 56).lineTo(p.sx + 10, p.sy - 26).lineTo(p.sx, p.sy)
            .stroke({ width: 10 * fade + 1.5, color: tg.color, alpha: fade * 0.9, cap: 'round', join: 'round' });
          g.moveTo(topX, topY)
            .lineTo(p.sx - 18, p.sy - 148).lineTo(p.sx + 22, p.sy - 102)
            .lineTo(p.sx - 14, p.sy - 56).lineTo(p.sx + 10, p.sy - 26).lineTo(p.sx, p.sy)
            .stroke({ width: 3.6 * fade + 1, color: 0xffffff, alpha: fade, cap: 'round', join: 'round' });
          // Secondary side fork
          g.moveTo(p.sx + 22, p.sy - 102)
            .lineTo(p.sx + 44, p.sy - 68).lineTo(p.sx + 32, p.sy - 34)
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
          const a0 = rot + k * (Math.PI * 2 / arcs);
          const a1 = a0 + 0.95;
          let first = true;
          for (let s = 0; s <= arcSegs; s++) {
            const ang = a0 + (a1 - a0) * s / arcSegs;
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
          const ang = -rot * 1.4 + k * (Math.PI * 2 / shards);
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
        const spokes = detailCount(trail, 3, 4, 6);
        for (let k = 0; k < spokes; k++) {
          const ang = rot + k * (Math.PI * 2 / spokes);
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
      // Every lance rail/rim/side-arrow lies within max(620, beamRange) world
      // units of the player, so one player-centred disc test culls safely.
      const lancePad = Math.max(620, p.abilities[0].params.horizonSweep ? p.abilities[0].params.beamRange : 0) * 1.202 + 48;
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
            worldToScreenInto(
              p.x + Math.cos(sideAng) * 540,
              p.y + Math.sin(sideAng) * 540,
              22,
              sideEnd,
            );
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
        g.moveTo(rim.sx, rim.sy).lineTo(rim2.sx, rim2.sy)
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
          g.moveTo(cxp - 4, cyp - 2).lineTo(cxp, cyp + 2).lineTo(cxp + 4, cyp - 2)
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
      worldToScreenInto(p.curtainX - perpX * hw - p.curtainDirX * depth, p.curtainY - perpY * hw - p.curtainDirY * depth, 2, c0);
      worldToScreenInto(p.curtainX + perpX * hw - p.curtainDirX * depth, p.curtainY + perpY * hw - p.curtainDirY * depth, 2, c1);
      worldToScreenInto(p.curtainX + perpX * hw + p.curtainDirX * depth, p.curtainY + perpY * hw + p.curtainDirY * depth, 2, c2);
      worldToScreenInto(p.curtainX - perpX * hw + p.curtainDirX * depth, p.curtainY - perpY * hw + p.curtainDirY * depth, 2, c3);
      const curtainC = this.proj(p.curtainX, p.curtainY, 2);
      if (this.view.contains(curtainC.sx, curtainC.sy, (hw + depth) * 1.202 + 24)) {
      g.moveTo(c0.sx, c0.sy).lineTo(c1.sx, c1.sy).lineTo(c2.sx, c2.sy).lineTo(c3.sx, c3.sy)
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
      g.moveTo(from.sx, from.sy).lineTo(to.sx, to.sy)
        .stroke({ width: 9, color: 0xf59e0b, alpha: 0.2 * pulse, cap: 'round' })
        .moveTo(from.sx, from.sy).lineTo(to.sx, to.sy)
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
        worldToScreenInto(
          p.x + p.dashDirX * remaining,
          p.y + p.dashDirY * remaining,
          2,
          lp,
        );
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
        worldToScreenInto(
          p.x - p.dashDirX * 26,
          p.y - p.dashDirY * 26,
          2,
          bp,
        );
        g.ellipse(bp.sx, bp.sy, 22, 11).stroke({ width: 1.6, color: 0x2dd4bf, alpha: 0.42 });
      }
      }
    }
  }

  private renderSlashes(world: World, trailLimit: number, timeSec: number): void {
    const g = this.slashG;
    const b = this.slashMesh;
    const ringSeg = detailCount(trailLimit, 20, 24, 28);
    const discSeg = detailCount(trailLimit, 12, 20, 24);
    b.begin();
    g.clear();
    if (world.weaponBehavior) {
      drawForge(g, world, this.view);
      drawPrismWorld(g, world, this.view, timeSec);
    }
    if (world.activeMutations.length) this.weaponArts.drawGraphics(g, world, this.view, trailLimit);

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
      // Beam + tip crescent both stay inside beamSweepRange of the player.
      if (this.view.contains(start.sx, start.sy, pl.beamSweepRange * 1.202 + 40)) {
        this.pushLine(g, b, start.sx, start.sy, end.sx, end.sy, 30, 0x10b981, 0.28 * fade);
        this.pushLine(g, b, start.sx, start.sy, end.sx, end.sy, 12, 0x6ee7b7, 0.72 * fade);
        this.pushLine(g, b, start.sx, start.sy, end.sx, end.sy, 4.5, 0xfef9c3, 0.98 * fade);
        this.pushCrescent(g, b, pl.x, pl.y, 26, curA - 0.16, 0.38, pl.beamSweepRange * 0.96, 28, 0x34d399, 0.32 * fade);
      }
    }

    const resonance = world.synergyMask !== 0 ? firstActiveSynergy(world.synergyMask) : undefined;
    const resColA = resonance ? SYNERGY_COLOR_A[resonance.id]! : 0;
    const resColB = resonance ? SYNERGY_COLOR_B[resonance.id]! : 0;

    for (let i = 0; i < world.activeProjectileCount; i++) {
      const proj = world.projectiles[i]!;
      if (!proj.active) continue;

      const lifeRatio = Math.max(0, proj.life / Math.max(0.01, proj.maxLife));
      const alpha = proj.alpha * Math.min(1, lifeRatio * 1.75);
      const sScale = Math.min(2.1, proj.scale);

      // Conservative cull: union of the head disc (per-kind extent incl.
      // overlays), the trail AABB (+stroke half width), and — for boomerang
      // return guides — the player anchor the guide/curve connects to.
      const head = this.scr0;
      worldToScreenInto(proj.x, proj.y, proj.z, head);
      let extent: number;
      if (proj.isSquall) {
        extent = proj.radius * 1.5 + 120;
      } else if (proj.kind === 'arrow') {
        if (proj.isOverkillBolt) extent = 42 * 1.202 + 20;
        else if (proj.homing) extent = 48;
        else if (proj.isChargedShot) extent = 68 * 1.202 + 32;
        else {
          const longshot =
            world.passiveParams.longshotRange > 0 &&
            !proj.isSplitChild &&
            (proj.x - proj.startX) ** 2 + (proj.y - proj.startY) ** 2 >=
              world.passiveParams.longshotRange * world.passiveParams.longshotRange;
          extent = (longshot ? 34 : 24) * sScale * 1.202 + 18;
          if (proj.ricochetLeft > 0 && !proj.isSplitChild) {
            extent = Math.max(extent, 22 * sScale * 1.202 + 24);
          }
        }
      } else {
        extent = (proj.radius * 0.82 + 4 * sScale) * 1.202 + 24;
      }
      let minX = head.sx - extent;
      let maxX = head.sx + extent;
      let minY = head.sy - extent;
      let maxY = head.sy + extent;
      const tc = proj.trailCount;
      if (tc >= 2) {
        let tMinX = Infinity;
        let tMaxX = -Infinity;
        let tMinY = Infinity;
        let tMaxY = -Infinity;
        for (let k = 0; k < tc; k++) {
          const ti = (proj.trailStart + k) % PROJ_TRAIL_LENGTH;
          const tx = proj.trailX[ti]!;
          const ty = proj.trailY[ti]!;
          const sx = (tx - ty) * ISO_SCALE_X;
          const sy = (tx + ty) * ISO_SCALE_Y - proj.z;
          this.trailPts[k * 2] = sx;
          this.trailPts[k * 2 + 1] = sy;
          if (sx < tMinX) tMinX = sx;
          if (sx > tMaxX) tMaxX = sx;
          if (sy < tMinY) tMinY = sy;
          if (sy > tMaxY) tMaxY = sy;
        }
        const trailPad = 8 * sScale + 6;
        if (tMinX - trailPad < minX) minX = tMinX - trailPad;
        if (tMaxX + trailPad > maxX) maxX = tMaxX + trailPad;
        if (tMinY - trailPad < minY) minY = tMinY - trailPad;
        if (tMaxY + trailPad > maxY) maxY = tMaxY + trailPad;
      }
      if (proj.boomerangMode && proj.boomerangState > 0) {
        const pp = this.playerScr;
        worldToScreenInto(world.player.x, world.player.y, 24, pp);
        let anchorPad = 20;
        if (proj.boomerangState === 2) {
          anchorPad += Math.hypot(head.sx - pp.sx, head.sy - pp.sy) * 0.18 + 20;
        }
        if (pp.sx - anchorPad < minX) minX = pp.sx - anchorPad;
        if (pp.sx + anchorPad > maxX) maxX = pp.sx + anchorPad;
        if (pp.sy - anchorPad < minY) minY = pp.sy - anchorPad;
        if (pp.sy + anchorPad > maxY) maxY = pp.sy + anchorPad;
      }
      if (!rectVisible(this.view, minX, minY, maxX, maxY)) continue;

      // Resonance-tinted outer ribbon: active visual combos leave a dual-color rim on every attack.
      if (resColA !== 0 && !proj.isSquall && tc >= 2) {
        const resCount = Math.min(6, tc);
        for (let j = 0; j < resCount; j++) {
          const frac = (j + 1) / resCount;
          this.ribbonWidths[j] = 4.4 * sScale * frac * 0.5;
          this.ribbonAlphas[j] = alpha * frac * 0.24;
        }
        this.pushTrailStrip(g, b, this.trailPts, (tc - resCount) * 2, resCount, this.ribbonWidths, this.ribbonAlphas, resColA);
      }
      // Small counter-orbiting resonance spark on the projectile body.
      if (resColB !== 0 && !proj.isSquall) {
        const rp = this.scr2;
        worldToScreenInto(proj.x, proj.y, proj.z + 10, rp);
        const orbitA = timeSec * 5.2 + i * 1.3;
        this.pushCircle(
          g, b, rp.sx + Math.cos(orbitA) * 11, rp.sy + Math.sin(orbitA) * 5.5,
          1.5, i % 2 === 0 ? resColA : resColB, alpha * 0.78, 12,
        );
      }

      // Glowing ribbon smear trail connecting previous projectile positions
      if (tc >= 2) {
        const count = Math.min(trailLimit, tc);
        for (let j = 0; j < count; j++) {
          const frac = (j + 1) / count;
          this.ribbonWidths[j] = 12 * sScale * frac * 0.58 * 0.5;
          this.ribbonAlphas[j] = alpha * frac * 0.34;
        }
        this.pushTrailStrip(g, b, this.trailPts, (tc - count) * 2, count, this.ribbonWidths, this.ribbonAlphas, proj.color);
      }

      // Rolling Squall: multi-tiered swirling traveling tornado funnel
      if (proj.isSquall) {
        for (let tier = 0; tier < 5; tier++) {
          const zOff = 8 + tier * 20;
          const r = proj.radius * (0.42 + tier * 0.16);
          const wobble = Math.sin(proj.angle * 1.4 + tier * 1.2) * 8;
          const sp = this.scr0;
          worldToScreenInto(proj.x + wobble, proj.y, zOff, sp);
          this.pushEllipseStroke(
            g, b, sp.sx, sp.sy, r * ISO_SCALE_X, r * ISO_SCALE_Y,
            3.4 - tier * 0.3, tier % 2 === 0 ? proj.color : 0xfef2f2,
            alpha * (0.72 - tier * 0.08), ringSeg,
          );
        }
        continue;
      }

      // Skewer Volley: the impaled victim rides the arrow with rose needles through it.
      if (proj.body) {
        const bp = this.scr2;
        const bt = this.scr3;
        worldToScreenInto(proj.x, proj.y, proj.z + 14, bp);
        worldToScreenInto(proj.x, proj.y, proj.z + 30, bt);
        this.pushEllipseStroke(g, b, bp.sx, bp.sy, 20, 10, 1.7, 0xfb7185, alpha * 0.62, ringSeg);
        this.pushLine(g, b, bt.sx - 24, bt.sy + 4, bp.sx + 24, bp.sy - 2, 4.4, 0xfb7185, alpha * 0.88);
        this.pushLine(g, b, bt.sx - 18, bt.sy + 13, bp.sx + 18, bp.sy + 6, 2.8, 0xfda4af, alpha * 0.8);
        this.pushCircle(g, b, bp.sx + 24, bp.sy - 2, 3, 0xffe4e6, alpha * 0.95, 12);
      }

      // Boomerang Arc: snap-back reticle, curved return guide and travelling gold bead.
      if (proj.boomerangMode) {
        const bp = this.scr2;
        const pp = this.scr3;
        worldToScreenInto(proj.x, proj.y, proj.z + 6, bp);
        worldToScreenInto(world.player.x, world.player.y, 24, pp);
        const boomerSyn = firstActiveSynergyFor(world.synergyMask, 'boomerang_arc');
        const retCol = boomerSyn ? SYNERGY_COLOR_B[boomerSyn.id]! : 0xfef08a;
        if (proj.boomerangState === 1) {
          const pulse = 0.72 + Math.sin(timeSec * 22) * 0.28;
          this.pushEllipseStroke(
            g, b, bp.sx, bp.sy, Math.max(12, proj.radius * 0.9), Math.max(6, proj.radius * 0.45),
            2.4, 0xfb923c, alpha * 0.8 * pulse, ringSeg,
          );
          this.pushLine(g, b, pp.sx, pp.sy, bp.sx, bp.sy, 1.3, 0xfdba74, alpha * 0.3, false);
          const dx = pp.sx - bp.sx;
          const dy = pp.sy - bp.sy;
          const len = Math.hypot(dx, dy) || 1;
          const ux = dx / len;
          const uy = dy / len;
          const nx = -uy;
          const ny = ux;
          const arrows = detailCount(trailLimit, 2, 3, 4);
          for (let k = 0; k < arrows; k++) {
            const a = timeSec * 3.4 + k * (Math.PI * 2 / arrows);
            const ox = bp.sx + Math.cos(a) * Math.max(12, proj.radius * 0.7);
            const oy = bp.sy + Math.sin(a) * Math.max(6, proj.radius * 0.35);
            this.pushLine(g, b, ox - ux * 5, oy - uy * 5, ox + ux * 2, oy + uy * 2, 2, retCol, alpha * 0.85);
            this.pushLine(g, b, ox + ux * 2, oy + uy * 2, ox + ux * 0.5 + nx * 3, oy + uy * 0.5 + ny * 3, 1.5, retCol, alpha * 0.8);
            this.pushLine(g, b, ox + ux * 2, oy + uy * 2, ox + ux * 0.5 - nx * 3, oy + uy * 0.5 - ny * 3, 1.5, retCol, alpha * 0.8);
          }
        } else if (proj.boomerangState === 2) {
          const mx = (pp.sx + bp.sx) * 0.5 + (bp.sy - pp.sy) * 0.18;
          const my = (pp.sy + bp.sy) * 0.5 - 26;
          const curveSegs = detailCount(trailLimit, 6, 8, 10);
          const curveCount = curveSegs + 1;
          const pts = this.curvePts;
          const widths = this.curveWidths;
          const alphas = this.curveAlphas;
          for (let s = 0; s < curveCount; s++) {
            const u = s / curveSegs;
            const omt = 1 - u;
            pts[s * 2] = omt * omt * pp.sx + 2 * omt * u * mx + u * u * bp.sx;
            pts[s * 2 + 1] = omt * omt * pp.sy + 2 * omt * u * my + u * u * bp.sy;
            widths[s] = 3.5;
            alphas[s] = alpha * 0.18;
          }
          if (!b.pushStrip(pts, 0, curveCount, widths, alphas, 0xfb923c)) {
            g.moveTo(pp.sx, pp.sy).quadraticCurveTo(mx, my, bp.sx, bp.sy)
              .stroke({ width: 7, color: 0xfb923c, alpha: alpha * 0.18, cap: 'round' });
          }
          for (let s = 0; s < curveCount; s++) {
            widths[s] = 1.0;
            alphas[s] = alpha * 0.55;
          }
          if (!b.pushStrip(pts, 0, curveCount, widths, alphas, 0xfb923c)) {
            g.moveTo(pp.sx, pp.sy).quadraticCurveTo(mx, my, bp.sx, bp.sy)
              .stroke({ width: 2.0, color: 0xfb923c, alpha: alpha * 0.55, cap: 'round' });
          }
          const beads = detailCount(trailLimit, 1, 2, 2);
          for (let k = 0; k < beads; k++) {
            const t = (timeSec * 1.9 + k * 0.5) % 1;
            const omt = 1 - t;
            const bx = omt * omt * pp.sx + 2 * omt * t * mx + t * t * bp.sx;
            const by = omt * omt * pp.sy + 2 * omt * t * my + t * t * bp.sy;
            this.pushCircle(g, b, bx, by, k === 0 ? 2.6 : 1.8, k === 0 ? retCol : 0xffffff, alpha * 0.9, 12);
          }
          const pulse = 0.7 + Math.sin(timeSec * 26) * 0.3;
          this.pushEllipseStroke(
            g, b, bp.sx, bp.sy, Math.max(10, proj.radius * 0.55), Math.max(5, proj.radius * 0.28),
            2.2, 0xfb923c, alpha * 0.75 * pulse, ringSeg,
          );
        }
      }

      if (proj.kind === 'arrow') {
        if (proj.isShuriken) {
          // Gale Shuriken / Typhoon Chakram: spinning 4-blade ninja star with sweeping wind arc
          const sp = this.proj(proj.x, proj.y, proj.z);
          const spin = proj.shurikenSpin ?? timeSec * 22;
          const r = (proj.shurikenChakram ? 28 : 13) * Math.min(1.6, proj.scale);
          this.pushEllipseStroke(g, b, sp.sx, sp.sy, r * 0.95, r * 0.5, proj.shurikenChakram ? 3.2 : 1.6, proj.color, alpha * 0.45, ringSeg);
          for (let k = 0; k < 4; k++) {
            const a = spin + k * Math.PI * 0.5;
            const ca = Math.cos(a);
            const sa = Math.sin(a) * 0.72;
            const pa = -Math.sin(a) * 0.72;
            const pb = Math.cos(a);
            this.pushFilledQuad(
              g, b,
              sp.sx, sp.sy,
              sp.sx + ca * r * 0.34 + pa * r * 0.24, sp.sy + sa * r * 0.34 + pb * r * 0.18,
              sp.sx + ca * r * 1.15, sp.sy + sa * r * 1.15,
              sp.sx + ca * r * 0.34 - pa * r * 0.24, sp.sy + sa * r * 0.34 - pb * r * 0.18,
              proj.color, alpha * 0.96,
            );
          }
          this.pushCircle(g, b, sp.sx, sp.sy, r * 0.24, proj.coreColor, alpha, 12);
          continue;
        }
        const prismFacet = proj.prismFacet ?? -1;
        if (prismFacet >= 0) {
          const tip = this.scr0;
          const tail = this.scr1;
          const boosted = !!proj.prismBoosted;
          if (prismFacet === 2) {
            // Lance: razor-thin long hard-light needle rail
            worldToScreenInto(proj.x + Math.cos(proj.angle) * 24, proj.y + Math.sin(proj.angle) * 24, proj.z, tip);
            worldToScreenInto(proj.x - Math.cos(proj.angle) * 44, proj.y - Math.sin(proj.angle) * 44, proj.z, tail);
            this.pushLine(g, b, tail.sx, tail.sy, tip.sx, tip.sy, boosted ? 12 : 8.5, proj.color, alpha * 0.42);
            this.pushLine(g, b, tail.sx, tail.sy, tip.sx, tip.sy, 3.8, boosted ? 0x67e8f9 : 0xc7d2fe, alpha * 0.88);
            this.pushLine(g, b, tail.sx, tail.sy, tip.sx, tip.sy, 1.8, 0xffffff, alpha);
          } else if (prismFacet === 1) {
            // Detonator: thick faceted magenta crystal hex-bolt
            const sp = this.proj(proj.x, proj.y, proj.z);
            const r = (boosted ? 12 : 9.2) * Math.min(1.6, proj.scale);
            const ang = proj.angle;
            const cs = Math.cos(ang);
            const sn = Math.sin(ang) * 0.65;
            this.pushFilledQuad(
              g, b,
              sp.sx + cs * r * 1.3, sp.sy + sn * r * 1.3,
              sp.sx - sn * r * 0.9, sp.sy + cs * r * 0.65,
              sp.sx - cs * r * 1.15, sp.sy - sn * r * 1.15,
              sp.sx + sn * r * 0.9, sp.sy - cs * r * 0.65,
              proj.color, alpha * 0.92,
            );
            this.pushCircle(g, b, sp.sx, sp.sy, r * 1.55, boosted ? 0x22d3ee : proj.color, alpha * 0.22, discSeg);
            this.pushCircle(g, b, sp.sx, sp.sy, r * 0.42, proj.coreColor, alpha, 12);
          } else {
            // Primer: crisp iridescent cyan diamond shard
            const sp = this.proj(proj.x, proj.y, proj.z);
            const r = (boosted ? 8.8 : 6.8) * Math.min(1.4, proj.scale);
            const cs = Math.cos(proj.angle);
            const sn = Math.sin(proj.angle) * 0.6;
            this.pushFilledQuad(
              g, b,
              sp.sx + cs * r * 1.5, sp.sy + sn * r * 1.5,
              sp.sx - sn * r * 0.72, sp.sy + cs * r * 0.52,
              sp.sx - cs * r * 1.3, sp.sy - sn * r * 1.3,
              sp.sx + sn * r * 0.72, sp.sy - cs * r * 0.52,
              proj.color, alpha * 0.96,
            );
            this.pushCircle(g, b, sp.sx, sp.sy, r * 0.36, proj.coreColor, alpha, 12);
          }
          continue;
        }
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
          this.pushLine(g, b, tail.sx, tail.sy, tip.sx, tip.sy, 14, 0xef4444, alpha * 0.42);
          this.pushLine(g, b, tail.sx, tail.sy, tip.sx, tip.sy, 6, 0xfca5a5, alpha * 0.85);
          this.pushLine(g, b, tail.sx, tail.sy, tip.sx, tip.sy, 2.8, 0xffffff, alpha * 0.99);
          this.pushCircle(g, b, tip.sx, tip.sy, 5.5, 0xfecaca, alpha * 0.95, 12);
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
          this.pushLine(g, b, sp.sx + tx, sp.sy + ty, sp.sx, sp.sy, size * 0.9, 0x34d399, alpha * 0.32);
          this.pushCircle(g, b, sp.sx, sp.sy, size * 2.1, proj.color, alpha * 0.18, discSeg);
          this.pushFilledQuad(
            g, b,
            sp.sx + cs * size * 1.45, sp.sy + sn * size * 1.45,
            sp.sx - sn * size * 0.95, sp.sy + cs * size * 0.62,
            sp.sx - cs * size * 1.45, sp.sy - sn * size * 1.45,
            sp.sx + sn * size * 0.95, sp.sy - cs * size * 0.62,
            proj.color, alpha * 0.92,
          );
          this.pushCircle(g, b, sp.sx, sp.sy, size * 0.42, 0xffffff, alpha * 0.98, 12);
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
          this.pushLine(g, b, tail.sx, tail.sy, tip.sx, tip.sy, 26, proj.color, alpha * 0.28);
          this.pushLine(g, b, tail.sx, tail.sy, tip.sx, tip.sy, 12, 0x6ee7b7, alpha * 0.65);
          this.pushLine(g, b, tail.sx, tail.sy, tip.sx, tip.sy, 4.5, 0xffffff, alpha * 0.99);
          this.pushFilledQuad(
            g, b,
            tip.sx + (dx / len) * 14, tip.sy + (dy / len) * 14,
            tip.sx + px, tip.sy + py,
            tip.sx - (dx / len) * 8, tip.sy - (dy / len) * 8,
            tip.sx - px, tip.sy - py,
            0xfef9c3, alpha * 0.95,
          );
          continue;
        }
        // Sleek glowing spirit arrow with tapered tip & longshot golden-emerald flare
        const isLongshot =
          world.passiveParams.longshotRange > 0 &&
          !proj.isSplitChild &&
          (proj.x - proj.startX) ** 2 + (proj.y - proj.startY) ** 2 >=
            world.passiveParams.longshotRange * world.passiveParams.longshotRange;
        // Ricochet Fletching: cyan fletching wings + bounce pips orbiting the tail.
        if (proj.ricochetLeft > 0 && !proj.isSplitChild) {
          const rc = this.scr2;
          worldToScreenInto(
            proj.x - Math.cos(proj.angle) * 22 * sScale,
            proj.y - Math.sin(proj.angle) * 22 * sScale,
            proj.z,
            rc,
          );
          const sdx = (Math.cos(proj.angle) - Math.sin(proj.angle)) * ISO_SCALE_X;
          const sdy = (Math.cos(proj.angle) + Math.sin(proj.angle)) * ISO_SCALE_Y;
          const sl = Math.hypot(sdx, sdy) || 1;
          const fux = sdx / sl;
          const fuy = sdy / sl;
          const fnx = -fuy;
          const fny = fux;
          const fletchSyn = firstActiveSynergyFor(world.synergyMask, 'ricochet_fletching');
          const featherCol = fletchSyn ? SYNERGY_COLOR_A[fletchSyn.id]! : 0x7dd3fc;
          const featherGlow = fletchSyn ? SYNERGY_COLOR_B[fletchSyn.id]! : 0xe0f2fe;
          const wing = 5.5;
          this.pushWing(
            g, b,
            rc.sx - fux * 4 + fnx * wing, rc.sy - fuy * 4 + fny * wing,
            rc.sx + fux * 3, rc.sy + fuy * 3,
            rc.sx - fux * 4 - fnx * wing, rc.sy - fuy * 4 - fny * wing,
            2.0, featherCol, alpha * 0.88,
          );
          this.pushWing(
            g, b,
            rc.sx - fux * 9 + fnx * wing * 0.7, rc.sy - fuy * 9 + fny * wing * 0.7,
            rc.sx - fux * 3, rc.sy - fuy * 3,
            rc.sx - fux * 9 - fnx * wing * 0.7, rc.sy - fuy * 9 - fny * wing * 0.7,
            1.5, featherGlow, alpha * 0.72,
          );
          const pips = Math.min(4, proj.ricochetLeft);
          for (let k = 0; k < pips; k++) {
            const a = timeSec * 5 + (k * Math.PI * 2) / pips;
            this.pushCircle(
              g, b, rc.sx + Math.cos(a) * 9, rc.sy + Math.sin(a) * 4.5 - 2, 1.5,
              k % 2 === 0 ? featherCol : featherGlow, alpha * 0.88, 12,
            );
          }
        }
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
        this.pushLine(
          g, b, tail.sx, tail.sy, tip.sx, tip.sy,
          (isLongshot ? 9 : 5.5) * Math.min(1.5, proj.scale),
          isLongshot ? 0xfef08a : proj.color, alpha * (isLongshot ? 0.58 : 0.5),
        );
        this.pushLine(
          g, b, tail.sx, tail.sy, tip.sx, tip.sy,
          (isLongshot ? 3.2 : 2.2) * Math.min(1.4, proj.scale),
          isLongshot ? 0xffffff : proj.coreColor, alpha * 0.98,
        );
        this.pushCircle(
          g, b, tip.sx, tip.sy, (isLongshot ? 4.8 : 3.2) * Math.min(1.4, proj.scale),
          isLongshot ? 0xfef08a : proj.coreColor, alpha * 0.96, 12,
        );
        continue;
      }

      const outerR = proj.radius * 0.82;
      // Layered crescents (additive: push order is irrelevant, so the razor
      // core goes first and only the soft aura drops if the batch saturates).
      // 1) Razor-sharp white-hot leading edge crescent
      this.pushCrescent(g, b, proj.x, proj.y, proj.z, proj.angle, proj.arcWidth * 0.9, outerR + 1.5, 6.2 * Math.min(1.6, proj.scale), proj.coreColor, alpha * 0.98);
      // 2) Crisp saturated primary crescent wave
      this.pushCrescent(g, b, proj.x, proj.y, proj.z, proj.angle, proj.arcWidth, outerR, 15 * sScale, proj.color, alpha * 0.78);
      // 3) Wide soft outer aura crescent
      this.pushCrescent(g, b, proj.x, proj.y, proj.z, proj.angle, proj.arcWidth * 1.04, outerR + 4 * sScale, 24 * sScale, proj.color, alpha * 0.38);

      // Vacuum Cut inner vortex accent arc
      if (proj.vacuumMode) {
        this.pushCrescent(g, b, proj.x, proj.y, proj.z, proj.angle + Math.PI * 0.04, proj.arcWidth * 0.65, outerR * 0.62, 6 * sScale, 0xc084fc, alpha * 0.45);
      }
    }
    // Hostile bolts carry a streak opposite their travel direction.
    for (let i = 0; i < world.activeEnemyProjectileCount; i++) {
      const ep = world.enemyProjectiles[i]!;
      if (!ep.active) continue;
      const sp = this.proj(ep.x, ep.y, ep.z);
      const sx = sp.sx;
      const sy = sp.sy;
      const stalled = ep.stallTimer > 0;
      const tailX = (ep.vx - ep.vy) * ISO_SCALE_X * 0.07;
      const tailY = (ep.vx + ep.vy) * ISO_SCALE_Y * 0.07;
      const tailLen = Math.hypot(tailX, tailY);
      // Streak reaches tailLen behind the head; containment rings reach 2.9r.
      const boltPad = Math.max(ep.radius * 2.9, stalled ? 0 : tailLen) + 6;
      if (!this.view.contains(sx, sy, boltPad)) continue;
      if (!stalled && tailLen > 0.5) {
        this.enemyGlow.draw(
          this.textures.streak, sx - tailX * 0.5, sy - tailY * 0.5,
          tailLen, ep.radius * 0.85, ep.color, 0.45, Math.atan2(tailY, tailX),
        );
      }
      this.enemyGlow.draw(this.textures.disc, sx, sy, ep.radius * 2.9, ep.radius * 2.9, ep.color, 0.36);
      this.enemyGlow.draw(this.textures.disc, sx, sy, ep.radius * 1.8, ep.radius * 1.8, ep.color, 0.92);
      this.enemyGlow.draw(this.textures.disc, sx, sy, ep.radius * 0.9, ep.radius * 0.9, 0xffffff, 0.98);
      // Shutter Freeze & Rift-stalled bolts sit frozen inside distinct containment rings.
      if (stalled && ep.frozenByShutter) {
        const cr = ep.radius * 2.5;
        if (b.canFit(20, 30)) {
          b.pushQuad(
            sp.sx, sp.sy - cr, sp.sx + cr, sp.sy, sp.sx, sp.sy + cr, sp.sx - cr, sp.sy,
            0x38bdf8, 0.16,
          );
          b.pushThickLine(sp.sx, sp.sy - cr, sp.sx + cr, sp.sy, 2.4, 0x7dd3fc, 0.96);
          b.pushThickLine(sp.sx + cr, sp.sy, sp.sx, sp.sy + cr, 2.4, 0x7dd3fc, 0.96);
          b.pushThickLine(sp.sx, sp.sy + cr, sp.sx - cr, sp.sy, 2.4, 0x7dd3fc, 0.96);
          b.pushThickLine(sp.sx - cr, sp.sy, sp.sx, sp.sy - cr, 2.4, 0x7dd3fc, 0.96);
        } else {
          g.moveTo(sp.sx, sp.sy - cr)
            .lineTo(sp.sx + cr, sp.sy).lineTo(sp.sx, sp.sy + cr).lineTo(sp.sx - cr, sp.sy)
            .closePath()
            .fill({ color: 0x38bdf8, alpha: 0.16 })
            .stroke({ width: 2.4, color: 0x7dd3fc, alpha: 0.96 });
        }
        this.pushCircleStroke(g, b, sp.sx, sp.sy, ep.radius * 1.9, 1.4, 0xe0f2fe, 0.85, ringSeg);
      } else if (stalled) {
        this.pushCircleStroke(g, b, sp.sx, sp.sy, ep.radius * 2.3, 2.5, 0xc084fc, 0.95, ringSeg);
        this.pushCircleStroke(g, b, sp.sx, sp.sy, ep.radius * 2.9, 1.4, 0xa855f7, 0.5, ringSeg);
      } else if (ep.slowTimer > 0) {
        // Brass Hourglass time-dilated bolts shimmer inside a golden clock ring.
        this.pushCircleStroke(g, b, sp.sx, sp.sy, ep.radius * 1.9, 2.0, 0xfbbf24, 0.85, ringSeg);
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
          const beamW = sa.isFinal ? 22 : 6;
          if (segmentVisible(this.view, ground.sx, ground.sy, sky.sx, sky.sy, beamW * 0.5 + 2)) {
            this.pushLine(g, b, ground.sx, ground.sy, sky.sx, sky.sy, beamW, sa.color, beamAlpha);
          }
        }
        continue;
      }
      const head = this.scr0;
      const tailLen = sa.isFinal ? 165 : 88;
      const tail = this.scr1;
      worldToScreenInto(sa.x, sa.y, sa.z, head);
      worldToScreenInto(sa.x, sa.y, sa.z + tailLen, tail);
      const wings = sa.isFinal ? 15 : 7;
      // Vertical shaft segment test keeps arrows crossing the view edge.
      if (segmentVisible(this.view, tail.sx, tail.sy, head.sx, head.sy, wings + (sa.isFinal ? 20 : 16))) {
      this.pushLine(g, b, tail.sx, tail.sy, head.sx, head.sy, sa.isFinal ? 16 : 7, sa.color, 0.42);
      this.pushLine(g, b, tail.sx, tail.sy, head.sx, head.sy, sa.isFinal ? 5.5 : 2.5, 0xffffff, 0.98);
      // Arrowhead diamond + feathered fletching wings
      if (!b.pushQuad(
        head.sx, head.sy + wings * 0.9,
        head.sx + wings * 0.72, head.sy - wings * 0.6,
        head.sx, head.sy - wings * 0.15,
        head.sx - wings * 0.72, head.sy - wings * 0.6,
        0xffffff, 0.95,
      )) {
        g.moveTo(head.sx, head.sy + wings * 0.9)
          .lineTo(head.sx + wings * 0.72, head.sy - wings * 0.6)
          .lineTo(head.sx, head.sy - wings * 0.15)
          .lineTo(head.sx - wings * 0.72, head.sy - wings * 0.6)
          .closePath()
          .fill({ color: 0xffffff, alpha: 0.95 });
      }
      this.pushWing(
        g, b, tail.sx - wings, tail.sy - 6, tail.sx, tail.sy + 4, tail.sx + wings, tail.sy - 6,
        sa.isFinal ? 3.2 : 1.8, sa.color, 0.85,
      );
      // Frostfall Ring: icy crystal glints trail chilled sky arrows.
      if (sa.slowDuration > 0) {
        const fl = 0.65 + Math.sin(timeSec * 22 + sa.x * 0.1) * 0.35;
        const ph = (timeSec * 3 + sa.x * 0.05) % 1;
        const glints = detailCount(trailLimit, 1, 2, 2);
        for (let k = 0; k < glints; k++) {
          const fx = tail.sx + (k === 0 ? -1 : 1) * (wings + 8) + Math.sin(timeSec * 6 + k * 2) * 4;
          const fy = tail.sy + 8 + ph * 26;
          const r = k === 0 ? 3.6 : 2.8;
          const glintAlpha = 0.62 * fl;
          if (!b.canFit(16, 24)) {
            g.moveTo(fx - r, fy).lineTo(fx + r, fy)
              .moveTo(fx, fy - r).lineTo(fx, fy + r)
              .moveTo(fx - r * 0.6, fy - r * 0.6).lineTo(fx + r * 0.6, fy + r * 0.6)
              .moveTo(fx + r * 0.6, fy - r * 0.6).lineTo(fx - r * 0.6, fy + r * 0.6)
              .stroke({ width: 1.1, color: 0xbae6fd, alpha: glintAlpha, cap: 'round' });
          } else {
            b.pushThickLine(fx - r, fy, fx + r, fy, 1.1, 0xbae6fd, glintAlpha);
            b.pushThickLine(fx, fy - r, fx, fy + r, 1.1, 0xbae6fd, glintAlpha);
            b.pushThickLine(fx - r * 0.6, fy - r * 0.6, fx + r * 0.6, fy + r * 0.6, 1.1, 0xbae6fd, glintAlpha);
            b.pushThickLine(fx + r * 0.6, fy - r * 0.6, fx - r * 0.6, fy + r * 0.6, 1.1, 0xbae6fd, glintAlpha);
          }
        }
      }
      }
    }
    this.enemyGlow.finish();
    // Field batch emits last: every original consumer above pushes into `b`
    // without checking success, so wells/loom fill only what remains and
    // fall back to Graphics whole-primitive on overflow (see drawFields).
    if (world.activeMutations.length) this.weaponArts.drawFields(g, b, world, this.view, trailLimit);
    b.finish();
  }

  private renderParticles(world: World, timeSec: number, remaining: number): void {
    const b = this.particleMesh;
    const g = this.particleG;
    g.clear();
    b.begin();
    const dustGpu = this.dustGpu;
    const sparkGpu = this.sparkGpu;
    dustGpu?.begin();
    sparkGpu?.begin();
    // Branch on the same engine flag physics integrates against, gated by mesh
    // availability. Toggling world.gpuParticles off on a GPU build now takes
    // the CPU path over physics-integrated positions (no double integration);
    // toggling it on without live meshes resyncs the flag off above so physics
    // resumes CPU integration instead of freezing particles at spawn.
    const useGpuParticles = world.gpuParticles && dustGpu !== null && sparkGpu !== null;
    if (world.gpuParticles && !useGpuParticles) world.gpuParticles = false;

    for (let i = 0; i < world.activeParticleCount; i++) {
      const pt = world.particles[i]!;
      if (!pt.active) continue;
      // Decorative kinds are GPU-integrated from their (physics-frozen) spawn
      // state when world.gpuParticles is on and GPU meshes are live — see
      // GpuParticles. The else branch is the legacy CPU path verbatim (physics
      // integrated pt into its current state), reached only when
      // world.gpuParticles is off. Cull-then-budget order matches legacy in
      // both branches. Blend mode is per particle: pt.additive picks the
      // additive mesh/pool draw, otherwise the normal one.
      if (isGpuParticleKind(pt.kind)) {
        const age = Math.max(0, pt.maxLife - pt.life);
        const t = 1 - pt.life / Math.max(0.01, pt.maxLife);
        const size = pt.size + (pt.endSize - pt.size) * t;
        if (useGpuParticles) {
          // Conservative spawn-point cull: speed*age bounds horizontal travel
          // and |vz|*age + |gravity|*age^2/2 bounds vertical, so the pad never
          // culls a particle the legacy current-position cull would draw.
          const sx = (pt.x - pt.y) * ISO_SCALE_X;
          const sy = (pt.x + pt.y) * ISO_SCALE_Y - pt.z;
          const pad = (Math.hypot(pt.vx, pt.vy) * age + Math.abs(pt.vz) * age +
            0.5 * Math.abs(pt.gravity) * age * age) * 1.21 + size * 2 + 64;
          if (!this.view.contains(sx, sy, pad)) continue;
          if (remaining <= 0) continue;
          remaining--;
          (pt.additive ? sparkGpu! : dustGpu!).push(pt, age, pad);
        } else {
          const s = this.proj(pt.x, pt.y, pt.z);
          if (!this.view.contains(s.sx, s.sy, size * 2 + 64)) continue;
          if (remaining <= 0) continue;
          remaining--;
          // Pools are built at construction on CPU builds and lazily after a
          // runtime toggle off on GPU builds (see ensureCpuPools).
          if (!this.dust || !this.sparks) this.ensureCpuPools();
          const dust = this.dust!;
          const sparks = this.sparks!;
          const blendMode = pt.additive ? 'add' as const : 'normal' as const;
          if (pt.kind === 'dust') {
            // Soft expanding smoke/dust puff (normal blend unless spawned additive steam)
            const expand = pt.size + pt.size * 1.1 * Math.pow(t, 0.65);
            dust.draw(this.textures.disc, s.sx, s.sy, expand * 2.15, expand * 1.32, pt.color, pt.alpha * 0.44, 0, blendMode);
          } else if (pt.kind === 'shard') {
            // Spinning angular vector splinter diamond with hot glint
            const r = Math.max(1.8, size * 1.12);
            sparks.draw(this.textures.diamond, s.sx, s.sy, r * 4.2, r * 1.48, pt.color, pt.alpha * 0.96, pt.angle, blendMode);
          } else if (pt.kind === 'ember') {
            const flicker = 0.72 + Math.sin(timeSec * 30 + pt.angle * 5) * 0.28;
            const r = Math.max(1.4, size * 1.42);
            sparks.draw(this.textures.diamond, s.sx, s.sy, r * 1.7, r * 2.25, pt.color, pt.alpha * flicker, 0, blendMode);
          } else {
            // Velocity-stretched glowing spark
            const dx = (pt.vx - pt.vy) * 0.032;
            const dy = (pt.vx + pt.vy) * 0.016 - pt.vz * 0.024;
            const width = Math.max(1.5, size * 1.18);
            sparks.draw(this.textures.streak, s.sx, s.sy, 2.2 * Math.hypot(dx, dy) + width,
              width, pt.color, pt.alpha, Math.atan2(dy, dx), blendMode);
          }
        }
        continue;
      }
      const t = 1 - pt.life / Math.max(0.01, pt.maxLife);
      const size = pt.size + (pt.endSize - pt.size) * t;
      const s = this.proj(pt.x, pt.y, pt.z);

      if (pt.kind !== 'lightning' && !this.view.contains(s.sx, s.sy, size * 2 + 64)) continue;
      // Preserve impact cues and lightning even when decorative sparks saturate the pool.
      if (pt.kind === 'ring') {
        const rx = Math.max(2, size * ISO_SCALE_X);
        const ry = Math.max(1, size * ISO_SCALE_Y);
        const peakR = Math.max(pt.size, pt.endSize);
        const large = peakR >= 70;
        const massive = peakR >= 140;
        const expanding = pt.endSize > pt.size;
        const segs = massive ? 32 : large ? 28 : 20;
        const ringW = Math.max(1.2, (massive ? 7.2 : large ? 5.6 : 3.8) * (1 - t * 0.72));
        // Initial hot blast flash disc on expanding shockwaves
        if (expanding && t < 0.3) {
          const f = 1 - t / 0.3;
          const f2 = f * f;
          const discAlpha = (massive ? 0.42 : large ? 0.34 : 0.24) * f2;
          if (!b.pushEllipseDisc(s.sx, s.sy, rx * 0.92, ry * 0.92, pt.color, discAlpha, large ? 24 : 20)) {
            g.ellipse(s.sx, s.sy, rx * 0.92, ry * 0.92).fill({ color: pt.color, alpha: discAlpha });
          }
          const coreAlpha = (massive ? 0.58 : large ? 0.48 : 0.36) * f2 * f;
          if (!b.pushEllipseDisc(s.sx, s.sy, rx * 0.48, ry * 0.48, 0xffffff, coreAlpha, 12)) {
            g.ellipse(s.sx, s.sy, rx * 0.48, ry * 0.48).fill({ color: 0xffffff, alpha: coreAlpha });
          }
        }
        // Soft wide outer glow halo so shockwaves pop strongly without bloom
        const glowW = ringW * 3.1;
        const glowA = pt.alpha * (large ? 0.28 : 0.22);
        if (!b.pushEllipseRing(s.sx, s.sy, rx, ry, glowW, pt.color, glowA, segs)) {
          g.ellipse(s.sx, s.sy, rx, ry).stroke({ width: glowW, color: pt.color, alpha: glowA });
        }
        // Rings are impact cues: if the batch ever saturates, fall back to
        // the Graphics stroke rather than dropping the shockwave.
        if (!b.pushEllipseRing(s.sx, s.sy, rx, ry, ringW, pt.color, pt.alpha * 0.95, segs)) {
          g.ellipse(s.sx, s.sy, rx, ry).stroke({ width: ringW, color: pt.color, alpha: pt.alpha * 0.95 });
        }
        // White-hot leading snap edge during the first 40% of expansion
        if (t < 0.42) {
          const hot = 1 - t / 0.42;
          const rimW = Math.max(1.0, ringW * 0.48);
          const rimA = pt.alpha * hot * 0.78;
          if (!b.pushEllipseRing(s.sx, s.sy, rx, ry, rimW, 0xffffff, rimA, segs)) {
            g.ellipse(s.sx, s.sy, rx, ry).stroke({ width: rimW, color: 0xffffff, alpha: rimA });
          }
        }
        // Punchy inner ripple on larger AoE shockwaves + 3rd echo ring on massive blasts
        if (large && t < 0.62) {
          const ripF = 1 - t / 0.62;
          const ripW = Math.max(1.0, (massive ? 3.4 : 2.5) * ripF);
          const ripA = pt.alpha * ripF * 0.52;
          if (!b.pushEllipseRing(
            s.sx, s.sy, Math.max(1.5, rx * 0.76), Math.max(1, ry * 0.76),
            ripW, 0xffffff, ripA, 20,
          )) {
            g.ellipse(s.sx, s.sy, Math.max(1.5, rx * 0.76), Math.max(1, ry * 0.76)).stroke({
              width: ripW, color: 0xffffff, alpha: ripA,
            });
          }
        }
        if (massive && t < 0.48) {
          const echoF = 1 - t / 0.48;
          const echoW = Math.max(1.0, 2.2 * echoF);
          const echoA = pt.alpha * echoF * 0.42;
          if (!b.pushEllipseRing(
            s.sx, s.sy, Math.max(1.5, rx * 0.52), Math.max(1, ry * 0.52),
            echoW, pt.color, echoA, 20,
          )) {
            g.ellipse(s.sx, s.sy, Math.max(1.5, rx * 0.52), Math.max(1, ry * 0.52)).stroke({
              width: echoW, color: pt.color, alpha: echoA,
            });
          }
        }
      } else if (pt.kind === 'slashLine') {
        // Razor tapered cross-cut hit flare with additive glow sheath & epicenter flash
        const len = size * (0.72 + t * 0.48);
        const cs = Math.cos(pt.angle);
        const sn = Math.sin(pt.angle) * 0.55;
        const thick = Math.max(1.0, (1 - t) * 4.4);
        const ax = s.sx - cs * len;
        const ay = s.sy - sn * len;
        const bx = s.sx + cs * len;
        const by = s.sy + sn * len;
        const nx = -sn * thick;
        const ny = cs * thick * 0.6;
        // Soft wide glow sheath behind the razor flare
        if (!b.pushThickLine(ax, ay, bx, by, thick * 2.6, pt.color, pt.alpha * 0.28)) {
          g.moveTo(ax, ay).lineTo(bx, by).stroke({ width: thick * 2.6, color: pt.color, alpha: pt.alpha * 0.28, cap: 'round' });
        }
        if (!b.pushQuad(
          ax, ay, s.sx + nx, s.sy + ny, bx, by, s.sx - nx, s.sy - ny,
          pt.color, pt.alpha * 0.92,
        )) {
          g.moveTo(ax, ay)
            .lineTo(s.sx + nx, s.sy + ny)
            .lineTo(bx, by)
            .lineTo(s.sx - nx, s.sy - ny)
            .closePath()
            .fill({ color: pt.color, alpha: pt.alpha * 0.92 });
        }
        if (!b.pushThickLine(
          ax * 0.72 + s.sx * 0.28, ay * 0.72 + s.sy * 0.28,
          bx * 0.72 + s.sx * 0.28, by * 0.72 + s.sy * 0.28,
          Math.max(1.2, thick * 0.52), 0xffffff, pt.alpha,
        )) {
          g.moveTo(ax * 0.72 + s.sx * 0.28, ay * 0.72 + s.sy * 0.28)
            .lineTo(bx * 0.72 + s.sx * 0.28, by * 0.72 + s.sy * 0.28)
            .stroke({ width: Math.max(1.2, thick * 0.52), color: 0xffffff, alpha: pt.alpha, cap: 'round' });
        }
        if (t < 0.36) {
          const pop = (1 - t / 0.36);
          const pr = Math.max(2.5, thick * 2.1 * pop);
          if (!b.pushEllipseDisc(s.sx, s.sy, pr, pr, 0xffffff, pt.alpha * pop * 0.85, 12)) {
            g.circle(s.sx, s.sy, pr).fill({ color: 0xffffff, alpha: pt.alpha * pop * 0.85 });
          }
        }
      } else if (pt.kind === 'lightning') {
        const ex = pt.tx ?? 0;
        const ey = pt.ty ?? 0;
        const ez = pt.tz ?? 0;
        const end = this.endpoint;
        worldToScreenInto(pt.x + ex, pt.y + ey, pt.z + ez, end);
        // Segment cull (jitter slack included) so bolts crossing the view draw.
        if (!segmentVisible(this.view, s.sx, s.sy, end.sx, end.sy, 24)) continue;
        const span = Math.hypot(end.sx - s.sx, end.sy - s.sy);
        const jitterAmp = Math.min(26, Math.max(12, span * 0.14));
        const dx = end.sx - s.sx;
        const dy = end.sy - s.sy;
        this.boltPts[0] = s.sx;
        this.boltPts[1] = s.sy;
        for (let m = 1; m <= 4; m++) {
          const f = m / 5;
          this.boltPts[m * 2] = s.sx + dx * f + (this.nextVisualRandom() - 0.5) * jitterAmp;
          this.boltPts[m * 2 + 1] = s.sy + dy * f + (this.nextVisualRandom() - 0.5) * jitterAmp;
        }
        this.boltPts[10] = end.sx;
        this.boltPts[11] = end.sy;
        const shrink = 1 - t * 0.45;
        // 1) Wide soft electric glow halo
        for (let j = 0; j < 6; j++) {
          this.boltWidths[j] = 13 * shrink * 0.5;
          this.boltAlphas[j] = pt.alpha * 0.22;
        }
        if (!b.pushStrip(this.boltPts, 0, 6, this.boltWidths, this.boltAlphas, pt.color)) {
          g.moveTo(this.boltPts[0]!, this.boltPts[1]!);
          for (let j = 1; j < 6; j++) g.lineTo(this.boltPts[j * 2]!, this.boltPts[j * 2 + 1]!);
          g.stroke({ width: 13 * shrink, color: pt.color, alpha: pt.alpha * 0.22, cap: 'round', join: 'round' });
        }
        // 2) Saturated mid-arc
        for (let j = 0; j < 6; j++) {
          this.boltWidths[j] = 5.6 * shrink * 0.5;
          this.boltAlphas[j] = pt.alpha * 0.72;
        }
        if (!b.pushStrip(this.boltPts, 0, 6, this.boltWidths, this.boltAlphas, pt.color)) {
          g.moveTo(this.boltPts[0]!, this.boltPts[1]!);
          for (let j = 1; j < 6; j++) g.lineTo(this.boltPts[j * 2]!, this.boltPts[j * 2 + 1]!);
          g.stroke({ width: 5.6 * shrink, color: pt.color, alpha: pt.alpha * 0.72, cap: 'round', join: 'round' });
        }
        // 3) Crisp white-hot core
        for (let j = 0; j < 6; j++) {
          this.boltWidths[j] = 2.2 * shrink * 0.5;
          this.boltAlphas[j] = pt.alpha;
        }
        if (!b.pushStrip(this.boltPts, 0, 6, this.boltWidths, this.boltAlphas, 0xffffff)) {
          g.moveTo(this.boltPts[0]!, this.boltPts[1]!);
          for (let j = 1; j < 6; j++) g.lineTo(this.boltPts[j * 2]!, this.boltPts[j * 2 + 1]!);
          g.stroke({ width: 2.2 * shrink, color: 0xffffff, alpha: pt.alpha, cap: 'round', join: 'round' });
        }
        // 4) Flickering secondary side branch on longer arcs
        if (span > 70 && t < 0.7) {
          const bx = this.boltPts[4]!;
          const by = this.boltPts[5]!;
          const fx = bx + (this.nextVisualRandom() - 0.5) * 44 + dx * 0.12;
          const fy = by + (this.nextVisualRandom() - 0.5) * 34 + dy * 0.12;
          if (!b.pushThickLine(bx, by, fx, fy, 2.2 * shrink, pt.color, pt.alpha * 0.55)) {
            g.moveTo(bx, by).lineTo(fx, fy).stroke({ width: 2.2 * shrink, color: pt.color, alpha: pt.alpha * 0.55, cap: 'round' });
          }
          if (!b.pushThickLine(bx, by, fx, fy, 1.0 * shrink, 0xffffff, pt.alpha * 0.65)) {
            g.moveTo(bx, by).lineTo(fx, fy).stroke({ width: 1.0 * shrink, color: 0xffffff, alpha: pt.alpha * 0.65, cap: 'round' });
          }
        }
      }
    }
    b.finish();
    this.dust?.finish();
    this.sparks?.finish();
    dustGpu?.finish();
    sparkGpu?.finish();
  }

  destroy(): void {
    this.decalMesh.destroy();
    this.telegraphG.destroy();
    this.slashMesh.destroy();
    this.particleMesh.destroy();
    this.particleG.destroy();
    this.slashG.destroy();
    this.dust?.destroy();
    this.sparks?.destroy();
    this.dustGpu?.destroy();
    this.sparkGpu?.destroy();
    this.enemyGlow.destroy();
  }
}
