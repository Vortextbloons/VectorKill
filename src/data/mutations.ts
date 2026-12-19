import { ITEM_MAP } from './items';
import { getSkillNode } from './skillTrees';
import type {
  AbilityParams,
  ActiveUpgrade,
  DamageSource,
  Enemy,
  HudChoice,
  PassiveParams,
  Projectile,
  WeaponId,
  WeaponStats,
  WeaponTag,
} from './types';

const pct = (v: number): string => `${Math.round(v * 1000) / 10}%`;

// Rebalanced tuning constants: mutations shift playstyles with real tradeoffs
// instead of multiplying free DPS unconditionally.
const ECHO_EVERY_N = 4;
const ECHO_DELAY = 0.28;
const ECHO_BASE_DMG = 0.48;
const ECHO_STACK_DMG = 0.12;
const ECHO_CD_PENALTY = 1.06;

const VACUUM_AREA = 0.08;
const VACUUM_SPEED_PENALTY = 0.88;

const ORBIT_BASE_DUR = 0.26;
const ORBIT_STACK_DUR = 0.14;
const ORBIT_DMG_PENALTY = 0.82;

const SPLIT_CHILD_DMG = 0.42;
const SPLIT_STACK_DMG = 0.08;
const SPLIT_AREA_PENALTY = 0.9;

const RAZOR_AREA = 0.24;
const RAZOR_DMG = 0.2;
const RAZOR_DUR_PENALTY = 0.78;
const RAZOR_SPEED_PENALTY = 0.86;

const FROST_DMG_PENALTY = 0.9;
const FROST_SLOW_DUR = 2.2;
const FROST_BASE_RAD = 72;
const FROST_STACK_RAD = 18;
const FROST_BASE_DMG = 0.45;
const FROST_STACK_DMG = 0.15;

const CROSS_EVERY_N = 3;
const CROSS_BASE_DMG = 0.46;
const CROSS_STACK_DMG = 0.12;
const CROSS_CD_PENALTY = 1.08;

const RICOCHET_SPEED_PENALTY = 0.92;

const PIERCE_PER_STACK = 2;
const PIERCE_SPEED = 0.14;
const PIERCE_CD_PENALTY = 1.08;

const VOLLEY_EVERY_N = 3;
const VOLLEY_BASE_DMG = 0.42;
const VOLLEY_STACK_DMG = 0.08;
const VOLLEY_CD_PENALTY = 1.12;

const EMBER_BASE_RAD = 62;
const EMBER_STACK_RAD = 16;
const EMBER_BASE_DMG = 0.42;
const EMBER_STACK_DMG = 0.12;
const EMBER_SPEED_PENALTY = 0.88;

const SIEGE_DMG = 0.36;
const SIEGE_KB = 0.55;
const SIEGE_CD_PENALTY = 1.24;
const SIEGE_SPEED_PENALTY = 0.8;

const BINDING_DMG_PENALTY = 0.86;
const BINDING_SLOW_DUR = 2.0;

const PRISM_DMG_PENALTY = 0.9;
const PRISM_BASE_MULT = 0.48;
const PRISM_STACK_MULT = 0.14;

const TWIN_EVERY_N = 6;
const TWIN_BASE_DMG = 0.52;
const TWIN_STACK_DMG = 0.12;
const TWIN_CD_PENALTY = 1.06;

const RUIN_CRIT_BONUS = 0.18;
const RUIN_BASE_RAD = 58;
const RUIN_STACK_RAD = 16;
const RUIN_BASE_DMG = 0.38;
const RUIN_STACK_DMG = 0.12;
const RUIN_CD_PENALTY = 1.05;

const FRENZY_RATE = 0.16;
const FRENZY_MOVE = 0.08;
const FRENZY_DMG_PENALTY = 0.85;
const FRENZY_HP_PENALTY = 10;

export const EXEC_LOW_BONUS_BASE = 0.4;
export const EXEC_LOW_BONUS_STACK = 0.18;
export const EXEC_HIGH_PENALTY = 0.86;
export const RUIN_MARK_CRIT_BONUS = RUIN_CRIT_BONUS;

