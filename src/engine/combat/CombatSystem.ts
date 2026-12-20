import type { DamageSource, Enemy, EnemyDeathKind, Projectile, StormCoil, TimeGhost } from '../../data/types';
import { getAbilityBehavior } from '../../data/abilities';
import type { World } from '../world/World';
import { AbilitySystem } from './AbilitySystem';
import { CombatHooks } from './CombatHooks';
import { DamageSystem } from './DamageSystem';
import { DeathSystem } from './DeathSystem';
import { EnemyAttackSystem } from './EnemyAttackSystem';
import { ProjectileSystem } from './ProjectileSystem';
import { applySlowEffect, StatusEffectSystem } from './StatusEffectSystem';
import { WeaponSystem } from './WeaponSystem';

/**
 * Lightweight coordinator owning the modular combat subsystems.
 * Binds hook delegate callbacks once so hot combat paths stay zero-allocation.
 */
export class CombatSystem {
  readonly hooks = new CombatHooks();
  readonly statuses = new StatusEffectSystem();
  readonly deaths: DeathSystem;
  readonly damage: DamageSystem;
  readonly weapons: WeaponSystem;
  readonly projectiles: ProjectileSystem;
  readonly abilities: AbilitySystem;
  readonly enemyAttacks: EnemyAttackSystem;

  private activeWorld: World | null = null;

