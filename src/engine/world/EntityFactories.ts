import type {
  BloodOrb,
  Chest,
  DamageNumber,
  DelayedSlash,
  Enemy,
  EnemyProjectile,
  GroundDecal,
  MicroEcho,
  MirrorSilhouette,
  Particle,
  Projectile,
  SkyArrow,
  StormCoil,
  Telegraph,
  TimeGhost,
  XpGem,
} from '../../data/types';
import { MAX_BLEED_STACKS } from '../../data/types';

export const POOL_ENEMIES = 400;
export const POOL_PROJECTILES = 520;
export const POOL_ENEMY_PROJECTILES = 120;
export const POOL_XP_GEMS = 250;
export const POOL_CHESTS = 24;
export const POOL_STORM_COILS = 4;
export const POOL_BLOOD_ORBS = 24;
export const POOL_TIME_GHOSTS = 4;
export const POOL_MIRROR_SILHOUETTES = 2;
export const POOL_SKY_ARROWS = 64;
export const POOL_PARTICLES = 900;
export const POOL_DAMAGE_NUMBERS = 120;
export const POOL_DECALS = 96;
export const POOL_TELEGRAPHS = 56;
export const POOL_DELAYED_SLASHES = 40;
export const POOL_MICRO_ECHOES = 64;
export const MAX_PROJ_HIT_IDS = 32;
export const PROJ_TRAIL_LENGTH = 8;

export const XP_DIFFICULTY_MULT = 1.35;

/**
 * Steeper XP curve so weapon Mutations and skill points arrive slower, while
 * Chests & other sources supply steady pacing.
 */
export function xpToNextLevel(level: number): number {
  const base = 18 + (level - 1) * 12 + Math.pow(level - 1, 1.6) * 6;
  return Math.floor(base * XP_DIFFICULTY_MULT);
}

/** Level cadence: even levels (2, 4, 6...) grant a mutation; odd levels (3, 5, 7...) grant a skill point. */
export const SKILL_POINT_LEVEL_INTERVAL = 2;

export function grantsSkillPoint(level: number): boolean {
  return level >= 3 && level % SKILL_POINT_LEVEL_INTERVAL === 1;
}

export function grantsMutation(level: number): boolean {
  return level >= 2 && level % SKILL_POINT_LEVEL_INTERVAL === 0;
}

export function createEnemySlot(index: number): Enemy {
  return {
    id: index + 1,
    active: false,
    archetypeId: 'swarmer',
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    hp: 0,
    maxHp: 1,
    radius: 15,
    speed: 150,
    damage: 8,
    xpValue: 2,
    displacementResist: 0,
    isElite: false,
    eliteModifier: 'none',
    eliteModifier2: 'none',
    hitFlashTimer: 0,
    state: 'alive',
    deathTimer: 0,
    deathMaxTime: 0.65,
    deathKind: 'launch',
    deathSplitAngle: 0,
    hitRecoilTimer: 0,
    hitRecoilDirX: 0,
    hitRecoilDirY: 0,
    squash: 0,
    spawnPopTimer: 0,
    bounced: false,
    spinAngle: 0,
    spinSpeed: 0,
    facingX: 1,
    facingY: 0,
    stridePhase: 0,
    launchAoeDamage: 0,
    launchAoeRadius: 0,
    lastLaunchVz: 0,
    lastProcCoeff: 1,
    lastCritTier: 0,
    seismicChainDepth: 0,
    catalystCooldown: 0,
    chimeraProcCooldown: 0,
    skyImpactDamage: 0,
    bleedTimer: 0,
    bleedTickTimer: 0,
    bleedBaseDps: 0,
    bleedStackBonus: 0,
    bleedStacks: 0,
    bleedDurations: new Float32Array(MAX_BLEED_STACKS),
    burnTimer: 0,
    burnTickTimer: 0,
    burnDps: 0,
    burnStacks: 0,
    burnSpreadCooldown: 0,
    burnRefreshCooldown: 0,
    markedTimer: 0,
    markedJumps: 0,
    hangTimeTimer: 0,
    hangTimeDuration: 0,
    hangTimeArmed: false,
    hangTimeSlamming: false,
    ink: 0,
    airHits: 0,
    launched: false,
    webCd: 0,
    wireCd: 0,
    slowTimer: 0,
    slowStrength: 0,
    weakenStacks: 0,
    weakenTimer: 0,
    weakenPower: 0,
    vitalityTimer: 0,
    floatTime: 0,
    impulseTime: 0,
    stunTimer: 0,
    bountyTimer: 0,
    pinStacks: 0,
    pinTimer: 0,
    pinDamage: 0,
    aiTimer: 0,
    shotsLeft: 0,
    rallyTimer: 0,
    aiPhase: 'chase',
    attackIndex: 0,
    bossPhase: 0,
    modifierTimer: 0,
    modifierTimer2: 0,
    affixCounter: 0,
    enraged: false,
    summonedBy: 0,
    guardAngle: 0,
    aimX: 1,
    aimY: 0,
    spawnDelay: 0,
    lastHitByPlayer: false,
    wallSlamCooldown: 0,
    alpha: 1,
  };
}

