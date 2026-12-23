import { OrdnanceItems } from '../../data/ordnanceItems';
import { RelicItems } from '../../data/relicItems';
import { TravelItems } from '../../data/travelItems';
import { WeaponArts } from '../../data/weaponArts';
import { getCharacterConfig } from '../../data/characters';
import {
  getDefaultLoadout,
  normalizeLoadoutSelection,
  resolveCharacterConfig,
} from '../../data/loadouts';
import { DOJO_MAP } from '../../data/maps';
import { getSkillNode, canUnlockSkillNode } from '../../data/skillTrees';
import { createWeaponBehavior } from '../../data/weaponBehaviors';
import type { WeaponBehavior } from '../../data/weaponBehavior';
import { getWeaponConfig } from '../../data/weapons';
import type {
  ActiveUpgrade,
  BloodOrb,
  BrazierState,
  CharacterConfig,
  CharacterLoadoutSelection,
  Chest,
  ChestRevealStage,
  ChestSource,
  DamageNumber,
  DelayedSlash,
  Enemy,
  EnemyProjectile,
  GroundDecal,
  HudChoice,
  ItemRarity,
  MapConfig,
  MicroEcho,
  MirrorSilhouette,
  Particle,
  PassiveParams,
  PillarState,
  PlayerState,
  Projectile,
  RunPhase,
  ShrineState,
  SkyArrow,
  StormCoil,
  Telegraph,
  TimeGhost,
  WeaponConfig,
  WeaponStats,
  WindstreamState,
  XpGem,
} from '../../data/types';
import { EventQueue } from '../Events';
import { SpatialHash } from '../SpatialHash';
import { EffectSpawner } from './EffectSpawner';
import {
  MAX_PROJ_HIT_IDS,
  POOL_BLOOD_ORBS,
  POOL_CHESTS,
  POOL_DAMAGE_NUMBERS,
  POOL_DECALS,
  POOL_DELAYED_SLASHES,
  POOL_ENEMIES,
  POOL_ENEMY_PROJECTILES,
  POOL_MICRO_ECHOES,
  POOL_MIRROR_SILHOUETTES,
  POOL_PARTICLES,
  POOL_PROJECTILES,
  POOL_SKY_ARROWS,
  POOL_STORM_COILS,
  POOL_TELEGRAPHS,
  POOL_TIME_GHOSTS,
  POOL_XP_GEMS,
  PROJ_TRAIL_LENGTH,
  SKILL_POINT_LEVEL_INTERVAL,
  grantsMutation,
  grantsSkillPoint,
  xpToNextLevel,
} from './EntityFactories';
import { EntityPools, type ParticlePriority } from './EntityPools';
import { createInitialPlayerState } from './PlayerState';
import { ProgressionState } from './ProgressionState';
import { RunState } from './RunState';
import { StatResolver } from './StatResolver';

export {
  MAX_PROJ_HIT_IDS,
  POOL_BLOOD_ORBS,
  POOL_CHESTS,
  POOL_DAMAGE_NUMBERS,
  POOL_DECALS,
  POOL_DELAYED_SLASHES,
  POOL_ENEMIES,
  POOL_ENEMY_PROJECTILES,
  POOL_MICRO_ECHOES,
  POOL_MIRROR_SILHOUETTES,
  POOL_PARTICLES,
  POOL_PROJECTILES,
  POOL_SKY_ARROWS,
  POOL_STORM_COILS,
  POOL_TELEGRAPHS,
  POOL_TIME_GHOSTS,
  POOL_XP_GEMS,
  PROJ_TRAIL_LENGTH,
  SKILL_POINT_LEVEL_INTERVAL,
  grantsMutation,
  grantsSkillPoint,
  xpToNextLevel,
};

export class World {
  ordnance = new OrdnanceItems();
  relics = new RelicItems();
  travel = new TravelItems();
  arts = new WeaponArts();
  readonly artsScratch: Enemy[] = new Array<Enemy>(128);
  readonly map: MapConfig = DOJO_MAP;
  readonly spatialHash = new SpatialHash();
  readonly events = new EventQueue();

  readonly pools = new EntityPools();
  readonly run = new RunState();
  readonly progression = new ProgressionState();
  readonly effects: EffectSpawner;
  readonly statResolver: StatResolver;

  readonly pillars: PillarState[];
  readonly shrines: ShrineState[];
  readonly windstreams: WindstreamState[];
  readonly braziers: BrazierState[];

