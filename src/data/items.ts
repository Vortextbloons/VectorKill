import type {
  ActiveUpgrade,
  ChestSource,
  Enemy,
  HudChoice,
  ItemRarity,
  Projectile,
  WeaponStats,
  WeaponTag,
} from './types';

export const RARITY_COLORS: Record<ItemRarity, { hex: string; num: number; label: string }> = {
  common: { hex: '#94a3b8', num: 0x94a3b8, label: 'Common' },
  rare: { hex: '#38bdf8', num: 0x38bdf8, label: 'Rare' },
  legendary: { hex: '#fbbf24', num: 0xfbbf24, label: 'Legendary' },
};

export interface ItemHookContext {
  stacks: number;
  attackCounter: number;
  isCrit: boolean;
  damageDealt: number;
  playerX: number;
  playerY: number;
  reduceWeaponCooldownRatio: (ratio: number) => void;
  reduceAbilityCooldownRatio: (ratio: number) => void;
  triggerChainLightning: (x: number, y: number, z: number, excludeId: number, damage: number, bounces: number) => void;
  applyBleed: (enemy: Enemy, dps: number, duration: number) => void;
  triggerShatterExplosion: (x: number, y: number, radius: number, damage: number, excludeId: number) => void;
  triggerStaticShock: (x: number, y: number, radius: number, damage: number) => void;
  healPlayer: (amount: number) => void;
  consumeStaticCharge: () => boolean;
  incrementCritHeal: (everyN: number) => boolean;
  spawnMirrorAttack: (angleOffset: number, damageMult: number) => void;
  spawnEchoAttack: (damageMult: number) => void;
  emitCritSpark: (x: number, y: number, z: number) => void;
}

export interface ItemDefinition {
  id: string;
  name: string;
  description: string;
  synergyHint?: string;
  rarity: ItemRarity;
  maxStacks: number;
  tags: WeaponTag[];
  accentColor: string;
  modifyStatsFlat?: (stats: WeaponStats, stacks: number) => void;
  modifyStatsMult?: (stats: WeaponStats, stacks: number) => void;
  onFire?: (proj: Projectile, ctx: ItemHookContext) => void;
  onHit?: (proj: Projectile, enemy: Enemy, ctx: ItemHookContext) => { overrideKnockbackXY?: number; overrideKnockbackZ?: number };
  onKill?: (proj: Projectile, enemy: Enemy, ctx: ItemHookContext) => void;
  onAbilityCast?: (slot: 0 | 1, ctx: ItemHookContext) => void;
}

