import type { AbilityBehavior } from './types';

export const galeStepBehavior: AbilityBehavior = {
  id: 'gale_step',
  onCast(ctx) {
    const { world, params } = ctx;
    const p = world.player;
    const dx = Math.hypot(p.vx, p.vy) > 25 ? p.vx : p.facingX;
    const dy = Math.hypot(p.vx, p.vy) > 25 ? p.vy : p.facingY;
    const len = Math.hypot(dx, dy) || 1;
    p.dashDirX = dx / len;
    p.dashDirY = dy / len;
    p.dashDuration = params.dashDuration;
    p.dashTimer = p.dashDuration;
    p.dashSpeed = params.dashSpeed * params.dashDistanceMult;
    p.dashKind = 'gale_step';
    p.dashSlot = ctx.slot;
    p.dashTrailTimer = 0;
    // I-frames cover the full dash window plus a brief grace tail (evade timing!)
    p.invulnTimer = Math.max(p.invulnTimer, params.dashDuration + 0.04);
    p.momentum = Math.min(1, p.momentum + params.dashMomentumGain);
    world.recomputeStats();
    ctx.clearDashHits();
    world.spawnRingParticle(p.x, p.y, 12, 14, 78, 0x38bdf8, 0.24, true);
    world.spawnParticleBurst(p.x, p.y, 18, 8, 0x7dd3fc, 80, 220, 2, 4.5, 0.14, 0.28, 60, 'spark', true);
    world.addShake(4.2, p.dashDirX, p.dashDirY);
    world.events.push('dash', p.x, p.y, 20, p.dashDirX, p.dashDirY, 1, 0x38bdf8);
  },
  onDashTick(ctx, x, y, dirX, dirY) {
    const { world, params, stats } = ctx;
    const dmg = Math.round(stats.damage * params.dashDamageMult);
    const ang = Math.atan2(dirY, dirX);
    world.spawnSlashLine(x, y, 22, ang, 46, 0x7dd3fc, 0.16);
    world.spawnSlashLine(x, y, 20, ang + Math.PI * 0.32, 30, 0x38bdf8, 0.13);
    world.spawnParticleBurst(x, y, 16, 2, 0xbae6fd, 40, 120, 1.5, 3, 0.1, 0.22, 40, 'spark', true);

    if (params.dashWakeEcho) {
      const wake = world.acquireDelayedSlash();
      if (wake) {
        wake.timer = 0.22;
        wake.x = x;
        wake.y = y;
        wake.z = 22;
        wake.angle = ang;
        wake.kind = world.weapon.kind;
        wake.damage = stats.damage * 0.55;
        wake.area = stats.area * 0.85;
        wake.radius = world.weapon.projectile.radius * wake.area;
        wake.speed = stats.projectileSpeed * 0.85;
        wake.life = stats.duration * 0.85;
        wake.knockbackXY = stats.knockbackXY * 0.6;
        wake.knockbackZ = stats.knockbackZ * 0.6;
        wake.pierce = stats.pierce;
        wake.critChance = stats.critChance;
        wake.critMultiplier = stats.critMultiplier;
        wake.swingIndex = 0;
        wake.vacuumMode = false;
        wake.impactPopMode = false;
        wake.orbitActive = false;
      }
    }

    // Wider slicing AoE corridor along the dash wake
    const count = world.spatialHash.queryRadius(x, y, 72, world.queryScratch);
    for (let i = 0; i < count; i++) {
      const e = world.queryScratch[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      if (ctx.hasDashHit(e.id)) continue;
      ctx.recordDashHit(e.id);
      ctx.applyDamage({
        source: 'ability',
        target: e,
        baseDamage: dmg,
        dirX,
        dirY,
        fromPlayer: true,
        canCrit: true,
        critChance: stats.critChance,
        critMultiplier: stats.critMultiplier,
        knockbackXY: 165,
        knockbackZ: 90,
        color: 0x7dd3fc,
        coreColor: 0xe0f2fe,
        preferredDeathKind: 'bisect',
        applySourceModifiers: false,
        applyTargetModifiers: true,
        triggerOnHitHooks: false,
        triggerOnKillHooks: true,
        triggerPassiveHit: false,
        showDamageNumber: true,
        emitHitVfx: false,
        emitHitEvent: false,
      });
      world.spawnSlashLine(e.x, e.y, e.z + 24, ang, 34, 0x7dd3fc, 0.16);
    }
  },
  onDashEnd(ctx, x, y) {
    const { world, params, stats } = ctx;
    if (params.dashFinishBurstRadius > 0 && params.dashFinishBurstDamageMult > 0) {
      const burstR = params.dashFinishBurstRadius;
      const color = ctx.getAbilityAccentColor(0x22d3ee);
      const kbSign = ctx.getKnockbackSign();
      world.spawnRingParticle(x, y, 16, 12, burstR, color, 0.3, true);
      world.spawnRingParticle(x, y, 18, 8, burstR * 0.65, 0xe0f2fe, 0.22, true);
      for (let k = 0; k < 4; k++) {
        world.spawnSlashLine(x, y, 22, k * (Math.PI * 0.5) + 0.35, burstR * 0.55, color, 0.18);
      }
      world.spawnParticleBurst(x, y, 18, 10, color, 90, 260, 2, 4.5, 0.14, 0.3, 120, 'spark', true);
      world.events.push('gale_burst', x, y, 18, 0, 0, 1, color);
      ctx.dealRadialBurst(
        x,
        y,
        burstR,
        Math.round(stats.damage * params.dashFinishBurstDamageMult),
        color,
        -1,
        215 * kbSign,
        130,
        true,
      );
    }
  },
};
