import type { WeaponWorld } from '../../../engine/world/WorldPorts';
import { applyBurnStack, applySlowEffect } from '../../../engine/combat/StatusEffectSystem';
import type { Enemy, Projectile } from '../../types';
import type { WeaponCombatPort } from '../../weaponBehavior';
import { fire, gold, slagColor, type ForgeField, type ForgeFieldKind } from './config';

export interface ForgeFieldHost {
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
  hit(e: Enemy, amount: number, dx: number, dy: number, push: number, lift: number, q?: Projectile | null): boolean;
  pull(w: WeaponWorld, x: number, y: number, radius: number, power: number): void;
  repair(w: WeaponWorld, n: number): void;
  addPressure(w: WeaponWorld, n: number): void;
  detonateSlagAt(w: WeaponWorld, enemy: Enemy): void;
  swing(w: WeaponWorld, combat: WeaponCombatPort, angle: number, echo?: number): void;
}

export function updateForgeFields(host: ForgeFieldHost, w: WeaponWorld, combat: WeaponCombatPort, dt: number): void {
    const p = w.player;
    for (let i = 0; i < host.fields.length; i++) {
      const f = host.fields[i]!;
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.target?.id === f.id && f.target.active) {
        f.x = f.target.x;
        f.y = f.target.y;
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
          const slowStrength = 0.34 + 0.07 * f.aux;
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
          const slowStrength = 0.35 + 0.08 * f.aux;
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
        w.events.pushOnce('forge_bastion', f.x, f.y);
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

      if (f.kind === 'rocket') {
        f.x += Math.cos(f.angle) * 680 * dt;
        f.y += Math.sin(f.angle) * 680 * dt;
        const near = w.spatialHash.queryNearest(f.x, f.y, 32);
        if (near) f.life = 0;
        if (f.life > 0) continue;
        combat.dealRadialBurst(f.x, f.y, f.radius, f.damage, fire, -1, 130, 95);
        if (near && near.burnTimer > 0) host.detonateSlagAt(w, near);
        w.events.pushOnce('forge_blast', f.x, f.y);
        continue;
      }

      if (f.life > 0) continue;
      if (f.kind === 'echo') {
        host.swing(w, combat, f.angle, f.damage);
        continue;
      }
      combat.dealRadialBurst(f.x, f.y, f.radius, f.damage, fire, -1, 130, 95);
      w.events.pushOnce('forge_blast', f.x, f.y);
    }
}
