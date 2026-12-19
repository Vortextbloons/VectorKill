import type { AbilityBehavior } from './types';

export const tempestDrawBehavior: AbilityBehavior = {
  id: 'tempest_draw',
  onCast(ctx) {
    const { world, params, stats } = ctx;
    const p = world.player;
    const mech = world.skillMechanics;
    const momScale = 1 + p.momentum * 0.45;
    const radius = params.radius * momScale * params.radiusMult;
    const lowHpBonus = mech.bloodLotus ? 1 + (1 - p.hp / Math.max(1, p.maxHp)) * 0.65 : 1;
    const dmg = Math.round(stats.damage * (2.25 + p.momentum * 1.1) * params.damageMult * lowHpBonus);
    const kbSign = mech.stormEye ? -1 : ctx.getKnockbackSign();
    const color = ctx.getAbilityAccentColor(0xf43f5e);
    p.tempestEchoWindowTimer = 3.5;

    p.attackPoseTimer = 0.3;
    p.invulnTimer = Math.max(p.invulnTimer, 0.22);
    world.addHitStop(0.04);
    world.addShake(10.5, 0, -1);
    world.addScreenFlash(color, 0.22);
    world.spawnDecal(p.x, p.y, radius * 0.68, color, 'scorch', 6.5, 0.24);
    world.spawnRingParticle(p.x, p.y, 18, 28, radius * 1.04, color, 0.38, true);
    world.spawnRingParticle(p.x, p.y, 24, 18, radius * 0.78, 0xfef2f2, 0.26, true);
    world.spawnRingParticle(p.x, p.y, 10, radius * 0.9, radius * 0.35, color, 0.28, true);
    for (let k = 0; k < 10; k++) {
      world.spawnSlashLine(
        p.x,
        p.y,
        22 + (k % 3) * 4,
        (k / 10) * Math.PI * 2 + Math.random() * 0.18,
        radius * (0.58 + (k % 2) * 0.18),
        k % 2 === 0 ? color : 0xffffff,
        0.24,
      );
    }
    world.spawnParticleBurst(p.x, p.y, 22, 18, color, 140, 340, 2, 5, 0.16, 0.38, 120, 'spark', true);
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

    // Chain Draw (E <-> SPACE): 3+ kills inside Tempest refunds 25% E CD & restores 1 Gale Step charge!
    if (mech.chainDraw && killHeals >= 3) {
      const ab0 = p.abilities[0];
      const ab1 = p.abilities[1];
      if (ab0.charges < ab0.maxCharges) {
        ab0.charges++;
        ab0.cooldownLeft = ab0.charges < ab0.maxCharges ? ab0.cooldownMax : 0;
      }
      if (ab1.charges < ab1.maxCharges) {
        ab1.cooldownLeft = Math.max(0.1, ab1.cooldownLeft * 0.75);
      }
      world.spawnRingParticle(p.x, p.y, 20, 14, 72, 0x38bdf8, 0.28, true);
    }

    // Judgment Cut Keystone: marks every hit foe and schedules a delayed second execution ring!
    if (mech.judgmentCut) {
      p.judgmentTimer = 0.38;
      p.judgmentX = p.x;
      p.judgmentY = p.y;
      p.judgmentRadius = radius * 1.1;
      p.judgmentDamage = Math.round(dmg * 0.9);
      world.spawnTelegraph(p.x, p.y, radius * 1.1, 0.38, 0xf43f5e, 'snare_ring');
    }

    if (params.tempestDoubleRing) {
      const echoRadius = radius * 1.12;
      const echoDmg = Math.round(dmg * 0.72);
      world.spawnRingParticle(p.x, p.y, 20, 20, echoRadius, 0xfef2f2, 0.44, true);
      world.spawnRingParticle(p.x, p.y, 16, echoRadius * 0.9, 18, color, 0.36, true);
      ctx.dealRadialBurst(p.x, p.y, echoRadius, echoDmg, color, -1, 240 * kbSign, 110, true);
    }
  },
};
