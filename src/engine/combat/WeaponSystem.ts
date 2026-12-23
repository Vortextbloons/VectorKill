import type { DamageSystem } from './DamageSystem';
import { BLOOD_OVERCHARGE_DMG_PER_STACK, BLOOD_OVERCHARGE_SIZE_PER_STACK } from '../../data/items';
import type { AbilityProjectileOptions } from '../../data/abilities';
import type { MutationHookContext } from '../../data/mutations';
import type { Projectile } from '../../data/types';
import type {
  WeaponCombatPort,
  WeaponFireContext,
  WeaponShadowEchoContext,
  WeaponUpdateContext,
} from '../../data/weaponBehavior';
import { MAX_PROJ_HIT_IDS, type World } from '../world/World';
import type { CombatHooks } from './CombatHooks';
import { recordShadowEchoAction } from './mechanics/shadowEcho';

export class WeaponSystem {
  private echoCoefficient = 0.5;
  private activeWorld: World | null = null;
  private readonly updateCtx: WeaponUpdateContext;
  private readonly fireCtx: WeaponFireContext;
  private readonly shadowCtx: WeaponShadowEchoContext;

  constructor(
    private readonly hooks: CombatHooks,
    private readonly damage: DamageSystem,
  ) {
    const port: WeaponCombatPort = {
      fireProjectile: (
        x: number,
        y: number,
        z: number,
        angle: number,
        swingIndex: number,
        isEcho = false,
        isAbility = false,
        override?: AbilityProjectileOptions,
        ray = false,
      ) => this.fireWeaponProjectile(this.activeWorld!, x, y, z, angle, swingIndex, isEcho, isAbility, override, ray),
      spawnVolleyArrow: (angleOffset: number, damageMult: number) =>
        this.spawnVolleyArrow(this.activeWorld!, angleOffset, damageMult),
      applyDamage: (
        req: Parameters<DamageSystem['applyDamage']>[1],
        proj?: Projectile | null,
        out?: Parameters<DamageSystem['applyDamage']>[3],
      ) => this.damage.applyDamage(this.activeWorld ?? (this.updateCtx.world as World), req, proj ?? null, out),
      dealRadialBurst: (
        x: number,
        y: number,
        radius: number,
        damage: number,
        color: number,
        excludeId = -1,
        kbXY?: number,
        kbZ?: number,
        skipRing?: boolean,
        procCoeff?: number,
      ) =>
        this.damage.dealRadialBurst(
          this.activeWorld ?? (this.updateCtx.world as World),
          x,
          y,
          radius,
          damage,
          color,
          excludeId,
          kbXY,
          kbZ,
          skipRing,
          'radial_burst',
          procCoeff,
        ),
      clearSwing: (projId: number) => this.damage.clearSwing(projId),
      commitAttack: (angle: number) => this.commitAttack(this.activeWorld!, angle),
    };
    this.updateCtx = { ...port, world: null!, dt: 0 };
    this.fireCtx = { ...port, world: null!, angle: 0, bloodStacks: 0, bloodDmgMult: 1, bloodSizeMult: 1 };
    this.shadowCtx = {
      ...port,
      world: null!,
      x: 0,
      y: 0,
      z: 24,
      angle: 0,
      damage: 0,
      areaMult: 1,
      critChance: 0,
      critMultiplier: 1,
      procCoeff: 0.45,
      color: 0xa5b4fc,
      coreColor: 0xe0e7ff,
    };
  }

  /**
   * Fires a Shadow Echo ghost's weapon action. Weapon-specific ghosts override
   * through `WeaponBehavior.onShadowEcho`; the generic fallback is a single
   * 65%/echo arrow-like shot.
   */
  runShadowEcho(
    world: World,
    x: number,
    y: number,
    angle: number,
    damage: number,
    areaMult: number,
    syncCrit: boolean,
  ): void {
    const prevWorld = this.activeWorld;
    this.activeWorld = world;
    try {
      const stats = world.computedWeaponStats;
      const ctx = this.shadowCtx;
      ctx.world = world;
      ctx.x = x;
      ctx.y = y;
      ctx.z = 24;
      ctx.angle = angle;
      ctx.damage = damage;
      ctx.areaMult = areaMult;
      ctx.critChance = syncCrit ? 1 : stats.critChance;
      ctx.critMultiplier = stats.critMultiplier;
      ctx.procCoeff = 0.45;
      ctx.color = 0xa5b4fc;
      ctx.coreColor = world.weaponBehavior.onShadowEcho ? 0xe0e7ff : 0xffffff;
      if (world.weaponBehavior.onShadowEcho) {
        world.weaponBehavior.onShadowEcho(ctx);
        return;
      }
      const proj = this.fireWeaponProjectile(world, x, y, 24, angle, 0, true, false, {
        damage,
        area: stats.area * 1.05 * areaMult,
        radius: world.weapon.projectile.radius * stats.area * areaMult,
        speed: stats.projectileSpeed,
        life: stats.duration,
        knockbackXY: stats.knockbackXY * 0.8,
        knockbackZ: stats.knockbackZ * 0.8,
        pierce: Math.max(2, stats.pierce),
        critChance: ctx.critChance,
        critMultiplier: stats.critMultiplier,
        procCoeff: 0.45,
        color: 0xa5b4fc,
        coreColor: 0xffffff,
      });
      if (proj) proj.alpha = 0.85;
    } finally {
      this.activeWorld = prevWorld;
    }
  }

