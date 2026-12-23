import {
  BURN_DURATION,
  RICOCHET_SHOCK_DMG_MULT,
  RICOCHET_SHOCK_RADIUS,
  RICOCHET_SHOCK_STACK_DMG,
  RICOCHET_SHOCK_STACK_RADIUS,
  RICOCHET_STUN_DURATION,
  SEISMIC_DOMINO_HEIGHT_RATIO,
} from '../../data/items';
import { RUIN_BRAND_AMP_PER_JUMP, RUIN_MARK_CRIT_BONUS } from '../../data/mutations';
import {
  PRISM_FRACTURE_CRIT_PER_STACK,
  PRISM_FRACTURE_DMG_PER_STACK,
  PRISM_FRACTURE_PROC_PER_STACK,
} from '../../data/weapons/prismLock';
import { SOURCE_PROC_COEFF, canProc, childProcCoeff, critProcScale, isAirborne, procCritTier } from '../../data/procScaling';
import { enemyHasStatus, enemyHasTag } from '../../data/statusEffects';
import type { DamageRequest, Enemy, Projectile } from '../../data/types';
import type { World } from '../world/World';
import { applyDamagePolicyInto, createDamageRequest } from './DamagePolicies';
import {
  BASE_SLOW_STRENGTH,
  applyBurnStack,
  applySlowEffect,
  spreadStatusEffects,
  TETHER_PIN_MAX_STACKS,
  TETHER_PIN_STORE_RATIO,
  type StatusEffectSystem,
} from './StatusEffectSystem';
import type { DamageSystem } from './DamageSystem';

/**
 * Mutable per-hit view shared between the core damage pipeline and
 * upgrade/skill reactions. Reused per applyDamage call (zero allocation).
 */
export interface DamageStageContext {
  world: World;
  req: DamageRequest;
  proj: Projectile | null;
  enemy: Enemy;
  dirX: number;
  dirY: number;
  dmgMult: number;
  bonusCrit: number;
  critMult: number;
  isLongshot: boolean;
  isFullPassive: boolean;
  critTier: number;
  isCrit: boolean;
  slowFraction: number;
  finalDamage: number;
  /** Effective proc coefficient of this hit (full-passive boosted). */
  procCoeff: number;
  /** Crit tier for proc scaling (raw tier + 1 at full passive when critting). */
  procCritTier: number;
}

/**
 * Content reactions for character skill mechanics and set-piece upgrades.
 * Kept out of DamageSystem so the core pipeline stays generic and hook-driven.
 */
export class UpgradeMechanics {
  private statusesRef: StatusEffectSystem | null = null;
  // Reusable request for AoE loops (fully re-initialized per enemy before use).
  private readonly aoeReq: DamageRequest = createDamageRequest('secondaryEffect', {
    source: 'radial_burst', target: null!, baseDamage: 0, dirX: 0, dirY: 0,
  });
  private readonly scratchPool: Enemy[][] = Array.from({ length: 8 }, () => new Array<Enemy>(128));
  private scratchDepth = 0;

  constructor(private readonly damage: DamageSystem) {}

  bindStatuses(statuses: StatusEffectSystem): void {
    this.statusesRef = statuses;
  }

  reset(): void {
    this.scratchDepth = 0;
  }

  private acquireScratch(): Enemy[] {
    const buf = this.scratchPool[Math.min(this.scratchDepth, this.scratchPool.length - 1)]!;
    this.scratchDepth++;
    return buf;
  }

  private releaseScratch(): void {
    if (this.scratchDepth > 0) this.scratchDepth--;
  }

  // ---- Damage pipeline hooks ----

  /** Character passives that modify source damage before mutation/item multipliers. */
  applyEarlySourceModifiers(ctx: DamageStageContext): void {
    const { world, proj, enemy } = ctx;
    const mech = world.skillMechanics;

    // Eagle Sovereign: at full Focus, every arrow counts as a longshot!
    if (mech.eagleSovereign && ctx.isFullPassive && proj && !ctx.isLongshot) {
      ctx.isLongshot = true;
      ctx.dmgMult += world.passiveParams.longshotDamageBonus;
      ctx.bonusCrit += world.passiveParams.longshotCritBonus;
    }

    // Horizon Piercer: arrows gain up to +75% damage the further they fly
    if (mech.horizonScaling && proj && proj.kind === 'arrow') {
      const travel = Math.hypot(enemy.x - proj.startX, enemy.y - proj.startY);
      ctx.dmgMult += Math.min(0.75, (travel / 520) * 0.75);
    }
  }

