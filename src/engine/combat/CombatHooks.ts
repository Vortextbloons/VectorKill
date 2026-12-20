import type { ItemHookContext } from '../../data/items';
import type { MutationHookContext, ShockwaveStyle } from '../../data/mutations';
import { normalizeProcCoeff, procCritTier as effectiveProcCritTier } from '../../data/procScaling';
import type { DamageSource, Enemy, Projectile } from '../../data/types';
import type { World } from '../world/World';

const MAX_HOOK_DEPTH = 8;

export interface CombatHookDelegate {
  spawnDelayedSlash: MutationHookContext['spawnDelayedSlash'];
  spawnEmberBurst: (x: number, y: number, radius: number, damage: number) => void;
  spawnFrostBurst: (x: number, y: number, radius: number, damage: number, excludeId: number) => void;
  spawnPrismShard: (x: number, y: number, z: number, excludeId: number, damage: number, color?: number) => void;
  spawnOverkillBolt: (x: number, y: number, z: number, excludeId: number, damage: number, pierce: number) => void;
  applySlow: (enemy: Enemy, duration: number) => void;
  markEnemy: (enemy: Enemy, duration: number) => void;
  bounceMark: (source: Enemy, dirX: number, dirY: number, duration: number) => void;
  emitVacuumPulse: (x: number, y: number, z: number, radius: number) => void;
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
    style?: ShockwaveStyle,
  ) => void;
  triggerChainLightning: (x: number, y: number, z: number, excludeId: number, damage: number, bounces: number, procCoeff?: number, critTier?: number) => void;
  applyBleed: (enemy: Enemy, dps: number, duration: number, stackBonus: number) => void;
  applyBurn: (enemy: Enemy, dps: number, duration: number) => void;
  refreshNearbyBurns: (x: number, y: number, radius: number, duration: number, excludeId?: number) => void;
  triggerShatterExplosion: ItemHookContext['triggerShatterExplosion'];
  triggerStaticShock: (x: number, y: number, radius: number, damage: number) => void;
  triggerGravityPull: (x: number, y: number, radius: number, strength: number, projectileStall?: number) => void;
  plantStormCoil: (x: number, y: number, duration: number, maxActive: number, blastRadius: number, damage: number) => void;
  spawnBloodOrb: (x: number, y: number, z: number, healAmount: number) => void;
  spawnTimeGhost: (slot: 0 | 1, delay: number, powerMult: number, slowRadius: number, slowDuration: number, slowStrength: number) => void;
  unfoldMirror: (duration: number, damageMult: number, reflectMult: number) => void;
  markBountyTarget: (duration: number) => void;
  tryPhoenixRevive: (killsToRecharge: number, reviveRatio: number, blastRadius: number, blastDamage: number) => boolean;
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
  // Proc stack: coefficient/tier of the hit whose hooks are running, so delegate
  // spawners can thread childProcCoeff(parent, own) without signature churn.
  private readonly procCoeffStack = new Float32Array(MAX_HOOK_DEPTH * 2);
  private readonly procCritStack = new Int32Array(MAX_HOOK_DEPTH * 2);
  private procDepth = 0;

  private delegate!: CombatHookDelegate;

  // Bound callbacks (allocated once per CombatHooks instance)
  private readonly cbSpawnDelayedSlash: MutationHookContext['spawnDelayedSlash'] = (opts) => {
    this.delegate.spawnDelayedSlash(opts);
  };
  private readonly cbSpawnEmberBurst = (x: number, y: number, radius: number, damage: number): void => {
    this.delegate.spawnEmberBurst(x, y, radius, damage);
  };
  private readonly cbSpawnFrostBurst = (x: number, y: number, radius: number, damage: number, excludeId: number): void => {
    this.delegate.spawnFrostBurst(x, y, radius, damage, excludeId);
  };
  private readonly cbSpawnPrismShard = (x: number, y: number, z: number, excludeId: number, damage: number, color?: number): void => {
    this.delegate.spawnPrismShard(x, y, z, excludeId, damage, color);
  };
  private readonly cbSpawnOverkillBolt = (
    x: number,
    y: number,
    z: number,
    excludeId: number,
    damage: number,
    pierce: number,
  ): void => {
    this.delegate.spawnOverkillBolt(x, y, z, excludeId, damage, pierce);
  };
  private readonly cbApplySlow = (enemy: Enemy, duration: number): void => {
    this.delegate.applySlow(enemy, duration);
  };
  private readonly cbMarkEnemy = (enemy: Enemy, duration: number): void => {
    this.delegate.markEnemy(enemy, duration);
  };
  private readonly cbBounceMark = (source: Enemy, dirX: number, dirY: number, duration: number): void => {
    this.delegate.bounceMark(source, dirX, dirY, duration);
  };
  private readonly cbEmitVacuumPulse = (x: number, y: number, z: number, radius: number): void => {
    this.delegate.emitVacuumPulse(x, y, z, radius);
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
    style?: ShockwaveStyle,
  ): void => {
    this.delegate.triggerShockwave(x, y, radius, damage, color, eraseOrbs, slowDur, kbXY, kbZ, style);
  };
  private readonly cbTriggerAdrenaline = (duration: number): void => {
    const w = this.currentWorld;
    if (!w) return;
    const stacks = Math.max(1, w.getMutationStacks('frenzy_tempo'));
    w.player.adrenalineAtkMult = Math.min(1.45, 1.26 + (stacks - 1) * 0.03);
    w.player.adrenalineCritBonus = Math.min(0.25, 0.1 + (stacks - 1) * 0.02);
    w.player.adrenalineSpeedMult = Math.min(1.32, 1.18 + (stacks - 1) * 0.02);
    w.player.adrenalineTimer = Math.max(w.player.adrenalineTimer, duration);
    w.recomputeStats();
  };
  private readonly cbGrantSlipstream = (duration: number): void => {
    const w = this.currentWorld;
    if (!w) return;
    const bloodStacks = w.getMutationStacks('blood_tempo');
    w.player.slipstreamPower =
      bloodStacks > 0 ? Math.min(1.85, 1.5 + (bloodStacks - 1) * 0.04) : 1.55;
    w.player.slipstreamTimer = Math.max(w.player.slipstreamTimer, duration);
    w.recomputeStats();
  };
  private readonly cbInterruptAttack = (enemy: Enemy): void => {
    const w = this.currentWorld;
    if (!w || enemy.aiPhase !== 'windup') return;
    enemy.aiPhase = 'recover';
    enemy.aiTimer = 0.35;
    for (let i = w.activeTelegraphCount - 1; i >= 0; i--) {
      if (w.telegraphs[i]!.casterId === enemy.id) w.releaseTelegraph(i);
    }
  };
  private readonly cbPulse: MutationHookContext['pulse'] = (cue, x, y, z, color, radius) => {
    const w = this.currentWorld;
    if (!w) return;
    w.events.push(cue, x, y, z, 0, 0, 1, color);
    w.spawnRingParticle(x, y, z, 5, radius, color, 0.22, true);
    const cold = cue === 'stagger' || cue === 'weaken';
    w.spawnParticleBurst(x, y, z, radius > 35 ? 12 : 4, color, 45, radius * 4, 2, 5,
      0.16, 0.4, cold ? 350 : -110, cold ? 'shard' : 'ember', true);
  };
  private readonly cbTickSoulHeal = (everyN: number, healAmount: number): void => {
    const w = this.currentWorld;
    if (!w) return;
    w.player.soulHealCounter++;
    if (w.player.soulHealCounter >= everyN) {
      w.player.soulHealCounter = 0;
      const p = w.player;
      const healed = w.healPlayer(healAmount);
      if (healed > 0) {
        w.acquireDamageNumber(p.x, p.y, 54, healed, false, false, true);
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
    this.delegate.triggerChainLightning(x, y, z, excludeId, damage, bounces, this.currentProcCoeff(), this.currentProcCritTier());
  };
  private readonly cbApplyBleed = (
    enemy: Enemy,
    dps: number,
    duration: number,
    stackBonus: number,
  ): void => {
    if (enemy.bleedTimer <= 0) this.currentWorld?.events.pushOnce('bleed_apply', enemy.x, enemy.y, enemy.z);
    this.delegate.applyBleed(enemy, dps, duration, stackBonus);
  };
  private readonly cbApplyBurn = (enemy: Enemy, dps: number, duration: number): void => {
    if (enemy.burnTimer <= 0) this.currentWorld?.events.pushOnce('ignite', enemy.x, enemy.y, enemy.z);
    this.delegate.applyBurn(enemy, dps, duration);
  };
  private readonly cbRefreshNearbyBurns = (x: number, y: number, radius: number, duration: number, excludeId?: number): void => {
    this.delegate.refreshNearbyBurns(x, y, radius, duration, excludeId);
  };
  private readonly cbTriggerGravityPull = (x: number, y: number, radius: number, strength: number, projectileStall?: number): void => {
    this.delegate.triggerGravityPull(x, y, radius, strength, projectileStall);
  };
  private readonly cbPlantStormCoil = (
    x: number,
    y: number,
    duration: number,
    maxActive: number,
    blastRadius: number,
    damage: number,
  ): void => {
    this.delegate.plantStormCoil(x, y, duration, maxActive, blastRadius, damage);
  };
  private readonly cbSpawnBloodOrb = (x: number, y: number, z: number, healAmount: number): void => {
    this.delegate.spawnBloodOrb(x, y, z, healAmount);
  };
  private readonly cbSpawnTimeGhost = (
    slot: 0 | 1,
    delay: number,
    powerMult: number,
    slowRadius: number,
    slowDuration: number,
    slowStrength: number,
  ): void => {
    this.delegate.spawnTimeGhost(slot, delay, powerMult, slowRadius, slowDuration, slowStrength);
  };
  private readonly cbUnfoldMirror = (duration: number, damageMult: number, reflectMult: number): void => {
    this.delegate.unfoldMirror(duration, damageMult, reflectMult);
  };
  private readonly cbTickMirrorTimer = (dt: number, interval: number): boolean => {
    const w = this.currentWorld;
    if (!w) return false;
    w.player.mirrorTimer += dt;
    if (w.player.mirrorTimer >= interval) {
      w.player.mirrorTimer = 0;
      return true;
    }
    return false;
  };
  private readonly cbTickBountyTimer = (dt: number, interval: number): boolean => {
    const w = this.currentWorld;
    if (!w) return false;
    w.player.bountyTimer += dt;
    if (w.player.bountyTimer >= interval) {
      w.player.bountyTimer = 0;
      return true;
    }
    return false;
  };
  private readonly cbMarkBountyTarget = (duration: number): void => {
    this.delegate.markBountyTarget(duration);
  };
  private readonly cbTriggerMetronome = (duration: number): void => {
    const w = this.currentWorld;
    if (!w) return;
    w.player.metronomeTimer = Math.max(w.player.metronomeTimer, duration);
    w.recomputeStats();
    w.spawnRingParticle(w.player.x, w.player.y, 18, 10, 44, 0xfef08a, 0.2, true);
    w.events.push('metronome_tick', w.player.x, w.player.y, 24, 0, 0, 1, 0xfef08a);
  };
  private readonly cbIsPhoenixReady = (): boolean => {
    const w = this.currentWorld;
    if (!w) return false;
    return w.player.phoenixKillsLeft <= 0;
  };
  private readonly cbAddShieldMax = (_amount: number): void => {};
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
  private readonly cbTriggerShatterExplosion: ItemHookContext['triggerShatterExplosion'] = (
    x, y, radius, damage, excludeId, sound,
  ) => {
    this.delegate.triggerShatterExplosion(x, y, radius, damage, excludeId, sound);
  };
  private readonly cbTriggerStaticShock = (x: number, y: number, radius: number, damage: number): void => {
    this.delegate.triggerStaticShock(x, y, radius, damage);
  };
  private readonly cbHealPlayer = (amount: number): void => {
    const w = this.currentWorld;
    if (!w) return;
    const p = w.player;
    const healed = w.healPlayer(amount);
    if (healed > 0) {
      w.events.pushOnce('heal', p.x, p.y);
      w.spawnRingParticle(p.x, p.y, 16, 36, 8, 0x4ade80, 0.25, true);
      w.acquireDamageNumber(p.x, p.y, 54, healed, false, false, true);
    }
  };
  private readonly cbAddStaticCharge = (amount: number): void => {
    const w = this.currentWorld;
    if (!w) return;
    if (w.player.staticCharge >= 1) return;
    w.player.staticCharge = Math.min(1, w.player.staticCharge + amount);
    if (w.player.staticCharge >= 1) {
      w.events.push('static_ready', w.player.x, w.player.y);
      w.spawnRingParticle(w.player.x, w.player.y, 5, 42, 12, 0x7dd3fc, 0.18, true);
    }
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
  private readonly cbEmitCritSpark = (x: number, y: number, z: number): void => {
    const w = this.currentWorld;
    if (!w) return;
    w.events.pushOnce('kill_bell', x, y, z);
    w.spawnRingParticle(x, y, z, 8, 56, 0xfbbf24, 0.28, true);
    w.spawnLightningBolt(x, y, z, w.player.x, w.player.y, 26, 0xfef08a, 0.16);
    w.spawnParticleBurst(x, y, z, 9, 0xfef08a, 130, 290, 2, 4.5, 0.14, 0.28, 120, 'spark', true);
  };
  private readonly cbTryPhoenixRevive = (
    killsToRecharge: number,
    reviveRatio: number,
    blastRadius: number,
    blastDamage: number,
  ): boolean => {
    return this.delegate.tryPhoenixRevive(killsToRecharge, reviveRatio, blastRadius, blastDamage);
  };
  private readonly itemScratch: Enemy[] = new Array<Enemy>(128);
  private readonly cbKnockbackEnemiesInRadius = (
    x: number,
    y: number,
    radius: number,
    knockback: number,
    lift: number,
    slowDuration: number,
  ): void => {
    const w = this.currentWorld;
    if (!w) return;
    const cnt = w.spatialHash.queryRadius(x, y, radius, this.itemScratch);
    let hitAny = false;
    for (let i = 0; i < cnt; i++) {
      const e = this.itemScratch[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      hitAny = true;
      const dx = e.x - x;
      const dy = e.y - y;
      const d = Math.hypot(dx, dy) || 1;
      const resist = 1 - e.displacementResist;
      e.vx += (dx / d) * knockback * resist;
      e.vy += (dy / d) * knockback * resist;
      e.vz = Math.max(e.vz, lift * Math.max(0.45, resist));
      if (slowDuration > 0) this.delegate.applySlow(e, slowDuration);
    }
    if (hitAny) {
      w.spawnRingParticle(x, y, 18, 12, radius, 0x94a3b8, 0.24, true);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        w.spawnSlashLine(x + Math.cos(a) * 26, y + Math.sin(a) * 26, 20, a, 38, 0xe2e8f0, 0.18);
      }
      w.spawnParticleBurst(x, y, 22, 12, 0xe2e8f0, 90, 240, 2, 4.5, 0.14, 0.28, 150, 'shard', true);
      w.events.pushOnce('spiked_retaliate', x, y, 22);
    }
  };

  constructor() {
    this.mutContexts = Array.from({ length: MAX_HOOK_DEPTH }, () => ({
      stacks: 0,
      attackCounter: 0,
      isCrit: false,
      critTier: 0,
      procCoeff: 1,
      procCritTier: 0,
      damageDealt: 0,
      weaponDamage: 0,
      damageSource: 'projectile',
      killDepth: 0,
      overkillDamage: 0,
      hitDirX: 1,
      hitDirY: 0,
      playerX: 0,
      playerY: 0,
      spawnDelayedSlash: this.cbSpawnDelayedSlash,
      spawnEmberBurst: this.cbSpawnEmberBurst,
      spawnFrostBurst: this.cbSpawnFrostBurst,
      spawnPrismShard: this.cbSpawnPrismShard,
      spawnOverkillBolt: this.cbSpawnOverkillBolt,
      applySlow: this.cbApplySlow,
      markEnemy: this.cbMarkEnemy,
      bounceMark: this.cbBounceMark,
      emitVacuumPulse: this.cbEmitVacuumPulse,
      triggerShockwave: this.cbTriggerShockwave,
      triggerAdrenaline: this.cbTriggerAdrenaline,
      reduceAbilityCooldownRatio: this.cbReduceAbilityCooldownRatio,
      grantSlipstream: this.cbGrantSlipstream,
      healPlayer: this.cbHealPlayer,
      interruptAttack: this.cbInterruptAttack,
      pulse: this.cbPulse,
      tickSoulHeal: this.cbTickSoulHeal,
      tickTimer: this.cbTickTimer,
      isOverdrive: false,
      isStandingStill: false,
      playerVx: 0,
      playerVy: 0,
      playerFacingAngle: 0,
      isDashing: false,
      isSlipstreaming: false,
    }));

    this.itemContexts = Array.from({ length: MAX_HOOK_DEPTH }, () => ({
      stacks: 0,
      attackCounter: 0,
      isCrit: false,
      critTier: 0,
      procCoeff: 1,
      procCritTier: 0,
      isFullPassive: false,
      damageDealt: 0,
      weaponDamage: 0,
      damageSource: 'projectile',
      killDepth: 0,
      playerX: 0,
      playerY: 0,
      playerRadius: 16,
      playerMaxHp: 100,
      knockbackEnemiesInRadius: this.cbKnockbackEnemiesInRadius,
      reduceWeaponCooldownRatio: this.cbReduceWeaponCooldownRatio,
      reduceAbilityCooldownRatio: this.cbReduceAbilityCooldownRatio,
      triggerChainLightning: this.cbTriggerChainLightning,
      applyBleed: this.cbApplyBleed,
      applyBurn: this.cbApplyBurn,
      refreshNearbyBurns: this.cbRefreshNearbyBurns,
      triggerShatterExplosion: this.cbTriggerShatterExplosion,
      triggerStaticShock: this.cbTriggerStaticShock,
      triggerGravityPull: this.cbTriggerGravityPull,
      plantStormCoil: this.cbPlantStormCoil,
      spawnBloodOrb: this.cbSpawnBloodOrb,
      spawnTimeGhost: this.cbSpawnTimeGhost,
      unfoldMirror: this.cbUnfoldMirror,
      tickMirrorTimer: this.cbTickMirrorTimer,
      tickBountyTimer: this.cbTickBountyTimer,
      markBountyTarget: this.cbMarkBountyTarget,
      triggerMetronome: this.cbTriggerMetronome,
      isPhoenixReady: this.cbIsPhoenixReady,
      addShieldMax: this.cbAddShieldMax,
      tickRiftTimer: this.cbTickRiftTimer,
      healPlayer: this.cbHealPlayer,
      addStaticCharge: this.cbAddStaticCharge,
      consumeStaticCharge: this.cbConsumeStaticCharge,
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

  canTriggerCopy(): boolean {
    return Math.max(this.mutDepth, this.itemDepth, this.procDepth) < MAX_HOOK_DEPTH;
  }

  reset(): void {
    this.mutDepth = 0;
    this.itemDepth = 0;
    this.procDepth = 0;
  }

  /** Coefficient of the hit whose hooks are currently running (1 outside any hit). */
  currentProcCoeff(): number {
    return this.procDepth > 0 ? this.procCoeffStack[this.procDepth - 1]! : 1;
  }

  /** Raw crit tier of the running hit (0 outside any hit / no crit); spawned procs inherit this. */
  currentProcCritTier(): number {
    return this.procDepth > 0 ? this.procCritStack[this.procDepth - 1]! : 0;
  }

  /**
   * Store the running hit's coefficient/tier UNCHANGED: DamageSystem already applied
   * the full-passive coefficient boost when it built the effective coefficient, and
   * context acquisition applies the +1 crit tier exactly once. Re-boosting here would
   * compound (0.35 -> 0.525 -> 0.7875) and let dead cascades revive.
   */
  private pushProc(coeff: number, rawCritTier: number): void {
    const idx = Math.min(this.procCoeffStack.length - 1, this.procDepth++);
    this.procCoeffStack[idx] = normalizeProcCoeff(coeff);
    this.procCritStack[idx] = Math.max(0, Math.round(rawCritTier));
  }

  private popProc(): void {
    if (this.procDepth > 0) this.procDepth--;
  }

  private acquireMutCtx(
    world: World,
    stacks: number,
    damageSource: DamageSource,
    killDepth: number,
    critTier = 0,
    damageDealt = 0,
    overkillDamage = 0,
    hitDirX = 1,
    hitDirY = 0,
    procCoeff = 1,
  ): MutationHookContext {
    const idx = Math.min(MAX_HOOK_DEPTH - 1, this.mutDepth++);
    const ctx = this.mutContexts[idx]!;
    ctx.stacks = stacks;
    ctx.attackCounter = world.player.attackCounter;
    ctx.critTier = critTier;
    ctx.isCrit = critTier > 0;
    const fullPassive = world.player.momentum >= 0.99 || world.player.passiveOverdriveTimer > 0;
    // Coefficient arrives already boosted by DamageSystem — pass through unchanged.
    ctx.procCoeff = normalizeProcCoeff(procCoeff);
    ctx.procCritTier = effectiveProcCritTier(critTier, fullPassive);
    ctx.damageDealt = damageDealt;
    ctx.weaponDamage = world.computedWeaponStats.damage;
    ctx.damageSource = damageSource;
    ctx.killDepth = killDepth;
    ctx.overkillDamage = overkillDamage;
    ctx.hitDirX = hitDirX;
    ctx.hitDirY = hitDirY;
    ctx.playerX = world.player.x;
    ctx.playerY = world.player.y;
    ctx.playerVx = world.player.vx;
    ctx.playerVy = world.player.vy;
    ctx.playerFacingAngle = world.player.facingAngle;
    ctx.isDashing = world.player.dashTimer > 0;
    ctx.isSlipstreaming = world.player.slipstreamTimer > 0;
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
    critTier: number,
    damageDealt: number,
    damageSource: DamageSource,
    killDepth: number,
    procCoeff = 1,
  ): ItemHookContext {
    const idx = Math.min(MAX_HOOK_DEPTH - 1, this.itemDepth++);
    const ctx = this.itemContexts[idx]!;
    ctx.stacks = stacks;
    ctx.attackCounter = world.player.attackCounter;
    ctx.critTier = critTier;
    ctx.isCrit = critTier > 0;
    const fullPassive = world.player.momentum >= 0.99 || world.player.passiveOverdriveTimer > 0;
    ctx.isFullPassive = fullPassive;
    ctx.procCoeff = normalizeProcCoeff(procCoeff);
    ctx.procCritTier = effectiveProcCritTier(critTier, fullPassive);
    ctx.damageDealt = damageDealt;
    ctx.weaponDamage = world.computedWeaponStats.damage;
    ctx.damageSource = damageSource;
    ctx.killDepth = killDepth;
    ctx.playerX = world.player.x;
    ctx.playerY = world.player.y;
    ctx.playerRadius = world.player.radius;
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
        const ctx = this.acquireItemCtx(world, entry.stacks, 0, 0, 'projectile', 0);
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
        const ctx = this.acquireItemCtx(world, entry.stacks, 0, proj.damage, 'projectile', 0);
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
      const bonus = entry.def.getTargetDamageMult!(enemy, entry.stacks);
      if (bonus > 1) {
        world.events.pushOnce(entry.def.id === 'hunters_compass' ? 'hunters_compass' : 'bonus_hit', enemy.x, enemy.y, enemy.z);
        if (entry.def.id === 'hunters_compass') {
          world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 24, 0.78, 22, 0x34d399, 0.14);
          world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 24, -0.78, 22, 0x34d399, 0.14);
        }
      }
      mult *= bonus;
    }
    return mult;
  }

  runOnHit(
    world: World,
    proj: Projectile,
    enemy: Enemy,
    critTier: number,
    damageDealt: number,
    outKb: { xy: number; z: number },
    hitDirX = 1,
    hitDirY = 0,
    procCoeff = 1,
  ): void {
    const mutHooks = world.statResolver.mutationOnHitHooks;
    const itemHooks = world.statResolver.itemOnHitHooks;
    if (mutHooks.length === 0 && itemHooks.length === 0) return;
    const prev = this.currentWorld;
    this.currentWorld = world;
    this.pushProc(procCoeff, critTier);
    try {
      for (let i = 0; i < mutHooks.length; i++) {
        const entry = mutHooks[i]!;
        const ctx = this.acquireMutCtx(world, entry.stacks, 'projectile', 0, critTier, damageDealt, 0, hitDirX, hitDirY, procCoeff);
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
        const ctx = this.acquireItemCtx(world, entry.stacks, critTier, damageDealt, 'projectile', 0, procCoeff);
        try {
          const result = entry.def.onHit!(proj, enemy, ctx);
          if (result.overrideKnockbackXY !== undefined) outKb.xy = result.overrideKnockbackXY;
          if (result.overrideKnockbackZ !== undefined) outKb.z = result.overrideKnockbackZ;
        } finally {
          this.releaseItemCtx();
        }
      }
    } finally {
      this.popProc();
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
        const ctx = this.acquireItemCtx(world, entry.stacks, 0, baseDamage, 'ability', 0);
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
    critTier: number,
    damageDealt: number,
    killDepth: number,
    overkillDamage = 0,
    procCoeff = 1,
  ): void {
    const mutHooks = world.statResolver.mutationOnKillHooks;
    const itemHooks = world.statResolver.itemOnKillHooks;
    if (mutHooks.length === 0 && itemHooks.length === 0) return;
    const prev = this.currentWorld;
    this.currentWorld = world;
    this.pushProc(procCoeff, critTier);
    try {
      for (let i = 0; i < mutHooks.length; i++) {
        const entry = mutHooks[i]!;
        const ctx = this.acquireMutCtx(world, entry.stacks, damageSource, killDepth, critTier, damageDealt, overkillDamage, 1, 0, procCoeff);
        try {
          entry.def.onKill!(proj, enemy, ctx);
        } finally {
          this.releaseMutCtx();
        }
      }
      for (let i = 0; i < itemHooks.length; i++) {
        const entry = itemHooks[i]!;
        const ctx = this.acquireItemCtx(world, entry.stacks, critTier, damageDealt, damageSource, killDepth, procCoeff);
        try {
          entry.def.onKill!(proj, enemy, ctx);
        } finally {
          this.releaseItemCtx();
        }
      }
    } finally {
      this.popProc();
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
        const ctx = this.acquireItemCtx(world, entry.stacks, 0, world.computedWeaponStats.damage, 'ability', 0);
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

  runGetIncomingDamageMult(world: World, enemy: Enemy): number {
    const hooks = world.statResolver.itemGetIncomingDamageMultHooks;
    if (hooks.length === 0) return 1;
    let mult = 1;
    for (let i = 0; i < hooks.length; i++) {
      const entry = hooks[i]!;
      mult *= entry.def.getIncomingDamageMult!(enemy, entry.stacks);
    }
    return mult;
  }

  runOnEnemyAirborne(world: World, enemy: Enemy): void {
    const hooks = world.statResolver.itemOnEnemyAirborneHooks;
    if (hooks.length === 0) return;
    const prev = this.currentWorld;
    this.currentWorld = world;
    try {
      for (let i = 0; i < hooks.length; i++) {
        const entry = hooks[i]!;
        const ctx = this.acquireItemCtx(world, entry.stacks, 0, 0, 'ability', 0);
        try {
          entry.def.onEnemyAirborne!(enemy, ctx);
        } finally {
          this.releaseItemCtx();
        }
      }
    } finally {
      this.currentWorld = prev;
    }
  }

  runOnPlayerDamaged(world: World): void {
    const hooks = world.statResolver.itemOnPlayerDamagedHooks;
    if (hooks.length === 0) return;
    const prev = this.currentWorld;
    this.currentWorld = world;
    try {
      for (let i = 0; i < hooks.length; i++) {
        const entry = hooks[i]!;
        const ctx = this.acquireItemCtx(world, entry.stacks, 0, 0, 'ability', 0);
        try {
          entry.def.onPlayerDamaged!(ctx);
        } finally {
          this.releaseItemCtx();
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
        const ctx = this.acquireItemCtx(world, entry.stacks, 0, 0, 'revive', 0);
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
