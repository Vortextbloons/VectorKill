import { isPrismWeapon, type WeaponCombatPort } from '../../data/weaponBehavior';
import { handleSpiritRepeaterHit } from './mechanics/spiritRepeater';
import { triggerPrismConduitProc } from './mechanics/prismConduits';
import type { DamageRequest, Enemy, Projectile, StormCoil } from '../../data/types';
import { childProcCoeff } from '../../data/procScaling';
import {
  BOOMERANG_PAUSE_PER_STACK,
  BOOMERANG_RETURN_DAMAGE_MULT,
  BOOMERANG_RETURN_SPEED_BASE,
  BOOMERANG_RETURN_SPEED_CAP,
  BOOMERANG_RETURN_SPEED_PER_STACK,
  RICOCHET_FLETCHING_DAMAGE_KEEP,
} from '../../data/mutations';
import { damageBrazier, damagePillar } from '../PhysicsSystem';
import { StaticObstacleIndex } from '../physics/StaticObstacleIndex';
import { MAX_PROJ_HIT_IDS, PROJ_TRAIL_LENGTH, type World } from '../world/World';
import type { CombatHooks } from './CombatHooks';
import { applyDamagePolicyInto, createDamageRequest } from './DamagePolicies';
import { applyBurnStack, applySlowEffect, getAggregateBurnDps } from './StatusEffectSystem';
import type { DamageSystem } from './DamageSystem';
import type { WeaponSystem } from './WeaponSystem';

export class ProjectileSystem {
  // Reusable hit request (fully re-initialized per enemy before use; primary hits
  // are the hottest damage path, so this must not allocate per impact).
  private readonly hitReq: DamageRequest = createDamageRequest('projectile', {
    source: 'projectile',
    target: null!,
    baseDamage: 0,
    dirX: 0,
    dirY: 0,
  });
  private readonly hitScratch: Enemy[] = new Array<Enemy>(128);
  private readonly skyScratch: Enemy[] = new Array<Enemy>(128);
  // Static-obstacle broad phase: candidates are still exact-checked in
  // original array order below; the index only skips untouchable obstacles.
  // Validated once per updateProjectiles call, plus after obstacle hits.
  private readonly obstacleIndex = new StaticObstacleIndex();
  private onCoilArc:
    | ((
        world: World,
        coil: StormCoil,
        fromX: number,
        fromY: number,
        fromZ: number,
        procCoeff?: number,
        critTier?: number,
      ) => void)
    | null = null;
  private onDawnLanceExpire: ((world: World) => void) | null = null;
  private activeWorld: World | null = null;
  private readonly prismPort: WeaponCombatPort;

  constructor(
    private readonly hooks: CombatHooks,
    private readonly damage: DamageSystem,
    private readonly weapons: WeaponSystem,
  ) {
    this.prismPort = {
      fireProjectile: (x, y, z, angle, swingIndex, isEcho, isAbility, override, ray) =>
        this.weapons.fireWeaponProjectile(
          this.activeWorld!,
          x,
          y,
          z,
          angle,
          swingIndex,
          isEcho,
          isAbility,
          override,
          ray,
        ),
      spawnVolleyArrow: (angleOffset, damageMult) =>
        this.weapons.spawnVolleyArrow(this.activeWorld!, angleOffset, damageMult),
      applyDamage: (req, proj, out) => this.damage.applyDamage(this.activeWorld!, req, proj ?? null, out),
      dealRadialBurst: (x, y, radius, damage, color, excludeId, kbXY, kbZ, skipRing, procCoeff) =>
        this.damage.dealRadialBurst(
          this.activeWorld!,
          x,
          y,
          radius,
          damage,
          color,
          excludeId ?? -1,
          kbXY,
          kbZ,
          skipRing,
          'radial_burst',
          procCoeff,
        ),
      clearSwing: (projId) => this.damage.clearSwing(projId),
      commitAttack: () => 0,
    };
  }

  bindCoilArcHandler(
    handler: (
      world: World,
      coil: StormCoil,
      fromX: number,
      fromY: number,
      fromZ: number,
      procCoeff?: number,
      critTier?: number,
    ) => void,
  ): void {
    this.onCoilArc = handler;
  }

  bindDawnLanceExpireHandler(handler: (world: World) => void): void {
    this.onDawnLanceExpire = handler;
  }