  /** Character/mutation modifiers applied after generic source multiplier hooks. */
  applyPostSourceModifiers(ctx: DamageStageContext): void {
    const mech = ctx.world.skillMechanics;

    // Skybreaker: Kinetic Slash projectiles and Gale Step dash strikes always crit airborne targets.
    if (mech.skybreaker && isAirborne(ctx.enemy) && ((ctx.proj && ctx.proj.kind === 'slash') || ctx.req.isDashStrike)) {
      ctx.bonusCrit += 1;
    }

    // Bouncing Brand: marked enemies transferred via hits amplify all incoming damage by +10% per jump (up to 6 jumps).
    if (ctx.req.applyTargetModifiers && ctx.enemy.markedTimer > 0 && ctx.enemy.markedJumps > 0) {
      ctx.dmgMult *= 1 + ctx.enemy.markedJumps * RUIN_BRAND_AMP_PER_JUMP;
    }

    // Kyoka Fracture Marks: every stack adds +5% bonus damage taken (+1% extra per Deep Refraction rank)
    // from ALL player hits, and raises crit chance & proc coefficient for non-Primer hits!
    const fMarks = ctx.enemy.fractureMarks ?? 0;
    if (fMarks > 0 && ctx.req.fromPlayer) {
      const alc1 = ctx.world.getSkillRank('ky_alc_1');
      ctx.dmgMult *= 1 + fMarks * (PRISM_FRACTURE_DMG_PER_STACK + 0.02 * alc1);
      if ((ctx.proj?.prismFacet ?? -1) !== 0) {
        ctx.bonusCrit += fMarks * (PRISM_FRACTURE_CRIT_PER_STACK + 0.01 * alc1);
        ctx.procCoeff = Math.min(1.5, ctx.procCoeff + fMarks * PRISM_FRACTURE_PROC_PER_STACK);
      }
    }
  }

  /** Crit-damage additions from mutations and character skill mechanics. */
  modifyCritMultiplier(ctx: DamageStageContext): void {
    const { world, req, proj, enemy } = ctx;
    const mech = world.skillMechanics;
    if (proj && proj.boomerangState === 2 && proj.boomerangReturnCritBonus > 0) {
      ctx.critMult += proj.boomerangReturnCritBonus;
    }
    // The marked-target crit bonus belongs to Mark of Ruin; other mark sources (Hunter's Sight) don't grant it.
    if (req.applyTargetModifiers && enemy.markedTimer > 0 && world.getMutationStacks('mark_of_ruin') > 0) {
      ctx.critMult += RUIN_MARK_CRIT_BONUS;
    }
    // Bastion Draw: while planted, every 1% DR grants +2% crit multiplier (additive).
    if (mech.bastionDraw && (world.player.standStillTimer >= 0.15 || world.player.ghostAnchorTimer > 0)) {
      const dr = Math.max(0, Math.min(0.75, world.computedWeaponStats.damageReduction));
      ctx.critMult += 2 * dr;
    }
    // Brittle Frost: +1% bonus crit damage per 1% Slow on the target.
    if (mech.brittleFrost && ctx.slowFraction > 0) {
      ctx.critMult += ctx.slowFraction;
    }
  }

