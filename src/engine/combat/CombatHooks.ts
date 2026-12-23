import { ITEM_MAP, type ItemDefinition, type ItemHookContext } from '../../data/items';
import type { MutationHookContext, ShockwaveStyle } from '../../data/mutations';
import { childProcCoeff, normalizeProcCoeff, procCritTier as effectiveProcCritTier } from '../../data/procScaling';
import type { DamageSource, Enemy, Projectile } from '../../data/types';
import type { World } from '../world/World';

/** Maximum nested hook depth at which copies/procs may still spawn (`canTriggerCopy` gate). */
const MAX_HOOK_DEPTH = 8;
/** Larger preallocated context pool so deep chains dispatch without clobbering outer contexts. */
const HOOK_CONTEXT_CAPACITY = 64;
const PROC_STACK_CAPACITY = 64;

interface CombatHookDelegate {
  spawnDelayedSlash: MutationHookContext['spawnDelayedSlash'];
  spawnEmberBurst: (x: number, y: number, radius: number, damage: number) => void;
  spawnFrostBurst: (x: number, y: number, radius: number, damage: number, excludeId: number) => void;
  spawnPrismShard: (x: number, y: number, z: number, excludeId: number, damage: number, color?: number) => void;
  spawnOverkillBolt: (x: number, y: number, z: number, excludeId: number, damage: number, pierce: number) => void;
  applySlow: (enemy: Enemy, duration: number, strength?: number) => void;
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
  triggerChainLightning: (
    x: number,
    y: number,
    z: number,
    excludeId: number,
    damage: number,
    bounces: number,
    procCoeff?: number,
    critTier?: number,
    itemProcId?: string,
  ) => void;
  applyBleed: (enemy: Enemy, dps: number, duration: number, stackBonus: number) => void;
  applyBurn: (enemy: Enemy, dps: number, duration: number) => void;
  applyBurnRaw: (enemy: Enemy, dps: number, duration: number) => void;
  refreshNearbyBurns: (x: number, y: number, radius: number, duration: number, excludeId?: number) => void;
  triggerShatterExplosion: ItemHookContext['triggerShatterExplosion'];
  triggerStaticShock: (x: number, y: number, radius: number, damage: number) => void;
  triggerGravityPull: (x: number, y: number, radius: number, strength: number, projectileStall?: number) => void;
  plantStormCoil: (
    x: number,
    y: number,
    duration: number,
    maxActive: number,
    blastRadius: number,
    damage: number,
    sourceItemId?: string,
  ) => void;
  spawnBloodOrb: (x: number, y: number, z: number, healAmount: number) => void;
  spawnTimeGhost: (
    slot: 0 | 1,
    delay: number,
    powerMult: number,
    slowRadius: number,
    slowDuration: number,
    slowStrength: number,
  ) => void;
  unfoldMirror: (duration: number, damageMult: number, reflectMult: number) => void;
  markBountyTarget: (duration: number) => void;
  tryPhoenixRevive: (killsToRecharge: number, reviveRatio: number, blastRadius: number, blastDamage: number) => boolean;
  triggerThunderclap: (x: number, y: number, radius: number, damage: number) => void;
  triggerOrdnanceProc: ItemHookContext['triggerOrdnanceProc'];
  dealRadialBurst: ItemHookContext['dealRadialBurst'];
  triggerCatalystFracture: ItemHookContext['triggerCatalystFracture'];
  triggerWallSlamShockwave: ItemHookContext['triggerWallSlamShockwave'];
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
  private readonly procCoeffStack = new Float32Array(PROC_STACK_CAPACITY);
  private readonly procCritStack = new Int32Array(PROC_STACK_CAPACITY);
  private procDepth = 0;

  private delegate!: CombatHookDelegate;

