import { ITEM_MAP } from './items';
import { getSkillNode } from './skillTrees';
import type {
  ActiveUpgrade,
  DamageSource,
  Enemy,
  HudChoice,
  Projectile,
  WeaponId,
  WeaponStats,
  WeaponTag,
} from './types';

const pct = (v: number): string => `${Math.round(v * 1000) / 10}%`;

const ECHO_EVERY_N = 3;
const ECHO_DELAY = 0.25;
const ECHO_BASE_DMG = 0.7;
const ECHO_STACK_DMG = 0.18;

const VACUUM_AREA = 0.08;
const ORBIT_BASE_DUR = 0.45;
const ORBIT_STACK_DUR = 0.22;

const SPLIT_CHILD_DMG = 0.65;
const SPLIT_STACK_DMG = 0.1;

const PIERCE_PER_STACK = 4;
const PIERCE_SPEED = 0.25;
const PIERCE_DMG = 0.1;

const VOLLEY_EVERY_N = 2;
const VOLLEY_BASE_DMG = 0.72;
const VOLLEY_STACK_DMG = 0.12;

const EMBER_BASE_RAD = 84;
const EMBER_STACK_RAD = 24;
const EMBER_BASE_DMG = 0.65;
const EMBER_STACK_DMG = 0.25;

const TWIN_EVERY_N = 5;
const TWIN_BASE_DMG = 0.75;
const TWIN_STACK_DMG = 0.15;

const RUIN_CRIT_BONUS = 0.3;
const RUIN_BASE_RAD = 76;
const RUIN_STACK_RAD = 20;
const RUIN_BASE_DMG = 0.5;
const RUIN_STACK_DMG = 0.2;

export interface MutationHookContext {
  stacks: number;
  attackCounter: number;
  weaponDamage: number;
  damageSource: DamageSource;
  killDepth: number;
  spawnDelayedSlash: (opts: {
    delay: number;
    x: number;
    y: number;
    z: number;
    angle: number;
    damageMult: number;
    areaMult: number;
    isEcho: boolean;
  }) => void;
  spawnSplitChild: (parent: Projectile, angleOffset: number) => void;
  spawnVolleyArrow: (angleOffset: number, damageMult: number) => void;
  spawnEmberBurst: (x: number, y: number, radius: number, damage: number) => void;
  markEnemy: (enemy: Enemy, duration: number) => void;
  emitVacuumPulse: (x: number, y: number, z: number, radius: number) => void;
  playerX: number;
  playerY: number;
}

export interface MutationDefinition {
  id: string;
  name: string;
  description: string;
  weaponId?: WeaponId;
  maxStacks: number;
  tags: WeaponTag[];
  accentColor: string;
  incompatibleWith?: string[];
  abilityKnockbackSign?: number;
  abilityAccentColor?: number;
  modifyStatsFlat?: (stats: WeaponStats, stacks: number) => void;
  modifyStatsMult?: (stats: WeaponStats, stacks: number) => void;
  onFire?: (proj: Projectile, ctx: MutationHookContext) => void;
  onUpdate?: (proj: Projectile, dt: number, ctx: MutationHookContext) => void;
  onHit?: (proj: Projectile, enemy: Enemy, ctx: MutationHookContext) => { overrideKnockbackXY?: number; overrideKnockbackZ?: number };
  onKill?: (proj: Projectile | null, enemy: Enemy, ctx: MutationHookContext) => void;
  onExpire?: (proj: Projectile, ctx: MutationHookContext) => void;
}

