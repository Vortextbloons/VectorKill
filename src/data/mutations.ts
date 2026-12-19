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

export const MAX_EQUIPPED_MUTATIONS = 4;

const pct = (v: number): string => `${Math.round(v * 1000) / 10}%`;

/** Soft asymptotic cap: approaches `cap` smoothly as stacks -> infinity. */
const softCap = (base: number, maxBonus: number, stacks: number, rate = 0.25): number =>
  base + maxBonus * (1 - Math.exp(-Math.max(0, stacks - 1) * rate));

// Pure upside tuning constants designed for smooth infinite stacking:
// - Damage / power scales linearly forever so every stack feels rewarding.
// - Radii, durations, bounce counts, and extra projectiles use soft/hard caps
//   so high stacks stay visually crisp, performant, and never produce NaN/negative values.
const ECHO_DELAY = 0.28;
const ECHO_BASE_DMG = 0.5;
const ECHO_STACK_DMG = 0.16;

const VACUUM_AREA_BONUS = 0.08;

const SPLIT_CHILD_DMG = 0.45;
const SPLIT_STACK_DMG = 0.14;

const FROST_SLOW_DUR = 2.2;
const FROST_BASE_RAD = 76;
const FROST_BASE_DMG = 0.48;
const FROST_STACK_DMG = 0.18;

const CROSS_BASE_DMG = 0.48;
const CROSS_STACK_DMG = 0.16;
const CROSS_AIRBORNE_Z = 14;

// Piercing Gale ramps within a single arrow's flight instead of flat stats.
const PIERCE_MIN_HITS = 2;
const PIERCE_RAMP_DMG = 0.09;
const PIERCE_RAMP_STACK_DMG = 0.02;
const PIERCE_RAMP_SPEED = 1.07;
const PIERCE_RAMP_SPEED_STACK = 0.01;
const PIERCE_MAX_SPEED = 1900;

const VOLLEY_BASE_DMG = 0.45;
const VOLLEY_STACK_DMG = 0.14;
const VOLLEY_MAX_PAIRS = 4;

const EMBER_BASE_RAD = 64;
const EMBER_BASE_DMG = 0.45;
const EMBER_STACK_DMG = 0.18;

const BINDING_SLOW_DUR = 2.0;

const PRISM_BASE_MULT = 0.5;
const PRISM_STACK_MULT = 0.18;

const TWIN_BASE_DMG = 0.52;
const TWIN_STACK_DMG = 0.16;

const BLOOD_SLIPSTREAM_BASE = 0.9;
const BLOOD_SLIPSTREAM_STACK = 0.3;
const BLOOD_SLIPSTREAM_CAP = 2.5;

const HUNTER_MARK_RANGE = 200;
const HUNTER_MARK_BASE_DUR = 2.5;
const HUNTER_MARK_STACK_DUR = 0.5;
const HUNTER_MARK_MAX_DUR = 6;

const RUIN_CRIT_BONUS = 0.25;
const RUIN_BASE_RAD = 64;
const RUIN_BASE_DMG = 0.42;
const RUIN_STACK_DMG = 0.16;

export const EXEC_LOW_BONUS_BASE = 0.35;
export const EXEC_LOW_BONUS_STACK = 0.18;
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
  triggerLightningStrikes: (count: number, damage: number) => void;
  triggerShockwave: (
    x: number,
    y: number,
    radius: number,
    damage: number,
    color: number,
    eraseOrbs: boolean,
    slowDur: number,
    kbXY: number,
    kbZ: number,
  ) => void;
  triggerAdrenaline: (duration: number) => void;
  reduceAbilityCooldownRatio: (ratio: number) => void;
  grantSlipstream: (duration: number) => void;
  healPlayer: (amount: number) => void;
  tickSoulHeal: (everyN: number, healAmount: number) => void;
  tickTimer: (kind: 'phase' | 'still' | 'trail', dt: number, interval: number) => boolean;
  isOverdrive: boolean;
  isStandingStill: boolean;
  playerX: number;
  playerY: number;
  playerVx: number;
  playerVy: number;
  playerFacingAngle: number;
  isDashing: boolean;
}

export interface MutationDefinition {
  id: string;
  name: string;
  description: string;
  locksOut?: string;
  category?: 'weapon' | 'passive' | 'ability' | 'universal';
  slotBadge?: string;
  characterId?: string;
  weaponId?: WeaponId;
  maxStacks: number;
  infinite: boolean;
  tags: WeaponTag[];
  accentColor: string;
  incompatibleWith?: string[];
  abilityKnockbackSign?: number;
  abilityAccentColor?: number;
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
  onAbilityCast?: (slot: 0 | 1, ctx: MutationHookContext) => void;
  onPlayerHurt?: (ctx: MutationHookContext) => void;
  onTick?: (dt: number, moveMagnitude: number, ctx: MutationHookContext) => void;
}

