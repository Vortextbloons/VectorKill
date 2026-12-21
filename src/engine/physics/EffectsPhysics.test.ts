import { describe, expect, it } from 'vitest';
import { updateParticlesAndEffects } from './EffectsPhysics';
import { createParticleSlot } from '../world/EntityFactories';
import type { Particle } from '../../data/types';
import type { World } from '../world/World';

/** Minimal World stub: pools as plain arrays with swap-release, as EntityPools does. */
function fakeWorld(particles: Particle[], gpuParticles = false): World {
  const w = {
    particles: [...particles],
    activeParticleCount: particles.length,
    gpuParticles,
    damageNumbers: [],
    activeDamageNumberCount: 0,
    decals: [],
    activeDecalCount: 0,
    shakeMag: 0,
    screenFlashAlpha: 0,
    releaseParticle(index: number) {
      const last = --w.activeParticleCount;
      const tmp = w.particles[index]!;
      w.particles[index] = w.particles[last]!;
      w.particles[last] = tmp;
    },
    releaseDamageNumber() {},
    releaseDecal() {},
  };
  return w as unknown as World;
}

function makeParticle(kind: Particle['kind']): Particle {
  const p = createParticleSlot();
  p.active = true;
  p.kind = kind;
  p.x = 10;
  p.y = 20;
  p.z = 30;
  p.vx = 100;
  p.vy = -50;
  p.vz = 80;
  p.gravity = 320;
  p.drag = 0.9;
  p.life = 0.3;
  p.maxLife = 0.3;
  p.alpha = 1;
  p.angle = 0.7;
  p.spin = 5;
  return p;
}

describe('updateParticlesAndEffects', () => {
  it('keeps spawn state frozen for decorative kinds when GPU particles are on', () => {
    for (const kind of ['spark', 'dust', 'shard', 'ember'] as const) {
      const p = makeParticle(kind);
      const world = fakeWorld([p], true);
      updateParticlesAndEffects(world, 0.1);
      expect(p.life, kind).toBeCloseTo(0.2, 6);
      expect([p.x, p.y, p.z], kind).toEqual([10, 20, 30]);
      expect([p.vx, p.vy, p.vz], kind).toEqual([100, -50, 80]);
      expect(p.angle, kind).toBe(0.7);
      expect(p.alpha, kind).toBe(1);
      expect(world.activeParticleCount, kind).toBe(1);
    }
  });

  it('integrates decorative kinds on the legacy CPU path when the flag is off (default)', () => {
    const p = makeParticle('spark');
    const world = fakeWorld([p]);
    updateParticlesAndEffects(world, 0.1);
    expect(p.life).toBeCloseTo(0.2, 6);
    expect(p.x).toBeCloseTo(20, 6);
    expect(p.y).toBeCloseTo(15, 6);
    expect(p.alpha).toBeCloseTo(0.2 / 0.3, 6);
    expect(p.angle).toBeCloseTo(0.7 + 5 * 0.1, 6);
  });

  it('still integrates important kinds on the CPU path when GPU particles are on', () => {
    const p = makeParticle('ring');
    const world = fakeWorld([p], true);
    updateParticlesAndEffects(world, 0.1);
    expect(p.life).toBeCloseTo(0.2, 6);
    expect(p.x).toBeCloseTo(20, 6);
    expect(p.alpha).toBeCloseTo(0.2 / 0.3, 6);
  });

  it('releases decorative particles when their life expires under either flag', () => {
    for (const gpu of [false, true]) {
      const p = makeParticle('spark');
      p.life = 0.05;
      const world = fakeWorld([p], gpu);
      updateParticlesAndEffects(world, 0.1);
      expect(world.activeParticleCount).toBe(0);
    }
  });
});
