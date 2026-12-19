import type { Enemy, Projectile } from '../../data/types';
import { damageBrazier, damagePillar } from '../PhysicsSystem';
import { MAX_PROJ_HIT_IDS, PROJ_TRAIL_LENGTH, type World } from '../world/World';
import type { CombatHooks } from './CombatHooks';
import type { DamageSystem } from './DamageSystem';

export class ProjectileSystem {
  constructor(
    private readonly hooks: CombatHooks,
    private readonly damage: DamageSystem,
  ) {}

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

    let i = 0;
    while (i < world.activeProjectileCount) {
      const proj = world.projectiles[i]!;
      proj.life -= dt;

      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;

      this.hooks.runOnProjectileUpdate(world, proj, dt);

      proj.trailTimer -= dt;
      if (proj.trailTimer <= 0) {
        proj.trailTimer = proj.trailInterval;
        if (proj.trailCount < PROJ_TRAIL_LENGTH) {
          proj.trailX[proj.trailCount] = proj.x;
          proj.trailY[proj.trailCount] = proj.y;
          proj.trailCount++;
        } else {
          for (let t = 0; t < PROJ_TRAIL_LENGTH - 1; t++) {
            proj.trailX[t] = proj.trailX[t + 1]!;
            proj.trailY[t] = proj.trailY[t + 1]!;
          }
          proj.trailX[PROJ_TRAIL_LENGTH - 1] = proj.x;
          proj.trailY[PROJ_TRAIL_LENGTH - 1] = proj.y;
        }
      }

      for (let pk = 0; pk < world.pillars.length; pk++) {
        const pil = world.pillars[pk]!;
        if (pil.destroyed) continue;
        const pillarKey = 1000000 + pil.id;
        if (this.hasHitId(proj, pillarKey)) continue;
        const dx = pil.x - proj.x;
        const dy = pil.y - proj.y;
        const hitR = pil.radius + proj.radius * 0.58;
        if (dx * dx + dy * dy <= hitR * hitR) {
          this.recordHitId(proj, pillarKey);
          const dLen = Math.hypot(dx, dy) || 1;
          damagePillar(world, pil, Math.max(12, proj.damage * 0.65), dx / dLen, dy / dLen);
        }
      }

      for (let bk = 0; bk < world.braziers.length; bk++) {
        const br = world.braziers[bk]!;
        if (br.destroyed || br.ignited) continue;
        const brazierKey = 2000000 + br.id;
        if (this.hasHitId(proj, brazierKey)) continue;
        const dx = br.x - proj.x;
        const dy = br.y - proj.y;
        const hitR = br.radius + proj.radius * 0.62;
        if (dx * dx + dy * dy <= hitR * hitR) {
          this.recordHitId(proj, brazierKey);
          const dLen = Math.hypot(dx, dy) || 1;
          damageBrazier(world, br, Math.max(14, proj.damage * 0.8), dx / dLen, dy / dLen);
        }
      }

      const eraseOrbs =
        (proj.kind === 'slash' && world.skillMechanics.riposteParry) ||
        (proj.isChargedShot && world.skillMechanics.railgunBeam);
      if (eraseOrbs && world.activeEnemyProjectileCount > 0) {
        let epIdx = 0;
        while (epIdx < world.activeEnemyProjectileCount) {
          const ep = world.enemyProjectiles[epIdx]!;
          const edx = ep.x - proj.x;
          const edy = ep.y - proj.y;
          const er = proj.radius * 0.9 + ep.radius;
          if (edx * edx + edy * edy <= er * er) {
            world.spawnParticleBurst(ep.x, ep.y, ep.z, 5, 0x38bdf8, 60, 180, 1.5, 3, 0.1, 0.22, 40, 'spark', true);
            world.releaseEnemyProjectile(epIdx);
            if (proj.kind === 'slash' && world.skillMechanics.riposteParry) {
              world.player.riposteBuffTimer = 1.6;
              world.recomputeStats();
            }
            continue;
          }
          epIdx++;
        }
      }

      const hits = world.spatialHash.queryRadius(
        proj.x,
        proj.y,
        proj.radius * proj.collisionScale,
        world.queryScratch,
      );
      let expired = false;

      for (let h = 0; h < hits; h++) {
        const enemy = world.queryScratch[h]!;
        if (enemy.state !== 'alive' || enemy.spawnDelay > 0) continue;
        if (this.hasHitId(proj, enemy.id)) continue;

        this.recordHitId(proj, enemy.id);
        const rawDx = enemy.x - proj.x;
        const rawDy = enemy.y - proj.y;
        const len = Math.hypot(rawDx, rawDy);
        const dirX = len > 0.001 ? rawDx / len : Math.cos(proj.angle);
        const dirY = len > 0.001 ? rawDy / len : Math.sin(proj.angle);

        this.damage.applyDamage(
          world,
          {
            source: 'projectile',
            target: enemy,
            baseDamage: proj.damage,
            dirX,
            dirY,
            fromPlayer: true,
            canCrit: true,
            critChance: proj.critChance,
            critMultiplier: proj.critMultiplier,
            knockbackXY: proj.knockbackXY,
            knockbackZ: proj.knockbackZ,
            color: proj.color,
            coreColor: proj.coreColor,
            applySourceModifiers: true,
            applyTargetModifiers: true,
            triggerOnHitHooks: true,
            triggerOnKillHooks: true,
            triggerPassiveHit: true,
            showDamageNumber: true,
            emitHitVfx: true,
            emitHitEvent: true,
          },
          proj,
        );

        if (proj.isChargedShot && proj.chargeBlastRadius > 0) {
          this.damage.dealRadialBurst(
            world,
            enemy.x,
            enemy.y,
            proj.chargeBlastRadius,
            Math.round(proj.damage * 0.42),
            0x6ee7b7,
            enemy.id,
            190,
            110,
            false,
            'ability',
          );
        }

        if (proj.ricochetLeft > 0) {
          const bounced = this.tryRicochet(world, proj, enemy.x, enemy.y);
          if (bounced) {
            proj.ricochetLeft--;
            proj.pierceLeft--;
            break;
          }
        }

        proj.pierceLeft--;
        if (proj.pierceLeft <= 0) {
          expired = true;
          break;
        }
      }

      if (
        expired ||
        proj.life <= 0 ||
        Math.abs(proj.x) > boundX ||
        Math.abs(proj.y) > boundY
      ) {
        this.hooks.runOnProjectileExpire(world, proj);
        this.damage.clearSwing(proj.id);
        world.releaseProjectile(i);
        continue;
      }

      i++;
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
          const pCnt = world.spatialHash.queryRadius(sa.x, sa.y, pullR, world.queryScratch);
          for (let h = 0; h < pCnt; h++) {
            const e = world.queryScratch[h]!;
            if (e.state !== 'alive') continue;
            const pdx = sa.x - e.x;
            const pdy = sa.y - e.y;
            const pd = Math.hypot(pdx, pdy) || 1;
            const res = 1 - e.knockbackResist;
            e.vx += (pdx / pd) * 420 * res;
            e.vy += (pdy / pd) * 420 * res;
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
        );
        if (sa.slowDuration > 0 || sa.burnDuration > 0) {
          const hitCnt = world.spatialHash.queryRadius(sa.x, sa.y, sa.radius, world.queryScratch);
          for (let h = 0; h < hitCnt; h++) {
            const e = world.queryScratch[h]!;
            if (e.state !== 'alive') continue;
            if (sa.slowDuration > 0) e.slowTimer = Math.max(e.slowTimer, sa.slowDuration);
            if (sa.burnDuration > 0) {
              e.burnTimer = Math.max(e.burnTimer, sa.burnDuration);
              e.burnDps = Math.max(e.burnDps, sa.damage * 0.35);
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