  /** Spends stored Blood Tether overcharge stacks and emits release VFX/SFX once per committed attack. */
  private commitAttack(world: World, angle: number): number {
    const p = world.player;
    world.relics.commit(world, this.damage);
    world.ordnance.onAttack(world, angle);
    const stacks = p.bloodOverchargeStacks;
    if (stacks <= 0) return 0;
    p.bloodOverchargeStacks = 0;
    world.spawnRingParticle(p.x, p.y, 20, 14, 58 + stacks * 14, 0xf43f5e, 0.24, true);
    world.spawnParticleBurst(p.x, p.y, 24, 6 + stacks * 3, 0xfb7185, 70, 220, 2, 4.5, 0.14, 0.28, 90, 'spark', true);
    world.events.push('blood_overcharge_release', p.x, p.y, 24, Math.cos(angle), Math.sin(angle), stacks, 0xf43f5e);
    world.addShake(2.6 + stacks * 1.1, Math.cos(angle), Math.sin(angle));
    world.addHitStop(0.016);
    return stacks;
  }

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
    child.procCoeff = parent.procCoeff * 0.4;
    child.vacuumMode = parent.vacuumMode;
    child.impactPopMode = parent.impactPopMode;
    child.swingIndex = parent.swingIndex;
    child.attackId = parent.attackId;
    for (let i = 0; i < parent.tags.length; i++) child.tags.push(parent.tags[i]!);
    if (!child.tags.includes('split')) child.tags.push('split');
    for (let i = 0; i < parent.hitCount && i < MAX_PROJ_HIT_IDS; i++) {
      child.hitIds[i] = parent.hitIds[i]!;
      child.hitCount++;
    }
  }

  spawnPrismShard(
    world: World,
    x: number,
    y: number,
    z: number,
    excludeId: number,
    damage: number,
    procCoeff = 1,
    color = 0xe879f9,
  ): Projectile | null {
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
    if (!target) return null;
    const child = world.acquireProjectile();
    if (!child) return null;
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
    child.color = color;
    child.coreColor = 0xffffff;
    child.alpha = 0.96;
    child.isSplitChild = true;
    child.attackId = world.player.attackCounter;
    child.procCoeff = procCoeff;
    child.hitIds[0] = excludeId;
    child.hitCount = 1;
    world.spawnRingParticle(x, y, z, 4, 24, color, 0.18, true);
    world.spawnParticleBurst(x, y, z, 6, color, 55, 175, 1.6, 3.4, 0.1, 0.22, 40, 'shard', true);
    world.events.pushOnce('prism_shard', x, y, z);
    return child;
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
    procCoeff = 1,
  ): void {
    // One Soul Reaper bolt in flight at a time: extra overkill kills (multi-kill
    // fans) never spawn a second one until it expires or pierces out. A spent
    // bolt (life <= 0, set when it kills and hands off to its chain successor)
    // doesn't count, so bolt kills still chain — one live bolt at any moment.
    for (let i = 0; i < world.activeProjectileCount; i++) {
      const p = world.projectiles[i]!;
      if (p.isOverkillBolt && p.life > 0) return;
    }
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
    // Inherits the player's current weapon crits exactly (base weapon + items/
    // mutations/passive bonuses in computedWeaponStats), for every damage source.
    child.critChance = world.computedWeaponStats.critChance;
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
    child.attackId = world.player.attackCounter;
    child.procCoeff = procCoeff;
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
  spawnHomingSpiritShard(world: World, x: number, y: number, z: number, damage: number, procCoeff = 1): boolean {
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
    child.critChance = stats.critChance;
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
    child.attackId = world.player.attackCounter;
    child.procCoeff = procCoeff;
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
    // Primary/ability shots carry full cascade strength; echo copies are child procs.
    proj.procCoeff = override?.procCoeff ?? (isEcho ? this.echoCoefficient : 1);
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
    // Every arrow from one committed volley shares this id, so per-attack effects (Spirit Loom) cap at one.
    proj.attackId = world.player.attackCounter;

    for (let i = 0; i < world.weapon.tags.length; i++) {
      proj.tags.push(world.weapon.tags[i]!);
    }
    if (isEcho) proj.tags.push('echo');

    // Recoil Surf (fan_reload): next non-echo shot becomes an empowered piercing slug!
    if (!isEcho && !isAbility && world.player.recoilSurfReady) {
      world.player.recoilSurfReady = false;
      const surfStacks = Math.max(1, world.getMutationStacks('fan_reload'));
      proj.isSurfSlug = true;
      proj.damage *= 1.45 + (surfStacks - 1) * 0.2;
      proj.pierceLeft += 4;
      proj.speed *= 1.35;
      proj.vx = Math.cos(proj.angle) * proj.speed;
      proj.vy = Math.sin(proj.angle) * proj.speed;
      proj.scale *= 1.35;
      proj.radius *= 1.25;
      proj.color = 0xfef08a;
      proj.coreColor = 0xffffff;
      world.spawnRingParticle(proj.x, proj.y, proj.z, 8, 42, 0xfef08a, 0.2, true);
    }

    this.hooks.runOnFire(world, proj);
    world.relics.fire(proj);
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
    const behavior = world.weaponBehavior;
    const prevWorld = this.activeWorld;
    this.activeWorld = world;
    try {
      const relics = world.relics;
      const copies = relics.echoCount;
      for (let i = 0; i < copies; i++) {
        const { angle, coefficient } = relics.takeEcho();
        this.echoCoefficient = coefficient;
        if (behavior.onEcho) behavior.onEcho(world, this.fireCtx, angle, 0.65);
        else {
          const shot = this.fireWeaponProjectile(world, p.x, p.y, 26, angle, 0, true);
          if (shot) {
            shot.damage *= 0.65;
            shot.color = 0xc4b5fd;
          }
        }
      }
      this.echoCoefficient = 0.5;
      if (behavior.onUpdate) {
        this.updateCtx.world = world;
        this.updateCtx.dt = dt;
        behavior.onUpdate(this.updateCtx);
      }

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

      if (world.activeMutations.length) world.arts.update(world, this.damage, this, dt);

      // Pause auto-fire while standing still to charge a heavy ability shot
      if (p.chargeTimer > 0) return;

      p.weaponCooldownTimer -= dt;
      if (p.weaponCooldownTimer > 0) return;

      const reach = behavior.reach?.(world) ?? stats.range;
      const nearest = world.arts.target(world, p.x, p.y, reach);
      if (behavior.requiresTargetInRange && (!nearest || p.dashTimer > 0)) return;

      let aimAngle = p.facingAngle;
      if (nearest) {
        aimAngle = Math.atan2(nearest.y - p.y, nearest.x - p.x);
        p.facingX = Math.cos(aimAngle);
        p.facingY = Math.sin(aimAngle);
        p.facingAngle = aimAngle;
      }

      p.weaponCooldownTimer = stats.cooldown;
      p.attackPoseTimer = world.weapon.animation.attackDuration;
      p.attackPoseAngle = aimAngle;

      // Deferred windup weapons commit attackCounter and Blood Overcharge when the strike delivers.
      let bloodStacks = 0;
      if (!behavior.defersAttackCommit) {
        p.attackCounter++;
        bloodStacks = this.commitAttack(world, aimAngle);
      }

      this.fireCtx.world = world;
      this.fireCtx.angle = aimAngle;
      this.fireCtx.bloodStacks = bloodStacks;
      this.fireCtx.bloodDmgMult = 1 + BLOOD_OVERCHARGE_DMG_PER_STACK * bloodStacks;
      this.fireCtx.bloodSizeMult = 1 + BLOOD_OVERCHARGE_SIZE_PER_STACK * bloodStacks;
      behavior.onFire(this.fireCtx);
      recordShadowEchoAction(world, 'weapon', aimAngle);
    } finally {
      this.echoCoefficient = 0.5;
      world.relics.roll = 0;
      this.activeWorld = prevWorld;
    }
  }
}
