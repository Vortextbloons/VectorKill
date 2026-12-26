import { createDamageRequest } from '../../engine/combat/DamagePolicies';
import { applyBurnStack } from '../../engine/combat/StatusEffectSystem';
import { damagePillar } from '../../engine/physics/WorldObstacles';
import type { DamageRequest } from '../types';
import type { WeaponWorld } from '../../engine/world/WorldPorts';
import type { WeaponBehavior, WeaponCombatPort, WeaponFireContext } from '../weaponBehavior';

const punchReq: DamageRequest = createDamageRequest('projectile', {
  source: 'projectile',
  target: null!,
  baseDamage: 0,
  dirX: 1,
  dirY: 0,
  color: 0xf97316,
  coreColor: 0xfef08a,
});

const recoilReq: DamageRequest = createDamageRequest('secondaryEffect', {
  source: 'radial_burst',
  target: null!,
  baseDamage: 0,
  dirX: -1,
  dirY: 0,
  color: 0xffd166,
});

/**
 * Raigo alternate weapon: Furnace Pilebunker (Hydraulic Piston).
 * Fast, narrow, straight-line hydraulic punch firing a superheated concussive
 * cone with massive linear knockback (turning frontline enemies into bowling
 * balls) and a crisp recoil kick (or forward brawl lunge with Reverse Piston).
 */
export class FurnacePilebunkerBehavior implements WeaponBehavior {
  readonly previewSound = 'pilebunker_fire' as const;
  readonly requiresTargetInRange = false;
  readonly launchesEnemyCollisions = true;

