import { getCharacterConfig } from '../data/characters';
import { DOJO_MAP, getZoneAt } from '../data/maps';
import { resolveWeaponStats } from '../data/mutations';
import { getWeaponConfig } from '../data/weapons';
import type {
  ActiveUpgrade,
  BrazierState,
  CharacterConfig,
  DamageNumber,
  DelayedSlash,
  Enemy,
  GroundDecal,
  HudChoice,
  MapConfig,
  Particle,
  PillarState,
  PlayerState,
  Projectile,
  RunPhase,
  ShrineState,
  Telegraph,
  WeaponConfig,
  WeaponStats,
  WindstreamState,
  XpGem,
} from '../data/types';
import { EventQueue } from './Events';
import { SpatialHash } from './SpatialHash';

export const POOL_ENEMIES = 400;
export const POOL_PROJECTILES = 500;
export const POOL_XP_GEMS = 250;
export const POOL_PARTICLES = 800;
export const POOL_DAMAGE_NUMBERS = 120;
export const POOL_DECALS = 96;
export const POOL_TELEGRAPHS = 48;
export const POOL_DELAYED_SLASHES = 32;
export const MAX_PROJ_HIT_IDS = 32;
export const PROJ_TRAIL_LENGTH = 8;

export function xpToNextLevel(level: number): number {
  return Math.floor(12 + (level - 1) * 8 + Math.pow(level - 1, 1.55) * 4);
}

function createEnemySlot(index: number): Enemy {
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
    knockbackResist: 0,
    isElite: false,
    eliteModifier: 'none',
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
    aiTimer: 0,
    aiPhase: 'chase',
    spawnDelay: 0,
    lastHitByPlayer: false,
    wallSlamCooldown: 0,
    alpha: 1,
  };
}

function createProjectileSlot(index: number): Projectile {
  return {
    id: index + 1,
    active: false,
    x: 0,
    y: 0,
    z: 24,
    vx: 0,
    vy: 0,
    angle: 0,
    baseAngle: 0,
    speed: 0,
    radius: 44,
    arcWidth: 1.5,
    damage: 10,
    critChance: 0.1,
    critMultiplier: 1.75,
    knockbackXY: 180,
    knockbackZ: 70,
    pierceLeft: 3,
    life: 0,
    maxLife: 0.5,
    color: 0x38bdf8,
    coreColor: 0xe0f2fe,
    alpha: 1,
    scale: 1,
    isEcho: false,
    isSplitChild: false,
    hasSplit: false,
    orbitActive: false,
    orbitAngle: 0,
    orbitRadius: 64,
    orbitSpeed: 7,
    orbitRadialSpeed: 160,
    swingIndex: 0,
    vacuumMode: false,
    impactPopMode: false,
    tags: [],
    hitIds: new Int32Array(MAX_PROJ_HIT_IDS),
    hitCount: 0,
    trailX: new Float32Array(PROJ_TRAIL_LENGTH),
    trailY: new Float32Array(PROJ_TRAIL_LENGTH),
    trailCount: 0,
    trailTimer: 0,
  };
}

function createXpGemSlot(): XpGem {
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
    magnetized: false,
    spawnOrder: 0,
    bobPhase: 0,
    isChest: false,
  };
}

function createParticleSlot(): Particle {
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

function createDamageNumberSlot(): DamageNumber {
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
    isHeal: false,
    isWallSlam: false,
    life: 0,
    maxLife: 0.65,
    scale: 1,
  };
}

