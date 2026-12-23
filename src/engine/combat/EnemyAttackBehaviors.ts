import { createEnemySlot } from '../world/EntityFactories';
import { RALLY_HASTE_MULT, applyBurnStack, outgoingDamage } from './StatusEffectSystem';
import { PRISM_REFRACT_SHOT_SPEED } from '../../data/weapons/prismLock';
import {
  ELITE_MODIFIERS,
  SUMMON_SPAWN_PAD,
  getEnemyArchetype,
  getEnemyAttack,
  orbitAngle,
  summonSpawnOffset,
} from '../../data/enemies';
import type { DamageRequest, EliteModifierConfig, Enemy, EnemyAttackBehavior, EnemyArchetype } from '../../data/types';
import { spawnEnemyInWorld } from '../WaveDirector';
import { GRAVITY_Z } from '../PhysicsSystem';
import type { World } from '../world/World';
import { createDamageRequest } from './DamagePolicies';
import type { DamageSystem } from './DamageSystem';

/** Enemy attack state machine, special attacks, volleys, elite affix timers and impacts. */
export class EnemyAttackBehaviors {
  readonly summonOffset = { dx: 0, dy: 0 };

  readonly crossfire: DamageRequest = createDamageRequest('hostile', {
    source: 'crossfire',
    target: createEnemySlot(-1),
    baseDamage: 0,
    dirX: 0,
    dirY: 0,
    knockbackXY: 230,
    knockbackZ: 115,
  });

  constructor(private readonly damage: DamageSystem) {}

