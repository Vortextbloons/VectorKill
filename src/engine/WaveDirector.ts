import { BOSS_LIST, ELITE_MODIFIERS, ELITE_ROTATION, ENEMY_LIST, getEnemyArchetype } from '../data/enemies';
import type { BossEncounter, EliteModifierId, Enemy, EnemyArchetype } from '../data/types';
import type { World } from './world/World';

export const LULL_DURATION = 3;
export const BURST_DURATION = 9;
export const WAVE_CYCLE_DURATION = LULL_DURATION + BURST_DURATION;
export const ELITE_INTERVAL_SECONDS = 65;

function pressureMinutes(elapsedSeconds: number, playerLevel: number): number {
  return Math.max(0, elapsedSeconds / 60) + Math.min(1.8, Math.max(0, playerLevel - 1) * 0.09);
}

// Exponential scaling: every multiplier compounds per pressure-minute instead of
// growing linearly/quadratically, so difficulty eventually walls off any build.
// Early pacing stays close to the old curves, then the exponentials diverge.
export const HP_GROWTH_PER_MIN = 1.28;
export const HP_MULT_CAP = 1_000_000; // overflow guard for marathon runs, reached ~56 min
export const CREDIT_GROWTH_PER_MIN = 1.14;
export const DAMAGE_GROWTH_PER_MIN = 1.09;
export const DAMAGE_MULT_CAP = 2.8;
export const SPEED_GROWTH_PER_MIN = 1.028;
export const SPEED_MULT_CAP = 1.45;
// Bosses layer a second exponential on top of the global one (see bossHpMultiplier).
export const BOSS_HP_BASE_MULT = 1.5;
export const BOSS_HP_GROWTH_PER_MIN = 1.1;
export const BOSS_DAMAGE_BASE_MULT = 1.12;
export const BOSS_DAMAGE_GROWTH_PER_MIN = 1.02;

export function creditsPerSecond(elapsedSeconds: number, playerLevel = 1): number {
  const minutes = pressureMinutes(elapsedSeconds, playerLevel);
  return (1.65 + minutes * 1.3) * Math.pow(CREDIT_GROWTH_PER_MIN, minutes);
}

export function enemyHpMultiplier(elapsedSeconds: number, playerLevel = 1): number {
  return Math.min(HP_MULT_CAP, Math.pow(HP_GROWTH_PER_MIN, pressureMinutes(elapsedSeconds, playerLevel)));
}

export function enemySpeedMultiplier(elapsedSeconds: number, playerLevel = 1): number {
  return Math.min(SPEED_MULT_CAP, Math.pow(SPEED_GROWTH_PER_MIN, pressureMinutes(elapsedSeconds, playerLevel)));
}

export function enemyDamageMultiplier(elapsedSeconds: number, playerLevel = 1): number {
  return Math.min(DAMAGE_MULT_CAP, Math.pow(DAMAGE_GROWTH_PER_MIN, pressureMinutes(elapsedSeconds, playerLevel)));
}

/** Extra HP multiplier for bosses on top of enemyHpMultiplier: flat 1.5x, compounding +10%/min. */
export function bossHpMultiplier(elapsedSeconds: number, playerLevel = 1): number {
  return BOSS_HP_BASE_MULT * Math.pow(BOSS_HP_GROWTH_PER_MIN, pressureMinutes(elapsedSeconds, playerLevel));
}

/** Extra damage multiplier for bosses on top of enemyDamageMultiplier. */
export function bossDamageMultiplier(elapsedSeconds: number, playerLevel = 1): number {
  return BOSS_DAMAGE_BASE_MULT * Math.pow(BOSS_DAMAGE_GROWTH_PER_MIN, pressureMinutes(elapsedSeconds, playerLevel));
}

export function getEnemyLevel(elapsedSeconds: number, playerLevel: number): number {
  return 1 + Math.floor(pressureMinutes(elapsedSeconds, playerLevel) * 2.5);
}

export function getDifficultyLabel(enemyLevel: number): string {
  if (enemyLevel >= 17) return 'Relentless';
  if (enemyLevel >= 11) return 'Brutal';
  if (enemyLevel >= 5) return 'Severe';
  return 'Rising';
}

export function isBossReady(encounter: BossEncounter, elapsedSeconds: number, playerLevel: number): boolean {
  return elapsedSeconds >= encounter.fallbackSeconds ||
    (elapsedSeconds >= encounter.earliestSeconds && playerLevel >= encounter.playerLevel);
}