  constructor() {
    this.deaths = new DeathSystem(this.hooks);
    this.damage = new DamageSystem(this.hooks, this.deaths);
    this.damage.bindStatuses(this.statuses);
    this.weapons = new WeaponSystem(this.hooks, this.damage);
    this.projectiles = new ProjectileSystem(this.hooks, this.damage, this.weapons);
    this.abilities = new AbilitySystem(this.hooks, this.damage, this.weapons);
    this.enemyAttacks = new EnemyAttackSystem(this.damage);

    const handleCoilArc = (w: World, coil: StormCoil, fromX: number, fromY: number, fromZ: number): void => {
      this.triggerStormCoil(w, coil, fromX, fromY, fromZ);
    };
    this.damage.bindCoilArcHandler(handleCoilArc);
    this.projectiles.bindCoilArcHandler(handleCoilArc);
    this.projectiles.bindDawnLanceExpireHandler((w) => this.executeDawnLancePull(w));

    this.hooks.bindDelegate({
      spawnDelayedSlash: (opts) => {
        const w = this.resolveWorld();
        if (w) this.weapons.spawnDelayedSlash(w, opts);
      },
      spawnEmberBurst: (x, y, radius, damage) => {
        const w = this.resolveWorld();
        if (w) this.damage.dealRadialBurst(w, x, y, radius, damage, 0xf97316, -1, 140, 120);
      },
      spawnFrostBurst: (x, y, radius, damage, excludeId) => {
        const w = this.resolveWorld();
        if (!w) return;
        w.spawnRingParticle(x, y, 16, 10, radius, 0x67e8f9, 0.28, true);
        w.spawnParticleBurst(x, y, 18, 10, 0xbae6fd, 80, 240, 2, 5, 0.16, 0.34, 180, 'shard', true);
        w.events.push('frost_shatter', x, y, 18, 0, 0, 1, 0x67e8f9);
        this.damage.dealRadialBurst(w, x, y, radius, damage, 0x67e8f9, excludeId, 110, 75, true);
      },
      spawnPrismShard: (x, y, z, excludeId, damage) => {
        const w = this.resolveWorld();
        if (w) this.weapons.spawnPrismShard(w, x, y, z, excludeId, damage);
      },
      spawnOverkillBolt: (x, y, z, excludeId, damage, pierce) => {
        const w = this.resolveWorld();
        if (w) this.weapons.spawnOverkillBolt(w, x, y, z, excludeId, damage, pierce);
      },
      applySlow: (enemy, duration) => {
        applySlowEffect(enemy, duration);
      },
      markEnemy: (enemy, duration) => this.statuses.markEnemy(enemy, duration),
      bounceMark: (source, dirX, dirY, duration) => {
        const w = this.resolveWorld();
        if (w) this.statuses.bounceMark(w, source, dirX, dirY, duration);
      },
      emitVacuumPulse: (x, y, z, radius) => {
        const w = this.resolveWorld();
        if (!w) return;
        w.spawnRingParticle(x, y, z, radius, 6, 0xc084fc, 0.22, true);
        w.events.push('vacuum_pulse', x, y, z, 0, 0, 1, 0xa855f7);
      },
      triggerShockwave: (x, y, radius, damage, color, eraseOrbs, slowDur, kbXY, kbZ) => {
        const w = this.resolveWorld();
        if (!w) return;
        w.spawnRingParticle(x, y, 16, 12, radius, color, 0.3, true);
        if (eraseOrbs && w.activeEnemyProjectileCount > 0) {
          const rSq = radius * radius;
          let epIdx = 0;
          while (epIdx < w.activeEnemyProjectileCount) {
            const ep = w.enemyProjectiles[epIdx]!;
            const dx = ep.x - x;
            const dy = ep.y - y;
            if (dx * dx + dy * dy <= rSq) {
              w.spawnParticleBurst(ep.x, ep.y, ep.z, 4, color, 50, 150, 1.5, 3, 0.1, 0.2, 40, 'spark', true);
              w.releaseEnemyProjectile(epIdx);
              continue;
            }
            epIdx++;
          }
        }
        if (slowDur > 0) {
          const sCnt = w.spatialHash.queryRadius(x, y, radius, w.queryScratch);
          for (let i = 0; i < sCnt; i++) {
            const e = w.queryScratch[i]!;
            if (e.state === 'alive') applySlowEffect(e, slowDur);
          }
        }
        this.damage.dealRadialBurst(w, x, y, radius, damage, color, -1, kbXY, kbZ, true, 'radial_burst');
      },
      triggerChainLightning: (x, y, z, excludeId, damage, bounces) => {
        const w = this.resolveWorld();
        if (w) this.damage.chainLightning(w, x, y, z, excludeId, damage, bounces);
      },
      applyBleed: (enemy, dps, duration, stackBonus) =>
        this.statuses.applyBleed(enemy, dps, duration, stackBonus),
      applyBurn: (enemy, dps, duration) =>
        this.statuses.applyBurn(enemy, dps, duration),
      refreshNearbyBurns: (x, y, radius, duration, excludeId) => {
        const w = this.resolveWorld();
        if (w) this.statuses.refreshNearbyBurns(w, x, y, radius, duration, excludeId);
      },
      triggerGravityPull: (x, y, radius, strength, projectileStall = 0) => {
        const w = this.resolveWorld();
        if (!w) return;
        w.spawnRingParticle(x, y, 16, radius, 18, 0xa855f7, 0.36, true);
        w.events.push('rift_pull', x, y, 18, 0, 0, 1.3, 0xa855f7);
        const cnt = w.spatialHash.queryRadius(x, y, radius, w.queryScratch);
        for (let i = 0; i < cnt; i++) {
          const e = w.queryScratch[i]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          const dx = x - e.x;
          const dy = y - e.y;
          const d = Math.hypot(dx, dy) || 1;
          const resist = 1 - e.displacementResist;
          e.vx += (dx / d) * strength * resist;
          e.vy += (dy / d) * strength * resist;
        }
        if (projectileStall > 0) {
          const rSq = radius * radius;
          for (let i = 0; i < w.activeEnemyProjectileCount; i++) {
            const ep = w.enemyProjectiles[i]!;
            const dx = ep.x - x;
            const dy = ep.y - y;
            if (dx * dx + dy * dy > rSq) continue;
            ep.stallTimer = Math.max(ep.stallTimer, projectileStall);
            w.spawnParticleBurst(ep.x, ep.y, ep.z + 6, 5, 0xc084fc, 30, 110, 1.5, 3, 0.12, 0.24, 60, 'spark', true);
          }
        }
      },
      plantStormCoil: (x, y, duration, maxActive, blastRadius, damage) => {
        const w = this.resolveWorld();
        if (!w) return;
        const coil = w.acquireStormCoil(maxActive);
        coil.x = x;
        coil.y = y;
        coil.life = duration;
        coil.maxLife = duration;
        coil.blastRadius = blastRadius;
        coil.damage = damage;
        coil.hitRadius = 58;
        coil.dropZ = 42;
        coil.triggerCooldown = 0;
        coil.pulseFlashTimer = 0.28;
        w.spawnRingParticle(x, y, 8, 12, 54, 0x38bdf8, 0.26, true);
        w.spawnParticleBurst(x, y, 22, 10, 0x7dd3fc, 60, 190, 2, 4.2, 0.14, 0.3, 120, 'spark', true);
        w.events.push('coil_plant', x, y, 16, 0, 0, 1, 0x38bdf8);
      },
      spawnBloodOrb: (x, y, z, healAmount) => {
        const w = this.resolveWorld();
        if (!w) return;
        const orb = w.acquireBloodOrb();
        const ang = Math.random() * Math.PI * 2;
        const spd = 65 + Math.random() * 80;
        orb.x = x;
        orb.y = y;
        orb.z = Math.max(12, z);
        orb.vx = Math.cos(ang) * spd;
        orb.vy = Math.sin(ang) * spd;
        orb.vz = 155 + Math.random() * 65;
        orb.healAmount = healAmount;
        orb.life = 10;
        orb.maxLife = 10;
        w.spawnParticleBurst(x, y, z, 5, 0xf43f5e, 45, 130, 1.8, 3.6, 0.12, 0.26, 90, 'ember', true);
        w.events.pushOnce('blood_orb_drop', x, y, z);
      },
      spawnTimeGhost: (slot, delay, powerMult, slowRadius, slowDuration, slowStrength) => {
        const w = this.resolveWorld();
        if (!w) return;
        const p = w.player;
        const abCfg = w.character.abilities[slot];
        if (!abCfg) return;
        const ghost = w.acquireTimeGhost();
        ghost.x = p.x;
        ghost.y = p.y;
        ghost.angle = p.facingAngle;
        ghost.abilityKind = abCfg.kind;
        ghost.slot = slot;
        ghost.timer = delay;
        ghost.duration = delay;
        ghost.powerMult = powerMult;
        ghost.slowRadius = slowRadius;
        const cnt = w.spatialHash.queryRadius(p.x, p.y, slowRadius, w.queryScratch);
        for (let i = 0; i < cnt; i++) {
          const e = w.queryScratch[i]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          applySlowEffect(e, slowDuration, slowStrength);
        }
        const rSq = slowRadius * slowRadius;
        for (let i = 0; i < w.activeEnemyProjectileCount; i++) {
          const ep = w.enemyProjectiles[i]!;
          const dx = ep.x - p.x;
          const dy = ep.y - p.y;
          if (dx * dx + dy * dy <= rSq) {
            ep.slowTimer = Math.max(ep.slowTimer, slowDuration);
            ep.slowMult = Math.min(ep.slowMult, 1 - slowStrength);
          }
        }
        w.spawnRingParticle(p.x, p.y, 12, 16, slowRadius, 0xfbbf24, 0.42, true);
        w.spawnRingParticle(p.x, p.y, 16, 12, slowRadius * 0.6, 0x38bdf8, 0.3, true);
        w.spawnParticleBurst(p.x, p.y, 24, 10, 0xfef08a, 50, 180, 2, 4, 0.16, 0.34, 60, 'spark', true);
        w.events.push('time_ghost_spawn', p.x, p.y, 24, 0, 0, 1, 0xfbbf24);
      },
      unfoldMirror: (duration, damageMult, reflectMult) => {
        const w = this.resolveWorld();
        if (!w) return;
        const p = w.player;
        const mirror = w.acquireMirrorSilhouette(1);
        const opp = p.facingAngle + Math.PI;
        mirror.x = p.x + Math.cos(opp) * 96;
        mirror.y = p.y + Math.sin(opp) * 96;
        mirror.angle = opp;
        mirror.life = duration;
        mirror.maxLife = duration;
        mirror.damageMult = damageMult;
        mirror.reflectMult = reflectMult;
        mirror.flashTimer = 0.28;
        w.spawnRingParticle(mirror.x, mirror.y, 18, 8, 56, 0xe2e8f0, 0.28, true);
        w.spawnParticleBurst(mirror.x, mirror.y, 24, 12, 0x38bdf8, 70, 210, 2, 4.5, 0.16, 0.34, 70, 'shard', true);
        w.events.push('mirror_unfold', mirror.x, mirror.y, 24, 0, 0, 1, 0xe2e8f0);
      },
      markBountyTarget: (duration) => {
        const w = this.resolveWorld();
        if (!w) return;
        const cnt = w.spatialHash.queryRadius(w.player.x, w.player.y, 880, w.queryScratch);
        let best: Enemy | null = null;
        let bestHp = -1;
        for (let i = 0; i < cnt; i++) {
          const e = w.queryScratch[i]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          if (e.hp > bestHp) {
            bestHp = e.hp;
            best = e;
          }
        }
        if (!best) return;
        // Clear any stale bounty mark so only the new highest-HP mark shines.
        for (let i = 0; i < w.activeEnemyCount; i++) {
          const e = w.enemies[i]!;
          if (e.bountyTimer > 0) e.bountyTimer = 0;
        }
        best.bountyTimer = duration;
        w.spawnRingParticle(best.x, best.y, best.z + 18, 52, 16, 0xfbbf24, 0.34, true);
        w.spawnParticleBurst(best.x, best.y, best.z + 28, 10, 0xfbbf24, 55, 165, 2, 4.2, 0.16, 0.32, 80, 'spark', true);
        w.events.push('bounty_mark', best.x, best.y, best.z + 24, 0, 0, 1, 0xfbbf24);
      },
      triggerShatterExplosion: (x, y, radius, damage, excludeId, sound) => {
        const w = this.resolveWorld();
        if (!w) return;
        w.events.pushOnce(sound, x, y);
        this.damage.dealRadialBurst(w, x, y, radius, damage, 0xfb923c, excludeId, 175, 110);
      },
      triggerStaticShock: (x, y, radius, damage) => {
        const w = this.resolveWorld();
        if (!w) return;
        w.events.push('static_release', x, y, 20, 0, 0, 1.3, 0x38bdf8);
        this.damage.dealRadialBurst(w, x, y, radius, damage, 0x38bdf8, -1, 140, 100);
      },
      tryPhoenixRevive: (killsToRecharge, reviveRatio, blastRadius, blastDamage) => {
        const w = this.resolveWorld();
        return w ? this.damage.tryPhoenixRevive(w, killsToRecharge, reviveRatio, blastRadius, blastDamage) : false;
      },
    });
  }