export const MUTATION_REGISTRY = {
  // ---- KENSEI / KINETIC SLASH ----
  echo_form: {
    id: 'echo_form',
    name: 'Echo Form',
    description: `Every ${ECHO_EVERY_N}rd slash manifests a delayed shadow-slash ${ECHO_DELAY}s later for ${pct(ECHO_BASE_DMG)} damage (+${pct(ECHO_STACK_DMG)}/extra stack).`,
    weaponId: 'kinetic_slash',
    maxStacks: 3,
    tags: ['slash', 'echo'],
    accentColor: '#fb7185',
    onFire: (proj, ctx) => {
      if (proj.isEcho || proj.isSplitChild || proj.isAbility || proj.swingIndex > 0) return;
      if (ctx.attackCounter % ECHO_EVERY_N !== 0) return;
      const damageMult = ECHO_BASE_DMG + (ctx.stacks - 1) * ECHO_STACK_DMG;
      ctx.spawnDelayedSlash({
        delay: ECHO_DELAY,
        x: proj.x,
        y: proj.y,
        z: proj.z,
        angle: proj.baseAngle,
        damageMult,
        areaMult: 1.05,
        isEcho: true,
      });
    },
  },
  vacuum_cut: {
    id: 'vacuum_cut',
    name: 'Vacuum Cut',
    description: `+${pct(VACUUM_AREA)} area per stack. Reverses slash knockback into a violet pull vortex (also affects Tempest Draw).`,
    weaponId: 'kinetic_slash',
    maxStacks: 3,
    tags: ['slash', 'vacuum'],
    accentColor: '#a855f7',
    abilityKnockbackSign: -1,
    abilityAccentColor: 0xa855f7,
    modifyStatsMult: (stats, stacks) => {
      stats.area *= 1 + stacks * VACUUM_AREA;
    },
    onFire: (proj) => {
      proj.vacuumMode = true;
      proj.color = 0xa855f7;
      proj.coreColor = 0xf5d0fe;
      if (!proj.tags.includes('vacuum')) proj.tags.push('vacuum');
    },
    onHit: (proj, enemy, ctx) => {
      const pullStrength = -(Math.abs(proj.knockbackXY) * (0.95 + (ctx.stacks - 1) * 0.25));
      ctx.emitVacuumPulse(enemy.x, enemy.y, enemy.z + 18, 28 + ctx.stacks * 6);
      return { overrideKnockbackXY: pullStrength };
    },
  },
  orbiting_edge: {
    id: 'orbiting_edge',
    name: 'Orbiting Edge',
    description: `Slashes spiral around you (+${pct(ORBIT_BASE_DUR)} duration, +${pct(ORBIT_STACK_DUR)}/extra stack; +2 pierce, +1/extra stack). Excludes Splitting Wave.`,
    weaponId: 'kinetic_slash',
    maxStacks: 3,
    tags: ['slash', 'orbit'],
    accentColor: '#22d3ee',
    incompatibleWith: ['splitting_wave'],
    modifyStatsMult: (stats, stacks) => {
      stats.duration *= 1 + ORBIT_BASE_DUR + (stacks - 1) * ORBIT_STACK_DUR;
      stats.pierce += stacks + 1;
    },
    onFire: (proj, ctx) => {
      if (proj.isAbility) return;
      proj.orbitActive = true;
      proj.orbitAngle = proj.angle;
      proj.orbitRadius = 64 + proj.swingIndex * 18;
      proj.orbitSpeed = 7.4 + (ctx.stacks - 1) * 1.1;
      proj.orbitRadialSpeed = 165;
      if (!proj.tags.includes('orbit')) proj.tags.push('orbit');
    },
    onUpdate: (proj, dt, ctx) => {
      if (!proj.orbitActive) return;
      proj.orbitAngle += proj.orbitSpeed * dt;
      proj.orbitRadius += proj.orbitRadialSpeed * dt;
      const nx = ctx.playerX + Math.cos(proj.orbitAngle) * proj.orbitRadius;
      const ny = ctx.playerY + Math.sin(proj.orbitAngle) * proj.orbitRadius;
      proj.vx = (nx - proj.x) / Math.max(dt, 0.0001);
      proj.vy = (ny - proj.y) / Math.max(dt, 0.0001);
      proj.x = nx;
      proj.y = ny;
      proj.angle = proj.orbitAngle + Math.PI * 0.5;
    },
  },
  splitting_wave: {
    id: 'splitting_wave',
    name: 'Splitting Wave',
    description: `First hit splits the crescent into 2 angled waves at ${pct(SPLIT_CHILD_DMG)} damage (+${pct(SPLIT_STACK_DMG)} base damage/extra stack). Excludes Orbiting Edge.`,
    weaponId: 'kinetic_slash',
    maxStacks: 3,
    tags: ['slash', 'split'],
    accentColor: '#facc15',
    incompatibleWith: ['orbiting_edge'],
    modifyStatsMult: (stats, stacks) => {
      if (stacks > 1) {
        stats.damage *= 1 + (stacks - 1) * SPLIT_STACK_DMG;
      }
    },
    onHit: (proj, _enemy, ctx) => {
      if (proj.isSplitChild || proj.hasSplit || proj.isAbility) return {};
      proj.hasSplit = true;
      const spread = 0.52;
      ctx.spawnSplitChild(proj, -spread);
      ctx.spawnSplitChild(proj, spread);
      return {};
    },
  },

  // ---- YUMI / SPIRIT BOW ----
  ricochet_fletching: {
    id: 'ricochet_fletching',
    name: 'Ricochet Fletching',
    description: 'Arrows snap-ricochet to nearby unhit enemies (+2 bounces/stack). Excludes Piercing Gale.',
    weaponId: 'spirit_bow',
    maxStacks: 3,
    tags: ['arrow', 'ricochet'],
    accentColor: '#38bdf8',
    incompatibleWith: ['piercing_gale'],
    onFire: (proj, ctx) => {
      if (proj.isAbility) return;
      proj.ricochetLeft = ctx.stacks * 2;
      proj.pierceLeft = Math.max(proj.pierceLeft, 1 + proj.ricochetLeft);
      proj.color = 0x38bdf8;
      if (!proj.tags.includes('ricochet')) proj.tags.push('ricochet');
    },
  },
  piercing_gale: {
    id: 'piercing_gale',
    name: 'Piercing Gale',
    description: `Turns arrows into wind-lances (+${PIERCE_PER_STACK} pierce, +${pct(PIERCE_SPEED)} speed, +${pct(PIERCE_DMG)} damage per stack). Excludes Ricochet.`,
    weaponId: 'spirit_bow',
    maxStacks: 3,
    tags: ['arrow', 'pierce'],
    accentColor: '#67e8f9',
    incompatibleWith: ['ricochet_fletching'],
    modifyStatsFlat: (stats, stacks) => {
      stats.pierce += stacks * PIERCE_PER_STACK;
    },
    modifyStatsMult: (stats, stacks) => {
      stats.projectileSpeed *= 1 + stacks * PIERCE_SPEED;
      stats.damage *= 1 + stacks * PIERCE_DMG;
    },
    onFire: (proj) => {
      proj.color = 0x67e8f9;
      proj.coreColor = 0xffffff;
      if (!proj.tags.includes('pierce')) proj.tags.push('pierce');
    },
  },
  volley_fan: {
    id: 'volley_fan',
    name: 'Volley Fan',
    description: `Every ${VOLLEY_EVERY_N}nd bow shot unleashes an extra fan of 2 angled arrows (+1 pair/extra stack) at ${pct(VOLLEY_BASE_DMG)} damage (+${pct(VOLLEY_STACK_DMG)}/extra stack).`,
    weaponId: 'spirit_bow',
    maxStacks: 3,
    tags: ['arrow', 'volley'],
    accentColor: '#a3e635',
    onFire: (proj, ctx) => {
      if (proj.isEcho || proj.isSplitChild || proj.isAbility || proj.swingIndex > 0) return;
      if (ctx.attackCounter % VOLLEY_EVERY_N !== 0) return;
      const dmgMult = VOLLEY_BASE_DMG + (ctx.stacks - 1) * VOLLEY_STACK_DMG;
      for (let k = 1; k <= ctx.stacks; k++) {
        ctx.spawnVolleyArrow(-0.14 * k, dmgMult);
        ctx.spawnVolleyArrow(0.14 * k, dmgMult);
      }
    },
  },
  ember_tips: {
    id: 'ember_tips',
    name: 'Ember Tips',
    description: `Arrows ignite and detonate on expire or final pierce in an ${EMBER_BASE_RAD}px blast for ${pct(EMBER_BASE_DMG)} damage (+${pct(EMBER_STACK_DMG)}/+${EMBER_STACK_RAD}px per extra stack).`,
    weaponId: 'spirit_bow',
    maxStacks: 3,
    tags: ['arrow', 'ember'],
    accentColor: '#fb923c',
    onFire: (proj) => {
      proj.emberMode = true;
      proj.color = 0xf97316;
      proj.coreColor = 0xfef08a;
      if (!proj.tags.includes('ember')) proj.tags.push('ember');
    },
    onExpire: (proj, ctx) => {
      if (!proj.emberMode) return;
      const radius = EMBER_BASE_RAD + (ctx.stacks - 1) * EMBER_STACK_RAD;
      const dmg = Math.max(12, Math.round(proj.damage * (EMBER_BASE_DMG + (ctx.stacks - 1) * EMBER_STACK_DMG)));
      ctx.spawnEmberBurst(proj.x, proj.y, radius, dmg);
    },
  },

  // ---- UNIVERSAL ----
  twin_cadence: {
    id: 'twin_cadence',
    name: 'Twin Cadence',
    description: `Every ${TWIN_EVERY_N}th attack double-casts at ${pct(TWIN_BASE_DMG)} damage (+${pct(TWIN_STACK_DMG)}/extra stack).`,
    maxStacks: 3,
    tags: ['echo'],
    accentColor: '#e879f9',
    onFire: (proj, ctx) => {
      if (proj.isEcho || proj.isSplitChild || proj.isAbility || proj.swingIndex > 0) return;
      if (ctx.attackCounter % TWIN_EVERY_N !== 0) return;
      const damageMult = TWIN_BASE_DMG + (ctx.stacks - 1) * TWIN_STACK_DMG;
      ctx.spawnDelayedSlash({
        delay: 0.08,
        x: proj.x,
        y: proj.y,
        z: proj.z,
        angle: proj.baseAngle,
        damageMult,
        areaMult: 0.96,
        isEcho: true,
      });
    },
  },
  mark_of_ruin: {
    id: 'mark_of_ruin',
    name: 'Mark of Ruin',
    description: `Hits brand enemies with Ruin (+${pct(RUIN_CRIT_BONUS)} crit damage taken; pops in a ${RUIN_BASE_RAD}px blast for ${pct(RUIN_BASE_DMG)} damage on death, +${pct(RUIN_STACK_DMG)}/+${RUIN_STACK_RAD}px per extra stack).`,
    maxStacks: 3,
    tags: ['mark', 'crit'],
    accentColor: '#f43f5e',
    onHit: (_proj, enemy, ctx) => {
      ctx.markEnemy(enemy, 3.5 + ctx.stacks);
      return {};
    },
    onKill: (proj, enemy, ctx) => {
      if (enemy.markedTimer <= 0 || ctx.killDepth > 1 || ctx.damageSource === 'radial_burst') return;
      const rad = RUIN_BASE_RAD + (ctx.stacks - 1) * RUIN_STACK_RAD;
      const baseDmg = proj ? proj.damage : ctx.weaponDamage;
      const dmg = Math.max(10, Math.round(baseDmg * (RUIN_BASE_DMG + (ctx.stacks - 1) * RUIN_STACK_DMG)));
      ctx.spawnEmberBurst(enemy.x, enemy.y, rad, dmg);
    },
  },
} as const satisfies Record<string, MutationDefinition>;