  onCrit(ctx: DamageStageContext): void {
    const { world, req, enemy } = ctx;
    const mech = world.skillMechanics;

    if (mech.skirmisherEye) {
      world.player.skirmisherBuffTimer = 2 + Math.max(0, mech.skirmisherEyeRank - 1) * 0.5;
      world.player.momentum = Math.min(1, world.player.momentum + 0.20);
      world.recomputeStats();
      world.spawnRingParticle(world.player.x, world.player.y, 12, 10, 56, 0x34d399, 0.24, true);
      world.spawnParticleBurst(world.player.x, world.player.y, 18, 6, 0x6ee7b7, 70, 190, 1.6, 3.2, 0.12, 0.24, 30, 'spark', true);
      world.events.pushOnce('skirmisher_snap', world.player.x, world.player.y, 20);
    }

    // Eagle Sovereign / Horizon Piercer: route refracting spirit shard through DamageSystem so it crits, flashes, shows numbers, and kills cleanly.
    if ((mech.eagleSovereign && ctx.isFullPassive) || (mech.horizonScaling && ctx.isLongshot)) {
      // queryNearest at the struck enemy's position returns that enemy itself
      // (distance 0), so scan the radius and exclude it explicitly.
      let shardTarget: Enemy | null = null;
      let bestDSq = 260 * 260;
      const shardCount = world.spatialHash.queryRadius(enemy.x, enemy.y, 260, world.queryScratch);
      for (let i = 0; i < shardCount; i++) {
        const cand = world.queryScratch[i]!;
        if (cand.id === enemy.id || cand.state !== 'alive' || cand.spawnDelay > 0) continue;
        const dx = cand.x - enemy.x;
        const dy = cand.y - enemy.y;
        const dSq = dx * dx + dy * dy;
        if (dSq <= bestDSq) {
          bestDSq = dSq;
          shardTarget = cand;
        }
      }
      if (shardTarget) {
        const shardColor = mech.eagleSovereign && ctx.isFullPassive ? 0xfef08a : 0x34d399;
        world.spawnLightningBolt(enemy.x, enemy.y, enemy.z + 20, shardTarget.x, shardTarget.y, shardTarget.z + 20, shardColor, 0.18);
        world.spawnRingParticle(shardTarget.x, shardTarget.y, shardTarget.z + 18, 4, 32, shardColor, 0.2, true);
        world.events.pushOnce('prism_shard', shardTarget.x, shardTarget.y, shardTarget.z + 20);
        this.damage.applyDamage(world, applyDamagePolicyInto(this.aoeReq, 'secondaryEffect', {
          source: 'radial_burst',
          target: shardTarget,
          baseDamage: Math.max(8, Math.round(req.baseDamage * 0.75)),
          dirX: shardTarget.x - enemy.x,
          dirY: shardTarget.y - enemy.y,
          color: shardColor,
          procCoeff: childProcCoeff(ctx.procCoeff, 0.4),
          inheritedCritTier: ctx.critTier || undefined,
          emitHitVfx: true,
          emitHitEvent: false,
        }));
      }
    }

    // Marked Prey: crits at full Focus drop a bonus sky arrow directly onto target
    if (mech.markedPrey && ctx.isFullPassive && world.player.markedPreyCd <= 0) {
      world.player.markedPreyCd = Math.max(0.2, 0.5 - (Math.max(1, mech.markedPreyRank) - 1) * 0.25);
      const sa = world.acquireSkyArrow();
      if (sa) {
        sa.x = enemy.x;
        sa.y = enemy.y;
        sa.z = 520;
        sa.vz = -1600;
        sa.radius = 68;
        sa.damage = Math.round(world.computedWeaponStats.damage * 1.25);
        sa.critChance = world.computedWeaponStats.critChance;
        sa.critMultiplier = world.computedWeaponStats.critMultiplier;
        sa.isFinal = false;
        sa.color = 0xa78bfa;
        sa.delay = 0.04;
        sa.slowDuration = 0;
        sa.burnDuration = 0;
        sa.implodePull = false;
        world.spawnLightningBolt(enemy.x, enemy.y, 290, enemy.x, enemy.y, enemy.z + 18, 0xa78bfa, 0.18);
        world.spawnRingParticle(enemy.x, enemy.y, 6, 42, 10, 0xc4b5fd, 0.24, true);
        world.events.pushOnce('sky_arrow_call', enemy.x, enemy.y, enemy.z + 24);
      }
    }
  }

  /** Guiding Star: hitting a slowed/burning/marked enemy calls down a bonus sky arrow. */
  onGuidingStar(ctx: DamageStageContext): void {
    const { world, req, enemy } = ctx;
    const mech = world.skillMechanics;
    if (
      mech.guidingStar &&
      req.applySourceModifiers &&
      world.player.guidingStarCd <= 0 &&
      enemyHasTag(enemy, 'ailment')
    ) {
      world.player.guidingStarCd = 0.75;
      const sa = world.acquireSkyArrow();
      if (sa) {
        sa.x = enemy.x;
        sa.y = enemy.y;
        sa.z = 500;
        sa.vz = -1550;
        sa.radius = 62;
        sa.damage = Math.round(world.computedWeaponStats.damage * 1.0);
        sa.critChance = world.computedWeaponStats.critChance;
        sa.critMultiplier = world.computedWeaponStats.critMultiplier;
        sa.isFinal = false;
        sa.color = 0xfbbf24;
        sa.delay = 0.05;
        sa.slowDuration = 0;
        sa.burnDuration = 0;
        sa.implodePull = false;
        world.spawnLightningBolt(enemy.x, enemy.y, 290, enemy.x, enemy.y, enemy.z + 18, 0xfbbf24, 0.18);
        world.spawnRingParticle(enemy.x, enemy.y, 6, 38, 10, 0xfef08a, 0.22, true);
        world.events.pushOnce('sky_arrow_call', enemy.x, enemy.y, enemy.z + 24);
      }
    }
  }