  private hasHitId(proj: Projectile, enemyId: number): boolean {
    for (let i = 0; i < proj.hitCount; i++) {
      if (proj.hitIds[i] === enemyId) return true;
    }
    return false;
  }

  private recordHitId(proj: Projectile, enemyId: number): void {
    if (proj.hitCount < MAX_PROJ_HIT_IDS) {
      proj.hitIds[proj.hitCount] = enemyId;
      proj.hitCount++;
    }
  }

  updateProjectiles(world: World, dt: number): void {
    const boundX = world.map.halfWidth + 80;
    const boundY = world.map.halfHeight + 80;
    this.obstacleIndex.ensureCurrent(world.pillars, world.braziers);

    let i = 0;
    while (i < world.activeProjectileCount) {
      const proj = world.projectiles[i]!;
      const oldX = proj.x,
        oldY = proj.y;
      proj.life -= dt;

      if (proj.isSquall) {
        // Rolling Squall: traveling tornado scoops enemies along, deals periodic cuts, slams into walls/pillars
        proj.angle += dt * 11;
        if (proj.speed < 1 && world.getMutationStacks('anchored_cyclone') >= 4) {
          const driftTarget = world.spatialHash.queryNearest(proj.x, proj.y, 420);
          if (driftTarget) {
            const ddx = driftTarget.x - proj.x;
            const ddy = driftTarget.y - proj.y;
            const dd = Math.hypot(ddx, ddy) || 1;
            if (dd > 40) {
              proj.x += (ddx / dd) * 60 * dt;
              proj.y += (ddy / dd) * 60 * dt;
            }
          }
        }
        proj.squallTickTimer -= dt;
        const pullCnt = world.spatialHash.queryRadius(proj.x, proj.y, proj.radius * 1.45, this.skyScratch);
        const doTick = proj.squallTickTimer <= 0;
        if (doTick) proj.squallTickTimer = 0.22;
        for (let k = 0; k < pullCnt; k++) {
          const e = this.skyScratch[k]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          const pdx = proj.x - e.x;
          const pdy = proj.y - e.y;
          const pd = Math.hypot(pdx, pdy) || 1;
          const res = 1 - e.displacementResist;
          // Vortex pull + strong forward carry so scooped enemies slam into arena walls and pillars
          e.vx += ((pdx / pd) * 520 + proj.vx * 1.65) * res * Math.min(1, dt * 8);
          e.vy += ((pdy / pd) * 520 + proj.vy * 1.65) * res * Math.min(1, dt * 8);
          e.lastHitByPlayer = true;
          if (doTick) {
            const res = this.damage.applyDamage(
              world,
              applyDamagePolicyInto(this.hitReq, 'ability', {
                source: 'ability',
                target: e,
                baseDamage: proj.damage,
                dirX: proj.vx,
                dirY: proj.vy,
                canCrit: true,
                critChance: proj.critChance,
                critMultiplier: proj.critMultiplier,
                knockbackXY: 95,
                knockbackZ: 70,
                color: proj.color,
                coreColor: proj.coreColor,
                emitHitVfx: true,
                emitHitEvent: false,
              }),
              proj,
            );
            if (res.killed) {
              const prevKills = proj.squallKills;
              proj.squallKills++;
              // Chain Draw: crossing 3 kills on one Tempest cast refunds E and restores a dash.
              if (prevKills < 3 && proj.squallKills >= 3 && world.skillMechanics.chainDraw) {
                const ab0 = world.player.abilities[0];
                const ab1 = world.player.abilities[1];
                if (ab0.charges < ab0.maxCharges) {
                  ab0.charges++;
                  ab0.cooldownLeft = ab0.charges < ab0.maxCharges ? ab0.cooldownMax : 0;
                }
                if (ab1.charges < ab1.maxCharges) {
                  ab1.cooldownLeft = Math.max(0.1, ab1.cooldownLeft * 0.75);
                }
                world.events.pushOnce('chain_draw_reset', world.player.x, world.player.y, 24);
              }
            }
          }
        }
        if (doTick) {
          world.spawnRingParticle(proj.x, proj.y, 16, 14, proj.radius * 1.05, proj.color, 0.24, true);
          world.spawnSlashLine(proj.x, proj.y, 24, proj.angle, proj.radius * 0.9, 0xfef2f2, 0.16);
        }
      } else if (proj.boomerangMode) {
        const boomStacks = Math.max(1, world.getMutationStacks('boomerang_arc'));
        const retFactor = Math.min(
          BOOMERANG_RETURN_SPEED_CAP,
          BOOMERANG_RETURN_SPEED_BASE + (boomStacks - 1) * BOOMERANG_RETURN_SPEED_PER_STACK,
        );
        if (proj.boomerangState === 0 && proj.life <= proj.maxLife * 0.5) {
          proj.boomerangState = 1;
          proj.boomerangPauseTimer = Math.max(0.06, 0.16 - (boomStacks - 1) * BOOMERANG_PAUSE_PER_STACK);
          proj.vx = 0;
          proj.vy = 0;
          proj.life = Math.max(proj.life, 0.9);
          world.spawnRingParticle(proj.x, proj.y, proj.z, 6, 36, 0xfb923c, 0.2, true);
          world.events.pushOnce('boomerang_snap', proj.x, proj.y, proj.z);
        } else if (proj.boomerangState === 1) {
          proj.boomerangPauseTimer -= dt;
          proj.angle += dt * 14;
          if (proj.boomerangPauseTimer <= 0) {
            proj.boomerangState = 2;
            // Return hits deal reduced damage (crit bonus still applies via UpgradeMechanics).
            proj.damage *= BOOMERANG_RETURN_DAMAGE_MULT;
            proj.hitCount = 0;
            proj.pierceLeft = Math.max(proj.pierceLeft, 4);
            proj.color = 0xfb923c;
            proj.coreColor = 0xfef08a;
            const ang = Math.atan2(world.player.y - proj.y, world.player.x - proj.x);
            proj.angle = ang;
            const retSpd = proj.speed * retFactor;
            proj.vx = Math.cos(ang) * retSpd;
            proj.vy = Math.sin(ang) * retSpd;
            proj.life = 1.2;
          }
        } else if (proj.boomerangState === 2) {
          const dx = world.player.x - proj.x;
          const dy = world.player.y - proj.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= 32) {
            proj.boomerangState = 3;
            proj.life = 0;
          } else {
            const ang = Math.atan2(dy, dx);
            proj.angle = ang;
            const retSpd = proj.speed * retFactor;
            proj.vx = Math.cos(ang) * retSpd;
            proj.vy = Math.sin(ang) * retSpd;
          }
        }
      }

      if (proj.isDawnLance && world.player.dawnLancePending && !proj.isSplitChild) {
        world.player.dawnLanceLastX = proj.x;
        world.player.dawnLanceLastY = proj.y;
      }

      if (proj.homing) {
        const target = world.spatialHash.queryNearest(proj.x, proj.y, 720);
        if (target) {
          const desired = Math.atan2(target.y - proj.y, target.x - proj.x);
          let diff = desired - proj.angle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const maxTurn = 9.5 * dt;
          proj.angle += Math.max(-maxTurn, Math.min(maxTurn, diff));
          proj.vx = Math.cos(proj.angle) * proj.speed;
          proj.vy = Math.sin(proj.angle) * proj.speed;
        }
      }
      world.weaponBehavior.onProjectileUpdate?.(world, proj, dt);
      // Sweet-Spot Needle (ro_pas_2a): Lance shots between 45%-65% heat curve toward Fracture-Marked enemies!
      if (
        world.player.thermalActive &&
        proj.prismFacet === 2 &&
        (world.player.thermalHeat ?? 0) >= 45 &&
        (world.player.thermalHeat ?? 0) <= 65 &&
        world.getSkillRank('ro_pas_2a') > 0
      ) {
        const target = world.spatialHash.queryNearest(proj.x, proj.y, 420);
        if (target && (target.fractureMarks ?? 0) > 0) {
          const desired = Math.atan2(target.y - proj.y, target.x - proj.x);
          let diff = desired - proj.angle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const sweetTurn = (4.5 + 2.5 * world.getSkillRank('ro_pas_2a')) * dt;
          proj.angle += Math.max(-sweetTurn, Math.min(sweetTurn, diff));
          proj.vx = Math.cos(proj.angle) * proj.speed;
          proj.vy = Math.sin(proj.angle) * proj.speed;
        }
      }

      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;

      const prism = isPrismWeapon(world.weaponBehavior) ? world.weaponBehavior : null;
      if (prism?.onProjectileStep) {
        this.activeWorld = world;
        prism.onProjectileStep(world, proj, oldX, oldY, this.prismPort);
      }
      if (
        prism?.onProjectileWall &&
        proj.bounces > 0 &&
        (Math.abs(proj.x) > world.map.halfWidth - 16 || Math.abs(proj.y) > world.map.halfHeight - 16)
      ) {
        this.activeWorld = world;
        prism.onProjectileWall(world, proj, this.prismPort);
      }

      this.hooks.runOnProjectileUpdate(world, proj, dt);

      if (world.activeMutations.length) world.arts.travel(world, this.damage, proj, dt, oldX, oldY);
      proj.trailTimer -= dt;
      if (proj.trailTimer <= 0) {
        proj.trailTimer = proj.trailInterval;
        const write = (proj.trailStart + proj.trailCount) % PROJ_TRAIL_LENGTH;
        proj.trailX[write] = proj.x;
        proj.trailY[write] = proj.y;
        if (proj.trailCount < PROJ_TRAIL_LENGTH) proj.trailCount++;
        else proj.trailStart = (proj.trailStart + 1) % PROJ_TRAIL_LENGTH;
      }

      let pillarCount = this.obstacleIndex.queryPillarsNear(proj.x, proj.y, proj.radius * 0.58, -1);
      let pillarCursor = 0;
      while (pillarCursor < pillarCount) {
        const pk = this.obstacleIndex.pillarCandidates[pillarCursor++]!;
        const pil = world.pillars[pk]!;
        if (pil.destroyed) continue;
        const pillarKey = 1000000 + pil.id;
        const dx = pil.x - proj.x;
        const dy = pil.y - proj.y;
        const hitR = pil.radius + proj.radius * 0.58;
        if (dx * dx + dy * dy <= hitR * hitR) {
          if (this.hasHitId(proj, pillarKey)) continue;
          this.recordHitId(proj, pillarKey);
          const dLen = Math.hypot(dx, dy) || 1;
          world.arts.pillar(world, proj, -dx / dLen, -dy / dLen, this.weapons);
          damagePillar(world, pil, Math.max(12, proj.damage * 0.65), dx / dLen, dy / dLen);
          if (isPrismWeapon(world.weaponBehavior)) {
            world.weaponBehavior.onPillarHit?.(world, proj, pil, dx / dLen, dy / dLen);
          }
          // The hit may have bounced/grown the projectile (pinball scale) or
          // run callbacks: later pillars were tested against the resulting
          // state by the linear scan, so revalidate and re-query the rest.
          this.obstacleIndex.ensureCurrent(world.pillars, world.braziers);
          pillarCount = this.obstacleIndex.queryPillarsNear(proj.x, proj.y, proj.radius * 0.58, pk);
          pillarCursor = 0;
        }
      }

      let brazierCount = this.obstacleIndex.queryBraziersNear(proj.x, proj.y, proj.radius * 0.62, -1);
      let brazierCursor = 0;
      while (brazierCursor < brazierCount) {
        const bk = this.obstacleIndex.brazierCandidates[brazierCursor++]!;
        const br = world.braziers[bk]!;
        if (br.destroyed || br.ignited) continue;
        const brazierKey = 2000000 + br.id;
        const dx = br.x - proj.x;
        const dy = br.y - proj.y;
        const hitR = br.radius + proj.radius * 0.62;
        if (dx * dx + dy * dy <= hitR * hitR) {
          if (this.hasHitId(proj, brazierKey)) continue;
          this.recordHitId(proj, brazierKey);
          const dLen = Math.hypot(dx, dy) || 1;
          damageBrazier(world, br, Math.max(14, proj.damage * 0.8), dx / dLen, dy / dLen);
          this.obstacleIndex.ensureCurrent(world.pillars, world.braziers);
          brazierCount = this.obstacleIndex.queryBraziersNear(proj.x, proj.y, proj.radius * 0.62, bk);
          brazierCursor = 0;
        }
      }

      // Lightning Rod (Storm Coil): player weapon attacks arc to nearby planted coils -> thunderclap!
      if (this.onCoilArc && world.activeStormCoilCount > 0) {
        for (let ci = 0; ci < world.activeStormCoilCount; ci++) {
          const coil = world.stormCoils[ci]!;
          if (!coil.active || coil.triggerCooldown > 0) continue;
          const coilKey = 3000000 + coil.id;
          if (this.hasHitId(proj, coilKey)) continue;
          const dx = coil.x - proj.x;
          const dy = coil.y - proj.y;
          const hitR = coil.hitRadius + proj.radius * 0.65;
          if (dx * dx + dy * dy <= hitR * hitR) {
            this.recordHitId(proj, coilKey);
            this.onCoilArc(world, coil, proj.x, proj.y, proj.z, 1);
          }
        }
      }

      const eraseOrbs = proj.kind === 'slash' && world.skillMechanics.riposteParry;
      if (eraseOrbs && world.activeEnemyProjectileCount > 0) {
        let epIdx = 0;
        while (epIdx < world.activeEnemyProjectileCount) {
          const ep = world.enemyProjectiles[epIdx]!;
          const edx = ep.x - proj.x;
          const edy = ep.y - proj.y;
          const er = proj.radius * 0.9 + ep.radius;
          if (edx * edx + edy * edy <= er * er) {
            world.spawnSlashLine(ep.x, ep.y, ep.z, proj.angle + Math.PI * 0.35, 28, 0xffffff, 0.14);
            world.spawnRingParticle(ep.x, ep.y, ep.z, 4, 24, 0x38bdf8, 0.16, true);
            world.spawnParticleBurst(ep.x, ep.y, ep.z, 7, 0x7dd3fc, 80, 220, 1.8, 3.6, 0.1, 0.24, 40, 'spark', true);
            world.events.pushOnce('riposte_deflect', ep.x, ep.y, ep.z);
            world.releaseEnemyProjectile(epIdx);
            if (proj.kind === 'slash' && world.skillMechanics.riposteParry) {
              world.player.riposteBuffTimer = 2.0;
              world.recomputeStats();
            }
            continue;
          }
          epIdx++;
        }
      }

      const hits = world.spatialHash.queryRadius(proj.x, proj.y, proj.radius * proj.collisionScale, this.hitScratch);
      let expired = false;

      if (!proj.isSquall) {
        for (let h = 0; h < hits && proj.life > 0; h++) {
          const enemy = this.hitScratch[h]!;
          if (enemy.state !== 'alive' || enemy.spawnDelay > 0) continue;
          if (this.hasHitId(proj, enemy.id)) continue;

          this.recordHitId(proj, enemy.id);
          const rawDx = enemy.x - proj.x;
          const rawDy = enemy.y - proj.y;
          const len = Math.hypot(rawDx, rawDy);
          const dirX = len > 0.001 ? rawDx / len : Math.cos(proj.angle);
          const dirY = len > 0.001 ? rawDy / len : Math.sin(proj.angle);

          const hitResult = this.damage.applyDamage(
            world,
            applyDamagePolicyInto(this.hitReq, 'projectile', {
              source: 'projectile',
              target: enemy,
              baseDamage: proj.damage,
              dirX,
              dirY,
              critChance: proj.critChance,
              critMultiplier: proj.critMultiplier,
              procCoeff: proj.procCoeff,
              knockbackXY: proj.knockbackXY,
              knockbackZ: proj.knockbackZ,
              color: proj.color,
              coreColor: proj.coreColor,
              triggerPassiveHit: true,
              emitHitVfx: true,
              emitHitEvent: true,
            }),
            proj,
          );

          if (world.weaponBehavior.onProjectileHit) {
            this.activeWorld = world;
            const prevMarks = enemy.fractureMarks ?? 0;
            world.weaponBehavior.onProjectileHit(
              world,
              proj,
              enemy,
              dirX,
              dirY,
              hitResult.isCrit,
              hitResult.finalDamage,
              this.prismPort,
            );
            if (isPrismWeapon(world.weaponBehavior) && (enemy.fractureMarks ?? 0) > prevMarks) {
              triggerPrismConduitProc(
                world,
                enemy.x,
                enemy.y,
                enemy.z,
                0x22d3ee,
                world.computedWeaponStats.damage * 1.15,
                this.damage,
                this.weapons,
              );
            }
          }
          if (hitResult.killed && world.weaponBehavior.onProjectileKill) {
            this.activeWorld = world;
            world.weaponBehavior.onProjectileKill(world, enemy, this.prismPort);
          }

          if (proj.isRepeaterBolt && !proj.isEcho && enemy.state === 'alive') {
            handleSpiritRepeaterHit(world, enemy, this.damage, this.weapons, dirX, dirY);
          }

          if (proj.splinterNeedle && hitResult.isCrit) {
            const splinterRefund = 0.15 + 0.1 * world.getSkillRank('sr_wpn_3');
            for (let s = 0; s < 2; s++) {
              const ab = world.player.abilities[s]!;
              if (ab.charges < ab.maxCharges) ab.cooldownLeft = Math.max(0.05, ab.cooldownLeft - splinterRefund);
            }
          }

          // Sweet-Spot Needle (ro_pas_2a): piercing in 45%-65% heat briefly pauses heat buildup!
          if (
            world.player.thermalActive &&
            proj.prismFacet === 2 &&
            (world.player.thermalHeat ?? 0) >= 45 &&
            (world.player.thermalHeat ?? 0) <= 65 &&
            world.getSkillRank('ro_pas_2a') > 0
          ) {
            world.player.thermalHeatPauseTimer = Math.max(
              world.player.thermalHeatPauseTimer ?? 0,
              0.09 + 0.09 * world.getSkillRank('ro_pas_2a'),
            );
          }

          if (proj.isDawnLance && world.player.dawnLancePending) {
            world.player.dawnLanceLastX = enemy.x;
            world.player.dawnLanceLastY = enemy.y;
          }

          // Tether Pin: Piercing Dawn lances detonate any Pinned target they strike.
          if (proj.isChargedShot && world.skillMechanics.tetherPin && enemy.pinStacks > 0) {
            this.damage.detonateTetherPin(world, enemy);
          }

          if (world.arts.impact(world, proj, enemy, this.weapons)) {
            expired = true;
            break;
          }
          if (proj.isChargedShot && proj.chargeBlastRadius > 0) {
            // Cinder Cadence: Solar Nova's push detonation instantly burns burning targets.
            if (world.skillMechanics.cinderCadence) {
              if (enemy.burnTimer > 0 && enemy.state === 'alive') {
                this.triggerCinderProc(world, enemy, dirX, dirY);
              }
              this.triggerSolarNovaCinder(world, enemy.x, enemy.y, proj.chargeBlastRadius, enemy.id);
            }
            const novaR = proj.chargeBlastRadius;
            world.spawnDecal(enemy.x, enemy.y, novaR * 0.62, 0x1a1608, 'scorch', 5.5, 0.42);
            world.spawnRingParticle(enemy.x, enemy.y, 12, 16, novaR * 1.08, 0xfef08a, 0.32, true);
            world.spawnRingParticle(enemy.x, enemy.y, 16, 10, novaR * 0.72, 0x34d399, 0.24, true);
            for (let r = 0; r < 6; r++) {
              world.spawnSlashLine(
                enemy.x,
                enemy.y,
                20,
                (r / 6) * Math.PI * 2 + proj.angle,
                novaR * 0.72,
                r % 2 === 0 ? 0xfef08a : 0x6ee7b7,
                0.22,
              );
            }
            world.events.pushOnce('solar_nova', enemy.x, enemy.y, 22);
            this.damage.dealRadialBurst(
              world,
              enemy.x,
              enemy.y,
              novaR,
              Math.round(proj.damage * 0.5),
              0x6ee7b7,
              enemy.id,
              190,
              110,
              true,
              'ability',
            );
          }

          // Hit history is a fixed-size pool; stop ricocheting once full instead of forgetting targets.
          if (proj.ricochetLeft > 0 && proj.hitCount < MAX_PROJ_HIT_IDS) {
            const bounced = this.tryRicochet(world, proj, enemy.x, enemy.y);
            if (bounced) {
              proj.ricochetLeft--;
              proj.pierceLeft--;
              // Ricochet Fletching: every bounce keeps only part of the arrow's damage.
              proj.damage *= RICOCHET_FLETCHING_DAMAGE_KEEP;
              break;
            }
          }

          proj.pierceLeft--;
          if (proj.pierceLeft <= 0) {
            if (proj.boomerangMode && proj.boomerangState === 0) {
              proj.boomerangState = 1;
              proj.boomerangPauseTimer = Math.max(
                0.06,
                0.14 - (Math.max(1, world.getMutationStacks('boomerang_arc')) - 1) * BOOMERANG_PAUSE_PER_STACK,
              );
              proj.vx = 0;
              proj.vy = 0;
              proj.life = Math.max(proj.life, 0.9);
              world.spawnRingParticle(proj.x, proj.y, proj.z, 6, 36, 0xfb923c, 0.2, true);
              world.events.pushOnce('boomerang_snap', proj.x, proj.y, proj.z);
              break;
            }
            expired = true;
            break;
          }
        }
      }

      if (expired || proj.life <= 0 || Math.abs(proj.x) > boundX || Math.abs(proj.y) > boundY) {
        if (proj.isDawnLance && world.player.dawnLancePending) {
          this.onDawnLanceExpire?.(world);
        }
        if (
          world.skillMechanics.overPierceRefraction &&
          !proj.homing &&
          proj.pierceLeft > 0 &&
          (proj.kind === 'arrow' || proj.isChargedShot)
        ) {
          this.triggerOverPierce(world, proj);
        }
        world.arts.expire(world, proj);
        this.hooks.runOnProjectileExpire(world, proj);
        this.damage.clearSwing(proj.id);
        world.releaseProjectile(i);
        continue;
      }

      i++;
    }
  }

  /** Over-Pierce Refraction: converts leftover pierce into homing shards, then shaves Starfall CD. */
  private triggerOverPierce(world: World, proj: Projectile): void {
    const rank = Math.max(1, world.skillMechanics.overPierceRefractionRank);
    const cap = 4 + 2 * rank;
    const unused = Math.max(0, Math.floor(proj.pierceLeft));
    if (unused <= 0) return;

    const shardDamage = Math.max(8, Math.round(proj.damage * 0.5));
    let spawned = 0;
    let shaved = 0;
    for (let i = 0; i < unused; i++) {
      if (
        spawned < cap &&
        this.weapons.spawnHomingSpiritShard(
          world,
          proj.x,
          proj.y,
          proj.z,
          shardDamage,
          childProcCoeff(proj.procCoeff, 0.5),
        )
      ) {
        spawned++;
      } else {
        const rt = world.player.abilities[1];
        if (rt && rt.cooldownLeft > 0) {
          rt.cooldownLeft = Math.max(0, rt.cooldownLeft - 0.25);
          shaved++;
        }
      }
    }
    if (spawned > 0 || shaved > 0) {
      world.events.push('over_pierce', proj.x, proj.y, proj.z, 0, 0, spawned > 0 ? 2 : 1, 0x6ee7b7);
    }
    if (shaved > 0) {
      world.spawnRingParticle(proj.x, proj.y, proj.z, 4, 26, 0x34d399, 0.2, true);
    }
  }

  /** Cinder Cadence: instantly deal 1 full second of aggregated Burn damage to a burning enemy. */
  private triggerCinderProc(world: World, enemy: Enemy, dirX: number, dirY: number): void {
    if (!world.skillMechanics.cinderCadence || enemy.burnTimer <= 0 || enemy.state !== 'alive') return;
    const dmg = Math.max(2, Math.round(getAggregateBurnDps(enemy)));
    this.damage.applyDamage(
      world,
      createDamageRequest('statusTick', {
        source: 'dot',
        target: enemy,
        baseDamage: dmg,
        dirX,
        dirY,
        color: 0xf97316,
      }),
    );
    world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 12, 14, 64, 0xf97316, 0.26, true);
    world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 12, 5, 40, 0xfef08a, 0.2, true);
    world.spawnParticleBurst(enemy.x, enemy.y, enemy.z + 22, 9, 0xffb347, 80, 250, 2, 5, 0.16, 0.4, -70, 'ember', true);
    world.events.pushOnce('cinder_proc', enemy.x, enemy.y, enemy.z + 22);
  }

  /** Solar Nova push: every burning enemy caught in the blast takes an instant second of burn. */
  private triggerSolarNovaCinder(world: World, x: number, y: number, radius: number, excludeId: number): void {
    const cnt = world.spatialHash.queryRadius(x, y, radius, this.skyScratch);
    for (let i = 0; i < cnt; i++) {
      const e = this.skyScratch[i]!;
      if (e.id === excludeId || e.state !== 'alive' || e.spawnDelay > 0 || e.burnTimer <= 0) continue;
      const dx = e.x - x;
      const dy = e.y - y;
      const d = Math.hypot(dx, dy) || 1;
      this.triggerCinderProc(world, e, dx / d, dy / d);
    }
  }

  private tryRicochet(world: World, proj: Projectile, fromX: number, fromY: number): boolean {
    const count = world.spatialHash.queryRadius(fromX, fromY, 270, world.queryScratch);
    let best: Enemy | null = null;
    let bestDSq = Number.POSITIVE_INFINITY;
    for (let i = 0; i < count; i++) {
      const cand = world.queryScratch[i]!;
      if (cand.state !== 'alive' || cand.spawnDelay > 0) continue;
      if (this.hasHitId(proj, cand.id)) continue;
      const dx = cand.x - fromX;
      const dy = cand.y - fromY;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDSq) {
        bestDSq = dSq;
        best = cand;
      }
    }
    if (!best) return false;
    const ang = Math.atan2(best.y - fromY, best.x - fromX);
    proj.angle = ang;
    proj.vx = Math.cos(ang) * proj.speed;
    proj.vy = Math.sin(ang) * proj.speed;
    proj.life = Math.max(proj.life, 0.28);
    world.spawnParticleBurst(fromX, fromY, 24, 4, 0x38bdf8, 60, 180, 1.5, 3.2, 0.1, 0.2, 80, 'spark', true);
    return true;
  }

  updateSkyArrows(world: World, dt: number): void {
    let i = 0;
    while (i < world.activeSkyArrowCount) {
      const sa = world.skyArrows[i]!;
      if (sa.delay > 0) {
        sa.delay -= dt;
        i++;
        continue;
      }
      sa.z += sa.vz * dt;
      if (sa.z <= 0) {
        sa.z = 0;
        const col = sa.isFinal ? 0xfbbf24 : sa.color;
        if (sa.isFinal) {
          world.addShake(11, 0, 1);
          world.addHitStop(0.036);
          world.addScreenFlash(0xfbbf24, 0.24);
          world.spawnDecal(sa.x, sa.y, sa.radius * 0.6, 0x1b1208, 'scorch', 12, 0.55);
          world.spawnRingParticle(sa.x, sa.y, 12, 16, sa.radius, 0xfef08a, 0.42, true);
        } else {
          world.spawnRingParticle(sa.x, sa.y, 8, 8, sa.radius, col, 0.24, true);
        }
        world.spawnParticleBurst(
          sa.x,
          sa.y,
          14,
          sa.isFinal ? 22 : 6,
          col,
          80,
          sa.isFinal ? 360 : 210,
          2,
          sa.isFinal ? 6 : 4,
          0.16,
          0.38,
          220,
          'spark',
          true,
        );
        if (sa.implodePull) {
          const pullR = sa.radius * 1.4;
          const pCnt = world.spatialHash.queryRadius(sa.x, sa.y, pullR, this.skyScratch);
          for (let h = 0; h < pCnt; h++) {
            const e = this.skyScratch[h]!;
            if (e.state !== 'alive') continue;
            const pdx = sa.x - e.x;
            const pdy = sa.y - e.y;
            const pd = Math.hypot(pdx, pdy) || 1;
            const res = 1 - e.displacementResist;
            e.vx += (pdx / pd) * 500 * res;
            e.vy += (pdy / pd) * 500 * res;
            if (world.skillMechanics.cinderCadence && e.burnTimer > 0) {
              this.triggerCinderProc(world, e, pdx / pd, pdy / pd);
            }
          }
        }
        // Tether Pin: Starfall arrows detonate every Pinned enemy caught in the ring.
        if (world.skillMechanics.tetherPin) {
          const pinCnt = world.spatialHash.queryRadius(sa.x, sa.y, sa.radius, this.skyScratch);
          for (let h = 0; h < pinCnt; h++) {
            const e = this.skyScratch[h]!;
            if (e.state !== 'alive' || e.spawnDelay > 0 || e.pinStacks <= 0) continue;
            this.damage.detonateTetherPin(world, e);
          }
        }
        this.damage.dealRadialBurst(
          world,
          sa.x,
          sa.y,
          sa.radius,
          sa.damage,
          col,
          -1,
          sa.isFinal ? 300 : 120,
          sa.isFinal ? 210 : 70,
          sa.isFinal,
          'ability',
          undefined,
          0,
          sa.critChance,
          sa.critMultiplier,
        );
        if (sa.slowDuration > 0 || sa.burnDuration > 0) {
          const hitCnt = world.spatialHash.queryRadius(sa.x, sa.y, sa.radius, this.skyScratch);
          for (let h = 0; h < hitCnt; h++) {
            const e = this.skyScratch[h]!;
            if (e.state !== 'alive') continue;
            if (sa.slowDuration > 0)
              applySlowEffect(e, sa.slowDuration, world.skillMechanics.brittleFrost ? 0.35 : undefined);
            if (sa.burnDuration > 0) {
              applyBurnStack(e, sa.damage * 0.35, sa.burnDuration);
            }
          }
        }
        world.releaseSkyArrow(i);
        continue;
      }
      i++;
    }
  }
}