export interface MutationHookContext {
  stacks: number;
  attackCounter: number;
  isCrit: boolean;
  damageDealt: number;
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
  spawnSplitChild: (parent: Projectile, angleOffset: number, damageMult?: number) => void;
  spawnVolleyArrow: (angleOffset: number, damageMult: number) => void;
  spawnEmberBurst: (x: number, y: number, radius: number, damage: number) => void;
  spawnFrostBurst: (x: number, y: number, radius: number, damage: number, excludeId: number) => void;
  spawnCrossCut: (parent: Projectile, x: number, y: number, damageMult: number) => void;
  spawnPrismShard: (x: number, y: number, z: number, excludeId: number, damage: number) => void;
  applySlow: (enemy: Enemy, duration: number) => void;
  markEnemy: (enemy: Enemy, duration: number) => void;
  emitVacuumPulse: (x: number, y: number, z: number, radius: number) => void;
  playerX: number;
  playerY: number;
}

export interface MutationDefinition {
  id: string;
  name: string;
  description: string;
  downside?: string;
  locksOut?: string;
  category?: 'weapon' | 'passive' | 'ability' | 'universal';
  slotBadge?: string;
  characterId?: string;
  weaponId?: WeaponId;
  maxStacks: number;
  tags: WeaponTag[];
  accentColor: string;
  incompatibleWith?: string[];
  abilityKnockbackSign?: number;
  abilityAccentColor?: number;
  /** Optional damage multiplier hook evaluated in DamageSystem based on target HP ratio */
  getDamageMult?: (enemy: Enemy, stacks: number) => number;
  modifyStatsFlat?: (stats: WeaponStats, stacks: number) => void;
  modifyStatsMult?: (stats: WeaponStats, stacks: number) => void;
  modifyPassive?: (params: PassiveParams, stacks: number) => void;
  modifyAbility?: (abilityId: string, params: AbilityParams, stacks: number) => void;
  onFire?: (proj: Projectile, ctx: MutationHookContext) => void;
  onUpdate?: (proj: Projectile, dt: number, ctx: MutationHookContext) => void;
  onHit?: (proj: Projectile, enemy: Enemy, ctx: MutationHookContext) => { overrideKnockbackXY?: number; overrideKnockbackZ?: number };
  onKill?: (proj: Projectile | null, enemy: Enemy, ctx: MutationHookContext) => void;
  onExpire?: (proj: Projectile, ctx: MutationHookContext) => void;
}

