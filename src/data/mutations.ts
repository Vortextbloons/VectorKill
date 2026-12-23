import { pickWeighted } from './weightedRoll';
import { canProc, critProcScale } from './procScaling';
import type {
  AbilityParams,
  ActiveUpgrade,
  DamageSource,
  Enemy,
  HudChoice,
  MutationRollMode,
  PassiveParams,
  Projectile,
  WeaponId,
  WeaponStats,
  WeaponTag,
} from './types';

export const MAX_EQUIPPED_MUTATIONS = 5;
export const MUTATION_UPGRADE_MIN_OWNED = 3;

export type { MutationRollMode };

/**
 * Alternates new slots with rank-ups once the player owns 3 distinct mutations,
 * so every rank-up modal always offers a full 3-card choice.
 */
export function getNextMutationRollMode(
  ownedCount: number,
  lastMutationWasNew: boolean,
): 'new' | 'upgrade' {
  if (ownedCount >= MAX_EQUIPPED_MUTATIONS) return 'upgrade';
  if (ownedCount < MUTATION_UPGRADE_MIN_OWNED) return 'new';
  return lastMutationWasNew ? 'upgrade' : 'new';
}

const pct = (v: number): string => `${Math.round(v * 1000) / 10}%`;

/** Soft asymptotic cap: approaches `cap` smoothly as stacks -> infinity. */
const softCap = (base: number, maxBonus: number, stacks: number, rate = 0.25): number =>
  base + maxBonus * (1 - Math.exp(-Math.max(0, stacks - 1) * rate));

// Pure upside tuning constants designed for smooth infinite stacking:
// - Damage / power scales linearly forever so every stack feels rewarding.
// - Radii, durations, bounce counts, and extra projectiles use soft/hard caps
//   so high stacks stay visually crisp, performant, and never produce NaN/negative values.
const VACUUM_AREA_BONUS = 0.1;


const TWIN_BASE_DMG = 0.5;
const TWIN_STACK_DMG = 0.15;

const BLOOD_SLIPSTREAM_BASE = 0.9;
const BLOOD_SLIPSTREAM_STACK = 0.3;
const BLOOD_SLIPSTREAM_CAP = 2.5;

const HUNTER_MARK_RANGE = 200;
const HUNTER_MARK_BASE_DUR = 2.5;
const HUNTER_MARK_STACK_DUR = 0.5;
const HUNTER_MARK_MAX_DUR = 6;

const RUIN_CRIT_BONUS = 0.25;
const RUIN_BASE_RAD = 64;
const RUIN_BASE_DMG = 0.4;
const RUIN_STACK_DMG = 0.15;

export const EXEC_LOW_BONUS_BASE = 0.35;
export const EXEC_LOW_BONUS_STACK = 0.2;
export const RUIN_MARK_CRIT_BONUS = RUIN_CRIT_BONUS;
export const RUIN_BRAND_MAX_JUMPS = 6;
export const RUIN_BRAND_AMP_PER_JUMP = 0.1;
/** Boomerang Arc: return-trip hits deal only this fraction of outgoing damage. */
export const BOOMERANG_RETURN_DAMAGE_MULT = 0.6;
/** Boomerang Arc: bonus crit multiplier on return hits at rank 1 (+20% crit damage). */
export const BOOMERANG_RETURN_CRIT_BONUS = 0.2;
/** Boomerang Arc per extra rank: +15% weapon damage. */
export const BOOMERANG_STACK_DAMAGE_BONUS = 0.15;
/** Boomerang Arc per extra rank: +15% return crit damage (crit multiplier points). */
export const BOOMERANG_STACK_CRIT_BONUS = 0.15;
export const BOOMERANG_RETURN_CRIT_CAP = 1.2;
/** Boomerang Arc return speed: base factor of projectile speed, +per extra rank, capped. */
export const BOOMERANG_RETURN_SPEED_BASE = 1.25;
export const BOOMERANG_RETURN_SPEED_PER_STACK = 0.1;
export const BOOMERANG_RETURN_SPEED_CAP = 2.5;
/** Boomerang Arc apex pause removed per extra rank (seconds). */
export const BOOMERANG_PAUSE_PER_STACK = 0.03;
/** Ricochet Fletching: damage multiplier kept after each enemy-to-enemy bounce. */
export const RICOCHET_FLETCHING_DAMAGE_KEEP = 0.75;
/** Ricochet Maul: damage multiplier kept after each bounce of a launched enemy. */
export const RICOCHET_MAUL_DAMAGE_KEEP = 0.5;
export const HANG_TIME_TRIGGER_Z = 20;
export const HANG_TIME_DURATION = 0.75;
export const HANG_TIME_GRAVITY_MULT = 2;
export const SHUTTER_FREEZE_RADIUS = 320;
export const SHUTTER_FREEZE_DURATION = 2.0;
export const SHUTTER_FREEZE_CD_SHAVE = 0.15;
export const HORIZON_SWEEP_ARC_RAD = (75 * Math.PI) / 180;
export const ORBITAL_HALO_RADIUS = 220;
export const ORBITAL_HALO_DURATION = 4.5;
export const CURTAIN_BARRAGE_DURATION = 3.0;
export const ANCHORED_CYCLONE_DURATION = 3.5;

export type ShockwaveStyle =
  | 'default'
  | 'phase_pulse'
  | 'titan_retaliate'
  | 'slipstream_boom'
  | 'blood_tempo_whip'
  | 'resonant_ping'
  | 'still_eye_shutter'
  | 'echo_rhythm_beat'
  | 'adrenaline_pulse';

export interface MutationHookContext {
  stacks: number;
  attackCounter: number;
  isCrit: boolean;
  /** Rolled critical tier (0 = no crit); isCrit mirrors critTier > 0. */
  critTier: number;
  /** Proc coefficient of the triggering hit; gate spawned cascades with canProc(procCoeff). */
  procCoeff: number;
  /** Crit tier for proc scaling: critTier + 1 while the character passive is full (0 if no crit). */
  procCritTier: number;
  damageDealt: number;
  weaponDamage: number;
  damageSource: DamageSource;
  /** Hard recursion safety counter only; gameplay cascade gating uses procCoeff. */
  killDepth: number;
  overkillDamage: number;
  hitDirX: number;
  hitDirY: number;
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
  spawnEmberBurst: (x: number, y: number, radius: number, damage: number) => void;
  spawnFrostBurst: (x: number, y: number, radius: number, damage: number, excludeId: number) => void;
  spawnPrismShard: (x: number, y: number, z: number, excludeId: number, damage: number, color?: number) => void;
  spawnOverkillBolt: (x: number, y: number, z: number, excludeId: number, damage: number, pierce: number) => void;
  applySlow: (enemy: Enemy, duration: number, strength?: number) => void;
  applyBurn: (enemy: Enemy, dps: number, duration: number) => void;
  markEnemy: (enemy: Enemy, duration: number) => void;
  bounceMark: (source: Enemy, dirX: number, dirY: number, duration: number) => void;
  emitVacuumPulse: (x: number, y: number, z: number, radius: number) => void;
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
    style?: ShockwaveStyle,
  ) => void;
  triggerAdrenaline: (duration: number) => void;
  reduceAbilityCooldownRatio: (ratio: number) => void;
  grantSlipstream: (duration: number) => void;
  healPlayer: (amount: number) => void;
  interruptAttack: (enemy: Enemy) => void;
  pulse: (cue: 'weaken' | 'stagger' | 'verdant' | 'vitality' | 'bloom', x: number, y: number, z: number, color: number, radius: number) => void;
  tickTimer: (kind: 'phase' | 'still' | 'trail', dt: number, interval: number) => boolean;
  isOverdrive: boolean;
  isStandingStill: boolean;
  playerX: number;
  playerY: number;
  playerVx: number;
  playerVy: number;
  playerFacingAngle: number;
  isDashing: boolean;
  isSlipstreaming?: boolean;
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
  /** Weapons this mutation can never roll for, even though it declares no weapon of its own. */
  excludedWeaponIds?: WeaponId[];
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

// Raigo's weapon pool is trimmed like the other weapons: the three deepest
// identities per accent group (launch / furnace / shield / thruster). The
// shallower stat sticks and skill-tree duplicates (fault line eruptions,
// double-tap echoes, demolition fragments, ground-fire crescents, streak
// damage, shield-break blasts, per-hit shield siphons, plating multipliers,
// spin swings, rockets, backblast vents) were cut rather than diluted —
// the kit mutations below give Raigo the same passive/ability depth Kensei
// and Yumi get.
function forgeMutation(id: string, name: string, description: string, accentColor = '#ff7a18'): MutationDefinition {
  return { id, name, description, category: 'weapon', weaponId: 'thruster_maul',
    infinite: true, maxStacks: 999, tags: ['melee', 'launch'], accentColor };
}

