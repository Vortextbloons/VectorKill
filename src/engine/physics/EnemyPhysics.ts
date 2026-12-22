import { HANG_TIME_DURATION, HANG_TIME_GRAVITY_MULT, HANG_TIME_TRIGGER_Z } from '../../data/mutations';
import { RICOCHET_SLAM_BONUS } from '../../data/items';
import { SOURCE_PROC_COEFF, childProcCoeff } from '../../data/procScaling';
import { ELITE_MODIFIERS, getEnemyArchetype } from '../../data/enemies';
import { isPrismWeapon, type WeaponCombatPort } from '../../data/weaponBehavior';
import { RALLY_SPEED_MULT, getEnemySlowFraction } from '../combat/StatusEffectSystem';

// Zero-allocation adapter bridging Mirror Lens knock-through shatter damage to PhysicsCallbacks.
const prismLensResultScratch = { applied: true, finalDamage: 0, isCrit: false, critTier: 0, killed: false, knockbackXY: 0, knockbackZ: 0, procCoeff: 0 };
let activeLensCallbacks: PhysicsCallbacks | undefined;
let activeLensEnemy: Enemy | null = null;
const prismLensPort: WeaponCombatPort = {
  fireProjectile: () => null,
  spawnVolleyArrow: () => {},
  applyDamage(req) {
    if (activeLensEnemy && activeLensCallbacks?.onPrismLensDamage) {
      activeLensCallbacks.onPrismLensDamage(activeLensEnemy, req.baseDamage, req.dirX, req.dirY, req.knockbackXY ?? 0, req.knockbackZ ?? 0);
    }
    prismLensResultScratch.finalDamage = req.baseDamage;
    return prismLensResultScratch;
  },
  dealRadialBurst: () => {},
  clearSwing: () => {},
  commitAttack: () => 0,
};
import type { Enemy } from '../../data/types';
import type { World } from '../world/World';
import { damageBrazier, damagePillar, notifyWeaponCollision } from './WorldObstacles';
import { StaticObstacleIndex } from './StaticObstacleIndex';
import { GRAVITY_Z, type PhysicsCallbacks } from './types';

const BOUNCE_RESTITUTION = 0.45;
const WALL_SLAM_SPEED_THRESHOLD = 210;
const WALL_SLAM_BONUS_DAMAGE = 22;

// Static-obstacle broad phase: candidates are still exact-checked in original
// array order below; the index only skips obstacles that cannot overlap.
// Validated once per updateEnemies call, plus after obstacle-phase callbacks.
const obstacleIndex = new StaticObstacleIndex();

