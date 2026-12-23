import { getEnemyArchetype } from '../data/enemies';
import { FIXED_DT, Game } from './Game';

export type BenchmarkCharacterId = 'kensei' | 'yumi' | 'raigo' | 'kyoka';

export interface BenchmarkScenarioConfig {
  id: string;
  character: BenchmarkCharacterId;
  seed: number;
  ticks: number;
  enemies: number;
  bruteEvery?: number;
  projectiles?: number;
  particles?: number;
  decals?: number;
  numbers?: number;
  mutations: readonly string[];
  items: readonly string[];
  abilityEveryTicks?: number;
  abilitySlots?: readonly (0 | 1)[];
  refillEnemiesTo?: number;
  chainBurstEveryTicks?: number;
  endRunAtTicks?: boolean;
}

export interface BenchmarkScenarioResult {
  id: string;
  character: BenchmarkCharacterId;
  seed: number;
  ticks: number;
  kills: number;
  damageDealt: number;
  elapsedSeconds: number;
  digest: number;
  peaks: {
    enemies: number;
    projectiles: number;
    enemyProjectiles: number;
    particles: number;
    damageNumbers: number;
    decals: number;
  };
  finite: boolean;
  wallMs: number;
  simSamplesMs: number[];
}

const STRESS_MUTATIONS = [
  'pinball_edge',
  'pinball_edge',
  'orbiting_edge',
  'orbiting_edge',
  'mark_of_ruin',
  'twin_cadence',
] as const;
const STRESS_ITEMS = [
  'chain_spark',
  'chain_spark',
  'crimson_needle',
  'static_anklet',
  'shatter_gauntlet',
  'reapers_bell',
  'seismic_anvil',
  'twin_mirror',
  'cracked_lens',
  'cracked_lens',
  'quicksilver_charm',
  'quicksilver_charm',
] as const;

/** Seeded, repeatable gameplay scenarios used by both correctness and perf suites. */
export const BENCHMARK_SCENARIOS: readonly BenchmarkScenarioConfig[] = [
  {
    id: 'dense-late',
    character: 'kensei',
    seed: 0x2002,
    ticks: 180,
    enemies: 220,
    bruteEvery: 15,
    mutations: STRESS_MUTATIONS,
    items: STRESS_ITEMS,
    abilityEveryTicks: 240,
    abilitySlots: [1],
    refillEnemiesTo: 220,
  },
  {
    id: 'projectile-heavy',
    character: 'yumi',
    seed: 0x3003,
    ticks: 180,
    enemies: 110,
    bruteEvery: 15,
    projectiles: 240,
    mutations: STRESS_MUTATIONS,
    items: STRESS_ITEMS,
    abilityEveryTicks: 300,
    abilitySlots: [1],
    refillEnemiesTo: 110,
  },
  {
    id: 'raigo-launch',
    character: 'raigo',
    seed: 0xc3520,
    ticks: 180,
    enemies: 180,
    bruteEvery: 15,
    mutations: [
      'wrecking_ball',
      'wrecking_ball',
      'ricochet_maul',
      'ricochet_maul',
      'hangfire',
      'reverse_thrust',
      'twin_cadence',
    ],
    items: STRESS_ITEMS,
    abilityEveryTicks: 120,
    abilitySlots: [0],
    refillEnemiesTo: 180,
  },
  {
    id: 'kyoka-lenses',
    character: 'kyoka',
    seed: 0xb2420,
    ticks: 180,
    enemies: 140,
    bruteEvery: 15,
    mutations: [
      'tri_chamber_volley',
      'tri_chamber_volley',
      'overclocked_spool',
      'overclocked_spool',
      'mirror_orbit',
      'mirror_orbit',
      'kaleidoscope_gate',
      'twin_cadence',
    ],
    items: STRESS_ITEMS,
    abilityEveryTicks: 0,
    refillEnemiesTo: 140,
  },
  {
    id: 'chain-storm',
    character: 'kensei',
    seed: 0x1a2b3c,
    ticks: 180,
    enemies: 220,
    bruteEvery: 15,
    mutations: ['mark_of_ruin', 'twin_cadence', 'pinball_edge', 'pinball_edge'],
    items: [
      'chain_spark',
      'chain_spark',
      'cracked_lens',
      'cracked_lens',
      'static_anklet',
      'shatter_gauntlet',
      'reapers_bell',
      'twin_mirror',
    ],
    abilityEveryTicks: 180,
    abilitySlots: [1],
    refillEnemiesTo: 220,
  },
  {
    id: 'particle-decal-heavy',
    character: 'kensei',
    seed: 0x4004,
    ticks: 180,
    enemies: 70,
    bruteEvery: 15,
    particles: 330,
    decals: 96,
    numbers: 60,
    mutations: STRESS_MUTATIONS,
    items: STRESS_ITEMS,
    abilityEveryTicks: 240,
    abilitySlots: [1],
    refillEnemiesTo: 70,
  },
  {
    id: 'endurance-long-run',
    character: 'kensei',
    seed: 0x2b3c4d,
    ticks: 3600,
    enemies: 260,
    bruteEvery: 15,
    projectiles: 60,
    particles: 120,
    decals: 24,
    numbers: 20,
    mutations: STRESS_MUTATIONS,
    items: STRESS_ITEMS,
    abilityEveryTicks: 180,
    abilitySlots: [1],
    refillEnemiesTo: 260,
  },
] as const;

