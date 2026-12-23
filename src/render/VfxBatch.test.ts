import { describe, expect, it } from 'vitest';
import { VfxBatch, CRESCENT_SEGS } from './VfxBatch';
import { screenToWorldGround } from './IsoMath';

const vertsPerCrescent = (CRESCENT_SEGS + 1) * 2;

describe('VfxBatch crescents', () => {
  it('closes both tips to razor points and tapers thickness by sin^2', () => {
    const b = new VfxBatch(64, 256);
    expect(b.pushCrescent(0, 0, 0, 0, 1.2, 100, 30, 0xff0000, 0.5)).toBe(true);
    expect(b.vertexCount).toBe(vertsPerCrescent);
    expect(b.indexCount).toBe(CRESCENT_SEGS * 6);

    const pos = (v: number) => [b.positions[v * 2]!, b.positions[v * 2 + 1]!];
    const outerFirst = pos(0);
    const innerFirst = pos(CRESCENT_SEGS + 1);
    const outerLast = pos(CRESCENT_SEGS);
    const innerLast = pos(vertsPerCrescent - 1);
    // Tips collapse onto the outer arc (zero thickness at u=0 and u=1).
    expect(innerFirst).toEqual(outerFirst);
    expect(innerLast).toEqual(outerLast);

    // Mid-arc inner radius is outerR - thickness in world space.
    const innerMid = pos(CRESCENT_SEGS + 1 + 6);
    const w = screenToWorldGround(innerMid[0]!, innerMid[1]!);
    expect(Math.hypot(w.x, w.y)).toBeCloseTo(70, 3);

    // Color unpacks to unit red with the pushed alpha on every vertex.
    expect([b.colors[0], b.colors[1], b.colors[2], b.colors[3]]).toEqual([1, 0, 0, 0.5]);
    // All indices reference real vertices.
    const maxIdx = Math.max(...b.indices.subarray(0, b.indexCount));
    expect(maxIdx).toBe(vertsPerCrescent - 1);
  });

  it('drops whole primitives on overflow instead of clipping', () => {
    const b = new VfxBatch(vertsPerCrescent, CRESCENT_SEGS * 6);
    expect(b.pushCrescent(0, 0, 0, 0, 1, 50, 10, 0xffffff, 1)).toBe(true);
    const verts = b.vertexCount;
    const idx = b.indexCount;
    expect(b.pushCrescent(0, 0, 0, 0, 1, 50, 10, 0xffffff, 1)).toBe(false);
    expect(b.vertexCount).toBe(verts);
    expect(b.indexCount).toBe(idx);
  });

  it('begin resets counts for the next frame', () => {
    const b = new VfxBatch(64, 256);
    b.pushQuad(0, 0, 1, 0, 1, 1, 0, 1, 0xffffff, 1);
    b.begin();
    expect(b.vertexCount).toBe(0);
    expect(b.indexCount).toBe(0);
  });

  it('tracks the used-vertex AABB without scanning capacity', () => {
    const b = new VfxBatch(64, 256);
    expect([b.minX, b.minY, b.maxX, b.maxY]).toEqual([0, 0, 0, 0]);
    b.pushQuad(-5, -2, 10, 0, 10, 7, -5, 7, 0xffffff, 1);
    expect([b.minX, b.minY, b.maxX, b.maxY]).toEqual([-5, -2, 10, 7]);
    b.begin();
    expect([b.minX, b.minY, b.maxX, b.maxY]).toEqual([0, 0, 0, 0]);
  });
});

describe('VfxBatch ribbons and ellipses', () => {
  it('tapers strip width and alpha per point', () => {
    const b = new VfxBatch(64, 256);
    const pts = new Float32Array([0, 0, 10, 0, 20, 0]);
    const widths = new Float32Array([0, 5, 0]);
    const alphas = new Float32Array([0, 0.5, 1]);
    expect(b.pushStrip(pts, 0, 3, widths, alphas, 0xffffff)).toBe(true);
    expect(b.vertexCount).toBe(6);
    expect(b.indexCount).toBe(12);
    // Middle point pair straddles the axis by its half width.
    expect(b.positions[2 * 2]).toBeCloseTo(10);
    expect(b.positions[2 * 2 + 1]).toBeCloseTo(5);
    expect(b.positions[3 * 2 + 1]).toBeCloseTo(-5);
    expect(b.colors[2 * 4 + 3]).toBeCloseTo(0.5);
  });

  it('builds ellipse disc fans and ring annuli with valid indices', () => {
    const b = new VfxBatch(256, 1024);
    expect(b.pushEllipseDisc(0, 0, 10, 5, 0x00ff00, 0.8, 20)).toBe(true);
    expect(b.vertexCount).toBe(21);
    expect(b.indexCount).toBe(60);
    expect(b.pushEllipseRing(0, 0, 20, 10, 4, 0xffffff, 1, 24)).toBe(true);
    expect(b.vertexCount).toBe(21 + 48);
    expect(b.indexCount).toBe(60 + 144);
    // Ring stroke is centered on the (20, 10) path: outer/inner radii sit
    // half the width (4) either side — 22/18 in x, 12/8 in y at 90 degrees.
    const ringBase = 21;
    expect(b.positions[ringBase * 2]).toBeCloseTo(22);
    expect(b.positions[(ringBase + 1) * 2]).toBeCloseTo(18);
    const topOuter = ringBase + 6 * 2;
    expect(b.positions[topOuter * 2]).toBeCloseTo(0);
    expect(b.positions[topOuter * 2 + 1]).toBeCloseTo(12);
    expect(b.positions[(topOuter + 1) * 2 + 1]).toBeCloseTo(8);
    const maxIdx = Math.max(...b.indices.subarray(0, b.indexCount));
    expect(maxIdx).toBeLessThan(b.vertexCount);
  });
});