function createDecalSlot(): GroundDecal {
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

function createTelegraphSlot(): Telegraph {
  return {
    active: false,
    x: 0,
    y: 0,
    radius: 100,
    timer: 0,
    duration: 0.8,
    color: 0xef4444,
    kind: 'brute_slam',
  };
}

function createDelayedSlashSlot(): DelayedSlash {
  return {
    active: false,
    timer: 0,
    x: 0,
    y: 0,
    z: 24,
    angle: 0,
    damage: 10,
    radius: 44,
    speed: 640,
    life: 0.5,
    area: 1,
    knockbackXY: 200,
    knockbackZ: 70,
    pierce: 3,
    critChance: 0.1,
    critMultiplier: 1.75,
    swingIndex: 0,
    vacuumMode: false,
    impactPopMode: false,
    orbitActive: false,
  };
}

export class World {
  readonly map: MapConfig = DOJO_MAP;
  readonly spatialHash = new SpatialHash();
  readonly events = new EventQueue();

  // Pre-allocated pools (swap-with-last on release)
  readonly enemies: Enemy[];
  activeEnemyCount = 0;

  readonly projectiles: Projectile[];
  activeProjectileCount = 0;

  readonly xpGems: XpGem[];
  activeGemCount = 0;

  readonly particles: Particle[];
  activeParticleCount = 0;

  readonly damageNumbers: DamageNumber[];
  activeDamageNumberCount = 0;

  readonly decals: GroundDecal[];
  activeDecalCount = 0;

  readonly telegraphs: Telegraph[];
  activeTelegraphCount = 0;

  readonly delayedSlashes: DelayedSlash[];
  activeDelayedSlashCount = 0;

  readonly pillars: PillarState[];
  readonly shrines: ShrineState[];
  readonly windstreams: WindstreamState[];
  readonly braziers: BrazierState[];

  // Reusable scratch array for SpatialHash queries (zero per-frame alloc)
  readonly queryScratch: Enemy[] = new Array<Enemy>(128);

  phase: RunPhase = 'TITLE';
  elapsedSeconds = 0;
  hitStopTimer = 0;
  kills = 0;
  eliteKills = 0;
  damageDealt = 0;
  pillarsBroken = 0;
  shrinesActivated = 0;
  bestTimeSeconds = 0;
  bestKills = 0;

  wavePhase: 'lull' | 'burst' = 'burst';
  nextEliteSeconds = 90;

  // Directional camera shake impulse (consumed by Renderer)
  shakeMag = 0;
  shakeDirX = 0;
  shakeDirY = 0;

  // Screen flash (subtle crimson tint on player hurt, gold on level up)
  screenFlashAlpha = 0;
  screenFlashColor = 0xffffff;

  // Player cinematic death slow-mo sequence (>0 while collapsing before GAME_OVER)
  playerDeathTimer = 0;
  playerDeathDuration = 0.9;
  playerDeathDirX = 1;
  playerDeathDirY = 0;

  nextEntityId = 1;
  nextGemOrder = 1;

  character: CharacterConfig = getCharacterConfig('kensei');
  weapon: WeaponConfig = getWeaponConfig('kinetic_slash');
  player: PlayerState;

  activeUpgrades: ActiveUpgrade[] = [];
  computedWeaponStats: WeaponStats;
  pendingChoices: HudChoice[] = [];
  isMutationChestOpen = false;
  levelUpInputGuardTimer = 0;

  constructor() {
    this.enemies = Array.from({ length: POOL_ENEMIES }, (_, i) => createEnemySlot(i));
    this.projectiles = Array.from({ length: POOL_PROJECTILES }, (_, i) => createProjectileSlot(i));
    this.xpGems = Array.from({ length: POOL_XP_GEMS }, () => createXpGemSlot());
    this.particles = Array.from({ length: POOL_PARTICLES }, () => createParticleSlot());
    this.damageNumbers = Array.from({ length: POOL_DAMAGE_NUMBERS }, () =>
      createDamageNumberSlot(),
    );
    this.decals = Array.from({ length: POOL_DECALS }, () => createDecalSlot());
    this.telegraphs = Array.from({ length: POOL_TELEGRAPHS }, () => createTelegraphSlot());
    this.delayedSlashes = Array.from({ length: POOL_DELAYED_SLASHES }, () =>
      createDelayedSlashSlot(),
    );

    this.pillars = this.map.pillars.map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      radius: p.radius,
      height: p.height,
      hp: p.maxHp,
      maxHp: p.maxHp,
      destroyed: false,
      hitFlashTimer: 0,
      shakeTimer: 0,
      sideAColor: p.sideAColor ?? this.map.palette.pillarSideA,
      sideBColor: p.sideBColor ?? this.map.palette.pillarSideB,
      topColor: p.topColor ?? this.map.palette.pillarTop,
      accentColor: p.accentColor ?? this.map.palette.pillarAccent,
    }));

    this.shrines = this.map.shrines.map((s) => ({
      id: s.id,
      name: s.name,
      kind: s.kind,
      x: s.x,
      y: s.y,
      radius: s.radius,
      chargeTime: s.chargeTime,
      chargeProgress: 0,
      cooldown: s.cooldown,
      cooldownLeft: 0,
      color: s.color,
      accentHex: s.accentHex,
      pulseTimer: Math.random() * Math.PI * 2,
      tickSoundTimer: 0,
    }));

    this.windstreams = this.map.windstreams.map((ws) => ({
      id: ws.id,
      x: ws.x,
      y: ws.y,
      radius: ws.radius,
      boostDuration: ws.boostDuration,
      cooldown: ws.cooldown,
      cooldownLeft: 0,
      color: ws.color,
    }));

    this.braziers = this.map.braziers.map((b) => ({
      id: b.id,
      x: b.x,
      y: b.y,
      radius: b.radius,
      hp: b.maxHp,
      maxHp: b.maxHp,
      blastRadius: b.blastRadius,
      blastDamage: b.blastDamage,
      respawnTime: b.respawnTime,
      respawnLeft: 0,
      destroyed: false,
      hitFlashTimer: 0,
      ignited: false,
      igniteTimer: 0,
    }));

    this.computedWeaponStats = { ...this.weapon.stats };
    this.player = this.createInitialPlayer(this.character);
    this.recomputeStats();
  }

  private createInitialPlayer(char: CharacterConfig): PlayerState {
    return {
      characterId: char.id,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      hp: char.maxHp,
      maxHp: char.maxHp,
      radius: char.radius,
      facingX: 1,
      facingY: 0,
      facingAngle: 0,
      stridePhase: 0,
      speedRatio: 0,
      momentum: 0,
      invulnTimer: 0,
      hitFlashTimer: 0,
      attackPoseTimer: 0,
      attackPoseAngle: 0,
      weaponCooldownTimer: 0.2,
      attackCounter: 0,
      xp: 0,
      xpToNext: xpToNextLevel(1),
      level: 1,
      pendingLevelUps: 0,
      pendingMutationChests: 0,
      magnetRadius: char.magnetRadius,
      moveSpeed: char.moveSpeed,
      slipstreamTimer: 0,
      wrathBuffTimer: 0,
      currentZoneId: getZoneAt(this.map, 0, 0).id,
    };
  }

  reset(characterId = 'kensei'): void {
    this.character = getCharacterConfig(characterId);
    this.weapon = getWeaponConfig(this.character.weaponId);

    for (let i = 0; i < this.activeEnemyCount; i++) this.enemies[i]!.active = false;
    this.activeEnemyCount = 0;

    for (let i = 0; i < this.activeProjectileCount; i++) this.projectiles[i]!.active = false;
    this.activeProjectileCount = 0;

    for (let i = 0; i < this.activeGemCount; i++) this.xpGems[i]!.active = false;
    this.activeGemCount = 0;

    for (let i = 0; i < this.activeParticleCount; i++) this.particles[i]!.active = false;
    this.activeParticleCount = 0;

    for (let i = 0; i < this.activeDamageNumberCount; i++) this.damageNumbers[i]!.active = false;
    this.activeDamageNumberCount = 0;

    for (let i = 0; i < this.activeDecalCount; i++) this.decals[i]!.active = false;
    this.activeDecalCount = 0;

    for (let i = 0; i < this.activeTelegraphCount; i++) this.telegraphs[i]!.active = false;
    this.activeTelegraphCount = 0;

    for (let i = 0; i < this.activeDelayedSlashCount; i++) this.delayedSlashes[i]!.active = false;
    this.activeDelayedSlashCount = 0;

    for (let i = 0; i < this.pillars.length; i++) {
      const cfg = this.map.pillars[i]!;
      const p = this.pillars[i]!;
      p.hp = cfg.maxHp;
      p.maxHp = cfg.maxHp;
      p.destroyed = false;
      p.hitFlashTimer = 0;
      p.shakeTimer = 0;
    }

    for (let i = 0; i < this.shrines.length; i++) {
      const s = this.shrines[i]!;
      s.chargeProgress = 0;
      s.cooldownLeft = 0;
      s.tickSoundTimer = 0;
    }

    for (let i = 0; i < this.windstreams.length; i++) {
      this.windstreams[i]!.cooldownLeft = 0;
    }

    for (let i = 0; i < this.braziers.length; i++) {
      const cfg = this.map.braziers[i]!;
      const b = this.braziers[i]!;
      b.hp = cfg.maxHp;
      b.destroyed = false;
      b.respawnLeft = 0;
      b.hitFlashTimer = 0;
      b.ignited = false;
      b.igniteTimer = 0;
    }

    this.spatialHash.clear();
    this.events.clear();

    this.elapsedSeconds = 0;
    this.hitStopTimer = 0;
    this.kills = 0;
    this.eliteKills = 0;
    this.damageDealt = 0;
    this.pillarsBroken = 0;
    this.shrinesActivated = 0;
    this.wavePhase = 'burst';
    this.nextEliteSeconds = 90;
    this.shakeMag = 0;
    this.shakeDirX = 0;
    this.shakeDirY = 0;
    this.screenFlashAlpha = 0;
    this.playerDeathTimer = 0;
    this.playerDeathDirX = 1;
    this.playerDeathDirY = 0;
    this.nextEntityId = 1;
    this.nextGemOrder = 1;

    this.activeUpgrades = [];
    this.pendingChoices = [];
    this.isMutationChestOpen = false;
    this.levelUpInputGuardTimer = 0;

    this.player = this.createInitialPlayer(this.character);
    this.recomputeStats();
  }

  recomputeStats(): void {
    const momAtk = this.player.momentum * this.character.momentumMaxAttackRateBonus;
    const momSpd = this.player.momentum * this.character.momentumMaxSpeedBonus;
    this.computedWeaponStats = resolveWeaponStats(
      this.weapon.stats,
      this.activeUpgrades,
      momAtk,
      momSpd,
    );
    if (this.player.wrathBuffTimer > 0) {
      this.computedWeaponStats.damage *= 1.4;
    }
    const slipstreamMult = this.player.slipstreamTimer > 0 ? 1.55 : 1;
    this.player.moveSpeed =
      this.character.moveSpeed * this.computedWeaponStats.moveSpeedMult * slipstreamMult;
    this.player.magnetRadius = this.computedWeaponStats.magnetRadius;
  }

  getUpgradeStacks(id: string): number {
    for (let i = 0; i < this.activeUpgrades.length; i++) {
      const u = this.activeUpgrades[i]!;
      if (u.id === id) return u.stacks;
    }
    return 0;
  }

  addUpgrade(id: string): void {
    for (let i = 0; i < this.activeUpgrades.length; i++) {
      const u = this.activeUpgrades[i]!;
      if (u.id === id) {
        u.stacks++;
        this.recomputeStats();
        return;
      }
    }
    this.activeUpgrades.push({ id, stacks: 1 });
    this.recomputeStats();
  }

  addHitStop(duration: number): void {
    if (duration > this.hitStopTimer) {
      this.hitStopTimer = duration;
    }
  }

  addShake(magnitude: number, dirX = 0, dirY = 0): void {
    const len = Math.hypot(dirX, dirY);
    if (magnitude >= this.shakeMag * 0.75) {
      this.shakeMag = Math.min(26, Math.max(this.shakeMag, magnitude));
      if (len > 0.001) {
        this.shakeDirX = dirX / len;
        this.shakeDirY = dirY / len;
      } else {
        this.shakeDirX = (Math.random() - 0.5) * 2;
        this.shakeDirY = (Math.random() - 0.5) * 2;
      }
    }
  }

  addScreenFlash(color: number, alpha: number): void {
    if (alpha >= this.screenFlashAlpha) {
      this.screenFlashColor = color;
      this.screenFlashAlpha = alpha;
    }
  }

  // ---- Pool Alloc / Release (swap-with-last, zero allocation) ----

  acquireEnemy(): Enemy | null {
    if (this.activeEnemyCount >= this.enemies.length) return null;
    const slot = this.enemies[this.activeEnemyCount]!;
    this.activeEnemyCount++;
    slot.active = true;
    slot.id = this.nextEntityId++;
    return slot;
  }

  releaseEnemy(index: number): void {
    const lastIdx = this.activeEnemyCount - 1;
    if (index < 0 || index > lastIdx) return;
    const removed = this.enemies[index]!;
    removed.active = false;
    if (index !== lastIdx) {
      const last = this.enemies[lastIdx]!;
      this.enemies[index] = last;
      this.enemies[lastIdx] = removed;
    }
    this.activeEnemyCount--;
  }

  acquireProjectile(): Projectile | null {
    if (this.activeProjectileCount >= this.projectiles.length) return null;
    const slot = this.projectiles[this.activeProjectileCount]!;
    this.activeProjectileCount++;
    slot.active = true;
    slot.id = this.nextEntityId++;
    slot.hitCount = 0;
    slot.trailCount = 0;
    slot.trailTimer = 0;
    slot.tags.length = 0;
    slot.isEcho = false;
    slot.isSplitChild = false;
    slot.hasSplit = false;
    slot.orbitActive = false;
    slot.vacuumMode = false;
    slot.impactPopMode = false;
    return slot;
  }

  releaseProjectile(index: number): void {
    const lastIdx = this.activeProjectileCount - 1;
    if (index < 0 || index > lastIdx) return;
    const removed = this.projectiles[index]!;
    removed.active = false;
    if (index !== lastIdx) {
      const last = this.projectiles[lastIdx]!;
      this.projectiles[index] = last;
      this.projectiles[lastIdx] = removed;
    }
    this.activeProjectileCount--;
  }

  acquireGem(): XpGem | null {
    if (this.activeGemCount >= this.xpGems.length) return null;
    const slot = this.xpGems[this.activeGemCount]!;
    this.activeGemCount++;
    slot.active = true;
    slot.spawnOrder = this.nextGemOrder++;
    slot.magnetized = false;
    slot.isChest = false;
    return slot;
  }

  releaseGem(index: number): void {
    const lastIdx = this.activeGemCount - 1;
    if (index < 0 || index > lastIdx) return;
    const removed = this.xpGems[index]!;
    removed.active = false;
    if (index !== lastIdx) {
      const last = this.xpGems[lastIdx]!;
      this.xpGems[index] = last;
      this.xpGems[lastIdx] = removed;
    }
    this.activeGemCount--;
  }

  acquireParticle(): Particle | null {
    if (this.activeParticleCount >= this.particles.length) {
      // Recycle oldest index 0 so bursts never silently fail
      return this.particles[0]!;
    }
    const slot = this.particles[this.activeParticleCount]!;
    this.activeParticleCount++;
    slot.active = true;
    return slot;
  }

  releaseParticle(index: number): void {
    const lastIdx = this.activeParticleCount - 1;
    if (index < 0 || index > lastIdx) return;
    const removed = this.particles[index]!;
    removed.active = false;
    if (index !== lastIdx) {
      const last = this.particles[lastIdx]!;
      this.particles[index] = last;
      this.particles[lastIdx] = removed;
    }
    this.activeParticleCount--;
  }

  acquireDamageNumber(
    x: number,
    y: number,
    z: number,
    value: number,
    isCrit = false,
    isWallSlam = false,
    isHeal = false,
  ): DamageNumber {
    let slot: DamageNumber;
    if (this.activeDamageNumberCount >= this.damageNumbers.length) {
      slot = this.damageNumbers[0]!;
    } else {
      slot = this.damageNumbers[this.activeDamageNumberCount]!;
      this.activeDamageNumberCount++;
    }
    slot.active = true;
    slot.x = x + (Math.random() - 0.5) * 18;
    slot.y = y + (Math.random() - 0.5) * 18;
    slot.z = z;
    slot.vx = (Math.random() - 0.5) * 90;
    slot.vy = (Math.random() - 0.5) * 60;
    slot.vz = isCrit ? 190 : 145;
    slot.value = Math.max(1, Math.round(value));
    slot.isCrit = isCrit;
    slot.isWallSlam = isWallSlam;
    slot.isHeal = isHeal;
    slot.life = isCrit ? 0.82 : 0.62;
    slot.maxLife = slot.life;
    slot.scale = isCrit ? 1.35 : isWallSlam ? 1.2 : 1.0;
    return slot;
  }

  releaseDamageNumber(index: number): void {
    const lastIdx = this.activeDamageNumberCount - 1;
    if (index < 0 || index > lastIdx) return;
    const removed = this.damageNumbers[index]!;
    removed.active = false;
    if (index !== lastIdx) {
      const last = this.damageNumbers[lastIdx]!;
      this.damageNumbers[index] = last;
      this.damageNumbers[lastIdx] = removed;
    }
    this.activeDamageNumberCount--;
  }

  spawnDecal(
    x: number,
    y: number,
    radius: number,
    color: number,
    kind: GroundDecal['kind'],
    maxLife = 12,
    alpha = 0.34,
  ): void {
    let slot: GroundDecal;
    if (this.activeDecalCount >= this.decals.length) {
      slot = this.decals[0]!;
    } else {
      slot = this.decals[this.activeDecalCount]!;
      this.activeDecalCount++;
    }
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.radius = radius;
    slot.color = color;
    slot.kind = kind;
    slot.life = maxLife;
    slot.maxLife = maxLife;
    slot.alpha = alpha;
    slot.angle = Math.random() * Math.PI * 2;
  }

  releaseDecal(index: number): void {
    const lastIdx = this.activeDecalCount - 1;
    if (index < 0 || index > lastIdx) return;
    const removed = this.decals[index]!;
    removed.active = false;
    if (index !== lastIdx) {
      const last = this.decals[lastIdx]!;
      this.decals[index] = last;
      this.decals[lastIdx] = removed;
    }
    this.activeDecalCount--;
  }

  spawnTelegraph(
    x: number,
    y: number,
    radius: number,
    duration: number,
    color: number,
    kind: Telegraph['kind'],
  ): void {
    let slot: Telegraph;
    if (this.activeTelegraphCount >= this.telegraphs.length) {
      slot = this.telegraphs[0]!;
    } else {
      slot = this.telegraphs[this.activeTelegraphCount]!;
      this.activeTelegraphCount++;
    }
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.radius = radius;
    slot.timer = 0;
    slot.duration = duration;
    slot.color = color;
    slot.kind = kind;
  }

  releaseTelegraph(index: number): void {
    const lastIdx = this.activeTelegraphCount - 1;
    if (index < 0 || index > lastIdx) return;
    const removed = this.telegraphs[index]!;
    removed.active = false;
    if (index !== lastIdx) {
      const last = this.telegraphs[lastIdx]!;
      this.telegraphs[index] = last;
      this.telegraphs[lastIdx] = removed;
    }
    this.activeTelegraphCount--;
  }

  acquireDelayedSlash(): DelayedSlash | null {
    if (this.activeDelayedSlashCount >= this.delayedSlashes.length) return null;
    const slot = this.delayedSlashes[this.activeDelayedSlashCount]!;
    this.activeDelayedSlashCount++;
    slot.active = true;
    return slot;
  }

  releaseDelayedSlash(index: number): void {
    const lastIdx = this.activeDelayedSlashCount - 1;
    if (index < 0 || index > lastIdx) return;
    const removed = this.delayedSlashes[index]!;
    removed.active = false;
    if (index !== lastIdx) {
      const last = this.delayedSlashes[lastIdx]!;
      this.delayedSlashes[index] = last;
      this.delayedSlashes[lastIdx] = removed;
    }
    this.activeDelayedSlashCount--;
  }

  spawnParticleBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    color: number,
    speedMin: number,
    speedMax: number,
    sizeMin: number,
    sizeMax: number,
    lifeMin: number,
    lifeMax: number,
    gravity = 320,
    kind: Particle['kind'] = 'spark',
    additive = true,
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.acquireParticle();
      if (!p) return;
      const angle = Math.random() * Math.PI * 2;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.vz = 40 + Math.random() * 140;
      p.gravity = gravity;
      p.life = lifeMin + Math.random() * (lifeMax - lifeMin);
      p.maxLife = p.life;
      p.size = sizeMin + Math.random() * (sizeMax - sizeMin);
      p.endSize = 0.5;
      p.color = color;
      p.alpha = 1;
      p.drag = 0.9;
      p.kind = kind;
      p.angle = angle;
      p.spin = (Math.random() - 0.5) * 10;
      p.additive = additive;
    }
  }

  spawnRingParticle(
    x: number,
    y: number,
    z: number,
    startRadius: number,
    endRadius: number,
    color: number,
    life = 0.28,
    additive = true,
  ): void {
    const p = this.acquireParticle();
    if (!p) return;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.gravity = 0;
    p.life = life;
    p.maxLife = life;
    p.size = startRadius;
    p.endSize = endRadius;
    p.color = color;
    p.alpha = 0.9;
    p.drag = 1;
    p.kind = 'ring';
    p.angle = 0;
    p.spin = 0;
    p.additive = additive;
  }

  spawnSlashLine(
    x: number,
    y: number,
    z: number,
    angle: number,
    length: number,
    color: number,
    life = 0.16,
  ): void {
    const p = this.acquireParticle();
    if (!p) return;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.gravity = 0;
    p.life = life;
    p.maxLife = life;
    p.size = length;
    p.endSize = length * 1.45;
    p.color = color;
    p.alpha = 1;
    p.drag = 1;
    p.kind = 'slashLine';
    p.angle = angle;
    p.spin = 0;
    p.additive = true;
  }
}
