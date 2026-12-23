import { getZoneAt } from '../../data/maps';
import {
  createDefaultAbilityParams,
  type AbilityConfig,
  type AbilityParams,
  type CharacterConfig,
  type MapConfig,
  type PlayerState,
} from '../../data/types';
import { xpToNextLevel } from './EntityFactories';

export function resetAbilityParamsFromConfig(out: AbilityParams, cfg: AbilityConfig): AbilityParams {
  const def = createDefaultAbilityParams();
  out.cooldownMult = def.cooldownMult;
  out.maxChargesBonus = def.maxChargesBonus;
  out.dashSpeed = cfg.params?.dashSpeed ?? def.dashSpeed;
  out.dashDuration = cfg.params?.dashDuration ?? def.dashDuration;
  out.dashDistanceMult = cfg.params?.dashDistanceMult ?? def.dashDistanceMult;
  out.dashDamageMult = cfg.params?.dashDamageMult ?? def.dashDamageMult;
  out.dashFinishBurstRadius = cfg.params?.dashFinishBurstRadius ?? def.dashFinishBurstRadius;
  out.dashFinishBurstDamageMult = cfg.params?.dashFinishBurstDamageMult ?? def.dashFinishBurstDamageMult;
  out.radius = cfg.params?.radius ?? def.radius;
  out.radiusMult = cfg.params?.radiusMult ?? def.radiusMult;
  out.damageMult = cfg.params?.damageMult ?? def.damageMult;
  out.executeThreshold = cfg.params?.executeThreshold ?? def.executeThreshold;
  out.healPerKill = cfg.params?.healPerKill ?? def.healPerKill;
  out.healCap = cfg.params?.healCap ?? def.healCap;
  out.arrowCount = cfg.params?.arrowCount ?? def.arrowCount;
  out.finalSupernova = cfg.params?.finalSupernova ?? def.finalSupernova;
  out.chargeDuration = cfg.params?.chargeDuration ?? def.chargeDuration;
  out.chargeDamageMult = cfg.params?.chargeDamageMult ?? def.chargeDamageMult;
  out.chargeArrowSpeed = cfg.params?.chargeArrowSpeed ?? def.chargeArrowSpeed;
  out.chargeArrowRadius = cfg.params?.chargeArrowRadius ?? def.chargeArrowRadius;
  out.chargePierce = cfg.params?.chargePierce ?? def.chargePierce;
  out.chargeArmorBonus = cfg.params?.chargeArmorBonus ?? def.chargeArmorBonus;
  out.chargeExplosionRadius = cfg.params?.chargeExplosionRadius ?? def.chargeExplosionRadius;
  out.chargeExtraSideArrows = cfg.params?.chargeExtraSideArrows ?? def.chargeExtraSideArrows;
  out.chargeCdRefundPerKill = cfg.params?.chargeCdRefundPerKill ?? def.chargeCdRefundPerKill;
  out.dashMomentumGain = cfg.params?.dashMomentumGain ?? def.dashMomentumGain;
  out.dashWakeEcho = cfg.params?.dashWakeEcho ?? def.dashWakeEcho;
  out.dashWakeEchoCount = cfg.params?.dashWakeEchoCount ?? def.dashWakeEchoCount;
  out.tempestRingCount = cfg.params?.tempestRingCount ?? def.tempestRingCount;
  out.squallSpeed = cfg.params?.squallSpeed ?? def.squallSpeed;
  out.squallLife = cfg.params?.squallLife ?? def.squallLife;
  out.squallRadiusBonus = cfg.params?.squallRadiusBonus ?? def.squallRadiusBonus;
  out.cycloneDuration = cfg.params?.cycloneDuration ?? def.cycloneDuration;
  out.cycloneRadiusBonus = cfg.params?.cycloneRadiusBonus ?? def.cycloneRadiusBonus;
  out.cyclonePull = cfg.params?.cyclonePull ?? def.cyclonePull;
  out.cycloneDrift = cfg.params?.cycloneDrift ?? def.cycloneDrift;
  out.beamArcRad = cfg.params?.beamArcRad ?? def.beamArcRad;
  out.beamRange = cfg.params?.beamRange ?? def.beamRange;
  out.beamDuration = cfg.params?.beamDuration ?? def.beamDuration;
  out.curtainDuration = cfg.params?.curtainDuration ?? def.curtainDuration;
  out.curtainWidthBonus = cfg.params?.curtainWidthBonus ?? def.curtainWidthBonus;
  out.curtainTickInterval = cfg.params?.curtainTickInterval ?? def.curtainTickInterval;
  out.haloRadius = cfg.params?.haloRadius ?? def.haloRadius;
  out.haloDuration = cfg.params?.haloDuration ?? def.haloDuration;
  out.haloTickInterval = cfg.params?.haloTickInterval ?? def.haloTickInterval;
  out.haloNodeCount = cfg.params?.haloNodeCount ?? def.haloNodeCount;
  out.dawnBurstRadius = cfg.params?.dawnBurstRadius ?? def.dawnBurstRadius;
  out.dawnBurstDamageMult = cfg.params?.dawnBurstDamageMult ?? def.dawnBurstDamageMult;
  out.skyStepVault = cfg.params?.skyStepVault ?? def.skyStepVault;
  out.dashStilling = cfg.params?.dashStilling ?? def.dashStilling;
  out.dashStillDuration = cfg.params?.dashStillDuration ?? def.dashStillDuration;
  out.dashStillStrength = cfg.params?.dashStillStrength ?? def.dashStillStrength;
  out.tempestDoubleRing = cfg.params?.tempestDoubleRing ?? def.tempestDoubleRing;
  out.rollingSquall = cfg.params?.rollingSquall ?? def.rollingSquall;
  out.anchoredCyclone = cfg.params?.anchoredCyclone ?? def.anchoredCyclone;
  out.horizonSweep = cfg.params?.horizonSweep ?? def.horizonSweep;
  out.dawnLance = cfg.params?.dawnLance ?? def.dawnLance;
  out.curtainBarrage = cfg.params?.curtainBarrage ?? def.curtainBarrage;
  out.orbitalHalo = cfg.params?.orbitalHalo ?? def.orbitalHalo;
  out.starfallSlowDuration = cfg.params?.starfallSlowDuration ?? def.starfallSlowDuration;
  return out;
}

