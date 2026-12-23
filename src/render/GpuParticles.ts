import type { Particle } from '../data/types';
import { ISO_SCALE_X, ISO_SCALE_Y } from './IsoMath';

/**
 * GPU-driven decorative particles (spark/dust/shard/ember).
 *
 * When the engine-owned `world.gpuParticles` flag is on, EffectsPhysics ages
 * decorative kinds by life only and leaves their spawn x/y/z/vx/vy/vz/angle/
 * alpha untouched; VfxRenderer packs those constants plus age into instanced
 * attributes each frame. The vertex shader evaluates a continuous-time
 * ballistic approximation of the legacy stepwise integrator — exponential
 * drag (60*log(drag)), gravity, z=0 bounce (vz *= -0.35, vx/vy *= 0.72) —
 * plus isometric projection and per-kind stretch/rotation/fade; the fragment
 * shader draws disc/streak/diamond silhouettes analytically. Constants match
 * the legacy integrator, but continuous integration differs from discrete
 * Euler steps by up to ~one step of travel (a few world units, sub-perceptual
 * at these lifetimes). One instanced draw per blend layer replaces two
 * 900-sprite Pixi pools. Ring/slashLine/lightning stay on the CPU batch path.
 * Flag off (default/headless, or ?gpuParticles=0) restores the legacy CPU
 * integrator and SpritePool rendering byte-for-byte.
 */

export type GpuParticleKind = 'spark' | 'dust' | 'shard' | 'ember';

export function isGpuParticleKind(kind: Particle['kind']): kind is GpuParticleKind {
  return kind === 'spark' || kind === 'dust' || kind === 'shard' || kind === 'ember';
}

const KIND_CODES: Record<GpuParticleKind, number> = { dust: 0, spark: 1, shard: 2, ember: 3 };

/** Interleaved-by-attribute instance storage: five vec4 streams per particle. */
export interface GpuParticleArrays {
  pos0: Float32Array;
  vel: Float32Array;
  misc: Float32Array;
  col: Float32Array;
  misc2: Float32Array;
}

export function createGpuParticleArrays(capacity: number): GpuParticleArrays {
  return {
    pos0: new Float32Array(capacity * 4),
    vel: new Float32Array(capacity * 4),
    misc: new Float32Array(capacity * 4),
    col: new Float32Array(capacity * 4),
    misc2: new Float32Array(capacity * 4),
  };
}

/** Writes one particle's spawn constants (x/y/z are spawn state while GPU-flagged) + age at `index`. */
export function packGpuParticle(
  arrays: GpuParticleArrays, index: number, p: Particle, age: number,
): void {
  const o = index * 4;
  arrays.pos0[o] = p.x;
  arrays.pos0[o + 1] = p.y;
  arrays.pos0[o + 2] = p.z;
  arrays.pos0[o + 3] = p.vz;
  arrays.vel[o] = p.vx;
  arrays.vel[o + 1] = p.vy;
  arrays.vel[o + 2] = p.gravity;
  arrays.vel[o + 3] = p.drag;
  arrays.misc[o] = age;
  arrays.misc[o + 1] = p.maxLife;
  arrays.misc[o + 2] = p.size;
  arrays.misc[o + 3] = p.endSize;
  arrays.col[o] = ((p.color >> 16) & 255) / 255;
  arrays.col[o + 1] = ((p.color >> 8) & 255) / 255;
  arrays.col[o + 2] = (p.color & 255) / 255;
  arrays.col[o + 3] = p.alpha;
  arrays.misc2[o] = p.angle;
  arrays.misc2[o + 1] = p.spin;
  arrays.misc2[o + 2] = KIND_CODES[p.kind as GpuParticleKind] ?? 1;
  arrays.misc2[o + 3] = 0;
}

// --- Shaders (GLSL + WGSL twins; same global-uniform contract as BatchedVfxMesh) ---