export const MUTATION_REGISTRY = {
  wrecking_ball: forgeMutation('wrecking_ball', 'Wrecking Ball', 'Enemies your hammer sends flying plow through the swarm. Each enemy they hit takes 60% of hammer damage (25% more per rank). They hit far more often than normal collisions do. At rank 3 and up, enemies they crash through also go flying.'),
  thermite_core: forgeMutation('thermite_core', 'Live Grenade', 'Your hits plant ticking molten charges on enemies (92 radius). Swinging at a charged enemy or slamming them into a crowd, wall, or pillar detonates the charge immediately for 85% of hammer damage per rank. Detonation flings fresh charges onto nearby enemies.', '#ff5544'),
  reverse_thrust: forgeMutation('reverse_thrust', 'Reverse Thrust', 'Your swings drag enemies toward the hammer head before impact. Each rank makes the pull stronger, and it tightens as enemies near the sweet spot. Gather the crowd, then swing through all of it.', '#ffd166'),
  hangfire: forgeMutation('hangfire', 'Hangfire', 'Launched enemies freeze at the top of their flight (0.3 seconds, +0.08 per rank), then detonate mid-air for 70% of hammer damage per rank.', '#ffd166'),
  ricochet_maul: forgeMutation('ricochet_maul', 'Ricochet Maul', `Enemies launched by your hammer bounce off arena walls, pillars, slag monoliths, and other enemies (2 bounces, +1 per rank). Each bounce hits ${pct(1 - RICOCHET_MAUL_DAMAGE_KEEP)} less than the last.`, '#fbbf24'),
  hammer_throw: forgeMutation('hammer_throw', 'Hammer Throw', 'Instead of a short swing, your hammer launches out along a rocket chain more than twice as far. It smashes through enemies and sticks briefly in walls or pillars, then reels the enemies it hit back into your sweet spot. You cannot swing again until it returns. Each extra rank flies farther and hits 20% harder.', '#fb923c'),
  slag_geyser: forgeMutation('slag_geyser', 'Slag Geyser', 'Entering Overdrive erupts molten slag monoliths out of the ground around you (3 monoliths, +1 per 2 ranks). Bat enemies into a monolith to break it. When a monolith shatters, it blasts molten shrapnel around you for 140% of hammer damage per rank.', '#ff5544'),
  parry_furnace: forgeMutation('parry_furnace', 'Parry Furnace', 'When your shield absorbs a hit, your hammer becomes ready again immediately and fires an instant Perfect Impact at the attacker, with a shockwave. Extra ranks widen and strengthen the counterblast.', '#5eead4'),
  // ---- KENSEI / KINETIC SLASH ----
  // Pruned patterns: pure stat-slug mutations were cut (razor_arc, siege_arrow,
  // aftershock_dash) — common items and skill-tree minors already serve as the
  // filler tuners. The weapon pools were then trimmed to the six deepest
  // identities per weapon (see WeaponArts for the whole-kit behaviors); the
  // shallower/overlapping patterns (kill-repeat slashes, crit-split blades,
  // charge banks, chill-shatter on Kensei, beam conversion, expire bursts)
  // were cut rather than diluted.
  vacuum_cut: {
    id: 'vacuum_cut',
    name: 'Vacuum Cut',
    description: `Your slashes pull enemies toward you instead of pushing them away, and so does Tempest Draw. Each extra rank makes your slashes bigger, pull harder, and deal a little more damage.`,
    weaponId: 'kinetic_slash',
    maxStacks: 999,
    infinite: true,
    tags: ['slash', 'vacuum'],
    accentColor: '#a855f7',
    abilityKnockbackSign: -1,
    abilityAccentColor: 0xa855f7,
    modifyStatsMult: (stats, stacks) => {
      stats.area *= softCap(1, 1.15, stacks + 1, 0.14);
      stats.damage *= 1 + 0.1 * (stacks - 1);
    },
    onFire: (proj) => {
      proj.vacuumMode = true;
      proj.color = 0xa855f7;
      proj.coreColor = 0xf5d0fe;
      if (!proj.tags.includes('vacuum')) proj.tags.push('vacuum');
    },
    onHit: (proj, enemy, ctx) => {
      const pullScale = Math.min(3.4, 0.9 + (ctx.stacks - 1) * 0.2);
      const pullStrength = -(Math.abs(proj.knockbackXY) * pullScale);
      ctx.emitVacuumPulse(enemy.x, enemy.y, enemy.z + 18, Math.min(90, 28 + ctx.stacks * 4));
      if (ctx.stacks >= 3) ctx.applySlow(enemy, Math.min(1.2, 0.3 + (ctx.stacks - 3) * 0.1));
      return { overrideKnockbackXY: pullStrength };
    },
  },
  // Preserve the original save key for Razor Tether.
  orbiting_edge: {
    id: 'orbiting_edge', name: 'Razor Tether', weaponId: 'kinetic_slash',
    description: 'Your slashes fly to their full range, then spin around you for 1.5 seconds. Moving or dashing makes the spinning blades sweep with cutting wires. While you have this, your base attack speed is reduced by 50% and your slashes deal 20% less damage. Each extra rank strengthens this effect and adds 10% more weapon damage.',
    tags: ['slash'], accentColor: '#22d3ee', maxStacks: 999, infinite: true,
    incompatibleWith: ['pinball_edge', 'boomerang_arc'],
    modifyStatsMult: (stats, stacks) => {
      // Trade-off while owned: -50% attack speed and -20% base damage; extra ranks add +10% damage on the reduced base.
      stats.cooldown /= 0.5;
      stats.damage *= 0.8 * (1 + 0.1 * (stacks - 1));
    },
  },
  sky_juggler: {
    id: 'sky_juggler', name: 'Sky-Juggler', weaponId: 'kinetic_slash',
    description: 'Every second attack launches the enemy into the air. You aim at enemies in the air first, and each hit on an airborne enemy makes the landing slam bigger (40% bigger each time). Each extra rank strengthens this effect and adds 10% more weapon damage.',
    tags: ['slash'], accentColor: '#93c5fd', maxStacks: 999, infinite: true,
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },
  pinball_edge: {
    id: 'pinball_edge', name: 'Pinball Edge', weaponId: 'kinetic_slash',
    description: 'Your slashes bounce off walls and pillars 3 times. Each bounce makes the slash 25% faster and 25% bigger. Dashing through your own slash resets its bounces and makes it always land critical hits. Each extra rank strengthens this effect and adds 10% more weapon damage.',
    tags: ['slash'], accentColor: '#fbbf24', maxStacks: 999, infinite: true,
    incompatibleWith: ['orbiting_edge'],
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },
  ink_brand: {
    id: 'ink_brand', name: 'Ink Brand', weaponId: 'kinetic_slash',
    description: 'Your slashes deal only 35% of their damage right away, but they leave a mark storing the rest. Dash through a marked enemy, or cast Tempest Draw, to deal 180% of the stored damage in one cut. Each extra rank strengthens this effect and adds 10% more weapon damage.',
    tags: ['slash'], accentColor: '#f472b6', maxStacks: 999, infinite: true,
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },
  far_crescent: {
    id: 'far_crescent', name: 'Far Crescent', weaponId: 'kinetic_slash',
    description: 'Your slashes reach 50% farther and stay alive 3 times as long, but while you have this your base attack speed is reduced by 15%. Each extra rank strengthens this effect and adds 10% more weapon damage.',
    tags: ['slash'], accentColor: '#a3e635', maxStacks: 999, infinite: true,
    modifyStatsMult: (stats, stacks) => {
      // Trade-off heals with ranks: -15% attack speed at rank 1, floor -10% at high ranks.
      stats.cooldown /= 0.85 + Math.min(0.05, 0.02 * (stacks - 1));
      stats.range *= Math.min(2.2, 1.5 * (1 + 0.05 * (stacks - 1)));
      stats.duration *= Math.min(4.5, 3 * (1 + 0.05 * (stacks - 1)));
      stats.area *= 1 + 0.04 * (stacks - 1);
      stats.damage *= 1 + 0.1 * (stacks - 1);
    },
    onFire: (proj) => {
      proj.color = 0xa3e635;
      proj.coreColor = 0xecfccb;
    },
  },
  spirit_loom: {
    id: 'spirit_loom', name: 'Spirit Loom', weaponId: 'spirit_bow',
    description: 'One arrow from each attack sticks where it lands for 4 seconds and connects with other stuck arrows that are close by. Enemies that touch the strings are slowed down and cut. Piercing Dawn electrifies every connected string. Each extra rank strengthens this effect and adds 10% more weapon damage.',
    tags: ['arrow'], accentColor: '#2dd4bf', maxStacks: 999, infinite: true,
    incompatibleWith: ['boomerang_arc'],
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },
  skewer_volley: {
    id: 'skewer_volley', name: 'Skewer Volley', weaponId: 'spirit_bow',
    description: 'Killed enemies stay stuck on your arrow. When that arrow smashes into another enemy or a pillar, it bursts into splinters that hit nearby enemies, keeping the original chance of a critical hit and any effects like burning or bleeding. Each extra rank strengthens this effect and adds 10% more weapon damage.',
    tags: ['arrow'], accentColor: '#fda4af', maxStacks: 999, infinite: true,
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },
  gravity_well: {
    id: 'gravity_well', name: 'Gravity Well', weaponId: 'spirit_bow',
    description: 'Your arrows fly 40% slower and stop when they hit something. Where they stop, a vortex appears for 2 seconds. It pulls enemies toward it and bends your arrows around it. While you have this mutation, your base attack speed is reduced by 30%. Each extra rank strengthens this effect and adds 10% more weapon damage.',
    tags: ['arrow'], accentColor: '#c084fc', maxStacks: 999, infinite: true,
    incompatibleWith: ['ricochet_fletching', 'boomerang_arc'],
    modifyStatsMult: (stats, stacks) => {
      // Trade-off heals with ranks: -30% attack speed at rank 1, floor -18% at high ranks.
      stats.cooldown /= 0.7 + Math.min(0.12, 0.02 * (stacks - 1));
      stats.damage *= 1 + 0.1 * (stacks - 1);
    },
  },
  echo_archer: {
    id: 'echo_archer', name: 'Echo Archer', weaponId: 'spirit_bow',
    description: 'Stand still for 1.2 seconds (or use Ghost Anchor) to create a copy of yourself that lasts 6 seconds. You can have up to 2 copies (3 at rank 4). They copy your arrows and your Piercing Dawn shots at 45% damage. Each extra rank strengthens this effect and adds 10% more weapon damage.',
    tags: ['arrow'], accentColor: '#a5b4fc', maxStacks: 999, infinite: true,
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },

  // ---- YUMI / SPIRIT BOW ----
  ricochet_fletching: {
    id: 'ricochet_fletching',
    name: 'Ricochet Fletching',
    description: `After an arrow hits an enemy, it bounces to a nearby enemy, then another. Each bounce loses ${pct(1 - RICOCHET_FLETCHING_DAMAGE_KEEP)} of its damage. Each extra rank adds one more bounce and makes your arrows deal 10% more damage.`,
    weaponId: 'spirit_bow',
    maxStacks: 999,
    infinite: true,
    tags: ['arrow', 'ricochet'],
    accentColor: '#38bdf8',
    modifyStatsMult: (stats, stacks) => {
      if (stacks > 1) stats.damage *= 1 + 0.1 * (stacks - 1);
    },
    onFire: (proj, ctx) => {
      if (proj.isAbility) return;
      proj.ricochetLeft = ctx.stacks + 1;
      proj.pierceLeft = Math.max(proj.pierceLeft, 1 + proj.ricochetLeft);
      proj.color = 0x38bdf8;
      if (!proj.tags.includes('ricochet')) proj.tags.push('ricochet');
    },
  },

  // ---- UNIVERSAL (6) ----
  enfeebling_edge: {
    id: 'enfeebling_edge',
    name: 'Enfeebling Edge',
    category: 'universal',
    description: 'Each hit weakens enemies for 3 seconds, reducing their speed and damage by 10% per stack. Every third hit interrupts attacks they are preparing and staggers them for half a second. Extra ranks extend the stagger.',
    tags: ['mark'], accentColor: '#a78bfa', maxStacks: 999, infinite: true,
    onHit: (_proj, enemy, ctx) => {
      enemy.weakenTimer = Math.min(5, 3 + (ctx.stacks - 1) * 0.25);
      enemy.weakenStacks = enemy.weakenStacks % 3 + 1;
      // Magnitude holds at its peak until the weaken expires instead of sawtoothing with the stagger counter.
      enemy.weakenPower = Math.min(3, (enemy.weakenPower ?? 0) + 1);
      const stagger = enemy.weakenStacks === 3;
      if (stagger) {
        ctx.interruptAttack(enemy);
        enemy.stunTimer = Math.max(enemy.stunTimer, softCap(0.5, 0.75, ctx.stacks));
      }
      ctx.pulse(stagger ? 'stagger' : 'weaken', enemy.x, enemy.y, enemy.z + 18, 0xa78bfa, stagger ? 62 : 18);
      return {};
    },
  },
  verdant_cadence: {
    id: 'verdant_cadence',
    name: 'Verdant Cadence',
    category: 'universal',
    description: 'Every fourth auto-attack deals 50% more damage and applies a Vitality Mark for 4 seconds. Killing a marked enemy restores 6 health and boosts movement speed by 55% for 1.25 seconds. Extra ranks restore 3 more health per kill.',
    tags: ['mark'], accentColor: '#34d399', maxStacks: 999, infinite: true,
    onFire: (proj, ctx) => {
      if (proj.isEcho || proj.isAbility || !ctx.attackCounter || ctx.attackCounter % 4) return;
      proj.verdant = true;
      proj.damage *= 1.5;
      proj.color = 0x10e794;
      proj.coreColor = 0xd1fae5;
      if (!proj.swingIndex) ctx.pulse('verdant', proj.x, proj.y, proj.z, proj.color, 48);
    },
    onHit: (proj, enemy, ctx) => {
      if (proj.verdant) {
        enemy.vitalityTimer = 4;
        ctx.pulse('vitality', enemy.x, enemy.y, enemy.z + 28, 0x34d399, 28);
      }
      return {};
    },
    onKill: (_proj, enemy, ctx) => {
      if (enemy.vitalityTimer <= 0) return;
      enemy.vitalityTimer = 0;
      ctx.healPlayer(6 + 3 * (ctx.stacks - 1));
      ctx.grantSlipstream(Math.min(2.5, 1.25 + (ctx.stacks - 1) * 0.15));
      ctx.pulse('bloom', ctx.playerX, ctx.playerY, 12, 0x6effbc, 68);
    },
  },
  twin_cadence: {
    id: 'twin_cadence',
    name: 'Echo Rhythm',
    description: `When you cast an ability (SPACE or E), it also repeats your weapon attack a moment later, dealing ${pct(TWIN_BASE_DMG)} damage, knocking back enemies around you, and making your abilities ready again sooner. Each extra rank makes the echo stronger and shortens the wait more.`,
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
      if (ctx.stacks >= 4) {
        ctx.spawnDelayedSlash({
          delay: 0.16,
          x: ctx.playerX,
          y: ctx.playerY,
          z: 26,
          angle: ctx.playerFacingAngle + Math.PI,
          damageMult: damageMult * 0.7,
          areaMult: 0.98,
          isEcho: true,
        });
      }
      const shockDmg = Math.max(12, Math.round(ctx.weaponDamage * (0.6 + (ctx.stacks - 1) * 0.2)));
      ctx.triggerShockwave(ctx.playerX, ctx.playerY, 105 + Math.min(80, (ctx.stacks - 1) * 8), shockDmg, 0xe879f9, false, 0, 180, 70, 'echo_rhythm_beat');
      ctx.reduceAbilityCooldownRatio(Math.min(0.3, 0.1 + (ctx.stacks - 1) * 0.04));
    },
  },
  mark_of_ruin: {
    id: 'mark_of_ruin',
    name: 'Mark of Ruin',
    description: `Your hits mark enemies so they take extra damage from critical hits and explode when killed. Hitting a marked enemy transfers the mark to the nearest unmarked enemy behind them, increasing mark damage by ${pct(RUIN_BRAND_AMP_PER_JUMP)} per jump (up to ${RUIN_BRAND_MAX_JUMPS} jumps). Each extra rank makes the explosions deal ${pct(RUIN_STACK_DMG)} more damage.`,
    maxStacks: 999,
    infinite: true,
    tags: ['mark', 'crit'],
    accentColor: '#f43f5e',
    onHit: (_proj, enemy, ctx) => {
      const dur = Math.min(8, 3.5 + ctx.stacks * 0.6);
      if (enemy.markedTimer > 0) {
        ctx.bounceMark(enemy, ctx.hitDirX, ctx.hitDirY, dur);
      } else {
        ctx.markEnemy(enemy, dur);
      }
      return {};
    },
    onKill: (proj, enemy, ctx) => {
      if (enemy.markedTimer <= 0 || !canProc(ctx.procCoeff)) return;
      const scale = critProcScale(ctx.procCritTier);
      const rad = Math.round(softCap(RUIN_BASE_RAD, 170, ctx.stacks, 0.22) * (1 + 0.15 * (scale - 1)));
      const baseDmg = proj ? proj.damage : ctx.weaponDamage;
      const dmg = Math.max(10, Math.round(baseDmg * (RUIN_BASE_DMG + (ctx.stacks - 1) * RUIN_STACK_DMG) * (1 + 0.25 * (scale - 1))));
      ctx.spawnEmberBurst(enemy.x, enemy.y, rad, dmg);
    },
  },
  frenzy_tempo: {
    id: 'frenzy_tempo',
    name: 'Adrenaline Surge',
    description: `Casting an ability or getting hit gives you a short surge. You move faster, attack faster, and land critical hits more often, and a golden blast bursts around you. Each extra rank makes the surge stronger and the blast bigger.`,
    slotBadge: 'KIT',
    category: 'universal',
    maxStacks: 999,
    infinite: true,
    tags: ['echo', 'ability'],
    accentColor: '#fb7185',
    onAbilityCast: (_slot, ctx) => {
      ctx.triggerAdrenaline(Math.min(5.5, 2.2 + (ctx.stacks - 1) * 0.45));
      const dmg = Math.max(14, Math.round(ctx.weaponDamage * (0.7 + (ctx.stacks - 1) * 0.25)));
      ctx.triggerShockwave(ctx.playerX, ctx.playerY, 118, dmg, 0xfbbf24, false, 0, 170, 90, 'adrenaline_pulse');
    },
    onPlayerHurt: (ctx) => {
      ctx.triggerAdrenaline(Math.min(6, 2.8 + (ctx.stacks - 1) * 0.5));
      const dmg = Math.max(18, Math.round(ctx.weaponDamage * (0.9 + (ctx.stacks - 1) * 0.35)));
      ctx.triggerShockwave(ctx.playerX, ctx.playerY, 145, dmg, 0xfb7185, true, 0, 260, 120, 'adrenaline_pulse');
    },
  },
  executioners_edge: {
    id: 'executioners_edge',
    name: 'Soul Reaper',
    description: `Enemies below 35% health take 35% more damage from your weapon hits. Every 5 extra ranks raise that threshold by 5% and each extra rank adds 20% more damage. Excess damage on a killing blow launches as a piercing spirit bolt into the next enemy, carrying 50% of that excess damage (plus 25% more per rank), capped at 100% of the slain enemy's max health (plus 50% more per rank). The bolt rolls critical hits with your weapon's critical-hit chance and critical-hit damage, and only one bolt can be in flight at a time.`,
    slotBadge: 'KILL',
    category: 'universal',
    maxStacks: 999,
    infinite: true,
    tags: ['crit', 'mark'],
    accentColor: '#ef4444',
    getDamageMult: (enemy, stacks) => {
      const ratio = enemy.hp / Math.max(1, enemy.maxHp);
      // Uncapped: threshold rises +5% every 5 ranks past the old 45% ceiling (bonus still scales at 100%+).
      const threshold = 0.35 + Math.floor((stacks - 1) / 5) * 0.05;
      if (ratio <= threshold) return 1 + EXEC_LOW_BONUS_BASE + (stacks - 1) * EXEC_LOW_BONUS_STACK;
      return 1;
    },
    onKill: (proj, enemy, ctx) => {
      if (!canProc(ctx.procCoeff)) return;
      // Carry-over only: bolt is pure overkill scaled by stacks, no flat weapon-damage fallback.
      const carryRatio = 0.5 + (ctx.stacks - 1) * 0.25;
      const cap = Math.round(enemy.maxHp * (1 + (ctx.stacks - 1) * 0.5));
      if (ctx.overkillDamage > 0) {
        const dmg = Math.min(cap, Math.max(10, Math.round(ctx.overkillDamage * carryRatio)));
        const pierce = Math.min(8, 2 + ctx.stacks);
        // Bolt kills chain: spend the killer bolt (life 0, released by the
        // projectile loop right after this hit) so the one-in-flight cap lets
        // its successor spawn instead of flying on alongside it.
        if (proj?.isOverkillBolt) {
          proj.life = 0;
          proj.pierceLeft = 0;
        }
        ctx.spawnOverkillBolt(enemy.x, enemy.y, enemy.z + 20, enemy.id, dmg, pierce);
      }
    },
  },
  boomerang_arc: {
    id: 'boomerang_arc',
    name: 'Boomerang Arc',
    description: `Your weapon shots and slash waves pause at max range and snap back toward your current position. Return hits deal 60% damage but deal 20% more critical-hit damage. Each extra rank adds 15% more weapon damage, 15% more damage on return critical hits, and a faster return.`,
    slotBadge: 'WEAPON',
    category: 'universal',
    // Maul swings are instantaneous strikes, not traveling shots, so the return trip can never happen.
    excludedWeaponIds: ['thruster_maul'],
    incompatibleWith: ['orbiting_edge', 'gravity_well', 'spirit_loom'],
    maxStacks: 999,
    infinite: true,
    tags: ['slash', 'arrow', 'ricochet'],
    accentColor: '#fb923c',
    modifyStatsMult: (stats, stacks) => {
      stats.damage *= 1 + BOOMERANG_STACK_DAMAGE_BONUS * (stacks - 1);
    },
    onFire: (proj, ctx) => {
      if (proj.isAbility || proj.isChargedShot || proj.isSplitChild || proj.orbitActive) return;
      proj.boomerangMode = true;
      proj.boomerangState = 0;
      proj.boomerangPauseTimer = 0;
      proj.boomerangReturnCritBonus = Math.min(
        BOOMERANG_RETURN_CRIT_CAP,
        BOOMERANG_RETURN_CRIT_BONUS + (ctx.stacks - 1) * BOOMERANG_STACK_CRIT_BONUS,
      );
      proj.pierceLeft = Math.max(proj.pierceLeft, 2);
    },
  },
  hang_time_anchor: {
    id: 'hang_time_anchor',
    name: 'Hang-Time Anchor',
    description: `Enemies launched high into the air freeze in mid-air for 0.75 seconds before slamming down at double gravity, creating a small pull crater when they land. Each extra rank widens the crater and strengthens the slam.`,
    slotBadge: 'AIR',
    category: 'universal',
    maxStacks: 999,
    infinite: true,
    tags: ['launch', 'vacuum'],
    accentColor: '#818cf8',
    modifyStatsFlat: (stats, stacks) => {
      stats.knockbackZ += 55 + (stacks - 1) * 18;
    },
  },
  phase_shifter: {
    id: 'phase_shifter',
    name: 'Phase Pulse',
    description: `Every few seconds, a protective pulse automatically bursts out around you. It damages and slows down nearby enemies, knocks them back, and destroys enemy shots flying at you.`,
    slotBadge: 'AURA',
    category: 'universal',
    maxStacks: 999,
    infinite: true,
    tags: ['vacuum', 'defense'],
    accentColor: '#38bdf8',
    onTick: (dt, _moveMag, ctx) => {
      const interval = Math.max(2.0, 5.8 - 3.6 * (1 - Math.exp(-(ctx.stacks - 1) * 0.3)));
      if (!ctx.tickTimer('phase', dt, interval)) return;
      const rad = Math.round(softCap(148, 92, ctx.stacks, 0.25));
      const dmg = Math.max(16, Math.round(ctx.weaponDamage * (0.65 + (ctx.stacks - 1) * 0.3)));
      ctx.triggerShockwave(ctx.playerX, ctx.playerY, rad, dmg, 0x38bdf8, true, Math.min(4, 2.2 + (ctx.stacks - 1) * 0.3), 200, 60, 'phase_pulse');
    },
  },
  titan_frame: {
    id: 'titan_frame',
    name: 'Titan Retaliation',
    description: `You gain more health, take less damage from every hit, and resist being shoved, pulled, or launched. When you are hit, a shockwave bursts out around you and launches nearby enemies into the air.`,
    slotBadge: 'DEFENSE',
    category: 'universal',
    maxStacks: 999,
    infinite: true,
    tags: ['defense', 'launch'],
    accentColor: '#f59e0b',
    modifyStatsFlat: (stats, stacks) => {
      // Overflow past the DR/resist caps converts to bonus health so ranks never go dead.
      const overflowRanks = Math.max(0, stacks - 6);
      stats.maxHpBonus += 24 * stacks + overflowRanks * 12;
      stats.damageReduction += Math.min(0.3, 0.05 * stacks);
      stats.displacementResist += Math.min(0.45, 0.05 * stacks);
    },
    onPlayerHurt: (ctx) => {
      const rad = Math.round(softCap(175, 95, ctx.stacks, 0.25));
      const dmg = Math.max(24, Math.round(ctx.weaponDamage * (1.3 + (ctx.stacks - 1) * 0.55)));
      ctx.triggerShockwave(ctx.playerX, ctx.playerY, rad, dmg, 0xf59e0b, true, 0, 340, 220, 'titan_retaliate');
    },
  },

  // ---- KENSEI PASSIVE & ABILITY MUTATIONS (4) ----
  slipstream_surge: {
    id: 'slipstream_surge',
    name: 'Slipstream Surge',
    description: `Kills refill your Momentum. When Momentum is full, all of your damage is increased (by 20% for each rank you take). Moving fast while in Flow State leaves wind bursts behind you that damage enemies.`,
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'kensei',
    maxStacks: 999,
    infinite: true,
    tags: ['echo'],
    accentColor: '#a78bfa',
    modifyPassive: (params, stacks) => {
      params.momentumOnKill += Math.min(0.4, 0.1 + (stacks - 1) * 0.03);
      params.overdriveDamageBonus += 0.2 * stacks;
    },
    onTick: (dt, moveMag, ctx) => {
      if (!ctx.isOverdrive || moveMag < 0.25) return;
      if (!ctx.tickTimer('trail', dt, Math.max(0.35, 0.55 - (ctx.stacks - 1) * 0.03))) return;
      const dmg = Math.max(12, Math.round(ctx.weaponDamage * (0.5 + (ctx.stacks - 1) * 0.25)));
      ctx.triggerShockwave(ctx.playerX, ctx.playerY, 96 + Math.min(120, (ctx.stacks - 1) * 10), dmg, 0xa78bfa, false, 0, 140, 60, 'slipstream_boom');
    },
  },
  blood_tempo: {
    id: 'blood_tempo',
    name: 'Blood Tempo',
    description: `Flow State lasts longer after you stop moving. Kills made while in Flow State give you a burst of speed. Each extra rank makes both last longer.`,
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
    onKill: (_proj, enemy, ctx) => {
      if (!ctx.isOverdrive) return;
      ctx.grantSlipstream(Math.min(BLOOD_SLIPSTREAM_CAP, BLOOD_SLIPSTREAM_BASE + (ctx.stacks - 1) * BLOOD_SLIPSTREAM_STACK));
      if (ctx.isSlipstreaming && canProc(ctx.procCoeff)) {
        const dmg = Math.max(10, Math.round(ctx.weaponDamage * (0.4 + (ctx.stacks - 1) * 0.1)));
        ctx.triggerShockwave(enemy.x, enemy.y, 72 + Math.min(80, (ctx.stacks - 1) * 8), dmg, 0xc084fc, false, 0, 140, 60, 'blood_tempo_whip');
      }
    },
  },
  resonant_edge: {
    id: 'resonant_edge',
    name: 'Resonant Edge',
    description: `When your sword slashes land a critical hit, a golden ring bursts out from that enemy and damages nearby enemies, knocking them back. Each extra rank makes the ring wider and deal more damage.`,
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'kensei',
    maxStacks: 999,
    infinite: true,
    tags: ['crit', 'slash'],
    accentColor: '#fde047',
    onHit: (proj, enemy, ctx) => {
      if (!ctx.isCrit || proj.isAbility) return {};
      // The ring grows with the crit tier: tier 2 swings wider/harder and sheds a shard.
      const scale = critProcScale(ctx.procCritTier);
      const rad = Math.round(softCap(92, 120, ctx.stacks, 0.25) * (1 + 0.3 * (scale - 1)));
      const dmg = Math.max(8, Math.round(ctx.weaponDamage * (0.35 + (ctx.stacks - 1) * 0.15) * (1 + 0.5 * (scale - 1))));
      ctx.triggerShockwave(enemy.x, enemy.y, rad, dmg, 0xfde047, false, 0, 150, 80, 'resonant_ping');
      const shards = Math.min(3, (scale - 1) + (ctx.stacks >= 3 ? 1 : 0));
      for (let i = 0; i < shards; i++) ctx.spawnPrismShard(enemy.x, enemy.y, enemy.z + 18, enemy.id, Math.round(dmg * 0.6), 0xfde047);
      return {};
    },
  },
  phantom_stride: {
    id: 'phantom_stride',
    name: 'Phantom Stride',
    description: `When you use Gale Step (SPACE), it leaves a trail of delayed slashing waves behind you and gives you a burst of speed after dashing. Each extra rank makes dash damage stronger.`,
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
        params.dashWakeEchoCount = Math.min(3, 1 + Math.floor((stacks - 1) / 2));
        params.dashMomentumGain = Math.min(0.9, params.dashMomentumGain + 0.1 * stacks);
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
    description: `Tempest Draw (E) now sends out a second ring right after the first (extra ranks add more rings), and Gale Step (SPACE) is ready again sooner. Each extra rank makes Tempest Draw deal 10% more damage.`,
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
        params.tempestRingCount = Math.min(4, 2 + Math.floor((stacks - 1) / 3));
        params.damageMult *= 1 + 0.1 * stacks;
      }
    },
    onAbilityCast: (slot, ctx) => {
      if (slot !== 1) return;
      ctx.reduceAbilityCooldownRatio(Math.min(0.45, 0.2 + (ctx.stacks - 1) * 0.05));
    },
  },
  sky_step_vault: {
    id: 'sky_step_vault',
    name: 'Sky-Step Vault',
    description: `Gale Step (SPACE) arcs high into the air instead of sliding along the floor, letting you leap cleanly over enemies, shots, and pillars before slamming down in a shockwave that launches nearby enemies upward. Each extra rank boosts dash damage by 20%.`,
    category: 'ability',
    slotBadge: 'SPACE',
    characterId: 'kensei',
    maxStacks: 999,
    infinite: true,
    tags: ['launch', 'defense'],
    accentColor: '#06b6d4',
    incompatibleWith: ['stillwater_step'],
    modifyAbility: (id, params, stacks) => {
      if (id === 'gale_step') {
        params.skyStepVault = true;
        params.dashDamageMult *= 1 + 0.2 * stacks;
        params.dashFinishBurstRadius = Math.max(params.dashFinishBurstRadius, 138 + (stacks - 1) * 18);
        params.dashFinishBurstDamageMult = Math.max(params.dashFinishBurstDamageMult, 1.35 + (stacks - 1) * 0.2);
      }
    },
  },
  stillwater_step: {
    id: 'stillwater_step',
    name: 'Stillwater Step',
    description: `Gale Step (SPACE) slows every enemy you dash through by 55% for 1.4 seconds at the first rank. Each extra rank makes the slow stronger and longer, and makes Gale Step deal more damage.`,
    category: 'ability',
    slotBadge: 'SPACE',
    characterId: 'kensei',
    maxStacks: 999,
    infinite: true,
    tags: ['slash', 'defense'],
    accentColor: '#5eead4',
    incompatibleWith: ['sky_step_vault'],
    modifyAbility: (id, params, stacks) => {
      if (id === 'gale_step') {
        params.dashStilling = true;
        params.dashStillDuration = Math.max(params.dashStillDuration, Math.min(4.5, 1.4 + (stacks - 1) * 0.35));
        params.dashStillStrength = Math.max(params.dashStillStrength, Math.min(0.8, 0.55 + (stacks - 1) * 0.05));
        params.dashDamageMult *= 1 + 0.15 * stacks;
      }
    },
  },
  rolling_squall: {
    id: 'rolling_squall',
    name: 'Rolling Squall',
    description: `Instead of staying anchored at your feet, Tempest Draw (E) launches forward as a slow-moving traveling tornado that scoops up enemies and slams them into arena walls or pillars. Each extra rank makes the tornado faster, longer-lived, and wider, and boosts Tempest Draw damage by 10%.`,
    category: 'ability',
    slotBadge: 'E',
    characterId: 'kensei',
    maxStacks: 999,
    infinite: true,
    tags: ['slash', 'vacuum'],
    accentColor: '#e11d48',
    incompatibleWith: ['anchored_cyclone'],
    modifyAbility: (id, params, stacks) => {
      if (id === 'tempest_draw') {
        params.rollingSquall = true;
        params.squallSpeed = Math.min(350, 225 + (stacks - 1) * 15);
        params.squallLife = Math.min(5, 2.8 + (stacks - 1) * 0.3);
        params.squallRadiusBonus = Math.min(100, (stacks - 1) * 10);
        params.damageMult *= 1 + 0.1 * stacks;
      }
    },
  },
  anchored_cyclone: {
    id: 'anchored_cyclone',
    name: 'Anchored Cyclone',
    description: `Tempest Draw (E) cuts enemies around you right away, then leaves a cyclone spinning where you stood for 3.5 seconds. The cyclone drags nearby enemies into its center and cuts them again and again. Each extra rank makes the cyclone last longer, grow wider, and pull harder (at rank 4 it starts drifting toward enemies), and boosts Tempest Draw damage by 10%.`,
    category: 'ability',
    slotBadge: 'E',
    characterId: 'kensei',
    maxStacks: 999,
    infinite: true,
    tags: ['slash', 'vacuum'],
    accentColor: '#e879f9',
    incompatibleWith: ['rolling_squall'],
    modifyAbility: (id, params, stacks) => {
      if (id === 'tempest_draw') {
        params.anchoredCyclone = true;
        params.cycloneDuration = Math.min(7, 3.5 + (stacks - 1) * 0.4);
        params.cycloneRadiusBonus = Math.min(120, (stacks - 1) * 12);
        params.cyclonePull = 95 + (stacks - 1) * 15;
        params.cycloneDrift = stacks >= 4;
        params.damageMult *= 1 + 0.1 * stacks;
      }
    },
  },

  // ---- YUMI PASSIVE & ABILITY MUTATIONS (5) ----
  still_eye: {
    id: 'still_eye',
    name: 'Still Eye',
    description: `Standing still builds your Focus. While you stand still, a spirit pulse regularly bursts out around you, damaging enemies, pushing crowds back, and destroying enemy shots.`,
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'yumi',
    maxStacks: 999,
    infinite: true,
    tags: ['crit', 'defense'],
    accentColor: '#a78bfa',
    modifyPassive: (params, stacks) => {
      params.standStillFocusRate += Math.min(0.9, 0.2 * stacks);
      params.overdriveDamageBonus += 0.2 * stacks;
    },
    onTick: (dt, _moveMag, ctx) => {
      if (!ctx.isStandingStill) return;
      if (!ctx.tickTimer('still', dt, Math.max(1.1, 2.6 - (ctx.stacks - 1) * 0.2))) return;
      const dmg = Math.max(14, Math.round(ctx.weaponDamage * (0.8 + (ctx.stacks - 1) * 0.3)));
      ctx.triggerShockwave(ctx.playerX, ctx.playerY, 138 + Math.min(102, (ctx.stacks - 1) * 12), dmg, 0xa78bfa, true, 1.6, 260, 80, 'still_eye_shutter');
    },
  },
  hunters_mark: {
    id: 'hunters_mark',
    name: "Hunter's Sight",
    description: `If an arrow flies a long way before hitting an enemy, that enemy is marked. Marked enemies take bonus damage from your weapon hits. Each extra rank makes the mark last longer, trigger from closer away, and hit harder.`,
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'yumi',
    maxStacks: 999,
    infinite: true,
    tags: ['crit', 'mark'],
    accentColor: '#c084fc',
    getDamageMult: (enemy, stacks) => (enemy.markedTimer > 0 ? 1.1 + (stacks - 1) * 0.04 : 1),
    onHit: (proj, enemy, ctx) => {
      if (proj.isAbility) return {};
      const travel = Math.hypot(enemy.x - proj.startX, enemy.y - proj.startY);
      const threshold = Math.max(120, HUNTER_MARK_RANGE - (ctx.stacks - 1) * 10);
      if (travel < threshold) return {};
      const wasMarked = enemy.markedTimer > 0;
      ctx.markEnemy(enemy, Math.min(HUNTER_MARK_MAX_DUR, HUNTER_MARK_BASE_DUR + (ctx.stacks - 1) * HUNTER_MARK_STACK_DUR));
      if (!wasMarked && ctx.stacks >= 3) {
        ctx.spawnPrismShard(enemy.x, enemy.y, enemy.z + 18, enemy.id, Math.max(8, Math.round(ctx.weaponDamage * 0.4)), 0xc084fc);
      }
      return {};
    },
  },
  triple_dawn: {
    id: 'triple_dawn',
    name: 'Triple Dawn',
    description: `Piercing Dawn (SPACE) fires extra arrows angled off to the sides (up to 6 extra), and each extra rank also makes Piercing Dawn deal 15% more damage.`,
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
        params.damageMult *= 1 + 0.15 * stacks;
      }
    },
  },
  rapid_dawn: {
    id: 'rapid_dawn',
    name: 'Quick Dawn',
    description: `Piercing Dawn (SPACE) charges faster, and every enemy it defeats makes it ready again sooner and launches a spirit shard at a nearby enemy. Each extra rank also makes Piercing Dawn deal 10% more damage.`,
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
        params.damageMult *= 1 + 0.1 * stacks;
      }
    },
    onKill: (_proj, enemy, ctx) => {
      if (ctx.damageSource !== 'ability' || !canProc(ctx.procCoeff)) return;
      ctx.spawnPrismShard(enemy.x, enemy.y, enemy.z + 18, enemy.id, Math.max(8, Math.round(ctx.weaponDamage * (0.3 + (ctx.stacks - 1) * 0.05))), 0x34d399);
    },
  },
  frostfall_ring: {
    id: 'frostfall_ring',
    name: 'Frostfall Ring',
    description: `Starfall Volley (E) arrows chill enemies, slowing them down. When a slowed-down enemy dies, it shatters in an icy blast that damages nearby enemies.`,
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
        params.damageMult *= 1 + 0.1 * stacks;
      }
    },
    onKill: (proj, enemy, ctx) => {
      if (enemy.slowTimer <= 0 || !canProc(ctx.procCoeff)) return;
      const scale = critProcScale(ctx.procCritTier);
      const rad = Math.round(softCap(78, 95, ctx.stacks, 0.22) * (1 + 0.15 * (scale - 1)));
      const baseDmg = proj ? proj.damage : ctx.weaponDamage;
      const dmg = Math.max(12, Math.round(baseDmg * (0.5 + (ctx.stacks - 1) * 0.2) * (1 + 0.25 * (scale - 1))));
      ctx.spawnFrostBurst(enemy.x, enemy.y, rad, dmg, enemy.id);
    },
  },
  shutter_freeze: {
    id: 'shutter_freeze',
    name: 'Shutter Freeze',
    description: `Reaching full Focus emits a clarity pulse that freezes nearby enemy shots in mid-air for 2 seconds. Walking through frozen shots erases them and makes Piercing Dawn (SPACE) ready again 0.15 seconds sooner for each shot cleared. Each extra rank widens and lengthens the freeze, clears shots faster, and increases full Focus damage by 10%.`,
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'yumi',
    maxStacks: 999,
    infinite: true,
    tags: ['defense', 'ability'],
    accentColor: '#38bdf8',
    modifyPassive: (params, stacks) => {
      params.shutterFreeze = true;
      params.overdriveDamageBonus += 0.1 * stacks;
    },
  },
  horizon_sweep: {
    id: 'horizon_sweep',
    name: 'Horizon Sweep',
    description: `Instead of firing one static line, Piercing Dawn (SPACE) fires as a wide beam arc that cuts across the arena, pushing hit enemies sideways and erasing enemy shots across the whole sweep. Each extra rank widens and lengthens the sweep and boosts Piercing Dawn damage by 10%.`,
    category: 'ability',
    slotBadge: 'SPACE',
    characterId: 'yumi',
    maxStacks: 999,
    infinite: true,
    tags: ['slash', 'defense'],
    accentColor: '#10b981',
    modifyAbility: (id, params, stacks) => {
      if (id === 'piercing_dawn') {
        params.horizonSweep = true;
        params.beamArcRad = Math.min((150 * Math.PI) / 180, HORIZON_SWEEP_ARC_RAD + (stacks - 1) * ((10 * Math.PI) / 180));
        params.beamRange = Math.min(800, 540 + (stacks - 1) * 25);
        params.beamDuration = Math.min(0.6, 0.34 + (stacks - 1) * 0.03);
        params.damageMult *= 1 + 0.1 * stacks;
      }
    },
  },
  dawn_lance: {
    id: 'dawn_lance',
    name: 'Dawn Lance',
    description: `Reverses Afterimage Vault. Firing Piercing Dawn (SPACE) pulls Yumi forward along the beam path to the last enemy pierced (or max range), triggering a knockback burst on arrival and instantly refreshing Focus. Each extra rank makes the arrival burst bigger and stronger, and boosts Piercing Dawn damage by 10%.`,
    category: 'ability',
    slotBadge: 'SPACE',
    characterId: 'yumi',
    maxStacks: 999,
    infinite: true,
    tags: ['arrow', 'echo'],
    accentColor: '#f59e0b',
    modifyAbility: (id, params, stacks) => {
      if (id === 'piercing_dawn') {
        params.dawnLance = true;
        params.dawnBurstRadius = 148 + (stacks - 1) * 18;
        params.dawnBurstDamageMult = 2.1 + (stacks - 1) * 0.2;
        params.damageMult *= 1 + 0.1 * stacks;
      }
    },
  },
  curtain_barrage: {
    id: 'curtain_barrage',
    name: 'Curtain Barrage',
    description: `Reshapes Starfall Volley (E) from a circle into a wide rectangular wall of sky arrows perpendicular to your aim that marches forward for 3 seconds and pushes enemies backward into arena walls and pillars. Starfall Volley is ready again in 12 seconds instead of 18 while you have this. Each extra rank makes the wall last longer, wider, and rain faster, and boosts Starfall Volley damage by 10%.`,
    category: 'ability',
    slotBadge: 'E',
    characterId: 'yumi',
    maxStacks: 999,
    infinite: true,
    tags: ['arrow', 'volley'],
    accentColor: '#facc15',
    incompatibleWith: ['orbital_halo'],
    modifyAbility: (id, params, stacks) => {
      if (id === 'starfall_volley') {
        params.curtainBarrage = true;
        params.cooldownMult *= 12 / 18;
        params.curtainDuration = Math.min(6, 3 + (stacks - 1) * 0.4);
        params.curtainWidthBonus = Math.min(360, (stacks - 1) * 45);
        params.curtainTickInterval = Math.max(0.14, 0.24 * Math.pow(0.92, stacks - 1));
        params.damageMult *= 1 + 0.1 * stacks;
      }
    },
  },
  orbital_halo: {
    id: 'orbital_halo',
    name: 'Orbital Halo',
    description: `Anchors Starfall Volley (E) around Yumi as a moving ring at a fixed distance for 4.5 seconds, raining continuous sky arrows along the perimeter as you move instead of dropping in one stationary zone, from 4 ring points at rank 1. Each extra rank widens and lengthens the ring, rains faster, and adds more ring points, and boosts Starfall Volley damage by 10%.`,
    category: 'ability',
    slotBadge: 'E',
    characterId: 'yumi',
    maxStacks: 999,
    infinite: true,
    tags: ['arrow', 'echo'],
    accentColor: '#fbbf24',
    incompatibleWith: ['curtain_barrage'],
    modifyAbility: (id, params, stacks) => {
      if (id === 'starfall_volley') {
        params.orbitalHalo = true;
        params.haloRadius = Math.min(320, ORBITAL_HALO_RADIUS + (stacks - 1) * 12);
        params.haloDuration = Math.min(8, ORBITAL_HALO_DURATION + (stacks - 1) * 0.5);
        params.haloTickInterval = Math.max(0.13, 0.22 - (stacks - 1) * 0.01);
        params.haloNodeCount = Math.min(8, 4 + Math.floor((stacks - 1) / 2));
        params.damageMult *= 1 + 0.1 * stacks;
      }
    },
  },

  // ---- RAIGO PASSIVE & ABILITY MUTATIONS (6) ----
  vent_jump: {
    id: 'vent_jump',
    name: 'Vent Jump',
    description: `When your hammer is ready and enemies sit outside your swing reach, spend 20% Pressure or Overdrive time to rocket-leap straight onto the nearest cluster and slam down with a blast. Each extra rank widens the leap reach and strengthens the landing slam.`,
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'raigo',
    maxStacks: 999,
    infinite: true,
    tags: ['launch', 'echo'],
    accentColor: '#fb923c',
  },
  overpressure_gambit: {
    id: 'overpressure_gambit',
    name: 'Overpressure Gambit',
    description: `Natural shield recovery slows down outside Forge Bastion, but Pressure can surge past 100% into unstable Overpressure. The higher it climbs, the faster you swing and the harder you launch enemies. Stopping combat or casting Forge Bastion (E) dumps the whole bar to restore shield and blast nearby enemies.`,
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'raigo',
    maxStacks: 999,
    infinite: true,
    tags: ['defense', 'launch'],
    accentColor: '#ff5544',
  },
  rocket_harpoon: {
    id: 'rocket_harpoon',
    name: 'Rocket Harpoon',
    description: `Instead of charging forward yourself, Jet Ram (SPACE) fires the hammer ahead as a rocket. It scoops enemies into the first wall, pillar, or Brute and deals damage, then reels back along its chain. You stay free to move and dodge. Jet Ram is ready again in 7 seconds instead of 9 while you have this, and every hammer hit restores 2 shield and 2 Pressure per rank. Each extra rank makes the hammer fly farther and hit harder.`,
    category: 'ability',
    slotBadge: 'SPACE',
    characterId: 'raigo',
    maxStacks: 999,
    infinite: true,
    tags: ['launch', 'defense'],
    accentColor: '#ff7a18',
    incompatibleWith: ['tether_tow'],
    modifyAbility: (id, params) => {
      if (id === 'jet_ram') params.cooldownMult *= 7 / 9;
    },
  },
  tether_tow: {
    id: 'tether_tow',
    name: 'Tether Tow',
    description: `Instead of charging straight ahead, Jet Ram (SPACE) hooks a steel cable onto the nearest pillar, slag monolith, or planted anchor. It whips you in a circular orbit around it. The orbit pulls nearby enemies inward. Enemies pinned to you crash into the center when you release. Using Tether Tow restores 10 shield and adds 10 Pressure. Each extra rank widens the orbit and speeds it up.`,
    category: 'ability',
    slotBadge: 'SPACE',
    characterId: 'raigo',
    maxStacks: 999,
    infinite: true,
    tags: ['launch', 'vacuum'],
    accentColor: '#ffb52a',
    incompatibleWith: ['rocket_harpoon'],
  },
  furnace_conveyor: {
    id: 'furnace_conveyor',
    name: 'Furnace Conveyor',
    description: `Reshapes Forge Bastion (E) from a round ring into a long magnetic floor trench aimed ahead of you. Enemies and slowed shots slide steadily down the belt toward the far end, pushing crowds against walls or into your sweet spot. Each extra rank lengthens the trench and pushes harder.`,
    category: 'ability',
    slotBadge: 'E',
    characterId: 'raigo',
    maxStacks: 999,
    infinite: true,
    tags: ['vacuum', 'defense'],
    accentColor: '#ffd166',
    incompatibleWith: ['smelting_pit'],
  },
  smelting_pit: {
    id: 'smelting_pit',
    name: 'Smelting Pit',
    description: `Turns Forge Bastion (E) into a sunken pit with raised golden walls around it. Enemies inside sink slowly and take fire damage. Batted enemies bounce back and forth across the pit. Swinging from the rim launches enemies higher and faster. Each extra rank widens the pit and boosts every bounce.`,
    category: 'ability',
    slotBadge: 'E',
    characterId: 'raigo',
    maxStacks: 999,
    infinite: true,
    tags: ['launch', 'ember'],
    accentColor: '#ffce68',
    incompatibleWith: ['furnace_conveyor'],
  },

  // ---- KYOKA / PRISM-LOCK RIFLE (6 WEAPON + 9 KIT = 15) ----
  tri_chamber_volley: {
    id: 'tri_chamber_volley',
    name: 'Tri-Chamber Volley',
    description: 'Every trigger pull fires one Primer, one Detonator, and one Lance shard together in a tight burst, spending 3 shards per pull. Each shard deals 35% less damage. Extra ranks widen Detonator splash by 12%, and every 2nd rank adds 1 extra cycling shard (up to 3 extra).',
    category: 'weapon',
    weaponId: 'prism_lock_rifle',
    maxStacks: 999,
    infinite: true,
    tags: ['arrow', 'volley'],
    accentColor: '#22d3ee',
    incompatibleWith: ['single_bore_prism'],
    modifyStatsMult: (stats, stacks) => {
      stats.damage *= 1 + 0.10 * (stacks - 1);
    },
  },
  single_bore_prism: {
    id: 'single_bore_prism',
    name: 'Single-Bore Prism',
    description: 'Cuts fire rate and magazine size in half, then merges every shot into a heavy light beam dealing 3.2 times damage with 4 extra enemy passes and full trigger odds. Each extra rank adds 1 more enemy pass and widens the beam by 18%. Rank 3 and up bursts a crystal echo ring when a beam passes through 2 or more enemies.',
    category: 'weapon',
    weaponId: 'prism_lock_rifle',
    maxStacks: 999,
    infinite: true,
    tags: ['arrow', 'pierce'],
    accentColor: '#818cf8',
    incompatibleWith: ['tri_chamber_volley', 'scatter_crystal'],
    modifyStatsMult: (stats, stacks) => {
      stats.cooldown *= 2;
      stats.damage *= 1 + 0.1 * (stacks - 1);
    },
  },
  scatter_crystal: {
    id: 'scatter_crystal',
    name: 'Scatter Crystal',
    description: 'Every shot fans out into a 5-shard cone at shorter range. Each shard deals 55% damage, range drops by 45%, and fire rate drops by 20%. Each extra rank adds 1 more shard to the cone (up to 11) and stronger pushback. Rank 2 and up lets every shard pass through 1 extra enemy.',
    category: 'weapon',
    weaponId: 'prism_lock_rifle',
    maxStacks: 999,
    infinite: true,
    tags: ['arrow', 'split'],
    accentColor: '#d946ef',
    incompatibleWith: ['single_bore_prism'],
    modifyStatsMult: (stats, stacks) => {
      stats.cooldown /= 0.8;
      stats.range *= 0.55;
      stats.duration *= 0.62;
      stats.damage *= 1 + 0.06 * (stacks - 1);
    },
  },
  tethered_shards: {
    id: 'tethered_shards',
    name: 'Tethered Shards',
    description: 'Your shards leave a light wire between the last two enemies they hit for 2 seconds. Enemies crossing the wire take slicing ticks and receive Fracture Marks. Extra ranks unlock more active wires at once, faster slicing ticks, and extra Fracture Marks every 2nd rank.',
    category: 'weapon',
    weaponId: 'prism_lock_rifle',
    maxStacks: 999,
    infinite: true,
    tags: ['arrow', 'mark'],
    accentColor: '#67e8f9',
    modifyStatsMult: (stats, stacks) => {
      stats.damage *= 1 + 0.06 * (stacks - 1);
    },
  },
  rebounding_facets: {
    id: 'rebounding_facets',
    name: 'Rebounding Facets',
    description: 'Shards bounce off arena walls and pillars 2 times, switching to the next ammo mode on every bounce while gaining 15% speed and 20% critical-hit chance. Each extra rank adds 1 more bounce and boosts bounced damage by 15%.',
    category: 'weapon',
    weaponId: 'prism_lock_rifle',
    maxStacks: 999,
    infinite: true,
    tags: ['arrow', 'ricochet'],
    accentColor: '#a855f7',
    modifyStatsMult: (stats, stacks) => {
      stats.damage *= 1 + 0.05 * (stacks - 1);
    },
  },
  overclocked_spool: {
    id: 'overclocked_spool',
    name: 'Overclocked Spool',
    description: 'Adds 20 shards to your crystal magazine. Firing continuously ramps your fire rate up by 10% per shot (up to 120% faster). Reaching full heat vents a brief 0.5 seconds crystal blast that pushes, slows, and Fracture-Marks nearby enemies. Each extra rank adds 10 more shards, widens the vent blast, ramps heat faster, and applies more Fracture Marks.',
    category: 'weapon',
    weaponId: 'prism_lock_rifle',
    maxStacks: 999,
    infinite: true,
    tags: ['arrow', 'crit'],
    accentColor: '#f472b6',
    modifyStatsMult: (stats, stacks) => {
      stats.damage *= 1 + 0.05 * (stacks - 1);
    },
  },
  shatter_resonance: {
    id: 'shatter_resonance',
    name: 'Shatter Resonance',
    description: 'Enemies that die with 5 or more Fracture Marks leave behind a floating prism node for 3 seconds. Any shard hitting a node splits into 3 mini shards aiming at nearby enemies with your active ammo mode. Extra ranks add 1 extra split shard (up to 6), longer node duration, and lower the mark requirement down to 3.',
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'kyoka',
    maxStacks: 999,
    infinite: true,
    tags: ['mark', 'split'],
    accentColor: '#22d3ee',
  },
  empty_chamber_gambit: {
    id: 'empty_chamber_gambit',
    name: 'Empty-Chamber Gambit',
    description: 'Disables automatic reload. At 0 shards your rifle fires weak glass blanks that push slightly until you refill with Prism Shift (SPACE). The final 30% of your clip deals 120% more damage with 40% higher critical-hit chance. Extra ranks widen the boosted clip window (up to 55%), boost critical-hit chance further, and make rank 2 and up blanks apply 1 Fracture Mark.',
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'kyoka',
    maxStacks: 999,
    infinite: true,
    tags: ['crit', 'mark'],
    accentColor: '#fbbf24',
  },
  prismatic_debt: {
    id: 'prismatic_debt',
    name: 'Prismatic Debt',
    description: 'Every 10th hit on a primed enemy banks a Prism Charge (up to 5). Each charge keeps Fracture Marks alive longer and adds 15% Detonator splash width. Taking a hit shatters all charges in a crystal wave that pushes enemies and erases enemy shots. Extra ranks bank charges in fewer hits, raise the charge cap (up to 10), restore shield on shatter, and Fracture-Mark hit enemies.',
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'kyoka',
    maxStacks: 999,
    infinite: true,
    tags: ['defense', 'mark'],
    accentColor: '#c084fc',
  },
  blink_shift: {
    id: 'blink_shift',
    name: 'Blink Shift',
    description: 'Prism Shift (SPACE) now teleports you a short distance in your move direction and leaves a glass decoy for 2 seconds that repeats your shots at 50% damage and blocks enemy shots. Prism Shift takes 40% longer to be ready again. Extra ranks extend teleport range, boost decoy shot damage, and make rank 3 and up decoys burst in a crystal nova when destroyed or expired.',
    category: 'ability',
    slotBadge: 'SPACE',
    characterId: 'kyoka',
    maxStacks: 999,
    infinite: true,
    tags: ['ability', 'echo'],
    accentColor: '#38bdf8',
    incompatibleWith: ['anchor_shift'],
    modifyAbility: (id, params) => {
      if (id === 'prism_shift') params.cooldownMult *= 1.4;
    },
  },
  anchor_shift: {
    id: 'anchor_shift',
    name: 'Anchor Shift',
    description: 'Prism Shift (SPACE) pulls nearby enemies inward, snaps every active prism gem closer to your target, and overloads your clip to 120% capacity. Extra ranks widen the pull, apply Fracture Marks to pulled enemies, add more bonus shards, and at rank 2 and up erase enemy shots caught in the pull.',
    category: 'ability',
    slotBadge: 'SPACE',
    characterId: 'kyoka',
    maxStacks: 999,
    infinite: true,
    tags: ['ability', 'vacuum'],
    accentColor: '#a855f7',
    incompatibleWith: ['blink_shift'],
  },
  phase_skip_lock: {
    id: 'phase_skip_lock',
    name: 'Phase-Skip Lock',
    description: 'Prism Shift (SPACE) no longer changes your ammo mode. Instead, every Fracture-Marked enemy takes an instant hit of the next ammo mode in order (Primer triggers a Detonator splash, Detonator triggers a Lance hit, Lance adds 3 Fracture Marks). Extra ranks make Prism Shift ready again sooner and strengthen each cross-mode hit with extra marks or wider splash.',
    category: 'ability',
    slotBadge: 'SPACE',
    characterId: 'kyoka',
    maxStacks: 999,
    infinite: true,
    tags: ['ability', 'mark'],
    accentColor: '#e879f9',
    modifyAbility: (id, params, stacks) => {
      if (id === 'prism_shift' && stacks > 1) {
        params.cooldownMult *= Math.max(0.55, Math.pow(0.94, stacks - 1));
      }
    },
  },
  prism_dome: {
    id: 'prism_dome',
    name: 'Prism Dome',
    description: 'Expands your floating prism gem (E) into a wide crystal dome field for 5 seconds. Every shot crossing its border receives the lens boost, enemies entering it become Refracted, and enemy shots slow and bend away. Extra ranks widen the dome, extend its duration, and let rank 2 and up keep an extra dome active at once.',
    category: 'ability',
    slotBadge: 'E',
    characterId: 'kyoka',
    maxStacks: 999,
    infinite: true,
    tags: ['ability', 'defense'],
    accentColor: '#38bdf8',
    incompatibleWith: ['mirror_orbit'],
    modifyAbility: (id, params, stacks) => {
      if (id === 'mirror_lens' && stacks >= 2) {
        params.lensMaxCount = Math.min(4, (params.lensMaxCount ?? 2) + 1);
      }
    },
  },
  mirror_orbit: {
    id: 'mirror_orbit',
    name: 'Mirror Orbit',
    description: 'Instead of planting prism gems on the floor, E orbits 2 compact floating gems with smaller fields around you for 7 seconds so nearly every shot you fire passes through a field automatically. Extra ranks add 1 more orbiting gem (up to 4), widen their fields, spin faster, and last longer.',
    category: 'ability',
    slotBadge: 'E',
    characterId: 'kyoka',
    maxStacks: 999,
    infinite: true,
    tags: ['ability', 'orbit'],
    accentColor: '#67e8f9',
    incompatibleWith: ['prism_dome'],
  },
  kaleidoscope_gate: {
    id: 'kaleidoscope_gate',
    name: 'Kaleidoscope Gate',
    description: 'Stepping into a prism gem field warps you out of the oldest other active gem with a speed burst and shaves 1.5 seconds off Prism Shift (SPACE). Knocking an enemy into one gem warps it out the other at double knockback speed. Extra ranks fire a crystal burst at the exit gem, apply 2 Fracture Marks to warped enemies, and shave more time off Prism Shift.',
    category: 'ability',
    slotBadge: 'E',
    characterId: 'kyoka',
    maxStacks: 999,
    infinite: true,
    tags: ['ability', 'launch'],
    accentColor: '#818cf8',
  },
} as const satisfies Record<string, MutationDefinition>;

