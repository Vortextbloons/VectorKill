import type {
  ActiveUpgrade,
  ChestSource,
  DamageSource,
  Enemy,
  HudChoice,
  ItemRarity,
  Projectile,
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

const BRACER_HP = 20;
const BRACER_DR = 0.05;

const LENS_CRIT = 0.05;
const LENS_CRIT_MULT = 0.15;

const REAPER_CRIT = 0.05;
const REAPER_BASE_CUT = 0.1;
const REAPER_STACK_CUT = 0.05;
const REAPER_MAX_CUT = 0.3;
const REAPER_ABILITY_RATIO = 0.5;

const CHAIN_BASE_DMG = 0.55;
const CHAIN_STACK_DMG = 0.15;

const BLEED_BASE_DPS = 0.3;
const BLEED_STACK_DPS = 0.15;
const BLEED_DURATION = 4;
const BLEED_PER_STACK_BONUS = 0.35;

const STATIC_SPEED = 0.05;
const STATIC_BASE_DMG = 1.2;
const STATIC_STACK_DMG = 0.45;
const STATIC_BASE_RADIUS = 115;
const STATIC_STACK_RADIUS = 25;

const SHATTER_BASE_DMG = 0.45;
const SHATTER_STACK_DMG = 0.2;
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
const SEISMIC_BASE_AOE_DMG = 0.7;
const SEISMIC_STACK_AOE_DMG = 0.3;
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
export const CATALYST_BASE_DMG_MULT = 1.5;
export const CATALYST_STACK_DMG_MULT = 0.55;

const WARD_HP = 15;
export const WARD_RECHARGE_DELAY = 5;
const COMPASS_BONUS = 0.15;
export const BURN_DURATION = 4;
export const WILDFIRE_SPREAD_BONUS_RANGE = 24;
export const WILDFIRE_SPREAD_STACK_RANGE = 6;
export const WILDFIRE_REFRESH_BASE_RADIUS = 175;
export const WILDFIRE_REFRESH_STACK_RADIUS = 28;
const WILDFIRE_BASE_DPS = 0.3;
const WILDFIRE_STACK_DPS = 0.15;

export const STORM_COIL_DURATION = 6;
export const STORM_COIL_MAX_ACTIVE = 2;
export const STORM_COIL_BASE_RADIUS = 148;
export const STORM_COIL_STACK_RADIUS = 24;
const STORM_COIL_BASE_DMG = 1.9;
const STORM_COIL_STACK_DMG = 0.65;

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

export const LEAD_WEIGHT_Z_MULT = 0.2;
export const LEAD_WEIGHT_AIR_DMG = 0.15;

export const METRONOME_CD_MULT = 0.95;
export const METRONOME_ASPD_BONUS = 0.1;
export const METRONOME_DURATION = 2.0;

export const SPIKED_DR = 0.05;
export const SPIKED_SLOW_DURATION = 1.5;
export const SPIKED_KNOCKBACK = 320;
export const SPIKED_STACK_KNOCKBACK = 60;

export const GILDED_XP_BONUS = 0.2;
export const GILDED_MAGNET_BONUS = 35;

export const RICOCHET_SLAM_BONUS = 26;
export const RICOCHET_SHOCK_RADIUS = 110;
export const RICOCHET_SHOCK_STACK_RADIUS = 20;
export const RICOCHET_SHOCK_DMG_MULT = 0.65;
export const RICOCHET_SHOCK_STACK_DMG = 0.25;
export const RICOCHET_STUN_DURATION = 0.9;

export const BOUNTY_BASE_INTERVAL = 10;
export const BOUNTY_STACK_INTERVAL_CUT = 1.5;
export const BOUNTY_MIN_INTERVAL = 5;

export interface ItemHookContext {
  stacks: number;
  attackCounter: number;
  isCrit: boolean;
  damageDealt: number;
  weaponDamage: number;
  damageSource: DamageSource;
  killDepth: number;
  playerX: number;
  playerY: number;
  playerMaxHp: number;
  reduceWeaponCooldownRatio: (ratio: number) => void;
  reduceAbilityCooldownRatio: (ratio: number) => void;
  triggerChainLightning: (x: number, y: number, z: number, excludeId: number, damage: number, bounces: number) => void;
  applyBleed: (enemy: Enemy, dps: number, duration: number, stackBonus: number) => void;
  applyBurn: (enemy: Enemy, dps: number, duration: number) => void;
  refreshNearbyBurns: (x: number, y: number, radius: number, duration: number, excludeId?: number) => void;
  triggerShatterExplosion: (x: number, y: number, radius: number, damage: number, excludeId: number, sound: 'shrapnel' | 'ember_burst') => void;
  triggerStaticShock: (x: number, y: number, radius: number, damage: number) => void;
  triggerGravityPull: (x: number, y: number, radius: number, strength: number, projectileStall?: number) => void;
  plantStormCoil: (x: number, y: number, duration: number, maxActive: number, blastRadius: number, damage: number) => void;
  spawnBloodOrb: (x: number, y: number, z: number, healAmount: number) => void;
  spawnTimeGhost: (slot: 0 | 1, delay: number, powerMult: number, slowRadius: number, slowDuration: number, slowStrength: number) => void;
  unfoldMirror: (duration: number, damageMult: number, reflectMult: number) => void;
  tickMirrorTimer: (dt: number, interval: number) => boolean;
  tickBountyTimer: (dt: number, interval: number) => boolean;
  markBountyTarget: (duration: number) => void;
  triggerMetronome: (duration: number) => void;
  isPhoenixReady: () => boolean;
  addShieldMax: (amount: number) => void;
  tickRiftTimer: (dt: number, interval: number) => boolean;
  healPlayer: (amount: number) => void;
  addStaticCharge: (amount: number) => void;
  consumeStaticCharge: () => boolean;
  emitCritSpark: (x: number, y: number, z: number) => void;
  tryPhoenixRevive: (killsToRecharge: number, reviveRatio: number, blastRadius: number, blastDamage: number) => boolean;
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
  modifyStatsFlat?: (stats: WeaponStats, stacks: number) => void;
  modifyStatsMult?: (stats: WeaponStats, stacks: number) => void;
  getTargetDamageMult?: (enemy: Enemy, stacks: number) => number;
  shieldPerStack?: number;
  onMove?: (dt: number, moveMagnitude: number, ctx: ItemHookContext) => void;
  onFire?: (proj: Projectile, ctx: ItemHookContext) => void;
  onHit?: (proj: Projectile, enemy: Enemy, ctx: ItemHookContext) => { overrideKnockbackXY?: number; overrideKnockbackZ?: number };
  onEnemyLaunch?: (enemy: Enemy, baseDamage: number, ctx: ItemHookContext) => number;
  onKill?: (proj: Projectile | null, enemy: Enemy, ctx: ItemHookContext) => void;
  onAbilityCast?: (slot: 0 | 1, ctx: ItemHookContext) => void;
  onFatalDamage?: (ctx: ItemHookContext) => boolean;
}

export const ITEM_REGISTRY = {
  // ---- COMMON (6) ----
  weighted_whetstone: {
    id: 'weighted_whetstone',
    name: 'Weighted Whetstone',
    description: `+${WHETSTONE_FLAT_DMG} damage, +${pct(WHETSTONE_PCT_DMG)} bonus weapon damage, and +${pct(WHETSTONE_KB)} knockback.`,
    rarity: 'common',
    maxStacks: 999,
    infinite: true,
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
    id: 'quicksilver_charm',
    name: 'Quicksilver Vial',
    description: `Attack ${pct(QUICKSILVER_RATE)} faster and launch projectiles ${pct(QUICKSILVER_SPEED)} faster.`,
    rarity: 'common',
    maxStacks: 999,
    infinite: true,
    tags: ['item'],
    accentColor: '#94a3b8',
    modifyStatsMult: (stats, stacks) => {
      stats.cooldown /= 1 + stacks * QUICKSILVER_RATE;
      stats.projectileSpeed *= 1 + stacks * QUICKSILVER_SPEED;
    },
  },
  broadened_seal: {
    id: 'broadened_seal',
    name: 'Titan Signet',
    description: `Makes attacks ${pct(BROADENED_AREA)} larger and lets them pass through +${BROADENED_PIERCE} more enemy.`,
    rarity: 'common',
    maxStacks: 999,
    infinite: true,
    tags: ['item'],
    accentColor: '#94a3b8',
    modifyStatsFlat: (stats, stacks) => {
      stats.pierce += stacks * BROADENED_PIERCE;
    },
    modifyStatsMult: (stats, stacks) => {
      stats.area *= 1 + stacks * BROADENED_AREA;
    },
  },
  wind_sandals: {
    id: 'wind_sandals',
    name: 'Wind-Tread Sandals',
    description: `Move ${pct(SANDALS_SPEED)} faster and pull XP gems in from further away.`,
    rarity: 'common',
    maxStacks: 999,
    infinite: true,
    tags: ['item'],
    accentColor: '#94a3b8',
    modifyStatsFlat: (stats, stacks) => {
      stats.magnetRadius += stacks * SANDALS_MAGNET;
    },
    modifyStatsMult: (stats, stacks) => {
      stats.moveSpeedMult *= 1 + stacks * SANDALS_SPEED;
    },
  },
  iron_bracer: {
    id: 'iron_bracer',
    name: 'Iron Bracer',
    description: `+${BRACER_HP} max HP and take ${pct(BRACER_DR)} less damage from hits.`,
    rarity: 'common',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'defense'],
    accentColor: '#94a3b8',
    modifyStatsFlat: (stats, stacks) => {
      stats.maxHpBonus += stacks * BRACER_HP;
      stats.damageReduction += stacks * BRACER_DR;
    },
  },
  cracked_lens: {
    id: 'cracked_lens',
    name: 'Cracked Lens',
    description: `+${pct(LENS_CRIT)} critical hit chance and +${pct(LENS_CRIT_MULT)} critical hit damage.`,
    rarity: 'common',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'crit'],
    accentColor: '#94a3b8',
    modifyStatsFlat: (stats, stacks) => {
      stats.critChance += stacks * LENS_CRIT;
      stats.critMultiplier += stacks * LENS_CRIT_MULT;
    },
  },

  // ---- RARE (6) ----
  reapers_bell: {
    id: 'reapers_bell',
    name: "Reaper's Bell",
    description: `+${pct(REAPER_CRIT)} crit chance. Every kill speeds up your next attack and trims your ability cooldowns.`,
    rarity: 'rare',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'crit', 'ability'],
    accentColor: '#38bdf8',
    modifyStatsFlat: (stats, stacks) => {
      stats.critChance += REAPER_CRIT * stacks;
    },
    onKill: (_proj, enemy, ctx) => {
      const cut = Math.min(REAPER_MAX_CUT, REAPER_BASE_CUT + (ctx.stacks - 1) * REAPER_STACK_CUT);
      ctx.reduceWeaponCooldownRatio(cut);
      ctx.reduceAbilityCooldownRatio(cut * REAPER_ABILITY_RATIO);
      ctx.emitCritSpark(enemy.x, enemy.y, enemy.z + 24);
    },
  },
  chain_spark: {
    id: 'chain_spark',
    name: 'Voltaic Battery',
    description: `Critical hits zap nearby enemies with chain lightning. Higher ranks add more jumps and stronger arcs.`,
    rarity: 'rare',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'lightning', 'crit'],
    accentColor: '#38bdf8',
    onHit: (_proj, enemy, ctx) => {
      if (!ctx.isCrit) return {};
      const bounces = 1 + ctx.stacks;
      const dmg = Math.max(8, Math.round(ctx.damageDealt * (CHAIN_BASE_DMG + (ctx.stacks - 1) * CHAIN_STACK_DMG)));
      ctx.triggerChainLightning(enemy.x, enemy.y, enemy.z + 22, enemy.id, dmg, bounces);
      return {};
    },
  },
  crimson_needle: {
    id: 'crimson_needle',
    name: 'Crimson Needle',
    description: `Hits make enemies bleed damage over ${BLEED_DURATION} seconds. Bleed stacks infinitely, each stack expiring on its own timer.`,
    rarity: 'rare',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'bleed'],
    accentColor: '#38bdf8',
    onHit: (proj, enemy, ctx) => {
      const dps = Math.max(4, proj.damage * (BLEED_BASE_DPS + (ctx.stacks - 1) * BLEED_STACK_DPS));
      ctx.applyBleed(enemy, dps, BLEED_DURATION, BLEED_PER_STACK_BONUS);
      return {};
    },
  },
  static_anklet: {
    id: 'static_anklet',
    name: 'Static Anklet',
    description: `+${pct(STATIC_SPEED)} move speed. Move to build charge. At full charge, your next hit releases a lightning ring.`,
    rarity: 'rare',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'lightning'],
    accentColor: '#38bdf8',
    modifyStatsMult: (stats, stacks) => {
      stats.moveSpeedMult *= 1 + stacks * STATIC_SPEED;
    },
    onMove: (dt, moveMagnitude, ctx) => {
      if (moveMagnitude > 0.1) {
        ctx.addStaticCharge(dt * (0.45 + ctx.stacks * 0.15));
      }
    },
    onHit: (proj, enemy, ctx) => {
      if (!ctx.consumeStaticCharge()) return {};
      const dmg = Math.max(20, Math.round(proj.damage * (STATIC_BASE_DMG + (ctx.stacks - 1) * STATIC_STACK_DMG)));
      const rad = STATIC_BASE_RADIUS + (ctx.stacks - 1) * STATIC_STACK_RADIUS;
      ctx.triggerStaticShock(enemy.x, enemy.y, rad, dmg);
      return {};
    },
  },
  shatter_gauntlet: {
    id: 'shatter_gauntlet',
    name: 'Shatter Gauntlet',
    description: `Defeated enemies explode into shrapnel, damaging nearby foes. Higher ranks enlarge the blast.`,
    rarity: 'rare',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'ember'],
    accentColor: '#38bdf8',
    onKill: (proj, enemy, ctx) => {
      // Guard against recursive burst chains
      if (ctx.killDepth > 1 || ctx.damageSource === 'radial_burst') return;
      const rad = SHATTER_BASE_RADIUS + (ctx.stacks - 1) * SHATTER_STACK_RADIUS;
      const baseDmg = proj ? proj.damage : ctx.weaponDamage;
      const dmg = Math.max(10, Math.round(baseDmg * (SHATTER_BASE_DMG + (ctx.stacks - 1) * SHATTER_STACK_DMG)));
      ctx.triggerShatterExplosion(enemy.x, enemy.y, rad, dmg, enemy.id, 'shrapnel');
    },
  },
  vampiric_knot: {
    id: 'vampiric_knot',
    name: 'Blood Tether',
    description: `+${pct(VAMP_CRIT)} crit chance. Crits drop a Blood Orb that heals ${VAMP_BASE_HEAL} HP (+${VAMP_STACK_HEAL}/extra rank). Picking one up at full HP overcharges your next weapon attack for +${pct(BLOOD_OVERCHARGE_DMG_PER_STACK)} damage and +${pct(BLOOD_OVERCHARGE_SIZE_PER_STACK)} size (stacks up to ${BLOOD_OVERCHARGE_MAX_STACKS}).`,
    rarity: 'rare',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'crit', 'defense'],
    accentColor: '#38bdf8',
    modifyStatsFlat: (stats, stacks) => {
      stats.critChance += VAMP_CRIT * stacks;
    },
    onHit: (_proj, enemy, ctx) => {
      if (!ctx.isCrit) return {};
      const heal = VAMP_BASE_HEAL + (ctx.stacks - 1) * VAMP_STACK_HEAL;
      ctx.spawnBloodOrb(enemy.x, enemy.y, enemy.z + 18, heal);
      return {};
    },
  },

  // ---- LEGENDARY (5) ----
  seismic_anvil: {
    id: 'seismic_anvil',
    name: 'Seismic Anvil',
    description: `Hits launch enemies high into the air. Landing shockwaves launch nearby foes at ${pct(SEISMIC_DOMINO_HEIGHT_RATIO)} height, and airborne enemies take +${pct(SEISMIC_AIRBORNE_DMG_BONUS)} damage from all sources.`,
    rarity: 'legendary',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'launch'],
    accentColor: '#fbbf24',
    modifyStatsFlat: (stats, stacks) => {
      stats.knockbackZ += SEISMIC_BASE_Z + (stacks - 1) * SEISMIC_STACK_Z;
      stats.knockbackXY += SEISMIC_FLAT_XY;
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
      const aoeDmg = Math.max(15, baseDamage * (0.85 + (ctx.stacks - 1) * 0.25));
      enemy.launchAoeDamage = Math.max(enemy.launchAoeDamage, aoeDmg);
      enemy.launchAoeRadius = Math.max(enemy.launchAoeRadius, 100 + (ctx.stacks - 1) * 20);
      enemy.seismicChainDepth = 0;
      return ctx.stacks * SEISMIC_ABILITY_LAUNCH_BONUS;
    },
  },
  chrono_hourglass: {
    id: 'chrono_hourglass',
    name: 'Brass Hourglass',
    description: `-${pct(1 - CHRONO_CD_MULT)} ability cooldowns. Casting SPACE or E leaves a Time Ghost that replays the ability ${CHRONO_GHOST_DELAY}s later at ${pct(CHRONO_GHOST_POWER)} power and slows nearby foes and projectiles by ${pct(CHRONO_SLOW_STRENGTH)} for ${CHRONO_SLOW_DURATION}s.`,
    rarity: 'legendary',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'ability', 'echo'],
    accentColor: '#fbbf24',
    modifyStatsMult: (stats, stacks) => {
      stats.abilityCooldownMult *= Math.pow(CHRONO_CD_MULT, stacks);
    },
    onAbilityCast: (slot, ctx) => {
      const power = CHRONO_GHOST_POWER + (ctx.stacks - 1) * CHRONO_GHOST_STACK_POWER;
      const slowRad = CHRONO_SLOW_RADIUS + (ctx.stacks - 1) * CHRONO_SLOW_STACK_RADIUS;
      ctx.spawnTimeGhost(slot, CHRONO_GHOST_DELAY, power, slowRad, CHRONO_SLOW_DURATION, CHRONO_SLOW_STRENGTH);
    },
  },
  twin_mirror: {
    id: 'twin_mirror',
    name: 'Folding Mirror',
    description: `Every ${MIRROR_INTERVAL}s or on SPACE cast, unfold a Mirror Silhouette for ${MIRROR_DURATION}s that mimics 100% of your weapon attacks from an opposite angle at ${pct(MIRROR_BASE_MULT)} damage and reflects enemy projectiles back at ${MIRROR_REFLECT_MULT}× damage.`,
    rarity: 'legendary',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'echo', 'defense'],
    accentColor: '#fbbf24',
    onMove: (dt, _moveMag, ctx) => {
      if (ctx.tickMirrorTimer(dt, MIRROR_INTERVAL)) {
        const dmgMult = MIRROR_BASE_MULT + (ctx.stacks - 1) * MIRROR_STACK_MULT;
        const refMult = MIRROR_REFLECT_MULT + (ctx.stacks - 1) * MIRROR_REFLECT_STACK;
        ctx.unfoldMirror(MIRROR_DURATION, dmgMult, refMult);
      }
    },
    onAbilityCast: (slot, ctx) => {
      if (slot !== 0) return;
      const dmgMult = MIRROR_BASE_MULT + (ctx.stacks - 1) * MIRROR_STACK_MULT;
      const refMult = MIRROR_REFLECT_MULT + (ctx.stacks - 1) * MIRROR_REFLECT_STACK;
      ctx.unfoldMirror(MIRROR_DURATION, dmgMult, refMult);
    },
  },
  phoenix_ember: {
    id: 'phoenix_ember',
    name: 'Phoenix Ember',
    description: `+${PHOENIX_HP_BONUS} max HP. Fatal hits revive you at ${pct(PHOENIX_REVIVE_RATIO)} HP with a clearing blast (recharges after ${PHOENIX_BASE_KILLS} kills). While ready, burn with a Phoenix Aura granting +${pct(PHOENIX_AURA_ASPD)} attack speed and converting ${pct(PHOENIX_BURN_CONVERT)} of hit damage into bonus Burn.`,
    rarity: 'legendary',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'defense', 'ember'],
    accentColor: '#fbbf24',
    hasRevive: true,
    modifyStatsFlat: (stats, stacks) => {
      stats.maxHpBonus += stacks * PHOENIX_HP_BONUS;
    },
    onHit: (_proj, enemy, ctx) => {
      if (!ctx.isPhoenixReady()) return {};
      const burnDps = Math.max(4, ctx.damageDealt * PHOENIX_BURN_CONVERT * (1 + (ctx.stacks - 1) * 0.25));
      ctx.applyBurn(enemy, burnDps, 3);
      return {};
    },
    onFatalDamage: (ctx) => {
      const killsNeeded = Math.max(PHOENIX_MIN_KILLS, PHOENIX_BASE_KILLS - (ctx.stacks - 1) * PHOENIX_STACK_KILLS_CUT);
      return ctx.tryPhoenixRevive(killsNeeded, PHOENIX_REVIVE_RATIO, PHOENIX_BLAST_RADIUS, PHOENIX_BLAST_DAMAGE);
    },
  },
  catalyst_core: {
    id: 'catalyst_core',
    name: 'Catalyst Core',
    description: `When an enemy has ${CATALYST_MIN_CONDITIONS}+ conditions (Bleed, Burn, Slow, or Airborne), they Fracture — detonating for heavy AoE damage and spreading all active conditions to nearby foes (${CATALYST_COOLDOWN}s cooldown per target).`,
    rarity: 'legendary',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'ember', 'bleed', 'launch'],
    accentColor: '#fbbf24',
  },

  // ---- NEW SUBTLE COMBO ITEMS (5) ----
  jade_ward: {
    id: 'jade_ward',
    name: 'Jade Ward',
    description: `Grants a regenerating ${WARD_HP} HP barrier per rank. Recharges after ${WARD_RECHARGE_DELAY} seconds without taking damage.`,
    rarity: 'common',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'defense'],
    accentColor: '#94a3b8',
    shieldPerStack: WARD_HP,
  },
  hunters_compass: {
    id: 'hunters_compass',
    name: "Hunter's Compass",
    description: `Deal ${pct(COMPASS_BONUS)} more damage per rank to enemies afflicted by slow, bleed, or burn.`,
    rarity: 'common',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'crit'],
    accentColor: '#94a3b8',
    getTargetDamageMult: (enemy, stacks) => {
      if (enemy.slowTimer > 0 || enemy.pinStacks > 0 || enemy.bleedTimer > 0 || enemy.burnTimer > 0) {
        return 1 + COMPASS_BONUS * stacks;
      }
      return 1;
    },
  },
  ashen_talisman: {
    id: 'ashen_talisman',
    name: 'Wildfire Talisman',
    description: `Hits ignite enemies for ${BURN_DURATION}s. Burning foes radiate heat, igniting enemies that touch them. Dashing or launching a burning foe refreshes all nearby burn timers.`,
    rarity: 'rare',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'ember'],
    accentColor: '#38bdf8',
    onHit: (proj, enemy, ctx) => {
      const dps = Math.max(6, proj.damage * (WILDFIRE_BASE_DPS + (ctx.stacks - 1) * WILDFIRE_STACK_DPS));
      ctx.applyBurn(enemy, dps, BURN_DURATION);
      return {};
    },
    onEnemyLaunch: (enemy, _baseDamage, ctx) => {
      if (enemy.burnTimer > 0) {
        const rad = WILDFIRE_REFRESH_BASE_RADIUS + (ctx.stacks - 1) * WILDFIRE_REFRESH_STACK_RADIUS;
        ctx.refreshNearbyBurns(enemy.x, enemy.y, rad, BURN_DURATION, enemy.id);
      }
      return 0;
    },
  },
  storm_coil: {
    id: 'storm_coil',
    name: 'Lightning Rod',
    description: `Casting SPACE or E plants a Storm Coil for ${STORM_COIL_DURATION}s (max ${STORM_COIL_MAX_ACTIVE} active). Weapon attacks and chain lightning arc to it, triggering a wide thunderclap around the coil.`,
    rarity: 'rare',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'lightning', 'ability'],
    accentColor: '#38bdf8',
    onAbilityCast: (_slot, ctx) => {
      const dmg = Math.max(26, Math.round(ctx.weaponDamage * (STORM_COIL_BASE_DMG + (ctx.stacks - 1) * STORM_COIL_STACK_DMG)));
      const rad = STORM_COIL_BASE_RADIUS + (ctx.stacks - 1) * STORM_COIL_STACK_RADIUS;
      ctx.plantStormCoil(ctx.playerX, ctx.playerY, STORM_COIL_DURATION, STORM_COIL_MAX_ACTIVE, rad, dmg);
    },
  },
  rift_pendulum: {
    id: 'rift_pendulum',
    name: 'Rift Pendulum',
    description: `Pulls nearby enemies inward every ${RIFT_BASE_INTERVAL} seconds (${RIFT_INTERVAL_CUT}s less per extra rank, down to ${RIFT_MIN_INTERVAL}s) and stalls enemy projectiles caught in the pull for ${RIFT_BASE_STALL} seconds.`,
    rarity: 'rare',
    maxStacks: 999,
    infinite: true,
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
    id: 'lead_weight',
    name: 'Lead Weight',
    description: `+${pct(LEAD_WEIGHT_Z_MULT)} vertical launch height and +${pct(LEAD_WEIGHT_AIR_DMG)} damage against airborne enemies.`,
    rarity: 'common',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'launch'],
    accentColor: '#94a3b8',
    modifyStatsMult: (stats, stacks) => {
      stats.knockbackZ *= 1 + stacks * LEAD_WEIGHT_Z_MULT;
    },
    getTargetDamageMult: (enemy, stacks) => (enemy.z > 8 ? 1 + stacks * LEAD_WEIGHT_AIR_DMG : 1),
  },
  tempo_metronome: {
    id: 'tempo_metronome',
    name: 'Tempo Metronome',
    description: `-${pct(1 - METRONOME_CD_MULT)} SPACE and E cooldown. Casting an ability grants +${pct(METRONOME_ASPD_BONUS)} attack speed for ${METRONOME_DURATION}s.`,
    rarity: 'common',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'ability'],
    accentColor: '#94a3b8',
    modifyStatsMult: (stats, stacks) => {
      stats.abilityCooldownMult *= Math.pow(METRONOME_CD_MULT, stacks);
    },
    onAbilityCast: (_slot, ctx) => {
      ctx.triggerMetronome(METRONOME_DURATION);
    },
  },
  spiked_pauldron: {
    id: 'spiked_pauldron',
    name: 'Spiked Pauldron',
    description: `+${pct(SPIKED_DR)} damage reduction. Enemies that hit you or your barrier are knocked back and slowed for ${SPIKED_SLOW_DURATION}s.`,
    rarity: 'common',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'defense'],
    accentColor: '#94a3b8',
    modifyStatsFlat: (stats, stacks) => {
      stats.damageReduction += stacks * SPIKED_DR;
    },
  },
  gilded_magnet: {
    id: 'gilded_magnet',
    name: 'Gilded Magnet',
    description: `+${pct(GILDED_XP_BONUS)} XP gained and +${GILDED_MAGNET_BONUS} XP magnet radius.`,
    rarity: 'common',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'vacuum'],
    accentColor: '#94a3b8',
    modifyStatsFlat: (stats, stacks) => {
      stats.magnetRadius += stacks * GILDED_MAGNET_BONUS;
    },
  },
  ricochet_spurs: {
    id: 'ricochet_spurs',
    name: 'Ricochet Spurs',
    description: `Knocking an enemy into an arena wall, pillar, or another enemy deals +${RICOCHET_SLAM_BONUS} bonus wall-slam damage and triggers a ${RICOCHET_STUN_DURATION}s stun shockwave.`,
    rarity: 'rare',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'launch'],
    accentColor: '#38bdf8',
  },
  bounty_seal: {
    id: 'bounty_seal',
    name: 'Bounty Seal',
    description: `Every ${BOUNTY_BASE_INTERVAL}s, marks the highest-HP enemy on screen with a target reticle. Killing it immediately resets SPACE cooldown and drops a merged XP gem.`,
    rarity: 'rare',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'ability', 'crit'],
    accentColor: '#38bdf8',
    onMove: (dt, _moveMag, ctx) => {
      const interval = Math.max(BOUNTY_MIN_INTERVAL, BOUNTY_BASE_INTERVAL - (ctx.stacks - 1) * BOUNTY_STACK_INTERVAL_CUT);
      if (ctx.tickBountyTimer(dt, interval)) {
        ctx.markBountyTarget(interval);
      }
    },
  },
} as const satisfies Record<string, ItemDefinition>;

