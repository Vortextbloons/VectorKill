import { createEnemySlot } from '../world/EntityFactories';
import { RALLY_HASTE_MULT, applyBurnStack, outgoingDamage } from './StatusEffectSystem';
import { isPrismWeapon } from '../../data/weaponBehavior';
import { PRISM_REFRACT_SHOT_SPEED } from '../../data/weapons/prismLock';
import { BURN_DURATION } from '../../data/items';
import { SHUTTER_FREEZE_CD_SHAVE } from '../../data/mutations';
import {
  ELITE_MODIFIERS,
  SUMMON_SPAWN_PAD,
  getEnemyArchetype,
  getEnemyAttack,
  orbitAngle,
  summonSpawnOffset,
} from '../../data/enemies';
import type {
  BrazierState,
  DamageRequest,
  EliteModifierConfig,
  Enemy,
  EnemyAttackBehavior,
  EnemyArchetype,
  ShrineState,
  Telegraph,
} from '../../data/types';
import { spawnChest, spawnXpGem } from '../LootSystem';
import { damageBrazier, GRAVITY_Z } from '../PhysicsSystem';
import { spawnEnemyInWorld } from '../WaveDirector';
import type { World } from '../world/World';
import { createDamageRequest } from './DamagePolicies';
import type { DamageSystem } from './DamageSystem';
import { EnemyAttackBehaviors } from './EnemyAttackBehaviors';
import { MapInteractionSystem } from './MapInteractionSystem';

export class EnemyAttackSystem {
  prismWorld: World | null = null;
  readonly acquirePrismBolt = () => this.prismWorld!.acquireProjectile();
  readonly behaviors: EnemyAttackBehaviors;
  readonly mapInteractions: MapInteractionSystem;

  constructor(private readonly damage: DamageSystem) {
    this.behaviors = new EnemyAttackBehaviors(damage);
    this.mapInteractions = new MapInteractionSystem(damage);
  }

