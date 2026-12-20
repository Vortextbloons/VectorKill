import type { AbilityBehavior } from './types';

export const piercingDawnBehavior: AbilityBehavior = {
  id: 'piercing_dawn',
  onCast(ctx) {
    const { world, params, stats, aimAngle } = ctx;
    const p = world.player;
    // Plant feet and begin charging the massive piercing spirit lance
    p.vx = 0;
    p.vy = 0;
    p.speedRatio = 0;
    let duration = Math.max(0.35, params.chargeDuration);
    // Bastion Draw: every 1% of DR/Armor grants +2% Piercing Dawn charge speed.
    if (world.skillMechanics.bastionDraw) {
      const drPct = Math.max(0, Math.min(0.75, stats.damageReduction)) * 100;
      if (drPct > 0) {
        duration = Math.max(0.15, duration / (1 + drPct * 0.02));
        world.spawnRingParticle(p.x, p.y, 18, 26, 74, 0xfbbf24, 0.3, true);
        world.spawnRingParticle(p.x, p.y, 20, 10, 42, 0xfef08a, 0.22, true);
        world.spawnParticleBurst(p.x, p.y, 24, 8, 0xfbbf24, 40, 130, 1.8, 3.8, 0.16, 0.34, -30, 'shard', true);
        world.events.push('bastion_draw', p.x, p.y, 24, 0, 0, drPct, 0xfbbf24);
      }
    }
    p.chargeDuration = duration;
    p.chargeTimer = p.chargeDuration;
    p.chargeAngle = aimAngle;
    p.chargeKind = 'piercing_dawn';
    p.chargeSlot = ctx.slot;
    p.chargeTickTimer = 0;
    p.facingAngle = aimAngle;
    p.facingX = Math.cos(aimAngle);
    p.facingY = Math.sin(aimAngle);
    world.spawnRingParticle(p.x, p.y, 18, 92, 16, 0x34d399, Math.min(0.45, p.chargeDuration * 0.45), true);
    world.events.push('charge_start', p.x, p.y, 24, p.facingX, p.facingY, p.chargeDuration, 0x34d399);
  },
  onChargeTick(ctx, dt, progress) {
    const { world, stats } = ctx;
    const p = world.player;
    // Track nearest enemy gently during the first 80% of the charge, then lock in for crisp firing
    if (progress < 0.8) {
      const target = world.spatialHash.queryNearest(p.x, p.y, stats.range * 1.35);
      if (target) {
        const desired = Math.atan2(target.y - p.y, target.x - p.x);
        let diff = desired - p.chargeAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const turnRate = 7.5 * dt;
        p.chargeAngle += Math.max(-turnRate, Math.min(turnRate, diff));
        p.facingAngle = p.chargeAngle;
        p.facingX = Math.cos(p.chargeAngle);
        p.facingY = Math.sin(p.chargeAngle);
      }
    }

    p.chargeTickTimer -= dt;
    if (p.chargeTickTimer <= 0) {
      p.chargeTickTimer = 0.15;
      const col = progress > 0.8 ? 0xfef08a : 0x34d399;
      world.spawnRingParticle(p.x, p.y, 22, 68 - progress * 24, 14, col, 0.2, true);
      world.spawnParticleBurst(
        p.x + p.facingX * 18,
        p.y + p.facingY * 18,
        24,
        3,
        col,
        30,
        90,
        1.5,
        3.2,
        0.1,
        0.2,
        -40,
        'spark',
        true,
      );
      world.events.push('charge_tick', p.x, p.y, 24, p.facingX, p.facingY, progress, col);
    }
  },
  onChargeRelease(ctx) {
    const { world, params, stats } = ctx;
    const p = world.player;
    const ang = p.chargeAngle;
    const dirX = Math.cos(ang);
    const dirY = Math.sin(ang);
    const dmg = stats.damage * params.chargeDamageMult * params.damageMult;

    p.facingAngle = ang;
    p.facingX = dirX;
    p.facingY = dirY;
    p.attackPoseTimer = 0.32;
    p.attackPoseAngle = ang;
    // Dawn Lance reverses Afterimage/Ghost Anchor Vault: prepare to pull Yumi forward along the beam
    const useDawnLance = params.dawnLance;
    const useHorizonSweep = params.horizonSweep;
    if (useDawnLance) {
      p.dawnLancePending = true;
      p.dawnLanceStartX = p.x;
      p.dawnLanceStartY = p.y;
      const maxPull = useHorizonSweep ? 520 : 620;
      p.dawnLanceLastX = p.x + dirX * maxPull;
      p.dawnLanceLastY = p.y + dirY * maxPull;
    } else if (world.skillMechanics.ghostAnchor) {
      // Ghost Anchor (SPACE <-> E): leaps backward safely, drops a mini Starfall burst, and keeps counting as planted for 1.5s!
      world.arts.vault(world);
      const oldX = p.x;
      const oldY = p.y;
      p.vx = -dirX * 680;
      p.vy = -dirY * 680;
      p.invulnTimer = Math.max(p.invulnTimer, 0.3);
      p.ghostAnchorTimer = 1.5 + Math.max(0, world.skillMechanics.ghostAnchorRank - 1) * 0.3;
      world.spawnRingParticle(oldX, oldY, 18, 18, 76, 0x5eead4, 0.34, true);
      world.spawnRingParticle(oldX, oldY, 22, 8, 44, 0xccfbf1, 0.24, true);
      world.spawnParticleBurst(oldX, oldY, 24, 12, 0x5eead4, 80, 230, 2, 4.6, 0.2, 0.42, -50, 'shard', true);
      world.events.push('ghost_anchor', oldX, oldY, 22, -dirX, -dirY, 1.5, 0x5eead4);
      const ghostArrowCount = 4 + Math.max(0, world.skillMechanics.ghostAnchorRank - 1) * 2;
      for (let i = 0; i < ghostArrowCount; i++) {
        const sa = world.acquireSkyArrow();
        if (!sa) break;
        const a = (i / ghostArrowCount) * Math.PI * 2;
        sa.x = oldX + Math.cos(a) * 58;
        sa.y = oldY + Math.sin(a) * 58;
        sa.z = 480;
        sa.vz = -1550;
        sa.radius = 60;
        sa.damage = Math.round(stats.damage * 1.0);
        sa.critChance = stats.critChance;
        sa.critMultiplier = stats.critMultiplier;
        sa.isFinal = false;
        sa.color = 0x2dd4bf;
        sa.delay = 0.1 + i * 0.05;
        sa.slowDuration = 0;
        sa.burnDuration = 0;
        sa.implodePull = false;
      }
    } else {
      // Slight recoil impulse backward feels weighty and cinematic
      p.vx = -dirX * 190;
      p.vy = -dirY * 190;
    }

    // Horizon Sweep: sweeping 75-degree beam arc pushing enemies sideways and erasing projectiles
    if (useHorizonSweep) {
      p.beamSweepDuration = params.beamDuration;
      p.beamSweepTimer = params.beamDuration;
      p.beamSweepStartAngle = ang - params.beamArcRad * 0.5;
      p.beamSweepArc = params.beamArcRad;
      p.beamSweepRange = params.beamRange;
      p.beamSweepDamage = Math.max(24, Math.round(dmg));
      p.beamSweepLastAngle = p.beamSweepStartAngle;
      world.addHitStop(0.045);
      world.addShake(10, -dirX, -dirY);
      world.addScreenFlash(0x10b981, 0.22);
      world.spawnRingParticle(p.x, p.y, 20, 14, 110, 0x10b981, 0.28, true);
      world.events.push('horizon_sweep', p.x, p.y, 26, dirX, dirY, 1.35, 0x10b981);
      // Triple Dawn / Dawnbreaker side lances still fan out alongside the sweep.
      const sweepPairs = Math.floor(params.chargeExtraSideArrows / 2);
      for (let k = 1; k <= sweepPairs; k++) {
        for (const sign of [-1, 1]) {
          ctx.fireProjectile(p.x, p.y, 26, ang + sign * 0.15 * k, k, false, true, {
            damage: dmg * 0.6,
            area: Math.max(stats.area * 0.9, 1.5),
            radius: params.chargeArrowRadius * 0.7,
            speed: params.chargeArrowSpeed * 0.95,
            life: 0.65,
            knockbackXY: stats.knockbackXY * 1.5,
            knockbackZ: Math.max(stats.knockbackZ, 120),
            pierce: Math.max(4, Math.floor(params.chargePierce * 0.6)),
            critChance: stats.critChance + 0.2,
            critMultiplier: stats.critMultiplier + 0.5,
            procCoeff: 0.85,
            color: 0x2dd4bf,
            coreColor: 0xecfdf5,
            isChargedShot: true,
            chargeBlastRadius: params.chargeExplosionRadius * 0.6,
          });
        }
      }
      return;
    }

    const mainProj = ctx.fireProjectile(p.x, p.y, 26, ang, 0, false, true, {
      damage: dmg,
      area: Math.max(stats.area, 1.85),
      radius: params.chargeArrowRadius * Math.max(1, stats.area * 0.9),
      speed: params.chargeArrowSpeed,
      life: 0.7,
      knockbackXY: stats.knockbackXY * 2.5,
      knockbackZ: Math.max(stats.knockbackZ, 185),
      pierce: params.chargePierce,
      critChance: stats.critChance + 0.3,
      critMultiplier: stats.critMultiplier + 0.5,
      procCoeff: 1.15,
      color: 0x34d399,
      coreColor: 0xfef9c3,
      isChargedShot: true,
      chargeBlastRadius: params.chargeExplosionRadius,
    });
    if (mainProj && useDawnLance) {
      mainProj.isDawnLance = true;
    }

    // Optional twin/quad side lances unlocked by Triple Dawn / Dawnbreaker
    const pairs = Math.floor(params.chargeExtraSideArrows / 2);
    for (let k = 1; k <= pairs; k++) {
      for (const sign of [-1, 1]) {
        ctx.fireProjectile(p.x, p.y, 26, ang + sign * 0.15 * k, k, false, true, {
          damage: dmg * 0.6,
          area: Math.max(stats.area * 0.9, 1.5),
          radius: params.chargeArrowRadius * 0.7,
          speed: params.chargeArrowSpeed * 0.95,
          life: 0.65,
          knockbackXY: stats.knockbackXY * 1.5,
          knockbackZ: Math.max(stats.knockbackZ, 120),
          pierce: Math.max(4, Math.floor(params.chargePierce * 0.6)),
          critChance: stats.critChance + 0.2,
          critMultiplier: stats.critMultiplier + 0.5,
          procCoeff: 0.85,
          color: 0x2dd4bf,
          coreColor: 0xecfdf5,
          isChargedShot: true,
          chargeBlastRadius: params.chargeExplosionRadius * 0.6,
        });
      }
    }

    world.addHitStop(0.05);
    world.addShake(11.5, -dirX, -dirY);
    world.addScreenFlash(0x6ee7b7, 0.22);
    world.spawnRingParticle(p.x + dirX * 26, p.y + dirY * 26, 26, 10, 96, 0xfef08a, 0.32, true);
    world.spawnRingParticle(p.x + dirX * 12, p.y + dirY * 12, 26, 8, 62, 0x34d399, 0.26, true);
    world.spawnParticleBurst(
      p.x + dirX * 24,
      p.y + dirY * 24,
      26,
      20,
      0x6ee7b7,
      140,
      420,
      2.2,
      5.5,
      0.16,
      0.38,
      80,
      'spark',
      true,
    );
    world.spawnParticleBurst(
      p.x + dirX * 20,
      p.y + dirY * 20,
      26,
      10,
      0xfef08a,
      100,
      280,
      2,
      4.5,
      0.14,
      0.32,
      40,
      'ember',
      true,
    );
    world.events.push('charged_shot', p.x, p.y, 26, dirX, dirY, 1.4, 0x34d399);
  },
  onTimeGhostReplay(ctx, x, y, angle, powerMult) {
    const { params, stats } = ctx;
    ctx.fireProjectile(x, y, 26, angle, 0, true, true, {
      damage: Math.max(24, Math.round(stats.damage * params.chargeDamageMult * powerMult)),
      area: stats.area * 1.15,
      radius: params.chargeArrowRadius,
      speed: params.chargeArrowSpeed * 0.95,
      life: 0.9,
      knockbackXY: 260,
      knockbackZ: 120,
      pierce: Math.max(8, params.chargePierce),
      critChance: stats.critChance + 0.15,
      critMultiplier: stats.critMultiplier,
      color: 0xfbbf24,
      coreColor: 0xfef9c3,
      isChargedShot: true,
      chargeBlastRadius: params.chargeExplosionRadius,
    });
  },
};
