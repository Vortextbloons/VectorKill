import { ENEMY_LIST, getEnemyArchetype } from '../data/enemies';
import { MUTATIONS, type MutationDefinition } from '../data/mutations';
import { getSkillTreeForCharacter } from '../data/skillTrees';
import type { EnemyArchetype } from '../data/types';
import type { Game } from './Game';
import { QUALITY_PRESET_LABELS, QUALITY_TIER, settingsStore, type QualityPreset } from './SettingsStore';

export type BenchmarkPresetChoice = 'current' | QualityPreset;
type BenchmarkGrade = 'S' | 'A' | 'B' | 'C' | 'D';

const BENCHMARK_TARGET_FPS = 60;
const BENCHMARK_TARGET_FRAME_MS = 1000 / BENCHMARK_TARGET_FPS;
export const BENCHMARK_WARMUP_SECONDS = 1.5;
export const BENCHMARK_DURATION_SECONDS = 8;
export const BENCHMARK_STORAGE_KEY = 'vectorkill_benchmark_v1';
const BENCHMARK_HISTORY_LIMIT = 12;
const BENCHMARK_ENEMY_TARGET = 280;
const BENCHMARK_ENEMY_FLOOR = 255;
const BENCHMARK_ENEMY_CAP = 320;
const BENCHMARK_BUILD_LEVEL = 25;
const BENCHMARK_SCENE_MINUTES = 3;
let benchmarkIdSequence = 0; // enemy scaling clock (3 min) for a late-game crowd

const BENCHMARK_ITEMS: readonly (readonly [string, number])[] = [
  ['chain_spark', 2],
  ['crimson_needle', 1],
  ['static_anklet', 1],
  ['shatter_gauntlet', 1],
  ['reapers_bell', 1],
  ['seismic_anvil', 1],
  ['twin_mirror', 1],
  ['cracked_lens', 2],
  ['quicksilver_charm', 2],
];

interface BenchmarkPeaks {
  enemies: number;
  projectiles: number;
  enemyProjectiles: number;
  particles: number;
  damageNumbers: number;
  gems: number;
}

interface BenchmarkMetrics {
  frames: number;
  avgFps: number;
  low1Fps: number;
  minFps: number;
  avgFrameMs: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  cpuAvgMs: number;
  cpuP95Ms: number;
  simAvgMs: number;
  simP95Ms: number;
}

export interface BenchmarkResult {
  id: string;
  timestamp: number;
  characterId: string;
  preset: QualityPreset;
  presetLabel: string;
  requestedPreset: BenchmarkPresetChoice;
  qualityTier: number;
  gpuParticles: boolean;
  viewport: { width: number; height: number; dpr: number };
  durationSeconds: number;
  metrics: BenchmarkMetrics;
  peaks: BenchmarkPeaks;
  kills: number;
  damageDealt: number;
  score: number;
  grade: BenchmarkGrade;
  verdict: string;
  recommendedPreset: QualityPreset;
  recommendationNote: string;
}

export interface BenchmarkLiveState {
  presetLabel: string;
  stage: 'warmup' | 'measure';
  progress: number;
  elapsedSeconds: number;
  remainingSeconds: number;
  liveFps: number;
  enemies: number;
  projectiles: number;
  particles: number;
  simAvgMs: number;
}

function emptyPeaks(): BenchmarkPeaks {
  return {
    enemies: 0,
    projectiles: 0,
    enemyProjectiles: 0,
    particles: 0,
    damageNumbers: 0,
    gems: 0,
  };
}

function sortedCopy(values: readonly number[]): number[] {
  return [...values].sort((a, b) => a - b);
}

/** Nearest-rank percentile on an ascending-sorted slice. */
/** Nearest-rank percentile; input must be sorted ascending. */
export function percentileSorted(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[idx]!;
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i]!;
  return sum / values.length;
}

