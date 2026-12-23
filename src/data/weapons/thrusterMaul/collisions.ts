import type { WeaponWorld } from '../../../engine/world/WorldPorts';
import { damagePillar } from '../../../engine/PhysicsSystem';
import type { Enemy, PillarState, Projectile } from '../../types';
import type { WeaponCombatPort } from '../../weaponBehavior';
import { RICOCHET_MAUL_DAMAGE_KEEP } from '../../mutations';
import { fire, gold } from './config';

export interface MaulCollisionHost {
  readonly combat: WeaponCombatPort | null;
  addPressure(w: WeaponWorld, amount: number): void;
  bumpMeltdown(w: WeaponWorld, heatGain: number): void;
  spawnSiphonSpark(w: WeaponWorld, x: number, y: number, rank: number): void;
  detonateChargeOn(w: WeaponWorld, e: Enemy, spread: boolean): boolean;
  hit(e: Enemy, amount: number, dx: number, dy: number, push: number, lift: number, q?: Projectile | null): boolean;
  place(
    kind: 'blast',
    x: number,
    y: number,
    life: number,
    radius: number,
    damage: number,
    angle?: number,
    target?: Enemy | null,
    aux?: number,
  ): void;
}

export function resolveMaulCollision(host: MaulCollisionHost, w: WeaponWorld, e: Enemy, other: Enemy | null, dx: number, dy: number, pillar?: PillarState): void {
    const homeRun = w.getSkillRank('r_wpn_2a');
    const isHomeRun = !!e.maulHomeRun && homeRun > 0;
    const ignoreCooldownForPillar = isHomeRun && !!pillar && !pillar.destroyed;
    if (
      !host.combat ||
      !e.maulFlight ||
      (!ignoreCooldownForPillar && (e.maulCooldown ?? 0) > 0) ||
      (other && (other.id === e.maulLastTarget || other.spawnDelay > 0))
    ) {
      return;
    }
    const ball = w.getMutationStacks('wrecking_ball');
    const ricochet = w.getMutationStacks('ricochet_maul');
    const base = w.computedWeaponStats.damage;
    const bounceCount = e.maulBounces ?? 0;
    // Ricochet Maul: each bounce keeps only part of the last impact's damage (multiplicative, so it never goes negative).
    const bounceAmp = ricochet ? RICOCHET_MAUL_DAMAGE_KEEP ** bounceCount : 1;
    const damage = base * (1 + (isHomeRun ? 0.35 * homeRun : 0)) * bounceAmp;

    if (isHomeRun && other && (e.maulPierceLeft ?? 0) > 0) {
      e.maulPierceLeft = (e.maulPierceLeft ?? 0) - 1;
      e.maulCooldown = 0.065;
    } else {
      e.maulCooldown = ball || ricochet ? 0.065 : 0.28;
    }
    e.maulLastTarget = other?.id ?? -1;
    host.addPressure(w, 5);
    host.bumpMeltdown(w, 0.05);

    // Slag Siphon (r_pas_2a): slamming an enemy into a wall, pillar, or another enemy vents a molten spark that snaps back.
    const siphon = w.getSkillRank('r_pas_2a');
    if (siphon) {
      host.spawnSiphonSpark(w, e.x, e.y, siphon);
      w.spawnLightningBolt(e.x, e.y, e.z + 20, w.player.x, w.player.y, 24, 0xffd166, 0.16);
    }

    // Live Grenade (thermite_core): crashing a charged enemy chain-detonates immediately!
    host.detonateChargeOn(w, e, true);

    if (other) {
      const bowlMult = isHomeRun ? 0.75 + 0.25 * homeRun : ball ? 0.3 + ball * 0.18 : 0.3;
      host.hit(other, damage * bowlMult, dx, dy, isHomeRun ? 340 : ball ? 425 : 165, isHomeRun ? 95 : 120);
      host.detonateChargeOn(w, other, true);
      if (ball >= 3 && (e.maulChain ?? 0) < 3 && !other.maulFlight) {
        other.maulFlight = 1;
        other.maulChain = (e.maulChain ?? 0) + 1;
        other.maulLastTarget = e.id;
      }
    } else {
      if (pillar && !pillar.destroyed) {
        damagePillar(w, pillar, isHomeRun ? pillar.hp : damage, dx, dy);
        if (pillar.destroyed) host.addPressure(w, 15);
      }
    }

    const selfScale = isHomeRun && other ? 0.1 : other ? 0.25 : 0.8;
    if (e.state === 'alive') {
      host.hit(e, damage * selfScale, dx, dy, 0, 0);
    }

    // Ricochet Maul: reflect velocity off walls, pillars, and other enemies like a pinball!
    const maxBounces = ricochet ? 1 + ricochet : 0;
    if (ricochet && bounceCount < maxBounces) {
      const len = Math.hypot(dx, dy) || 1;
      const nx = dx / len;
      const ny = dy / len;
      const dot = e.vx * nx + e.vy * ny;
      const speedBefore = Math.hypot(e.vx, e.vy);
      if (dot > 0) {
        e.vx -= 2 * dot * nx;
        e.vy -= 2 * dot * ny;
      } else {
        e.vx = -nx * Math.max(420, speedBefore);
        e.vy = -ny * Math.max(420, speedBefore);
      }
      const speedAfter = Math.hypot(e.vx, e.vy) || 1;
      const boost = Math.max(460, Math.min(920, speedBefore * 1.1));
      e.vx = (e.vx / speedAfter) * boost;
      e.vy = (e.vy / speedAfter) * boost;
      e.vz = Math.max(e.vz, 130);
      e.maulBounces = bounceCount + 1;
      e.maulFlight = Math.max(e.maulFlight ?? 0, 1.4);
      e.maulCooldown = 0.09;
      w.spawnRingParticle(e.x, e.y, e.z + 16, 10, 62 + bounceCount * 8, gold, 0.22, true);
      w.spawnParticleBurst(e.x, e.y, e.z + 16, 10, fire, 90, 290, 2, 5, 0.14, 0.3, 180, 'spark', true);
      w.events.push('maul_ricochet', e.x, e.y, e.z + 14, -nx, -ny, bounceCount + 1, gold);
      w.addShake(4 + Math.min(4, bounceCount), -nx, -ny);
    } else {
      w.events.pushOnce('maul_crash', e.x, e.y, e.z);
      w.spawnRingParticle(e.x, e.y, e.z + 15, 6, isHomeRun ? 64 : 53, gold, 0.18, true);
    }
}
