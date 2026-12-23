import type { Projectile } from '../../types';
import type { WeaponCombatPort, WeaponUpdateContext } from '../../weaponBehavior';
import type { WeaponWorld } from '../../../engine/world/WorldPorts';
import type { ThrusterMaul } from './ThrusterMaul';
import { updateForgeFields } from './fields';
import { resolveMaulCollision } from './collisions';
import { gold, fire, steamColor } from './config';
import { applySwingEffects } from './swingEffects';
import { updateBastion } from './bastion';
import { batBoilingEmbers, batSlagOrbs } from './batting';
import { applyBurnStack } from '../../../engine/combat/StatusEffectSystem';
import { damagePillar } from '../../../engine/physics/WorldObstacles';
import { BLOOD_OVERCHARGE_DMG_PER_STACK, BLOOD_OVERCHARGE_SIZE_PER_STACK } from '../../items';
import { isAirborne } from '../../procScaling';

export function swingThrusterMaul(
  host: ThrusterMaul,
  world: WeaponWorld,
  combat: WeaponCombatPort,
  angle: number,
  echo = 0,
): void {
  const w = world;
  const p = w.player;
  const stats = w.computedWeaponStats;
  const isParryCounter = !echo && host.parryArmed;
  const parryRank = host.parryRank;
  if (isParryCounter) {
    host.parryArmed = false;
    angle = host.parryAngle;
  }
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  if (!echo) {
    const bloodStacks = combat.commitAttack(angle);
    host.swingPower = 1 + BLOOD_OVERCHARGE_DMG_PER_STACK * bloodStacks;
    host.swingSize = 1 + BLOOD_OVERCHARGE_SIZE_PER_STACK * bloodStacks;
    p.attackCounter++;
  }
  // Hammer Throw: launch the maul out on a rocket chain instead of swinging locally.
  const baseDuration = w.weapon.stats.duration > 0 ? w.weapon.stats.duration : 0.48;
  const flightMult = Math.max(0.5, Math.min(2.5, stats.duration / baseDuration));
  const throwRank = !echo && !isParryCounter ? w.getMutationStacks('hammer_throw') : 0;
  if (throwRank) {
    host.thrownMaulOut = true;
    host.throwCritMultiplier = stats.critMultiplier;
    host.throwCrit = w.relics.guaranteedCrit;
    host.throwPush = w.relics.attackPush;
    // Run fire hooks on an instantaneous strike exactly like a local swing (Verdant Cadence, Gambler's Dice).
    const throwIndex = w.activeProjectileCount;
    const q = combat.fireProjectile(p.x, p.y, 25, angle, 0, false, false, undefined, true);
    const baseDmg = q?.damage ?? stats.damage;
    if (q) {
      combat.clearSwing(q.id);
      w.releaseProjectile(throwIndex);
    }
    // Lightweight swing context for thrown hits while the real projectile is already released:
    // carries Verdant/proc/crit state into DamageSystem so on-hit and on-kill hooks fire normally.
    host.throwProj = {
      id: -1,
      kind: 'slash',
      x: p.x,
      y: p.y,
      z: 25,
      startX: p.x,
      startY: p.y,
      angle,
      baseAngle: angle,
      speed: stats.projectileSpeed,
      damage: baseDmg,
      critChance: q?.critChance ?? stats.critChance,
      critMultiplier: q?.critMultiplier ?? stats.critMultiplier,
      knockbackXY: q?.knockbackXY ?? stats.knockbackXY,
      knockbackZ: q?.knockbackZ ?? stats.knockbackZ,
      procCoeff: q?.procCoeff ?? 1,
      verdant: q?.verdant ?? false,
      emberMode: false,
      bindingMode: false,
      vacuumMode: false,
      impactPopMode: false,
      isEcho: false,
      isAbility: false,
      isChargedShot: false,
      isSplitChild: false,
      homing: false,
      orbitActive: false,
      boomerangMode: false,
      boomerangState: 0,
      boomerangReturnCritBonus: 0,
      swingIndex: 0,
      tags: [...w.weapon.tags],
      color: q?.color ?? w.weapon.color,
      coreColor: q?.coreColor ?? w.weapon.coreColor,
      radius: q?.radius ?? w.weapon.projectile.radius * stats.area,
      scale: stats.area,
    } as unknown as Projectile;
    const dmg = baseDmg * host.swingPower * (host.hot || p.momentum >= 0.75 ? 1.2 : 1) * (1 + 0.2 * (throwRank - 1));
    const maxDur = (0.72 + Math.min(0.45, (throwRank - 1) * 0.08)) * flightMult;
    host.place('thrown_maul', p.x + dx * 28, p.y + dy * 28, maxDur, 36 * w.relics.attackSize, dmg, angle, null, 0);
    w.spawnParticleBurst(p.x + dx * 24, p.y + dy * 24, 22, 12, fire, 90, 280, 2, 5, 0.12, 0.3, 140, 'ember', true);
    w.events.push('maul_throw', p.x, p.y, 22, dx, dy, throwRank, fire);
    w.addShake(4.5, dx, dy);
    return;
  }
  const r = echo ? host.reach(w) : host.swingReach(w) * w.relics.attackSize;
  const slam =
    !echo && w.hasSkill('r_wpn_key') && (host.swingIsSlam || host.ramEmpoweredSwing || p.attackCounter % 4 === 0);
  if (slam) {
    host.ramEmpoweredSwing = false;
    host.swingIsSlam = false;
    host.leapActive = false;
  }
  const half = slam ? Math.PI : w.weapon.projectile.arcWidth / 2;
  const homeRun = w.getSkillRank('r_wpn_2a');
  const moltenWake = w.getSkillRank('r_wpn_2b');
  const meteorSpike = w.getSkillRank('r_wpn_3');
  const backblast = !echo ? w.getSkillRank('r_wpn_1') : 0;
  const x = p.x + dx * r * 0.8;
  const y = p.y + dy * r * 0.8;
  const index = w.activeProjectileCount;
  // A pooled, instantaneous strike keeps weapon and item hit hooks on the normal damage path.
  const q = combat.fireProjectile(p.x, p.y, 25, angle, 0, !!echo, false, undefined, true);
  const power =
    (q?.damage ?? stats.damage) *
    (echo ? 1 : host.swingPower) *
    (host.hot || p.momentum >= 0.75 ? 1.2 : 1) *
    (slam ? 3 : echo || 1) *
    (isParryCounter ? 1 + 0.25 * parryRank : 1);
  const overKbMult = 1 + host.overpressure * 0.7;
  const pitRimBoost =
    host.bastion > 0 && host.bastionMode === 'pit' && Math.hypot(p.x - host.bx, p.y - host.by) >= host.radius * 0.65
      ? 1.35
      : 1;
  const push =
    (q?.knockbackXY ?? stats.knockbackXY) * (host.hot || p.momentum >= 0.5 ? 1.2 : 1) * overKbMult * pitRimBoost;
  const liftBase = (q?.knockbackZ ?? stats.knockbackZ) * pitRimBoost;
  const charge = w.getMutationStacks('thermite_core');
  // Multi-shot weapons stats fan the maul's arc; duration scales launch carry.
  const shots = Math.max(1, Math.floor(stats.projectileCount));
  const bonusPierce = Math.max(0, Math.floor(stats.pierce) - Math.floor(w.weapon.stats.pierce));
  let count = 0;
  let tips = 0;
  for (let shot = 0; shot < shots; shot++) {
    const shotAngle = shots > 1 ? angle + (shot - (shots - 1) * 0.5) * stats.spreadAngle : angle;
    const sdx = Math.cos(shotAngle);
    const sdy = Math.sin(shotAngle);
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      const u = e.x - p.x;
      const v = e.y - p.y;
      const dist = Math.hypot(u, v);
      if (dist > r || u * sdx + v * sdy < dist * Math.cos(half)) continue;
      const tip = isParryCounter || dist >= r * 0.75;
      const heavy = e.isElite || e.archetypeId === 'brute' || e.displacementResist >= 0.5;
      const airborne = isAirborne(e) || e.vz > 20;
      const mult = (tip ? 1.5 : 1) * (heavy ? 1 + e.displacementResist * 0.5 : 1);
      const wasBurning = e.burnTimer > 0;
      // Live Grenade: swinging at an already-charged enemy detonates it immediately and spreads fresh charges!
      const detonated = host.detonateChargeOn(w, e, true);
      if (charge && !detonated) {
        host.place('charge', e.x, e.y, 1.5, 92, stats.damage * charge * 0.85, 0, e);
      }

      const hitPush = tip && homeRun ? push * (3.0 + 0.5 * homeRun) : push * (tip ? 2 : 1);
      const hitLift = tip && homeRun ? Math.min(liftBase, 85) : liftBase;
      const bonusSpike = airborne && meteorSpike ? stats.damage * (0.25 * meteorSpike) : 0;

      host.hit(e, power * mult + bonusSpike, u || sdx * 0.001, v || sdy * 0.001, hitPush, hitLift, q);
      if (host.result.killed) {
        e.deathTimer = e.deathMaxTime = Math.max(e.deathTimer, 0.55 + e.vz / 360);
      }
      e.maulFlight = (tip && homeRun ? 2.1 : 1.8) * flightMult;
      e.maulLastTarget = -1;
      e.maulChain = e.maulCooldown = e.maulHang = e.maulBounces = 0;

      if (tip && (homeRun || bonusPierce > 0)) {
        e.maulHomeRun = homeRun > 0;
        e.maulPierceLeft = 2 * homeRun + bonusPierce;
        w.spawnRingParticle(e.x, e.y, 20, 10, 48, 0xfff3c4, 0.22, true);
      } else {
        e.maulHomeRun = false;
        e.maulPierceLeft = 0;
      }

      // Meteor Spike: hitting an airborne enemy spikes them straight into the floor.
      if (airborne && meteorSpike && e.state === 'alive') {
        e.vz = -780;
        e.maulSpiked = meteorSpike;
        e.maulFlight = Math.max(e.maulFlight, 0.65 * flightMult);
        w.spawnParticleBurst(e.x, e.y, e.z + 12, 8, 0xffd166, 60, 200, 2, 5, 0.14, 0.3, 420, 'spark', true);
      }

      if (wasBurning && (slam || host.hot)) {
        host.detonateSlagAt(w, e);
      }

      if (tip) {
        tips++;
        w.spawnParticleBurst(e.x, e.y, 22, 9, gold, 90, 350, 2, 5, 0.18, 0.4, 180, 'spark', true);
      }
      count++;
    }
  }
  if (q) {
    for (let i = 0; !echo && i < w.activeMirrorSilhouetteCount; i++) {
      const mirror = w.mirrorSilhouettes[i]!;
      if (!mirror.active) continue;
      mirror.attackPoseTimer = w.weapon.animation.attackDuration;
      mirror.angle = angle + Math.PI;
      const strike = combat.fireProjectile(mirror.x, mirror.y, 24, mirror.angle, 0, true);
      if (strike) {
        strike.damage = power * mirror.damageMult;
        strike.life = strike.maxLife = r / strike.speed;
        strike.color = 0xffca75;
      }
    }
    combat.clearSwing(q.id);
    w.releaseProjectile(index);
  }

  // Boiling Point: bat enemy projectiles back as explosive embers while in Overdrive.
  batBoilingEmbers(host, w, angle, r, half);

  // Smelter Dome: bat suspended slag orbs outward as piercing molten shrapnel.
  batSlagOrbs(host, w, angle, r, half);

  // Pillars
  for (let i = 0; i < w.pillars.length; i++) {
    const pil = w.pillars[i]!;
    if (pil.destroyed) continue;
    const u = pil.x - p.x;
    const v = pil.y - p.y;
    const d = Math.hypot(u, v);
    if (d > r + pil.radius + (slam ? 18 : 0) || u * dx + v * dy < d * Math.cos(half)) continue;
    damagePillar(w, pil, slam ? pil.hp : power * 0.45, dx, dy);
    if (pil.destroyed) host.addPressure(w, 15);
  }

  // Slag Geyser monoliths can also be cracked/shattered by hammer swings!
  for (let i = 0; i < host.fields.length; i++) {
    const f = host.fields[i]!;
    if (f.kind !== 'monolith' || f.life <= 0) continue;
    const u = f.x - p.x;
    const v = f.y - p.y;
    const d = Math.hypot(u, v);
    if (d > r + f.radius + (slam ? 18 : 0) || u * dx + v * dy < d * Math.cos(half)) continue;
    f.aux -= slam ? f.aux : power * 0.75;
    w.spawnParticleBurst(f.x, f.y, 24, 9, gold, 80, 260, 2, 5, 0.14, 0.32, 180, 'spark', true);
    if (f.aux <= 0) host.shatterMonolith(w, f, combat);
  }

  // Backblast Nozzle (r_wpn_1): vent a rocket backblast behind you on every swing.
  if (backblast) {
    const br = r * (0.8 + 0.1 * backblast);
    const bdx = -dx;
    const bdy = -dy;
    const bHalf = 0.68;
    const bDmg = stats.damage * (0.4 + 0.1 * backblast);
    const bPush = 300 + 100 * backblast;
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      const u = e.x - p.x;
      const v = e.y - p.y;
      const d = Math.hypot(u, v);
      if (d > br || d < 0.001 || u * bdx + v * bdy < d * Math.cos(bHalf)) continue;
      const wasBurning = e.burnTimer > 0;
      applyBurnStack(e, stats.damage * (0.1 + 0.05 * backblast), 2.5);
      host.hit(e, bDmg, u / d, v / d, bPush, 85, null);
      if (wasBurning) host.detonateSlagAt(w, e);
    }
    w.spawnParticleBurst(p.x + bdx * 24, p.y + bdy * 24, 18, 10, fire, 110, 310, 2, 5, 0.12, 0.3, 120, 'ember', true);
    w.spawnSlashLine(p.x + bdx * br * 0.55, p.y + bdy * br * 0.55, 16, angle + Math.PI, br * 0.55, gold, 0.16);
    w.events.pushOnce('maul_ignite', p.x, p.y);
  }

  if (count) {
    host.addPressure(w, Math.min(25, 3 * (count + tips)));
    w.addHitStop(slam ? 0.085 : tips ? 0.06 : 0.035);
    w.addShake(slam ? 12 : tips ? 7 : 4, dx, dy);
    w.events.push(tips ? 'maul_perfect' : 'maul_hit', x, y, 22);
  }

  applySwingEffects(host, w, combat, x, y, dx, dy, angle, r, half, slam, !!echo, moltenWake);
}