  updateEnemyAttacksAndTelegraphs(world: World, dt: number): void {
    const p = world.player;
    this.damage.drainDebt(world, dt);
    if (p.hp <= 0) return;

    for (let i = 0; i < world.activeEnemyCount; i++) {
      const e = world.enemies[i]!;
      if (!e.active || e.state !== 'alive' || e.spawnDelay > 0 || e.stunTimer > 0 || e.floatTime !== 0) continue;

      const taunted = world.travel.taunts(e);
      const dx = (taunted ? world.travel.strawX : p.x) - e.x;
      const dy = (taunted ? world.travel.strawY : p.y) - e.y;
      const dist = Math.hypot(dx, dy);
      const arch = getEnemyArchetype(e.archetypeId);
      this.behaviors.updateAttack(world, e, arch, dx, dy, dist, dt);
      if (e.isElite) this.behaviors.updateEliteAttack(world, e, dist, dt);

      const vaultingAirborne = p.dashArcHeight > 0 && p.z > 22;
      if (arch.attack.kind === 'leap' && (e.aiPhase === 'action' || e.aiPhase === 'recover')) continue;
      if (
        !taunted &&
        world.travel.phase <= 0 &&
        !vaultingAirborne &&
        dist <= e.radius + p.radius * 0.85 &&
        p.invulnTimer <= 0
      ) {
        this.damage.hurtPlayer(world, outgoingDamage(e), dx, dy);
      }
    }

    // 2) Enemy projectiles
    const boundX = world.map.halfWidth;
    const boundY = world.map.halfHeight;
    let epi = 0;
    while (epi < world.activeEnemyProjectileCount) {
      const ep = world.enemyProjectiles[epi]!;
      // Shutter Freeze: walking through a frozen enemy bolt erases it and shaves 0.15s off Piercing Dawn!
      if (ep.frozenByShutter && ep.stallTimer > 0) {
        const sdx = p.x - ep.x;
        const sdy = p.y - ep.y;
        const sr = p.radius + ep.radius + 10;
        if (sdx * sdx + sdy * sdy <= sr * sr) {
          const ab0 = p.abilities[0];
          if (ab0 && ab0.charges < ab0.maxCharges) {
            const shave = Math.min(
              0.45,
              SHUTTER_FREEZE_CD_SHAVE + (Math.max(1, world.getMutationStacks('shutter_freeze')) - 1) * 0.03,
            );
            ab0.cooldownLeft = Math.max(0.05, ab0.cooldownLeft - shave);
          }
          world.spawnRingParticle(ep.x, ep.y, ep.z, 6, 34, 0x7dd3fc, 0.22, true);
          world.spawnParticleBurst(ep.x, ep.y, ep.z, 7, 0xe0f2fe, 60, 180, 1.8, 3.8, 0.12, 0.26, 60, 'shard', true);
          world.events.push('shutter_clear', ep.x, ep.y, ep.z, 0, 0, 1, 0x7dd3fc);
          world.releaseEnemyProjectile(epi);
          continue;
        }
      }
      // Rift-stalled bolts hang frozen and harmless, giving the player a window to slip past.
      let stepDt = dt;
      if (ep.stallTimer > 0) {
        const remaining = ep.stallTimer - dt;
        if (remaining > 0) {
          ep.stallTimer = remaining;
          epi++;
          continue;
        }
        ep.stallTimer = 0;
        stepDt = -remaining;
      }
      // Brass Hourglass time dilation slows enemy bolts by 50%.
      if (ep.slowTimer > 0) {
        ep.slowTimer = Math.max(0, ep.slowTimer - dt);
        stepDt *= ep.slowMult;
        if (ep.slowTimer === 0) ep.slowMult = 1;
      }
      const intercept = world.travel.intercept(world, ep, stepDt);
      if (intercept === 'catch') {
        const cx = world.travel.craneX;
        const cy = world.travel.craneY;
        const cnt = world.spatialHash.queryRadius(cx, cy, 520, world.queryScratch);
        let best: Enemy | null = null;
        let bestDistSq = 520 * 520;
        for (let k = 0; k < cnt; k++) {
          const e = world.queryScratch[k]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          const dSq = (e.x - cx) ** 2 + (e.y - cy) ** 2;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            best = e;
          }
        }
        if (best) {
          world.spawnLightningBolt(cx, cy, 42, best.x, best.y, best.z + 24, 0xfef3c7, 0.22);
          world.spawnRingParticle(best.x, best.y, best.z + 20, 6, 36, 0xfbbf24, 0.22, true);
          this.damage.applyDamage(
            world,
            createDamageRequest('secondaryEffect', {
              source: 'radial_burst',
              target: best,
              baseDamage: Math.max(8, Math.round(world.computedWeaponStats.damage * 1.5)),
              dirX: best.x - cx,
              dirY: best.y - cy,
              knockbackXY: 120,
              knockbackZ: 45,
              color: 0xfef3c7,
              procCoeff: 0.5,
            }),
          );
        }
        world.releaseEnemyProjectile(epi);
        continue;
      }
      if (intercept === 'freeze') {
        epi++;
        continue;
      }
      stepDt *= world.weaponBehavior.shotSpeed?.(ep.x, ep.y) ?? 1;
      const prevEpX = ep.x;
      const prevEpY = ep.y;
      ep.life -= stepDt;
      ep.x += ep.vx * stepDt;
      ep.y += ep.vy * stepDt;

      if (isPrismWeapon(world.weaponBehavior) && world.weaponBehavior.interceptEnemyShot) {
        this.prismWorld = world;
        const res = world.weaponBehavior.interceptEnemyShot(world, ep, prevEpX, prevEpY, this.acquirePrismBolt);
        if (res === 'inverted' || res === 'parried') {
          world.releaseEnemyProjectile(epi);
          continue;
        }
      }

      // Folding Mirror Silhouette reflects enemy projectiles back at 3x damage!
      let reflected = false;
      for (let mi = 0; mi < world.activeMirrorSilhouetteCount; mi++) {
        const m = world.mirrorSilhouettes[mi]!;
        if (!m.active) continue;
        const mdx = m.x - ep.x;
        const mdy = m.y - ep.y;
        const mr = 36 + ep.radius;
        if (mdx * mdx + mdy * mdy <= mr * mr) {
          m.flashTimer = 0.25;
          const refl = world.acquireProjectile();
          if (refl) {
            const ang = Math.atan2(-ep.vy, -ep.vx);
            const spd = Math.max(760, Math.hypot(ep.vx, ep.vy) * 1.9);
            refl.kind = 'arrow';
            refl.x = ep.x;
            refl.y = ep.y;
            refl.z = ep.z;
            refl.startX = ep.x;
            refl.startY = ep.y;
            refl.angle = ang;
            refl.baseAngle = ang;
            refl.speed = spd;
            refl.vx = Math.cos(ang) * spd;
            refl.vy = Math.sin(ang) * spd;
            refl.scale = 1.25;
            refl.radius = 22;
            refl.collisionScale = 1;
            refl.trailInterval = 0.012;
            refl.arcWidth = 0.4;
            refl.damage = Math.max(18, Math.round(ep.damage * m.reflectMult));
            refl.critChance = world.computedWeaponStats.critChance;
            refl.critMultiplier = world.computedWeaponStats.critMultiplier;
            refl.knockbackXY = 220;
            refl.knockbackZ = 95;
            refl.pierceLeft = 3;
            refl.maxLife = 1.4;
            refl.life = 1.4;
            refl.color = 0xe2e8f0;
            refl.coreColor = 0x38bdf8;
            refl.alpha = 1;
            refl.isEcho = true;
            refl.attackId = world.player.attackCounter;
            refl.trailX[0] = ep.x;
            refl.trailY[0] = ep.y;
            refl.trailCount = 1;
          }
          world.spawnRingParticle(ep.x, ep.y, ep.z, 6, 46, 0xe2e8f0, 0.22, true);
          world.spawnParticleBurst(ep.x, ep.y, ep.z, 8, 0x38bdf8, 80, 220, 2, 4.5, 0.14, 0.28, 80, 'shard', true);
          world.events.push('mirror_reflect', ep.x, ep.y, ep.z, -ep.vx, -ep.vy, m.reflectMult, 0xe2e8f0);
          reflected = true;
          break;
        }
      }
      if (reflected) {
        world.releaseEnemyProjectile(epi);
        continue;
      }

      const dx = p.x - ep.x;
      const dy = p.y - ep.y;
      const hitR = p.radius * 0.8 + ep.radius;
      const vaultingAirborne = p.dashArcHeight > 0 && p.z > 22;
      let hit = false;
      if (!vaultingAirborne && dx * dx + dy * dy <= hitR * hitR) {
        if (p.invulnTimer <= 0) {
          this.damage.hurtPlayer(world, ep.damage, ep.vx, ep.vy);
        }
        world.spawnParticleBurst(ep.x, ep.y, 22, 6, ep.color, 50, 160, 2, 4, 0.12, 0.25, 100, 'spark', true);
        hit = true;
      }

      // Only award a near miss once the shot is moving away.
      if (!hit && !ep.grazed && dx * ep.vx + dy * ep.vy <= 0 && dx * dx + dy * dy <= (hitR + 45) ** 2) {
        ep.grazed = true;
        world.travel.graze(world, Math.hypot(dx, dy) - hitR);
      }
      if (hit || ep.life <= 0 || Math.abs(ep.x) > boundX || Math.abs(ep.y) > boundY) {
        world.releaseEnemyProjectile(epi);
        continue;
      }
      epi++;
    }

