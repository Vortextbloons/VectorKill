export type EliteModifierId =
  | 'none'
  | 'armored'
  | 'explosive'
  | 'warded'
  | 'stormbound'
  | 'frenzied'
  | 'warbanner'
  | 'mitotic'
  | 'volatile'
  | 'chilling';

export type EnemyDeathKind = 'launch' | 'bisect' | 'shatter';

interface EnemyMovementBehavior {
  kind: 'chase' | 'skirmish' | 'flank';
  preferredRange?: number;
  /** Angular spread (radians) applied to each pursuer's heading so packs surround instead of stacking. */
  packSpread?: number;
}

export interface EnemyAttackBehavior {
  kind:
    | 'none'
    | 'dash'
    | 'slam'
    | 'ranged'
    | 'hazard'
    | 'snipe'
    | 'burst'
    | 'orbit'
    | 'leap'
    | 'vortex'
    | 'rally'
    | 'summon'
    | 'charge'
    | 'null_field';
  shotInterval?: number;
  lockTime?: number;
  pull?: number;
  fieldRadius?: number;
  shotRange?: number;
  orbitRadius?: number;
  cooldown?: number;
  windup?: number;
  duration?: number;
  recover?: number;
  radius?: number;
  speedMult?: number;
  triggerRange?: number;
  minTriggerRange?: number;
  projectileSpeed?: number;
  projectileDamage?: number;
  projectileColor?: number;
  projectileCount?: number;
  spread?: number;
  hazardCount?: number;
  hazardSpacing?: number;
  hazardStagger?: number;
  /** Brute slam: delayed wider aftershock ring spawned at the impact point. */
  aftershockRadius?: number;
  aftershockDelay?: number;
  aftershockDamageMult?: number;
  /** Pouncer leap: fraction of flight duration that tracks the player before committing. */
  homing?: number;
  /** Summoner: portal spawn configuration. */
  summonCount?: number;
  summonArchetype?: string;
  summonAltArchetype?: string;
  summonMaxActive?: number;
  summonRadius?: number;
  /** Nullifier: how long the spawned null field persists. */
  fieldDuration?: number;
}

interface EnemyAppearanceProfile {
  bodyColor: number;
  accentColor: number;
  outlineColor: number;
  heightScale: number;
  widthScale: number;
  strokeWidth: number;
  headRadius: number;
  headAccessory:
    'none' | 'horns_side' | 'horns_up' | 'hood_orb' | 'visor' | 'halo' | 'crown' | 'ram_horns' | 'null_ring';
  shoulderBar?: boolean;
  showHpBarWhenDamaged?: boolean;
}

interface EnemySpawnProfile {
  cost: number;
  maxActive?: number;
  minMinutes: number;
  baseWeight: number;
  weightRampPerMin: number;
  weightRampDelayMin: number;
  weightRampCap: number;
}

interface EnemyDeathProfile {
  preferredKind: EnemyDeathKind;
  baseDuration: number;
}

interface EnemyLootProfile {
  xpValue: number;
}

export interface EnemyArchetype {
  id: string;
  name: string;
  maxHp: number;
  speed: number;
  radius: number;
  damage: number;
  displacementResist: number;
  movement: EnemyMovementBehavior;
  attack: EnemyAttackBehavior;
  appearance: EnemyAppearanceProfile;
  spawn: EnemySpawnProfile;
  death: EnemyDeathProfile;
  loot: EnemyLootProfile;
  boss?: BossEncounter;
}

export interface BossEncounter {
  earliestSeconds: number;
  playerLevel: number;
  fallbackSeconds: number;
  phases: readonly BossPhase[];
}

interface BossPhase {
  name: string;
  healthThreshold: number;
  attacks: readonly EnemyAttackBehavior[];
}

export interface EliteModifierConfig {
  id: Exclude<EliteModifierId, 'none'>;
  name: string;
  hpMult: number;
  speedMult: number;
  scaleMult: number;
  damageMult: number;
  xpMult: number;
  armorDamageReduction: number;
  explosionRadius: number;
  explosionDamage: number;
  ringColor: number;
  /** Earliest run minute this affix can roll on a spawned elite. */
  minMinutes?: number;
  /** Relative roll weight among unlocked affixes. */
  weight?: number;
  guard?: { reduction: number; duration: number; opening: number };
  storm?: { cooldown: number; windup: number; radius: number; damage: number };
  frenzy?: { threshold: number; speedMult: number; haste: number };
  banner?: { cooldown: number; radius: number; duration: number };
  mitotic?: { clones: number; hpMult: number; scaleMult: number; speedMult: number };
  volatile?: { hits: number; radius: number; damage: number; windup: number };
  chill?: { cooldown: number; windup: number; radius: number; damage: number; slowDuration: number };
}

/** Capacity of each enemy's pooled bleed ring buffer (practical infinity; overflow refreshes the soonest-expiring stack). */
export const MAX_BLEED_STACKS = 64;

