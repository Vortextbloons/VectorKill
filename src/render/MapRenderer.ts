import { Graphics, type Container } from 'pixi.js';
import { getZoneAt } from '../data/maps';
import type { MapConfig, ToriiGateConfig } from '../data/types';
import type { World } from '../engine/world/World';
import { depthKey, ISO_SCALE_X, ISO_SCALE_Y, worldToScreen, worldToScreenInto } from './IsoMath';

const CHUNK_COUNT_X = 4;
const CHUNK_COUNT_Y = 4;
const AMBIENT_MOTE_COUNT = 34;

interface FloorChunk {
  g: Graphics;
  minSx: number;
  maxSx: number;
  minSy: number;
  maxSy: number;
}

/** Screen-space bounds (unzoomed world projection) for frustum culling. */
interface ScreenBounds {
  minSx: number;
  maxSx: number;
  minSy: number;
  maxSy: number;
}

function boundsIntersect(b: ScreenBounds, minSx: number, maxSx: number, minSy: number, maxSy: number): boolean {
  return b.maxSx >= minSx && b.minSx <= maxSx && b.maxSy >= minSy && b.minSy <= maxSy;
}

/** True when the asymmetric box around (sx, sy) overlaps the view rect. */
function pointBoxIntersects(
  sx: number,
  sy: number,
  padLeft: number,
  padRight: number,
  padTop: number,
  padBottom: number,
  minSx: number,
  maxSx: number,
  minSy: number,
  maxSy: number,
): boolean {
  return sx + padRight >= minSx && sx - padLeft <= maxSx && sy + padBottom >= minSy && sy - padTop <= maxSy;
}

export class MapRenderer {
  private visualRngState = 0x2545f491;

