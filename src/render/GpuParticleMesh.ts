import { Bounds, Buffer, BufferUsage, Geometry, Mesh, Rectangle, Shader, State } from 'pixi.js';
import type { Particle } from '../data/types';
import { ISO_SCALE_X, ISO_SCALE_Y } from './IsoMath';
import {
  GPU_PARTICLE_GL_FRAGMENT,
  GPU_PARTICLE_GL_VERTEX,
  GPU_PARTICLE_WGSL_FRAGMENT,
  GPU_PARTICLE_WGSL_VERTEX,
  createGpuParticleArrays,
  packGpuParticle,
  type GpuParticleArrays,
} from './GpuParticles';

// One shared program for both layer meshes (programs are cache-shared by Pixi).
let sharedShader: Shader | null = null;
function gpuParticleShader(): Shader {
  if (!sharedShader) {
    sharedShader = Shader.from({
      gl: { vertex: GPU_PARTICLE_GL_VERTEX, fragment: GPU_PARTICLE_GL_FRAGMENT },
      gpu: {
        vertex: { source: GPU_PARTICLE_WGSL_VERTEX, entryPoint: 'main' },
        fragment: { source: GPU_PARTICLE_WGSL_FRAGMENT, entryPoint: 'main' },
      },
    });
  }
  return sharedShader;
}

const QUAD_CORNERS = new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5]);
const QUAD_INDICES = new Uint16Array([0, 1, 2, 0, 2, 3]);

/**
 * One instanced draw for a batch of decorative particles: `begin()` …
 * `push()` per particle … `finish()` uploads only the used instance prefix.
 */
export class GpuParticleMesh {
  readonly mesh: Mesh<Geometry, Shader>;
  readonly arrays: GpuParticleArrays;
  private readonly geometry: Geometry;
  private readonly buffers: Buffer[];
  private readonly localBounds = new Bounds();
  private readonly boundsRect = new Rectangle(0, 0, 0, 0);
  private count = 0;
  private minX = Infinity;
  private minY = Infinity;
  private maxX = -Infinity;
  private maxY = -Infinity;

  constructor(capacity: number, blendMode: 'add' | 'normal') {
    this.arrays = createGpuParticleArrays(capacity);
    const mkInstanced = (data: Float32Array): Buffer =>
      new Buffer({
        data,
        usage: BufferUsage.VERTEX | BufferUsage.COPY_DST,
      });
    this.buffers = [
      mkInstanced(this.arrays.pos0),
      mkInstanced(this.arrays.vel),
      mkInstanced(this.arrays.misc),
      mkInstanced(this.arrays.col),
      mkInstanced(this.arrays.misc2),
    ];
    const instancedAttr = (buffer: Buffer) => ({
      buffer,
      format: 'float32x4' as const,
      stride: 16,
      offset: 0,
      instance: true,
    });
    this.geometry = new Geometry({
      attributes: {
        aCorner: {
          buffer: new Buffer({ data: QUAD_CORNERS, usage: BufferUsage.VERTEX }),
          format: 'float32x2',
          stride: 8,
          offset: 0,
        },
        aPos0: instancedAttr(this.buffers[0]!),
        aVel: instancedAttr(this.buffers[1]!),
        aMisc: instancedAttr(this.buffers[2]!),
        aCol: instancedAttr(this.buffers[3]!),
        aMisc2: instancedAttr(this.buffers[4]!),
      },
      indexBuffer: new Buffer({
        data: QUAD_INDICES,
        usage: BufferUsage.INDEX,
      }),
      topology: 'triangle-list',
      instanceCount: 0,
    });
    const state = State.for2d();
    state.blendMode = blendMode;
    state.cullMode = 'none';
    this.mesh = new Mesh<Geometry, Shader>({ geometry: this.geometry, shader: gpuParticleShader(), state });
    this.mesh.blendMode = blendMode;
    this.mesh.visible = false;
    // Same bounds short-circuit as BatchedVfxMesh: finish() serves the
    // packed-origin AABB (padded) instead of a full-capacity scan.
    this.mesh.boundsArea = this.boundsRect;
    Object.defineProperty(this.mesh, 'bounds', {
      get: () => this.localBounds,
      configurable: true,
    });
  }

  begin(): void {
    this.count = 0;
    this.minX = Infinity;
    this.minY = Infinity;
    this.maxX = -Infinity;
    this.maxY = -Infinity;
  }

  // `pad` is the caller's per-particle screen-space bound covering both
  // travel from spawn and quad extent (the same bound used for view culling),
  // so the tracked AABB stays tight enough not to inflate filter/bloom areas.
  push(p: Particle, age: number, pad: number): void {
    if (this.count >= this.arrays.pos0.length / 4) return;
    packGpuParticle(this.arrays, this.count, p, age);
    this.count++;
    const sx = (p.x - p.y) * ISO_SCALE_X;
    const sy = (p.x + p.y) * ISO_SCALE_Y - p.z;
    if (sx - pad < this.minX) this.minX = sx - pad;
    if (sy - pad < this.minY) this.minY = sy - pad;
    if (sx + pad > this.maxX) this.maxX = sx + pad;
    if (sy + pad > this.maxY) this.maxY = sy + pad;
  }

  finish(): void {
    const bytes = this.count * 16;
    for (const buffer of this.buffers) buffer.update(bytes);
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count > 0) {
      const minX = this.minX;
      const minY = this.minY;
      const maxX = this.maxX;
      const maxY = this.maxY;
      this.localBounds.minX = minX;
      this.localBounds.minY = minY;
      this.localBounds.maxX = maxX;
      this.localBounds.maxY = maxY;
      this.boundsRect.set(minX, minY, maxX - minX, maxY - minY);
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