  character: CharacterConfig = getCharacterConfig('kensei');
  loadout: CharacterLoadoutSelection = getDefaultLoadout('kensei');
  weaponBehavior: WeaponBehavior;
  weapon: WeaponConfig = getWeaponConfig('kinetic_slash');
  player: PlayerState;

  // Zero-allocation pools for alternate loadout mechanics
  readonly shadowEchoes: {
    active: boolean;
    x: number;
    y: number;
    angle: number;
    timer: number;
    maxTimer: number;
    actionKind: 'weapon' | 'ability0' | 'ability1';
    powerMult: number;
    areaMult: number;
    absorbedShots: number;
    isRelayBonus: boolean;
  }[] = Array.from({ length: 12 }, () => ({
    active: false,
    x: 0,
    y: 0,
    angle: 0,
    timer: 0,
    maxTimer: 0.5,
    actionKind: 'weapon' as const,
    powerMult: 0.65,
    areaMult: 1,
    absorbedShots: 0,
    isRelayBonus: false,
  }));

  readonly prismConduits: {
    active: boolean;
    x: number;
    y: number;
    radius: number;
    life: number;
    maxLife: number;
    facet: 0 | 1 | 2;
    spin: number;
    flashTimer: number;
    relayFlashTimer: number;
    relayTargetIdx: number;
    procCount: number;
    procCooldown: number;
    plantedAt: number;
    storedCharges: number;
    leashTargetIdx: number;
  }[] = Array.from({ length: 4 }, () => ({
    active: false,
    x: 0,
    y: 0,
    radius: 250,
    life: 0,
    maxLife: 10,
    facet: 0 as 0 | 1 | 2,
    spin: 0,
    flashTimer: 0,
    relayFlashTimer: 0,
    relayTargetIdx: -1,
    procCount: 0,
    procCooldown: 0,
    plantedAt: 0,
    storedCharges: 0,
    leashTargetIdx: -1,
  }));

  /** Zero-alloc cutting/thorn/tether wires (Slipknot Saw, Tripwire Briar, Rocket Drift, Echo Snap). */
  readonly altWires: {
    active: boolean;
    kind: 'saw' | 'briar' | 'scorch' | 'snap';
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    life: number;
    maxLife: number;
    damage: number;
    color: number;
    tickTimer: number;
    tickInterval: number;
    width: number;
  }[] = Array.from({ length: 24 }, () => ({
    active: false,
    kind: 'saw' as const,
    x1: 0, y1: 0, x2: 0, y2: 0,
    life: 0, maxLife: 0.65,
    damage: 10,
    color: 0x38bdf8,
    tickTimer: 0,
    tickInterval: 0.14,
    width: 18,
  }));

  /** Zero-alloc shoot-through Frost Panes (Shatter Vault). */
  readonly frostPanes: {
    active: boolean;
    x: number;
    y: number;
    angle: number;
    halfWidth: number;
    life: number;
    maxLife: number;
    shattered: boolean;
    damage: number;
    id: number;
  }[] = Array.from({ length: 4 }, (_, i) => ({
    active: false,
    x: 0, y: 0,
    angle: 0,
    halfWidth: 72,
    life: 0, maxLife: 2.5,
    shattered: false,
    damage: 12,
    id: i,
  }));

  /** Zero-alloc ticking Airburst Bomblets (Afterburner Vault). */
  readonly airburstBombs: {
    active: boolean;
    x: number;
    y: number;
    z: number;
    vz: number;
    timer: number;
    maxTimer: number;
    bounced: boolean;
    radius: number;
    damage: number;
  }[] = Array.from({ length: 16 }, () => ({
    active: false,
    x: 0, y: 0, z: 0, vz: 0,
    timer: 0, maxTimer: 0.9,
    bounced: false,
    radius: 86,
    damage: 18,
  }));

  /** Zero-alloc molten crystal puddles (Melting Barrel). */
  readonly moltenPuddles: {
    active: boolean;
    x: number;
    y: number;
    radius: number;
    life: number;
    maxLife: number;
    tickTimer: number;
    damage: number;
  }[] = Array.from({ length: 16 }, () => ({
    active: false,
    x: 0, y: 0,
    radius: 62,
    life: 0, maxLife: 6,
    tickTimer: 0,
    damage: 10,
  }));

  /** Zero-alloc temporary slag posts / rim walls (Slag Rampart). */
  readonly slagPosts: {
    active: boolean;
    x: number;
    y: number;
    radius: number;
    life: number;
    maxLife: number;
    hp: number;
  }[] = Array.from({ length: 16 }, () => ({
    active: false,
    x: 0, y: 0,
    radius: 22,
    life: 0, maxLife: 6,
    hp: 4,
  }));

