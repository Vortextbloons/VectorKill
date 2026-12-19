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
  reduceCooldownRatio: (ratio: number) => void;
  emitCritSpark: (x: number, y: number, z: number) => void;
  emitVacuumPulse: (x: number, y: number, z: number, radius: number) => void;
  playerX: number;
  playerY: number;
}

export interface UpgradeDefinition {
  id: string;
  name: string;
  description: string;
  isMutation: boolean;
  weaponId?: string;
  maxStacks: number;
  tags: WeaponTag[];
  accentColor: string;
  incompatibleWith?: string[];
  /** Deterministic stat ordering: flat bonuses run first, multipliers second */
  modifyStatsFlat?: (stats: WeaponStats, stacks: number) => void;
  modifyStatsMult?: (stats: WeaponStats, stacks: number) => void;
  onFire?: (proj: Projectile, ctx: MutationHookContext) => void;
  onUpdate?: (proj: Projectile, dt: number, ctx: MutationHookContext) => void;
  onHit?: (proj: Projectile, enemy: Enemy, ctx: MutationHookContext) => { overrideKnockbackXY?: number; overrideKnockbackZ?: number };
  onKill?: (proj: Projectile, enemy: Enemy, ctx: MutationHookContext) => void;
  onExpire?: (proj: Projectile, ctx: MutationHookContext) => void;
}

export const MUTATIONS: UpgradeDefinition[] = [
  {
    id: 'echo_form',
    name: 'Echo Form',
    description: 'Every 3rd slash manifests a delayed shadow-slash 0.25s later for 70% damage.',
    isMutation: true,
    weaponId: 'kinetic_slash',
    maxStacks: 3,
    tags: ['slash', 'echo'],
    accentColor: '#fb7185',
    onFire: (proj, ctx) => {
      if (proj.isEcho || proj.isSplitChild || proj.swingIndex > 0) return;
      if (ctx.attackCounter % 3 !== 0) return;
      // Stack adds bonus damage potency on the echo slash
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
    description: 'Reverses slash knockback to pull enemies inward and tints waves violet.',
    isMutation: true,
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
    description: 'Slashes spiral rapidly around Kensei instead of flying straight. Incompatible with Splitting Wave.',
    isMutation: true,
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
    description: 'First hit splits the crescent into 2 smaller angled waves. Incompatible with Orbiting Edge.',
    isMutation: true,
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
      if (proj.isSplitChild || proj.hasSplit) return {};
      proj.hasSplit = true;
      const spread = 0.52;
      ctx.spawnSplitChild(proj, -spread);
      ctx.spawnSplitChild(proj, spread);
      return {};
    },
  },
  {
    id: 'impact_pop',
    name: 'Impact Pop',
    description: 'Adds heavy upward launch. Enemies slam the ground for AoE shockwave damage on landing.',
    isMutation: true,
    weaponId: 'kinetic_slash',
    maxStacks: 3,
    tags: ['slash', 'launch'],
    accentColor: '#f97316',
    modifyStatsFlat: (stats, stacks) => {
      stats.knockbackZ += 185 + (stacks - 1) * 55;
      stats.knockbackXY += 45;
    },
    onFire: (proj) => {
      proj.impactPopMode = true;
      if (!proj.tags.includes('launch')) proj.tags.push('launch');
    },
    onHit: (proj, enemy, ctx) => {
      const aoeDmg = Math.max(10, proj.damage * (0.55 + (ctx.stacks - 1) * 0.25));
      enemy.launchAoeDamage = Math.max(enemy.launchAoeDamage, aoeDmg);
      enemy.launchAoeRadius = Math.max(enemy.launchAoeRadius, 82 + (ctx.stacks - 1) * 18);
      return { overrideKnockbackZ: proj.knockbackZ };
    },
  },
  {
    id: 'execution_surge',
    name: 'Execution Surge',
    description: 'Kills cut remaining slash cooldown by 15% and unleash crisp crit sparks.',
    isMutation: true,
    weaponId: 'kinetic_slash',
    maxStacks: 3,
    tags: ['slash', 'crit'],
    accentColor: '#fef08a',
    modifyStatsFlat: (stats, stacks) => {
      stats.critChance += 0.08 * stacks;
    },
    onKill: (_proj, enemy, ctx) => {
      const reduction = Math.min(0.45, 0.15 + (ctx.stacks - 1) * 0.06);
      ctx.reduceCooldownRatio(reduction);
      ctx.emitCritSpark(enemy.x, enemy.y, enemy.z + 24);
    },
  },
];

export const STAT_TUNERS: UpgradeDefinition[] = [
  {
    id: 'edge_weight',
    name: 'Edge Weight',
    description: '+22% slash damage and +10% knockback force.',
    isMutation: false,
    maxStacks: 5,
    tags: ['slash'],
    accentColor: '#fb923c',
    modifyStatsFlat: (stats, stacks) => {
      stats.damage += stacks * 2;
    },
    modifyStatsMult: (stats, stacks) => {
      stats.damage *= 1 + stacks * 0.22;
      stats.knockbackXY *= 1 + stacks * 0.1;
    },
  },
  {
    id: 'tempo',
    name: 'Tempo',
    description: '+15% attack rate (shorter cooldown) and +10% wave speed.',
    isMutation: false,
    maxStacks: 5,
    tags: ['slash'],
    accentColor: '#38bdf8',
    modifyStatsMult: (stats, stacks) => {
      stats.cooldown /= 1 + stacks * 0.15;
      stats.projectileSpeed *= 1 + stacks * 0.1;
    },
  },
  {
    id: 'wide_arc',
    name: 'Wide Arc',
    description: '+18% slash area and +1 pierce.',
    isMutation: false,
    maxStacks: 5,
    tags: ['slash'],
    accentColor: '#34d399',
    modifyStatsFlat: (stats, stacks) => {
      stats.pierce += stacks;
    },
    modifyStatsMult: (stats, stacks) => {
      stats.area *= 1 + stacks * 0.18;
    },
  },
  {
    id: 'stride',
    name: 'Stride',
    description: '+9% move speed and +28px XP magnet radius.',
    isMutation: false,
    maxStacks: 5,
    tags: ['melee'],
    accentColor: '#818cf8',
    modifyStatsFlat: (stats, stacks) => {
      stats.magnetRadius += stacks * 28;
    },
    modifyStatsMult: (stats, stacks) => {
      stats.moveSpeedMult *= 1 + stacks * 0.09;
    },
  },
];

