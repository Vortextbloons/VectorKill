import {
  BURN_DURATION,
  RICOCHET_SHOCK_DMG_MULT,
  RICOCHET_SHOCK_RADIUS,
  RICOCHET_SHOCK_STACK_DMG,
  RICOCHET_SHOCK_STACK_RADIUS,
  RICOCHET_STUN_DURATION,
  SEISMIC_AIRBORNE_DMG_BONUS,
  SEISMIC_AIRBORNE_STACK_BONUS,
  SEISMIC_DOMINO_HEIGHT_RATIO,
  SPIKED_KNOCKBACK,
  SPIKED_SLOW_DURATION,
  SPIKED_STACK_KNOCKBACK,
  WARD_RECHARGE_DELAY,
  WILDFIRE_REFRESH_BASE_RADIUS,
  WILDFIRE_REFRESH_STACK_RADIUS,
} from '../../data/items';
import { ELITE_MODIFIERS } from '../../data/enemies';
import { RUIN_BRAND_AMP_PER_JUMP, RUIN_MARK_CRIT_BONUS } from '../../data/mutations';
import { getPassiveBehavior, type PassiveContext, type PassiveHitModifier } from '../../data/passives';
import type { WeaponBlockContext, WeaponDamageContext } from '../../data/weaponBehavior';
import type { DamageRequest, DamageResult, DamageSource, Enemy, EnemyDeathKind, Projectile, StormCoil } from '../../data/types';
import { critTierDamageMultiplier, getCritTierColor, rollCritTier } from '../../data/weaponStats';
import type { World } from '../world/World';
import type { CombatHooks } from './CombatHooks';
import { normalizeDirection, type DeathSystem } from './DeathSystem';
import {
  BASE_SLOW_STRENGTH,
  applyBurnStack,
  applySlowEffect,
  getEnemySlowFraction,
  TETHER_PIN_MAX_STACKS,
  TETHER_PIN_STORE_RATIO,
  type StatusEffectSystem,
} from './StatusEffectSystem';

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
  private statusesRef: StatusEffectSystem | null = null;
  private onCoilArc: ((world: World, coil: StormCoil, fromX: number, fromY: number, fromZ: number) => void) | null = null;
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
    dealRadialBurst: (x, y, radius, damage, color, excludeId, kbXY, kbZ, skipRing) =>
      this.dealRadialBurst(this.blockCtxScratch.world, x, y, radius, damage, color, excludeId ?? -1, kbXY, kbZ, skipRing),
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

  constructor(
    private readonly hooks: CombatHooks,
    private readonly deaths: DeathSystem,
  ) {}

  bindStatuses(statuses: StatusEffectSystem): void {
    this.statusesRef = statuses;
  }

  bindCoilArcHandler(handler: (world: World, coil: StormCoil, fromX: number, fromY: number, fromZ: number) => void): void {
    this.onCoilArc = handler;
  }

  reset(): void {
    this.swingKills.clear();
    this.scratchDepth = 0;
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

    const mech = world.skillMechanics;
    const isFullPassive =
      world.player.momentum >= 0.99 || world.player.passiveOverdriveTimer > 0;

    // Eagle Sovereign: at full Focus, every arrow counts as a longshot!
    if (mech.eagleSovereign && isFullPassive && proj && !isLongshot) {
      isLongshot = true;
      dmgMult += world.passiveParams.longshotDamageBonus;
      bonusCrit += world.passiveParams.longshotCritBonus;
    }

    // Horizon Piercer: arrows gain up to +65% damage the further they fly
    if (mech.horizonScaling && proj && proj.kind === 'arrow') {
      const travel = Math.hypot(enemy.x - proj.startX, enemy.y - proj.startY);
      dmgMult += Math.min(0.65, (travel / 520) * 0.65);
    }

    // Conditional mutation & item damage multiplier hooks
    if (req.applySourceModifiers) {
      dmgMult *= this.hooks.runGetDamageMult(world, enemy);
    }

    // Skybreaker: Kinetic Slash projectiles and Gale Step dash strikes always crit airborne targets.
    if (mech.skybreaker && enemy.z > 10 && ((proj && proj.kind === 'slash') || req.isDashStrike)) {
      bonusCrit += 1;
    }

    // Bouncing Brand: marked enemies transferred via hits amplify all incoming damage by +12% per jump (up to 6 jumps).
    if (req.applyTargetModifiers && enemy.markedTimer > 0 && enemy.markedJumps > 0) {
      dmgMult *= 1 + enemy.markedJumps * RUIN_BRAND_AMP_PER_JUMP;
    }

    // Stage 2: Crit calculation. Total chance rolls a tier: each full 100% is a
    // guaranteed tier and the remainder chances the next one, scaling infinitely
    // (100% = tier 1, 200% = tier 2, 300% = tier 3, 150% = tier 1 or 2 at 50/50).
    const slowFraction = req.applyTargetModifiers ? getEnemySlowFraction(enemy) : 0;
    const critTier = rollCritTier((req.critChance ?? 0) + bonusCrit, req.canCrit);
    const isCrit = critTier > 0;
    const critColor = getCritTierColor(critTier);
    let critMult = req.critMultiplier ?? world.computedWeaponStats.critMultiplier;
    if (proj && proj.boomerangState === 2 && proj.boomerangReturnCritBonus > 0) {
      critMult += proj.boomerangReturnCritBonus;
    }
    if (req.applyTargetModifiers && enemy.markedTimer > 0) {
      critMult += RUIN_MARK_CRIT_BONUS;
    }
    // Bastion Draw: while planted, every 1% DR grants +1.5% crit multiplier (additive).
    if (
      mech.bastionDraw &&
      (world.player.standStillTimer >= 0.15 || world.player.ghostAnchorTimer > 0)
    ) {
      const dr = Math.max(0, Math.min(0.75, world.computedWeaponStats.damageReduction));
      critMult += 1.5 * dr;
    }
    // Brittle Frost: +1% bonus crit damage per 1% Slow on the target.
    if (mech.brittleFrost && slowFraction > 0) {
      critMult += slowFraction;
    }

    if (isCrit && req.triggerPassiveHit) {
      const passiveBehavior = getPassiveBehavior(world.character.passive.id);
      if (passiveBehavior.onProjectileCrit) {
        this.dirtyWorldRef = world;
        this.passiveCtxScratch.player = world.player;
        this.passiveCtxScratch.params = world.passiveParams;
        passiveBehavior.onProjectileCrit(this.passiveCtxScratch);
        this.dirtyWorldRef = null;
      }
      if (mech.skirmisherEye) {
        world.player.skirmisherBuffTimer = 1.8 + Math.max(0, mech.skirmisherEyeRank - 1) * 0.4;
        world.player.momentum = Math.min(1, world.player.momentum + 0.18);
        world.recomputeStats();
      }
      // Eagle Sovereign / Horizon Piercer: crits burst a refracting spirit shard to a nearby enemy
      if ((mech.eagleSovereign && isFullPassive) || (mech.horizonScaling && isLongshot)) {
        const shardTarget = world.spatialHash.queryNearest(enemy.x, enemy.y, 260);
        if (shardTarget && shardTarget.id !== enemy.id) {
          world.spawnLightningBolt(enemy.x, enemy.y, enemy.z + 20, shardTarget.x, shardTarget.y, shardTarget.z + 20, 0x34d399, 0.14);
          shardTarget.hp -= Math.max(8, Math.round(req.baseDamage * 0.55));
        }
      }
      // Marked Prey: crits at full Focus drop a bonus sky arrow directly onto target
      if (mech.markedPrey && isFullPassive && world.player.markedPreyCd <= 0) {
        world.player.markedPreyCd = Math.max(0.35, 0.65 - Math.max(0, mech.markedPreyRank - 1) * 0.15);
        const sa = world.acquireSkyArrow();
        if (sa) {
          sa.x = enemy.x;
          sa.y = enemy.y;
          sa.z = 520;
          sa.vz = -1600;
          sa.radius = 68;
          sa.damage = Math.round(world.computedWeaponStats.damage * 1.45);
          sa.critChance = world.computedWeaponStats.critChance;
          sa.critMultiplier = world.computedWeaponStats.critMultiplier;
          sa.isFinal = false;
          sa.color = 0xa78bfa;
          sa.delay = 0.04;
          sa.slowDuration = 0;
          sa.burnDuration = 0;
          sa.implodePull = false;
        }
      }
    }

    // Guiding Star: hitting a slowed/burning/marked enemy calls down a bonus sky arrow
    if (
      mech.guidingStar &&
      req.applySourceModifiers &&
      world.player.guidingStarCd <= 0 &&
      (enemy.slowTimer > 0 || enemy.pinStacks > 0 || enemy.burnTimer > 0 || enemy.markedTimer > 0)
    ) {
      world.player.guidingStarCd = 0.85;
      const sa = world.acquireSkyArrow();
      if (sa) {
        sa.x = enemy.x;
        sa.y = enemy.y;
        sa.z = 500;
        sa.vz = -1550;
        sa.radius = 62;
        sa.damage = Math.round(world.computedWeaponStats.damage * 1.25);
        sa.critChance = world.computedWeaponStats.critChance;
        sa.critMultiplier = world.computedWeaponStats.critMultiplier;
        sa.isFinal = false;
        sa.color = 0xfbbf24;
        sa.delay = 0.05;
        sa.slowDuration = 0;
        sa.burnDuration = 0;
        sa.implodePull = false;
      }
    }

    let dmg = req.baseDamage * dmgMult * critTierDamageMultiplier(critTier, critMult);

    // Seismic Anvil: airborne enemies take +40% damage (+15% per extra rank) from ALL sources!
    if (enemy.z > 8) {
      const seismicStacks = world.getItemStacks('seismic_anvil');
      if (seismicStacks > 0) {
        dmg *= 1 + SEISMIC_AIRBORNE_DMG_BONUS + (seismicStacks - 1) * SEISMIC_AIRBORNE_STACK_BONUS;
      }
    }

    // Stage 3: Target modifiers (armor)
    if (req.applyTargetModifiers && !req.isExecute && enemy.eliteModifier !== 'none') {
      const elite = ELITE_MODIFIERS[enemy.eliteModifier];
      dmg *= 1 - elite.armorDamageReduction;
      // Damage direction points into the target, so frontal hits oppose the shield's heading.
      if (elite.guard && enemy.modifierTimer > elite.guard.opening &&
          dirX * Math.cos(enemy.guardAngle) + dirY * Math.sin(enemy.guardAngle) < -0.45) {
        dmg *= 1 - elite.guard.reduction;
        if (enemy.hitFlashTimer <= 0) {
          world.spawnParticleBurst(enemy.x, enemy.y, 27, 7, elite.ringColor, 85, 200, 2, 4, 0.1, 0.23, 90, 'spark', true);
          world.events.push('enemy_signal', enemy.x, enemy.y, 20, -dirX, -dirY, 0.28, elite.ringColor);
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
      world.damageDealt += finalDmg;
    }

    // Tether Pin: bow arrows stack Pinned (max 5) and bank 20% of dealt arrow damage.
    if (
      mech.tetherPin &&
      req.applySourceModifiers &&
      req.source === 'projectile' &&
      proj &&
      proj.kind === 'arrow' &&
      !proj.isAbility &&
      !proj.isChargedShot &&
      !proj.isSplitChild &&
      enemy.hp > 0
    ) {
      const pinCap = TETHER_PIN_MAX_STACKS + Math.max(0, mech.tetherPinRank - 1);
      enemy.pinStacks = Math.min(pinCap, enemy.pinStacks + 1);
      enemy.pinTimer = 5;
      enemy.pinDamage += finalDmg * TETHER_PIN_STORE_RATIO * (1 + Math.max(0, mech.tetherPinRank - 1) * 0.25);
      world.spawnParticleBurst(
        enemy.x,
        enemy.y,
        enemy.z + 22,
        3,
        0x5eead4,
        55,
        150,
        1.6,
        3.2,
        0.12,
        0.24,
        100,
        'shard',
        true,
      );
      world.events.pushOnce('tether_pin', enemy.x, enemy.y, enemy.z + 24);
    }

    // Brittle Frost: critting a slowed enemy extends the slow and spreads it outward.
    if (isCrit && mech.brittleFrost && slowFraction > 0 && req.applyTargetModifiers) {
      this.triggerBrittleFrost(world, enemy);
    }

    // Stage 5: Hit hooks & knockback calculation
    this.kbScratch.xy = req.knockbackXY ?? 0;
    this.kbScratch.z = req.knockbackZ ?? 0;

    if (req.triggerOnHitHooks && proj) {
      this.hooks.runOnHit(world, proj, enemy, critTier, finalDmg, this.kbScratch, dirX, dirY);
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
      if (req.fromPlayer && kbResist > 0) enemy.impulseTime = 0.45;
      if (this.kbScratch.xy !== 0) {
        enemy.vx += dirX * this.kbScratch.xy * kbResist;
        enemy.vy += dirY * this.kbScratch.xy * kbResist;
      }
      if (this.kbScratch.z > 0) {
        const appliedVz = this.kbScratch.z * Math.max(0.45, kbResist);
        enemy.vz = Math.max(enemy.vz, appliedVz);
        enemy.lastLaunchVz = Math.max(enemy.lastLaunchVz, appliedVz);
        if (world.getMutationStacks('hang_time_anchor') > 0 && !enemy.hangTimeSlamming && enemy.hangTimeTimer <= 0) {
          enemy.hangTimeArmed = true;
        }
        // Skybreaker: launched enemies carry a pending landing impact scaled by
        // launch height (peak from vz under 720 gravity) and their Max HP.
        if (mech.skybreaker && req.source === 'ability' && enemy.vz > 30) {
          const peak = (enemy.vz * enemy.vz) / (2 * 720);
          const pct = 0.07 + Math.min(0.13, peak * 0.0018);
          const impact = Math.round(enemy.maxHp * pct + world.computedWeaponStats.damage * 0.6);
          enemy.skyImpactDamage = Math.max(enemy.skyImpactDamage ?? 0, impact);
        }
      }
    }

    // Wildfire Talisman: dashing or launching a burning enemy refreshes all nearby burn timers
    if (
      enemy.burnTimer > 0 &&
      enemy.burnRefreshCooldown <= 0 &&
      (req.isDashStrike || this.kbScratch.z > 0)
    ) {
      const wfStacks = world.getItemStacks('ashen_talisman');
      if (wfStacks > 0 && this.statusesRef) {
        enemy.burnRefreshCooldown = 0.35;
        const rad = WILDFIRE_REFRESH_BASE_RADIUS + (wfStacks - 1) * WILDFIRE_REFRESH_STACK_RADIUS;
        this.statusesRef.refreshNearbyBurns(world, enemy.x, enemy.y, rad, BURN_DURATION, enemy.id);
      }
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
        critTier,
        finalDmg,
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
  ): void {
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
        this.applyDamage(world, {
          source,
          target: e,
          baseDamage: damage,
          dirX: e.x - x,
          dirY: e.y - y,
          fromPlayer: true,
          canCrit: false,
          knockbackXY: kbXY,
          knockbackZ: kbZ,
          color,
          applySourceModifiers: false,
          applyTargetModifiers: false,
          triggerOnHitHooks: false,
          triggerOnKillHooks: true,
          triggerPassiveHit: false,
          showDamageNumber: true,
        });
      }
    } finally {
      this.releaseScratch();
    }
  }

  /** Tether Pin detonation: consumes all stored arrow damage and blasts it outward in an AoE. */
  detonateTetherPin(world: World, enemy: Enemy): void {
    const stacks = enemy.pinStacks;
    const stored = enemy.pinDamage;
    enemy.pinStacks = 0;
    enemy.pinDamage = 0;
    enemy.pinTimer = 0;
    if (stacks <= 0 || stored < 1) return;

    const dmg = Math.max(1, Math.round(stored));
    const radius = 112 + stacks * 10;
    world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 10, 14, radius * 1.08, 0x5eead4, 0.34, true);
    world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 12, 8, radius * 0.58, 0xfef08a, 0.24, true);
    world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 8, 26, 6, 0xccfbf1, 0.2, true);
    world.spawnParticleBurst(
      enemy.x,
      enemy.y,
      enemy.z + 22,
      14 + stacks * 2,
      0x5eead4,
      120,
      340,
      2,
      5.2,
      0.18,
      0.4,
      160,
      'shard',
      true,
    );
    world.spawnParticleBurst(
      enemy.x,
      enemy.y,
      enemy.z + 22,
      8 + stacks,
      0xfef08a,
      90,
      260,
      2,
      4.4,
      0.14,
      0.32,
      80,
      'ember',
      true,
    );
    world.addShake(5 + stacks * 0.8, 0, 1);
    world.run.addImpactStop();
    world.events.push('tether_detonate', enemy.x, enemy.y, enemy.z + 22, 0, 0, stacks, 0x5eead4);
    this.dealRadialBurst(world, enemy.x, enemy.y, radius, dmg, 0x5eead4, -1, 150, 95, true, 'ability');
  }

  /** Brittle Frost: extends the target's slow by 0.25s and spreads it to nearby enemies. */
  private triggerBrittleFrost(world: World, enemy: Enemy): void {
    enemy.slowTimer = Math.min(8, Math.max(0, enemy.slowTimer) + 0.25);
    enemy.slowStrength = Math.max(enemy.slowStrength, BASE_SLOW_STRENGTH);
    const spreadDur = Math.min(2.5, Math.max(1.25, enemy.slowTimer));

    const scratch = this.acquireScratch();
    try {
      const count = world.spatialHash.queryRadius(enemy.x, enemy.y, 120, scratch);
      for (let i = 0; i < count; i++) {
        const other = scratch[i]!;
        if (other.id === enemy.id || other.state !== 'alive' || other.spawnDelay > 0) continue;
        applySlowEffect(other, spreadDur, BASE_SLOW_STRENGTH);
        world.spawnParticleBurst(
          other.x,
          other.y,
          other.z + 20,
          2,
          0x67e8f9,
          40,
          120,
          1.5,
          3,
          0.12,
          0.24,
          80,
          'shard',
          true,
        );
      }
    } finally {
      this.releaseScratch();
    }

    world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 10, 10, 120, 0x67e8f9, 0.28, true);
    world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 14, 4, 62, 0xbae6fd, 0.2, true);
    world.spawnParticleBurst(
      enemy.x,
      enemy.y,
      enemy.z + 24,
      7,
      0xbae6fd,
      70,
      220,
      2,
      4.5,
      0.14,
      0.32,
      140,
      'shard',
      true,
    );
    world.events.pushOnce('brittle_frost', enemy.x, enemy.y, enemy.z + 24);
  }

  chainLightning(
    world: World,
    startX: number,
    startY: number,
    startZ: number,
    excludeId: number,
    damage: number,
    bounces: number,
  ): void {
    let cx = startX;
    let cy = startY;
    let cz = startZ;
    let lastId = excludeId;

    const maxSteps = Math.min(MAX_CHAIN_BOUNCES, bounces);
    this.chainHitIds[0] = excludeId;
    let hitCount = 1;
    let coilHitCount = 0;

    for (let b = 0; b < maxSteps; b++) {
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
        this.onCoilArc!(world, bestCoil, cx, cy, cz);
        cx = bestCoil.x;
        cy = bestCoil.y;
        cz = 48;
        lastId = -1;
        continue;
      }

      if (!best) break;
      if (hitCount < this.chainHitIds.length) {
        this.chainHitIds[hitCount++] = best.id;
      }

      world.spawnLightningBolt(cx, cy, cz, best.x, best.y, best.z + 24, 0x7dd3fc, 0.16);

      this.applyDamage(world, {
        source: 'chain_lightning',
        target: best,
        baseDamage: damage,
        dirX: best.x - cx,
        dirY: best.y - cy,
        fromPlayer: true,
        canCrit: false,
        forceCritDisplay: true,
        color: 0x7dd3fc,
        applySourceModifiers: false,
        applyTargetModifiers: false,
        triggerOnHitHooks: false,
        triggerOnKillHooks: true,
        triggerPassiveHit: false,
        showDamageNumber: true,
      });

      cx = best.x;
      cy = best.y;
      cz = best.z + 24;
      lastId = best.id;
    }
    if (hitCount > 1) world.events.push('chain_arc', startX, startY, startZ, 0, 0, hitCount - 1, 0x7dd3fc);
  }

  handleLandingAoe(world: World, source: Enemy): void {
    const r = source.launchAoeRadius;
    const dmg = Math.max(8, Math.round(source.launchAoeDamage));
    const seismicStacks = world.getItemStacks('seismic_anvil');
    const canDomino = seismicStacks > 0 && source.seismicChainDepth < 2 && source.lastLaunchVz > 95;
    const dominoZ = canDomino ? Math.max(105, source.lastLaunchVz * SEISMIC_DOMINO_HEIGHT_RATIO) : 80;

    world.spawnRingParticle(source.x, source.y, 6, 10, r, 0xf97316, 0.3, true);
    if (canDomino) {
      world.spawnRingParticle(source.x, source.y, 10, 14, r * 0.72, 0xfef08a, 0.24, true);
      world.spawnDecal(source.x, source.y, r * 0.48, 0x1a120a, 'scorch', 6, 0.35);
      world.events.push('seismic_domino', source.x, source.y, 8, 0, 0, dominoZ, 0xfbbf24);
    }
    world.spawnParticleBurst(source.x, source.y, 8, canDomino ? 12 : 8, 0xfb923c, 80, 240, 2, 5, 0.15, 0.32, 240, 'spark', true);
    world.addShake(canDomino ? 5.2 : 3.8, 0, 1);
    world.events.push('landing_aoe', source.x, source.y, 6, 0, 0, dmg, 0xf97316);

    const scratch = this.acquireScratch();
    try {
      const count = world.spatialHash.queryRadius(source.x, source.y, r, scratch);
      for (let i = 0; i < count; i++) {
        const other = scratch[i]!;
        if (other.id === source.id || other.state !== 'alive') continue;
        if (canDomino && dominoZ >= 120) {
          other.seismicChainDepth = source.seismicChainDepth + 1;
          other.lastLaunchVz = Math.max(other.lastLaunchVz, dominoZ);
          other.launchAoeDamage = Math.max(other.launchAoeDamage, Math.round(dmg * SEISMIC_DOMINO_HEIGHT_RATIO));
          other.launchAoeRadius = Math.max(other.launchAoeRadius, Math.round(r * 0.85));
        }
        this.applyDamage(world, {
          source: 'landing_aoe',
          target: other,
          baseDamage: dmg,
          dirX: other.x - source.x,
          dirY: other.y - source.y,
          fromPlayer: true,
          canCrit: false,
          knockbackXY: 140,
          knockbackZ: dominoZ,
          color: 0xf97316,
          applySourceModifiers: false,
          applyTargetModifiers: false,
          triggerOnHitHooks: false,
          triggerOnKillHooks: true,
          triggerPassiveHit: false,
          showDamageNumber: true,
        });
      }
    } finally {
      this.releaseScratch();
    }
  }

  /** Catalyst Core: fractures an enemy with 2+ conditions, blasting AoE & spreading all active conditions. */
  triggerCatalystFracture(world: World, source: Enemy, radius: number, damage: number): void {
    const hasBleed = source.bleedStacks > 0 || source.bleedTimer > 0;
    const hasBurn = source.burnTimer > 0;
    const hasSlow = source.slowTimer > 0;
    const hasAir = source.z > 8;

    world.spawnRingParticle(source.x, source.y, source.z + 10, 12, radius, 0xfbbf24, 0.34, true);
    world.spawnRingParticle(source.x, source.y, source.z + 14, 8, radius * 0.65, hasBurn ? 0xf97316 : hasSlow ? 0x67e8f9 : 0xf43f5e, 0.25, true);
    world.spawnSlashLine(source.x, source.y, source.z + 24, 0.78, 42, 0xffffff, 0.2);
    world.spawnSlashLine(source.x, source.y, source.z + 24, -0.78, 42, 0xfbbf24, 0.2);
    world.spawnParticleBurst(source.x, source.y, source.z + 22, 16, 0xfef08a, 100, 290, 2, 5.5, 0.16, 0.36, 180, 'shard', true);
    world.run.addImpactStop();
    world.addShake(3.6, 0, 1);
    world.events.pushOnce('catalyst_fracture', source.x, source.y, source.z + 20);

    const scratch = this.acquireScratch();
    try {
      const count = world.spatialHash.queryRadius(source.x, source.y, radius, scratch);
      for (let i = 0; i < count; i++) {
        const other = scratch[i]!;
        if (other.id === source.id || other.state !== 'alive' || other.spawnDelay > 0) continue;
        if (hasBleed && this.statusesRef) {
          this.statusesRef.applyBleed(other, Math.max(4, source.bleedBaseDps), 3.5, source.bleedStackBonus || 0.35);
        }
        if (hasBurn) {
          applyBurnStack(other, Math.max(5, source.burnDps), BURN_DURATION);
        }
        if (hasSlow) {
          applySlowEffect(other, Math.max(2.0, source.slowTimer), Math.max(BASE_SLOW_STRENGTH, source.slowStrength));
        }
        this.applyDamage(world, {
          source: 'radial_burst',
          target: other,
          baseDamage: damage,
          dirX: other.x - source.x,
          dirY: other.y - source.y,
          fromPlayer: true,
          canCrit: false,
          knockbackXY: 165,
          knockbackZ: hasAir ? 210 : 75,
          color: 0xfbbf24,
          applySourceModifiers: false,
          applyTargetModifiers: false,
          triggerOnHitHooks: false,
          triggerOnKillHooks: true,
          triggerPassiveHit: false,
          showDamageNumber: true,
        });
      }
    } finally {
      this.releaseScratch();
    }
  }

  /** Skybreaker: a launched enemy slams into the ground for heavy self-impact damage on touchdown. */
  handleSkyImpact(world: World, enemy: Enemy, damage: number): void {
    const dmg = Math.max(1, Math.round(damage));
    world.spawnRingParticle(enemy.x, enemy.y, 6, 10, 68, 0xf43f5e, 0.3, true);
    world.spawnParticleBurst(enemy.x, enemy.y, 8, 10, 0xfb7185, 90, 240, 2, 5, 0.15, 0.34, 240, 'spark', true);
    world.spawnDecal(enemy.x, enemy.y, enemy.radius * 1.5, 0x1a0b12, 'rubble', 7, 0.4);
    world.addShake(5, 0, 1);
    world.events.push('skybreaker_slam', enemy.x, enemy.y, 8, 0, 0, dmg, 0xf43f5e);
    this.applyDamage(world, {
      source: 'landing_aoe',
      target: enemy,
      baseDamage: dmg,
      dirX: 0,
      dirY: 1,
      fromPlayer: true,
      canCrit: false,
      color: 0xf43f5e,
      preferredDeathKind: 'launch',
      applySourceModifiers: false,
      applyTargetModifiers: false,
      triggerOnHitHooks: false,
      triggerOnKillHooks: true,
      triggerPassiveHit: false,
      showDamageNumber: true,
      emitHitVfx: false,
      emitHitEvent: false,
    });
  }

  /** Storm Aegis: spend the whole Wind Barrier on a 250%-of-barrier AoE pulse. */
  private dischargeStormAegis(world: World): void {
    const p = world.player;
    if (!world.skillMechanics.stormAegis || p.shieldHp <= 0) return;
    const pulse = Math.round(p.shieldHp * 2.5);
    p.shieldHp = 0;
    world.spawnRingParticle(p.x, p.y, 20, 14, 170, 0x5eead4, 0.3, true);
    world.spawnRingParticle(p.x, p.y, 16, 8, 110, 0xa78bfa, 0.24, true);
    world.spawnParticleBurst(p.x, p.y, 22, 12, 0x5eead4, 100, 280, 2, 4.5, 0.16, 0.34, 180, 'spark', true);
    world.events.push('storm_aegis_pulse', p.x, p.y, 22, 0, 0, pulse, 0x5eead4);
    world.addShake(5.5, 0, -1);
    this.dealRadialBurst(world, p.x, p.y, 160, pulse, 0x5eead4, -1, 260, 140, true, 'ability');
  }

  tryPhoenixRevive(
    world: World,
    killsToRecharge: number,
    reviveRatio: number,
    blastRadius: number,
    blastDamage: number,
  ): boolean {
    const p = world.player;
    if (p.phoenixKillsLeft > 0) return false;
    p.phoenixKillsLeft = Math.max(1, Math.round(killsToRecharge));
    world.recomputeStats();
    p.hp = Math.round(p.maxHp * reviveRatio);
    p.invulnTimer = 1.6;
    world.addHitStop(0.06);
    world.addShake(14, 0, -1);
    world.addScreenFlash(0xfbbf24, 0.55);
    world.spawnRingParticle(p.x, p.y, 16, 20, blastRadius, 0xfbbf24, 0.52, true);
    world.spawnRingParticle(p.x, p.y, 18, 10, blastRadius * 0.63, 0xfef08a, 0.36, true);
    world.spawnParticleBurst(p.x, p.y, 26, 28, 0xfbbf24, 140, 380, 3, 7, 0.25, 0.65, 160, 'spark', true);
    world.events.push('phoenix', p.x, p.y, 24, 0, 0, 1, 0xfbbf24);
    world.acquireDamageNumber(p.x, p.y, 60, p.hp, false, false, true);
    this.dealRadialBurst(world, p.x, p.y, blastRadius, blastDamage, 0xf97316, -1, 360, 200, true, 'revive');
    return true;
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
    if (p.shieldHp > 0) {
      const absorbed = Math.min(p.shieldHp, remaining);
      p.shieldHp -= absorbed;
      remaining -= absorbed;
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
          this.dealRadialBurst(world, p.x, p.y, 90, burstDmg, 0x5eead4, -1, 200, 80, true);
        }
        world.travel.hurt(world, fromX, fromY, false);
        this.triggerSpikedPauldron(world);
        p.invulnTimer = 0.65;
        world.addShake(broken ? 6 : 3, fromX, fromY);
        world.addHitStop(0.032);
        world.addScreenFlash(0x5eead4, broken ? 0.15 : 0.07);
        // Storm Aegis: taking a hit while the barrier holds discharges what remains.
        this.dischargeStormAegis(world);
        return true;
      }
    }
    remaining = world.travel.defer(world, remaining);
    const lostHp = Math.min(p.hp, remaining);
    p.hp = Math.max(0, p.hp - remaining);
    world.travel.hurt(world, fromX, fromY, true);

    // Storm Aegis: a hit that reaches HP still discharges any barrier that held.
    this.dischargeStormAegis(world);

    if (p.hp <= 0 && this.hooks.runOnFatalDamage(world)) {
      return true;
    }

    this.triggerSpikedPauldron(world);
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
  private triggerSpikedPauldron(world: World): void {
    const stacks = world.getItemStacks('spiked_pauldron');
    if (stacks <= 0) return;
    const p = world.player;
    const rad = p.radius + 95;
    const kb = SPIKED_KNOCKBACK + (stacks - 1) * SPIKED_STACK_KNOCKBACK;
    const scratch = this.acquireScratch();
    let hitAny = false;
    try {
      const cnt = world.spatialHash.queryRadius(p.x, p.y, rad, scratch);
      for (let i = 0; i < cnt; i++) {
        const e = scratch[i]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        hitAny = true;
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        const resist = 1 - e.displacementResist;
        e.vx += (dx / d) * kb * resist;
        e.vy += (dy / d) * kb * resist;
        e.vz = Math.max(e.vz, 95 * Math.max(0.45, resist));
        applySlowEffect(e, SPIKED_SLOW_DURATION, BASE_SLOW_STRENGTH);
      }
    } finally {
      this.releaseScratch();
    }
    if (hitAny) {
      world.spawnRingParticle(p.x, p.y, 18, 12, rad, 0x94a3b8, 0.24, true);
      world.spawnParticleBurst(p.x, p.y, 22, 10, 0xe2e8f0, 80, 220, 2, 4.2, 0.14, 0.28, 150, 'shard', true);
      world.events.pushOnce('spiked_retaliate', p.x, p.y, 22);
    }
  }

  /** Ricochet Spurs: wall/pillar/enemy slam triggers a stun shockwave around the impact point. */
  triggerRicochetShockwave(world: World, x: number, y: number, excludeId: number): void {
    const stacks = world.getItemStacks('ricochet_spurs');
    if (stacks <= 0) return;
    const rad = RICOCHET_SHOCK_RADIUS + (stacks - 1) * RICOCHET_SHOCK_STACK_RADIUS;
    const dmg = Math.max(18, Math.round(world.computedWeaponStats.damage * (RICOCHET_SHOCK_DMG_MULT + (stacks - 1) * RICOCHET_SHOCK_STACK_DMG)));
    world.spawnRingParticle(x, y, 12, 12, rad, 0x38bdf8, 0.3, true);
    world.spawnRingParticle(x, y, 16, 8, rad * 0.56, 0xfef08a, 0.2, true);
    world.spawnParticleBurst(x, y, 20, 12, 0xfef08a, 90, 240, 2, 4.5, 0.14, 0.3, 140, 'spark', true);
    world.events.pushOnce('ricochet_shockwave', x, y, 16);

    const scratch = this.acquireScratch();
    try {
      const cnt = world.spatialHash.queryRadius(x, y, rad, scratch);
      for (let i = 0; i < cnt; i++) {
        const e = scratch[i]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        e.stunTimer = Math.max(e.stunTimer, RICOCHET_STUN_DURATION);
        if (e.id === excludeId) continue;
        this.applyDamage(world, {
          source: 'wall_slam',
          target: e,
          baseDamage: dmg,
          dirX: e.x - x,
          dirY: e.y - y,
          fromPlayer: true,
          canCrit: false,
          knockbackXY: 140,
          knockbackZ: 85,
          color: 0x38bdf8,
          applySourceModifiers: false,
          applyTargetModifiers: false,
          triggerOnHitHooks: false,
          triggerOnKillHooks: true,
          triggerPassiveHit: false,
          showDamageNumber: true,
          isWallSlam: true,
        });
      }
    } finally {
      this.releaseScratch();
    }
  }
}
