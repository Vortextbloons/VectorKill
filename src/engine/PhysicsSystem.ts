import { HANG_TIME_DURATION, HANG_TIME_GRAVITY_MULT, HANG_TIME_TRIGGER_Z, SHUTTER_FREEZE_DURATION, SHUTTER_FREEZE_RADIUS } from '../data/mutations';
import { RICOCHET_SLAM_BONUS } from '../data/items';
import { getEnemyArchetype } from '../data/enemies';
import { getZoneAt } from '../data/maps';
import { getAbilityBehavior } from '../data/abilities';
import { getPassiveBehavior, type PassiveContext } from '../data/passives';
import type { WeaponCollisionContext } from '../data/weaponBehavior';
import type { BrazierState, DamageSource, Enemy, PillarState } from '../data/types';
import { getEnemySlowFraction } from './combat/StatusEffectSystem';
import type { MoveVector } from './InputManager';
import type { World } from './world/World';

export const GRAVITY_Z = 720;
const BOUNCE_RESTITUTION = 0.45;
const WALL_SLAM_SPEED_THRESHOLD = 210;
const WALL_SLAM_BONUS_DAMAGE = 22;

const collisionCtxScratch: WeaponCollisionContext = {
  world: null!,
  enemy: null!,
  other: null,
  dx: 0,
  dy: 0,
  pillar: undefined,
};

function notifyWeaponCollision(
  world: World,
  enemy: Enemy,
  other: Enemy | null,
  dx: number,
  dy: number,
  pillar?: PillarState,
): void {
  const onCollision = world.weaponBehavior.onCollision;
  if (!onCollision) return;
  collisionCtxScratch.world = world;
  collisionCtxScratch.enemy = enemy;
  collisionCtxScratch.other = other;
  collisionCtxScratch.dx = dx;
  collisionCtxScratch.dy = dy;
  collisionCtxScratch.pillar = pillar;
  onCollision.call(world.weaponBehavior, collisionCtxScratch);
}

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

export interface PhysicsCallbacks {
  onMoveHooks?: (dt: number, moveMagnitude: number) => void;
  onDashStep?: (x: number, y: number, dirX: number, dirY: number, isFinish: boolean) => void;
  onChargeStep?: (dt: number, progress: number, isRelease: boolean) => void;
  onEnemyDamage?: (
    enemy: Enemy,
    baseDamage: number,
    dirX: number,
    dirY: number,
    source: DamageSource,
    isWallSlam?: boolean,
  ) => void;
  onLandingAoe?: (enemy: Enemy) => void;
  onSkyImpact?: (enemy: Enemy, damage: number) => void;
  onTickStatuses?: (enemy: Enemy, dt: number) => void;
  onWildfireDashRefresh?: (x: number, y: number, excludeId: number) => void;
  onRicochetShockwave?: (x: number, y: number, excludeId: number) => void;
}

export class PhysicsSystem {
  private readonly passiveCtx: PassiveContext = {
    player: null!,
    params: null!,
    markStatsDirty: () => {},
  };