  private nextConduitOrder = 1;

  constructor() {
    this.effects = new EffectSpawner(this.pools);
    this.statResolver = new StatResolver(this.weapon.stats, this.character);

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

    this.player = createInitialPlayerState(this.character, this.map);
    this.weaponBehavior = createWeaponBehavior(this.character.weaponId);
    this.recomputeStats(true);
  }

  // ---- Pool facade properties ----
  get enemies(): Enemy[] { return this.pools.enemies; }
  get activeEnemyCount(): number { return this.pools.activeEnemyCount; }
  set activeEnemyCount(v: number) { this.pools.activeEnemyCount = v; }
  get enemyProjectiles(): EnemyProjectile[] { return this.pools.enemyProjectiles; }
  get activeEnemyProjectileCount(): number { return this.pools.activeEnemyProjectileCount; }
  get projectiles(): Projectile[] { return this.pools.projectiles; }
  get activeProjectileCount(): number { return this.pools.activeProjectileCount; }
  get xpGems(): XpGem[] { return this.pools.xpGems; }
  get activeGemCount(): number { return this.pools.activeGemCount; }
  get chests(): Chest[] { return this.pools.chests; }
  get activeChestCount(): number { return this.pools.activeChestCount; }
  get skyArrows(): SkyArrow[] { return this.pools.skyArrows; }
  get activeSkyArrowCount(): number { return this.pools.activeSkyArrowCount; }
  get particles(): Particle[] { return this.pools.particles; }
  get activeParticleCount(): number { return this.pools.activeParticleCount; }
  get gpuParticles(): boolean { return this.pools.gpuParticles; }
  set gpuParticles(v: boolean) { this.pools.gpuParticles = v; }
  get damageNumbers(): DamageNumber[] { return this.pools.damageNumbers; }
  get activeDamageNumberCount(): number { return this.pools.activeDamageNumberCount; }
  get decals(): GroundDecal[] { return this.pools.decals; }
  get activeDecalCount(): number { return this.pools.activeDecalCount; }
  get telegraphs(): Telegraph[] { return this.pools.telegraphs; }
  get activeTelegraphCount(): number { return this.pools.activeTelegraphCount; }
  get delayedSlashes(): DelayedSlash[] { return this.pools.delayedSlashes; }
  get activeDelayedSlashCount(): number { return this.pools.activeDelayedSlashCount; }
  get stormCoils(): StormCoil[] { return this.pools.stormCoils; }
  get activeStormCoilCount(): number { return this.pools.activeStormCoilCount; }
  get bloodOrbs(): BloodOrb[] { return this.pools.bloodOrbs; }
  get activeBloodOrbCount(): number { return this.pools.activeBloodOrbCount; }
  get timeGhosts(): TimeGhost[] { return this.pools.timeGhosts; }
  get activeTimeGhostCount(): number { return this.pools.activeTimeGhostCount; }
  get mirrorSilhouettes(): MirrorSilhouette[] { return this.pools.mirrorSilhouettes; }
  get activeMirrorSilhouetteCount(): number { return this.pools.activeMirrorSilhouetteCount; }
  get microEchoes(): MicroEcho[] { return this.pools.microEchoes; }
  get activeMicroEchoCount(): number { return this.pools.activeMicroEchoCount; }
  get queryScratch(): Enemy[] { return this.pools.queryScratch; }
  get nextGemOrder(): number { return this.pools.nextGemOrder; }
  set nextGemOrder(v: number) { this.pools.nextGemOrder = v; }