  updateAttack(world: World, e: Enemy, arch: EnemyArchetype, dx: number, dy: number, dist: number, dt: number): void {
    const color = arch.appearance.accentColor;
    const atk = getEnemyAttack(arch, e.bossPhase, e.attackIndex);
    if (atk.kind === 'none') return;

    // Rally and Frenzy compress windup/recover timers (attack tempo). Slam and
    // hazard attacks are the exception during windup: they spawn a world telegraph
    // whose duration is the nominal windup, so hasting aiTimer would fire the
    // attack before the warning animation finishes. Their cooldown/recover still
    // benefit from haste, keeping the tempo gain without stealing reaction time.
    const telegraphedWindup = e.aiPhase === 'windup' && (atk.kind === 'slam' || atk.kind === 'hazard');
    let haste = !telegraphedWindup && e.rallyTimer > 0 ? RALLY_HASTE_MULT : 1;
    if (!telegraphedWindup && e.enraged) {
      if (e.eliteModifier !== 'none') {
        const f = ELITE_MODIFIERS[e.eliteModifier].frenzy;
        if (f) haste *= f.haste;
      }
      if (e.eliteModifier2 !== 'none') {
        const f = ELITE_MODIFIERS[e.eliteModifier2].frenzy;
        if (f) haste *= f.haste;
      }
    }
    e.aiTimer -= dt * haste;
    if (e.aiPhase === 'chase') {
      const nextPhase = arch.boss?.phases[e.bossPhase + 1];
      if (nextPhase && e.hp <= e.maxHp * nextPhase.healthThreshold) {
        e.bossPhase++;
        e.attackIndex = 0;
        e.aiTimer = 0.85;
        e.squash = 0.67;
        world.addShake(8);
        world.addScreenFlash(color, 0.18);
        world.spawnRingParticle(e.x, e.y, 10, 22, e.radius * 4.3, color, 0.52, true);
        world.spawnParticleBurst(e.x, e.y, 30, 22, color, 110, 295, 3, 6, 0.25, 0.5, 275, 'spark', true);
        world.events.push('enemy_signal', e.x, e.y, 20, 0, 0, 2, color);
        return;
      }
      const trigger =
        atk.triggerRange ?? (atk.kind === 'slam' ? (atk.radius ?? 128) * 1.1 : atk.kind === 'dash' ? 290 : 540);
      const minTrigger = atk.minTriggerRange ?? (atk.kind === 'dash' && !arch.boss ? 60 : 0);
      if (e.aiTimer > 0 || dist >= trigger || dist < minTrigger) return;

      e.aiPhase = 'windup';
      e.aiTimer = atk.windup ?? 0.7;
      e.aimX = dist > 0 ? dx / dist : 1;
      e.aimY = dy / (dist || 1);
      e.facingX = e.aimX;
      e.facingY = e.aimY;

      if (atk.kind === 'leap' || atk.kind === 'vortex' || atk.kind === 'null_field') {
        e.aimX = e.x + dx;
        e.aimY = e.y + dy;
        world.events.push(
          atk.kind === 'vortex' ? 'gravity_cast' : 'enemy_signal',
          e.x,
          e.y,
          16,
          0,
          0,
          atk.kind === 'null_field' ? 0.55 : 0.65,
          color,
        );
      } else if (atk.kind === 'summon') {
        e.aimX = e.x;
        e.aimY = e.y;
        world.events.push('summon_cast', e.x, e.y, 24, 0, 0, 1, color);
      } else if (atk.kind === 'burst' || atk.kind === 'orbit') {
        e.shotsLeft = atk.projectileCount ?? 1;
      } else if (atk.kind === 'slam') {
        e.aimX = e.x;
        e.aimY = e.y;
        world.spawnTelegraph(e.x, e.y, atk.radius ?? 128, e.aiTimer, color, 'brute_slam', 0, e.id);
      } else if (atk.kind === 'hazard') {
        this.castHazards(world, e, atk, color);
      } else if (atk.kind === 'charge') {
        e.aimX = e.x;
        e.aimY = e.y;
        world.spawnRingParticle(e.x, e.y, 4, 10, e.radius * 1.9, color, 0.32, true);
        world.events.push('enemy_signal', e.x, e.y, 20, e.facingX, e.facingY, 0.7, color);
      }
      if (arch.boss || arch.movement.kind === 'flank' || (atk.projectileCount ?? 1) > 1) {
        world.events.push('enemy_signal', e.x, e.y, 20, e.facingX, e.facingY, arch.boss ? 0.85 : 0.45, color);
      }
    } else if (e.aiPhase === 'windup') {
      if (atk.kind === 'vortex') this.pullField(world, e, atk, dt);
      const lock = atk.lockTime ?? (atk.windup ?? 0.7) * 0.42;
      if (atk.kind === 'snipe' && e.aiTimer <= lock && e.aiTimer + dt > lock) {
        world.events.push('scope_lock', e.x, e.y, 22, 0, 0, 1, color);
        world.spawnRingParticle(e.x, e.y, 25, 30, 3, color, lock, true);
      }
      if (
        ((atk.kind === 'ranged' || atk.kind === 'snipe') && e.aiTimer > lock) ||
        (atk.kind === 'burst' && e.shotsLeft === atk.projectileCount)
      ) {
        e.aimX = dist > 0 ? dx / dist : 1;
        e.aimY = dy / (dist || 1);
        e.facingX = e.aimX;
        e.facingY = e.aimY;
      }
      if (e.aiTimer > 0) return;

      if (atk.kind === 'orbit' || atk.kind === 'burst') {
        if (atk.kind === 'burst') {
          // Limit tracking so a sharp reversal breaks the stream.
          const heading = Math.atan2(e.aimY, e.aimX);
          const turn = Math.atan2(dy * e.aimX - dx * e.aimY, dx * e.aimX + dy * e.aimY);
          const angle = heading + Math.max(-0.12, Math.min(0.12, turn));
          e.aimX = e.facingX = Math.cos(angle);
          e.aimY = e.facingY = Math.sin(angle);
        }
        this.fireVolley(world, e, arch, atk);
        if (--e.shotsLeft > 0) {
          e.aiTimer += atk.shotInterval ?? 0.2;
          return;
        }
        if (atk.kind === 'burst') {
          const speed = e.speed * (atk.speedMult ?? 2) * (e.attackIndex % 2 ? 1 : -1);
          e.vx = -e.aimY * speed;
          e.vy = e.aimX * speed;
          e.aiPhase = 'action';
          e.aiTimer = atk.duration ?? 0.26;
          world.events.push('enemy_dash', e.x, e.y, 8, e.vx, e.vy, 0.5, color);
        } else {
          e.aiPhase = 'recover';
          e.aiTimer = atk.recover ?? 0.65;
        }
      } else if (atk.kind === 'leap') {
        e.aiPhase = 'action';
        e.aiTimer = atk.duration ?? 0.8;
        e.vx = (e.aimX - e.x) / e.aiTimer;
        e.vy = (e.aimY - e.y) / e.aiTimer;
        // Ballistic initial velocity to land at the end of the telegraphed flight.
        e.vz = GRAVITY_Z * e.aiTimer * 0.5 - e.z / e.aiTimer;
        world.spawnRingParticle(e.x, e.y, 2, 6, 42, color, 0.22, true);
        world.events.push('enemy_dash', e.x, e.y, 8, e.vx, e.vy, 0.8, color);
      } else if (atk.kind === 'dash') {
        e.aiPhase = 'action';
        e.aiTimer = atk.duration ?? 0.3;
        e.vx = e.facingX * e.speed * (atk.speedMult ?? 3);
        e.vy = e.facingY * e.speed * (atk.speedMult ?? 3);
        world.spawnParticleBurst(e.x, e.y, 16, 8, color, 60, 180, 2, 4, 0.12, 0.26, 100, 'spark', true);
        world.spawnRingParticle(e.x, e.y, 3, 12, 48, color, 0.2, true);
        world.events.push('enemy_dash', e.x, e.y, 14, e.facingX, e.facingY, arch.boss ? 1.5 : 0.6, color);
      } else if (atk.kind === 'charge') {
        e.aiPhase = 'action';
        e.aiTimer = atk.duration ?? 0.8;
        const chargeSpeed = e.speed * (atk.speedMult ?? 4);
        e.vx = e.facingX * chargeSpeed;
        e.vy = e.facingY * chargeSpeed;
        e.squash = 0.82;
        world.spawnRingParticle(e.x, e.y, 4, 18, e.radius * 2.4, color, 0.34, true);
        world.spawnParticleBurst(e.x, e.y, 8, 18, color, 90, 300, 3, 6.5, 0.2, 0.44, 120, 'dust', false);
        world.spawnParticleBurst(e.x, e.y, 18, 10, color, 80, 260, 2, 4.5, 0.14, 0.3, 80, 'spark', true);
        world.addShake(4.5, e.facingX, e.facingY);
        world.events.push('juggernaut_charge', e.x, e.y, 16, e.facingX, e.facingY, 1, color);
      } else if (atk.kind === 'ranged') {
        this.fireVolley(world, e, arch, atk);
        this.finishAttack(e, atk);
      } else {
        e.aiPhase = 'recover';
        e.aiTimer = atk.recover ?? 0.48;
        e.squash = 0.78;
        if (atk.kind === 'snipe') this.snipe(world, e, arch);
        if (atk.kind === 'rally') this.rally(world, e, atk, color);
        if (atk.kind === 'summon') this.summon(world, e, atk, color);
        if (atk.kind === 'null_field') this.castNullField(world, e, atk, color);
        if (atk.kind === 'vortex') this.impact(world, e.aimX, e.aimY, atk.radius ?? 92, outgoingDamage(e), color, true);
        if (atk.kind === 'slam') {
          const slamDamage = outgoingDamage(e);
          this.impact(world, e.aimX, e.aimY, atk.radius ?? 128, slamDamage, color, false);
          if (atk.aftershockRadius && atk.aftershockDelay) {
            world.spawnTelegraph(
              e.aimX,
              e.aimY,
              atk.aftershockRadius,
              atk.aftershockDelay,
              color,
              'enemy_hazard',
              Math.round(slamDamage * (atk.aftershockDamageMult ?? 0.7)),
              e.id,
            );
            world.spawnRingParticle(e.aimX, e.aimY, 8, 10, atk.aftershockRadius * 0.52, color, 0.22, true);
          }
        }
      }
    } else if (e.aiPhase === 'action' && atk.kind === 'leap') {
      // Track the player briefly after takeoff, then commit to the landing point.
      const leapDuration = atk.duration ?? 0.8;
      const homing = atk.homing ?? 0;
      if (homing > 0 && e.aiTimer > leapDuration * (1 - homing)) {
        const pl = world.player;
        const remaining = Math.max(0.12, e.aiTimer);
        const trackX = (pl.x - e.x) / remaining;
        const trackY = (pl.y - e.y) / remaining;
        const blend = 1 - Math.exp(-6 * dt);
        e.vx += (trackX - e.vx) * blend;
        e.vy += (trackY - e.vy) * blend;
      }
      if (e.z > 0 || e.vz > 0) return;
      e.aiPhase = 'recover';
      e.aiTimer = atk.recover ?? 0.88;
      e.vx = e.vy = 0;
      e.squash = 0.85;
      this.impact(world, e.x, e.y, atk.radius ?? 86, outgoingDamage(e), color, false);
    } else if (e.aiPhase === 'action' && atk.kind === 'charge') {
      if (world.rng.combat.next() < dt * 34) {
        world.spawnParticleBurst(e.x, e.y, 4, 2, color, 40, 140, 4, 8, 0.18, 0.34, 40, 'dust', false);
      }
      const boundX = world.map.halfWidth - e.radius - 12;
      const boundY = world.map.halfHeight - e.radius - 12;
      let crashed = false;
      let crashX = 0;
      let crashY = 0;
      if (e.x <= -boundX + 2) {
        crashed = true;
        crashX = 1;
      } else if (e.x >= boundX - 2) {
        crashed = true;
        crashX = -1;
      }
      if (e.y <= -boundY + 2) {
        crashed = true;
        crashY = 1;
      } else if (e.y >= boundY - 2) {
        crashed = true;
        crashY = -1;
      }
      if (!crashed) {
        for (let k = 0; k < world.pillars.length; k++) {
          const pil = world.pillars[k]!;
          if (pil.destroyed) continue;
          const pdx = e.x - pil.x;
          const pdy = e.y - pil.y;
          const pd = Math.hypot(pdx, pdy);
          if (pd <= e.radius + pil.radius + 3) {
            crashed = true;
            crashX = pd > 0.001 ? pdx / pd : 1;
            crashY = pd > 0.001 ? pdy / pd : 0;
            break;
          }
        }
      }
      if (crashed) {
        this.chargeCrash(world, e, atk, color, crashX, crashY);
      } else if (e.aiTimer <= 0) {
        if (atk.recover) {
          e.aiPhase = 'recover';
          e.aiTimer = atk.recover;
          e.vx *= 0.18;
          e.vy *= 0.18;
        } else {
          this.finishAttack(e, atk);
        }
      }
    } else if (e.aiTimer <= 0) {
      if (e.aiPhase === 'action' && atk.recover) {
        e.aiPhase = 'recover';
        e.aiTimer = atk.recover;
        e.vx *= 0.18;
        e.vy *= 0.18;
      } else {
        this.finishAttack(e, atk);
      }
    }
  }