export const GPU_PARTICLE_GL_VERTEX = `#version 300 es
in vec2 aCorner;
in vec4 aPos0;
in vec4 aVel;
in vec4 aMisc;
in vec4 aCol;
in vec4 aMisc2;
out vec4 vColor;
out vec2 vLocal;
out float vKind;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform vec4 uWorldColorAlpha;
uniform vec2 uResolution;
uniform mat3 uTransformMatrix;
uniform vec4 uColor;
uniform float uRound;
float decayIntegral(float lam, float t) {
  float x = lam * t;
  if (abs(x) < 1e-4) return t * (1.0 + x * 0.5);
  return (exp(x) - 1.0) / lam;
}
void main(void) {
  float age = clamp(aMisc.x, 0.0, aMisc.y);
  float lifeT = age / max(aMisc.y, 1e-4);
  float grav = aVel.z;
  float lam = 60.0 * log(max(aVel.w, 1e-5));
  vec2 pos = aPos0.xy;
  float segZ = aPos0.z;
  vec2 vxy = aVel.xy;
  float vz = aPos0.w;
  float rest = age;
  for (int i = 0; i < 4; i++) {
    if (rest <= 0.0 || (segZ <= 0.0 && vz == 0.0)) break;
    float tHit = 1e30;
    if (grav > 1e-6) {
      float disc = vz * vz + 2.0 * grav * segZ;
      tHit = (vz + sqrt(max(disc, 0.0))) / grav;
    } else if (grav < -1e-6) {
      float disc = vz * vz + 2.0 * grav * segZ;
      if (disc >= 0.0) {
        float sq = sqrt(disc);
        float r1 = (vz + sq) / grav;
        float r2 = (vz - sq) / grav;
        if (r1 > 1e-5 && vz - grav * r1 < 0.0) tHit = min(tHit, r1);
        if (r2 > 1e-5 && vz - grav * r2 < 0.0) tHit = min(tHit, r2);
      }
    } else if (vz < -1e-6) {
      tHit = segZ / -vz;
    }
    if (tHit < rest) {
      pos += vxy * decayIntegral(lam, tHit);
      vxy *= exp(lam * tHit) * 0.72;
      vz = -0.35 * (vz - grav * tHit);
      segZ = 0.0;
      rest -= tHit;
    } else {
      break;
    }
  }
  pos += vxy * decayIntegral(lam, rest);
  vec2 velNow = vxy * exp(lam * rest);
  float vzNow = vz - grav * rest;
  float z = segZ + vz * rest - 0.5 * grav * rest * rest;
  if (z < 0.0) {
    z = 0.0;
    vzNow = 0.0;
  }
  float ang = aMisc2.x + aMisc2.y * age;
  float size = mix(aMisc.z, aMisc.w, lifeT);
  vec2 quad = vec2(2.0);
  float rot = 0.0;
  float alphaMul = 1.0;
  float kind = aMisc2.z;
  if (kind < 0.5) {
    float expand = aMisc.z + aMisc.z * 1.1 * pow(lifeT, 0.65);
    quad = vec2(expand * 2.15, expand * 1.32);
    alphaMul = 0.44;
  } else if (kind < 1.5) {
    float dx = (velNow.x - velNow.y) * 0.032;
    float dy = (velNow.x + velNow.y) * 0.016 - vzNow * 0.024;
    float wdt = max(1.5, size * 1.18);
    quad = vec2(2.2 * length(vec2(dx, dy)) + wdt, wdt);
    rot = atan(dy, dx);
  } else if (kind < 2.5) {
    float r = max(1.8, size * 1.12);
    quad = vec2(r * 4.2, r * 1.48);
    rot = ang;
    alphaMul = 0.96;
  } else {
    float flicker = 0.72 + sin(age * 30.0 + ang * 5.0) * 0.28;
    float r = max(1.4, size * 1.42);
    quad = vec2(r * 1.7, r * 2.25);
    alphaMul = flicker;
  }
  float cs = cos(rot);
  float sn = sin(rot);
  vec2 corner = aCorner * quad;
  vec2 off = vec2(corner.x * cs - corner.y * sn, corner.x * sn + corner.y * cs);
  vec2 center = vec2((pos.x - pos.y) * ${ISO_SCALE_X}, (pos.x + pos.y) * ${ISO_SCALE_Y} - z);
  vec2 local = center + off;
  float alpha = aCol.a * (1.0 - lifeT) * alphaMul;
  vec4 color = vec4(aCol.rgb * alpha, alpha);
  color *= uColor;
  color *= uWorldColorAlpha;
  vColor = color;
  vLocal = aCorner;
  vKind = kind;
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  vec3 p3 = mvp * vec3(local, 1.0);
  gl_Position = vec4(p3.xy, 0.0, 1.0);
}`;

