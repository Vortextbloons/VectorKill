import { pickWeighted } from './weightedRoll';
import { SOURCE_PROC_COEFF, canProc, childProcCoeff, critProcScale, isAirborne, procCritTier } from './procScaling';
import { countStatusConditions, enemyHasTag, extendAilments } from './statusEffects';
import {
  MORTAR_BASE_DMG,
  MORTAR_STACK_DMG,
  PAPER_DART_DMG_MULT,
  PAPER_DART_STACK_DMG,
  SPRING_DMG_MULT,
} from './ordnanceItems';
import { NO_HIT_OVERRIDE, normalizeUpgradeRegistry } from './upgradeDefinitions';
import type { World } from '../engine/world/World';
import type {
  ActiveUpgrade,
  ChestSource,
  DamageSource,
  Enemy,
  HudChoice,
  ItemRarity,
  PlayerState,
  Projectile,
  WeaponKind,
  WeaponStats,
  WeaponTag,
} from './types';

export const GEM_COLORS = [0x38bdf8, 0x34d399, 0xc084fc, 0xfbbf24] as const;

export const RARITY_COLORS: Record<ItemRarity, { hex: string; num: number; label: string }> = {
  common: { hex: '#94a3b8', num: 0x94a3b8, label: 'Common' },
  rare: { hex: '#38bdf8', num: 0x38bdf8, label: 'Rare' },
  legendary: { hex: '#fbbf24', num: 0xfbbf24, label: 'Legendary' },
};

const pct = (v: number): string => `${Math.round(v * 1000) / 10}%`;

// Shared numeric tuning constants used by BOTH implementation and descriptions.
const WHETSTONE_FLAT_DMG = 2;
const WHETSTONE_PCT_DMG = 0.2;
const WHETSTONE_KB = 0.1;

const QUICKSILVER_RATE = 0.15;
const QUICKSILVER_SPEED = 0.1;

const BROADENED_AREA = 0.15;
const BROADENED_PIERCE = 1;

const SANDALS_SPEED = 0.1;
const SANDALS_MAGNET = 30;

const BRACER_HP = 25;
const BRACER_DR = 0.05;
const BRACER_DISP = 0.05;
const BRACER_KB = 6;
const BRACER_KB_CAP = 120;

const LENS_CRIT = 0.05;
const LENS_CRIT_MULT = 0.2;

const REAPER_CRIT = 0.05;
const REAPER_BASE_CUT = 0.1;
const REAPER_STACK_CUT = 0.05;
const REAPER_MAX_CUT = 0.5;
const REAPER_ABILITY_RATIO = 0.5;

const CHAIN_BASE_DMG = 0.25;
const CHAIN_STACK_DMG = 0.05;

const BLEED_BASE_DPS = 0.15;
const BLEED_STACK_DPS = 0.07;
const BLEED_DURATION = 4;
const BLEED_PER_STACK_BONUS = 0.25;

const STATIC_SPEED = 0.05;
const STATIC_BASE_DMG = 0.85;
const STATIC_STACK_DMG = 0.3;
const STATIC_BASE_RADIUS = 115;
const STATIC_STACK_RADIUS = 25;

const SHATTER_BASE_DMG = 0.25;
const SHATTER_STACK_DMG = 0.1;
const SHATTER_BASE_RADIUS = 90;
const SHATTER_STACK_RADIUS = 20;

const VAMP_CRIT = 0.05;
const VAMP_BASE_HEAL = 5;
const VAMP_STACK_HEAL = 2;
export const BLOOD_OVERCHARGE_MAX_STACKS = 3;
export const BLOOD_OVERCHARGE_DMG_PER_STACK = 0.5;
export const BLOOD_OVERCHARGE_SIZE_PER_STACK = 0.3;

const SEISMIC_BASE_Z = 175;
const SEISMIC_STACK_Z = 50;
const SEISMIC_FLAT_XY = 40;
const SEISMIC_BASE_AOE_DMG = 0.55;
const SEISMIC_STACK_AOE_DMG = 0.2;
const SEISMIC_BASE_RADIUS = 90;
const SEISMIC_STACK_RADIUS = 20;
const SEISMIC_ABILITY_LAUNCH_BONUS = 120;
export const SEISMIC_DOMINO_HEIGHT_RATIO = 0.7;
export const SEISMIC_AIRBORNE_DMG_BONUS = 0.4;
export const SEISMIC_AIRBORNE_STACK_BONUS = 0.15;

export const CHRONO_CD_MULT = 0.85;
export const CHRONO_GHOST_DELAY = 1.2;
export const CHRONO_GHOST_POWER = 0.7;
export const CHRONO_GHOST_STACK_POWER = 0.15;
export const CHRONO_SLOW_RADIUS = 230;
export const CHRONO_SLOW_STACK_RADIUS = 30;
export const CHRONO_SLOW_DURATION = 1.5;
export const CHRONO_SLOW_STRENGTH = 0.5;

export const MIRROR_INTERVAL = 8;
export const MIRROR_DURATION = 5;
export const MIRROR_BASE_MULT = 0.6;
export const MIRROR_STACK_MULT = 0.15;
export const MIRROR_REFLECT_MULT = 3;
export const MIRROR_REFLECT_STACK = 0.75;

const PHOENIX_HP_BONUS = 15;
const PHOENIX_REVIVE_RATIO = 0.5;
export const PHOENIX_BASE_KILLS = 500;
export const PHOENIX_STACK_KILLS_CUT = 100;
export const PHOENIX_MIN_KILLS = 200;
const PHOENIX_BLAST_RADIUS = 280;
const PHOENIX_BLAST_DAMAGE = 135;
export const PHOENIX_AURA_ASPD = 0.2;
export const PHOENIX_BURN_CONVERT = 0.25;

export const CATALYST_MIN_CONDITIONS = 2;
export const CATALYST_COOLDOWN = 1.0;
export const CATALYST_BASE_RADIUS = 135;
export const CATALYST_STACK_RADIUS = 24;
export const CATALYST_BASE_DMG_MULT = 1.0;
export const CATALYST_STACK_DMG_MULT = 0.35;

const WARD_HP = 20;
export const WARD_RECHARGE_DELAY = 5;
const COMPASS_BONUS = 0.15;
export const BURN_DURATION = 4;
export const WILDFIRE_SPREAD_BONUS_RANGE = 24;
export const WILDFIRE_SPREAD_STACK_RANGE = 6;
export const WILDFIRE_REFRESH_BASE_RADIUS = 175;
export const WILDFIRE_REFRESH_STACK_RADIUS = 28;
const WILDFIRE_BASE_DPS = 0.15;
const WILDFIRE_STACK_DPS = 0.07;

export const STORM_COIL_DURATION = 6;
export const STORM_COIL_MAX_ACTIVE = 2;
export const STORM_COIL_BASE_RADIUS = 148;
export const STORM_COIL_STACK_RADIUS = 24;
const STORM_COIL_BASE_DMG = 0.45;
const STORM_COIL_STACK_DMG = 0.15;

const RIFT_BASE_INTERVAL = 6;
const RIFT_INTERVAL_CUT = 0.5;
const RIFT_MIN_INTERVAL = 3.5;
const RIFT_BASE_RADIUS = 240;
const RIFT_STACK_RADIUS = 55;
const RIFT_BASE_STRENGTH = 290;
const RIFT_STACK_STRENGTH = 80;
const RIFT_BASE_STALL = 1.25;
const RIFT_STACK_STALL = 0.25;
const RIFT_MAX_STALL = 2.5;

export const LEAD_WEIGHT_Z_MULT = 0.3;
export const LEAD_WEIGHT_AIR_DMG = 0.25;

export const METRONOME_CD_MULT = 0.95;
export const METRONOME_ASPD_BONUS = 0.12;
export const METRONOME_DURATION = 2.5;

export const SPIKED_DR = 0.05;
export const SPIKED_SLOW_DURATION = 1.5;
export const SPIKED_KNOCKBACK = 320;
export const SPIKED_STACK_KNOCKBACK = 60;

export const GILDED_XP_BONUS = 0.2;
export const GILDED_MAGNET_BONUS = 35;

export const RICOCHET_SLAM_BONUS = 26;
export const RICOCHET_SHOCK_RADIUS = 110;
export const RICOCHET_SHOCK_STACK_RADIUS = 20;
export const RICOCHET_SHOCK_DMG_MULT = 0.4;
export const RICOCHET_SHOCK_STACK_DMG = 0.15;
export const RICOCHET_STUN_DURATION = 0.9;

export const BOUNTY_BASE_INTERVAL = 10;
export const BOUNTY_STACK_INTERVAL_CUT = 1.5;
export const BOUNTY_MIN_INTERVAL = 5;

export const SPLIT_REED_THRESHOLD = 1.5;
export const SPLIT_REED_ECHO_COUNT = 3;
export const SPLIT_REED_ECHO_DURATION = 0.45;
export const SPLIT_REED_BASE_RATIO = 0.25;
export const SPLIT_REED_STACK_RATIO = 0.15;
export const SPLIT_REED_ECHO_PROC_FACTOR = 0.5;

export const CHIMERA_PROC_BASE_CHANCE = 0.25;
export const CHIMERA_PROC_STACK_CHANCE = 0.15;
export const CHIMERA_PROC_ICD = 0.4;
export const CHIMERA_PROC_CHILD_FACTOR = 0.6;