  private nextVisualRandom(): number {
    this.visualRngState = (this.visualRngState + 0x6d2b79f5) | 0;
    let t = this.visualRngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  private readonly chunks: FloorChunk[] = [];
  private readonly animatedFloorG = new Graphics();
  private readonly shrinePadG = new Graphics();
  private readonly toriiGraphics: Graphics[] = [];
  private readonly toriiBounds: ScreenBounds[] = [];
  private readonly shrinePillarGraphics: Graphics[] = [];
  private readonly shrineDaisGraphics: Graphics[] = [];
  private readonly brazierGraphics: Graphics[] = [];
  private readonly brazierShadowGraphics: Graphics[] = [];
  private readonly magmaChannelBounds: ScreenBounds[] = [];
  private readonly waterPoolBounds: ScreenBounds[] = [];
  private readonly ambientG = new Graphics();
  // Scratch projections (zero-allocation per-frame culling/drawing)
  private readonly projA = { sx: 0, sy: 0 };
  private readonly projB = { sx: 0, sy: 0 };

  // Pre-allocated ambient biome motes (screen-space offsets around camera, zero alloc)
  private readonly moteX = new Float32Array(AMBIENT_MOTE_COUNT);
  private readonly moteY = new Float32Array(AMBIENT_MOTE_COUNT);
  private readonly moteSpeed = new Float32Array(AMBIENT_MOTE_COUNT);
  private readonly moteSize = new Float32Array(AMBIENT_MOTE_COUNT);
  private readonly motePhase = new Float32Array(AMBIENT_MOTE_COUNT);

  constructor(
    private readonly floorLayer: Container,
    private readonly entityLayer: Container,
    private readonly shadowLayer: Container,
    private readonly vfxLayer: Container,
    world: World,
  ) {
    this.buildStaticFloorChunks(world.map);

    this.floorLayer.addChild(this.animatedFloorG);
    this.floorLayer.addChild(this.shrinePadG);

    // Pre-allocate Torii gates inside sortable entityLayer (drawn once, culled per frame)
    for (let i = 0; i < world.map.toriiGates.length; i++) {
      const gate = world.map.toriiGates[i]!;
      const g = new Graphics();
      this.drawToriiGate(g, gate);
      g.zIndex = depthKey(gate.x, gate.y);
      this.entityLayer.addChild(g);
      this.toriiGraphics.push(g);
      this.toriiBounds.push(this.computeToriiBounds(gate));
    }

    // Screen bounds for animated floor features (magma pulse / pool ripples)
    for (let i = 0; i < world.map.magmaChannels.length; i++) {
      const ch = world.map.magmaChannels[i]!;
      const a = worldToScreen(ch.x1, ch.y1, 0);
      const b = worldToScreen(ch.x2, ch.y2, 0);
      const pad = ch.width * 0.36 * 0.5 + 4;
      this.magmaChannelBounds.push({
        minSx: Math.min(a.sx, b.sx) - pad,
        maxSx: Math.max(a.sx, b.sx) + pad,
        minSy: Math.min(a.sy, b.sy) - pad,
        maxSy: Math.max(a.sy, b.sy) + pad,
      });
    }
    for (let i = 0; i < world.map.waterPools.length; i++) {
      const wp = world.map.waterPools[i]!;
      const c = worldToScreen(wp.x, wp.y, 0);
      const rx = 20 + wp.halfW * 0.58 + 4;
      const ry = 10 + wp.halfH * 0.58 + 4;
      this.waterPoolBounds.push({ minSx: c.sx - rx, maxSx: c.sx + rx, minSy: c.sy - ry, maxSy: c.sy + ry });
    }

    // Shrine pedestals: static dais drawn once (cached) + dynamic crystal layer
    for (let i = 0; i < world.shrines.length; i++) {
      const s = world.shrines[i]!;
      const dais = new Graphics();
      this.drawShrineDais(dais);
      const base = worldToScreen(s.x, s.y, 0);
      dais.position.set(base.sx, base.sy);
      dais.zIndex = depthKey(s.x, s.y);
      this.entityLayer.addChild(dais);
      this.shrineDaisGraphics.push(dais);
      const g = new Graphics();
      this.entityLayer.addChild(g);
      this.shrinePillarGraphics.push(g);
    }

    // Explosive Braziers: cached static shadow + dynamic cauldron/flame layer
    for (let i = 0; i < world.braziers.length; i++) {
      const b = world.braziers[i]!;
      const shadow = new Graphics();
      shadow.ellipse(0, 2, 22, 11).fill({ color: 0x05060a, alpha: 0.5 });
      const base = worldToScreen(b.x, b.y, 0);
      shadow.position.set(base.sx, base.sy);
      shadow.zIndex = depthKey(b.x, b.y);
      this.entityLayer.addChild(shadow);
      this.brazierShadowGraphics.push(shadow);
      const g = new Graphics();
      this.entityLayer.addChild(g);
      this.brazierGraphics.push(g);
    }

    // Ambient biome motes in additive vfxLayer
    this.ambientG.blendMode = 'add';
    this.vfxLayer.addChild(this.ambientG);
    for (let i = 0; i < AMBIENT_MOTE_COUNT; i++) {
      this.moteX[i] = (this.nextVisualRandom() - 0.5) * 1400;
      this.moteY[i] = (this.nextVisualRandom() - 0.5) * 860;
      this.moteSpeed[i] = 16 + this.nextVisualRandom() * 26;
      this.moteSize[i] = 1.6 + this.nextVisualRandom() * 2.4;
      this.motePhase[i] = this.nextVisualRandom() * Math.PI * 2;
    }

    // Keep shadowLayer reference unused-free (shadows for shrines/braziers rendered in Renderer)
    void this.shadowLayer;
  }

  private buildStaticFloorChunks(map: MapConfig): void {
    const hw = map.halfWidth;
    const hh = map.halfHeight;
    const step = map.tileSize;
    const chunkW = map.width / CHUNK_COUNT_X;
    const chunkH = map.height / CHUNK_COUNT_Y;

    // 1) Base extruded slab skirt & outer abyss border drawn once behind chunks
    const slabG = new Graphics();
    const top = worldToScreen(-hw, -hh, 0);
    const right = worldToScreen(hw, -hh, 0);
    const bottom = worldToScreen(hw, hh, 0);
    const left = worldToScreen(-hw, hh, 0);
    const slabDepth = 74;

    // Two-tone thick floating island cliff lip
    slabG
      .poly([left.sx, left.sy, bottom.sx, bottom.sy, bottom.sx, bottom.sy + slabDepth, left.sx, left.sy + slabDepth])
      .fill({ color: 0x0f131d });
    slabG
      .poly([
        bottom.sx,
        bottom.sy,
        right.sx,
        right.sy,
        right.sx,
        right.sy + slabDepth,
        bottom.sx,
        bottom.sy + slabDepth,
      ])
      .fill({ color: 0x0a0d14 });

    // Subtle cliff ribs along the outer drop-off for architectural depth
    for (let v = -hw + 280; v < hw; v += 560) {
      const a = worldToScreen(v, hh, 0);
      slabG
        .moveTo(a.sx, a.sy)
        .lineTo(a.sx, a.sy + slabDepth)
        .stroke({ width: 2, color: 0x1e2536, alpha: 0.7 });
      const b = worldToScreen(hw, v, 0);
      slabG
        .moveTo(b.sx, b.sy)
        .lineTo(b.sx, b.sy + slabDepth)
        .stroke({ width: 2, color: 0x161b28, alpha: 0.7 });
    }

    this.floorLayer.addChild(slabG);

    // 2) 4x4 static biome floor chunks for crisp frustum culling
    for (let cy = 0; cy < CHUNK_COUNT_Y; cy++) {
      for (let cx = 0; cx < CHUNK_COUNT_X; cx++) {
        const minX = -hw + cx * chunkW;
        const maxX = minX + chunkW;
        const minY = -hh + cy * chunkH;
        const maxY = minY + chunkH;

        const g = new Graphics();
        for (let x = minX; x < maxX; x += step) {
          for (let y = minY; y < maxY; y += step) {
            const zone = getZoneAt(map, x + step * 0.5, y + step * 0.5);
            const checker = ((Math.floor((x + hw) / step) + Math.floor((y + hh) / step)) & 1) === 0;
            const p0 = worldToScreen(x, y, 0);
            const p1 = worldToScreen(x + step, y, 0);
            const p2 = worldToScreen(x + step, y + step, 0);
            const p3 = worldToScreen(x, y + step, 0);
            g.poly([p0.sx, p0.sy, p1.sx, p1.sy, p2.sx, p2.sy, p3.sx, p3.sy]).fill({
              color: checker ? zone.floorBase : zone.floorAlt,
            });
          }
        }

        // Grid lines within chunk using local zone accent
        for (let x = minX; x <= maxX; x += step) {
          const major = x === 0 || Math.abs(x) === 1120 || Math.abs(x) === 1680 || Math.abs(x) === hw;
          const z = getZoneAt(map, Math.min(hw - 10, x + 2), (minY + maxY) * 0.5);
          const a = worldToScreen(x, minY, 0);
          const b = worldToScreen(x, maxY, 0);
          g.moveTo(a.sx, a.sy)
            .lineTo(b.sx, b.sy)
            .stroke({
              width: major ? 2 : 1,
              color: major ? z.gridAccent : z.gridLine,
              alpha: major ? 0.9 : 0.6,
            });
        }
        for (let y = minY; y <= maxY; y += step) {
          const major = y === 0 || Math.abs(y) === 1120 || Math.abs(y) === 1680 || Math.abs(y) === hh;
          const z = getZoneAt(map, (minX + maxX) * 0.5, Math.min(hh - 10, y + 2));
          const a = worldToScreen(minX, y, 0);
          const b = worldToScreen(maxX, y, 0);
          g.moveTo(a.sx, a.sy)
            .lineTo(b.sx, b.sy)
            .stroke({
              width: major ? 2 : 1,
              color: major ? z.gridAccent : z.gridLine,
              alpha: major ? 0.9 : 0.6,
            });
        }

        // Compute projected screen bounding box for fast frustum culling
        const c0 = worldToScreen(minX, minY, 0);
        const c1 = worldToScreen(maxX, minY, 0);
        const c2 = worldToScreen(maxX, maxY, 0);
        const c3 = worldToScreen(minX, maxY, 0);
        this.chunks.push({
          g,
          minSx: Math.min(c0.sx, c1.sx, c2.sx, c3.sx) - 40,
          maxSx: Math.max(c0.sx, c1.sx, c2.sx, c3.sx) + 40,
          minSy: Math.min(c0.sy, c1.sy, c2.sy, c3.sy) - 40,
          maxSy: Math.max(c0.sy, c1.sy, c2.sy, c3.sy) + 40,
        });
        this.floorLayer.addChild(g);
      }
    }

    // 3) Architectural floor markings, causeways, koi pools, magma beds, sanctum sigils
    const decoG = new Graphics();

    // Cardinal stone causeway runners
    this.drawIsoRect(decoG, -110, -2680, 110, 2680, 0x1e2433, 0x3f4a63, 0.72);
    this.drawIsoRect(decoG, -2680, -110, 2680, 110, 0x1e2433, 0x3f4a63, 0.72);

    // Center inlay lines pointing straight to the 4 outer shrines
    const nA = worldToScreen(0, -340, 0);
    const nB = worldToScreen(0, -1980, 0);
    decoG.moveTo(nA.sx, nA.sy).lineTo(nB.sx, nB.sy).stroke({ width: 4, color: 0xf97316, alpha: 0.35 });
    const sA = worldToScreen(0, 340, 0);
    const sB = worldToScreen(0, 1980, 0);
    decoG.moveTo(sA.sx, sA.sy).lineTo(sB.sx, sB.sy).stroke({ width: 4, color: 0x10b981, alpha: 0.35 });
    const eA = worldToScreen(340, 0, 0);
    const eB = worldToScreen(1980, 0, 0);
    decoG.moveTo(eA.sx, eA.sy).lineTo(eB.sx, eB.sy).stroke({ width: 4, color: 0x38bdf8, alpha: 0.35 });
    const wA = worldToScreen(-340, 0, 0);
    const wB = worldToScreen(-1980, 0, 0);
    decoG.moveTo(wA.sx, wA.sy).lineTo(wB.sx, wB.sy).stroke({ width: 4, color: 0xeab308, alpha: 0.35 });

    // Outer perimeter stone lane connecting the 4 corner sanctums
    this.drawIsoRectStroke(decoG, -1620, -1620, 1620, 1620, 0xc084fc, 0.22, 10);
    this.drawIsoRectStroke(decoG, -1620, -1620, 1620, 1620, 0xe9d5ff, 0.28, 2);

    // Center Sovereign Courtyard sparring rings
    const center = worldToScreen(0, 0, 0);
    decoG
      .ellipse(center.sx, center.sy, 320 * ISO_SCALE_X, 320 * ISO_SCALE_Y)
      .stroke({ width: 4, color: 0xef4444, alpha: 0.28 });
    decoG
      .ellipse(center.sx, center.sy, 220 * ISO_SCALE_X, 220 * ISO_SCALE_Y)
      .stroke({ width: 2, color: 0x475569, alpha: 0.65 });
    decoG
      .ellipse(center.sx, center.sy, 110 * ISO_SCALE_X, 110 * ISO_SCALE_Y)
      .stroke({ width: 1.5, color: 0xef4444, alpha: 0.4 });

    // Crimson Forge magma channels (dark stone trench + base ember bed)
    for (let i = 0; i < map.magmaChannels.length; i++) {
      const ch = map.magmaChannels[i]!;
      const a = worldToScreen(ch.x1, ch.y1, 0);
      const b = worldToScreen(ch.x2, ch.y2, 0);
      decoG
        .moveTo(a.sx, a.sy)
        .lineTo(b.sx, b.sy)
        .stroke({
          width: ch.width * 1.4,
          color: 0x0e090a,
          alpha: 0.95,
          cap: 'round',
        });
      decoG
        .moveTo(a.sx, a.sy)
        .lineTo(b.sx, b.sy)
        .stroke({
          width: ch.width * 0.72,
          color: 0xdc2626,
          alpha: 0.8,
          cap: 'round',
        });
    }

    // Jade Garden reflecting koi pools + stone rims + lily pads
    for (let i = 0; i < map.waterPools.length; i++) {
      const wp = map.waterPools[i]!;
      this.drawIsoRect(
        decoG,
        wp.x - wp.halfW - 14,
        wp.y - wp.halfH - 14,
        wp.x + wp.halfW + 14,
        wp.y + wp.halfH + 14,
        0x263832,
        0x3f6256,
        0.95,
      );
      this.drawIsoRect(
        decoG,
        wp.x - wp.halfW,
        wp.y - wp.halfH,
        wp.x + wp.halfW,
        wp.y + wp.halfH,
        0x0c3534,
        0x14b8a6,
        0.92,
      );
      // Decorative lily pads
      for (let l = 0; l < 3; l++) {
        const lx = wp.x + (l - 1) * wp.halfW * 0.48;
        const ly = wp.y + (l % 2 === 0 ? -1 : 1) * wp.halfH * 0.28;
        const lp = worldToScreen(lx, ly, 0);
        decoG.ellipse(lp.sx, lp.sy, 14, 7).fill({ color: 0x15803d, alpha: 0.88 });
        if (l === 1) {
          decoG.circle(lp.sx + 2, lp.sy - 1, 3.2).fill({ color: 0xf9a8d4, alpha: 0.9 });
        }
      }
    }

    // Storm Bastion copper/cyan lightning conduits radiating around (2060, 0)
    const stormC = worldToScreen(2060, 0, 0);
    decoG
      .ellipse(stormC.sx, stormC.sy, 420 * ISO_SCALE_X, 420 * ISO_SCALE_Y)
      .stroke({ width: 3.5, color: 0x38bdf8, alpha: 0.34 });
    decoG
      .ellipse(stormC.sx, stormC.sy, 260 * ISO_SCALE_X, 260 * ISO_SCALE_Y)
      .stroke({ width: 2, color: 0x7dd3fc, alpha: 0.45 });
    const stormRays: readonly [number, number][] = [
      [1420, -440],
      [1420, 440],
      [1920, -620],
      [1920, 620],
      [2460, -380],
      [2460, 380],
    ];
    for (let i = 0; i < stormRays.length; i++) {
      const rp = worldToScreen(stormRays[i]![0], stormRays[i]![1], 0);
      decoG.moveTo(stormC.sx, stormC.sy).lineTo(rp.sx, rp.sy).stroke({ width: 2.5, color: 0x38bdf8, alpha: 0.36 });
    }

    // Gilded Ossuary ritual gold rings & temple colonnade inlay
    const ossC = worldToScreen(-2060, 0, 0);
    decoG
      .ellipse(ossC.sx, ossC.sy, 420 * ISO_SCALE_X, 420 * ISO_SCALE_Y)
      .stroke({ width: 4, color: 0xeab308, alpha: 0.34 });
    decoG
      .ellipse(ossC.sx, ossC.sy, 280 * ISO_SCALE_X, 280 * ISO_SCALE_Y)
      .stroke({ width: 2, color: 0xfef08a, alpha: 0.42 });
    this.drawIsoRectStroke(decoG, -2520, -520, -1400, 520, 0xeab308, 0.24, 3);

    // 4 Corner Sanctum star sigils
    const sanctumCenters: readonly [number, number][] = [
      [-2140, -2140],
      [2140, -2140],
      [-2140, 2140],
      [2140, 2140],
    ];
    for (let i = 0; i < sanctumCenters.length; i++) {
      const [sx, sy] = sanctumCenters[i]!;
      const sp = worldToScreen(sx, sy, 0);
      decoG
        .ellipse(sp.sx, sp.sy, 320 * ISO_SCALE_X, 320 * ISO_SCALE_Y)
        .stroke({ width: 3, color: 0xc084fc, alpha: 0.32 });
      decoG
        .ellipse(sp.sx, sp.sy, 210 * ISO_SCALE_X, 210 * ISO_SCALE_Y)
        .stroke({ width: 1.5, color: 0xe9d5ff, alpha: 0.45 });
      this.drawIsoRectStroke(decoG, sx - 200, sy - 200, sx + 200, sy + 200, 0xa855f7, 0.28, 2);
    }

    // Outer boundary crimson laser-seal border & corner beacon lanterns
    const pal = map.palette;
    decoG
      .poly([top.sx, top.sy, right.sx, right.sy, bottom.sx, bottom.sy, left.sx, left.sy])
      .stroke({ width: 14, color: pal.borderGlow, alpha: 0.24, join: 'round' });
    decoG
      .poly([top.sx, top.sy, right.sx, right.sy, bottom.sx, bottom.sy, left.sx, left.sy])
      .stroke({ width: 3, color: pal.borderCore, alpha: 0.78, join: 'round' });

    const corners = [top, right, bottom, left];
    for (let i = 0; i < corners.length; i++) {
      const c = corners[i]!;
      decoG.circle(c.sx, c.sy - 8, 22).fill({ color: pal.cornerLantern, alpha: 0.2 });
      decoG.circle(c.sx, c.sy - 8, 8).fill({ color: pal.cornerLantern, alpha: 0.94 });
      decoG.circle(c.sx, c.sy - 8, 3.2).fill({ color: 0xfef3c7, alpha: 1 });
    }

    this.floorLayer.addChild(decoG);
  }

  private drawIsoRect(
    g: Graphics,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    fillColor: number,
    strokeColor: number,
    alpha: number,
  ): void {
    const p0 = worldToScreen(minX, minY, 0);
    const p1 = worldToScreen(maxX, minY, 0);
    const p2 = worldToScreen(maxX, maxY, 0);
    const p3 = worldToScreen(minX, maxY, 0);
    g.poly([p0.sx, p0.sy, p1.sx, p1.sy, p2.sx, p2.sy, p3.sx, p3.sy])
      .fill({ color: fillColor, alpha })
      .stroke({ width: 2, color: strokeColor, alpha: alpha * 0.65 });
  }

  private drawIsoRectStroke(
    g: Graphics,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    color: number,
    alpha: number,
    width: number,
  ): void {
    const p0 = worldToScreen(minX, minY, 0);
    const p1 = worldToScreen(maxX, minY, 0);
    const p2 = worldToScreen(maxX, maxY, 0);
    const p3 = worldToScreen(minX, maxY, 0);
    g.poly([p0.sx, p0.sy, p1.sx, p1.sy, p2.sx, p2.sy, p3.sx, p3.sy]).stroke({
      width,
      color,
      alpha,
      join: 'round',
    });
  }

  private computeToriiBounds(gate: ToriiGateConfig): ScreenBounds {
    const halfSpan = gate.span * 0.5;
    const h = gate.height;
    const ax = gate.axis === 'x' ? -halfSpan : 0;
    const ay = gate.axis === 'y' ? -halfSpan : 0;
    const bx = gate.axis === 'x' ? halfSpan : 0;
    const by = gate.axis === 'y' ? halfSpan : 0;
    const pts = [
      worldToScreen(gate.x + ax, gate.y + ay, 0),
      worldToScreen(gate.x + bx, gate.y + by, 0),
      worldToScreen(gate.x + ax, gate.y + ay, h),
      worldToScreen(gate.x + bx, gate.y + by, h),
      worldToScreen(gate.x + ax * 1.32, gate.y + ay * 1.32, h + 12),
      worldToScreen(gate.x + bx * 1.32, gate.y + by * 1.32, h + 12),
    ];
    let minSx = Infinity;
    let maxSx = -Infinity;
    let minSy = Infinity;
    let maxSy = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!;
      if (p.sx < minSx) minSx = p.sx;
      if (p.sx > maxSx) maxSx = p.sx;
      if (p.sy < minSy) minSy = p.sy;
      if (p.sy > maxSy) maxSy = p.sy;
    }
    return { minSx: minSx - 24, maxSx: maxSx + 24, minSy: minSy - 24, maxSy: maxSy + 24 };
  }

