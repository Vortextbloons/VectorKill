import { Graphics, type Container } from 'pixi.js';
import type { World } from '../engine/World';
import { ISO_SCALE_X, ISO_SCALE_Y, worldToScreen } from './IsoMath';

export class VfxRenderer {
  private readonly decalG = new Graphics();
  private readonly telegraphG = new Graphics();
  private readonly slashG = new Graphics();
  private readonly particleG = new Graphics();
  private readonly tmpScreen = { sx: 0, sy: 0 };

  constructor(decalLayer: Container, vfxLayer: Container) {
    decalLayer.addChild(this.decalG);
    decalLayer.addChild(this.telegraphG);

    this.slashG.blendMode = 'add';
    this.particleG.blendMode = 'add';
    vfxLayer.addChild(this.slashG);
    vfxLayer.addChild(this.particleG);
  }

  private proj(x: number, y: number, z: number): { sx: number; sy: number } {
    const p = worldToScreen(x, y, z);
    this.tmpScreen.sx = p.sx;
    this.tmpScreen.sy = p.sy;
    return this.tmpScreen;
  }

  update(world: World, timeSec: number): void {
    this.renderDecals(world);
    this.renderTelegraphs(world, timeSec);
    this.renderSlashes(world);
    this.renderParticles(world);
  }