export interface ItemHookContext {
  stacks: number;
  attackCounter: number;
  isCrit: boolean;
  /** Rolled critical tier (0 = no crit); isCrit mirrors critTier > 0. */
  critTier: number;
  /**
   * RoR2-style proc coefficient of the triggering hit (full-passive boosted).
   * Spawned procs must check canProc(procCoeff) instead of killDepth bans:
   * children you spawn inherit procCoeff * their own factor (data/procScaling.ts).
   */
  procCoeff: number;
  /** Crit tier for proc scaling: critTier + 1 while the character passive is full (0 if no crit). */
  procCritTier: number;
  /** Momentum/Focus/Pressure full — items scale harder while this holds. */
  isFullPassive: boolean;
  damageDealt: number;
  weaponDamage: number;
  damageSource: DamageSource;
  /** Hard recursion safety counter only; gameplay cascade gating uses procCoeff. */
  killDepth: number;
  playerX: number;
  playerY: number;
  playerRadius: number;
  playerMaxHp: number;
  knockbackEnemiesInRadius: (
    x: number,
    y: number,
    radius: number,
    knockback: number,
    lift: number,
    slowDuration: number,
  ) => void;
  reduceWeaponCooldownRatio: (ratio: number) => void;
  reduceAbilityCooldownRatio: (ratio: number) => void;
  triggerChainLightning: (x: number, y: number, z: number, excludeId: number, damage: number, bounces: number, itemProcId?: string) => void;
  applyBleed: (enemy: Enemy, dps: number, duration: number, stackBonus: number) => void;
  applyBurn: (enemy: Enemy, dps: number, duration: number) => void;
  /** Applies a burn stack without emitting the generic ignite event/reaction (burn spread VFX is item-owned). */
  applyBurnRaw: (enemy: Enemy, dps: number, duration: number) => void;
  refreshNearbyBurns: (x: number, y: number, radius: number, duration: number, excludeId?: number) => void;
  triggerShatterExplosion: (x: number, y: number, radius: number, damage: number, excludeId: number, sound: 'shrapnel' | 'ember_burst') => void;
  triggerStaticShock: (x: number, y: number, radius: number, damage: number) => void;
  triggerGravityPull: (x: number, y: number, radius: number, strength: number, projectileStall?: number) => void;
  plantStormCoil: (
    x: number,
    y: number,
    duration: number,
    maxActive: number,
    blastRadius: number,
    damage: number,
    sourceItemId?: string,
  ) => void;
  spawnBloodOrb: (x: number, y: number, z: number, healAmount: number) => void;
  spawnTimeGhost: (slot: 0 | 1, delay: number, powerMult: number, slowRadius: number, slowDuration: number, slowStrength: number) => void;
  unfoldMirror: (duration: number, damageMult: number, reflectMult: number) => void;
  tickMirrorTimer: (dt: number, interval: number) => boolean;
  tickBountyTimer: (dt: number, interval: number) => boolean;
  tickReaperKill: () => boolean;
  markBountyTarget: (duration: number) => void;
  triggerMetronome: (duration: number) => void;
  isPhoenixReady: () => boolean;
  tickRiftTimer: (dt: number, interval: number) => boolean;
  healPlayer: (amount: number) => void;
  addStaticCharge: (amount: number) => void;
  consumeStaticCharge: () => boolean;
  emitCritSpark: (x: number, y: number, z: number) => void;
  tryPhoenixRevive: (killsToRecharge: number, reviveRatio: number, blastRadius: number, blastDamage: number) => boolean;
  /** Reports that an item proc just triggered on `enemy` (Chimera Spool listens to this). */
  notifyItemProc: (enemy: Enemy, itemId: string) => void;
  /** Queues the delayed Split-Reed Whistle micro-echoes for one triggering hit. */
  spawnMicroEchoes: (
    enemy: Enemy,
    damage: number,
    count: number,
    duration: number,
    procCoeff: number,
    critTier: number,
    kind: WeaponKind,
    color: number,
  ) => void;
  /** Fires a one-shot thunderclap burst centered on a target (Storm Coil bridge proc). */
  triggerThunderclap: (x: number, y: number, radius: number, damage: number) => void;
  /** Generic radial burst action (used by defensive item lifecycles such as shield shatter). */
  dealRadialBurst: (
    x: number,
    y: number,
    radius: number,
    damage: number,
    color: number,
    excludeId: number,
    kbXY: number,
    kbZ: number,
    skipRing?: boolean,
  ) => void;
  /** Fires a delayed/on-hit ordnance item's proc directly on a target (Chimera Spool bridge). */
  triggerOrdnanceProc: (
    itemId: 'paper_dart' | 'spring_trap_nail' | 'sky_mortar_seal',
    enemy: Enemy,
    damage: number,
    procCoeff: number,
    critTier: number,
  ) => void;
  /** Catalyst-style fracture trigger owned by the item's enemy-status hook. */
  triggerCatalystFracture: (enemy: Enemy, radius: number, damage: number) => void;
  /** Applies a stun + wall-slam damage burst with item-computed tuning. */
  triggerWallSlamShockwave: (
    x: number,
    y: number,
    excludeId: number,
    radius: number,
    damage: number,
    stunDuration: number,
    procCoeff: number,
    parentCritTier: number,
  ) => void;
  /** True while the triggering hit is one of Split-Reed Whistle's echoes. */
  isMicroEcho: boolean;
}

/** Data-driven cross-item proc bridge (Chimera Spool-style items declare this instead of engine branches). */
export interface ItemProcBridgeDefinition {
  baseChance: number;
  stackChance: number;
  childFactor: number;
  icd: number;
}

export interface ItemDefinition {
  id: string;
  name: string;
  description: string;
  synergyHint?: string;
  rarity: ItemRarity;
  maxStacks: number;
  infinite: boolean;
  tags: WeaponTag[];
  accentColor: string;
  hasRevive?: boolean;
  /** Chimera Spool bridge family: a discrete proc this item can trigger on an enemy. */
  procKind?: 'lightning' | 'bleed' | 'burn' | 'shatter' | 'thunderclap';
  /** Declares this item as a proc-bridge listener for other owned items' procs. */
  procBridge?: ItemProcBridgeDefinition;
  /** Fires this item's triggered effect directly on a target when bridged by Chimera Spool. */
  fireProc?: (enemy: Enemy, ctx: ItemHookContext) => void;
  modifyStatsFlat?: (stats: WeaponStats, stacks: number) => void;
  modifyStatsMult?: (stats: WeaponStats, stacks: number) => void;
  /** Applied on every dynamic stat recompute (conditional/temporary item effects). */
  modifyDynamicStats?: (stats: WeaponStats, stacks: number, player: PlayerState) => void;
  getTargetDamageMult?: (enemy: Enemy, stacks: number) => number;
  /** Multiplier applied to incoming damage on a target (e.g. airborne bonus). */
  getIncomingDamageMult?: (enemy: Enemy, stacks: number) => number;
  shieldPerStack?: number;
  onMove?: (dt: number, moveMagnitude: number, ctx: ItemHookContext) => void;
  /** Fired for burning enemies contacted during a player dash. */
  onDashContact?: (enemy: Enemy, ctx: ItemHookContext) => void;
  /** Fired once per alive enemy status tick (burn spread, catalyst fracture, etc.). */
  onEnemyStatusTick?: (world: World, enemy: Enemy, ctx: ItemHookContext) => void;
  onFire?: (proj: Projectile, ctx: ItemHookContext) => void;
  onHit?: (proj: Projectile, enemy: Enemy, ctx: ItemHookContext) => { overrideKnockbackXY?: number; overrideKnockbackZ?: number };
  onEnemyLaunch?: (enemy: Enemy, baseDamage: number, ctx: ItemHookContext) => number;
  /** Fires when a hit launches an enemy or a dash strike connects (e.g. Wildfire refresh). */
  onEnemyAirborne?: (enemy: Enemy, ctx: ItemHookContext) => void;
  /** Returns the domino launch velocity for a landing AoE, or 0 when it cannot domino. */
  onLandingAoe?: (source: Enemy, landingCoeff: number, ctx: ItemHookContext) => number;
  /** Extra wall-slam damage contributed per owned stack. */
  wallSlamBonus?: (weaponDamage: number, stacks: number) => number;
  /** Fires when an enemy is slammed into a wall, pillar, or another enemy. */
  onWallSlamImpact?: (
    world: World,
    x: number,
    y: number,
    excludeId: number,
    procCoeff: number,
    parentCritTier: number,
    ctx: ItemHookContext,
  ) => void;
  /** Fires when the player kills an enemy carrying this item's mark; returns dropped XP (0 = none). */
  onBountyClaim?: (world: World, enemy: Enemy, ctx: ItemHookContext) => number;
  /** Fires whenever the player takes a hit (health or barrier). */
  onPlayerDamaged?: (ctx: ItemHookContext) => void;
  onKill?: (proj: Projectile | null, enemy: Enemy, ctx: ItemHookContext) => void;
  onAbilityCast?: (slot: 0 | 1, ctx: ItemHookContext) => void;
  onFatalDamage?: (ctx: ItemHookContext) => boolean;
  /** Adjusts the shield recharge delay after taking a hit (Jade Ward shortens it with stacks). */
  modifyShieldRechargeDelay?: (stacks: number, baseDelay: number) => number;
  /** Fires when the player's active shield breaks absorbing a hit. */
  onShieldBroken?: (world: World, stacks: number, dealRadialBurst: ItemHookContext['dealRadialBurst']) => void;
  /** Cue fired when this item's conditional target damage multiplier applies. */
  onBonusDamage?: (world: World, enemy: Enemy, stacks: number, bonus: number) => void;
  /** Multiplies gem XP before relic collection bonuses. */
  modifyXpGain?: (xp: number, stacks: number) => number;
  /** Adjusts the full-HP blood overcharge stack cap. */
  modifyBloodOverchargeCap?: (baseCap: number, stacks: number) => number;
  /** Player presentation aura flag bit (see PlayerRig visualFlags). */
  playerVisualFlag?: number;
  /** Presentation hint: render enemy wildfire/burn aura. */
  showEnemyWildfireAura?: boolean;
  /** Presentation hint: render enemy airborne-vulnerability marker. */
  showAirborneVulnerability?: boolean;
}