  private readonly sweepHitIds = new Int32Array(128);
  private sweepHitCount = 0;

  reset(): void {
    this.hooks.reset();
    this.deaths.reset();
    this.damage.reset();
    this.abilities.reset();
    this.sweepHitCount = 0;
  }

  // Hook runs (runOnKill, runOnHit, ...) publish their world on CombatHooks, so delegates
  // resolve through it first â€” direct damage calls outside withWorld (bleed ticks, wall slams)
  // would otherwise see a null activeWorld.
  private resolveWorld(): World | null {
    return this.hooks.getWorld() ?? this.activeWorld;
  }

  private withWorld<T>(world: World, fn: () => T): T {
    return this.hooks.withWorld(world, () => {
      const prev = this.activeWorld;
      this.activeWorld = world;
      try {
        return fn();
      } finally {
        this.activeWorld = prev;
      }
    });
  }

  updateMoveHooks(world: World, dt: number, moveMagnitude: number): void {
    this.withWorld(world, () => this.hooks.runOnMove(world, dt, moveMagnitude));
  }

  updateAutoFire(world: World, dt: number): void {
    this.withWorld(world, () => this.weapons.updateAutoFire(world, dt));
  }

  updateProjectiles(world: World, dt: number): void {
    this.withWorld(world, () => this.projectiles.updateProjectiles(world, dt));
  }