export function createEnemyProjectileSlot(): EnemyProjectile {
  return {
    active: false,
    x: 0,
    y: 0,
    z: 22,
    vx: 0,
    vy: 0,
    radius: 9,
    damage: 12,
    life: 0,
    maxLife: 2.2,
    color: 0xf472b6,
    stallTimer: 0,
    atBorder: false,
    grazed: false,
    frozenByShutter: false,
    slowTimer: 0,
    slowMult: 1,
  };
}

export function createProjectileSlot(index: number): Projectile {
  return {
    id: index + 1,
    active: false,
    kind: 'slash',
    x: 0,
    y: 0,
    z: 24,
    startX: 0,
    startY: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    baseAngle: 0,
    speed: 0,
    radius: 45,
    collisionScale: 0.8,
    trailInterval: 0.02,
    arcWidth: 1.5,
    damage: 10,
    critChance: 0.1,
    critMultiplier: 2.0,
    knockbackXY: 180,
    knockbackZ: 70,
    pierceLeft: 3,
    ricochetLeft: 0,
    life: 0,
    maxLife: 0.5,
    color: 0x38bdf8,
    coreColor: 0xe0f2fe,
    alpha: 1,
    scale: 1,
    verdant: false,
    isEcho: false,
    isSplitChild: false,
    isAbility: false,
    body: null,
    uppercut: false,
    bounces: -1,
    refreshed: false,
    hasSplit: false,
    orbitActive: false,
    orbitAngle: 0,
    orbitRadius: 64,
    orbitSpeed: 7,
    orbitRadialSpeed: 160,
    swingIndex: 0,
    attackId: 0,
    vacuumMode: false,
    impactPopMode: false,
    emberMode: false,
    isChargedShot: false,
    homing: false,
    boomerangMode: false,
    boomerangState: 0,
    boomerangPauseTimer: 0,
    boomerangReturnCritBonus: 0,
    isOverkillBolt: false,
    procCoeff: 1,
    pinballDamageMult: 1,
    pinballScaleMult: 1,
    isDawnLance: false,
    isSquall: false,
    squallTickTimer: 0,
    squallKills: 0,
    bindingMode: false,
    chargeBlastRadius: 0,
    tags: [],
    hitIds: new Int32Array(MAX_PROJ_HIT_IDS),
    hitCount: 0,
    trailX: new Float32Array(PROJ_TRAIL_LENGTH),
    trailY: new Float32Array(PROJ_TRAIL_LENGTH),
    trailStart: 0,
    trailCount: 0,
    trailTimer: 0,
  };
}

export function createXpGemSlot(): XpGem {
  return {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    value: 1,
    tier: 0,
    merged: false,
    magnetized: false,
    spawnOrder: 0,
    bobPhase: 0,
  };
}

export function createChestSlot(): Chest {
  return {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rarity: 'common',
    source: 'kill_threshold',
    bobPhase: 0,
    spawnTime: 0,
    state: 'idle',
    openingTimer: 0,
    openingDuration: 1,
    openStage: 0,
    fxTimer: 0,
  };
}