  onFire(ctx: WeaponFireContext): void {
    const { world, angle } = ctx;
    const p = world.player;
    const stats = world.computedWeaponStats;
    const overboreRank = world.getSkillRank('fp_wpn_1');
    const bowlingRank = world.getSkillRank('fp_wpn_2a');
    const recoilRank = world.getSkillRank('fp_wpn_2b');
    const shrapnelRank = world.getSkillRank('fp_wpn_3');
    const reverseStacks = world.getMutationStacks('reverse_piston');
    const overStrokeStacks = world.getMutationStacks('over_stroke');
    const rivetStacks = world.getMutationStacks('thermite_spike');
    const isBunkerBreaker = world.hasSkill('fp_wpn_key') && p.attackCounter > 0 && p.attackCounter % 3 === 0;

    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const reach = stats.range * (1 + overboreRank * 0.12) * (isBunkerBreaker ? 1.55 : 1);
    const halfCone = 0.34 * (isBunkerBreaker ? 1.2 : 1);
    const dmg = stats.damage * (1 + overboreRank * 0.16) * (isBunkerBreaker ? 1.85 : 1);
    const kbXY = stats.knockbackXY * (isBunkerBreaker ? 1.35 : 1);
    const kbZ = stats.knockbackZ;

    // Reverse Piston: lunge forward into the punch instead of kicking backward!
    if (reverseStacks > 0) {
      const lunge = 220 + reverseStacks * 55;
      p.vx += dirX * lunge;
      p.vy += dirY * lunge;
      p.invulnTimer = Math.max(p.invulnTimer, 0.14);
      world.spawnRingParticle(p.x, p.y, 20, 8, 52, 0xfb923c, 0.18, true);
    } else {
      const recoilMag = 155 + recoilRank * 35;
      p.vx -= dirX * recoilMag;
      p.vy -= dirY * recoilMag;

      // Rocket Drift (fp_wpn_2b): backpedaling during recoil lays a scorch line that pops chasers skyward!
      if (recoilRank > 0) {
        const rx = p.x - dirX * 92;
        const ry = p.y - dirY * 92;
        world.spawnAltWire(
          'scorch',
          p.x,
          p.y,
          rx,
          ry,
          1.4 + 0.4 * recoilRank,
          Math.max(10, stats.damage * (0.2 + 0.45 * recoilRank)),
          0xff7a18,
          22 + 6 * recoilRank,
          0.28,
        );
      }

      // Over-Stroke: if backward recoil slams Raigo into a wall or pillar, vent a 200% counter-punch!
      if (overStrokeStacks > 0 && (p.overStrokeCd ?? 0) <= 0) {
        const nearWall =
          Math.abs(p.x - dirX * 38) >= world.map.halfWidth - p.radius - 16 ||
          Math.abs(p.y - dirY * 38) >= world.map.halfHeight - p.radius - 16;
        let nearPillar = false;
        if (!nearWall) {
          for (let pi = 0; pi < world.pillars.length; pi++) {
            const pil = world.pillars[pi]!;
            if (pil.destroyed) continue;
            if (Math.hypot(pil.x - (p.x - dirX * 32), pil.y - (p.y - dirY * 32)) <= pil.radius + p.radius + 18) {
              nearPillar = true;
              break;
            }
          }
        }
        if (nearWall || nearPillar) {
          p.overStrokeCd = 0.85;
          p.weaponCooldownTimer = 0;
          const counterBlast = ctx.fireProjectile(p.x, p.y, 24, angle, 77, false, true, {
            damage: dmg * (2.0 + (overStrokeStacks - 1) * 0.3),
            area: 1.5 * stats.area,
            radius: 44 * stats.area,
            speed: 1120,
            life: 0.28,
            knockbackXY: kbXY * 1.4,
            knockbackZ: kbZ * 1.3,
            pierce: 10,
            critChance: 1,
            critMultiplier: stats.critMultiplier,
            procCoeff: 0.9,
            color: 0xfef08a,
            coreColor: 0xffffff,
          });
          if (counterBlast) counterBlast.isPilebunker = true;
          world.spawnRingParticle(p.x - dirX * 18, p.y - dirY * 18, 22, 12, 92, 0xfef08a, 0.28, true);
          world.addShake(9, dirX, dirY);
          world.addHitStop(0.04);
          world.events.push('over_stroke_fire', p.x, p.y, 24, dirX, dirY, overStrokeStacks, 0xfef08a);
        }
      }
    }

    // Overbore Piston (fp_wpn_1): pressurized muzzle steam vent strips enemy shots right in front!
    if (overboreRank > 0 && world.activeEnemyProjectileCount > 0) {
      let stripped = 0;
      let ei = 0;
      const ventR = 88 + overboreRank * 16;
      const vx = p.x + dirX * 44;
      const vy = p.y + dirY * 44;
      while (ei < world.activeEnemyProjectileCount && stripped < overboreRank) {
        const ep = world.enemyProjectiles[ei]!;
        if (Math.hypot(ep.x - vx, ep.y - vy) <= ventR) {
          world.spawnParticleBurst(ep.x, ep.y, ep.z, 4, 0xfef08a, 45, 130, 1.5, 3, 0.1, 0.2, 40, 'spark', true);
          world.releaseEnemyProjectile(ei);
          stripped++;
          continue;
        }
        ei++;
      }
      if (stripped > 0) world.spawnRingParticle(vx, vy, 22, 10, ventR * 0.65, 0xfdba74, 0.18, true);
    }

    // Bunker Breaker (fp_wpn_key): destroy enemy shots & scorch a magma trench down the entire line!
    if (isBunkerBreaker) {
      let ei = 0;
      while (ei < world.activeEnemyProjectileCount) {
        const ep = world.enemyProjectiles[ei]!;
        const ex = ep.x - p.x;
        const ey = ep.y - p.y;
        const along = ex * dirX + ey * dirY;
        const side = Math.abs(ey * dirX - ex * dirY);
        if (along > -12 && along <= reach && side <= 52 + along * 0.22) {
          world.spawnParticleBurst(ep.x, ep.y, ep.z, 4, 0xfef08a, 50, 160, 1.5, 3.2, 0.1, 0.22, 60, 'ember', true);
          world.releaseEnemyProjectile(ei);
          continue;
        }
        ei++;
      }
      for (let t = 0.25; t <= 0.95; t += 0.35) {
        const tx = p.x + dirX * reach * t;
        const ty = p.y + dirY * reach * t;
        world.spawnDecal(tx, ty, 52, 0x27120a, 'scorch', 4.5, 0.5);
        world.spawnRingParticle(tx, ty, 12, 10, 68, 0xff7a18, 0.26, true);
      }
      world.spawnAltWire(
        'scorch',
        p.x + dirX * 24,
        p.y + dirY * 24,
        p.x + dirX * reach,
        p.y + dirY * reach,
        2.2,
        Math.max(12, stats.damage * 0.65),
        0xff7a18,
        34,
        0.26,
      );
      world.addScreenFlash(0xfb923c, 0.15);
    }

    const count = world.spatialHash.queryRadius(
      p.x + dirX * reach * 0.55,
      p.y + dirY * reach * 0.55,
      reach * 0.72,
      world.queryScratch,
    );
    let hitAny = false;
    let closestRivet: (typeof world.queryScratch)[number] | null = null;
    let closestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < count; i++) {
      const e = world.queryScratch[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      const ex = e.x - p.x;
      const ey = e.y - p.y;
      const along = ex * dirX + ey * dirY;
      if (along < -12 || along > reach + e.radius) continue;
      const side = Math.abs(ey * dirX - ex * dirY);
      const coneHalfWidth = 22 + along * Math.tan(halfCone);
      if (side > coneHalfWidth + e.radius) continue;

      hitAny = true;
      punchReq.target = e;
      punchReq.baseDamage = dmg;
      punchReq.dirX = dirX;
      punchReq.dirY = dirY;
      punchReq.knockbackXY = kbXY;
      punchReq.knockbackZ = kbZ;
      punchReq.canCrit = true;
      punchReq.critChance = stats.critChance + (isBunkerBreaker ? 0.35 : 0);
      punchReq.critMultiplier = stats.critMultiplier;
      punchReq.procCoeff = isBunkerBreaker ? 1.15 : 0.9;
      ctx.applyDamage(punchReq);

      e.maulFlight = Math.max(e.maulFlight ?? 0, 0.55 + bowlingRank * 0.3);
      e.maulPierceLeft = Math.max(e.maulPierceLeft ?? 0, 3 + bowlingRank * 2);
      e.maulHomeRun = isBunkerBreaker || bowlingRank > 0;
      e.cradleChain = 0;
      if (rivetStacks > 0 && along < closestDist && e.state === 'alive') {
        closestDist = along;
        closestRivet = e;
      }
      if (isBunkerBreaker) {
        applyBurnStack(e, Math.max(10, dmg * 0.35), 3.2);
      }
    }

    // Rivet Gun: pin the closest enemy onto a white-hot floor rivet acting as a temporary pillar!
    if (closestRivet && rivetStacks > 0) {
      closestRivet.rivetTimer = 3.0;
      closestRivet.rivetX = closestRivet.x;
      closestRivet.rivetY = closestRivet.y;
      closestRivet.vx = 0;
      closestRivet.vy = 0;
      closestRivet.maulFlight = 0;
      applyBurnStack(closestRivet, Math.max(14, dmg * (0.35 + rivetStacks * 0.2)), 3.2);
      world.spawnRingParticle(closestRivet.x, closestRivet.y, 12, 8, 48, 0xef4444, 0.26, true);
      world.spawnSlashLine(closestRivet.x, closestRivet.y, 38, Math.PI * 0.5, 42, 0xfef08a, 0.22);
    }

    for (let i = 0; i < world.pillars.length; i++) {
      const pil = world.pillars[i]!;
      if (pil.destroyed) continue;
      const px = pil.x - p.x;
      const py = pil.y - p.y;
      const along = px * dirX + py * dirY;
      const side = Math.abs(py * dirX - px * dirY);
      if (along > 0 && along <= reach + pil.radius && side <= pil.radius + 32) {
        damagePillar(world, pil, dmg * (isBunkerBreaker ? 2.4 : 1.4), dirX, dirY);
      }
    }

    const blast = ctx.fireProjectile(p.x, p.y, 24, angle, 0, false, false, {
      damage: dmg * (0.55 + shrapnelRank * 0.18),
      area: (isBunkerBreaker ? 1.45 : 1.05) * stats.area,
      radius: 34 * stats.area,
      speed: 980,
      life: 0.18 + shrapnelRank * 0.08 + (isBunkerBreaker ? 0.14 : 0),
      knockbackXY: kbXY * 0.6,
      knockbackZ: kbZ * 0.65,
      pierce: isBunkerBreaker ? 12 : 4 + shrapnelRank * 2,
      critChance: stats.critChance,
      critMultiplier: stats.critMultiplier,
      procCoeff: 0.6,
      color: isBunkerBreaker ? 0xfef08a : 0xf97316,
      coreColor: 0xffffff,
    });
    if (blast) {
      blast.isPilebunker = true;
    }

    // Shrapnel Cone (fp_wpn_3): jagged burning slag needles fanning out along the blast lane, 2 more per rank!
    if (shrapnelRank > 0) {
      const needleCount = shrapnelRank * 2;
      for (let s = 0; s < needleCount; s++) {
        const off = (needleCount > 1 ? s / (needleCount - 1) - 0.5 : 0) * 0.72;
        const needle = ctx.fireProjectile(p.x + dirX * 18, p.y + dirY * 18, 22, angle + off, s + 1, true, false, {
          damage: dmg * (0.32 + shrapnelRank * 0.12),
          area: 0.85 * stats.area,
          radius: 16 * stats.area,
          speed: 1080,
          life: 0.3 + shrapnelRank * 0.05,
          knockbackXY: kbXY * 0.35,
          knockbackZ: 70,
          pierce: 2 + shrapnelRank,
          critChance: stats.critChance,
          critMultiplier: stats.critMultiplier,
          procCoeff: 0.35,
          color: 0xffd166,
          coreColor: 0xffffff,
        });
        if (needle) needle.emberMode = true;
      }
    }

    if (recoilRank > 0) {
      const rx = p.x - dirX * 48;
      const ry = p.y - dirY * 48;
      const rCnt = world.spatialHash.queryRadius(rx, ry, 64 + recoilRank * 30, world.queryScratch);
      for (let i = 0; i < rCnt; i++) {
        const e = world.queryScratch[i]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        recoilReq.target = e;
        recoilReq.baseDamage = stats.damage * (0.2 + 0.45 * recoilRank);
        recoilReq.dirX = -dirX;
        recoilReq.dirY = -dirY;
        recoilReq.knockbackXY = 360 + recoilRank * 60;
        recoilReq.knockbackZ = 160 + recoilRank * 40;
        ctx.applyDamage(recoilReq);
        applyBurnStack(e, 4 + 7 * recoilRank, 2.2);
      }
      world.spawnParticleBurst(rx, ry, 20, 8, 0xe2e8f0, 80, 210, 3, 6.5, 0.16, 0.34, -40, 'dust', false);
    }

    if (hitAny) {
      p.momentum = Math.min(1, p.momentum + 0.11);
      if (p.momentum >= 1 && p.passiveOverdriveTimer <= 0) {
        p.passiveOverdriveTimer = Math.max(p.passiveOverdriveTimer, world.passiveParams.decayTime);
        p.shieldHp = Math.min(p.shieldMax, p.shieldHp + 20);
      }
    }

    world.spawnSlashLine(
      p.x + dirX * 16,
      p.y + dirY * 16,
      24,
      angle,
      reach,
      isBunkerBreaker ? 0xffffff : 0xfef08a,
      0.16,
    );
    world.spawnSlashLine(p.x + dirX * 16, p.y + dirY * 16, 24, angle + 0.18, reach * 0.85, 0xf97316, 0.15);
    world.spawnSlashLine(p.x + dirX * 16, p.y + dirY * 16, 24, angle - 0.18, reach * 0.85, 0xf97316, 0.15);
    world.spawnRingParticle(
      p.x + dirX * 36,
      p.y + dirY * 36,
      24,
      10,
      56,
      isBunkerBreaker ? 0xfef08a : 0xff7a18,
      0.2,
      true,
    );
    world.spawnParticleBurst(
      p.x + dirX * 26,
      p.y + dirY * 26,
      24,
      isBunkerBreaker ? 18 : 11,
      0xffd166,
      140,
      360,
      2,
      4.8,
      0.1,
      0.24,
      160,
      'spark',
      true,
    );
    world.addShake(isBunkerBreaker ? 9 : hitAny ? 6 : 3.5, -dirX, -dirY);
    if (hitAny || isBunkerBreaker) world.addHitStop(isBunkerBreaker ? 0.045 : 0.025);
    world.events.push(
      isBunkerBreaker ? 'bunker_breaker' : 'pilebunker_fire',
      p.x,
      p.y,
      24,
      dirX,
      dirY,
      isBunkerBreaker ? 1.5 : 1,
      0xf97316,
    );
  }

  onEcho(world: WeaponWorld, port: WeaponCombatPort, angle: number, power: number): void {
    const p = world.player;
    const stats = world.computedWeaponStats;
    const blast = port.fireProjectile(p.x, p.y, 24, angle, 0, true, false, {
      damage: stats.damage * power,
      area: stats.area,
      radius: 34 * stats.area,
      speed: 980,
      life: 0.2,
      knockbackXY: stats.knockbackXY * 0.8,
      knockbackZ: stats.knockbackZ * 0.8,
      pierce: 6,
      critChance: stats.critChance,
      critMultiplier: stats.critMultiplier,
      procCoeff: 0.5,
      color: 0xf97316,
      coreColor: 0xfef08a,
    });
    if (blast) blast.isPilebunker = true;
  }
}