  // Bound callbacks (allocated once per CombatHooks instance)
  private readonly cbSpawnDelayedSlash: MutationHookContext['spawnDelayedSlash'] = (opts) => {
    this.delegate.spawnDelayedSlash(opts);
  };
  private readonly cbSpawnEmberBurst = (x: number, y: number, radius: number, damage: number): void => {
    this.delegate.spawnEmberBurst(x, y, radius, damage);
  };
  private readonly cbSpawnFrostBurst = (
    x: number,
    y: number,
    radius: number,
    damage: number,
    excludeId: number,
  ): void => {
    this.delegate.spawnFrostBurst(x, y, radius, damage, excludeId);
  };
  private readonly cbSpawnPrismShard = (
    x: number,
    y: number,
    z: number,
    excludeId: number,
    damage: number,
    color?: number,
  ): void => {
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
  private readonly cbApplySlow = (enemy: Enemy, duration: number, strength?: number): void => {
    this.delegate.applySlow(enemy, duration, strength);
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
    w.player.adrenalineAtkMult = Math.min(1.45, 1.25 + (stacks - 1) * 0.03);
    w.player.adrenalineCritBonus = Math.min(0.25, 0.1 + (stacks - 1) * 0.02);
    w.player.adrenalineSpeedMult = Math.min(1.3, 1.2 + (stacks - 1) * 0.02);
    w.player.adrenalineTimer = Math.max(w.player.adrenalineTimer, duration);
    w.recomputeStats();
  };
  private readonly cbGrantSlipstream = (duration: number): void => {
    const w = this.currentWorld;
    if (!w) return;
    const bloodStacks = w.getMutationStacks('blood_tempo');
    w.player.slipstreamPower = bloodStacks > 0 ? Math.min(1.85, 1.5 + (bloodStacks - 1) * 0.04) : 1.55;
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
    w.spawnParticleBurst(
      x,
      y,
      z,
      radius > 35 ? 12 : 4,
      color,
      45,
      radius * 4,
      2,
      5,
      0.16,
      0.4,
      cold ? 350 : -110,
      cold ? 'shard' : 'ember',
      true,
    );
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
    w.player.weaponCooldownTimer = Math.max(0.02, w.player.weaponCooldownTimer * (1 - Math.min(1, ratio)));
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
    itemProcId?: string,
  ): void => {
    this.delegate.triggerChainLightning(
      x,
      y,
      z,
      excludeId,
      damage,
      bounces,
      this.currentProcCoeff(),
      this.currentProcCritTier(),
      itemProcId,
    );
  };
  private readonly cbApplyBleed = (enemy: Enemy, dps: number, duration: number, stackBonus: number): void => {
    if (enemy.bleedTimer <= 0) this.currentWorld?.events.pushOnce('bleed_apply', enemy.x, enemy.y, enemy.z);
    this.delegate.applyBleed(enemy, dps, duration, stackBonus);
  };
  private readonly cbApplyBurn = (enemy: Enemy, dps: number, duration: number): void => {
    if (enemy.burnTimer <= 0) this.currentWorld?.events.pushOnce('ignite', enemy.x, enemy.y, enemy.z);
    this.delegate.applyBurn(enemy, dps, duration);
  };
  private readonly cbApplyBurnRaw = (enemy: Enemy, dps: number, duration: number): void => {
    this.delegate.applyBurnRaw(enemy, dps, duration);
  };
  private readonly cbRefreshNearbyBurns = (
    x: number,
    y: number,
    radius: number,
    duration: number,
    excludeId?: number,
  ): void => {
    this.delegate.refreshNearbyBurns(x, y, radius, duration, excludeId);
  };
  private readonly cbTriggerGravityPull = (
    x: number,
    y: number,
    radius: number,
    strength: number,
    projectileStall?: number,
  ): void => {
    this.delegate.triggerGravityPull(x, y, radius, strength, projectileStall);
  };
  private readonly cbPlantStormCoil = (
    x: number,
    y: number,
    duration: number,
    maxActive: number,
    blastRadius: number,
    damage: number,
    sourceItemId?: string,
  ): void => {
    this.delegate.plantStormCoil(x, y, duration, maxActive, blastRadius, damage, sourceItemId);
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
  private readonly cbTickReaperKill = (): boolean => {
    const w = this.currentWorld;
    return w ? w.relics.tickReaperKill() : false;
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
    x,
    y,
    radius,
    damage,
    excludeId,
    sound,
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
  private readonly cbTriggerThunderclap = (x: number, y: number, radius: number, damage: number): void => {
    this.delegate.triggerThunderclap(x, y, radius, damage);
  };
  private readonly cbTriggerOrdnanceProc: ItemHookContext['triggerOrdnanceProc'] = (
    itemId,
    enemy,
    damage,
    procCoeff,
    critTier,
  ) => {
    this.delegate.triggerOrdnanceProc(itemId, enemy, damage, procCoeff, critTier);
  };
  private readonly cbDealRadialBurst: ItemHookContext['dealRadialBurst'] = (
    x,
    y,
    radius,
    damage,
    color,
    excludeId,
    kbXY,
    kbZ,
    skipRing,
  ) => {
    this.delegate.dealRadialBurst(x, y, radius, damage, color, excludeId, kbXY, kbZ, skipRing);
  };
  private readonly cbTriggerCatalystFracture: ItemHookContext['triggerCatalystFracture'] = (enemy, radius, damage) => {
    this.delegate.triggerCatalystFracture(enemy, radius, damage);
  };
  private readonly cbTriggerWallSlamShockwave: ItemHookContext['triggerWallSlamShockwave'] = (
    x,
    y,
    excludeId,
    radius,
    damage,
    stunDuration,
    procCoeff,
    parentCritTier,
  ) => {
    this.delegate.triggerWallSlamShockwave(x, y, excludeId, radius, damage, stunDuration, procCoeff, parentCritTier);
  };
  private readonly cbNotifyItemProc = (enemy: Enemy, itemId: string): void => {
    const w = this.currentWorld;
    if (!w) return;
    this.notifyItemProc(w, enemy, itemId, this.currentProcCoeff(), this.currentProcCritTier());
  };
  private readonly cbSpawnMicroEchoes: ItemHookContext['spawnMicroEchoes'] = (
    enemy,
    damage,
    count,
    duration,
    procCoeff,
    critTier,
    kind,
    color,
  ) => {
    const w = this.currentWorld;
    if (!w) return;
    const n = Math.max(1, Math.round(count));
    const interval = duration / n;
    for (let i = 0; i < n; i++) {
      const echo = w.acquireMicroEcho();
      if (!echo) break;
      echo.x = enemy.x;
      echo.y = enemy.y;
      echo.z = enemy.z;
      echo.dirX = enemy.x - w.player.x;
      echo.dirY = enemy.y - w.player.y;
      echo.targetId = enemy.id;
      echo.timer = interval * (i + 1);
      echo.damage = damage;
      echo.procCoeff = procCoeff;
      echo.critTier = critTier;
      echo.kind = kind;
      echo.color = color;
    }
    w.spawnRingParticle(enemy.x, enemy.y, enemy.z + 18, 6, 42, color, 0.2, true);
    w.spawnParticleBurst(enemy.x, enemy.y, enemy.z + 24, 7, 0xccfbf1, 80, 220, 1.8, 3.6, 0.1, 0.22, 120, 'shard', true);
    w.events.push('reed_split', enemy.x, enemy.y, enemy.z + 24, 0, 0, 1, color);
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
    this.mutContexts = Array.from({ length: HOOK_CONTEXT_CAPACITY }, () => ({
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
      applyBurn: this.cbApplyBurn,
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
      tickTimer: this.cbTickTimer,
      isOverdrive: false,
      isStandingStill: false,
      playerVx: 0,
      playerVy: 0,
      playerFacingAngle: 0,
      isDashing: false,
      isSlipstreaming: false,
    }));

    this.itemContexts = Array.from({ length: HOOK_CONTEXT_CAPACITY }, () => ({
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
      applyBurnRaw: this.cbApplyBurnRaw,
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
      tickReaperKill: this.cbTickReaperKill,
      markBountyTarget: this.cbMarkBountyTarget,
      triggerMetronome: this.cbTriggerMetronome,
      isPhoenixReady: this.cbIsPhoenixReady,
      tickRiftTimer: this.cbTickRiftTimer,
      healPlayer: this.cbHealPlayer,
      addStaticCharge: this.cbAddStaticCharge,
      consumeStaticCharge: this.cbConsumeStaticCharge,
      emitCritSpark: this.cbEmitCritSpark,
      tryPhoenixRevive: this.cbTryPhoenixRevive,
      notifyItemProc: this.cbNotifyItemProc,
      spawnMicroEchoes: this.cbSpawnMicroEchoes,
      triggerThunderclap: this.cbTriggerThunderclap,
      triggerOrdnanceProc: this.cbTriggerOrdnanceProc,
      dealRadialBurst: this.cbDealRadialBurst,
      triggerCatalystFracture: this.cbTriggerCatalystFracture,
      triggerWallSlamShockwave: this.cbTriggerWallSlamShockwave,
      isMicroEcho: false,
    }));
  }

  bindDelegate(delegate: CombatHookDelegate): void {
    this.delegate = delegate;
  }

  /** World of the hook run currently executing, if any. Single source of truth for delegate callbacks. */
  getWorld(): World | null {
    return this.currentWorld;
  }

  /** Re-entrantly activates `world` for delegate callbacks; returns the previous world to restore. */
  enterWorld(world: World): World | null {
    const prev = this.currentWorld;
    this.currentWorld = world;
    return prev;
  }

  /** Restores the world returned by `enterWorld`. */
  exitWorld(prev: World | null): void {
    this.currentWorld = prev;
  }

  withWorld<T>(world: World, fn: () => T): T {
    const prev = this.enterWorld(world);
    try {
      return fn();
    } finally {
      this.exitWorld(prev);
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
    if (this.procDepth <= 0) return 1;
    return this.procCoeffStack[Math.min(this.procDepth, this.procCoeffStack.length) - 1]!;
  }

  /** Raw crit tier of the running hit (0 outside any hit / no crit); spawned procs inherit this. */
  currentProcCritTier(): number {
    if (this.procDepth <= 0) return 0;
    return this.procCritStack[Math.min(this.procDepth, this.procCritStack.length) - 1]!;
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

  /**
   * Chimera Spool: when another owned item proc fires on an enemy, roll to bridge
   * into a different owned proc item on that same target (short per-target ICD).
   */
  notifyItemProc(world: World, enemy: Enemy, sourceItemId: string, procCoeff?: number, critTier = 0): void {
    // Content-declared proc bridge (e.g. Chimera Spool): no item id branches here.
    let bridgeDef: ItemDefinition | null = null;
    let bridgeStacks = 0;
    for (let i = 0; i < world.activeItems.length; i++) {
      const owned = world.activeItems[i]!;
      const def = ITEM_MAP[owned.id];
      if (!def?.procBridge || owned.stacks <= 0) continue;
      bridgeDef = def;
      bridgeStacks = owned.stacks;
      break;
    }
    if (!bridgeDef?.procBridge || bridgeStacks <= 0 || enemy.chimeraProcCooldown > 0) return;
    const bridge = bridgeDef.procBridge;
    const chance = Math.min(1, bridge.baseChance + (bridgeStacks - 1) * bridge.stackChance);
    if (world.rng.combat.next() >= chance) return;

    // Reservoir-sample ownership so this stays allocation-free if multiple items are eligible.
    let chosen: ItemDefinition | null = null;
    let count = 0;
    for (let i = 0; i < world.activeItems.length; i++) {
      const owned = world.activeItems[i]!;
      if (owned.id === sourceItemId || owned.id === bridgeDef.id || owned.stacks <= 0) continue;
      const def = ITEM_MAP[owned.id];
      if (!def || !def.fireProc) continue;
      count++;
      if (count === 1 || world.rng.combat.next() * count < 1) chosen = def;
    }
    if (!chosen) return;

    const targetDef = chosen;
    const stacks = world.getItemStacks(targetDef.id);
    const coeff = childProcCoeff(procCoeff ?? this.currentProcCoeff(), bridge.childFactor);
    const parsed = Number.parseInt(targetDef.accentColor.slice(1), 16);
    const color = Number.isFinite(parsed) ? parsed : 0xfbbf24;
    enemy.chimeraProcCooldown = bridge.icd;

    const prevWorld = this.enterWorld(world);
    try {
      world.events.push('chimera_bridge', enemy.x, enemy.y, enemy.z + 24, 0, 0, 1, color);
      world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 12, 10, 52, color, 0.24, true);
      world.spawnLightningBolt(world.player.x, world.player.y, 26, enemy.x, enemy.y, enemy.z + 24, color, 0.16);
      world.spawnParticleBurst(enemy.x, enemy.y, enemy.z + 24, 8, color, 70, 210, 2, 4, 0.14, 0.3, 120, 'spark', true);
      this.pushProc(coeff, critTier);
      const ctx = this.acquireItemCtx(
        world,
        stacks,
        critTier,
        world.computedWeaponStats.damage,
        'projectile',
        0,
        coeff,
      );
      try {
        targetDef.fireProc!(enemy, ctx);
      } finally {
        this.releaseItemCtx();
        this.popProc();
      }
    } finally {
      this.exitWorld(prevWorld);
    }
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
    procCritBasis = critTier,
  ): MutationHookContext {
    const idx = Math.min(HOOK_CONTEXT_CAPACITY - 1, this.mutDepth++);
    const ctx = this.mutContexts[idx]!;
    ctx.stacks = stacks;
    ctx.attackCounter = world.player.attackCounter;
    ctx.critTier = critTier;
    ctx.isCrit = critTier > 0;
    const fullPassive = world.player.momentum >= 0.99 || world.player.passiveOverdriveTimer > 0;
    // Coefficient arrives already boosted by DamageSystem — pass through unchanged.
    ctx.procCoeff = normalizeProcCoeff(procCoeff);
    ctx.procCritTier = effectiveProcCritTier(procCritBasis, fullPassive);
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
    isMicroEcho = false,
    procCritBasis = critTier,
  ): ItemHookContext {
    const idx = Math.min(HOOK_CONTEXT_CAPACITY - 1, this.itemDepth++);
    const ctx = this.itemContexts[idx]!;
    ctx.stacks = stacks;
    ctx.isMicroEcho = isMicroEcho;
    ctx.attackCounter = world.player.attackCounter;
    ctx.critTier = critTier;
    ctx.isCrit = critTier > 0;
    const fullPassive = world.player.momentum >= 0.99 || world.player.passiveOverdriveTimer > 0;
    ctx.isFullPassive = fullPassive;
    ctx.procCoeff = normalizeProcCoeff(procCoeff);
    ctx.procCritTier = effectiveProcCritTier(procCritBasis, fullPassive);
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
    const itemHooks = world.statResolver.itemHookBuckets.move.hooks;
    const mutHooks = world.statResolver.mutationHookBuckets.tick.hooks;
    if (itemHooks.length === 0 && mutHooks.length === 0) return;
    const prev = this.enterWorld(world);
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
      this.exitWorld(prev);
    }
  }

  runOnFire(world: World, proj: Projectile): void {
    const mutHooks = world.statResolver.mutationHookBuckets.fire.hooks;
    const itemHooks = world.statResolver.itemHookBuckets.fire.hooks;
    if (mutHooks.length === 0 && itemHooks.length === 0) return;
    const prev = this.enterWorld(world);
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
      this.exitWorld(prev);
    }
  }

  runOnProjectileUpdate(world: World, proj: Projectile, dt: number): void {
    const mutHooks = world.statResolver.mutationHookBuckets.update.hooks;
    if (mutHooks.length === 0) return;
    const prev = this.enterWorld(world);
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
      this.exitWorld(prev);
    }
  }

  runOnProjectileExpire(world: World, proj: Projectile): void {
    const mutHooks = world.statResolver.mutationHookBuckets.expire.hooks;
    if (mutHooks.length === 0) return;
    const prev = this.enterWorld(world);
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
      this.exitWorld(prev);
    }
  }

