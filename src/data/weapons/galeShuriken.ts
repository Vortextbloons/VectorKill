import type { Projectile } from '../types';
import type { WeaponWorld } from '../../engine/world/WorldPorts';
import type {
  WeaponBehavior,
  WeaponCombatPort,
  WeaponFireContext,
  WeaponShadowEchoContext,
  WeaponUpdateContext,
} from '../weaponBehavior';
import { updateGaleShurikenCurve, updateWhiplashAndSlipknot } from '../../engine/combat/mechanics/galeShuriken';

/**
 * Kensei alternate weapon: Gale Shuriken (Curving Fan).
 * Fires a rapid 3-shuriken spread that curves continuously based on Kensei's
 * lateral movement relative to each projectile's flight direction.
 */
export class GaleShurikenBehavior implements WeaponBehavior {
  readonly previewSound = 'shuriken_throw' as const;

  onFire(ctx: WeaponFireContext): void {
    const { world, angle, bloodStacks, bloodDmgMult, bloodSizeMult } = ctx;
    const p = world.player;
    const stats = world.computedWeaponStats;
    const razorRank = world.getSkillRank('gs_wpn_2a');
    const edgeRank = world.getSkillRank('gs_wpn_1');
    const orbitStacks = world.getMutationStacks('shuriken_whirl');
    const ricochetStacks = world.getMutationStacks('zephyr_ricochet');
    const isTyphoon = world.hasSkill('gs_wpn_key') && p.attackCounter > 0 && p.attackCounter % 4 === 0;

    const count = Math.max(1, stats.projectileCount + razorRank);
    const spread = stats.spreadAngle;
    const curveBase = 2.65 + edgeRank * 0.28 + orbitStacks * 0.4;
    const dmgScale = (1 + edgeRank * 0.15) * (bloodStacks > 0 ? bloodDmgMult : 1);

    for (let i = 0; i < count; i++) {
      const offset = count > 1 ? (i - (count - 1) * 0.5) * spread : 0;
      const isOuterPincer = razorRank > 0 && count >= 3 && (i === 0 || i === count - 1);
      const proj: Projectile | null = ctx.fireProjectile(p.x, p.y, 24, angle + offset, i, false, false);
      if (!proj) continue;
      proj.isShuriken = true;
      proj.shurikenSpin = i * 1.1;
      proj.shurikenLaunchAngle = proj.angle;
      proj.baseAngle = angle;
      proj.shurikenOrbitDone = false;
      proj.shurikenOrbitTimer = 0;
      proj.shurikenWhipTimer = 0;
      proj.shurikenSawCd = 0;
      proj.shurikenReturnDone = false;
      proj.shurikenPincer = isOuterPincer;
      proj.curveFactor = curveBase;
      proj.damage *= dmgScale;
      proj.color = bloodStacks > 0 ? 0xf43f5e : isOuterPincer ? 0x22d3ee : 0x06b6d4;
      proj.coreColor = bloodStacks > 0 ? 0xffe4e6 : 0xecfeff;
      if (isOuterPincer) {
        const pincerScale = 1.08 + razorRank * 0.1;
        proj.scale *= pincerScale;
        proj.radius *= pincerScale;
        proj.damage *= 1 + 0.12 * (razorRank - 1);
      }
      if (bloodStacks > 0) {
        proj.scale *= bloodSizeMult;
        proj.radius *= bloodSizeMult;
      }
      if (ricochetStacks > 0) {
        proj.ricochetLeft += ricochetStacks * 2;
      }
    }

    if (edgeRank > 0 && p.attackCounter % 3 === 0) {
      world.spawnRingParticle(p.x, p.y, 16, 14, 52, 0x06b6d4, 0.22, true);
    }

    if (isTyphoon) {
      const chakram = ctx.fireProjectile(p.x, p.y, 26, angle, 99, false, false, {
        damage: stats.damage * (2.4 + edgeRank * 0.25),
        area: stats.area * 1.65,
        radius: 42 * stats.area,
        speed: stats.projectileSpeed * 0.65,
        life: 1.5,
        knockbackXY: 90,
        knockbackZ: 70,
        pierce: 12,
        critChance: stats.critChance + 0.15,
        critMultiplier: stats.critMultiplier,
        procCoeff: 0.9,
        color: 0x38bdf8,
        coreColor: 0xffffff,
      });
      if (chakram) {
        chakram.isShuriken = true;
        chakram.shurikenChakram = true;
        chakram.shurikenChakramResetDone = false;
        chakram.shurikenLaunchAngle = angle;
        chakram.curveFactor = curveBase * 0.7;
        chakram.vacuumMode = true;
        chakram.shurikenSpin = 0;
      }
      world.spawnRingParticle(p.x, p.y, 24, 12, 74, 0x22d3ee, 0.28, true);
      world.addShake(4, Math.cos(angle), Math.sin(angle));
    }

    world.spawnParticleBurst(
      p.x + Math.cos(angle) * 18,
      p.y + Math.sin(angle) * 18,
      24,
      4,
      0x67e8f9,
      60,
      150,
      1.5,
      3.2,
      0.1,
      0.22,
      30,
      'spark',
      true,
    );
    world.events.push('shuriken_throw', p.x, p.y, 24, Math.cos(angle), Math.sin(angle), count, 0x06b6d4);
  }