  private renderDecals(world: World): void {
    const g = this.decalG;
    g.clear();

    for (let i = 0; i < world.activeDecalCount; i++) {
      const dc = world.decals[i]!;
      if (!dc.active) continue;
      const p = this.proj(dc.x, dc.y, 0);
      const fade = dc.kind === 'rubble' ? 1 : Math.min(1, dc.life / Math.min(2.5, dc.maxLife));
      const rx = dc.radius * ISO_SCALE_X * 1.1;
      const ry = dc.radius * ISO_SCALE_Y * 1.1;

      if (dc.kind === 'rubble') {
        g.ellipse(p.sx, p.sy, rx, ry).fill({ color: 0x0f1218, alpha: 0.52 });
        // Scatter a few angular stone blocks
        for (let s = 0; s < 5; s++) {
          const ang = dc.angle + s * 1.28;
          const ox = Math.cos(ang) * rx * (0.28 + (s % 2) * 0.34);
          const oy = Math.sin(ang) * ry * (0.28 + (s % 2) * 0.34);
          const sz = 6 + (s % 3) * 4;
          g.rect(p.sx + ox - sz * 0.5, p.sy + oy - sz * 0.35, sz, sz * 0.7).fill({
            color: s % 2 === 0 ? dc.color : 0x262c3a,
            alpha: 0.9,
          });
        }
      } else {
        g.ellipse(p.sx, p.sy, rx, ry).fill({ color: dc.color, alpha: dc.alpha * fade });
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
      const rx = tg.radius * ISO_SCALE_X * 1.16;
      const ry = tg.radius * ISO_SCALE_Y * 1.16;

      if (tg.kind === 'enemy_spawn') {
        // Shrinking arrival ring so forced-inside spawns feel fair and readable
        const shrink = 1.1 - progress * 0.75;
        g.ellipse(p.sx, p.sy, rx * shrink, ry * shrink).stroke({
          width: 2.2,
          color: tg.color,
          alpha: 0.25 + progress * 0.65,
        });
        g.ellipse(p.sx, p.sy, rx * 0.35, ry * 0.35).fill({
          color: tg.color,
          alpha: 0.14 + progress * 0.24,
        });
      } else {
        // Expanding danger ring (Brute slam / Explosive elite blast)
        const pulse = 0.75 + Math.sin(timeSec * 22) * 0.25;
        g.ellipse(p.sx, p.sy, rx, ry)
          .fill({ color: tg.color, alpha: 0.08 + progress * 0.16 })
          .stroke({ width: 2.4, color: tg.color, alpha: 0.55 + 0.35 * pulse });
        g.ellipse(p.sx, p.sy, rx * progress, ry * progress).fill({
          color: tg.color,
          alpha: 0.2 + progress * 0.22,
        });
      }
    }
  }

  private renderSlashes(world: World): void {
    const g = this.slashG;
    g.clear();

    for (let i = 0; i < world.activeProjectileCount; i++) {
      const proj = world.projectiles[i]!;
      if (!proj.active) continue;

      const lifeRatio = Math.max(0, proj.life / Math.max(0.01, proj.maxLife));
      const alpha = proj.alpha * Math.min(1, lifeRatio * 1.65);

      // Draw glowing smear trail ribbon connecting previous positions
      if (proj.trailCount >= 2) {
        for (let t = 0; t < proj.trailCount - 1; t++) {
          const frac = (t + 1) / proj.trailCount;
          const a = worldToScreen(proj.trailX[t]!, proj.trailY[t]!, proj.z);
          const b = worldToScreen(proj.trailX[t + 1]!, proj.trailY[t + 1]!, proj.z);
          g.moveTo(a.sx, a.sy)
            .lineTo(b.sx, b.sy)
            .stroke({
              width: 14 * proj.scale * frac * 0.6,
              color: proj.color,
              alpha: alpha * frac * 0.36,
              cap: 'round',
            });
        }
      }

      // Draw layered 2.5D crescent wave in isometric space (projected arc points)
      const segments = 12;
      const halfArc = proj.arcWidth * 0.5;
      const arcR = proj.radius;

      // Outer colored glow arc
      for (let s = 0; s <= segments; s++) {
        const u = s / segments;
        const ang = proj.angle - halfArc + u * proj.arcWidth;
        const wx = proj.x + Math.cos(ang) * arcR * 0.72;
        const wy = proj.y + Math.sin(ang) * arcR * 0.72;
        const pt = worldToScreen(wx, wy, proj.z);
        if (s === 0) g.moveTo(pt.sx, pt.sy);
        else g.lineTo(pt.sx, pt.sy);
      }
      g.stroke({
        width: 15 * Math.min(2, proj.scale),
        color: proj.color,
        alpha: alpha * 0.65,
        cap: 'round',
        join: 'round',
      });

      // Mid sharp blade wave
      for (let s = 0; s <= segments; s++) {
        const u = s / segments;
        const ang = proj.angle - halfArc * 0.92 + u * proj.arcWidth * 0.92;
        const wx = proj.x + Math.cos(ang) * arcR * 0.76;
        const wy = proj.y + Math.sin(ang) * arcR * 0.76;
        const pt = worldToScreen(wx, wy, proj.z);
        if (s === 0) g.moveTo(pt.sx, pt.sy);
        else g.lineTo(pt.sx, pt.sy);
      }
      g.stroke({
        width: 5.5 * Math.min(1.8, proj.scale),
        color: proj.coreColor,
        alpha: alpha * 0.98,
        cap: 'round',
        join: 'round',
      });
    }
  }

  private renderParticles(world: World): void {
    const g = this.particleG;
    g.clear();

    for (let i = 0; i < world.activeParticleCount; i++) {
      const pt = world.particles[i]!;
      if (!pt.active) continue;
      const t = 1 - pt.life / Math.max(0.01, pt.maxLife);
      const size = pt.size + (pt.endSize - pt.size) * t;
      const s = this.proj(pt.x, pt.y, pt.z);

      if (pt.kind === 'ring') {
        const rx = size * ISO_SCALE_X * 1.15;
        const ry = size * ISO_SCALE_Y * 1.15;
        g.ellipse(s.sx, s.sy, Math.max(2, rx), Math.max(1, ry)).stroke({
          width: Math.max(1.2, 4.5 * (1 - t)),
          color: pt.color,
          alpha: pt.alpha * 0.9,
        });
      } else if (pt.kind === 'spark') {
        const dx = (pt.vx - pt.vy) * 0.025;
        const dy = (pt.vx + pt.vy) * 0.012 - pt.vz * 0.018;
        g.moveTo(s.sx - dx, s.sy - dy)
          .lineTo(s.sx + dx, s.sy + dy)
          .stroke({ width: Math.max(1.2, size), color: pt.color, alpha: pt.alpha, cap: 'round' });
      } else {
        g.circle(s.sx, s.sy, Math.max(1, size)).fill({
          color: pt.color,
          alpha: pt.alpha * 0.92,
        });
      }
    }
  }

  destroy(): void {
    this.decalG.destroy();
    this.telegraphG.destroy();
    this.slashG.destroy();
    this.particleG.destroy();
  }
}
