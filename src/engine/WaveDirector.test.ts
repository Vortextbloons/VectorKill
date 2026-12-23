import { describe, expect, it } from 'vitest';
import { BOSS_LIST, ENEMY_ARCHETYPES, getEnemyArchetype } from '../data/enemies';
import { CombatSystem } from './combat/CombatSystem';
import { FIXED_DT, Game } from './Game';
import {
  BURST_DURATION,
  bossDamageMultiplier,
  bossHpMultiplier,
  creditsPerSecond,
  enemyDamageMultiplier,
  enemyHpMultiplier,
  enemySpeedMultiplier,
  getEnemyLevel,
  getWavePhase,
  HP_MULT_CAP,
  LEVEL_PRESSURE_CAP,
  levelPressureMinutes,
  LULL_DURATION,
  timePressureMinutes,
  WaveDirector,
} from './WaveDirector';
import { World } from './world/World';

describe('WaveDirector credit rate, rhythm, and scaling caps', () => {
  it('ramps spawn income with time and gives player levels a capped influence', () => {
    expect(creditsPerSecond(0)).toBe(1.5);
    expect(creditsPerSecond(120)).toBeGreaterThan(creditsPerSecond(60));
    expect(creditsPerSecond(120, 8)).toBeGreaterThan(creditsPerSecond(120, 1));
    expect(creditsPerSecond(120, 50)).toBe(creditsPerSecond(120, 30));
    expect(creditsPerSecond(120, 21)).toBeGreaterThan(creditsPerSecond(120, 1));
  });

  it('alternates 3s lull and 9s burst rhythm', () => {
    expect(LULL_DURATION).toBe(3);
    expect(BURST_DURATION).toBe(9);
    expect(getWavePhase(0)).toBe('lull');
    expect(getWavePhase(2.9)).toBe('lull');
    expect(getWavePhase(3.1)).toBe('burst');
    expect(getWavePhase(11.9)).toBe('burst');
    expect(getWavePhase(12.2)).toBe('lull');
  });

  it('scales HP and displayed enemy level while capping speed and damage', () => {
    expect(enemyHpMultiplier(0)).toBe(1);
    expect(enemyHpMultiplier(120, 7)).toBeGreaterThan(enemyHpMultiplier(120, 1));
    expect(getEnemyLevel(120, 7)).toBeGreaterThan(getEnemyLevel(120, 1));
    expect(enemySpeedMultiplier(0)).toBe(1);
    expect(enemySpeedMultiplier(3600)).toBe(1.5);
    expect(enemyDamageMultiplier(120)).toBeGreaterThan(1);
    expect(enemyDamageMultiplier(3600)).toBe(3);
  });

  it('scales time and player level on separate axes, with level-ups driving difficulty faster', () => {
    expect(timePressureMinutes(600)).toBeCloseTo(6.5, 6);
    expect(levelPressureMinutes(6)).toBeCloseTo(1.75, 6);
    expect(levelPressureMinutes(40)).toBe(LEVEL_PRESSURE_CAP);
    expect(enemyHpMultiplier(0, 6)).toBeCloseTo(Math.pow(1.3, 1.75), 6);
    expect(enemyHpMultiplier(0, 10)).toBeGreaterThan(enemyHpMultiplier(0, 6) * 1.3);
    // At the same real-time minute, a leveled player faces tougher enemies than before.
    expect(enemyHpMultiplier(120, 7)).toBeCloseTo(Math.pow(1.3, 1.3 + 2.1), 6);
  });

  it('compounds HP, damage, speed, and spawn income exponentially per pressure-minute', () => {
    // Time axis: 65% of old clock speed, so 10 real minutes = 6.5 pressure-minutes.
    expect(enemyHpMultiplier(600)).toBeCloseTo(Math.pow(1.3, 6.5), 6);
    expect(enemyHpMultiplier(1200)).toBeCloseTo(Math.pow(1.3, 13), 6);
    expect(enemyHpMultiplier(36000 * 24)).toBe(HP_MULT_CAP); // overflow guard stays finite
    // Damage and speed compound too, until their raised caps.
    expect(enemyDamageMultiplier(600)).toBeCloseTo(Math.pow(1.1, 6.5), 6);
    expect(enemySpeedMultiplier(600)).toBeGreaterThan(enemySpeedMultiplier(300));
    // Spawn income compounds on top of its linear base.
    expect(creditsPerSecond(600)).toBeCloseTo((1.5 + 6.5 * 1.3) * Math.pow(1.15, 6.5), 6);
    expect(creditsPerSecond(600) / creditsPerSecond(300)).toBeGreaterThan(2.5);
  });

  it('uses the doubled base damage for contact and projectile hits at spawn', () => {
    const waves = new WaveDirector();
    const world = new World();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.elapsedSeconds = 0;
    const combat = new CombatSystem();

    const swarmer = waves.spawnEnemy(world, ENEMY_ARCHETYPES.swarmer, world.player.x, world.player.y, 'none')!;
    expect(swarmer.damage).toBe(16);
    combat.updateEnemyAttacksAndTelegraphs(world, 1 / 60);
    expect(world.player.hp).toBe(world.player.maxHp - 16);

    const brute = waves.spawnEnemy(world, ENEMY_ARCHETYPES.brute, -300, 0, 'none')!;
    expect(brute.damage).toBe(46);

    const fanweaver = waves.spawnEnemy(world, ENEMY_ARCHETYPES.fanweaver, 320, 0, 'none')!;
    fanweaver.aiTimer = 0;
    combat.updateEnemyAttacksAndTelegraphs(world, 0.01);
    combat.updateEnemyAttacksAndTelegraphs(world, 0.9);
    expect(world.enemyProjectiles[0]!.damage).toBe(18);
  });
});

