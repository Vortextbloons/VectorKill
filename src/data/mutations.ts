import { ITEM_MAP } from './items';
import { getSkillNode } from './skillTrees';
import type {
  ActiveUpgrade,
  Enemy,
  HudChoice,
  Projectile,
  WeaponStats,
  WeaponTag,
} from './types';

export interface MutationHookContext {
  stacks: number;
  attackCounter: number;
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
  /** If omitted, mutation is universal across all characters & weapons */
  weaponId?: string;
  maxStacks: number;
  tags: WeaponTag[];
  accentColor: string;
  incompatibleWith?: string[];
  modifyStatsFlat?: (stats: WeaponStats, stacks: number) => void;
  modifyStatsMult?: (stats: WeaponStats, stacks: number) => void;
  onFire?: (proj: Projectile, ctx: MutationHookContext) => void;
  onUpdate?: (proj: Projectile, dt: number, ctx: MutationHookContext) => void;
  onHit?: (proj: Projectile, enemy: Enemy, ctx: MutationHookContext) => { overrideKnockbackXY?: number; overrideKnockbackZ?: number };
  onKill?: (proj: Projectile, enemy: Enemy, ctx: MutationHookContext) => void;
  onExpire?: (proj: Projectile, ctx: MutationHookContext) => void;
}

