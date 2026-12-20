import type { Projectile } from './types';
import type { WeaponId } from './types/ids';
import { ThrusterMaul } from './thrusterMaul';
import type { WeaponBehavior, WeaponFireContext } from './weaponBehavior';

interface VolleyModifiers {
  damageMult?: number;
  scaleMult?: number;
  forceCritFirst?: boolean;
  pierceBonus?: number;
  colorOverride?: number;
}

/**
 * Shared standard volley firing used by projectile weapons (Kinetic Slash & Spirit Bow).
 * Applies blood overcharge, optional per-weapon modifiers, and Folding Mirror silhouettes.
 */
function fireStandardVolley(ctx: WeaponFireContext, mods?: VolleyModifiers): void {
  const { world, angle, bloodStacks, bloodDmgMult, bloodSizeMult } = ctx;
  const p = world.player;
  const stats = world.computedWeaponStats;
  const count = stats.projectileCount;
  const spread = stats.spreadAngle;
  const dmgMult = mods?.damageMult ?? 1;
  const scaleMult = mods?.scaleMult ?? 1;
  const pierceBonus = mods?.pierceBonus ?? 0;
  let forceCritSpent = false;

  for (let i = 0; i < count; i++) {
    const offset = count > 1 ? (i - (count - 1) * 0.5) * spread : 0;
    const proj: Projectile | null = ctx.fireProjectile(p.x, p.y, 26, angle + offset, i, false, false);
    if (!proj) continue;

    if (bloodStacks > 0) {
      proj.damage *= bloodDmgMult;
      proj.scale *= bloodSizeMult;
      proj.radius *= bloodSizeMult;
      proj.color = 0xf43f5e;
      proj.coreColor = 0xffe4e6;
    }

    if (mods?.forceCritFirst && !forceCritSpent) {
      forceCritSpent = true;
      p.kineticCritReady = false;
      proj.damage *= 1.5;
      proj.critChance = 1;
      proj.color = 0xfef08a;
      world.spawnRingParticle(p.x, p.y, 22, 10, 52, 0xfef08a, 0.2, true);
    }

    if (dmgMult !== 1) proj.damage *= dmgMult;
    if (scaleMult !== 1) {
      proj.scale *= scaleMult;
      proj.radius *= scaleMult;
    }
    if (pierceBonus !== 0) proj.pierceLeft += pierceBonus;
    if (mods?.colorOverride !== undefined) {
      proj.critChance = 1;
      proj.color = mods.colorOverride;
    }

    // Folding Mirror Silhouette mimics weapon attacks from an opposite angle.
    for (let mi = 0; mi < world.activeMirrorSilhouetteCount; mi++) {
      const m = world.mirrorSilhouettes[mi]!;
      if (!m.active) continue;
      m.attackPoseTimer = world.weapon.animation.attackDuration;
      m.angle = proj.angle + Math.PI;
      const mirrorShot = ctx.fireProjectile(
        m.x,
        m.y,
        26,
        proj.angle + Math.PI,
        i,
        true,
        false,
        {
          damage: proj.damage * m.damageMult,
          area: proj.scale,
          radius: proj.radius,
          speed: proj.speed,
          life: proj.maxLife,
          knockbackXY: proj.knockbackXY * 0.8,
          knockbackZ: proj.knockbackZ * 0.8,
          pierce: Math.max(1, Math.round(proj.pierceLeft)),
          critChance: proj.critChance,
          critMultiplier: proj.critMultiplier,
          color: 0xe2e8f0,
          coreColor: 0x38bdf8,
        },
      );
      if (mirrorShot) {
        mirrorShot.alpha = 0.88;
      }
    }
  }
}

