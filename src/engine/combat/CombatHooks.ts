import type { ItemHookContext } from '../../data/items';
import type { MutationHookContext } from '../../data/mutations';
import type { DamageSource, Enemy, Projectile } from '../../data/types';
import type { World } from '../world/World';

const MAX_HOOK_DEPTH = 8;

export interface CombatHookDelegate {
  spawnDelayedSlash: MutationHookContext['spawnDelayedSlash'];
  spawnSplitChild: MutationHookContext['spawnSplitChild'];
  spawnVolleyArrow: MutationHookContext['spawnVolleyArrow'];
  spawnEmberBurst: (x: number, y: number, radius: number, damage: number) => void;
  spawnFrostBurst: (x: number, y: number, radius: number, damage: number, excludeId: number) => void;
  spawnCrossCut: (parent: Projectile, x: number, y: number, damageMult: number) => void;
  spawnPrismShard: (x: number, y: number, z: number, excludeId: number, damage: number) => void;
  applySlow: (enemy: Enemy, duration: number) => void;
  markEnemy: (enemy: Enemy, duration: number) => void;
  emitVacuumPulse: (x: number, y: number, z: number, radius: number) => void;
  triggerLightningStrikes: (count: number, damage: number) => void;
  triggerShockwave: (
    x: number,
    y: number,
    radius: number,
    damage: number,
    color: number,
    eraseOrbs: boolean,
    slowDur: number,
    kbXY: number,
    kbZ: number,
  ) => void;
  triggerChainLightning: (x: number, y: number, z: number, excludeId: number, damage: number, bounces: number) => void;
  applyBleed: (enemy: Enemy, dps: number, duration: number, stackBonus: number) => void;
  applyBurn: (enemy: Enemy, dps: number, duration: number) => void;
  triggerShatterExplosion: (x: number, y: number, radius: number, damage: number, excludeId: number) => void;
  triggerStaticShock: (x: number, y: number, radius: number, damage: number) => void;
  triggerGravityPull: (x: number, y: number, radius: number, strength: number) => void;
  callSkyBolt: (damage: number) => void;
  spawnMirrorAttack: (angleOffset: number, damageMult: number) => void;
  spawnEchoAttack: (damageMult: number) => void;
  tryPhoenixRevive: (cooldown: number, reviveRatio: number, blastRadius: number, blastDamage: number) => boolean;
}

/**
 * Pre-allocated, re-entrancy-safe hook contexts with callbacks bound once.
 * Supports nested hook execution (e.g. hit -> chain lightning -> kill -> shatter)
 * without allocating objects or closures on hot gameplay paths.
 */
export class CombatHooks {
  private currentWorld: World | null = null;
  private readonly mutContexts: MutationHookContext[];
  private readonly itemContexts: ItemHookContext[];
  private mutDepth = 0;
  private itemDepth = 0;

  private delegate!: CombatHookDelegate;

