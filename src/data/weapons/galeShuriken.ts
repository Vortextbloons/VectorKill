import type { Projectile } from '../types';
import type { WeaponWorld } from '../../engine/world/WorldPorts';
import type { WeaponBehavior, WeaponCombatPort, WeaponFireContext, WeaponUpdateContext } from '../weaponBehavior';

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
      const proj: Projectile | null = ctx.fireProjectile(p.x, p.y, 24, angle + offset, i, false, false);
      if (!proj) continue;
      proj.isShuriken = true;
      proj.shurikenSpin = i * 1.1;
      proj.shurikenLaunchAngle = proj.angle;
      proj.shurikenOrbitDone = false;
      proj.shurikenOrbitTimer = 0;
      proj.shurikenWhipTimer = 0;
      proj.shurikenSawCd = 0;
      proj.curveFactor = curveBase;
      proj.damage *= dmgScale;
      proj.color = bloodStacks > 0 ? 0xf43f5e : 0x06b6d4;
      proj.coreColor = bloodStacks > 0 ? 0xffe4e6 : 0xecfeff;
      if (bloodStacks > 0) {
        proj.scale *= bloodSizeMult;
        proj.radius *= bloodSizeMult;
      }
      if (ricochetStacks > 0) {
        proj.ricochetLeft += ricochetStacks * 2;
      }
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

  onUpdate(_ctx: WeaponUpdateContext): void {}
}