export const GPU_PARTICLE_GL_FRAGMENT = `#version 300 es
precision highp float;
in vec4 vColor;
in vec2 vLocal;
in float vKind;
out vec4 finalColor;
void main(void) {
  float shape = 1.0;
  vec3 rgb = vColor.rgb;
  if (vKind < 0.5) {
    float d = length(vLocal * 2.0);
    shape = 1.0 - smoothstep(0.55, 1.0, d);
  } else if (vKind < 1.5) {
    vec2 px = vec2(vLocal.x * 32.0, vLocal.y * 8.0);
    vec2 b = vec2(12.0, 0.0);
    vec2 d2 = abs(px) - b;
    float sdf = length(max(d2, 0.0)) + min(max(d2.x, d2.y), 0.0) - 4.0;
    shape = 1.0 - smoothstep(-0.75, 0.55, sdf);
    float hot = 1.0 - smoothstep(-2.4, 0.4, sdf);
    rgb = mix(rgb, vec3(vColor.a), hot * 0.48);
  } else {
    float m = abs(vLocal.x) + abs(vLocal.y);
    shape = 1.0 - smoothstep(0.42, 0.5, m);
    float hot = 1.0 - smoothstep(0.08, 0.28, m);
    rgb = mix(rgb, vec3(vColor.a), hot * 0.4);
  }
  finalColor = vec4(rgb * shape, vColor.a * shape);
}`;