export function getWavePhase(elapsedSeconds: number): 'lull' | 'burst' {
  const t = elapsedSeconds % WAVE_CYCLE_DURATION;
  return t < LULL_DURATION ? 'lull' : 'burst';
}

export function computeSpawnWeight(archetype: EnemyArchetype, minutes: number): number {
  const sp = archetype.spawn;
  const ramp =
    sp.weightRampPerMin > 0
      ? Math.min(sp.weightRampCap, Math.max(0, minutes - sp.weightRampDelayMin) * sp.weightRampPerMin)
      : 0;
  return sp.baseWeight + ramp;
}

export class WaveDirector {
  credits = 0;
  private spawnTimer = 0;
  private eliteTimer = ELITE_INTERVAL_SECONDS;
  private eliteCountSpawned = 0;
  private initialPackSpawned = false;
  private bossIndex = 0;
  private bossEnemy: Enemy | null = null;
  private bossEntityId = 0;
  private bossAvailableAt = 0;
  private readonly spawnPosition = { x: 0, y: 0, needsTelegraph: false };

  // Reusable spawn buffers (zero per-frame heap allocations)
  private readonly eligibleBuf: EnemyArchetype[] = [];
  private readonly affordableBuf: EnemyArchetype[] = [];
  private readonly weightBuf: number[] = [];

  reset(): void {
    this.credits = 2.5;
    this.spawnTimer = 0;
    this.eliteTimer = ELITE_INTERVAL_SECONDS;
    this.eliteCountSpawned = 0;
    this.initialPackSpawned = false;
    this.bossIndex = 0;
    this.bossEnemy = null;
    this.bossEntityId = 0;
    this.bossAvailableAt = 0;
  }

  get activeBoss(): Enemy | null {
    const boss = this.bossEnemy;
    return boss?.active && boss.id === this.bossEntityId && boss.state === 'alive' ? boss : null;
  }

  get nextBoss(): EnemyArchetype | undefined {
    return BOSS_LIST[this.bossIndex];
  }

  getNextBossSeconds(world: World): number {
    const encounter = this.nextBoss?.boss;
    if (!encounter) return 0;
    const target = world.player.level >= encounter.playerLevel ? encounter.earliestSeconds : encounter.fallbackSeconds;
    return Math.max(0, Math.max(target, this.bossAvailableAt) - world.elapsedSeconds);
  }

  private updateBoss(world: World): void {
    if (this.activeBoss) return;
    if (this.bossEnemy) {
      this.bossEnemy = null;
      this.bossAvailableAt = world.elapsedSeconds + 18;
    }
    const archetype = this.nextBoss;
    if (!archetype?.boss || world.elapsedSeconds < this.bossAvailableAt ||
        !isBossReady(archetype.boss, world.elapsedSeconds, world.player.level)) return;

    const pos = this.pickSpawnPosition(world, 350, 430);
    const boss = this.spawnEnemy(world, archetype, pos.x, pos.y, 'none', 1.25);
    if (!boss) return;
    this.bossEnemy = boss;
    this.bossEntityId = boss.id;
    this.bossIndex++;
    const color = archetype.appearance.accentColor;
    world.addScreenFlash(color, 0.24);
    world.addShake(9);
    world.spawnRingParticle(boss.x, boss.y, 4, 25, boss.radius * 3.8, color, 0.7, true);
    world.events.push('enemy_signal', boss.x, boss.y, 0, 0, 0, 2, color);
  }

  update(world: World, dt: number): void {
    if (!this.initialPackSpawned) {
      this.initialPackSpawned = true;
      const p = world.player;
      const opener = getEnemyArchetype('swarmer');
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2 + 0.35;
        const dist = 330 + (i % 2) * 55;
        this.spawnEnemy(
          world,
          opener,
          p.x + Math.cos(angle) * dist,
          p.y + Math.sin(angle) * dist,
          'none',
          0.4,
        );
      }
    }

    const minutes = world.elapsedSeconds / 60;
    this.updateBoss(world);
    const bossActive = this.activeBoss !== null;
    const rate = creditsPerSecond(world.elapsedSeconds, world.player.level);
    this.credits = Math.min(bossActive ? 12 : 120, this.credits + rate * dt * (bossActive ? 0.44 : 1));

    const phase = getWavePhase(world.elapsedSeconds);
    world.wavePhase = phase;