  snipe(world: World, e: Enemy, arch: EnemyArchetype): void {
    const atk = arch.attack;
    const range = atk.shotRange!;
    const color = arch.appearance.accentColor;
    const damage = Math.round((atk.projectileDamage! * outgoingDamage(e)) / arch.damage);
    const hit = this.crossfire;
    hit.dirX = e.aimX;
    hit.dirY = e.aimY;
    hit.baseDamage = damage;
    // Project each center onto the locked ray, then check perpendicular distance.
    for (let i = -1; i < world.activeEnemyCount; i++) {
      const target = i < 0 ? world.player : world.enemies[i]!;
      const x = target.x - e.x;
      const y = target.y - e.y;
      const along = x * e.aimX + y * e.aimY;
      if (along <= 0 || along > range) continue;
      const miss = Math.abs(x * e.aimY - y * e.aimX) - target.radius - atk.radius!;
      if (miss > 0) {
        if (i < 0) world.travel.graze(world, miss);
        continue;
      }
      if (i < 0) {
        if (world.travel.phase <= 0 && !(world.player.dashArcHeight > 0 && world.player.z > 22))
          this.damage.hurtPlayer(world, damage, e.aimX, e.aimY);
      } else {
        const other = world.enemies[i]!;
        if (other.state !== 'alive' || other.spawnDelay > 0) continue;
        hit.target = other;
        this.damage.applyDamage(world, hit);
      }
    }
    world.spawnParticleBurst(e.x, e.y, 24, 12, color, 90, 210, 2, 4, 0.12, 0.25, 110, 'spark', true);
    world.events.push('rifle_fire', e.x, e.y, 24, e.aimX, e.aimY, 1, color);
    world.addShake(3, e.aimX, e.aimY);
  }