  /** Static shrine dais fills, drawn once; the ready-state top stroke stays dynamic. */
  private drawShrineDais(g: Graphics): void {
    g.ellipse(0, 0, 28, 14).fill({ color: 0x05060a, alpha: 0.5 });
    g.poly([-24, 0, 0, 12, 24, 0, 0, -12]).fill({ color: 0x2a3142 });
    g.poly([-24, 0, 0, 12, 0, 22, -24, 10]).fill({ color: 0x1a1f2b });
    g.poly([0, 12, 24, 0, 24, 10, 0, 22]).fill({ color: 0x131720 });
  }

  private drawToriiGate(g: Graphics, gate: ToriiGateConfig): void {
    const halfSpan = gate.span * 0.5;
    const h = gate.height;
    const ax = gate.axis === 'x' ? -halfSpan : 0;
    const ay = gate.axis === 'y' ? -halfSpan : 0;
    const bx = gate.axis === 'x' ? halfSpan : 0;
    const by = gate.axis === 'y' ? halfSpan : 0;

    const pA = worldToScreen(gate.x + ax, gate.y + ay, 0);
    const pB = worldToScreen(gate.x + bx, gate.y + by, 0);
    const tA = worldToScreen(gate.x + ax, gate.y + ay, h);
    const tB = worldToScreen(gate.x + bx, gate.y + by, h);
    const mA = worldToScreen(gate.x + ax * 1.15, gate.y + ay * 1.15, h - 26);
    const mB = worldToScreen(gate.x + bx * 1.15, gate.y + by * 1.15, h - 26);
    const eA = worldToScreen(gate.x + ax * 1.32, gate.y + ay * 1.32, h + 12);
    const eB = worldToScreen(gate.x + bx * 1.32, gate.y + by * 1.32, h + 12);

    // Subtle stone plinth bases
    g.ellipse(pA.sx, pA.sy, 16, 8).fill({ color: 0x05060a, alpha: 0.45 });
    g.ellipse(pB.sx, pB.sy, 16, 8).fill({ color: 0x05060a, alpha: 0.45 });

    // Twin gate pillars
    g.moveTo(pA.sx, pA.sy).lineTo(tA.sx, tA.sy).stroke({ width: 14, color: gate.color, cap: 'butt' });
    g.moveTo(pA.sx - 2, pA.sy)
      .lineTo(tA.sx - 2, tA.sy)
      .stroke({ width: 3, color: gate.accentColor, alpha: 0.5 });

    g.moveTo(pB.sx, pB.sy).lineTo(tB.sx, tB.sy).stroke({ width: 14, color: gate.color, cap: 'butt' });
    g.moveTo(pB.sx - 2, pB.sy)
      .lineTo(tB.sx - 2, tB.sy)
      .stroke({ width: 3, color: gate.accentColor, alpha: 0.5 });

    // Lower crossbeam (nuki)
    g.moveTo(mA.sx, mA.sy).lineTo(mB.sx, mB.sy).stroke({ width: 10, color: gate.color, cap: 'round' });

    // Upper sweeping crossbeam (kasagi) with glowing crest trim
    g.moveTo(eA.sx, eA.sy).lineTo(eB.sx, eB.sy).stroke({ width: 16, color: 0x0d1018, cap: 'round' });
    g.moveTo(eA.sx, eA.sy - 2)
      .lineTo(eB.sx, eB.sy - 2)
      .stroke({ width: 10, color: gate.color, cap: 'round' });
    g.moveTo(eA.sx, eA.sy - 5)
      .lineTo(eB.sx, eB.sy - 5)
      .stroke({ width: 3, color: gate.accentColor, alpha: 0.9, cap: 'round' });

    // Center hanging plaque
    const mx = (tA.sx + tB.sx) * 0.5;
    const my = (tA.sy + tB.sy) * 0.5 - 10;
    g.rect(mx - 8, my - 10, 16, 22)
      .fill({ color: 0x111827 })
      .stroke({ width: 2, color: gate.accentColor, alpha: 0.9 });
  }

