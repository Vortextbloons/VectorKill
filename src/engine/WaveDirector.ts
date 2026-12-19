import { ELITE_MODIFIERS, ENEMY_LIST, getEnemyArchetype } from '../data/enemies';
import type { EliteModifierId, EnemyArchetype } from '../data/types';
import type { World } from './world/World';

export const LULL_DURATION = 3;
export const BURST_DURATION = 9;
export const WAVE_CYCLE_DURATION = LULL_DURATION + BURST_DURATION;
export const ELITE_INTERVAL_SECONDS = 90;

export function creditsPerSecond(elapsedSeconds: number): number {
  const minutes = Math.max(0, elapsedSeconds / 60);
  return 1.4 + minutes * 1.1 + Math.pow(minutes, 1.6) * 0.35;
}

export function enemyHpMultiplier(elapsedSeconds: number): number {
  const minutes = Math.max(0, elapsedSeconds / 60);
  return 1 + 0.25 * minutes + 0.04 * minutes * minutes;
}

export function enemySpeedMultiplier(elapsedSeconds: number): number {
  const minutes = Math.max(0, elapsedSeconds / 60);
  return Math.min(1.35, 1 + 0.03 * minutes);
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
    const rate = creditsPerSecond(world.elapsedSeconds);
    this.credits = Math.min(120, this.credits + rate * dt);

    const phase = getWavePhase(world.elapsedSeconds);
    world.wavePhase = phase;

    this.eliteTimer -= dt;
    world.nextEliteSeconds = Math.max(0, this.eliteTimer);
    if (this.eliteTimer <= 0) {
      this.eliteTimer += ELITE_INTERVAL_SECONDS;
      const modifier: Exclude<EliteModifierId, 'none'> =
        this.eliteCountSpawned % 2 === 0 ? 'armored' : 'explosive';
      this.eliteCountSpawned++;

      const eliteBase =
        minutes >= 1.5
          ? getEnemyArchetype('brute')
          : minutes >= 0.6
            ? getEnemyArchetype('striker')
            : getEnemyArchetype('swarmer');
      const pos = this.pickSpawnPosition(world);
      this.spawnEnemy(world, eliteBase, pos.x, pos.y, modifier, pos.needsTelegraph ? 0.45 : 0.25);
    }

    if (phase === 'lull') {
      return;
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;

    const maxLiving = 320;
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
        if (a.spawn.cost <= this.credits) {
          this.affordableBuf.push(a);
        }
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

    this.spawnTimer = Math.max(0.22, 0.72 - minutes * 0.06);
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

  private pickSpawnPosition(world: World): { x: number; y: number; needsTelegraph: boolean } {
    const p = world.player;
    const desiredMin = 610;
    const desiredMax = 790;
    const angle = Math.random() * Math.PI * 2;
    const dist = desiredMin + Math.random() * (desiredMax - desiredMin);
    const rawX = p.x + Math.cos(angle) * dist;
    const rawY = p.y + Math.sin(angle) * dist;

    const pad = 48;
    const maxX = world.map.halfWidth - pad;
    const maxY = world.map.halfHeight - pad;
    const clampedX = Math.max(-maxX, Math.min(maxX, rawX));
    const clampedY = Math.max(-maxY, Math.min(maxY, rawY));

    const actualDist = Math.hypot(clampedX - p.x, clampedY - p.y);
    return {
      x: clampedX,
      y: clampedY,
      needsTelegraph: actualDist < 520,
    };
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
  ): boolean {
    const slot = world.acquireEnemy();
    if (!slot) return false;

    const hpMult = enemyHpMultiplier(world.elapsedSeconds);
    const spdMult = enemySpeedMultiplier(world.elapsedSeconds);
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
    slot.damage = Math.round(archetype.damage * (eliteCfg?.damageMult ?? 1));
    slot.xpValue = Math.round(archetype.loot.xpValue * (eliteCfg?.xpMult ?? 1));
    slot.knockbackResist = Math.min(
      0.85,
      archetype.knockbackResist + (eliteCfg ? 0.25 : 0),
    );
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
    slot.aiPhase = 'chase';
    slot.aiTimer = 1 + Math.random() * 1.4;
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

    return true;
  }
}