export const MUTATION_REGISTRY = {
  // ---- KENSEI / KINETIC SLASH ----
  // Pruned patterns: pure stat-slug mutations were cut (razor_arc, siege_arrow,
  // aftershock_dash) — common items and skill-tree minors already serve as the
  // filler tuners. AttackCounter cadence was cut (echo_form, cross_cut,
  // volley_fan, twin_cadence) — cadence lives in the skill tree (Momentum
  // Sheathe, Volley Cadence); mutations now trigger on kills, crits, casts,
  // pierces, and movement instead. Razor Tether is steered by stride/dash.
  echo_form: {
    id: 'echo_form',
    name: 'Echo Form',
    description: `Slashes that land a killing blow repeat as a delayed shadow slash from the slain enemy for ${pct(ECHO_BASE_DMG)} damage. Every rank increases the echo damage by +${pct(ECHO_STACK_DMG)}.`,
    weaponId: 'kinetic_slash',
    maxStacks: 999,
    infinite: true,
    tags: ['slash', 'echo'],
    accentColor: '#fb7185',
    onKill: (proj, enemy, ctx) => {
      if (!proj || proj.isEcho || proj.isAbility || ctx.killDepth > 1) return;
      const damageMult = ECHO_BASE_DMG + (ctx.stacks - 1) * ECHO_STACK_DMG;
      ctx.spawnDelayedSlash({
        delay: ECHO_DELAY,
        x: enemy.x,
        y: enemy.y,
        z: enemy.z,
        angle: proj.baseAngle,
        damageMult,
        areaMult: 1.04,
        isEcho: true,
      });
    },
  },
  vacuum_cut: {
    id: 'vacuum_cut',
    name: 'Vacuum Cut',
    description: `Slashes and Tempest Draw pull enemies inward instead of pushing them back. Every rank grows slash size and pull power.`,
    weaponId: 'kinetic_slash',
    maxStacks: 999,
    infinite: true,
    tags: ['slash', 'vacuum'],
    accentColor: '#a855f7',
    abilityKnockbackSign: -1,
    abilityAccentColor: 0xa855f7,
    modifyStatsMult: (stats, stacks) => {
      stats.area *= softCap(1, 0.85, stacks + 1, 0.14);
      stats.damage *= 1 + 0.06 * (stacks - 1);
    },
    onFire: (proj) => {
      proj.vacuumMode = true;
      proj.color = 0xa855f7;
      proj.coreColor = 0xf5d0fe;
      if (!proj.tags.includes('vacuum')) proj.tags.push('vacuum');
    },
    onHit: (proj, enemy, ctx) => {
      const pullScale = Math.min(2.6, 0.9 + (ctx.stacks - 1) * 0.18);
      const pullStrength = -(Math.abs(proj.knockbackXY) * pullScale);
      ctx.emitVacuumPulse(enemy.x, enemy.y, enemy.z + 18, Math.min(58, 28 + ctx.stacks * 4));
      return { overrideKnockbackXY: pullStrength };
    },
  },
  // Preserve the original save key for Razor Tether.
  orbiting_edge: {
    id: 'orbiting_edge', name: 'Razor Tether', weaponId: 'kinetic_slash',
    description: 'Blades spin at max range for 1.5s. Move or dash to whip their cutting wires. Extra ranks add 10% weapon damage.',
    tags: ['slash'], accentColor: '#22d3ee', maxStacks: 999, infinite: true,
    incompatibleWith: ['splitting_wave', 'pinball_edge'],
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },
  cross_cut_loom: {
    id: 'cross_cut_loom', name: 'Cross-Cut Loom', weaponId: 'kinetic_slash',
    description: 'Cuts linger for 3s. Each intersection detonates in an X. Extra ranks add 10% weapon damage.',
    tags: ['slash'], accentColor: '#fb7185', maxStacks: 999, infinite: true,
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },
  sky_juggler: {
    id: 'sky_juggler', name: 'Sky-Juggler', weaponId: 'kinetic_slash',
    description: 'Every second attack launches. Prioritize airborne foes and grow slam radius 40% per air hit. Extra ranks add 10% weapon damage.',
    tags: ['slash'], accentColor: '#93c5fd', maxStacks: 999, infinite: true,
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },
  pinball_edge: {
    id: 'pinball_edge', name: 'Pinball Edge', weaponId: 'kinetic_slash',
    description: 'Bounce off walls and pillars three times, gaining 25% speed and size each time. Dash through to refresh and guarantee crits. Extra ranks add 10% weapon damage.',
    tags: ['slash'], accentColor: '#fbbf24', maxStacks: 999, infinite: true,
    incompatibleWith: ['orbiting_edge'],
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },
  ink_brand: {
    id: 'ink_brand', name: 'Ink Brand', weaponId: 'kinetic_slash',
    description: 'Deal 35% up front. Dash through marks or cast Tempest Draw to release 180% of stored damage. Extra ranks add 10% weapon damage.',
    tags: ['slash'], accentColor: '#f472b6', maxStacks: 999, infinite: true,
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },
  parry_bank: {
    id: 'parry_bank', name: 'Parry Bank', weaponId: 'kinetic_slash',
    description: 'Move to store six slashes. Stop, parry or finish Gale Step to release a fan. Extra ranks add 10% weapon damage.',
    tags: ['slash'], accentColor: '#fde68a', maxStacks: 999, infinite: true,
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },
  spirit_loom: {
    id: 'spirit_loom', name: 'Spirit Loom', weaponId: 'spirit_bow',
    description: 'Arrows anchor for 4s and link within 260px. Strings slow and cut. Piercing Dawn electrifies the connected web. Extra ranks add 10% weapon damage.',
    tags: ['arrow'], accentColor: '#2dd4bf', maxStacks: 999, infinite: true,
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },
  sky_ricochet: {
    id: 'sky_ricochet', name: 'Sky-Ricochet', weaponId: 'spirit_bow',
    description: 'Trade pierce for a mini Starfall on the densest nearby pack 0.55s after impact. Extra ranks add 10% weapon damage.',
    tags: ['arrow'], accentColor: '#7dd3fc', maxStacks: 999, infinite: true,
    incompatibleWith: ['ricochet_fletching', 'piercing_gale'],
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },
  skewer_volley: {
    id: 'skewer_volley', name: 'Skewer Volley', weaponId: 'spirit_bow',
    description: 'Carry slain foes on arrows. Smash into enemies or pillars to spray splinters with inherited crit and status effects. Extra ranks add 10% weapon damage.',
    tags: ['arrow'], accentColor: '#fda4af', maxStacks: 999, infinite: true,
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },
  gravity_well: {
    id: 'gravity_well', name: 'Gravity Well', weaponId: 'spirit_bow',
    description: 'Arrows move 40% slower and stop on impact. A vortex pulls enemies and curves arrows for 2s. Extra ranks add 10% weapon damage.',
    tags: ['arrow'], accentColor: '#c084fc', maxStacks: 999, infinite: true,
    incompatibleWith: ['ricochet_fletching', 'piercing_gale'],
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },
  echo_archer: {
    id: 'echo_archer', name: 'Echo Archer', weaponId: 'spirit_bow',
    description: 'Stand still for 1.2s or use Ghost Anchor to create up to two 6s echoes. They copy shots and Dawn at 45% damage. Extra ranks add 10% weapon damage.',
    tags: ['arrow'], accentColor: '#a5b4fc', maxStacks: 999, infinite: true,
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },
  prism_beam: {
    id: 'prism_beam', name: 'Prism Beam', weaponId: 'spirit_bow',
    description: 'A continuous beam accelerates on one target. Full Focus pierces and refracts crits. Tether Pin starts at max speed. Extra ranks add 10% weapon damage.',
    tags: ['arrow'], accentColor: '#67e8f9', maxStacks: 999, infinite: true,
    incompatibleWith: ['spirit_loom', 'sky_ricochet', 'skewer_volley', 'gravity_well', 'ricochet_fletching', 'piercing_gale', 'volley_fan', 'prism_split'],
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },
  splitting_wave: {
    id: 'splitting_wave',
    name: 'Splitting Wave',
    description: `Hitting an enemy splits your slash into 2 angled waves for ${pct(SPLIT_CHILD_DMG)} damage. Every rank boosts split damage by +${pct(SPLIT_STACK_DMG)}.`,
    locksOut: 'Razor Tether',
    weaponId: 'kinetic_slash',
    maxStacks: 999,
    infinite: true,
    tags: ['slash', 'split'],
    accentColor: '#facc15',
    incompatibleWith: ['orbiting_edge'],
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
  frost_edge: {
    id: 'frost_edge',
    name: 'Frost Edge',
    description: `Slashes chill and slow enemies. Slain chilled enemies shatter in an icy blast. Every rank increases shatter damage by +${pct(FROST_STACK_DMG)}.`,
    weaponId: 'kinetic_slash',
    maxStacks: 999,
    infinite: true,
    tags: ['slash'],
    accentColor: '#67e8f9',
    onFire: (proj) => {
      proj.frostMode = true;
      proj.color = 0x67e8f9;
      proj.coreColor = 0xf0f9ff;
    },
    onHit: (_proj, enemy, ctx) => {
      const slowDur = Math.min(5.5, FROST_SLOW_DUR + (ctx.stacks - 1) * 0.28);
      ctx.applySlow(enemy, slowDur);
      return {};
    },
    onKill: (proj, enemy, ctx) => {
      if (enemy.slowTimer <= 0 || ctx.killDepth > 1 || ctx.damageSource === 'radial_burst') return;
      const rad = Math.round(softCap(FROST_BASE_RAD, 120, ctx.stacks, 0.22));
      const baseDmg = proj ? proj.damage : ctx.weaponDamage;
      const dmg = Math.max(10, Math.round(baseDmg * (FROST_BASE_DMG + (ctx.stacks - 1) * FROST_STACK_DMG)));
      ctx.spawnFrostBurst(enemy.x, enemy.y, rad, dmg, enemy.id);
    },
  },
  cross_cut: {
    id: 'cross_cut',
    name: 'Cross Cut',
    description: `Critical slashes and slashes that strike airborne enemies burst two sideways blades from the struck enemy. Every rank boosts blade damage by +${pct(CROSS_STACK_DMG)}.`,
    weaponId: 'kinetic_slash',
    maxStacks: 999,
    infinite: true,
    tags: ['slash', 'split'],
    accentColor: '#f472b6',
    onHit: (proj, enemy, ctx) => {
      if (proj.isSplitChild || proj.hasSplit || proj.isAbility) return {};
      if (!ctx.isCrit && enemy.z < CROSS_AIRBORNE_Z) return {};
      proj.hasSplit = true;
      const mult = CROSS_BASE_DMG + (ctx.stacks - 1) * CROSS_STACK_DMG;
      ctx.spawnCrossCut(proj, enemy.x, enemy.y, mult);
      return {};
    },
  },

  // ---- YUMI / SPIRIT BOW ----
  ricochet_fletching: {
    id: 'ricochet_fletching',
    name: 'Ricochet Fletching',
    description: `Arrows bounce to nearby enemies after hitting a target. Every rank adds bounces (up to 12) and boosts arrow damage by +10%.`,
    locksOut: 'Piercing Gale',
    weaponId: 'spirit_bow',
    maxStacks: 999,
    infinite: true,
    tags: ['arrow', 'ricochet'],
    accentColor: '#38bdf8',
    incompatibleWith: ['piercing_gale'],
    modifyStatsMult: (stats, stacks) => {
      if (stacks > 1) stats.damage *= 1 + 0.1 * (stacks - 1);
    },
    onFire: (proj, ctx) => {
      if (proj.isAbility) return;
      proj.ricochetLeft = Math.min(12, ctx.stacks);
      proj.pierceLeft = Math.max(proj.pierceLeft, 1 + proj.ricochetLeft);
      proj.color = 0x38bdf8;
      if (!proj.tags.includes('ricochet')) proj.tags.push('ricochet');
    },
  },
  piercing_gale: {
    id: 'piercing_gale',
    name: 'Piercing Gale',
    description: `Turns arrows into wind lances that guarantee at least two hits. Each enemy pierced makes the lance fly faster and hit +${pct(PIERCE_RAMP_DMG)} harder for the rest of its flight. Every rank steepens the ramp.`,
    locksOut: 'Ricochet Fletching',
    weaponId: 'spirit_bow',
    maxStacks: 999,
    infinite: true,
    tags: ['arrow', 'pierce'],
    accentColor: '#67e8f9',
    incompatibleWith: ['ricochet_fletching'],
    onFire: (proj) => {
      if (proj.isAbility) return;
      proj.pierceLeft = Math.max(proj.pierceLeft, PIERCE_MIN_HITS);
      proj.color = 0x67e8f9;
      proj.coreColor = 0xffffff;
      if (!proj.tags.includes('pierce')) proj.tags.push('pierce');
    },
    onHit: (proj, _enemy, ctx) => {
      if (proj.isAbility || proj.isSplitChild || proj.isEcho) return {};
      const speed = Math.hypot(proj.vx, proj.vy);
      if (speed <= 0) return {};
      const cappedSpeed = Math.min(PIERCE_MAX_SPEED, speed * (PIERCE_RAMP_SPEED + (ctx.stacks - 1) * PIERCE_RAMP_SPEED_STACK));
      const scale = cappedSpeed / speed;
      proj.vx *= scale;
      proj.vy *= scale;
      proj.damage *= 1 + PIERCE_RAMP_DMG + (ctx.stacks - 1) * PIERCE_RAMP_STACK_DMG;
      return {};
    },
  },
  volley_fan: {
    id: 'volley_fan',
    name: 'Volley Fan',
    description: `Arrows that land a killing blow burst into extra angled fan arrows (up to ${VOLLEY_MAX_PAIRS * 2}). Every rank widens the fan and boosts fan arrow damage by +${pct(VOLLEY_STACK_DMG)}.`,
    weaponId: 'spirit_bow',
    maxStacks: 999,
    infinite: true,
    tags: ['arrow', 'volley'],
    accentColor: '#a3e635',
    onKill: (proj, _enemy, ctx) => {
      if (!proj || proj.isEcho || proj.isSplitChild || proj.isAbility || ctx.killDepth > 1) return;
      const dmgMult = VOLLEY_BASE_DMG + (ctx.stacks - 1) * VOLLEY_STACK_DMG;
      const pairs = Math.min(VOLLEY_MAX_PAIRS, ctx.stacks);
      for (let k = 1; k <= pairs; k++) {
        ctx.spawnVolleyArrow(-0.14 * k, dmgMult);
        ctx.spawnVolleyArrow(0.14 * k, dmgMult);
      }
    },
  },
  ember_tips: {
    id: 'ember_tips',
    name: 'Ember Tips',
    description: `Arrows explode at the end of their flight. Every rank boosts blast damage by +${pct(EMBER_STACK_DMG)} and smoothly expands the blast.`,
    weaponId: 'spirit_bow',
    maxStacks: 999,
    infinite: true,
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
      const radius = Math.round(softCap(EMBER_BASE_RAD, 130, ctx.stacks, 0.22));
      const dmg = Math.max(10, Math.round(proj.damage * (EMBER_BASE_DMG + (ctx.stacks - 1) * EMBER_STACK_DMG)));
      ctx.spawnEmberBurst(proj.x, proj.y, radius, dmg);
    },
  },
  binding_arrow: {
    id: 'binding_arrow',
    name: 'Binding Arrow',
    description: `Arrows slow and pin enemies in place. Every rank extends slow duration and boosts arrow damage by +8%.`,
    weaponId: 'spirit_bow',
    maxStacks: 999,
    infinite: true,
    tags: ['arrow', 'vacuum'],
    accentColor: '#2dd4bf',
    modifyStatsMult: (stats, stacks) => {
      if (stacks > 1) stats.damage *= 1 + 0.08 * (stacks - 1);
    },
    onFire: (proj) => {
      proj.bindingMode = true;
      proj.color = 0x2dd4bf;
      proj.coreColor = 0xccfbf1;
    },
    onHit: (proj, enemy, ctx) => {
      const slowDur = Math.min(5.5, BINDING_SLOW_DUR + (ctx.stacks - 1) * 0.35);
      ctx.applySlow(enemy, slowDur);
      return { overrideKnockbackXY: proj.knockbackXY * 0.35 };
    },
  },
  prism_split: {
    id: 'prism_split',
    name: 'Refracting Prism',
    description: `Critical hits bounce a glowing spirit shard to a nearby enemy. Every rank boosts shard damage by +${pct(PRISM_STACK_MULT)}.`,
    weaponId: 'spirit_bow',
    maxStacks: 999,
    infinite: true,
    tags: ['arrow', 'crit', 'split'],
    accentColor: '#e879f9',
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
    name: 'Echo Rhythm',
    description: `Casting an ability echoes your weapon attack as a delayed strike for ${pct(TWIN_BASE_DMG)} damage, knocks back nearby enemies, and trims your ability cooldowns. Every rank boosts damage and cooldown refund.`,
    slotBadge: 'KIT',
    category: 'universal',
    maxStacks: 999,
    infinite: true,
    tags: ['echo', 'ability'],
    accentColor: '#e879f9',
    onAbilityCast: (_slot, ctx) => {
      const damageMult = TWIN_BASE_DMG + (ctx.stacks - 1) * TWIN_STACK_DMG;
      ctx.spawnDelayedSlash({
        delay: 0.09,
        x: ctx.playerX,
        y: ctx.playerY,
        z: 26,
        angle: ctx.playerFacingAngle,
        damageMult,
        areaMult: 0.98,
        isEcho: true,
      });
      const shockDmg = Math.max(12, Math.round(ctx.weaponDamage * (0.6 + (ctx.stacks - 1) * 0.2)));
      ctx.triggerShockwave(ctx.playerX, ctx.playerY, 105, shockDmg, 0xe879f9, false, 0, 180, 70);
      ctx.reduceAbilityCooldownRatio(Math.min(0.28, 0.08 + (ctx.stacks - 1) * 0.04));
    },
  },
  mark_of_ruin: {
    id: 'mark_of_ruin',
    name: 'Mark of Ruin',
    description: `Hits mark enemies so they take extra crit damage and explode when killed. Every rank increases explosion damage by +${pct(RUIN_STACK_DMG)}.`,
    maxStacks: 999,
    infinite: true,
    tags: ['mark', 'crit'],
    accentColor: '#f43f5e',
    onHit: (_proj, enemy, ctx) => {
      ctx.markEnemy(enemy, Math.min(8, 3.5 + ctx.stacks * 0.6));
      return {};
    },
    onKill: (proj, enemy, ctx) => {
      if (enemy.markedTimer <= 0 || ctx.killDepth > 1 || ctx.damageSource === 'radial_burst') return;
      const rad = Math.round(softCap(RUIN_BASE_RAD, 125, ctx.stacks, 0.22));
      const baseDmg = proj ? proj.damage : ctx.weaponDamage;
      const dmg = Math.max(10, Math.round(baseDmg * (RUIN_BASE_DMG + (ctx.stacks - 1) * RUIN_STACK_DMG)));
      ctx.spawnEmberBurst(enemy.x, enemy.y, rad, dmg);
    },
  },
  frenzy_tempo: {
    id: 'frenzy_tempo',
    name: 'Adrenaline Surge',
    description: `Casting an ability or getting hit triggers a speed, attack rate, and crit surge with a golden blast. Every rank strengthens the surge and blast.`,
    slotBadge: 'KIT',
    category: 'universal',
    maxStacks: 999,
    infinite: true,
    tags: ['echo', 'ability'],
    accentColor: '#fb7185',
    onAbilityCast: (_slot, ctx) => {
      ctx.triggerAdrenaline(Math.min(5.5, 2.2 + (ctx.stacks - 1) * 0.45));
      const dmg = Math.max(14, Math.round(ctx.weaponDamage * (0.7 + (ctx.stacks - 1) * 0.25)));
      ctx.triggerShockwave(ctx.playerX, ctx.playerY, 118, dmg, 0xfbbf24, false, 0, 170, 90);
    },
    onPlayerHurt: (ctx) => {
      ctx.triggerAdrenaline(Math.min(6, 2.8 + (ctx.stacks - 1) * 0.5));
      const dmg = Math.max(18, Math.round(ctx.weaponDamage * (1.1 + (ctx.stacks - 1) * 0.35)));
      ctx.triggerShockwave(ctx.playerX, ctx.playerY, 145, dmg, 0xfb7185, true, 0, 260, 120);
    },
  },
  executioners_edge: {
    id: 'executioners_edge',
    name: 'Soul Reaper',
    description: `Deal bonus damage to wounded enemies (<35% HP). Every kill launches a tracking spirit bolt, and every 8th kill restores health.`,
    slotBadge: 'KILL',
    category: 'universal',
    maxStacks: 999,
    infinite: true,
    tags: ['crit', 'mark'],
    accentColor: '#ef4444',
    getDamageMult: (enemy, stacks) => {
      const ratio = enemy.hp / Math.max(1, enemy.maxHp);
      if (ratio <= 0.35) return 1 + EXEC_LOW_BONUS_BASE + (stacks - 1) * EXEC_LOW_BONUS_STACK;
      return 1;
    },
    onKill: (_proj, enemy, ctx) => {
      if (ctx.killDepth > 1) return;
      const dmg = Math.max(10, Math.round(ctx.weaponDamage * (0.65 + (ctx.stacks - 1) * 0.22)));
      ctx.spawnPrismShard(enemy.x, enemy.y, enemy.z + 20, enemy.id, dmg);
      ctx.tickSoulHeal(8, 3 + (ctx.stacks - 1) * 2);
    },
  },
  phase_shifter: {
    id: 'phase_shifter',
    name: 'Phase Pulse',
    description: `Every few seconds, automatically emits a protective pulse around you that slows enemies and erases incoming enemy projectiles.`,
    slotBadge: 'AURA',
    category: 'universal',
    maxStacks: 999,
    infinite: true,
    tags: ['vacuum', 'defense'],
    accentColor: '#38bdf8',
    onTick: (dt, _moveMag, ctx) => {
      const interval = Math.max(2.6, 5.8 - 3.0 * (1 - Math.exp(-(ctx.stacks - 1) * 0.3)));
      if (!ctx.tickTimer('phase', dt, interval)) return;
      const rad = Math.round(softCap(148, 92, ctx.stacks, 0.25));
      const dmg = Math.max(16, Math.round(ctx.weaponDamage * (0.9 + (ctx.stacks - 1) * 0.3)));
      ctx.triggerShockwave(ctx.playerX, ctx.playerY, rad, dmg, 0x38bdf8, true, 2.2, 200, 60);
    },
  },
  storm_sovereign: {
    id: 'storm_sovereign',
    name: 'Storm Sovereign',
    description: `Casting either ability calls down lightning strikes onto nearby enemies (up to 5 bolts). Every rank increases bolt damage.`,
    slotBadge: 'ABILITY',
    category: 'universal',
    maxStacks: 999,
    infinite: true,
    tags: ['lightning', 'ability'],
    accentColor: '#7dd3fc',
    onAbilityCast: (_slot, ctx) => {
      const bolts = Math.min(5, 1 + Math.floor(ctx.stacks * 0.75));
      const dmg = Math.max(24, Math.round(ctx.weaponDamage * (1.85 + (ctx.stacks - 1) * 0.55)));
      ctx.triggerLightningStrikes(bolts, dmg);
    },
  },
  titan_frame: {
    id: 'titan_frame',
    name: 'Titan Retaliation',
    description: `Boosts max HP and armor. Taking a hit erupts a massive seismic shockwave that blasts nearby enemies skyward.`,
    slotBadge: 'DEFENSE',
    category: 'universal',
    maxStacks: 999,
    infinite: true,
    tags: ['defense', 'launch'],
    accentColor: '#f59e0b',
    modifyStatsFlat: (stats, stacks) => {
      stats.maxHpBonus += 24 * stacks;
      stats.damageReduction += Math.min(0.28, 0.05 * stacks);
    },
    onPlayerHurt: (ctx) => {
      const rad = Math.round(softCap(175, 95, ctx.stacks, 0.25));
      const dmg = Math.max(24, Math.round(ctx.weaponDamage * (1.6 + (ctx.stacks - 1) * 0.55)));
      ctx.triggerShockwave(ctx.playerX, ctx.playerY, rad, dmg, 0xf59e0b, true, 0, 340, 220);
    },
  },

  // ---- KENSEI PASSIVE & ABILITY MUTATIONS (4) ----
  slipstream_surge: {
    id: 'slipstream_surge',
    name: 'Slipstream Surge',
    description: `Kills refill Momentum, full Momentum boosts all damage (+18%/rank), and sprinting in Flow leaves cutting wind bursts behind you.`,
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'kensei',
    maxStacks: 999,
    infinite: true,
    tags: ['echo'],
    accentColor: '#a78bfa',
    modifyPassive: (params, stacks) => {
      params.momentumOnKill += Math.min(0.4, 0.08 + (stacks - 1) * 0.03);
      params.overdriveDamageBonus += 0.18 * stacks;
    },
    onTick: (dt, moveMag, ctx) => {
      if (!ctx.isOverdrive || moveMag < 0.25) return;
      if (!ctx.tickTimer('trail', dt, 0.55)) return;
      const dmg = Math.max(12, Math.round(ctx.weaponDamage * (0.75 + (ctx.stacks - 1) * 0.24)));
      ctx.triggerShockwave(ctx.playerX, ctx.playerY, 96, dmg, 0xa78bfa, false, 0, 140, 60);
    },
  },
  blood_tempo: {
    id: 'blood_tempo',
    name: 'Blood Tempo',
    description: `Flow State lingers longer after stopping, and kills made while in Flow grant a slipstream speed surge. Every rank lengthens the linger and the surge.`,
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'kensei',
    maxStacks: 999,
    infinite: true,
    tags: ['echo'],
    accentColor: '#c084fc',
    modifyPassive: (params, stacks) => {
      params.overdriveSustainDuration = Math.max(
        params.overdriveSustainDuration,
        Math.min(8, 2.0 + stacks * 0.55),
      );
    },
    onKill: (_proj, _enemy, ctx) => {
      if (!ctx.isOverdrive) return;
      ctx.grantSlipstream(Math.min(BLOOD_SLIPSTREAM_CAP, BLOOD_SLIPSTREAM_BASE + (ctx.stacks - 1) * BLOOD_SLIPSTREAM_STACK));
    },
  },
  phantom_stride: {
    id: 'phantom_stride',
    name: 'Phantom Stride',
    description: `Gale Step leaves delayed slashing wind waves behind you and grants a speed surge after dashing. Every rank boosts dash damage.`,
    category: 'ability',
    slotBadge: 'SPACE',
    characterId: 'kensei',
    maxStacks: 999,
    infinite: true,
    tags: ['slash', 'echo'],
    accentColor: '#38bdf8',
    modifyAbility: (id, params, stacks) => {
      if (id === 'gale_step') {
        params.dashWakeEcho = true;
        params.dashMomentumGain = Math.min(0.9, params.dashMomentumGain + 0.12 * stacks);
        params.dashDamageMult *= 1 + 0.2 * stacks;
      }
    },
    onAbilityCast: (slot, ctx) => {
      if (slot !== 0) return;
      ctx.grantSlipstream(Math.min(3.5, 1.4 + (ctx.stacks - 1) * 0.35));
    },
  },
  twin_tempest: {
    id: 'twin_tempest',
    name: 'Twin Tempest',
    description: `Tempest Draw unleashes a second shockwave ring and speeds up Gale Step recharge. Every rank boosts Tempest damage by +20%.`,
    category: 'ability',
    slotBadge: 'E',
    characterId: 'kensei',
    maxStacks: 999,
    infinite: true,
    tags: ['slash', 'echo'],
    accentColor: '#f43f5e',
    modifyAbility: (id, params, stacks) => {
      if (id === 'tempest_draw') {
        params.tempestDoubleRing = true;
        params.damageMult *= 1 + 0.2 * stacks;
      }
    },
    onAbilityCast: (slot, ctx) => {
      if (slot !== 1) return;
      ctx.reduceAbilityCooldownRatio(Math.min(0.45, 0.18 + (ctx.stacks - 1) * 0.06));
    },
  },

  // ---- YUMI PASSIVE & ABILITY MUTATIONS (5) ----
  still_eye: {
    id: 'still_eye',
    name: 'Still Eye',
    description: `Standing still builds Focus and periodically emits a protective spirit pulse that pushes crowds back and clears projectiles.`,
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'yumi',
    maxStacks: 999,
    infinite: true,
    tags: ['crit', 'defense'],
    accentColor: '#a78bfa',
    modifyPassive: (params, stacks) => {
      params.standStillFocusRate += Math.min(0.9, 0.22 * stacks);
      params.overdriveDamageBonus += 0.2 * stacks;
    },
    onTick: (dt, _moveMag, ctx) => {
      if (!ctx.isStandingStill) return;
      if (!ctx.tickTimer('still', dt, Math.max(1.4, 2.6 - (ctx.stacks - 1) * 0.2))) return;
      const dmg = Math.max(14, Math.round(ctx.weaponDamage * (0.95 + (ctx.stacks - 1) * 0.28)));
      ctx.triggerShockwave(ctx.playerX, ctx.playerY, 138, dmg, 0xa78bfa, true, 1.6, 260, 80);
    },
  },
  hunters_mark: {
    id: 'hunters_mark',
    name: "Hunter's Sight",
    description: `Arrows that travel over ${HUNTER_MARK_RANGE}px before striking mark their target, priming it for bonus damage and death bursts. Every rank extends the mark.`,
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'yumi',
    maxStacks: 999,
    infinite: true,
    tags: ['crit', 'mark'],
    accentColor: '#c084fc',
    onHit: (proj, enemy, ctx) => {
      if (proj.isAbility) return {};
      const travel = Math.hypot(enemy.x - proj.startX, enemy.y - proj.startY);
      if (travel < HUNTER_MARK_RANGE) return {};
      ctx.markEnemy(enemy, Math.min(HUNTER_MARK_MAX_DUR, HUNTER_MARK_BASE_DUR + (ctx.stacks - 1) * HUNTER_MARK_STACK_DUR));
      return {};
    },
  },
  triple_dawn: {
    id: 'triple_dawn',
    name: 'Triple Dawn',
    description: `Piercing Dawn fires extra angled side lances (up to 6). Every rank also boosts beam damage by +14%.`,
    category: 'ability',
    slotBadge: 'SPACE',
    characterId: 'yumi',
    maxStacks: 999,
    infinite: true,
    tags: ['arrow', 'volley'],
    accentColor: '#2dd4bf',
    modifyAbility: (id, params, stacks) => {
      if (id === 'piercing_dawn') {
        params.chargeExtraSideArrows += Math.min(6, 2 * stacks);
        params.damageMult *= 1 + 0.14 * stacks;
      }
    },
  },
  rapid_dawn: {
    id: 'rapid_dawn',
    name: 'Quick Dawn',
    description: `Charges Piercing Dawn faster and trims its cooldown for every enemy it defeats. Every rank boosts beam damage by +12%.`,
    category: 'ability',
    slotBadge: 'SPACE',
    characterId: 'yumi',
    maxStacks: 999,
    infinite: true,
    tags: ['arrow', 'ability'],
    accentColor: '#34d399',
    modifyAbility: (id, params, stacks) => {
      if (id === 'piercing_dawn') {
        params.chargeDuration = Math.max(0.28, params.chargeDuration * (0.82 - 0.5 * (1 - Math.exp(-(stacks - 1) * 0.35))));
        params.chargeCdRefundPerKill += Math.min(1.6, 0.32 * stacks);
        params.damageMult *= 1 + 0.12 * stacks;
      }
    },
  },
  frostfall_ring: {
    id: 'frostfall_ring',
    name: 'Frostfall Ring',
    description: `Starfall Volley arrows chill and slow enemies, and killing slowed enemies shatters them in an icy blast.`,
    category: 'ability',
    slotBadge: 'E',
    characterId: 'yumi',
    maxStacks: 999,
    infinite: true,
    tags: ['arrow', 'ember'],
    accentColor: '#67e8f9',
    modifyAbility: (id, params, stacks) => {
      if (id === 'starfall_volley') {
        params.starfallSlowDuration = Math.max(
          params.starfallSlowDuration,
          Math.min(6.0, 2.2 + stacks * 0.55),
        );
        params.damageMult *= 1 + 0.18 * stacks;
      }
    },
    onKill: (proj, enemy, ctx) => {
      if (enemy.slowTimer <= 0 || ctx.killDepth > 1 || ctx.damageSource === 'radial_burst') return;
      const rad = Math.round(softCap(78, 95, ctx.stacks, 0.22));
      const baseDmg = proj ? proj.damage : ctx.weaponDamage;
      const dmg = Math.max(12, Math.round(baseDmg * (0.5 + (ctx.stacks - 1) * 0.2)));
      ctx.spawnFrostBurst(enemy.x, enemy.y, rad, dmg, enemy.id);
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
  // Mutations stack infinitely, so an already-owned mutation is always eligible!
  if (existing) return true;

  // Hard cap: only 4 distinct mutations allowed per run.
  if (activeMutations.length >= MAX_EQUIPPED_MUTATIONS) return false;

  if (activeMutations.some(up => up.stacks > 0 && getMutationDefinition(up.id)?.incompatibleWith?.includes(def.id))) return false;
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
      const diversityBoost = usedCats.has(cat) ? 0.55 : 1.45;
      const sigBonus = def.weaponId === weaponId || def.characterId === characterId ? 1.3 : 0.95;
      totalWeight += (owned ? 1.35 : 2.0) * sigBonus * diversityBoost;
    }
    let roll = rng() * totalWeight;
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      const def = pool[i]!;
      const owned = activeMutations.some((u) => u.id === def.id);
      const cat = def.category ?? (def.weaponId ? 'weapon' : 'universal');
      const diversityBoost = usedCats.has(cat) ? 0.55 : 1.45;
      const sigBonus = def.weaponId === weaponId || def.characterId === characterId ? 1.3 : 0.95;
      roll -= (owned ? 1.35 : 2.0) * sigBonus * diversityBoost;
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
      locksOut: def.locksOut,
      category: cat,
      slotBadge,
      kind: 'mutation',
      isMutation: true,
      tags: [...def.tags],
      accentColor: def.accentColor,
      stacks: current,
      maxStacks: def.maxStacks,
      infinite: def.infinite,
    };
  });
}