  // ---- Run state facade properties ----
  get phase(): RunPhase { return this.run.phase; }
  set phase(v: RunPhase) { this.run.phase = v; }
  get returnPhase(): RunPhase | null { return this.run.returnPhase; }
  set returnPhase(v: RunPhase | null) { this.run.returnPhase = v; }
  get elapsedSeconds(): number { return this.run.elapsedSeconds; }
  set elapsedSeconds(v: number) { this.run.elapsedSeconds = v; }
  get hitStopTimer(): number { return this.run.hitStopTimer; }
  set hitStopTimer(v: number) { this.run.hitStopTimer = v; }
  get kills(): number { return this.run.kills; }
  set kills(v: number) { this.run.kills = v; }
  get eliteKills(): number { return this.run.eliteKills; }
  set eliteKills(v: number) { this.run.eliteKills = v; }
  get bossKills(): number { return this.run.bossKills; }
  set bossKills(v: number) { this.run.bossKills = v; }
  get damageDealt(): number { return this.run.damageDealt; }
  set damageDealt(v: number) { this.run.damageDealt = v; }
  get highestHitDealt(): number { return this.run.highestHitDealt; }
  set highestHitDealt(v: number) { this.run.highestHitDealt = v; }
  get damageTaken(): number { return this.run.damageTaken; }
  set damageTaken(v: number) { this.run.damageTaken = v; }
  get highestHitTaken(): number { return this.run.highestHitTaken; }
  set highestHitTaken(v: number) { this.run.highestHitTaken = v; }
  get healingDone(): number { return this.run.healingDone; }
  set healingDone(v: number) { this.run.healingDone = v; }
  get hitsLanded(): number { return this.run.hitsLanded; }
  set hitsLanded(v: number) { this.run.hitsLanded = v; }
  get critHits(): number { return this.run.critHits; }
  set critHits(v: number) { this.run.critHits = v; }
  get hitsTaken(): number { return this.run.hitsTaken; }
  set hitsTaken(v: number) { this.run.hitsTaken = v; }
  get revivesUsed(): number { return this.run.revivesUsed; }
  set revivesUsed(v: number) { this.run.revivesUsed = v; }
  get pillarsBroken(): number { return this.run.pillarsBroken; }
  set pillarsBroken(v: number) { this.run.pillarsBroken = v; }
  get shrinesActivated(): number { return this.run.shrinesActivated; }
  set shrinesActivated(v: number) { this.run.shrinesActivated = v; }
  get bestTimeSeconds(): number { return this.run.bestTimeSeconds; }
  set bestTimeSeconds(v: number) { this.run.bestTimeSeconds = v; }
  get bestKills(): number { return this.run.bestKills; }
  set bestKills(v: number) { this.run.bestKills = v; }
  get wavePhase(): 'lull' | 'burst' { return this.run.wavePhase; }
  set wavePhase(v: 'lull' | 'burst') { this.run.wavePhase = v; }
  get nextEliteSeconds(): number { return this.run.nextEliteSeconds; }
  set nextEliteSeconds(v: number) { this.run.nextEliteSeconds = v; }
  get shakeMag(): number { return this.run.shakeMag; }
  set shakeMag(v: number) { this.run.shakeMag = v; }
  get shakeDirX(): number { return this.run.shakeDirX; }
  set shakeDirX(v: number) { this.run.shakeDirX = v; }
  get shakeDirY(): number { return this.run.shakeDirY; }
  set shakeDirY(v: number) { this.run.shakeDirY = v; }
  get screenFlashAlpha(): number { return this.run.screenFlashAlpha; }
  set screenFlashAlpha(v: number) { this.run.screenFlashAlpha = v; }
  get screenFlashColor(): number { return this.run.screenFlashColor; }
  set screenFlashColor(v: number) { this.run.screenFlashColor = v; }
  get playerDeathTimer(): number { return this.run.playerDeathTimer; }
  set playerDeathTimer(v: number) { this.run.playerDeathTimer = v; }
  get playerDeathDuration(): number { return this.run.playerDeathDuration; }
  get playerDeathDirX(): number { return this.run.playerDeathDirX; }
  set playerDeathDirX(v: number) { this.run.playerDeathDirX = v; }
  get playerDeathDirY(): number { return this.run.playerDeathDirY; }
  set playerDeathDirY(v: number) { this.run.playerDeathDirY = v; }
  get levelUpInputGuardTimer(): number { return this.run.levelUpInputGuardTimer; }
  set levelUpInputGuardTimer(v: number) { this.run.levelUpInputGuardTimer = v; }

  // ---- Progression facade properties ----
  get activeMutations(): ActiveUpgrade[] { return this.progression.activeMutations; }
  get activeItems(): ActiveUpgrade[] { return this.progression.activeItems; }
  get pendingChoices(): HudChoice[] { return this.progression.pendingChoices; }
  set pendingChoices(v: HudChoice[]) { this.progression.pendingChoices = v; }
  get isItemChestOpen(): boolean { return this.progression.isItemChestOpen; }
  set isItemChestOpen(v: boolean) { this.progression.isItemChestOpen = v; }
  get activeChestRarity(): ItemRarity | null { return this.progression.activeChestRarity; }
  set activeChestRarity(v: ItemRarity | null) { this.progression.activeChestRarity = v; }
  get chestRevealStage(): ChestRevealStage { return this.progression.chestRevealStage; }
  set chestRevealStage(v: ChestRevealStage) { this.progression.chestRevealStage = v; }
  get chestRevealCount(): number { return this.progression.chestRevealCount; }
  set chestRevealCount(v: number) { this.progression.chestRevealCount = v; }
  get chestRevealTimer(): number { return this.progression.chestRevealTimer; }
  set chestRevealTimer(v: number) { this.progression.chestRevealTimer = v; }
  get chestThresholdIndex(): number { return this.progression.chestThresholdIndex; }
  set chestThresholdIndex(v: number) { this.progression.chestThresholdIndex = v; }
  get prevChestKills(): number { return this.progression.prevChestKills; }
  set prevChestKills(v: number) { this.progression.prevChestKills = v; }
  get nextChestKills(): number { return this.progression.nextChestKills; }
  set nextChestKills(v: number) { this.progression.nextChestKills = v; }