/** Pure metric rollup used by the live benchmark and unit tests. */
export function computeBenchmarkMetrics(
  frameTimesMs: readonly number[],
  cpuTimesMs: readonly number[],
  simTimesMs: readonly number[],
): BenchmarkMetrics {
  const frames = frameTimesMs.length;
  const sortedFrames = sortedCopy(frameTimesMs);
  const sortedCpu = sortedCopy(cpuTimesMs);
  const sortedSim = sortedCopy(simTimesMs);
  const avgFrameMs = mean(frameTimesMs);
  const p99Ms = percentileSorted(sortedFrames, 0.99);
  const maxMs = sortedFrames.length > 0 ? sortedFrames[sortedFrames.length - 1]! : 0;
  const worstCount = Math.max(1, Math.ceil(sortedFrames.length * 0.01));
  let worstSum = 0;
  for (let i = 0; i < worstCount && i < sortedFrames.length; i++) {
    worstSum += sortedFrames[sortedFrames.length - 1 - i]!;
  }
  const worstMean = sortedFrames.length > 0 ? worstSum / Math.min(worstCount, sortedFrames.length) : 0;
  return {
    frames,
    avgFps: avgFrameMs > 0 ? 1000 / avgFrameMs : 0,
    low1Fps: worstMean > 0 ? 1000 / worstMean : 0,
    minFps: maxMs > 0 ? 1000 / maxMs : 0,
    avgFrameMs,
    p95Ms: percentileSorted(sortedFrames, 0.95),
    p99Ms,
    maxMs,
    cpuAvgMs: mean(cpuTimesMs),
    cpuP95Ms: percentileSorted(sortedCpu, 0.95),
    simAvgMs: mean(simTimesMs),
    simP95Ms: percentileSorted(sortedSim, 0.95),
  };
}

export function gradeBenchmark(
  avgFps: number,
  low1Fps: number,
  frames: number,
): { grade: BenchmarkGrade; verdict: string } {
  if (frames <= 0) return { grade: 'D', verdict: 'No frames rendered' };
  if (avgFps >= 58 && low1Fps >= 50) return { grade: 'S', verdict: 'Locked 60 · late-game ready' };
  if (avgFps >= 54 && low1Fps >= 40) return { grade: 'A', verdict: 'Smooth under heavy swarm' };
  if (avgFps >= 45 && low1Fps >= 28) return { grade: 'B', verdict: 'Playable · some frame dips' };
  if (avgFps >= 30 && low1Fps >= 18) return { grade: 'C', verdict: 'Struggling under max stress' };
  return { grade: 'D', verdict: 'Overloaded · lower graphics' };
}

export function recommendPreset(
  preset: QualityPreset,
  avgFps: number,
  low1Fps: number,
  frames: number,
): { preset: QualityPreset; note: string } {
  if (frames <= 0) {
    return { preset: 'low', note: 'Not enough frames were rendered. Try Low or close other tabs.' };
  }
  if (low1Fps < 24 || avgFps < 42) {
    if (preset === 'ultra') {
      return { preset: 'balanced', note: 'Balanced keeps dense waves much steadier than Ultra.' };
    }
    if (preset === 'low') {
      return { preset: 'low', note: 'Keep Low · this device is near its limit at peak load.' };
    }
    return { preset: 'low', note: 'Lower the graphics preset to keep late-game combat responsive.' };
  }
  if (low1Fps < 38 || avgFps < 54) {
    if (preset === 'ultra') {
      return { preset: 'balanced', note: 'Balanced will smooth out the frame dips from Ultra effects.' };
    }
    if (preset === 'low') {
      return { preset: 'balanced', note: 'Headroom available · Balanced should stay smooth.' };
    }
    if (preset === 'auto') {
      return { preset: 'auto', note: 'Auto is a good fit · it will scale down during spikes.' };
    }
    return { preset, note: 'Playable · keep this preset for consistent pacing.' };
  }
  if (preset === 'low') {
    return { preset: 'balanced', note: 'Strong result with headroom · try Balanced next.' };
  }
  if (preset === 'balanced') {
    return { preset: 'ultra', note: 'Strong result with headroom · try Ultra effects next.' };
  }
  if (preset === 'auto') {
    return { preset: 'auto', note: 'Adaptive quality suits this device; it scales up in calm waves.' };
  }
  return { preset: 'ultra', note: 'Holds Ultra smoothly even in a maxed late-game swarm.' };
}

function scoreBenchmark(metrics: BenchmarkMetrics): number {
  const fpsScore = Math.min(1, metrics.avgFps / BENCHMARK_TARGET_FPS) * 55;
  const lowScore = Math.min(1, metrics.low1Fps / 50) * 35;
  const cpuScore = Math.max(0, 1 - (metrics.cpuP95Ms / BENCHMARK_TARGET_FRAME_MS) * 0.6) * 10;
  return Math.round(Math.max(0, Math.min(100, fpsScore + lowScore + cpuScore)));
}

// ---- Persistence ----

export function parseBenchmarkHistory(raw: string | null): BenchmarkResult[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry): entry is BenchmarkResult => {
        if (!entry || typeof entry !== 'object') return false;
        const e = entry as Partial<BenchmarkResult>;
        return (
          typeof e.id === 'string' &&
          typeof e.preset === 'string' &&
          !!e.metrics &&
          typeof e.metrics.avgFps === 'number' &&
          typeof e.metrics.low1Fps === 'number' &&
          typeof e.grade === 'string'
        );
      })
      .slice(0, BENCHMARK_HISTORY_LIMIT);
  } catch {
    return [];
  }
}

