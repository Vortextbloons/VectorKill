import { getCharacterConfig } from '../data/characters';
import { getKillThresholdForChestIndex } from '../data/items';
import { DOJO_MAP, getZoneAt } from '../data/maps';
import { resolveWeaponStats } from '../data/mutations';
import { canUnlockSkillNode } from '../data/skillTrees';
import { getWeaponConfig } from '../data/weapons';
import type {
  ActiveUpgrade,
  BrazierState,
  CharacterConfig,
  Chest,
  ChestSource,
  DamageNumber,
  DelayedSlash,
  Enemy,
  EnemyProjectile,
  GroundDecal,
  HudChoice,
  ItemRarity,
  MapConfig,
  Particle,
  PillarState,
  PlayerState,
  Projectile,
  RunPhase,
  ShrineState,
  SkyArrow,
  Telegraph,
  WeaponConfig,
  WeaponStats,
  WindstreamState,
  XpGem,
} from '../data/types';
import { EventQueue } from './Events';
import { SpatialHash } from './SpatialHash';

export const POOL_ENEMIES = 400;
export const POOL_PROJECTILES = 520;
export const POOL_ENEMY_PROJECTILES = 120;
export const POOL_XP_GEMS = 250;
export const POOL_CHESTS = 24;
export const POOL_SKY_ARROWS = 64;
export const POOL_PARTICLES = 900;
export const POOL_DAMAGE_NUMBERS = 120;
export const POOL_DECALS = 96;
export const POOL_TELEGRAPHS = 56;
export const POOL_DELAYED_SLASHES = 40;
export const MAX_PROJ_HIT_IDS = 32;
export const PROJ_TRAIL_LENGTH = 8;

/**
 * Slightly steeper XP curve so weapon Mutations on level-up feel rarer
 * and build-defining, while Chests & Skill Points supply steady pacing.
 */
export function xpToNextLevel(level: number): number {
  return Math.floor(18 + (level - 1) * 12 + Math.pow(level - 1, 1.62) * 6);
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
    bleedTimer: 0,
    bleedTickTimer: 0,
    bleedDps: 0,
    bleedStacks: 0,
    markedTimer: 0,
    slowTimer: 0,
    aiTimer: 0,
    aiPhase: 'chase',
    aimX: 1,
    aimY: 0,
    spawnDelay: 0,
    lastHitByPlayer: false,
    wallSlamCooldown: 0,
    alpha: 1,
  };
}

function createEnemyProjectileSlot(): EnemyProjectile {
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
  };
}

function createProjectileSlot(index: number): Projectile {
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
    radius: 44,
    arcWidth: 1.5,
    damage: 10,
    critChance: 0.1,
    critMultiplier: 1.75,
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
    isEcho: false,
    isSplitChild: false,
    isAbility: false,
    hasSplit: false,
    orbitActive: false,
    orbitAngle: 0,
    orbitRadius: 64,
    orbitSpeed: 7,
    orbitRadialSpeed: 160,
    swingIndex: 0,
    vacuumMode: false,
    impactPopMode: false,
    emberMode: false,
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
  };
}

function createChestSlot(): Chest {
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
  };
}

