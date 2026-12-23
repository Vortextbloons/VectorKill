import { Container } from 'pixi.js';
import { BatchedVfxMesh } from './BatchedVfxMesh';
import { ISO_SCALE_X, ISO_SCALE_Y, type ViewBounds, worldToScreenInto } from './IsoMath';
import type { World } from '../engine/world/World';

const DECAL_MAX_VERTS = 96 * 86;
const DECAL_MAX_INDICES = 96 * 256;

function detailCount(trail: number, low: number, mid: number, high: number): number {
  return trail >= 8 ? high : trail >= 5 ? mid : low;
}

/** Renders ground decals (scorch/ink/rubble/snare) into a single batched mesh. */
export class VfxDecalsRenderer {
  private readonly decalMesh = new BatchedVfxMesh(DECAL_MAX_VERTS, DECAL_MAX_INDICES, 'normal');
  private readonly tmpScreen = { sx: 0, sy: 0 };

  constructor(
    decalLayer: Container,
    private readonly view: ViewBounds,
  ) {
    decalLayer.addChild(this.decalMesh.mesh);
  }

  private proj(x: number, y: number, z: number): { sx: number; sy: number } {
    worldToScreenInto(x, y, z, this.tmpScreen);
    return this.tmpScreen;
  }

  render(world: World, trail: number): void {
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
            p.sx,
            p.sy,
            p.sx + Math.cos(ang) * rx * len,
            p.sy + Math.sin(ang) * ry * len,
            2.0,
            0x05060a,
            dc.alpha * fade * 0.95,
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
            p.sx + ox,
            p.sy + oy,
            dr * ISO_SCALE_X * 1.1,
            dr * ISO_SCALE_Y * 1.1,
            dc.color,
            dc.alpha * fade * 0.85,
            12,
          );
        }
      }
    }
    b.finish();
  }

  destroy(): void {
    this.decalMesh.destroy();
  }
}