export const ALL_UPGRADES: UpgradeDefinition[] = [...MUTATIONS, ...STAT_TUNERS];

export const UPGRADE_MAP: Record<string, UpgradeDefinition> = Object.fromEntries(
  ALL_UPGRADES.map((u) => [u.id, u]),
);

export function getUpgradeDefinition(id: string): UpgradeDefinition | undefined {
  return UPGRADE_MAP[id];
}

export function resolveWeaponStats(
  base: WeaponStats,
  activeUpgrades: ActiveUpgrade[],
  momentumAttackRateBonus = 0,
  momentumMoveSpeedBonus = 0,
): WeaponStats {
  const stats: WeaponStats = { ...base };

  // Deterministic order: flat hooks first
  for (const entry of activeUpgrades) {
    const def = UPGRADE_MAP[entry.id];
    if (def?.modifyStatsFlat) {
      def.modifyStatsFlat(stats, entry.stacks);
    }
  }

  // Then multiplier hooks
  for (const entry of activeUpgrades) {
    const def = UPGRADE_MAP[entry.id];
    if (def?.modifyStatsMult) {
      def.modifyStatsMult(stats, entry.stacks);
    }
  }

  // Apply Kensei Momentum passive ramp
  if (momentumAttackRateBonus > 0) {
    stats.cooldown /= 1 + momentumAttackRateBonus;
  }
  if (momentumMoveSpeedBonus > 0) {
    stats.moveSpeedMult *= 1 + momentumMoveSpeedBonus;
  }

  // Clamp safe simulation bounds
  stats.damage = Math.max(1, stats.damage);
  stats.cooldown = Math.max(0.08, Math.min(2.5, stats.cooldown));
  stats.area = Math.max(0.5, Math.min(3.5, stats.area));
  stats.duration = Math.max(0.15, Math.min(2.8, stats.duration));
  stats.pierce = Math.max(1, Math.min(40, Math.floor(stats.pierce)));
  stats.critChance = Math.max(0, Math.min(0.95, stats.critChance));
  stats.projectileSpeed = Math.max(120, Math.min(1800, stats.projectileSpeed));
  stats.moveSpeedMult = Math.max(0.6, Math.min(2.4, stats.moveSpeedMult));
  stats.magnetRadius = Math.max(60, Math.min(520, stats.magnetRadius));

  return stats;
}

export function isUpgradeEligible(
  def: UpgradeDefinition,
  activeUpgrades: ActiveUpgrade[],
  weaponId: string,
  mutationsOnly: boolean,
): boolean {
  if (mutationsOnly && !def.isMutation) return false;
  if (def.weaponId && def.weaponId !== weaponId) return false;

  const existing = activeUpgrades.find((u) => u.id === def.id);
  if (existing && existing.stacks >= def.maxStacks) return false;

  if (def.incompatibleWith) {
    for (const conflictId of def.incompatibleWith) {
      if (activeUpgrades.some((u) => u.id === conflictId && u.stacks > 0)) {
        return false;
      }
    }
  }

  return true;
}

export function rollUpgradeChoices(
  activeUpgrades: ActiveUpgrade[],
  weaponId: string,
  count: number,
  mutationsOnly: boolean,
  rng: () => number = Math.random,
): HudChoice[] {
  const eligible = ALL_UPGRADES.filter((def) =>
    isUpgradeEligible(def, activeUpgrades, weaponId, mutationsOnly),
  );

  // Favor new mutations slightly on early non-chest level ups so players see builds transform fast
  const pool = [...eligible];
  const picked: UpgradeDefinition[] = [];

  while (picked.length < count && pool.length > 0) {
    let totalWeight = 0;
    for (const def of pool) {
      const owned = activeUpgrades.some((u) => u.id === def.id);
      const w = mutationsOnly ? (owned ? 1 : 2.2) : def.isMutation ? (owned ? 1.4 : 2.1) : 1.3;
      totalWeight += w;
    }
    let roll = rng() * totalWeight;
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      const def = pool[i]!;
      const owned = activeUpgrades.some((u) => u.id === def.id);
      const w = mutationsOnly ? (owned ? 1 : 2.2) : def.isMutation ? (owned ? 1.4 : 2.1) : 1.3;
      roll -= w;
      if (roll <= 0) {
        idx = i;
        break;
      }
    }
    const chosen = pool.splice(idx, 1)[0]!;
    picked.push(chosen);
  }

  return picked.map((def) => {
    const current = activeUpgrades.find((u) => u.id === def.id)?.stacks ?? 0;
    return {
      id: def.id,
      name: def.name,
      description: def.description,
      isMutation: def.isMutation,
      tags: [...def.tags],
      accentColor: def.accentColor,
      stacks: current,
      maxStacks: def.maxStacks,
    };
  });
}