export const MUTATION_REGISTRY = {
  // ---- KENSEI / KINETIC SLASH (7) ----
  echo_form: {
    id: 'echo_form',
    name: 'Echo Form',
    description: `Every ${ECHO_EVERY_N}th slash repeats shortly after as a shadow slash for ${pct(ECHO_BASE_DMG)} damage. Higher ranks boost the echo damage.`,
    downside: `Attacks ${pct(ECHO_CD_PENALTY - 1)} slower.`,
    weaponId: 'kinetic_slash',
    maxStacks: 3,
    tags: ['slash', 'echo'],
    accentColor: '#fb7185',
    modifyStatsMult: (stats) => {
      stats.cooldown *= ECHO_CD_PENALTY;
    },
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
        areaMult: 1.02,
        isEcho: true,
      });
    },
  },
  vacuum_cut: {
    id: 'vacuum_cut',
    name: 'Vacuum Cut',
    description: `Slashes and Tempest Draw pull enemies inward instead of pushing them back, and grow ${pct(VACUUM_AREA)} wider per rank.`,
    downside: `Slash waves travel ${pct(1 - VACUUM_SPEED_PENALTY)} slower.`,
    weaponId: 'kinetic_slash',
    maxStacks: 3,
    tags: ['slash', 'vacuum'],
    accentColor: '#a855f7',
    abilityKnockbackSign: -1,
    abilityAccentColor: 0xa855f7,
    modifyStatsMult: (stats, stacks) => {
      stats.area *= 1 + stacks * VACUUM_AREA;
      stats.projectileSpeed *= VACUUM_SPEED_PENALTY;
    },
    onFire: (proj) => {
      proj.vacuumMode = true;
      proj.color = 0xa855f7;
      proj.coreColor = 0xf5d0fe;
      if (!proj.tags.includes('vacuum')) proj.tags.push('vacuum');
    },
    onHit: (proj, enemy, ctx) => {
      const pullStrength = -(Math.abs(proj.knockbackXY) * (0.85 + (ctx.stacks - 1) * 0.2));
      ctx.emitVacuumPulse(enemy.x, enemy.y, enemy.z + 18, 26 + ctx.stacks * 6);
      return { overrideKnockbackXY: pullStrength };
    },
  },
  orbiting_edge: {
    id: 'orbiting_edge',
    name: 'Orbiting Edge',
    description: `Slashes spin around you like orbiting blades instead of flying straight. Lasts longer and hits more enemies per rank.`,
    downside: `Deals ${pct(1 - ORBIT_DMG_PENALTY)} less damage.`,
    locksOut: 'Splitting Wave',
    weaponId: 'kinetic_slash',
    maxStacks: 3,
    tags: ['slash', 'orbit'],
    accentColor: '#22d3ee',
    incompatibleWith: ['splitting_wave'],
    modifyStatsFlat: (stats, stacks) => {
      stats.pierce += stacks;
    },
    modifyStatsMult: (stats, stacks) => {
      stats.duration *= 1 + ORBIT_BASE_DUR + (stacks - 1) * ORBIT_STACK_DUR;
      stats.damage *= ORBIT_DMG_PENALTY;
    },
    onFire: (proj, ctx) => {
      if (proj.isAbility) return;
      proj.orbitActive = true;
      proj.orbitAngle = proj.angle;
      proj.orbitRadius = 56 + proj.swingIndex * 16;
      proj.orbitSpeed = 7.2 + (ctx.stacks - 1) * 1.0;
      proj.orbitRadialSpeed = 140;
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
    description: `Hitting an enemy splits your slash into 2 smaller angled waves for ${pct(SPLIT_CHILD_DMG)} damage. Higher ranks hit harder.`,
    downside: `Slashes are ${pct(1 - SPLIT_AREA_PENALTY)} smaller per rank.`,
    locksOut: 'Orbiting Edge',
    weaponId: 'kinetic_slash',
    maxStacks: 3,
    tags: ['slash', 'split'],
    accentColor: '#facc15',
    incompatibleWith: ['orbiting_edge'],
    modifyStatsMult: (stats, stacks) => {
      stats.area *= Math.pow(SPLIT_AREA_PENALTY, stacks);
    },
    onHit: (proj, _enemy, ctx) => {
      if (proj.isSplitChild || proj.hasSplit || proj.isAbility) return {};
      proj.hasSplit = true;
      const spread = 0.52;
      const childMult = SPLIT_CHILD_DMG + (ctx.stacks - 1) * SPLIT_STACK_DMG;
      ctx.spawnSplitChild(proj, -spread, childMult);
      ctx.spawnSplitChild(proj, spread, childMult);
      return {};
    },
  },
  razor_arc: {
    id: 'razor_arc',
    name: 'Razor Arc',
    description: `Makes every slash ${pct(RAZOR_AREA)} wider and ${pct(RAZOR_DMG)} stronger per rank for heavier close-range hits.`,
    downside: `Waves fade ${pct(1 - RAZOR_DUR_PENALTY)} sooner and travel ${pct(1 - RAZOR_SPEED_PENALTY)} slower.`,
    weaponId: 'kinetic_slash',
    maxStacks: 3,
    tags: ['slash'],
    accentColor: '#38bdf8',
    modifyStatsMult: (stats, stacks) => {
      stats.area *= 1 + RAZOR_AREA * stacks;
      stats.damage *= 1 + RAZOR_DMG * stacks;
      stats.duration *= RAZOR_DUR_PENALTY;
      stats.projectileSpeed *= RAZOR_SPEED_PENALTY;
    },
  },
  frost_edge: {
    id: 'frost_edge',
    name: 'Frost Edge',
    description: `Slashes chill and slow enemies. Chilled enemies shatter into an icy blast when killed. Higher ranks grow the blast and damage.`,
    downside: `Deals ${pct(1 - FROST_DMG_PENALTY)} less base damage.`,
    weaponId: 'kinetic_slash',
    maxStacks: 3,
    tags: ['slash'],
    accentColor: '#67e8f9',
    modifyStatsMult: (stats) => {
      stats.damage *= FROST_DMG_PENALTY;
    },
    onFire: (proj) => {
      proj.frostMode = true;
      proj.color = 0x67e8f9;
      proj.coreColor = 0xf0f9ff;
    },
    onHit: (_proj, enemy, ctx) => {
      ctx.applySlow(enemy, FROST_SLOW_DUR + (ctx.stacks - 1) * 0.4);
      return {};
    },
    onKill: (proj, enemy, ctx) => {
      if (enemy.slowTimer <= 0 || ctx.killDepth > 1 || ctx.damageSource === 'radial_burst') return;
      const rad = FROST_BASE_RAD + (ctx.stacks - 1) * FROST_STACK_RAD;
      const baseDmg = proj ? proj.damage : ctx.weaponDamage;
      const dmg = Math.max(10, Math.round(baseDmg * (FROST_BASE_DMG + (ctx.stacks - 1) * FROST_STACK_DMG)));
      ctx.spawnFrostBurst(enemy.x, enemy.y, rad, dmg, enemy.id);
    },
  },
  cross_cut: {
    id: 'cross_cut',
    name: 'Cross Cut',
    description: `Every ${CROSS_EVERY_N}rd slash bursts two sideways blades from the first enemy hit for ${pct(CROSS_BASE_DMG)} damage. Higher ranks hit harder.`,
    downside: `Attacks ${pct(CROSS_CD_PENALTY - 1)} slower.`,
    weaponId: 'kinetic_slash',
    maxStacks: 3,
    tags: ['slash', 'split'],
    accentColor: '#f472b6',
    modifyStatsMult: (stats) => {
      stats.cooldown *= CROSS_CD_PENALTY;
    },
    onHit: (proj, enemy, ctx) => {
      if (proj.isSplitChild || proj.hasSplit || proj.isAbility) return {};
      if (ctx.attackCounter % CROSS_EVERY_N !== 0) return {};
      proj.hasSplit = true;
      const mult = CROSS_BASE_DMG + (ctx.stacks - 1) * CROSS_STACK_DMG;
      ctx.spawnCrossCut(proj, enemy.x, enemy.y, mult);
      return {};
    },
  },

  // ---- YUMI / SPIRIT BOW (7) ----
  ricochet_fletching: {
    id: 'ricochet_fletching',
    name: 'Ricochet Fletching',
    description: `Arrows bounce to nearby enemies after hitting a target. Each rank adds +1 bounce.`,
    downside: `Arrows fly ${pct(1 - RICOCHET_SPEED_PENALTY)} slower.`,
    locksOut: 'Piercing Gale',
    weaponId: 'spirit_bow',
    maxStacks: 3,
    tags: ['arrow', 'ricochet'],
    accentColor: '#38bdf8',
    incompatibleWith: ['piercing_gale'],
    modifyStatsMult: (stats) => {
      stats.projectileSpeed *= RICOCHET_SPEED_PENALTY;
    },
    onFire: (proj, ctx) => {
      if (proj.isAbility) return;
      proj.ricochetLeft = ctx.stacks;
      proj.pierceLeft = Math.max(proj.pierceLeft, 1 + proj.ricochetLeft);
      proj.color = 0x38bdf8;
      if (!proj.tags.includes('ricochet')) proj.tags.push('ricochet');
    },
  },
  piercing_gale: {
    id: 'piercing_gale',
    name: 'Piercing Gale',
    description: `Turns arrows into fast wind lances that pass through +${PIERCE_PER_STACK} extra enemies and fly ${pct(PIERCE_SPEED)} faster per rank.`,
    downside: `Attacks ${pct(PIERCE_CD_PENALTY - 1)} slower.`,
    locksOut: 'Ricochet Fletching',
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
      stats.cooldown *= PIERCE_CD_PENALTY;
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
    description: `Every ${VOLLEY_EVERY_N}rd shot fires 2 extra angled arrows at ${pct(VOLLEY_BASE_DMG)} damage. Higher ranks add more arrows and damage.`,
    downside: `Attacks ${pct(VOLLEY_CD_PENALTY - 1)} slower per rank.`,
    weaponId: 'spirit_bow',
    maxStacks: 3,
    tags: ['arrow', 'volley'],
    accentColor: '#a3e635',
    modifyStatsMult: (stats, stacks) => {
      stats.cooldown *= Math.pow(VOLLEY_CD_PENALTY, stacks);
    },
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
    description: `Arrows explode at the end of their flight for ${pct(EMBER_BASE_DMG)} damage in a small blast. Higher ranks grow the explosion.`,
    downside: `Arrows fly ${pct(1 - EMBER_SPEED_PENALTY)} slower.`,
    weaponId: 'spirit_bow',
    maxStacks: 3,
    tags: ['arrow', 'ember'],
    accentColor: '#fb923c',
    modifyStatsMult: (stats) => {
      stats.projectileSpeed *= EMBER_SPEED_PENALTY;
    },
    onFire: (proj) => {
      proj.emberMode = true;
      proj.color = 0xf97316;
      proj.coreColor = 0xfef08a;
      if (!proj.tags.includes('ember')) proj.tags.push('ember');
    },
    onExpire: (proj, ctx) => {
      if (!proj.emberMode) return;
      const radius = EMBER_BASE_RAD + (ctx.stacks - 1) * EMBER_STACK_RAD;
      const dmg = Math.max(10, Math.round(proj.damage * (EMBER_BASE_DMG + (ctx.stacks - 1) * EMBER_STACK_DMG)));
      ctx.spawnEmberBurst(proj.x, proj.y, radius, dmg);
    },
  },
  siege_arrow: {
    id: 'siege_arrow',
    name: 'Siege Arrow',
    description: `Fires giant heavy arrows that deal ${pct(SIEGE_DMG)} more damage, pierce +1 extra enemy, and knock enemies back harder per rank.`,
    downside: `Attacks ${pct(SIEGE_CD_PENALTY - 1)} slower and arrows fly ${pct(1 - SIEGE_SPEED_PENALTY)} slower.`,
    weaponId: 'spirit_bow',
    maxStacks: 3,
    tags: ['arrow', 'pierce'],
    accentColor: '#fbbf24',
    modifyStatsFlat: (stats, stacks) => {
      stats.pierce += stacks;
    },
    modifyStatsMult: (stats, stacks) => {
      stats.damage *= 1 + SIEGE_DMG * stacks;
      stats.knockbackXY *= 1 + SIEGE_KB * stacks;
      stats.cooldown *= SIEGE_CD_PENALTY;
      stats.projectileSpeed *= SIEGE_SPEED_PENALTY;
    },
    onFire: (proj) => {
      proj.scale *= 1.18;
      proj.radius *= 1.18;
    },
  },
  binding_arrow: {
    id: 'binding_arrow',
    name: 'Binding Arrow',
    description: `Arrows slow and pin enemies in place for ${BINDING_SLOW_DUR} seconds, making them easy to kite or line up.`,
    downside: `Deals ${pct(1 - BINDING_DMG_PENALTY)} less base damage.`,
    weaponId: 'spirit_bow',
    maxStacks: 3,
    tags: ['arrow', 'vacuum'],
    accentColor: '#2dd4bf',
    modifyStatsMult: (stats) => {
      stats.damage *= BINDING_DMG_PENALTY;
    },
    onFire: (proj) => {
      proj.bindingMode = true;
      proj.color = 0x2dd4bf;
      proj.coreColor = 0xccfbf1;
    },
    onHit: (proj, enemy, ctx) => {
      ctx.applySlow(enemy, BINDING_SLOW_DUR + (ctx.stacks - 1) * 0.5);
      return { overrideKnockbackXY: proj.knockbackXY * 0.35 };
    },
  },
  prism_split: {
    id: 'prism_split',
    name: 'Refracting Prism',
    description: `Critical hits bounce a glowing spirit shard at a nearby enemy for ${pct(PRISM_BASE_MULT)} damage. Higher ranks hit harder.`,
    downside: `Deals ${pct(1 - PRISM_DMG_PENALTY)} less base damage.`,
    weaponId: 'spirit_bow',
    maxStacks: 3,
    tags: ['arrow', 'crit', 'split'],
    accentColor: '#e879f9',
    modifyStatsMult: (stats) => {
      stats.damage *= PRISM_DMG_PENALTY;
    },
    onHit: (_proj, enemy, ctx) => {
      if (!ctx.isCrit) return {};
      const dmg = Math.max(8, Math.round(ctx.damageDealt * (PRISM_BASE_MULT + (ctx.stacks - 1) * PRISM_STACK_MULT)));
      ctx.spawnPrismShard(enemy.x, enemy.y, enemy.z + 20, enemy.id, dmg);
      return {};
    },
  },

  // ---- UNIVERSAL (4) ----
  twin_cadence: {
    id: 'twin_cadence',
    name: 'Twin Cadence',
    description: `Every ${TWIN_EVERY_N}th attack fires a quick second time for ${pct(TWIN_BASE_DMG)} damage. Higher ranks boost the follow-up hit.`,
    downside: `Attacks ${pct(TWIN_CD_PENALTY - 1)} slower.`,
    maxStacks: 3,
    tags: ['echo'],
    accentColor: '#e879f9',
    modifyStatsMult: (stats) => {
      stats.cooldown *= TWIN_CD_PENALTY;
    },
    onFire: (proj, ctx) => {
      if (proj.isEcho || proj.isSplitChild || proj.isAbility || proj.swingIndex > 0) return;
      if (ctx.attackCounter % TWIN_EVERY_N !== 0) return;
      const damageMult = TWIN_BASE_DMG + (ctx.stacks - 1) * TWIN_STACK_DMG;
      ctx.spawnDelayedSlash({
        delay: 0.09,
        x: proj.x,
        y: proj.y,
        z: proj.z,
        angle: proj.baseAngle,
        damageMult,
        areaMult: 0.94,
        isEcho: true,
      });
    },
  },
  mark_of_ruin: {
    id: 'mark_of_ruin',
    name: 'Mark of Ruin',
    description: `Hits mark enemies so they take +${pct(RUIN_CRIT_BONUS)} extra crit damage and explode when killed. Higher ranks grow the blast.`,
    downside: `Attacks ${pct(RUIN_CD_PENALTY - 1)} slower.`,
    maxStacks: 3,
    tags: ['mark', 'crit'],
    accentColor: '#f43f5e',
    modifyStatsMult: (stats) => {
      stats.cooldown *= RUIN_CD_PENALTY;
    },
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
  frenzy_tempo: {
    id: 'frenzy_tempo',
    name: 'Frenzy Tempo',
    description: `Attack ${pct(FRENZY_RATE)} faster and move ${pct(FRENZY_MOVE)} faster per rank.`,
    downside: `Deals ${pct(1 - FRENZY_DMG_PENALTY)} less damage and loses ${FRENZY_HP_PENALTY} max HP per rank.`,
    maxStacks: 3,
    tags: ['echo'],
    accentColor: '#fb7185',
    modifyStatsFlat: (stats, stacks) => {
      stats.maxHpBonus -= FRENZY_HP_PENALTY * stacks;
    },
    modifyStatsMult: (stats, stacks) => {
      stats.cooldown /= 1 + FRENZY_RATE * stacks;
      stats.moveSpeedMult *= 1 + FRENZY_MOVE * stacks;
      stats.damage *= FRENZY_DMG_PENALTY;
    },
  },
  executioners_edge: {
    id: 'executioners_edge',
    name: "Executioner's Pact",
    description: `Deal +${pct(EXEC_LOW_BONUS_BASE)} bonus damage to low-HP enemies (below 35% health). Higher ranks boost the execute bonus.`,
    downside: `Deals ${pct(1 - EXEC_HIGH_PENALTY)} less damage to healthy enemies (above 70% HP).`,
    maxStacks: 3,
    tags: ['crit'],
    accentColor: '#ef4444',
    getDamageMult: (enemy, stacks) => {
      const ratio = enemy.hp / Math.max(1, enemy.maxHp);
      if (ratio <= 0.35) return 1 + EXEC_LOW_BONUS_BASE + (stacks - 1) * EXEC_LOW_BONUS_STACK;
      if (ratio >= 0.7) return EXEC_HIGH_PENALTY;
      return 1;
    },
  },

  // ---- KENSEI PASSIVE & ABILITY MUTATIONS (5) ----
  slipstream_surge: {
    id: 'slipstream_surge',
    name: 'Slipstream Surge',
    description: 'Kills refill Momentum, and full Momentum (Flow State) boosts all damage by 20% per rank.',
    downside: 'Momentum drains 30% faster when you stop moving.',
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'kensei',
    maxStacks: 3,
    tags: ['echo'],
    accentColor: '#a78bfa',
    modifyPassive: (params, stacks) => {
      params.momentumOnKill += 0.08 * stacks;
      params.overdriveDamageBonus += 0.2 * stacks;
      params.decayTime *= 0.7;
    },
  },
  blood_tempo: {
    id: 'blood_tempo',
    name: 'Blood Tempo',
    description: 'Flow State lingers longer after stopping and raises your maximum attack speed by 18% per rank.',
    downside: 'Lowers max HP by 12 per rank.',
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'kensei',
    maxStacks: 3,
    tags: ['echo'],
    accentColor: '#c084fc',
    modifyStatsFlat: (stats, stacks) => {
      stats.maxHpBonus -= 12 * stacks;
    },
    modifyPassive: (params, stacks) => {
      params.maxAttackRateBonus += 0.18 * stacks;
      params.overdriveSustainDuration = Math.max(params.overdriveSustainDuration, 1.8 + stacks * 0.8);
    },
  },
  aftershock_dash: {
    id: 'aftershock_dash',
    name: 'Aftershock Dash',
    description: 'Makes the wind burst at the end of Gale Step much wider and hit 35% harder per rank.',
    downside: 'Gale Step recharges 16% slower per rank.',
    category: 'ability',
    slotBadge: 'SPACE',
    characterId: 'kensei',
    maxStacks: 3,
    tags: ['slash', 'ember'],
    accentColor: '#22d3ee',
    modifyAbility: (id, params, stacks) => {
      if (id === 'gale_step') {
        params.dashFinishBurstRadius += 44 * stacks;
        params.dashFinishBurstDamageMult *= 1 + 0.35 * stacks;
        params.cooldownMult *= Math.pow(1.16, stacks);
      }
    },
  },
  phantom_stride: {
    id: 'phantom_stride',
    name: 'Phantom Stride',
    description: 'Gale Step leaves a delayed slashing wind wave along your dash path and builds extra Momentum.',
    downside: 'Dash distance is 14% shorter.',
    category: 'ability',
    slotBadge: 'SPACE',
    characterId: 'kensei',
    maxStacks: 2,
    tags: ['slash', 'echo'],
    accentColor: '#38bdf8',
    modifyAbility: (id, params, stacks) => {
      if (id === 'gale_step') {
        params.dashWakeEcho = true;
        params.dashMomentumGain += 0.12 * stacks;
        params.dashDistanceMult *= 0.86;
      }
    },
  },
  twin_tempest: {
    id: 'twin_tempest',
    name: 'Twin Tempest',
    description: 'Tempest Draw triggers a second delayed shockwave ring shortly after the first.',
    downside: 'Tempest Draw cooldown is 20% longer.',
    category: 'ability',
    slotBadge: 'E',
    characterId: 'kensei',
    maxStacks: 2,
    tags: ['slash', 'echo'],
    accentColor: '#f43f5e',
    modifyAbility: (id, params, stacks) => {
      if (id === 'tempest_draw') {
        params.tempestDoubleRing = true;
        params.damageMult *= 1 + 0.15 * (stacks - 1);
        params.cooldownMult *= 1.2;
      }
    },
  },

  // ---- YUMI PASSIVE & ABILITY MUTATIONS (5) ----
  still_eye: {
    id: 'still_eye',
    name: 'Still Eye',
    description: 'Standing still steadily builds Focus, and full Focus boosts all damage by 22% per rank.',
    downside: 'Move speed is 9% slower per rank.',
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'yumi',
    maxStacks: 3,
    tags: ['crit'],
    accentColor: '#a78bfa',
    modifyStatsMult: (stats, stacks) => {
      stats.moveSpeedMult *= Math.pow(0.91, stacks);
    },
    modifyPassive: (params, stacks) => {
      params.standStillFocusRate += 0.24 * stacks;
      params.overdriveDamageBonus += 0.22 * stacks;
    },
  },
  hunters_mark: {
    id: 'hunters_mark',
    name: "Hunter's Sight",
    description: 'Longshot bonuses trigger much closer and deal +26% extra crit damage per rank.',
    downside: 'Base arrow damage is 10% lower.',
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'yumi',
    maxStacks: 3,
    tags: ['crit', 'mark'],
    accentColor: '#c084fc',
    modifyStatsMult: (stats) => {
      stats.damage *= 0.9;
    },
    modifyPassive: (params, stacks) => {
      params.longshotRange = Math.max(110, params.longshotRange - 50 * stacks);
      params.focusCritMultBonus += 0.26 * stacks;
    },
  },
  triple_dawn: {
    id: 'triple_dawn',
    name: 'Triple Dawn',
    description: 'Piercing Dawn fires extra angled side lances alongside the main beam.',
    downside: 'Takes 0.18s longer to charge per rank.',
    category: 'ability',
    slotBadge: 'SPACE',
    characterId: 'yumi',
    maxStacks: 2,
    tags: ['arrow', 'volley'],
    accentColor: '#2dd4bf',
    modifyAbility: (id, params, stacks) => {
      if (id === 'piercing_dawn') {
        params.chargeExtraSideArrows += 2 * stacks;
        params.chargeDuration += 0.18 * stacks;
      }
    },
  },
  rapid_dawn: {
    id: 'rapid_dawn',
    name: 'Quick Dawn',
    description: 'Charges Piercing Dawn much faster and trims its cooldown for every enemy it defeats.',
    downside: 'Main beam deals 18% less damage.',
    category: 'ability',
    slotBadge: 'SPACE',
    characterId: 'yumi',
    maxStacks: 2,
    tags: ['arrow', 'ability'],
    accentColor: '#34d399',
    modifyAbility: (id, params, stacks) => {
      if (id === 'piercing_dawn') {
        params.chargeDuration = Math.max(0.35, params.chargeDuration - 0.22 * stacks);
        params.chargeCdRefundPerKill += 0.35 * stacks;
        params.damageMult *= 0.82;
      }
    },
  },
  frostfall_ring: {
    id: 'frostfall_ring',
    name: 'Frostfall Ring',
    description: 'Starfall Volley arrows chill and slow enemies inside the ring, locking down crowds.',
    downside: 'Starfall arrows deal 14% less damage.',
    category: 'ability',
    slotBadge: 'E',
    characterId: 'yumi',
    maxStacks: 2,
    tags: ['arrow', 'ember'],
    accentColor: '#67e8f9',
    modifyAbility: (id, params, stacks) => {
      if (id === 'starfall_volley') {
        params.starfallSlowDuration = Math.max(params.starfallSlowDuration, 2.2 + stacks * 0.9);
        params.damageMult *= 0.86;
      }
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

export function isMutationEligible(
  def: MutationDefinition,
  activeMutations: ActiveUpgrade[],
  weaponId: string,
  characterId?: string,
): boolean {
  if (def.weaponId && def.weaponId !== weaponId) return false;
  if (def.characterId && characterId && def.characterId !== characterId) return false;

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
  characterId?: string,
): HudChoice[] {
  const eligible = MUTATIONS.filter((def) => isMutationEligible(def, activeMutations, weaponId, characterId));
  const pool = [...eligible];
  const picked: MutationDefinition[] = [];
  const usedCats = new Set<string>();

  while (picked.length < count && pool.length > 0) {
    let totalWeight = 0;
    for (const def of pool) {
      const owned = activeMutations.some((u) => u.id === def.id);
      const cat = def.category ?? (def.weaponId ? 'weapon' : 'universal');
      // Gently encourage diverse slots (Weapon / Passive / Ability) in each choice hand
      const diversityBoost = usedCats.has(cat) ? 0.55 : 1.45;
      const sigBonus = def.weaponId === weaponId || def.characterId === characterId ? 1.3 : 0.95;
      totalWeight += (owned ? 1.0 : 2.1) * sigBonus * diversityBoost;
    }
    let roll = rng() * totalWeight;
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      const def = pool[i]!;
      const owned = activeMutations.some((u) => u.id === def.id);
      const cat = def.category ?? (def.weaponId ? 'weapon' : 'universal');
      const diversityBoost = usedCats.has(cat) ? 0.55 : 1.45;
      const sigBonus = def.weaponId === weaponId || def.characterId === characterId ? 1.3 : 0.95;
      roll -= (owned ? 1.0 : 2.1) * sigBonus * diversityBoost;
      if (roll <= 0) {
        idx = i;
        break;
      }
    }
    const chosen = pool.splice(idx, 1)[0]!;
    usedCats.add(chosen.category ?? (chosen.weaponId ? 'weapon' : 'universal'));
    picked.push(chosen);
  }

  return picked.map((def) => {
    const current = activeMutations.find((u) => u.id === def.id)?.stacks ?? 0;
    const cat = def.category ?? (def.weaponId ? 'weapon' : 'universal');
    const slotBadge =
      def.slotBadge ?? (cat === 'weapon' ? 'WEAPON' : cat === 'passive' ? 'PASSIVE' : cat === 'ability' ? 'ABILITY' : 'UNIVERSAL');
    return {
      id: def.id,
      name: def.name,
      description: def.description,
      downside: def.downside,
      locksOut: def.locksOut,
      category: cat,
      slotBadge,
      kind: 'mutation',
      isMutation: true,
      tags: [...def.tags],
      accentColor: def.accentColor,
      stacks: current,
      maxStacks: def.maxStacks,
    };
  });
}