export class KineticSlashBehavior implements WeaponBehavior {
  onFire(ctx: WeaponFireContext): void {
    const { world } = ctx;
    const p = world.player;
    const mech = world.skillMechanics;
    const stats = world.computedWeaponStats;
    const isMoving = Math.hypot(p.vx, p.vy) > 40;

    // Momentum Cashout: pausing 0.35s drains Momentum into a massive crit wave & refunds 1s of Gale Step.
    let cashoutActive = false;
    let cashoutMult = 1;
    if (mech.momentumCashout && p.standStillTimer >= 0.35) {
      cashoutActive = true;
      const spent = p.momentum;
      cashoutMult = 1.6 + spent * 2.5;
      p.momentum = 0;
      p.standStillTimer = 0;
      const ab0 = p.abilities[0];
      if (ab0.charges < ab0.maxCharges) {
        ab0.cooldownLeft = Math.max(0.05, ab0.cooldownLeft - 1.0);
      }
      world.spawnRingParticle(p.x, p.y, 20, 12, 128, 0x38bdf8, 0.3, true);
      world.spawnParticleBurst(p.x, p.y, 20, 10, 0xfef08a, 90, 240, 2, 4.5, 0.16, 0.32, 120, 'spark', true);
      world.events.push('momentum_cashout', p.x, p.y, 26, 0, 0, spent, 0xfef08a);
      world.addShake(5, 0, -1);
      world.addHitStop(0.03);
    }

    // Velocity Edge VFX while moving (numeric scaling lives in StatResolver).
    if (mech.velocityEdge && isMoving) {
      world.spawnParticleBurst(p.x, p.y, 22, 2, 0x7dd3fc, 30, 90, 1.5, 3, 0.1, 0.2, 40, 'spark', true);
      world.events.pushOnce('velocity_edge', p.x, p.y, 24);
    }

    const kineticReady = mech.storedKinetic && p.kineticCritReady;
    fireStandardVolley(ctx, {
      forceCritFirst: kineticReady,
      damageMult: cashoutActive ? cashoutMult : 1,
      scaleMult: cashoutActive ? 1.45 : 1,
      pierceBonus: cashoutActive ? 2 : 0,
      colorOverride: cashoutActive ? 0xfef08a : undefined,
    });

    // Momentum Sheathe: every 4th slash spends a sliver of Momentum to fire a mini Tempest wave.
    if (mech.momentumSheathe && p.attackCounter % 4 === 0 && p.momentum >= 0.15) {
      p.momentum = Math.max(0, p.momentum - 0.12);
      const r = 135;
      world.spawnRingParticle(p.x, p.y, 18, 16, r, 0xf43f5e, 0.28, true);
      const cnt = world.spatialHash.queryRadius(p.x, p.y, r, world.queryScratch);
      for (let h = 0; h < cnt; h++) {
        const e = world.queryScratch[h]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        const dmg = Math.round(stats.damage * 1.15);
        e.hp -= dmg;
        e.hitFlashTimer = 0.05;
        world.acquireDamageNumber(e.x, e.y, e.z + 32, dmg, false, false, false);
        if (e.hp <= 0) {
          ctx.runAbilityKill(e, dmg);
          e.state = 'dying';
          e.deathTimer = 0.55;
        }
      }
    }
  }
}

export class SpiritBowBehavior implements WeaponBehavior {
  onFire(ctx: WeaponFireContext): void {
    const { world } = ctx;
    const p = world.player;
    const mech = world.skillMechanics;
    // Ghost Anchor keeps Overdraw active for 1.5s after a Piercing Dawn vault.
    const isStill = p.standStillTimer >= 0.18 || (mech.ghostAnchor && p.ghostAnchorTimer > 0);
    const overdrawActive = mech.overdraw && isStill;

    if (overdrawActive) {
      const ab0 = p.abilities[0];
      if (ab0.charges < ab0.maxCharges) {
        ab0.cooldownLeft = Math.max(0.05, ab0.cooldownLeft - 0.25);
      }
    }

    fireStandardVolley(ctx, {
      pierceBonus: overdrawActive ? 2 : 0,
    });

    // Volley Cadence: every 3rd bow shot fans 2 extra angled arrows (3 at rank 2).
    if (mech.volleyCadence && p.attackCounter % 3 === 0) {
      ctx.spawnVolleyArrow(-0.17, 0.65);
      ctx.spawnVolleyArrow(0.17, 0.65);
      if (mech.volleyCadenceRank >= 2) ctx.spawnVolleyArrow(0, 0.65);
    }
  }
}

export const WEAPON_BEHAVIORS = {
  kinetic_slash: () => new KineticSlashBehavior(),
  spirit_bow: () => new SpiritBowBehavior(),
  thruster_maul: () => new ThrusterMaul(),
} as const satisfies Record<WeaponId, () => WeaponBehavior>;

export function createWeaponBehavior(id: WeaponId): WeaponBehavior {
  const factory = WEAPON_BEHAVIORS[id];
  if (!factory) {
    throw new Error(`No weapon behavior registered for id: ${id}`);
  }
  return factory();
}
