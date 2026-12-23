import { getEnemyArchetype } from '../../enemies';
import type { WeaponWorld } from '../../../engine/world/WorldPorts';
import { damagePillar } from '../../../engine/PhysicsSystem';
import { applyBurnStack, applySlowEffect } from '../../../engine/combat/StatusEffectSystem';
import type { Enemy, Projectile } from '../../types';
import type { WeaponCombatPort } from '../../weaponBehavior';
import { RICOCHET_MAUL_DAMAGE_KEEP } from '../../mutations';
import { fire, gold, slagColor, type ForgeField, type ForgeFieldKind } from './config';

export interface ForgeFieldHost {
  readonly throwPush: number;
  readonly throwCrit: boolean;
  readonly fields: ForgeField[];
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
  hit(e: Enemy, amount: number, dx: number, dy: number, push: number, lift: number, q?: Projectile | null, guaranteedCrit?: boolean): boolean;
  pull(w: WeaponWorld, x: number, y: number, radius: number, power: number): void;
  repair(w: WeaponWorld, n: number): void;
  addPressure(w: WeaponWorld, n: number): void;
  detonateSlagAt(w: WeaponWorld, enemy: Enemy): void;
  detonateChargeOn(w: WeaponWorld, enemy: Enemy, spread: boolean): boolean;
  shatterMonolith(w: WeaponWorld, f: ForgeField, combat: WeaponCombatPort): void;
  finishThrownMaul(w: WeaponWorld): void;
  finishHarpoon(w: WeaponWorld, ramId: number): void;
}

