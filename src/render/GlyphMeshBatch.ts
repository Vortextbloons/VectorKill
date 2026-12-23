import {
  Bounds,
  Buffer,
  BufferUsage,
  CanvasSource,
  DOMAdapter,
  Geometry,
  Mesh,
  Rectangle,
  Shader,
  State,
  Texture,
} from 'pixi.js';
import { DAMAGE_GLYPH_CHARS, MAX_DAMAGE_TEXT_GLYPHS, layoutGlyphRun, writeDamageGlyphs } from './DamageGlyphText';

const FONT_SIZE = 18;
// Rasterize at 3x logical size (matches the old 28px@2x BitmapFont density at 18px).
const ATLAS_SCALE = 3;
const ATLAS_FONT_PX = FONT_SIZE * ATLAS_SCALE;
const FONT_FAMILY = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const FONT = `900 ${ATLAS_FONT_PX}px ${FONT_FAMILY}`;
const STROKE_PX = 5 * (FONT_SIZE / 28) * ATLAS_SCALE;
const STROKE_HALF_LOGICAL = STROKE_PX / ATLAS_SCALE / 2;
const PAD_LOGICAL = 2;
const STROKE_COLOR = '#090b10';
const FILL_COLOR = '#ffffff';
const ATLAS_COLS = 8;

const GL_VERTEX = `#version 300 es
in vec2 aPosition;
in vec2 aUV;
in vec4 aColor;
out vec2 vUV;
out vec4 vColor;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform vec4 uWorldColorAlpha;
uniform mat3 uTransformMatrix;
uniform vec4 uColor;
void main(void) {
  vec4 color = vec4(aColor.rgb * aColor.a, aColor.a);
  color *= uColor;
  color *= uWorldColorAlpha;
  vColor = color;
  vUV = aUV;
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  vec3 pos = mvp * vec3(aPosition, 1.0);
  gl_Position = vec4(pos.xy, 0.0, 1.0);
}`;

const GL_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
in vec4 vColor;
out vec4 finalColor;
uniform sampler2D uTexture;
void main(void) {
  finalColor = texture(uTexture, vUV) * vColor;
}`;

const GPU_VERTEX = `
struct GlobalUniforms {
    uProjectionMatrix: mat3x3<f32>,
    uWorldTransformMatrix: mat3x3<f32>,
    uWorldColorAlpha: vec4<f32>,
    uResolution: vec2<f32>,
}
@group(0) @binding(0) var<uniform> globalUniforms : GlobalUniforms;

struct LocalUniforms {
    uTransformMatrix: mat3x3<f32>,
    uColor: vec4<f32>,
    uRound: f32,
}
@group(1) @binding(0) var<uniform> localUniforms : LocalUniforms;

@group(2) @binding(0) var uTexture: texture_2d<f32>;
@group(2) @binding(1) var uSampler: sampler;

struct VSOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) uv: vec2<f32>,
    @location(1) color: vec4<f32>,
}

