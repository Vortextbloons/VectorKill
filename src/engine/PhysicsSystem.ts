import { ELITE_MODIFIERS, getEnemyArchetype } from '../data/enemies';
import { getZoneAt } from '../data/maps';
import type { BrazierState, Enemy, PillarState } from '../data/types';
import type { MoveVector } from './InputManager';
import type { World } from './World';

export const GRAVITY_Z = 720;
const BOUNCE_RESTITUTION = 0.45;
const WALL_SLAM_SPEED_THRESHOLD = 210;
const WALL_SLAM_BONUS_DAMAGE = 22;

export function damageBrazier(
  world: World,
  brazier: BrazierState,
  amount: number,
  dirX: number,
  dirY: number,
): void {
  if (brazier.destroyed || brazier.ignited) return;
  brazier.hp -= amount;
  brazier.hitFlashTimer = 0.06;
  world.spawnParticleBurst(
    brazier.x,
    brazier.y,
    30,
    5,
    0xf97316,
    70,
    180,
    2,
    4.5,
    0.16,
    0.34,
    260,
    'spark',
    true,
  );
  if (brazier.hp <= 0) {
    brazier.hp = 0;
    brazier.ignited = true;
    brazier.igniteTimer = 0.22;
    world.spawnTelegraph(
      brazier.x,
      brazier.y,
      brazier.blastRadius,
      brazier.igniteTimer,
      0xf97316,
      'brazier_blast',
    );
    world.events.push('pillar_hit', brazier.x, brazier.y, 32, dirX, dirY, amount, 0xf97316);
  }
}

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
  updatePlayer(
    world: World,
    move: MoveVector,
    dt: number,
    onDashHit?: (x: number, y: number, dirX: number, dirY: number, isFinish: boolean) => void,
  ): void {
    const p = world.player;
    const c = world.character;
    const passive = c.passive;

    // Update generic passive meter & temporary buffs
    const prevMomentum = p.momentum;
    const prevOverdrive = p.passiveOverdriveTimer;
    const prevWrath = p.wrathBuffTimer;
    const prevSlip = p.slipstreamTimer;

    if (p.wrathBuffTimer > 0) p.wrathBuffTimer = Math.max(0, p.wrathBuffTimer - dt);
    if (p.slipstreamTimer > 0) p.slipstreamTimer = Math.max(0, p.slipstreamTimer - dt);
    if (p.phoenixCooldown > 0) p.phoenixCooldown = Math.max(0, p.phoenixCooldown - dt);
    if (p.passiveOverdriveTimer > 0) {
      p.passiveOverdriveTimer = Math.max(0, p.passiveOverdriveTimer - dt);
    }

    if (passive.id === 'momentum') {
      if (move.magnitude > 0.1 || p.dashTimer > 0) {
        p.momentum = Math.min(1, p.momentum + dt / passive.buildTime);
        if (p.momentum >= 0.99 && world.hasSkill('k_blade_3')) {
          p.passiveOverdriveTimer = Math.max(p.passiveOverdriveTimer, 3.0);
        }
      } else {
        p.momentum = Math.max(0, p.momentum - dt / passive.decayTime);
      }
    } else if (passive.id === 'keen_sight') {
      // Focus decays gently between crits/longshots
      p.momentum = Math.max(0, p.momentum - dt / passive.decayTime);
    }

    // Tick Static Anklet movement charge
    if (world.getItemStacks('static_anklet') > 0 && move.magnitude > 0.1) {
      p.staticCharge = Math.min(1, p.staticCharge + dt * (0.45 + world.getItemStacks('static_anklet') * 0.15));
    }

    // Tick active ability cooldowns (faster during passive overdrive / Flow State!)
    const isOverdrive = p.momentum >= 0.99 || p.passiveOverdriveTimer > 0;
    const cdRate = isOverdrive && passive.id === 'momentum' ? 1.35 : 1;
    for (let s = 0; s < 2; s++) {
      const rt = p.abilities[s]!;
      if (rt.flashTimer > 0) rt.flashTimer = Math.max(0, rt.flashTimer - dt);
      if (rt.charges < rt.maxCharges) {
        rt.cooldownLeft -= dt * cdRate;
        if (rt.cooldownLeft <= 0) {
          rt.charges++;
          rt.cooldownLeft = rt.charges < rt.maxCharges ? rt.cooldownMax : 0;
        }
      } else {
        rt.cooldownLeft = 0;
      }
    }

    const buffChanged =
      (prevWrath > 0) !== (p.wrathBuffTimer > 0) ||
      (prevSlip > 0) !== (p.slipstreamTimer > 0) ||
      (prevOverdrive > 0) !== (p.passiveOverdriveTimer > 0);
    if (Math.abs(p.momentum - prevMomentum) > 0.0001 || buffChanged) {
      world.recomputeStats();
    }

    // Active dash overrides standard movement for a crisp, invincible burst
    if (p.dashTimer > 0) {
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      p.vx = p.dashDirX * p.dashSpeed;
      p.vy = p.dashDirY * p.dashSpeed;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.speedRatio = 1;
      p.dashTrailTimer -= dt;
      if (p.dashTrailTimer <= 0) {
        p.dashTrailTimer = 0.032;
        if (p.dashKind === 'gale_step') {
          onDashHit?.(p.x, p.y, p.dashDirX, p.dashDirY, false);
          world.spawnSlashLine(
            p.x,
            p.y,
            24,
            Math.atan2(p.dashDirY, p.dashDirX),
            36,
            0x7dd3fc,
            0.14,
          );
        } else {
          world.spawnParticleBurst(p.x, p.y, 14, 2, 0x34d399, 40, 120, 2, 4, 0.14, 0.28, 60, 'spark', true);
        }
      }
      if (p.dashTimer === 0) {
        onDashHit?.(p.x, p.y, p.dashDirX, p.dashDirY, true);
        p.dashKind = '';
      }
    } else {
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
        const prevStep = Math.floor(p.stridePhase / Math.PI);
        p.stridePhase += (speed * 0.042) * dt;
        const nextStep = Math.floor(p.stridePhase / Math.PI);
        if (nextStep !== prevStep) {
          world.spawnParticleBurst(
            p.x - p.facingX * 6,
            p.y - p.facingY * 6,
            3,
            p.momentum > 0.65 || p.slipstreamTimer > 0 ? 3 : 2,
            p.slipstreamTimer > 0 ? 0x38bdf8 : 0x334155,
            25,
            75,
            4.5,
            9,
            0.18,
            0.34,
            15,
            'dust',
            false,
          );
        }
      }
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

    // Brazier collision push-out
    for (let i = 0; i < world.braziers.length; i++) {
      const b = world.braziers[i]!;
      if (b.hitFlashTimer > 0) b.hitFlashTimer = Math.max(0, b.hitFlashTimer - dt);
      if (b.destroyed) continue;
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      const dist = Math.hypot(dx, dy);
      const minDist = p.radius + b.radius;
      if (dist < minDist) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        p.x = b.x + nx * minDist;
        p.y = b.y + ny * minDist;
      }
    }

    // Windstream slipstream pads (traversal speed surge across the big compound!)
    for (let i = 0; i < world.windstreams.length; i++) {
      const ws = world.windstreams[i]!;
      if (ws.cooldownLeft > 0) {
        ws.cooldownLeft = Math.max(0, ws.cooldownLeft - dt);
        continue;
      }
      const dx = p.x - ws.x;
      const dy = p.y - ws.y;
      if (dx * dx + dy * dy <= (ws.radius + p.radius * 0.4) * (ws.radius + p.radius * 0.4)) {
        ws.cooldownLeft = ws.cooldown;
        p.slipstreamTimer = Math.max(p.slipstreamTimer, ws.boostDuration);
        p.momentum = 1;
        world.recomputeStats();
        world.spawnRingParticle(ws.x, ws.y, 10, 18, ws.radius * 2.1, ws.color, 0.36, true);
        world.spawnParticleBurst(ws.x, ws.y, 18, 12, ws.color, 90, 260, 2, 4.5, 0.18, 0.42, 80, 'spark', true);
        world.events.push('windstream_boost', ws.x, ws.y, 14, p.facingX, p.facingY, 1, ws.color);
      }
    }

    // Ambient trail sparks while boosted by a Windstream
    if (p.slipstreamTimer > 0 && p.speedRatio > 0.25 && Math.random() < dt * 20) {
      world.spawnParticleBurst(p.x, p.y, 14, 1, 0x7dd3fc, 20, 60, 1.8, 3.2, 0.14, 0.26, 20, 'spark', true);
    }

    // District entry detection
    const zone = getZoneAt(world.map, p.x, p.y);
    if (zone.id !== p.currentZoneId) {
      p.currentZoneId = zone.id;
      world.events.push('zone_enter', p.x, p.y, 20, 0, 0, 1, zone.accentColor);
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

      // Status effect ticks (Mark of Ruin, Snare slow, Crimson Needle bleed)
      if (e.markedTimer > 0) e.markedTimer = Math.max(0, e.markedTimer - dt);
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
      if (e.bleedTimer > 0 && e.state === 'alive') {
        e.bleedTimer = Math.max(0, e.bleedTimer - dt);
        e.bleedTickTimer -= dt;
        if (e.bleedTickTimer <= 0) {
          e.bleedTickTimer = 0.5;
          const bDmg = Math.max(2, Math.round(e.bleedDps * 0.5));
          e.hp -= bDmg;
          world.damageDealt += bDmg;
          world.spawnParticleBurst(e.x, e.y, e.z + 20, 2, 0xef4444, 25, 70, 1.5, 3, 0.14, 0.28, 220, 'spark', false);
          world.acquireDamageNumber(e.x, e.y, e.z + 34, bDmg, false, false, false);
          if (e.hp <= 0) {
            onEnemyKilled(e, -e.facingX, -e.facingY, true);
            i++;
            continue;
          }
        }
        if (e.bleedTimer === 0) {
          e.bleedStacks = 0;
          e.bleedDps = 0;
        }
      }

      // Move toward player (Acolytes maintain range; slowed enemies move 45% slower)
      const toPx = p.x - e.x;
      const toPy = p.y - e.y;
      const distP = Math.hypot(toPx, toPy);
      const dirX = distP > 0.001 ? toPx / distP : 1;
      const dirY = distP > 0.001 ? toPy / distP : 0;
      const effSpeed = e.speed * (e.slowTimer > 0 ? 0.52 : 1);

      if (e.aiPhase === 'chase') {
        const accel = e.z > 4 ? 3 : 8;
        const blend = 1 - Math.exp(-accel * dt);
        const arch = getEnemyArchetype(e.archetypeId);
        let desiredX = dirX * effSpeed;
        let desiredY = dirY * effSpeed;
        if (arch.preferredRange && distP < arch.preferredRange * 0.78) {
          // Acolyte backs off smoothly to keep ranged spacing
          desiredX = -dirX * effSpeed * 0.8;
          desiredY = -dirY * effSpeed * 0.8;
        } else if (arch.preferredRange && distP < arch.preferredRange * 1.12) {
          // Strafe gently around preferred ring
          desiredX = -dirY * effSpeed * 0.55;
          desiredY = dirX * effSpeed * 0.55;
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
        // Striker dash maintains velocity and trails amber sparks + dust
        if (Math.random() < dt * 28) {
          world.spawnParticleBurst(e.x, e.y, 12, 1, 0xf59e0b, 20, 70, 2, 4, 0.14, 0.24, 60, 'spark', true);
        }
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

      // Explosive brazier collision + ignition on hard wall slam
      if (e.state === 'alive') {
        for (let bIdx = 0; bIdx < world.braziers.length; bIdx++) {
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
              damageBrazier(world, b, 30, -nx, -ny);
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
