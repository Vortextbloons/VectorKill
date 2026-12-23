import { createDamageRequest } from '../../engine/combat/DamagePolicies';
import { applySlowEffect } from '../../engine/combat/StatusEffectSystem';
import type { DamageRequest } from '../types';
import type { AbilityBehavior } from './types';

const peelReq: DamageRequest = createDamageRequest('ability', {
  source: 'ability',
  target: null!,
  baseDamage: 0,
  dirX: 1,
  dirY: 0,
  color: 0x34d399,
});

export const backstepFanBehavior: AbilityBehavior = {
  id: 'backstep_fan',
  onCast(ctx) {
    const { world, params, stats, aimAngle } = ctx;
    const p = world.player;
    const nimbleRank = world.getSkillRank('bf_ab1_1');
    const wideRank = world.getSkillRank('bf_ab1_2a');
    const peelRank = world.getSkillRank('bf_ab1_2b');
    const caltropRank = world.getSkillRank('bf_ab1_3');
    const frostStacks = world.getMutationStacks('fan_frost');
    const pinStacks = world.getMutationStacks('fan_pin');
    const reloadStacks = world.getMutationStacks('fan_reload');

    const dirX = Math.cos(aimAngle);
    const dirY = Math.sin(aimAngle);
    p.facingAngle = aimAngle;
    p.facingX = dirX;
    p.facingY = dirY;

    p.dashDirX = -dirX;
    p.dashDirY = -dirY;
    p.dashDuration = 0.22;
    p.dashTimer = 0.22;
    p.dashSpeed = 760;
    p.dashKind = 'backstep_fan';
    p.dashSlot = ctx.slot;
    p.dashArcHeight = 52;
    p.dashTrailTimer = 0;
    p.invulnTimer = Math.max(p.invulnTimer, 0.28);
    p.attackPoseTimer = 0.24;
    p.attackPoseAngle = aimAngle;
    if (world.skillMechanics.ghostAnchor) {
      p.ghostAnchorTimer = 1.5;
    }

    const count = 5 + wideRank * 2;
    const totalSpread = 0.72 + wideRank * 0.12;
    const dmgBase = stats.damage * (1.2 + nimbleRank * 0.1) * params.damageMult;
    for (let i = 0; i < count; i++) {
      const u = count > 1 ? i / (count - 1) - 0.5 : 0;
      const a = aimAngle + u * totalSpread;
      const proj = ctx.fireProjectile(p.x + dirX * 14, p.y + dirY * 14, 24, a, i, false, true, {
        damage: dmgBase,
        area: stats.area * 1.15,
        radius: 22 * stats.area,
        speed: 1120,
        life: 0.48,
        knockbackXY: 290 * (1 + peelRank * 0.3),
        knockbackZ: 95,
        pierce: 2,
        critChance: stats.critChance + 0.15 + pinStacks * 0.15,
        critMultiplier: stats.critMultiplier,
        procCoeff: 0.55,
        color: frostStacks > 0 ? 0x67e8f9 : 0x34d399,
        coreColor: 0xfef08a,
      });
      if (proj) proj.isBackstepArrow = true;
    }

    const peelRange = 160;
    const peelCount = world.spatialHash.queryRadius(p.x + dirX * 70, p.y + dirY * 70, peelRange, world.queryScratch);
    let hitCount = 0;
    for (let i = 0; i < peelCount; i++) {
      const e = world.queryScratch[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > peelRange) continue;
      const dot = (dx * dirX + dy * dirY) / Math.max(1, dist);
      if (dot < 0.15) continue;
      hitCount++;
      peelReq.target = e;
      peelReq.baseDamage = dmgBase * (0.45 + peelRank * 0.4);
      peelReq.dirX = dirX;
      peelReq.dirY = dirY;
      peelReq.knockbackXY = 420 * (1 + peelRank * 0.6);
      peelReq.knockbackZ = 140;
      peelReq.canCrit = true;
      peelReq.critChance = stats.critChance + 0.2;
      peelReq.critMultiplier = stats.critMultiplier;
      ctx.applyDamage(peelReq);
      if (frostStacks > 0) applySlowEffect(e, 2.0 + frostStacks * 0.5, 0.5);
      if (pinStacks > 0) e.stunTimer = Math.max(e.stunTimer, 0.45 + pinStacks * 0.2);
    }

    if (reloadStacks > 0 && hitCount >= 3) {
      const ab0 = p.abilities[0];
      if (ab0.charges < ab0.maxCharges) {
        ab0.cooldownLeft = Math.max(0.05, ab0.cooldownLeft - 1.5 * reloadStacks);
      }
    }

    if (caltropRank > 0) {
      const cCnt = world.spatialHash.queryRadius(p.x, p.y, 130, world.queryScratch);
      for (let i = 0; i < cCnt; i++) {
        const e = world.queryScratch[i]!;
        if (e.state !== 'alive') continue;
        applySlowEffect(e, 2.5 + caltropRank * 0.75, 0.45);
      }
      world.spawnRingParticle(p.x, p.y, 10, 12, 118, 0x6ee7b7, 0.34, true);
      world.spawnDecal(p.x, p.y, 64, 0x065f46, 'scorch', 3.5, 0.32);
    }

    if (world.hasSkill('bf_ab1_key')) p.weaponCooldownTimer = 0;

    world.spawnRingParticle(p.x + dirX * 16, p.y + dirY * 16, 22, 10, 74, 0x34d399, 0.26, true);
    world.spawnParticleBurst(p.x, p.y, 12, 10, 0x6ee7b7, 80, 220, 1.8, 4, 0.14, 0.28, 90, 'spark', true);
    world.addShake(5.5, -dirX, -dirY);
    world.events.push('backstep_fan', p.x, p.y, 24, dirX, dirY, count, 0x34d399);
  },
  onDashTick(ctx, x, y) {
    const { world } = ctx;
    const frost = world.getMutationStacks('fan_frost') > 0;
    world.spawnParticleBurst(x, y, world.player.z + 10, 2, frost ? 0x67e8f9 : 0x6ee7b7, 25, 80, 1.6, 3.2, 0.12, 0.24, 50, 'spark', true);
  },
  onDashEnd(ctx, x, y) {
    ctx.world.spawnRingParticle(x, y, 8, 8, 42, 0x34d399, 0.22, true);
  },
};
