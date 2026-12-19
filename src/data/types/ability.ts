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
  tempestDoubleRing: boolean;
  starfallSlowDuration: number;
}

/**
 * Resolved cross-kit & playstyle-changing skill mechanics from SkillNode.modifyMechanics hooks.
 * Engine systems read these flags directly (zero hardcoded skill IDs in combat).
 */
export interface SkillMechanics {
  // Kensei — Weapon
  riposteParry: boolean;
  slipstreamBlade: boolean;
  momentumSheathe: boolean;
  iaidoRhythm: boolean;
  // Kensei — Passive
  relentlessFlow: boolean;
  coyoteFlow: boolean;
  windshield: boolean;
  endlessFlowBlades: boolean;
  // Kensei — SPACE / E
  blinkRefund: boolean;
  cyclonePull: boolean;
  tempestDashEcho: boolean;
  stormEye: boolean;
  bloodLotus: boolean;
  chainDraw: boolean;
  judgmentCut: boolean;
  // Yumi — Weapon
  pinningShot: boolean;
  volleyCadence: boolean;
  overdraw: boolean;
  horizonScaling: boolean;
  // Yumi — Passive
  turretStance: boolean;
  skirmisherEye: boolean;
  markedPrey: boolean;
  eagleSovereign: boolean;
  // Yumi — SPACE / E
  railgunBeam: boolean;
  afterimageVault: boolean;
  dawnMoveCharge: boolean;
  meteorRain: boolean;
  guidingStar: boolean;
  supernovaImplode: boolean;
}

export function createDefaultSkillMechanics(): SkillMechanics {
  return {
    riposteParry: false,
    slipstreamBlade: false,
    momentumSheathe: false,
    iaidoRhythm: false,
    relentlessFlow: false,
    coyoteFlow: false,
    windshield: false,
    endlessFlowBlades: false,
    blinkRefund: false,
    cyclonePull: false,
    tempestDashEcho: false,
    stormEye: false,
    bloodLotus: false,
    chainDraw: false,
    judgmentCut: false,
    pinningShot: false,
    volleyCadence: false,
    overdraw: false,
    horizonScaling: false,
    turretStance: false,
    skirmisherEye: false,
    markedPrey: false,
    eagleSovereign: false,
    railgunBeam: false,
    afterimageVault: false,
    dawnMoveCharge: false,
    meteorRain: false,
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
    dashDuration: 0.24,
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
    chargeDuration: 1.0,
    chargeDamageMult: 4.6,
    chargeArrowSpeed: 1680,
    chargeArrowRadius: 42,
    chargePierce: 16,
    chargeArmorBonus: 0.25,
    chargeExplosionRadius: 0,
    chargeExtraSideArrows: 0,
    chargeCdRefundPerKill: 0,
    dashMomentumGain: 0.22,
    dashWakeEcho: false,
    tempestDoubleRing: false,
    starfallSlowDuration: 0,
  };
}