export function loadBenchmarkHistory(): BenchmarkResult[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    return parseBenchmarkHistory(localStorage.getItem(BENCHMARK_STORAGE_KEY));
  } catch {
    return [];
  }
}

export function saveBenchmarkResult(result: BenchmarkResult): BenchmarkResult[] {
  const next = [result, ...loadBenchmarkHistory()].slice(0, BENCHMARK_HISTORY_LIMIT);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BENCHMARK_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage access errors
  }
  return next;
}

// ---- Scenario ----

function pickBenchmarkMutations(weaponId: string, characterId: string): MutationDefinition[] {
  const eligible = MUTATIONS.filter(
    (def) => (!def.weaponId || def.weaponId === weaponId) && (!def.characterId || def.characterId === characterId),
  ).sort((a, b) => {
    const aKit = a.weaponId || a.characterId ? 1 : 0;
    const bKit = b.weaponId || b.characterId ? 1 : 0;
    return bKit - aKit;
  });

  const chosen: MutationDefinition[] = [];
  for (const def of eligible) {
    if (def.incompatibleWith?.some((id) => chosen.some((c) => c.id === id || c.incompatibleWith?.includes(def.id)))) {
      continue;
    }
    chosen.push(def);
    if (chosen.length >= 8) break;
  }
  return chosen;
}

function benchmarkEnemyPick(index: number, nonBoss: readonly EnemyArchetype[]): EnemyArchetype {
  if (index % 15 === 0) return getEnemyArchetype('brute');
  if (index % 7 === 0) return nonBoss[Math.floor(index / 7) % nonBoss.length]!;
  return getEnemyArchetype('swarmer');
}

/** Builds the maxed late-game loadout and a dense swarm in the already-reset world. */
export function prepareBenchmarkScenario(game: Game): void {
  const w = game.world;
  const p = w.player;

  // Max every node on this character's tree so all signature mechanics are active.
  const tree = getSkillTreeForCharacter(w.character.id);
  for (const branch of tree.branches) {
    for (const node of branch.nodes) {
      p.skillRanks[node.id] = node.maxRank;
    }
  }
  p.skillPoints = 0;
  p.level = BENCHMARK_BUILD_LEVEL;
  p.pendingLevelUps = 0;
  p.pendingChests.length = 0;

  for (const [id, stacks] of BENCHMARK_ITEMS) {
    for (let i = 0; i < stacks; i++) w.addItem(id);
  }
  for (const def of pickBenchmarkMutations(w.character.weaponId, w.character.id)) {
    w.addMutation(def.id);
    w.addMutation(def.id);
  }

  // Late-game scaling clock; huge HP keeps the hero alive while pacing stays stable.
  w.elapsedSeconds = BENCHMARK_SCENE_MINUTES * 60;
  w.kills = 0;
  w.damageDealt = 0;
  p.maxHp = 999999;
  p.hp = p.maxHp;
  p.invulnTimer = 999999;
  p.xp = 0;
  p.xpToNext = Number.MAX_SAFE_INTEGER;
  w.nextChestKills = Number.MAX_SAFE_INTEGER;
  w.recomputeStats(true);

  const nonBoss = ENEMY_LIST.filter((arch) => !arch.boss);
  const count = BENCHMARK_ENEMY_TARGET;
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 * 5;
    const dist = 80 + (i % 20) * 18;
    const pick = benchmarkEnemyPick(i, nonBoss);
    const elite = i === 0 ? 'explosive' : i % 60 === 0 ? 'armored' : 'none';
    game.waves.spawnEnemy(w, pick, Math.cos(ang) * dist, Math.sin(ang) * dist, elite, 0);
  }
}

export class BenchmarkSession {
  readonly requestedPreset: BenchmarkPresetChoice;
  readonly preset: QualityPreset;
  readonly presetLabel: string;
  readonly characterId: string;

  private readonly warmupMs = BENCHMARK_WARMUP_SECONDS * 1000;
  private readonly durationMs = BENCHMARK_DURATION_SECONDS * 1000;
  private readonly totalMs: number;
  private elapsedMs = 0;
  private inMeasure = false;
  private simElapsed = 0;
  private spawnTimer = 0;
  private abilityTimer = 0;
  private abilitySlot: 0 | 1 = 0;
  private liveEmitTimer = 0;
  private finished = false;

