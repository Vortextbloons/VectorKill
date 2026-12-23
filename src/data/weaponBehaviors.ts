import { createDamageRequest } from '../engine/combat/DamagePolicies';
import type { DamageRequest, Projectile } from './types';
import type { WeaponId } from './types/ids';
import { PrismLockRifle } from './weapons/prismLock';
import { ThrusterMaul } from './weapons/thrusterMaul';
import { GaleShurikenBehavior } from './weapons/galeShuriken';
import { SpiritRepeaterBehavior } from './weapons/spiritRepeater';
import { FurnacePilebunkerBehavior } from './weapons/furnacePilebunker';
import type { WeaponBehavior, WeaponFireContext } from './weaponBehavior';

// Shared reusable DamageRequest for Momentum Sheathe (zero per-hit allocation).
const sheatheRequest: DamageRequest = createDamageRequest('secondaryEffect', {
  source: 'ability',
  target: null!,
  baseDamage: 0,
  dirX: 0,
  dirY: 0,
  knockbackXY: 0,
  knockbackZ: 0,
  color: 0xf43f5e,
});

interface StandardVolleyOptions {
  forceCritFirst: boolean;
  damageMult: number;
  scaleMult: number;
  pierceBonus: number;
  /** Non-null forces a guaranteed crit tinted by this color (e.g. Momentum Cashout). */
  colorOverride: number | null;
  /** Cascade coefficient stamped on this volley's shots (Momentum Cashout spend-all wave). */
  procCoeffOverride?: number;
}

const kineticVolleyOptions: StandardVolleyOptions = {
  forceCritFirst: false,
  damageMult: 1,
  scaleMult: 1,
  pierceBonus: 0,
  colorOverride: null,
};

const bowVolleyOptions: StandardVolleyOptions = {
  forceCritFirst: false,
  damageMult: 1,
  scaleMult: 1,
  pierceBonus: 0,
  colorOverride: null,
};

/**
 * Shared standard volley firing used by projectile weapons (Kinetic Slash & Spirit Bow).
 * Takes a reusable options object so per-attack calls stay allocation-free.
 */
