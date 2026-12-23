import type { AbilityConfig, AbilityRuntimeState } from './ability';
import type { PassiveBehaviorId, WeaponId } from './ids';
import type { ItemRarity } from './item';

export interface CharacterPassiveConfig {
  id: PassiveBehaviorId;
  baseShield?: number;
  name: string;
  description: string;
  accentHex: string;
  accentColor: number;
  /** Max additive move speed multiplier at full meter */
  maxSpeedBonus: number;
  /** Max additive attack rate multiplier at full meter */
  maxAttackRateBonus: number;
  /** Bonus crit chance when passive state is active / maxed */
  maxCritBonus: number;
  /** Seconds to ramp from 0 -> 1 */
  buildTime: number;
  /** Seconds to decay from 1 -> 0 */
  decayTime: number;
  /** Ability cooldown recharge rate multiplier while overdrive is active */
  overdriveAbilityCdRate?: number;
  /** Minimum distance (world px) for longshot bonuses */
  longshotRange?: number;
  /** Longshot additive damage bonus */
  longshotDamageBonus?: number;
  /** Longshot additive crit chance bonus */
  longshotCritBonus?: number;
  // Optional Kyoka Prism-Lock base magazine & reload params
  prismBaseMag?: number;
  prismBaseReload?: number;
  /** Permanent max HP granted on every level up (e.g. Raigo's Furnace Pressure). */
  levelUpMaxHpBonus?: number;
}

export interface PassiveParams {
  maxSpeedBonus: number;
  maxAttackRateBonus: number;
  maxCritBonus: number;
  buildTime: number;
  decayTime: number;
  overdriveSustainDuration: number;
  overdriveAbilityCdRate: number;
  overdriveDamageBonus: number;
  focusCritMultBonus: number;
  momentumOnKill: number;
  standStillFocusRate: number;
  longshotRange: number;
  longshotDamageBonus: number;
  longshotCritBonus: number;
  shutterFreeze: boolean;
  /** Permanent max HP granted on every level up by this passive (0 = none). */
  levelUpMaxHpBonus: number;
}

export interface CharacterConfig {
  id: string;
  name: string;
  title: string;
  description: string;
  weaponId: WeaponId;
  maxHp: number;
  moveSpeed: number;
  radius: number;
  magnetRadius: number;
  bodyColor: number;
  outlineColor: number;
  headbandColor: number;
  headbandTipColor: number;
  accentColor: number;
  accentHex: string;
  passive: CharacterPassiveConfig;
  abilities: [AbilityConfig, AbilityConfig];
}

