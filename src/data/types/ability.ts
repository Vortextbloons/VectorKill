import type { AbilityBehaviorId } from './ids';

export interface AbilityConfig {
  id: string;
  slot: 0 | 1;
  name: string;
  keyLabel: string;
  description: string;
  cooldown: number;
  maxCharges: number;
  accentHex: string;
  accentColor: number;
  kind: AbilityBehaviorId;
  params?: Partial<AbilityParams>;
}

/**
 * Resolved per-ability parameters after applying base AbilityConfig + SkillNode.modifyAbility hooks.
 * Engine code and ability behaviors consume these values without checking skill IDs.
 */
export interface AbilityParams {
  cooldownMult: number;
  maxChargesBonus: number;
  dashSpeed: number;
  dashDuration: number;
  dashDistanceMult: number;
  dashDamageMult: number;
  dashFinishBurstRadius: number;
  dashFinishBurstDamageMult: number;
  radius: number;
  radiusMult: number;
  damageMult: number;
  executeThreshold: number;
  healPerKill: number;
  healCap: number;
  fanCount: number;
  fanSpread: number;
  leaveSnare: boolean;
  snareDuration: number;
  snareRadius: number;
  arrowCount: number;
  finalSupernova: boolean;
}

export interface AbilityRuntimeState {
  id: string;
  charges: number;
  maxCharges: number;
  cooldownLeft: number;
  cooldownMax: number;
  flashTimer: number;
  params: AbilityParams;
}

export function createDefaultAbilityParams(): AbilityParams {
  return {
    cooldownMult: 1,
    maxChargesBonus: 0,
    dashSpeed: 980,
    dashDuration: 0.19,
    dashDistanceMult: 1,
    dashDamageMult: 1.15,
    dashFinishBurstRadius: 0,
    dashFinishBurstDamageMult: 0,
    radius: 195,
    radiusMult: 1,
    damageMult: 1,
    executeThreshold: 0,
    healPerKill: 0,
    healCap: 18,
    fanCount: 3,
    fanSpread: 0.16,
    leaveSnare: false,
    snareDuration: 4,
    snareRadius: 118,
    arrowCount: 10,
    finalSupernova: false,
  };
}
