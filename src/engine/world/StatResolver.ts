import { getItemDefinition, type ItemDefinition } from '../../data/items';
import { getMutationDefinition, type MutationDefinition } from '../../data/mutations';
import { applyPassiveAndClampInto, resolvePermanentWeaponStatsInto } from '../../data/statResolution';
import { getPassiveBehavior, type PassiveContext, type PassiveStatBonuses } from '../../data/passives';
import { getSkillNode } from '../../data/skillTrees';
import type {
  ActiveUpgrade,
  CharacterConfig,
  PassiveParams,
  PlayerState,
  WeaponConfig,
  WeaponStats,
} from '../../data/types';
import { resetAbilityParamsFromConfig } from './PlayerState';
import { createDefaultSkillMechanics, type SkillMechanics } from '../../data/types';
import { HookBucket, rebuildHookBuckets, type ActiveHookEntry } from './HookRegistry';
import { computeSynergyMask } from '../../data/visualSynergies';

export type { ActiveHookEntry } from './HookRegistry';

const noop = (): void => {};

/**
 * Two-tier stat and hook cache:
 * - Permanent tier (weapon stats, passive params, ability params, active hooks)
 *   recomputes ONLY when an item, mutation, skill, or character changes.
 * - Dynamic tier (momentum, focus, wrath, slipstream) writes into `finalStats`
 *   with zero heap allocations.
 */
export class StatResolver {
  permanentStats: WeaponStats;
  finalStats: WeaponStats;
  passiveParams: PassiveParams;
  skillMechanics: SkillMechanics = createDefaultSkillMechanics();

  // Cached active hook buckets (rebuilt only on permanentDirty)
  private readonly itemHookBuckets = {
    move: new HookBucket<ItemDefinition>('onMove'),
    dashContact: new HookBucket<ItemDefinition>('onDashContact'),
    enemyStatusTick: new HookBucket<ItemDefinition>('onEnemyStatusTick'),
    fire: new HookBucket<ItemDefinition>('onFire'),
    hit: new HookBucket<ItemDefinition>('onHit'),
    enemyLaunch: new HookBucket<ItemDefinition>('onEnemyLaunch'),
    kill: new HookBucket<ItemDefinition>('onKill'),
    abilityCast: new HookBucket<ItemDefinition>('onAbilityCast'),
    fatalDamage: new HookBucket<ItemDefinition>('onFatalDamage'),
    targetDamageMult: new HookBucket<ItemDefinition>('getTargetDamageMult'),
    incomingDamageMult: new HookBucket<ItemDefinition>('getIncomingDamageMult'),
    enemyAirborne: new HookBucket<ItemDefinition>('onEnemyAirborne'),
    landingAoe: new HookBucket<ItemDefinition>('onLandingAoe'),
    wallSlamBonus: new HookBucket<ItemDefinition>('wallSlamBonus'),
    wallSlamImpact: new HookBucket<ItemDefinition>('onWallSlamImpact'),
    bountyClaim: new HookBucket<ItemDefinition>('onBountyClaim'),
    playerDamaged: new HookBucket<ItemDefinition>('onPlayerDamaged'),
    shieldBroken: new HookBucket<ItemDefinition>('onShieldBroken'),
    shieldRechargeDelay: new HookBucket<ItemDefinition>('modifyShieldRechargeDelay'),
    dynamicStats: new HookBucket<ItemDefinition>('modifyDynamicStats'),
    xpGain: new HookBucket<ItemDefinition>('modifyXpGain'),
    bloodOverchargeCap: new HookBucket<ItemDefinition>('modifyBloodOverchargeCap'),
  };
  private readonly mutationHookBuckets = {
    fire: new HookBucket<MutationDefinition>('onFire'),
    update: new HookBucket<MutationDefinition>('onUpdate'),
    hit: new HookBucket<MutationDefinition>('onHit'),
    kill: new HookBucket<MutationDefinition>('onKill'),
    expire: new HookBucket<MutationDefinition>('onExpire'),
    damageMult: new HookBucket<MutationDefinition>('getDamageMult'),
    abilityCast: new HookBucket<MutationDefinition>('onAbilityCast'),
    playerHurt: new HookBucket<MutationDefinition>('onPlayerHurt'),
    tick: new HookBucket<MutationDefinition>('onTick'),
  };
  private readonly itemHookBucketList = Object.values(this.itemHookBuckets);
  private readonly mutationHookBucketList = Object.values(this.mutationHookBuckets);

