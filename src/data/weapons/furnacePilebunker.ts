import { createDamageRequest } from '../../engine/combat/DamagePolicies';
import { applyBurnStack } from '../../engine/combat/StatusEffectSystem';
import { damagePillar } from '../../engine/PhysicsSystem';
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
 * balls) and a crisp recoil kick that nudges Raigo backward.
 */
export class FurnacePilebunkerBehavior implements WeaponBehavior {
  readonly previewSound = 'pilebunker_fire' as const;
  readonly requiresTargetInRange = false;

  onFire(ctx: WeaponFireContext): void {
    const { world, angle } = ctx;
    const p = world.player;
    const stats = world.computedWeaponStats;
    const overboreRank = world.getSkillRank('fp_wpn_1');
    const bowlingRank = world.getSkillRank('fp_wpn_2a');
    const recoilRank = world.getSkillRank('fp_wpn_2b');
    const shrapnelRank = world.getSkillRank('fp_wpn_3');
    const snapStacks = world.getMutationStacks('hydraulic_snap');
    const flareStacks = world.getMutationStacks('concussive_flare');
    const thermiteStacks = world.getMutationStacks('thermite_spike');
    const isBunkerBreaker = world.hasSkill('fp_wpn_key') && p.attackCounter > 0 && p.attackCounter % 3 === 0;

    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const reach = (stats.range * (1 + overboreRank * 0.12) + flareStacks * 22) * (isBunkerBreaker ? 1.55 : 1);
    const halfCone = (0.34 + flareStacks * 0.1) * (isBunkerBreaker ? 1.2 : 1);
    const dmg = stats.damage * (1 + overboreRank * 0.16) * (isBunkerBreaker ? 1.85 : 1);
    const kbXY = (stats.knockbackXY + flareStacks * 180) * (isBunkerBreaker ? 1.35 : 1);
    const kbZ = stats.knockbackZ;

    const recoilMag = 145 + snapStacks * 45 + recoilRank * 30;
    p.vx -= dirX * recoilMag;
    p.vy -= dirY * recoilMag;
    if (snapStacks > 0) {
      p.weaponCooldownTimer = Math.max(0.26, p.weaponCooldownTimer * Math.pow(0.88, snapStacks));
    }

    const count = world.spatialHash.queryRadius(p.x + dirX * reach * 0.55, p.y + dirY * reach * 0.55, reach * 0.72, world.queryScratch);
    let hitAny = false;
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

      e.maulFlight = Math.max(e.maulFlight ?? 0, 0.55 + bowlingRank * 0.15);
      e.maulPierceLeft = Math.max(e.maulPierceLeft ?? 0, 3 + bowlingRank * 2);
      e.maulHomeRun = isBunkerBreaker || bowlingRank > 0;
      if (thermiteStacks > 0 || isBunkerBreaker) {
        applyBurnStack(e, Math.max(10, dmg * (0.28 + thermiteStacks * 0.2)), 3.2);
      }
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
      radius: (34 + flareStacks * 10) * stats.area,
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

    if (recoilRank > 0) {
      const rx = p.x - dirX * 48;
      const ry = p.y - dirY * 48;
      const rCnt = world.spatialHash.queryRadius(rx, ry, 76 + recoilRank * 18, world.queryScratch);
      for (let i = 0; i < rCnt; i++) {
        const e = world.queryScratch[i]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        recoilReq.target = e;
        recoilReq.baseDamage = stats.damage * (0.45 * recoilRank);
        recoilReq.dirX = -dirX;
        recoilReq.dirY = -dirY;
        recoilReq.knockbackXY = 360;
        recoilReq.knockbackZ = 95;
        ctx.applyDamage(recoilReq);
        applyBurnStack(e, 8 * recoilRank, 2.2);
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

    world.spawnSlashLine(p.x + dirX * 16, p.y + dirY * 16, 24, angle, reach, isBunkerBreaker ? 0xffffff : 0xfef08a, 0.16);
    world.spawnSlashLine(p.x + dirX * 16, p.y + dirY * 16, 24, angle + 0.18, reach * 0.85, 0xf97316, 0.15);
    world.spawnSlashLine(p.x + dirX * 16, p.y + dirY * 16, 24, angle - 0.18, reach * 0.85, 0xf97316, 0.15);
    world.spawnRingParticle(p.x + dirX * 36, p.y + dirY * 36, 24, 10, 56 + flareStacks * 14, isBunkerBreaker ? 0xfef08a : 0xff7a18, 0.2, true);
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
    world.events.push('pilebunker_fire', p.x, p.y, 24, dirX, dirY, isBunkerBreaker ? 1.5 : 1, 0xf97316);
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