    if (!bossActive) this.eliteTimer -= dt;
    if (this.eliteTimer <= 0 && !bossActive) {
      const entry = ELITE_ROTATION[this.eliteCountSpawned % ELITE_ROTATION.length]!;
      const eliteBase = getEnemyArchetype(entry.archetypes[Number(minutes >= 2.2)]!);
      const pos = this.pickSpawnPosition(world, 390, 510);
      if (this.spawnEnemy(world, eliteBase, pos.x, pos.y, entry.modifier, 0.68)) {
        this.eliteCountSpawned++;
        this.eliteTimer = Math.max(38, ELITE_INTERVAL_SECONDS - minutes * 3);
        world.events.push('enemy_signal', pos.x, pos.y, 0, 0, 0, 0.65, ELITE_MODIFIERS[entry.modifier].ringColor);
      }
    }
    world.nextEliteSeconds = Math.max(0, this.eliteTimer);

    if (phase === 'lull') {
      return;
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;

    const maxLiving = bossActive ? 72 : 320;
    if (world.activeEnemyCount >= maxLiving) {
      this.spawnTimer = 0.25;
      return;
    }

    this.eligibleBuf.length = 0;
    for (let i = 0; i < ENEMY_LIST.length; i++) {
      const a = ENEMY_LIST[i]!;
      if (minutes >= a.spawn.minMinutes) {
        this.eligibleBuf.push(a);
      }
    }
    if (this.eligibleBuf.length === 0) return;

    let spawnedInBeat = 0;
    while (this.credits >= 1 && spawnedInBeat < 6 && world.activeEnemyCount < maxLiving) {
      this.affordableBuf.length = 0;
      for (let i = 0; i < this.eligibleBuf.length; i++) {
        const a = this.eligibleBuf[i]!;
        if (a.spawn.cost > this.credits) continue;
        if (a.spawn.maxActive !== undefined) {
          let living = 0;
          for (let j = 0; j < world.activeEnemyCount; j++) {
            const enemy = world.enemies[j]!;
            if (enemy.archetypeId === a.id && enemy.state === 'alive') living++;
          }
          if (living >= a.spawn.maxActive) continue;
        }
        this.affordableBuf.push(a);
      }
      if (this.affordableBuf.length === 0) break;

      const pick = this.pickWeightedArchetype(this.affordableBuf, minutes);
      const pos = this.pickSpawnPosition(world);
      const spawned = this.spawnEnemy(
        world,
        pick,
        pos.x,
        pos.y,
        'none',
        pos.needsTelegraph ? 0.4 : 0,
      );
      if (!spawned) break;
      this.credits -= pick.spawn.cost;
      spawnedInBeat++;
    }

    this.spawnTimer = Math.max(0.20, 0.68 - minutes * 0.065);
  }

  private pickWeightedArchetype(candidates: EnemyArchetype[], minutes: number): EnemyArchetype {
    let total = 0;
    this.weightBuf.length = candidates.length;
    for (let i = 0; i < candidates.length; i++) {
      const w = computeSpawnWeight(candidates[i]!, minutes);
      this.weightBuf[i] = w;
      total += w;
    }
    let r = Math.random() * total;
    for (let i = 0; i < candidates.length; i++) {
      r -= this.weightBuf[i]!;
      if (r <= 0) return candidates[i]!;
    }
    return candidates[0]!;
  }

  private pickSpawnPosition(world: World, desiredMin = 610, desiredMax = 790) {
    const p = world.player;
    const angle = Math.random() * Math.PI * 2;
    const dist = desiredMin + Math.random() * (desiredMax - desiredMin);
    const rawX = p.x + Math.cos(angle) * dist;
    const rawY = p.y + Math.sin(angle) * dist;

    const pad = 48;
    const maxX = world.map.halfWidth - pad;
    const maxY = world.map.halfHeight - pad;
    const point = this.spawnPosition;
    point.x = Math.max(-maxX, Math.min(maxX, rawX));
    point.y = Math.max(-maxY, Math.min(maxY, rawY));
    if (desiredMax < 610 && Math.hypot(point.x - p.x, point.y - p.y) < desiredMin * 0.75) {
      point.x = p.x - Math.sign(p.x || 1) * Math.abs(rawX - p.x);
      point.y = p.y - Math.sign(p.y || 1) * Math.abs(rawY - p.y);
    }
    point.needsTelegraph = Math.hypot(point.x - p.x, point.y - p.y) < 520;
    return point;
  }