export const ITEMS: ItemDefinition[] = [
  // ---- COMMON (6): clean foundational stats ----
  {
    id: 'weighted_whetstone',
    name: 'Weighted Whetstone',
    description: '+2 flat damage, +18% weapon damage, and +10% knockback force.',
    rarity: 'common',
    maxStacks: 5,
    tags: ['item'],
    accentColor: '#94a3b8',
    modifyStatsFlat: (stats, stacks) => {
      stats.damage += stacks * 2;
    },
    modifyStatsMult: (stats, stacks) => {
      stats.damage *= 1 + stacks * 0.18;
      stats.knockbackXY *= 1 + stacks * 0.1;
    },
  },
  {
    id: 'quicksilver_charm',
    name: 'Quicksilver Charm',
    description: '+13% attack rate and +10% projectile speed.',
    rarity: 'common',
    maxStacks: 5,
    tags: ['item'],
    accentColor: '#94a3b8',
    modifyStatsMult: (stats, stacks) => {
      stats.cooldown /= 1 + stacks * 0.13;
      stats.projectileSpeed *= 1 + stacks * 0.1;
    },
  },
  {
    id: 'broadened_seal',
    name: 'Broadened Seal',
    description: '+15% attack area and +1 pierce.',
    rarity: 'common',
    maxStacks: 5,
    tags: ['item'],
    accentColor: '#94a3b8',
    modifyStatsFlat: (stats, stacks) => {
      stats.pierce += stacks;
    },
    modifyStatsMult: (stats, stacks) => {
      stats.area *= 1 + stacks * 0.15;
    },
  },
  {
    id: 'wind_sandals',
    name: 'Wind-Tread Sandals',
    description: '+8% move speed and +30px XP magnet radius.',
    rarity: 'common',
    maxStacks: 5,
    tags: ['item'],
    accentColor: '#94a3b8',
    modifyStatsFlat: (stats, stacks) => {
      stats.magnetRadius += stacks * 30;
    },
    modifyStatsMult: (stats, stacks) => {
      stats.moveSpeedMult *= 1 + stacks * 0.08;
    },
  },
  {
    id: 'iron_bracer',
    name: 'Iron Bracer',
    description: '+22 max HP and +7% incoming damage reduction.',
    rarity: 'common',
    maxStacks: 4,
    tags: ['item', 'defense'],
    accentColor: '#94a3b8',
    modifyStatsFlat: (stats, stacks) => {
      stats.maxHpBonus += stacks * 22;
      stats.damageReduction += stacks * 0.07;
    },
  },
  {
    id: 'cracked_lens',
    name: 'Cracked Lens',
    description: '+7% critical chance and +16% critical damage.',
    rarity: 'common',
    maxStacks: 5,
    tags: ['item', 'crit'],
    accentColor: '#94a3b8',
    modifyStatsFlat: (stats, stacks) => {
      stats.critChance += stacks * 0.07;
      stats.critMultiplier += stacks * 0.16;
    },
  },

  // ---- RARE (6): interesting procs & cross-system synergies ----
  {
    id: 'reapers_bell',
    name: "Reaper's Bell",
    description: 'Kills cut remaining weapon & ability cooldowns by 10% and burst crit sparks.',
    synergyHint: 'Shines with high fire-rate & Tempest/Starfall resets',
    rarity: 'rare',
    maxStacks: 3,
    tags: ['item', 'crit', 'ability'],
    accentColor: '#38bdf8',
    modifyStatsFlat: (stats, stacks) => {
      stats.critChance += 0.05 * stacks;
    },
    onKill: (_proj, enemy, ctx) => {
      const cut = Math.min(0.32, 0.1 + (ctx.stacks - 1) * 0.05);
      ctx.reduceWeaponCooldownRatio(cut);
      ctx.reduceAbilityCooldownRatio(cut * 0.45);
      ctx.emitCritSpark(enemy.x, enemy.y, enemy.z + 24);
    },
  },
  {
    id: 'chain_spark',
    name: 'Chain Spark',
    description: 'Critical hits arc lightning to 2 nearby enemies for 55% hit damage.',
    synergyHint: 'Combos with Cracked Lens, Flow State & Keen Sight',
    rarity: 'rare',
    maxStacks: 3,
    tags: ['item', 'lightning', 'crit'],
    accentColor: '#38bdf8',
    onHit: (_proj, enemy, ctx) => {
      if (!ctx.isCrit) return {};
      const bounces = 1 + ctx.stacks;
      const dmg = Math.max(8, Math.round(ctx.damageDealt * (0.55 + (ctx.stacks - 1) * 0.15)));
      ctx.triggerChainLightning(enemy.x, enemy.y, enemy.z + 22, enemy.id, dmg, bounces);
      return {};
    },
  },
  {
    id: 'crimson_needle',
    name: 'Crimson Needle',
    description: 'Hits inflict stacking Bleed dealing 30% weapon damage/sec over 4s.',
    synergyHint: 'Strong with Orbiting Edge & Volley Fan',
    rarity: 'rare',
    maxStacks: 3,
    tags: ['item', 'bleed'],
    accentColor: '#38bdf8',
    onHit: (proj, enemy, ctx) => {
      const dps = Math.max(4, proj.damage * (0.3 + (ctx.stacks - 1) * 0.14));
      ctx.applyBleed(enemy, dps, 4);
      return {};
    },
  },
  {
    id: 'static_anklet',
    name: 'Static Anklet',
    description: 'Moving charges static energy. Next hit at full charge blasts a lightning ring.',
    synergyHint: 'Pairs rapidly with Gale Step, Vault & Wind-Tread Sandals',
    rarity: 'rare',
    maxStacks: 3,
    tags: ['item', 'lightning'],
    accentColor: '#38bdf8',
    modifyStatsMult: (stats, stacks) => {
      stats.moveSpeedMult *= 1 + stacks * 0.04;
    },
    onHit: (proj, enemy, ctx) => {
      if (!ctx.consumeStaticCharge()) return {};
      const dmg = Math.max(18, Math.round(proj.damage * (1.2 + (ctx.stacks - 1) * 0.45)));
      const rad = 115 + (ctx.stacks - 1) * 24;
      ctx.triggerStaticShock(enemy.x, enemy.y, rad, dmg);
      return {};
    },
  },
  {
    id: 'shatter_gauntlet',
    name: 'Shatter Gauntlet',
    description: 'Slain enemies erupt in radial shrapnel dealing 45% weapon damage around them.',
    synergyHint: 'Devastating inside Vacuum Cut clumps',
    rarity: 'rare',
    maxStacks: 3,
    tags: ['item', 'ember'],
    accentColor: '#38bdf8',
    onKill: (proj, enemy, ctx) => {
      const rad = 92 + (ctx.stacks - 1) * 22;
      const dmg = Math.max(10, Math.round(proj.damage * (0.45 + (ctx.stacks - 1) * 0.2)));
      ctx.triggerShatterExplosion(enemy.x, enemy.y, rad, dmg, enemy.id);
    },
  },
  {
    id: 'vampiric_knot',
    name: 'Vampiric Knot',
    description: 'Every 5th critical hit restores +6 HP (+3 per extra stack).',
    synergyHint: 'Turns high-crit bow builds into sustained bruisers',
    rarity: 'rare',
    maxStacks: 3,
    tags: ['item', 'crit', 'defense'],
    accentColor: '#38bdf8',
    modifyStatsFlat: (stats, stacks) => {
      stats.critChance += 0.04 * stacks;
    },
    onHit: (_proj, _enemy, ctx) => {
      if (!ctx.isCrit) return {};
      if (ctx.incrementCritHeal(Math.max(3, 6 - ctx.stacks))) {
        ctx.healPlayer(6 + (ctx.stacks - 1) * 3);
      }
      return {};
    },
  },

  // ---- LEGENDARY (4): build-defining cross-system artifacts ----
  {
    id: 'seismic_anvil',
    name: 'Seismic Anvil',
    description: 'Heavy upward launch (+175 Z). Enemies slam the ground for massive AoE shockwaves.',
    synergyHint: 'Turns Tempest Draw & Crescent waves into chain juggles',
    rarity: 'legendary',
    maxStacks: 3,
    tags: ['item', 'launch'],
    accentColor: '#fbbf24',
    modifyStatsFlat: (stats, stacks) => {
      stats.knockbackZ += 175 + (stacks - 1) * 50;
      stats.knockbackXY += 40;
    },
    onFire: (proj) => {
      proj.impactPopMode = true;
      if (!proj.tags.includes('launch')) proj.tags.push('launch');
    },
    onHit: (proj, enemy, ctx) => {
      const aoeDmg = Math.max(16, proj.damage * (0.72 + (ctx.stacks - 1) * 0.28));
      enemy.launchAoeDamage = Math.max(enemy.launchAoeDamage, aoeDmg);
      enemy.launchAoeRadius = Math.max(enemy.launchAoeRadius, 92 + (ctx.stacks - 1) * 22);
      return { overrideKnockbackZ: proj.knockbackZ };
    },
  },
  {
    id: 'chrono_hourglass',
    name: 'Chrono Hourglass',
    description: 'Casting either active ability resets weapon cooldown and fires a bonus echo volley.',
    synergyHint: 'Reduces all ability cooldowns by 12% per stack',
    rarity: 'legendary',
    maxStacks: 2,
    tags: ['item', 'ability', 'echo'],
    accentColor: '#fbbf24',
    modifyStatsMult: (stats, stacks) => {
      stats.abilityCooldownMult *= Math.pow(0.88, stacks);
    },
    onAbilityCast: (_slot, ctx) => {
      ctx.reduceWeaponCooldownRatio(1);
      ctx.spawnEchoAttack(0.85 + (ctx.stacks - 1) * 0.25);
    },
  },
  {
    id: 'twin_mirror',
    name: 'Twin Mirror',
    description: 'Every 4th attack fires a mirrored copy from the opposite angle.',
    synergyHint: 'Multiplies projectile count & Splitting/Ricochet chaos',
    rarity: 'legendary',
    maxStacks: 2,
    tags: ['item', 'echo'],
    accentColor: '#fbbf24',
    onFire: (proj, ctx) => {
      if (proj.isEcho || proj.isSplitChild || proj.isAbility || proj.swingIndex > 0) return;
      if (ctx.attackCounter % 4 !== 0) return;
      const mult = 0.78 + (ctx.stacks - 1) * 0.22;
      ctx.spawnMirrorAttack(Math.PI, mult);
    },
  },
  {
    id: 'phoenix_ember',
    name: 'Phoenix Ember',
    description: 'Lethal damage revives you at 45% HP with a purifying blast (90s recharge).',
    synergyHint: 'Reduces recharge by 18s per additional stack',
    rarity: 'legendary',
    maxStacks: 3,
    tags: ['item', 'defense', 'ember'],
    accentColor: '#fbbf24',
    modifyStatsFlat: (stats, stacks) => {
      stats.maxHpBonus += stacks * 15;
    },
  },
];

export const ITEM_MAP: Record<string, ItemDefinition> = Object.fromEntries(
  ITEMS.map((item) => [item.id, item]),
);

export function getItemDefinition(id: string): ItemDefinition | undefined {
  return ITEM_MAP[id];
}

export function isItemEligible(def: ItemDefinition, activeItems: ActiveUpgrade[]): boolean {
  const existing = activeItems.find((i) => i.id === def.id);
  if (existing && existing.stacks >= def.maxStacks) return false;
  return true;
}

/**
 * Escalating kill thresholds that spawn a World Chest.
 * Example sequence: 20, 50, 90, 140, 200, 270, 350, ...
 */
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
  // kill_threshold chest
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

  // Target rarity distribution based on the chest's tier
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
    // Guarantee slot 0 matches the chest rarity if an eligible item exists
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
    };
  });
}