export function getBenchmarkScenario(id: string): BenchmarkScenarioConfig {
  const found = BENCHMARK_SCENARIOS.find((s) => s.id === id);
  if (!found) throw new Error(`Unknown benchmark scenario: ${id}`);
  return found;
}

function spawnRingEnemies(
  game: Game,
  count: number,
  bruteEvery: number,
  radiusMin: number,
  radiusMax: number,
  seedOffset = 0,
): void {
  const w = game.world;
  const swarmer = getEnemyArchetype('swarmer');
  const brute = getEnemyArchetype('brute');
  for (let i = 0; i < count; i++) {
    const ang = (i / Math.max(1, count)) * Math.PI * 2 * 5 + seedOffset;
    const dist = radiusMin + (i % 20) * ((radiusMax - radiusMin) / 20);
    game.waves.spawnEnemy(
      w,
      bruteEvery > 0 && i % bruteEvery === 0 ? brute : swarmer,
      Math.cos(ang) * dist,
      Math.sin(ang) * dist,
      i === 0 ? 'explosive' : 'none',
      0,
    );
  }
  w.spatialHash.rebuild(w.enemies, w.activeEnemyCount);
}

function topUpProjectiles(game: Game, target: number): void {
  const w = game.world;
  if (target <= 0 || w.activeProjectileCount >= target) return;
  const p = w.player;
  const stats = w.computedWeaponStats;
  for (let i = w.activeProjectileCount; i < target; i++) {
    const proj = w.acquireProjectile();
    if (!proj) break;
    const ang = (i * 2.399963) % (Math.PI * 2);
    proj.kind = 'arrow';
    proj.x = p.x + Math.cos(ang) * 40;
    proj.y = p.y + Math.sin(ang) * 40;
    proj.z = 24;
    proj.startX = proj.x;
    proj.startY = proj.y;
    proj.angle = ang;
    proj.baseAngle = ang;
    proj.speed = stats.projectileSpeed;
    proj.vx = Math.cos(ang) * proj.speed;
    proj.vy = Math.sin(ang) * proj.speed;
    proj.scale = 1;
    proj.radius = 18;
    proj.collisionScale = 0.9;
    proj.trailInterval = 0.02;
    proj.arcWidth = 0.4;
    proj.damage = stats.damage * 0.6;
    proj.critChance = stats.critChance;
    proj.critMultiplier = stats.critMultiplier;
    proj.knockbackXY = 80;
    proj.knockbackZ = 20;
    proj.pierceLeft = 1;
    proj.maxLife = 0.7;
    proj.life = 0.7;
    proj.color = 0x38bdf8;
    proj.coreColor = 0xffffff;
    proj.alpha = 1;
    proj.procCoeff = 0.25;
    proj.attackId = p.attackCounter;
    proj.hitCount = 0;
    proj.trailCount = 0;
    proj.trailStart = 0;
    proj.trailTimer = 0;
  }
}