export const MUTATIONS: MutationDefinition[] = [
  // ---- KENSEI / KINETIC SLASH MUTATIONS ----
  {
    id: 'echo_form',
    name: 'Echo Form',
    description: 'Every 3rd slash manifests a delayed shadow-slash 0.25s later for 70% damage.',
    weaponId: 'kinetic_slash',
    maxStacks: 3,
    tags: ['slash', 'echo'],
    accentColor: '#fb7185',
    onFire: (proj, ctx) => {
      if (proj.isEcho || proj.isSplitChild || proj.isAbility || proj.swingIndex > 0) return;
      if (ctx.attackCounter % 3 !== 0) return;
      const damageMult = 0.7 + (ctx.stacks - 1) * 0.18;
      ctx.spawnDelayedSlash({
        delay: 0.25,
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
  {
    id: 'vacuum_cut',
    name: 'Vacuum Cut',
    description: 'Reverses slash knockback into a violet pull vortex (also affects Tempest Draw).',
    weaponId: 'kinetic_slash',
    maxStacks: 3,
    tags: ['slash', 'vacuum'],
    accentColor: '#a855f7',
    modifyStatsMult: (stats, stacks) => {
      stats.area *= 1 + stacks * 0.08;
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
  {
    id: 'orbiting_edge',
    name: 'Orbiting Edge',
    description: 'Slashes spiral rapidly around you instead of flying straight. Excludes Splitting Wave.',
    weaponId: 'kinetic_slash',
    maxStacks: 3,
    tags: ['slash', 'orbit'],
    accentColor: '#22d3ee',
    incompatibleWith: ['splitting_wave'],
    modifyStatsMult: (stats, stacks) => {
      stats.duration *= 1.45 + (stacks - 1) * 0.22;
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
  {
    id: 'splitting_wave',
    name: 'Splitting Wave',
    description: 'First hit splits the crescent into 2 angled waves. Excludes Orbiting Edge.',
    weaponId: 'kinetic_slash',
    maxStacks: 3,
    tags: ['slash', 'split'],
    accentColor: '#facc15',
    incompatibleWith: ['orbiting_edge'],
    modifyStatsMult: (stats, stacks) => {
      if (stacks > 1) {
        stats.damage *= 1 + (stacks - 1) * 0.1;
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

  // ---- YUMI / SPIRIT BOW MUTATIONS ----
  {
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
  {
    id: 'piercing_gale',
    name: 'Piercing Gale',
    description: 'Turns arrows into hyper-fast wind-lances (+4 pierce, +25% speed). Excludes Ricochet.',
    weaponId: 'spirit_bow',
    maxStacks: 3,
    tags: ['arrow', 'pierce'],
    accentColor: '#67e8f9',
    incompatibleWith: ['ricochet_fletching'],
    modifyStatsFlat: (stats, stacks) => {
      stats.pierce += stacks * 4;
    },
    modifyStatsMult: (stats, stacks) => {
      stats.projectileSpeed *= 1 + stacks * 0.25;
      stats.damage *= 1 + stacks * 0.1;
    },
    onFire: (proj) => {
      proj.color = 0x67e8f9;
      proj.coreColor = 0xffffff;
      if (!proj.tags.includes('pierce')) proj.tags.push('pierce');
    },
  },
  {
    id: 'volley_fan',
    name: 'Volley Fan',
    description: 'Every 2nd bow shot unleashes an extra tight fan of 2 angled arrows (+1 pair/stack).',
    weaponId: 'spirit_bow',
    maxStacks: 3,
    tags: ['arrow', 'volley'],
    accentColor: '#a3e635',
    onFire: (proj, ctx) => {
      if (proj.isEcho || proj.isSplitChild || proj.isAbility || proj.swingIndex > 0) return;
      if (ctx.attackCounter % 2 !== 0) return;
      const dmgMult = 0.72 + (ctx.stacks - 1) * 0.12;
      for (let k = 1; k <= ctx.stacks; k++) {
        ctx.spawnVolleyArrow(-0.14 * k, dmgMult);
        ctx.spawnVolleyArrow(0.14 * k, dmgMult);
      }
    },
  },
  {
    id: 'ember_tips',
    name: 'Ember Tips',
    description: 'Arrows ignite with spirit fire and detonate on expire or final pierce.',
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
      const radius = 84 + (ctx.stacks - 1) * 24;
      const dmg = Math.max(12, Math.round(proj.damage * (0.65 + (ctx.stacks - 1) * 0.25)));
      ctx.spawnEmberBurst(proj.x, proj.y, radius, dmg);
    },
  },

  // ---- UNIVERSAL MUTATIONS (ALL CHARACTERS) ----
  {
    id: 'twin_cadence',
    name: 'Twin Cadence',
    description: 'Every 5th attack immediately double-casts at 75% damage (+15% per stack).',
    maxStacks: 3,
    tags: ['echo'],
    accentColor: '#e879f9',
    onFire: (proj, ctx) => {
      if (proj.isEcho || proj.isSplitChild || proj.isAbility || proj.swingIndex > 0) return;
      if (ctx.attackCounter % 5 !== 0) return;
      const damageMult = 0.75 + (ctx.stacks - 1) * 0.15;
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
  {
    id: 'mark_of_ruin',
    name: 'Mark of Ruin',
    description: 'Hits brand enemies with Ruin (+30% crit damage taken; pops in a blast on death).',
    maxStacks: 3,
    tags: ['mark', 'crit'],
    accentColor: '#f43f5e',
    onHit: (_proj, enemy, ctx) => {
      ctx.markEnemy(enemy, 3.5 + ctx.stacks);
      return {};
    },
    onKill: (proj, enemy, ctx) => {
      if (enemy.markedTimer <= 0) return;
      const rad = 76 + (ctx.stacks - 1) * 20;
      const dmg = Math.max(10, Math.round(proj.damage * (0.5 + (ctx.stacks - 1) * 0.2)));
      ctx.spawnEmberBurst(enemy.x, enemy.y, rad, dmg);
    },
  },
];

export const MUTATION_MAP: Record<string, MutationDefinition> = Object.fromEntries(
  MUTATIONS.map((m) => [m.id, m]),
);

export function getMutationDefinition(id: string): MutationDefinition | undefined {
  return MUTATION_MAP[id];
}

export function resolveWeaponStats(
  base: WeaponStats,
  activeMutations: ActiveUpgrade[],
  activeItems: ActiveUpgrade[] = [],
  unlockedSkillIds: string[] = [],
  passiveAttackRateBonus = 0,
  passiveMoveSpeedBonus = 0,
  passiveCritBonus = 0,
): WeaponStats {
  const stats: WeaponStats = { ...base };

  // Deterministic order: flat hooks first (Mutations -> Items -> Skill Tree)
  for (const entry of activeMutations) {
    MUTATION_MAP[entry.id]?.modifyStatsFlat?.(stats, entry.stacks);
  }
  for (const entry of activeItems) {
    ITEM_MAP[entry.id]?.modifyStatsFlat?.(stats, entry.stacks);
  }
  for (const skillId of unlockedSkillIds) {
    getSkillNode(skillId)?.modifyStatsFlat?.(stats);
  }

  // Then multiplier hooks (Mutations -> Items -> Skill Tree)
  for (const entry of activeMutations) {
    MUTATION_MAP[entry.id]?.modifyStatsMult?.(stats, entry.stacks);
  }
  for (const entry of activeItems) {
    ITEM_MAP[entry.id]?.modifyStatsMult?.(stats, entry.stacks);
  }
  for (const skillId of unlockedSkillIds) {
    getSkillNode(skillId)?.modifyStatsMult?.(stats);
  }

  // Apply character passive ramp (Momentum / Focus)
  if (passiveAttackRateBonus > 0) {
    stats.cooldown /= 1 + passiveAttackRateBonus;
  }
  if (passiveMoveSpeedBonus > 0) {
    stats.moveSpeedMult *= 1 + passiveMoveSpeedBonus;
  }
  if (passiveCritBonus > 0) {
    stats.critChance += passiveCritBonus;
  }

  // Safe simulation clamps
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
      // Slightly prefer character weapon mutations & unowned transforms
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