export function updateForgeFields(host: ForgeFieldHost, w: WeaponWorld, combat: WeaponCombatPort, dt: number): void {
    const p = w.player;
    const boundX = w.map.halfWidth - 14;
    const boundY = w.map.halfHeight - 14;
    for (let i = 0; i < host.fields.length; i++) {
      const f = host.fields[i]!;
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.target?.id === f.id && f.target.active) {
        f.x = f.target.x;
        f.y = f.target.y;
      }

      if (f.kind === 'monolith') {
        // Gentle ember drift from molten slag cracks.
        if (Math.random() < dt * 4) {
          w.spawnParticleBurst(f.x, f.y, 26, 1, slagColor, 12, 42, 1.5, 3, 0.14, 0.3, -80, 'ember', true);
        }
        // Push living enemies out of the monolith footprint & trigger wall-slams for flying foes.
        const r = f.radius;
        for (let j = 0; j < w.activeEnemyCount; j++) {
          const e = w.enemies[j]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          const dx = e.x - f.x;
          const dy = e.y - f.y;
          const minD = r + e.radius;
          const dSq = dx * dx + dy * dy;
          if (dSq >= minD * minD) continue;
          const d = Math.sqrt(dSq) || 1;
          const nx = dx / d;
          const ny = dy / d;
          e.x = f.x + nx * minD;
          e.y = f.y + ny * minD;
          const inward = -(e.vx * nx + e.vy * ny);
          if ((inward > 200 || (e.maulFlight ?? 0) > 0) && (e.maulCooldown ?? 0) <= 0) {
            e.maulCooldown = 0.16;
            const ricochet = w.getMutationStacks('ricochet_maul');
            // Ricochet Maul monolith slams fade with each bounce, like wall/pillar impacts.
            const slamDmg = w.computedWeaponStats.damage * 0.85 * (ricochet ? RICOCHET_MAUL_DAMAGE_KEEP ** (e.maulBounces ?? 0) : 1);
            host.hit(e, slamDmg, -nx, -ny, 0, 95, null);
            host.detonateChargeOn(w, e, true);
            host.addPressure(w, 6);
            f.aux -= slamDmg;
            w.spawnParticleBurst(e.x, e.y, e.z + 18, 9, gold, 70, 240, 2, 4.5, 0.14, 0.3, 180, 'spark', true);
            w.spawnRingParticle(f.x, f.y, 18, r, r + 32, slagColor, 0.2, true);
            if (ricochet && (e.maulBounces ?? 0) < 2 + ricochet) {
              const spd = Math.max(460, Math.min(900, Math.hypot(e.vx, e.vy) * 1.1));
              const dot = e.vx * nx + e.vy * ny;
              if (dot < 0) {
                e.vx -= 2 * dot * nx;
                e.vy -= 2 * dot * ny;
              } else {
                e.vx = nx * spd;
                e.vy = ny * spd;
              }
              const ns = Math.hypot(e.vx, e.vy) || 1;
              e.vx = (e.vx / ns) * spd;
              e.vy = (e.vy / ns) * spd;
              e.maulBounces = (e.maulBounces ?? 0) + 1;
              e.maulFlight = Math.max(e.maulFlight ?? 0, 1.3);
              w.events.push('maul_ricochet', e.x, e.y, e.z + 16, nx, ny, e.maulBounces, gold);
            } else {
              e.vx += nx * 160;
              e.vy += ny * 160;
              w.events.pushOnce('maul_crash', e.x, e.y, e.z + 16);
            }
          }
        }
        if (f.aux <= 0 || f.life <= 0) {
          host.shatterMonolith(w, f, combat);
        }
        continue;
      }

      if (f.kind === 'thrown_maul') {
        if (f.life <= 0) {
          host.finishThrownMaul(w);
          continue;
        }
        const dx = Math.cos(f.angle);
        const dy = Math.sin(f.angle);
        if (f.aux === 0) {
          // Outbound rocket maul phase
          const spd = 820;
          f.x += dx * spd * dt;
          f.y += dy * spd * dt;
          f.tick += dt;
          w.spawnParticleBurst(f.x - dx * 16, f.y - dy * 16, 22, 2, fire, 50, 160, 2, 4, 0.1, 0.22, 110, 'ember', true);

          // Hit enemies along the flight path
          for (let j = 0; j < w.activeEnemyCount; j++) {
            const e = w.enemies[j]!;
            if (e.state !== 'alive' || e.spawnDelay > 0 || (e.maulCooldown ?? 0) > 0) continue;
            if ((e.x - f.x) ** 2 + (e.y - f.y) ** 2 > (f.radius + e.radius) ** 2) continue;
            e.maulCooldown = 0.22;
            const charged = host.detonateChargeOn(w, e, true);
            host.hit(e, f.damage * (charged ? 1.15 : 1), dx, dy, 380 * host.throwPush, 120 * host.throwPush, null, host.throwCrit);
            e.maulFlight = 1.2;
            e.maulLastTarget = -1;
            host.addPressure(w, 4);
            w.spawnParticleBurst(e.x, e.y, e.z + 20, 7, gold, 80, 240, 2, 4.5, 0.12, 0.26, 160, 'spark', true);
            w.events.pushOnce('maul_hit', e.x, e.y, 20);
          }

          // Stick briefly in arena walls, pillars, or slag monoliths
          let stuck = false;
          if (Math.abs(f.x) >= boundX || Math.abs(f.y) >= boundY) {
            f.x = Math.max(-boundX, Math.min(boundX, f.x));
            f.y = Math.max(-boundY, Math.min(boundY, f.y));
            stuck = true;
          }
          if (!stuck) {
            for (let k = 0; k < w.pillars.length; k++) {
              const pil = w.pillars[k]!;
              if (pil.destroyed) continue;
              if (Math.hypot(f.x - pil.x, f.y - pil.y) <= pil.radius + 18) {
                damagePillar(w, pil, f.damage * 0.9, dx, dy);
                if (pil.destroyed) host.addPressure(w, 15);
                stuck = true;
                break;
              }
            }
          }
          if (!stuck) {
            for (let k = 0; k < host.fields.length; k++) {
              const mono = host.fields[k]!;
              if (mono.kind !== 'monolith' || mono.life <= 0) continue;
              if (Math.hypot(f.x - mono.x, f.y - mono.y) <= mono.radius + 18) {
                mono.aux -= f.damage;
                stuck = true;
                break;
              }
            }
          }
          if (stuck) {
            f.aux = 1;
            f.tick = 0.14;
            w.spawnRingParticle(f.x, f.y, 20, 10, 62, gold, 0.22, true);
            w.addShake(5, dx, dy);
            w.events.pushOnce('maul_perfect', f.x, f.y, 22);
          } else if (f.tick >= f.duration * 0.34) {
            f.aux = 2;
            w.events.pushOnce('maul_reel', f.x, f.y, 22);
          }
        } else if (f.aux === 1) {
          // Embedded impact pause before reeling back
          f.tick -= dt;
          if (f.tick <= 0) {
            f.aux = 2;
            w.events.pushOnce('maul_reel', f.x, f.y, 22);
          }
        } else {
          // Reel back along chain, dragging nearby enemies straight into Raigo's sweet spot!
          const tx = p.x - f.x;
          const ty = p.y - f.y;
          const dist = Math.hypot(tx, ty);
          if (dist < 38 || f.life <= 0.05) {
            f.life = 0;
            host.finishThrownMaul(w);
            continue;
          }
          const ux = tx / dist;
          const uy = ty / dist;
          const reelSpd = 960;
          f.x += ux * reelSpd * dt;
          f.y += uy * reelSpd * dt;
          for (let j = 0; j < w.activeEnemyCount; j++) {
            const e = w.enemies[j]!;
            if (e.state !== 'alive' || e.spawnDelay > 0) continue;
            const dSq = (e.x - f.x) ** 2 + (e.y - f.y) ** 2;
            if (dSq > (f.radius + e.radius + 26) ** 2) continue;
            const res = 1 - e.displacementResist;
            e.vx = ux * 420 * res;
            e.vy = uy * 420 * res;
            if ((e.maulCooldown ?? 0) <= 0) {
              e.maulCooldown = 0.25;
              host.hit(e, f.damage * 0.65, ux, uy, 140, 65, null);
              w.spawnParticleBurst(e.x, e.y, e.z + 18, 5, gold, 50, 170, 2, 4, 0.1, 0.22, 130, 'spark', true);
            }
          }
        }
        continue;
      }

      if (f.kind === 'harpoon') {
        if (f.life <= 0) {
          host.finishHarpoon(w, f.id);
          continue;
        }
        const dx = Math.cos(f.angle);
        const dy = Math.sin(f.angle);
        if (f.aux === 0) {
          const spd = 760;
          f.x += dx * spd * dt;
          f.y += dy * spd * dt;
          f.tick += dt;
          w.spawnParticleBurst(f.x - dx * 22, f.y - dy * 22, 18, 3, 0xff8726, 70, 210, 2, 5, 0.12, 0.26, 150, 'ember', true);

          let crashed = false;
          let pinned = 0;
          // Cowcatcher raises the harpoon's pin cap exactly like a manned ram (base harpoon holds 3).
          const scoop = w.getSkillRank('r_ab1_2a');
          const pinCap = scoop > 0 ? 2 * scoop : 3;
          for (let j = 0; j < w.activeEnemyCount; j++) {
            const e = w.enemies[j]!;
            if (e.state !== 'alive' || e.spawnDelay > 0) continue;
            if (e.ramId === f.id && (e.ramSlot ?? -1) >= 0) {
              pinned++;
              continue;
            }
            if (e.ramId === f.id) continue;
            if ((e.x - f.x) ** 2 + (e.y - f.y) ** 2 > (e.radius + 32) ** 2) continue;
            e.ramId = f.id;
            const boss = !!getEnemyArchetype(e.archetypeId).boss;
            if (!boss && pinned < pinCap) {
              e.ramSlot = pinned++;
              w.events.pushOnce('jet_pin', e.x, e.y, 18);
              w.spawnRingParticle(e.x, e.y, 18, 42, 12, gold, 0.2, true);
              host.addPressure(w, 4);
            } else {
              host.hit(e, f.damage * (boss ? 2.2 : 0.8), dx, dy, 260, 120, null);
              if (boss || (e.archetypeId === 'brute' && pinned > 0)) crashed = true;
            }
          }
          // Carry pinned enemies ahead of the unmanned harpoon
          let slot = 0;
          for (let j = 0; j < w.activeEnemyCount; j++) {
            const e = w.enemies[j]!;
            if (e.state !== 'alive' || e.ramId !== f.id || (e.ramSlot ?? -1) < 0) continue;
            const side = slot === 0 ? 0 : slot % 2 === 1 ? 26 : -26;
            const fwd = e.radius + 12 + (slot >= 3 ? 34 : 0);
            e.x = f.x + dx * fwd - dy * side;
            e.y = f.y + dy * fwd + dx * side;
            e.vx = e.vy = e.vz = e.z = 0;
            e.stunTimer = Math.max(e.stunTimer, 0.16);
            slot++;
          }

          if (Math.abs(f.x) >= boundX || Math.abs(f.y) >= boundY) {
            f.x = Math.max(-boundX, Math.min(boundX, f.x));
            f.y = Math.max(-boundY, Math.min(boundY, f.y));
            crashed = true;
          }
          if (!crashed) {
            for (let k = 0; k < w.pillars.length; k++) {
              const pil = w.pillars[k]!;
              if (pil.destroyed) continue;
              if (Math.hypot(f.x - pil.x, f.y - pil.y) <= pil.radius + 26) {
                damagePillar(w, pil, f.damage * 2.2, dx, dy);
                if (pil.destroyed) host.addPressure(w, 15);
                crashed = true;
                break;
              }
            }
          }
          if (!crashed) {
            for (let k = 0; k < host.fields.length; k++) {
              const mono = host.fields[k]!;
              if (mono.kind !== 'monolith' || mono.life <= 0) continue;
              if (Math.hypot(f.x - mono.x, f.y - mono.y) <= mono.radius + 26) {
                mono.aux -= f.damage * 2.4;
                crashed = true;
                break;
              }
            }
          }
          if (crashed || f.tick >= 0.72) {
            const burstR = crashed ? 128 : 88;
            for (let j = 0; j < w.activeEnemyCount; j++) {
              const e = w.enemies[j]!;
              if (e.state !== 'alive' || e.ramId !== f.id || (e.ramSlot ?? -1) < 0) continue;
              e.ramSlot = -1;
              e.stunTimer = crashed ? 1.5 : 0.45;
              host.detonateChargeOn(w, e, true);
              host.hit(e, f.damage * (crashed ? 3.2 : 1.1), dx, dy, crashed ? 90 : 420, crashed ? 120 : 155, null);
            }
            combat.dealRadialBurst(f.x, f.y, burstR, f.damage * (crashed ? 1.6 : 0.65), gold, -1, 460, 220);
            w.spawnRingParticle(f.x, f.y, 16, 18, burstR, fire, 0.3, true);
            w.addShake(crashed ? 10 : 5, dx, dy);
            if (crashed) w.addHitStop(0.065);
            w.events.pushOnce(crashed ? 'maul_crash' : 'forge_vent', f.x, f.y, 20);
            f.aux = 1;
            w.events.pushOnce('maul_reel', f.x, f.y, 20);
          }
        } else {
          const tx = p.x - f.x;
          const ty = p.y - f.y;
          const d = Math.hypot(tx, ty);
          if (d < 36 || f.life <= 0.05) {
            f.life = 0;
            host.finishHarpoon(w, f.id);
            continue;
          }
          f.x += (tx / d) * 1080 * dt;
          f.y += (ty / d) * 1080 * dt;
        }
        continue;
      }

      if (f.kind === 'conveyor') {
        const dx = Math.cos(f.angle);
        const dy = Math.sin(f.angle);
        const nx = -dy;
        const ny = dx;
        const halfLen = f.radius;
        const halfW = f.aux;
        const pushForce = f.damage;
        for (let j = 0; j < w.activeEnemyCount; j++) {
          const e = w.enemies[j]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          const rx = e.x - f.x;
          const ry = e.y - f.y;
          const along = rx * dx + ry * dy;
          const side = rx * nx + ry * ny;
          if (Math.abs(along) > halfLen || Math.abs(side) > halfW + e.radius * 0.5) continue;
          const res = 1 - e.displacementResist * 0.6;
          e.vx += dx * pushForce * res * dt;
          e.vy += dy * pushForce * res * dt;
          // Gently center enemies inside the glowing trench rails
          e.vx -= nx * side * 2.2 * res * dt;
          e.vy -= ny * side * 2.2 * res * dt;
          applySlowEffect(e, 0.25, 0.35);
        }
        for (let j = w.activeEnemyProjectileCount - 1; j >= 0; j--) {
          const ep = w.enemyProjectiles[j]!;
          const rx = ep.x - f.x;
          const ry = ep.y - f.y;
          const along = rx * dx + ry * dy;
          const side = rx * nx + ry * ny;
          if (Math.abs(along) > halfLen || Math.abs(side) > halfW) continue;
          ep.vx += dx * 280 * dt;
          ep.vy += dy * 280 * dt;
          ep.x += dx * 75 * dt;
          ep.y += dy * 75 * dt;
        }
        f.tick -= dt;
        if (f.tick <= 0) {
          f.tick = 0.22;
          const rOff = (Math.random() - 0.5) * halfLen * 1.6;
          const sOff = (Math.random() - 0.5) * halfW * 1.5;
          w.spawnParticleBurst(
            f.x + dx * rOff + nx * sOff,
            f.y + dy * rOff + ny * sOff,
            6, 1, gold, 40, 120, 1.5, 3, 0.14, 0.28, 30, 'spark', true,
          );
        }
        continue;
      }

      if (f.kind === 'siphon') {
        const dx = p.x - f.x;
        const dy = p.y - f.y;
        const d = Math.hypot(dx, dy);
        if (d < 34) {
          f.life = 0;
          host.repair(w, f.damage);
          host.addPressure(w, f.aux);
          w.spawnRingParticle(p.x, p.y, 20, 36, 6, gold, 0.22, true);
          w.events.pushOnce('shield_ready', p.x, p.y);
        } else {
          const spd = Math.min(900, 420 + (f.duration - f.life) * 650);
          f.x += (dx / d) * spd * dt;
          f.y += (dy / d) * spd * dt;
        }
        continue;
      }

      if (f.kind === 'scrap') {
        const d = Math.hypot(p.x - f.x, p.y - f.y);
        if (d < 32) {
          f.life = 0;
          host.repair(w, f.damage);
          w.spawnRingParticle(p.x, p.y, 18, 32, 5, 0x5eead4, 0.22, true);
          w.events.pushOnce('shield_ready', p.x, p.y);
        } else if (d < p.magnetRadius) {
          f.x += (p.x - f.x) * 10 * dt;
          f.y += (p.y - f.y) * 10 * dt;
        }
        continue;
      }

      if (f.kind === 'slipstream') {
        const rSq = f.radius * f.radius;
        if ((p.x - f.x) ** 2 + (p.y - f.y) ** 2 <= rSq) {
          if (p.slipstreamTimer <= 0.08) {
            p.slipstreamPower = Math.max(1.2, 1 + f.damage);
          }
          p.slipstreamTimer = Math.max(p.slipstreamTimer, 0.22);
        }
        f.tick -= dt;
        if (f.tick <= 0) {
          f.tick = 0.2;
          const slowStrength = 0.35 + 0.05 * f.aux;
          for (let j = 0; j < w.activeEnemyCount; j++) {
            const e = w.enemies[j]!;
            if (e.state === 'alive' && e.spawnDelay <= 0 && (e.x - f.x) ** 2 + (e.y - f.y) ** 2 <= rSq) {
              applySlowEffect(e, 0.45, slowStrength);
            }
          }
        }
        continue;
      }

      if (f.kind === 'slag') {
        f.tick -= dt;
        if (f.tick <= 0) {
          f.tick = 0.28;
          const rSq = f.radius * f.radius;
          const slowStrength = 0.40 + 0.10 * f.aux;
          w.spawnParticleBurst(f.x, f.y, 4, 2, slagColor, 18, 65, 2, 4.5, 0.18, 0.38, -90, 'ember', true);
          for (let j = 0; j < w.activeEnemyCount; j++) {
            const e = w.enemies[j]!;
            if (e.state === 'alive' && e.spawnDelay <= 0 && (e.x - f.x) ** 2 + (e.y - f.y) ** 2 <= rSq) {
              applySlowEffect(e, 0.48, slowStrength);
              applyBurnStack(e, f.damage, 2.0);
            }
          }
        }
        continue;
      }

      if (f.kind === 'slag_orb') {
        // Gently bob until batted by a hammer swing.
        continue;
      }

      if (f.kind === 'shrapnel') {
        const vx = Math.cos(f.angle) * 760;
        const vy = Math.sin(f.angle) * 760;
        f.x += vx * dt;
        f.y += vy * dt;
        f.tick -= dt;
        if (f.tick <= 0) {
          for (let j = 0; j < w.activeEnemyCount; j++) {
            const e = w.enemies[j]!;
            if (e.state !== 'alive' || e.spawnDelay > 0 || e.id === f.id) continue;
            if ((e.x - f.x) ** 2 + (e.y - f.y) ** 2 > (f.radius + e.radius) ** 2) continue;
            const wasBurning = e.burnTimer > 0;
            host.hit(e, f.damage, Math.cos(f.angle), Math.sin(f.angle), 120, 45, null);
            applyBurnStack(e, f.damage * 0.25, 2.0);
            if (wasBurning) host.detonateSlagAt(w, e);
            w.spawnParticleBurst(e.x, e.y, 20, 5, gold, 60, 180, 2, 4, 0.12, 0.26, 140, 'spark', true);
            f.id = e.id;
            f.tick = 0.08;
            f.aux -= 1;
            if (f.aux <= 0) f.life = 0;
            break;
          }
        }
        continue;
      }

      if (f.kind === 'ember') {
        f.x += Math.cos(f.angle) * 680 * dt;
        f.y += Math.sin(f.angle) * 680 * dt;
        const hitTarget = w.spatialHash.queryNearest(f.x, f.y, 32);
        if (hitTarget) {
          f.life = 0;
        }
        if (f.life > 0) continue;
        combat.dealRadialBurst(f.x, f.y, f.radius, f.damage, fire, -1, 210, 130);
        w.spawnRingParticle(f.x, f.y, 14, 14, f.radius, gold, 0.26, true);
        if (hitTarget && hitTarget.burnTimer > 0) host.detonateSlagAt(w, hitTarget);
        w.events.pushOnce('forge_blast', f.x, f.y);
        continue;
      }

      if (f.kind === 'anvil_wave') {
        if (f.life > 0) continue;
        const lift = 240 + 60 * f.aux;
        combat.dealRadialBurst(f.x, f.y, f.radius, f.damage, gold, -1, 80, lift);
        w.spawnRingParticle(f.x, f.y, 10, 24, f.radius, gold, 0.34, true);
        w.spawnRingParticle(f.x, f.y, 18, 18, f.radius * 0.72, 0xfff7cf, 0.26, true);
        w.addShake(6, 0, 1);
        w.events.pushOnce('anvil_resonance', f.x, f.y);
        continue;
      }

      if (f.kind === 'well' || f.kind === 'flame') {
        f.tick -= dt;
        if (f.tick > 0) continue;
        f.tick = 0.28;
        if (f.kind === 'well') {
          host.pull(w, f.x, f.y, f.radius, 250);
          combat.dealRadialBurst(f.x, f.y, f.radius, f.damage, gold, -1, 0, 0, true);
          w.events.pushOnce('vacuum_pulse', f.x, f.y);
        } else {
          w.spawnParticleBurst(f.x, f.y, 4, 4, fire, 20, 70, 2, 5, 0.2, 0.4, -100, 'ember', true);
          for (let j = 0; j < w.activeEnemyCount; j++) {
            const e = w.enemies[j]!;
            if (e.state === 'alive' && e.spawnDelay <= 0 && (e.x - f.x) ** 2 + (e.y - f.y) ** 2 <= f.radius ** 2) {
              applyBurnStack(e, f.damage, 1.5);
            }
          }
        }
        continue;
      }

      if (f.life > 0) continue;
      if (f.kind === 'charge') {
        combat.dealRadialBurst(f.x, f.y, f.radius, f.damage, fire, -1, 165, 115);
        w.spawnRingParticle(f.x, f.y, 14, 16, f.radius, gold, 0.28, true);
        w.spawnParticleBurst(f.x, f.y, 20, 12, fire, 90, 260, 2, 5, 0.16, 0.34, 170, 'ember', true);
        w.events.pushOnce('thermite_chain', f.x, f.y);
      } else {
        combat.dealRadialBurst(f.x, f.y, f.radius, f.damage, fire, -1, 130, 95);
        w.events.pushOnce('forge_blast', f.x, f.y);
      }
    }
}
