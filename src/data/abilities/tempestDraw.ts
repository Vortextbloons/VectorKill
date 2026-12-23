import { createDamageRequest } from '../../engine/combat/DamagePolicies';
import type { Enemy } from '../types';
import type { AbilityBehavior } from './types';

const chainScratch: Enemy[] = new Array<Enemy>(128);

export const tempestDrawBehavior: AbilityBehavior = {
  id: 'tempest_draw',
  onCast(ctx) {
    const { world, params, stats } = ctx;
    const p = world.player;
    const mech = world.skillMechanics;
    // Crimson Price: sacrifice 15% of current HP (non-lethal) to double the base
    // radius and ignite the missing-HP damage buff for 4s (all sources, via StatResolver).
    if (mech.crimsonPrice) {
      const sacrifice = Math.min(Math.floor(p.hp * 0.15), p.hp - 1);
      if (sacrifice > 0) {
        p.hp -= sacrifice;
        world.recordPlayerDamage(sacrifice);
        p.crimsonPriceTimer = 4;
        world.recomputeStats();
        world.spawnParticleBurst(p.x, p.y, 20, 14, 0xf43f5e, 90, 260, 2, 5, 0.16, 0.36, 200, 'spark', true);
        world.spawnRingParticle(p.x, p.y, 18, 10, 72, 0xf43f5e, 0.28, true);
        world.events.push('crimson_price', p.x, p.y, 26, 0, 0, sacrifice, 0xf43f5e);
        world.addScreenFlash(0xf43f5e, 0.18);
        world.addHitStop(0.035);
      }
    }
    const momScale = 1 + p.momentum * 0.45;
    const radius = params.radius * momScale * params.radiusMult * (mech.crimsonPrice ? 2 : 1);
    // Damage scales ×1.0 at 0 Momentum to ×2.4 at full Momentum.
    const dmg = Math.round(stats.damage * (1.0 + p.momentum * 1.4) * params.damageMult);
    const kbSign = mech.skybreaker ? -1 : ctx.getKnockbackSign();
    const color = ctx.getAbilityAccentColor(0xf43f5e);
    p.tempestEchoWindowTimer = 3.5;

    // Shared by the base ring and both reshapes so skill refunds/second cuts survive reshaping.
    const applyChainDraw = () => {
      if (!mech.chainDraw) return;
      const ab0 = p.abilities[0];
      const ab1 = p.abilities[1];
      if (ab0.charges < ab0.maxCharges) {
        ab0.charges++;
        ab0.cooldownLeft = ab0.charges < ab0.maxCharges ? ab0.cooldownMax : 0;
      }
      if (ab1.charges < ab1.maxCharges) {
        ab1.cooldownLeft = Math.max(0.1, ab1.cooldownLeft * 0.75);
      }
      world.spawnRingParticle(p.x, p.y, 20, 14, 78, 0x38bdf8, 0.28, true);
      world.spawnLightningBolt(p.x, p.y, 120, p.x, p.y, 26, 0x7dd3fc, 0.2);
      world.events.pushOnce('chain_draw_reset', p.x, p.y, 24);
    };
    const scheduleJudgment = () => {
      if (!mech.judgmentCut) return;
      p.judgmentTimer = 0.4;
      p.judgmentX = p.x;
      p.judgmentY = p.y;
      p.judgmentRadius = radius * 1.1;
      p.judgmentDamage = Math.round(dmg * 1.0);
      world.spawnTelegraph(p.x, p.y, radius * 1.1, 0.4, 0xf43f5e, 'snare_ring');
    };

    p.attackPoseTimer = 0.3;
    p.invulnTimer = Math.max(p.invulnTimer, 0.2);

    // Anchored Cyclone: instant cut around you, then a stationary cyclone keeps dragging and cutting enemies in.
    if (params.anchoredCyclone) {
      const cycloneR = Math.max(
        135,
        Math.min(230 + params.cycloneRadiusBonus, radius * 0.85 + params.cycloneRadiusBonus),
      );
      // Snapshot the instant cut's victims so Chain Draw can count its kills like the base ring.
      const snapCnt = world.spatialHash.queryRadius(p.x, p.y, radius, chainScratch);
      ctx.dealRadialBurst(p.x, p.y, radius, Math.round(dmg * 0.7), color, -1, 320 * kbSign, 160, true);
      let instantKills = 0;
      for (let i = 0; i < snapCnt; i++) if (chainScratch[i]!.state !== 'alive') instantKills++;
      const proj = ctx.fireProjectile(p.x, p.y, 26, ctx.aimAngle, 0, false, true, {
        damage: Math.max(14, Math.round(dmg * 0.5)),
        area: cycloneR / Math.max(1, world.weapon.projectile.radius),
        radius: cycloneR,
        speed: 0,
        life: params.cycloneDuration,
        knockbackXY: params.cyclonePull,
        knockbackZ: 70,
        pierce: 999,
        critChance: stats.critChance,
        critMultiplier: stats.critMultiplier,
        color,
        coreColor: 0xfef2f2,
      });
      if (proj) {
        proj.isSquall = true;
        proj.squallTickTimer = 0.05;
        proj.collisionScale = 1.25;
        proj.squallKills = instantKills;
      }
      if (instantKills >= 3) applyChainDraw();
      scheduleJudgment();
      // Twin Tempest: extra instant rings at growing radius, like the base cast.
      if (params.tempestDoubleRing) {
        const ringCount = Math.max(2, params.tempestRingCount);
        for (let ring = 1; ring < ringCount; ring++) {
          const echoRadius = radius * (1.1 + 0.1 * (ring - 1));
          ctx.dealRadialBurst(p.x, p.y, echoRadius, Math.round(dmg * 0.7), color, -1, 240 * kbSign, 110, true);
        }
      }
      world.addHitStop(0.04);
      world.addShake(9, 0, -1);
      world.spawnRingParticle(p.x, p.y, 18, 22, cycloneR * 1.15, color, 0.34, true);
      world.spawnParticleBurst(p.x, p.y, 24, 16, color, 100, 300, 2, 5, 0.16, 0.36, 90, 'spark', true);
      world.events.push('squall_cast', p.x, p.y, 24, Math.cos(ctx.aimAngle), Math.sin(ctx.aimAngle), momScale, color);
      return;
    }

    // Rolling Squall: launch forward as a slow-moving traveling tornado that scoops enemies into walls and pillars
    if (params.rollingSquall) {
      const ang = ctx.aimAngle;
      const dirX = Math.cos(ang);
      const dirY = Math.sin(ang);
      const squallR = Math.max(105, Math.min(200 + params.squallRadiusBonus, radius * 0.6 + params.squallRadiusBonus));
      // Twin Tempest fans extra tornadoes alongside the first instead of extra rings.
      const squallCount = params.tempestDoubleRing ? Math.max(2, params.tempestRingCount) : 1;
      for (let i = 0; i < squallCount; i++) {
        const off = (i - (squallCount - 1) / 2) * 0.18;
        const proj = ctx.fireProjectile(p.x, p.y, 26, ang + off, 0, false, true, {
          damage: Math.max(18, Math.round(dmg * 0.6 * (i === 0 ? 1 : 0.7))),
          area: squallR / Math.max(1, world.weapon.projectile.radius),
          radius: squallR,
          speed: params.squallSpeed,
          life: params.squallLife,
          knockbackXY: 360,
          knockbackZ: 120,
          pierce: 999,
          critChance: stats.critChance,
          critMultiplier: stats.critMultiplier,
          color,
          coreColor: 0xfef2f2,
        });
        if (proj) {
          proj.isSquall = true;
          proj.squallTickTimer = 0.05;
          proj.collisionScale = 1.25;
        }
      }
      scheduleJudgment();
      world.addHitStop(0.035);
      world.addShake(8, dirX, dirY);
      world.spawnRingParticle(p.x, p.y, 18, 22, squallR * 1.15, color, 0.34, true);
      world.spawnParticleBurst(p.x, p.y, 24, 16, color, 100, 300, 2, 5, 0.16, 0.36, 90, 'spark', true);
      world.events.push('squall_cast', p.x, p.y, 24, dirX, dirY, momScale, color);
      return;
    }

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
        (k / 10) * Math.PI * 2 + world.rng.combat.next() * 0.18,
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

      const res = ctx.applyDamage(
        createDamageRequest('ability', {
          source: 'ability',
          target: e,
          baseDamage: isExec ? e.hp + 10 : dmg,
          dirX,
          dirY,
          canCrit: !isExec,
          critChance: stats.critChance,
          critMultiplier: stats.critMultiplier,
          isExecute: isExec,
          forceCritDisplay: isExec,
          knockbackXY: 320 * kbSign,
          knockbackZ: 160,
          color,
          preferredDeathKind: 'bisect',
          applyTargetModifiers: !isExec,
          emitHitVfx: false,
          emitHitEvent: false,
        }),
      );
      if (res.killed) killHeals++;
    }

    if (params.healPerKill > 0 && killHeals > 0) {
      const heal = Math.min(params.healCap, killHeals * params.healPerKill);
      const healed = world.healPlayer(heal);
      if (healed > 0) {
        world.acquireDamageNumber(p.x, p.y, 56, healed, false, false, true);
      }
    }

    // Chain Draw (E <-> SPACE): 3+ kills inside Tempest refunds 25% E CD & restores 1 Gale Step charge!
    if (killHeals >= 3) applyChainDraw();

    // Judgment Cut Keystone: marks every hit foe and schedules a delayed second execution ring!
    scheduleJudgment();

    const ringCount = params.tempestDoubleRing ? Math.max(2, params.tempestRingCount) : 1;
    for (let ring = 1; ring < ringCount; ring++) {
      const echoRadius = radius * (1.1 + 0.1 * (ring - 1));
      const echoDmg = Math.round(dmg * 0.7);
      world.spawnRingParticle(p.x, p.y, 20, 20, echoRadius, 0xfef2f2, 0.44, true);
      world.spawnRingParticle(p.x, p.y, 16, echoRadius * 0.9, 18, color, 0.36, true);
      ctx.dealRadialBurst(p.x, p.y, echoRadius, echoDmg, color, -1, 240 * kbSign, 110, true);
    }
  },
};
