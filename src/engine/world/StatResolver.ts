import { getItemDefinition, type ItemDefinition } from '../../data/items';
import {
  applyPassiveAndClampInto,
  getMutationDefinition,
  resolvePermanentWeaponStatsInto,
  type MutationDefinition,
} from '../../data/mutations';
import { getPassiveBehavior, type PassiveStatBonuses } from '../../data/passives';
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

export interface ActiveHookEntry<T> {
  def: T;
  stacks: number;
}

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

  // Cached active hook lists (rebuilt only on permanentDirty)
  readonly itemOnMoveHooks: ActiveHookEntry<ItemDefinition>[] = [];
  readonly itemOnFireHooks: ActiveHookEntry<ItemDefinition>[] = [];
  readonly itemOnHitHooks: ActiveHookEntry<ItemDefinition>[] = [];
  readonly itemOnEnemyLaunchHooks: ActiveHookEntry<ItemDefinition>[] = [];
  readonly itemOnKillHooks: ActiveHookEntry<ItemDefinition>[] = [];
  readonly itemOnAbilityCastHooks: ActiveHookEntry<ItemDefinition>[] = [];
  readonly itemOnFatalDamageHooks: ActiveHookEntry<ItemDefinition>[] = [];
  readonly itemGetTargetDamageMultHooks: ActiveHookEntry<ItemDefinition>[] = [];

  readonly mutationOnFireHooks: ActiveHookEntry<MutationDefinition>[] = [];
  readonly mutationOnUpdateHooks: ActiveHookEntry<MutationDefinition>[] = [];
  readonly mutationOnHitHooks: ActiveHookEntry<MutationDefinition>[] = [];
  readonly mutationOnKillHooks: ActiveHookEntry<MutationDefinition>[] = [];
  readonly mutationOnExpireHooks: ActiveHookEntry<MutationDefinition>[] = [];
  readonly mutationGetDamageMultHooks: ActiveHookEntry<MutationDefinition>[] = [];
  readonly mutationOnAbilityCastHooks: ActiveHookEntry<MutationDefinition>[] = [];
  readonly mutationOnPlayerHurtHooks: ActiveHookEntry<MutationDefinition>[] = [];
  readonly mutationOnTickHooks: ActiveHookEntry<MutationDefinition>[] = [];

  abilityKnockbackSign = 1;
  abilityAccentColor: number | null = null;
  hasReviveItem = false;

  private permanentDirty = true;
  private readonly passiveBonuses: PassiveStatBonuses = {
    attackRateBonus: 0,
    moveSpeedBonus: 0,
    critBonus: 0,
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
  }

  resolvePermanent(
    char: CharacterConfig,
    weapon: WeaponConfig,
    player: PlayerState,
    activeMutations: readonly ActiveUpgrade[],
    activeItems: readonly ActiveUpgrade[],
  ): void {
    resolvePermanentWeaponStatsInto(
      this.permanentStats,
      weapon.stats,
      activeMutations,
      activeItems,
      player.skillRanks,
    );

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

    // Rebuild cached item hook arrays
    this.itemOnMoveHooks.length = 0;
    this.itemOnFireHooks.length = 0;
    this.itemOnHitHooks.length = 0;
    this.itemOnEnemyLaunchHooks.length = 0;
    this.itemOnKillHooks.length = 0;
    this.itemOnAbilityCastHooks.length = 0;
    this.itemOnFatalDamageHooks.length = 0;
    this.itemGetTargetDamageMultHooks.length = 0;
    this.hasReviveItem = false;
    let totalShieldMax = 0;

    for (let i = 0; i < activeItems.length; i++) {
      const up = activeItems[i]!;
      const def = getItemDefinition(up.id);
      if (!def) continue;
      if (def.hasRevive) this.hasReviveItem = true;
      if (def.shieldPerStack) totalShieldMax += def.shieldPerStack * up.stacks;
      if (def.onMove) this.itemOnMoveHooks.push({ def, stacks: up.stacks });
      if (def.onFire) this.itemOnFireHooks.push({ def, stacks: up.stacks });
      if (def.onHit) this.itemOnHitHooks.push({ def, stacks: up.stacks });
      if (def.onEnemyLaunch) this.itemOnEnemyLaunchHooks.push({ def, stacks: up.stacks });
      if (def.onKill) this.itemOnKillHooks.push({ def, stacks: up.stacks });
      if (def.onAbilityCast) this.itemOnAbilityCastHooks.push({ def, stacks: up.stacks });
      if (def.onFatalDamage) this.itemOnFatalDamageHooks.push({ def, stacks: up.stacks });
      if (def.getTargetDamageMult) this.itemGetTargetDamageMultHooks.push({ def, stacks: up.stacks });
    }
    if (totalShieldMax > player.shieldMax) {
      player.shieldHp += totalShieldMax - player.shieldMax;
    }
    player.shieldMax = totalShieldMax;
    player.shieldHp = Math.min(player.shieldHp, player.shieldMax);

    // Rebuild cached mutation hook arrays
    this.mutationOnFireHooks.length = 0;
    this.mutationOnUpdateHooks.length = 0;
    this.mutationOnHitHooks.length = 0;
    this.mutationOnKillHooks.length = 0;
    this.mutationOnExpireHooks.length = 0;
    this.mutationGetDamageMultHooks.length = 0;
    this.mutationOnAbilityCastHooks.length = 0;
    this.mutationOnPlayerHurtHooks.length = 0;
    this.mutationOnTickHooks.length = 0;
    this.abilityKnockbackSign = 1;
    this.abilityAccentColor = null;

    for (let i = 0; i < activeMutations.length; i++) {
      const up = activeMutations[i]!;
      const def = getMutationDefinition(up.id);
      if (!def) continue;
      if (def.abilityKnockbackSign !== undefined) this.abilityKnockbackSign = def.abilityKnockbackSign;
      if (def.abilityAccentColor !== undefined) this.abilityAccentColor = def.abilityAccentColor;
      if (def.onFire) this.mutationOnFireHooks.push({ def, stacks: up.stacks });
      if (def.onUpdate) this.mutationOnUpdateHooks.push({ def, stacks: up.stacks });
      if (def.onHit) this.mutationOnHitHooks.push({ def, stacks: up.stacks });
      if (def.onKill) this.mutationOnKillHooks.push({ def, stacks: up.stacks });
      if (def.onExpire) this.mutationOnExpireHooks.push({ def, stacks: up.stacks });
      if (def.getDamageMult) this.mutationGetDamageMultHooks.push({ def, stacks: up.stacks });
      if (def.onAbilityCast) this.mutationOnAbilityCastHooks.push({ def, stacks: up.stacks });
      if (def.onPlayerHurt) this.mutationOnPlayerHurtHooks.push({ def, stacks: up.stacks });
      if (def.onTick) this.mutationOnTickHooks.push({ def, stacks: up.stacks });
    }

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
    behavior.getStatBonuses?.(
      {
        player,
        params: this.passiveParams,
        markStatsDirty: () => {},
      },
      this.passiveBonuses,
    );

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
      this.finalStats.cooldown /= 1.28;
    }
    if (player.skirmisherBuffTimer > 0) {
      this.finalStats.moveSpeedMult *= 1.22;
    }
    if (player.adrenalineTimer > 0) {
      this.finalStats.cooldown /= 1.26;
      this.finalStats.moveSpeedMult *= 1.18;
      this.finalStats.critChance += 0.1;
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

    const slipstreamMult = player.slipstreamTimer > 0 ? 1.55 : 1;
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