  runGetDamageMult(world: World, enemy: Enemy): number {
    const mutHooks = world.statResolver.mutationHookBuckets.damageMult.hooks;
    const itemHooks = world.statResolver.itemHookBuckets.targetDamageMult.hooks;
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
        if (entry.def.onBonusDamage) {
          entry.def.onBonusDamage(world, enemy, entry.stacks, bonus);
        } else {
          world.events.pushOnce('bonus_hit', enemy.x, enemy.y, enemy.z);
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
    isMicroEcho = false,
    inheritedCritTier = 0,
  ): void {
    const mutHooks = world.statResolver.mutationHookBuckets.hit.hooks;
    const itemHooks = world.statResolver.itemHookBuckets.hit.hooks;
    if (mutHooks.length === 0 && itemHooks.length === 0) return;
    const prev = this.enterWorld(world);
    // Inherited crit tiers scale proc outcomes but never make a secondary hit
    // count as a rolled critical hit for "on critical hit" item triggers.
    const scaledCritTier = critTier > 0 ? critTier : inheritedCritTier;
    this.pushProc(procCoeff, scaledCritTier);
    try {
      for (let i = 0; i < mutHooks.length; i++) {
        const entry = mutHooks[i]!;
        const ctx = this.acquireMutCtx(
          world,
          entry.stacks,
          'projectile',
          0,
          critTier,
          damageDealt,
          0,
          hitDirX,
          hitDirY,
          procCoeff,
          scaledCritTier,
        );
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
        const ctx = this.acquireItemCtx(
          world,
          entry.stacks,
          critTier,
          damageDealt,
          'projectile',
          0,
          procCoeff,
          isMicroEcho,
          scaledCritTier,
        );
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
      this.exitWorld(prev);
    }
  }

  runOnEnemyLaunch(world: World, enemy: Enemy, baseDamage: number): number {
    const hooks = world.statResolver.itemHookBuckets.enemyLaunch.hooks;
    if (hooks.length === 0) return 0;
    let extraZ = 0;
    const prev = this.enterWorld(world);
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
      this.exitWorld(prev);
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
    const mutHooks = world.statResolver.mutationHookBuckets.kill.hooks;
    const itemHooks = world.statResolver.itemHookBuckets.kill.hooks;
    if (mutHooks.length === 0 && itemHooks.length === 0) return;
    const prev = this.enterWorld(world);
    this.pushProc(procCoeff, critTier);
    try {
      for (let i = 0; i < mutHooks.length; i++) {
        const entry = mutHooks[i]!;
        const ctx = this.acquireMutCtx(
          world,
          entry.stacks,
          damageSource,
          killDepth,
          critTier,
          damageDealt,
          overkillDamage,
          1,
          0,
          procCoeff,
        );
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
      this.exitWorld(prev);
    }
  }

  runOnAbilityCast(world: World, slot: 0 | 1): void {
    const itemHooks = world.statResolver.itemHookBuckets.abilityCast.hooks;
    const mutHooks = world.statResolver.mutationHookBuckets.abilityCast.hooks;
    if (itemHooks.length === 0 && mutHooks.length === 0) return;
    const prev = this.enterWorld(world);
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
      this.exitWorld(prev);
    }
  }

  runGetIncomingDamageMult(world: World, enemy: Enemy): number {
    const hooks = world.statResolver.itemHookBuckets.incomingDamageMult.hooks;
    if (hooks.length === 0) return 1;
    let mult = 1;
    for (let i = 0; i < hooks.length; i++) {
      const entry = hooks[i]!;
      mult *= entry.def.getIncomingDamageMult!(enemy, entry.stacks);
    }
    return mult;
  }

  runOnEnemyAirborne(world: World, enemy: Enemy): void {
    const hooks = world.statResolver.itemHookBuckets.enemyAirborne.hooks;
    if (hooks.length === 0) return;
    const prev = this.enterWorld(world);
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
      this.exitWorld(prev);
    }
  }

  /** Computes the post-hit shield recharge delay from content-owned item modifiers. */
  shieldRechargeDelay(world: World, baseDelay: number): number {
    const hooks = world.statResolver.itemHookBuckets.shieldRechargeDelay.hooks;
    let delay = baseDelay;
    for (let i = 0; i < hooks.length; i++) {
      const entry = hooks[i]!;
      delay = entry.def.modifyShieldRechargeDelay!(entry.stacks, delay);
    }
    return delay;
  }

  runOnShieldBroken(world: World): void {
    const hooks = world.statResolver.itemHookBuckets.shieldBroken.hooks;
    for (let i = 0; i < hooks.length; i++) {
      const entry = hooks[i]!;
      entry.def.onShieldBroken!(world, entry.stacks, this.cbDealRadialBurst);
    }
  }

  runOnPlayerDamaged(world: World): void {
    const hooks = world.statResolver.itemHookBuckets.playerDamaged.hooks;
    if (hooks.length === 0) return;
    const prev = this.enterWorld(world);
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
      this.exitWorld(prev);
    }
  }

