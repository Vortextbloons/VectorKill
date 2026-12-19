import { ELITE_MODIFIERS } from '../data/enemies';
import type { Enemy, PillarState } from '../data/types';
import type { MoveVector } from './InputManager';
import type { World } from './World';

export const GRAVITY_Z = 720;
const BOUNCE_RESTITUTION = 0.45;
const WALL_SLAM_SPEED_THRESHOLD = 210;
const WALL_SLAM_BONUS_DAMAGE = 22;

export function damagePillar(
  world: World,
  pillar: PillarState,
  amount: number,
  dirX: number,
  dirY: number,
): void {
  if (pillar.destroyed) return;
  pillar.hp -= amount;
  pillar.hitFlashTimer = 0.05;
  pillar.shakeTimer = 0.14;
  world.events.push('pillar_hit', pillar.x, pillar.y, 48, dirX, dirY, amount, 0x94a3b8);
  world.spawnParticleBurst(
    pillar.x + dirX * pillar.radius * 0.6,
    pillar.y + dirY * pillar.radius * 0.6,
    42,
    5,
    0x64748b,
    90,
    220,
    3,
    6,
    0.2,
    0.42,
    520,
    'shard',
    false,
  );

  if (pillar.hp <= 0) {
    pillar.hp = 0;
    pillar.destroyed = true;
    world.pillarsBroken++;
    world.addShake(11, dirX, dirY);
    world.addHitStop(0.025);
    world.events.push('pillar_break', pillar.x, pillar.y, 50, dirX, dirY, 1, 0xfbbf24);
    world.spawnDecal(pillar.x, pillar.y, pillar.radius * 1.65, world.map.palette.rubble, 'rubble', 999, 0.72);
    world.spawnRingParticle(pillar.x, pillar.y, 8, pillar.radius * 0.6, pillar.radius * 2.8, 0xfbbf24, 0.34, true);
    world.spawnParticleBurst(
      pillar.x,
      pillar.y,
      46,
      20,
      0x94a3b8,
      140,
      360,
      4,
      10,
      0.35,
      0.75,
      640,
      'shard',
      false,
    );
    world.spawnParticleBurst(
      pillar.x,
      pillar.y,
      24,
      12,
      0xf59e0b,
      90,
      260,
      2,
      5,
      0.22,
      0.45,
      240,
      'spark',
      true,
    );
  }
}

export class PhysicsSystem {
  updatePlayer(world: World, move: MoveVector, dt: number): void {
    const p = world.player;
    const c = world.character;

    // Update Kensei Momentum passive ramp
    const prevMomentum = p.momentum;
    if (move.magnitude > 0.1) {
      p.momentum = Math.min(1, p.momentum + dt / c.momentumBuildTime);
    } else {
      p.momentum = Math.max(0, p.momentum - dt / c.momentumDecayTime);
    }
    if (Math.abs(p.momentum - prevMomentum) > 0.0001) {
      world.recomputeStats();
    }

    // Crisp accel/decel for responsive feel
    const targetVx = move.x * p.moveSpeed;
    const targetVy = move.y * p.moveSpeed;
    const accel = move.magnitude > 0.05 ? 20 : 16;
    const blend = 1 - Math.exp(-accel * dt);
    p.vx += (targetVx - p.vx) * blend;
    p.vy += (targetVy - p.vy) * blend;

    const speed = Math.hypot(p.vx, p.vy);
    p.speedRatio = Math.min(1, speed / Math.max(1, p.moveSpeed));

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (move.magnitude > 0.05) {
      p.facingX = move.x;
      p.facingY = move.y;
      p.facingAngle = Math.atan2(move.y, move.x);
    }

    if (speed > 20) {
      p.stridePhase += (speed * 0.042) * dt;
    }

    // Arena wall clamp
    const boundX = world.map.halfWidth - p.radius - 12;
    const boundY = world.map.halfHeight - p.radius - 12;
    if (p.x < -boundX) p.x = -boundX;
    if (p.x > boundX) p.x = boundX;
    if (p.y < -boundY) p.y = -boundY;
    if (p.y > boundY) p.y = boundY;

    // Pillar collision push-out
    for (let i = 0; i < world.pillars.length; i++) {
      const pil = world.pillars[i]!;
      if (pil.hitFlashTimer > 0) pil.hitFlashTimer = Math.max(0, pil.hitFlashTimer - dt);
      if (pil.shakeTimer > 0) pil.shakeTimer = Math.max(0, pil.shakeTimer - dt);
      if (pil.destroyed) continue;

      const dx = p.x - pil.x;
      const dy = p.y - pil.y;
      const dist = Math.hypot(dx, dy);
      const minDist = p.radius + pil.radius;
      if (dist < minDist) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        p.x = pil.x + nx * minDist;
        p.y = pil.y + ny * minDist;
      }
    }