  rally(world: World, e: Enemy, atk: EnemyAttackBehavior, color: number): void {
    const charge = e.attackIndex % 4 === 3;
    const radius = atk.radius!;
    const dur = atk.duration!;
    for (let i = 0; i < world.activeEnemyCount; i++) {
      const ally = world.enemies[i]!;
      if (
        ally === e ||
        ally.state !== 'alive' ||
        ally.spawnDelay > 0 ||
        ally.stunTimer > 0 ||
        ally.floatTime !== 0 ||
        getEnemyArchetype(ally.archetypeId).boss ||
        Math.hypot(ally.x - e.x, ally.y - e.y) > radius
      )
        continue;
      ally.rallyTimer = Math.max(ally.rallyTimer, dur);
      const allyArch = getEnemyArchetype(ally.archetypeId);
      if (charge && allyArch.movement.kind === 'chase') {
        const dx = world.player.x - ally.x;
        const dy = world.player.y - ally.y;
        const speed = 530 / (Math.hypot(dx, dy) || 1);
        ally.vx = dx * speed;
        ally.vy = dy * speed;
        world.spawnRingParticle(ally.x, ally.y, 4, 10, 34, 0xff4628, 0.26, true);
      }
      world.spawnRingParticle(ally.x, ally.y, 6, 5, 26, color, 0.25, true);
      world.spawnParticleBurst(ally.x, ally.y, 22, 4, color, 30, 90, 1.8, 3.4, 0.14, 0.28, -60, 'ember', true);
    }
    world.spawnRingParticle(e.x, e.y, 5, 10, radius, color, 0.36, true);
    world.spawnRingParticle(e.x, e.y, 14, 8, radius * 0.62, charge ? 0xff4628 : 0xffdc92, 0.28, true);
    world.spawnParticleBurst(e.x, e.y, 24, 10, color, 60, 190, 2, 4.5, 0.16, 0.34, 30, 'ember', true);
    world.events.push('war_beat', e.x, e.y, 24, 0, 0, charge ? 2 : 1, color);
    if (charge) {
      world.addShake(4.5);
      world.addScreenFlash(0xff4628, 0.08);
    }
  }

