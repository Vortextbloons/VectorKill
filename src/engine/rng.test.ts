import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_RUN_SEED, GameRng, RngStream, stepMulberry32 } from './rng';
import { FIXED_DT, Game } from './Game';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Seeded gameplay RNG streams', () => {
  it('produces deterministic sequences per seed with independent combat/loot/wave/cosmetic streams', () => {
    const a = new GameRng(12345);
    const b = new GameRng(12345);
    const seqA = [a.combat.next(), a.combat.next(), a.loot.next(), a.wave.next(), a.cosmetic.next()];
    const seqB = [b.combat.next(), b.combat.next(), b.loot.next(), b.wave.next(), b.cosmetic.next()];
    expect(seqA).toEqual(seqB);

    // Advancing one stream must not perturb any other stream.
    const cleanCombat = new GameRng(12345);
    cleanCombat.combat.next();
    const expectedSecond = cleanCombat.combat.next();
    const mixed = new GameRng(12345);
    mixed.combat.next();
    for (let i = 0; i < 100; i++) mixed.loot.next();
    mixed.wave.next();
    mixed.cosmetic.next();
    expect(mixed.combat.next()).toBe(expectedSecond);

    const other = new GameRng(12346);
    expect(other.combat.next()).not.toBe(seqA[0]);
  });

  it('resets, snapshots and restores cursor state exactly', () => {
    const rng = new GameRng(DEFAULT_RUN_SEED);
    rng.combat.next();
    rng.loot.next();
    rng.wave.next();
    rng.cosmetic.next();
    const snap = rng.snapshot();
    const digest = rng.digest();
    const next = [rng.combat.next(), rng.loot.next(), rng.wave.next(), rng.cosmetic.next()];
    rng.restore(snap);
    expect(rng.digest()).toBe(digest);
    expect([rng.combat.next(), rng.loot.next(), rng.wave.next(), rng.cosmetic.next()]).toEqual(next);
    rng.reset(DEFAULT_RUN_SEED);
    expect(rng.digest()).toBe(new GameRng(DEFAULT_RUN_SEED).digest());
  });

  it('RngStream ranges/int/chance stay in bounds and are stable', () => {
    const s = new RngStream(99);
    for (let i = 0; i < 1000; i++) {
      const v = s.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const n = s.int(2, 5);
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThan(5);
    }
  });

  it('preserves the exact Mulberry32 sequence and state after allocation-free draws', () => {
    const stream = new RngStream(12345);
    const expected = [
      0.9797282677609473, 0.3067522644996643, 0.484205421525985, 0.817934412509203, 0.5094283693470061,
      0.34747186047025025,
    ];
    for (let i = 0; i < expected.length; i++) {
      expect(stream.next()).toBe(expected[i]);
    }
    expect(stream.getState()).toBe(-1895494665);

    let state = 424242;
    const parity = new RngStream(424242);
    for (let i = 0; i < 64; i++) {
      const step = stepMulberry32(state);
      state = step.state;
      expect(parity.next()).toBe(step.value);
      expect(parity.getState()).toBe(state);
    }

    const seeded = new GameRng(12345);
    const expectedDerived = [0.7376007284037769, 0.282964623067528, 0.49136227183043957, 0.9405891557689756];
    const actualDerived = [seeded.combat.next(), seeded.loot.next(), seeded.wave.next(), seeded.cosmetic.next()];
    for (let i = 0; i < expectedDerived.length; i++) {
      expect(actualDerived[i]).toBeCloseTo(expectedDerived[i]!, 12);
    }
  });

  it('reproduces gameplay runs from the same seed and diverges for another seed', () => {
    const simulate = (seed: number, pokeCosmetic = false) => {
      const game = new Game();
      game.startGame('kyoka', undefined, seed);
      const w = game.world;
      if (pokeCosmetic) {
        // Advance ONLY the cosmetic stream and emit cosmetic VFX; gameplay streams must not move.
        for (let i = 0; i < 500; i++) w.rng.cosmetic.next();
        w.addShake(8, 0, 1);
      }
      w.addMutation('twin_cadence');
      w.addItem('chain_spark');
      for (let i = 0; i < 60; i++) {
        const e = w.acquireEnemy();
        if (!e) break;
        e.archetypeId = 'swarmer';
        e.x = Math.cos(i) * 120;
        e.y = Math.sin(i) * 120;
        e.hp = e.maxHp = 40;
        e.state = 'alive';
        e.spawnDelay = 0;
      }
      w.spatialHash.rebuild(w.enemies, w.activeEnemyCount);
      for (let t = 0; t < 120; t++) {
        w.player.invulnTimer = 1;
        (game as unknown as { stepSimulation(dt: number): void }).stepSimulation(FIXED_DT);
        if (pokeCosmetic) {
          w.rng.cosmetic.next();
          w.spawnParticleBurst(0, 0, 12, 1, 0xffffff, 10, 30, 1, 2, 0.1, 0.2, 20, 'spark', true);
        }
        w.events.clear();
      }
      return {
        digest: w.rng.digest(),
        combat: w.rng.combat.getState(),
        loot: w.rng.loot.getState(),
        wave: w.rng.wave.getState(),
        kills: w.kills,
        damage: w.damageDealt,
        playerHp: w.player.hp,
        playerXp: w.player.xp,
        enemies: w.activeEnemyCount,
        enemyDigest: w.enemies
          .slice(0, w.activeEnemyCount)
          .reduce((h, e) => (Math.imul(h ^ e.id, 16777619) ^ Math.round(e.hp + e.x * 1000 + e.y * 31)) | 0, 0),
      };
    };
    const a = simulate(424242);
    const b = simulate(424242);
    expect(b).toEqual(a);
    const c = simulate(424243);
    expect(c.digest).not.toBe(a.digest);
    // Cosmetic-only draws (shakes, particles, render jitter) must not perturb gameplay outcomes.
    const cosmeticNoise = simulate(424242, true);
    expect(cosmeticNoise.combat).toBe(a.combat);
    expect(cosmeticNoise.loot).toBe(a.loot);
    expect(cosmeticNoise.wave).toBe(a.wave);
    expect(cosmeticNoise.kills).toBe(a.kills);
    expect(cosmeticNoise.damage).toBe(a.damage);
    expect(cosmeticNoise.playerHp).toBe(a.playerHp);
    expect(cosmeticNoise.playerXp).toBe(a.playerXp);
    expect(cosmeticNoise.enemies).toBe(a.enemies);
    expect(cosmeticNoise.enemyDigest).toBe(a.enemyDigest);
    // The cosmetic stream itself did diverge, proving the isolation check was meaningful.
    expect(cosmeticNoise.digest).not.toBe(a.digest);
  });

  it('gives ordinary runs and restarts fresh seeds while explicit seeded runs stay deterministic', () => {
    let nextSeed = 1000;
    vi.stubGlobal('crypto', {
      getRandomValues: (buf: Uint32Array) => {
        buf[0] = nextSeed++;
        return buf;
      },
    });
    const game = new Game();
    game.startGame('kensei');
    const first = game.world.rng.seed;
    expect(first).toBe(1000);

    game.startGame('kensei');
    expect(game.world.rng.seed).toBe(1001);
    game.restart();
    expect(game.world.rng.seed).toBe(1002);

    game.startGame('kensei', undefined, 424242);
    expect(game.world.rng.seed).toBe(424242);
    game.restart(424242);
    expect(game.world.rng.seed).toBe(424242);
    game.restart();
    expect(game.world.rng.seed).toBe(1003);
  });
});