  // ---- Stats facade ----
  get computedWeaponStats(): WeaponStats { return this.statResolver.finalStats; }
  get passiveParams(): PassiveParams { return this.statResolver.passiveParams; }
  get skillMechanics() { return this.statResolver.skillMechanics; }
  get synergyMask(): number { return this.statResolver.synergyMask; }

  reset(characterId = 'kensei', loadout?: Partial<CharacterLoadoutSelection>): void {
    this.loadout = normalizeLoadoutSelection(characterId, loadout);
    this.character = resolveCharacterConfig(characterId, this.loadout);
    this.weapon = getWeaponConfig(this.character.weaponId);
    this.weaponBehavior = createWeaponBehavior(this.character.weaponId);
    for (let i = 0; i < this.shadowEchoes.length; i++) this.shadowEchoes[i]!.active = false;
    for (let i = 0; i < this.prismConduits.length; i++) this.prismConduits[i]!.active = false;
    for (let i = 0; i < this.altWires.length; i++) this.altWires[i]!.active = false;
    for (let i = 0; i < this.frostPanes.length; i++) this.frostPanes[i]!.active = false;
    for (let i = 0; i < this.airburstBombs.length; i++) this.airburstBombs[i]!.active = false;
    for (let i = 0; i < this.moltenPuddles.length; i++) this.moltenPuddles[i]!.active = false;
    for (let i = 0; i < this.slagPosts.length; i++) this.slagPosts[i]!.active = false;
    this.nextConduitOrder = 1;
    this.arts = new WeaponArts();
    this.ordnance = new OrdnanceItems();
    this.relics = new RelicItems();
    this.travel = new TravelItems();
    this.pools.reset();
    this.run.reset();
    this.progression.reset();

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
      s.pulseTimer = Math.random() * Math.PI * 2;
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
    this.effects.reset();

    this.player = createInitialPlayerState(this.character, this.map);
    this.statResolver.reset(this.weapon.stats, this.character);
    this.recomputeStats(true);
  }

  /** Spawns a Shadow Echo wind-ghost at (x, y) that replays `actionKind` after `delay` seconds. */
  spawnShadowEcho(
    x: number,
    y: number,
    angle: number,
    actionKind: 'weapon' | 'ability0' | 'ability1',
    delay = 0.5,
    isRelayBonus = false,
  ): typeof this.shadowEchoes[number] {
    let slot = this.shadowEchoes[0]!;
    for (let i = 0; i < this.shadowEchoes.length; i++) {
      if (!this.shadowEchoes[i]!.active) {
        slot = this.shadowEchoes[i]!;
        break;
      }
      if (this.shadowEchoes[i]!.timer < slot.timer) {
        slot = this.shadowEchoes[i]!;
      }
    }
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.angle = angle;
    slot.timer = delay;
    slot.maxTimer = delay;
    slot.actionKind = actionKind;
    slot.powerMult = 0.65 + this.getSkillRank('se_pas_1') * 0.12;
    slot.areaMult = 1 + this.getSkillRank('se_pas_2b') * 0.25;
    slot.absorbedShots = 0;
    slot.isRelayBonus = isRelayBonus;
    return slot;
  }

  spawnAltWire(
    kind: 'saw' | 'briar' | 'scorch' | 'snap',
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    life: number,
    damage: number,
    color: number,
    width = 18,
    tickInterval = 0.14,
  ): void {
    let slot = this.altWires[0]!;
    for (let i = 0; i < this.altWires.length; i++) {
      if (!this.altWires[i]!.active) {
        slot = this.altWires[i]!;
        break;
      }
      if (this.altWires[i]!.life < slot.life) slot = this.altWires[i]!;
    }
    slot.active = true;
    slot.kind = kind;
    slot.x1 = x1; slot.y1 = y1;
    slot.x2 = x2; slot.y2 = y2;
    slot.life = life; slot.maxLife = life;
    slot.damage = damage;
    slot.color = color;
    slot.tickTimer = 0;
    slot.tickInterval = tickInterval;
    slot.width = width;
  }