  onEcho(world: WeaponWorld, port: WeaponCombatPort, angle: number, power: number): void {
    const p = world.player;
    const stats = world.computedWeaponStats;
    const count = 3;
    const spread = stats.spreadAngle;
    for (let i = 0; i < count; i++) {
      const offset = (i - 1) * spread;
      const proj = port.fireProjectile(p.x, p.y, 24, angle + offset, i, true, false, {
        damage: stats.damage * power,
        area: stats.area * 0.95,
        radius: 20,
        speed: stats.projectileSpeed * 0.95,
        life: stats.duration,
        knockbackXY: stats.knockbackXY * 0.8,
        knockbackZ: stats.knockbackZ * 0.8,
        pierce: stats.pierce,
        critChance: stats.critChance,
        critMultiplier: stats.critMultiplier,
        procCoeff: 0.45,
        color: 0xa5b4fc,
        coreColor: 0xe0e7ff,
      });
      if (proj) {
        proj.isShuriken = true;
        proj.shurikenLaunchAngle = proj.angle;
        proj.curveFactor = 2.6;
        proj.alpha = 0.86;
      }
    }
  }

  onUpdate(ctx: WeaponUpdateContext): void {
    // Weapon-owned projectile steering runs through the shared per-projectile hook below.
    void ctx;
  }

  onShadowEcho(ctx: WeaponShadowEchoContext): void {
    const stats = ctx.world.computedWeaponStats;
    for (let k = -1; k <= 1; k++) {
      const proj = ctx.fireProjectile(ctx.x, ctx.y, ctx.z, ctx.angle + k * 0.26, k + 1, true, false, {
        damage: ctx.damage,
        area: stats.area * ctx.areaMult,
        radius: 22 * ctx.areaMult,
        speed: stats.projectileSpeed,
        life: stats.duration,
        knockbackXY: stats.knockbackXY * 0.8,
        knockbackZ: stats.knockbackZ * 0.8,
        pierce: stats.pierce,
        critChance: ctx.critChance,
        critMultiplier: ctx.critMultiplier,
        procCoeff: ctx.procCoeff,
        color: ctx.color,
        coreColor: ctx.coreColor,
      });
      if (proj) {
        proj.isShuriken = true;
        proj.curveFactor = 2.6;
        proj.shurikenLaunchAngle = proj.angle;
        proj.alpha = 0.85;
      }
    }
  }

  updateAltWorld(world: WeaponWorld, dt: number): void {
    updateWhiplashAndSlipknot(world, dt);
  }

  onProjectileUpdate(world: WeaponWorld, proj: Projectile, dt: number): void {
    if (proj.isShuriken) updateGaleShurikenCurve(world, proj, dt);
  }

  onProjectileHit(
    world: WeaponWorld,
    proj: Projectile,
    enemy: import('../types').Enemy,
    _dirX: number,
    _dirY: number,
    _isCrit: boolean,
    _damage: number,
    port: WeaponCombatPort,
  ): void {
    if (!proj.isShuriken || proj.shurikenLaunchAngle === undefined || enemy.state !== 'alive') return;
    const cwRank = world.getSkillRank('gs_wpn_2b');
    if (cwRank <= 0) return;
    let delta = proj.angle - proj.shurikenLaunchAngle;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    if (Math.abs(delta) <= 0.96) return;
    const perpX = -Math.sin(proj.shurikenLaunchAngle) * Math.sign(delta);
    const perpY = Math.cos(proj.shurikenLaunchAngle) * Math.sign(delta);
    const bonusForce = (320 + cwRank * 110) * (1 - enemy.displacementResist);
    enemy.vx += perpX * bonusForce;
    enemy.vy += perpY * bonusForce;
    world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 20, Math.atan2(perpY, perpX), 48, 0x67e8f9, 0.16);
    if ((enemy.crosswindTimer ?? 0) > 0) {
      enemy.crosswindTimer = 0;
      const blastDmg = world.computedWeaponStats.damage * (1.2 + cwRank * 0.45);
      port.dealRadialBurst(enemy.x, enemy.y, 92 + cwRank * 16, blastDmg, 0x67e8f9, -1, 140 + cwRank * 40, 210 + cwRank * 50, true);
      world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 24, 0.78, 72, 0xffffff, 0.2);
      world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 24, -0.78, 72, 0x22d3ee, 0.2);
      world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 18, 10, 86, 0x67e8f9, 0.24, true);
      world.events.pushOnce('shuriken_crosswind', enemy.x, enemy.y, enemy.z + 22);
    } else {
      enemy.crosswindTimer = 0.65;
    }
  }
}