  update(
    world: World,
    camX: number,
    camY: number,
    viewW: number,
    viewH: number,
    zoom: number,
    timeSec: number,
    dt: number,
  ): void {
    // 1) Frustum cull static floor chunks
    const halfViewW = (viewW * 0.5) / zoom + 160;
    const halfViewH = (viewH * 0.5) / zoom + 160;
    const minSx = camX - halfViewW;
    const maxSx = camX + halfViewW;
    const minSy = camY - halfViewH;
    const maxSy = camY + halfViewH;

    for (let i = 0; i < this.chunks.length; i++) {
      const ch = this.chunks[i]!;
      ch.g.visible = ch.maxSx >= minSx && ch.minSx <= maxSx && ch.maxSy >= minSy && ch.minSy <= maxSy;
    }

    // Torii gates are static geometry; cull whole gates outside the view
    for (let i = 0; i < this.toriiGraphics.length; i++) {
      this.toriiGraphics[i]!.visible = boundsIntersect(this.toriiBounds[i]!, minSx, maxSx, minSy, maxSy);
    }

    // 2) Animated magma pulse & Jade Garden koi water ripples
    this.renderAnimatedFloorFeatures(world, timeSec, minSx, maxSx, minSy, maxSy);

    // 3) Interactive Windstream pads & Shrine ground rings
    this.renderWindstreamsAndShrinePads(world, timeSec, minSx, maxSx, minSy, maxSy);

    // 4) Sortable Shrine Altar Crystals
    this.renderShrineAltars(world, timeSec, minSx, maxSx, minSy, maxSy);

    // 5) Sortable Explosive Powder Braziers
    this.renderBraziers(world, timeSec, minSx, maxSx, minSy, maxSy);

    // 6) Ambient Biome Motes matched to current district
    this.renderAmbientBiomeMotes(world, camX, camY, timeSec, dt, minSx, maxSx, minSy, maxSy);
  }