  get itemOnMoveHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.move.hooks;
  }
  get itemOnDashContactHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.dashContact.hooks;
  }
  get itemOnEnemyStatusTickHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.enemyStatusTick.hooks;
  }
  get itemOnFireHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.fire.hooks;
  }
  get itemOnHitHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.hit.hooks;
  }
  get itemOnEnemyLaunchHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.enemyLaunch.hooks;
  }
  get itemOnKillHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.kill.hooks;
  }
  get itemOnAbilityCastHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.abilityCast.hooks;
  }
  get itemOnFatalDamageHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.fatalDamage.hooks;
  }
  get itemGetTargetDamageMultHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.targetDamageMult.hooks;
  }
  get itemGetIncomingDamageMultHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.incomingDamageMult.hooks;
  }
  get itemOnEnemyAirborneHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.enemyAirborne.hooks;
  }
  get itemOnLandingAoeHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.landingAoe.hooks;
  }
  get itemWallSlamBonusHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.wallSlamBonus.hooks;
  }
  get itemOnWallSlamImpactHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.wallSlamImpact.hooks;
  }
  get itemOnBountyClaimHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.bountyClaim.hooks;
  }
  get itemOnPlayerDamagedHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.playerDamaged.hooks;
  }
  get itemOnShieldBrokenHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.shieldBroken.hooks;
  }
  get itemModifyShieldRechargeDelayHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.shieldRechargeDelay.hooks;
  }
  get itemModifyDynamicStatsHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.dynamicStats.hooks;
  }
  get itemModifyXpGainHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.xpGain.hooks;
  }
  get itemModifyBloodOverchargeCapHooks(): ActiveHookEntry<ItemDefinition>[] {
    return this.itemHookBuckets.bloodOverchargeCap.hooks;
  }

  get mutationOnFireHooks(): ActiveHookEntry<MutationDefinition>[] {
    return this.mutationHookBuckets.fire.hooks;
  }
  get mutationOnUpdateHooks(): ActiveHookEntry<MutationDefinition>[] {
    return this.mutationHookBuckets.update.hooks;
  }
  get mutationOnHitHooks(): ActiveHookEntry<MutationDefinition>[] {
    return this.mutationHookBuckets.hit.hooks;
  }
  get mutationOnKillHooks(): ActiveHookEntry<MutationDefinition>[] {
    return this.mutationHookBuckets.kill.hooks;
  }
  get mutationOnExpireHooks(): ActiveHookEntry<MutationDefinition>[] {
    return this.mutationHookBuckets.expire.hooks;
  }
  get mutationGetDamageMultHooks(): ActiveHookEntry<MutationDefinition>[] {
    return this.mutationHookBuckets.damageMult.hooks;
  }
  get mutationOnAbilityCastHooks(): ActiveHookEntry<MutationDefinition>[] {
    return this.mutationHookBuckets.abilityCast.hooks;
  }
  get mutationOnPlayerHurtHooks(): ActiveHookEntry<MutationDefinition>[] {
    return this.mutationHookBuckets.playerHurt.hooks;
  }
  get mutationOnTickHooks(): ActiveHookEntry<MutationDefinition>[] {
    return this.mutationHookBuckets.tick.hooks;
  }

  abilityKnockbackSign = 1;
  abilityAccentColor: number | null = null;
  hasReviveItem = false;
  /** Player presentation aura bits aggregated from item presentation metadata. */
  playerVisualFlags = 0;
  showWildfireAura = false;
  showAirborneVulnerability = false;
  /** Bitmask of active visual resonances (see data/visualSynergies.ts), rebuilt with permanent stats. */
  synergyMask = 0;

  private permanentDirty = true;
  private readonly passiveBonuses: PassiveStatBonuses = {
    attackRateBonus: 0,
    moveSpeedBonus: 0,
    critBonus: 0,
  };
  private readonly passiveCtx: PassiveContext = {
    player: null!,
    params: null!,
    markStatsDirty: noop,
  };

  constructor(baseWeaponStats: WeaponStats, char: CharacterConfig) {
    this.permanentStats = { ...baseWeaponStats };
    this.finalStats = { ...baseWeaponStats };
    this.passiveParams = this.createBasePassiveParams(char);
  }

  private createBasePassiveParams(char: CharacterConfig): PassiveParams {
    const p = char.passive;
    return {
      maxSpeedBonus: p.maxSpeedBonus,
      maxAttackRateBonus: p.maxAttackRateBonus,
      maxCritBonus: p.maxCritBonus,
      buildTime: p.buildTime,
      decayTime: p.decayTime,
      overdriveSustainDuration: 0,
      overdriveAbilityCdRate: p.overdriveAbilityCdRate ?? 1,
      overdriveDamageBonus: 0,
      focusCritMultBonus: 0,
      momentumOnKill: 0,
      standStillFocusRate: 0,
      longshotRange: p.longshotRange ?? 0,
      longshotDamageBonus: p.longshotDamageBonus ?? 0,
      longshotCritBonus: p.longshotCritBonus ?? 0,
      shutterFreeze: false,
      levelUpMaxHpBonus: p.levelUpMaxHpBonus ?? 0,
    };
  }

  markPermanentDirty(): void {
    this.permanentDirty = true;
  }

  reset(baseWeaponStats: WeaponStats, char: CharacterConfig): void {
    this.passiveParams = this.createBasePassiveParams(char);
    this.permanentDirty = true;
    this.permanentStats = { ...baseWeaponStats };
    this.finalStats = { ...baseWeaponStats };
    this.synergyMask = 0;
    this.playerVisualFlags = 0;
    this.showWildfireAura = false;
    this.showAirborneVulnerability = false;
  }

  resolvePermanent(
    char: CharacterConfig,
    weapon: WeaponConfig,
    player: PlayerState,
    activeMutations: readonly ActiveUpgrade[],
    activeItems: readonly ActiveUpgrade[],
  ): void {
    resolvePermanentWeaponStatsInto(this.permanentStats, weapon.stats, activeMutations, activeItems, player.skillRanks);

    // Reset & resolve passive params via SkillNode.modifyPassive
    const base = char.passive;
    const pp = this.passiveParams;
    pp.maxSpeedBonus = base.maxSpeedBonus;
    pp.maxAttackRateBonus = base.maxAttackRateBonus;
    pp.maxCritBonus = base.maxCritBonus;
    pp.buildTime = base.buildTime;
    pp.decayTime = base.decayTime;
    pp.overdriveSustainDuration = 0;
    pp.overdriveAbilityCdRate = base.overdriveAbilityCdRate ?? 1;
    pp.overdriveDamageBonus = 0;
    pp.focusCritMultBonus = 0;
    pp.momentumOnKill = 0;
    pp.standStillFocusRate = 0;
    pp.longshotRange = base.longshotRange ?? 0;
    pp.longshotDamageBonus = base.longshotDamageBonus ?? 0;
    pp.longshotCritBonus = base.longshotCritBonus ?? 0;
    pp.shutterFreeze = false;
    pp.levelUpMaxHpBonus = base.levelUpMaxHpBonus ?? 0;

    // Reset & resolve ability params via SkillNode.modifyAbility
    for (let s = 0; s < 2; s++) {
      resetAbilityParamsFromConfig(player.abilities[s]!.params, char.abilities[s]!);
    }
    this.skillMechanics = createDefaultSkillMechanics();

    for (const id in player.skillRanks) {
      const rank = player.skillRanks[id] ?? 0;
      if (rank <= 0) continue;
      const node = getSkillNode(id);
      if (!node) continue;
      node.modifyPassive?.(pp, rank);
      node.modifyMechanics?.(this.skillMechanics, rank);
      if (node.modifyAbility) {
        node.modifyAbility(char.abilities[0].id, player.abilities[0].params, rank);
        node.modifyAbility(char.abilities[1].id, player.abilities[1].params, rank);
      }
    }

    // Apply Passive & Ability mutations right alongside Skill Nodes
    for (let i = 0; i < activeMutations.length; i++) {
      const up = activeMutations[i]!;
      const def = getMutationDefinition(up.id);
      if (!def) continue;
      def.modifyPassive?.(pp, up.stacks);
      if (def.modifyAbility) {
        def.modifyAbility(char.abilities[0].id, player.abilities[0].params, up.stacks);
        def.modifyAbility(char.abilities[1].id, player.abilities[1].params, up.stacks);
      }
    }

    // Rebuild cached item hook buckets and aggregate passive item fields
    rebuildHookBuckets(this.itemHookBucketList, activeItems, getItemDefinition);
    this.hasReviveItem = false;
    this.playerVisualFlags = 0;
    this.showWildfireAura = false;
    this.showAirborneVulnerability = false;
    let totalShieldMax =
      (char.passive.baseShield ?? 0) +
      (getPassiveBehavior(char.passive.id).shieldBonus?.(player) ?? 0) +
      player.temporaryShield;

    for (let i = 0; i < activeItems.length; i++) {
      const up = activeItems[i]!;
      const def = getItemDefinition(up.id);
      if (!def) continue;
      if (def.hasRevive) this.hasReviveItem = true;
      if (def.shieldPerStack) totalShieldMax += def.shieldPerStack * up.stacks;
      if (def.playerVisualFlag) this.playerVisualFlags |= def.playerVisualFlag;
      if (def.showEnemyWildfireAura) this.showWildfireAura = true;
      if (def.showAirborneVulnerability) this.showAirborneVulnerability = true;
    }
    // Storm Aegis: the Wind Barrier can hold up to 50% of Max HP (overheal overflow fills it).
    if (this.skillMechanics.stormAegis) {
      const aegisCap = Math.round((player.baseMaxHp + this.permanentStats.maxHpBonus) * 0.5);
      if (aegisCap > totalShieldMax) totalShieldMax = aegisCap;
    }
    if (totalShieldMax > player.shieldMax) {
      player.shieldHp += totalShieldMax - player.shieldMax;
    }
    player.shieldMax = totalShieldMax;
    player.shieldHp = Math.min(player.shieldHp, player.shieldMax);

    // Rebuild cached mutation hook buckets and aggregate scalar hooks
    rebuildHookBuckets(this.mutationHookBucketList, activeMutations, getMutationDefinition);
    this.abilityKnockbackSign = 1;
    this.abilityAccentColor = null;

    for (let i = 0; i < activeMutations.length; i++) {
      const up = activeMutations[i]!;
      const def = getMutationDefinition(up.id);
      if (!def) continue;
      if (def.abilityKnockbackSign !== undefined) this.abilityKnockbackSign = def.abilityKnockbackSign;
      if (def.abilityAccentColor !== undefined) this.abilityAccentColor = def.abilityAccentColor;
    }

    this.synergyMask = computeSynergyMask(activeMutations, activeItems, player.skillRanks, char.id);
    this.permanentDirty = false;
  }

  recompute(
    char: CharacterConfig,
    weapon: WeaponConfig,
    player: PlayerState,
    activeMutations: readonly ActiveUpgrade[],
    activeItems: readonly ActiveUpgrade[],
    forcePermanent = false,
  ): void {
    if (this.permanentDirty || forcePermanent) {
      this.resolvePermanent(char, weapon, player, activeMutations, activeItems);
    }

    const behavior = getPassiveBehavior(char.passive.id);
    this.passiveBonuses.attackRateBonus = 0;
    this.passiveBonuses.moveSpeedBonus = 0;
    this.passiveBonuses.critBonus = 0;
    const passiveCtx = this.passiveCtx;
    passiveCtx.player = player;
    passiveCtx.params = this.passiveParams;
    behavior.getStatBonuses?.(passiveCtx, this.passiveBonuses);

    applyPassiveAndClampInto(
      this.finalStats,
      this.permanentStats,
      this.passiveBonuses.attackRateBonus,
      this.passiveBonuses.moveSpeedBonus,
      this.passiveBonuses.critBonus,
    );

    if (player.wrathBuffTimer > 0) {
      this.finalStats.damage *= 1.4;
    }
    if (player.riposteBuffTimer > 0) {
      this.finalStats.cooldown /= 1.4 + Math.max(0, this.skillMechanics.riposteParryRank - 1) * 0.1;
    }
    if (player.skirmisherBuffTimer > 0) {
      this.finalStats.moveSpeedMult *= 1.2 + Math.max(0, this.skillMechanics.skirmisherEyeRank - 1) * 0.05;
    }
    if (player.adrenalineTimer > 0) {
      this.finalStats.cooldown /= player.adrenalineAtkMult ?? 1.25;
      this.finalStats.moveSpeedMult *= player.adrenalineSpeedMult ?? 1.2;
      this.finalStats.critChance += player.adrenalineCritBonus ?? 0.1;
    }

    // Velocity Edge: slash damage, crit chance, and slash width scale with the
    // current move-speed bonus (+2% damage, +2% crit, +3% width per +1% speed).
    if (this.skillMechanics.velocityEdge && this.passiveBonuses.moveSpeedBonus > 0) {
      const speedBonus = this.passiveBonuses.moveSpeedBonus;
      const rankScale = 0.75 + 0.25 * this.skillMechanics.velocityEdgeRank;
      this.finalStats.damage *= 1 + Math.min(0.5, 2 * speedBonus * rankScale);
      this.finalStats.critChance += 2 * speedBonus * rankScale;
      this.finalStats.area *= 1 + Math.min(1.0, 3 * speedBonus * rankScale);
    }

    // Dynamic item stat hooks (Phoenix Ember ready aura, Tempo Metronome cast haste).
    const dynamicHooks = this.itemHookBuckets.dynamicStats.hooks;
    for (let i = 0; i < dynamicHooks.length; i++) {
      const entry = dynamicHooks[i]!;
      entry.def.modifyDynamicStats?.(this.finalStats, entry.stacks, player);
    }

    // Stored Kinetic: +20% attack speed for every unused Gale Step charge banked.
    if (this.skillMechanics.storedKinetic) {
      const banked = player.abilities[0].charges;
      if (banked > 0) {
        this.finalStats.cooldown = Math.max(0.04, this.finalStats.cooldown / (1 + 0.2 * banked));
      }
    }

    // Crimson Price: after the sacrifice, +1% all-source damage per 1% missing HP for 4s.
    if (this.skillMechanics.crimsonPrice && player.crimsonPriceTimer > 0) {
      const missing = 1 - player.hp / Math.max(1, player.maxHp);
      const rankScale = 0.5 + 0.5 * this.skillMechanics.crimsonPriceRank;
      this.finalStats.damage *= 1 + Math.min(1, missing * rankScale);
    }

    // Passive overdrive damage & crit damage bonuses (Momentum Flow / Keen Sight Focus)
    const isOverdrive = player.momentum >= 0.99 || player.passiveOverdriveTimer > 0;
    if (isOverdrive) {
      if (this.passiveParams.overdriveDamageBonus > 0) {
        this.finalStats.damage *= 1 + this.passiveParams.overdriveDamageBonus;
      }
      if (this.passiveParams.focusCritMultBonus > 0) {
        this.finalStats.critMultiplier += this.passiveParams.focusCritMultBonus;
      }
    }

    // Meltdown Redline heat steadily boosts swing speed while engaged in Overdrive
    if (player.redlineHeat > 0) {
      this.finalStats.cooldown = Math.max(0.04, this.finalStats.cooldown / (1 + player.redlineHeat * 0.5));
    }

    const slipstreamMult = player.slipstreamTimer > 0 ? (player.slipstreamPower ?? 1.55) : 1;
    player.moveSpeed = char.moveSpeed * this.finalStats.moveSpeedMult * slipstreamMult;
    player.magnetRadius = this.finalStats.magnetRadius;

    // Update max HP preserving any bonus gained via items
    const newMaxHp = Math.round(player.baseMaxHp + this.finalStats.maxHpBonus);
    if (newMaxHp > player.maxHp) {
      const delta = newMaxHp - player.maxHp;
      player.maxHp = newMaxHp;
      player.hp = Math.min(player.maxHp, player.hp + delta);
    } else {
      player.maxHp = newMaxHp;
      player.hp = Math.min(player.hp, player.maxHp);
    }

    // Sync ability cooldowns & charges from resolved ability params (zero skill ID checks)
    for (let s = 0; s < 2; s++) {
      const cfg = char.abilities[s]!;
      const rt = player.abilities[s]!;
      const cdMult = this.finalStats.abilityCooldownMult * rt.params.cooldownMult;
      const maxCharges = cfg.maxCharges + rt.params.maxChargesBonus;

      rt.cooldownMax = Math.max(0.8, cfg.cooldown * cdMult);
      if (maxCharges > rt.maxCharges) {
        rt.charges += maxCharges - rt.maxCharges;
      }
      rt.maxCharges = maxCharges;
      rt.charges = Math.min(rt.charges, rt.maxCharges);
    }
  }
}