export function updateEnemies(
  world: World,
  dt: number,
  callbacks: PhysicsCallbacks,
): void {
  const p = world.player;
  const boundX = world.map.halfWidth - 12;
  const boundY = world.map.halfHeight - 12;
  obstacleIndex.ensureCurrent(world.pillars, world.braziers);

  const ricochetStacks = world.getItemStacks('ricochet_spurs');
  let i = 0;
  while (i < world.activeEnemyCount) {
    const e = world.enemies[i]!;
    if (!e.active) {
      i++;
      continue;
    }

    if (e.hitFlashTimer > 0) {
      e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
    }
    if (e.hitRecoilTimer > 0) {
      e.hitRecoilTimer = Math.max(0, e.hitRecoilTimer - dt);
    }
    if (e.squash > 0.005) {
      e.squash *= Math.exp(-12 * dt);
    } else {
      e.squash = 0;
    }
    if (e.spawnPopTimer > 0) {
      e.spawnPopTimer = Math.max(0, e.spawnPopTimer - dt);
    }
    if (e.wallSlamCooldown > 0) {
      e.wallSlamCooldown = Math.max(0, e.wallSlamCooldown - dt);
    }

    // Launch/bounce/bisect/shatter death animation
    if (e.state === 'dying') {
      e.deathTimer -= dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.vx *= Math.pow(0.25, dt);
      e.vy *= Math.pow(0.25, dt);
      e.spinAngle += e.spinSpeed * dt;

      // Subtle ink/spark trail while hurtling through air
      if (e.z > 8 && Math.random() < dt * 16) {
        world.spawnParticleBurst(
          e.x,
          e.y,
          e.z + 16,
          1,
          e.isElite ? 0xfbbf24 : 0x1e2433,
          15,
          55,
          2,
          4.5,
          0.14,
          0.26,
          240,
          e.isElite ? 'ember' : 'shard',
          e.isElite,
        );
      }

      e.vz -= GRAVITY_Z * dt;
      e.z += e.vz * dt;
      if (e.z <= 0) {
        e.z = 0;
        if (!e.bounced && Math.abs(e.vz) > 85) {
          e.bounced = true;
          e.vz = -e.vz * BOUNCE_RESTITUTION;
          e.squash = 0.85;
          e.spinSpeed *= 0.55;
          world.spawnDecal(e.x, e.y, e.radius * 1.15, 0x05060a, 'ink', 11, 0.36);
          world.spawnParticleBurst(e.x, e.y, 4, 4, 0x262e40, 40, 110, 5, 10, 0.2, 0.38, 20, 'dust', false);
          if (e.launchAoeDamage > 0) {
            callbacks.onLandingAoe?.(e);
            e.launchAoeDamage = 0;
          }
        } else {
          e.vz = 0;
          e.vx *= 0.85;
          e.vy *= 0.85;
        }
      }

      const ratio = Math.max(0, e.deathTimer / e.deathMaxTime);
      e.alpha = Math.min(1, ratio * 2.1);

      if (e.deathTimer <= 0) {
        world.releaseEnemy(i);
        continue;
      }
      i++;
      continue;
    }

    // Spawn telegraph countdown (enemy emerges shortly after ring)
    if (e.spawnDelay > 0) {
      e.spawnDelay = Math.max(0, e.spawnDelay - dt);
      if (e.spawnDelay === 0) {
        const color = getEnemyArchetype(e.archetypeId).appearance.accentColor;
        e.spawnPopTimer = 0.26;
        world.spawnRingParticle(e.x, e.y, 3, e.radius * 0.5, e.radius * 1.8, color, 0.25, true);
      }
      i++;
      continue;
    }

    // Z-axis knockback, Hang-Time Anchor suspension/2x-gravity slam & Impact Pop landing AoE
    e.impulseTime = Math.max(0, e.impulseTime - dt);
    if (e.floatTime > 0) {
      // A negative timer keeps the attack lock through the gravity-driven descent.
      e.floatTime = e.floatTime > dt ? e.floatTime - dt : -1;
      e.z += Math.max(0, 105 - e.z) * (1 - Math.exp(-2 * dt));
      e.vz = 0;
      if (Math.random() < dt * 8) world.spawnParticleBurst(e.x,e.y,e.z,1,0xc4b5fd,5,28,2,4,0.2,0.45,-90,'spark',true);
    } else if (e.hangTimeTimer > 0) {
      e.hangTimeTimer = Math.max(0, e.hangTimeTimer - dt);
      e.vz = 0;
      if (Math.random() < dt * 16) {
        world.spawnParticleBurst(e.x, e.y, e.z + 18, 1, 0x818cf8, 15, 55, 1.5, 3, 0.1, 0.2, 20, 'spark', true);
      }
      if (e.hangTimeTimer === 0) {
        e.hangTimeSlamming = true;
        e.vz = -140;
      }
    } else if (e.z > 0 || e.vz > 0) {
      const hangStacks = world.getMutationStacks('hang_time_anchor');
      // Hangfire already suspends maul-launched enemies at their apex; don't double-freeze them.
      const hangfireOwnsFlight = (e.maulFlight ?? 0) > 0 && world.getMutationStacks('hangfire') > 0;
      if (
        hangStacks > 0 &&
        !hangfireOwnsFlight &&
        e.hangTimeArmed &&
        !e.hangTimeSlamming &&
        e.z >= HANG_TIME_TRIGGER_Z &&
        e.vz <= 40
      ) {
        e.hangTimeArmed = false;
        e.hangTimeDuration = Math.min(1.5, HANG_TIME_DURATION + (hangStacks - 1) * 0.1);
        e.hangTimeTimer = e.hangTimeDuration;
        e.vz = 0;
        world.spawnRingParticle(e.x, e.y, e.z + 12, 34, 12, 0x818cf8, 0.28, true);
        world.events.pushOnce('hang_time_suspend', e.x, e.y, e.z + 18);
      } else {
        const grav = e.hangTimeSlamming ? GRAVITY_Z * HANG_TIME_GRAVITY_MULT : GRAVITY_Z;
        e.vz -= grav * dt;
        e.z += e.vz * dt;
        if (e.z <= 0) {
          e.z = 0;
          if (e.hangTimeSlamming) {
            e.hangTimeSlamming = false;
            const craterR = 110 + (hangStacks - 1) * 24;
            const craterDmg = Math.max(16, Math.round(world.computedWeaponStats.damage * (0.85 + (hangStacks - 1) * 0.3)));
            world.spawnRingParticle(e.x, e.y, 8, craterR, 14, 0x818cf8, 0.34, true);
            world.spawnDecal(e.x, e.y, craterR * 0.52, 0x1e1b4b, 'scorch', 6, 0.42);
            world.spawnParticleBurst(e.x, e.y, 12, 10, 0xa5b4fc, 80, 240, 2, 4.5, 0.16, 0.34, 180, 'shard', true);
            world.events.pushOnce('hang_time_slam', e.x, e.y, 10);
            world.addShake(4.8, 0, 1);
            const pullCnt = world.spatialHash.queryRadius(e.x, e.y, craterR, world.queryScratch);
            for (let pi = 0; pi < pullCnt; pi++) {
              const other = world.queryScratch[pi]!;
              if (other.state !== 'alive' || other.spawnDelay > 0) continue;
              if (other.id !== e.id) {
                const dx = e.x - other.x;
                const dy = e.y - other.y;
                const d = Math.hypot(dx, dy) || 1;
                const res = 1 - other.displacementResist;
                other.vx += (dx / d) * 320 * res;
                other.vy += (dy / d) * 320 * res;
              }
              callbacks.onEnemyDamage?.(other, craterDmg, other.x - e.x, other.y - e.y, 'landing_aoe', false, childProcCoeff(e.lastProcCoeff, SOURCE_PROC_COEFF.landing_aoe), e.lastCritTier);
            }
            if (hangStacks >= 5) {
              const echoR = craterR * 0.8;
              world.spawnRingParticle(e.x, e.y, 8, echoR, 12, 0xa5b4fc, 0.3, true);
              const echoCnt = world.spatialHash.queryRadius(e.x, e.y, echoR, world.queryScratch);
              for (let pi = 0; pi < echoCnt; pi++) {
                const other = world.queryScratch[pi]!;
                if (other.state !== 'alive' || other.spawnDelay > 0 || other.id === e.id) continue;
                callbacks.onEnemyDamage?.(other, Math.max(8, Math.round(craterDmg * 0.5)), other.x - e.x, other.y - e.y, 'landing_aoe', false, childProcCoeff(e.lastProcCoeff, SOURCE_PROC_COEFF.landing_aoe), e.lastCritTier);
              }
            }
          }
          if (e.launchAoeDamage > 0 && Math.abs(e.vz) > 120) {
            callbacks.onLandingAoe?.(e);
            e.launchAoeDamage = 0;
          }
          // Skybreaker: pending launch impact detonates on touchdown.
          if ((e.skyImpactDamage ?? 0) > 0) {
            const impact = e.skyImpactDamage!;
            e.skyImpactDamage = 0;
            callbacks.onSkyImpact?.(e, impact);
          }
          e.vz = 0;
        }
      }
    }

    // Status effect ticks delegated to StatusEffectSystem/DamageSystem
    callbacks.onTickStatuses?.(e, dt);
    if (e.state !== 'alive') {
      i++;
      continue;
    }

    // Move toward player according to archetype movement profile
    if (e.floatTime < 0 && e.z <= 0) {
      e.floatTime = 0;
      world.spawnDecal(e.x, e.y, e.radius * 1.3, 0x1e1333, 'scorch', 4, 0.38);
      world.spawnRingParticle(e.x, e.y, 2, 6, 48, 0xc4b5fd, 0.28, true);
      world.spawnParticleBurst(e.x, e.y, 6, 7, 0xc4b5fd, 50, 170, 1.8, 3.8, 0.14, 0.3, 120, 'shard', true);
      world.events.pushOnce('zero_g_drop', e.x, e.y);
    }
    const taunted = world.travel.taunts(e);
    const toPx = (taunted ? world.travel.strawX : p.x) - e.x;
    const toPy = (taunted ? world.travel.strawY : p.y) - e.y;
    const distP = Math.hypot(toPx, toPy);
    const dirX = distP > 0.001 ? toPx / distP : 1;
    const dirY = distP > 0.001 ? toPy / distP : 0;
    e.rallyTimer = Math.max(0, e.rallyTimer - dt);
    let frenzySpeedMult = 1;
    if (e.enraged) {
      if (e.eliteModifier !== 'none') {
        const f = ELITE_MODIFIERS[e.eliteModifier].frenzy;
        if (f) frenzySpeedMult = f.speedMult;
      }
      if (e.eliteModifier2 !== 'none') {
        const f = ELITE_MODIFIERS[e.eliteModifier2].frenzy;
        if (f) frenzySpeedMult = f.speedMult;
      }
    }
    const effSpeed = e.speed * (1 - getEnemySlowFraction(e)) * (e.rallyTimer > 0 ? RALLY_SPEED_MULT : 1) * frenzySpeedMult;

    if (e.floatTime !== 0) {
      const angle = Math.atan2(e.y - p.y, e.x - p.x);
      e.vx = 56 * Math.cos(angle);
      e.vy = 56 * Math.sin(angle);
    } else if (e.stunTimer > 0) {
      e.vx *= Math.pow(0.06, dt);
      e.vy *= Math.pow(0.06, dt);
    } else if (e.aiPhase === 'chase') {
      const accel = e.z > 4 ? 3 : 8;
      const blend = 1 - Math.exp(-accel * dt);
      const arch = getEnemyArchetype(e.archetypeId);
      let moveDirX = dirX;
      let moveDirY = dirY;
      // Swarmers fan their heading by a stable per-id angle so packs encircle instead of stacking.
      if (arch.movement.kind === 'chase' && arch.movement.packSpread && distP > 84) {
        const hash = ((e.id * 2654435761) >>> 0) % 1000 / 999;
        const ang = (hash * 2 - 1) * arch.movement.packSpread;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        moveDirX = dirX * ca - dirY * sa;
        moveDirY = dirX * sa + dirY * ca;
      }
      let desiredX = moveDirX * effSpeed;
      let desiredY = moveDirY * effSpeed;
      if (arch.movement.kind === 'skirmish' && arch.movement.preferredRange) {
        const pref = arch.movement.preferredRange;
        if (distP < pref * 0.78) {
          desiredX = -dirX * effSpeed * 0.8;
          desiredY = -dirY * effSpeed * 0.8;
        } else if (distP < pref * 1.12) {
          desiredX = -dirY * effSpeed * 0.55;
          desiredY = dirX * effSpeed * 0.55;
        }
      } else if (arch.movement.kind === 'flank') {
        const range = arch.movement.preferredRange ?? 200;
        if (distP < range * 1.75) {
          const side = e.id % 2 === 0 ? 1 : -1;
          const inward = Math.max(-0.55, Math.min(0.65, (distP - range) / range));
          desiredX = (dirX * inward - dirY * side * 0.75) * effSpeed;
          desiredY = (dirY * inward + dirX * side * 0.75) * effSpeed;
        }
      }
      e.vx += (desiredX - e.vx) * blend;
      e.vy += (desiredY - e.vy) * blend;
      e.facingX = dirX;
      e.facingY = dirY;
    } else if (e.aiPhase === 'windup') {
      const blend = 1 - Math.exp(-10 * dt);
      e.vx += (0 - e.vx) * blend;
      e.vy += (0 - e.vy) * blend;
    } else if (e.aiPhase === 'action') {
      if (Math.random() < dt * 28) {
        const color = getEnemyArchetype(e.archetypeId).appearance.accentColor;
        world.spawnParticleBurst(e.x, e.y, e.z + 12, 2, color, 20, 85, 2, 4, 0.14, 0.24, 60, 'spark', true);
      }
    } else if (e.aiPhase === 'recover') {
      e.vx *= Math.pow(0.05, dt);
      e.vy *= Math.pow(0.05, dt);
    }

    const moveDt = world.travel.inside(e.x, e.y) ? dt * 0.5 : dt;
    const prevEX = e.x;
    const prevEY = e.y;
    e.x += e.vx * moveDt;
    e.y += e.vy * moveDt;
    if (isPrismWeapon(world.weaponBehavior) && world.weaponBehavior.onEnemyPassThrough && world.weaponBehavior.getActiveLensCount() > 0) {
      activeLensCallbacks = callbacks;
      activeLensEnemy = e;
      world.weaponBehavior.onEnemyPassThrough(world, e, prevEX, prevEY, prismLensPort);
      activeLensEnemy = null;
      activeLensCallbacks = undefined;
    }

    const speed = Math.hypot(e.vx, e.vy);
    if (speed > 12 && e.aiPhase !== 'windup') {
      e.stridePhase += speed * 0.045 * dt;
    }

    // Soft separation against neighbors via spatial hash (keeps swarms readable!)
    const sepCount = world.spatialHash.queryRadius(e.x, e.y, e.radius * 1.1, world.queryScratch, e);
    let sepX = 0;
    let sepY = 0;
    let pushed = 0;
    let slamNeighbor: Enemy | null = null;
    let slamNx = 0;
    let slamNy = 0;
    for (let j = 0; j < sepCount; j++) {
      const other = world.queryScratch[j]!;
      if (other.id === e.id || other.state !== 'alive') continue;
      const dx = e.x - other.x;
      const dy = e.y - other.y;
      const dSq = dx * dx + dy * dy;
      const minDist = e.radius + other.radius;
      if (dSq > 0.001 && dSq < minDist * minDist) {
        const d = Math.sqrt(dSq);
        const overlap = (minDist - d) / minDist;
        const nx = dx / d;
        const ny = dy / d;
        sepX += nx * overlap;
        sepY += ny * overlap;
        pushed++;
        // Ricochet Spurs / brittle shatter: knocking an enemy hard into another
        // enemy triggers a slam — slowed/pinned victims shatter cold AoE.
        if (
          (ricochetStacks > 0 || e.slowTimer > 0 || e.pinStacks > 0) &&
          !slamNeighbor &&
          e.wallSlamCooldown <= 0 &&
          e.lastHitByPlayer &&
          -(e.vx * nx + e.vy * ny) > WALL_SLAM_SPEED_THRESHOLD
        ) {
          slamNeighbor = other;
          slamNx = nx;
          slamNy = ny;
        }
        if (world.weaponBehavior.onCollision && -(e.vx * nx + e.vy * ny) > WALL_SLAM_SPEED_THRESHOLD) {
          notifyWeaponCollision(world, e, other, -nx, -ny);
        }
        world.travel.collide(world, e, other, nx, ny);
      }
    }
    if (pushed > 0) {
      e.x += sepX * 95 * dt;
      e.y += sepY * 95 * dt;
    }
    if (slamNeighbor && e.state === 'alive') {
      e.wallSlamCooldown = 0.45;
      world.events.push('wall_slam', e.x, e.y, e.z + 24, -slamNx, -slamNy, 1, 0xfbbf24);
      world.addShake(4.2, -slamNx, -slamNy);
      const bonusDmg = WALL_SLAM_BONUS_DAMAGE + ricochetStacks * Math.max(RICOCHET_SLAM_BONUS, world.computedWeaponStats.damage * 0.6);
      const slamCoeff = childProcCoeff(e.lastProcCoeff, SOURCE_PROC_COEFF.wall_slam);
      callbacks.onEnemyDamage?.(e, bonusDmg, -slamNx, -slamNy, 'wall_slam', true, slamCoeff, e.lastCritTier);
      callbacks.onRicochetShockwave?.(
        (e.x + slamNeighbor.x) * 0.5,
        (e.y + slamNeighbor.y) * 0.5,
        e.id,
        slamCoeff,
        e.lastCritTier,
      );
      if (e.slowTimer > 0 || e.pinStacks > 0) {
        callbacks.onBrittleShatter?.((e.x + slamNeighbor.x) * 0.5, (e.y + slamNeighbor.y) * 0.5, slamCoeff, e.lastCritTier);
      }
      if (e.state !== 'alive') {
        i++;
        continue;
      }
    }

    // Arena wall clamp + Ricochet Spurs wall slam
    const maxX = boundX - e.radius;
    const maxY = boundY - e.radius;
    let hitArenaWall = false;
    let wallNx = 0;
    let wallNy = 0;
    let wallSpeed = 0;
    if (e.x < -maxX) {
      wallSpeed = -e.vx;
      e.x = -maxX;
      e.vx = Math.max(0, e.vx);
      hitArenaWall = true;
      wallNx = 1;
    } else if (e.x > maxX) {
      wallSpeed = e.vx;
      e.x = maxX;
      e.vx = Math.min(0, e.vx);
      hitArenaWall = true;
      wallNx = -1;
    }
    if (e.y < -maxY) {
      wallSpeed = Math.max(wallSpeed, -e.vy);
      e.y = -maxY;
      e.vy = Math.max(0, e.vy);
      hitArenaWall = true;
      wallNy = 1;
    } else if (e.y > maxY) {
      wallSpeed = Math.max(wallSpeed, e.vy);
      e.y = maxY;
      e.vy = Math.min(0, e.vy);
      hitArenaWall = true;
      wallNy = -1;
    }
    if (
      hitArenaWall && wallSpeed > WALL_SLAM_SPEED_THRESHOLD
    ) notifyWeaponCollision(world, e, null, -wallNx, -wallNy);
    if (
      hitArenaWall &&
      (ricochetStacks > 0 || e.slowTimer > 0 || e.pinStacks > 0) &&
      e.wallSlamCooldown <= 0 &&
      e.lastHitByPlayer &&
      wallSpeed > WALL_SLAM_SPEED_THRESHOLD
    ) {
      e.wallSlamCooldown = 0.45;
      world.events.push('wall_slam', e.x, e.y, e.z + 24, -wallNx, -wallNy, 1, 0xfbbf24);
      world.addShake(4.8, -wallNx, -wallNy);
      const bonusDmg = WALL_SLAM_BONUS_DAMAGE + ricochetStacks * Math.max(RICOCHET_SLAM_BONUS, world.computedWeaponStats.damage * 0.6);
      const slamCoeff = childProcCoeff(e.lastProcCoeff, SOURCE_PROC_COEFF.wall_slam);
      callbacks.onEnemyDamage?.(e, bonusDmg, -wallNx, -wallNy, 'wall_slam', true, slamCoeff, e.lastCritTier);
      callbacks.onRicochetShockwave?.(e.x, e.y, e.id, slamCoeff, e.lastCritTier);
      if (e.slowTimer > 0 || e.pinStacks > 0) {
        callbacks.onBrittleShatter?.(e.x, e.y, slamCoeff, e.lastCritTier);
      }
      if (e.state !== 'alive') {
        i++;
        continue;
      }
    }

    // Pillar collision + wall-slam bonus damage when knocked hard into a pillar!
    let pillarCount = obstacleIndex.queryPillarsNear(e.x, e.y, e.radius, -1);
    let pillarCursor = 0;
    let pillarDead = false;
    while (pillarCursor < pillarCount && !pillarDead) {
      const k = obstacleIndex.pillarCandidates[pillarCursor++]!;
      const pil = world.pillars[k]!;
      if (pil.destroyed) continue;
      const dx = e.x - pil.x;
      const dy = e.y - pil.y;
      const dist = Math.hypot(dx, dy);
      const minDist = e.radius + pil.radius;
      if (dist < minDist) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        e.x = pil.x + nx * minDist;
        e.y = pil.y + ny * minDist;

        // Check inward velocity for wall slam
        const inwardSpeed = -(e.vx * nx + e.vy * ny);
        if (
          inwardSpeed > WALL_SLAM_SPEED_THRESHOLD &&
          e.wallSlamCooldown <= 0 &&
          e.lastHitByPlayer
        ) {
          e.wallSlamCooldown = 0.45;
          world.events.push('wall_slam', e.x, e.y, e.z + 24, -nx, -ny, 1, 0xfbbf24);
          world.addShake(4.5, -nx, -ny);
          damagePillar(world, pil, 18, -nx, -ny);
          notifyWeaponCollision(world, e, null, -nx, -ny, pil);
          e.vx += nx * 160;
          e.vy += ny * 160;

          const bonusDmg =
            WALL_SLAM_BONUS_DAMAGE + (ricochetStacks > 0 ? ricochetStacks * Math.max(RICOCHET_SLAM_BONUS, world.computedWeaponStats.damage * 0.6) : 0);
          const slamCoeff = childProcCoeff(e.lastProcCoeff, SOURCE_PROC_COEFF.wall_slam);
          callbacks.onEnemyDamage?.(e, bonusDmg, -nx, -ny, 'wall_slam', true, slamCoeff, e.lastCritTier);
          if (ricochetStacks > 0) {
            callbacks.onRicochetShockwave?.(e.x, e.y, e.id, slamCoeff, e.lastCritTier);
          }
          if (e.slowTimer > 0 || e.pinStacks > 0) {
            callbacks.onBrittleShatter?.(e.x, e.y, slamCoeff, e.lastCritTier);
          }
          if (e.state !== 'alive') {
            pillarDead = true;
          }
        }
        if (!pillarDead) {
          // Push-out (and any slam callbacks) changed the enemy position: the
          // original scan tested later pillars against the new position, so
          // revalidate after those callbacks and re-query the unvisited rest.
          obstacleIndex.ensureCurrent(world.pillars, world.braziers);
          pillarCount = obstacleIndex.queryPillarsNear(e.x, e.y, e.radius, k);
          pillarCursor = 0;
        }
      }
    }

    // Explosive brazier collision + ignition on hard wall slam
    if (e.state === 'alive') {
      let brazierCount = obstacleIndex.queryBraziersNear(e.x, e.y, e.radius, -1);
      let brazierCursor = 0;
      while (brazierCursor < brazierCount) {
        const bIdx = obstacleIndex.brazierCandidates[brazierCursor++]!;
        const b = world.braziers[bIdx]!;
        if (b.destroyed) continue;
        const dx = e.x - b.x;
        const dy = e.y - b.y;
        const dist = Math.hypot(dx, dy);
        const minDist = e.radius + b.radius;
        if (dist < minDist) {
          const nx = dist > 0.001 ? dx / dist : 1;
          const ny = dist > 0.001 ? dy / dist : 0;
          e.x = b.x + nx * minDist;
          e.y = b.y + ny * minDist;
          const inwardSpeed = -(e.vx * nx + e.vy * ny);
          if (
            inwardSpeed > WALL_SLAM_SPEED_THRESHOLD &&
            e.wallSlamCooldown <= 0 &&
            e.lastHitByPlayer
          ) {
            e.wallSlamCooldown = 0.4;
            if (e.burnTimer > 0) {
              // A burning enemy knocked into a brazier insta-detonates it (short fuse;
              // the blast expands and spreads burn — see EnemyAttackSystem.detonateBrazier).
              damageBrazier(world, b, b.maxHp + 1, -nx, -ny, 0.05);
              world.spawnParticleBurst(b.x, b.y, 30, 16, 0xf97316, 90, 290, 2.5, 6, 0.18, 0.42, 240, 'ember', true);
              world.spawnRingParticle(b.x, b.y, 12, 10, b.blastRadius * 0.7, 0xfbbf24, 0.26, true);
              world.events.pushOnce('brazier_explode', b.x, b.y, 24);
              world.addShake(5, -nx, -ny);
            } else {
              damageBrazier(world, b, 30, -nx, -ny);
            }
          }
          // Push-out changed the enemy position; revalidate and re-query rest.
          obstacleIndex.ensureCurrent(world.pillars, world.braziers);
          brazierCount = obstacleIndex.queryBraziersNear(e.x, e.y, e.radius, bIdx);
          brazierCursor = 0;
        }
      }
    }

    i++;
  }
}