  updatePlayer(
    world: World,
    move: MoveVector,
    dt: number,
    callbacks?: PhysicsCallbacks,
  ): void {
    const p = world.player;
    const c = world.character;
    const passive = c.passive;
    const passiveBehavior = getPassiveBehavior(passive.id);

    world.travel.update(world, dt, move.magnitude > 0.05);
    const prevMomentum = p.momentum;
    const prevOverdrive = p.passiveOverdriveTimer;
    const prevWrath = p.wrathBuffTimer;
    const prevSlip = p.slipstreamTimer;
    const prevRiposte = p.riposteBuffTimer;
    const prevSkirmisher = p.skirmisherBuffTimer;
    const prevAdrenaline = p.adrenalineTimer;
    const prevCrimson = p.crimsonPriceTimer;
    const prevMetronome = p.metronomeTimer;
    const prevHp = p.hp;
    const prevDashCharges = p.abilities[0].charges;

    if (p.wrathBuffTimer > 0) p.wrathBuffTimer = Math.max(0, p.wrathBuffTimer - dt);
    if (p.slipstreamTimer > 0) p.slipstreamTimer = Math.max(0, p.slipstreamTimer - dt);
    if (p.riposteBuffTimer > 0) p.riposteBuffTimer = Math.max(0, p.riposteBuffTimer - dt);
    if (p.skirmisherBuffTimer > 0) p.skirmisherBuffTimer = Math.max(0, p.skirmisherBuffTimer - dt);
    if (p.adrenalineTimer > 0) p.adrenalineTimer = Math.max(0, p.adrenalineTimer - dt);
    if (p.crimsonPriceTimer > 0) p.crimsonPriceTimer = Math.max(0, p.crimsonPriceTimer - dt);
    if (p.metronomeTimer > 0) p.metronomeTimer = Math.max(0, p.metronomeTimer - dt);
    if (p.tempestEchoWindowTimer > 0) p.tempestEchoWindowTimer = Math.max(0, p.tempestEchoWindowTimer - dt);
    if (p.ghostAnchorTimer > 0) p.ghostAnchorTimer = Math.max(0, p.ghostAnchorTimer - dt);
    if (p.guidingStarCd > 0) p.guidingStarCd = Math.max(0, p.guidingStarCd - dt);
    if (p.markedPreyCd > 0) p.markedPreyCd = Math.max(0, p.markedPreyCd - dt);
    if (move.magnitude < 0.08 && p.dashTimer <= 0) {
      p.standStillTimer += dt;
    } else {
      p.standStillTimer = 0;
    }
    if (p.shieldDelayTimer > 0) {
      p.shieldDelayTimer = Math.max(0, p.shieldDelayTimer - dt);
    } else if (p.shieldMax > 0 && p.shieldHp < p.shieldMax) {
      p.shieldHp = Math.min(p.shieldMax, p.shieldHp + p.shieldMax * (passiveBehavior.rechargeRate?.(p) ?? 0.45) * dt);
      if (p.shieldHp === p.shieldMax) {
        world.spawnRingParticle(p.x, p.y, 20, 54, 18, 0x5eead4, 0.32, true);
        world.events.push('shield_ready', p.x, p.y, 20, 0, 0, p.shieldMax, 0x5eead4);
      }
    }
    if (p.passiveOverdriveTimer > 0) {
      p.passiveOverdriveTimer = Math.max(0, p.passiveOverdriveTimer - dt);
    }

    const prevOverdriveActive = p.momentum >= 0.99 || p.passiveOverdriveTimer > 0;
    this.passiveCtx.player = p;
    this.passiveCtx.params = world.passiveParams;
    passiveBehavior.onUpdate?.(this.passiveCtx, move.magnitude, dt);

    // Generic item onMove hooks (e.g. Static Anklet)
    callbacks?.onMoveHooks?.(dt, move.magnitude);

    // Tick active ability cooldowns using passive recharge multiplier
    const isOverdrive = p.momentum >= 0.99 || p.passiveOverdriveTimer > 0;
    if (isOverdrive && !prevOverdriveActive) {
      world.events.push('flow_state', p.x, p.y, 26, 0, 0, 1, c.passive.accentColor);
      world.spawnRingParticle(p.x, p.y, 12, 16, 78, c.passive.accentColor, 0.34, true);
    }
    // Shutter Freeze (Keen Sight passive mutation): reaching 100% Focus emits a clarity pulse
    // freezing all enemy projectiles within 320px for 2s.
    if (world.passiveParams.shutterFreeze) {
      if (p.momentum < 0.9) {
        p.shutterPulseArmed = true;
      } else if (p.shutterPulseArmed && p.momentum >= 0.99) {
        p.shutterPulseArmed = false;
        const shutterStacks = Math.max(1, world.getMutationStacks('shutter_freeze'));
        const freezeRadius = Math.min(560, SHUTTER_FREEZE_RADIUS + (shutterStacks - 1) * 20);
        const freezeDuration = Math.min(4, SHUTTER_FREEZE_DURATION + (shutterStacks - 1) * 0.25);
        const rSq = freezeRadius * freezeRadius;
        let frozenCount = 0;
        for (let ei = 0; ei < world.activeEnemyProjectileCount; ei++) {
          const ep = world.enemyProjectiles[ei]!;
          const dx = ep.x - p.x;
          const dy = ep.y - p.y;
          if (dx * dx + dy * dy <= rSq) {
            ep.stallTimer = Math.max(ep.stallTimer, freezeDuration);
            ep.frozenByShutter = true;
            frozenCount++;
            world.spawnParticleBurst(ep.x, ep.y, ep.z + 4, 4, 0x7dd3fc, 30, 110, 1.5, 3, 0.12, 0.24, 40, 'shard', true);
          }
        }
        world.spawnRingParticle(p.x, p.y, 16, 16, freezeRadius, 0x38bdf8, 0.42, true);
        world.spawnRingParticle(p.x, p.y, 20, 10, freezeRadius * 0.65, 0xe0f2fe, 0.3, true);
        world.events.push('shutter_freeze', p.x, p.y, 24, 0, 0, Math.max(1, frozenCount), 0x38bdf8);
      }
    }
    const cdRate = passiveBehavior.getAbilityCooldownRate?.(this.passiveCtx) ?? 1;
    for (let s = 0; s < 2; s++) {
      const rt = p.abilities[s]!;
      if (rt.flashTimer > 0) rt.flashTimer = Math.max(0, rt.flashTimer - dt);
      if (rt.charges < rt.maxCharges) {
        rt.cooldownLeft -= dt * cdRate * (s === 0 && world.travel.inside(p.x, p.y) ? 2 : 1);
        if (rt.cooldownLeft <= 0) {
          rt.charges++;
          rt.cooldownLeft = rt.charges < rt.maxCharges ? rt.cooldownMax : 0;
          rt.flashTimer = 0.25;
          world.events.push('ability_ready', p.x, p.y, 28, 0, 0, s + 1, c.abilities[s]!.accentColor);
        }
      } else {
        rt.cooldownLeft = 0;
      }
    }

    const buffChanged =
      (prevWrath > 0) !== (p.wrathBuffTimer > 0) ||
      (prevSlip > 0) !== (p.slipstreamTimer > 0) ||
      (prevRiposte > 0) !== (p.riposteBuffTimer > 0) ||
      (prevSkirmisher > 0) !== (p.skirmisherBuffTimer > 0) ||
      (prevAdrenaline > 0) !== (p.adrenalineTimer > 0) ||
      (prevCrimson > 0) !== (p.crimsonPriceTimer > 0) ||
      (prevMetronome > 0) !== (p.metronomeTimer > 0) ||
      p.hp !== prevHp ||
      p.abilities[0].charges !== prevDashCharges ||
      (prevOverdrive > 0) !== (p.passiveOverdriveTimer > 0);
    if (Math.abs(p.momentum - prevMomentum) > 0.0001 || buffChanged) {
      world.recomputeStats();
    }

    // Judgment Cut delayed second execution ring!
    if (p.judgmentTimer > 0) {
      p.judgmentTimer = Math.max(0, p.judgmentTimer - dt);
      if (p.judgmentTimer === 0 && p.judgmentRadius > 0) {
        const jx = p.judgmentX;
        const jy = p.judgmentY;
        const jr = p.judgmentRadius;
        const jd = p.judgmentDamage;
        world.spawnRingParticle(jx, jy, 20, jr * 1.05, 16, 0xf43f5e, 0.34, true);
        world.spawnRingParticle(jx, jy, 24, 16, jr * 1.08, 0xfef2f2, 0.28, true);
        for (let k = 0; k < 8; k++) {
          world.spawnSlashLine(jx, jy, 24, (k / 8) * Math.PI * 2, jr * 0.72, 0xf43f5e, 0.24);
        }
        world.events.push('tempest', jx, jy, 24, 0, 0, 1.3, 0xf43f5e);
        const cnt = world.spatialHash.queryRadius(jx, jy, jr, world.queryScratch);
        for (let i = 0; i < cnt; i++) {
          const e = world.queryScratch[i]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          const isExec = e.hp / Math.max(1, e.maxHp) <= 0.25;
          callbacks?.onEnemyDamage?.(e, isExec ? e.hp + 10 : jd, e.x - jx, e.y - jy, 'ability');
        }
        p.judgmentRadius = 0;
      }
    }

    // Endless Flow Keystone: auto-erupt orbiting wind blades around Kensei in Flow State
    if (world.skillMechanics.endlessFlowBlades && isOverdrive) {
      p.endlessBladeTimer -= dt;
      if (p.endlessBladeTimer <= 0) {
        p.endlessBladeTimer = 1.25;
        world.spawnRingParticle(p.x, p.y, 18, 12, 118, 0xa78bfa, 0.3, true);
        for (let k = 0; k < 4; k++) {
          world.spawnSlashLine(p.x, p.y, 22, (k / 4) * Math.PI * 2 + p.stridePhase, 72, 0xa78bfa, 0.2);
        }
        const cnt = world.spatialHash.queryRadius(p.x, p.y, 118, world.queryScratch);
        for (let i = 0; i < cnt; i++) {
          const e = world.queryScratch[i]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          callbacks?.onEnemyDamage?.(e, Math.round(world.computedWeaponStats.damage * 1.15), e.x - p.x, e.y - p.y, 'ability');
        }
      }
    }

    // Active standing charge ability (Dawnbreaker allows slow movement while charging!)
    if (p.chargeTimer > 0) {
      p.chargeTimer = Math.max(0, p.chargeTimer - dt);
      if (world.skillMechanics.dawnMoveCharge) {
        const crawl = move.magnitude > 0.05 ? p.moveSpeed * 0.52 : 0;
        p.vx = move.x * crawl;
        p.vy = move.y * crawl;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.speedRatio = move.magnitude > 0.05 ? 0.5 : 0;
      } else {
        p.vx = 0;
        p.vy = 0;
        p.speedRatio = 0;
      }
      const progress = 1 - p.chargeTimer / Math.max(0.01, p.chargeDuration);
      if (p.chargeTimer === 0) {
        callbacks?.onChargeStep?.(dt, 1, true);
        p.chargeKind = '';
        p.chargeSlot = -1;
      } else {
        callbacks?.onChargeStep?.(dt, progress, false);
      }
    } else if (p.dashTimer > 0) {
      getAbilityBehavior(p.dashKind)?.onDashMove?.(world, move.x, move.y, dt);
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      p.vx = p.dashDirX * p.dashSpeed;
      p.vy = p.dashDirY * p.dashSpeed;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.speedRatio = 1;
      // Sky-Step Vault: parabolic high Z-axis arc over enemies, projectiles, and pillars
      if (p.dashArcHeight > 0 && p.dashDuration > 0) {
        const progress = Math.max(0, Math.min(1, 1 - p.dashTimer / p.dashDuration));
        p.z = Math.sin(progress * Math.PI) * p.dashArcHeight;
      }
      p.dashTrailTimer -= dt;
      if (p.dashTrailTimer <= 0) {
        p.dashTrailTimer = 0.032;
        callbacks?.onDashStep?.(p.x, p.y, p.dashDirX, p.dashDirY, false);
      }
      if (p.dashTimer === 0) {
        if (p.dashArcHeight > 0) {
          p.z = 0;
          p.dashArcHeight = 0;
        }
        callbacks?.onDashStep?.(p.x, p.y, p.dashDirX, p.dashDirY, true);
        p.dashKind = '';
        p.dashSlot = -1;
      }
      // Wildfire Talisman: dashing past a burning enemy refreshes all nearby burn timers
      const wfStacks = world.getItemStacks('ashen_talisman');
      if (wfStacks > 0) {
        const dashCnt = world.spatialHash.queryRadius(p.x, p.y, p.radius + 54, world.queryScratch);
        for (let di = 0; di < dashCnt; di++) {
          const e = world.queryScratch[di]!;
          if (e.state !== 'alive' || e.burnTimer <= 0 || e.burnRefreshCooldown > 0) continue;
          e.burnRefreshCooldown = 0.35;
          callbacks?.onWildfireDashRefresh?.(e.x, e.y, e.id);
        }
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

    // Airborne arc: slams/hazards launch the player; z integrates like enemies.
    if (p.z > 0 || p.vz > 0) {
      p.vz -= GRAVITY_Z * dt;
      p.z += p.vz * dt;
      if (p.z <= 0) {
        p.z = 0;
        if (p.vz < -140) {
          world.spawnParticleBurst(p.x, p.y, 4, 8, 0x94a3b8, 40, 130, 2, 4, 0.15, 0.3, 60, 'dust', false);
          world.spawnRingParticle(p.x, p.y, 2, 12, 42, 0x94a3b8, 0.22, true);
          world.addShake(2.5);
        }
        p.vz = 0;
      }
    }

    // Arena wall clamp
    const boundX = world.map.halfWidth - p.radius - 12;
    const boundY = world.map.halfHeight - p.radius - 12;
    if (p.x < -boundX) p.x = -boundX;
    if (p.x > boundX) p.x = boundX;
    if (p.y < -boundY) p.y = -boundY;
    if (p.y > boundY) p.y = boundY;

    // Pillar collision push-out (Sky-Step Vault leaps cleanly over pillars when airborne!)
    const vaultingHigh = p.dashArcHeight > 0 && p.z > 28;
    for (let i = 0; i < world.pillars.length; i++) {
      const pil = world.pillars[i]!;
      if (pil.hitFlashTimer > 0) pil.hitFlashTimer = Math.max(0, pil.hitFlashTimer - dt);
      if (pil.shakeTimer > 0) pil.shakeTimer = Math.max(0, pil.shakeTimer - dt);
      if (pil.destroyed || vaultingHigh) continue;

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
      world.travel.enterZone(world);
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
    callbacks: PhysicsCallbacks,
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
        if (
          hangStacks > 0 &&
          e.hangTimeArmed &&
          !e.hangTimeSlamming &&
          e.z >= HANG_TIME_TRIGGER_Z &&
          e.vz <= 40
        ) {
          e.hangTimeArmed = false;
          e.hangTimeTimer = Math.min(1.5, HANG_TIME_DURATION + (hangStacks - 1) * 0.1);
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
                callbacks.onEnemyDamage?.(other, craterDmg, other.x - e.x, other.y - e.y, 'landing_aoe');
              }
              if (hangStacks >= 5) {
                const echoR = craterR * 0.8;
                world.spawnRingParticle(e.x, e.y, 8, echoR, 12, 0xa5b4fc, 0.3, true);
                const echoCnt = world.spatialHash.queryRadius(e.x, e.y, echoR, world.queryScratch);
                for (let pi = 0; pi < echoCnt; pi++) {
                  const other = world.queryScratch[pi]!;
                  if (other.state !== 'alive' || other.spawnDelay > 0 || other.id === e.id) continue;
                  callbacks.onEnemyDamage?.(other, Math.max(8, Math.round(craterDmg * 0.5)), other.x - e.x, other.y - e.y, 'landing_aoe');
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
        world.spawnRingParticle(e.x,e.y,2,6,36,0xc4b5fd,0.25,true);
        world.events.pushOnce('wall_slam', e.x, e.y);
      }
      const taunted = world.travel.taunts(e);
      const toPx = (taunted ? world.travel.strawX : p.x) - e.x;
      const toPy = (taunted ? world.travel.strawY : p.y) - e.y;
      const distP = Math.hypot(toPx, toPy);
      const dirX = distP > 0.001 ? toPx / distP : 1;
      const dirY = distP > 0.001 ? toPy / distP : 0;
      e.rallyTimer = Math.max(0, e.rallyTimer - dt);
      const effSpeed = e.speed * (1 - getEnemySlowFraction(e)) * (e.rallyTimer > 0 ? 1.42 : 1);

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
        let desiredX = dirX * effSpeed;
        let desiredY = dirY * effSpeed;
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
      e.x += e.vx * moveDt;
      e.y += e.vy * moveDt;

      const speed = Math.hypot(e.vx, e.vy);
      if (speed > 12 && e.aiPhase !== 'windup') {
        e.stridePhase += speed * 0.045 * dt;
      }

      // Soft separation against neighbors via spatial hash (keeps swarms readable!)
      const ricochetStacks = world.getItemStacks('ricochet_spurs');
      const sepCount = world.spatialHash.queryRadius(e.x, e.y, e.radius * 1.1, world.queryScratch);
      let sepX = 0;
      let sepY = 0;
      let pushed = 0;
      let slamNeighbor: Enemy | null = null;
      let slamNx = 0;
      let slamNy = 0;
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
          const nx = dx / d;
          const ny = dy / d;
          sepX += nx * overlap;
          sepY += ny * overlap;
          pushed++;
          // Ricochet Spurs: knocking an enemy hard into another enemy triggers a slam & stun shockwave!
          if (
            ricochetStacks > 0 &&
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
        callbacks.onEnemyDamage?.(e, bonusDmg, -slamNx, -slamNy, 'wall_slam', true);
        callbacks.onRicochetShockwave?.(
          (e.x + slamNeighbor.x) * 0.5,
          (e.y + slamNeighbor.y) * 0.5,
          e.id,
        );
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
        ricochetStacks > 0 &&
        e.wallSlamCooldown <= 0 &&
        e.lastHitByPlayer &&
        wallSpeed > WALL_SLAM_SPEED_THRESHOLD
      ) {
        e.wallSlamCooldown = 0.45;
        world.events.push('wall_slam', e.x, e.y, e.z + 24, -wallNx, -wallNy, 1, 0xfbbf24);
        world.addShake(4.8, -wallNx, -wallNy);
        const bonusDmg = WALL_SLAM_BONUS_DAMAGE + ricochetStacks * Math.max(RICOCHET_SLAM_BONUS, world.computedWeaponStats.damage * 0.6);
        callbacks.onEnemyDamage?.(e, bonusDmg, -wallNx, -wallNy, 'wall_slam', true);
        callbacks.onRicochetShockwave?.(e.x, e.y, e.id);
        if (e.state !== 'alive') {
          i++;
          continue;
        }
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
            world.events.push('wall_slam', e.x, e.y, e.z + 24, -nx, -ny, 1, 0xfbbf24);
            world.addShake(4.5, -nx, -ny);
            damagePillar(world, pil, 18, -nx, -ny);
            notifyWeaponCollision(world, e, null, -nx, -ny, pil);
            e.vx += nx * 160;
            e.vy += ny * 160;

            const bonusDmg =
              WALL_SLAM_BONUS_DAMAGE + (ricochetStacks > 0 ? ricochetStacks * Math.max(RICOCHET_SLAM_BONUS, world.computedWeaponStats.damage * 0.6) : 0);
            callbacks.onEnemyDamage?.(e, bonusDmg, -nx, -ny, 'wall_slam', true);
            if (ricochetStacks > 0) {
              callbacks.onRicochetShockwave?.(e.x, e.y, e.id);
            }
            if (e.state !== 'alive') {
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
