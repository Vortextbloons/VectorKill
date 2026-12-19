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
    p.invulnTimer = Math.max(p.invulnTimer, 0.34);
    p.momentum = Math.min(1, p.momentum + 0.3);
    world.recomputeStats();
    ctx.clearDashHits();
    world.spawnRingParticle(p.x, p.y, 14, 14, 64, 0x38bdf8, 0.26, true);
    world.addShake(4.2, p.dashDirX, p.dashDirY);
    world.events.push('dash', p.x, p.y, 20, p.dashDirX, p.dashDirY, 1, 0x38bdf8);
  },
  onDashTick(ctx, x, y, dirX, dirY) {
    const { world, params, stats } = ctx;
    const dmg = Math.round(stats.damage * params.dashDamageMult);
    world.spawnSlashLine(x, y, 24, Math.atan2(dirY, dirX), 36, 0x7dd3fc, 0.14);

    const count = world.spatialHash.queryRadius(x, y, 56, world.queryScratch);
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
        canCrit: false,
        forceCritDisplay: true,
        knockbackXY: 140,
        knockbackZ: 75,
        color: 0x7dd3fc,
        coreColor: 0xe0f2fe,
        preferredDeathKind: 'bisect',
        applySourceModifiers: false,
        applyTargetModifiers: false,
        triggerOnHitHooks: false,
        triggerOnKillHooks: true,
        triggerPassiveHit: false,
        showDamageNumber: true,
        emitHitVfx: false,
        emitHitEvent: false,
      });
      world.spawnSlashLine(e.x, e.y, e.z + 24, Math.atan2(dirY, dirX), 30, 0x7dd3fc, 0.14);
    }
  },
  onDashEnd(ctx, x, y) {
    const { params, stats } = ctx;
    if (params.dashFinishBurstRadius > 0 && params.dashFinishBurstDamageMult > 0) {
      ctx.dealRadialBurst(
        x,
        y,
        params.dashFinishBurstRadius,
        Math.round(stats.damage * params.dashFinishBurstDamageMult),
        0x22d3ee,
        -1,
        210,
        140,
      );
    }
  },
};