export interface PlayerState {
  characterId: string;
  x: number;
  y: number;
  z: number;
  vz: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  baseMaxHp: number;
  radius: number;
  facingX: number;
  facingY: number;
  facingAngle: number;
  stridePhase: number;
  speedRatio: number;
  /** Generic passive meter (0..1) */
  momentum: number;
  passiveOverdriveTimer: number;
  /** Active dash burst state driven by ability behavior ID */
  dashTimer: number;
  dashDuration: number;
  dashDirX: number;
  dashDirY: number;
  dashSpeed: number;
  dashTrailTimer: number;
  dashKind: string;
  dashSlot: 0 | 1 | -1;
  dashArcHeight: number;
  /** Active stand-still charge ability state (e.g. Piercing Dawn) */
  chargeTimer: number;
  chargeDuration: number;
  chargeAngle: number;
  chargeKind: string;
  chargeSlot: 0 | 1 | -1;
  chargeTickTimer: number;
  shutterPulseArmed: boolean;
  /** Active Dawn Lance pull tracking */
  dawnLancePending: boolean;
  dawnLanceStartX: number;
  dawnLanceStartY: number;
  dawnLanceLastX: number;
  dawnLanceLastY: number;
  /** Active Horizon Sweep 75-degree beam arc */
  beamSweepTimer: number;
  beamSweepDuration: number;
  beamSweepStartAngle: number;
  beamSweepArc: number;
  beamSweepRange: number;
  beamSweepDamage: number;
  beamSweepLastAngle: number;
  /** Active Curtain Barrage marching arrow wall */
  curtainTimer: number;
  curtainTickTimer: number;
  curtainX: number;
  curtainY: number;
  curtainDirX: number;
  curtainDirY: number;
  curtainWidth: number;
  curtainDamage: number;
  curtainSlowDuration: number;
  /** Active Orbital Halo ring anchored around player */
  orbitalHaloTimer: number;
  orbitalHaloTickTimer: number;
  orbitalHaloRadius: number;
  orbitalHaloDamage: number;
  orbitalHaloSlowDuration: number;
  orbitalHaloAngle: number;
  invulnTimer: number;
  hitFlashTimer: number;
  attackPoseTimer: number;
  attackPoseAngle: number;
  weaponCooldownTimer: number;
  attackCounter: number;
  xp: number;
  xpToNext: number;
  level: number;
  pendingLevelUps: number;
  pendingChests: ItemRarity[];
  skillPoints: number;
  skillRanks: Record<string, number>;
  /** Item & interactive skill runtime counters (zero alloc) */
  staticCharge: number;
  bloodOverchargeStacks: number;
  phoenixKillsLeft: number;
  mirrorTimer: number;
  metronomeTimer: number;
  bountyTimer: number;
  temporaryShield: number;
  guardTimer: number;
  /** Meltdown Redline heat (0..1) steadily growing swing speed and size while engaged in Overdrive. */
  redlineHeat: number;
  shieldHp: number;
  shieldMax: number;
  shieldDelayTimer: number;
  riftTimer: number;
  standStillTimer: number;
  /** Ghost Anchor: seconds remaining where the player still counts as planted after vaulting. */
  ghostAnchorTimer: number;
  riposteBuffTimer: number;
  skirmisherBuffTimer: number;
  /** Set by a Gale Step dash under Stored Kinetic; consumed by the next slash as a guaranteed crit. */
  kineticCritReady: boolean;
  /** Remaining Crimson Price damage-buff window after sacrificing HP to Tempest Draw. */
  crimsonPriceTimer: number;
  tempestEchoWindowTimer: number;
  judgmentTimer: number;
  judgmentX: number;
  judgmentY: number;
  judgmentRadius: number;
  judgmentDamage: number;
  endlessBladeTimer: number;
  flowKillCounter: number;
  guidingStarCd: number;
  markedPreyCd: number;
  /** Whole-kit mutation runtime counters (zero alloc) */
  phasePulseTimer: number;
  adrenalineTimer: number;
  stillAuraTimer: number;
  slipstreamTrailTimer: number;
  magnetRadius: number;
  moveSpeed: number;
  slipstreamTimer: number;
  slipstreamPower?: number;
  adrenalineAtkMult?: number;
  adrenalineCritBonus?: number;
  adrenalineSpeedMult?: number;
  curtainTickInterval?: number;
  haloTickInterval?: number;
  haloNodeCount?: number;
  wrathBuffTimer: number;
  /** Nullifier field feedback cadence while the player stands inside a null field. */
  nullFieldPulseTimer: number;
  /** Chilling elite slow remaining (movement reduced while > 0). */
  chillTimer: number;
  // Kyoka Prism-Lock optional stat bonuses (written on PlayerState for StatResolver/UI)
  prismSurgeTimer?: number;
  prismSurgeAspdBonus?: number;
  /** Optional Kyoka facet tint for quick rig reads without casting behavior. */
  prismFacet?: 0 | 1 | 2;
  prismReloadProgress?: number;
  prismReloading?: boolean;
  prismAmmoRatio?: number;
  prismTriadActive?: boolean;
  prismShiftFlash?: number;
  // ---- Alternate Loadout Runtime State (zero-alloc) ----
  /** Kensei Gale Shuriken: recent movement vector for Whiplash Reversal detection. */
  prevMoveDirX?: number;
  prevMoveDirY?: number;
  whiplashCooldown?: number;
  /** Kensei Shadow Echo passive: 0..2 choreography beats before spawning a wind-ghost. */
  shadowEchoCount?: number;
  shadowEchoLastKind?: 'weapon' | 'ability0' | 'ability1';
  shadowEchoLastAngle?: number;
  shadowEchoHistX?: number;
  shadowEchoHistY?: number;
  /** Yumi Spirit Repeater: queued follow-up bolts in the current 3-bolt burst + Slamfire & Triangulate state. */
  repeaterBurstLeft?: number;
  repeaterBurstTimer?: number;
  repeaterBurstAngle?: number;
  repeaterCrankReady?: boolean;
  slamfireStreak?: number;
  repeaterBurstRuptured?: boolean;
  triMark0?: number;
  triMark1?: number;
  triMark2?: number;
  triMarkTimer?: number;
  /** Yumi Backstep Fan: Recoil Surf next-shot empower, Wire Anchor target, Pendulum Volley double-flip flag. */
  recoilSurfReady?: boolean;
  wireAnchorTargetId?: number;
  wireAnchorTimer?: number;
  pendulumStep?: boolean;
  pendulumCritReady?: boolean;
  /** Raigo Furnace Pilebunker: Over-Stroke cooldown & Rocket Drift state. */
  overStrokeCd?: number;
  /** Raigo Afterburner Vault: airborne slam steering state + Meteor Grab + Skip-Stone hop + Crater Rim aftershock. */
  vaultActive?: boolean;
  vaultTargetX?: number;
  vaultTargetY?: number;
  vaultDuration?: number;
  vaultTimer?: number;
  vaultStartZ?: number;
  vaultGrabId?: number;
  vaultBombTimer?: number;
  vaultIsSkipBounce?: boolean;
  vaultSkipPending?: boolean;
  vaultSkipDirX?: number;
  vaultSkipDirY?: number;
  craterAftershockTimer?: number;
  craterAftershockX?: number;
  craterAftershockY?: number;
  craterAftershockRadius?: number;
  craterAftershockDamage?: number;
  /** Kyoka Refractive Overheat: continuous 0..100 heat gauge + band lock + forced vent + Doppler & Sweet-Spot. */
  thermalActive?: boolean;
  thermalHeat?: number;
  thermalOverheated?: boolean;
  thermalVentTimer?: number;
  thermalBand?: 0 | 1 | 2;
  thermalBandLockTimer?: number;
  thermalBandLocked?: 0 | 1 | 2;
  thermalSuperchargeTimer?: number;
  thermalDecayDelay?: number;
  thermalDopplerTimer?: number;
  thermalHeatPauseTimer?: number;
  thermalPuddleTimer?: number;
  currentZoneId: string;
  abilities: [AbilityRuntimeState, AbilityRuntimeState];
}