  private renderAnimatedFloorFeatures(
    world: World,
    timeSec: number,
    minSx: number,
    maxSx: number,
    minSy: number,
    maxSy: number,
  ): void {
    const g = this.animatedFloorG;
    g.clear();

    const p = world.player;
    // Crimson Forge magma shimmer when player is in northern half
    if (p.y < -400) {
      const pulse = 0.55 + Math.sin(timeSec * 3.4) * 0.3;
      const chans = world.map.magmaChannels;
      for (let i = 0; i < chans.length; i++) {
        if (!boundsIntersect(this.magmaChannelBounds[i]!, minSx, maxSx, minSy, maxSy)) continue;
        const ch = chans[i]!;
        worldToScreenInto(ch.x1, ch.y1, 0, this.projA);
        worldToScreenInto(ch.x2, ch.y2, 0, this.projB);
        g.moveTo(this.projA.sx, this.projA.sy)
          .lineTo(this.projB.sx, this.projB.sy)
          .stroke({
            width: ch.width * 0.36,
            color: 0xfb923c,
            alpha: 0.45 + pulse * 0.4,
            cap: 'round',
          });
      }
    }

    // Jade Garden tranquil water ripples when player is in southern half
    if (p.y > 400) {
      const pools = world.map.waterPools;
      for (let i = 0; i < pools.length; i++) {
        if (!boundsIntersect(this.waterPoolBounds[i]!, minSx, maxSx, minSy, maxSy)) continue;
        const wp = pools[i]!;
        const phase = (timeSec * 0.55 + i * 0.37) % 1;
        worldToScreenInto(wp.x, wp.y, 0, this.projA);
        const rx = 20 + phase * wp.halfW * 0.58;
        const ry = 10 + phase * wp.halfH * 0.58;
        g.ellipse(this.projA.sx, this.projA.sy, rx, ry).stroke({
          width: 1.8,
          color: 0x5eead4,
          alpha: (1 - phase) * 0.38,
        });
      }
    }
  }