  // Bound callbacks (allocated once per CombatHooks instance)
  private readonly cbSpawnDelayedSlash: MutationHookContext['spawnDelayedSlash'] = (opts) => {
    this.delegate.spawnDelayedSlash(opts);
  };
  private readonly cbSpawnSplitChild: MutationHookContext['spawnSplitChild'] = (parent, angleOffset, damageMult) => {
    this.delegate.spawnSplitChild(parent, angleOffset, damageMult);
  };
  private readonly cbSpawnVolleyArrow: MutationHookContext['spawnVolleyArrow'] = (angleOffset, damageMult) => {
    this.delegate.spawnVolleyArrow(angleOffset, damageMult);
  };
  private readonly cbSpawnEmberBurst = (x: number, y: number, radius: number, damage: number): void => {
    this.delegate.spawnEmberBurst(x, y, radius, damage);
  };
  private readonly cbSpawnFrostBurst = (x: number, y: number, radius: number, damage: number, excludeId: number): void => {
    this.delegate.spawnFrostBurst(x, y, radius, damage, excludeId);
  };
  private readonly cbSpawnCrossCut = (parent: Projectile, x: number, y: number, damageMult: number): void => {
    this.delegate.spawnCrossCut(parent, x, y, damageMult);
  };
  private readonly cbSpawnPrismShard = (x: number, y: number, z: number, excludeId: number, damage: number): void => {
    this.delegate.spawnPrismShard(x, y, z, excludeId, damage);
  };
  private readonly cbApplySlow = (enemy: Enemy, duration: number): void => {
    this.delegate.applySlow(enemy, duration);
  };
  private readonly cbMarkEnemy = (enemy: Enemy, duration: number): void => {
    this.delegate.markEnemy(enemy, duration);
  };
  private readonly cbEmitVacuumPulse = (x: number, y: number, z: number, radius: number): void => {
    this.delegate.emitVacuumPulse(x, y, z, radius);
  };
  private readonly cbTriggerLightningStrikes = (count: number, damage: number): void => {
    this.delegate.triggerLightningStrikes(count, damage);
  };
  private readonly cbTriggerShockwave = (
    x: number,
    y: number,
    radius: number,
    damage: number,
    color: number,
    eraseOrbs: boolean,
    slowDur: number,
    kbXY: number,
    kbZ: number,
  ): void => {
    this.delegate.triggerShockwave(x, y, radius, damage, color, eraseOrbs, slowDur, kbXY, kbZ);
  };
  private readonly cbTriggerAdrenaline = (duration: number): void => {
    const w = this.currentWorld;
    if (!w) return;
    w.player.adrenalineTimer = Math.max(w.player.adrenalineTimer, duration);
    w.recomputeStats();
  };
  private readonly cbGrantSlipstream = (duration: number): void => {
    const w = this.currentWorld;
    if (!w) return;
    w.player.slipstreamTimer = Math.max(w.player.slipstreamTimer, duration);
    w.recomputeStats();
  };
  private readonly cbTickSoulHeal = (everyN: number, healAmount: number): void => {
    const w = this.currentWorld;
    if (!w) return;
    w.player.soulHealCounter++;
    if (w.player.soulHealCounter >= everyN) {
      w.player.soulHealCounter = 0;
      const p = w.player;
      if (p.hp < p.maxHp) {
        p.hp = Math.min(p.maxHp, p.hp + healAmount);
        w.acquireDamageNumber(p.x, p.y, 54, healAmount, false, false, true);
      }
    }
  };
  private readonly cbTickTimer = (kind: 'phase' | 'still' | 'trail', dt: number, interval: number): boolean => {
    const w = this.currentWorld;
    if (!w) return false;
    const p = w.player;
    if (kind === 'phase') {
      p.phasePulseTimer += dt;
      if (p.phasePulseTimer >= interval) {
        p.phasePulseTimer = 0;
        return true;
      }
      return false;
    }
    if (kind === 'still') {
      p.stillAuraTimer += dt;
      if (p.stillAuraTimer >= interval) {
        p.stillAuraTimer = 0;
        return true;
      }
      return false;
    }
    p.slipstreamTrailTimer += dt;
    if (p.slipstreamTrailTimer >= interval) {
      p.slipstreamTrailTimer = 0;
      return true;
    }
    return false;
  };
  private readonly cbReduceWeaponCooldownRatio = (ratio: number): void => {
    const w = this.currentWorld;
    if (!w) return;
    w.player.weaponCooldownTimer = Math.max(
      0.02,
      w.player.weaponCooldownTimer * (1 - Math.min(1, ratio)),
    );
  };
  private readonly cbReduceAbilityCooldownRatio = (ratio: number): void => {
    const w = this.currentWorld;
    if (!w) return;
    for (let s = 0; s < 2; s++) {
      const rt = w.player.abilities[s]!;
      if (rt.charges < rt.maxCharges) {
        rt.cooldownLeft = Math.max(0.05, rt.cooldownLeft * (1 - Math.min(1, ratio)));
      }
    }
  };
  private readonly cbTriggerChainLightning = (
    x: number,
    y: number,
    z: number,
    excludeId: number,
    damage: number,
    bounces: number,
  ): void => {
    this.delegate.triggerChainLightning(x, y, z, excludeId, damage, bounces);
  };
  private readonly cbApplyBleed = (
    enemy: Enemy,
    dps: number,
    duration: number,
    stackBonus: number,
  ): void => {
    this.delegate.applyBleed(enemy, dps, duration, stackBonus);
  };
  private readonly cbApplyBurn = (enemy: Enemy, dps: number, duration: number): void => {
    this.delegate.applyBurn(enemy, dps, duration);
  };
  private readonly cbTriggerGravityPull = (x: number, y: number, radius: number, strength: number): void => {
    this.delegate.triggerGravityPull(x, y, radius, strength);
  };
  private readonly cbCallSkyBolt = (damage: number): void => {
    this.delegate.callSkyBolt(damage);
  };
  private readonly cbAddShieldMax = (_amount: number): void => {};
  private readonly cbIncrementAbilityCast = (everyN: number): boolean => {
    const w = this.currentWorld;
    if (!w) return false;
    w.player.abilityCastCounter++;
    if (w.player.abilityCastCounter >= everyN) {
      w.player.abilityCastCounter = 0;
      return true;
    }
    return false;
  };
  private readonly cbTickRiftTimer = (dt: number, interval: number): boolean => {
    const w = this.currentWorld;
    if (!w) return false;
    w.player.riftTimer += dt;
    if (w.player.riftTimer >= interval) {
      w.player.riftTimer = 0;
      return true;
    }
    return false;
  };
  private readonly cbTriggerShatterExplosion = (
    x: number,
    y: number,
    radius: number,
    damage: number,
    excludeId: number,
  ): void => {
    this.delegate.triggerShatterExplosion(x, y, radius, damage, excludeId);
  };
  private readonly cbTriggerStaticShock = (x: number, y: number, radius: number, damage: number): void => {
    this.delegate.triggerStaticShock(x, y, radius, damage);
  };
  private readonly cbHealPlayer = (amount: number): void => {
    const w = this.currentWorld;
    if (!w) return;
    const p = w.player;
    if (p.hp >= p.maxHp) return;
    p.hp = Math.min(p.maxHp, p.hp + amount);
    w.acquireDamageNumber(p.x, p.y, 54, amount, false, false, true);
  };
  private readonly cbAddStaticCharge = (amount: number): void => {
    const w = this.currentWorld;
    if (!w) return;
    w.player.staticCharge = Math.min(1, w.player.staticCharge + amount);
  };
  private readonly cbConsumeStaticCharge = (): boolean => {
    const w = this.currentWorld;
    if (!w) return false;
    if (w.player.staticCharge >= 1) {
      w.player.staticCharge = 0;
      return true;
    }
    return false;
  };
  private readonly cbIncrementCritHeal = (everyN: number): boolean => {
    const w = this.currentWorld;
    if (!w) return false;
    w.player.critHealCounter++;
    if (w.player.critHealCounter >= everyN) {
      w.player.critHealCounter = 0;
      return true;
    }
    return false;
  };
  private readonly cbSpawnMirrorAttack = (angleOffset: number, damageMult: number): void => {
    this.delegate.spawnMirrorAttack(angleOffset, damageMult);
  };
  private readonly cbSpawnEchoAttack = (damageMult: number): void => {
    this.delegate.spawnEchoAttack(damageMult);
  };
  private readonly cbEmitCritSpark = (x: number, y: number, z: number): void => {
    this.currentWorld?.spawnParticleBurst(x, y, z, 8, 0xfef08a, 130, 290, 2, 4.5, 0.14, 0.28, 120, 'spark', true);
  };
  private readonly cbTryPhoenixRevive = (
    cooldown: number,
    reviveRatio: number,
    blastRadius: number,
    blastDamage: number,
  ): boolean => {
    return this.delegate.tryPhoenixRevive(cooldown, reviveRatio, blastRadius, blastDamage);
  };