  spawnFrostPane(x: number, y: number, angle: number, halfWidth: number, life: number, damage: number): void {
    let slot = this.frostPanes[0]!;
    for (let i = 0; i < this.frostPanes.length; i++) {
      if (!this.frostPanes[i]!.active) {
        slot = this.frostPanes[i]!;
        break;
      }
      if (this.frostPanes[i]!.life < slot.life) slot = this.frostPanes[i]!;
    }
    slot.active = true;
    slot.x = x; slot.y = y;
    slot.angle = angle;
    slot.halfWidth = halfWidth;
    slot.life = life; slot.maxLife = life;
    slot.shattered = false;
    slot.damage = damage;
  }

  spawnAirburstBomb(x: number, y: number, z: number, radius: number, damage: number, timer = 0.92): void {
    let slot = this.airburstBombs[0]!;
    for (let i = 0; i < this.airburstBombs.length; i++) {
      if (!this.airburstBombs[i]!.active) {
        slot = this.airburstBombs[i]!;
        break;
      }
      if (this.airburstBombs[i]!.timer < slot.timer) slot = this.airburstBombs[i]!;
    }
    slot.active = true;
    slot.x = x; slot.y = y; slot.z = Math.max(12, z);
    slot.vz = -40;
    slot.timer = timer; slot.maxTimer = timer;
    slot.bounced = false;
    slot.radius = radius;
    slot.damage = damage;
  }

  spawnMoltenPuddle(x: number, y: number, radius: number, life: number, damage: number): void {
    let slot = this.moltenPuddles[0]!;
    for (let i = 0; i < this.moltenPuddles.length; i++) {
      if (!this.moltenPuddles[i]!.active) {
        slot = this.moltenPuddles[i]!;
        break;
      }
      if (this.moltenPuddles[i]!.life < slot.life) slot = this.moltenPuddles[i]!;
    }
    slot.active = true;
    slot.x = x; slot.y = y;
    slot.radius = radius;
    slot.life = life; slot.maxLife = life;
    slot.tickTimer = 0;
    slot.damage = damage;
  }

  spawnSlagPost(x: number, y: number, radius: number, life: number): void {
    let slot = this.slagPosts[0]!;
    for (let i = 0; i < this.slagPosts.length; i++) {
      if (!this.slagPosts[i]!.active) {
        slot = this.slagPosts[i]!;
        break;
      }
      if (this.slagPosts[i]!.life < slot.life) slot = this.slagPosts[i]!;
    }
    slot.active = true;
    slot.x = x; slot.y = y;
    slot.radius = radius;
    slot.life = life; slot.maxLife = life;
    slot.hp = 4;
  }

  /** Plants a spinning Prism Conduit tuning-fork relay into the arena (up to `maxActive`). */
  plantPrismConduit(
    x: number,
    y: number,
    radius: number,
    duration: number,
    maxActive: number,
    facet: 0 | 1 | 2,
  ): number {
    let activeCount = 0;
    let freeIdx = -1;
    let oldestIdx = 0;
    let oldestOrder = Number.POSITIVE_INFINITY;
    for (let i = 0; i < this.prismConduits.length; i++) {
      const c = this.prismConduits[i]!;
      if (c.active) {
        activeCount++;
        if (c.plantedAt < oldestOrder) {
          oldestOrder = c.plantedAt;
          oldestIdx = i;
        }
      } else if (freeIdx < 0) {
        freeIdx = i;
      }
    }
    const targetIdx = activeCount >= maxActive ? oldestIdx : (freeIdx >= 0 ? freeIdx : oldestIdx);
    const slot = this.prismConduits[targetIdx]!;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.radius = radius;
    slot.life = duration;
    slot.maxLife = duration;
    slot.facet = facet;
    slot.spin = 0;
    slot.flashTimer = 0.35;
    slot.relayFlashTimer = 0;
    slot.relayTargetIdx = -1;
    slot.procCount = 0;
    slot.procCooldown = 0;
    slot.plantedAt = this.nextConduitOrder++;
    slot.storedCharges = 0;
    slot.leashTargetIdx = -1;
    return targetIdx;
  }

  hasSkill(id: string): boolean {
    return (this.player.skillRanks[id] ?? 0) > 0;
  }

  getSkillRank(id: string): number {
    return this.player.skillRanks[id] ?? 0;
  }

  getMutationStacks(id: string): number {
    return this.progression.getMutationStacks(id);
  }

