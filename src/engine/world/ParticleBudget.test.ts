import { afterEach, describe, expect, it, vi } from 'vitest';
import { EffectSpawner } from './EffectSpawner';
import { POOL_PARTICLES } from './EntityFactories';
import { EntityPools, particleReserveForBudget } from './EntityPools';
import { World } from './World';

function burst(fx: EffectSpawner, count: number): void {
  fx.spawnParticleBurst(0, 0, 10, count, 0xffffff, 10, 90, 2, 4, 0.2, 0.4, 320, 'spark', true);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('particle budget admission', () => {
  it('defaults to the full pool and reserves a quarter (capped) for important cues', () => {
    const pools = new EntityPools();
    expect(pools.getParticleBudget()).toBe(POOL_PARTICLES);
    expect(pools.getParticleReserve()).toBe(96);
    expect(particleReserveForBudget(900)).toBe(96);
    expect(particleReserveForBudget(450)).toBe(96);
    expect(particleReserveForBudget(200)).toBe(50);
    expect(particleReserveForBudget(100)).toBe(25);
    expect(particleReserveForBudget(1)).toBe(1);
    expect(particleReserveForBudget(0)).toBe(0);
    expect(particleReserveForBudget(-3)).toBe(0);
  });

  it('clamps budget input without producing NaN ceilings', () => {
    const pools = new EntityPools();
    expect(pools.setParticleBudget(-5)).toBe(0);
    expect(pools.setParticleBudget(10_000)).toBe(POOL_PARTICLES);
    expect(pools.setParticleBudget(100.9)).toBe(100);
    expect(pools.setParticleBudget(Number.NaN)).toBe(0);
    expect(pools.setParticleBudget(Number.POSITIVE_INFINITY)).toBe(POOL_PARTICLES);
    expect(pools.setParticleBudget(Number.NEGATIVE_INFINITY)).toBe(0);
  });

  it('stops decorative bursts at budget-reserve while rings, lightning and slashes keep spawning', () => {
    const pools = new EntityPools();
    const fx = new EffectSpawner(pools);
    pools.setParticleBudget(100); // reserve 25, decorative ceiling 75

    burst(fx, 200);
    expect(pools.activeParticleCount).toBe(75);

    fx.spawnRingParticle(0, 0, 10, 8, 40, 0xffffff);
    fx.spawnLightningBolt(0, 0, 10, 30, 40, 12);
    fx.spawnSlashLine(0, 0, 10, 0.5, 30, 0xffffff);
    expect(pools.activeParticleCount).toBe(78);

    for (let i = 0; i < 30; i++) fx.spawnRingParticle(0, 0, 10, 8, 40, 0xffffff);
    expect(pools.activeParticleCount).toBe(100);
    expect(pools.availableParticleSlots('important')).toBe(0);
    expect(pools.availableParticleSlots('decorative')).toBe(0);

    // Saturated spawns are no-ops: no counter drift, no recycled live slot.
    burst(fx, 10);
    fx.spawnRingParticle(0, 0, 10, 8, 40, 0xffffff);
    fx.spawnLightningBolt(0, 0, 10, 1, 1, 1);
    fx.spawnSlashLine(0, 0, 10, 0, 10, 0xffffff);
    expect(pools.activeParticleCount).toBe(100);
    expect(pools.acquireParticle('important')).toBeNull();
    expect(pools.acquireParticle('decorative')).toBeNull();
    expect(pools.activeParticleCount).toBe(100);
  });

  it('admits only the fitting prefix of a decorative burst instead of the whole burst or nothing', () => {
    const pools = new EntityPools();
    const fx = new EffectSpawner(pools);
    pools.setParticleBudget(100);

    burst(fx, 73);
    burst(fx, 10);
    expect(pools.activeParticleCount).toBe(75);
  });

  it('never overwrites particle 0 (or any live slot) at hard saturation', () => {
    const pools = new EntityPools();
    const fx = new EffectSpawner(pools);

    burst(fx, 5000);
    expect(pools.activeParticleCount).toBe(POOL_PARTICLES - 96);

    const first = pools.particles[0]!;
    const snapshot = {
      x: first.x,
      y: first.y,
      z: first.z,
      color: first.color,
      kind: first.kind,
      life: first.life,
      active: first.active,
    };

    for (let i = 0; i < 96; i++) fx.spawnRingParticle(5, 5, 5, 4, 30, 0x123456);
    expect(pools.activeParticleCount).toBe(POOL_PARTICLES);

    burst(fx, 50);
    fx.spawnLightningBolt(0, 0, 0, 9, 9, 9);
    fx.spawnSlashLine(0, 0, 0, 0, 10, 0xffffff);
    fx.spawnRingParticle(0, 0, 0, 1, 2, 0xffffff);
    expect(pools.activeParticleCount).toBe(POOL_PARTICLES);

    expect(pools.particles[0]).toBe(first);
    expect({
      x: first.x,
      y: first.y,
      z: first.z,
      color: first.color,
      kind: first.kind,
      life: first.life,
      active: first.active,
    }).toEqual(snapshot);
    const live = pools.particles.slice(0, pools.activeParticleCount);
    expect(new Set(live).size).toBe(pools.activeParticleCount);
    expect(live.every((p) => p.active)).toBe(true);
  });

  it('clears stale lightning endpoints when a swapped slot is reused for other kinds', () => {
    const pools = new EntityPools();
    const fx = new EffectSpawner(pools);

    fx.spawnLightningBolt(0, 0, 10, 50, 60, 70);
    const bolt = pools.particles[0]!;
    expect(bolt).toMatchObject({ kind: 'lightning', tx: 50, ty: 60, tz: 60 });
    burst(fx, 2);
    pools.releaseParticle(0); // bolt swaps to the inactive tail, reused next acquire

    burst(fx, 1);
    expect(bolt.kind).toBe('spark');
    expect(bolt.tx).toBeUndefined();
    expect(bolt.ty).toBeUndefined();
    expect(bolt.tz).toBeUndefined();

    pools.releaseParticle(pools.particles.indexOf(bolt));
    fx.spawnRingParticle(0, 0, 10, 4, 20, 0xffffff);
    expect(bolt.kind).toBe('ring');
    expect(bolt.tx).toBeUndefined();

    pools.releaseParticle(pools.particles.indexOf(bolt));
    fx.spawnLightningBolt(10, 10, 10, 13, 17, 19);
    expect(bolt).toMatchObject({ kind: 'lightning', tx: 3, ty: 7, tz: 9 });
  });

  it('keeps live particles and admission consistent when the budget drops below the live count', () => {
    const pools = new EntityPools();
    const fx = new EffectSpawner(pools);

    burst(fx, 100);
    pools.setParticleBudget(10); // reserve 2, decorative ceiling 8
    expect(pools.activeParticleCount).toBe(100);
    burst(fx, 5);
    fx.spawnRingParticle(0, 0, 10, 4, 20, 0xffffff);
    expect(pools.activeParticleCount).toBe(100);

    while (pools.activeParticleCount > 5) pools.releaseParticle(0);
    burst(fx, 100);
    expect(pools.activeParticleCount).toBe(8);
    fx.spawnRingParticle(0, 0, 10, 4, 20, 0xffffff);
    expect(pools.activeParticleCount).toBe(9);
  });

  it('survives pool reset so the renderer-owned quality cap persists across runs', () => {
    const pools = new EntityPools();
    const fx = new EffectSpawner(pools);
    pools.setParticleBudget(100);
    burst(fx, 20);

    pools.reset();
    expect(pools.getParticleBudget()).toBe(100);
    expect(pools.activeParticleCount).toBe(0);
    burst(fx, 200);
    expect(pools.activeParticleCount).toBe(75);
  });
});

describe('cosmetic randomness isolation', () => {
  it('effect generation never draws from the shared gameplay Math.random stream', () => {
    const pools = new EntityPools();
    const fx = new EffectSpawner(pools);
    pools.setParticleBudget(10);

    const spy = vi.spyOn(Math, 'random');
    burst(fx, 20); // partially rejected below the decorative ceiling
    burst(fx, 20); // fully rejected at saturation
    fx.spawnRingParticle(0, 0, 10, 4, 20, 0xffffff);
    fx.spawnSlashLine(0, 0, 10, 0.5, 20, 0xffffff);
    fx.spawnLightningBolt(0, 0, 10, 5, 5, 5);
    fx.acquireDamageNumber(0, 0, 20, 12, true);
    fx.spawnDecal(0, 0, 30, 0x111111, 'scorch');
    expect(spy).not.toHaveBeenCalled();
  });

  it('is deterministic across spawners, and rejected bursts spend no cosmetic samples', () => {
    const poolsA = new EntityPools();
    const fxA = new EffectSpawner(poolsA);
    const poolsB = new EntityPools();
    const fxB = new EffectSpawner(poolsB);

    poolsA.setParticleBudget(0);
    burst(fxA, 10); // rejected before sampling: must not advance the stream
    poolsA.setParticleBudget(POOL_PARTICLES);
    burst(fxA, 8);
    burst(fxB, 8);

    const fields = (pools: EntityPools) =>
      pools.particles.slice(0, 8).map((p) => [p.vx, p.vy, p.vz, p.size, p.life, p.spin]);
    expect(fields(poolsA)).toEqual(fields(poolsB));
  });
});

describe('World facade', () => {
  it('world.setParticleBudget gates bursts and preserves important cues, across reset', () => {
    const world = new World();
    expect(world.getParticleBudget()).toBe(POOL_PARTICLES);

    world.setParticleBudget(100);
    world.spawnParticleBurst(0, 0, 10, 200, 0xffffff, 10, 90, 2, 4, 0.2, 0.4, 320, 'spark', true);
    expect(world.activeParticleCount).toBe(75);
    world.spawnRingParticle(0, 0, 10, 8, 40, 0xffffff);
    expect(world.activeParticleCount).toBe(76);

    world.setParticleBudget(0);
    world.spawnParticleBurst(0, 0, 10, 5, 0xffffff, 10, 90, 2, 4, 0.2, 0.4, 320, 'spark', true);
    world.spawnRingParticle(0, 0, 10, 8, 40, 0xffffff);
    expect(world.activeParticleCount).toBe(76);

    world.setParticleBudget(100);
    world.reset('kensei');
    expect(world.getParticleBudget()).toBe(100);
    expect(world.activeParticleCount).toBe(0);
  });
});
