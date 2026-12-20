import type { WeaponWorld } from '../../../engine/world/WorldPorts';
import { applyBurnStack } from '../../../engine/combat/StatusEffectSystem';
import type { Enemy, Projectile } from '../../types';
import { gold, slagColor, type ForgeFieldKind } from './config';

export interface BastionHost {
  bx: number;
  by: number;
  radius: number;
  bastion: number;
  pulse: number;
  reach(w: WeaponWorld): number;
  shotSpeed(x: number, y: number): number;
  repair(w: WeaponWorld, n: number): void;
  place(
    kind: ForgeFieldKind,
    x: number,
    y: number,
    life: number,
    radius: number,
    damage: number,
    angle?: number,
    target?: Enemy | null,
    aux?: number,
  ): void;
  hit(e: Enemy, amount: number, dx: number, dy: number, push: number, lift: number, q?: Projectile | null): boolean;
  spawnSiphonSpark(w: WeaponWorld, x: number, y: number, rank: number): void;
}

export function performBastionCollapse(host: BastionHost, w: WeaponWorld): void {
    const p = w.player;
    const base = w.computedWeaponStats.damage;
    const x = host.bx;
    const y = host.by;
    const r = host.radius;
    host.bastion = 0;

    // Yank every nearby enemy straight into the player's Perfect Impact sweet spot!
    const reach = host.reach(w);
    const spotDist = reach * 0.86;
    const faceX = Math.cos(p.facingAngle);
    const faceY = Math.sin(p.facingAngle);
    const pullR = r * 1.45;
    let pulled = 0;
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d > pullR) continue;
      const spread = ((pulled % 5) - 2) * 0.12;
      const a = p.facingAngle + spread;
      const resist = e.displacementResist;
      const tx = p.x + Math.cos(a) * spotDist;
      const ty = p.y + Math.sin(a) * spotDist;
      if (resist < 0.7) {
        const blend = Math.max(0.55, 1 - resist * 0.6);
        e.x += (tx - e.x) * blend;
        e.y += (ty - e.y) * blend;
        e.vx = -faceX * 20;
        e.vy = -faceY * 20;
        e.stunTimer = Math.max(e.stunTimer, 0.6);
      } else {
        e.vx += ((tx - e.x) / (Math.hypot(tx - e.x, ty - e.y) || 1)) * 420 * (1 - resist * 0.5);
        e.vy += ((ty - e.y) / (Math.hypot(tx - e.x, ty - e.y) || 1)) * 420 * (1 - resist * 0.5);
      }
      pulled++;
    }
    p.weaponCooldownTimer = 0;

    w.spawnRingParticle(x, y, 14, pullR, 18, gold, 0.28, true);
    w.spawnRingParticle(p.x + faceX * spotDist, p.y + faceY * spotDist, 18, 56, 12, 0xfff5cc, 0.24, true);
    w.spawnParticleBurst(x, y, 22, 18, gold, 90, 290, 2, 5, 0.16, 0.36, 140, 'spark', true);
    host.place('blast', p.x + faceX * spotDist * 0.8, p.y + faceY * spotDist * 0.8, 0.18, r * 0.68, base * 1.5);
    w.addShake(9, faceX, faceY);
    w.addHitStop(0.055);
    w.events.pushOnce('forge_vent', x, y);
    w.events.pushOnce('maul_crash', x, y);
}

