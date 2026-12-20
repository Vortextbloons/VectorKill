import { ITEM_MAP } from './items';
import { getSkillNode } from './skillTrees';
import { pickWeighted } from './weightedRoll';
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

export const MAX_EQUIPPED_MUTATIONS = 5;

const pct = (v: number): string => `${Math.round(v * 1000) / 10}%`;

/** Soft asymptotic cap: approaches `cap` smoothly as stacks -> infinity. */
const softCap = (base: number, maxBonus: number, stacks: number, rate = 0.25): number =>
  base + maxBonus * (1 - Math.exp(-Math.max(0, stacks - 1) * rate));

// Pure upside tuning constants designed for smooth infinite stacking:
// - Damage / power scales linearly forever so every stack feels rewarding.
// - Radii, durations, bounce counts, and extra projectiles use soft/hard caps
//   so high stacks stay visually crisp, performant, and never produce NaN/negative values.
const VACUUM_AREA_BONUS = 0.08;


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
export const RUIN_BRAND_MAX_JUMPS = 6;
export const RUIN_BRAND_AMP_PER_JUMP = 0.12;
export const BOOMERANG_RETURN_CRIT_BONUS = 0.4;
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

export interface MutationHookContext {
  stacks: number;
  attackCounter: number;
  isCrit: boolean;
  /** Rolled critical tier (0 = no crit); isCrit mirrors critTier > 0. */
  critTier: number;
  damageDealt: number;
  weaponDamage: number;
  damageSource: DamageSource;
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
  spawnPrismShard: (x: number, y: number, z: number, excludeId: number, damage: number) => void;
  spawnOverkillBolt: (x: number, y: number, z: number, excludeId: number, damage: number, pierce: number) => void;
  applySlow: (enemy: Enemy, duration: number) => void;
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
  ) => void;
  triggerAdrenaline: (duration: number) => void;
  reduceAbilityCooldownRatio: (ratio: number) => void;
  grantSlipstream: (duration: number) => void;
  healPlayer: (amount: number) => void;
  interruptAttack: (enemy: Enemy) => void;
  pulse: (cue: 'weaken' | 'stagger' | 'verdant' | 'vitality' | 'bloom', x: number, y: number, z: number, color: number, radius: number) => void;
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

function forgeMutation(id: string, name: string, description: string, accentColor = '#ff7a18'): MutationDefinition {
  return { id, name, description, category: 'weapon', weaponId: 'thruster_maul',
    infinite: true, maxStacks: 999, tags: ['melee', 'launch'], accentColor };
}

