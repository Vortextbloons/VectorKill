import { describe, expect, it } from 'vitest';
import { getEnemyArchetype } from '../data/enemies';
import { Game, FIXED_DT } from './Game';

describe('Late-game stress profile', () => {
  it('simulates heavy wave load (280 enemies, maxed upgrades, statuses, chain lightning) cleanly', () => {
    const game = new Game();
    const w = game.world;
    game.startGame('kensei');

    // Fully upgraded late-game build
    w.addMutation('pinball_edge');
    w.addMutation('pinball_edge');
    w.addMutation('orbiting_edge');
    w.addMutation('orbiting_edge');
    w.addMutation('mark_of_ruin');
    w.addMutation('twin_cadence');
    w.addItem('chain_spark');
    w.addItem('chain_spark');
    w.addItem('crimson_needle');
    w.addItem('static_anklet');
    w.addItem('shatter_gauntlet');
    w.addItem('reapers_bell');
    w.addItem('seismic_anvil');
    w.addItem('twin_mirror');
    w.addItem('cracked_lens');
    w.addItem('cracked_lens');
    w.addItem('quicksilver_charm');
    w.addItem('quicksilver_charm');

    // Populate dense swarm around player
    const swarmer = getEnemyArchetype('swarmer');
    const brute = getEnemyArchetype('brute');
    for (let i = 0; i < 280; i++) {
      const ang = (i / 280) * Math.PI * 2 * 5;
      const dist = 80 + (i % 20) * 18;
      game.waves.spawnEnemy(
        w,
        i % 15 === 0 ? brute : swarmer,
        Math.cos(ang) * dist,
        Math.sin(ang) * dist,
        i === 0 ? 'explosive' : 'none',
        0,
      );
    }

    const ticks = 180; // 3 seconds of intense late-game combat at 60Hz
    const frameTimes: number[] = [];
    let maxEnemies = 0;
    let maxProjectiles = 0;
    let maxParticles = 0;

    for (let t = 0; t < ticks; t++) {
      w.player.invulnTimer = 1; // keep run alive through stress test
      if (t % 30 === 0) game.combat.triggerAbility(w, 1);

      const t0 = performance.now();
      (game as unknown as { stepSimulation(dt: number): void }).stepSimulation(FIXED_DT);
      const dtMs = performance.now() - t0;
      frameTimes.push(dtMs);

      if (w.activeEnemyCount > maxEnemies) maxEnemies = w.activeEnemyCount;
      if (w.activeProjectileCount > maxProjectiles) maxProjectiles = w.activeProjectileCount;
      if (w.activeParticleCount > maxParticles) maxParticles = w.activeParticleCount;

      // Keep population topped up during stress window
      if (w.activeEnemyCount < 200) {
        for (let k = 0; k < 20; k++) {
          const ang = Math.random() * Math.PI * 2;
          game.waves.spawnEnemy(w, swarmer, Math.cos(ang) * 260, Math.sin(ang) * 260, 'none', 0);
        }
      }
      w.events.clear();
    }

    frameTimes.sort((a, b) => a - b);
    const avg = frameTimes.reduce((s, v) => s + v, 0) / frameTimes.length;
    const p95 = frameTimes[Math.floor(frameTimes.length * 0.95)]!;
    const max = frameTimes[frameTimes.length - 1]!;

    console.log(
      `[stressProfile] ticks=${ticks} avg=${avg.toFixed(3)}ms p95=${p95.toFixed(3)}ms max=${max.toFixed(3)}ms | peaks: enemies=${maxEnemies} proj=${maxProjectiles} particles=${maxParticles} kills=${w.kills}`,
    );

    // Simulation step should stay comfortably inside the 16.6ms 60Hz frame budget (even with rendering headroom)
    expect(p95).toBeLessThan(12);
    expect(Number.isFinite(w.damageDealt)).toBe(true);
  });
});