@vertex
fn main(
    @location(0) aPosition: vec2<f32>,
    @location(1) aUV: vec2<f32>,
    @location(2) aColor: vec4<f32>,
) -> VSOutput {
    var output: VSOutput;
    var color = vec4<f32>(aColor.rgb * aColor.a, aColor.a);
    color *= localUniforms.uColor;
    color *= globalUniforms.uWorldColorAlpha;
    let mvp = globalUniforms.uProjectionMatrix * globalUniforms.uWorldTransformMatrix * localUniforms.uTransformMatrix;
    output.position = vec4<f32>((mvp * vec3<f32>(aPosition, 1.0)).xy, 0.0, 1.0);
    output.uv = aUV;
    output.color = color;
    _ = localUniforms.uRound;
    return output;
}`;

const GPU_FRAGMENT = `
@fragment
fn main(input: VSOutput) -> @location(0) vec4<f32> {
    return textureSample(uTexture, uSampler, input.uv) * input.color;
}`;

interface DamageGlyphAtlas {
  texture: Texture;
  cellLeft: number;
  cellTop: number;
  cellWidth: number;
  cellHeight: number;
  advance: Float32Array;
  u0: Float32Array;
  v0: Float32Array;
  u1: Float32Array;
  v1: Float32Array;
}

/**
 * Bakes every damage glyph (white fill, dark stroke) into one small atlas
 * canvas. All glyph cells share one rect relative to the pen/baseline so the
 * mesh only needs one quad per character plus per-glyph advance + UVs.
 */
function buildDamageGlyphAtlas(): DamageGlyphAtlas {
  const measureCanvas = DOMAdapter.get().createCanvas(1, 1);
  const measureCtx = measureCanvas.getContext('2d') as unknown as CanvasRenderingContext2D | null;
  if (!measureCtx) throw new Error('DamageTextPool: 2D canvas context unavailable');
  measureCtx.font = FONT;
  measureCtx.textAlign = 'left';
  measureCtx.textBaseline = 'alphabetic';

  const glyphCount = DAMAGE_GLYPH_CHARS.length;
  const advances = new Float32Array(glyphCount);
  const fallbackAscent = FONT_SIZE * 0.82;
  const fallbackDescent = FONT_SIZE * 0.22;
  let minLeft = Infinity;
  let minTop = Infinity;
  let maxRight = -Infinity;
  let maxBottom = -Infinity;

  for (let i = 0; i < glyphCount; i++) {
    const ch = DAMAGE_GLYPH_CHARS[i]!;
    const m = measureCtx.measureText(ch);
    advances[i] = m.width / ATLAS_SCALE;
    const hasBox =
      Number.isFinite(m.actualBoundingBoxLeft) &&
      Number.isFinite(m.actualBoundingBoxRight) &&
      Number.isFinite(m.actualBoundingBoxAscent) &&
      Number.isFinite(m.actualBoundingBoxDescent);
    const inkLeft = hasBox ? -m.actualBoundingBoxLeft / ATLAS_SCALE : 0;
    const inkRight = hasBox ? m.actualBoundingBoxRight / ATLAS_SCALE : m.width / ATLAS_SCALE;
    const inkTop = hasBox ? -m.actualBoundingBoxAscent / ATLAS_SCALE : -fallbackAscent;
    const inkBottom = hasBox ? m.actualBoundingBoxDescent / ATLAS_SCALE : fallbackDescent;
    if (inkLeft - STROKE_HALF_LOGICAL < minLeft) minLeft = inkLeft - STROKE_HALF_LOGICAL;
    if (inkRight + STROKE_HALF_LOGICAL > maxRight) maxRight = inkRight + STROKE_HALF_LOGICAL;
    if (inkTop - STROKE_HALF_LOGICAL < minTop) minTop = inkTop - STROKE_HALF_LOGICAL;
    if (inkBottom + STROKE_HALF_LOGICAL > maxBottom) maxBottom = inkBottom + STROKE_HALF_LOGICAL;
  }

  const cellLeft = minLeft - PAD_LOGICAL;
  const cellTop = minTop - PAD_LOGICAL;
  const cellWidthPx = Math.max(1, Math.ceil((maxRight + PAD_LOGICAL - cellLeft) * ATLAS_SCALE));
  const cellHeightPx = Math.max(1, Math.ceil((maxBottom + PAD_LOGICAL - cellTop) * ATLAS_SCALE));
  const cellWidth = cellWidthPx / ATLAS_SCALE;
  const cellHeight = cellHeightPx / ATLAS_SCALE;
  const cols = Math.min(ATLAS_COLS, glyphCount);
  const rows = Math.ceil(glyphCount / cols);
  const atlasWidth = cols * cellWidthPx;
  const atlasHeight = rows * cellHeightPx;

  const atlasCanvas = DOMAdapter.get().createCanvas(atlasWidth, atlasHeight);
  const ctx = atlasCanvas.getContext('2d') as unknown as CanvasRenderingContext2D | null;
  if (!ctx) throw new Error('DamageTextPool: 2D canvas context unavailable');
  ctx.clearRect(0, 0, atlasWidth, atlasHeight);
  ctx.font = FONT;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = STROKE_PX;
  ctx.strokeStyle = STROKE_COLOR;
  ctx.fillStyle = FILL_COLOR;

  const penOffsetX = -cellLeft * ATLAS_SCALE;
  const penOffsetY = -cellTop * ATLAS_SCALE;

  const advance = new Float32Array(128);
  const u0 = new Float32Array(128);
  const v0 = new Float32Array(128);
  const u1 = new Float32Array(128);
  const v1 = new Float32Array(128);

  for (let i = 0; i < glyphCount; i++) {
    const ch = DAMAGE_GLYPH_CHARS[i]!;
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cellX = col * cellWidthPx;
    const cellY = row * cellHeightPx;
    const tx = cellX + penOffsetX;
    const ty = cellY + penOffsetY;
    ctx.strokeText(ch, tx, ty);
    ctx.fillText(ch, tx, ty);

    const code = ch.charCodeAt(0);
    advance[code] = advances[i]!;
    u0[code] = cellX / atlasWidth;
    v0[code] = cellY / atlasHeight;
    u1[code] = (cellX + cellWidthPx) / atlasWidth;
    v1[code] = (cellY + cellHeightPx) / atlasHeight;
  }

  const source = new CanvasSource({
    resource: atlasCanvas,
    resolution: 1,
    scaleMode: 'linear',
    addressMode: 'clamp-to-edge',
  });
  const texture = new Texture({ source, label: 'DamageGlyphAtlas' });

  return {
    texture,
    cellLeft,
    cellTop,
    cellWidth,
    cellHeight,
    advance,
    u0,
    v0,
    u1,
    v1,
  };
}

/**
 * Single-draw textured quad mesh for one pool of damage numbers. Vertex
 * buffers are pre-allocated; `begin()`, per-number `pushDamageNumber()`, then
 * `finish()` uploads only the used prefix. All glyphs sample one atlas texture
 * and per-vertex tint/alpha replaces the old per-slot BitmapText reassignment.
 */
export class GlyphMeshBatch {
  readonly mesh: Mesh<Geometry, Shader>;
  private readonly atlas: DamageGlyphAtlas;
  private readonly shader: Shader;
  private readonly geometry: Geometry;
  private readonly posBuffer: Buffer;
  private readonly uvBuffer: Buffer;
  private readonly colBuffer: Buffer;
  private readonly maxQuads: number;
  private readonly positions: Float32Array;
  private readonly uvs: Float32Array;
  private readonly colors: Float32Array;
  private readonly localBounds = new Bounds();
  private readonly boundsRect = new Rectangle(0, 0, 0, 0);
  private readonly codes = new Int32Array(MAX_DAMAGE_TEXT_GLYPHS);
  private readonly penX = new Float32Array(MAX_DAMAGE_TEXT_GLYPHS);
  private quadCount = 0;
  private vertCount = 0;
  private boundsMinX = Infinity;
  private boundsMinY = Infinity;
  private boundsMaxX = -Infinity;
  private boundsMaxY = -Infinity;

  constructor(maxNumbers: number) {
    this.atlas = buildDamageGlyphAtlas();
    this.maxQuads = maxNumbers * MAX_DAMAGE_TEXT_GLYPHS;
    const maxVerts = this.maxQuads * 4;
    this.positions = new Float32Array(maxVerts * 2);
    this.uvs = new Float32Array(maxVerts * 2);
    this.colors = new Float32Array(maxVerts * 4);

    const indices = new Uint32Array(this.maxQuads * 6);
    for (let q = 0; q < this.maxQuads; q++) {
      const base = q * 4;
      const ii = q * 6;
      indices[ii] = base;
      indices[ii + 1] = base + 1;
      indices[ii + 2] = base + 2;
      indices[ii + 3] = base;
      indices[ii + 4] = base + 2;
      indices[ii + 5] = base + 3;
    }

    this.posBuffer = new Buffer({
      data: this.positions,
      usage: BufferUsage.VERTEX | BufferUsage.COPY_DST,
    });
    this.uvBuffer = new Buffer({
      data: this.uvs,
      usage: BufferUsage.VERTEX | BufferUsage.COPY_DST,
    });
    this.colBuffer = new Buffer({
      data: this.colors,
      usage: BufferUsage.VERTEX | BufferUsage.COPY_DST,
    });

    this.geometry = new Geometry({
      attributes: {
        aPosition: { buffer: this.posBuffer, format: 'float32x2', stride: 8, offset: 0 },
        aUV: { buffer: this.uvBuffer, format: 'float32x2', stride: 8, offset: 0 },
        aColor: { buffer: this.colBuffer, format: 'float32x4', stride: 16, offset: 0 },
      },
      indexBuffer: new Buffer({ data: indices, usage: BufferUsage.INDEX }),
      topology: 'triangle-list',
      indexCount: 0,
    });

    this.shader = Shader.from({
      gl: { vertex: GL_VERTEX, fragment: GL_FRAGMENT },
      gpu: {
        vertex: { source: GPU_VERTEX, entryPoint: 'main' },
        fragment: { source: GPU_FRAGMENT, entryPoint: 'main' },
      },
      resources: {
        uTexture: this.atlas.texture.source,
        uSampler: this.atlas.texture.source.style,
      },
    });

    const state = State.for2d();
    state.blendMode = 'normal';
    state.cullMode = 'none';
    this.mesh = new Mesh<Geometry, Shader>({
      geometry: this.geometry,
      shader: this.shader,
      texture: this.atlas.texture,
      state,
    });
    this.mesh.blendMode = 'normal';
    this.mesh.visible = false;
    // Bounds short-circuit the full-capacity scan; serve the tracked used-prefix AABB.
    this.mesh.boundsArea = this.boundsRect;
    Object.defineProperty(this.mesh, 'bounds', {
      get: () => this.localBounds,
      configurable: true,
    });
  }

  begin(): void {
    this.quadCount = 0;
    this.vertCount = 0;
    this.boundsMinX = Infinity;
    this.boundsMinY = Infinity;
    this.boundsMaxX = -Infinity;
    this.boundsMaxY = -Infinity;
  }

  pushDamageNumber(
    value: number,
    isCrit: boolean,
    critTier: number,
    x: number,
    y: number,
    scale: number,
    rotation: number,
    color: number,
    alpha: number,
  ): boolean {
    const count = writeDamageGlyphs(value, isCrit, critTier, this.codes);
    if (this.quadCount + count > this.maxQuads) return false;

    const atlas = this.atlas;
    layoutGlyphRun(this.codes, count, atlas.advance, this.penX);
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    const r = ((color >> 16) & 255) / 255;
    const g = ((color >> 8) & 255) / 255;
    const b = (color & 255) / 255;
    const quadLeft = atlas.cellLeft;
    const quadTop = atlas.cellTop;
    const quadRight = quadLeft + atlas.cellWidth;
    // Center the common glyph cell vertically around the number's anchor.
    const baseline = -(quadTop + atlas.cellHeight * 0.5);
    const yTop = baseline + quadTop;
    const yBottom = yTop + atlas.cellHeight;

    for (let i = 0; i < count; i++) {
      const code = this.codes[i]!;
      const x0 = this.penX[i]! + quadLeft;
      const x1 = this.penX[i]! + quadRight;
      this.pushQuad(
        x0,
        yTop,
        x1,
        yBottom,
        atlas.u0[code]!,
        atlas.v0[code]!,
        atlas.u1[code]!,
        atlas.v1[code]!,
        r,
        g,
        b,
        alpha,
        cos,
        sin,
        scale,
        x,
        y,
      );
    }
    return true;
  }

  private pushQuad(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    r: number,
    g: number,
    b: number,
    a: number,
    cos: number,
    sin: number,
    scale: number,
    ox: number,
    oy: number,
  ): void {
    const base = this.vertCount;
    const p = base * 2;
    const u = base * 2;
    const c = base * 4;

    // TL
    let lx = x0;
    let ly = y0;
    let wx = ox + (lx * cos - ly * sin) * scale;
    let wy = oy + (lx * sin + ly * cos) * scale;
    this.positions[p] = wx;
    this.positions[p + 1] = wy;
    this.uvs[u] = u0;
    this.uvs[u + 1] = v0;
    this.writeColor(c, r, g, b, a);
    this.track(wx, wy);

    // TR
    lx = x1;
    ly = y0;
    wx = ox + (lx * cos - ly * sin) * scale;
    wy = oy + (lx * sin + ly * cos) * scale;
    this.positions[p + 2] = wx;
    this.positions[p + 3] = wy;
    this.uvs[u + 2] = u1;
    this.uvs[u + 3] = v0;
    this.writeColor(c + 4, r, g, b, a);
    this.track(wx, wy);

    // BR
    lx = x1;
    ly = y1;
    wx = ox + (lx * cos - ly * sin) * scale;
    wy = oy + (lx * sin + ly * cos) * scale;
    this.positions[p + 4] = wx;
    this.positions[p + 5] = wy;
    this.uvs[u + 4] = u1;
    this.uvs[u + 5] = v1;
    this.writeColor(c + 8, r, g, b, a);
    this.track(wx, wy);

    // BL
    lx = x0;
    ly = y1;
    wx = ox + (lx * cos - ly * sin) * scale;
    wy = oy + (lx * sin + ly * cos) * scale;
    this.positions[p + 6] = wx;
    this.positions[p + 7] = wy;
    this.uvs[u + 6] = u0;
    this.uvs[u + 7] = v1;
    this.writeColor(c + 12, r, g, b, a);
    this.track(wx, wy);

    this.vertCount += 4;
    this.quadCount++;
  }

  private writeColor(offset: number, r: number, g: number, b: number, a: number): void {
    this.colors[offset] = r;
    this.colors[offset + 1] = g;
    this.colors[offset + 2] = b;
    this.colors[offset + 3] = a;
  }

  private track(x: number, y: number): void {
    if (x < this.boundsMinX) this.boundsMinX = x;
    if (x > this.boundsMaxX) this.boundsMaxX = x;
    if (y < this.boundsMinY) this.boundsMinY = y;
    if (y > this.boundsMaxY) this.boundsMaxY = y;
  }

  finish(): void {
    this.posBuffer.update(this.vertCount * 8);
    this.uvBuffer.update(this.vertCount * 8);
    this.colBuffer.update(this.vertCount * 16);
    this.geometry.indexCount = this.quadCount * 6;
    this.mesh.visible = this.quadCount > 0;
    if (this.quadCount > 0) {
      this.localBounds.minX = this.boundsMinX;
      this.localBounds.minY = this.boundsMinY;
      this.localBounds.maxX = this.boundsMaxX;
      this.localBounds.maxY = this.boundsMaxY;
      this.boundsRect.set(
        this.boundsMinX,
        this.boundsMinY,
        this.boundsMaxX - this.boundsMinX,
        this.boundsMaxY - this.boundsMinY,
      );
    } else {
      this.localBounds.minX = 0;
      this.localBounds.minY = 0;
      this.localBounds.maxX = 0;
      this.localBounds.maxY = 0;
      this.boundsRect.set(0, 0, 0, 0);
    }
  }

  destroy(): void {
    this.mesh.destroy();
    this.geometry.destroy(true);
    this.shader.destroy(false);
    this.atlas.texture.destroy(true);
  }
}