  runOnPlayerHurt(world: World): void {
    const mutHooks = world.statResolver.mutationHookBuckets.playerHurt.hooks;
    if (mutHooks.length === 0) return;
    const prev = this.enterWorld(world);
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
      this.exitWorld(prev);
    }
  }

  runOnFatalDamage(world: World): boolean {
    const hooks = world.statResolver.itemHookBuckets.fatalDamage.hooks;
    if (hooks.length === 0) return false;
    const prev = this.enterWorld(world);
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
      this.exitWorld(prev);
    }
    return false;
  }

  runOnDashContact(world: World, enemy: Enemy): void {
    const hooks = world.statResolver.itemHookBuckets.dashContact.hooks;
    if (hooks.length === 0) return;
    const prev = this.enterWorld(world);
    try {
      for (let i = 0; i < hooks.length; i++) {
        const entry = hooks[i]!;
        const ctx = this.acquireItemCtx(world, entry.stacks, 0, 0, 'projectile', 0);
        try {
          entry.def.onDashContact?.(enemy, ctx);
        } finally {
          this.releaseItemCtx();
        }
      }
    } finally {
      this.exitWorld(prev);
    }
  }

  runOnEnemyStatusTick(world: World, enemy: Enemy): void {
    const hooks = world.statResolver.itemHookBuckets.enemyStatusTick.hooks;
    if (hooks.length === 0) return;
    const prev = this.enterWorld(world);
    this.pushProc(enemy.lastProcCoeff, enemy.lastCritTier);
    try {
      for (let i = 0; i < hooks.length; i++) {
        const entry = hooks[i]!;
        const ctx = this.acquireItemCtx(
          world,
          entry.stacks,
          enemy.lastCritTier,
          0,
          'projectile',
          0,
          enemy.lastProcCoeff,
        );
        try {
          entry.def.onEnemyStatusTick?.(world, enemy, ctx);
        } finally {
          this.releaseItemCtx();
        }
      }
    } finally {
      this.popProc();
      this.exitWorld(prev);
    }
  }

  runOnLandingAoe(world: World, source: Enemy, landingCoeff: number): number {
    const hooks = world.statResolver.itemHookBuckets.landingAoe.hooks;
    if (hooks.length === 0) return 0;
    let dominoVz = 0;
    const prev = this.enterWorld(world);
    this.pushProc(source.lastProcCoeff, source.lastCritTier);
    try {
      for (let i = 0; i < hooks.length; i++) {
        const entry = hooks[i]!;
        const ctx = this.acquireItemCtx(
          world,
          entry.stacks,
          source.lastCritTier,
          0,
          'projectile',
          0,
          source.lastProcCoeff,
        );
        try {
          const value = entry.def.onLandingAoe?.(source, landingCoeff, ctx) ?? 0;
          if (value > dominoVz) dominoVz = value;
        } finally {
          this.releaseItemCtx();
        }
      }
    } finally {
      this.popProc();
      this.exitWorld(prev);
    }
    return dominoVz;
  }

  runWallSlamDamage(world: World): number {
    const hooks = world.statResolver.itemHookBuckets.wallSlamBonus.hooks;
    if (hooks.length === 0) return 0;
    const weaponDamage = world.computedWeaponStats.damage;
    let bonus = 0;
    for (let i = 0; i < hooks.length; i++) {
      const entry = hooks[i]!;
      bonus += entry.def.wallSlamBonus?.(weaponDamage, entry.stacks) ?? 0;
    }
    return bonus;
  }

  runOnWallSlamImpact(
    world: World,
    x: number,
    y: number,
    excludeId: number,
    procCoeff: number,
    parentCritTier: number,
  ): void {
    const hooks = world.statResolver.itemHookBuckets.wallSlamImpact.hooks;
    if (hooks.length === 0) return;
    const prev = this.enterWorld(world);
    this.pushProc(procCoeff, parentCritTier);
    try {
      for (let i = 0; i < hooks.length; i++) {
        const entry = hooks[i]!;
        const ctx = this.acquireItemCtx(world, entry.stacks, parentCritTier, 0, 'projectile', 0, procCoeff);
        try {
          entry.def.onWallSlamImpact?.(world, x, y, excludeId, procCoeff, parentCritTier, ctx);
        } finally {
          this.releaseItemCtx();
        }
      }
    } finally {
      this.popProc();
      this.exitWorld(prev);
    }
  }

  runOnBountyClaim(world: World, enemy: Enemy): number {
    const hooks = world.statResolver.itemHookBuckets.bountyClaim.hooks;
    if (hooks.length === 0) return 0;
    let mergedXp = 0;
    const prev = this.enterWorld(world);
    try {
      for (let i = 0; i < hooks.length; i++) {
        const entry = hooks[i]!;
        const ctx = this.acquireItemCtx(world, entry.stacks, 0, 0, 'projectile', 0);
        try {
          const value = entry.def.onBountyClaim?.(world, enemy, ctx) ?? 0;
          if (value > mergedXp) mergedXp = value;
        } finally {
          this.releaseItemCtx();
        }
      }
    } finally {
      this.exitWorld(prev);
    }
    return mergedXp;
  }
}