export const ITEM_REGISTRY = normalizeUpgradeRegistry<ItemDefinition>()({
  silk_bobbin: {
    name: "Silk Bobbin", rarity: 'common',
    description: "Experience gems grant +3% attack speed and knockback for 2.5 seconds, refreshing up to 10 threads. Each extra Bobbin adds 1% per thread and 5 to the cap.",
    tags: ['item'], accentColor: '#f9a8d4',
  },
  alchemists_flask: {
    name: "Alchemist's Flask", rarity: 'common',
    description: "Every 25 kills brews a flask. Cast E to heal 15 health and leave a pool for 4 seconds that makes enemies inside take +20% damage (+10% per extra stack).",
    tags: ['item'], accentColor: '#94a3b8',
  },
  gamblers_dice: {
    name: "Gambler's Dice", rarity: 'rare',
    description: "Every 8th attack rolls a die. 1-2 deals half damage with triple knockback, 3-4 guarantees a critical hit, 5 doubles size and adds 6 pierce, 6 triggers shock, burn or shatter. +1 minimum roll per extra stack.",
    maxStacks: 6, infinite: false, tags: ['item'], accentColor: '#fb7185',
  },
  resonance_chime: {
    name: "Resonance Chime", rarity: 'rare',
    description: "Every 5 lightning, shatter, thunderclap or burning/bleeding damage instances fire a free 65% base attack toward that enemy. Needs 1 fewer hit per extra stack, minimum 2.",
    maxStacks: 4, infinite: false, tags: ['item'], accentColor: '#c4b5fd',
  },
  static_loom: {
    name: "Static Loom", rarity: 'rare',
    description: "Every 4 experience gems send lightning for 60% weapon damage to 2 enemies (+20% and 1 target per extra stack).",
    tags: ['item'], accentColor: '#67e8f9',
    procKind: 'lightning',
    fireProc: (enemy, ctx) => {
      const dmg = Math.max(12, Math.round(ctx.weaponDamage * (0.6 + (ctx.stacks - 1) * 0.2)));
      ctx.triggerChainLightning(enemy.x, enemy.y, enemy.z + 22, -1, dmg, 1 + ctx.stacks, 'static_loom');
    },
  },
  mercury_compass: {
    name: "Mercury Compass", rarity: 'common',
    description: "Each 1% bonus move speed, including temporary boosts, grants +0.5% weapon damage and size (+0.5% per 2 extra stacks).",
    tags: ['item'], accentColor: '#2dd4bf',
  },
  ironclad_abacus: {
    name: "Ironclad Abacus", rarity: 'rare',
    description: "Every 10 combined maximum health and shield grants +1% weapon damage and knockback (+1% per 2 extra stacks).",
    tags: ['item'], accentColor: '#93c5fd',
  },
  collectors_rack: {
    name: "Collector's Rack", rarity: 'rare',
    description: "Each distinct item you own grants +3% all damage per stack.",
    tags: ['item'], accentColor: '#fdba74',
  },
  ailment_ledger: {
    name: "Ailment Ledger", rarity: 'rare',
    description: "Each bleed, burn, slow or airborne stack on nearby enemies grants +1% attack speed (+1% per 2 extra stacks) and +0.7% move speed. Counts up to 30 stacks (+15 per extra stack).",
    tags: ['item'], accentColor: '#d8b4fe',
  },
  smugglers_coin: {
    name: "Smuggler's Coin", rarity: 'common',
    description: "20% chance to upgrade a chest by one rarity tier (+10% per extra stack, up to 70%).",
    maxStacks: 6, infinite: false, tags: ['item'], accentColor: '#facc15',
  },
  scholars_inkpot: {
    name: "Scholar's Inkpot", rarity: 'common',
    description: "Every 3 level-ups grant a bonus skill point or +10% experience gain if your tree is full. Merged gems grant +20% experience (+10% per extra stack).",
    tags: ['item'], accentColor: '#a5b4fc',
  },
  alchemists_crucible: {
    name: "Alchemist's Crucible", rarity: 'legendary',
    description: "On pickup and every 3 chests afterward, copy another owned item, favoring rare and legendary items. Each extra stack reduces the interval by 1 chest, minimum 1.",
    maxStacks: 3, infinite: false, tags: ['item'], accentColor: '#fbbf24',
  },
  travelers_gourd: {
    name: "Traveler's Gourd", rarity: 'common',
    description: 'Collect 15 experience gems to store a sip (max 3). Losing health uses one for 10 health (+4 per extra stack) and +20% speed for 1.5 seconds.',
    tags: ['item', 'defense'], accentColor: '#34d399',
  },
  straw_decoy: {
    name: "Straw Decoy", rarity: 'rare',
    description: 'On hit, warp away and leave a straw dummy that taunts nearby enemies for 1.5 seconds (+0.4 seconds). Ready again after 12 seconds (-1.5 seconds, min 5 seconds).',
    tags: ['item', 'defense'], accentColor: '#38bdf8',
  },
  wind_chime: {
    name: "Wind-Chime", rarity: 'common',
    description: 'Narrowly dodge a shot or blast for +20% speed and magnet range (+60, then +20 more per extra stack) for 2 seconds (+0.5 seconds). Ready again after 0.5 seconds.',
    tags: ['item', 'vacuum'], accentColor: '#67e8f9',
  },
  cloud_step_sandals: {
    name: "Cloud-Step Sandals", rarity: 'rare',
    description: 'While moving, leave a 6-second pad every 6 seconds (-0.6 seconds, min 2.5 seconds). Cross it for +55% speed and phase through enemies for 10 seconds.',
    maxStacks: 7, infinite: false, tags: ['item', 'defense'], accentColor: '#7dd3fc',
  },
  billiard_sash: {
    name: "Billiard Sash", rarity: 'rare',
    description: 'Knocked or launched enemies ricochet into others, transferring 120% knockback (+20%) and stunning both for 0.6 seconds.',
    tags: ['item', 'launch', 'ricochet'], accentColor: '#2dd4bf',
  },
  red_ink_ledger: {
    name: "Red-Ink Ledger", rarity: 'rare',
    description: 'Delay 40% of damage to your health (+10%, cap 75%) over 4 seconds. Each kill erases 2 debt and each experience gem erases 1.',
    maxStacks: 5, infinite: false, tags: ['item', 'defense'], accentColor: '#fb7185',
  },
  wayfarers_lantern: {
    name: "Wayfarer's Lantern", rarity: 'rare',
    description: 'Chests require 10% fewer kills (+4%, cap 30%). Enter a new zone to vacuum all experience gems for 3 seconds. Ready again after 15 seconds.',
    maxStacks: 6, infinite: false, tags: ['item', 'vacuum'], accentColor: '#f59e0b',
  },
  origami_crane: {
    name: "Origami Crane", rarity: 'legendary',
    description: 'A circling crane collects distant experience, charges nearby shrines at double speed, catches a nearby shot every 1.8 seconds (-0.25 seconds per stack), and fires a bolt back for 150% weapon damage.',
    maxStacks: 8, infinite: false, tags: ['item', 'orbit', 'vacuum'], accentColor: '#fef3c7',
  },
  sanctuary_bell: {
    name: "Sanctuary Bell", rarity: 'legendary',
    description: 'E creates a 5-second dome (+1 second). Shots freeze at its edge and enemies inside slow by 50%. Inside, heal 4 health per second (+2) and recharge SPACE twice as fast.',
    tags: ['item', 'defense', 'ability'], accentColor: '#fde68a',
  },
  zero_g_biwa: {
    name: "Zero-G Biwa", rarity: 'legendary',
    description: 'Every 12 seconds (-1.5 seconds, min 6 seconds), lift nearby enemies for 2.5 seconds and deal 150% weapon damage (+50% per extra stack). They drift outward and cannot attack until landing.',
    maxStacks: 5, infinite: false, tags: ['item', 'launch'], accentColor: '#c4b5fd',
  },
  // ---- COMMON (6) ----
  weighted_whetstone: {
    name: 'Weighted Whetstone',
    description: `Every hit deals ${WHETSTONE_FLAT_DMG} more damage, plus ${pct(WHETSTONE_PCT_DMG)} more damage overall, and knocks enemies ${pct(WHETSTONE_KB)} farther back.`,
    rarity: 'common',
    tags: ['item'],
    accentColor: '#94a3b8',
    modifyStatsFlat: (stats, stacks) => {
      stats.damage += stacks * WHETSTONE_FLAT_DMG;
    },
    modifyStatsMult: (stats, stacks) => {
      stats.damage *= 1 + stacks * WHETSTONE_PCT_DMG;
      stats.knockbackXY *= 1 + stacks * WHETSTONE_KB;
    },
  },
  quicksilver_charm: {
    name: 'Quicksilver Vial',
    description: `You attack ${pct(QUICKSILVER_RATE)} faster, and your arrows and slashes travel ${pct(QUICKSILVER_SPEED)} faster.`,
    rarity: 'common',
    tags: ['item'],
    accentColor: '#94a3b8',
    modifyStatsMult: (stats, stacks) => {
      // Overflow past the attack-speed sweet spot converts to projectile speed.
      const rate = Math.min(stacks * QUICKSILVER_RATE, 1.2);
      const excessRate = Math.max(0, stacks * QUICKSILVER_RATE - 1.2);
      stats.cooldown /= 1 + rate;
      stats.projectileSpeed *= (1 + Math.min(stacks * QUICKSILVER_SPEED, 0.6)) * (1 + excessRate * 0.5);
    },
  },
  broadened_seal: {
    name: 'Titan Signet',
    description: `Your attacks are ${pct(BROADENED_AREA)} bigger, and they pass through ${BROADENED_PIERCE} extra enemy.`,
    rarity: 'common',
    tags: ['item'],
    accentColor: '#94a3b8',
    modifyStatsFlat: (stats, stacks) => {
      // Overflow past the area cap converts to extra pierce.
      const areaOverflow = Math.max(0, Math.floor((stacks * BROADENED_AREA - 2.5) / BROADENED_AREA));
      stats.pierce += stacks * BROADENED_PIERCE + areaOverflow;
    },
    modifyStatsMult: (stats, stacks) => {
      stats.area *= 1 + stacks * BROADENED_AREA;
    },
  },
  wind_sandals: {
    name: 'Wind-Tread Sandals',
    description: `You move ${pct(SANDALS_SPEED)} faster, and experience gems fly to you from farther away.`,
    rarity: 'common',
    tags: ['item'],
    accentColor: '#94a3b8',
    modifyStatsFlat: (stats, stacks) => {
      stats.magnetRadius += Math.min(stacks * SANDALS_MAGNET, 430);
    },
    modifyStatsMult: (stats, stacks) => {
      stats.moveSpeedMult *= 1 + Math.min(stacks * SANDALS_SPEED, 1.5);
      // Overflow past speed/magnet caps converts to ability haste: -15% ability
      // cooldown per 5 stacks past the cap (tracks the old 0.97^overflow curve).
      stats.abilityCooldownMult *= Math.pow(0.85, Math.floor(Math.max(0, stacks - 15) / 5));
    },
  },
  iron_bracer: {
    name: 'Iron Bracer',
    description: `You gain ${BRACER_HP} more health, every hit you take deals ${pct(BRACER_DR)} less damage, and enemy shoves, pulls, and launches displace you ${pct(BRACER_DISP)} less per rank. Your hits also knock enemies ${BRACER_KB} farther back per rank, up to ${BRACER_KB_CAP} farther.`,
    rarity: 'common',
    tags: ['item', 'defense'],
    accentColor: '#94a3b8',
    modifyStatsFlat: (stats, stacks) => {
      // Overflow past the DR/resist sweet spots converts to bonus health.
      const drOverflow = Math.max(0, stacks * BRACER_DR - 0.35);
      const dispOverflow = Math.max(0, stacks * BRACER_DISP - 0.3);
      stats.maxHpBonus += stacks * BRACER_HP + drOverflow * 240 + dispOverflow * 200;
      stats.damageReduction += Math.min(stacks * BRACER_DR, 0.35);
      stats.displacementResist += Math.min(stacks * BRACER_DISP, 0.3);
      stats.knockbackXY += Math.min(stacks * BRACER_KB, BRACER_KB_CAP);
    },
  },
  cracked_lens: {
    name: 'Cracked Lens',
    description: `Your hits land as critical hits ${pct(LENS_CRIT)} more often, and critical hits deal ${pct(LENS_CRIT_MULT)} more damage. Critical-hit chance past 100% raises your critical-hit tier instead of being wasted (100% is Tier 1, 200% is Tier 2, and higher tiers keep scaling with no cap).`,
    rarity: 'common',
    tags: ['item', 'crit'],
    accentColor: '#94a3b8',
    modifyStatsFlat: (stats, stacks) => {
      // Chance above 100% rolls higher crit tiers instead of going dead, so no cap here.
      stats.critChance += stacks * LENS_CRIT;
      stats.critMultiplier += stacks * LENS_CRIT_MULT;
    },
  },

  // ---- RARE (6) ----
  reapers_bell: {
    name: "Reaper's Bell",
    description: `Your hits land as critical hits ${pct(REAPER_CRIT)} more often. Every 10 kills makes your next attack come sooner, and also makes your abilities (SPACE and E) ready again sooner.`,
    rarity: 'rare',
    tags: ['item', 'crit', 'ability'],
    accentColor: '#38bdf8',
    modifyStatsFlat: (stats, stacks) => {
      stats.critChance += REAPER_CRIT * stacks;
    },
    onKill: (_proj, enemy, ctx) => {
      if (!ctx.tickReaperKill()) return;
      const cut = Math.min(REAPER_MAX_CUT, REAPER_BASE_CUT + (ctx.stacks - 1) * REAPER_STACK_CUT);
      ctx.reduceWeaponCooldownRatio(cut);
      ctx.reduceAbilityCooldownRatio(cut * REAPER_ABILITY_RATIO);
      ctx.emitCritSpark(enemy.x, enemy.y, enemy.z + 24);
    },
  },
  chain_spark: {
    name: 'Voltaic Battery',
    description: `When you land a critical hit, lightning jumps from that enemy to nearby enemies and damages them. Taking this again adds more jumps and stronger lightning. Bigger critical hits make the lightning jump to even more enemies and hit harder.`,
    rarity: 'rare',
    tags: ['item', 'lightning', 'crit'],
    accentColor: '#38bdf8',
    procKind: 'lightning',
    onHit: (_proj, enemy, ctx) => {
      if (!ctx.isCrit) return NO_HIT_OVERRIDE;
      // Crit tiers fork the storm: tier 2 = 2x jumps and +50% damage, tier 3 = 3x jumps...
      const scale = critProcScale(ctx.procCritTier);
      const bounces = (1 + ctx.stacks) * scale;
      const dmg = Math.max(8, Math.round(ctx.damageDealt * (CHAIN_BASE_DMG + (ctx.stacks - 1) * CHAIN_STACK_DMG) * (1 + 0.5 * (scale - 1))));
      ctx.triggerChainLightning(enemy.x, enemy.y, enemy.z + 22, enemy.id, dmg, bounces, 'chain_spark');
      ctx.notifyItemProc(enemy, 'chain_spark');
      return NO_HIT_OVERRIDE;
    },
    fireProc: (enemy, ctx) => {
      const base = Math.max(1, ctx.damageDealt || ctx.weaponDamage);
      const scale = critProcScale(ctx.procCritTier);
      const bounces = (1 + ctx.stacks) * scale;
      const dmg = Math.max(8, Math.round(base * (CHAIN_BASE_DMG + (ctx.stacks - 1) * CHAIN_STACK_DMG) * (1 + 0.5 * (scale - 1))));
      ctx.triggerChainLightning(enemy.x, enemy.y, enemy.z + 22, -1, dmg, bounces, 'chain_spark');
    },
  },
  crimson_needle: {
    name: 'Crimson Needle',
    description: `Your hits make enemies bleed, taking damage over time for ${BLEED_DURATION} seconds. Each hit adds a new bleed with its own timer, so hitting the same enemy many times stacks up many bleeds at once.`,
    rarity: 'rare',
    tags: ['item', 'bleed'],
    accentColor: '#38bdf8',
    procKind: 'bleed',
    onHit: (proj, enemy, ctx) => {
      const dps = Math.max(4, proj.damage * (BLEED_BASE_DPS + (ctx.stacks - 1) * BLEED_STACK_DPS) * ctx.procCoeff);
      // Higher crit tiers tear twice (tier 2 = two bleed stacks, tier 3 = three...).
      const stacks = critProcScale(ctx.procCritTier);
      for (let i = 0; i < stacks; i++) ctx.applyBleed(enemy, dps, BLEED_DURATION, BLEED_PER_STACK_BONUS);
      ctx.notifyItemProc(enemy, 'crimson_needle');
      return NO_HIT_OVERRIDE;
    },
    fireProc: (enemy, ctx) => {
      const base = Math.max(1, ctx.damageDealt || ctx.weaponDamage);
      const dps = Math.max(4, base * (BLEED_BASE_DPS + (ctx.stacks - 1) * BLEED_STACK_DPS) * ctx.procCoeff);
      const stacks = critProcScale(ctx.procCritTier);
      for (let i = 0; i < stacks; i++) ctx.applyBleed(enemy, dps, BLEED_DURATION, BLEED_PER_STACK_BONUS);
    },
  },
  static_anklet: {
    name: 'Static Anklet',
    description: `You move ${pct(STATIC_SPEED)} faster. Running around builds up static charge. When the charge is full, your next hit releases a ring of lightning that damages enemies around where you hit.`,
    rarity: 'rare',
    tags: ['item', 'lightning'],
    accentColor: '#38bdf8',
    procKind: 'lightning',
    modifyStatsMult: (stats, stacks) => {
      stats.moveSpeedMult *= 1 + stacks * STATIC_SPEED;
    },
    onMove: (dt, moveMagnitude, ctx) => {
      if (moveMagnitude > 0.1) {
        ctx.addStaticCharge(dt * (0.45 + ctx.stacks * 0.15));
      }
    },
    onHit: (proj, enemy, ctx) => {
      if (!ctx.consumeStaticCharge()) return NO_HIT_OVERRIDE;
      const scale = critProcScale(ctx.procCritTier);
      const dmg = Math.max(20, Math.round(proj.damage * (STATIC_BASE_DMG + (ctx.stacks - 1) * STATIC_STACK_DMG) * (1 + 0.25 * (scale - 1))));
      const rad = (STATIC_BASE_RADIUS + (ctx.stacks - 1) * STATIC_STACK_RADIUS) * (1 + 0.15 * (scale - 1));
      ctx.triggerStaticShock(enemy.x, enemy.y, rad, dmg);
      ctx.notifyItemProc(enemy, 'static_anklet');
      return NO_HIT_OVERRIDE;
    },
    fireProc: (enemy, ctx) => {
      const base = Math.max(1, ctx.damageDealt || ctx.weaponDamage);
      const scale = critProcScale(ctx.procCritTier);
      const dmg = Math.max(20, Math.round(base * (STATIC_BASE_DMG + (ctx.stacks - 1) * STATIC_STACK_DMG) * (1 + 0.25 * (scale - 1))));
      const rad = (STATIC_BASE_RADIUS + (ctx.stacks - 1) * STATIC_STACK_RADIUS) * (1 + 0.15 * (scale - 1));
      ctx.triggerStaticShock(enemy.x, enemy.y, rad, dmg);
    },
  },
  shatter_gauntlet: {
    name: 'Shatter Gauntlet',
    description: `When an enemy dies, it explodes and damages nearby enemies. Taking this again makes the explosion bigger and stronger.`,
    rarity: 'rare',
    tags: ['item', 'ember'],
    accentColor: '#38bdf8',
    procKind: 'shatter',
    onKill: (proj, enemy, ctx) => {
      // The proc coefficient ends recursion naturally: this burst carries
      // procCoeff x 0.6, so chains that fall below the floor simply fizzle.
      if (!canProc(ctx.procCoeff)) return;
      const scale = critProcScale(ctx.procCritTier);
      const rad = (SHATTER_BASE_RADIUS + (ctx.stacks - 1) * SHATTER_STACK_RADIUS) * (1 + 0.15 * (scale - 1));
      const baseDmg = proj ? proj.damage : ctx.weaponDamage;
      const dmg = Math.max(10, Math.round(baseDmg * (SHATTER_BASE_DMG + (ctx.stacks - 1) * SHATTER_STACK_DMG) * (1 + 0.25 * (scale - 1))));
      ctx.triggerShatterExplosion(enemy.x, enemy.y, rad, dmg, enemy.id, 'shrapnel');
      ctx.notifyItemProc(enemy, 'shatter_gauntlet');
    },
    fireProc: (enemy, ctx) => {
      const scale = critProcScale(ctx.procCritTier);
      const rad = (SHATTER_BASE_RADIUS + (ctx.stacks - 1) * SHATTER_STACK_RADIUS) * (1 + 0.15 * (scale - 1));
      const base = Math.max(1, ctx.damageDealt || ctx.weaponDamage);
      const dmg = Math.max(10, Math.round(base * (SHATTER_BASE_DMG + (ctx.stacks - 1) * SHATTER_STACK_DMG) * (1 + 0.25 * (scale - 1))));
      ctx.triggerShatterExplosion(enemy.x, enemy.y, rad, dmg, -1, 'shrapnel');
    },
  },
  vampiric_knot: {
    name: 'Blood Tether',
    description: `Your hits land as critical hits ${pct(VAMP_CRIT)} more often. Critical hits drop a blood orb that heals you for ${VAMP_BASE_HEAL} health when you walk over it (taking this again makes it heal ${VAMP_STACK_HEAL} more). If you pick one up while your health is already full, your next attack deals ${pct(BLOOD_OVERCHARGE_DMG_PER_STACK)} more damage and is ${pct(BLOOD_OVERCHARGE_SIZE_PER_STACK)} bigger. This bonus can stack up to ${BLOOD_OVERCHARGE_MAX_STACKS} times. Higher critical-hit tiers drop more blood orbs from a single hit.`,
    rarity: 'rare',
    tags: ['item', 'crit', 'defense'],
    accentColor: '#38bdf8',
    modifyStatsFlat: (stats, stacks) => {
      stats.critChance += VAMP_CRIT * stacks;
    },
    modifyBloodOverchargeCap: (baseCap, stacks) => Math.min(6, baseCap + Math.floor((stacks - 1) / 2)),
    onHit: (_proj, enemy, ctx) => {
      if (!ctx.isCrit) return NO_HIT_OVERRIDE;
      const heal = VAMP_BASE_HEAL + (ctx.stacks - 1) * VAMP_STACK_HEAL;
      // One orb per crit tier: tier 2 drops two blood orbs, tier 3 drops three.
      const orbs = critProcScale(ctx.procCritTier);
      for (let i = 0; i < orbs; i++) ctx.spawnBloodOrb(enemy.x, enemy.y, enemy.z + 18, heal);
      return NO_HIT_OVERRIDE;
    },
    onKill: (_proj, enemy, ctx) => {
      // Secondary proc kills (lightning, shatter bursts, slams) feed the tether too,
      // for as long as the cascade coefficient stays above the floor. Direct projectile
      // kills are excluded: their onHit already dropped the orbs (no double-drop).
      // procCritTier here is inherited from the originating crit via DamageRequest.
      if (ctx.damageSource === 'projectile') return;
      if (ctx.procCritTier <= 0 || !canProc(ctx.procCoeff)) return;
      const heal = VAMP_BASE_HEAL + (ctx.stacks - 1) * VAMP_STACK_HEAL;
      const orbs = Math.min(3, critProcScale(ctx.procCritTier));
      for (let i = 0; i < orbs; i++) ctx.spawnBloodOrb(enemy.x, enemy.y, enemy.z + 18, heal);
    },
  },

  // ---- LEGENDARY (5) ----
  seismic_anvil: {
    name: 'Seismic Anvil',
    description: `Your hits launch enemies high into the air. When a launched enemy lands, it sends out a shockwave that launches nearby enemies to ${pct(SEISMIC_DOMINO_HEIGHT_RATIO)} of that height. Enemies in the air take ${pct(SEISMIC_AIRBORNE_DMG_BONUS)} more damage from everything.`,
    rarity: 'legendary',
    tags: ['item', 'launch'],
    accentColor: '#fbbf24',
    modifyStatsFlat: (stats, stacks) => {
      stats.knockbackZ += SEISMIC_BASE_Z + (stacks - 1) * SEISMIC_STACK_Z;
      stats.knockbackXY += SEISMIC_FLAT_XY;
    },
    showAirborneVulnerability: true,
    getIncomingDamageMult: (enemy, stacks) =>
      isAirborne(enemy) ? 1 + SEISMIC_AIRBORNE_DMG_BONUS + (stacks - 1) * SEISMIC_AIRBORNE_STACK_BONUS : 1,
    onLandingAoe: (source, landingCoeff) => {
      if (!canProc(landingCoeff) || source.seismicChainDepth >= 2 || source.lastLaunchVz <= 95) return 0;
      return Math.max(105, source.lastLaunchVz * SEISMIC_DOMINO_HEIGHT_RATIO);
    },
    onFire: (proj) => {
      proj.impactPopMode = true;
      if (!proj.tags.includes('launch')) proj.tags.push('launch');
    },
    onHit: (proj, enemy, ctx) => {
      const aoeDmg = Math.max(15, proj.damage * (SEISMIC_BASE_AOE_DMG + (ctx.stacks - 1) * SEISMIC_STACK_AOE_DMG));
      enemy.launchAoeDamage = Math.max(enemy.launchAoeDamage, aoeDmg);
      enemy.launchAoeRadius = Math.max(enemy.launchAoeRadius, SEISMIC_BASE_RADIUS + (ctx.stacks - 1) * SEISMIC_STACK_RADIUS);
      enemy.lastLaunchVz = Math.max(enemy.lastLaunchVz, proj.knockbackZ);
      enemy.seismicChainDepth = 0;
      return { overrideKnockbackZ: proj.knockbackZ };
    },
    onEnemyLaunch: (enemy, baseDamage, ctx) => {
      const aoeDmg = Math.max(15, baseDamage * (0.7 + (ctx.stacks - 1) * 0.2));
      enemy.launchAoeDamage = Math.max(enemy.launchAoeDamage, aoeDmg);
      enemy.launchAoeRadius = Math.max(enemy.launchAoeRadius, 100 + (ctx.stacks - 1) * 20);
      enemy.seismicChainDepth = 0;
      return ctx.stacks * SEISMIC_ABILITY_LAUNCH_BONUS;
    },
  },
  chrono_hourglass: {
    name: 'Brass Hourglass',
    description: `Your abilities (SPACE and E) are ready again ${pct(1 - CHRONO_CD_MULT)} sooner. When you use an ability, a time ghost appears and repeats that ability ${CHRONO_GHOST_DELAY} seconds later at ${pct(CHRONO_GHOST_POWER)} strength. The ghost also slows nearby enemies and their shots by ${pct(CHRONO_SLOW_STRENGTH)} for ${CHRONO_SLOW_DURATION} seconds.`,
    rarity: 'legendary',
    tags: ['item', 'ability', 'echo'],
    accentColor: '#fbbf24',
    modifyStatsMult: (stats, stacks) => {
      stats.abilityCooldownMult *= Math.pow(CHRONO_CD_MULT, stacks);
    },
    onAbilityCast: (slot, ctx) => {
      const power = CHRONO_GHOST_POWER + (ctx.stacks - 1) * CHRONO_GHOST_STACK_POWER;
      const slowRad = CHRONO_SLOW_RADIUS + (ctx.stacks - 1) * CHRONO_SLOW_STACK_RADIUS;
      const baseDelay = Math.max(0.8, CHRONO_GHOST_DELAY - (ctx.stacks - 1) * 0.05);
      const ghostCount = ctx.stacks >= 6 ? 3 : ctx.stacks >= 3 ? 2 : 1;
      for (let i = 0; i < ghostCount; i++) {
        ctx.spawnTimeGhost(slot, baseDelay + i * 0.4, power * (1 - i * 0.15), slowRad, CHRONO_SLOW_DURATION, CHRONO_SLOW_STRENGTH);
      }
    },
  },
  twin_mirror: {
    name: 'Folding Mirror',
    description: `Every ${MIRROR_INTERVAL} seconds, and whenever you cast your SPACE ability, a mirror copy of you appears for ${MIRROR_DURATION} seconds. It copies all of your attacks from the opposite side, dealing ${pct(MIRROR_BASE_MULT)} damage, and it sends enemy shots back at them for ${MIRROR_REFLECT_MULT} times the damage.`,
    rarity: 'legendary',
    tags: ['item', 'echo', 'defense'],
    accentColor: '#fbbf24',
    onMove: (dt, _moveMag, ctx) => {
      const interval = Math.max(5, MIRROR_INTERVAL - (ctx.stacks - 1) * 0.5);
      if (ctx.tickMirrorTimer(dt, interval)) {
        const dmgMult = MIRROR_BASE_MULT + (ctx.stacks - 1) * MIRROR_STACK_MULT;
        const refMult = MIRROR_REFLECT_MULT + (ctx.stacks - 1) * MIRROR_REFLECT_STACK;
        ctx.unfoldMirror(Math.min(8, MIRROR_DURATION + (ctx.stacks - 1) * 0.5), dmgMult, refMult);
      }
    },
    onAbilityCast: (slot, ctx) => {
      if (slot !== 0) return;
      const dmgMult = MIRROR_BASE_MULT + (ctx.stacks - 1) * MIRROR_STACK_MULT;
      const refMult = MIRROR_REFLECT_MULT + (ctx.stacks - 1) * MIRROR_REFLECT_STACK;
      ctx.unfoldMirror(Math.min(8, MIRROR_DURATION + (ctx.stacks - 1) * 0.5), dmgMult, refMult);
    },
  },
  phoenix_ember: {
    name: 'Phoenix Ember',
    description: `You gain ${PHOENIX_HP_BONUS} more health. If a hit would kill you, you come back to life at ${pct(PHOENIX_REVIVE_RATIO)} health with a blast that damages enemies around you. This comes back after ${PHOENIX_BASE_KILLS} kills. While it is ready, enemies you hit start burning, taking damage over time equal to ${pct(PHOENIX_BURN_CONVERT)} of your hit damage every second, and you attack ${pct(PHOENIX_AURA_ASPD)} faster.`,
    rarity: 'legendary',
    tags: ['item', 'defense', 'ember'],
    accentColor: '#fbbf24',
    hasRevive: true,
    procKind: 'burn',
    modifyStatsFlat: (stats, stacks) => {
      stats.maxHpBonus += stacks * PHOENIX_HP_BONUS;
    },
    modifyDynamicStats: (stats, stacks, player) => {
      if (player.phoenixKillsLeft <= 0) {
        stats.cooldown = Math.max(0.04, stats.cooldown / (1 + PHOENIX_AURA_ASPD * stacks));
      }
    },
    onHit: (_proj, enemy, ctx) => {
      if (!ctx.isPhoenixReady()) return NO_HIT_OVERRIDE;
      const burnDps = Math.max(4, ctx.damageDealt * PHOENIX_BURN_CONVERT * (1 + (ctx.stacks - 1) * 0.25));
      const burnStacks = critProcScale(ctx.procCritTier);
      for (let i = 0; i < burnStacks; i++) ctx.applyBurn(enemy, burnDps, Math.min(6, 3 + (ctx.stacks - 1) * 0.5));
      ctx.notifyItemProc(enemy, 'phoenix_ember');
      return NO_HIT_OVERRIDE;
    },
    fireProc: (enemy, ctx) => {
      if (!ctx.isPhoenixReady()) return;
      const base = Math.max(1, ctx.damageDealt || ctx.weaponDamage);
      const burnDps = Math.max(4, base * PHOENIX_BURN_CONVERT * (1 + (ctx.stacks - 1) * 0.25));
      const burnStacks = critProcScale(ctx.procCritTier);
      for (let i = 0; i < burnStacks; i++) ctx.applyBurn(enemy, burnDps, Math.min(6, 3 + (ctx.stacks - 1) * 0.5));
    },
    onFatalDamage: (ctx) => {
      const killsNeeded = Math.max(PHOENIX_MIN_KILLS, PHOENIX_BASE_KILLS - (ctx.stacks - 1) * PHOENIX_STACK_KILLS_CUT);
      const blastRadius = PHOENIX_BLAST_RADIUS + (ctx.stacks - 1) * 20;
      const blastDamage = Math.round(Math.max(PHOENIX_BLAST_DAMAGE, ctx.weaponDamage * 2.5) * (1 + (ctx.stacks - 1) * 0.25));
      return ctx.tryPhoenixRevive(killsNeeded, PHOENIX_REVIVE_RATIO, blastRadius, blastDamage);
    },
  },
  catalyst_core: {
    name: 'Catalyst Core',
    description: `When an enemy has at least ${CATALYST_MIN_CONDITIONS} of these effects at once, it explodes. The effects are bleeding, burning, slowed down, pinned, fractured, refracted, weakened, marked, and being launched into the air. The explosion damages nearby enemies and passes those effects on to them. The same enemy cannot explode again for ${CATALYST_COOLDOWN} seconds.`,
    rarity: 'legendary',
    tags: ['item', 'ember', 'bleed', 'launch'],
    accentColor: '#fbbf24',
    procKind: 'shatter',
    fireProc: (enemy, ctx) => {
      const rad = CATALYST_BASE_RADIUS + (ctx.stacks - 1) * CATALYST_STACK_RADIUS;
      const dmg = Math.max(28, Math.round(ctx.weaponDamage * (CATALYST_BASE_DMG_MULT + (ctx.stacks - 1) * CATALYST_STACK_DMG_MULT)));
      ctx.triggerShatterExplosion(enemy.x, enemy.y, rad, dmg, -1, 'shrapnel');
    },
    onEnemyStatusTick: (_world, enemy, ctx) => {
      if (enemy.state !== 'alive' || enemy.catalystCooldown > 0) return;
      const conditions = countStatusConditions(enemy);
      if (conditions < CATALYST_MIN_CONDITIONS) return;
      const stacks = ctx.stacks;
      enemy.catalystCooldown = Math.max(0.5, CATALYST_COOLDOWN - (stacks - 1) * 0.1);
      const mega = stacks >= 3 && conditions >= 3;
      const rad = (CATALYST_BASE_RADIUS + (stacks - 1) * CATALYST_STACK_RADIUS) * (mega ? 2 : 1);
      const dmg = Math.max(
        28,
        Math.round(
          ctx.weaponDamage *
            (CATALYST_BASE_DMG_MULT + (stacks - 1) * CATALYST_STACK_DMG_MULT) *
            (mega ? 1.6 : 1),
        ),
      );
      ctx.triggerCatalystFracture(enemy, rad, dmg);
      ctx.notifyItemProc(enemy, 'catalyst_core');
    },
  },

  // ---- NEW SUBTLE COMBO ITEMS (5) ----
  jade_ward: {
    name: 'Jade Ward',
    description: `You gain a shield that blocks up to ${WARD_HP} damage for each copy you take. The shield comes back ${WARD_RECHARGE_DELAY} seconds after you last took damage.`,
    rarity: 'common',
    tags: ['item', 'defense'],
    accentColor: '#94a3b8',
    shieldPerStack: WARD_HP,
    playerVisualFlag: 1,
    modifyShieldRechargeDelay: (stacks, baseDelay) => Math.max(2, baseDelay - (stacks - 1) * 0.3),
    onShieldBroken: (world, stacks, dealRadialBurst) => {
      const p = world.player;
      const burstDmg = Math.max(10, Math.round(world.computedWeaponStats.damage * (0.3 + stacks * 0.1)));
      world.spawnParticleBurst(p.x, p.y, 24, 14, 0x34d399, 95, 270, 2.5, 5.5, 0.18, 0.4, 240, 'shard', true);
      world.events.pushOnce('jade_ward_shatter', p.x, p.y, 24);
      dealRadialBurst(p.x, p.y, 90, burstDmg, 0x5eead4, -1, 200, 80, true);
    },
  },
  hunters_compass: {
    name: "Hunter's Compass",
    description: `Enemies that are bleeding, burning, or slowed down take ${pct(COMPASS_BONUS)} more damage from you for each copy you take.`,
    rarity: 'common',
    tags: ['item', 'crit'],
    accentColor: '#94a3b8',
    onBonusDamage: (world, enemy) => {
      world.events.pushOnce('hunters_compass', enemy.x, enemy.y, enemy.z);
      world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 24, 0.78, 22, 0x34d399, 0.14);
      world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 24, -0.78, 22, 0x34d399, 0.14);
    },
    getTargetDamageMult: (enemy, stacks) => {
      if (enemyHasTag(enemy, 'ailment')) {
        return 1 + COMPASS_BONUS * stacks;
      }
      return 1;
    },
    onHit: (_proj, enemy, ctx) => {
      // Compass feeding: hitting an ailed enemy extends its ailments, scaling with stacks.
      const extend = Math.min(2, (ctx.stacks - 1) * 0.15);
      if (extend <= 0) return NO_HIT_OVERRIDE;
      extendAilments(enemy, extend);
      return NO_HIT_OVERRIDE;
    },
  },
  ashen_talisman: {
    name: 'Wildfire Talisman',
    description: `Your hits set enemies on fire for ${BURN_DURATION} seconds, dealing damage over time. Burning enemies set fire to enemies they touch. Dashing through a burning enemy, or launching one into the air, refreshes how long nearby burning enemies stay on fire.`,
    rarity: 'rare',
    tags: ['item', 'ember'],
    accentColor: '#38bdf8',
    procKind: 'burn',
    showEnemyWildfireAura: true,
    onDashContact: (enemy, ctx) => {
      if (enemy.burnTimer <= 0 || enemy.burnRefreshCooldown > 0) return;
      enemy.burnRefreshCooldown = 0.35;
      const rad = WILDFIRE_REFRESH_BASE_RADIUS + (ctx.stacks - 1) * WILDFIRE_REFRESH_STACK_RADIUS;
      ctx.refreshNearbyBurns(enemy.x, enemy.y, rad, BURN_DURATION, enemy.id);
    },
    onEnemyStatusTick: (world, enemy, ctx) => {
      if (enemy.state !== 'alive' || enemy.burnTimer <= 0 || enemy.burnSpreadCooldown > 0) return;
      enemy.burnSpreadCooldown = 0.25;
      const touchPad = WILDFIRE_SPREAD_BONUS_RANGE + (ctx.stacks - 1) * WILDFIRE_SPREAD_STACK_RANGE;
      const queryR = enemy.radius + 36 + touchPad;
      const cnt = world.spatialHash.queryRadius(enemy.x, enemy.y, queryR, world.queryScratch);
      for (let j = 0; j < cnt; j++) {
        const other = world.queryScratch[j]!;
        if (other.id === enemy.id || other.state !== 'alive' || other.spawnDelay > 0 || other.burnTimer > 0) continue;
        const dx = other.x - enemy.x;
        const dy = other.y - enemy.y;
        const touchR = enemy.radius + other.radius + touchPad;
        if (dx * dx + dy * dy > touchR * touchR) continue;
        ctx.applyBurnRaw(other, Math.max(4, enemy.burnDps * 0.85), BURN_DURATION);
        world.spawnLightningBolt(enemy.x, enemy.y, enemy.z + 20, other.x, other.y, other.z + 20, 0xf97316, 0.14);
        world.spawnParticleBurst(
          other.x,
          other.y,
          other.z + 22,
          4,
          0xfb923c,
          35,
          110,
          1.8,
          3.8,
          0.14,
          0.3,
          -45,
          'ember',
          true,
        );
        world.events.pushOnce('wildfire_spread', other.x, other.y, other.z + 20);
      }
    },
    onHit: (proj, enemy, ctx) => {
      const dps = Math.max(6, proj.damage * (WILDFIRE_BASE_DPS + (ctx.stacks - 1) * WILDFIRE_STACK_DPS) * ctx.procCoeff);
      const burnStacks = critProcScale(ctx.procCritTier);
      for (let i = 0; i < burnStacks; i++) ctx.applyBurn(enemy, dps, Math.min(6, BURN_DURATION + (ctx.stacks - 1) * 0.25));
      ctx.notifyItemProc(enemy, 'ashen_talisman');
      return NO_HIT_OVERRIDE;
    },
    fireProc: (enemy, ctx) => {
      const base = Math.max(1, ctx.damageDealt || ctx.weaponDamage);
      const dps = Math.max(6, base * (WILDFIRE_BASE_DPS + (ctx.stacks - 1) * WILDFIRE_STACK_DPS) * ctx.procCoeff);
      const burnStacks = critProcScale(ctx.procCritTier);
      for (let i = 0; i < burnStacks; i++) ctx.applyBurn(enemy, dps, Math.min(6, BURN_DURATION + (ctx.stacks - 1) * 0.25));
    },
    onEnemyLaunch: (enemy, _baseDamage, ctx) => {
      if (enemy.burnTimer > 0) {
        const rad = WILDFIRE_REFRESH_BASE_RADIUS + (ctx.stacks - 1) * WILDFIRE_REFRESH_STACK_RADIUS;
        ctx.refreshNearbyBurns(enemy.x, enemy.y, rad, Math.min(6, BURN_DURATION + (ctx.stacks - 1) * 0.25), enemy.id);
      }
      return 0;
    },
    onEnemyAirborne: (enemy, ctx) => {
      if (enemy.burnTimer <= 0 || enemy.burnRefreshCooldown > 0) return;
      enemy.burnRefreshCooldown = 0.35;
      const rad = WILDFIRE_REFRESH_BASE_RADIUS + (ctx.stacks - 1) * WILDFIRE_REFRESH_STACK_RADIUS;
      ctx.refreshNearbyBurns(enemy.x, enemy.y, rad, Math.min(6, BURN_DURATION + (ctx.stacks - 1) * 0.25), enemy.id);
    },
  },
  storm_coil: {
    name: 'Lightning Rod',
    description: `When you cast SPACE or E, you plant a lightning rod that stays for ${STORM_COIL_DURATION} seconds (you can have up to ${STORM_COIL_MAX_ACTIVE} planted at once). Your attacks and your chain lightning jump to the rod, setting off a thunderclap that damages enemies around it.`,
    rarity: 'rare',
    tags: ['item', 'lightning', 'ability'],
    accentColor: '#38bdf8',
    procKind: 'thunderclap',
    onAbilityCast: (_slot, ctx) => {
      const dmg = Math.max(26, Math.round(ctx.weaponDamage * (STORM_COIL_BASE_DMG + (ctx.stacks - 1) * STORM_COIL_STACK_DMG)));
      const rad = STORM_COIL_BASE_RADIUS + (ctx.stacks - 1) * STORM_COIL_STACK_RADIUS;
      ctx.plantStormCoil(
        ctx.playerX,
        ctx.playerY,
        STORM_COIL_DURATION,
        STORM_COIL_MAX_ACTIVE,
        rad,
        dmg,
        'storm_coil',
      );
    },
    fireProc: (enemy, ctx) => {
      const dmg = Math.max(26, Math.round(ctx.weaponDamage * (STORM_COIL_BASE_DMG + (ctx.stacks - 1) * STORM_COIL_STACK_DMG)));
      const rad = STORM_COIL_BASE_RADIUS + (ctx.stacks - 1) * STORM_COIL_STACK_RADIUS;
      ctx.triggerThunderclap(enemy.x, enemy.y, rad, dmg);
    },
  },
  rift_pendulum: {
    name: 'Rift Pendulum',
    description: `Every ${RIFT_BASE_INTERVAL} seconds, nearby enemies are pulled toward you. Each extra copy makes this happen more often (down to every ${RIFT_MIN_INTERVAL} seconds) and pulls harder. Enemy shots caught in the pull are slowed down for ${RIFT_BASE_STALL} seconds.`,
    rarity: 'rare',
    tags: ['item', 'vacuum', 'defense'],
    accentColor: '#38bdf8',
    onMove: (dt, _moveMag, ctx) => {
      const interval = Math.max(RIFT_MIN_INTERVAL, RIFT_BASE_INTERVAL - (ctx.stacks - 1) * RIFT_INTERVAL_CUT);
      if (ctx.tickRiftTimer(dt, interval)) {
        const stall = Math.min(RIFT_MAX_STALL, RIFT_BASE_STALL + (ctx.stacks - 1) * RIFT_STACK_STALL);
        ctx.triggerGravityPull(
          ctx.playerX,
          ctx.playerY,
          RIFT_BASE_RADIUS + (ctx.stacks - 1) * RIFT_STACK_RADIUS,
          RIFT_BASE_STRENGTH + (ctx.stacks - 1) * RIFT_STACK_STRENGTH,
          stall,
        );
      }
    },
  },

  // ---- ADDITIONAL COMMON (4) & RARE (2) ----
  lead_weight: {
    name: 'Lead Weight',
    description: `You launch enemies ${pct(LEAD_WEIGHT_Z_MULT)} higher, and enemies in the air take ${pct(LEAD_WEIGHT_AIR_DMG)} more damage from you.`,
    rarity: 'common',
    tags: ['item', 'launch'],
    accentColor: '#94a3b8',
    modifyStatsMult: (stats, stacks) => {
      stats.knockbackZ *= 1 + stacks * LEAD_WEIGHT_Z_MULT;
    },
    getTargetDamageMult: (enemy, stacks) => (isAirborne(enemy) ? 1 + stacks * LEAD_WEIGHT_AIR_DMG : 1),
    onEnemyLaunch: (_enemy, _baseDamage, ctx) => Math.min(200, ctx.stacks * 20),
  },
  tempo_metronome: {
    name: 'Tempo Metronome',
    description: `SPACE and E are ready again ${pct(1 - METRONOME_CD_MULT)} sooner. When you use an ability, you attack ${pct(METRONOME_ASPD_BONUS)} faster for ${METRONOME_DURATION} seconds.`,
    rarity: 'common',
    tags: ['item', 'ability'],
    accentColor: '#94a3b8',
    modifyStatsMult: (stats, stacks) => {
      stats.abilityCooldownMult *= Math.pow(METRONOME_CD_MULT, stacks);
    },
    modifyDynamicStats: (stats, stacks, player) => {
      if (player.metronomeTimer > 0) {
        stats.cooldown = Math.max(0.04, stats.cooldown / (1 + METRONOME_ASPD_BONUS * stacks));
      }
    },
    onAbilityCast: (_slot, ctx) => {
      ctx.triggerMetronome(Math.min(4, METRONOME_DURATION + (ctx.stacks - 1) * 0.25));
    },
  },
  spiked_pauldron: {
    name: 'Spiked Pauldron',
    description: `You take ${pct(SPIKED_DR)} less damage from every hit. Enemies that hit you, or that hit your shield, are knocked back and slowed down for ${SPIKED_SLOW_DURATION} seconds.`,
    rarity: 'common',
    tags: ['item', 'defense'],
    accentColor: '#94a3b8',
    modifyStatsFlat: (stats, stacks) => {
      // Overflow past the DR sweet spot converts to bonus health.
      stats.damageReduction += Math.min(stacks * SPIKED_DR, 0.3);
      stats.maxHpBonus += Math.max(0, stacks - 6) * 10;
    },
    onPlayerDamaged: (ctx) => {
      const rad = ctx.playerRadius + 95;
      const kb = SPIKED_KNOCKBACK + (ctx.stacks - 1) * SPIKED_STACK_KNOCKBACK;
      ctx.knockbackEnemiesInRadius(ctx.playerX, ctx.playerY, rad, kb, 95, SPIKED_SLOW_DURATION);
    },
  },
  gilded_magnet: {
    name: 'Gilded Magnet',
    description: `You gain ${pct(GILDED_XP_BONUS)} more experience from gems, and experience gems fly to you from farther away.`,
    rarity: 'common',
    tags: ['item', 'vacuum'],
    accentColor: '#94a3b8',
    modifyStatsFlat: (stats, stacks) => {
      stats.magnetRadius += Math.min(stacks * GILDED_MAGNET_BONUS, 430);
    },
    modifyStatsMult: (stats, stacks) => {
      // Overflow past the magnet cap converts to move speed (XP bonus itself is uncapped).
      stats.moveSpeedMult *= 1 + Math.min(0.45, Math.max(0, stacks - 12) * 0.03);
    },
    modifyXpGain: (xp, stacks) => Math.round(xp * (1 + stacks * GILDED_XP_BONUS)),
  },
  ricochet_spurs: {
    name: 'Ricochet Spurs',
    description: `When you knock an enemy into a wall, a pillar, or another enemy, it takes bonus damage equal to 60% of your weapon damage (minimum ${RICOCHET_SLAM_BONUS}) from the impact, and a shockwave stuns nearby enemies for ${RICOCHET_STUN_DURATION} seconds.`,
    rarity: 'rare',
    tags: ['item', 'launch'],
    accentColor: '#38bdf8',
    wallSlamBonus: (weaponDamage, stacks) => stacks * Math.max(RICOCHET_SLAM_BONUS, weaponDamage * 0.6),
    onWallSlamImpact: (world, x, y, excludeId, parentProcCoeff, parentCritTier, ctx) => {
      const stacks = ctx.stacks;
      const rad = RICOCHET_SHOCK_RADIUS + (stacks - 1) * RICOCHET_SHOCK_STACK_RADIUS;
      // A crit slam-launch supercharges the shockwave, tier by tier (raw tier in,
      // single full-passive boost applied here; children inherit the raw tier).
      const tierScale = critProcScale(procCritTier(parentCritTier, ctx.isFullPassive));
      const dmg = Math.max(
        18,
        Math.round(
          ctx.weaponDamage *
            (RICOCHET_SHOCK_DMG_MULT + (stacks - 1) * RICOCHET_SHOCK_STACK_DMG) *
            (1 + 0.3 * (tierScale - 1)),
        ),
      );
      const shockCoeff = childProcCoeff(parentProcCoeff, SOURCE_PROC_COEFF.wall_slam);
      world.spawnRingParticle(x, y, 12, 12, rad, 0x38bdf8, 0.3, true);
      world.spawnRingParticle(x, y, 16, 8, rad * 0.56, 0xfef08a, 0.2, true);
      world.spawnParticleBurst(x, y, 20, 12, 0xfef08a, 90, 240, 2, 4.5, 0.14, 0.3, 140, 'spark', true);
      world.events.pushOnce('ricochet_shockwave', x, y, 16);
      ctx.triggerWallSlamShockwave(
        x,
        y,
        excludeId,
        rad,
        dmg,
        RICOCHET_STUN_DURATION,
        shockCoeff,
        parentCritTier,
      );
    },
  },
  bounty_seal: {
    name: 'Bounty Seal',
    description: `Every ${BOUNTY_BASE_INTERVAL} seconds, the unmarked enemy with the most health on screen is marked. Kill it to instantly make SPACE ready again, make E ready again 25% sooner, and drop a big experience gem.`,
    rarity: 'rare',
    tags: ['item', 'ability', 'crit'],
    accentColor: '#38bdf8',
    onBountyClaim: (world, enemy, ctx) => {
      enemy.bountyTimer = 0;
      const ab0 = world.player.abilities[0];
      ab0.charges = ab0.maxCharges;
      ab0.cooldownLeft = 0;
      ab0.flashTimer = 0.35;
      const ab1 = world.player.abilities[1];
      if (ab1.charges < ab1.maxCharges) {
        ab1.cooldownLeft = Math.max(0.05, ab1.cooldownLeft * 0.75);
        ab1.flashTimer = 0.25;
      }
      const mergedXp = Math.max(24, Math.round(enemy.xpValue * (3 + ctx.stacks)));
      world.spawnLightningBolt(enemy.x, enemy.y, enemy.z + 24, world.player.x, world.player.y, 26, 0xfbbf24, 0.26);
      world.spawnRingParticle(world.player.x, world.player.y, 18, 10, 56, 0xfef08a, 0.28, true);
      world.spawnRingParticle(enemy.x, enemy.y, 16, 12, 92, 0xfbbf24, 0.36, true);
      world.spawnParticleBurst(enemy.x, enemy.y, 24, 14, 0xfef08a, 80, 250, 2.5, 5, 0.18, 0.38, 120, 'spark', true);
      world.events.push('bounty_claim', enemy.x, enemy.y, 24, 0, 0, 1, 0xfbbf24);
      return mergedXp;
    },
    onMove: (dt, _moveMag, ctx) => {
      const interval = Math.max(BOUNTY_MIN_INTERVAL, BOUNTY_BASE_INTERVAL - (ctx.stacks - 1) * BOUNTY_STACK_INTERVAL_CUT);
      if (ctx.tickBountyTimer(dt, interval)) {
        ctx.markBountyTarget(interval);
      }
    },
  },

  // ---- PROC SYNERGY ITEMS ----
  split_reed_whistle: {
    name: 'Split-Reed Whistle',
    description: `Any hit that deals more than ${pct(SPLIT_REED_THRESHOLD)} of your weapon damage, or any critical hit, fractures into ${SPLIT_REED_ECHO_COUNT} rapid echoes over ${SPLIT_REED_ECHO_DURATION} seconds. Each echo deals ${pct(SPLIT_REED_BASE_RATIO)} of the hit's damage, plus ${pct(SPLIT_REED_STACK_RATIO)} more per extra stack, and can trigger your other item effects again.`,
    rarity: 'rare',
    tags: ['item', 'echo'],
    accentColor: '#2dd4bf',
    onHit: (proj, enemy, ctx) => {
      if (ctx.isMicroEcho) return NO_HIT_OVERRIDE;
      if (!ctx.isCrit && ctx.damageDealt <= ctx.weaponDamage * SPLIT_REED_THRESHOLD) return NO_HIT_OVERRIDE;
      const ratio = SPLIT_REED_BASE_RATIO + (ctx.stacks - 1) * SPLIT_REED_STACK_RATIO;
      const echoDamage = Math.max(1, ctx.damageDealt * ratio);
      const echoCoeff = childProcCoeff(ctx.procCoeff, SPLIT_REED_ECHO_PROC_FACTOR);
      ctx.spawnMicroEchoes(
        enemy,
        echoDamage,
        SPLIT_REED_ECHO_COUNT,
        SPLIT_REED_ECHO_DURATION,
        echoCoeff,
        ctx.critTier,
        proj.kind,
        0x5eead4,
      );
      return NO_HIT_OVERRIDE;
    },
  },
  chimera_spool: {
    name: 'Chimera Spool',
    description: `Whenever one of your items triggers an effect on an enemy, there is a ${pct(CHIMERA_PROC_BASE_CHANCE)} chance, plus ${pct(CHIMERA_PROC_STACK_CHANCE)} more per extra stack, to trigger a different effect item you own on that same enemy. An enemy can only be hit by this bridge once every ${CHIMERA_PROC_ICD} seconds.`,
    rarity: 'legendary',
    tags: ['item', 'lightning', 'bleed', 'ember'],
    accentColor: '#fbbf24',
    procBridge: {
      baseChance: CHIMERA_PROC_BASE_CHANCE,
      stackChance: CHIMERA_PROC_STACK_CHANCE,
      childFactor: CHIMERA_PROC_CHILD_FACTOR,
      icd: CHIMERA_PROC_ICD,
    },
  },

  // ---- ORDNANCE & DEPLOYABLES (8) ----
  wax_seal_bomb: {
    name: 'Wax-Seal Bomb',
    description: 'Your hits have a 5% chance (+5% per extra stack) to stick a sputtering ember bomb to the enemy. After 1.5 seconds it bursts in a tight area for 120% weapon damage with light knockback.',
    rarity: 'common',
    tags: ['item', 'ember'],
    accentColor: '#f97316',
    procKind: 'shatter',
    fireProc: (enemy, ctx) => {
      const dmg = Math.max(8, Math.round(ctx.weaponDamage * 1.2));
      ctx.triggerShatterExplosion(enemy.x, enemy.y, 88, dmg, -1, 'ember_burst');
    },
  },
  paper_dart: {
    name: 'Paper Dart',
    description: 'Your hits have a 10% chance (+5% per extra stack) to launch a homing folded dart at a nearby enemy for 150% weapon damage (+50% per extra stack).',
    rarity: 'common',
    tags: ['item'],
    accentColor: '#e2e8f0',
    procKind: 'shatter',
    fireProc: (enemy, ctx) => {
      const dmg = Math.max(8, Math.round(ctx.weaponDamage * (PAPER_DART_DMG_MULT + (ctx.stacks - 1) * PAPER_DART_STACK_DMG)));
      ctx.triggerOrdnanceProc('paper_dart', enemy, dmg, childProcCoeff(ctx.procCoeff, 0.5), ctx.critTier);
    },
  },
  tattered_banner: {
    name: 'Tattered Banner',
    description: 'Every 25 kills (-3 per extra stack, minimum 12), plant a battle banner on the spot for 8 seconds. Fighting inside its ring grants +20% attack speed, move speed, and damage (+10% per extra stack).',
    rarity: 'common',
    tags: ['item'],
    accentColor: '#dc2626',
  },
  iron_sawblade: {
    name: 'Iron Sawblade',
    description: 'Every 8th attack (-1 per extra stack, minimum 4) flings a spinning sawblade that pierces through the wave, hovers and grinds at max range for 1.5 seconds, then zips back to you. Grinding hits can trigger your other item effects.',
    rarity: 'rare',
    tags: ['item', 'bleed'],
    accentColor: '#94a3b8',
  },
  brass_chime_turret: {
    name: 'Brass Chime-Turret',
    description: 'Every 20 seconds (-2 seconds per extra stack, minimum 10 seconds), drop a stationary bell turret (up to 2 active) for 10 seconds. It rapidly fires low-damage, high-knockback chimes that shove nearby enemies into walls and pillars.',
    rarity: 'rare',
    tags: ['item', 'launch'],
    accentColor: '#f59e0b',
  },
  spring_trap_nail: {
    name: 'Spring-Trap Nail',
    description: 'Your hits have a 10% chance (+5% per extra stack) to snap a hidden spring under the enemy, immediately bouncing them upward and backward into their neighbors.',
    rarity: 'rare',
    tags: ['item', 'launch'],
    accentColor: '#2dd4bf',
    procKind: 'shatter',
    fireProc: (enemy, ctx) => {
      const dmg = Math.max(8, Math.round(ctx.weaponDamage * SPRING_DMG_MULT));
      ctx.triggerOrdnanceProc('spring_trap_nail', enemy, dmg, childProcCoeff(ctx.procCoeff, 0.45), ctx.critTier);
    },
  },
  sky_mortar_seal: {
    name: 'Sky-Mortar Seal',
    description: 'Your hits have a 10% chance (+5% per extra stack) to call down a falling mortar shell 0.6 seconds later. It deals heavy area damage (400% weapon damage, +150% per extra stack), leaves dark ground, and launches every enemy in the crater.',
    rarity: 'legendary',
    tags: ['item', 'ember', 'launch'],
    accentColor: '#fbbf24',
    procKind: 'shatter',
    fireProc: (enemy, ctx) => {
      const dmg = Math.max(25, Math.round(ctx.weaponDamage * (MORTAR_BASE_DMG + (ctx.stacks - 1) * MORTAR_STACK_DMG)));
      ctx.triggerOrdnanceProc('sky_mortar_seal', enemy, dmg, childProcCoeff(ctx.procCoeff, 0.6), ctx.critTier);
    },
  },
  powder_keg_core: {
    name: 'Powder-Keg Core',
    description: 'All of your attacks deal +35% splash damage (+20% per extra stack) in a small radius. Any explosion leaves a 1.5 second fuse that blows up a second time, including Wax-Seal Bomb, Shatter Gauntlet, braziers, and Detonator Shards.',
    rarity: 'legendary',
    tags: ['item', 'ember'],
    accentColor: '#ef4444',
  },
});