function topUpParticles(game: Game, target: number): void {
  const w = game.world;
  if (target <= 0 || w.activeParticleCount >= target) return;
  const p = w.player;
  let need = target - w.activeParticleCount;
  let burst = 0;
  while (need > 0 && burst++ < 64) {
    const count = Math.min(need, 18);
    const ang = w.rng.cosmetic.next() * Math.PI * 2;
    const dist = 40 + w.rng.cosmetic.next() * 220;
    w.spawnParticleBurst(
      p.x + Math.cos(ang) * dist,
      p.y + Math.sin(ang) * dist,
      20,
      count,
      burst % 3 === 0 ? 0x38bdf8 : burst % 3 === 1 ? 0xfbbf24 : 0xe879f9,
      70,
      240,
      1.5,
      4.5,
      0.16,
      0.36,
      80,
      burst % 2 === 0 ? 'spark' : 'shard',
      true,
    );
    need = target - w.activeParticleCount;
  }
}

function topUpDecals(game: Game, target: number): void {
  const w = game.world;
  if (target <= 0 || w.activeDecalCount >= target) return;
  const p = w.player;
  let added = 0;
  while (w.activeDecalCount < target && added < 16) {
    const ang = w.rng.cosmetic.next() * Math.PI * 2;
    const dist = 60 + w.rng.cosmetic.next() * 260;
    w.spawnDecal(p.x + Math.cos(ang) * dist, p.y + Math.sin(ang) * dist, 36, 0x2a1a10, 'scorch', 9, 0.4);
    added++;
  }
}

function topUpNumbers(game: Game, target: number): void {
  const w = game.world;
  if (target <= 0 || w.activeDamageNumberCount >= target) return;
  const p = w.player;
  for (let i = w.activeDamageNumberCount; i < target; i++) {
    const e = w.enemies[i % Math.max(1, w.activeEnemyCount)];
    w.acquireDamageNumber(
      e ? e.x : p.x + 30,
      e ? e.y : p.y + 20,
      30,
      12 + (i % 9) * 7,
      i % 5 === 0,
      false,
      false,
      i % 3,
      e?.id ?? 0,
    );
  }
}

