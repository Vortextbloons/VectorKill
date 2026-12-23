import { spawnXpGem } from '../LootSystem';
import { WARD_RECHARGE_DELAY } from '../../data/items';
import { ELITE_MODIFIERS, getEnemyArchetype } from '../../data/enemies';
import { getPassiveBehavior, type PassiveContext, type PassiveHitModifier } from '../../data/passives';
import type { WeaponBlockContext, WeaponDamageContext } from '../../data/weaponBehavior';
import type { DamageRequest, DamageResult, DamageSource, Enemy, EnemyDeathKind, Projectile, StormCoil } from '../../data/types';
import { critTierDamageMultiplier, getCritTierColor, rollCritTier } from '../../data/weaponStats';
import {
  CHAIN_HOP_DECAY,
  SOURCE_PROC_COEFF,
  boostedProcCoeff,
  canProc,
  childProcCoeff,
  procCoeffOf,
  procCritTier,
} from '../../data/procScaling';
import { PRISM_REFRACT_KB_MULT } from '../../data/weapons/prismLock';
import type { World } from '../world/World';
import type { CombatHooks } from './CombatHooks';
import { applyDamagePolicyInto, createDamageRequest } from './DamagePolicies';
import { normalizeDirection, type DeathSystem } from './DeathSystem';
import { getEnemySlowFraction, outgoingDamage, type StatusEffectSystem } from './StatusEffectSystem';
import { UpgradeMechanics, type DamageStageContext } from './UpgradeMechanics';

const MAX_CHAIN_BOUNCES = 16;
/** Player shove impulse (velocity units) from a landed hit, before displacement resist. */
const PLAYER_SHOVE_IMPULSE = 560;

/**
 * Shared damage pipeline:
 * Request -> Source modifiers -> Target modifiers -> Crit calculation
 * -> Health application -> Hit hooks & knockback -> Feedback -> Death processing
 */
export class DamageSystem {
  private readonly swingKills = new Map<number, number>();
  private readonly chainHitIds = new Int32Array(MAX_CHAIN_BOUNCES + 1);
  private readonly chainCoilIds = new Int32Array(8);
  private readonly kbScratch = { xy: 0, z: 0 };
  private readonly dirScratch = { x: 1, y: 0 };
  // Reusable requests for AoE/chain loops (fully re-initialized per enemy before use,
  // so nested bursts during hooks cannot corrupt an outer loop's next iteration).
  private readonly burstReq: DamageRequest = createDamageRequest('explosion', {
    source: 'radial_burst', target: null!, baseDamage: 0, dirX: 0, dirY: 0,
  });
  private readonly chainReq: DamageRequest = createDamageRequest('secondaryEffect', {
    source: 'chain_lightning', target: null!, baseDamage: 0, dirX: 0, dirY: 0,
  });
  private onCoilArc: ((world: World, coil: StormCoil, fromX: number, fromY: number, fromZ: number, procCoeff?: number, critTier?: number) => void) | null = null;
  private readonly passiveModScratch: PassiveHitModifier = {
    damageBonus: 0,
    critBonus: 0,
    isLongshot: false,
  };
  private readonly passiveCtxScratch: PassiveContext = {
    player: null!,
    params: null!,
    markStatsDirty: () => {
      this.dirtyWorldRef?.recomputeStats();
    },
  };
  private dirtyWorldRef: World | null = null;
  private readonly damageCtxScratch: WeaponDamageContext = {
    world: null!,
    enemy: null!,
    damage: 0,
    killed: false,
  };
  private readonly blockCtxScratch: WeaponBlockContext = {
    world: null!,
    amount: 0,
    broken: false,
    dx: 0,
    dy: 0,
    dealRadialBurst: (x, y, radius, damage, color, excludeId, kbXY, kbZ, skipRing, procCoeff) =>
      this.dealRadialBurst(this.blockCtxScratch.world as World, x, y, radius, damage, color, excludeId ?? -1, kbXY, kbZ, skipRing, 'radial_burst', procCoeff),
  };
  // Depth-indexed scratch buffers prevent hostile AoE queries from corrupting outer hit loops.
  private readonly scratchPool: Enemy[][] = Array.from({ length: 8 }, () => new Array<Enemy>(128));
  private scratchDepth = 0;

  private acquireScratch(): Enemy[] {
    const buf = this.scratchPool[Math.min(this.scratchDepth, this.scratchPool.length - 1)]!;
    this.scratchDepth++;
    return buf;
  }

  private releaseScratch(): void {
    if (this.scratchDepth > 0) this.scratchDepth--;
  }

