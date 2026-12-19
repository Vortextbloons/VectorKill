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
      spawnDelayedSlash: (opts) => this.weapons.spawnDelayedSlash(this.activeWorld!, opts),
      spawnSplitChild: (parent, angleOffset) =>
        this.weapons.spawnSplitChild(this.activeWorld!, parent, angleOffset),
      spawnVolleyArrow: (angleOffset, damageMult) =>
        this.weapons.spawnVolleyArrow(this.activeWorld!, angleOffset, damageMult),
      spawnEmberBurst: (x, y, radius, damage) =>
        this.damage.dealRadialBurst(this.activeWorld!, x, y, radius, damage, 0xf97316, -1, 140, 120),
      markEnemy: (enemy, duration) => this.statuses.markEnemy(enemy, duration),
      emitVacuumPulse: (x, y, z, radius) => {
        const w = this.activeWorld!;
        w.spawnRingParticle(x, y, z, radius, 6, 0xc084fc, 0.22, true);
        w.events.push('vacuum_pulse', x, y, z, 0, 0, 1, 0xa855f7);
      },
      triggerChainLightning: (x, y, z, excludeId, damage, bounces) =>
        this.damage.chainLightning(this.activeWorld!, x, y, z, excludeId, damage, bounces),
      applyBleed: (enemy, dps, duration, maxStacks, stackBonus) =>
        this.statuses.applyBleed(enemy, dps, duration, maxStacks, stackBonus),
      triggerShatterExplosion: (x, y, radius, damage, excludeId) =>
        this.damage.dealRadialBurst(this.activeWorld!, x, y, radius, damage, 0xfb923c, excludeId, 175, 110),
      triggerStaticShock: (x, y, radius, damage) => {
        const w = this.activeWorld!;
        w.events.push('lightning', x, y, 20, 0, 0, 1.3, 0x38bdf8);
        this.damage.dealRadialBurst(w, x, y, radius, damage, 0x38bdf8, -1, 140, 100);
      },
      spawnMirrorAttack: (angleOffset, damageMult) =>
        this.weapons.spawnMirrorAttack(this.activeWorld!, angleOffset, damageMult),
      spawnEchoAttack: (damageMult) =>
        this.weapons.spawnEchoAttack(this.activeWorld!, damageMult),
      tryPhoenixRevive: (cooldown, reviveRatio, blastRadius, blastDamage) =>
        this.damage.tryPhoenixRevive(this.activeWorld!, cooldown, reviveRatio, blastRadius, blastDamage),
    });
  }

  reset(): void {
    this.hooks.reset();
    this.deaths.reset();
    this.damage.reset();
    this.abilities.reset();
  }

  private withWorld<T>(world: World, fn: () => T): T {
    const prev = this.activeWorld;
    this.activeWorld = world;
    try {
      return fn();
    } finally {
      this.activeWorld = prev;
    }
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
