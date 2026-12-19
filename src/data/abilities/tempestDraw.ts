import type { AbilityBehavior } from './types';

export const tempestDrawBehavior: AbilityBehavior = {
  id: 'tempest_draw',
  onCast(ctx) {
    const { world, params, stats } = ctx;
    const p = world.player;
    const momScale = 1 + p.momentum * 0.45;
    const radius = params.radius * momScale * params.radiusMult;
    const dmg = Math.round(stats.damage * (2.25 + p.momentum * 1.1) * params.damageMult);
    const kbSign = ctx.getKnockbackSign();
    const color = ctx.getAbilityAccentColor(0xf43f5e);

    p.attackPoseTimer = 0.28;
    p.invulnTimer = Math.max(p.invulnTimer, 0.22);
    world.addHitStop(0.036);
    world.addShake(9.5, 0, -1);
    world.addScreenFlash(color, 0.2);
    world.spawnRingParticle(p.x, p.y, 20, 24, radius, color, 0.34, true);
    world.spawnRingParticle(p.x, p.y, 22, 16, radius * 0.72, 0xfef2f2, 0.24, true);
    for (let k = 0; k < 6; k++) {
      world.spawnSlashLine(
        p.x,
        p.y,
        24,
        (k / 6) * Math.PI * 2 + Math.random() * 0.3,
        radius * 0.6,
        color,
        0.22,
      );
    }
    world.events.push('tempest', p.x, p.y, 24, 0, 0, momScale, color);

    const count = world.spatialHash.queryRadius(p.x, p.y, radius, world.queryScratch);
    let killHeals = 0;
    for (let i = 0; i < count; i++) {
      const e = world.queryScratch[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      const isExec = params.executeThreshold > 0 && e.hp / e.maxHp <= params.executeThreshold;
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const dirX = dx / d;
      const dirY = dy / d;

      const res = ctx.applyDamage({
        source: 'ability',
        target: e,
        baseDamage: isExec ? e.hp + 10 : dmg,
        dirX,
        dirY,
        fromPlayer: true,
        canCrit: !isExec,
        critChance: stats.critChance + 0.15,
        critMultiplier: stats.critMultiplier,
        isExecute: isExec,
        forceCritDisplay: isExec,
        knockbackXY: 320 * kbSign,
        knockbackZ: 160,
        color,
        preferredDeathKind: 'bisect',
        applySourceModifiers: false,
        applyTargetModifiers: !isExec,
        triggerOnHitHooks: false,
        triggerOnKillHooks: true,
        triggerPassiveHit: false,
        showDamageNumber: true,
        emitHitVfx: false,
        emitHitEvent: false,
      });
      if (res.killed) killHeals++;
    }

    if (params.healPerKill > 0 && killHeals > 0) {
      const heal = Math.min(params.healCap, killHeals * params.healPerKill);
      p.hp = Math.min(p.maxHp, p.hp + heal);
      world.acquireDamageNumber(p.x, p.y, 56, heal, false, false, true);
    }
  },
};