export const MUTATIONS: MutationDefinition[] = Object.values(MUTATION_REGISTRY);

export const MUTATION_MAP: Record<string, MutationDefinition> = MUTATION_REGISTRY;

export function getMutationDefinition(id: string): MutationDefinition | undefined {
  return MUTATION_MAP[id];
}

export function isMutationEligible(
  def: MutationDefinition,
  activeMutations: ActiveUpgrade[],
  weaponId: string,
  characterId?: string,
): boolean {
  if (def.weaponId && def.weaponId !== weaponId) return false;
  if (def.excludedWeaponIds?.includes(weaponId as WeaponId)) return false;
  if (def.characterId && characterId && def.characterId !== characterId) return false;

  const existing = activeMutations.find((u) => u.id === def.id);
  // Mutations stack infinitely, so an already-owned mutation is always eligible!
  if (existing) return true;

  // Hard cap: only 5 distinct mutations allowed per run.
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

function getMutationCategory(def: MutationDefinition): 'weapon' | 'passive' | 'ability' | 'universal' {
  return def.category ?? (def.weaponId ? 'weapon' : 'universal');
}

function getMutationWeight(
  def: MutationDefinition,
  activeMutations: ActiveUpgrade[],
  usedCats: Set<string>,
  weaponId: string,
  characterId?: string,
): number {
  const owned = activeMutations.some((u) => u.id === def.id);
  const cat = getMutationCategory(def);
  const diversityBoost = usedCats.has(cat) ? 0.55 : 1.45;
  const sigBonus = def.weaponId === weaponId || def.characterId === characterId ? 1.3 : 0.95;
  return (owned ? 1.35 : 2.0) * sigBonus * diversityBoost;
}

export function rollMutationChoices(
  activeMutations: ActiveUpgrade[],
  weaponId: string,
  count: number,
  rng: () => number = Math.random,
  characterId?: string,
  mode: MutationRollMode = 'any',
): HudChoice[] {
  const eligible = MUTATIONS.filter((def) => {
    if (!isMutationEligible(def, activeMutations, weaponId, characterId)) return false;
    if (mode === 'any') return true;
    const owned = activeMutations.some((u) => u.id === def.id);
    return mode === 'upgrade' ? owned : !owned;
  });
  const pool = [...eligible];
  const picked: MutationDefinition[] = [];
  const usedCats = new Set<string>();

  while (picked.length < count && pool.length > 0) {
    const chosen = pickWeighted(
      pool,
      (def) => getMutationWeight(def, activeMutations, usedCats, weaponId, characterId),
      rng,
    );
    if (!chosen) break;
    usedCats.add(getMutationCategory(chosen));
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