export const ITEMS: ItemDefinition[] = Object.values(ITEM_REGISTRY);

export const ITEM_MAP: Record<string, ItemDefinition> = ITEM_REGISTRY;

export function getItemDefinition(id: string): ItemDefinition | undefined {
  return ITEM_MAP[id];
}

export function isItemEligible(def: ItemDefinition, activeItems: ActiveUpgrade[]): boolean {
  // Items stack infinitely (like mutations), so an owned item is always eligible again.
  if (def.infinite) return true;
  const existing = activeItems.find((i) => i.id === def.id);
  if (existing && existing.stacks >= def.maxStacks) return false;
  return true;
}

/** Seconds the in-world chest-opening cinematic plays before the loot reveal. Rarer chests savor it longer. */
export function getChestOpenDuration(rarity: ItemRarity): number {
  return rarity === 'legendary' ? 1.25 : rarity === 'rare' ? 0.98 : 0.78;
}

export function getKillThresholdForChestIndex(index: number): number {
  let total = 0;
  for (let i = 0; i <= index; i++) {
    total += 20 + i * 10;
  }
  return total;
}

export function rollChestRarity(
  source: ChestSource,
  elapsedMinutes: number,
  rng: () => number = Math.random,
): ItemRarity {
  const r = rng();
  const timeBoost = Math.min(0.22, elapsedMinutes * 0.03);
  if (source === 'elite') {
    if (r < 0.26 + timeBoost) return 'legendary';
    return 'rare';
  }
  if (source === 'shrine') {
    if (r < 0.22 + timeBoost) return 'legendary';
    if (r < 0.72 + timeBoost * 0.5) return 'rare';
    return 'common';
  }
  if (r < 0.1 + timeBoost * 0.85) return 'legendary';
  if (r < 0.45 + timeBoost) return 'rare';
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

  const weightForRarity = (rarity: ItemRarity): number => {
    if (chestRarity === 'legendary') {
      return rarity === 'legendary' ? 5.5 : rarity === 'rare' ? 2.2 : 0.4;
    }
    if (chestRarity === 'rare') {
      return rarity === 'legendary' ? 1.2 : rarity === 'rare' ? 4.8 : 1.4;
    }
    return rarity === 'legendary' ? 0.5 : rarity === 'rare' ? 1.8 : 5.0;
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

    let totalWeight = 0;
    for (const def of pool) {
      const owned = activeItems.some((u) => u.id === def.id);
      totalWeight += weightForRarity(def.rarity) * (owned ? 0.85 : 1.2);
    }

    let roll = rng() * totalWeight;
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      const def = pool[i]!;
      const owned = activeItems.some((u) => u.id === def.id);
      roll -= weightForRarity(def.rarity) * (owned ? 0.85 : 1.2);
      if (roll <= 0) {
        idx = i;
        break;
      }
    }
    picked.push(pool.splice(idx, 1)[0]!);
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
