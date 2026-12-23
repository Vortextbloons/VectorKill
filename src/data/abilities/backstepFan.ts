import { createDamageRequest } from '../../engine/combat/DamagePolicies';
import { snapWireAnchor } from '../../engine/combat/mechanics/altWorldEntities';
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
  tryRecast(ctx) {
    const p = ctx.world.player;
    if ((p.wireAnchorTargetId ?? 0) > 0 && (p.wireAnchorTimer ?? 0) > 0) {
      // Early recast triggers Wire Anchor snap-launch without spending a charge!
      return snapWireAnchor(ctx.world as never, null, (x, y, r, dmg, col, excludeId, kbXY, kbZ) => {
        ctx.dealRadialBurst(x, y, r, dmg, col, excludeId, kbXY, kbZ);
      });
    }
    return false;
  },
  onCast(ctx) {
    const { world, params, stats, aimAngle } = ctx;
    const p = world.player;
    const nimbleRank = world.getSkillRank('bf_ab1_1');
    const wideRank = world.getSkillRank('bf_ab1_2a');
    const peelRank = world.getSkillRank('bf_ab1_2b');
    const briarRank = world.getSkillRank('bf_ab1_3');
    const frostStacks = world.getMutationStacks('fan_frost');
    const anchorStacks = world.getMutationStacks('wire_anchor');
    const surfStacks = world.getMutationStacks('fan_reload');
    const hasPendulum = world.hasSkill('bf_ab1_key');

    const isDoubleFlip = hasPendulum && !!p.pendulumStep;
    p.pendulumStep = hasPendulum ? !p.pendulumStep : false;

    const dirX = Math.cos(aimAngle);
    const dirY = Math.sin(aimAngle);
    p.facingAngle = aimAngle;
    p.facingX = dirX;
    p.facingY = dirY;

    const startX = p.x;
    const startY = p.y;
    p.dashDirX = -dirX;
    p.dashDirY = -dirY;
    p.dashDuration = isDoubleFlip ? 0.28 : 0.22;
    p.dashTimer = p.dashDuration;
    p.dashSpeed = surfStacks > 0 ? 860 : 760;
    p.dashKind = 'backstep_fan';
    p.dashSlot = ctx.slot;
    p.dashArcHeight = isDoubleFlip ? 92 : 52;
    p.dashTrailTimer = 0;
    p.invulnTimer = Math.max(p.invulnTimer, p.dashDuration + 0.08);
    p.attackPoseTimer = 0.24;
    p.attackPoseAngle = aimAngle;
    if (world.skillMechanics.ghostAnchor) {
      p.ghostAnchorTimer = 1.5;
    }

    // Shatter Vault (fan_frost): leave a brittle shoot-through frost pane in front of Yumi!
    if (frostStacks > 0) {
      world.spawnFrostPane(
        startX + dirX * 58,
        startY + dirY * 58,
        aimAngle,
        74,
        2.5,
        Math.max(12, Math.round(stats.damage * (0.95 + frostStacks * 0.2))),
      );
    }

    const count = 5 + wideRank * 2;
    const totalSpread = 0.72 + wideRank * 0.12;
    const dmgBase = stats.damage * (1.2 + nimbleRank * 0.1) * params.damageMult;
    const sides = isDoubleFlip ? [0, Math.PI] : [0];
    for (const sideOffset of sides) {
      const baseA = aimAngle + sideOffset;
      for (let i = 0; i < count; i++) {
        const u = count > 1 ? i / (count - 1) - 0.5 : 0;
        const a = baseA + u * totalSpread;
        const proj = ctx.fireProjectile(p.x + Math.cos(baseA) * 14, p.y + Math.sin(baseA) * 14, 24, a, i, false, true, {
          damage: dmgBase,
          area: stats.area * 1.15,
          radius: 22 * stats.area,
          speed: 1120,
          life: 0.48,
          knockbackXY: 290 * (1 + peelRank * 0.3),
          knockbackZ: 95,
          pierce: 2,
          critChance: stats.critChance + 0.15,
          critMultiplier: stats.critMultiplier,
          procCoeff: 0.55,
          color: frostStacks > 0 ? 0x67e8f9 : isDoubleFlip ? 0xfef08a : 0x34d399,
          coreColor: 0xfef08a,
        });
        if (proj) proj.isBackstepArrow = true;
      }
    }

    const peelRange = 160;
    const peelCount = world.spatialHash.queryRadius(p.x + dirX * 70, p.y + dirY * 70, peelRange, world.queryScratch);
    let hitCount = 0;
    let strongest: (typeof world.queryScratch)[number] | null = null;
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
      if (!strongest || e.hp > strongest.hp) strongest = e;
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
    }

    // Wire Anchor: latch tether cord onto the strongest enemy in front!
    if (anchorStacks > 0) {
      if (!strongest) {
        strongest = world.spatialHash.queryNearest(p.x + dirX * 140, p.y + dirY * 140, 210);
      }
      if (strongest && strongest.state === 'alive') {
        p.wireAnchorTargetId = strongest.id;
        p.wireAnchorTimer = 2.0;
        strongest.wireAnchorTimer = 2.0;
        applySlowEffect(strongest, 2.0, 0.55);
        world.spawnRingParticle(strongest.x, strongest.y, strongest.z + 24, 8, 42, 0x2dd4bf, 0.24, true);
      }
    }

    // Recoil Surf (fan_reload): close hit kicks farther back, resets weapon CD & arms piercing slug!
    if (surfStacks > 0 && hitCount > 0) {
      p.dashSpeed = 980;
      p.weaponCooldownTimer = 0;
      p.recoilSurfReady = true;
      world.spawnRingParticle(p.x, p.y, 20, 10, 62, 0xfef08a, 0.22, true);
    }

    // Tripwire Briar (bf_ab1_3): lay a line of spiked spirit thorns along the leap path!
    if (briarRank > 0) {
      const endX = startX - dirX * 165;
      const endY = startY - dirY * 165;
      world.spawnAltWire(
        'briar',
        startX,
        startY,
        endX,
        endY,
        2.5 + briarRank * 0.75,
        Math.max(8, Math.round(stats.damage * (0.45 * briarRank))),
        0x34d399,
        24,
        0.25,
      );
      world.spawnDecal(startX, startY, 54, 0x065f46, 'scorch', 3.5, 0.3);
    }

    if (hasPendulum) p.weaponCooldownTimer = 0;

    // Auto-Fuse Magazine (sr_wpn_key): detonate stuck repeater bolts immediately!
    if (world.hasSkill('sr_wpn_key')) {
      for (let i = 0; i < world.activeEnemyCount; i++) {
        const e = world.enemies[i]!;
        if (e.state !== 'alive' || (e.repeaterBurstTimer ?? 0) <= 0 || (e.repeaterBurstHits ?? 0) <= 0) continue;
        ctx.dealRadialBurst(e.x, e.y, 108, stats.damage * 2.0, 0xfef08a, -1, 210, 130);
        e.repeaterBurstHits = 0;
        e.repeaterBurstTimer = 0;
      }
    }

    world.spawnRingParticle(p.x + dirX * 16, p.y + dirY * 16, 22, 10, 74, 0x34d399, 0.26, true);
    world.spawnParticleBurst(p.x, p.y, 12, 10, 0x6ee7b7, 80, 220, 1.8, 4, 0.14, 0.28, 90, 'spark', true);
    world.addShake(5.5, -dirX, -dirY);
    world.events.push('backstep_fan', p.x, p.y, 24, dirX, dirY, count, 0x34d399);
  },
  onDashTick(ctx, x, y) {
    const { world } = ctx;
    const frost = world.getMutationStacks('fan_frost') > 0;
    world.spawnParticleBurst(
      x,
      y,
      world.player.z + 10,
      2,
      frost ? 0x67e8f9 : 0x6ee7b7,
      25,
      80,
      1.6,
      3.2,
      0.12,
      0.24,
      50,
      'spark',
      true,
    );
  },
  onDashEnd(ctx, x, y) {
    ctx.world.spawnRingParticle(x, y, 8, 8, 42, 0x34d399, 0.22, true);
  },
};
