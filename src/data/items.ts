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
const WHETSTONE_PCT_DMG = 0.18;
const WHETSTONE_KB = 0.1;

const QUICKSILVER_RATE = 0.13;
const QUICKSILVER_SPEED = 0.1;

const BROADENED_AREA = 0.15;
const BROADENED_PIERCE = 1;

const SANDALS_SPEED = 0.08;
const SANDALS_MAGNET = 30;

const BRACER_HP = 22;
const BRACER_DR = 0.07;

const LENS_CRIT = 0.07;
const LENS_CRIT_MULT = 0.16;

const REAPER_CRIT = 0.05;
const REAPER_BASE_CUT = 0.1;
const REAPER_STACK_CUT = 0.05;
const REAPER_MAX_CUT = 0.32;
const REAPER_ABILITY_RATIO = 0.45;

const CHAIN_BASE_DMG = 0.55;
const CHAIN_STACK_DMG = 0.15;

const BLEED_BASE_DPS = 0.3;
const BLEED_STACK_DPS = 0.14;
const BLEED_DURATION = 4;
const BLEED_PER_STACK_BONUS = 0.35;

const STATIC_SPEED = 0.04;
const STATIC_BASE_DMG = 1.2;
const STATIC_STACK_DMG = 0.45;
const STATIC_BASE_RADIUS = 115;
const STATIC_STACK_RADIUS = 24;

const SHATTER_BASE_DMG = 0.45;
const SHATTER_STACK_DMG = 0.2;
const SHATTER_BASE_RADIUS = 92;
const SHATTER_STACK_RADIUS = 22;

const VAMP_CRIT = 0.04;
const VAMP_BASE_HEAL = 6;
const VAMP_STACK_HEAL = 3;

const SEISMIC_BASE_Z = 175;
const SEISMIC_STACK_Z = 50;
const SEISMIC_FLAT_XY = 40;
const SEISMIC_BASE_AOE_DMG = 0.72;
const SEISMIC_STACK_AOE_DMG = 0.28;
const SEISMIC_BASE_RADIUS = 92;
const SEISMIC_STACK_RADIUS = 22;
const SEISMIC_ABILITY_LAUNCH_BONUS = 120;

const CHRONO_CD_MULT = 0.88;
const CHRONO_BASE_ECHO = 0.85;
const CHRONO_STACK_ECHO = 0.25;

const MIRROR_EVERY_N = 4;
const MIRROR_BASE_MULT = 0.78;
const MIRROR_STACK_MULT = 0.22;