export const MUTATION_REGISTRY = {
  wrecking_ball: forgeMutation('wrecking_ball', 'Wrecking Ball', 'Batted enemies plow through the swarm for 60% hammer damage. Add 25% per rank and pass momentum along at rank three.'),
  fault_line: forgeMutation('fault_line', 'Fault Line', 'Rip a line of eruptions through the ground. Each rank increases their damage.'),
  double_tap: forgeMutation('double_tap', 'Double Tap', 'Swing again after 0.3 seconds. Each rank strengthens the second strike.'),
  meteor_driver: forgeMutation('meteor_driver', 'Meteor Driver', 'Smash launched foes back down into an explosive crater. Each rank increases landing damage.'),
  demolition_crew: forgeMutation('demolition_crew', 'Demolition Crew', 'Smashing foes into walls or pillars sprays damaging fragments. Each rank adds damage.'),
  bell_ringer: forgeMutation('bell_ringer', 'Bell Ringer', 'Every third swing stuns enemies and deals extra damage to heavy foes. Each rank increases that bonus.'),
  afterburner: forgeMutation('afterburner', 'Afterburner', 'Leave a burning crescent behind each swing. Each rank increases fire damage.', '#ff5544'),
  thermite_core: forgeMutation('thermite_core', 'Thermite Core', 'Embed molten charges that explode after 1.5 seconds. Each rank strengthens the explosion.', '#ff5544'),
  flashpoint: forgeMutation('flashpoint', 'Flashpoint', 'Ignite enemies and explode any already on fire. Each rank increases burning and blast damage.', '#ff5544'),
  boiler_rupture: forgeMutation('boiler_rupture', 'Boiler Rupture', 'Release a scalding steam wave when Overdrive starts. Each rank increases damage.', '#ff5544'),
  molten_rain: forgeMutation('molten_rain', 'Molten Rain', 'Hurl molten fragments into the air with each swing. Each rank makes them hit harder.', '#ff5544'),
  white_heat: forgeMutation('white_heat', 'White Heat', 'Each consecutive hit swing adds 6% damage per rank, up to five swings. Lose the bonus after a pause.', '#ff5544'),
  reactive_armor: forgeMutation('reactive_armor', 'Reactive Armor', 'Shield blocks fire a blast back toward the attacker. Each rank adds damage.', '#5eead4'),
  scrap_collector: forgeMutation('scrap_collector', 'Scrap Collector', 'Collision kills drop scrap that repairs your shield. Each rank restores more.', '#5eead4'),
  pressure_vessel: forgeMutation('pressure_vessel', 'Pressure Vessel', 'Store excess shield recovery as extra damage for the next swing. Each rank stores more power.', '#5eead4'),
  shatterproof: forgeMutation('shatterproof', 'Shatterproof', 'Breaking your shield blasts enemies away. Each rank adds damage.', '#5eead4'),
  iron_harvest: forgeMutation('iron_harvest', 'Iron Harvest', 'Each hammer hit restores shield. Extra ranks increase recovery.', '#5eead4'),
  blast_plating: forgeMutation('blast_plating', 'Blast Plating', 'Each point of shield adds 0.5% hammer damage per rank.', '#5eead4'),
  reverse_thrust: forgeMutation('reverse_thrust', 'Reverse Thrust', 'Pull nearby enemies into the swing before impact. Each rank strengthens the pull.', '#ffd166'),
  orbital_hammer: forgeMutation('orbital_hammer', 'Orbital Hammer', 'Every fourth swing spins all around you. Each rank increases spin damage.', '#ffd166'),
  rocket_propelled: forgeMutation('rocket_propelled', 'Rocket Propelled', 'Fire a rocket along each swing. Each rank strengthens its explosion.', '#ffd166'),
  hangfire: forgeMutation('hangfire', 'Hangfire', 'Suspend enemies at the top of their flight and detonate them. Each rank suspends them longer and increases detonation damage.', '#ffd166'),
  recoil_engine: forgeMutation('recoil_engine', 'Recoil Engine', 'Blast enemies behind you with hammer exhaust. Each rank adds damage.', '#ffd166'),
  graviton_anvil: forgeMutation('graviton_anvil', 'Graviton Anvil', 'Open a gravity well at the hammer head. Each rank adds crushing damage.', '#ffd166'),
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
      const pullScale = Math.min(3.4, 0.9 + (ctx.stacks - 1) * 0.18);
      const pullStrength = -(Math.abs(proj.knockbackXY) * pullScale);
      ctx.emitVacuumPulse(enemy.x, enemy.y, enemy.z + 18, Math.min(90, 28 + ctx.stacks * 4));
      if (ctx.stacks >= 3) ctx.applySlow(enemy, Math.min(1.2, 0.3 + (ctx.stacks - 3) * 0.1));
      return { overrideKnockbackXY: pullStrength };
    },
  },
  // Preserve the original save key for Razor Tether.
  orbiting_edge: {
    id: 'orbiting_edge', name: 'Razor Tether', weaponId: 'kinetic_slash',
    description: 'Your slashes fly to their full range, then spin around you for 1.5 seconds. Moving or dashing makes the spinning blades sweep with cutting wires. Each extra rank strengthens this effect and adds 10% more weapon damage.',
    tags: ['slash'], accentColor: '#22d3ee', maxStacks: 999, infinite: true,
    incompatibleWith: ['pinball_edge'],
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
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
    description: 'Your slashes deal only 35% of their damage right away, but they leave a mark storing the rest. Dash through a marked enemy, or cast Tempest Draw, to unleash 180% of the stored damage in one cut. Each extra rank strengthens this effect and adds 10% more weapon damage.',
    tags: ['slash'], accentColor: '#f472b6', maxStacks: 999, infinite: true,
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },
  far_crescent: {
    id: 'far_crescent', name: 'Far Crescent', weaponId: 'kinetic_slash',
    description: 'Your slashes reach 50% farther and stay alive 3 times as long, but while you have this your base attack speed is reduced by 20%. Each extra rank strengthens this effect and adds 10% more weapon damage.',
    tags: ['slash'], accentColor: '#a3e635', maxStacks: 999, infinite: true,
    modifyStatsMult: (stats, stacks) => {
      // Trade-off heals with ranks: -20% attack speed at rank 1, floor -10% at high ranks.
      stats.cooldown /= 0.8 + Math.min(0.1, 0.02 * (stacks - 1));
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
    description: 'Your arrows stick where they land for 4 seconds and connect with other stuck arrows that are close by. Enemies that touch the strings are slowed down and cut. Piercing Dawn electrifies every connected string. Each extra rank strengthens this effect and adds 10% more weapon damage.',
    tags: ['arrow'], accentColor: '#2dd4bf', maxStacks: 999, infinite: true,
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
    description: 'Your arrows fly 40% slower and stop when they hit something. Where they stop, a vortex appears for 2 seconds: it pulls enemies toward it and bends your arrows around it. While you have this mutation, your base attack speed is reduced by 35%. Each extra rank strengthens this effect and adds 10% more weapon damage.',
    tags: ['arrow'], accentColor: '#c084fc', maxStacks: 999, infinite: true,
    incompatibleWith: ['ricochet_fletching'],
    modifyStatsMult: (stats, stacks) => {
      // Trade-off heals with ranks: -35% attack speed at rank 1, floor -20% at high ranks.
      stats.cooldown /= 0.65 + Math.min(0.15, 0.02 * (stacks - 1));
      stats.damage *= 1 + 0.1 * (stacks - 1);
    },
  },
  echo_archer: {
    id: 'echo_archer', name: 'Echo Archer', weaponId: 'spirit_bow',
    description: 'Stand still for 1.2 seconds (or use Ghost Anchor) to create a copy of yourself that lasts 6 seconds. You can have up to 2 copies. They copy your arrows and your Piercing Dawn shots at 45% damage. Each extra rank strengthens this effect and adds 10% more weapon damage.',
    tags: ['arrow'], accentColor: '#a5b4fc', maxStacks: 999, infinite: true,
    modifyStatsMult: (stats, stacks) => { stats.damage *= 1 + 0.1 * (stacks - 1); },
  },

  // ---- YUMI / SPIRIT BOW ----
  ricochet_fletching: {
    id: 'ricochet_fletching',
    name: 'Ricochet Fletching',
    description: `After an arrow hits an enemy, it bounces to a nearby enemy, then another. Each extra rank adds one more bounce (up to 12 bounces) and makes your arrows deal 10% more damage.`,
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
      proj.ricochetLeft = Math.min(12, ctx.stacks);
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
      ctx.triggerShockwave(ctx.playerX, ctx.playerY, 105 + Math.min(80, (ctx.stacks - 1) * 8), shockDmg, 0xe879f9, false, 0, 180, 70);
      ctx.reduceAbilityCooldownRatio(Math.min(0.28, 0.08 + (ctx.stacks - 1) * 0.04));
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
      if (enemy.markedTimer <= 0 || ctx.killDepth > 1 || ctx.damageSource === 'radial_burst') return;
      const rad = Math.round(softCap(RUIN_BASE_RAD, 170, ctx.stacks, 0.22));
      const baseDmg = proj ? proj.damage : ctx.weaponDamage;
      const dmg = Math.max(10, Math.round(baseDmg * (RUIN_BASE_DMG + (ctx.stacks - 1) * RUIN_STACK_DMG)));
      ctx.spawnEmberBurst(enemy.x, enemy.y, rad, dmg);
    },
  },
  frenzy_tempo: {
    id: 'frenzy_tempo',
    name: 'Adrenaline Surge',
    description: `Casting an ability or getting hit gives you a short surge: you move faster, attack faster, and land critical hits more often, with a golden blast around you. Each extra rank makes the surge stronger and the blast bigger.`,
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
    description: `Enemies below 35% health (rising to 45% with extra ranks) take much more damage from you. Excess damage on a killing blow launches as a piercing spirit bolt into the next enemy, carrying 100% of that excess damage (plus 25% more per rank). Every 8th kill heals you.`,
    slotBadge: 'KILL',
    category: 'universal',
    maxStacks: 999,
    infinite: true,
    tags: ['crit', 'mark'],
    accentColor: '#ef4444',
    getDamageMult: (enemy, stacks) => {
      const ratio = enemy.hp / Math.max(1, enemy.maxHp);
      const threshold = 0.35 + Math.min(0.1, (stacks - 1) * 0.01);
      if (ratio <= threshold) return 1 + EXEC_LOW_BONUS_BASE + (stacks - 1) * EXEC_LOW_BONUS_STACK;
      return 1;
    },
    onKill: (_proj, enemy, ctx) => {
      if (ctx.killDepth > 1) return;
      const carryRatio = 1 + (ctx.stacks - 1) * 0.25;
      const excess = ctx.overkillDamage > 0 ? ctx.overkillDamage * carryRatio : ctx.weaponDamage * 0.35 * carryRatio;
      const dmg = Math.max(10, Math.round(excess));
      const pierce = Math.min(8, 2 + ctx.stacks);
      ctx.spawnOverkillBolt(enemy.x, enemy.y, enemy.z + 20, enemy.id, dmg, pierce);
      ctx.tickSoulHeal(8, 3 + (ctx.stacks - 1) * 2);
    },
  },
  boomerang_arc: {
    id: 'boomerang_arc',
    name: 'Boomerang Arc',
    description: `Your weapon shots and slash waves pause at max range and snap back toward your current position, dealing 40% more critical-hit damage on the return trip (more with each rank, and a faster return). Each extra rank adds 7% more weapon damage.`,
    slotBadge: 'WEAPON',
    category: 'universal',
    maxStacks: 999,
    infinite: true,
    tags: ['slash', 'arrow', 'ricochet'],
    accentColor: '#fb923c',
    modifyStatsMult: (stats, stacks) => {
      if (stacks > 1) stats.damage *= 1 + 0.07 * (stacks - 1);
    },
    onFire: (proj, ctx) => {
      if (proj.isAbility || proj.isChargedShot || proj.isSplitChild || proj.orbitActive) return;
      proj.boomerangMode = true;
      proj.boomerangState = 0;
      proj.boomerangPauseTimer = 0;
      proj.boomerangReturnCritBonus = Math.min(1.2, BOOMERANG_RETURN_CRIT_BONUS + (ctx.stacks - 1) * 0.1);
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
      const dmg = Math.max(16, Math.round(ctx.weaponDamage * (0.9 + (ctx.stacks - 1) * 0.3)));
      ctx.triggerShockwave(ctx.playerX, ctx.playerY, rad, dmg, 0x38bdf8, true, Math.min(4, 2.2 + (ctx.stacks - 1) * 0.3), 200, 60);
    },
  },
  titan_frame: {
    id: 'titan_frame',
    name: 'Titan Retaliation',
    description: `You gain more health, take less damage from every hit, and resist being shoved, pulled, or launched. When you are hit, a huge shockwave erupts around you and launches nearby enemies into the air.`,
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
      stats.damageReduction += Math.min(0.28, 0.05 * stacks);
      stats.displacementResist += Math.min(0.45, 0.06 * stacks);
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
    description: `Kills refill your Momentum. When Momentum is full, all of your damage is increased (by 18% for each rank you take). Moving fast while in Flow State leaves wind bursts behind you that damage enemies.`,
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
      if (!ctx.tickTimer('trail', dt, Math.max(0.35, 0.55 - (ctx.stacks - 1) * 0.03))) return;
      const dmg = Math.max(12, Math.round(ctx.weaponDamage * (0.75 + (ctx.stacks - 1) * 0.24)));
      ctx.triggerShockwave(ctx.playerX, ctx.playerY, 96 + Math.min(120, (ctx.stacks - 1) * 10), dmg, 0xa78bfa, false, 0, 140, 60);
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
      if (ctx.isSlipstreaming) {
        const dmg = Math.max(10, Math.round(ctx.weaponDamage * (0.4 + (ctx.stacks - 1) * 0.12)));
        ctx.triggerShockwave(enemy.x, enemy.y, 72 + Math.min(80, (ctx.stacks - 1) * 8), dmg, 0xc084fc, false, 0, 140, 60);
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
      const rad = Math.round(softCap(92, 120, ctx.stacks, 0.25));
      const dmg = Math.max(8, Math.round(ctx.weaponDamage * (0.35 + (ctx.stacks - 1) * 0.15)));
      ctx.triggerShockwave(enemy.x, enemy.y, rad, dmg, 0xfde047, false, 0, 150, 80);
      if (ctx.stacks >= 3) ctx.spawnPrismShard(enemy.x, enemy.y, enemy.z + 18, enemy.id, Math.round(dmg * 0.6));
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
    description: `Tempest Draw (E) now sends out a second ring right after the first (extra ranks add more rings), and Gale Step (SPACE) is ready again sooner. Each extra rank makes Tempest Draw deal 12% more damage.`,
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
        params.damageMult *= 1 + 0.12 * stacks;
      }
    },
    onAbilityCast: (slot, ctx) => {
      if (slot !== 1) return;
      ctx.reduceAbilityCooldownRatio(Math.min(0.45, 0.18 + (ctx.stacks - 1) * 0.06));
    },
  },
  sky_step_vault: {
    id: 'sky_step_vault',
    name: 'Sky-Step Vault',
    description: `Gale Step (SPACE) arcs high into the air instead of sliding along the floor, letting you leap cleanly over enemies, shots, and pillars before slamming down in a shockwave that pops nearby foes upward. Each extra rank boosts dash damage by 18%.`,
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
        params.dashDamageMult *= 1 + 0.18 * stacks;
        params.dashFinishBurstRadius = Math.max(params.dashFinishBurstRadius, 138 + (stacks - 1) * 18);
        params.dashFinishBurstDamageMult = Math.max(params.dashFinishBurstDamageMult, 1.35 + (stacks - 1) * 0.22);
      }
    },
  },
  stillwater_step: {
    id: 'stillwater_step',
    name: 'Stillwater Step',
    description: `Gale Step (SPACE) deeply slows every enemy you dash through: slowed by 55% for 1.4 seconds the first time you take this. Each extra rank makes the slow stronger and longer, and makes Gale Step deal more damage.`,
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
        params.dashDamageMult *= 1 + 0.16 * stacks;
      }
    },
  },
  rolling_squall: {
    id: 'rolling_squall',
    name: 'Rolling Squall',
    description: `Instead of staying anchored at your feet, Tempest Draw (E) launches forward as a slow-moving traveling tornado that scoops up enemies and slams them into arena walls or pillars. Each extra rank makes the tornado faster, longer-lived, and wider, and boosts Tempest Draw damage by 12%.`,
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
        params.damageMult *= 1 + 0.12 * stacks;
      }
    },
  },
  anchored_cyclone: {
    id: 'anchored_cyclone',
    name: 'Anchored Cyclone',
    description: `Tempest Draw (E) cuts enemies around you right away, then leaves a cyclone spinning where you stood for 3.5 seconds. The cyclone drags nearby enemies into its center and cuts them again and again. Each extra rank makes the cyclone last longer, grow wider, and pull harder (at rank 4 it starts drifting toward enemies), and boosts Tempest Draw damage by 12%.`,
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
        params.damageMult *= 1 + 0.12 * stacks;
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
      params.standStillFocusRate += Math.min(0.9, 0.22 * stacks);
      params.overdriveDamageBonus += 0.2 * stacks;
    },
    onTick: (dt, _moveMag, ctx) => {
      if (!ctx.isStandingStill) return;
      if (!ctx.tickTimer('still', dt, Math.max(1.1, 2.6 - (ctx.stacks - 1) * 0.2))) return;
      const dmg = Math.max(14, Math.round(ctx.weaponDamage * (0.95 + (ctx.stacks - 1) * 0.28)));
      ctx.triggerShockwave(ctx.playerX, ctx.playerY, 138 + Math.min(102, (ctx.stacks - 1) * 12), dmg, 0xa78bfa, true, 1.6, 260, 80);
    },
  },
  hunters_mark: {
    id: 'hunters_mark',
    name: "Hunter's Sight",
    description: `If an arrow flies a long way before hitting an enemy, that enemy is marked. Marked enemies take bonus damage and explode when killed. Each extra rank makes the mark last longer, trigger from closer away, and hit harder.`,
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
        ctx.spawnPrismShard(enemy.x, enemy.y, enemy.z + 18, enemy.id, Math.max(8, Math.round(ctx.weaponDamage * 0.4)));
      }
      return {};
    },
  },
  triple_dawn: {
    id: 'triple_dawn',
    name: 'Triple Dawn',
    description: `Piercing Dawn (SPACE) fires extra arrows angled off to the sides (up to 6 extra), and each extra rank also makes Piercing Dawn deal 14% more damage.`,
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
    description: `Piercing Dawn (SPACE) charges faster, and every enemy it defeats makes it ready again sooner and launches a spirit shard at a nearby enemy. Each extra rank also makes Piercing Dawn deal 12% more damage.`,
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
    onKill: (_proj, enemy, ctx) => {
      if (ctx.damageSource !== 'ability' || ctx.killDepth > 1) return;
      ctx.spawnPrismShard(enemy.x, enemy.y, enemy.z + 18, enemy.id, Math.max(8, Math.round(ctx.weaponDamage * (0.3 + (ctx.stacks - 1) * 0.06))));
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
        params.damageMult *= 1 + 0.12 * stacks;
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
  shutter_freeze: {
    id: 'shutter_freeze',
    name: 'Shutter Freeze',
    description: `Reaching full Focus emits a clarity pulse that freezes nearby enemy shots in mid-air for 2 seconds. Walking through frozen shots erases them and makes Piercing Dawn (SPACE) ready again 0.15 seconds sooner for each shot cleared. Each extra rank widens and lengthens the freeze, clears shots faster, and increases full Focus damage by 8%.`,
    category: 'passive',
    slotBadge: 'PASSIVE',
    characterId: 'yumi',
    maxStacks: 999,
    infinite: true,
    tags: ['defense', 'ability'],
    accentColor: '#38bdf8',
    modifyPassive: (params, stacks) => {
      params.shutterFreeze = true;
      params.overdriveDamageBonus += 0.08 * stacks;
    },
  },
  horizon_sweep: {
    id: 'horizon_sweep',
    name: 'Horizon Sweep',
    description: `Instead of firing one static line, Piercing Dawn (SPACE) fires as a sweeping wide beam arc that cuts across the arena like a scythe, pushing hit enemies sideways and erasing enemy shots across the whole sweep. Each extra rank widens and lengthens the sweep and boosts Piercing Dawn damage by 12%.`,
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
        params.damageMult *= 1 + 0.12 * stacks;
      }
    },
  },
  dawn_lance: {
    id: 'dawn_lance',
    name: 'Dawn Lance',
    description: `Reverses Afterimage Vault. Firing Piercing Dawn (SPACE) pulls Yumi forward along the beam path to the last enemy pierced (or max range), triggering a knockback burst on arrival and instantly refreshing Focus. Each extra rank makes the arrival burst bigger and stronger, and boosts Piercing Dawn damage by 12%.`,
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
        params.damageMult *= 1 + 0.12 * stacks;
      }
    },
  },
  curtain_barrage: {
    id: 'curtain_barrage',
    name: 'Curtain Barrage',
    description: `Reshapes Starfall Volley (E) from a circle into a wide rectangular wall of sky arrows perpendicular to your aim that marches forward for 3 seconds, herding enemies backward into arena walls and pillars. Each extra rank makes the wall last longer, wider, and rain faster, and boosts Starfall Volley damage by 12%.`,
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
        params.curtainDuration = Math.min(6, 3 + (stacks - 1) * 0.4);
        params.curtainWidthBonus = Math.min(360, (stacks - 1) * 45);
        params.curtainTickInterval = Math.max(0.14, 0.24 * Math.pow(0.92, stacks - 1));
        params.damageMult *= 1 + 0.12 * stacks;
      }
    },
  },
  orbital_halo: {
    id: 'orbital_halo',
    name: 'Orbital Halo',
    description: `Anchors Starfall Volley (E) around Yumi as a moving ring at a fixed distance for 4.5 seconds, raining continuous sky arrows along the perimeter as you move instead of dropping in one stationary zone. Each extra rank widens and lengthens the ring, rains faster, and adds more ring points, and boosts Starfall Volley damage by 12%.`,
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
        params.haloNodeCount = Math.min(6, 2 + Math.floor((stacks - 1) / 2));
        params.damageMult *= 1 + 0.12 * stacks;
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
  out.displacementResist = src.displacementResist;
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
): HudChoice[] {
  const eligible = MUTATIONS.filter((def) => isMutationEligible(def, activeMutations, weaponId, characterId));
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
