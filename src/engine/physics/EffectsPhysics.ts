import type { World } from '../world/World';

export function updateParticlesAndEffects(world: World, dt: number): void {
  // Particles
  let i = 0;
  while (i < world.activeParticleCount) {
    const p = world.particles[i]!;
    p.life -= dt;
    if (p.life <= 0) {
      world.releaseParticle(i);
      continue;
    }
    // With GPU particles enabled, decorative kinds keep their spawn
    // x/y/z/vx/vy/vz/angle/alpha and the renderer's vertex shader evaluates
    // their drag/gravity/bounce trajectory from those values. Life is still
    // decremented here with the sim dt, so pause/hitstop/slow-mo freeze & age
    // them identically. Flag off (default/headless) keeps legacy integration
    // below for every kind; ring/lightning/slashLine always take it.
    if (world.gpuParticles &&
      (p.kind === 'spark' || p.kind === 'dust' || p.kind === 'shard' || p.kind === 'ember')) {
      i++;
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vz -= p.gravity * dt;
    p.z += p.vz * dt;
    if (p.z < 0 && p.kind !== 'ring') {
      p.z = 0;
      p.vz *= -0.35;
      p.vx *= 0.72;
      p.vy *= 0.72;
    }
    const dragFactor = Math.pow(p.drag, dt * 60);
    p.vx *= dragFactor;
    p.vy *= dragFactor;
    p.angle += p.spin * dt;
    p.alpha = Math.max(0, p.life / p.maxLife);
    i++;
  }

  // Damage numbers
  i = 0;
  while (i < world.activeDamageNumberCount) {
    const d = world.damageNumbers[i]!;
    d.life -= dt;
    if (d.life <= 0) {
      world.releaseDamageNumber(i);
      continue;
    }
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.vz -= 420 * dt;
    d.z += d.vz * dt;
    d.vx *= Math.pow(0.92, dt * 60);
    d.vy *= Math.pow(0.92, dt * 60);
    i++;
  }

  // Decals
  i = 0;
  while (i < world.activeDecalCount) {
    const dc = world.decals[i]!;
    if (dc.kind !== 'rubble') {
      dc.life -= dt;
      if (dc.life <= 0) {
        world.releaseDecal(i);
        continue;
      }
    }
    i++;
  }

  // Camera shake & flash decay
  if (world.shakeMag > 0.05) {
    world.shakeMag *= Math.exp(-16 * dt);
  } else {
    world.shakeMag = 0;
  }

  if (world.screenFlashAlpha > 0.005) {
    world.screenFlashAlpha *= Math.exp(-10 * dt);
  } else {
    world.screenFlashAlpha = 0;
  }
}
