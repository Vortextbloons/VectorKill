import type { RunPhase } from '../../data/types';
import { ELITE_INTERVAL_SECONDS } from '../WaveDirector';

// Standalone fallback when RunState is used without a seeded World.
let fallbackShakeState = 0x3c6ef372;
function randomUnit(): number {
  fallbackShakeState = (fallbackShakeState + 0x6d2b79f5) | 0;
  let t = fallbackShakeState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export class RunState {
  phase: RunPhase = 'TITLE';
  returnPhase: RunPhase | null = null;
  elapsedSeconds = 0;
  hitStopTimer = 0;
  private nextImpactStop = 0;
  kills = 0;
  eliteKills = 0;
  bossKills = 0;
  damageDealt = 0;
  highestHitDealt = 0;
  damageTaken = 0;
  highestHitTaken = 0;
  healingDone = 0;
  hitsLanded = 0;
  critHits = 0;
  hitsTaken = 0;
  revivesUsed = 0;
  pillarsBroken = 0;
  shrinesActivated = 0;
  bestTimeSeconds = 0;
  bestKills = 0;
  wavePhase: 'lull' | 'burst' = 'burst';
  nextEliteSeconds = ELITE_INTERVAL_SECONDS;

  shakeMag = 0;
  shakeDirX = 0;
  shakeDirY = 0;

  screenFlashAlpha = 0;
  screenFlashColor = 0xffffff;

  playerDeathTimer = 0;
  playerDeathDuration = 0.9;
  playerDeathDirX = 1;
  playerDeathDirY = 0;

  levelUpInputGuardTimer = 0;

  reset(): void {
    this.elapsedSeconds = 0;
    this.hitStopTimer = 0;
    this.nextImpactStop = 0;
    this.kills = 0;
    this.eliteKills = 0;
    this.bossKills = 0;
    this.damageDealt = 0;
    this.highestHitDealt = 0;
    this.damageTaken = 0;
    this.highestHitTaken = 0;
    this.healingDone = 0;
    this.hitsLanded = 0;
    this.critHits = 0;
    this.hitsTaken = 0;
    this.revivesUsed = 0;
    this.pillarsBroken = 0;
    this.shrinesActivated = 0;
    this.wavePhase = 'burst';
    this.nextEliteSeconds = ELITE_INTERVAL_SECONDS;
    this.shakeMag = 0;
    this.shakeDirX = 0;
    this.shakeDirY = 0;
    this.screenFlashAlpha = 0;
    this.screenFlashColor = 0xffffff;
    this.playerDeathTimer = 0;
    this.playerDeathDuration = 0.9;
    this.playerDeathDirX = 1;
    this.playerDeathDirY = 0;
    this.levelUpInputGuardTimer = 0;
    this.returnPhase = null;
  }

  // Only repeatable combat procs share this cooldown. Major impacts always get through.
  addImpactStop(duration = 0.008): void {
    if (this.elapsedSeconds < this.nextImpactStop) return;
    this.nextImpactStop = this.elapsedSeconds + 0.25;
    this.addHitStop(duration);
  }

  addHitStop(duration: number): void {
    if (duration > this.hitStopTimer) {
      this.hitStopTimer = duration;
    }
  }

  addShake(magnitude: number, dirX = 0, dirY = 0, rng: () => number = randomUnit): void {
    const len = Math.hypot(dirX, dirY);
    if (magnitude >= this.shakeMag * 0.75) {
      this.shakeMag = Math.min(26, Math.max(this.shakeMag, magnitude));
      if (len > 0.001) {
        this.shakeDirX = dirX / len;
        this.shakeDirY = dirY / len;
      } else {
        this.shakeDirX = (rng() - 0.5) * 2;
        this.shakeDirY = (rng() - 0.5) * 2;
      }
    }
  }

  addScreenFlash(color: number, alpha: number): void {
    if (alpha >= this.screenFlashAlpha) {
      this.screenFlashColor = color;
      this.screenFlashAlpha = alpha;
    }
  }
}
