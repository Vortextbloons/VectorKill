import type { DamageSystem } from './DamageSystem';
import { BLOOD_OVERCHARGE_DMG_PER_STACK, BLOOD_OVERCHARGE_SIZE_PER_STACK } from '../../data/items';
import type { AbilityProjectileOptions } from '../../data/abilities';
import type { MutationHookContext } from '../../data/mutations';
import type { Projectile } from '../../data/types';
import { MAX_PROJ_HIT_IDS, type World } from '../world/World';
import type { CombatHooks } from './CombatHooks';

export class WeaponSystem {
  constructor(private readonly hooks: CombatHooks, private readonly damage: DamageSystem) {}

  spawnDelayedSlash(world: World, opts: Parameters<MutationHookContext['spawnDelayedSlash']>[0]): void {
    const slot = world.acquireDelayedSlash();
    if (!slot) return;
    const stats = world.computedWeaponStats;
    const prof = world.weapon.projectile;
    slot.timer = opts.delay;
    slot.x = opts.x;
    slot.y = opts.y;
    slot.z = opts.z;
    slot.angle = opts.angle;
    slot.kind = world.weapon.kind;
    slot.damage = stats.damage * opts.damageMult;
    slot.area = stats.area * opts.areaMult;
    slot.radius = prof.radius * slot.area;
    slot.speed = stats.projectileSpeed * 0.98;
    slot.life = stats.duration;
    slot.knockbackXY = stats.knockbackXY * 0.85;
    slot.knockbackZ = stats.knockbackZ * 0.9;
    slot.pierce = stats.pierce;
    slot.critChance = stats.critChance;
    slot.critMultiplier = stats.critMultiplier;
    slot.swingIndex = 0;
    slot.vacuumMode = false;
    slot.impactPopMode = false;
    slot.orbitActive = false;
  }

  spawnSplitChild(world: World, parent: Projectile, angleOffset: number, damageMult = 0.42): void {
    const child = world.acquireProjectile();
    if (!child) return;
    const ang = parent.angle + angleOffset;
    child.kind = parent.kind;
    child.x = parent.x;
    child.y = parent.y;
    child.z = parent.z;
    child.startX = parent.x;
    child.startY = parent.y;
    child.angle = ang;
    child.baseAngle = ang;
    child.speed = parent.speed * 1.05;
    child.vx = Math.cos(ang) * child.speed;
    child.vy = Math.sin(ang) * child.speed;
    child.scale = parent.scale * 0.72;
    child.radius = parent.radius * 0.72;
    child.collisionScale = parent.collisionScale;
    child.trailInterval = parent.trailInterval;
    child.arcWidth = parent.arcWidth * 0.92;
    child.damage = parent.damage * damageMult;
    child.critChance = parent.critChance;
    child.critMultiplier = parent.critMultiplier;
    child.knockbackXY = parent.knockbackXY * 0.7;
    child.knockbackZ = parent.knockbackZ * 0.75;
    child.pierceLeft = Math.max(2, Math.floor(parent.pierceLeft));
    child.maxLife = parent.maxLife * 0.72;
    child.life = child.maxLife;
    child.color = parent.vacuumMode ? 0xc084fc : 0xfacc15;
    child.coreColor = 0xfefce8;
    child.alpha = 0.95;
    child.isSplitChild = true;
    child.hasSplit = true;
    child.vacuumMode = parent.vacuumMode;
    child.impactPopMode = parent.impactPopMode;
    child.swingIndex = parent.swingIndex;
    for (let i = 0; i < parent.tags.length; i++) child.tags.push(parent.tags[i]!);
    if (!child.tags.includes('split')) child.tags.push('split');
    for (let i = 0; i < parent.hitCount && i < MAX_PROJ_HIT_IDS; i++) {
      child.hitIds[i] = parent.hitIds[i]!;
      child.hitCount++;
    }
  }