const PHOENIX_HP_BONUS = 15;
const PHOENIX_REVIVE_RATIO = 0.45;
const PHOENIX_BASE_CD = 90;
const PHOENIX_STACK_CD_CUT = 18;
const PHOENIX_MIN_CD = 36;
const PHOENIX_BLAST_RADIUS = 260;
const PHOENIX_BLAST_DAMAGE = 110;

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
  triggerShatterExplosion: (x: number, y: number, radius: number, damage: number, excludeId: number) => void;
  triggerStaticShock: (x: number, y: number, radius: number, damage: number) => void;
  triggerGravityPull: (x: number, y: number, radius: number, strength: number) => void;
  callSkyBolt: (damage: number) => void;
  addShieldMax: (amount: number) => void;
  incrementAbilityCast: (everyN: number) => boolean;
  tickRiftTimer: (dt: number, interval: number) => boolean;
  healPlayer: (amount: number) => void;
  addStaticCharge: (amount: number) => void;
  consumeStaticCharge: () => boolean;
  incrementCritHeal: (everyN: number) => boolean;
  spawnMirrorAttack: (angleOffset: number, damageMult: number) => void;
  spawnEchoAttack: (damageMult: number) => void;
  emitCritSpark: (x: number, y: number, z: number) => void;
  tryPhoenixRevive: (cooldown: number, reviveRatio: number, blastRadius: number, blastDamage: number) => boolean;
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
    description: `+${WHETSTONE_FLAT_DMG} damage, +${pct(WHETSTONE_PCT_DMG)} bonus weapon damage, and stronger knockback.`,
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
    description: `+${pct(STATIC_SPEED)} move speed. Moving builds a static charge; your next hit unleashes a shockwave lightning ring.`,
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
      const dmg = Math.max(18, Math.round(proj.damage * (STATIC_BASE_DMG + (ctx.stacks - 1) * STATIC_STACK_DMG)));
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
      ctx.triggerShatterExplosion(enemy.x, enemy.y, rad, dmg, enemy.id);
    },
  },
  vampiric_knot: {
    id: 'vampiric_knot',
    name: 'Vampiric Knot',
    description: `+${pct(VAMP_CRIT)} crit chance. Every few critical hits restores health. Higher ranks heal more and trigger sooner.`,
    rarity: 'rare',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'crit', 'defense'],
    accentColor: '#38bdf8',
    modifyStatsFlat: (stats, stacks) => {
      stats.critChance += VAMP_CRIT * stacks;
    },
    onHit: (_proj, _enemy, ctx) => {
      if (!ctx.isCrit) return {};
      if (ctx.incrementCritHeal(Math.max(3, 6 - ctx.stacks))) {
        ctx.healPlayer(VAMP_BASE_HEAL + (ctx.stacks - 1) * VAMP_STACK_HEAL);
      }
      return {};
    },
  },

  // ---- LEGENDARY (4) ----
  seismic_anvil: {
    id: 'seismic_anvil',
    name: 'Seismic Anvil',
    description: `Hits launch enemies high into the air. When they slam back down, they send out an area shockwave.`,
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
      const aoeDmg = Math.max(16, proj.damage * (SEISMIC_BASE_AOE_DMG + (ctx.stacks - 1) * SEISMIC_STACK_AOE_DMG));
      enemy.launchAoeDamage = Math.max(enemy.launchAoeDamage, aoeDmg);
      enemy.launchAoeRadius = Math.max(enemy.launchAoeRadius, SEISMIC_BASE_RADIUS + (ctx.stacks - 1) * SEISMIC_STACK_RADIUS);
      return { overrideKnockbackZ: proj.knockbackZ };
    },
    onEnemyLaunch: (enemy, baseDamage, ctx) => {
      const aoeDmg = Math.max(16, baseDamage * (0.85 + (ctx.stacks - 1) * 0.25));
      enemy.launchAoeDamage = Math.max(enemy.launchAoeDamage, aoeDmg);
      enemy.launchAoeRadius = Math.max(enemy.launchAoeRadius, 98 + (ctx.stacks - 1) * 18);
      return ctx.stacks * SEISMIC_ABILITY_LAUNCH_BONUS;
    },
  },
  chrono_hourglass: {
    id: 'chrono_hourglass',
    name: 'Brass Hourglass',
    description: `Shortens ability cooldowns by ${pct(1 - CHRONO_CD_MULT)}. Casting an ability resets your weapon and fires a bonus echo shot.`,
    rarity: 'legendary',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'ability', 'echo'],
    accentColor: '#fbbf24',
    modifyStatsMult: (stats, stacks) => {
      stats.abilityCooldownMult *= Math.pow(CHRONO_CD_MULT, stacks);
    },
    onAbilityCast: (_slot, ctx) => {
      ctx.reduceWeaponCooldownRatio(1);
      ctx.spawnEchoAttack(CHRONO_BASE_ECHO + (ctx.stacks - 1) * CHRONO_STACK_ECHO);
    },
  },
  twin_mirror: {
    id: 'twin_mirror',
    name: 'Folding Mirror',
    description: `Every ${MIRROR_EVERY_N}th attack fires a mirrored copy behind you for ${pct(MIRROR_BASE_MULT)} damage.`,
    rarity: 'legendary',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'echo'],
    accentColor: '#fbbf24',
    onFire: (proj, ctx) => {
      if (proj.isEcho || proj.isSplitChild || proj.isAbility || proj.swingIndex > 0) return;
      if (ctx.attackCounter % MIRROR_EVERY_N !== 0) return;
      const mult = MIRROR_BASE_MULT + (ctx.stacks - 1) * MIRROR_STACK_MULT;
      ctx.spawnMirrorAttack(Math.PI, mult);
    },
  },
  phoenix_ember: {
    id: 'phoenix_ember',
    name: 'Phoenix Ember',
    description: `+${PHOENIX_HP_BONUS} max HP. Once per recharge, a fatal hit revives you at ${pct(PHOENIX_REVIVE_RATIO)} HP and blasts enemies away.`,
    rarity: 'legendary',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'defense', 'ember'],
    accentColor: '#fbbf24',
    hasRevive: true,
    modifyStatsFlat: (stats, stacks) => {
      stats.maxHpBonus += stacks * PHOENIX_HP_BONUS;
    },
    onFatalDamage: (ctx) => {
      const cd = Math.max(PHOENIX_MIN_CD, PHOENIX_BASE_CD - (ctx.stacks - 1) * PHOENIX_STACK_CD_CUT);
      return ctx.tryPhoenixRevive(cd, PHOENIX_REVIVE_RATIO, PHOENIX_BLAST_RADIUS, PHOENIX_BLAST_DAMAGE);
    },
  },

  // ---- NEW SUBTLE COMBO ITEMS (5) ----
  jade_ward: {
    id: 'jade_ward',
    name: 'Jade Ward',
    description: `Grants a regenerating 16 HP barrier per rank. Recharges after 4.5 seconds without taking damage.`,
    rarity: 'common',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'defense'],
    accentColor: '#94a3b8',
    shieldPerStack: 16,
  },
  hunters_compass: {
    id: 'hunters_compass',
    name: "Hunter's Compass",
    description: `Deal 18% more damage per rank to enemies afflicted by slow, bleed, or burn.`,
    rarity: 'rare',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'crit'],
    accentColor: '#38bdf8',
    getTargetDamageMult: (enemy, stacks) => {
      if (enemy.slowTimer > 0 || enemy.bleedTimer > 0 || enemy.burnTimer > 0) {
        return 1 + 0.18 * stacks;
      }
      return 1;
    },
  },
  ashen_talisman: {
    id: 'ashen_talisman',
    name: 'Ashen Talisman',
    description: `Hits ignite enemies, burning them for 3.5 seconds. Defeating a burning enemy bursts sparks nearby.`,
    rarity: 'rare',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'ember'],
    accentColor: '#38bdf8',
    onHit: (proj, enemy, ctx) => {
      const dps = Math.max(6, proj.damage * (0.28 + (ctx.stacks - 1) * 0.14));
      ctx.applyBurn(enemy, dps, 3.5);
      return {};
    },
    onKill: (proj, enemy, ctx) => {
      if (enemy.burnTimer <= 0 || ctx.killDepth > 1 || ctx.damageSource === 'radial_burst') return;
      const baseDmg = proj ? proj.damage : ctx.weaponDamage;
      const dmg = Math.max(10, Math.round(baseDmg * (0.38 + (ctx.stacks - 1) * 0.16)));
      ctx.triggerShatterExplosion(enemy.x, enemy.y, 78 + (ctx.stacks - 1) * 18, dmg, enemy.id);
    },
  },
  storm_coil: {
    id: 'storm_coil',
    name: 'Storm Coil',
    description: `Every 4th ability cast drops a heavy lightning bolt onto a nearby enemy.`,
    rarity: 'rare',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'lightning', 'ability'],
    accentColor: '#38bdf8',
    onAbilityCast: (_slot, ctx) => {
      if (ctx.incrementAbilityCast(4)) {
        const dmg = Math.max(28, Math.round(ctx.weaponDamage * (2.6 + (ctx.stacks - 1) * 0.9)));
        ctx.callSkyBolt(dmg);
      }
    },
  },
  rift_pendulum: {
    id: 'rift_pendulum',
    name: 'Rift Pendulum',
    description: `Every 8 seconds, releases a gravity pulse around you that pulls nearby enemies inward.`,
    rarity: 'legendary',
    maxStacks: 999,
    infinite: true,
    tags: ['item', 'vacuum'],
    accentColor: '#fbbf24',
    onMove: (dt, _moveMag, ctx) => {
      const interval = Math.max(4.5, 8 - (ctx.stacks - 1) * 2.2);
      if (ctx.tickRiftTimer(dt, interval)) {
        ctx.triggerGravityPull(ctx.playerX, ctx.playerY, 240 + (ctx.stacks - 1) * 55, 290 + (ctx.stacks - 1) * 80);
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
