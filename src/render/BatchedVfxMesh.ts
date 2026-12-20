import { Bounds, Buffer, BufferUsage, Geometry, Mesh, Rectangle, Shader, State } from 'pixi.js';
import { VfxBatch } from './VfxBatch';

// GL vertex: mirrors Pixi's built-in mesh template (global group 100, local
// group 101 assigned by MeshPipe) with a per-vertex aColor instead of a texture.
const GL_VERTEX = `#version 300 es
in vec2 aPosition;
in vec4 aColor;
out vec4 vColor;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform vec4 uWorldColorAlpha;
uniform vec2 uResolution;
uniform mat3 uTransformMatrix;
uniform vec4 uColor;
uniform float uRound;
void main(void) {
  vec4 color = vec4(aColor.rgb * aColor.a, aColor.a);
  color *= uColor;
  color *= uWorldColorAlpha;
  vColor = color;
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  vec3 pos = mvp * vec3(aPosition, 1.0);
  gl_Position = vec4(pos.xy, 0.0, 1.0);
}`;

const GL_FRAGMENT = `#version 300 es
in vec4 vColor;
out vec4 finalColor;
void main(void) {
  finalColor = vColor;
}`;

// WGSL vertex: same contract — group(0) globalUniforms / group(1) localUniforms
// are auto-assigned by Pixi's MeshPipe adaptors when named exactly like this.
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

struct VSOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) color: vec4<f32>,
}

@vertex
fn main(
    @location(0) aPosition: vec2<f32>,
    @location(1) aColor: vec4<f32>,
) -> VSOutput {
    var output: VSOutput;
    var color = vec4<f32>(aColor.rgb * aColor.a, aColor.a);
    color *= localUniforms.uColor;
    color *= globalUniforms.uWorldColorAlpha;
    _ = localUniforms.uRound;
    let mvp = globalUniforms.uProjectionMatrix * globalUniforms.uWorldTransformMatrix * localUniforms.uTransformMatrix;
    output.position = vec4<f32>((mvp * vec3<f32>(aPosition, 1.0)).xy, 0.0, 1.0);
    output.color = color;
    return output;
}`;

const GPU_FRAGMENT = `
@fragment
fn main(@location(0) color: vec4<f32>) -> @location(0) vec4<f32> {
    return color;
}`;

// One shared program for every batch mesh; owned for the app lifetime and
// intentionally not destroyed per-mesh (programs are cache-shared by Pixi).
let sharedShader: Shader | null = null;
function vfxShader(): Shader {
  if (!sharedShader) {
    sharedShader = Shader.from({
      gl: { vertex: GL_VERTEX, fragment: GL_FRAGMENT },
      gpu: {
        vertex: { source: GPU_VERTEX, entryPoint: 'main' },
        fragment: { source: GPU_FRAGMENT, entryPoint: 'main' },
      },
    });
  }
  return sharedShader;
}

/**
 * Single-draw-call mesh over a `VfxBatch`: per-frame `begin()` … pushes …
 * `finish()` uploads only the used prefix of each pre-allocated buffer.
 */
export class BatchedVfxMesh extends VfxBatch {
  readonly mesh: Mesh<Geometry, Shader>;
  private readonly localBounds = new Bounds();
  private readonly boundsRect = new Rectangle(0, 0, 0, 0);
  private readonly geometry: Geometry;
  private readonly posBuffer: Buffer;
  private readonly colBuffer: Buffer;
  private readonly idxBuffer: Buffer;

  constructor(maxVerts: number, maxIndices: number, blendMode: 'add' | 'normal') {
    super(maxVerts, maxIndices);
    this.posBuffer = new Buffer({
      data: this.positions,
      usage: BufferUsage.VERTEX | BufferUsage.COPY_DST,
    });
    this.colBuffer = new Buffer({
      data: this.colors,
      usage: BufferUsage.VERTEX | BufferUsage.COPY_DST,
    });
    this.idxBuffer = new Buffer({
      data: this.indices,
      usage: BufferUsage.INDEX | BufferUsage.COPY_DST,
    });
    this.geometry = new Geometry({
      attributes: {
        aPosition: { buffer: this.posBuffer, format: 'float32x2', stride: 8, offset: 0 },
        aColor: { buffer: this.colBuffer, format: 'float32x4', stride: 16, offset: 0 },
      },
      indexBuffer: this.idxBuffer,
      topology: 'triangle-list',
    });
    const state = State.for2d();
    state.blendMode = blendMode;
    state.cullMode = 'none';
    this.mesh = new Mesh<Geometry, Shader>({ geometry: this.geometry, shader: vfxShader(), state });
    this.mesh.blendMode = blendMode;
    this.mesh.visible = false;
    // Bounds without the full-capacity scan: `boundsArea` short-circuits
    // Pixi's global-bounds walk (bloom/filters), and the instance `bounds`
    // getter serves the batch's tracked used-prefix AABB instead of
    // Geometry.bounds, which scans every capacity vertex when dirty.
    this.mesh.boundsArea = this.boundsRect;
    Object.defineProperty(this.mesh, 'bounds', {
      get: () => this.localBounds,
      configurable: true,
    });
  }

  finish(): void {
    this.posBuffer.update(this.vertexCount * 8);
    this.colBuffer.update(this.vertexCount * 16);
    this.idxBuffer.update(this.indexCount * 4);
    // Draw only the used prefix; capacity beyond it is stale scratch.
    this.geometry.indexCount = this.indexCount;
    this.mesh.visible = this.indexCount > 0;
    if (this.vertexCount > 0) {
      this.localBounds.minX = this.minX;
      this.localBounds.minY = this.minY;
      this.localBounds.maxX = this.maxX;
      this.localBounds.maxY = this.maxY;
      this.boundsRect.set(this.minX, this.minY, this.maxX - this.minX, this.maxY - this.minY);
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
  }
}