export const MUTATIONS: MutationDefinition[] = Object.values(MUTATION_REGISTRY);

export const MUTATION_MAP: Record<string, MutationDefinition> = MUTATION_REGISTRY;

export function getMutationDefinition(id: string): MutationDefinition | undefined {
  return MUTATION_MAP[id];
}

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
  out.maxHpBonus = src.maxHpBonus;
  out.abilityCooldownMult = src.abilityCooldownMult;
  return out;
}

export function clampWeaponStats(stats: WeaponStats): WeaponStats {
  stats.damage = Math.max(1, stats.damage);
  stats.cooldown = Math.max(0.08, Math.min(2.5, stats.cooldown));
  stats.area = Math.max(0.5, Math.min(3.5, stats.area));
  stats.duration = Math.max(0.15, Math.min(2.8, stats.duration));
  stats.pierce = Math.max(1, Math.min(40, Math.floor(stats.pierce)));
  stats.critChance = Math.max(0, Math.min(0.95, stats.critChance));
  stats.critMultiplier = Math.max(1.2, Math.min(5, stats.critMultiplier));
  stats.projectileSpeed = Math.max(120, Math.min(2000, stats.projectileSpeed));
  stats.projectileCount = Math.max(1, Math.min(9, Math.floor(stats.projectileCount)));
  stats.moveSpeedMult = Math.max(0.6, Math.min(2.5, stats.moveSpeedMult));
  stats.magnetRadius = Math.max(60, Math.min(560, stats.magnetRadius));
  stats.damageReduction = Math.max(0, Math.min(0.6, stats.damageReduction));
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
  unlockedSkillIds: readonly string[],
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
  for (let i = 0; i < unlockedSkillIds.length; i++) {
    getSkillNode(unlockedSkillIds[i]!)?.modifyStatsFlat?.(out);
  }

  for (let i = 0; i < activeMutations.length; i++) {
    const entry = activeMutations[i]!;
    MUTATION_MAP[entry.id]?.modifyStatsMult?.(out, entry.stacks);
  }
  for (let i = 0; i < activeItems.length; i++) {
    const entry = activeItems[i]!;
    ITEM_MAP[entry.id]?.modifyStatsMult?.(out, entry.stacks);
  }
  for (let i = 0; i < unlockedSkillIds.length; i++) {
    getSkillNode(unlockedSkillIds[i]!)?.modifyStatsMult?.(out);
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
  unlockedSkillIds: string[] = [],
  passiveAttackRateBonus = 0,
  passiveMoveSpeedBonus = 0,
  passiveCritBonus = 0,
): WeaponStats {
  const out: WeaponStats = { ...base };
  resolvePermanentWeaponStatsInto(out, base, activeMutations, activeItems, unlockedSkillIds);
  return applyPassiveAndClampInto(
    out,
    out,
    passiveAttackRateBonus,
    passiveMoveSpeedBonus,
    passiveCritBonus,
  );
}

export function isMutationEligible(
  def: MutationDefinition,
  activeMutations: ActiveUpgrade[],
  weaponId: string,
): boolean {
  if (def.weaponId && def.weaponId !== weaponId) return false;

  const existing = activeMutations.find((u) => u.id === def.id);
  if (existing && existing.stacks >= def.maxStacks) return false;

  if (def.incompatibleWith) {
    for (const conflictId of def.incompatibleWith) {
      if (activeMutations.some((u) => u.id === conflictId && u.stacks > 0)) {
        return false;
      }
    }
  }

  return true;
}

export function rollMutationChoices(
  activeMutations: ActiveUpgrade[],
  weaponId: string,
  count: number,
  rng: () => number = Math.random,
): HudChoice[] {
  const eligible = MUTATIONS.filter((def) => isMutationEligible(def, activeMutations, weaponId));
  const pool = [...eligible];
  const picked: MutationDefinition[] = [];

  while (picked.length < count && pool.length > 0) {
    let totalWeight = 0;
    for (const def of pool) {
      const owned = activeMutations.some((u) => u.id === def.id);
      const sigBonus = def.weaponId === weaponId ? 1.35 : 0.9;
      totalWeight += (owned ? 1.0 : 2.1) * sigBonus;
    }
    let roll = rng() * totalWeight;
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      const def = pool[i]!;
      const owned = activeMutations.some((u) => u.id === def.id);
      const sigBonus = def.weaponId === weaponId ? 1.35 : 0.9;
      roll -= (owned ? 1.0 : 2.1) * sigBonus;
      if (roll <= 0) {
        idx = i;
        break;
      }
    }
    picked.push(pool.splice(idx, 1)[0]!);
  }

  return picked.map((def) => {
    const current = activeMutations.find((u) => u.id === def.id)?.stacks ?? 0;
    return {
      id: def.id,
      name: def.name,
      description: def.description,
      kind: 'mutation',
      isMutation: true,
      tags: [...def.tags],
      accentColor: def.accentColor,
      stacks: current,
      maxStacks: def.maxStacks,
    };
  });
}