  private readonly frameTimes: number[] = [];
  private readonly cpuTimes: number[] = [];
  private readonly simTimes: number[] = [];
  private readonly liveDeltas: number[] = [];
  private readonly peaks: BenchmarkPeaks = emptyPeaks();

  constructor(choice: BenchmarkPresetChoice, characterId: string) {
    this.requestedPreset = choice;
    this.preset = choice === 'current' ? settingsStore.get().quality : choice;
    this.presetLabel = this.preset === 'auto' ? 'Auto (adaptive)' : QUALITY_PRESET_LABELS[this.preset];
    this.characterId = characterId;
    this.totalMs = this.warmupMs + this.durationMs;
  }

  get isFinished(): boolean {
    return this.finished;
  }

  /** Called at the top of a benchmark RAF tick before the frame runs. */
  beginFrame(rawFrameMs: number, game: Game): void {
    if (this.finished) return;
    const safeMs = Number.isFinite(rawFrameMs) && rawFrameMs > 0 ? rawFrameMs : BENCHMARK_TARGET_FRAME_MS;
    this.elapsedMs += safeMs;
    this.inMeasure = this.elapsedMs > this.warmupMs && this.elapsedMs <= this.totalMs;
    if (this.inMeasure) {
      // Normalize sub-60Hz refresh headroom to the 60 FPS target so 120/144Hz screens don't skew averages.
      const effectiveMs = Math.max(safeMs, BENCHMARK_TARGET_FRAME_MS);
      this.frameTimes.push(effectiveMs);
      this.liveDeltas.push(effectiveMs);
      if (this.liveDeltas.length > 30) this.liveDeltas.shift();
    } else if (this.elapsedMs <= this.warmupMs) {
      this.liveDeltas.push(Math.max(safeMs, BENCHMARK_TARGET_FRAME_MS));
      if (this.liveDeltas.length > 30) this.liveDeltas.shift();
    }
  }

  endFrame(cpuMs: number, game: Game): boolean {
    if (this.finished) return true;
    const w = game.world;
    if (this.inMeasure) {
      this.cpuTimes.push(Math.max(0, cpuMs));
      if (w.activeEnemyCount > this.peaks.enemies) this.peaks.enemies = w.activeEnemyCount;
      if (w.activeProjectileCount > this.peaks.projectiles) this.peaks.projectiles = w.activeProjectileCount;
      if (w.activeEnemyProjectileCount > this.peaks.enemyProjectiles) {
        this.peaks.enemyProjectiles = w.activeEnemyProjectileCount;
      }
      if (w.activeParticleCount > this.peaks.particles) this.peaks.particles = w.activeParticleCount;
      if (w.activeDamageNumberCount > this.peaks.damageNumbers) {
        this.peaks.damageNumbers = w.activeDamageNumberCount;
      }
      if (w.activeGemCount > this.peaks.gems) this.peaks.gems = w.activeGemCount;
    }

    this.liveEmitTimer -= BENCHMARK_TARGET_FRAME_MS / 1000;
    if (this.liveEmitTimer <= 0) {
      this.liveEmitTimer = 0.12;
      game.emitBenchmarkLive(this.buildLiveState(game));
    }

    if (this.elapsedMs >= this.totalMs) {
      this.finished = true;
      return true;
    }
    return false;
  }

  recordSimStep(ms: number): void {
    if (this.inMeasure) this.simTimes.push(ms);
  }

  /** Called once per fixed simulation step from Game.stepSimulation. */
  tickSimulation(game: Game, dt: number): void {
    const w = game.world;
    const p = w.player;
    p.invulnTimer = Math.max(p.invulnTimer, 1);
    if (p.hp < p.maxHp) p.hp = p.maxHp;
    p.pendingLevelUps = 0;
    p.pendingChests.length = 0;
    p.xp = 0;
    p.xpToNext = Number.MAX_SAFE_INTEGER;
    w.nextChestKills = Number.MAX_SAFE_INTEGER;
    this.tickScenario(game, dt);
  }

  private tickScenario(game: Game, dt: number): void {
    const w = game.world;
    const p = w.player;
    this.simElapsed += dt;

    // Autopilot orbit so the swarm chases and the camera keeps moving.
    const moveAngle = this.simElapsed * 0.9;
    game.input.setAutomatedMove(Math.cos(moveAngle), Math.sin(moveAngle) * 0.72);

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 0.2;
      this.topUpEnemies(game);
    }

    this.abilityTimer -= dt;
    if (this.abilityTimer <= 0) {
      this.abilityTimer = 1.1;
      if (!game.combat.triggerAbility(w, this.abilitySlot)) {
        game.combat.triggerAbility(w, this.abilitySlot === 0 ? 1 : 0);
      }
      this.abilitySlot = this.abilitySlot === 0 ? 1 : 0;
    }

