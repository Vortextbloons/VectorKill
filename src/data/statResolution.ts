import { ITEM_MAP } from './items';
import { MUTATION_MAP } from './mutations';
import { getSkillNode } from './skillTrees';
import type { ActiveUpgrade, WeaponStats } from './types';

export function copyWeaponStatsInto(out: WeaponStats, src: WeaponStats): WeaponStats {
  out.damage = src.damage;
  out.cooldown = src.cooldown;
  out.range = src.range;
  out.projectileSpeed = src.projectileSpeed;
  out.projectileCount = src.projectileCount;
  out.spreadAngle = src.spreadAngle;
  out.area = src.area;
  out.duration = src.duration;
  out.pierce = src.pierce;
  out.knockbackXY = src.knockbackXY;
  out.knockbackZ = src.knockbackZ;
  out.critChance = src.critChance;
  out.critMultiplier = src.critMultiplier;
  out.magnetRadius = src.magnetRadius;
  out.moveSpeedMult = src.moveSpeedMult;
  out.damageReduction = src.damageReduction;
  out.displacementResist = src.displacementResist;
  out.maxHpBonus = src.maxHpBonus;
  out.abilityCooldownMult = src.abilityCooldownMult;
  return out;
}

export function clampWeaponStats(stats: WeaponStats): WeaponStats {
  stats.damage = Math.max(1, stats.damage);
  stats.cooldown = Math.max(0.04, Math.min(2.5, stats.cooldown));
  stats.area = Math.max(0.5, Math.min(3.5, stats.area));
  stats.duration = Math.max(0.15, Math.min(2.8, stats.duration));
  stats.pierce = Math.max(1, Math.min(40, Math.floor(stats.pierce)));
  // Crit tiers scale infinitely: chance is only floored at 0, never capped above.
  stats.critChance = Math.max(0, stats.critChance);
  stats.critMultiplier = Math.max(1.2, Math.min(5, stats.critMultiplier));
  stats.projectileSpeed = Math.max(120, Math.min(2000, stats.projectileSpeed));
  stats.projectileCount = Math.max(1, Math.min(9, Math.floor(stats.projectileCount)));
  stats.moveSpeedMult = Math.max(0.6, Math.min(2.5, stats.moveSpeedMult));
  stats.magnetRadius = Math.max(60, Math.min(560, stats.magnetRadius));
  stats.damageReduction = Math.max(0, Math.min(0.6, stats.damageReduction));
  stats.displacementResist = Math.max(0, Math.min(0.9, stats.displacementResist));
  stats.abilityCooldownMult = Math.max(0.35, Math.min(1.5, stats.abilityCooldownMult));
  return stats;
}

/**
 * Resolves permanent run modifiers (Mutations -> Items -> Skill Tree) into `out` without allocating.
 */
export function resolvePermanentWeaponStatsInto(
  out: WeaponStats,
  base: WeaponStats,
  activeMutations: readonly ActiveUpgrade[],
  activeItems: readonly ActiveUpgrade[],
  skillRanks: Readonly<Record<string, number>>,
): WeaponStats {
  copyWeaponStatsInto(out, base);

  for (let i = 0; i < activeMutations.length; i++) {
    const entry = activeMutations[i]!;
    MUTATION_MAP[entry.id]?.modifyStatsFlat?.(out, entry.stacks);
  }
  for (let i = 0; i < activeItems.length; i++) {
    const entry = activeItems[i]!;
    ITEM_MAP[entry.id]?.modifyStatsFlat?.(out, entry.stacks);
  }
  for (const id in skillRanks) {
    const rank = skillRanks[id] ?? 0;
    if (rank > 0) getSkillNode(id)?.modifyStatsFlat?.(out, rank);
  }

  for (let i = 0; i < activeMutations.length; i++) {
    const entry = activeMutations[i]!;
    MUTATION_MAP[entry.id]?.modifyStatsMult?.(out, entry.stacks);
  }
  for (let i = 0; i < activeItems.length; i++) {
    const entry = activeItems[i]!;
    ITEM_MAP[entry.id]?.modifyStatsMult?.(out, entry.stacks);
  }
  for (const id in skillRanks) {
    const rank = skillRanks[id] ?? 0;
    if (rank > 0) getSkillNode(id)?.modifyStatsMult?.(out, rank);
  }

  return out;
}

/**
 * Applies dynamic passive bonuses on top of permanent stats into `out` without allocating.
 */
export function applyPassiveAndClampInto(
  out: WeaponStats,
  permanent: WeaponStats,
  passiveAttackRateBonus = 0,
  passiveMoveSpeedBonus = 0,
  passiveCritBonus = 0,
): WeaponStats {
  copyWeaponStatsInto(out, permanent);
  if (passiveAttackRateBonus > 0) {
    out.cooldown /= 1 + passiveAttackRateBonus;
  }
  if (passiveMoveSpeedBonus > 0) {
    out.moveSpeedMult *= 1 + passiveMoveSpeedBonus;
  }
  if (passiveCritBonus > 0) {
    out.critChance += passiveCritBonus;
  }
  return clampWeaponStats(out);
}

/**
 * Full stat resolution helper (kept for tests and one-off lookups).
 */
export function resolveWeaponStats(
  base: WeaponStats,
  activeMutations: ActiveUpgrade[],
  activeItems: ActiveUpgrade[] = [],
  skillRanks: Readonly<Record<string, number>> = {},
  passiveAttackRateBonus = 0,
  passiveMoveSpeedBonus = 0,
  passiveCritBonus = 0,
): WeaponStats {
  const out: WeaponStats = { ...base };
  resolvePermanentWeaponStatsInto(out, base, activeMutations, activeItems, skillRanks);
  return applyPassiveAndClampInto(
    out,
    out,
    passiveAttackRateBonus,
    passiveMoveSpeedBonus,
    passiveCritBonus,
  );
}