  constructor() {
    this.mutContexts = Array.from({ length: MAX_HOOK_DEPTH }, () => ({
      stacks: 0,
      attackCounter: 0,
      isCrit: false,
      damageDealt: 0,
      weaponDamage: 0,
      damageSource: 'projectile',
      killDepth: 0,
      playerX: 0,
      playerY: 0,
      spawnDelayedSlash: this.cbSpawnDelayedSlash,
      spawnSplitChild: this.cbSpawnSplitChild,
      spawnVolleyArrow: this.cbSpawnVolleyArrow,
      spawnEmberBurst: this.cbSpawnEmberBurst,
      spawnFrostBurst: this.cbSpawnFrostBurst,
      spawnCrossCut: this.cbSpawnCrossCut,
      spawnPrismShard: this.cbSpawnPrismShard,
      applySlow: this.cbApplySlow,
      markEnemy: this.cbMarkEnemy,
      emitVacuumPulse: this.cbEmitVacuumPulse,
      triggerLightningStrikes: this.cbTriggerLightningStrikes,
      triggerShockwave: this.cbTriggerShockwave,
      triggerAdrenaline: this.cbTriggerAdrenaline,
      reduceAbilityCooldownRatio: this.cbReduceAbilityCooldownRatio,
      grantSlipstream: this.cbGrantSlipstream,
      healPlayer: this.cbHealPlayer,
      tickSoulHeal: this.cbTickSoulHeal,
      tickTimer: this.cbTickTimer,
      isOverdrive: false,
      isStandingStill: false,
    }));

    this.itemContexts = Array.from({ length: MAX_HOOK_DEPTH }, () => ({
      stacks: 0,
      attackCounter: 0,
      isCrit: false,
      damageDealt: 0,
      weaponDamage: 0,
      damageSource: 'projectile',
      killDepth: 0,
      playerX: 0,
      playerY: 0,
      playerMaxHp: 100,
      reduceWeaponCooldownRatio: this.cbReduceWeaponCooldownRatio,
      reduceAbilityCooldownRatio: this.cbReduceAbilityCooldownRatio,
      triggerChainLightning: this.cbTriggerChainLightning,
      applyBleed: this.cbApplyBleed,
      applyBurn: this.cbApplyBurn,
      triggerShatterExplosion: this.cbTriggerShatterExplosion,
      triggerStaticShock: this.cbTriggerStaticShock,
      triggerGravityPull: this.cbTriggerGravityPull,
      callSkyBolt: this.cbCallSkyBolt,
      addShieldMax: this.cbAddShieldMax,
      incrementAbilityCast: this.cbIncrementAbilityCast,
      tickRiftTimer: this.cbTickRiftTimer,
      healPlayer: this.cbHealPlayer,
      addStaticCharge: this.cbAddStaticCharge,
      consumeStaticCharge: this.cbConsumeStaticCharge,
      incrementCritHeal: this.cbIncrementCritHeal,
      spawnMirrorAttack: this.cbSpawnMirrorAttack,
      spawnEchoAttack: this.cbSpawnEchoAttack,
      emitCritSpark: this.cbEmitCritSpark,
      tryPhoenixRevive: this.cbTryPhoenixRevive,
    }));
  }

