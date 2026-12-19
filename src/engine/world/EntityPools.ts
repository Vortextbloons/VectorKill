import type {
  Chest,
  ChestSource,
  DamageNumber,
  DelayedSlash,
  Enemy,
  EnemyProjectile,
  GroundDecal,
  ItemRarity,
  Particle,
  Projectile,
  SkyArrow,
  Telegraph,
  WeaponKind,
  XpGem,
} from '../../data/types';
import {
  POOL_CHESTS,
  POOL_DAMAGE_NUMBERS,
  POOL_DELAYED_SLASHES,
  POOL_DECALS,
  POOL_ENEMIES,
  POOL_ENEMY_PROJECTILES,
  POOL_PARTICLES,
  POOL_PROJECTILES,
  POOL_SKY_ARROWS,
  POOL_TELEGRAPHS,
  POOL_XP_GEMS,
  createChestSlot,
  createDamageNumberSlot,
  createDecalSlot,
  createDelayedSlashSlot,
  createEnemyProjectileSlot,
  createEnemySlot,
  createParticleSlot,
  createProjectileSlot,
  createSkyArrowSlot,
  createTelegraphSlot,
  createXpGemSlot,
} from './EntityFactories';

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

  readonly damageNumbers: DamageNumber[];
  activeDamageNumberCount = 0;

  readonly decals: GroundDecal[];
  activeDecalCount = 0;

  readonly telegraphs: Telegraph[];
  activeTelegraphCount = 0;

  readonly delayedSlashes: DelayedSlash[];
  activeDelayedSlashCount = 0;

  readonly queryScratch: Enemy[] = new Array<Enemy>(128);

  nextEntityId = 1;
  nextGemOrder = 1;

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
    this.nextEntityId = 1;
    this.nextGemOrder = 1;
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
    slot.burnTimer = 0;
    slot.burnTickTimer = 0;
    slot.burnDps = 0;
    slot.burnStacks = 0;
    slot.markedTimer = 0;
    slot.slowTimer = 0;
    slot.aimX = 1;
    slot.aimY = 0;
    return slot;
  }

  releaseEnemy(index: number): void {
    this.activeEnemyCount = swapRelease(this.enemies, this.activeEnemyCount, index);
  }

  acquireEnemyProjectile(): EnemyProjectile | null {
    if (this.activeEnemyProjectileCount >= this.enemyProjectiles.length) return null;
    const slot = this.enemyProjectiles[this.activeEnemyProjectileCount++]!;
    slot.active = true;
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
    slot.isChargedShot = false;
    slot.frostMode = false;
    slot.bindingMode = false;
    slot.chargeBlastRadius = 0;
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
    slot.vx = (Math.random() - 0.5) * 40;
    slot.vy = (Math.random() - 0.5) * 40;
    slot.vz = source === 'kill_threshold' ? -120 : 220;
    slot.rarity = rarity;
    slot.source = source;
    slot.bobPhase = Math.random() * Math.PI * 2;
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

  acquireParticle(): Particle | null {
    if (this.activeParticleCount >= this.particles.length) {
      return this.particles[0]!;
    }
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
}