describe('Boss and elite encounters', () => {
  it('requires both early gates, falls back to time alone, and never overlaps bosses', () => {
    const waves = new WaveDirector();
    const world = new World();
    world.reset('kensei');
    waves.reset();
    const [first, second] = BOSS_LIST;
    const early = first!.boss!;
    const late = second!.boss!;
    world.elapsedSeconds = early.earliestSeconds - 1;
    world.player.level = early.playerLevel;
    waves.update(world, 0);
    expect(waves.activeBoss).toBeNull();
    world.elapsedSeconds = early.earliestSeconds;
    world.player.level = early.playerLevel - 1;
    waves.update(world, 0);
    expect(waves.activeBoss).toBeNull();
    world.player.level = early.playerLevel;
    waves.update(world, 0);
    const boss = waves.activeBoss!;
    expect(boss.archetypeId).toBe(first!.id);
    world.elapsedSeconds = late.fallbackSeconds;
    world.player.level = 1;
    waves.update(world, 0);
    expect(waves.activeBoss).toBe(boss);
    boss.state = 'dying';
    waves.update(world, 0);
    expect(waves.activeBoss).toBeNull();
    world.elapsedSeconds += 18;
    waves.update(world, 0);
    expect(waves.activeBoss?.archetypeId).toBe(second!.id);
    expect(waves.nextBoss).toBeUndefined();
    waves.reset();
    expect(waves.activeBoss).toBeNull();
    expect(waves.nextBoss).toBe(first);
  });

  it('changes boss behavior at health thresholds and resolves each warning just once', () => {
    const waves = new WaveDirector();
    const world = new World();
    world.reset('kensei');
    world.phase = 'PLAYING';
    const combat = new CombatSystem();
    const tick = (frames: number) => {
      for (let i = 0; i < frames; i++) combat.updateEnemyAttacksAndTelegraphs(world, 1 / 60);
    };
    const arch = getEnemyArchetype('iron_magistrate');
    const boss = waves.spawnEnemy(world, arch, 270, 0, 'none')!;
    boss.hp = boss.maxHp * 0.6;
    tick(1);
    expect(boss.bossPhase).toBe(1);
    tick(52);
    expect(boss.aiPhase).toBe('windup');
    expect(world.activeTelegraphCount).toBe(5);
    expect(world.telegraphs[2]?.x).toBe(0);

    const startingHp = world.player.hp;
    world.player.y = 300;
    tick(36);
    expect(world.player.hp).toBe(startingHp);
    world.player.y = 0;
    tick(44);
    expect(world.player.hp).toBe(startingHp - boss.damage);
    expect(world.telegraphs.find((tg) => tg.active && tg.x === 0)?.damage).toBe(0);
  });

  it('fires a spread from Fanweavers and lets players circle or wait out a Warded shield', () => {
    const waves = new WaveDirector();
    const world = new World();
    world.reset('kensei');
    const combat = new CombatSystem();
    const caster = waves.spawnEnemy(world, ENEMY_ARCHETYPES.fanweaver, 320, 0, 'none')!;
    caster.aiTimer = 0;
    combat.updateEnemyAttacksAndTelegraphs(world, 0.01);
    expect(world.activeEnemyProjectileCount).toBe(0);
    combat.updateEnemyAttacksAndTelegraphs(world, 0.9);
    expect(world.activeEnemyProjectileCount).toBe(3);
    expect(world.enemyProjectiles[0]!.vy * world.enemyProjectiles[2]!.vy).toBeLessThan(0);

    expect(caster.displacementResist).toBeCloseTo(0.3, 5); // fanweaver base resist
    const guard = waves.spawnEnemy(world, ENEMY_ARCHETYPES.brute, -300, 0, 'warded')!;
    expect(guard.displacementResist).toBeCloseTo(0.92, 5); // elite brute: 0.68 + 0.35, capped
    const hit = (dirX: number) =>
      combat.damage.applyDamage(world, {
        source: 'ability',
        target: guard,
        baseDamage: 20,
        dirX,
        dirY: 0,
        fromPlayer: true,
        canCrit: false,
        applyTargetModifiers: true,
        applySourceModifiers: false,
        triggerOnHitHooks: false,
        triggerOnKillHooks: false,
        triggerPassiveHit: false,
        showDamageNumber: false,
      }).finalDamage;
    expect(hit(-1)).toBe(7);
    expect(hit(1)).toBe(20);
    guard.modifierTimer = 0.8;
    expect(hit(-1)).toBe(20);
  });

  it('layers extra exponential HP and damage onto bosses, growing the later the boss arrives', () => {
    const waves = new WaveDirector();
    const world = new World();
    world.reset('kensei');
    world.elapsedSeconds = 150;
    world.player.level = 6;

    const arch = getEnemyArchetype('iron_magistrate');
    const boss = waves.spawnEnemy(world, arch, 270, 0, 'none')!;
    expect(bossHpMultiplier(150, 6)).toBeGreaterThan(1.9);
    expect(bossHpMultiplier(330, 10)).toBeGreaterThan(bossHpMultiplier(150, 6));
    expect(boss.maxHp).toBe(Math.round(arch.maxHp * enemyHpMultiplier(150, 6) * bossHpMultiplier(150, 6)));
    expect(boss.damage).toBe(Math.round(arch.damage * enemyDamageMultiplier(150, 6) * bossDamageMultiplier(150, 6)));
    expect(boss.damage).toBeGreaterThan(arch.damage * 1.5);
  });

  it('makes elites measurably tougher than their base archetype', () => {
    const waves = new WaveDirector();
    const world = new World();
    world.reset('kensei');
    world.elapsedSeconds = 0;

    const normal = waves.spawnEnemy(world, ENEMY_ARCHETYPES.brute, -300, 0, 'none')!;
    const warded = waves.spawnEnemy(world, ENEMY_ARCHETYPES.brute, -260, 0, 'warded')!;
    expect(warded.maxHp / normal.maxHp).toBeCloseTo(2.3, 1);
    expect(warded.damage / normal.damage).toBeCloseTo(1.35, 1);
  });

  it('runs the scheduled encounters through the game loop and publishes their phases to the HUD', () => {
    const game = new Game();
    game.startGame('kensei');
    const world = game.world;
    const step = (game as unknown as { stepSimulation(dt: number): void }).stepSimulation.bind(game);
    world.elapsedSeconds = 195;
    step(FIXED_DT);
    const first = game.waves.activeBoss!;
    expect(game.buildSnapshot().boss).toMatchObject({ name: 'Iron Magistrate', phase: 1, arriving: true });
    first.state = 'dying';
    step(FIXED_DT);
    world.elapsedSeconds = 390;
    step(FIXED_DT);
    const regent = game.waves.activeBoss!;
    expect(regent.archetypeId).toBe('storm_regent');

    regent.spawnDelay = 0;
    regent.x = world.player.x + 300;
    regent.y = world.player.y;
    regent.hp = regent.maxHp * 0.6;
    world.player.weaponCooldownTimer = 60;
    for (let i = 0; i < 111; i++) step(FIXED_DT);

    expect(game.buildSnapshot().boss).toMatchObject({ name: 'Storm Regent', phase: 2, phaseName: 'Thunderhead' });
    const color = getEnemyArchetype(regent.archetypeId).appearance.accentColor;
    expect(world.enemyProjectiles.filter((projectile) => projectile.active && projectile.color === color)).toHaveLength(
      12,
    );
  });
});
