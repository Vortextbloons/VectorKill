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
  chargeDuration: number;
  chargeDamageMult: number;
  chargeArrowSpeed: number;
  chargeArrowRadius: number;
  chargePierce: number;
  chargeArmorBonus: number;
  chargeExplosionRadius: number;
  chargeExtraSideArrows: number;
  chargeCdRefundPerKill: number;
  dashMomentumGain: number;
  dashWakeEcho: boolean;
  skyStepVault: boolean;
  dashStilling: boolean;
  dashStillDuration: number;
  dashStillStrength: number;
  tempestDoubleRing: boolean;
  rollingSquall: boolean;
  anchoredCyclone: boolean;
  horizonSweep: boolean;
  dawnLance: boolean;
  curtainBarrage: boolean;
  orbitalHalo: boolean;
  starfallSlowDuration: number;
}

/**
 * Resolved cross-kit & playstyle-changing skill mechanics from SkillNode.modifyMechanics hooks.
 * Engine systems read these flags directly (zero hardcoded skill IDs in combat).
 */
export interface SkillMechanics {
  // Kensei — Weapon
  riposteParry: boolean;
  velocityEdge: boolean;
  /** Rank of Velocity Edge (0 = none); scales the speed-scaling payoff. */
  velocityEdgeRank: number;
  momentumSheathe: boolean;
  momentumCashout: boolean;
  // Kensei — Passive
  relentlessFlow: boolean;
  coyoteFlow: boolean;
  stormAegis: boolean;
  /** Rank of Storm Aegis (0 = none); scales the full-Momentum dash barrier grant. */
  stormAegisRank: number;
  endlessFlowBlades: boolean;
  // Kensei — SPACE / E
  storedKinetic: boolean;
  cyclonePull: boolean;
  tempestDashEcho: boolean;
  skybreaker: boolean;
  crimsonPrice: boolean;
  /** Rank of Crimson Price (0 = none); scales the missing-HP damage buff. */
  crimsonPriceRank: number;
  chainDraw: boolean;
  judgmentCut: boolean;
  // Yumi — Weapon
  tetherPin: boolean;
  volleyCadence: boolean;
  overdraw: boolean;
  horizonScaling: boolean;
  // Yumi — Passive
  bastionDraw: boolean;
  skirmisherEye: boolean;
  markedPrey: boolean;
  eagleSovereign: boolean;
  // Yumi — SPACE / E
  overPierceRefraction: boolean;
  /** Rank of Over-Pierce Refraction (0 = none); scales spirit shard cap. */
  overPierceRefractionRank: number;
  ghostAnchor: boolean;
  dawnMoveCharge: boolean;
  brittleFrost: boolean;
  cinderCadence: boolean;
  /** Rank of Cinder Cadence (0 = none); scales burn tick haste. */
  cinderCadenceRank: number;
  guidingStar: boolean;
  supernovaImplode: boolean;
}

export function createDefaultSkillMechanics(): SkillMechanics {
  return {
    riposteParry: false,
    velocityEdge: false,
    velocityEdgeRank: 0,
    momentumSheathe: false,
    momentumCashout: false,
    relentlessFlow: false,
    coyoteFlow: false,
    stormAegis: false,
    stormAegisRank: 0,
    endlessFlowBlades: false,
    storedKinetic: false,
    cyclonePull: false,
    tempestDashEcho: false,
    skybreaker: false,
    crimsonPrice: false,
    crimsonPriceRank: 0,
    chainDraw: false,
    judgmentCut: false,
    tetherPin: false,
    volleyCadence: false,
    overdraw: false,
    horizonScaling: false,
    bastionDraw: false,
    skirmisherEye: false,
    markedPrey: false,
    eagleSovereign: false,
    overPierceRefraction: false,
    overPierceRefractionRank: 0,
    ghostAnchor: false,
    dawnMoveCharge: false,
    brittleFrost: false,
    cinderCadence: false,
    cinderCadenceRank: 0,
    guidingStar: false,
    supernovaImplode: false,
  };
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
    dashSpeed: 1080,
    dashDuration: 0.25,
    dashDistanceMult: 1,
    dashDamageMult: 1.0,
    dashFinishBurstRadius: 0,
    dashFinishBurstDamageMult: 0,
    radius: 195,
    radiusMult: 1,
    damageMult: 1,
    executeThreshold: 0,
    healPerKill: 0,
    healCap: 20,
    fanCount: 3,
    fanSpread: 0.15,
    leaveSnare: false,
    snareDuration: 4,
    snareRadius: 120,
    arrowCount: 10,
    finalSupernova: false,
    chargeDuration: 1.0,
    chargeDamageMult: 5.0,
    chargeArrowSpeed: 1680,
    chargeArrowRadius: 40,
    chargePierce: 16,
    chargeArmorBonus: 0.25,
    chargeExplosionRadius: 0,
    chargeExtraSideArrows: 0,
    chargeCdRefundPerKill: 0,
    dashMomentumGain: 0.2,
    dashWakeEcho: false,
    skyStepVault: false,
    dashStilling: false,
    dashStillDuration: 0,
    dashStillStrength: 0,
    tempestDoubleRing: false,
    rollingSquall: false,
    anchoredCyclone: false,
    horizonSweep: false,
    dawnLance: false,
    curtainBarrage: false,
    orbitalHalo: false,
    starfallSlowDuration: 0,
  };
}