function createSkyArrowSlot(): SkyArrow {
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
    kind: 'slash',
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

  readonly enemyProjectiles: EnemyProjectile[];
  activeEnemyProjectileCount = 0;

  readonly projectiles: Projectile[];
  activeProjectileCount = 0;

  readonly xpGems: XpGem[];
  activeGemCount = 0;

  readonly chests: Chest[];
  activeChestCount = 0;

  readonly skyArrows: SkyArrow[];
  activeSkyArrowCount = 0;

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

  /** Kill-threshold chest progression */
  chestThresholdIndex = 0;
  prevChestKills = 0;
  nextChestKills = getKillThresholdForChestIndex(0);

  wavePhase: 'lull' | 'burst' = 'burst';
  nextEliteSeconds = 90;

  // Directional camera shake impulse (consumed by Renderer)
  shakeMag = 0;
  shakeDirX = 0;
  shakeDirY = 0;

  // Screen flash (subtle crimson tint on player hurt, gold on level up/chest)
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

  activeMutations: ActiveUpgrade[] = [];
  activeItems: ActiveUpgrade[] = [];
  computedWeaponStats: WeaponStats;
  pendingChoices: HudChoice[] = [];
  isItemChestOpen = false;
  activeChestRarity: ItemRarity | null = null;
  levelUpInputGuardTimer = 0;

  constructor() {
    this.enemies = Array.from({ length: POOL_ENEMIES }, (_, i) => createEnemySlot(i));
    this.enemyProjectiles = Array.from({ length: POOL_ENEMY_PROJECTILES }, () =>
      createEnemyProjectileSlot(),
    );
    this.projectiles = Array.from({ length: POOL_PROJECTILES }, (_, i) => createProjectileSlot(i));
    this.xpGems = Array.from({ length: POOL_XP_GEMS }, () => createXpGemSlot());
    this.chests = Array.from({ length: POOL_CHESTS }, () => createChestSlot());
    this.skyArrows = Array.from({ length: POOL_SKY_ARROWS }, () => createSkyArrowSlot());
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
    const ab0 = char.abilities[0];
    const ab1 = char.abilities[1];
    return {
      characterId: char.id,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      hp: char.maxHp,
      maxHp: char.maxHp,
      baseMaxHp: char.maxHp,
      radius: char.radius,
      facingX: 1,
      facingY: 0,
      facingAngle: 0,
      stridePhase: 0,
      speedRatio: 0,
      momentum: 0,
      passiveOverdriveTimer: 0,
      dashTimer: 0,
      dashDuration: 0,
      dashDirX: 1,
      dashDirY: 0,
      dashSpeed: 0,
      dashTrailTimer: 0,
      dashKind: '',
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
      pendingChests: [],
      skillPoints: 0,
      unlockedSkills: [],
      staticCharge: 0,
      critHealCounter: 0,
      phoenixCooldown: 0,
      magnetRadius: char.magnetRadius,
      moveSpeed: char.moveSpeed,
      slipstreamTimer: 0,
      wrathBuffTimer: 0,
      currentZoneId: getZoneAt(this.map, 0, 0).id,
      abilities: [
        {
          id: ab0.id,
          charges: ab0.maxCharges,
          maxCharges: ab0.maxCharges,
          cooldownLeft: 0,
          cooldownMax: ab0.cooldown,
          flashTimer: 0,
        },
        {
          id: ab1.id,
          charges: ab1.maxCharges,
          maxCharges: ab1.maxCharges,
          cooldownLeft: 0,
          cooldownMax: ab1.cooldown,
          flashTimer: 0,
        },
      ],
    };
  }

  reset(characterId = 'kensei'): void {
    this.character = getCharacterConfig(characterId);
    this.weapon = getWeaponConfig(this.character.weaponId);

    for (let i = 0; i < this.activeEnemyCount; i++) this.enemies[i]!.active = false;
    this.activeEnemyCount = 0;

    for (let i = 0; i < this.activeEnemyProjectileCount; i++) {
      this.enemyProjectiles[i]!.active = false;
    }
    this.activeEnemyProjectileCount = 0;

    for (let i = 0; i < this.activeProjectileCount; i++) this.projectiles[i]!.active = false;
    this.activeProjectileCount = 0;

    for (let i = 0; i < this.activeGemCount; i++) this.xpGems[i]!.active = false;
    this.activeGemCount = 0;

    for (let i = 0; i < this.activeChestCount; i++) this.chests[i]!.active = false;
    this.activeChestCount = 0;

    for (let i = 0; i < this.activeSkyArrowCount; i++) this.skyArrows[i]!.active = false;
    this.activeSkyArrowCount = 0;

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
    this.chestThresholdIndex = 0;
    this.prevChestKills = 0;
    this.nextChestKills = getKillThresholdForChestIndex(0);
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

    this.activeMutations = [];
    this.activeItems = [];
    this.pendingChoices = [];
    this.isItemChestOpen = false;
    this.activeChestRarity = null;
    this.levelUpInputGuardTimer = 0;

    this.player = this.createInitialPlayer(this.character);
    this.recomputeStats();
  }

  hasSkill(id: string): boolean {
    return this.player.unlockedSkills.includes(id);
  }

  getMutationStacks(id: string): number {
    for (let i = 0; i < this.activeMutations.length; i++) {
      const u = this.activeMutations[i]!;
      if (u.id === id) return u.stacks;
    }
    return 0;
  }

  getItemStacks(id: string): number {
    for (let i = 0; i < this.activeItems.length; i++) {
      const u = this.activeItems[i]!;
      if (u.id === id) return u.stacks;
    }
    return 0;
  }

  recomputeStats(): void {
    const passive = this.character.passive;
    const isOverdrive = this.player.momentum >= 0.99 || this.player.passiveOverdriveTimer > 0;
    const effMom = isOverdrive ? 1 : this.player.momentum;
    const passAtk = effMom * passive.maxAttackRateBonus;
    const passSpd = effMom * passive.maxSpeedBonus;
    const passCrit = isOverdrive ? passive.maxCritBonus : effMom * passive.maxCritBonus * 0.45;

    this.computedWeaponStats = resolveWeaponStats(
      this.weapon.stats,
      this.activeMutations,
      this.activeItems,
      this.player.unlockedSkills,
      passAtk,
      passSpd,
      passCrit,
    );

    if (this.player.wrathBuffTimer > 0) {
      this.computedWeaponStats.damage *= 1.4;
    }

    const slipstreamMult = this.player.slipstreamTimer > 0 ? 1.55 : 1;
    this.player.moveSpeed =
      this.character.moveSpeed * this.computedWeaponStats.moveSpeedMult * slipstreamMult;
    this.player.magnetRadius = this.computedWeaponStats.magnetRadius;

    // Update max HP preserving any bonus gained via items
    const newMaxHp = Math.round(this.player.baseMaxHp + this.computedWeaponStats.maxHpBonus);
    if (newMaxHp > this.player.maxHp) {
      const delta = newMaxHp - this.player.maxHp;
      this.player.maxHp = newMaxHp;
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + delta);
    } else {
      this.player.maxHp = newMaxHp;
      this.player.hp = Math.min(this.player.hp, this.player.maxHp);
    }

    // Sync ability cooldowns & charges with skill nodes and items
    for (let s = 0; s < 2; s++) {
      const cfg = this.character.abilities[s]!;
      const rt = this.player.abilities[s]!;
      let cdMult = this.computedWeaponStats.abilityCooldownMult;
      let maxCharges = cfg.maxCharges;

      if (cfg.id === 'gale_step' && this.hasSkill('k_gale_2')) maxCharges += 1;
      if (cfg.id === 'tempest_draw' && this.hasSkill('k_tempest_2')) cdMult *= 0.72;
      if (cfg.id === 'vault_backstep' && this.hasSkill('y_vault_1')) cdMult *= 0.78;
      if (cfg.id === 'vault_backstep' && this.hasSkill('y_vault_2')) maxCharges += 1;
      if (cfg.id === 'starfall_volley' && this.hasSkill('y_star_2')) cdMult *= 0.74;

      rt.cooldownMax = Math.max(0.8, cfg.cooldown * cdMult);
      if (maxCharges > rt.maxCharges) {
        rt.charges += maxCharges - rt.maxCharges;
      }
      rt.maxCharges = maxCharges;
      rt.charges = Math.min(rt.charges, rt.maxCharges);
    }
  }

  addMutation(id: string): void {
    for (let i = 0; i < this.activeMutations.length; i++) {
      const u = this.activeMutations[i]!;
      if (u.id === id) {
        u.stacks++;
        this.recomputeStats();
        return;
      }
    }
    this.activeMutations.push({ id, stacks: 1 });
    this.recomputeStats();
  }

  addItem(id: string): void {
    for (let i = 0; i < this.activeItems.length; i++) {
      const u = this.activeItems[i]!;
      if (u.id === id) {
        u.stacks++;
        this.recomputeStats();
        return;
      }
    }
    this.activeItems.push({ id, stacks: 1 });
    this.recomputeStats();
  }

  unlockSkill(nodeId: string): boolean {
    if (!canUnlockSkillNode(this.character.id, nodeId, this.player.unlockedSkills, this.player.skillPoints)) {
      return false;
    }
    this.player.skillPoints--;
    this.player.unlockedSkills.push(nodeId);
    this.recomputeStats();
    this.events.push('skill_unlock', this.player.x, this.player.y, 28, 0, 0, 1, this.character.accentColor);
    this.spawnRingParticle(this.player.x, this.player.y, 14, 16, 86, this.character.accentColor, 0.34, true);
    return true;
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
    slot.bleedTimer = 0;
    slot.bleedTickTimer = 0;
    slot.bleedDps = 0;
    slot.bleedStacks = 0;
    slot.markedTimer = 0;
    slot.slowTimer = 0;
    slot.aimX = 1;
    slot.aimY = 0;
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

  acquireEnemyProjectile(): EnemyProjectile | null {
    if (this.activeEnemyProjectileCount >= this.enemyProjectiles.length) return null;
    const slot = this.enemyProjectiles[this.activeEnemyProjectileCount]!;
    this.activeEnemyProjectileCount++;
    slot.active = true;
    return slot;
  }

  releaseEnemyProjectile(index: number): void {
    const lastIdx = this.activeEnemyProjectileCount - 1;
    if (index < 0 || index > lastIdx) return;
    const removed = this.enemyProjectiles[index]!;
    removed.active = false;
    if (index !== lastIdx) {
      const last = this.enemyProjectiles[lastIdx]!;
      this.enemyProjectiles[index] = last;
      this.enemyProjectiles[lastIdx] = removed;
    }
    this.activeEnemyProjectileCount--;
  }

  acquireProjectile(): Projectile | null {
    if (this.activeProjectileCount >= this.projectiles.length) return null;
    const slot = this.projectiles[this.activeProjectileCount]!;
    this.activeProjectileCount++;
    slot.active = true;
    slot.id = this.nextEntityId++;
    slot.kind = this.weapon.kind;
    slot.hitCount = 0;
    slot.trailCount = 0;
    slot.trailTimer = 0;
    slot.tags.length = 0;
    slot.ricochetLeft = 0;
    slot.isEcho = false;
    slot.isSplitChild = false;
    slot.isAbility = false;
    slot.hasSplit = false;
    slot.orbitActive = false;
    slot.vacuumMode = false;
    slot.impactPopMode = false;
    slot.emberMode = false;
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

  acquireChest(x: number, y: number, rarity: ItemRarity, source: ChestSource): Chest | null {
    if (this.activeChestCount >= this.chests.length) return null;
    const slot = this.chests[this.activeChestCount]!;
    this.activeChestCount++;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = source === 'kill_threshold' ? 180 : 28;
    slot.vx = (Math.random() - 0.5) * 40;
    slot.vy = (Math.random() - 0.5) * 40;
    slot.vz = source === 'kill_threshold' ? -120 : 220;
    slot.rarity = rarity;
    slot.source = source;
    slot.bobPhase = Math.random() * Math.PI * 2;
    slot.spawnTime = this.elapsedSeconds;
    return slot;
  }

  releaseChest(index: number): void {
    const lastIdx = this.activeChestCount - 1;
    if (index < 0 || index > lastIdx) return;
    const removed = this.chests[index]!;
    removed.active = false;
    if (index !== lastIdx) {
      const last = this.chests[lastIdx]!;
      this.chests[index] = last;
      this.chests[lastIdx] = removed;
    }
    this.activeChestCount--;
  }

  acquireSkyArrow(): SkyArrow | null {
    if (this.activeSkyArrowCount >= this.skyArrows.length) return null;
    const slot = this.skyArrows[this.activeSkyArrowCount]!;
    this.activeSkyArrowCount++;
    slot.active = true;
    return slot;
  }

  releaseSkyArrow(index: number): void {
    const lastIdx = this.activeSkyArrowCount - 1;
    if (index < 0 || index > lastIdx) return;
    const removed = this.skyArrows[index]!;
    removed.active = false;
    if (index !== lastIdx) {
      const last = this.skyArrows[lastIdx]!;
      this.skyArrows[index] = last;
      this.skyArrows[lastIdx] = removed;
    }
    this.activeSkyArrowCount--;
  }

  acquireParticle(): Particle | null {
    if (this.activeParticleCount >= this.particles.length) {
      return this.particles[0]!;
    }
    const slot = this.particles[this.activeParticleCount]!;
    this.activeParticleCount++;
    slot.active = true;
    slot.tx = undefined;
    slot.ty = undefined;
    slot.tz = undefined;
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

  spawnLightningBolt(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    color = 0x7dd3fc,
    life = 0.16,
  ): void {
    const p = this.acquireParticle();
    if (!p) return;
    p.x = x1;
    p.y = y1;
    p.z = z1;
    p.tx = x2 - x1;
    p.ty = y2 - y1;
    p.tz = z2 - z1;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.gravity = 0;
    p.life = life;
    p.maxLife = life;
    p.size = 2.6;
    p.endSize = 0.8;
    p.color = color;
    p.alpha = 1;
    p.drag = 1;
    p.kind = 'lightning';
    p.angle = 0;
    p.spin = 0;
    p.additive = true;
  }
}