  bindDelegate(delegate: CombatHookDelegate): void {
    this.delegate = delegate;
  }

  /** World of the hook run currently executing, if any. Single source of truth for delegate callbacks. */
  getWorld(): World | null {
    return this.currentWorld;
  }

  withWorld<T>(world: World, fn: () => T): T {
    const prev = this.currentWorld;
    this.currentWorld = world;
    try {
      return fn();
    } finally {
      this.currentWorld = prev;
    }
  }

  reset(): void {
    this.mutDepth = 0;
    this.itemDepth = 0;
  }

  private acquireMutCtx(
    world: World,
    stacks: number,
    damageSource: DamageSource,
    killDepth: number,
    isCrit = false,
    damageDealt = 0,
  ): MutationHookContext {
    const idx = Math.min(MAX_HOOK_DEPTH - 1, this.mutDepth++);
    const ctx = this.mutContexts[idx]!;
    ctx.stacks = stacks;
    ctx.attackCounter = world.player.attackCounter;
    ctx.isCrit = isCrit;
    ctx.damageDealt = damageDealt;
    ctx.weaponDamage = world.computedWeaponStats.damage;
    ctx.damageSource = damageSource;
    ctx.killDepth = killDepth;
    ctx.playerX = world.player.x;
    ctx.playerY = world.player.y;
    ctx.isOverdrive = world.player.momentum >= 0.99 || world.player.passiveOverdriveTimer > 0;
    ctx.isStandingStill = world.player.standStillTimer >= 0.15;
    return ctx;
  }