  afterDamageApplied(ctx: DamageStageContext): void {
    const { world, req, proj, enemy } = ctx;
    const mech = world.skillMechanics;

    // Tether Pin: bow arrows stack Pinned (max 5) and bank 25% of dealt arrow damage.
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
      enemy.pinDamage += ctx.finalDamage * TETHER_PIN_STORE_RATIO * (1 + Math.max(0, mech.tetherPinRank - 1) * 0.4);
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
    if (ctx.isCrit && mech.brittleFrost && ctx.slowFraction > 0 && req.applyTargetModifiers) {
      this.triggerBrittleFrost(world, enemy);
    }
  }

  /** Launch-time skill/mutation reactions (Hang-Time Anchor and Skybreaker impact). */
  onEnemyLaunched(ctx: DamageStageContext): void {
    const { world, enemy } = ctx;
    if (world.getMutationStacks('hang_time_anchor') > 0 && !enemy.hangTimeSlamming && enemy.hangTimeTimer <= 0) {
      enemy.hangTimeArmed = true;
    }
    const mech = world.skillMechanics;
    // Skybreaker: any launched enemy carries a pending landing impact scaled by
    // launch height (peak from vz under 720 gravity) and their Max HP.
    if (mech.skybreaker && enemy.vz > 30) {
      const peak = (enemy.vz * enemy.vz) / (2 * 720);
      const pct = 0.10 + Math.min(0.10, peak * 0.0014);
      const impact = Math.min(
        Math.round(enemy.maxHp * pct + world.computedWeaponStats.damage * 0.6),
        Math.round(world.computedWeaponStats.damage * 5),
      );
      enemy.skyImpactDamage = Math.max(enemy.skyImpactDamage ?? 0, impact);
    }
  }

  // ---- Content effect helpers (also used by hooks/abilities) ----

