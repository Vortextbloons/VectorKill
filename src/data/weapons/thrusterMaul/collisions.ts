import type { WeaponWorld } from '../../../engine/world/WorldPorts';
import { damagePillar } from '../../../engine/PhysicsSystem';
import type { Enemy, PillarState, Projectile } from '../../types';
import type { WeaponCombatPort } from '../../weaponBehavior';
import { gold } from './config';

export interface MaulCollisionHost {
  readonly combat: WeaponCombatPort | null;
  addPressure(w: WeaponWorld, amount: number): void;
  bumpMeltdown(w: WeaponWorld, heatGain: number): void;
  spawnSiphonSpark(w: WeaponWorld, x: number, y: number, rank: number): void;
  hit(e: Enemy, amount: number, dx: number, dy: number, push: number, lift: number, q?: Projectile | null): boolean;
  salvage(w: WeaponWorld, e: Enemy): void;
  place(
    kind: 'blast' | 'scrap',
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
    const base = w.computedWeaponStats.damage;
    const damage = base * (1 + (isHomeRun ? 0.35 * homeRun : 0));

    if (isHomeRun && other && (e.maulPierceLeft ?? 0) > 0) {
      e.maulPierceLeft = (e.maulPierceLeft ?? 0) - 1;
      e.maulCooldown = 0.065;
    } else {
      e.maulCooldown = ball ? 0.065 : 0.28;
    }
    e.maulLastTarget = other?.id ?? -1;
    host.addPressure(w, 5);
    host.bumpMeltdown(w, 0.04);

    // Slag Siphon (r_pas_2a): slamming an enemy into a wall, pillar, or another enemy vents a molten spark that snaps back.
    const siphon = w.getSkillRank('r_pas_2a');
    if (siphon) {
      host.spawnSiphonSpark(w, e.x, e.y, siphon);
    }

    if (other) {
      const bowlMult = isHomeRun ? 0.6 + 0.25 * homeRun : ball ? 0.35 + ball * 0.25 : 0.32;
      if (host.hit(other, damage * bowlMult, dx, dy, isHomeRun ? 340 : ball ? 425 : 165, isHomeRun ? 95 : 120)) {
        host.salvage(w, other);
      }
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
      const demo = w.getMutationStacks('demolition_crew');
      if (demo) {
        host.place('blast', e.x, e.y, 0.05, 135, damage * demo);
        w.spawnParticleBurst(e.x, e.y, 28, 18, gold, 100, 320, 2, 6, 0.18, 0.5, 290, 'shard', true);
      }
    }

    const selfScale = isHomeRun && other ? 0.1 : other ? 0.25 : 0.8;
    if (e.state === 'alive' && host.hit(e, damage * selfScale, dx, dy, 0, 0)) {
      host.salvage(w, e);
    }
    w.events.pushOnce('maul_crash', e.x, e.y, e.z);
    w.spawnRingParticle(e.x, e.y, e.z + 15, 6, isHomeRun ? 64 : 53, gold, 0.18, true);
}
