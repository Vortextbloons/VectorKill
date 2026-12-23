import type {
  BloodOrb,
  Chest,
  ChestSource,
  DamageNumber,
  DelayedSlash,
  Enemy,
  EnemyProjectile,
  GroundDecal,
  ItemRarity,
  MicroEcho,
  MirrorSilhouette,
  Particle,
  Projectile,
  SkyArrow,
  StormCoil,
  Telegraph,
  TimeGhost,
  WeaponKind,
  XpGem,
} from '../../data/types';
import {
  POOL_BLOOD_ORBS,
  POOL_CHESTS,
  POOL_DAMAGE_NUMBERS,
  POOL_DELAYED_SLASHES,
  POOL_DECALS,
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
  createBloodOrbSlot,
  createChestSlot,
  createDamageNumberSlot,
  createDecalSlot,
  createDelayedSlashSlot,
  createEnemyProjectileSlot,
  createEnemySlot,
  createMicroEchoSlot,
  createMirrorSilhouetteSlot,
  createParticleSlot,
  createProjectileSlot,
  createSkyArrowSlot,
  createStormCoilSlot,
  createTelegraphSlot,
  createTimeGhostSlot,
  createXpGemSlot,
} from './EntityFactories';

/**
 * Admission priority for particles. Decorative bursts (spark/dust/shard/ember)
 * are stopped at the budget minus the important reserve; important cues
 * (ring/lightning/slashLine) may use the reserve up to the full budget.
 */
export type ParticlePriority = 'decorative' | 'important';

/** Maximum slots above the decorative ceiling held back for important cues. */
export const PARTICLE_IMPORTANT_RESERVE_MAX = 96;

/**
 * Slots decorative particles may not use: 25% of the budget, clamped to
 * [1, PARTICLE_IMPORTANT_RESERVE_MAX] (900 -> 96, 450 -> 96, 200 -> 50).
 */
export function particleReserveForBudget(budget: number): number {
  if (!(budget > 0)) return 0;
  return Math.min(PARTICLE_IMPORTANT_RESERVE_MAX, budget, Math.max(1, Math.floor(budget * 0.25)));
}

function swapRelease<T extends { active: boolean }>(pool: T[], count: number, index: number): number {
  const lastIdx = count - 1;
  if (index < 0 || index > lastIdx) return count;
  const removed = pool[index]!;
  removed.active = false;
  if (index !== lastIdx) {
    const last = pool[lastIdx]!;
    pool[index] = last;
    pool[lastIdx] = removed;
  }
  return count - 1;
}

export class EntityPools {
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
  // Renderer-owned soft cap (quality tiers); defaults to the full pool and
  // intentionally survives reset() so a new run keeps the current quality.
  private particleBudget = POOL_PARTICLES;
  // Engine-owned GPU-particle switch: false (headless/tests/default) keeps the
  // legacy CPU integrator for decorative kinds; the renderer enables it when
  // its instanced GPU meshes are live. Survives reset() like particleBudget.
  gpuParticles = false;

  readonly damageNumbers: DamageNumber[];
  activeDamageNumberCount = 0;

  readonly decals: GroundDecal[];
  activeDecalCount = 0;

  readonly telegraphs: Telegraph[];
  activeTelegraphCount = 0;

  readonly delayedSlashes: DelayedSlash[];
  activeDelayedSlashCount = 0;

  readonly stormCoils: StormCoil[];
  activeStormCoilCount = 0;

  readonly bloodOrbs: BloodOrb[];
  activeBloodOrbCount = 0;

  readonly timeGhosts: TimeGhost[];
  activeTimeGhostCount = 0;

  readonly mirrorSilhouettes: MirrorSilhouette[];
  activeMirrorSilhouetteCount = 0;

  readonly microEchoes: MicroEcho[];
  activeMicroEchoCount = 0;

  readonly queryScratch: Enemy[] = new Array<Enemy>(128);