  private releaseMutCtx(): void {
    if (this.mutDepth > 0) this.mutDepth--;
  }

  private acquireItemCtx(
    world: World,
    stacks: number,
    isCrit: boolean,
    damageDealt: number,
    damageSource: DamageSource,
    killDepth: number,
  ): ItemHookContext {
    const idx = Math.min(MAX_HOOK_DEPTH - 1, this.itemDepth++);
    const ctx = this.itemContexts[idx]!;
    ctx.stacks = stacks;
    ctx.attackCounter = world.player.attackCounter;
    ctx.isCrit = isCrit;
    ctx.damageDealt = damageDealt;
    ctx.weaponDamage = world.computedWeaponStats.damage;
    ctx.damageSource = damageSource;
    ctx.killDepth = killDepth;
    ctx.playerX = world.player.x;
    ctx.playerY = world.player.y;
    ctx.playerMaxHp = world.player.maxHp;
    return ctx;
  }

  private releaseItemCtx(): void {
    if (this.itemDepth > 0) this.itemDepth--;
  }

  runOnMove(world: World, dt: number, moveMagnitude: number): void {
    const itemHooks = world.statResolver.itemOnMoveHooks;
    const mutHooks = world.statResolver.mutationOnTickHooks;
    if (itemHooks.length === 0 && mutHooks.length === 0) return;
    const prev = this.currentWorld;
    this.currentWorld = world;
    try {
      for (let i = 0; i < itemHooks.length; i++) {
        const entry = itemHooks[i]!;
        const ctx = this.acquireItemCtx(world, entry.stacks, false, 0, 'projectile', 0);
        try {
          entry.def.onMove!(dt, moveMagnitude, ctx);
        } finally {
          this.releaseItemCtx();
        }
      }
      for (let i = 0; i < mutHooks.length; i++) {
        const entry = mutHooks[i]!;
        const ctx = this.acquireMutCtx(world, entry.stacks, 'ability', 0);
        try {
          entry.def.onTick!(dt, moveMagnitude, ctx);
        } finally {
          this.releaseMutCtx();
        }
      }
    } finally {
      this.currentWorld = prev;
    }
  }

  runOnFire(world: World, proj: Projectile): void {
    const mutHooks = world.statResolver.mutationOnFireHooks;
    const itemHooks = world.statResolver.itemOnFireHooks;
    if (mutHooks.length === 0 && itemHooks.length === 0) return;
    const prev = this.currentWorld;
    this.currentWorld = world;
    try {
      for (let i = 0; i < mutHooks.length; i++) {
        const entry = mutHooks[i]!;
        const ctx = this.acquireMutCtx(world, entry.stacks, 'projectile', 0);
        try {
          entry.def.onFire!(proj, ctx);
        } finally {
          this.releaseMutCtx();
        }
      }
      for (let i = 0; i < itemHooks.length; i++) {
        const entry = itemHooks[i]!;
        const ctx = this.acquireItemCtx(world, entry.stacks, false, proj.damage, 'projectile', 0);
        try {
          entry.def.onFire!(proj, ctx);
        } finally {
          this.releaseItemCtx();
        }
      }
    } finally {
      this.currentWorld = prev;
    }
  }

