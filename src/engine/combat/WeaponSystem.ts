import type { AbilityProjectileOptions } from '../../data/abilities';
import type { MutationHookContext } from '../../data/mutations';
import type { Projectile } from '../../data/types';
import { MAX_PROJ_HIT_IDS, type World } from '../world/World';
import type { CombatHooks } from './CombatHooks';

export class WeaponSystem {
  constructor(private readonly hooks: CombatHooks) {}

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
    child.color = parent.vacuumMode ? 0xc084fc : parent.frostMode ? 0x67e8f9 : 0xfacc15;
    child.coreColor = 0xfefce8;
    child.alpha = 0.95;
    child.isSplitChild = true;
    child.hasSplit = true;
    child.vacuumMode = parent.vacuumMode;
    child.frostMode = parent.frostMode;
    child.impactPopMode = parent.impactPopMode;
    child.swingIndex = parent.swingIndex;
    for (let i = 0; i < parent.tags.length; i++) child.tags.push(parent.tags[i]!);
    if (!child.tags.includes('split')) child.tags.push('split');
    for (let i = 0; i < parent.hitCount && i < MAX_PROJ_HIT_IDS; i++) {
      child.hitIds[i] = parent.hitIds[i]!;
      child.hitCount++;
    }
  }

  spawnCrossCut(world: World, parent: Projectile, x: number, y: number, damageMult: number): void {
    const base = parent.angle;
    world.spawnSlashLine(x, y, 26, base + Math.PI * 0.5, 48, 0xf472b6, 0.2);
    world.spawnSlashLine(x, y, 26, base - Math.PI * 0.5, 48, 0xf472b6, 0.2);
    world.events.push('cross_cut', x, y, 24, Math.cos(base), Math.sin(base), 1, 0xf472b6);
    for (const offset of [-Math.PI * 0.5, Math.PI * 0.5]) {
      const child = world.acquireProjectile();
      if (!child) break;
      const ang = base + offset;
      child.kind = parent.kind;
      child.x = x;
      child.y = y;
      child.z = parent.z;
      child.startX = x;
      child.startY = y;
      child.angle = ang;
      child.baseAngle = ang;
      child.speed = parent.speed * 1.1;
      child.vx = Math.cos(ang) * child.speed;
      child.vy = Math.sin(ang) * child.speed;
      child.scale = parent.scale * 0.78;
      child.radius = parent.radius * 0.78;
      child.collisionScale = parent.collisionScale;
      child.trailInterval = parent.trailInterval;
      child.arcWidth = parent.arcWidth * 0.85;
      child.damage = parent.damage * damageMult;
      child.critChance = parent.critChance;
      child.critMultiplier = parent.critMultiplier;
      child.knockbackXY = parent.knockbackXY * 0.65;
      child.knockbackZ = parent.knockbackZ * 0.65;
      child.pierceLeft = Math.max(2, parent.pierceLeft);
      child.maxLife = parent.maxLife * 0.78;
      child.life = child.maxLife;
      child.color = 0xf472b6;
      child.coreColor = 0xfdf2f8;
      child.alpha = 0.94;
      child.isSplitChild = true;
      child.hasSplit = true;
      child.frostMode = parent.frostMode;
      child.vacuumMode = parent.vacuumMode;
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
    this.fireWeaponProjectile(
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
  }

  spawnEchoAttack(world: World, damageMult: number): void {
    const stats = world.computedWeaponStats;
    const prof = world.weapon.projectile;
    this.fireWeaponProjectile(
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

    // Pause auto-fire while standing still to charge a heavy ability shot
    if (p.chargeTimer > 0) return;

    p.weaponCooldownTimer -= dt;
    if (p.weaponCooldownTimer > 0) return;

    const nearest = world.spatialHash.queryNearest(p.x, p.y, stats.range);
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
    const isStill = p.standStillTimer >= 0.18;

    // Iaido Rhythm (Kensei Weapon Keystone): brief pause charges next slash into a massive crit wave & refunds Gale Step
    let iaidoActive = false;
    if (mech.iaidoRhythm && p.standStillTimer >= 0.55) {
      iaidoActive = true;
      p.standStillTimer = 0;
      const ab0 = p.abilities[0];
      if (ab0.charges < ab0.maxCharges) {
        ab0.cooldownLeft = Math.max(0.05, ab0.cooldownLeft - 1.0);
      }
      world.spawnRingParticle(p.x, p.y, 20, 12, 95, 0x38bdf8, 0.28, true);
    }

    // Overdraw (Yumi Weapon Mastery): standing still adds +2 pierce & shaves 0.25s off Piercing Dawn CD
    const overdrawActive = mech.overdraw && isStill;
    if (overdrawActive) {
      const ab0 = p.abilities[0];
      if (ab0.charges < ab0.maxCharges) {
        ab0.cooldownLeft = Math.max(0.05, ab0.cooldownLeft - 0.25);
      }
    }

    // Slipstream Blade (Kensei Weapon Style): moving fires faster, longer crescent lances
    const slipBoost = mech.slipstreamBlade && isMoving;

    const count = stats.projectileCount;
    const spread = stats.spreadAngle;
    for (let i = 0; i < count; i++) {
      const offset = count > 1 ? (i - (count - 1) * 0.5) * spread : 0;
      const proj = this.fireWeaponProjectile(world, p.x, p.y, 26, aimAngle + offset, i, false, false);
      if (!proj) continue;
      if (iaidoActive) {
        proj.damage *= 2.1;
        proj.critChance = 1;
        proj.scale *= 1.45;
        proj.radius *= 1.45;
        proj.color = 0xfef08a;
      }
      if (slipBoost) {
        proj.speed *= 1.32;
        proj.vx = Math.cos(proj.angle) * proj.speed;
        proj.vy = Math.sin(proj.angle) * proj.speed;
        proj.maxLife *= 1.32;
        proj.life = proj.maxLife;
      }
      if (overdrawActive) {
        proj.pierceLeft += 2;
      }
    }

    // Volley Cadence (Yumi Weapon Style): every 3rd bow shot automatically fans 2 extra angled arrows
    if (mech.volleyCadence && world.weapon.kind === 'arrow' && p.attackCounter % 3 === 0) {
      this.spawnVolleyArrow(world, -0.17, 0.65);
      this.spawnVolleyArrow(world, 0.17, 0.65);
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