  getItemStacks(id: string): number {
    return this.progression.getItemStacks(id);
  }

  recomputeStats(forcePermanent = false): void {
    this.statResolver.recompute(
      this.character,
      this.weapon,
      this.player,
      this.progression.activeMutations,
      this.progression.activeItems,
      forcePermanent,
    );
    this.player.moveSpeed *= 1 + (this.travel.chime > 0 ? 0.2 : 0) + (this.travel.sipTime > 0 ? 0.2 : 0);
    this.relics.stats(this);
    this.ordnance.stats(this);
    if (this.travel.chime > 0) this.player.magnetRadius += 60 + 20 * Math.max(0, this.getItemStacks('wind_chime') - 1);
  }

  /** Records one landed damage instance against the player (barrier absorb + HP loss). */
  recordPlayerHit(instanceDamage: number, effectiveDamage: number): void {
    this.run.hitsTaken++;
    if (instanceDamage > this.run.highestHitTaken) this.run.highestHitTaken = instanceDamage;
    if (effectiveDamage > 0) this.run.damageTaken += effectiveDamage;
  }

  /** Records damage taken without a discrete hit (debt drain, self-sacrifice). */
  recordPlayerDamage(amount: number): void {
    if (amount > 0) this.run.damageTaken += amount;
  }

  /** Records one player-sourced damage application and tracks high-water marks. */
  recordPlayerHitDealt(amount: number, isCrit: boolean): void {
    if (amount <= 0) return;
    this.run.damageDealt += amount;
    this.run.hitsLanded++;
    if (isCrit) this.run.critHits++;
    if (amount > this.run.highestHitDealt) this.run.highestHitDealt = amount;
  }

  /**
   * Central heal path: restores HP, and under Storm Aegis any excess healing
   * overflows into the Wind Barrier (capped at 50% Max HP). Returns HP actually restored.
   */
  healPlayer(amount: number): number {
    const p = this.player;
    if (amount <= 0 || p.hp <= 0) return 0;
    const healed = Math.min(amount, p.maxHp - p.hp);
    p.hp += healed;
    this.run.healingDone += healed;
    const overflow = amount - healed;
    if (overflow > 0 && this.skillMechanics.stormAegis) {
      const cap = Math.max(p.shieldMax, Math.round(p.maxHp * 0.5));
      p.shieldMax = cap;
      const added = Math.min(overflow, cap - p.shieldHp);
      if (added > 0) {
        p.shieldHp += added;
        this.events.push('aegis_overflow', p.x, p.y, 30, 0, 0, added, 0x5eead4);
        this.spawnRingParticle(p.x, p.y, 22, 14, 44, 0x5eead4, 0.22, true);
      }
    }
    return healed;
  }

  addMutation(id: string): void {
    this.progression.addMutation(id);
    this.statResolver.markPermanentDirty();
    this.recomputeStats(true);
  }

  addItem(id: string): void {
    this.progression.addItem(id);
    this.relics.pickup(this, id);
    this.nextChestKills = this.travel.chestGoal(this);
    this.statResolver.markPermanentDirty();
    this.recomputeStats(true);
  }

  unlockSkill(nodeId: string): boolean {
    if (!canUnlockSkillNode(this.character.id, nodeId, this.player.skillRanks, this.player.skillPoints)) {
      return false;
    }
    this.progression.revision++;
    this.player.skillPoints--;
    this.player.skillRanks[nodeId] = (this.player.skillRanks[nodeId] ?? 0) + 1;
    this.statResolver.markPermanentDirty();
    this.recomputeStats(true);
    const node = getSkillNode(nodeId)!;
    const rank = this.player.skillRanks[nodeId]!;
    const color = Number.parseInt(node.accentHex.slice(1), 16);
    const { x, y } = this.player;
    this.events.push('skill_unlock', x, y, 28, 0, 0, rank, color);
    this.spawnRingParticle(x, y, 14, 16, 86, color, 0.34, true);
    this.spawnParticleBurst(x, y, 8, rank === node.maxRank ? 14 : 6, color, 26, 87, 2, 4, 0.25, 0.55, -45, 'ember', true);
    return true;
  }

  addHitStop(duration: number): void {
    this.run.addHitStop(duration);
  }

  addShake(magnitude: number, dirX = 0, dirY = 0): void {
    this.run.addShake(magnitude, dirX, dirY);
  }

  addScreenFlash(color: number, alpha: number): void {
    this.run.addScreenFlash(color, alpha);
  }

