import { createDamageRequest } from '../../engine/combat/DamagePolicies';
import { applySlowEffect } from '../../engine/combat/StatusEffectSystem';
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
    p.dashArcHeight = params.skyStepVault ? 125 : 0;
    // I-frames cover the full dash window plus a brief grace tail (evade timing!)
    p.invulnTimer = Math.max(p.invulnTimer, params.dashDuration + (params.skyStepVault ? 0.12 : 0.05));
    if (world.skillMechanics.coyoteFlow) {
      p.momentum = 1;
      p.passiveOverdriveTimer = Math.max(p.passiveOverdriveTimer, world.passiveParams.overdriveSustainDuration);
    } else {
      p.momentum = Math.min(1, p.momentum + params.dashMomentumGain);
    }
    // Storm Aegis: dashing discharges the Wind Barrier into an AoE pulse (250% of
    // the current barrier), then a full-Momentum dash re-grants barrier up to the cap.
    if (world.skillMechanics.stormAegis && p.shieldHp > 0) {
      const pulse = Math.round(p.shieldHp * 2.5);
      p.shieldHp = 0;
      ctx.dealRadialBurst(p.x, p.y, 160, pulse, 0x5eead4, -1, 260, 140, true);
      world.spawnRingParticle(p.x, p.y, 20, 14, 170, 0x5eead4, 0.3, true);
      world.spawnRingParticle(p.x, p.y, 16, 8, 110, 0xa78bfa, 0.24, true);
      world.spawnParticleBurst(p.x, p.y, 20, 12, 0x5eead4, 100, 280, 2, 4.5, 0.16, 0.34, 180, 'spark', true);
      world.events.push('storm_aegis_pulse', p.x, p.y, 22, 0, 0, pulse, 0x5eead4);
      world.addShake(6, 0, -1);
    }
    if (world.skillMechanics.stormAegis && p.momentum >= 0.99) {
      const cap = Math.max(p.shieldMax, Math.round(p.maxHp * 0.5), 24);
      p.shieldMax = cap;
      p.shieldHp = Math.min(cap, p.shieldHp + 10 + 10 * world.skillMechanics.stormAegisRank);
      world.spawnRingParticle(p.x, p.y, 18, 10, 48, 0x5eead4, 0.25, true);
    }
    // Stored Kinetic: banking dash charges empowers the next slash into a guaranteed crit.
    if (world.skillMechanics.storedKinetic) {
      p.kineticCritReady = true;
      world.spawnRingParticle(p.x, p.y, 24, 8, 40, 0xfef08a, 0.22, true);
      world.events.push('stored_kinetic', p.x, p.y, 26, 0, 0, 1, 0xfef08a);
    }
    world.recomputeStats();
    ctx.clearDashHits();
    world.spawnRingParticle(p.x, p.y, 12, 14, 78, params.skyStepVault ? 0x06b6d4 : 0x38bdf8, 0.24, true);
    world.spawnParticleBurst(
      p.x,
      p.y,
      18,
      8,
      params.skyStepVault ? 0x22d3ee : 0x7dd3fc,
      80,
      220,
      2,
      4.5,
      0.14,
      0.28,
      60,
      'spark',
      true,
    );
    world.addShake(4.2, p.dashDirX, p.dashDirY);
    world.events.push(
      params.skyStepVault ? 'sky_vault_launch' : 'dash',
      p.x,
      p.y,
      20,
      p.dashDirX,
      p.dashDirY,
      1,
      params.skyStepVault ? 0x06b6d4 : 0x38bdf8,
    );
  },
  onDashTick(ctx, x, y, dirX, dirY) {
    const { world, params, stats } = ctx;
    const p = world.player;
    const dmg = Math.round(stats.damage * params.dashDamageMult);
    const ang = Math.atan2(dirY, dirX);
    world.spawnSlashLine(x, y, p.z + 22, ang, 46, params.skyStepVault ? 0x22d3ee : 0x7dd3fc, 0.16);
    world.spawnSlashLine(x, y, p.z + 20, ang + Math.PI * 0.32, 30, 0x38bdf8, 0.13);
    world.spawnParticleBurst(x, y, p.z + 16, 2, 0xbae6fd, 40, 120, 1.5, 3, 0.1, 0.22, 40, 'spark', true);

    if (params.skyStepVault) return;

    if (params.dashWakeEcho) {
      const echoCount = Math.max(1, params.dashWakeEchoCount);
      for (let echoIdx = 0; echoIdx < echoCount; echoIdx++) {
        const wake = world.acquireDelayedSlash();
        if (wake) {
          wake.timer = 0.2 + echoIdx * 0.16;
          wake.x = x;
          wake.y = y;
          wake.z = 22;
          wake.angle = ang;
          wake.kind = world.weapon.kind;
          wake.damage = stats.damage * 0.75;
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
    }

    // Wider slicing AoE corridor along the dash wake
    const count = world.spatialHash.queryRadius(x, y, 70, world.queryScratch);
    for (let i = 0; i < count; i++) {
      const e = world.queryScratch[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      if (ctx.hasDashHit(e.id)) continue;
      ctx.recordDashHit(e.id);
      ctx.applyDamage(
        createDamageRequest('ability', {
          source: 'ability',
          target: e,
          baseDamage: dmg,
          dirX,
          dirY,
          canCrit: true,
          critChance: stats.critChance,
          critMultiplier: stats.critMultiplier,
          knockbackXY: 165,
          knockbackZ: 90,
          color: 0x7dd3fc,
          coreColor: 0xe0f2fe,
          preferredDeathKind: 'bisect',
          emitHitVfx: false,
          emitHitEvent: false,
          isDashStrike: true,
        }),
      );
      world.spawnSlashLine(e.x, e.y, e.z + 24, ang, 34, 0x7dd3fc, 0.16);
      // Stillwater Step: dashing through an enemy leaves it deeply slowed in your wake.
      if (params.dashStilling && e.state === 'alive') {
        applySlowEffect(e, params.dashStillDuration, params.dashStillStrength);
        if (world.getMutationStacks('stillwater_step') >= 4) {
          const pullRes = 1 - e.displacementResist;
          e.vx += dirX * 170 * pullRes;
          e.vy += dirY * 170 * pullRes;
        }
        world.spawnRingParticle(e.x, e.y, e.z + 16, 4, 34, 0x5eead4, 0.24, true);
        world.spawnSlashLine(e.x, e.y, e.z + 20, ang + Math.PI * 0.5, 42, 0xccfbf1, 0.22);
        world.spawnParticleBurst(e.x, e.y, e.z + 20, 6, 0x5eead4, 45, 130, 1.8, 3.8, 0.14, 0.3, 120, 'shard', true);
        world.events.pushOnce('stillwater_freeze', e.x, e.y, e.z + 20);
      }
    }
  },
  onDashEnd(ctx, x, y) {
    const { world, params, stats } = ctx;
    const mech = world.skillMechanics;
    if (params.dashFinishBurstRadius > 0 && params.dashFinishBurstDamageMult > 0) {
      const burstR = params.dashFinishBurstRadius;
      const color = params.skyStepVault ? 0x06b6d4 : mech.cyclonePull ? 0xa855f7 : ctx.getAbilityAccentColor(0x22d3ee);
      const kbSign = mech.cyclonePull ? -1 : ctx.getKnockbackSign();
      const kbZ = params.skyStepVault ? 310 : 130;
      world.spawnRingParticle(
        x,
        y,
        16,
        mech.cyclonePull ? burstR : 12,
        mech.cyclonePull ? 12 : burstR,
        color,
        0.3,
        true,
      );
      world.spawnRingParticle(x, y, 18, 8, burstR * 0.65, 0xe0f2fe, 0.22, true);
      for (let k = 0; k < 4; k++) {
        world.spawnSlashLine(x, y, 22, k * (Math.PI * 0.5) + 0.35, burstR * 0.55, color, 0.18);
      }
      world.spawnParticleBurst(
        x,
        y,
        18,
        params.skyStepVault ? 16 : 10,
        color,
        90,
        280,
        2,
        4.8,
        0.14,
        0.32,
        120,
        'spark',
        true,
      );
      if (params.skyStepVault) {
        world.spawnDecal(x, y, burstR * 0.5, 0x083344, 'scorch', 6, 0.36);
        world.addShake(6.5, 0, 1);
      }
      if (mech.cyclonePull) {
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          world.spawnSlashLine(
            x + Math.cos(a) * burstR * 0.72,
            y + Math.sin(a) * burstR * 0.72,
            18,
            a + 1.1,
            44,
            0xc084fc,
            0.24,
          );
        }
        world.events.pushOnce('cyclone_pull', x, y, 20);
      }
      world.events.push(params.skyStepVault ? 'sky_vault_slam' : 'gale_burst', x, y, 18, 0, 0, 1, color);
      ctx.dealRadialBurst(
        x,
        y,
        burstR,
        Math.round(stats.damage * params.dashFinishBurstDamageMult),
        color,
        -1,
        215 * kbSign,
        kbZ,
        true,
      );
    }
    // Tempest Reset (SPACE <-> E): dashing shortly after Tempest Draw echoes a crimson slash ring on arrival!
    if (mech.tempestDashEcho && world.player.tempestEchoWindowTimer > 0) {
      world.player.tempestEchoWindowTimer = 0;
      const echoR = 150;
      world.spawnRingParticle(x, y, 20, 14, echoR, 0xf43f5e, 0.32, true);
      world.events.push('tempest', x, y, 22, 0, 0, 0.85, 0xf43f5e);
      ctx.dealRadialBurst(x, y, echoR, Math.round(stats.damage * 2.0), 0xf43f5e, -1, 200, 120, true);
    }
  },
  onTimeGhostReplay(ctx, x, y, angle, powerMult) {
    const { world, params, stats } = ctx;
    const dmg = Math.max(18, Math.round(stats.damage * params.damageMult * powerMult));
    const burstR = Math.max(115, params.dashFinishBurstRadius * params.radiusMult);
    const ex = x + Math.cos(angle) * 140;
    const ey = y + Math.sin(angle) * 140;
    world.spawnSlashLine(x, y, 24, angle, 130, 0xfbbf24, 0.24);
    world.spawnRingParticle(ex, ey, 14, 12, burstR, 0xfbbf24, 0.3, true);
    ctx.dealRadialBurst(ex, ey, burstR, dmg, 0xfbbf24, -1, 220, 120, true);
  },
};