  private renderWindstreamsAndShrinePads(
    world: World,
    timeSec: number,
    minSx: number,
    maxSx: number,
    minSy: number,
    maxSy: number,
  ): void {
    const g = this.shrinePadG;
    g.clear();

    // Windstream slipstream pads
    for (let i = 0; i < world.windstreams.length; i++) {
      const ws = world.windstreams[i]!;
      const rx = ws.radius * ISO_SCALE_X * Math.SQRT2;
      const ry = ws.radius * ISO_SCALE_Y * Math.SQRT2;
      worldToScreenInto(ws.x, ws.y, 0, this.projA);
      if (!pointBoxIntersects(this.projA.sx, this.projA.sy, rx + 4, rx + 4, ry + 4, ry + 4, minSx, maxSx, minSy, maxSy))
        continue;
      const ready = ws.cooldownLeft <= 0;
      const pulse = ready ? 0.65 + Math.sin(timeSec * 5 + i) * 0.3 : 0.18;

      g.ellipse(this.projA.sx, this.projA.sy, rx, ry)
        .fill({ color: ws.color, alpha: ready ? 0.12 + pulse * 0.08 : 0.04 })
        .stroke({ width: ready ? 2.5 : 1.5, color: ws.color, alpha: ready ? 0.8 : 0.25 });

      if (ready) {
        // Animated inner converging wind rings
        const ringPhase = (timeSec * 1.15 + i * 0.25) % 1;
        const ir = 0.25 + ringPhase * 0.72;
        g.ellipse(this.projA.sx, this.projA.sy, rx * ir, ry * ir).stroke({
          width: 2,
          color: 0xf8fafc,
          alpha: (1 - ringPhase) * 0.7,
        });
      }
    }

    // Shrine ground charge circles
    for (let i = 0; i < world.shrines.length; i++) {
      const s = world.shrines[i]!;
      const rx = s.radius * ISO_SCALE_X * Math.SQRT2;
      const ry = s.radius * ISO_SCALE_Y * Math.SQRT2;
      worldToScreenInto(s.x, s.y, 0, this.projA);
      if (!pointBoxIntersects(this.projA.sx, this.projA.sy, rx + 4, rx + 4, ry + 4, ry + 4, minSx, maxSx, minSy, maxSy))
        continue;
      const ready = s.cooldownLeft <= 0;
      const pulse = 0.6 + Math.sin(s.pulseTimer) * 0.3;

      g.ellipse(this.projA.sx, this.projA.sy, rx, ry)
        .fill({ color: s.color, alpha: ready ? 0.1 + s.chargeProgress * 0.22 : 0.04 })
        .stroke({
          width: ready ? 3 : 1.5,
          color: s.color,
          alpha: ready ? 0.45 + pulse * 0.45 : 0.22,
        });

      if (ready && s.chargeProgress > 0.01) {
        // Filling inner ring matching player charge progress
        g.ellipse(this.projA.sx, this.projA.sy, rx * s.chargeProgress, ry * s.chargeProgress)
          .fill({ color: s.color, alpha: 0.26 })
          .stroke({ width: 2.8, color: 0xffffff, alpha: 0.9 });
      }
    }
  }

