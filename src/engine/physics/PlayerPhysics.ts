import { SHUTTER_FREEZE_DURATION, SHUTTER_FREEZE_RADIUS } from '../../data/mutations';
import { getZoneAt } from '../../data/maps';
import { getAbilityBehavior } from '../../data/abilities';
import { getPassiveBehavior, type PassiveContext } from '../../data/passives';
import { isForgeWeapon, isPrismWeapon } from '../../data/weaponBehavior';
import {
  CHILL_MOVE_MULT,
  NULL_FIELD_COOLDOWN_MULT,
  NULL_FIELD_MOVE_MULT,
  isInsideNullField,
} from '../combat/StatusEffectSystem';
import type { MoveVector } from '../InputManager';
import type { World } from '../world/World';
import { GRAVITY_Z, type PhysicsCallbacks } from './types';

const passiveCtx: PassiveContext = {
  player: null!,
  params: null!,
  markStatsDirty: () => {},
};

export function updatePlayer(world: World, move: MoveVector, dt: number, callbacks?: PhysicsCallbacks): void {
  const p = world.player;
  const c = world.character;
  const passive = c.passive;
  const passiveBehavior = getPassiveBehavior(passive.id);

  world.relics.update(world, dt);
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
  if (p.chillTimer > 0) p.chillTimer = Math.max(0, p.chillTimer - dt);
  const inNullField = isInsideNullField(world, p.x, p.y);
  if (inNullField) {
    p.nullFieldPulseTimer -= dt;
    if (p.nullFieldPulseTimer <= 0) {
      p.nullFieldPulseTimer = 0.9;
      world.events.push('null_pulse', p.x, p.y, 24, 0, 0, 1, 0x8b5cf6);
      world.spawnRingParticle(p.x, p.y, 4, 8, 42, 0x8b5cf6, 0.24, true);
    }
  } else {
    p.nullFieldPulseTimer = 0;
  }
  if (move.magnitude < 0.08 && p.dashTimer <= 0) {
    p.standStillTimer += dt;
  } else {
    p.standStillTimer = 0;
  }
  if (p.shieldDelayTimer > 0) {
    p.shieldDelayTimer = Math.max(0, p.shieldDelayTimer - dt);
  } else if (p.shieldMax > 0 && p.shieldHp < p.shieldMax) {
    const gambitSlow =
      world.getMutationStacks('overpressure_gambit') > 0 &&
      !(isForgeWeapon(world.weaponBehavior) && world.weaponBehavior.isBastionActive())
        ? 0.25
        : 1;
    p.shieldHp = Math.min(
      p.shieldMax,
      p.shieldHp + p.shieldMax * (passiveBehavior.rechargeRate?.(p) ?? 0.45) * gambitSlow * dt,
    );
    if (p.shieldHp === p.shieldMax) {
      world.spawnRingParticle(p.x, p.y, 20, 54, 18, 0x5eead4, 0.32, true);
      world.events.push('shield_ready', p.x, p.y, 20, 0, 0, p.shieldMax, 0x5eead4);
    }
  }
  if (p.passiveOverdriveTimer > 0) {
    p.passiveOverdriveTimer = Math.max(0, p.passiveOverdriveTimer - dt);
  }

  const prevOverdriveActive = p.momentum >= 0.99 || p.passiveOverdriveTimer > 0;
  passiveCtx.player = p;
  passiveCtx.params = world.passiveParams;
  passiveBehavior.onUpdate?.(passiveCtx, move.magnitude, dt);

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
  const cdRate = passiveBehavior.getAbilityCooldownRate?.(passiveCtx) ?? 1;
  for (let s = 0; s < 2; s++) {
    const rt = p.abilities[s]!;
    if (rt.flashTimer > 0) rt.flashTimer = Math.max(0, rt.flashTimer - dt);
    if (rt.charges < rt.maxCharges) {
      rt.cooldownLeft -=
        dt * cdRate * (s === 0 && world.travel.inside(p.x, p.y) ? 2 : 1) * (inNullField ? NULL_FIELD_COOLDOWN_MULT : 1);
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
    prevWrath > 0 !== p.wrathBuffTimer > 0 ||
    prevSlip > 0 !== p.slipstreamTimer > 0 ||
    prevRiposte > 0 !== p.riposteBuffTimer > 0 ||
    prevSkirmisher > 0 !== p.skirmisherBuffTimer > 0 ||
    prevAdrenaline > 0 !== p.adrenalineTimer > 0 ||
    prevCrimson > 0 !== p.crimsonPriceTimer > 0 ||
    prevMetronome > 0 !== p.metronomeTimer > 0 ||
    p.hp !== prevHp ||
    p.abilities[0].charges !== prevDashCharges ||
    prevOverdrive > 0 !== p.passiveOverdriveTimer > 0;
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
      world.spawnRingParticle(jx, jy, 24, 16, jr * 1.12, 0xfef2f2, 0.28, true);
      for (let k = 0; k < 18; k++) {
        const a = (k / 18) * Math.PI * 2 + (k % 3) * 0.28;
        const off = (k % 4) * 0.18;
        world.spawnSlashLine(
          jx + Math.cos(a) * jr * off,
          jy + Math.sin(a) * jr * off,
          20 + (k % 3) * 6,
          a + 0.65,
          jr * (0.68 + (k % 2) * 0.28),
          k % 3 === 0 ? 0xffffff : k % 2 === 0 ? 0xf43f5e : 0xfb7185,
          0.26 + (k % 3) * 0.04,
        );
      }
      world.addScreenFlash(0xffffff, 0.16);
      world.addHitStop(0.05);
      world.addShake(11, 0, -1);
      world.events.push('judgment_cut', jx, jy, 24, 0, 0, 1.3, 0xf43f5e);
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
      world.events.pushOnce('endless_flow_spin', p.x, p.y, 22);
      const cnt = world.spatialHash.queryRadius(p.x, p.y, 118, world.queryScratch);
      for (let i = 0; i < cnt; i++) {
        const e = world.queryScratch[i]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        callbacks?.onEnemyDamage?.(
          e,
          Math.round(world.computedWeaponStats.damage * 1.0),
          e.x - p.x,
          e.y - p.y,
          'ability',
          false,
          0.35,
        );
      }
    }
  }

  // Active standing charge ability (Dawnbreaker allows slow movement while charging!)
  if (p.chargeTimer > 0) {
    p.chargeTimer = Math.max(0, p.chargeTimer - dt);
    if (world.skillMechanics.dawnMoveCharge) {
      const crawl = move.magnitude > 0.05 ? p.moveSpeed * 0.5 : 0;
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
    const prevPX = p.x;
    const prevPY = p.y;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (isPrismWeapon(world.weaponBehavior) && world.weaponBehavior.getActiveLensCount() > 0) {
      world.weaponBehavior.onPlayerPassThrough?.(world, prevPX, prevPY);
    }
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
    // Item-owned dash-contact hooks (e.g. Wildfire Talisman refreshing burning enemies passed through).
    if (world.statResolver.itemHookBuckets.dashContact.hooks.length > 0 && callbacks?.onDashContact) {
      const dashCnt = world.spatialHash.queryRadius(p.x, p.y, p.radius + 54, world.queryScratch);
      for (let di = 0; di < dashCnt; di++) {
        const e = world.queryScratch[di]!;
        if (e.state !== 'alive' || e.burnTimer <= 0 || e.burnRefreshCooldown > 0) continue;
        callbacks.onDashContact(e);
      }
    }
  } else {
    // Crisp accel/decel for responsive feel
    const moveScale = (inNullField ? NULL_FIELD_MOVE_MULT : 1) * (p.chillTimer > 0 ? CHILL_MOVE_MULT : 1);
    const targetVx = move.x * p.moveSpeed * moveScale;
    const targetVy = move.y * p.moveSpeed * moveScale;
    const accel = move.magnitude > 0.05 ? 20 : 16;
    const blend = 1 - Math.exp(-accel * dt);
    p.vx += (targetVx - p.vx) * blend;
    p.vy += (targetVy - p.vy) * blend;

    const speed = Math.hypot(p.vx, p.vy);
    p.speedRatio = Math.min(1, speed / Math.max(1, p.moveSpeed));

    const prevPX = p.x;
    const prevPY = p.y;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (isPrismWeapon(world.weaponBehavior) && world.weaponBehavior.getActiveLensCount() > 0) {
      world.weaponBehavior.onPlayerPassThrough?.(world, prevPX, prevPY);
    }

    if (move.magnitude > 0.05) {
      p.facingX = move.x;
      p.facingY = move.y;
      p.facingAngle = Math.atan2(move.y, move.x);
    }

    if (speed > 20) {
      const prevStep = Math.floor(p.stridePhase / Math.PI);
      p.stridePhase += speed * 0.042 * dt;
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
  if (p.slipstreamTimer > 0 && p.speedRatio > 0.25 && world.rng.combat.next() < dt * 20) {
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