export const ITEMS: ItemDefinition[] = Object.values(ITEM_REGISTRY);

export const ITEM_MAP: Record<string, ItemDefinition> = ITEM_REGISTRY;

export function getItemDefinition(id: string): ItemDefinition | undefined {
  return ITEM_MAP[id];
}

export function isItemEligible(def: ItemDefinition, activeItems: ActiveUpgrade[]): boolean {
  // Retire items whose last meaningful rank reached a hard cap.
  if (def.infinite) return true;
  const existing = activeItems.find((i) => i.id === def.id);
  if (existing && existing.stacks >= def.maxStacks) return false;
  return true;
}

/** Seconds the in-world chest-opening cinematic plays before the loot reveal. Rarer chests savor it longer. */
export function getChestOpenDuration(rarity: ItemRarity): number {
  return rarity === 'legendary' ? 1.2 : rarity === 'rare' ? 1.0 : 0.8;
}

export function chestKillInterval(index: number): number {
  return 20 + index * 10;
}

export function getKillThresholdForChestIndex(index: number): number {
  let total = 0;
  for (let i = 0; i <= index; i++) {
    total += chestKillInterval(i);
  }
  return total;
}

export function rollChestRarity(
  source: ChestSource,
  elapsedMinutes: number,
  rng: () => number = Math.random,
): ItemRarity {
  const r = rng();
  // Clean odds table: legendary chance grows +1%/min (capped at minute 10) on a
  // fixed rare share per source. Minute 0 -> cap: regular 5/20/75 -> 15/20/65,
  // shrine 5/35/60 -> 15/35/50, elite 10/50/40 -> 20/50/30 (legendary/rare/common %).
  const boost = Math.min(10, Math.max(0, elapsedMinutes)) * 0.01;
  const legendary = (source === 'elite' ? 0.1 : 0.05) + boost;
  const rareShare = source === 'elite' ? 0.5 : source === 'shrine' ? 0.35 : 0.2;
  if (r < legendary) return 'legendary';
  if (r < legendary + rareShare) return 'rare';
  return 'common';
}

