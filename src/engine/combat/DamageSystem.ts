import { ELITE_MODIFIERS } from '../../data/enemies';
import { RUIN_MARK_CRIT_BONUS } from '../../data/mutations';
import { getPassiveBehavior, type PassiveContext, type PassiveHitModifier } from '../../data/passives';
import type { DamageRequest, DamageResult, DamageSource, Enemy, EnemyDeathKind, Projectile } from '../../data/types';
import type { World } from '../world/World';
import type { CombatHooks } from './CombatHooks';
import { normalizeDirection, type DeathSystem } from './DeathSystem';

const MAX_CHAIN_BOUNCES = 16;

/**
 * Shared damage pipeline:
 * Request -> Source modifiers -> Target modifiers -> Crit calculation
 * -> Health application -> Hit hooks & knockback -> Feedback -> Death processing
 */
export class DamageSystem {
  private readonly swingKills = new Map<number, number>();
  private readonly chainHitIds = new Int32Array(MAX_CHAIN_BOUNCES + 1);
  private readonly kbScratch = { xy: 0, z: 0 };
  private readonly dirScratch = { x: 1, y: 0 };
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

  constructor(
    private readonly hooks: CombatHooks,
    private readonly deaths: DeathSystem,
  ) {}

  reset(): void {
    this.swingKills.clear();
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
      killed: false,
      knockbackXY: 0,
      knockbackZ: 0,
    };
    const enemy = req.target;
    if (enemy.state !== 'alive') {
      res.applied = false;
      res.finalDamage = 0;
      res.isCrit = false;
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

    // Pinning Shot: consecutive hits on the same target ramp +15% dmg (up to 5x = +75%)
    if (mech.pinningShot && req.applySourceModifiers && proj && req.source === 'projectile') {
      if (world.player.pinTargetId === enemy.id) {
        world.player.pinStacks = Math.min(5, world.player.pinStacks + 1);
      } else {
        world.player.pinTargetId = enemy.id;
        world.player.pinStacks = 1;
      }
      dmgMult += (world.player.pinStacks - 1) * 0.15;
    }

    // Conditional mutation & item damage multiplier hooks
    if (req.applySourceModifiers) {
      dmgMult *= this.hooks.runGetDamageMult(world, enemy);
    }

    // Stage 2: Crit calculation
    const isCrit = req.canCrit && Math.random() < (req.critChance ?? 0) + bonusCrit;
    let critMult = req.critMultiplier ?? world.computedWeaponStats.critMultiplier;
    if (req.applyTargetModifiers && enemy.markedTimer > 0) {
      critMult += RUIN_MARK_CRIT_BONUS;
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
        world.player.skirmisherBuffTimer = 1.8;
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
        world.player.markedPreyCd = 0.65;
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
      (enemy.slowTimer > 0 || enemy.burnTimer > 0 || enemy.markedTimer > 0)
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

    let dmg = req.baseDamage * dmgMult * (isCrit ? critMult : 1);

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

    const finalDmg = Math.max(1, Math.round(dmg));

    // Stage 4: Health application
    enemy.hp -= finalDmg;
    enemy.hitFlashTimer = 0.05;
    if (req.fromPlayer) {
      enemy.lastHitByPlayer = true;
      world.damageDealt += finalDmg;
    }

    // Stage 5: Hit hooks & knockback calculation
    this.kbScratch.xy = req.knockbackXY ?? 0;
    this.kbScratch.z = req.knockbackZ ?? 0;

    if (req.triggerOnHitHooks && proj) {
      this.hooks.runOnHit(world, proj, enemy, isCrit, finalDmg, this.kbScratch);
    }

    // Allow item hooks (e.g. Seismic Anvil) to augment launches from abilities
    if (req.source === 'ability' && this.kbScratch.z > 0) {
      const extraZ = this.hooks.runOnEnemyLaunch(world, enemy, world.computedWeaponStats.damage);
      if (extraZ > 0) {
        this.kbScratch.z += extraZ;
      }
    }

    if (this.kbScratch.xy !== 0 || this.kbScratch.z > 0) {
      const kbResist = 1 - enemy.knockbackResist;
      if (this.kbScratch.xy !== 0) {
        enemy.vx += dirX * this.kbScratch.xy * kbResist;
        enemy.vy += dirY * this.kbScratch.xy * kbResist;
      }
      if (this.kbScratch.z > 0) {
        enemy.vz = Math.max(enemy.vz, this.kbScratch.z * Math.max(0.45, kbResist));
      }
    }

    // Stage 6: Hit feedback
    if (req.emitHitVfx) {
      enemy.hitRecoilTimer = isCrit ? 0.2 : 0.14;
      enemy.hitRecoilDirX = dirX;
      enemy.hitRecoilDirY = dirY;
      enemy.squash = Math.min(1, enemy.squash + (isCrit ? 0.55 : 0.34));

      const slashAng = Math.atan2(dirY, dirX) + (Math.random() - 0.5) * 0.65;
      const coreColor = req.coreColor ?? 0xffffff;
      const fxColor = req.color ?? coreColor;
      world.spawnSlashLine(
        enemy.x,
        enemy.y,
        enemy.z + 24,
        slashAng,
        isCrit ? 26 : 18,
        isCrit ? 0xfef08a : coreColor,
        isCrit ? 0.16 : 0.12,
      );
      if (isCrit) {
        world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 24, slashAng + Math.PI * 0.5, 18, 0xf97316, 0.13);
        world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 20, 5, 24, 0xfef08a, 0.14, true);
      }
      world.spawnParticleBurst(
        enemy.x,
        enemy.y,
        enemy.z + 24,
        isCrit ? 10 : 5,
        isCrit ? 0xfef08a : fxColor,
        80,
        isCrit ? 260 : 180,
        2,
        isCrit ? 4.5 : 3.5,
        0.12,
        0.26,
        180,
        'spark',
        true,
      );
    }