  runOnProjectileUpdate(world: World, proj: Projectile, dt: number): void {
    const mutHooks = world.statResolver.mutationOnUpdateHooks;
    if (mutHooks.length === 0) return;
    const prev = this.currentWorld;
    this.currentWorld = world;
    try {
      for (let i = 0; i < mutHooks.length; i++) {
        const entry = mutHooks[i]!;
        const ctx = this.acquireMutCtx(world, entry.stacks, 'projectile', 0);
        try {
          entry.def.onUpdate!(proj, dt, ctx);
        } finally {
          this.releaseMutCtx();
        }
      }
    } finally {
      this.currentWorld = prev;
    }
  }

  runOnProjectileExpire(world: World, proj: Projectile): void {
    const mutHooks = world.statResolver.mutationOnExpireHooks;
    if (mutHooks.length === 0) return;
    const prev = this.currentWorld;
    this.currentWorld = world;
    try {
      for (let i = 0; i < mutHooks.length; i++) {
        const entry = mutHooks[i]!;
        const ctx = this.acquireMutCtx(world, entry.stacks, 'projectile', 0);
        try {
          entry.def.onExpire!(proj, ctx);
        } finally {
          this.releaseMutCtx();
        }
      }
    } finally {
      this.currentWorld = prev;
    }
  }

  runGetDamageMult(world: World, enemy: Enemy): number {
    const mutHooks = world.statResolver.mutationGetDamageMultHooks;
    const itemHooks = world.statResolver.itemGetTargetDamageMultHooks;
    if (mutHooks.length === 0 && itemHooks.length === 0) return 1;
    let mult = 1;
    for (let i = 0; i < mutHooks.length; i++) {
      const entry = mutHooks[i]!;
      mult *= entry.def.getDamageMult!(enemy, entry.stacks);
    }
    for (let i = 0; i < itemHooks.length; i++) {
      const entry = itemHooks[i]!;
      mult *= entry.def.getTargetDamageMult!(enemy, entry.stacks);
    }
    return mult;
  }

  runOnHit(
    world: World,
    proj: Projectile,
    enemy: Enemy,
    isCrit: boolean,
    damageDealt: number,
    outKb: { xy: number; z: number },
  ): void {
    const mutHooks = world.statResolver.mutationOnHitHooks;
    const itemHooks = world.statResolver.itemOnHitHooks;
    if (mutHooks.length === 0 && itemHooks.length === 0) return;
    const prev = this.currentWorld;
    this.currentWorld = world;
    try {
      for (let i = 0; i < mutHooks.length; i++) {
        const entry = mutHooks[i]!;
        const ctx = this.acquireMutCtx(world, entry.stacks, 'projectile', 0, isCrit, damageDealt);
        try {
          const result = entry.def.onHit!(proj, enemy, ctx);
          if (result.overrideKnockbackXY !== undefined) outKb.xy = result.overrideKnockbackXY;
          if (result.overrideKnockbackZ !== undefined) outKb.z = result.overrideKnockbackZ;
        } finally {
          this.releaseMutCtx();
        }
      }
      for (let i = 0; i < itemHooks.length; i++) {
        const entry = itemHooks[i]!;
        const ctx = this.acquireItemCtx(world, entry.stacks, isCrit, damageDealt, 'projectile', 0);
        try {
          const result = entry.def.onHit!(proj, enemy, ctx);
          if (result.overrideKnockbackXY !== undefined) outKb.xy = result.overrideKnockbackXY;
          if (result.overrideKnockbackZ !== undefined) outKb.z = result.overrideKnockbackZ;
        } finally {
          this.releaseItemCtx();
        }
      }
    } finally {
      this.currentWorld = prev;
    }
  }

  runOnEnemyLaunch(world: World, enemy: Enemy, baseDamage: number): number {
    const hooks = world.statResolver.itemOnEnemyLaunchHooks;
    if (hooks.length === 0) return 0;
    let extraZ = 0;
    const prev = this.currentWorld;
    this.currentWorld = world;
    try {
      for (let i = 0; i < hooks.length; i++) {
        const entry = hooks[i]!;
        const ctx = this.acquireItemCtx(world, entry.stacks, false, baseDamage, 'ability', 0);
        try {
          extraZ += entry.def.onEnemyLaunch!(enemy, baseDamage, ctx);
        } finally {
          this.releaseItemCtx();
        }
      }
    } finally {
      this.currentWorld = prev;
    }
    return extraZ;
  }

