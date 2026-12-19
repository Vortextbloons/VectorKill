import type { DamageSource, Enemy, EnemyDeathKind, Projectile } from '../../data/types';
import type { World } from '../world/World';
import { AbilitySystem } from './AbilitySystem';
import { CombatHooks } from './CombatHooks';
import { DamageSystem } from './DamageSystem';
import { DeathSystem } from './DeathSystem';
import { EnemyAttackSystem } from './EnemyAttackSystem';
import { ProjectileSystem } from './ProjectileSystem';
import { StatusEffectSystem } from './StatusEffectSystem';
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
    this.weapons = new WeaponSystem(this.hooks);
    this.projectiles = new ProjectileSystem(this.hooks, this.damage);
    this.abilities = new AbilitySystem(this.hooks, this.damage, this.weapons);
    this.enemyAttacks = new EnemyAttackSystem(this.damage);

    this.hooks.bindDelegate({
      spawnDelayedSlash: (opts) => {
        const w = this.resolveWorld();
        if (w) this.weapons.spawnDelayedSlash(w, opts);
      },
      spawnSplitChild: (parent, angleOffset, damageMult) => {
        const w = this.resolveWorld();
        if (w) this.weapons.spawnSplitChild(w, parent, angleOffset, damageMult);
      },
      spawnVolleyArrow: (angleOffset, damageMult) => {
        const w = this.resolveWorld();
        if (w) this.weapons.spawnVolleyArrow(w, angleOffset, damageMult);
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
      spawnCrossCut: (parent, x, y, damageMult) => {
        const w = this.resolveWorld();
        if (w) this.weapons.spawnCrossCut(w, parent, x, y, damageMult);
      },
      spawnPrismShard: (x, y, z, excludeId, damage) => {
        const w = this.resolveWorld();
        if (w) this.weapons.spawnPrismShard(w, x, y, z, excludeId, damage);
      },
      applySlow: (enemy, duration) => {
        enemy.slowTimer = Math.max(enemy.slowTimer, duration);
      },
      markEnemy: (enemy, duration) => this.statuses.markEnemy(enemy, duration),
      emitVacuumPulse: (x, y, z, radius) => {
        const w = this.resolveWorld();
        if (!w) return;
        w.spawnRingParticle(x, y, z, radius, 6, 0xc084fc, 0.22, true);
        w.events.push('vacuum_pulse', x, y, z, 0, 0, 1, 0xa855f7);
      },
      triggerLightningStrikes: (count, damage) => {
        const w = this.resolveWorld();
        if (!w) return;
        const found = w.spatialHash.queryRadius(w.player.x, w.player.y, 560, w.queryScratch);
        let struck = 0;
        for (let i = 0; i < found && struck < count; i++) {
          const t = w.queryScratch[i]!;
          if (t.state !== 'alive' || t.spawnDelay > 0) continue;
          struck++;
          w.spawnLightningBolt(t.x, t.y, 380, t.x, t.y, t.z + 18, 0x7dd3fc, 0.22);
          w.spawnRingParticle(t.x, t.y, 12, 10, 92, 0x7dd3fc, 0.28, true);
          w.events.push('lightning', t.x, t.y, 20, 0, 0, 1.25, 0x7dd3fc);
          this.damage.dealRadialBurst(w, t.x, t.y, 92, damage, 0x7dd3fc, -1, 130, 110, true, 'chain_lightning');
        }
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
            if (e.state === 'alive') e.slowTimer = Math.max(e.slowTimer, slowDur);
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
      triggerGravityPull: (x, y, radius, strength) => {
        const w = this.resolveWorld();
        if (!w) return;
        w.spawnRingParticle(x, y, 16, radius, 18, 0xa855f7, 0.36, true);
        w.events.push('vacuum_pulse', x, y, 18, 0, 0, 1.3, 0xa855f7);
        const cnt = w.spatialHash.queryRadius(x, y, radius, w.queryScratch);
        for (let i = 0; i < cnt; i++) {
          const e = w.queryScratch[i]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          const dx = x - e.x;
          const dy = y - e.y;
          const d = Math.hypot(dx, dy) || 1;
          const resist = 1 - e.knockbackResist;
          e.vx += (dx / d) * strength * resist;
          e.vy += (dy / d) * strength * resist;
        }
      },
      callSkyBolt: (damage) => {
        const w = this.resolveWorld();
        if (!w) return;
        const target = w.spatialHash.queryNearest(w.player.x, w.player.y, 640);
        if (!target) return;
        w.spawnLightningBolt(target.x, target.y, 380, target.x, target.y, target.z + 18, 0x38bdf8, 0.24);
        w.spawnRingParticle(target.x, target.y, 12, 10, 105, 0x38bdf8, 0.3, true);
        w.events.push('lightning', target.x, target.y, 20, 0, 0, 1.4, 0x38bdf8);
        this.damage.dealRadialBurst(w, target.x, target.y, 105, damage, 0x38bdf8, -1, 140, 120, true, 'chain_lightning');
      },
      triggerShatterExplosion: (x, y, radius, damage, excludeId) => {
        const w = this.resolveWorld();
        if (w) this.damage.dealRadialBurst(w, x, y, radius, damage, 0xfb923c, excludeId, 175, 110);
      },
      triggerStaticShock: (x, y, radius, damage) => {
        const w = this.resolveWorld();
        if (!w) return;
        w.events.push('lightning', x, y, 20, 0, 0, 1.3, 0x38bdf8);
        this.damage.dealRadialBurst(w, x, y, radius, damage, 0x38bdf8, -1, 140, 100);
      },
      spawnMirrorAttack: (angleOffset, damageMult) => {
        const w = this.resolveWorld();
        if (w) this.weapons.spawnMirrorAttack(w, angleOffset, damageMult);
      },
      spawnEchoAttack: (damageMult) => {
        const w = this.resolveWorld();
        if (w) this.weapons.spawnEchoAttack(w, damageMult);
      },
      tryPhoenixRevive: (cooldown, reviveRatio, blastRadius, blastDamage) => {
        const w = this.resolveWorld();
        return w ? this.damage.tryPhoenixRevive(w, cooldown, reviveRatio, blastRadius, blastDamage) : false;
      },
    });
  }

  reset(): void {
    this.hooks.reset();
    this.deaths.reset();
    this.damage.reset();
    this.abilities.reset();
  }

  // Hook runs (runOnKill, runOnHit, ...) publish their world on CombatHooks, so delegates
  // resolve through it first — direct damage calls outside withWorld (bleed ticks, wall slams)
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

  hurtPlayer(world: World, damage: number, fromX: number, fromY: number): void {
    this.withWorld(world, () => this.damage.hurtPlayer(world, damage, fromX, fromY));
  }
}
