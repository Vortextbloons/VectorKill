import type { AbilityBehavior } from './types';

export const starfallVolleyBehavior: AbilityBehavior = {
  id: 'starfall_volley',
  onCast(ctx) {
    const { world, params, stats, nearest } = ctx;
    const p = world.player;
    const mech = world.skillMechanics;
    const targetX = nearest ? nearest.x : p.x + p.facingX * 260;
    const targetY = nearest ? nearest.y : p.y + p.facingY * 260;
    const radius = params.radius * params.radiusMult;
    const arrowCount = params.arrowCount;

    world.spawnTelegraph(targetX, targetY, radius, 1.35, 0x34d399, 'starfall');
    world.spawnRingParticle(targetX, targetY, 6, 18, radius * 1.05, 0x34d399, 0.42, true);
    world.spawnRingParticle(targetX, targetY, 10, radius * 0.85, radius * 0.25, 0xfbbf24, 0.46, true);
    world.events.push('starfall', targetX, targetY, 30, 0, 0, 1, 0xfbbf24);

    // Arrange majority of arrows in a crisp sacred ring around the perimeter,
    // plus an inner crown volley and optional supernova lance dead-center.
    const reserveCenter = params.finalSupernova ? 1 : 0;
    const available = Math.max(1, arrowCount - reserveCenter);
    const outerCount = Math.max(6, Math.round(available * 0.72));
    const innerCount = Math.max(0, available - outerCount);

    let spawned = 0;
    for (let i = 0; i < outerCount; i++) {
      const slotArrow = world.acquireSkyArrow();
      if (!slotArrow) break;
      const a = (i / outerCount) * Math.PI * 2 - Math.PI * 0.5;
      const r = radius * 0.76;
      slotArrow.x = targetX + Math.cos(a) * r;
      slotArrow.y = targetY + Math.sin(a) * r;
      slotArrow.z = 590;
      slotArrow.vz = -1520;
      slotArrow.radius = 64;
      slotArrow.damage = Math.round(stats.damage * 1.15 * params.damageMult);
      slotArrow.critChance = stats.critChance + 0.1;
      slotArrow.critMultiplier = stats.critMultiplier;
      slotArrow.isFinal = false;
      slotArrow.color = mech.meteorRain ? 0xf97316 : params.starfallSlowDuration > 0 ? 0x67e8f9 : i % 2 === 0 ? 0x34d399 : 0xfbbf24;
      slotArrow.delay = 0.08 + i * 0.055;
      slotArrow.slowDuration = params.starfallSlowDuration;
      slotArrow.burnDuration = mech.meteorRain ? 3.5 : 0;
      slotArrow.implodePull = false;
      spawned++;
    }

    for (let i = 0; i < innerCount; i++) {
      const slotArrow = world.acquireSkyArrow();
      if (!slotArrow) break;
      const a = (i / Math.max(1, innerCount)) * Math.PI * 2 + 0.35;
      const r = innerCount === 1 ? 0 : radius * 0.32;
      slotArrow.x = targetX + Math.cos(a) * r;
      slotArrow.y = targetY + Math.sin(a) * r;
      slotArrow.z = 620;
      slotArrow.vz = -1600;
      slotArrow.radius = mech.meteorRain ? 88 : 70;
      slotArrow.damage = Math.round(stats.damage * (mech.meteorRain ? 1.55 : 1.3) * params.damageMult);
      slotArrow.critChance = stats.critChance + 0.14;
      slotArrow.critMultiplier = stats.critMultiplier;
      slotArrow.isFinal = false;
      slotArrow.color = mech.meteorRain ? 0xf97316 : params.starfallSlowDuration > 0 ? 0x67e8f9 : 0x6ee7b7;
      slotArrow.delay = 0.34 + i * 0.065;
      slotArrow.slowDuration = params.starfallSlowDuration;
      slotArrow.burnDuration = mech.meteorRain ? 3.5 : 0;
      slotArrow.implodePull = false;
      spawned++;
    }

    if (params.finalSupernova || spawned === 0) {
      const slotArrow = world.acquireSkyArrow();
      if (slotArrow) {
        slotArrow.x = targetX;
        slotArrow.y = targetY;
        slotArrow.z = 680;
        slotArrow.vz = -1750;
        slotArrow.radius = 175;
        slotArrow.damage = Math.round(stats.damage * 3.4 * params.damageMult);
        slotArrow.critChance = stats.critChance + 0.42;
        slotArrow.critMultiplier = stats.critMultiplier;
        slotArrow.isFinal = true;
        slotArrow.color = 0xfef08a;
        slotArrow.delay = 0.88;
        slotArrow.slowDuration = params.starfallSlowDuration;
        slotArrow.burnDuration = mech.meteorRain ? 4.0 : 0;
        slotArrow.implodePull = mech.supernovaImplode;
      }
    }
  },
};