    // Timers
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.hitFlashTimer > 0) p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
    if (p.attackPoseTimer > 0) p.attackPoseTimer = Math.max(0, p.attackPoseTimer - dt);
  }

  updateEnemies(
    world: World,
    dt: number,
    onEnemyKilled: (enemy: Enemy, dirX: number, dirY: number, fromPlayer: boolean) => void,
    onLandingAoe: (enemy: Enemy) => void,
  ): void {
    const p = world.player;
    const boundX = world.map.halfWidth - 12;
    const boundY = world.map.halfHeight - 12;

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
      if (e.wallSlamCooldown > 0) {
        e.wallSlamCooldown = Math.max(0, e.wallSlamCooldown - dt);
      }

      // Launch/bounce death animation
      if (e.state === 'dying') {
        e.deathTimer -= dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.vx *= Math.pow(0.25, dt);
        e.vy *= Math.pow(0.25, dt);
        e.spinAngle += e.spinSpeed * dt;

        e.vz -= GRAVITY_Z * dt;
        e.z += e.vz * dt;
        if (e.z <= 0) {
          e.z = 0;
          if (!e.bounced && Math.abs(e.vz) > 85) {
            e.bounced = true;
            e.vz = -e.vz * BOUNCE_RESTITUTION;
            world.spawnDecal(e.x, e.y, e.radius * 1.1, 0x05060a, 'ink', 11, 0.36);
            if (e.launchAoeDamage > 0) {
              onLandingAoe(e);
              e.launchAoeDamage = 0;
            }
          } else {
            e.vz = 0;
            e.vx *= 0.85;
            e.vy *= 0.85;
          }
        }

        const ratio = Math.max(0, e.deathTimer / e.deathMaxTime);
        e.alpha = Math.min(1, ratio * 1.9);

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
        i++;
        continue;
      }

      // Z-axis knockback & Impact Pop landing AoE for living launched enemies
      if (e.z > 0 || e.vz > 0) {
        e.vz -= GRAVITY_Z * dt;
        e.z += e.vz * dt;
        if (e.z <= 0) {
          e.z = 0;
          if (e.launchAoeDamage > 0 && Math.abs(e.vz) > 120) {
            onLandingAoe(e);
            e.launchAoeDamage = 0;
          }
          e.vz = 0;
        }
      }

      // Move toward player (except during brute slam windup)
      const toPx = p.x - e.x;
      const toPy = p.y - e.y;
      const distP = Math.hypot(toPx, toPy);
      const dirX = distP > 0.001 ? toPx / distP : 1;
      const dirY = distP > 0.001 ? toPy / distP : 0;

      if (e.aiPhase === 'chase') {
        const accel = e.z > 4 ? 3 : 8;
        const blend = 1 - Math.exp(-accel * dt);
        e.vx += (dirX * e.speed - e.vx) * blend;
        e.vy += (dirY * e.speed - e.vy) * blend;
        e.facingX = dirX;
        e.facingY = dirY;
      } else if (e.aiPhase === 'windup') {
        const blend = 1 - Math.exp(-10 * dt);
        e.vx += (0 - e.vx) * blend;
        e.vy += (0 - e.vy) * blend;
      } else if (e.aiPhase === 'action') {
        // Striker dash maintains velocity
      } else if (e.aiPhase === 'recover') {
        e.vx *= Math.pow(0.05, dt);
        e.vy *= Math.pow(0.05, dt);
      }

      e.x += e.vx * dt;
      e.y += e.vy * dt;

      const speed = Math.hypot(e.vx, e.vy);
      if (speed > 12 && e.aiPhase !== 'windup') {
        e.stridePhase += speed * 0.045 * dt;
      }

      // Soft separation against neighbors via spatial hash (keeps swarms readable!)
      const sepCount = world.spatialHash.queryRadius(e.x, e.y, e.radius * 1.1, world.queryScratch);
      let sepX = 0;
      let sepY = 0;
      let pushed = 0;
      for (let j = 0; j < sepCount && pushed < 6; j++) {
        const other = world.queryScratch[j]!;
        if (other.id === e.id || other.state !== 'alive') continue;
        const dx = e.x - other.x;
        const dy = e.y - other.y;
        const dSq = dx * dx + dy * dy;
        const minDist = e.radius + other.radius;
        if (dSq > 0.001 && dSq < minDist * minDist) {
          const d = Math.sqrt(dSq);
          const overlap = (minDist - d) / minDist;
          sepX += (dx / d) * overlap;
          sepY += (dy / d) * overlap;
          pushed++;
        }
      }
      if (pushed > 0) {
        e.x += sepX * 95 * dt;
        e.y += sepY * 95 * dt;
      }

      // Arena wall clamp
      const maxX = boundX - e.radius;
      const maxY = boundY - e.radius;
      if (e.x < -maxX) {
        e.x = -maxX;
        e.vx = Math.max(0, e.vx);
      } else if (e.x > maxX) {
        e.x = maxX;
        e.vx = Math.min(0, e.vx);
      }
      if (e.y < -maxY) {
        e.y = -maxY;
        e.vy = Math.max(0, e.vy);
      } else if (e.y > maxY) {
        e.y = maxY;
        e.vy = Math.min(0, e.vy);
      }

      // Pillar collision + wall-slam bonus damage when knocked hard into a pillar!
      for (let k = 0; k < world.pillars.length; k++) {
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
            const bonusDmg =
              e.eliteModifier === 'armored'
                ? Math.round(
                    WALL_SLAM_BONUS_DAMAGE * (1 - ELITE_MODIFIERS.armored.armorDamageReduction),
                  )
                : WALL_SLAM_BONUS_DAMAGE;
            e.hp -= bonusDmg;
            e.hitFlashTimer = 0.05;
            world.damageDealt += bonusDmg;
            world.acquireDamageNumber(e.x, e.y, e.z + 44, bonusDmg, false, true);
            world.events.push('wall_slam', e.x, e.y, e.z + 24, -nx, -ny, 1, 0xfbbf24);
            world.addShake(4.5, -nx, -ny);
            damagePillar(world, pil, 18, -nx, -ny);
            // Bounce slightly off pillar
            e.vx += nx * 160;
            e.vy += ny * 160;

            if (e.hp <= 0) {
              onEnemyKilled(e, -nx, -ny, true);
              break;
            }
          }
        }
      }

      i++;
    }
  }

  updateParticlesAndEffects(world: World, dt: number): void {
    // Particles
    let i = 0;
    while (i < world.activeParticleCount) {
      const p = world.particles[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        world.releaseParticle(i);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vz -= p.gravity * dt;
      p.z += p.vz * dt;
      if (p.z < 0 && p.kind !== 'ring') {
        p.z = 0;
        p.vz *= -0.35;
        p.vx *= 0.72;
        p.vy *= 0.72;
      }
      const dragFactor = Math.pow(p.drag, dt * 60);
      p.vx *= dragFactor;
      p.vy *= dragFactor;
      p.angle += p.spin * dt;
      p.alpha = Math.max(0, p.life / p.maxLife);
      i++;
    }

    // Damage numbers
    i = 0;
    while (i < world.activeDamageNumberCount) {
      const d = world.damageNumbers[i]!;
      d.life -= dt;
      if (d.life <= 0) {
        world.releaseDamageNumber(i);
        continue;
      }
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vz -= 420 * dt;
      d.z += d.vz * dt;
      d.vx *= Math.pow(0.92, dt * 60);
      d.vy *= Math.pow(0.92, dt * 60);
      i++;
    }

    // Decals
    i = 0;
    while (i < world.activeDecalCount) {
      const dc = world.decals[i]!;
      if (dc.kind !== 'rubble') {
        dc.life -= dt;
        if (dc.life <= 0) {
          world.releaseDecal(i);
          continue;
        }
      }
      i++;
    }

    // Camera shake & flash decay
    if (world.shakeMag > 0.05) {
      world.shakeMag *= Math.exp(-16 * dt);
    } else {
      world.shakeMag = 0;
    }

    if (world.screenFlashAlpha > 0.005) {
      world.screenFlashAlpha *= Math.exp(-10 * dt);
    } else {
      world.screenFlashAlpha = 0;
    }
  }
}