  summon(world: World, e: Enemy, atk: EnemyAttackBehavior, color: number): void {
    const count = atk.summonCount ?? 2;
    const maxActive = atk.summonMaxActive ?? 5;
    let living = 0;
    for (let i = 0; i < world.activeEnemyCount; i++) {
      const other = world.enemies[i]!;
      if (other.active && other.state === 'alive' && other.summonedBy === e.id) living++;
    }
    const toSpawn = Math.min(count, Math.max(0, maxActive - living));
    if (toSpawn <= 0) {
      world.spawnRingParticle(e.x, e.y, 8, 14, atk.radius ?? 160, color, 0.3, true);
      return;
    }
    const baseArch = getEnemyArchetype(atk.summonArchetype ?? 'swarmer');
    const altArch = getEnemyArchetype(atk.summonAltArchetype ?? 'swarmer');
    const spawnRing = atk.radius ?? 160;
    const maxX = world.map.halfWidth - SUMMON_SPAWN_PAD;
    const maxY = world.map.halfHeight - SUMMON_SPAWN_PAD;
    // Portal positions come from the shared summonSpawnOffset helper so the
    // windup portal indicators preview these exact arrival points.
    const offset = this.summonOffset;
    for (let i = 0; i < toSpawn; i++) {
      summonSpawnOffset(atk, e.id, e.attackIndex, i, count, offset);
      const sx = Math.max(-maxX, Math.min(maxX, e.x + offset.dx));
      const sy = Math.max(-maxY, Math.min(maxY, e.y + offset.dy));
      const arch = e.attackIndex % 2 === 1 && i === 0 ? altArch : baseArch;
      const spawned = spawnEnemyInWorld(world, arch, sx, sy, 'none', 0.45);
      if (!spawned) break;
      spawned.summonedBy = e.id;
      world.spawnRingParticle(sx, sy, 8, 10, 54, color, 0.42, true);
      world.spawnParticleBurst(sx, sy, 22, 12, color, 70, 210, 2, 4.2, 0.18, 0.38, -30, 'spark', true);
      world.events.push('summon_spawn', sx, sy, 20, 0, 0, 1, color);
    }
    world.spawnRingParticle(e.x, e.y, 8, 16, spawnRing * 1.35, color, 0.38, true);
    world.spawnRingParticle(e.x, e.y, 16, 8, spawnRing * 0.7, 0xf5d0fe, 0.26, true);
    world.spawnParticleBurst(e.x, e.y, 24, 14, color, 70, 230, 2, 4.4, 0.18, 0.4, 20, 'spark', true);
    world.addShake(3.2);
  }

  castNullField(world: World, e: Enemy, atk: EnemyAttackBehavior, color: number): void {
    const radius = atk.radius ?? 180;
    const duration = atk.fieldDuration ?? 5;
    const pad = 60;
    const maxX = world.map.halfWidth - pad;
    const maxY = world.map.halfHeight - pad;
    const cx = Math.max(-maxX, Math.min(maxX, e.aimX));
    const cy = Math.max(-maxY, Math.min(maxY, e.aimY));
    world.spawnTelegraph(cx, cy, radius, duration, color, 'null_field', 0, e.id);
    world.spawnRingParticle(cx, cy, 10, 20, radius, color, 0.46, true);
    world.spawnRingParticle(cx, cy, 18, 8, radius * 0.55, 0xc4b5fd, 0.32, true);
    world.spawnParticleBurst(cx, cy, 22, 18, color, 80, 260, 2, 4.6, 0.2, 0.44, -20, 'spark', true);
    world.spawnParticleBurst(cx, cy, 6, 10, 0x1e1b4b, 50, 150, 6, 12, 0.3, 0.55, 20, 'dust', false);
    world.addShake(5, 0, -1);
    world.events.push('null_cast', cx, cy, 24, 0, 0, 1, color);
  }