export function createInitialPlayerState(char: CharacterConfig, map: MapConfig): PlayerState {
  const ab0 = char.abilities[0];
  const ab1 = char.abilities[1];
  const params0 = resetAbilityParamsFromConfig(createDefaultAbilityParams(), ab0);
  const params1 = resetAbilityParamsFromConfig(createDefaultAbilityParams(), ab1);

  return {
    characterId: char.id,
    x: 0,
    y: 0,
    z: 0,
    vz: 0,
    vx: 0,
    vy: 0,
    hp: char.maxHp,
    maxHp: char.maxHp,
    baseMaxHp: char.maxHp,
    radius: char.radius,
    facingX: 1,
    facingY: 0,
    facingAngle: 0,
    stridePhase: 0,
    speedRatio: 0,
    momentum: 0,
    passiveOverdriveTimer: 0,
    dashTimer: 0,
    dashDuration: 0,
    dashDirX: 1,
    dashDirY: 0,
    dashSpeed: 0,
    dashTrailTimer: 0,
    dashKind: '',
    dashSlot: -1,
    dashArcHeight: 0,
    chargeTimer: 0,
    chargeDuration: 0,
    chargeAngle: 0,
    chargeKind: '',
    chargeSlot: -1,
    chargeTickTimer: 0,
    shutterPulseArmed: true,
    dawnLancePending: false,
    dawnLanceStartX: 0,
    dawnLanceStartY: 0,
    dawnLanceLastX: 0,
    dawnLanceLastY: 0,
    beamSweepTimer: 0,
    beamSweepDuration: 0,
    beamSweepStartAngle: 0,
    beamSweepArc: 0,
    beamSweepRange: 0,
    beamSweepDamage: 0,
    beamSweepLastAngle: 0,
    curtainTimer: 0,
    curtainTickTimer: 0,
    curtainX: 0,
    curtainY: 0,
    curtainDirX: 1,
    curtainDirY: 0,
    curtainWidth: 0,
    curtainDamage: 0,
    curtainSlowDuration: 0,
    orbitalHaloTimer: 0,
    orbitalHaloTickTimer: 0,
    orbitalHaloRadius: 220,
    orbitalHaloDamage: 0,
    orbitalHaloSlowDuration: 0,
    orbitalHaloAngle: 0,
    invulnTimer: 0,
    hitFlashTimer: 0,
    attackPoseTimer: 0,
    attackPoseAngle: 0,
    weaponCooldownTimer: 0.2,
    attackCounter: 0,
    xp: 0,
    xpToNext: xpToNextLevel(1),
    level: 1,
    pendingLevelUps: 0,
    pendingChests: [],
    skillPoints: 0,
    skillRanks: {},
    staticCharge: 0,
    bloodOverchargeStacks: 0,
    phoenixKillsLeft: 0,
    mirrorTimer: 0,
    metronomeTimer: 0,
    bountyTimer: 0,
    temporaryShield: 0,
    guardTimer: 0,
    redlineHeat: 0,
    shieldHp: 0,
    shieldMax: 0,
    shieldDelayTimer: 0,
    riftTimer: 0,
    standStillTimer: 0,
    ghostAnchorTimer: 0,
    riposteBuffTimer: 0,
    skirmisherBuffTimer: 0,
    kineticCritReady: false,
    crimsonPriceTimer: 0,
    tempestEchoWindowTimer: 0,
    judgmentTimer: 0,
    judgmentX: 0,
    judgmentY: 0,
    judgmentRadius: 0,
    judgmentDamage: 0,
    endlessBladeTimer: 0,
    flowKillCounter: 0,
    guidingStarCd: 0,
    markedPreyCd: 0,
    phasePulseTimer: 0,
    adrenalineTimer: 0,
    stillAuraTimer: 0,
    slipstreamTrailTimer: 0,
    magnetRadius: char.magnetRadius,
    moveSpeed: char.moveSpeed,
    slipstreamTimer: 0,
    slipstreamPower: 1.55,
    adrenalineAtkMult: 1.25,
    adrenalineCritBonus: 0.1,
    adrenalineSpeedMult: 1.2,
    curtainTickInterval: 0.24,
    haloTickInterval: 0.22,
    haloNodeCount: 2,
    wrathBuffTimer: 0,
    nullFieldPulseTimer: 0,
    chillTimer: 0,
    shadowEchoCount: 0,
    thermalActive: char.passive.id === 'refractive_overheat',
    thermalHeat: 0,
    thermalOverheated: false,
    thermalVentTimer: 0,
    thermalBand: 0,
    thermalBandLockTimer: 0,
    thermalBandLocked: 0,
    thermalSuperchargeTimer: 0,
    thermalDecayDelay: 0,
    currentZoneId: getZoneAt(map, 0, 0).id,
    abilities: [
      {
        id: ab0.id,
        charges: ab0.maxCharges,
        maxCharges: ab0.maxCharges,
        cooldownLeft: 0,
        cooldownMax: ab0.cooldown,
        flashTimer: 0,
        params: params0,
      },
      {
        id: ab1.id,
        charges: ab1.maxCharges,
        maxCharges: ab1.maxCharges,
        cooldownLeft: 0,
        cooldownMax: ab1.cooldown,
        flashTimer: 0,
        params: params1,
      },
    ],
  };
}