  private renderShrineAltars(
    world: World,
    timeSec: number,
    minSx: number,
    maxSx: number,
    minSy: number,
    maxSy: number,
  ): void {
    for (let i = 0; i < world.shrines.length; i++) {
      const s = world.shrines[i]!;
      const g = this.shrinePillarGraphics[i]!;
      const dais = this.shrineDaisGraphics[i]!;
      worldToScreenInto(s.x, s.y, 0, this.projA);
      // Crystal glow reaches ~96px above the base; dais bottom ~22px below
      if (!pointBoxIntersects(this.projA.sx, this.projA.sy, 48, 48, 96, 32, minSx, maxSx, minSy, maxSy)) {
        g.visible = false;
        dais.visible = false;
        continue;
      }
      g.visible = true;
      dais.visible = true;
      g.clear();
      g.position.set(this.projA.sx, this.projA.sy);
      g.zIndex = depthKey(s.x, s.y);

      const ready = s.cooldownLeft <= 0;

      // Dais fills are cached in the static layer; redraw only its top stroke
      // (ready alpha is the cooldown cue) above the cached fill.
      g.poly([-24, 0, 0, 12, 24, 0, 0, -12]).stroke({ width: 1.5, color: s.color, alpha: ready ? 0.8 : 0.25 });

      // Floating rotating shrine diamond crystal
      const bob = Math.sin(timeSec * 3.1 + i) * 7;
      const cy = -44 + bob;
      const glowAlpha = ready ? 0.24 + s.chargeProgress * 0.35 : 0.06;
      const crystalCol = ready ? s.color : 0x475569;

      g.circle(0, cy, 24 + s.chargeProgress * 12).fill({ color: crystalCol, alpha: glowAlpha });
      g.poly([0, cy - 22, 13, cy, 0, cy + 20, -13, cy])
        .fill({ color: crystalCol })
        .stroke({ width: 2, color: ready ? 0xf8fafc : 0x64748b, alpha: 0.9 });
      if (ready) {
        g.poly([0, cy - 11, 6, cy, 0, cy + 10, -6, cy]).fill({ color: 0xffffff, alpha: 0.85 });
      }
    }
  }

