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

    // Auto-Fuse Magazine (sr_wpn_key): Starfall Volley detonates every stuck repeater bolt at once!
    if (world.hasSkill('sr_wpn_key')) {
      for (let i = 0; i < world.activeEnemyCount; i++) {
        const e = world.enemies[i]!;
        if (e.state !== 'alive' || (e.repeaterBurstTimer ?? 0) <= 0 || (e.repeaterBurstHits ?? 0) <= 0) continue;
        ctx.dealRadialBurst(e.x, e.y, 112, stats.damage * 2.0, 0xfef08a, -1, 210, 140);
        e.repeaterBurstHits = 0;
        e.repeaterBurstTimer = 0;
      }
    }

    // Supernova Seal's golden lance also drops for the reshaped casts, not just the base volley.
    const spawnFinalArrow = (x: number, y: number) => {
      const slotArrow = world.acquireSkyArrow();
      if (!slotArrow) return;
      slotArrow.x = x;
      slotArrow.y = y;
      slotArrow.z = 680;
      slotArrow.vz = -1750;
      slotArrow.radius = 200;
      slotArrow.damage = Math.round(stats.damage * 4.0 * params.damageMult);
      slotArrow.critChance = stats.critChance + 0.4;
      slotArrow.critMultiplier = stats.critMultiplier;
      slotArrow.isFinal = true;
      slotArrow.color = 0xfef08a;
      slotArrow.delay = 0.9;
      slotArrow.slowDuration = params.starfallSlowDuration;
      slotArrow.burnDuration = 0;
      slotArrow.implodePull = mech.supernovaImplode;
    };

    // Curtain Barrage: wide rectangular wall of sky arrows perpendicular to aim marching forward for 3s
    if (params.curtainBarrage) {
      const ang = ctx.aimAngle;
      const dirX = Math.cos(ang);
      const dirY = Math.sin(ang);
      p.curtainTimer = params.curtainDuration;
      p.curtainTickTimer = 0.04;
      p.curtainTickInterval = params.curtainTickInterval;
      p.curtainX = p.x + dirX * 96;
      p.curtainY = p.y + dirY * 96;
      p.curtainDirX = dirX;
      p.curtainDirY = dirY;
      p.curtainWidth = Math.max(300, radius * 1.9) + params.curtainWidthBonus;
      p.curtainDamage = Math.round(stats.damage * 0.55 * params.damageMult);
      p.curtainSlowDuration = params.starfallSlowDuration;
      world.spawnRingParticle(p.curtainX, p.curtainY, 12, 18, 92, 0xfacc15, 0.34, true);
      world.events.push('curtain_barrage', p.curtainX, p.curtainY, 26, dirX, dirY, 1.2, 0xfacc15);
      if (params.finalSupernova) spawnFinalArrow(p.curtainX, p.curtainY);
      return;
    }

    // Orbital Halo: moving ring of sky arrows anchored around Yumi at 220px for 4.5s
    if (params.orbitalHalo) {
      p.orbitalHaloTimer = params.haloDuration;
      p.orbitalHaloTickTimer = 0.04;
      p.orbitalHaloRadius = params.haloRadius;
      p.haloTickInterval = params.haloTickInterval;
      p.haloNodeCount = params.haloNodeCount;
      p.orbitalHaloDamage = Math.round(stats.damage * 0.6 * params.damageMult);
      p.orbitalHaloSlowDuration = params.starfallSlowDuration;
      p.orbitalHaloAngle = p.facingAngle;
      world.spawnRingParticle(p.x, p.y, 12, 24, params.haloRadius, 0xfbbf24, 0.38, true);
      world.events.push('orbital_halo', p.x, p.y, 26, 0, 0, 1.2, 0xfbbf24);
      if (params.finalSupernova) spawnFinalArrow(p.x, p.y);
      return;
    }

    world.spawnTelegraph(targetX, targetY, radius, 1.5, 0x34d399, 'starfall');
    world.spawnRingParticle(targetX, targetY, 6, 18, radius * 1.05, 0x34d399, 0.42, true);
    world.spawnRingParticle(targetX, targetY, 10, radius * 0.85, radius * 0.25, 0xfbbf24, 0.46, true);
    world.events.push('starfall', targetX, targetY, 30, 0, 0, 1, 0xfbbf24);

    // Arrange majority of arrows in a crisp sacred ring around the perimeter,
    // plus an inner crown volley and optional supernova lance dead-center.
    const reserveCenter = params.finalSupernova ? 1 : 0;
    const available = Math.max(1, arrowCount - reserveCenter);
    const outerCount = Math.max(6, Math.round(available * 0.75));
    const innerCount = Math.max(0, available - outerCount);

    let spawned = 0;
    for (let i = 0; i < outerCount; i++) {
      const slotArrow = world.acquireSkyArrow();
      if (!slotArrow) break;
      const a = (i / outerCount) * Math.PI * 2 - Math.PI * 0.5;
      const r = radius * 0.75;
      slotArrow.x = targetX + Math.cos(a) * r;
      slotArrow.y = targetY + Math.sin(a) * r;
      slotArrow.z = 590;
      slotArrow.vz = -1520;
      slotArrow.radius = 65;
      slotArrow.damage = Math.round(stats.damage * 0.9 * params.damageMult);
      slotArrow.critChance = stats.critChance + 0.1;
      slotArrow.critMultiplier = stats.critMultiplier;
      slotArrow.isFinal = false;
      slotArrow.color = params.starfallSlowDuration > 0 ? 0x67e8f9 : i % 2 === 0 ? 0x34d399 : 0xfbbf24;
      slotArrow.delay = 0.1 + i * 0.05;
      slotArrow.slowDuration = params.starfallSlowDuration;
      slotArrow.burnDuration = 0;
      slotArrow.implodePull = false;
      spawned++;
    }

    for (let i = 0; i < innerCount; i++) {
      const slotArrow = world.acquireSkyArrow();
      if (!slotArrow) break;
      const a = (i / Math.max(1, innerCount)) * Math.PI * 2 + 0.35;
      const r = innerCount === 1 ? 0 : radius * 0.3;
      slotArrow.x = targetX + Math.cos(a) * r;
      slotArrow.y = targetY + Math.sin(a) * r;
      slotArrow.z = 620;
      slotArrow.vz = -1600;
      slotArrow.radius = 70;
      slotArrow.damage = Math.round(stats.damage * 1.1 * params.damageMult);
      slotArrow.critChance = stats.critChance + 0.15;
      slotArrow.critMultiplier = stats.critMultiplier;
      slotArrow.isFinal = false;
      slotArrow.color = params.starfallSlowDuration > 0 ? 0x67e8f9 : 0x6ee7b7;
      slotArrow.delay = 0.35 + i * 0.05;
      slotArrow.slowDuration = params.starfallSlowDuration;
      slotArrow.burnDuration = 0;
      slotArrow.implodePull = false;
      spawned++;
    }

    if (params.finalSupernova || spawned === 0) spawnFinalArrow(targetX, targetY);
  },
  onTimeGhostReplay(ctx, x, y, _angle, powerMult) {
    const { world, params, stats } = ctx;
    const count = Math.max(4, Math.round(params.arrowCount * 0.75));
    const r = params.radius * params.radiusMult;
    for (let i = 0; i < count; i++) {
      const sa = world.acquireSkyArrow();
      if (!sa) break;
      const a = world.rng.combat.next() * Math.PI * 2;
      const d = Math.sqrt(world.rng.combat.next()) * r * 0.85;
      sa.x = x + Math.cos(a) * d;
      sa.y = y + Math.sin(a) * d;
      sa.z = 480;
      sa.vz = -1450;
      sa.radius = 60;
      sa.damage = Math.max(16, Math.round(stats.damage * params.damageMult * powerMult * 0.65));
      sa.critChance = stats.critChance;
      sa.critMultiplier = stats.critMultiplier;
      sa.isFinal = i === count - 1;
      sa.color = 0xfbbf24;
      sa.delay = i * 0.045;
      sa.slowDuration = 0.8;
      sa.burnDuration = 0;
      sa.implodePull = false;
    }
  },
};