export function updateThrusterMaul(host: ThrusterMaul, ctx: WeaponUpdateContext): void {
  host.combat = ctx;
  const { world: w, dt } = ctx;
  const p = w.player;
  const base = w.computedWeaponStats.damage;

  // Freight Train redirect window & carried pin expiration cleanup.
  if (host.redirect > 0) {
    host.redirect -= dt;
    if (host.redirect <= 0 && host.carriedPinCount > 0) {
      host.releaseCarriedPins(w);
    }
  }

  p.guardTimer = Math.max(0, p.guardTimer - dt);

  // Meltdown keep-alive vs. disengage nova
  const meltdown = w.hasSkill('r_pas_key');
  if (host.hot && meltdown) {
    if (host.disengageTimer > 0) {
      host.disengageTimer = Math.max(0, host.disengageTimer - dt);
      if (host.disengageTimer > 0) {
        p.passiveOverdriveTimer = Math.max(p.passiveOverdriveTimer, w.passiveParams.decayTime);
      } else {
        p.passiveOverdriveTimer = 0;
      }
    }
  }

  if (!host.hot && p.momentum >= 1) host.addPressure(w, 0);
  if (host.hot && p.passiveOverdriveTimer <= 0) {
    const heat = host.redlineHeat;
    const storedDamage = host.stored;
    // Clear Overdrive state BEFORE firing the nova so nova damage cannot re-arm Meltdown.
    host.stored = 0;
    host.redlineHeat = 0;
    p.redlineHeat = 0;
    host.disengageTimer = 0;
    host.hot = false;
    p.momentum = 0;
    if (meltdown) {
      const killsBefore = w.kills;
      const novaR = 285 + 115 * heat;
      const novaDmg = base * (2.0 + 3.0 * heat) + Math.min(base * 3, storedDamage * 0.1);
      ctx.dealRadialBurst(p.x, p.y, novaR, novaDmg, gold, -1, 620, 290);
      host.place('flame', p.x, p.y, 3, 225, base * 0.35);
      host.repair(w, 4 * (w.kills - killsBefore));
      w.spawnRingParticle(p.x, p.y, 14, 24, novaR, 0xff5252, 0.42, true);
      w.addShake(14, 0, 1);
      w.addHitStop(0.08);
      w.events.pushOnce('maul_crash', p.x, p.y);
    }
    w.recomputeStats();
    w.events.pushOnce('forge_vent', p.x, p.y);
    w.spawnParticleBurst(p.x, p.y, 32, 18, 0xd2e3ed, 40, 170, 3, 7, 0.25, 0.55, -160, 'ember', true);
  }

  if (p.shieldDelayTimer <= 0 && p.shieldHp >= p.shieldMax && host.overpressure > 0 && host.overpressureTimer <= 0) {
    host.ventOverpressure(w);
  }
  if (host.overpressure > 0) {
    host.overpressureTimer -= dt;
    if (host.overpressureTimer <= 0) host.ventOverpressure(w);
  }

  // Vent Jump: when hammer is ready and enemies sit outside swing reach, spend 20% Pressure/Overdrive to rocket-leap in!
  const ventRank = w.getMutationStacks('vent_jump');
  if (
    ventRank &&
    !host.isThrownMaulOut() &&
    host.windup <= 0 &&
    p.dashTimer <= 0 &&
    p.weaponCooldownTimer <= 0 &&
    (host.hot || p.momentum >= 0.25)
  ) {
    const r = host.reach(w);
    const nearest = w.spatialHash.queryNearest(p.x, p.y, 280 + 45 * ventRank);
    if (nearest && Math.hypot(nearest.x - p.x, nearest.y - p.y) > r * 1.05) {
      if (host.hot && p.passiveOverdriveTimer > 0.6) {
        p.passiveOverdriveTimer = Math.max(0.25, p.passiveOverdriveTimer * 0.8);
      } else {
        p.momentum = Math.max(0, p.momentum - 0.2);
      }
      const boundX = w.map.halfWidth - p.radius - 16;
      const boundY = w.map.halfHeight - p.radius - 16;
      const ang = Math.atan2(nearest.y - p.y, nearest.x - p.x);
      const startX = p.x;
      const startY = p.y;
      const tx = Math.max(-boundX, Math.min(boundX, nearest.x - Math.cos(ang) * (r * 0.55)));
      const ty = Math.max(-boundY, Math.min(boundY, nearest.y - Math.sin(ang) * (r * 0.55)));
      p.x = tx;
      p.y = ty;
      p.facingAngle = ang;
      p.facingX = Math.cos(ang);
      p.facingY = Math.sin(ang);
      p.vz = 240;
      p.z = Math.max(p.z, 12);
      p.weaponCooldownTimer = 0.25;
      const slamR = 115 + 22 * ventRank;
      ctx.dealRadialBurst(tx, ty, slamR, base * (0.95 + 0.35 * ventRank), fire, -1, 320, 170);
      w.spawnSlashLine(
        (startX + tx) * 0.5,
        (startY + ty) * 0.5,
        18,
        ang,
        Math.hypot(tx - startX, ty - startY) * 0.5,
        gold,
        0.22,
      );
      w.spawnRingParticle(tx, ty, 10, 18, slamR, gold, 0.28, true);
      w.spawnParticleBurst(startX, startY, 16, 12, steamColor, 70, 210, 2, 5, 0.14, 0.32, -80, 'dust', true);
      w.addShake(6.5, Math.cos(ang), Math.sin(ang));
      w.events.push('vent_jump', tx, ty, 18, Math.cos(ang), Math.sin(ang), ventRank, fire);
    }
  }

  // Piledriver Bounce touchdown slam
  if (host.piledriverArmed) {
    host.piledriverTimer -= dt;
    if (p.z > 2) host.piledriverWasAirborne = true;
    if ((host.piledriverWasAirborne && p.z <= 0) || host.piledriverTimer <= 0) {
      const rank = host.piledriverRank;
      const sx = host.piledriverX;
      const sy = host.piledriverY;
      host.piledriverArmed = false;
      host.piledriverWasAirborne = false;
      const slamR = 125 + 22 * rank;
      const slamDmg = base * (1.2 + 0.8 * rank);
      ctx.dealRadialBurst(sx, sy, slamR, slamDmg, gold, -1, 220, 290, undefined, 0.8);
      host.repair(w, 10 + 10 * rank);
      for (let i = 0; i < w.activeEnemyCount; i++) {
        const e = w.enemies[i]!;
        if (e.state === 'alive' && e.burnTimer > 0 && (e.x - sx) ** 2 + (e.y - sy) ** 2 <= slamR ** 2) {
          host.detonateSlagAt(w, e);
        }
      }
      w.spawnDecal(sx, sy, slamR * 0.72, 0x3b1206, 'scorch', 3.5, 0.62);
      w.spawnRingParticle(sx, sy, 10, 18, slamR, gold, 0.34, true);
      w.spawnParticleBurst(sx, sy, 14, 18, fire, 90, 290, 3, 6, 0.18, 0.42, 220, 'shard', true);
      w.addHitStop(0.065);
      w.addShake(11, 0, 1);
      w.events.pushOnce('maul_crash', sx, sy);
    }
  }

  host.step -= dt;
  if (host.step <= 0 && (p.speedRatio > 0.2 || p.momentum >= 0.5)) {
    host.step = host.hot ? 0.075 : 0.22;
    if (p.speedRatio > 0.2) {
      w.spawnRingParticle(p.x, p.y, 1, 3, 17, host.hot ? gold : 0xbb9474, 0.26, true);
    }
    if (p.momentum >= 0.5 || host.hot) {
      w.spawnParticleBurst(p.x, p.y, 38, 3, fire, 25, 100, 1, 3, 0.16, 0.32, -110, 'spark', true);
    }
  }

  if (host.bastion > 0) updateBastion(host, w, dt);

  if (p.dashTimer > 0) {
    host.windup = 0;
    host.leapActive = false;
    host.swingIsSlam = false;
    host.swingPower = 1;
    host.swingSize = 1;
  } else if (host.tetherActive) {
    host.tetherActive = false;
  }

  if (host.parryArmed && !host.isThrownMaulOut() && p.dashTimer <= 0) {
    host.windup = 0;
    host.swing(w, ctx, host.parryAngle);
  }

  if (host.windup > 0) {
    host.windup -= dt;
    if (host.leapActive && host.windupTotal > 0.001) {
      const progress = Math.min(1, Math.max(0, 1 - host.windup / host.windupTotal));
      const eased = 1 - (1 - progress) * (1 - progress);
      const boundX = w.map.halfWidth - p.radius - 12;
      const boundY = w.map.halfHeight - p.radius - 12;
      p.x = Math.max(-boundX, Math.min(boundX, host.leapStartX + (host.leapTargetX - host.leapStartX) * eased));
      p.y = Math.max(-boundY, Math.min(boundY, host.leapStartY + (host.leapTargetY - host.leapStartY) * eased));
    }
    if (host.windup <= 0) host.swing(w, ctx, host.angle);
  }

  const hang = w.getMutationStacks('hangfire');
  for (let i = 0; i < w.activeEnemyCount; i++) {
    const e = w.enemies[i]!;
    if ((e.maulSlagCd ?? 0) > 0) e.maulSlagCd = Math.max(0, (e.maulSlagCd ?? 0) - dt);
    if (!e.maulFlight) continue;
    // Defeated bodies bypass living-enemy separation but still carry the swing's momentum.
    if (e.state === 'dying' && !e.bounced && (e.maulCooldown ?? 0) <= 0) {
      const speed = Math.hypot(e.vx, e.vy);
      if (speed > 210) {
        const other = w.spatialHash.queryNearest(e.x, e.y, e.radius + 17);
        if (other && other !== e && other.state === 'alive') {
          resolveMaulCollision(host, w, e, other, e.vx / speed, e.vy / speed);
        }
        for (let j = 0; j < w.pillars.length; j++) {
          const pil = w.pillars[j]!;
          if (pil.destroyed || Math.hypot(pil.x - e.x, pil.y - e.y) > pil.radius + e.radius) continue;
          resolveMaulCollision(host, w, e, null, e.vx / speed, e.vy / speed, pil);
          e.vx *= -0.2;
          e.vy *= -0.2;
          break;
        }
        if (Math.abs(e.x) >= w.map.halfWidth - e.radius || Math.abs(e.y) >= w.map.halfHeight - e.radius) {
          resolveMaulCollision(host, w, e, null, e.vx / speed, e.vy / speed);
          e.vx *= -0.2;
          e.vy *= -0.2;
        }
      }
    }
    e.maulFlight = Math.max(0, e.maulFlight - dt);
    e.maulCooldown = Math.max(0, (e.maulCooldown ?? 0) - dt);

    if ((e.z <= 0 && e.vz <= 0) || (e.state === 'dying' && e.bounced)) {
      e.maulFlight = 0;
      e.maulHomeRun = false;
      e.maulPierceLeft = 0;
      // Meteor Spike crater shockwave that bounces nearby enemies upward.
      if ((e.maulSpiked ?? 0) > 0) {
        const spikeRank = e.maulSpiked!;
        e.maulSpiked = 0;
        const craterR = 95 + 30 * spikeRank;
        const craterDmg = base * (0.5 + 0.5 * spikeRank);
        const bounceVz = 285 + 45 * spikeRank;
        ctx.dealRadialBurst(e.x, e.y, craterR, craterDmg, gold, e.id, 130 + 25 * spikeRank, bounceVz);
        w.spawnDecal(e.x, e.y, craterR * 0.65, 0x411c09, 'scorch', 3.2, 0.56);
        w.spawnRingParticle(e.x, e.y, 8, 16, craterR, fire, 0.3, true);
        w.spawnSlashLine(e.x, e.y, 30, Math.PI * 0.5, 76, gold, 0.24);
        w.spawnParticleBurst(e.x, e.y, 10, 14, gold, 80, 250, 2, 5, 0.16, 0.34, 210, 'shard', true);
        w.addShake(7, 0, 1);
        w.events.pushOnce('meteor_spike_slam', e.x, e.y);
      } else {
        host.place('blast', e.x, e.y, 0.025, 55, base * 0.15);
      }
    } else if (e.vz <= 0 && e.z > 5 && e.hangTimeTimer <= 0 && !e.hangTimeSlamming) {
      const hangTime = Math.min(0.65, 0.3 + 0.08 * (hang - 1));
      if (hang && (e.maulHang ?? 0) < hangTime) {
        e.vz = 0;
        e.maulHang = (e.maulHang ?? 0) + dt;
        if (e.maulHang >= hangTime) {
          w.spawnParticleBurst(e.x, e.y, e.z, 14, gold, 55, 240, 2, 4, 0.14, 0.3, 160, 'spark', true);
          w.events.pushOnce('forge_blast', e.x, e.y);
          ctx.dealRadialBurst(e.x, e.y, 86, base * (0.55 + 0.25 * (hang - 1)), fire, -1, 150, 0);
        }
      }
    }
  }
  updateForgeFields(host, w, ctx, dt);
}