  private renderBraziers(
    world: World,
    timeSec: number,
    minSx: number,
    maxSx: number,
    minSy: number,
    maxSy: number,
  ): void {
    for (let i = 0; i < world.braziers.length; i++) {
      const b = world.braziers[i]!;
      const g = this.brazierGraphics[i]!;
      const shadow = this.brazierShadowGraphics[i]!;
      worldToScreenInto(b.x, b.y, 0, this.projA);
      // Ignited flame crown reaches ~84px above the base; shadow ~13px below
      if (!pointBoxIntersects(this.projA.sx, this.projA.sy, 44, 44, 84, 20, minSx, maxSx, minSy, maxSy)) {
        g.visible = false;
        shadow.visible = false;
        continue;
      }
      g.visible = true;
      // Shadow is cached static geometry, shown only for intact braziers
      shadow.visible = !b.destroyed;
      g.clear();
      g.position.set(this.projA.sx, this.projA.sy);
      g.zIndex = depthKey(b.x, b.y);

      if (b.destroyed) {
        // Subtle charred ring showing respawn countdown
        const frac = 1 - b.respawnLeft / b.respawnTime;
        g.ellipse(0, 0, 18, 9).stroke({ width: 1.5, color: 0x7c2d12, alpha: 0.3 + frac * 0.4 });
        continue;
      }

      const wobble = b.ignited ? Math.sin(timeSec * 75) * 3.5 : 0;
      const flash = b.hitFlashTimer > 0 || (b.ignited && Math.floor(timeSec * 24) % 2 === 0);

      // Cast-iron cauldron bowl
      g.poly([-18 + wobble, -18, 0 + wobble, -9, 18 + wobble, -18, 13 + wobble, 2, 0 + wobble, 8, -13 + wobble, 2])
        .fill({ color: flash ? 0xffffff : 0x262936 })
        .stroke({ width: 1.5, color: flash ? 0xfef08a : 0x7c2d12 });
      g.ellipse(wobble, -18, 18, 8.5).fill({ color: flash ? 0xfef08a : 0x161214 });

      // Flickering crimson/amber flame crown
      const flick = Math.sin(timeSec * 14 + i * 2.1) * 5;
      const scale = b.ignited ? 1.55 : 1;
      g.circle(wobble, -26, 20 * scale).fill({ color: 0xf97316, alpha: 0.22 });
      g.poly([
        -11 * scale + wobble,
        -18,
        -4 * scale + wobble,
        -38 * scale + flick,
        2 * scale + wobble,
        -44 * scale - flick * 0.7,
        10 * scale + wobble,
        -32 * scale + flick * 0.4,
        11 * scale + wobble,
        -18,
      ]).fill({ color: b.ignited ? 0xfef08a : 0xf97316, alpha: 0.94 });
      g.poly([-5 * scale + wobble, -18, 0 + wobble, -32 * scale + flick * 0.6, 5 * scale + wobble, -18]).fill({
        color: 0xfefce8,
        alpha: 0.9,
      });
    }
  }

  private renderAmbientBiomeMotes(
    world: World,
    camX: number,
    camY: number,
    timeSec: number,
    dt: number,
    minSx: number,
    maxSx: number,
    minSy: number,
    maxSy: number,
  ): void {
    const g = this.ambientG;
    g.clear();
    if (world.phase === 'TITLE') {
      g.visible = false;
      return; // Renderer handles curated title embers
    }
    g.visible = true;

    const zone = getZoneAt(world.map, world.player.x, world.player.y);
    const kind = zone.ambientKind;
    const baseCol = zone.accentColor;

    for (let i = 0; i < AMBIENT_MOTE_COUNT; i++) {
      let mx = this.moteX[i]!;
      let my = this.moteY[i]!;
      const spd = this.moteSpeed[i]!;

      if (kind === 'spark') {
        mx -= spd * 2.4 * dt;
        my += Math.sin(timeSec * 3 + this.motePhase[i]!) * 14 * dt;
      } else if (kind === 'firefly') {
        mx += Math.sin(timeSec * 0.9 + this.motePhase[i]!) * 18 * dt;
        my -= spd * 0.45 * dt;
      } else if (kind === 'gold' || kind === 'arcane') {
        mx += Math.cos(timeSec * 0.6 + this.motePhase[i]!) * 12 * dt;
        my -= spd * 0.55 * dt;
      } else {
        my -= spd * dt;
        mx += Math.sin(timeSec * 1.3 + this.motePhase[i]!) * 14 * dt;
      }

      if (my < -430) my = 430;
      if (my > 430) my = -430;
      if (mx < -700) mx = 700;
      if (mx > 700) mx = -700;

      this.moteX[i] = mx;
      this.moteY[i] = my;

      // Motion/wrapping above always advances; only the draw is culled
      const sx = camX + mx;
      const sy = camY + my;
      const size = this.moteSize[i]!;
      if (sx < minSx - size || sx > maxSx + size || sy < minSy - size || sy > maxSy + size) continue;
      const alpha = 0.22 + (0.5 + 0.5 * Math.sin(timeSec * 2.8 + this.motePhase[i]!)) * 0.35;
      const col = i % 3 === 0 ? 0xf8fafc : baseCol;
      g.circle(sx, sy, size).fill({ color: col, alpha });
    }
  }

  destroy(): void {
    for (let i = 0; i < this.chunks.length; i++) this.chunks[i]!.g.destroy();
    for (let i = 0; i < this.toriiGraphics.length; i++) this.toriiGraphics[i]!.destroy();
    for (let i = 0; i < this.shrinePillarGraphics.length; i++) this.shrinePillarGraphics[i]!.destroy();
    for (let i = 0; i < this.shrineDaisGraphics.length; i++) this.shrineDaisGraphics[i]!.destroy();
    for (let i = 0; i < this.brazierGraphics.length; i++) this.brazierGraphics[i]!.destroy();
    for (let i = 0; i < this.brazierShadowGraphics.length; i++) this.brazierShadowGraphics[i]!.destroy();
    this.animatedFloorG.destroy();
    this.shrinePadG.destroy();
    this.ambientG.destroy();
  }
}