export interface Enemy {
  ink: number;
  airHits: number;
  launched: boolean;
  webCd: number;
  wireCd: number;
  id: number;
  active: boolean;
  archetypeId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  hp: number;
  maxHp: number;
  radius: number;
  speed: number;
  damage: number;
  xpValue: number;
  displacementResist: number;
  isElite: boolean;
  eliteModifier: EliteModifierId;
  /** Secondary affix for Greater Elites (minutes >= 4). */
  eliteModifier2: EliteModifierId;
  hitFlashTimer: number;
  state: 'alive' | 'dying';
  deathTimer: number;
  deathMaxTime: number;
  deathKind: EnemyDeathKind;
  deathSplitAngle: number;
  hitRecoilTimer: number;
  hitRecoilDirX: number;
  hitRecoilDirY: number;
  squash: number;
  spawnPopTimer: number;
  bounced: boolean;
  spinAngle: number;
  spinSpeed: number;
  facingX: number;
  facingY: number;
  stridePhase: number;
  /** Used by onEnemyLaunch / onEnemyLanding hooks (e.g. Seismic Anvil) */
  launchAoeDamage: number;
  maulFlight?: number;
  maulChain?: number;
  maulCooldown?: number;
  maulLastTarget?: number;
  maulHang?: number;
  maulBounces?: number;
  maulPierceLeft?: number;
  maulHomeRun?: boolean;
  maulSpiked?: number;
  maulSlagCd?: number;
  ramId?: number;
  ramSlot?: number;
  bastionInside?: boolean;
  launchAoeRadius: number;
  lastLaunchVz: number;
  /** Proc coefficient of the last player hit on this enemy (physics re-enters cascades with it). */
  lastProcCoeff: number;
  /** Crit tier of the last player hit on this enemy (0 = no crit). */
  lastCritTier: number;
  seismicChainDepth: number;
  /** Catalyst Core per-target fracture cooldown (1s) */
  catalystCooldown: number;
  /** Chimera Spool per-target bridge cooldown (seconds). */
  chimeraProcCooldown: number;
  /** Pending Skybreaker landing impact damage (set at launch, dealt to this enemy on touchdown). */
  skyImpactDamage?: number;
  /** Bleed DoT state: max remaining stack duration (derived), tick cadence, strongest single application, per-stack bonus, packed per-stack remaining durations */
  bleedTimer: number;
  bleedTickTimer: number;
  bleedBaseDps: number;
  bleedStackBonus: number;
  bleedStacks: number;
  bleedDurations: Float32Array;
  /** Burn DoT state: shared timer refreshed on apply, tick cadence, strongest single application, stack count */
  burnTimer: number;
  burnTickTimer: number;
  burnDps: number;
  burnStacks: number;
  burnSpreadCooldown: number;
  burnRefreshCooldown: number;
  /** Ruin Mark state */
  markedTimer: number;
  /** Number of Bouncing Brand transfers accumulated on this enemy (0..6, +10% amp per jump). */
  markedJumps: number;
  /** Hang-Time Anchor state: mid-air suspension countdown, its rank-scaled total duration, and 2x gravity slam flag. */
  hangTimeTimer: number;
  hangTimeDuration: number;
  hangTimeArmed: boolean;
  hangTimeSlamming: boolean;
  /** Kyoka Prism-Lock: Fracture Marks (up to 10-18) raising crit/proc of non-primer hits. */
  fractureMarks?: number;
  fractureTimer?: number;
  /** Kyoka Mirror Lens: Refracted state (slowed, +knockback taken, slower enemy shots). */
  refractTimer?: number;
  /** Kyoka Mirror Lens: cooldown preventing rapid re-trigger of pass-through knockback burst. */
  refractLensCd?: number;
  /** Yumi Spirit Repeater: burst bolts landed within the rupture window (3 triggers Spirit Rupture!). */
  repeaterBurstHits?: number;
  repeaterBurstTimer?: number;
  /** Kensei Gale Shuriken Crosswind Pin: window to land a second curved cut for a lifting cross-slash. */
  crosswindTimer?: number;
  /** Raigo Rivet Gun: seconds remaining pinned to a floor rivet acting as a mini-pillar. */
  rivetTimer?: number;
  rivetX?: number;
  rivetY?: number;
  /** Yumi Wire Anchor: seconds remaining tethered to Backstep Fan cord. */
  wireAnchorTimer?: number;
  /** Kyoka Prism Cage: cooldown between triangle refraction ticks. */
  prismCageCd?: number;
  /** Raigo Newton's Cradle: cooldown & chain count for velocity transfer bowling. */
  cradleCd?: number;
  cradleChain?: number;
  /** Slow state */
  slowTimer: number;
  /** Fraction of movement speed removed while slowTimer > 0 (0.3 = 30% slow). */
  slowStrength: number;
  /** Brief stun timer (e.g. Ricochet Spurs stun shockwave) */
  weakenStacks: number;
  weakenTimer: number;
  /** Enfeebling Edge magnitude (0..3): peaks at 3 hit-stacks and holds until the weaken expires. */
  weakenPower: number;
  vitalityTimer: number;
  floatTime: number;
  impulseTime: number;
  stunTimer: number;
  /** Bounty Seal target reticle timer */
  bountyTimer: number;
  /** Tether Pin state: stacks up to 5, 10% slow per stack, stored arrow damage awaiting detonation. */
  pinStacks: number;
  pinTimer: number;
  pinDamage: number;
  /** AI state timers */
  aiTimer: number;
  shotsLeft: number;
  rallyTimer: number;
  aiPhase: 'chase' | 'windup' | 'action' | 'recover';
  attackIndex: number;
  bossPhase: number;
  modifierTimer: number;
  modifierTimer2: number;
  affixCounter: number;
  enraged: boolean;
  /** Enemy id that summoned this unit (0 = natural spawn). */
  summonedBy: number;
  guardAngle: number;
  aimX: number;
  aimY: number;
  spawnDelay: number;
  lastHitByPlayer: boolean;
  wallSlamCooldown: number;
  alpha: number;
}