    // Keep the hero centered inside the arena during the autopilot orbit.
    const maxX = w.map.halfWidth - 120;
    const maxY = w.map.halfHeight - 120;
    if (p.x < -maxX) p.x = -maxX;
    if (p.x > maxX) p.x = maxX;
    if (p.y < -maxY) p.y = -maxY;
    if (p.y > maxY) p.y = maxY;
  }

  private topUpEnemies(game: Game): void {
    const w = game.world;
    if (w.activeEnemyCount >= BENCHMARK_ENEMY_FLOOR) return;
    const p = w.player;
    const nonBoss = ENEMY_LIST.filter((arch) => !arch.boss);
    const room = Math.min(18, BENCHMARK_ENEMY_CAP - w.activeEnemyCount);
    const padX = w.map.halfWidth - 48;
    const padY = w.map.halfHeight - 48;
    const rng = w.rng.wave;
    for (let i = 0; i < room; i++) {
      const ang = rng.next() * Math.PI * 2;
      const dist = 220 + rng.next() * 130;
      const x = Math.max(-padX, Math.min(padX, p.x + Math.cos(ang) * dist));
      const y = Math.max(-padY, Math.min(padY, p.y + Math.sin(ang) * dist));
      const pick = benchmarkEnemyPick(Math.floor(rng.next() * 100), nonBoss);
      game.waves.spawnEnemy(w, pick, x, y, 'none', 0);
    }
  }

  private buildLiveState(game: Game): BenchmarkLiveState {
    const w = game.world;
    const rawProgress = Math.min(1, this.elapsedMs / this.totalMs);
    const liveMs = mean(this.liveDeltas);
    const recentSim = this.simTimes.length > 0 ? this.simTimes.slice(-30) : [];
    const stage: BenchmarkLiveState['stage'] = this.elapsedMs <= this.warmupMs ? 'warmup' : 'measure';
    return {
      presetLabel: this.presetLabel,
      stage,
      progress: rawProgress,
      elapsedSeconds: this.elapsedMs / 1000,
      remainingSeconds: Math.max(0, (this.totalMs - this.elapsedMs) / 1000),
      liveFps: liveMs > 0 ? Math.min(BENCHMARK_TARGET_FPS, 1000 / liveMs) : 0,
      enemies: w.activeEnemyCount,
      projectiles: w.activeProjectileCount,
      particles: w.activeParticleCount,
      simAvgMs: mean(recentSim),
    };
  }

  finish(game: Game): BenchmarkResult {
    const w = game.world;
    if (w.activeEnemyCount > this.peaks.enemies) this.peaks.enemies = w.activeEnemyCount;
    if (w.activeProjectileCount > this.peaks.projectiles) this.peaks.projectiles = w.activeProjectileCount;
    if (w.activeEnemyProjectileCount > this.peaks.enemyProjectiles) {
      this.peaks.enemyProjectiles = w.activeEnemyProjectileCount;
    }
    if (w.activeParticleCount > this.peaks.particles) this.peaks.particles = w.activeParticleCount;
    if (w.activeDamageNumberCount > this.peaks.damageNumbers) {
      this.peaks.damageNumbers = w.activeDamageNumberCount;
    }
    if (w.activeGemCount > this.peaks.gems) this.peaks.gems = w.activeGemCount;

    const metrics = computeBenchmarkMetrics(this.frameTimes, this.cpuTimes, this.simTimes);
    const { grade, verdict } = gradeBenchmark(metrics.avgFps, metrics.low1Fps, metrics.frames);
    const recommendation = recommendPreset(this.preset, metrics.avgFps, metrics.low1Fps, metrics.frames);
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const width = typeof window !== 'undefined' ? window.innerWidth : 0;
    const height = typeof window !== 'undefined' ? window.innerHeight : 0;
    const qualityTier = game.getQualityTier() ?? QUALITY_TIER[this.preset] ?? 1;

    this.finished = true;
    return {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: Date.now(),
      characterId: this.characterId,
      preset: this.preset,
      presetLabel: this.presetLabel,
      requestedPreset: this.requestedPreset,
      qualityTier,
      gpuParticles: w.gpuParticles,
      viewport: { width, height, dpr },
      durationSeconds: this.durationMs / 1000,
      metrics,
      peaks: { ...this.peaks },
      kills: w.kills,
      damageDealt: Math.round(w.damageDealt),
      score: scoreBenchmark(metrics),
      grade,
      verdict,
      recommendedPreset: recommendation.preset,
      recommendationNote: recommendation.note,
    };
  }
}