function fireStandardVolley(ctx: WeaponFireContext, options: StandardVolleyOptions): void {
  const { world, angle, bloodStacks, bloodDmgMult, bloodSizeMult } = ctx;
  const p = world.player;
  const stats = world.computedWeaponStats;
  const count = stats.projectileCount;
  const spread = stats.spreadAngle;
  let forceCritSpent = false;

  for (let i = 0; i < count; i++) {
    const offset = count > 1 ? (i - (count - 1) * 0.5) * spread : 0;
    const proj: Projectile | null = ctx.fireProjectile(p.x, p.y, 26, angle + offset, i, false, false);
    if (!proj) continue;
    if (options.procCoeffOverride !== undefined) proj.procCoeff = options.procCoeffOverride;

    if (bloodStacks > 0) {
      proj.damage *= bloodDmgMult;
      proj.scale *= bloodSizeMult;
      proj.radius *= bloodSizeMult;
      proj.color = 0xf43f5e;
      proj.coreColor = 0xffe4e6;
    }

    if (options.forceCritFirst && !forceCritSpent) {
      forceCritSpent = true;
      p.kineticCritReady = false;
      proj.damage *= 1.5;
      proj.critChance = 1;
      proj.color = 0xfef08a;
      world.spawnRingParticle(p.x, p.y, 22, 10, 58, 0xfef08a, 0.24, true);
      world.spawnSlashLine(p.x, p.y, 24, proj.angle + 0.6, 52, 0xffffff, 0.18);
      world.spawnSlashLine(p.x, p.y, 24, proj.angle - 0.6, 52, 0xfef08a, 0.18);
    }

    if (options.damageMult !== 1) proj.damage *= options.damageMult;
    if (options.scaleMult !== 1) {
      proj.scale *= options.scaleMult;
      proj.radius *= options.scaleMult;
    }
    if (options.pierceBonus !== 0) proj.pierceLeft += options.pierceBonus;
    if (options.colorOverride !== null) {
      proj.critChance = 1;
      proj.color = options.colorOverride;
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
      cashoutMult = 2.0 + spent * 3.0;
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

    kineticVolleyOptions.forceCritFirst = mech.storedKinetic && p.kineticCritReady;
    kineticVolleyOptions.damageMult = cashoutActive ? cashoutMult : 1;
    kineticVolleyOptions.scaleMult = cashoutActive ? 1.45 : 1;
    kineticVolleyOptions.pierceBonus = cashoutActive ? 2 : 0;
    kineticVolleyOptions.colorOverride = cashoutActive ? 0xfef08a : null;
    // Spending all Momentum on one wave is a rare, deliberate trigger: cascade at full strength.
    kineticVolleyOptions.procCoeffOverride = cashoutActive ? 1.2 : undefined;
    fireStandardVolley(ctx, kineticVolleyOptions);

    // Momentum Sheathe: every 4th slash spends a sliver of Momentum to fire a mini Tempest wave.
    if (mech.momentumSheathe && p.attackCounter % 4 === 0 && p.momentum >= 0.15) {
      p.momentum = Math.max(0, p.momentum - 0.12);
      const r = 150;
      const dmg = Math.round(stats.damage * 1.5);
      world.spawnRingParticle(p.x, p.y, 18, 16, r, 0xf43f5e, 0.28, true);
      for (let k = 0; k < 6; k++) {
        world.spawnSlashLine(p.x, p.y, 22, (k / 6) * Math.PI * 2, r * 0.68, k % 2 === 0 ? 0xf43f5e : 0xffffff, 0.18);
      }
      world.events.pushOnce('momentum_sheathe', p.x, p.y, 22);
      const cnt = world.spatialHash.queryRadius(p.x, p.y, r, world.queryScratch);
      for (let h = 0; h < cnt; h++) {
        const e = world.queryScratch[h]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        sheatheRequest.target = e;
        sheatheRequest.baseDamage = dmg;
        sheatheRequest.dirX = e.x - p.x;
        sheatheRequest.dirY = e.y - p.y;
        ctx.applyDamage(sheatheRequest);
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
        ab0.cooldownLeft = Math.max(0.05, ab0.cooldownLeft - 0.5);
      }
      world.spawnParticleBurst(p.x + p.facingX * 18, p.y + p.facingY * 18, 24, 3, 0x34d399, 45, 115, 1.4, 2.8, 0.1, 0.2, 20, 'spark', true);
    }

    bowVolleyOptions.pierceBonus = overdrawActive ? 2 : 0;
    fireStandardVolley(ctx, bowVolleyOptions);

    // Volley Cadence: every 3rd bow shot fans 2 extra angled arrows (3 at rank 2).
    if (mech.volleyCadence && p.attackCounter % 3 === 0) {
      ctx.spawnVolleyArrow(-0.17, 0.65);
      ctx.spawnVolleyArrow(0.17, 0.65);
      if (mech.volleyCadenceRank >= 2) ctx.spawnVolleyArrow(0, 0.65);
      world.spawnRingParticle(p.x + p.facingX * 16, p.y + p.facingY * 16, 24, 6, 36, 0x34d399, 0.2, true);
      world.events.pushOnce('volley_fan', p.x, p.y, 24);
    }
  }
}

export const WEAPON_BEHAVIORS = {
  kinetic_slash: () => new KineticSlashBehavior(),
  spirit_bow: () => new SpiritBowBehavior(),
  thruster_maul: () => new ThrusterMaul(),
  prism_lock_rifle: () => new PrismLockRifle(),
  gale_shuriken: () => new GaleShurikenBehavior(),
  spirit_repeater: () => new SpiritRepeaterBehavior(),
  furnace_pilebunker: () => new FurnacePilebunkerBehavior(),
} as const satisfies Record<WeaponId, () => WeaponBehavior>;

export function createWeaponBehavior(id: WeaponId): WeaponBehavior {
  const factory = WEAPON_BEHAVIORS[id];
  if (!factory) {
    throw new Error(`No weapon behavior registered for id: ${id}`);
  }
  return factory();
}