  spawnPrismShard(world: World, x: number, y: number, z: number, excludeId: number, damage: number): void {
    const count = world.spatialHash.queryRadius(x, y, 280, world.queryScratch);
    let target = null;
    let bestDSq = Number.POSITIVE_INFINITY;
    for (let i = 0; i < count; i++) {
      const e = world.queryScratch[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0 || e.id === excludeId) continue;
      const dx = e.x - x;
      const dy = e.y - y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDSq) {
        bestDSq = dSq;
        target = e;
      }
    }
    if (!target) return;
    const child = world.acquireProjectile();
    if (!child) return;
    const ang = Math.atan2(target.y - y, target.x - x);
    child.kind = 'arrow';
    child.x = x;
    child.y = y;
    child.z = z;
    child.startX = x;
    child.startY = y;
    child.angle = ang;
    child.baseAngle = ang;
    child.speed = 1180;
    child.vx = Math.cos(ang) * child.speed;
    child.vy = Math.sin(ang) * child.speed;
    child.scale = 0.85;
    child.radius = 18;
    child.collisionScale = 0.95;
    child.trailInterval = 0.014;
    child.arcWidth = 0.4;
    child.damage = damage;
    child.critChance = 0.1;
    child.critMultiplier = world.computedWeaponStats.critMultiplier;
    child.knockbackXY = 90;
    child.knockbackZ = 20;
    child.pierceLeft = 1;
    child.maxLife = 0.36;
    child.life = 0.36;
    child.color = 0xe879f9;
    child.coreColor = 0xffffff;
    child.alpha = 0.96;
    child.isSplitChild = true;
    child.hitIds[0] = excludeId;
    child.hitCount = 1;
    world.spawnParticleBurst(x, y, z, 5, 0xe879f9, 50, 160, 1.5, 3, 0.1, 0.2, 40, 'spark', true);
  }

  /** Soul Reaper Overkill Conduit: launches excess lethal damage as a piercing crimson spirit bolt. */
  spawnOverkillBolt(
    world: World,
    x: number,
    y: number,
    z: number,
    excludeId: number,
    damage: number,
    pierce: number,
  ): void {
    const count = world.spatialHash.queryRadius(x, y, 420, world.queryScratch);
    let target = null;
    let bestDSq = Number.POSITIVE_INFINITY;
    for (let i = 0; i < count; i++) {
      const e = world.queryScratch[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0 || e.id === excludeId) continue;
      const dx = e.x - x;
      const dy = e.y - y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDSq) {
        bestDSq = dSq;
        target = e;
      }
    }
    if (!target) return;
    const child = world.acquireProjectile();
    if (!child) return;
    const ang = Math.atan2(target.y - y, target.x - x);
    child.kind = 'arrow';
    child.x = x;
    child.y = y;
    child.z = z;
    child.startX = x;
    child.startY = y;
    child.angle = ang;
    child.baseAngle = ang;
    child.speed = 1280;
    child.vx = Math.cos(ang) * child.speed;
    child.vy = Math.sin(ang) * child.speed;
    child.scale = 1.15;
    child.radius = 22;
    child.collisionScale = 1.0;
    child.trailInterval = 0.012;
    child.arcWidth = 0.4;
    child.damage = damage;
    child.critChance = Math.min(0.95, world.computedWeaponStats.critChance + 0.15);
    child.critMultiplier = world.computedWeaponStats.critMultiplier;
    child.knockbackXY = 140;
    child.knockbackZ = 45;
    child.pierceLeft = Math.max(2, pierce);
    child.maxLife = 0.7;
    child.life = 0.7;
    child.color = 0xef4444;
    child.coreColor = 0xfecaca;
    child.alpha = 1;
    child.isSplitChild = true;
    child.isOverkillBolt = true;
    child.hitIds[0] = excludeId;
    child.hitCount = 1;
    child.trailX[0] = x;
    child.trailY[0] = y;
    child.trailCount = 1;
    world.spawnRingParticle(x, y, z, 8, 42, 0xef4444, 0.22, true);
    world.spawnParticleBurst(x, y, z, 8, 0xf87171, 70, 210, 2, 4.2, 0.12, 0.26, 60, 'spark', true);
    world.events.push('overkill_bolt', x, y, z, Math.cos(ang), Math.sin(ang), 1, 0xef4444);
  }

  /** Over-Pierce Refraction homing spirit shard: seeks the nearest enemy and refracts off arrival. */
  spawnHomingSpiritShard(world: World, x: number, y: number, z: number, damage: number): boolean {
    const target = world.spatialHash.queryNearest(x, y, 560);
    if (!target) return false;
    const child = world.acquireProjectile();
    if (!child) return false;
    const stats = world.computedWeaponStats;
    const ang = Math.atan2(target.y - y, target.x - x);
    child.kind = 'arrow';
    child.x = x;
    child.y = y;
    child.z = z;
    child.startX = x;
    child.startY = y;
    child.angle = ang;
    child.baseAngle = ang;
    child.speed = 1040;
    child.vx = Math.cos(ang) * child.speed;
    child.vy = Math.sin(ang) * child.speed;
    child.scale = 0.72;
    child.radius = 16;
    child.collisionScale = 0.95;
    child.trailInterval = 0.012;
    child.arcWidth = 0.4;
    child.damage = damage;
    child.critChance = Math.min(0.95, stats.critChance);
    child.critMultiplier = stats.critMultiplier;
    child.knockbackXY = 80;
    child.knockbackZ = 18;
    child.pierceLeft = 1;
    child.maxLife = 1.15;
    child.life = 1.15;
    child.color = 0x6ee7b7;
    child.coreColor = 0xffffff;
    child.alpha = 0.97;
    child.isSplitChild = true;
    child.homing = true;
    child.tags.push('arrow', 'pierce');
    child.trailX[0] = x;
    child.trailY[0] = y;
    child.trailCount = 1;
    world.spawnParticleBurst(x, y, z, 4, 0x6ee7b7, 50, 150, 1.5, 3.2, 0.1, 0.22, 40, 'shard', true);
    return true;
  }

  spawnVolleyArrow(world: World, angleOffset: number, damageMult: number): void {
    const stats = world.computedWeaponStats;
    const prof = world.weapon.projectile;
    this.fireWeaponProjectile(
      world,
      world.player.x,
      world.player.y,
      26,
      world.player.facingAngle + angleOffset,
      99,
      false,
      true,
      {
        damage: stats.damage * damageMult,
        area: stats.area * 0.92,
        radius: Math.max(16, prof.radius - 2) * stats.area,
        speed: stats.projectileSpeed * 1.04,
        life: stats.duration * 0.92,
        knockbackXY: stats.knockbackXY * 0.75,
        knockbackZ: stats.knockbackZ * 0.7,
        pierce: Math.max(1, stats.pierce - 1),
        critChance: stats.critChance,
        critMultiplier: stats.critMultiplier,
      },
    );
  }

  spawnMirrorAttack(world: World, angleOffset: number, damageMult: number): void {
    const stats = world.computedWeaponStats;
    const prof = world.weapon.projectile;
    const shot = this.fireWeaponProjectile(
      world,
      world.player.x,
      world.player.y,
      26,
      world.player.facingAngle + angleOffset,
      0,
      true,
      false,
      {
        damage: stats.damage * damageMult,
        area: stats.area,
        radius: prof.mirrorRadius * stats.area,
        speed: stats.projectileSpeed,
        life: stats.duration,
        knockbackXY: stats.knockbackXY,
        knockbackZ: stats.knockbackZ,
        pierce: stats.pierce,
        critChance: stats.critChance,
        critMultiplier: stats.critMultiplier,
      },
    );
    if (shot) world.events.pushOnce('mirror_shot', shot.x, shot.y, shot.z);
  }

  spawnEchoAttack(world: World, damageMult: number): void {
    const stats = world.computedWeaponStats;
    const prof = world.weapon.projectile;
    const shot = this.fireWeaponProjectile(
      world,
      world.player.x,
      world.player.y,
      26,
      world.player.facingAngle,
      0,
      true,
      false,
      {
        damage: stats.damage * damageMult,
        area: stats.area * 1.08,
        radius: prof.echoRadius * stats.area,
        speed: stats.projectileSpeed * 1.06,
        life: stats.duration,
        knockbackXY: stats.knockbackXY,
        knockbackZ: stats.knockbackZ,
        pierce: stats.pierce + 1,
        critChance: stats.critChance + 0.1,
        critMultiplier: stats.critMultiplier,
      },
    );
    if (shot) world.events.pushOnce('chrono_echo', shot.x, shot.y, shot.z);
  }

  fireWeaponProjectile(
    world: World,
    x: number,
    y: number,
    z: number,
    angle: number,
    swingIndex: number,
    isEcho = false,
    isAbility = false,
    override?: AbilityProjectileOptions,
    ray = false,
  ): Projectile | null {
    const proj = world.acquireProjectile();
    if (!proj) return null;

    const stats = world.computedWeaponStats;
    const prof = world.weapon.projectile;
    const area = override?.area ?? stats.area;

    proj.kind = world.weapon.kind;
    proj.x = x + Math.cos(angle) * prof.spawnOffset;
    proj.y = y + Math.sin(angle) * prof.spawnOffset;
    proj.z = z;
    proj.startX = x;
    proj.startY = y;
    proj.angle = angle;
    proj.baseAngle = angle;
    proj.speed = override?.speed ?? stats.projectileSpeed;
    proj.vx = Math.cos(angle) * proj.speed;
    proj.vy = Math.sin(angle) * proj.speed;
    proj.scale = area;
    proj.radius = override?.radius ?? prof.radius * area;
    proj.collisionScale = prof.collisionScale;
    proj.trailInterval = prof.trailInterval;
    proj.arcWidth = prof.arcWidth;
    proj.damage = override?.damage ?? stats.damage;
    proj.critChance = override?.critChance ?? stats.critChance;
    proj.critMultiplier = override?.critMultiplier ?? stats.critMultiplier;
    proj.knockbackXY = override?.knockbackXY ?? stats.knockbackXY;
    proj.knockbackZ = override?.knockbackZ ?? stats.knockbackZ;
    proj.pierceLeft = override?.pierce ?? stats.pierce;
    proj.maxLife = override?.life ?? stats.duration;
    proj.life = proj.maxLife;
    proj.color = override?.color ?? (isEcho ? 0xfb7185 : world.weapon.color);
    proj.coreColor = override?.coreColor ?? (isEcho ? 0xffe4e6 : world.weapon.coreColor);
    proj.alpha = isEcho ? 0.85 : 1;
    proj.isEcho = isEcho;
    proj.isAbility = isAbility;
    proj.isChargedShot = override?.isChargedShot ?? false;
    proj.chargeBlastRadius = override?.chargeBlastRadius ?? 0;
    proj.swingIndex = swingIndex;

    for (let i = 0; i < world.weapon.tags.length; i++) {
      proj.tags.push(world.weapon.tags[i]!);
    }
    if (isEcho) proj.tags.push('echo');

    this.hooks.runOnFire(world, proj);
    if (ray) return proj;
    world.arts.fire(world, this, proj);

    proj.trailX[0] = proj.x;
    proj.trailY[0] = proj.y;
    proj.trailCount = 1;

    world.events.push(
      proj.kind === 'arrow' ? 'arrow' : 'slash',
      x,
      y,
      z,
      Math.cos(angle),
      Math.sin(angle),
      area,
      proj.color,
      isEcho,
    );
    return proj;
  }

  updateAutoFire(world: World, dt: number): void {
    const p = world.player;
    const stats = world.computedWeaponStats;

    let dIdx = 0;
    while (dIdx < world.activeDelayedSlashCount) {
      const ds = world.delayedSlashes[dIdx]!;
      ds.timer -= dt;
      if (ds.timer <= 0) {
        this.fireWeaponProjectile(world, p.x, p.y, 26, ds.angle, ds.swingIndex, true, false, {
          damage: ds.damage,
          area: ds.area,
          radius: ds.radius,
          speed: ds.speed,
          life: ds.life,
          knockbackXY: ds.knockbackXY,
          knockbackZ: ds.knockbackZ,
          pierce: ds.pierce,
          critChance: ds.critChance,
          critMultiplier: ds.critMultiplier,
        });
        world.releaseDelayedSlash(dIdx);
        continue;
      }
      dIdx++;
    }

    if (world.activeMutations.length && world.arts.update(world, this.damage, this, dt)) return;

    // Pause auto-fire while standing still to charge a heavy ability shot
    if (p.chargeTimer > 0) return;

    p.weaponCooldownTimer -= dt;
    if (p.weaponCooldownTimer > 0) return;

    const nearest = world.arts.target(world, p.x, p.y, stats.range);
    let aimAngle = p.facingAngle;
    if (nearest) {
      aimAngle = Math.atan2(nearest.y - p.y, nearest.x - p.x);
      p.facingX = Math.cos(aimAngle);
      p.facingY = Math.sin(aimAngle);
      p.facingAngle = aimAngle;
    }

    p.attackCounter++;
    p.weaponCooldownTimer = stats.cooldown;
    p.attackPoseTimer = world.weapon.animation.attackDuration;
    p.attackPoseAngle = aimAngle;

    const mech = world.skillMechanics;
    const isMoving = Math.hypot(p.vx, p.vy) > 40;
    // Ghost Anchor keeps Overdraw active for 1.5s after a Piercing Dawn vault.
    const isStill = p.standStillTimer >= 0.18 || (mech.ghostAnchor && p.ghostAnchorTimer > 0);

    // Momentum Cashout (Kensei Weapon Keystone): pausing 0.35s drains all stored
    // Momentum into a massive crit wave (+2.5% damage per 1% Momentum spent) & refunds 1s of Gale Step
    let cashoutActive = false;
    let cashoutMult = 1;
    if (mech.momentumCashout && p.standStillTimer >= 0.35) {
      cashoutActive = true;
      const spent = p.momentum;
      cashoutMult = 1.6 + spent * 2.5;
      p.momentum = 0;
      p.standStillTimer = 0;
      const ab0 = p.abilities[0];
      if (ab0.charges < ab0.maxCharges) {
        ab0.cooldownLeft = Math.max(0.05, ab0.cooldownLeft - 1.0);
      }
      world.spawnRingParticle(p.x, p.y, 20, 12, 128, 0x38bdf8, 0.3, true);
      world.spawnParticleBurst(p.x, p.y, 20, 10, 0xfef08a, 90, 240, 2, 4.5, 0.16, 0.32, 120, 'spark', true);
      world.events.push('momentum_cashout', p.x, p.y, 26, 0, 0, spent, 0xfef08a);
      world.addShake(5, 0, -1);
      world.addHitStop(0.03);
    }

    // Overdraw (Yumi Weapon Mastery): standing still adds +2 pierce & shaves 0.25s off Piercing Dawn CD
    const overdrawActive = mech.overdraw && isStill;
    if (overdrawActive) {
      const ab0 = p.abilities[0];
      if (ab0.charges < ab0.maxCharges) {
        ab0.cooldownLeft = Math.max(0.05, ab0.cooldownLeft - 0.25);
      }
    }

    // Velocity Edge (Kensei Weapon Style): while moving, slashes streak with wind
    // (the damage / crit / width scaling itself is applied in StatResolver).
    const velocityActive = mech.velocityEdge && isMoving;
    if (velocityActive) {
      world.spawnParticleBurst(p.x, p.y, 22, 2, 0x7dd3fc, 30, 90, 1.5, 3, 0.1, 0.2, 40, 'spark', true);
      world.events.pushOnce('velocity_edge', p.x, p.y, 24);
    }

    // Stored Kinetic: a dash banks a guaranteed crit for the next slash.
    const kineticReady = mech.storedKinetic && p.kineticCritReady && world.weapon.kind === 'slash';
    let kineticSpent = false;

    // Blood Tether overcharge: full-HP Blood Orb pickups buff the next weapon attack (+50% dmg / +30% size per stack, max 3)
    const bloodStacks = p.bloodOverchargeStacks;
    if (bloodStacks > 0) {
      p.bloodOverchargeStacks = 0;
      world.spawnRingParticle(p.x, p.y, 20, 14, 58 + bloodStacks * 14, 0xf43f5e, 0.24, true);
      world.spawnParticleBurst(p.x, p.y, 24, 6 + bloodStacks * 3, 0xfb7185, 70, 220, 2, 4.5, 0.14, 0.28, 90, 'spark', true);
      world.events.push('blood_overcharge_release', p.x, p.y, 24, Math.cos(aimAngle), Math.sin(aimAngle), bloodStacks, 0xf43f5e);
      world.addShake(2.6 + bloodStacks * 1.1, Math.cos(aimAngle), Math.sin(aimAngle));
      world.addHitStop(0.016);
    }
    const bloodDmgMult = 1 + BLOOD_OVERCHARGE_DMG_PER_STACK * bloodStacks;
    const bloodSizeMult = 1 + BLOOD_OVERCHARGE_SIZE_PER_STACK * bloodStacks;

    const count = stats.projectileCount;
    const spread = stats.spreadAngle;
    for (let i = 0; i < count; i++) {
      const offset = count > 1 ? (i - (count - 1) * 0.5) * spread : 0;
      const proj = this.fireWeaponProjectile(world, p.x, p.y, 26, aimAngle + offset, i, false, false);
      if (!proj) continue;
      if (bloodStacks > 0) {
        proj.damage *= bloodDmgMult;
        proj.scale *= bloodSizeMult;
        proj.radius *= bloodSizeMult;
        proj.color = 0xf43f5e;
        proj.coreColor = 0xffe4e6;
      }
      if (kineticReady && !kineticSpent) {
        kineticSpent = true;
        p.kineticCritReady = false;
        proj.damage *= 1.5;
        proj.critChance = 1;
        proj.color = 0xfef08a;
        world.spawnRingParticle(p.x, p.y, 22, 10, 52, 0xfef08a, 0.2, true);
      }
      if (cashoutActive) {
        proj.damage *= cashoutMult;
        proj.critChance = 1;
        proj.scale *= 1.45;
        proj.radius *= 1.45;
        proj.pierceLeft += 2;
        proj.color = 0xfef08a;
      }
      if (overdrawActive) {
        proj.pierceLeft += 2;
      }

      // Folding Mirror Silhouette: mimics 100% of your weapon attacks from an opposite angle!
      for (let mi = 0; mi < world.activeMirrorSilhouetteCount; mi++) {
        const m = world.mirrorSilhouettes[mi]!;
        if (!m.active) continue;
        m.attackPoseTimer = world.weapon.animation.attackDuration;
        m.angle = proj.angle + Math.PI;
        const mirrorShot = this.fireWeaponProjectile(
          world,
          m.x,
          m.y,
          26,
          proj.angle + Math.PI,
          i,
          true,
          false,
          {
            damage: proj.damage * m.damageMult,
            area: proj.scale,
            radius: proj.radius,
            speed: proj.speed,
            life: proj.maxLife,
            knockbackXY: proj.knockbackXY * 0.8,
            knockbackZ: proj.knockbackZ * 0.8,
            pierce: Math.max(1, Math.round(proj.pierceLeft)),
            critChance: proj.critChance,
            critMultiplier: proj.critMultiplier,
            color: 0xe2e8f0,
            coreColor: 0x38bdf8,
          },
        );
        if (mirrorShot) {
          mirrorShot.alpha = 0.88;
        }
      }
    }

    // Volley Cadence (Yumi Weapon Style): every 3rd bow shot automatically fans 2 extra angled arrows (3 at rank 2)
    if (mech.volleyCadence && world.weapon.kind === 'arrow' && p.attackCounter % 3 === 0) {
      this.spawnVolleyArrow(world, -0.17, 0.65);
      this.spawnVolleyArrow(world, 0.17, 0.65);
      if (mech.volleyCadenceRank >= 2) this.spawnVolleyArrow(world, 0, 0.65);
    }

    // Momentum Sheathe (Kensei Weapon Mastery): every 4th slash spends a sliver of Momentum to fire a mini Tempest wave
    if (mech.momentumSheathe && world.weapon.kind === 'slash' && p.attackCounter % 4 === 0 && p.momentum >= 0.15) {
      p.momentum = Math.max(0, p.momentum - 0.12);
      const r = 135;
      world.spawnRingParticle(p.x, p.y, 18, 16, r, 0xf43f5e, 0.28, true);
      const cnt = world.spatialHash.queryRadius(p.x, p.y, r, world.queryScratch);
      for (let h = 0; h < cnt; h++) {
        const e = world.queryScratch[h]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        const dmg = Math.round(stats.damage * 1.15);
        e.hp -= dmg;
        e.hitFlashTimer = 0.05;
        world.acquireDamageNumber(e.x, e.y, e.z + 32, dmg, false, false, false);
        if (e.hp <= 0) {
          this.hooks.runOnKill(world, null, e, 'ability', false, dmg, 1);
          e.state = 'dying';
          e.deathTimer = 0.55;
        }
      }
    }
  }
}