  nextEntityId = 1;
  nextGemOrder = 1;
  nextCoilOrder = 1;
  nextOrbOrder = 1;
  nextGhostOrder = 1;
  nextMirrorOrder = 1;
  private cosmeticState = 0x6a09e667;
  private cosmeticRng: (() => number) | null = null;

  /** Binds cosmetic-only RNG (bob phases/chest jitter) to the world's seeded stream. */
  bindCosmeticRng(rng: (() => number) | null): void {
    this.cosmeticRng = rng;
  }

  private nextCosmetic(): number {
    if (this.cosmeticRng) return this.cosmeticRng();
    let t = (this.cosmeticState = (this.cosmeticState + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  constructor() {
    this.enemies = Array.from({ length: POOL_ENEMIES }, (_, i) => createEnemySlot(i));
    this.enemyProjectiles = Array.from({ length: POOL_ENEMY_PROJECTILES }, createEnemyProjectileSlot);
    this.projectiles = Array.from({ length: POOL_PROJECTILES }, (_, i) => createProjectileSlot(i));
    this.xpGems = Array.from({ length: POOL_XP_GEMS }, createXpGemSlot);
    this.chests = Array.from({ length: POOL_CHESTS }, createChestSlot);
    this.skyArrows = Array.from({ length: POOL_SKY_ARROWS }, createSkyArrowSlot);
    this.particles = Array.from({ length: POOL_PARTICLES }, createParticleSlot);
    this.damageNumbers = Array.from({ length: POOL_DAMAGE_NUMBERS }, createDamageNumberSlot);
    this.decals = Array.from({ length: POOL_DECALS }, createDecalSlot);
    this.telegraphs = Array.from({ length: POOL_TELEGRAPHS }, createTelegraphSlot);
    this.delayedSlashes = Array.from({ length: POOL_DELAYED_SLASHES }, createDelayedSlashSlot);
    this.stormCoils = Array.from({ length: POOL_STORM_COILS }, createStormCoilSlot);
    this.bloodOrbs = Array.from({ length: POOL_BLOOD_ORBS }, createBloodOrbSlot);
    this.timeGhosts = Array.from({ length: POOL_TIME_GHOSTS }, createTimeGhostSlot);
    this.mirrorSilhouettes = Array.from({ length: POOL_MIRROR_SILHOUETTES }, createMirrorSilhouetteSlot);
    this.microEchoes = Array.from({ length: POOL_MICRO_ECHOES }, createMicroEchoSlot);
  }

  reset(): void {
    for (let i = 0; i < this.activeEnemyCount; i++) this.enemies[i]!.active = false;
    this.activeEnemyCount = 0;
    for (let i = 0; i < this.activeEnemyProjectileCount; i++) this.enemyProjectiles[i]!.active = false;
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
    for (let i = 0; i < this.activeStormCoilCount; i++) this.stormCoils[i]!.active = false;
    this.activeStormCoilCount = 0;
    for (let i = 0; i < this.activeBloodOrbCount; i++) this.bloodOrbs[i]!.active = false;
    this.activeBloodOrbCount = 0;
    for (let i = 0; i < this.activeTimeGhostCount; i++) this.timeGhosts[i]!.active = false;
    this.activeTimeGhostCount = 0;
    for (let i = 0; i < this.activeMirrorSilhouetteCount; i++) this.mirrorSilhouettes[i]!.active = false;
    this.activeMirrorSilhouetteCount = 0;
    for (let i = 0; i < this.activeMicroEchoCount; i++) this.microEchoes[i]!.active = false;
    this.activeMicroEchoCount = 0;
    this.nextEntityId = 1;
    this.nextGemOrder = 1;
    this.nextCoilOrder = 1;
    this.nextOrbOrder = 1;
    this.nextGhostOrder = 1;
    this.nextMirrorOrder = 1;
  }

  acquireEnemy(): Enemy | null {
    if (this.activeEnemyCount >= this.enemies.length) return null;
    const slot = this.enemies[this.activeEnemyCount++]!;
    slot.active = true;
    slot.id = this.nextEntityId++;
    slot.bleedTimer = 0;
    slot.bleedTickTimer = 0;
    slot.bleedBaseDps = 0;
    slot.bleedStackBonus = 0;
    slot.bleedStacks = 0;
    slot.launchAoeDamage = 0;
    slot.maulFlight = slot.maulChain = slot.maulCooldown = slot.maulHang = 0;
    slot.maulPierceLeft = slot.maulSpiked = slot.maulSlagCd = 0;
    slot.maulHomeRun = false;
    slot.maulLastTarget = slot.ramId = slot.ramSlot = -1;
    slot.bastionInside = false;
    slot.launchAoeRadius = 0;
    slot.lastLaunchVz = 0;
    slot.lastProcCoeff = 1;
    slot.lastCritTier = 0;
    slot.seismicChainDepth = 0;
    slot.catalystCooldown = 0;
    slot.chimeraProcCooldown = 0;
    slot.burnTimer = 0;
    slot.burnTickTimer = 0;
    slot.burnDps = 0;
    slot.burnStacks = 0;
    slot.burnSpreadCooldown = 0;
    slot.burnRefreshCooldown = 0;
    slot.markedTimer = 0;
    slot.markedJumps = 0;
    slot.hangTimeTimer = 0;
    slot.hangTimeDuration = 0;
    slot.hangTimeArmed = false;
    slot.hangTimeSlamming = false;
    slot.ink = slot.airHits = slot.webCd = slot.wireCd = 0;
    slot.launched = false;
    slot.slowTimer = 0;
    slot.slowStrength = 0;
    slot.weakenStacks = 0;
    slot.weakenTimer = 0;
    slot.weakenPower = 0;
    slot.vitalityTimer = 0;
    slot.floatTime = slot.impulseTime = 0;
    slot.stunTimer = 0;
    slot.bountyTimer = 0;
    slot.pinStacks = 0;
    slot.pinTimer = 0;
    slot.fractureMarks = 0;
    slot.fractureTimer = 0;
    slot.refractTimer = 0;
    slot.refractLensCd = 0;
    slot.pinDamage = 0;
    slot.aimX = 1;
    slot.aimY = 0;
    slot.eliteModifier = 'none';
    slot.eliteModifier2 = 'none';
    slot.modifierTimer = 0;
    slot.modifierTimer2 = 0;
    slot.affixCounter = 0;
    slot.enraged = false;
    slot.summonedBy = 0;
    slot.rallyTimer = 0;
    return slot;
  }

  releaseEnemy(index: number): void {
    this.activeEnemyCount = swapRelease(this.enemies, this.activeEnemyCount, index);
  }

  acquireEnemyProjectile(): EnemyProjectile | null {
    if (this.activeEnemyProjectileCount >= this.enemyProjectiles.length) return null;
    const slot = this.enemyProjectiles[this.activeEnemyProjectileCount++]!;
    slot.active = true;
    slot.stallTimer = 0;
    slot.atBorder = slot.grazed = false;
    slot.frozenByShutter = false;
    slot.slowTimer = 0;
    slot.slowMult = 1;
    return slot;
  }

  releaseEnemyProjectile(index: number): void {
    this.activeEnemyProjectileCount = swapRelease(this.enemyProjectiles, this.activeEnemyProjectileCount, index);
  }

  acquireProjectile(defaultKind: WeaponKind): Projectile | null {
    if (this.activeProjectileCount >= this.projectiles.length) return null;
    const slot = this.projectiles[this.activeProjectileCount++]!;
    slot.active = true;
    slot.id = this.nextEntityId++;
    slot.kind = defaultKind;
    slot.hitCount = 0;
    slot.trailStart = 0;
    slot.trailCount = 0;
    slot.trailTimer = 0;
    slot.tags.length = 0;
    slot.ricochetLeft = 0;
    slot.verdant = false;
    slot.isEcho = false;
    slot.isSplitChild = false;
    slot.isAbility = false;
    slot.body = null;
    slot.uppercut = slot.refreshed = false;
    slot.bounces = -1;
    slot.hasSplit = false;
    slot.orbitActive = false;
    slot.attackId = 0;
    slot.vacuumMode = false;
    slot.impactPopMode = false;
    slot.emberMode = false;
    slot.isChargedShot = false;
    slot.homing = false;
    slot.boomerangMode = false;
    slot.boomerangState = 0;
    slot.boomerangPauseTimer = 0;
    slot.boomerangReturnCritBonus = 0;
    slot.isOverkillBolt = false;
    slot.procCoeff = 1;
    slot.pinballDamageMult = 1;
    slot.pinballScaleMult = 1;
    slot.isDawnLance = false;
    slot.isSquall = false;
    slot.prismFacet = -1;
    slot.lensMask = 0;
    slot.prismBoosted = false;
    slot.prismPierceHits = 0;
    slot.prismCorridorChild = false;
    slot.squallTickTimer = 0;
    slot.squallKills = 0;
    slot.bindingMode = false;
    slot.chargeBlastRadius = 0;
    slot.orbitAngle = 0;
    slot.orbitRadius = 64;
    slot.orbitSpeed = 7;
    slot.orbitRadialSpeed = 160;
    slot.swingIndex = 0;
    return slot;
  }

  releaseProjectile(index: number): void {
    this.activeProjectileCount = swapRelease(this.projectiles, this.activeProjectileCount, index);
  }

  acquireGem(): XpGem | null {
    if (this.activeGemCount >= this.xpGems.length) return null;
    const slot = this.xpGems[this.activeGemCount++]!;
    slot.active = true;
    slot.spawnOrder = this.nextGemOrder++;
    slot.merged = false;
    slot.magnetized = false;
    return slot;
  }

  releaseGem(index: number): void {
    this.activeGemCount = swapRelease(this.xpGems, this.activeGemCount, index);
  }

  acquireChest(x: number, y: number, rarity: ItemRarity, source: ChestSource, elapsedSeconds: number): Chest | null {
    if (this.activeChestCount >= this.chests.length) return null;
    const slot = this.chests[this.activeChestCount++]!;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = source === 'kill_threshold' ? 180 : 28;
    slot.vx = (this.nextCosmetic() - 0.5) * 40;
    slot.vy = (this.nextCosmetic() - 0.5) * 40;
    slot.vz = source === 'kill_threshold' ? -120 : 220;
    slot.rarity = rarity;
    slot.source = source;
    slot.bobPhase = this.nextCosmetic() * Math.PI * 2;
    slot.spawnTime = elapsedSeconds;
    slot.state = 'idle';
    slot.openingTimer = 0;
    slot.openingDuration = 1;
    slot.openStage = 0;
    slot.fxTimer = 0;
    return slot;
  }

  releaseChest(index: number): void {
    this.activeChestCount = swapRelease(this.chests, this.activeChestCount, index);
  }

  /** The single chest currently playing its opening cinematic (scanned live, survives pool swaps). */
  getOpeningChest(): Chest | null {
    for (let i = 0; i < this.activeChestCount; i++) {
      const c = this.chests[i]!;
      if (c.active && c.state === 'opening') return c;
    }
    return null;
  }

  acquireSkyArrow(): SkyArrow | null {
    if (this.activeSkyArrowCount >= this.skyArrows.length) return null;
    const slot = this.skyArrows[this.activeSkyArrowCount++]!;
    slot.active = true;
    return slot;
  }

  releaseSkyArrow(index: number): void {
    this.activeSkyArrowCount = swapRelease(this.skyArrows, this.activeSkyArrowCount, index);
  }

  /**
   * Clamp and store the renderer particle budget. Lowering it below the live
   * count never kills particles or touches the counter; admission simply
   * rejects until the pool drains under the new ceilings.
   */
  setParticleBudget(limit: number): number {
    const floored = Math.floor(limit);
    this.particleBudget = Number.isNaN(floored) ? 0 : Math.min(this.particles.length, Math.max(0, floored));
    return this.particleBudget;
  }

  getParticleBudget(): number {
    return this.particleBudget;
  }

  getParticleReserve(): number {
    return particleReserveForBudget(this.particleBudget);
  }

  /** Slots admissible right now at this priority, without consuming one. */
  availableParticleSlots(priority: ParticlePriority = 'decorative'): number {
    const ceiling = priority === 'important' ? this.particleBudget : this.particleBudget - this.getParticleReserve();
    return Math.max(0, ceiling - this.activeParticleCount);
  }

  /**
   * Take the next free slot, or null when the priority ceiling is reached.
   * Never recycles a live slot (the old particle-0 overwrite corrupted cues
   * and could resurrect stale lightning endpoints). A failed acquire leaves
   * activeParticleCount untouched.
   */
  acquireParticle(priority: ParticlePriority = 'decorative'): Particle | null {
    if (this.availableParticleSlots(priority) <= 0) return null;
    const slot = this.particles[this.activeParticleCount++]!;
    slot.active = true;
    slot.tx = undefined;
    slot.ty = undefined;
    slot.tz = undefined;
    return slot;
  }

  releaseParticle(index: number): void {
    this.activeParticleCount = swapRelease(this.particles, this.activeParticleCount, index);
  }

  acquireDamageNumber(): DamageNumber {
    if (this.activeDamageNumberCount >= this.damageNumbers.length) {
      const reused = this.damageNumbers[0]!;
      reused.active = true;
      return reused;
    }
    const slot = this.damageNumbers[this.activeDamageNumberCount++]!;
    slot.active = true;
    return slot;
  }

  releaseDamageNumber(index: number): void {
    this.activeDamageNumberCount = swapRelease(this.damageNumbers, this.activeDamageNumberCount, index);
  }

  acquireDecal(): GroundDecal {
    if (this.activeDecalCount >= this.decals.length) {
      const reused = this.decals[0]!;
      reused.active = true;
      return reused;
    }
    const slot = this.decals[this.activeDecalCount++]!;
    slot.active = true;
    return slot;
  }

  releaseDecal(index: number): void {
    this.activeDecalCount = swapRelease(this.decals, this.activeDecalCount, index);
  }

  acquireTelegraph(): Telegraph {
    if (this.activeTelegraphCount >= this.telegraphs.length) {
      const reused = this.telegraphs[0]!;
      reused.active = true;
      return reused;
    }
    const slot = this.telegraphs[this.activeTelegraphCount++]!;
    slot.active = true;
    return slot;
  }

  releaseTelegraph(index: number): void {
    this.activeTelegraphCount = swapRelease(this.telegraphs, this.activeTelegraphCount, index);
  }

  acquireDelayedSlash(): DelayedSlash | null {
    if (this.activeDelayedSlashCount >= this.delayedSlashes.length) return null;
    const slot = this.delayedSlashes[this.activeDelayedSlashCount++]!;
    slot.active = true;
    return slot;
  }

  releaseDelayedSlash(index: number): void {
    this.activeDelayedSlashCount = swapRelease(this.delayedSlashes, this.activeDelayedSlashCount, index);
  }

  acquireStormCoil(maxActive = 2): StormCoil {
    let slot: StormCoil;
    if (this.activeStormCoilCount >= maxActive || this.activeStormCoilCount >= this.stormCoils.length) {
      let oldestIdx = 0;
      let oldestOrder = Number.POSITIVE_INFINITY;
      for (let i = 0; i < this.activeStormCoilCount; i++) {
        const c = this.stormCoils[i]!;
        if (c.spawnOrder < oldestOrder) {
          oldestOrder = c.spawnOrder;
          oldestIdx = i;
        }
      }
      slot = this.stormCoils[oldestIdx]!;
    } else {
      slot = this.stormCoils[this.activeStormCoilCount++]!;
    }
    slot.active = true;
    slot.id = this.nextEntityId++;
    slot.spawnOrder = this.nextCoilOrder++;
    slot.dropZ = 42;
    slot.triggerCooldown = 0;
    slot.pulseFlashTimer = 0.25;
    slot.bobPhase = this.nextCosmetic() * Math.PI * 2;
    return slot;
  }

  releaseStormCoil(index: number): void {
    this.activeStormCoilCount = swapRelease(this.stormCoils, this.activeStormCoilCount, index);
  }

  acquireBloodOrb(): BloodOrb {
    let slot: BloodOrb;
    if (this.activeBloodOrbCount >= this.bloodOrbs.length) {
      let oldestIdx = 0;
      let oldestOrder = Number.POSITIVE_INFINITY;
      for (let i = 0; i < this.activeBloodOrbCount; i++) {
        const o = this.bloodOrbs[i]!;
        if (o.spawnOrder < oldestOrder) {
          oldestOrder = o.spawnOrder;
          oldestIdx = i;
        }
      }
      slot = this.bloodOrbs[oldestIdx]!;
    } else {
      slot = this.bloodOrbs[this.activeBloodOrbCount++]!;
    }
    slot.active = true;
    slot.id = this.nextEntityId++;
    slot.spawnOrder = this.nextOrbOrder++;
    slot.magnetized = false;
    slot.bobPhase = this.nextCosmetic() * Math.PI * 2;
    return slot;
  }

  releaseBloodOrb(index: number): void {
    this.activeBloodOrbCount = swapRelease(this.bloodOrbs, this.activeBloodOrbCount, index);
  }

  acquireTimeGhost(): TimeGhost {
    let slot: TimeGhost;
    if (this.activeTimeGhostCount >= this.timeGhosts.length) {
      let oldestIdx = 0;
      let oldestOrder = Number.POSITIVE_INFINITY;
      for (let i = 0; i < this.activeTimeGhostCount; i++) {
        const g = this.timeGhosts[i]!;
        if (g.spawnOrder < oldestOrder) {
          oldestOrder = g.spawnOrder;
          oldestIdx = i;
        }
      }
      slot = this.timeGhosts[oldestIdx]!;
    } else {
      slot = this.timeGhosts[this.activeTimeGhostCount++]!;
    }
    slot.active = true;
    slot.id = this.nextEntityId++;
    slot.spawnOrder = this.nextGhostOrder++;
    return slot;
  }

  releaseTimeGhost(index: number): void {
    this.activeTimeGhostCount = swapRelease(this.timeGhosts, this.activeTimeGhostCount, index);
  }

  acquireMirrorSilhouette(maxActive = 1): MirrorSilhouette {
    let slot: MirrorSilhouette;
    if (
      this.activeMirrorSilhouetteCount >= maxActive ||
      this.activeMirrorSilhouetteCount >= this.mirrorSilhouettes.length
    ) {
      let oldestIdx = 0;
      let oldestOrder = Number.POSITIVE_INFINITY;
      for (let i = 0; i < this.activeMirrorSilhouetteCount; i++) {
        const m = this.mirrorSilhouettes[i]!;
        if (m.spawnOrder < oldestOrder) {
          oldestOrder = m.spawnOrder;
          oldestIdx = i;
        }
      }
      slot = this.mirrorSilhouettes[oldestIdx]!;
    } else {
      slot = this.mirrorSilhouettes[this.activeMirrorSilhouetteCount++]!;
    }
    slot.active = true;
    slot.id = this.nextEntityId++;
    slot.spawnOrder = this.nextMirrorOrder++;
    slot.flashTimer = 0.25;
    slot.attackPoseTimer = 0;
    return slot;
  }

  releaseMirrorSilhouette(index: number): void {
    this.activeMirrorSilhouetteCount = swapRelease(this.mirrorSilhouettes, this.activeMirrorSilhouetteCount, index);
  }

  acquireMicroEcho(): MicroEcho | null {
    if (this.activeMicroEchoCount >= this.microEchoes.length) return null;
    const slot = this.microEchoes[this.activeMicroEchoCount++]!;
    slot.active = true;
    slot.id = this.nextEntityId++;
    return slot;
  }

  releaseMicroEcho(index: number): void {
    this.activeMicroEchoCount = swapRelease(this.microEchoes, this.activeMicroEchoCount, index);
  }
}