export function rollItemChoices(
  activeItems: ActiveUpgrade[],
  chestRarity: ItemRarity,
  count: number,
  rng: () => number = Math.random,
): HudChoice[] {
  const eligible = ITEMS.filter((def) => isItemEligible(def, activeItems));
  const pool = [...eligible];
  const picked: ItemDefinition[] = [];

  // Weights for the non-guaranteed slots, flattened a little toward common so
  // common items show up more everywhere and rare/legendary chests are less stacked.
  const weightForRarity = (rarity: ItemRarity): number => {
    if (chestRarity === 'legendary') {
      return rarity === 'legendary' ? 4.6 : rarity === 'rare' ? 2.0 : 0.9;
    }
    if (chestRarity === 'rare') {
      return rarity === 'legendary' ? 0.9 : rarity === 'rare' ? 4.2 : 2.3;
    }
    return rarity === 'legendary' ? 0.4 : rarity === 'rare' ? 1.6 : 5.5;
  };

  while (picked.length < count && pool.length > 0) {
    if (picked.length === 0) {
      const exactMatches = pool.filter((d) => d.rarity === chestRarity);
      if (exactMatches.length > 0) {
        const chosenExact = exactMatches[Math.floor(rng() * exactMatches.length)]!;
        picked.push(chosenExact);
        pool.splice(pool.indexOf(chosenExact), 1);
        continue;
      }
    }

    const chosen = pickWeighted(
      pool,
      (def) => {
        const owned = activeItems.some((u) => u.id === def.id);
        return weightForRarity(def.rarity) * (owned ? 0.85 : 1.2);
      },
      rng,
    );
    if (chosen) picked.push(chosen);
  }

  return picked.map((def) => {
    const current = activeItems.find((i) => i.id === def.id)?.stacks ?? 0;
    return {
      id: def.id,
      name: def.name,
      description: def.description,
      kind: 'item',
      isMutation: false,
      rarity: def.rarity,
      synergyHint: def.synergyHint,
      tags: [...def.tags],
      accentColor: RARITY_COLORS[def.rarity].hex,
      stacks: current,
      maxStacks: def.maxStacks,
      infinite: def.infinite,
    };
  });
}