    if (req.emitHitEvent) {
      if (isCrit) {
        world.addHitStop(0.02);
        world.addShake(3.4, dirX, dirY);
        world.events.push('crit', enemy.x, enemy.y, enemy.z + 24, dirX, dirY, finalDmg, 0xfef08a);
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
          world.addHitStop(0.024);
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
        isCrit,
        finalDmg,
      );
    }

    res.applied = true;
    res.finalDamage = finalDmg;
    res.isCrit = isCrit;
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

    const count = world.spatialHash.queryRadius(x, y, radius, world.queryScratch);
    for (let i = 0; i < count; i++) {
      const e = world.queryScratch[i]!;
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
      if (!best) break;
      if (hitCount < this.chainHitIds.length) {
        this.chainHitIds[hitCount++] = best.id;
      }

      world.spawnLightningBolt(cx, cy, cz, best.x, best.y, best.z + 24, 0x7dd3fc, 0.16);
      world.events.push('lightning', best.x, best.y, 20, 0, 0, 0.8, 0x7dd3fc);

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
  }

  handleLandingAoe(world: World, source: Enemy): void {
    const r = source.launchAoeRadius;
    const dmg = Math.max(8, Math.round(source.launchAoeDamage));
    world.spawnRingParticle(source.x, source.y, 6, 10, r, 0xf97316, 0.3, true);
    world.spawnParticleBurst(source.x, source.y, 8, 8, 0xfb923c, 80, 220, 2, 5, 0.15, 0.32, 240, 'spark', true);
    world.addShake(3.8, 0, 1);
    world.events.push('landing_aoe', source.x, source.y, 6, 0, 0, dmg, 0xf97316);

    const count = world.spatialHash.queryRadius(source.x, source.y, r, world.queryScratch);
    for (let i = 0; i < count; i++) {
      const other = world.queryScratch[i]!;
      if (other.id === source.id || other.state !== 'alive') continue;
      this.applyDamage(world, {
        source: 'landing_aoe',
        target: other,
        baseDamage: dmg,
        dirX: other.x - source.x,
        dirY: other.y - source.y,
        fromPlayer: true,
        canCrit: false,
        knockbackXY: 140,
        knockbackZ: 80,
        color: 0xf97316,
        applySourceModifiers: false,
        applyTargetModifiers: false,
        triggerOnHitHooks: false,
        triggerOnKillHooks: true,
        triggerPassiveHit: false,
        showDamageNumber: true,
      });
    }
  }

  tryPhoenixRevive(
    world: World,
    cooldown: number,
    reviveRatio: number,
    blastRadius: number,
    blastDamage: number,
  ): boolean {
    const p = world.player;
    if (p.phoenixCooldown > 0) return false;
    p.phoenixCooldown = cooldown;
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

  hurtPlayer(world: World, damage: number, fromX: number, fromY: number): void {
    const p = world.player;
    if (p.invulnTimer > 0 || world.phase !== 'PLAYING') return;

    const chargeArmor =
      p.chargeTimer > 0 && (p.chargeSlot === 0 || p.chargeSlot === 1)
        ? p.abilities[p.chargeSlot].params.chargeArmorBonus
        : 0;
    const totalDr = Math.min(0.75, world.computedWeaponStats.damageReduction + chargeArmor);
    const mitigated = Math.max(1, Math.round(damage * (1 - totalDr)));

    // Jade Ward barrier absorbs incoming damage before health and resets recharge delay
    p.shieldDelayTimer = 4.5;
    let remaining = mitigated;
    if (p.shieldHp > 0) {
      const absorbed = Math.min(p.shieldHp, remaining);
      p.shieldHp -= absorbed;
      remaining -= absorbed;
      const broken = p.shieldHp === 0;
      world.spawnRingParticle(p.x, p.y, 20, 16, broken ? 74 : 48, 0x5eead4, 0.22, true);
      world.spawnParticleBurst(p.x, p.y, 28, broken ? 16 : 5, 0x99f6e4, 75, 210, 2, 4, 0.15, 0.38, 330, 'spark', true);
      world.events.push(broken ? 'shield_break' : 'shield_block', p.x, p.y, 24, fromX, fromY, absorbed, 0x5eead4);
      if (remaining === 0) {
        p.invulnTimer = 0.65;
        world.addShake(broken ? 6 : 3, fromX, fromY);
        world.addHitStop(0.032);
        world.addScreenFlash(0x5eead4, broken ? 0.15 : 0.07);
        return;
      }
    }
    const lostHp = Math.min(p.hp, remaining);
    p.hp = Math.max(0, p.hp - remaining);

    if (p.hp <= 0 && this.hooks.runOnFatalDamage(world)) {
      return;
    }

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
  }
}