  updateSkyArrows(world: World, dt: number): void {
    this.withWorld(world, () => this.projectiles.updateSkyArrows(world, dt));
  }

  triggerAbility(world: World, slot: 0 | 1): boolean {
    return this.withWorld(world, () => this.abilities.triggerAbility(world, slot));
  }

  handleDashHit(
    world: World,
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    isFinish: boolean,
  ): void {
    this.withWorld(world, () => this.abilities.handleDashStep(world, x, y, dirX, dirY, isFinish));
  }

  handleChargeStep(
    world: World,
    dt: number,
    progress: number,
    isRelease: boolean,
  ): void {
    this.withWorld(world, () => this.abilities.handleChargeStep(world, dt, progress, isRelease));
  }

  updateEnemyAttacksAndTelegraphs(world: World, dt: number): void {
    this.withWorld(world, () => this.enemyAttacks.updateEnemyAttacksAndTelegraphs(world, dt));
  }

  updateMapInteractions(
    world: World,
    dt: number,
    spawnAmbush: (x: number, y: number, count: number) => void,
  ): void {
    this.withWorld(world, () => this.enemyAttacks.updateMapInteractions(world, dt, spawnAmbush));
  }

  killEnemy(
    world: World,
    enemy: Enemy,
    dirX: number,
    dirY: number,
    fromPlayer: boolean,
    deathKind?: EnemyDeathKind,
    source: DamageSource = 'projectile',
    proj: Projectile | null = null,
    isCrit = false,
    damageDealt = 0,
  ): void {
    this.withWorld(world, () =>
      this.deaths.killEnemy(world, enemy, dirX, dirY, fromPlayer, deathKind, source, proj, isCrit, damageDealt),
    );
  }

  handleLandingAoe(world: World, enemy: Enemy): void {
    this.withWorld(world, () => this.damage.handleLandingAoe(world, enemy));
  }

  handleSkyImpact(world: World, enemy: Enemy, damage: number): void {
    this.withWorld(world, () => this.damage.handleSkyImpact(world, enemy, damage));
  }

  hurtPlayer(world: World, damage: number, fromX: number, fromY: number, launchVz = 0): boolean {
    return this.withWorld(world, () => this.damage.hurtPlayer(world, damage, fromX, fromY, launchVz));
  }