  chargeCrash(world: World, e: Enemy, atk: EnemyAttackBehavior, color: number, dirX: number, dirY: number): void {
    const radius = atk.radius ?? 155;
    e.aiPhase = 'recover';
    e.aiTimer = (atk.recover ?? 0.78) + 0.4;
    e.vx = 0;
    e.vy = 0;
    e.squash = 0.72;
    world.addShake(12, dirX, dirY);
    world.addHitStop(0.045);
    world.addScreenFlash(color, 0.1);
    world.spawnRingParticle(e.x, e.y, 8, 22, radius, color, 0.4, true);
    world.spawnRingParticle(e.x, e.y, 18, 10, radius * 0.6, 0xffe4c4, 0.28, true);
    world.spawnDecal(e.x, e.y, radius * 0.58, 0x120c0a, 'scorch', 14, 0.55);
    world.spawnParticleBurst(e.x, e.y, 16, 26, color, 120, 380, 3, 7, 0.22, 0.52, 220, 'spark', true);
    world.spawnParticleBurst(e.x, e.y, 8, 16, 0x8a7f78, 70, 240, 6, 13, 0.28, 0.54, 40, 'dust', false);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + 0.4;
      world.spawnSlashLine(
        e.x + Math.cos(a) * 12,
        e.y + Math.sin(a) * 12,
        18,
        a,
        radius * (0.55 + (k % 2) * 0.16),
        k % 2 === 0 ? 0xffe4c4 : color,
        0.22,
      );
    }
    world.events.push('juggernaut_crash', e.x, e.y, 20, dirX, dirY, 1, color);
    const p = world.player;
    const pdx = p.x - e.x;
    const pdy = p.y - e.y;
    const pDist = Math.hypot(pdx, pdy);
    world.travel.graze(world, pDist - radius - p.radius * 0.5);
    if (pDist <= radius + p.radius * 0.5) {
      this.damage.hurtPlayer(world, outgoingDamage(e), pdx, pdy, 320);
    }
  }

  pullField(world: World, e: Enemy, atk: EnemyAttackBehavior, dt: number): void {
    const radius = atk.fieldRadius!;
    // Velocity impulses preserve player steering and let normal physics resolve walls.
    for (let i = -1; i < world.activeEnemyCount + world.activeGemCount; i++) {
      let strength = atk.pull! * dt;
      if (i < 0) {
        if (world.player.dashTimer > 0 || world.travel.phase > 0) continue;
        strength *= 1 - Math.min(0.9, world.computedWeaponStats.displacementResist);
      } else if (i < world.activeEnemyCount) {
        const other = world.enemies[i]!;
        if (other === e || other.state !== 'alive' || other.spawnDelay > 0 || other.aiPhase !== 'chase') continue;
        strength *= 1 - other.displacementResist;
      } else if (world.xpGems[i - world.activeEnemyCount]!.magnetized) continue;
      const obj =
        i < 0
          ? world.player
          : i < world.activeEnemyCount
            ? world.enemies[i]!
            : world.xpGems[i - world.activeEnemyCount]!;
      const dx = e.aimX - obj.x;
      const dy = e.aimY - obj.y;
      const dist = Math.hypot(dx, dy);
      if (dist >= radius) continue;
      const pull = (strength * (1 - dist / radius)) / Math.max(24, dist);
      obj.vx += dx * pull;
      obj.vy += dy * pull;
    }
  }

  finishAttack(e: Enemy, atk: EnemyAttackBehavior): void {
    e.aiPhase = 'chase';
    e.aiTimer = atk.cooldown ?? 1;
    e.attackIndex++;
  }

  fireVolley(world: World, e: Enemy, arch: EnemyArchetype, atk: EnemyAttackBehavior): void {
    const count = e.shotsLeft > 0 ? 1 : (atk.projectileCount ?? 1);
    const spread = atk.spread ?? 0;
    const angle = Math.atan2(e.aimY, e.aimX);
    const speed = (atk.projectileSpeed ?? 330) * ((e.refractTimer ?? 0) > 0 ? PRISM_REFRACT_SHOT_SPEED : 1);
    const color = atk.projectileColor ?? arch.appearance.accentColor;
    const damage = Math.round(((atk.projectileDamage ?? arch.damage) * outgoingDamage(e)) / arch.damage);
    for (let i = 0; i < count; i++) {
      const ep = world.acquireEnemyProjectile();
      if (!ep) break;
      let heading = angle + (i - (count - 1) * 0.5) * spread;
      if (atk.kind === 'orbit') {
        const theta = orbitAngle(e.shotsLeft - 1, atk.projectileCount ?? 6, e.attackIndex);
        ep.x = e.x + Math.cos(theta) * (atk.orbitRadius ?? 54);
        ep.y = e.y + Math.sin(theta) * (atk.orbitRadius ?? 54);
        const taunted = world.travel.taunts(e);
        heading = Math.atan2(
          (taunted ? world.travel.strawY : world.player.y) - ep.y,
          (taunted ? world.travel.strawX : world.player.x) - ep.x,
        );
        world.spawnRingParticle(ep.x, ep.y, 22, 4, 21, color, 0.15, true);
      }
      const aimX = Math.cos(heading);
      const aimY = Math.sin(heading);
      if (atk.kind !== 'orbit') {
        ep.x = e.x + aimX * e.radius;
        ep.y = e.y + aimY * e.radius;
      }
      ep.z = arch.boss ? 37 : 22;
      ep.vx = aimX * speed;
      ep.vy = aimY * speed;
      ep.radius = 9;
      ep.damage = damage;
      ep.maxLife = 2.4;
      ep.life = ep.maxLife;
      ep.color = color;
      ep.stallTimer = 0;
    }
    e.squash = Math.max(e.squash, 0.34);
    world.spawnParticleBurst(
      e.x,
      e.y,
      arch.boss ? 37 : 22,
      count + 3,
      color,
      55,
      160,
      2,
      4,
      0.12,
      0.3,
      85,
      'spark',
      true,
    );
    world.events.push(
      atk.kind === 'orbit' ? 'orb_release' : 'enemy_shoot',
      e.x,
      e.y,
      24,
      e.aimX,
      e.aimY,
      e.shotsLeft || 1,
      color,
    );
  }

  castHazards(world: World, e: Enemy, atk: EnemyAttackBehavior, color: number): void {
    const count = atk.hazardCount ?? 1;
    const spacing = atk.hazardSpacing ?? 0;
    const boundX = world.map.halfWidth;
    const boundY = world.map.halfHeight;
    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) * 0.5) * spacing;
      const x = (world.travel.taunts(e) ? world.travel.strawX : world.player.x) + e.aimX * offset;
      const y = (world.travel.taunts(e) ? world.travel.strawY : world.player.y) + e.aimY * offset;
      if (Math.abs(x) > boundX || Math.abs(y) > boundY) continue;
      world.spawnTelegraph(
        x,
        y,
        atk.radius ?? 80,
        e.aiTimer + i * (atk.hazardStagger ?? 0),
        color,
        'enemy_hazard',
        outgoingDamage(e),
        e.id,
      );
    }
  }

  updateEliteAttack(world: World, e: Enemy, dist: number, dt: number): void {
    if (e.eliteModifier !== 'none') {
      this.tickEliteAffix(world, e, ELITE_MODIFIERS[e.eliteModifier], 0, dist, dt);
    }
    if (e.eliteModifier2 !== 'none') {
      this.tickEliteAffix(world, e, ELITE_MODIFIERS[e.eliteModifier2], 1, dist, dt);
    }
    // Frenzied: one-time enrage burst once health crosses the threshold.
    if (!e.enraged) {
      const f1 = e.eliteModifier !== 'none' ? ELITE_MODIFIERS[e.eliteModifier].frenzy : undefined;
      const f2 = e.eliteModifier2 !== 'none' ? ELITE_MODIFIERS[e.eliteModifier2].frenzy : undefined;
      const frenzy = f1 ?? f2;
      if (frenzy && e.hp <= e.maxHp * frenzy.threshold) {
        e.enraged = true;
        e.squash = 0.72;
        e.modifierTimer = Math.min(e.modifierTimer, 0.6);
        e.modifierTimer2 = Math.min(e.modifierTimer2, 0.6);
        world.addScreenFlash(0xff2b4a, 0.12);
        world.addShake(5.5);
        world.spawnRingParticle(e.x, e.y, 8, 22, e.radius * 2.6, 0xff3b5c, 0.36, true);
        world.spawnRingParticle(e.x, e.y, 18, 10, e.radius * 1.5, 0xffb4be, 0.24, true);
        world.spawnParticleBurst(e.x, e.y, 26, 18, 0xff3b5c, 90, 300, 2.4, 5.6, 0.2, 0.46, 120, 'ember', true);
        world.events.push('elite_frenzy', e.x, e.y, 26, 0, 0, 1, 0xff3b5c);
      }
    }
  }

  tickEliteAffix(world: World, e: Enemy, cfg: EliteModifierConfig, slot: number, dist: number, dt: number): void {
    // Pure stat affixes leave the timer untouched.
    if (!cfg.guard && !cfg.storm && !cfg.banner && !cfg.chill) return;
    let timer = slot === 0 ? e.modifierTimer : e.modifierTimer2;

    if (cfg.guard) {
      timer -= dt;
      if (timer <= 0) {
        timer += cfg.guard.duration + cfg.guard.opening;
        e.guardAngle = Math.atan2(world.player.y - e.y, world.player.x - e.x);
        world.spawnRingParticle(e.x, e.y, 8, 12, 44, cfg.ringColor, 0.24, true);
        world.spawnParticleBurst(e.x, e.y, 20, 8, cfg.ringColor, 50, 170, 2, 4, 0.14, 0.3, 60, 'spark', true);
        world.events.push('enemy_signal', e.x, e.y, 14, 0, 0, 0.38, cfg.ringColor);
      }
    }

    if (cfg.storm) {
      timer -= dt;
      if (timer <= 0 && dist <= 480 && e.aiPhase === 'chase') {
        timer = cfg.storm.cooldown;
        const baseDamage = getEnemyArchetype(e.archetypeId).damage;
        const damage = Math.round((cfg.storm.damage * outgoingDamage(e)) / baseDamage);
        const taunted = world.travel.taunts(e);
        world.spawnTelegraph(
          taunted ? world.travel.strawX : world.player.x,
          taunted ? world.travel.strawY : world.player.y,
          cfg.storm.radius,
          cfg.storm.windup,
          cfg.ringColor,
          'enemy_hazard',
          damage,
          e.id,
        );
        world.spawnRingParticle(e.x, e.y, 14, 8, 62, cfg.ringColor, 0.3, true);
        world.spawnParticleBurst(e.x, e.y, 24, 8, cfg.ringColor, 60, 190, 2, 4, 0.14, 0.32, -40, 'spark', true);
        world.events.push('enemy_signal', e.x, e.y, 22, 0, 0, 0.7, cfg.ringColor);
      }
    }

    if (cfg.banner) {
      timer -= dt;
      if (timer <= 0) {
        timer = cfg.banner.cooldown;
        const radius = cfg.banner.radius;
        const dur = cfg.banner.duration;
        for (let i = 0; i < world.activeEnemyCount; i++) {
          const ally = world.enemies[i]!;
          if (
            ally === e ||
            ally.state !== 'alive' ||
            ally.spawnDelay > 0 ||
            getEnemyArchetype(ally.archetypeId).boss ||
            Math.hypot(ally.x - e.x, ally.y - e.y) > radius
          )
            continue;
          ally.rallyTimer = Math.max(ally.rallyTimer, dur);
          world.spawnRingParticle(ally.x, ally.y, 5, 4, 22, cfg.ringColor, 0.24, true);
        }
        world.spawnRingParticle(e.x, e.y, 6, 14, radius, cfg.ringColor, 0.42, true);
        world.spawnRingParticle(e.x, e.y, 16, 8, radius * 0.58, 0xfed7aa, 0.3, true);
        world.spawnParticleBurst(e.x, e.y, 24, 12, cfg.ringColor, 60, 220, 2, 4.4, 0.18, 0.4, 20, 'ember', true);
        world.events.push('elite_banner', e.x, e.y, 24, 0, 0, 1, cfg.ringColor);
      }
    }

    if (cfg.chill) {
      timer -= dt;
      if (timer <= 0 && dist <= 540 && e.aiPhase === 'chase') {
        timer = cfg.chill.cooldown;
        const baseDamage = getEnemyArchetype(e.archetypeId).damage;
        const damage = Math.round((cfg.chill.damage * outgoingDamage(e)) / baseDamage);
        world.spawnTelegraph(e.x, e.y, cfg.chill.radius, cfg.chill.windup, cfg.ringColor, 'elite_chill', damage, e.id);
        world.spawnRingParticle(e.x, e.y, 12, 10, cfg.chill.radius * 0.7, cfg.ringColor, 0.32, true);
        world.spawnParticleBurst(e.x, e.y, 20, 8, 0xbae6fd, 50, 170, 2, 4, 0.16, 0.34, 30, 'shard', true);
        world.events.push('enemy_signal', e.x, e.y, 22, 0, 0, 0.55, cfg.ringColor);
      }
    }

    if (slot === 0) e.modifierTimer = timer;
    else e.modifierTimer2 = timer;
  }

  impact(world: World, x: number, y: number, radius: number, damage: number, color: number, hazard: boolean): void {
    const huge = radius >= 140;
    world.addShake(huge ? 13 : 8.5, 0, -1);
    if (huge) {
      world.addHitStop(0.032);
      world.addScreenFlash(color, 0.16);
    }
    world.spawnDecal(x, y, radius * 0.65, 0x0b0712, 'scorch', 12, 0.54);
    world.spawnRingParticle(x, y, 6, 16, radius * 1.08, color, 0.38, true);
    world.spawnRingParticle(x, y, 14, 8, radius * 0.6, 0xffffff, 0.22, true);
    const rays = huge ? 6 : 4;
    for (let k = 0; k < rays; k++) {
      const a = (k / rays) * Math.PI * 2 + 0.3;
      world.spawnSlashLine(
        x + Math.cos(a) * 12,
        y + Math.sin(a) * 12,
        16,
        a,
        radius * 0.58,
        k % 2 === 0 ? 0xffffff : color,
        0.22,
      );
    }
    world.spawnParticleBurst(
      x,
      y,
      hazard ? 38 : 10,
      huge ? 24 : 18,
      color,
      110,
      310,
      2.6,
      6,
      0.2,
      0.46,
      320,
      'spark',
      true,
    );
    world.spawnParticleBurst(x, y, 16, huge ? 12 : 8, color, 90, 250, 2.8, 6, 0.22, 0.48, 380, 'shard', true);
    world.spawnParticleBurst(x, y, 6, huge ? 14 : 10, 0x262133, 65, 210, 7, 17, 0.3, 0.6, 40, 'dust', false);
    world.events.push(hazard ? 'enemy_hazard' : 'brute_slam', x, y, 4, 0, 0, 1, color);
    const p = world.player;
    const dx = p.x - x;
    const dy = p.y - y;
    world.travel.graze(world, Math.hypot(dx, dy) - radius - p.radius * 0.5);
    if (Math.hypot(dx, dy) <= radius + p.radius * 0.5)
      this.damage.hurtPlayer(world, damage, dx, dy, hazard ? 340 : 300);
  }
}