export const GPU_PARTICLE_WGSL_VERTEX = `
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
    @location(1) local: vec2<f32>,
    @location(2) kind: f32,
}

fn decayIntegral(lam: f32, t: f32) -> f32 {
    let x = lam * t;
    if (abs(x) < 0.0001) {
        return t * (1.0 + x * 0.5);
    }
    return (exp(x) - 1.0) / lam;
}

@vertex
fn main(
    @location(0) aCorner: vec2<f32>,
    @location(1) aPos0: vec4<f32>,
    @location(2) aVel: vec4<f32>,
    @location(3) aMisc: vec4<f32>,
    @location(4) aCol: vec4<f32>,
    @location(5) aMisc2: vec4<f32>,
) -> VSOutput {
    var output: VSOutput;
    let age = clamp(aMisc.x, 0.0, aMisc.y);
    let lifeT = age / max(aMisc.y, 0.0001);
    let grav = aVel.z;
    let lam = 60.0 * log(max(aVel.w, 0.00001));
    var pos = aPos0.xy;
    var segZ = aPos0.z;
    var vxy = aVel.xy;
    var vz = aPos0.w;
    var rest = age;
    for (var i: i32 = 0; i < 4; i++) {
        if (rest <= 0.0 || (segZ <= 0.0 && vz == 0.0)) {
            break;
        }
        var tHit = 1e30;
        if (grav > 0.000001) {
            let disc = vz * vz + 2.0 * grav * segZ;
            tHit = (vz + sqrt(max(disc, 0.0))) / grav;
        } else if (grav < -0.000001) {
            let disc = vz * vz + 2.0 * grav * segZ;
            if (disc >= 0.0) {
                let sq = sqrt(disc);
                let r1 = (vz + sq) / grav;
                let r2 = (vz - sq) / grav;
                if (r1 > 0.00001 && vz - grav * r1 < 0.0) {
                    tHit = min(tHit, r1);
                }
                if (r2 > 0.00001 && vz - grav * r2 < 0.0) {
                    tHit = min(tHit, r2);
                }
            }
        } else if (vz < -0.000001) {
            tHit = segZ / -vz;
        }
        if (tHit < rest) {
            pos += vxy * decayIntegral(lam, tHit);
            vxy *= exp(lam * tHit) * 0.72;
            vz = -0.35 * (vz - grav * tHit);
            segZ = 0.0;
            rest -= tHit;
        } else {
            break;
        }
    }
    pos += vxy * decayIntegral(lam, rest);
    let velNow = vxy * exp(lam * rest);
    var vzNow = vz - grav * rest;
    var z = segZ + vz * rest - 0.5 * grav * rest * rest;
    if (z < 0.0) {
        z = 0.0;
        vzNow = 0.0;
    }
    let ang = aMisc2.x + aMisc2.y * age;
    let size = mix(aMisc.z, aMisc.w, lifeT);
    var quad = vec2<f32>(2.0);
    var rot = 0.0;
    var alphaMul = 1.0;
    let kind = aMisc2.z;
    if (kind < 0.5) {
        let expand = aMisc.z + aMisc.z * 1.1 * pow(lifeT, 0.65);
        quad = vec2<f32>(expand * 2.15, expand * 1.32);
        alphaMul = 0.44;
    } else if (kind < 1.5) {
        let dx = (velNow.x - velNow.y) * 0.032;
        let dy = (velNow.x + velNow.y) * 0.016 - vzNow * 0.024;
        let wdt = max(1.5, size * 1.18);
        quad = vec2<f32>(2.2 * length(vec2<f32>(dx, dy)) + wdt, wdt);
        rot = atan2(dy, dx);
    } else if (kind < 2.5) {
        let r = max(1.8, size * 1.12);
        quad = vec2<f32>(r * 4.2, r * 1.48);
        rot = ang;
        alphaMul = 0.96;
    } else {
        let flicker = 0.72 + sin(age * 30.0 + ang * 5.0) * 0.28;
        let r = max(1.4, size * 1.42);
        quad = vec2<f32>(r * 1.7, r * 2.25);
        alphaMul = flicker;
    }
    let cs = cos(rot);
    let sn = sin(rot);
    let corner = aCorner * quad;
    let off = vec2<f32>(corner.x * cs - corner.y * sn, corner.x * sn + corner.y * cs);
    let center = vec2<f32>((pos.x - pos.y) * ${ISO_SCALE_X}, (pos.x + pos.y) * ${ISO_SCALE_Y} - z);
    let local = center + off;
    let alpha = aCol.a * (1.0 - lifeT) * alphaMul;
    var color = vec4<f32>(aCol.rgb * alpha, alpha);
    color *= localUniforms.uColor;
    color *= globalUniforms.uWorldColorAlpha;
    _ = localUniforms.uRound;
    _ = globalUniforms.uResolution;
    output.color = color;
    output.local = aCorner;
    output.kind = kind;
    let mvp = globalUniforms.uProjectionMatrix * globalUniforms.uWorldTransformMatrix * localUniforms.uTransformMatrix;
    output.position = vec4<f32>((mvp * vec3<f32>(local, 1.0)).xy, 0.0, 1.0);
    return output;
}`;

export const GPU_PARTICLE_WGSL_FRAGMENT = `
struct FSInput {
    @location(0) color: vec4<f32>,
    @location(1) local: vec2<f32>,
    @location(2) kind: f32,
}

@fragment
fn main(input: FSInput) -> @location(0) vec4<f32> {
    var shape = 1.0;
    var rgb = input.color.rgb;
    if (input.kind < 0.5) {
        let d = length(input.local * 2.0);
        shape = 1.0 - smoothstep(0.55, 1.0, d);
    } else if (input.kind < 1.5) {
        let px = vec2<f32>(input.local.x * 32.0, input.local.y * 8.0);
        let b = vec2<f32>(12.0, 0.0);
        let d2 = abs(px) - b;
        let sdf = length(max(d2, vec2<f32>(0.0))) + min(max(d2.x, d2.y), 0.0) - 4.0;
        shape = 1.0 - smoothstep(-0.75, 0.55, sdf);
        let hot = 1.0 - smoothstep(-2.4, 0.4, sdf);
        rgb = mix(rgb, vec3<f32>(input.color.a), hot * 0.48);
    } else {
        let m = abs(input.local.x) + abs(input.local.y);
        shape = 1.0 - smoothstep(0.42, 0.5, m);
        let hot = 1.0 - smoothstep(0.08, 0.28, m);
        rgb = mix(rgb, vec3<f32>(input.color.a), hot * 0.4);
    }
    return vec4<f32>(rgb * shape, input.color.a * shape);
}`;