export function updateBastion(host: BastionHost, w: WeaponWorld, dt: number): void {
    const p = w.player;
    const mobile = w.hasSkill('r_ab2_key');
    const thunder = w.getSkillRank('r_ab2_2a');
    const smelter = w.getSkillRank('r_ab2_2b');
    const base = w.computedWeaponStats.damage;
    if (mobile) {
      host.bx = p.x;
      host.by = p.y;
    }
    const x = host.bx;
    const y = host.by;
    const r = host.radius;

    // Anvil Foundation: 8 + 2 * rank shield/s inside the ring.
    if (host.shotSpeed(p.x, p.y) < 1) {
      host.repair(w, (8 + 2 * w.getSkillRank('r_ab2_1')) * dt);
    }

    // Smelter Dome & Walking Fortress projectile interactions.
    if (smelter || mobile) {
      for (let i = w.activeEnemyProjectileCount - 1; i >= 0; i--) {
        const ep = w.enemyProjectiles[i]!;
        const d = Math.hypot(ep.x - x, ep.y - y);
        if (smelter && d <= r) {
          // Melt enemy shots crossing the ring into suspended slag orbs.
          host.place('slag_orb', ep.x, ep.y, 6, 22, base * (0.65 + 0.25 * smelter), 0, null, smelter);
          host.repair(w, 3 * smelter);
          w.spawnParticleBurst(ep.x, ep.y, ep.z, 8, slagColor, 30, 120, 2, 4.5, 0.14, 0.32, 90, 'ember', true);
          w.events.pushOnce('forge_blast', ep.x, ep.y);
          w.releaseEnemyProjectile(i);
          continue;
        }
        if (mobile && d <= r + ep.radius && d >= r - 28) {
          // Walking Fortress rim deflects enemy shots.
          const nx = d > 0.001 ? (ep.x - x) / d : 1;
          const ny = d > 0.001 ? (ep.y - y) / d : 0;
          const spd = Math.hypot(ep.vx, ep.vy) || 260;
          ep.vx = nx * spd;
          ep.vy = ny * spd;
          ep.x = x + nx * (r + ep.radius + 6);
          ep.y = y + ny * (r + ep.radius + 6);
          w.spawnParticleBurst(ep.x, ep.y, ep.z, 5, gold, 60, 180, 1.5, 3.5, 0.1, 0.22, 90, 'spark', true);
          w.events.pushOnce('edge_reflect', ep.x, ep.y);
        }
      }
    }

    // Enemy rim interactions: burn on entry, Walking Fortress shove, Thunderdome one-way magnetic cage.
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      const ux = e.x - x;
      const uy = e.y - y;
      const d = Math.hypot(ux, uy);
      if (d <= r && !e.bastionInside && d > r - 45) {
        applyBurnStack(e, base * 0.18, 2);
        w.events.pushOnce('ignite', e.x, e.y);
        if (mobile && d > 0.001) {
          e.vx += (ux / d) * 340 * (1 - e.displacementResist);
          e.vy += (uy / d) * 340 * (1 - e.displacementResist);
        }
      }

      if (thunder && e.bastionInside) {
        const limit = Math.max(20, r - e.radius);
        if (d > limit && d > 0.001) {
          const nx = ux / d;
          const ny = uy / d;
          const outward = e.vx * nx + e.vy * ny;
          e.x = x + nx * limit;
          e.y = y + ny * limit;
          if ((outward > 165 || (e.maulFlight ?? 0) > 0) && e.wallSlamCooldown <= 0) {
            e.wallSlamCooldown = 0.26;
            const bounce = (280 + 115 * thunder) * (1 - e.displacementResist);
            e.vx = -nx * bounce;
            e.vy = -ny * bounce;
            host.hit(e, base * (0.55 + 0.4 * thunder), -nx, -ny, 0, 80, null);
            const siphon = w.getSkillRank('r_pas_2a');
            if (siphon) host.spawnSiphonSpark(w, e.x, e.y, siphon);
            w.spawnRingParticle(e.x, e.y, e.z + 16, 8, 48, gold, 0.2, true);
            w.events.pushOnce('wall_slam', e.x, e.y, e.z + 20);
          } else {
            e.vx -= nx * Math.max(0, outward);
            e.vy -= ny * Math.max(0, outward);
          }
        }
      } else {
        e.bastionInside = d <= r;
      }
    }

    host.pulse -= dt;
    if (host.pulse <= 0) {
      host.pulse = 1;
      w.events.pushOnce('forge_bastion', x, y);
    }

    host.bastion -= dt;
    if (host.bastion <= 0) {
      if (mobile) {
        performBastionCollapse(host, w);
      } else {
        w.events.pushOnce('forge_vent', x, y);
      }
    }
}