  // ---- Pool delegates ----
  acquireEnemy(): Enemy | null { return this.pools.acquireEnemy(); }
  releaseEnemy(index: number): void { this.pools.releaseEnemy(index); }
  acquireEnemyProjectile(): EnemyProjectile | null { return this.pools.acquireEnemyProjectile(); }
  releaseEnemyProjectile(index: number): void { this.pools.releaseEnemyProjectile(index); }
  acquireProjectile(): Projectile | null { return this.pools.acquireProjectile(this.weapon.kind); }
  releaseProjectile(index: number): void { this.pools.releaseProjectile(index); }
  acquireGem(): XpGem | null { return this.pools.acquireGem(); }
  releaseGem(index: number): void { this.pools.releaseGem(index); }
  acquireChest(x: number, y: number, rarity: ItemRarity, source: ChestSource): Chest | null {
    return this.pools.acquireChest(x, y, rarity, source, this.run.elapsedSeconds);
  }
  releaseChest(index: number): void { this.pools.releaseChest(index); }
  getOpeningChest(): Chest | null { return this.pools.getOpeningChest(); }
  acquireSkyArrow(): SkyArrow | null { return this.pools.acquireSkyArrow(); }
  releaseSkyArrow(index: number): void { this.pools.releaseSkyArrow(index); }
  /**
   * Quality contract: the renderer calls this at startup and on every quality
   * change. Decorative bursts are rejected at the budget minus the important
   * reserve; rings/lightning/slash lines keep their reserved slots. Defaults
   * to the full pool and survives reset().
   */
  setParticleBudget(limit: number): void { this.pools.setParticleBudget(limit); }
  getParticleBudget(): number { return this.pools.getParticleBudget(); }
  acquireParticle(priority: ParticlePriority = 'decorative'): Particle | null { return this.pools.acquireParticle(priority); }
  releaseParticle(index: number): void { this.pools.releaseParticle(index); }
  acquireDelayedSlash(): DelayedSlash | null { return this.pools.acquireDelayedSlash(); }
  releaseDelayedSlash(index: number): void { this.pools.releaseDelayedSlash(index); }
  acquireStormCoil(maxActive = 2): StormCoil { return this.pools.acquireStormCoil(maxActive); }
  releaseStormCoil(index: number): void { this.pools.releaseStormCoil(index); }
  acquireBloodOrb(): BloodOrb { return this.pools.acquireBloodOrb(); }
  releaseBloodOrb(index: number): void { this.pools.releaseBloodOrb(index); }
  acquireTimeGhost(): TimeGhost { return this.pools.acquireTimeGhost(); }
  releaseTimeGhost(index: number): void { this.pools.releaseTimeGhost(index); }
  acquireMirrorSilhouette(maxActive = 1): MirrorSilhouette { return this.pools.acquireMirrorSilhouette(maxActive); }
  releaseMirrorSilhouette(index: number): void { this.pools.releaseMirrorSilhouette(index); }
  acquireMicroEcho(): MicroEcho | null { return this.pools.acquireMicroEcho(); }
  releaseMicroEcho(index: number): void { this.pools.releaseMicroEcho(index); }
  releaseDamageNumber(index: number): void { this.pools.releaseDamageNumber(index); }
  releaseDecal(index: number): void { this.pools.releaseDecal(index); }
  releaseTelegraph(index: number): void { this.pools.releaseTelegraph(index); }

  // ---- Effect spawner delegates ----
  acquireDamageNumber(
    x: number,
    y: number,
    z: number,
    value: number,
    isCrit = false,
    isWallSlam = false,
    isHeal = false,
    critTier = 0,
    enemyId = 0,
  ): DamageNumber {
    return this.effects.acquireDamageNumber(x, y, z, value, isCrit, isWallSlam, isHeal, critTier, enemyId);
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
    this.effects.spawnDecal(x, y, radius, color, kind, maxLife, alpha);
  }
  spawnTelegraph(
    x: number,
    y: number,
    radius: number,
    duration: number,
    color: number,
    kind: Telegraph['kind'],
    damage = 0,
    casterId = -1,
  ): void {
    this.effects.spawnTelegraph(x, y, radius, duration, color, kind, damage, casterId);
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
    this.effects.spawnParticleBurst(x, y, z, count, color, speedMin, speedMax, sizeMin, sizeMax, lifeMin, lifeMax, gravity, kind, additive);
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
    this.effects.spawnRingParticle(x, y, z, startRadius, endRadius, color, life, additive);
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
    this.effects.spawnSlashLine(x, y, z, angle, length, color, life);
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
    this.effects.spawnLightningBolt(x1, y1, z1, x2, y2, z2, color, life);
  }
}