  /** Brittle Frost: extends the target's slow by 0.25s and spreads it to nearby enemies. */
  private triggerBrittleFrost(world: World, enemy: Enemy): void {
    enemy.slowTimer = Math.min(8, Math.max(0, enemy.slowTimer) + 0.25);
    enemy.slowStrength = Math.max(enemy.slowStrength, 0.35);
    const spreadDur = Math.min(2.5, Math.max(1.25, enemy.slowTimer));

    const scratch = this.acquireScratch();
    try {
      const count = world.spatialHash.queryRadius(enemy.x, enemy.y, 120, scratch);
      for (let i = 0; i < count; i++) {
        const other = scratch[i]!;
        if (other.id === enemy.id || other.state !== 'alive' || other.spawnDelay > 0) continue;
        applySlowEffect(other, spreadDur, 0.35);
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
    this.damage.dealRadialBurst(world, enemy.x, enemy.y, radius, dmg, 0x5eead4, -1, 150, 95, true, 'ability', childProcCoeff(enemy.lastProcCoeff, 0.7), enemy.lastCritTier);
  }

  handleLandingAoe(world: World, source: Enemy): void {
    const r = source.launchAoeRadius;
    const dmg = Math.max(8, Math.round(source.launchAoeDamage));
    const seismicStacks = world.getItemStacks('seismic_anvil');
    // Landing AoE is a child proc of the launch hit: parent x 0.5. The domino only
    // continues while that child coefficient can still cascade (depth still decays height).
    const landingCoeff = childProcCoeff(source.lastProcCoeff, SOURCE_PROC_COEFF.landing_aoe);
    const canDomino = seismicStacks > 0 && canProc(landingCoeff) && source.seismicChainDepth < 2 && source.lastLaunchVz > 95;
    const dominoZ = canDomino ? Math.max(105, source.lastLaunchVz * SEISMIC_DOMINO_HEIGHT_RATIO) : 80;

    world.spawnRingParticle(source.x, source.y, 6, 10, r * 1.1, 0xf97316, 0.34, true);
    if (canDomino) {
      world.spawnRingParticle(source.x, source.y, 10, 14, r * 0.72, 0xfef08a, 0.26, true);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + 0.3;
        world.spawnSlashLine(source.x, source.y, 14, a, r * 0.52, k % 2 === 0 ? 0xfef08a : 0xf97316, 0.2);
      }
      world.spawnDecal(source.x, source.y, r * 0.55, 0x1a120a, 'scorch', 7, 0.42);
      world.events.push('seismic_domino', source.x, source.y, 8, 0, 0, dominoZ, 0xfbbf24);
    }
    world.spawnParticleBurst(source.x, source.y, 8, canDomino ? 16 : 10, 0xfb923c, 90, 270, 2.2, 5.4, 0.16, 0.36, 240, 'spark', true);
    world.spawnParticleBurst(source.x, source.y, 6, canDomino ? 8 : 5, 0x292524, 45, 140, 6, 13, 0.26, 0.48, 25, 'dust', false);
    world.addShake(canDomino ? 7.2 : 4.6, 0, 1);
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
        this.damage.applyDamage(world, applyDamagePolicyInto(this.aoeReq, 'explosion', {
          source: 'landing_aoe',
          target: other,
          baseDamage: dmg,
          dirX: other.x - source.x,
          dirY: other.y - source.y,
          knockbackXY: 140,
          knockbackZ: dominoZ,
          color: 0xf97316,
          procCoeff: landingCoeff,
          inheritedCritTier: source.lastCritTier || undefined,
        }));
      }
    } finally {
      this.releaseScratch();
    }
  }

  /** Catalyst Core: fractures an enemy with 2+ conditions, blasting AoE & spreading all active conditions. */
  triggerCatalystFracture(world: World, source: Enemy, radius: number, damage: number): void {
    const hasBurn = enemyHasStatus(source, 'burn');
    const hasSlow = enemyHasStatus(source, 'slow');
    const hasAir = enemyHasStatus(source, 'airborne');
    const fractureCoeff = childProcCoeff(source.lastProcCoeff, SOURCE_PROC_COEFF.radial_burst);

    world.spawnRingParticle(source.x, source.y, source.z + 10, 12, radius * 1.12, 0xfbbf24, 0.38, true);
    world.spawnRingParticle(source.x, source.y, source.z + 14, 8, radius * 0.65, hasBurn ? 0xf97316 : hasSlow ? 0x67e8f9 : 0xf43f5e, 0.26, true);
    world.spawnSlashLine(source.x, source.y, source.z + 24, 0.78, Math.max(46, radius * 0.56), 0xffffff, 0.22);
    world.spawnSlashLine(source.x, source.y, source.z + 24, -0.78, Math.max(46, radius * 0.56), 0xfbbf24, 0.22);
    world.spawnParticleBurst(source.x, source.y, source.z + 22, 20, 0xfef08a, 110, 320, 2.4, 6, 0.18, 0.4, 180, 'shard', true);
    world.spawnParticleBurst(source.x, source.y, source.z + 8, 6, 0x1e293b, 40, 130, 6, 12, 0.26, 0.48, 22, 'dust', false);
    world.run.addImpactStop();
    world.addShake(radius >= 160 ? 6.8 : 4.6, 0, 1);
    if (radius >= 160) world.addScreenFlash(0xfbbf24, 0.12);
    world.events.pushOnce('catalyst_fracture', source.x, source.y, source.z + 20);

    const scratch = this.acquireScratch();
    try {
      const count = world.spatialHash.queryRadius(source.x, source.y, radius, scratch);
      for (let i = 0; i < count; i++) {
        const other = scratch[i]!;
        if (other.id === source.id || other.state !== 'alive' || other.spawnDelay > 0) continue;
        // Spread is a spawned proc: only cascades while the fracture lineage is above the floor.
        // Recipients take the fracture damage below, which stamps this generation's coefficient
        // as their lastProcCoeff, so chain-spread decays generation by generation.
        if (canProc(fractureCoeff)) {
          spreadStatusEffects(source, other, this.statusesRef ?? null);
        }
        this.damage.applyDamage(world, applyDamagePolicyInto(this.aoeReq, 'explosion', {
          source: 'radial_burst',
          target: other,
          baseDamage: damage,
          dirX: other.x - source.x,
          dirY: other.y - source.y,
          knockbackXY: 165,
          knockbackZ: hasAir ? 210 : 75,
          color: 0xfbbf24,
          procCoeff: fractureCoeff,
          inheritedCritTier: source.lastCritTier || undefined,
        }));
      }
    } finally {
      this.releaseScratch();
    }
  }

  /** Skybreaker: a launched enemy slams into the ground for heavy self-impact damage on touchdown. */
  handleSkyImpact(world: World, enemy: Enemy, damage: number): void {
    const dmg = Math.max(1, Math.round(damage));
    world.spawnRingParticle(enemy.x, enemy.y, 6, 10, 78, 0xf43f5e, 0.34, true);
    world.spawnRingParticle(enemy.x, enemy.y, 12, 4, 42, 0xffffff, 0.2, true);
    world.spawnSlashLine(enemy.x, enemy.y, 16, 0.4, 46, 0xf43f5e, 0.2);
    world.spawnSlashLine(enemy.x, enemy.y, 16, -0.4, 46, 0xfef2f2, 0.2);
    world.spawnParticleBurst(enemy.x, enemy.y, 8, 14, 0xfb7185, 100, 275, 2.2, 5.4, 0.16, 0.36, 240, 'spark', true);
    world.spawnParticleBurst(enemy.x, enemy.y, 6, 6, 0x1a0b12, 40, 130, 5, 12, 0.24, 0.46, 20, 'dust', false);
    world.spawnDecal(enemy.x, enemy.y, enemy.radius * 1.65, 0x1a0b12, 'rubble', 8, 0.46);
    world.addShake(6.5, 0, 1);
    world.events.push('skybreaker_slam', enemy.x, enemy.y, 8, 0, 0, dmg, 0xf43f5e);
    this.damage.applyDamage(world, createDamageRequest('secondaryEffect', {
      source: 'landing_aoe',
      target: enemy,
      baseDamage: dmg,
      dirX: 0,
      dirY: 1,
      color: 0xf43f5e,
      preferredDeathKind: 'launch',
      emitHitVfx: false,
      emitHitEvent: false,
      procCoeff: childProcCoeff(enemy.lastProcCoeff, SOURCE_PROC_COEFF.landing_aoe),
      inheritedCritTier: enemy.lastCritTier || undefined,
    }));
  }

  /** Storm Aegis: spend the whole Wind Barrier on a 250%-of-barrier AoE pulse. */
  dischargeStormAegis(world: World): void {
    const p = world.player;
    if (!world.skillMechanics.stormAegis || p.shieldHp <= 0) return;
    const pulse = Math.round(p.shieldHp * 2.5);
    p.shieldHp = 0;
    world.spawnRingParticle(p.x, p.y, 20, 14, 170, 0x5eead4, 0.3, true);
    world.spawnRingParticle(p.x, p.y, 16, 8, 110, 0xa78bfa, 0.24, true);
    world.spawnParticleBurst(p.x, p.y, 22, 12, 0x5eead4, 100, 280, 2, 4.5, 0.16, 0.34, 180, 'spark', true);
    world.events.push('storm_aegis_pulse', p.x, p.y, 22, 0, 0, pulse, 0x5eead4);
    world.addShake(5.5, 0, -1);
    this.damage.dealRadialBurst(world, p.x, p.y, 160, pulse, 0x5eead4, -1, 260, 140, true, 'ability');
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
    world.revivesUsed++;
    world.addHitStop(0.085);
    world.addShake(18, 0, -1);
    world.addScreenFlash(0xfbbf24, 0.62);
    world.spawnRingParticle(p.x, p.y, 16, 20, blastRadius * 1.15, 0xfbbf24, 0.58, true);
    world.spawnRingParticle(p.x, p.y, 18, 10, blastRadius * 0.68, 0xfef08a, 0.4, true);
    world.spawnRingParticle(p.x, p.y, 22, 6, blastRadius * 0.38, 0xffffff, 0.24, true);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      world.spawnSlashLine(p.x, p.y, 26, a, blastRadius * 0.68, k % 2 === 0 ? 0xffffff : 0xf97316, 0.3);
    }
    world.spawnParticleBurst(p.x, p.y, 26, 36, 0xfbbf24, 150, 420, 3.2, 7.8, 0.28, 0.72, 130, 'spark', true);
    world.spawnParticleBurst(p.x, p.y, 24, 20, 0xf97316, 95, 290, 2.8, 6.2, 0.26, 0.64, -70, 'ember', true);
    world.events.push('phoenix', p.x, p.y, 24, 0, 0, 1, 0xfbbf24);
    world.acquireDamageNumber(p.x, p.y, 60, p.hp, false, false, true);
    this.damage.dealRadialBurst(world, p.x, p.y, blastRadius, blastDamage, 0xf97316, -1, 360, 200, true, 'revive');
    return true;
  }

  /** Ricochet Spurs: wall/pillar/enemy slam triggers a stun shockwave around the impact point. */
  triggerRicochetShockwave(world: World, x: number, y: number, excludeId: number, parentProcCoeff?: number, parentCritTier = 0): void {
    const stacks = world.getItemStacks('ricochet_spurs');
    if (stacks <= 0) return;
    const rad = RICOCHET_SHOCK_RADIUS + (stacks - 1) * RICOCHET_SHOCK_STACK_RADIUS;
    // A crit slam-launch supercharges the shockwave, tier by tier (raw tier in,
    // single full-passive boost applied here; children inherit the raw tier).
    const tierScale = critProcScale(procCritTier(parentCritTier, world.player.momentum >= 0.99 || world.player.passiveOverdriveTimer > 0));
    const dmg = Math.max(18, Math.round(world.computedWeaponStats.damage * (RICOCHET_SHOCK_DMG_MULT + (stacks - 1) * RICOCHET_SHOCK_STACK_DMG) * (1 + 0.3 * (tierScale - 1))));
    const shockCoeff = childProcCoeff(parentProcCoeff, SOURCE_PROC_COEFF.wall_slam);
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
        this.damage.applyDamage(world, applyDamagePolicyInto(this.aoeReq, 'secondaryEffect', {
          source: 'wall_slam',
          target: e,
          baseDamage: dmg,
          dirX: e.x - x,
          dirY: e.y - y,
          knockbackXY: 140,
          knockbackZ: 85,
          color: 0x38bdf8,
          isWallSlam: true,
          procCoeff: shockCoeff,
          inheritedCritTier: parentCritTier || undefined,
        }));
      }
    } finally {
      this.releaseScratch();
    }
  }

  /**
   * Brittle shatter (physics/status glue): a slowed or pinned enemy slammed hard
   * into a wall, pillar, or another enemy shatters — cold AoE around the impact
   * that also chills the survivors. The slammed enemy is inside the burst.
   */
  triggerBrittleShatter(world: World, x: number, y: number, parentProcCoeff?: number, parentCritTier = 0): void {
    const tierScale = critProcScale(procCritTier(parentCritTier, world.player.momentum >= 0.99 || world.player.passiveOverdriveTimer > 0));
    const rad = 92 * (1 + 0.12 * (tierScale - 1));
    const dmg = Math.max(12, Math.round(world.computedWeaponStats.damage * 0.55 * (1 + 0.3 * (tierScale - 1))));
    const shatterCoeff = childProcCoeff(parentProcCoeff, SOURCE_PROC_COEFF.radial_burst);
    world.spawnRingParticle(x, y, 14, 12, rad, 0x67e8f9, 0.3, true);
    world.spawnRingParticle(x, y, 18, 8, rad * 0.55, 0xe0f2fe, 0.22, true);
    world.spawnParticleBurst(x, y, 22, 14, 0xbae6fd, 90, 270, 2, 5, 0.16, 0.36, 200, 'shard', true);
    world.spawnParticleBurst(x, y, 16, 6, 0xffffff, 60, 170, 1.6, 3.4, 0.12, 0.26, 120, 'spark', true);
    world.events.pushOnce('frost_shatter', x, y, 18);
    world.addShake(3.4, 0, 1);

    const scratch = this.acquireScratch();
    try {
      const cnt = world.spatialHash.queryRadius(x, y, rad, scratch);
      for (let i = 0; i < cnt; i++) {
        const e = scratch[i]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        applySlowEffect(e, 1.4, BASE_SLOW_STRENGTH);
        this.damage.applyDamage(world, applyDamagePolicyInto(this.aoeReq, 'secondaryEffect', {
          source: 'radial_burst',
          target: e,
          baseDamage: dmg,
          dirX: e.x - x,
          dirY: e.y - y,
          knockbackXY: 130,
          knockbackZ: 70,
          color: 0x67e8f9,
          procCoeff: shatterCoeff,
          inheritedCritTier: parentCritTier || undefined,
        }));
      }
    } finally {
      this.releaseScratch();
    }
  }
}