  private readonly mechanics: UpgradeMechanics;
  private readonly stageCtx: DamageStageContext = {
    world: null!,
    req: null!,
    proj: null,
    enemy: null!,
    dirX: 1,
    dirY: 0,
    dmgMult: 1,
    bonusCrit: 0,
    critMult: 1,
    isLongshot: false,
    isFullPassive: false,
    critTier: 0,
    isCrit: false,
    slowFraction: 0,
    finalDamage: 0,
    procCoeff: 1,
    procCritTier: 0,
  };

  constructor(
    private readonly hooks: CombatHooks,
    private readonly deaths: DeathSystem,
  ) {
    this.mechanics = new UpgradeMechanics(this);
  }

  bindStatuses(statuses: StatusEffectSystem): void {
    this.mechanics.bindStatuses(statuses);
  }

  bindCoilArcHandler(handler: (world: World, coil: StormCoil, fromX: number, fromY: number, fromZ: number, procCoeff?: number, critTier?: number) => void): void {
    this.onCoilArc = handler;
  }

  reset(): void {
    this.swingKills.clear();
    this.scratchDepth = 0;
    this.mechanics.reset();
  }

  clearSwing(projId: number): void {
    this.swingKills.delete(projId);
  }

  applyDamage(
    world: World,
    req: DamageRequest,
    proj: Projectile | null = null,
    outResult?: DamageResult,
  ): DamageResult {
    const res = outResult ?? {
      applied: false,
      finalDamage: 0,
      isCrit: false,
      critTier: 0,
      killed: false,
      knockbackXY: 0,
      knockbackZ: 0,
      procCoeff: 0,
    };
    const enemy = req.target;
    if (enemy.state !== 'alive') {
      res.applied = false;
      res.finalDamage = 0;
      res.isCrit = false;
      res.critTier = 0;
      res.killed = false;
      res.knockbackXY = 0;
      res.knockbackZ = 0;
      res.procCoeff = 0;
      return res;
    }

    normalizeDirection(req.dirX, req.dirY, this.dirScratch);
    const dirX = this.dirScratch.x;
    const dirY = this.dirScratch.y;

    let dmgMult = req.dmgMultiplier ?? 1;
    let bonusCrit = req.bonusCritChance ?? 0;
    let isLongshot = req.isLongshot ?? false;

    // Stage 1: Source modifiers (passive hit bonuses on projectiles)
    if (req.applySourceModifiers && req.triggerPassiveHit && proj) {
      const passiveBehavior = getPassiveBehavior(world.character.passive.id);
      if (passiveBehavior.onBeforeProjectileHit) {
        this.passiveModScratch.damageBonus = 0;
        this.passiveModScratch.critBonus = 0;
        this.passiveModScratch.isLongshot = false;
        this.dirtyWorldRef = world;
        this.passiveCtxScratch.player = world.player;
        this.passiveCtxScratch.params = world.passiveParams;
        passiveBehavior.onBeforeProjectileHit(
          this.passiveCtxScratch,
          proj,
          enemy,
          this.passiveModScratch,
        );
        this.dirtyWorldRef = null;
        dmgMult += this.passiveModScratch.damageBonus;
        bonusCrit += this.passiveModScratch.critBonus;
        if (this.passiveModScratch.isLongshot) isLongshot = true;
      }
    }

    const isFullPassive = world.player.momentum >= 0.99 || world.player.passiveOverdriveTimer > 0;
    // Full Momentum/Focus/Pressure supercharges every proc you trigger (+50% coefficient).
    const effectiveProcCoeff = req.fromPlayer ? boostedProcCoeff(procCoeffOf(req), isFullPassive) : procCoeffOf(req);
    const stage = this.stageCtx;
    stage.world = world;
    stage.req = req;
    stage.proj = proj;
    stage.enemy = enemy;
    stage.dirX = dirX;
    stage.dirY = dirY;
    stage.dmgMult = dmgMult;
    stage.bonusCrit = bonusCrit;
    stage.isLongshot = isLongshot;
    stage.isFullPassive = isFullPassive;
    stage.procCoeff = effectiveProcCoeff;
    stage.procCritTier = 0;

    this.mechanics.applyEarlySourceModifiers(stage);
    dmgMult = stage.dmgMult;
    bonusCrit = stage.bonusCrit;
    isLongshot = stage.isLongshot;

    // Conditional mutation & item damage multiplier hooks
    if (req.applySourceModifiers) {
      dmgMult *= this.hooks.runGetDamageMult(world, enemy);
    }

    stage.dmgMult = dmgMult;
    stage.bonusCrit = bonusCrit;
    this.mechanics.applyPostSourceModifiers(stage);
    dmgMult = stage.dmgMult;
    bonusCrit = stage.bonusCrit;
    const finalProcCoeff = stage.procCoeff;

    // Stage 2: Crit calculation. Total chance rolls a tier: each full 100% is a
    // guaranteed tier and the remainder chances the next one, scaling infinitely
    // (100% = tier 1, 200% = tier 2, 300% = tier 3, 150% = tier 1 or 2 at 50/50).
    const slowFraction = req.applyTargetModifiers ? getEnemySlowFraction(enemy) : 0;
    const critTier = rollCritTier((req.critChance ?? 0) + bonusCrit, req.canCrit);
    // Secondary procs don't re-roll crits, but their hooks/kills still scale by the
    // RAW tier of the hit that spawned them. Damage above used only the rolled tier;
    // the +1 full-passive tier is applied once, later, in CombatHooks acquisition.
    const hookCritTier = critTier > 0 ? critTier : Math.max(0, Math.round(req.inheritedCritTier ?? 0));
    const isCrit = critTier > 0;
    const critColor = getCritTierColor(critTier);
    let critMult = req.critMultiplier ?? world.computedWeaponStats.critMultiplier;

    stage.critTier = critTier;
    stage.isCrit = isCrit;
    stage.procCritTier = procCritTier(hookCritTier, isFullPassive);
    stage.slowFraction = slowFraction;
    stage.critMult = critMult;
    this.mechanics.modifyCritMultiplier(stage);
    critMult = stage.critMult;

    if (isCrit && req.triggerPassiveHit) {
      const passiveBehavior = getPassiveBehavior(world.character.passive.id);
      if (passiveBehavior.onProjectileCrit) {
        this.dirtyWorldRef = world;
        this.passiveCtxScratch.player = world.player;
        this.passiveCtxScratch.params = world.passiveParams;
        passiveBehavior.onProjectileCrit(this.passiveCtxScratch);
        this.dirtyWorldRef = null;
      }
      this.mechanics.onCrit(stage);
    }

    // Guiding Star / conditional on-hit skill reactions
    this.mechanics.onGuidingStar(stage);

    const damageSource = req.source;
    let dmg = req.baseDamage * dmgMult * critTierDamageMultiplier(critTier, critMult);

    // Target-side incoming damage multipliers (e.g. Seismic Anvil airborne bonus)
    dmg *= this.hooks.runGetIncomingDamageMult(world, enemy);
    dmg *= world.relics.incoming(world, enemy, req.fromPlayer);
    if (req.fromPlayer) dmg *= world.ordnance.outgoingMult();

    // Stage 3: Target modifiers (armor) — Greater Elites resolve both affix slots.
    const targetMods = req.applyTargetModifiers && !req.isExecute;
    if (targetMods) {
      for (let slot = 0; slot < 2; slot++) {
        const modId = slot === 0 ? enemy.eliteModifier : enemy.eliteModifier2;
        if (modId === 'none') continue;
        const elite = ELITE_MODIFIERS[modId];
        dmg *= 1 - elite.armorDamageReduction;
        // Damage direction points into the target, so frontal hits oppose the shield's heading.
        const timer = slot === 0 ? enemy.modifierTimer : enemy.modifierTimer2;
        if (elite.guard && timer > elite.guard.opening &&
            dirX * Math.cos(enemy.guardAngle) + dirY * Math.sin(enemy.guardAngle) < -0.45) {
          dmg *= 1 - elite.guard.reduction;
          if (enemy.hitFlashTimer <= 0) {
            world.spawnParticleBurst(enemy.x, enemy.y, 27, 7, elite.ringColor, 85, 200, 2, 4, 0.1, 0.23, 90, 'spark', true);
            world.events.push('enemy_signal', enemy.x, enemy.y, 20, -dirX, -dirY, 0.28, elite.ringColor);
          }
        }
      }
    }

    const rounded = Math.max(1, Math.round(dmg));
    const finalDmg = proj ? world.arts.onDamage(world, proj, enemy, rounded) : rounded;

    // Stage 4: Health application
    enemy.hp -= finalDmg;
    enemy.hitFlashTimer = 0.05;
    if (req.fromPlayer) {
      enemy.lastHitByPlayer = true;
      world.recordPlayerHitDealt(finalDmg, isCrit);
    }

    // Volatile elite: absorbs N player hits, then primes a telegraphed retaliation blast.
    if (targetMods && req.fromPlayer && enemy.hp > 0 && enemy.isElite) {
      const v1 = enemy.eliteModifier !== 'none' ? ELITE_MODIFIERS[enemy.eliteModifier].volatile : undefined;
      const v2 = enemy.eliteModifier2 !== 'none' ? ELITE_MODIFIERS[enemy.eliteModifier2].volatile : undefined;
      const volatile = v1 ?? v2;
      if (volatile) {
        enemy.affixCounter++;
        if (enemy.affixCounter >= volatile.hits) {
          enemy.affixCounter = 0;
          const arch = ELITE_MODIFIERS[v1 ? enemy.eliteModifier as Exclude<Enemy['eliteModifier'], 'none'> : enemy.eliteModifier2 as Exclude<Enemy['eliteModifier'], 'none'>];
          const volDmg = Math.round(volatile.damage * outgoingDamage(enemy) / (getEnemyArchetype(enemy.archetypeId).damage * arch.damageMult));
          world.spawnTelegraph(enemy.x, enemy.y, volatile.radius, volatile.windup, arch.ringColor, 'elite_blast', volDmg, enemy.id);
          world.spawnRingParticle(enemy.x, enemy.y, 8, 14, volatile.radius * 0.6, arch.ringColor, 0.3, true);
          world.spawnParticleBurst(enemy.x, enemy.y, 24, 12, arch.ringColor, 80, 240, 2, 4.5, 0.16, 0.34, 40, 'spark', true);
          world.events.push('elite_nova', enemy.x, enemy.y, 24, 0, 0, 1, arch.ringColor);
        }
      }
    }

    stage.finalDamage = finalDmg;
    // Physics/status reactions re-enter cascades from the enemy itself (wall slams,
    // Seismic landings, brazier impacts have no projectile or hook context).
    if (req.fromPlayer) {
      enemy.lastProcCoeff = finalProcCoeff;
      enemy.lastCritTier = hookCritTier;
    }
    this.mechanics.afterDamageApplied(stage);

    // Stage 5: Hit hooks & knockback calculation. The coefficient floor is the
    // cascade gate: below 0.15 a hit still deals damage but spawns no procs.
    this.kbScratch.xy = req.knockbackXY ?? 0;
    this.kbScratch.z = req.knockbackZ ?? 0;

    if (req.triggerOnHitHooks && proj && canProc(finalProcCoeff)) {
      this.hooks.runOnHit(world, proj, enemy, hookCritTier, finalDmg, this.kbScratch, dirX, dirY, finalProcCoeff, req.isMicroEcho === true);
    }

    // Allow item hooks (e.g. Seismic Anvil) to augment launches from abilities
    if (req.source === 'ability' && this.kbScratch.z > 0) {
      const extraZ = this.hooks.runOnEnemyLaunch(world, enemy, world.computedWeaponStats.damage);
      if (extraZ > 0) {
        this.kbScratch.z += extraZ;
      }
    }

    if (this.kbScratch.xy !== 0 || this.kbScratch.z > 0) {
      const kbResist = 1 - enemy.displacementResist;
      const refractKb = (enemy.refractTimer ?? 0) > 0 ? PRISM_REFRACT_KB_MULT : 1;
      if (req.fromPlayer && kbResist > 0) enemy.impulseTime = 0.45;
      if (this.kbScratch.xy !== 0) {
        enemy.vx += dirX * this.kbScratch.xy * kbResist * refractKb;
        enemy.vy += dirY * this.kbScratch.xy * kbResist * refractKb;
      }
      if (this.kbScratch.z > 0) {
        const appliedVz = this.kbScratch.z * Math.max(0.45, kbResist) * (refractKb > 1 ? 1.2 : 1);
        enemy.vz = Math.max(enemy.vz, appliedVz);
        enemy.lastLaunchVz = Math.max(enemy.lastLaunchVz, appliedVz);
        this.mechanics.onEnemyLaunched(stage);
      }
    }

    // Item hooks for launches/dash strikes (e.g. Wildfire Talisman burn refresh)
    if (req.isDashStrike || this.kbScratch.z > 0) {
      this.hooks.runOnEnemyAirborne(world, enemy);
    }

    // Stage 6: Hit feedback. Visual intensity grows with tier but is capped so
    // absurd stacked tiers stay readable; color and damage numbers still track tier.
    const tierPop = isCrit ? Math.min(critTier - 1, 4) : 0;
    if (req.emitHitVfx) {
      enemy.hitRecoilTimer = isCrit ? 0.2 + 0.02 * tierPop : 0.14;
      enemy.hitRecoilDirX = dirX;
      enemy.hitRecoilDirY = dirY;
      enemy.squash = Math.min(1, enemy.squash + (isCrit ? 0.55 + 0.11 * tierPop : 0.34));

      const slashAng = Math.atan2(dirY, dirX) + (Math.random() - 0.5) * 0.65;
      const coreColor = req.coreColor ?? 0xffffff;
      const fxColor = req.color ?? coreColor;
      world.spawnSlashLine(
        enemy.x,
        enemy.y,
        enemy.z + 24,
        slashAng,
        isCrit ? 26 + 4 * tierPop : 18,
        isCrit ? critColor : coreColor,
        isCrit ? 0.16 : 0.12,
      );
      if (isCrit) {
        world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 24, slashAng + Math.PI * 0.5, 18 + 3 * tierPop, getCritTierColor(critTier + 1), 0.13);
        world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 20, 5, 24 + 6 * tierPop, critColor, 0.14, true);
      }
      if (critTier >= 3) {
        world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 24, slashAng + Math.PI * 0.25, 22 + 3 * tierPop, 0xffffff, 0.12);
      }
      world.spawnParticleBurst(
        enemy.x,
        enemy.y,
        enemy.z + 24,
        isCrit ? 10 + 4 * tierPop : 5,
        isCrit ? critColor : fxColor,
        80,
        isCrit ? 260 + 35 * tierPop : 180,
        2,
        isCrit ? 4.5 + 0.5 * tierPop : 3.5,
        0.12,
        0.26,
        180,
        'spark',
        true,
      );
    }

    // Longshot feedback: crisp gold-emerald snap flare when an arrow hits past longshot range.
    if (isLongshot && req.emitHitVfx) {
      world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 22, 6, 36, 0x34d399, 0.2, true);
      world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 22, Math.atan2(dirY, dirX), 34, 0xfef08a, 0.16);
      world.events.pushOnce('longshot_hit', enemy.x, enemy.y, enemy.z + 24);
    }

    if (req.emitHitEvent) {
      if (isCrit) {
        world.run.addImpactStop(0.008 + 0.004 * tierPop);
        world.addShake(3.4 + 0.9 * tierPop, dirX, dirY);
        // Magnitude carries the tier so audio pitch can climb with it.
        world.events.push('crit', enemy.x, enemy.y, enemy.z + 24, dirX, dirY, critTier, critColor);
      } else {
        world.events.push('hit', enemy.x, enemy.y, enemy.z + 24, dirX, dirY, finalDmg, req.color ?? 0xffffff);
      }
    }

    if (req.showDamageNumber) {
      world.acquireDamageNumber(
        enemy.x,
        enemy.y,
        enemy.z + (req.source === 'projectile' ? 38 : 36),
        finalDmg,
        Boolean(req.forceCritDisplay || isCrit || isLongshot || req.isExecute),
        Boolean(req.isWallSlam),
        false,
        critTier,
        enemy.id,
      );
    }

    // Stage 7: Death processing
    let killed = false;
    if (enemy.hp <= 0) {
      killed = true;
      if (proj) {
        const count = (this.swingKills.get(proj.id) ?? 0) + 1;
        this.swingKills.set(proj.id, count);
        if (count >= 4) {
          world.run.addImpactStop();
          world.addShake(4.8, dirX, dirY);
        }
      }

      const preferredKind: EnemyDeathKind | undefined =
        req.preferredDeathKind ??
        (req.source === 'projectile'
          ? enemy.isElite
            ? 'shatter'
            : isCrit || Math.random() < 0.42
              ? 'bisect'
              : 'launch'
          : undefined);

      this.deaths.killEnemy(
        world,
        enemy,
        dirX,
        dirY,
        req.fromPlayer,
        preferredKind,
        req.source,
        req.triggerOnKillHooks ? proj : null,
        hookCritTier,
        finalDmg,
        finalProcCoeff,
      );
    }

    if (finalDmg > 0 && canProc(finalProcCoeff) && this.hooks.canTriggerCopy() && this.deaths.canTriggerCopy()) {
      world.relics.proc(world, damageSource, enemy, finalProcCoeff);
    }
    if (req.fromPlayer && finalDmg > 0 && canProc(finalProcCoeff) && this.deaths.canTriggerCopy()) {
      world.ordnance.onPlayerHit(
        world,
        this,
        enemy,
        finalDmg,
        dirX,
        dirY,
        finalProcCoeff,
        hookCritTier,
        damageSource,
        req.triggerOnHitHooks,
      );
    }
    res.applied = true;
    if (world.weaponBehavior.onDamage) {
      const ctx = this.damageCtxScratch;
      ctx.world = world;
      ctx.enemy = enemy;
      ctx.damage = finalDmg;
      ctx.killed = killed;
      world.weaponBehavior.onDamage(ctx);
    }
    res.finalDamage = finalDmg;
    res.isCrit = isCrit;
    res.critTier = critTier;
    res.killed = killed;
    res.knockbackXY = this.kbScratch.xy;
    res.knockbackZ = this.kbScratch.z;
    res.procCoeff = finalProcCoeff;
    return res;
  }


  dealRadialBurst(
    world: World,
    x: number,
    y: number,
    radius: number,
    damage: number,
    color: number,
    excludeId: number,
    kbXY = 140,
    kbZ = 90,
    skipRing = false,
    source: DamageSource = 'radial_burst',
    procCoeff?: number,
    inheritedCritTier = 0,
  ): void {
    const burstCoeff = procCoeff ?? SOURCE_PROC_COEFF[source];
    if (damage > 0) {
      world.ordnance.queueFuse(world, x, y, radius, damage, color, source);
    }
    if (!skipRing) {
      world.spawnRingParticle(x, y, 8, 12, radius, color, 0.26, true);
    }
    world.spawnParticleBurst(x, y, 16, 8, color, 70, 220, 2, 4.5, 0.14, 0.3, 200, 'spark', true);

    const scratch = this.acquireScratch();
    try {
      const count = world.spatialHash.queryRadius(x, y, radius, scratch);
      for (let i = 0; i < count; i++) {
        const e = scratch[i]!;
        if (e.id === excludeId || e.state !== 'alive' || e.spawnDelay > 0) continue;
        this.applyDamage(world, applyDamagePolicyInto(this.burstReq, 'explosion', {
          source,
          target: e,
          baseDamage: damage,
          dirX: e.x - x,
          dirY: e.y - y,
          knockbackXY: kbXY,
          knockbackZ: kbZ,
          color,
          procCoeff: burstCoeff,
          inheritedCritTier: inheritedCritTier || undefined,
        }));
      }
    } finally {
      this.releaseScratch();
    }
  }

  /** Tether Pin detonation: consumes all stored arrow damage and blasts it outward in an AoE. */

  /** Brittle Frost: extends the target's slow by 0.25s and spreads it to nearby enemies. */

  chainLightning(
    world: World,
    startX: number,
    startY: number,
    startZ: number,
    excludeId: number,
    damage: number,
    bounces: number,
    parentProcCoeff = 1,
    parentCritTier = 0,
    dropMiniGem = false,
    itemProcId?: string,
  ): void {
    let cx = startX;
    let cy = startY;
    let cz = startZ;
    let lastId = excludeId;

    const maxSteps = Math.min(MAX_CHAIN_BOUNCES, bounces);
    this.chainHitIds[0] = excludeId;
    let hitCount = 1;
    let coilHitCount = 0;
    // Each hop is a child proc of the last (parent x own, then x0.85 per jump):
    // a deep cascade fizzles out on its own instead of needing a hard bounce ban.
    let hopCoeff = childProcCoeff(parentProcCoeff, SOURCE_PROC_COEFF.chain_lightning);

    for (let b = 0; b < maxSteps; b++) {
      if (!canProc(hopCoeff)) break;
      const count = world.spatialHash.queryRadius(cx, cy, 210, world.queryScratch);
      let best: Enemy | null = null;
      let bestDSq = Number.POSITIVE_INFINITY;
      for (let i = 0; i < count; i++) {
        const cand = world.queryScratch[i]!;
        if (cand.state !== 'alive' || cand.spawnDelay > 0 || cand.id === lastId) continue;
        let seen = false;
        for (let h = 0; h < hitCount; h++) {
          if (this.chainHitIds[h] === cand.id) {
            seen = true;
            break;
          }
        }
        if (seen) continue;
        const dx = cand.x - cx;
        const dy = cand.y - cy;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDSq) {
          bestDSq = dSq;
          best = cand;
        }
      }

      // Check active Lightning Rod Storm Coils within bounce range (250px)
      let bestCoil: StormCoil | null = null;
      let bestCoilDSq = 250 * 250;
      if (this.onCoilArc && world.activeStormCoilCount > 0) {
        for (let ci = 0; ci < world.activeStormCoilCount; ci++) {
          const coil = world.stormCoils[ci]!;
          if (!coil.active || coil.triggerCooldown > 0) continue;
          let seenCoil = false;
          for (let h = 0; h < coilHitCount; h++) {
            if (this.chainCoilIds[h] === coil.id) {
              seenCoil = true;
              break;
            }
          }
          if (seenCoil) continue;
          const dx = coil.x - cx;
          const dy = coil.y - cy;
          const dSq = dx * dx + dy * dy;
          if (dSq < bestCoilDSq) {
            bestCoilDSq = dSq;
            bestCoil = coil;
          }
        }
      }

      if (bestCoil && (!best || bestCoilDSq <= bestDSq)) {
        if (coilHitCount < this.chainCoilIds.length) {
          this.chainCoilIds[coilHitCount++] = bestCoil.id;
        }
        this.onCoilArc!(world, bestCoil, cx, cy, cz, hopCoeff, parentCritTier);
        cx = bestCoil.x;
        cy = bestCoil.y;
        cz = 48;
        lastId = -1;
        hopCoeff *= CHAIN_HOP_DECAY;
        continue;
      }

      if (!best) break;
      if (hitCount < this.chainHitIds.length) {
        this.chainHitIds[hitCount++] = best.id;
      }

      world.spawnLightningBolt(cx, cy, cz, best.x, best.y, best.z + 24, 0x7dd3fc, 0.16);

      const hit = this.applyDamage(world, applyDamagePolicyInto(this.chainReq, 'secondaryEffect', {
        source: 'chain_lightning',
        target: best,
        baseDamage: damage,
        dirX: best.x - cx,
        dirY: best.y - cy,
        forceCritDisplay: true,
        color: 0x7dd3fc,
        procCoeff: hopCoeff,
        inheritedCritTier: parentCritTier || undefined,
      }));

      if (dropMiniGem && hit.killed) spawnXpGem(world, best.x, best.y, 1);
      if (itemProcId) this.hooks.notifyItemProc(world, best, itemProcId, hopCoeff, parentCritTier);
      cx = best.x;
      cy = best.y;
      cz = best.z + 24;
      lastId = best.id;
      hopCoeff *= CHAIN_HOP_DECAY;
    }
    if (hitCount > 1) world.events.push('chain_arc', startX, startY, startZ, 0, 0, hitCount - 1, 0x7dd3fc);
  }


  /** Catalyst Core: fractures an enemy with 2+ conditions, blasting AoE & spreading all active conditions. */

  /** Skybreaker: a launched enemy slams into the ground for heavy self-impact damage on touchdown. */

  /** Storm Aegis: spend the whole Wind Barrier on a 250%-of-barrier AoE pulse. */


  detonateTetherPin(world: World, enemy: Enemy): void {
    this.mechanics.detonateTetherPin(world, enemy);
  }

  handleLandingAoe(world: World, source: Enemy): void {
    this.mechanics.handleLandingAoe(world, source);
  }

  triggerCatalystFracture(world: World, source: Enemy, radius: number, damage: number): void {
    this.mechanics.triggerCatalystFracture(world, source, radius, damage);
  }

  handleSkyImpact(world: World, enemy: Enemy, damage: number): void {
    this.mechanics.handleSkyImpact(world, enemy, damage);
  }

  tryPhoenixRevive(
    world: World,
    killsToRecharge: number,
    reviveRatio: number,
    blastRadius: number,
    blastDamage: number,
  ): boolean {
    return this.mechanics.tryPhoenixRevive(world, killsToRecharge, reviveRatio, blastRadius, blastDamage);
  }

  triggerRicochetShockwave(world: World, x: number, y: number, excludeId: number, parentProcCoeff?: number, parentCritTier = 0): void {
    this.mechanics.triggerRicochetShockwave(world, x, y, excludeId, parentProcCoeff, parentCritTier);
  }

  /** Brittle shatter: a slowed/pinned enemy slammed into a wall, pillar, or foe bursts cold AoE. */
  triggerBrittleShatter(world: World, x: number, y: number, procCoeff?: number, critTier = 0): void {
    this.mechanics.triggerBrittleShatter(world, x, y, procCoeff, critTier);
  }

  drainDebt(world: World, dt: number): void {
    if (!world.travel.debt || world.player.hp <= 0) return;
    world.travel.drain(world, dt);
    if (world.player.hp <= 0) this.hooks.runOnFatalDamage(world);
  }

  hurtPlayer(world: World, damage: number, fromX: number, fromY: number, launchVz = 0): boolean {
    const p = world.player;
    if (p.invulnTimer > 0 || world.phase !== 'PLAYING') return false;

    // Displacement: landed hits shove the player (and optionally launch them),
    // scaled down by displacement resist (Iron Bracer / Titan Retaliation).
    const dispScale = 1 - Math.min(0.9, Math.max(0, world.computedWeaponStats.displacementResist));
    const dirLen = Math.hypot(fromX, fromY);
    if (dirLen > 0.001 && dispScale > 0) {
      p.vx += (fromX / dirLen) * PLAYER_SHOVE_IMPULSE * dispScale;
      p.vy += (fromY / dirLen) * PLAYER_SHOVE_IMPULSE * dispScale;
      if (launchVz > 0) p.vz = Math.max(p.vz, launchVz * dispScale);
    }

    const chargeArmor =
      p.chargeTimer > 0 && (p.chargeSlot === 0 || p.chargeSlot === 1)
        ? p.abilities[p.chargeSlot].params.chargeArmorBonus
        : 0;
    const totalDr = Math.min(0.75, world.computedWeaponStats.damageReduction + chargeArmor + (p.guardTimer > 0 ? 0.2 : 0));
    const mitigated = Math.max(1, Math.round(damage * (1 - totalDr)));

    // Jade Ward barrier absorbs incoming damage before health and resets recharge delay
    const jadeStacks = world.getItemStacks('jade_ward');
    p.shieldDelayTimer = jadeStacks > 0 ? Math.max(2, WARD_RECHARGE_DELAY - (jadeStacks - 1) * 0.3) : WARD_RECHARGE_DELAY;
    let remaining = mitigated;
    let absorbedTotal = 0;
    if (p.shieldHp > 0) {
      const absorbed = Math.min(p.shieldHp, remaining);
      p.shieldHp -= absorbed;
      remaining -= absorbed;
      absorbedTotal = absorbed;
      const broken = p.shieldHp === 0;
      if (world.weaponBehavior.onBlock) {
        const ctx = this.blockCtxScratch;
        ctx.world = world;
        ctx.amount = absorbed;
        ctx.broken = broken;
        ctx.dx = fromX;
        ctx.dy = fromY;
        world.weaponBehavior.onBlock(ctx);
      }
      world.spawnRingParticle(p.x, p.y, 20, 16, broken ? 74 : 48, 0x5eead4, 0.22, true);
      world.spawnParticleBurst(p.x, p.y, 28, broken ? 16 : 5, 0x99f6e4, 75, 210, 2, 4, 0.15, 0.38, 330, 'spark', true);
      world.events.push(broken ? 'shield_break' : 'shield_block', p.x, p.y, 24, fromX, fromY, absorbed, 0x5eead4);
      if (remaining === 0) {
        if (broken && jadeStacks > 0) {
          const burstDmg = Math.max(10, Math.round(world.computedWeaponStats.damage * (0.3 + jadeStacks * 0.1)));
          world.spawnParticleBurst(p.x, p.y, 24, 14, 0x34d399, 95, 270, 2.5, 5.5, 0.18, 0.4, 240, 'shard', true);
          world.events.pushOnce('jade_ward_shatter', p.x, p.y, 24);
          this.dealRadialBurst(world, p.x, p.y, 90, burstDmg, 0x5eead4, -1, 200, 80, true);
        }
        world.travel.hurt(world, fromX, fromY, false);
        world.recordPlayerHit(mitigated, absorbedTotal);
        this.hooks.runOnPlayerDamaged(world);
        // Shield-absorbed hits still count as being hit for mutation reactions (Titan/Adrenaline).
        this.hooks.runOnPlayerHurt(world);
        p.invulnTimer = 0.65;
        world.addShake(broken ? 6 : 3, fromX, fromY);
        world.addHitStop(0.032);
        world.addScreenFlash(0x5eead4, broken ? 0.15 : 0.07);
        // Storm Aegis: taking a hit while the barrier holds discharges what remains.
        this.mechanics.dischargeStormAegis(world);
        return true;
      }
    }
    remaining = world.travel.defer(world, remaining);
    const lostHp = Math.min(p.hp, remaining);
    p.hp = Math.max(0, p.hp - remaining);
    world.recordPlayerHit(mitigated, absorbedTotal + lostHp);
    world.travel.hurt(world, fromX, fromY, true);

    // Storm Aegis: a hit that reaches HP still discharges any barrier that held.
    this.mechanics.dischargeStormAegis(world);

    if (p.hp <= 0 && this.hooks.runOnFatalDamage(world)) {
      return true;
    }

    this.hooks.runOnPlayerDamaged(world);
    this.hooks.runOnPlayerHurt(world);

    p.invulnTimer = 0.65;
    p.hitFlashTimer = 0.16;
    world.addShake(11.5, fromX, fromY);
    world.addHitStop(0.032);
    world.addScreenFlash(0xef4444, 0.38);
    world.spawnParticleBurst(p.x, p.y, 24, 9, 0xef4444, 90, 240, 2, 4.8, 0.16, 0.36, 260, 'spark', true);
    world.spawnRingParticle(p.x, p.y, 12, 10, 44, 0xef4444, 0.2, true);
    const fl = Math.hypot(fromX, fromY) || 1;
    world.playerDeathDirX = fromX / fl;
    world.playerDeathDirY = fromY / fl;
    world.events.push('player_hurt', p.x, p.y, 24, fromX, fromY, lostHp, 0xef4444);
    world.acquireDamageNumber(p.x, p.y, 52, lostHp, false, false, false);
    return true;
  }

  /** Spiked Pauldron: enemies that hit you or your barrier are knocked back and slowed for 1.5s. */

  /** Ricochet Spurs: wall/pillar/enemy slam triggers a stun shockwave around the impact point. */
}
