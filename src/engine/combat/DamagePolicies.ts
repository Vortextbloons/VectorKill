import type { DamageRequest } from '../../data/types';
import { SOURCE_PROC_COEFF } from '../../data/procScaling';

/**
 * Shared boolean policy flags for recurring damage scenarios.
 * Call sites only specify what makes them unique; defaults live in one table
 * so a new secondary effect cannot accidentally opt into crit or source hooks.
 *
 * Proc coefficients are NOT stored here: SOURCE_PROC_COEFF (data/procScaling) is
 * the single source of truth, resolved by source in applyDamagePolicyInto.
 */
export type DamagePolicyName =
  | 'projectile'
  | 'ability'
  | 'statusTick'
  | 'explosion'
  | 'collision'
  | 'secondaryEffect'
  | 'hostile';

type PolicyFlags = Pick<
  DamageRequest,
  | 'fromPlayer'
  | 'canCrit'
  | 'applySourceModifiers'
  | 'applyTargetModifiers'
  | 'triggerOnHitHooks'
  | 'triggerOnKillHooks'
  | 'triggerPassiveHit'
  | 'showDamageNumber'
>;

const POLICY_FLAGS: Record<DamagePolicyName, PolicyFlags> = {
  projectile: {
    fromPlayer: true,
    canCrit: true,
    applySourceModifiers: true,
    applyTargetModifiers: true,
    triggerOnHitHooks: true,
    triggerOnKillHooks: true,
    triggerPassiveHit: false,
    showDamageNumber: true,
  },
  ability: {
    fromPlayer: true,
    canCrit: false,
    applySourceModifiers: false,
    applyTargetModifiers: true,
    triggerOnHitHooks: false,
    triggerOnKillHooks: true,
    triggerPassiveHit: false,
    showDamageNumber: true,
  },
  statusTick: {
    fromPlayer: true,
    canCrit: false,
    applySourceModifiers: false,
    applyTargetModifiers: false,
    triggerOnHitHooks: false,
    triggerOnKillHooks: true,
    triggerPassiveHit: false,
    showDamageNumber: true,
  },
  explosion: {
    fromPlayer: true,
    canCrit: false,
    applySourceModifiers: false,
    applyTargetModifiers: false,
    triggerOnHitHooks: false,
    triggerOnKillHooks: true,
    triggerPassiveHit: false,
    showDamageNumber: true,
  },
  collision: {
    fromPlayer: true,
    canCrit: false,
    applySourceModifiers: false,
    applyTargetModifiers: true,
    triggerOnHitHooks: false,
    triggerOnKillHooks: true,
    triggerPassiveHit: false,
    showDamageNumber: true,
  },
  secondaryEffect: {
    fromPlayer: true,
    canCrit: false,
    applySourceModifiers: false,
    applyTargetModifiers: false,
    triggerOnHitHooks: false,
    triggerOnKillHooks: true,
    triggerPassiveHit: false,
    showDamageNumber: true,
  },
  hostile: {
    fromPlayer: false,
    canCrit: false,
    applySourceModifiers: false,
    applyTargetModifiers: true,
    triggerOnHitHooks: false,
    triggerOnKillHooks: false,
    triggerPassiveHit: false,
    showDamageNumber: true,
  },
};

export type DamageRequestInit = Pick<DamageRequest, 'source' | 'target' | 'baseDamage' | 'dirX' | 'dirY'> &
  Partial<Omit<DamageRequest, 'source' | 'target' | 'baseDamage' | 'dirX' | 'dirY'>>;

/**
 * Build a complete DamageRequest from a policy's defaults plus per-hit overrides.
 * Hot paths should prefer applyDamagePolicyInto with a reusable request instead
 * of allocating here per hit.
 */
export function createDamageRequest(policy: DamagePolicyName, init: DamageRequestInit): DamageRequest {
  return applyDamagePolicyInto({} as DamageRequest, policy, init);
}

/** Reuse an existing request object (zero per-hit allocation) with policy defaults + overrides. */
export function applyDamagePolicyInto(
  out: DamageRequest,
  policy: DamagePolicyName,
  init: DamageRequestInit,
): DamageRequest {
  const flags = POLICY_FLAGS[policy];
  out.source = init.source;
  out.target = init.target;
  out.baseDamage = init.baseDamage;
  out.dirX = init.dirX;
  out.dirY = init.dirY;
  out.fromPlayer = init.fromPlayer ?? flags.fromPlayer;
  out.canCrit = init.canCrit ?? flags.canCrit;
  out.applySourceModifiers = init.applySourceModifiers ?? flags.applySourceModifiers;
  out.applyTargetModifiers = init.applyTargetModifiers ?? flags.applyTargetModifiers;
  out.triggerOnHitHooks = init.triggerOnHitHooks ?? flags.triggerOnHitHooks;
  out.triggerOnKillHooks = init.triggerOnKillHooks ?? flags.triggerOnKillHooks;
  out.triggerPassiveHit = init.triggerPassiveHit ?? flags.triggerPassiveHit;
  out.showDamageNumber = init.showDamageNumber ?? flags.showDamageNumber;
  // Single source of truth for coefficients: explicit override, else per-source factor.
  out.procCoeff = init.procCoeff ?? SOURCE_PROC_COEFF[init.source];
  out.inheritedCritTier = init.inheritedCritTier;
  out.critChance = init.critChance;
  out.critMultiplier = init.critMultiplier;
  out.bonusCritChance = init.bonusCritChance;
  out.dmgMultiplier = init.dmgMultiplier;
  out.isLongshot = init.isLongshot;
  out.isExecute = init.isExecute;
  out.knockbackXY = init.knockbackXY;
  out.knockbackZ = init.knockbackZ;
  out.color = init.color;
  out.coreColor = init.coreColor;
  out.preferredDeathKind = init.preferredDeathKind;
  out.isWallSlam = init.isWallSlam;
  out.isDashStrike = init.isDashStrike;
  out.emitHitVfx = init.emitHitVfx;
  out.emitHitEvent = init.emitHitEvent;
  out.forceCritDisplay = init.forceCritDisplay;
  out.isMicroEcho = init.isMicroEcho;
  return out;
}

export const DamagePolicies = POLICY_FLAGS;