    // 3) Telegraphs (elite_blast & snare_ring)
    let ti = 0;
    while (ti < world.activeTelegraphCount) {
      const tg = world.telegraphs[ti]!;
      tg.timer += dt;

      if (tg.kind === 'null_field' && tg.casterId >= 0) {
        let casterAlive = false;
        for (let k = 0; k < world.activeEnemyCount; k++) {
          const c = world.enemies[k]!;
          if (c.id === tg.casterId && c.active && c.state === 'alive') {
            casterAlive = true;
            break;
          }
        }
        if (!casterAlive) {
          this.collapseNullField(world, tg);
          world.releaseTelegraph(ti);
          continue;
        }
      }

      if (tg.kind === 'snare_ring') {
        const sc = world.spatialHash.queryRadius(tg.x, tg.y, tg.radius, world.queryScratch);
        const tickHit = Math.floor((tg.timer - dt) * 2) !== Math.floor(tg.timer * 2);
        for (let j = 0; j < sc; j++) {
          const e = world.queryScratch[j]!;
          if (e.state !== 'alive') continue;
          e.slowTimer = Math.max(e.slowTimer, 0.45);
          if (tickHit) {
            const sDmg = Math.max(6, Math.round(world.computedWeaponStats.damage * 0.45));
            this.damage.applyDamage(
              world,
              createDamageRequest('secondaryEffect', {
                source: 'snare',
                target: e,
                baseDamage: sDmg,
                dirX: e.x - tg.x,
                dirY: e.y - tg.y,
              }),
            );
          }
        }
      }

      if (tg.timer >= tg.duration) {
        if (tg.kind === 'enemy_hazard' && tg.damage > 0) {
          this.behaviors.impact(world, tg.x, tg.y, tg.radius, tg.damage, tg.color, true);
          tg.damage = 0;
          tg.timer = 0;
          tg.duration = 0.16;
          ti++;
          continue;
        }
        if (tg.kind === 'elite_blast') {
          world.addShake(13, 0, -1);
          world.addHitStop(0.036);
          world.addScreenFlash(tg.color, 0.22);
          world.spawnRingParticle(tg.x, tg.y, 10, 20, tg.radius * 1.15, tg.color, 0.42, true);
          world.spawnRingParticle(tg.x, tg.y, 16, 10, tg.radius * 0.68, 0xffffff, 0.24, true);
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2 + 0.25;
            world.spawnSlashLine(
              tg.x + Math.cos(a) * 14,
              tg.y + Math.sin(a) * 14,
              18,
              a,
              tg.radius * 0.68,
              k % 2 === 0 ? 0xffffff : tg.color,
              0.24,
            );
          }
          world.spawnParticleBurst(tg.x, tg.y, 18, 28, tg.color, 130, 390, 3.2, 7.5, 0.25, 0.58, 220, 'spark', true);
          world.spawnParticleBurst(tg.x, tg.y, 14, 14, 0xfff1e6, 80, 260, 2.2, 5.2, 0.18, 0.38, 170, 'ember', true);
          world.spawnParticleBurst(tg.x, tg.y, 10, 12, 0x1c120d, 55, 190, 7, 16, 0.32, 0.64, 25, 'dust', false);
          world.spawnDecal(tg.x, tg.y, tg.radius * 0.72, 0x1c120d, 'scorch', 16, 0.62);
          world.events.push('elite_blast', tg.x, tg.y, 12, 0, 0, 1.2, tg.color);

          const pDist = Math.hypot(p.x - tg.x, p.y - tg.y);
          world.travel.graze(world, pDist - tg.radius - p.radius * 0.5);
          if (pDist <= tg.radius + p.radius * 0.5) {
            this.damage.hurtPlayer(world, tg.damage, p.x - tg.x, p.y - tg.y, 380);
          }

          const blastEnemyDmg = Math.max(20, Math.round(tg.damage * 0.85));
          const count = world.spatialHash.queryRadius(tg.x, tg.y, tg.radius, world.queryScratch);
          for (let j = 0; j < count; j++) {
            const e = world.queryScratch[j]!;
            if (e.state !== 'alive') continue;
            this.damage.applyDamage(
              world,
              createDamageRequest('explosion', {
                source: 'elite_blast',
                target: e,
                baseDamage: blastEnemyDmg,
                dirX: e.x - tg.x,
                dirY: e.y - tg.y,
                forceCritDisplay: true,
                knockbackXY: 260,
                knockbackZ: 140,
              }),
            );
          }
        } else if (tg.kind === 'elite_chill') {
          world.spawnRingParticle(tg.x, tg.y, 8, 18, tg.radius, tg.color, 0.34, true);
          world.spawnRingParticle(tg.x, tg.y, 16, 8, tg.radius * 0.62, 0xf0fdff, 0.24, true);
          world.spawnParticleBurst(tg.x, tg.y, 16, 18, tg.color, 90, 280, 2, 5, 0.22, 0.48, 180, 'shard', true);
          world.spawnParticleBurst(tg.x, tg.y, 20, 10, 0xe0f7ff, 70, 200, 2, 4, 0.18, 0.36, 120, 'spark', true);
          world.spawnDecal(tg.x, tg.y, tg.radius * 0.58, 0x0d2a36, 'snare', 8, 0.42);
          world.addShake(4.5, 0, -1);
          world.events.push('elite_chill', tg.x, tg.y, 16, 0, 0, 1, tg.color);
          const pDist = Math.hypot(p.x - tg.x, p.y - tg.y);
          if (pDist <= tg.radius + p.radius * 0.5) {
            // Chill only lands when the hit itself lands: hurtPlayer returns false
            // while invulnerable, and an i-frame dodge must not eat the slow either.
            const landed = this.damage.hurtPlayer(world, tg.damage, p.x - tg.x, p.y - tg.y, 220);
            if (landed) {
              const slowDur = ELITE_MODIFIERS.chilling.chill?.slowDuration ?? 2.2;
              p.chillTimer = Math.max(p.chillTimer, slowDur);
              world.spawnParticleBurst(p.x, p.y, 22, 8, 0x67e8f9, 60, 180, 2, 4, 0.18, 0.36, 90, 'shard', true);
            }
          }
        } else if (tg.kind === 'null_field') {
          this.collapseNullField(world, tg);
        }
        world.releaseTelegraph(ti);
        continue;
      }
      ti++;
    }
  }

  updateMapInteractions(world: World, dt: number, spawnAmbush: (x: number, y: number, count: number) => void): void {
    this.mapInteractions.updateMapInteractions(world, dt, spawnAmbush);
  }

  collapseNullField(world: World, tg: Telegraph): void {
    world.spawnRingParticle(tg.x, tg.y, 10, 16, tg.radius * 0.78, tg.color, 0.34, true);
    world.spawnParticleBurst(tg.x, tg.y, 24, 12, 0xc4b5fd, 70, 220, 2, 4.5, 0.2, 0.42, -40, 'spark', true);
    world.events.push('null_collapse', tg.x, tg.y, 20, 0, 0, 1, tg.color);
  }
}