/** Runs one seeded scenario and returns both correctness invariants and raw timing samples. */
export function runBenchmarkScenario(
  config: BenchmarkScenarioConfig,
  ticksOverride?: number,
  onProgress?: (tick: number) => void,
): BenchmarkScenarioResult {
  const game = new Game();
  const w = game.world;
  game.startGame(config.character, undefined, config.seed);
  for (const id of config.mutations) w.addMutation(id);
  for (const id of config.items) w.addItem(id);

  spawnRingEnemies(game, config.enemies, config.bruteEvery ?? 0, 80, 440);
  const ticks = ticksOverride ?? config.ticks;
  const simSamplesMs: number[] = [];
  const peaks = {
    enemies: w.activeEnemyCount,
    projectiles: 0,
    enemyProjectiles: 0,
    particles: 0,
    damageNumbers: 0,
    decals: 0,
  };
  const waveRng = w.rng.wave;
  const abilitySlots = config.abilitySlots ?? [0, 1];
  const refillTo = config.refillEnemiesTo ?? 0;
  const swarmer = getEnemyArchetype('swarmer');
  const finiteBefore = () =>
    Number.isFinite(w.player.x) &&
    Number.isFinite(w.player.y) &&
    Number.isFinite(w.damageDealt) &&
    Number.isFinite(w.kills);
  let finite = finiteBefore();

  for (let t = 0; t < ticks; t++) {
    w.player.invulnTimer = 1;
    if (w.player.hp < w.player.maxHp) w.player.hp = w.player.maxHp;
    w.player.pendingLevelUps = 0;
    w.player.pendingChests.length = 0;

    if (config.refillEnemiesTo && w.activeEnemyCount < refillTo) {
      for (let k = 0; k < 20; k++) {
        const ang = waveRng.next() * Math.PI * 2;
        game.waves.spawnEnemy(w, swarmer, Math.cos(ang) * 260, Math.sin(ang) * 260, 'none', 0);
      }
    }
    topUpProjectiles(game, config.projectiles ?? 0);
    topUpParticles(game, config.particles ?? 0);
    topUpDecals(game, config.decals ?? 0);

    const abilityEvery = config.abilityEveryTicks ?? 0;
    if (abilityEvery > 0 && t % abilityEvery === 0) {
      for (const slot of abilitySlots) {
        if (!game.combat.triggerAbility(w, slot)) {
          const ab = w.player.abilities[slot];
          if (ab) {
            ab.charges = 1;
            ab.cooldownLeft = 0;
            game.combat.triggerAbility(w, slot);
          }
        }
      }
    }

    const chainEvery = config.chainBurstEveryTicks ?? 0;
    if (chainEvery > 0 && t % chainEvery === 0) {
      const target = w.enemies[0];
      const cx = target ? target.x : 0;
      const cy = target ? target.y : 0;
      game.combat.damage.chainLightning(w, cx, cy, 24, -1, Math.max(18, w.computedWeaponStats.damage * 1.4), 8, 1, 0);
    }

    topUpNumbers(game, config.numbers ?? 0);

    const t0 = performance.now();
    (game as unknown as { stepSimulation(dt: number): void }).stepSimulation(FIXED_DT);
    simSamplesMs.push(performance.now() - t0);
    w.events.clear();

    if (w.activeEnemyCount > peaks.enemies) peaks.enemies = w.activeEnemyCount;
    if (w.activeProjectileCount > peaks.projectiles) peaks.projectiles = w.activeProjectileCount;
    if (w.activeEnemyProjectileCount > peaks.enemyProjectiles) peaks.enemyProjectiles = w.activeEnemyProjectileCount;
    if (w.activeParticleCount > peaks.particles) peaks.particles = w.activeParticleCount;
    if (w.activeDamageNumberCount > peaks.damageNumbers) peaks.damageNumbers = w.activeDamageNumberCount;
    if (w.activeDecalCount > peaks.decals) peaks.decals = w.activeDecalCount;

    // Cheap finite guard across hot simulation state.
    if (!Number.isFinite(w.player.x + w.player.y + w.player.hp + w.damageDealt)) finite = false;
    if (w.enemies[0] && !Number.isFinite(w.enemies[0].x + w.enemies[0].y + w.enemies[0].hp)) finite = false;

    if (config.endRunAtTicks && w.phase !== 'PLAYING') break;
    if (onProgress && t % 300 === 0) onProgress(t);
  }

  const digest = (w.rng.digest() ^ Math.round((w.kills * 2654435761 + w.damageDealt * 97) | 0)) | 0;
  return {
    id: config.id,
    character: config.character,
    seed: config.seed,
    ticks,
    kills: w.kills,
    damageDealt: w.damageDealt,
    elapsedSeconds: w.elapsedSeconds,
    digest,
    peaks,
    finite,
    wallMs: simSamplesMs.reduce((a, b) => a + b, 0),
    simSamplesMs,
  };
}

export function percentile(samples: readonly number[], p: number): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[idx]!;
}