  runOnKill(
    world: World,
    proj: Projectile | null,
    enemy: Enemy,
    damageSource: DamageSource,
    isCrit: boolean,
    damageDealt: number,
    killDepth: number,
  ): void {
    const mutHooks = world.statResolver.mutationOnKillHooks;
    const itemHooks = world.statResolver.itemOnKillHooks;
    if (mutHooks.length === 0 && itemHooks.length === 0) return;
    const prev = this.currentWorld;
    this.currentWorld = world;
    try {
      for (let i = 0; i < mutHooks.length; i++) {
        const entry = mutHooks[i]!;
        const ctx = this.acquireMutCtx(world, entry.stacks, damageSource, killDepth);
        try {
          entry.def.onKill!(proj, enemy, ctx);
        } finally {
          this.releaseMutCtx();
        }
      }
      for (let i = 0; i < itemHooks.length; i++) {
        const entry = itemHooks[i]!;
        const ctx = this.acquireItemCtx(world, entry.stacks, isCrit, damageDealt, damageSource, killDepth);
        try {
          entry.def.onKill!(proj, enemy, ctx);
        } finally {
          this.releaseItemCtx();
        }
      }
    } finally {
      this.currentWorld = prev;
    }
  }

  runOnAbilityCast(world: World, slot: 0 | 1): void {
    const itemHooks = world.statResolver.itemOnAbilityCastHooks;
    const mutHooks = world.statResolver.mutationOnAbilityCastHooks;
    if (itemHooks.length === 0 && mutHooks.length === 0) return;
    const prev = this.currentWorld;
    this.currentWorld = world;
    try {
      for (let i = 0; i < itemHooks.length; i++) {
        const entry = itemHooks[i]!;
        const ctx = this.acquireItemCtx(world, entry.stacks, false, world.computedWeaponStats.damage, 'ability', 0);
        try {
          entry.def.onAbilityCast!(slot, ctx);
        } finally {
          this.releaseItemCtx();
        }
      }
      for (let i = 0; i < mutHooks.length; i++) {
        const entry = mutHooks[i]!;
        const ctx = this.acquireMutCtx(world, entry.stacks, 'ability', 0);
        try {
          entry.def.onAbilityCast!(slot, ctx);
        } finally {
          this.releaseMutCtx();
        }
      }
    } finally {
      this.currentWorld = prev;
    }
  }

  runOnPlayerHurt(world: World): void {
    const mutHooks = world.statResolver.mutationOnPlayerHurtHooks;
    if (mutHooks.length === 0) return;
    const prev = this.currentWorld;
    this.currentWorld = world;
    try {
      for (let i = 0; i < mutHooks.length; i++) {
        const entry = mutHooks[i]!;
        const ctx = this.acquireMutCtx(world, entry.stacks, 'ability', 0);
        try {
          entry.def.onPlayerHurt!(ctx);
        } finally {
          this.releaseMutCtx();
        }
      }
    } finally {
      this.currentWorld = prev;
    }
  }

  runOnFatalDamage(world: World): boolean {
    const hooks = world.statResolver.itemOnFatalDamageHooks;
    if (hooks.length === 0) return false;
    const prev = this.currentWorld;
    this.currentWorld = world;
    try {
      for (let i = 0; i < hooks.length; i++) {
        const entry = hooks[i]!;
        const ctx = this.acquireItemCtx(world, entry.stacks, false, 0, 'revive', 0);
        try {
          if (entry.def.onFatalDamage!(ctx)) {
            return true;
          }
        } finally {
          this.releaseItemCtx();
        }
      }
    } finally {
      this.currentWorld = prev;
    }
    return false;
  }
}