  /** Triggers a wide thunderclap around a planted Storm Coil (plus electric grid cross-arc if another coil is nearby). */
  triggerStormCoil(world: World, coil: StormCoil, fromX: number, fromY: number, fromZ: number): void {
    if (!coil.active || coil.triggerCooldown > 0) return;
    coil.triggerCooldown = 0.42;
    coil.pulseFlashTimer = 0.34;
    this.withWorld(world, () => {
      world.spawnLightningBolt(fromX, fromY, fromZ, coil.x, coil.y, 48, 0x7dd3fc, 0.2);
      world.spawnLightningBolt(coil.x, coil.y, 260, coil.x, coil.y, 48, 0x38bdf8, 0.2);
      world.spawnRingParticle(coil.x, coil.y, 10, 12, coil.blastRadius, 0x38bdf8, 0.32, true);
      world.spawnRingParticle(coil.x, coil.y, 14, 8, coil.blastRadius * 0.58, 0xe0f2fe, 0.22, true);
      world.spawnParticleBurst(coil.x, coil.y, 42, 14, 0x7dd3fc, 95, 290, 2, 4.8, 0.16, 0.34, 130, 'spark', true);
      world.spawnDecal(coil.x, coil.y, coil.blastRadius * 0.35, 0x0c192c, 'scorch', 6, 0.35);
      world.addShake(4.2, 0, -1);
      world.events.push('coil_thunderclap', coil.x, coil.y, 24, 0, 0, 1.2, 0x38bdf8);
      this.damage.dealRadialBurst(world, coil.x, coil.y, coil.blastRadius, coil.damage, 0x38bdf8, -1, 220, 145, true, 'chain_lightning');

      for (let i = 0; i < world.activeStormCoilCount; i++) {
        const other = world.stormCoils[i]!;
        if (!other.active || other.id === coil.id) continue;
        const dx = other.x - coil.x;
        const dy = other.y - coil.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 380 || dist < 10) continue;
        world.spawnLightningBolt(coil.x, coil.y, 44, other.x, other.y, 44, 0xe0f2fe, 0.22);
        const lineDmg = Math.max(12, Math.round(coil.damage * 0.6));
        const lenSq = dx * dx + dy * dy;
        const cnt = world.spatialHash.queryRadius((coil.x + other.x) * 0.5, (coil.y + other.y) * 0.5, dist * 0.5 + 36, world.queryScratch);
        for (let k = 0; k < cnt; k++) {
          const e = world.queryScratch[k]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          const t = Math.max(0, Math.min(1, ((e.x - coil.x) * dx + (e.y - coil.y) * dy) / lenSq));
          const px = coil.x + dx * t;
          const py = coil.y + dy * t;
          const dLine = Math.hypot(e.x - px, e.y - py);
          if (dLine <= e.radius + 26) {
            this.damage.applyDamage(world, {
              source: 'chain_lightning',
              target: e,
              baseDamage: lineDmg,
              dirX: e.x - px,
              dirY: e.y - py,
              fromPlayer: true,
              canCrit: false,
              knockbackXY: 90,
              knockbackZ: 70,
              color: 0x7dd3fc,
              applySourceModifiers: false,
              applyTargetModifiers: false,
              triggerOnHitHooks: false,
              triggerOnKillHooks: true,
              triggerPassiveHit: false,
              showDamageNumber: true,
            });
          }
        }
      }
    });
  }

  /** Ticks persistent active skill-mutation effects (Horizon Sweep, Curtain Barrage, Orbital Halo, Dawn Lance). */
  updateActiveSkillEffects(world: World, dt: number): void {
    const p = world.player;
    const stats = world.computedWeaponStats;

    // 1) Horizon Sweep: 75-degree sweeping scythe beam across the arena
    if (p.beamSweepTimer > 0) {
      if (p.beamSweepTimer === p.beamSweepDuration) {
        this.sweepHitCount = 0;
      }
      const prevFrac = 1 - p.beamSweepTimer / Math.max(0.01, p.beamSweepDuration);
      p.beamSweepTimer = Math.max(0, p.beamSweepTimer - dt);
      const nextFrac = 1 - p.beamSweepTimer / Math.max(0.01, p.beamSweepDuration);
      const prevAngle = p.beamSweepStartAngle + prevFrac * p.beamSweepArc;
      const curAngle = p.beamSweepStartAngle + nextFrac * p.beamSweepArc;
      p.beamSweepLastAngle = curAngle;

      const minA = Math.min(prevAngle, curAngle) - 0.1;
      const maxA = Math.max(prevAngle, curAngle) + 0.1;
      const sweepDirX = Math.cos(curAngle);
      const sweepDirY = Math.sin(curAngle);
      // Sideways knockback perpendicular to the beam in the direction of sweep
      const pushX = -sweepDirY;
      const pushY = sweepDirX;
      const range = p.beamSweepRange;
      const rangeSq = range * range;

      // Erase enemy projectiles inside the swept wedge
      let epIdx = 0;
      while (epIdx < world.activeEnemyProjectileCount) {
        const ep = world.enemyProjectiles[epIdx]!;
        const dx = ep.x - p.x;
        const dy = ep.y - p.y;
        const dSq = dx * dx + dy * dy;
        if (dSq <= rangeSq) {
          const ang = Math.atan2(dy, dx);
          let diff = ang - curAngle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          if (Math.abs(diff) <= Math.abs(curAngle - prevAngle) + 0.14) {
            world.spawnParticleBurst(ep.x, ep.y, ep.z, 5, 0x34d399, 60, 170, 1.8, 3.6, 0.12, 0.24, 40, 'spark', true);
            world.releaseEnemyProjectile(epIdx);
            continue;
          }
        }
        epIdx++;
      }

      // Sweep hits enemies once per beam cast, pushing them sideways
      const cnt = world.spatialHash.queryRadius(p.x, p.y, range + 28, world.queryScratch);
      this.withWorld(world, () => {
        for (let i = 0; i < cnt; i++) {
          const e = world.queryScratch[i]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          let seen = false;
          for (let h = 0; h < this.sweepHitCount; h++) {
            if (this.sweepHitIds[h] === e.id) {
              seen = true;
              break;
            }
          }
          if (seen) continue;
          const dx = e.x - p.x;
          const dy = e.y - p.y;
          const dSq = dx * dx + dy * dy;
          if (dSq > (range + e.radius) * (range + e.radius)) continue;
          const ang = Math.atan2(dy, dx);
          let diff = ang - (minA + maxA) * 0.5;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          if (Math.abs(diff) > (maxA - minA) * 0.5 + 0.12) continue;

          if (this.sweepHitCount < this.sweepHitIds.length) {
            this.sweepHitIds[this.sweepHitCount++] = e.id;
          }
          const res = this.damage.applyDamage(world, {
            source: 'ability',
            target: e,
            baseDamage: p.beamSweepDamage,
            dirX: pushX,
            dirY: pushY,
            fromPlayer: true,
            canCrit: true,
            critChance: Math.min(0.95, stats.critChance + 0.25),
            critMultiplier: stats.critMultiplier + 0.4,
            knockbackXY: 420,
            knockbackZ: 120,
            color: 0x10b981,
            coreColor: 0xfef9c3,
            applySourceModifiers: true,
            applyTargetModifiers: true,
            triggerOnHitHooks: false,
            triggerOnKillHooks: true,
            triggerPassiveHit: false,
            showDamageNumber: true,
            emitHitVfx: true,
            emitHitEvent: true,
          });
          if (p.dawnLancePending && res.applied) {
            p.dawnLanceLastX = e.x;
            p.dawnLanceLastY = e.y;
          }
          if (world.skillMechanics.tetherPin && e.pinStacks > 0 && e.state === 'alive') {
            this.damage.detonateTetherPin(world, e);
          }
        }
      });

      // Trailing sweep sparkle sparks
      if (Math.random() < dt * 45) {
        const d = 120 + Math.random() * (range - 120);
        world.spawnParticleBurst(p.x + sweepDirX * d, p.y + sweepDirY * d, 24, 1, 0x6ee7b7, 40, 120, 2, 4, 0.12, 0.24, 40, 'spark', true);
      }

      if (p.beamSweepTimer === 0 && p.dawnLancePending) {
        this.executeDawnLancePull(world);
      }
    }

    // 2) Curtain Barrage: wide rectangular marching wall of sky arrows for 3s
    if (p.curtainTimer > 0) {
      p.curtainTimer = Math.max(0, p.curtainTimer - dt);
      const marchSpeed = 165;
      p.curtainX += p.curtainDirX * marchSpeed * dt;
      p.curtainY += p.curtainDirY * marchSpeed * dt;
      // Keep marching wall inside arena bounds (clamp gently at edges)
      const maxX = world.map.halfWidth - 20;
      const maxY = world.map.halfHeight - 20;
      p.curtainX = Math.max(-maxX, Math.min(maxX, p.curtainX));
      p.curtainY = Math.max(-maxY, Math.min(maxY, p.curtainY));

      p.curtainTickTimer -= dt;
      if (p.curtainTickTimer <= 0) {
        p.curtainTickTimer = p.curtainTickInterval ?? 0.24;
        const perpX = -p.curtainDirY;
        const perpY = p.curtainDirX;
        const count = Math.max(7, Math.min(12, Math.round(p.curtainWidth / 90)));
        const halfW = p.curtainWidth * 0.5;
        for (let k = 0; k < count; k++) {
          const sa = world.acquireSkyArrow();
          if (!sa) break;
          const t = count > 1 ? k / (count - 1) - 0.5 : 0;
          const ox = perpX * t * p.curtainWidth;
          const oy = perpY * t * p.curtainWidth;
          sa.x = Math.max(-maxX, Math.min(maxX, p.curtainX + ox));
          sa.y = Math.max(-maxY, Math.min(maxY, p.curtainY + oy));
          sa.z = 560;
          sa.vz = -1680;
          sa.radius = 56;
          sa.damage = p.curtainDamage;
          sa.critChance = stats.critChance + 0.1;
          sa.critMultiplier = stats.critMultiplier;
          sa.isFinal = false;
          sa.color = p.curtainSlowDuration > 0 ? 0x67e8f9 : 0xfacc15;
          sa.delay = k * 0.015;
          sa.slowDuration = p.curtainSlowDuration;
          sa.burnDuration = 0;
          sa.implodePull = false;
        }
        // Herd enemies forward in the wall's march direction (toward arena walls and pillars)
        const herdCount = world.spatialHash.queryRadius(p.curtainX, p.curtainY, halfW + 70, world.queryScratch);
        for (let i = 0; i < herdCount; i++) {
          const e = world.queryScratch[i]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          const rx = e.x - p.curtainX;
          const ry = e.y - p.curtainY;
          const along = rx * p.curtainDirX + ry * p.curtainDirY;
          const across = rx * perpX + ry * perpY;
          if (Math.abs(along) <= 78 && Math.abs(across) <= halfW + e.radius) {
            const res = 1 - e.displacementResist;
            e.vx += p.curtainDirX * 360 * res;
            e.vy += p.curtainDirY * 360 * res;
            e.lastHitByPlayer = true;
          }
        }
      }
    }

    // 3) Orbital Halo: moving ring of sky arrows anchored at 220px around Yumi for 4.5s
    if (p.orbitalHaloTimer > 0) {
      p.orbitalHaloTimer = Math.max(0, p.orbitalHaloTimer - dt);
      p.orbitalHaloAngle += dt * 3.1;
      p.orbitalHaloTickTimer -= dt;
      if (p.orbitalHaloTickTimer <= 0) {
        p.orbitalHaloTickTimer = p.haloTickInterval ?? 0.22;
        const r = p.orbitalHaloRadius;
        const nodeCount = Math.max(2, p.haloNodeCount ?? 2);
        for (let k = 0; k < nodeCount; k++) {
          const sa = world.acquireSkyArrow();
          if (!sa) break;
          const a = p.orbitalHaloAngle + (k * Math.PI * 2) / nodeCount;
          sa.x = p.x + Math.cos(a) * r;
          sa.y = p.y + Math.sin(a) * r;
          sa.z = 540;
          sa.vz = -1650;
          sa.radius = 66;
          sa.damage = p.orbitalHaloDamage;
          sa.critChance = stats.critChance + 0.1;
          sa.critMultiplier = stats.critMultiplier;
          sa.isFinal = false;
          sa.color = p.orbitalHaloSlowDuration > 0 ? 0x67e8f9 : k % 2 === 0 ? 0xfbbf24 : 0x34d399;
          sa.delay = 0.02;
          sa.slowDuration = p.orbitalHaloSlowDuration;
          sa.burnDuration = 0;
          sa.implodePull = false;
        }
      }
    }
  }

  /** Dawn Lance: pulls Yumi forward along the beam path to the last pierced enemy (or max range), bursting & refreshing Focus. */
  executeDawnLancePull(world: World): void {
    const p = world.player;
    if (!p.dawnLancePending) return;
    p.dawnLancePending = false;
    const oldX = p.x;
    const oldY = p.y;
    const maxX = world.map.halfWidth - p.radius - 14;
    const maxY = world.map.halfHeight - p.radius - 14;
    let tx = Math.max(-maxX, Math.min(maxX, p.dawnLanceLastX));
    let ty = Math.max(-maxY, Math.min(maxY, p.dawnLanceLastY));

    // Keep out of intact pillars
    for (let i = 0; i < world.pillars.length; i++) {
      const pil = world.pillars[i]!;
      if (pil.destroyed) continue;
      const dx = tx - pil.x;
      const dy = ty - pil.y;
      const dist = Math.hypot(dx, dy);
      const minDist = p.radius + pil.radius + 4;
      if (dist < minDist) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        tx = pil.x + nx * minDist;
        ty = pil.y + ny * minDist;
      }
    }

    p.x = tx;
    p.y = ty;
    p.invulnTimer = Math.max(p.invulnTimer, 0.25);
    p.momentum = 1;
    if (world.passiveParams.overdriveSustainDuration > 0) {
      p.passiveOverdriveTimer = Math.max(p.passiveOverdriveTimer, world.passiveParams.overdriveSustainDuration);
    }
    world.recomputeStats();

    const dawnParams = p.abilities[0]?.params;
    const burstR = dawnParams?.dawnBurstRadius ?? 148;
    const burstMult = dawnParams?.dawnBurstDamageMult ?? 2.1;
    world.spawnLightningBolt(oldX, oldY, 24, tx, ty, 24, 0xf59e0b, 0.24);
    world.spawnRingParticle(oldX, oldY, 20, 10, 58, 0xfbbf24, 0.24, true);
    world.spawnRingParticle(tx, ty, 18, 16, burstR, 0xf59e0b, 0.34, true);
    world.spawnRingParticle(tx, ty, 22, 10, burstR * 0.6, 0xfef08a, 0.24, true);
    world.spawnParticleBurst(tx, ty, 22, 16, 0xfbbf24, 90, 300, 2.2, 5, 0.16, 0.36, 110, 'spark', true);
    world.addShake(7.5, tx - oldX, ty - oldY);
    world.events.push('dawn_lance_pull', tx, ty, 22, tx - oldX, ty - oldY, 1, 0xf59e0b);
    this.withWorld(world, () => {
      this.damage.dealRadialBurst(
        world,
        tx,
        ty,
        burstR,
        Math.round(world.computedWeaponStats.damage * burstMult),
        0xf59e0b,
        -1,
        340,
        150,
        true,
        'ability',
      );
    });
  }

  /** Ticks persistent item entities (Storm Coils, Time Ghosts, Mirror Silhouettes). */
  updateItemEntities(world: World, dt: number): void {
    let ci = 0;
    while (ci < world.activeStormCoilCount) {
      const c = world.stormCoils[ci]!;
      c.life -= dt;
      c.bobPhase += dt * 4.5;
      if (c.dropZ > 0) c.dropZ = Math.max(0, c.dropZ - 260 * dt);
      if (c.triggerCooldown > 0) c.triggerCooldown = Math.max(0, c.triggerCooldown - dt);
      if (c.pulseFlashTimer > 0) c.pulseFlashTimer = Math.max(0, c.pulseFlashTimer - dt);
      if (c.life <= 0) {
        world.spawnParticleBurst(c.x, c.y, 26, 6, 0x38bdf8, 40, 120, 1.5, 3, 0.12, 0.24, 60, 'spark', true);
        world.releaseStormCoil(ci);
        continue;
      }
      ci++;
    }

    let gi = 0;
    while (gi < world.activeTimeGhostCount) {
      const g = world.timeGhosts[gi]!;
      g.timer -= dt;
      if (g.timer <= 0) {
        this.replayTimeGhost(world, g);
        world.releaseTimeGhost(gi);
        continue;
      }
      gi++;
    }

    const p = world.player;
    const opp = p.facingAngle + Math.PI;
    let mi = 0;
    while (mi < world.activeMirrorSilhouetteCount) {
      const m = world.mirrorSilhouettes[mi]!;
      m.life -= dt;
      if (m.flashTimer > 0) m.flashTimer = Math.max(0, m.flashTimer - dt);
      if (m.attackPoseTimer > 0) m.attackPoseTimer = Math.max(0, m.attackPoseTimer - dt);
      const targetX = p.x + Math.cos(opp) * 96;
      const targetY = p.y + Math.sin(opp) * 96;
      const blend = 1 - Math.exp(-9 * dt);
      m.x += (targetX - m.x) * blend;
      m.y += (targetY - m.y) * blend;
      m.angle = opp;
      if (m.life <= 0) {
        world.spawnParticleBurst(m.x, m.y, 24, 8, 0xe2e8f0, 50, 140, 1.8, 4, 0.14, 0.28, 70, 'shard', true);
        world.releaseMirrorSilhouette(mi);
        continue;
      }
      mi++;
    }
  }

  private replayTimeGhost(world: World, g: TimeGhost): void {
    this.withWorld(world, () => {
      const stats = world.computedWeaponStats;
      const params = world.player.abilities[g.slot].params;
      const dmg = Math.max(18, Math.round(stats.damage * params.damageMult * g.powerMult));
      const behavior = getAbilityBehavior(g.abilityKind);

      world.spawnRingParticle(g.x, g.y, 16, 12, g.slowRadius * 0.72, 0xfbbf24, 0.36, true);
      world.spawnRingParticle(g.x, g.y, 18, 8, g.slowRadius * 0.45, 0x38bdf8, 0.24, true);
      world.spawnParticleBurst(g.x, g.y, 24, 14, 0xfef08a, 80, 260, 2, 5, 0.16, 0.36, 100, 'spark', true);
      world.events.push('time_ghost_replay', g.x, g.y, 24, Math.cos(g.angle), Math.sin(g.angle), 1.2, 0xfbbf24);

      if (g.abilityKind === 'piercing_dawn') {
        this.weapons.fireWeaponProjectile(world, g.x, g.y, 26, g.angle, 0, true, true, {
          damage: Math.max(24, Math.round(stats.damage * params.chargeDamageMult * g.powerMult)),
          area: stats.area * 1.15,
          radius: params.chargeArrowRadius,
          speed: params.chargeArrowSpeed * 0.96,
          life: 0.9,
          knockbackXY: 260,
          knockbackZ: 120,
          pierce: Math.max(8, params.chargePierce),
          critChance: stats.critChance + 0.15,
          critMultiplier: stats.critMultiplier,
          color: 0xfbbf24,
          coreColor: 0xfef9c3,
          isChargedShot: true,
          chargeBlastRadius: params.chargeExplosionRadius,
        });
      } else if (g.abilityKind === 'starfall_volley') {
        const count = Math.max(4, Math.round(params.arrowCount * 0.75));
        const r = params.radius * params.radiusMult;
        for (let i = 0; i < count; i++) {
          const sa = world.acquireSkyArrow();
          if (!sa) break;
          const a = Math.random() * Math.PI * 2;
          const d = Math.sqrt(Math.random()) * r * 0.85;
          sa.x = g.x + Math.cos(a) * d;
          sa.y = g.y + Math.sin(a) * d;
          sa.z = 480;
          sa.vz = -1450;
          sa.radius = 60;
          sa.damage = Math.max(16, Math.round(stats.damage * params.damageMult * g.powerMult * 0.65));
          sa.critChance = stats.critChance;
          sa.critMultiplier = stats.critMultiplier;
          sa.isFinal = i === count - 1;
          sa.color = 0xfbbf24;
          sa.delay = i * 0.045;
          sa.slowDuration = 0.8;
          sa.burnDuration = 0;
          sa.implodePull = false;
        }
      } else if (g.abilityKind === 'gale_step') {
        const burstR = Math.max(115, params.dashFinishBurstRadius * params.radiusMult);
        const ex = g.x + Math.cos(g.angle) * 140;
        const ey = g.y + Math.sin(g.angle) * 140;
        world.spawnSlashLine(g.x, g.y, 24, g.angle, 130, 0xfbbf24, 0.24);
        world.spawnRingParticle(ex, ey, 14, 12, burstR, 0xfbbf24, 0.3, true);
        this.damage.dealRadialBurst(world, ex, ey, burstR, dmg, 0xfbbf24, -1, 220, 120, true, 'ability');
      } else if (behavior) {
        const r = Math.max(145, params.radius * params.radiusMult);
        for (let k = 0; k < 6; k++) {
          world.spawnSlashLine(g.x, g.y, 24, (k / 6) * Math.PI * 2 + g.angle, r * 0.62, 0xfbbf24, 0.22);
        }
        this.damage.dealRadialBurst(world, g.x, g.y, r, dmg, 0xfbbf24, -1, 240, 145, true, 'ability');
      } else {
        this.damage.dealRadialBurst(world, g.x, g.y, 140, dmg, 0xfbbf24, -1, 200, 110, true, 'ability');
      }
    });
  }
}