export function createSkyArrowSlot(): SkyArrow {
  return {
    active: false,
    x: 0,
    y: 0,
    z: 520,
    vz: -1150,
    radius: 54,
    damage: 28,
    critChance: 0.2,
    critMultiplier: 1.9,
    isFinal: false,
    color: 0xfbbf24,
    delay: 0,
    slowDuration: 0,
    burnDuration: 0,
    implodePull: false,
  };
}

export function createParticleSlot(): Particle {
  return {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    gravity: 0,
    life: 0,
    maxLife: 0.3,
    size: 4,
    endSize: 0,
    color: 0xffffff,
    alpha: 1,
    drag: 0.92,
    kind: 'spark',
    angle: 0,
    spin: 0,
    additive: false,
  };
}

export function createDamageNumberSlot(): DamageNumber {
  return {
    active: false,
    x: 0,
    y: 0,
    z: 36,
    vx: 0,
    vy: 0,
    vz: 140,
    value: 0,
    isCrit: false,
    critTier: 0,
    isHeal: false,
    isWallSlam: false,
    enemyId: 0,
    life: 0,
    maxLife: 0.65,
    scale: 1,
  };
}

export function createDecalSlot(): GroundDecal {
  return {
    active: false,
    x: 0,
    y: 0,
    radius: 22,
    color: 0x090b10,
    alpha: 0.35,
    life: 0,
    maxLife: 12,
    kind: 'ink',
    angle: 0,
  };
}

export function createTelegraphSlot(): Telegraph {
  return {
    active: false,
    x: 0,
    y: 0,
    radius: 100,
    timer: 0,
    duration: 0.8,
    color: 0xef4444,
    damage: 0,
    casterId: -1,
    kind: 'brute_slam',
  };
}

export function createDelayedSlashSlot(): DelayedSlash {
  return {
    active: false,
    timer: 0,
    x: 0,
    y: 0,
    z: 24,
    angle: 0,
    kind: 'slash',
    damage: 10,
    radius: 45,
    speed: 640,
    life: 0.5,
    area: 1,
    knockbackXY: 200,
    knockbackZ: 70,
    pierce: 3,
    critChance: 0.1,
    critMultiplier: 2.0,
    swingIndex: 0,
    vacuumMode: false,
    impactPopMode: false,
    orbitActive: false,
  };
}

export function createStormCoilSlot(): StormCoil {
  return {
    active: false,
    id: 0,
    x: 0,
    y: 0,
    dropZ: 0,
    life: 0,
    maxLife: 6,
    triggerCooldown: 0,
    pulseFlashTimer: 0,
    hitRadius: 56,
    blastRadius: 150,
    damage: 30,
    bobPhase: 0,
    spawnOrder: 0,
    sourceItemId: '',
  };
}

export function createBloodOrbSlot(): BloodOrb {
  return {
    active: false,
    id: 0,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    healAmount: 5,
    life: 0,
    maxLife: 10,
    bobPhase: 0,
    magnetized: false,
    spawnOrder: 0,
  };
}

export function createTimeGhostSlot(): TimeGhost {
  return {
    active: false,
    id: 0,
    x: 0,
    y: 0,
    angle: 0,
    abilityKind: '',
    slot: 0,
    timer: 0,
    duration: 1.2,
    powerMult: 0.7,
    slowRadius: 230,
    spawnOrder: 0,
  };
}

export function createMirrorSilhouetteSlot(): MirrorSilhouette {
  return {
    active: false,
    id: 0,
    x: 0,
    y: 0,
    angle: 0,
    life: 0,
    maxLife: 5,
    damageMult: 0.6,
    reflectMult: 3,
    flashTimer: 0,
    attackPoseTimer: 0,
    spawnOrder: 0,
  };
}

export function createMicroEchoSlot(): MicroEcho {
  return {
    active: false,
    id: 0,
    x: 0,
    y: 0,
    z: 0,
    dirX: 1,
    dirY: 0,
    targetId: 0,
    timer: 0,
    damage: 1,
    procCoeff: 1,
    critTier: 0,
    kind: 'slash',
    color: 0x5eead4,
  };
}