  spawnAmbushRing(world: World, cx: number, cy: number, count: number): void {
    const minutes = world.elapsedSeconds / 60;
    const swarmer = getEnemyArchetype('swarmer');
    const striker = getEnemyArchetype('striker');
    const pad = 64;
    const maxX = world.map.halfWidth - pad;
    const maxY = world.map.halfHeight - pad;

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.2;
      const dist = 300 + (i % 2) * 55;
      const x = Math.max(-maxX, Math.min(maxX, cx + Math.cos(ang) * dist));
      const y = Math.max(-maxY, Math.min(maxY, cy + Math.sin(ang) * dist));
      const pick = minutes >= 0.6 && i % 3 === 0 ? striker : swarmer;
      this.spawnEnemy(world, pick, x, y, 'none', 0.45);
    }
  }

  spawnEnemy(
    world: World,
    archetype: EnemyArchetype,
    x: number,
    y: number,
    eliteModifier: EliteModifierId,
    telegraphDelay = 0,
  ): Enemy | null {
    const slot = world.acquireEnemy();
    if (!slot) return null;

    const level = world.player.level;
    const isBoss = Boolean(archetype.boss);
    const hpMult = enemyHpMultiplier(world.elapsedSeconds, level) *
      (isBoss ? bossHpMultiplier(world.elapsedSeconds, level) : 1);
    const dmgMult = enemyDamageMultiplier(world.elapsedSeconds, level) *
      (isBoss ? bossDamageMultiplier(world.elapsedSeconds, level) : 1);
    const spdMult = enemySpeedMultiplier(world.elapsedSeconds, level);
    const eliteCfg = eliteModifier !== 'none' ? ELITE_MODIFIERS[eliteModifier] : undefined;

    slot.archetypeId = archetype.id;
    slot.x = x;
    slot.y = y;
    slot.z = 0;
    slot.vx = 0;
    slot.vy = 0;
    slot.vz = 0;
    slot.maxHp = Math.round(archetype.maxHp * hpMult * (eliteCfg?.hpMult ?? 1));
    slot.hp = slot.maxHp;
    slot.radius = archetype.radius * (eliteCfg?.scaleMult ?? 1);
    slot.speed = archetype.speed * spdMult * (eliteCfg?.speedMult ?? 1);
    slot.damage = Math.round(archetype.damage * dmgMult * (eliteCfg?.damageMult ?? 1));
    slot.xpValue = Math.round(archetype.loot.xpValue * (eliteCfg?.xpMult ?? 1));
    slot.displacementResist = Math.min(0.92, archetype.displacementResist + (eliteCfg ? 0.35 : 0));
    slot.isElite = Boolean(eliteCfg);
    slot.eliteModifier = eliteModifier;
    slot.hitFlashTimer = 0;
    slot.state = 'alive';
    slot.deathTimer = 0;
    slot.deathMaxTime = archetype.death.baseDuration;
    slot.deathKind = archetype.death.preferredKind;
    slot.deathSplitAngle = 0;
    slot.hitRecoilTimer = 0;
    slot.hitRecoilDirX = 0;
    slot.hitRecoilDirY = 0;
    slot.squash = 0.35;
    slot.spawnPopTimer = 0.26;
    slot.bounced = false;
    slot.spinAngle = 0;
    slot.spinSpeed = 0;
    slot.facingX = 1;
    slot.facingY = 0;
    slot.stridePhase = Math.random() * Math.PI * 2;
    slot.launchAoeDamage = 0;
    slot.launchAoeRadius = 0;
    slot.skyImpactDamage = 0;
    slot.aiPhase = 'chase';
    slot.aiTimer = 1 + Math.random() * 1.4;
    slot.shotsLeft = 0;
    slot.rallyTimer = 0;
    slot.attackIndex = 0;
    slot.bossPhase = 0;
    slot.modifierTimer = eliteCfg?.guard ? eliteCfg.guard.duration + eliteCfg.guard.opening : 1.6;
    slot.guardAngle = Math.atan2(world.player.y - y, world.player.x - x);
    slot.spawnDelay = telegraphDelay;
    slot.lastHitByPlayer = false;
    slot.wallSlamCooldown = 0;
    slot.alpha = 1;

    if (telegraphDelay > 0) {
      world.spawnTelegraph(
        x,
        y,
        Math.max(26, slot.radius * 1.65),
        telegraphDelay,
        eliteCfg ? eliteCfg.ringColor : archetype.appearance.accentColor,
        'enemy_spawn',
      );
    }

    return slot;
  }
}
