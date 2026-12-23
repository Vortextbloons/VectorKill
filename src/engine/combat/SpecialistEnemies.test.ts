import { describe, expect, it, vi } from 'vitest';
import { ENEMY_ARCHETYPES } from '../../data/enemies';
import { PhysicsSystem } from '../PhysicsSystem';
import { WaveDirector } from '../WaveDirector';
import { World } from '../world/World';
import { CombatSystem } from './CombatSystem';

function encounter(id: keyof typeof ENEMY_ARCHETYPES) {
  const world = new World();
  world.reset('kensei');
  world.phase = 'PLAYING';
  const waves = new WaveDirector();
  const combat = new CombatSystem();
  const physics = new PhysicsSystem();
  const spawn = (kind: keyof typeof ENEMY_ARCHETYPES, x: number, y: number) =>
    waves.spawnEnemy(world, ENEMY_ARCHETYPES[kind], x, y, 'none')!;
  const enemy = spawn(id, 260, 0);
  enemy.aiTimer = 0;
  const tick = (frames: number, move = false) => {
    for (let i = 0; i < frames; i++) {
      if (move) {
        world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
        physics.updateEnemies(world, 1 / 60, {});
      }
      combat.updateEnemyAttacksAndTelegraphs(world, 1 / 60);
    }
  };
  return { world, enemy, spawn, tick, player: world.player };
}

describe('Specialist enemy counterplay', () => {
  it('spends the wave budget and applies the Monk cap within the same spawn beat', () => {
    const world = new World();
    world.reset('kensei');
    const waves = new WaveDirector();
    world.elapsedSeconds = 135;
    waves.credits = 12.5;
    const random = vi.spyOn(world.rng.wave, 'next').mockReturnValue(0.99999);
    try {
      waves.update(world, 0);
    } finally {
      random.mockRestore();
    }
    const living = world.enemies.slice(0, world.activeEnemyCount);
    expect(living.filter((e) => e.archetypeId === 'monk')).toHaveLength(1);
    expect(living.filter((e) => e.archetypeId === 'drummer')).toHaveLength(1);
    expect(waves.credits).toBe(0);
  });

  it('locks the rifle before firing and pierces enemies on both sides of the dodge', () => {
    const { spawn, player, tick } = encounter('deadeye');
    const first = spawn('swarmer', 140, 0);
    const second = spawn('swarmer', -80, 0);
    const safe = spawn('swarmer', 130, 65);
    tick(80);
    player.y = 110;
    tick(25);
    expect(player.hp).toBe(player.maxHp);
    expect(first.state).toBe('dying');
    expect(second.state).toBe('dying');
    expect(safe.hp).toBe(safe.maxHp);
  });

  it('fires six separate shots before rolling and reloading', () => {
    const { enemy, world, tick, player } = encounter('gunslinger');
    tick(44);
    expect(world.activeEnemyProjectileCount).toBe(1);
    player.y = 300;
    tick(44);
    expect(world.activeEnemyProjectileCount).toBe(6);
    expect(enemy.aiPhase).toBe('action');
    tick(20);
    expect(enemy.aiPhase).toBe('recover');
    tick(90);
    expect(enemy.aiPhase).toBe('recover');
  });

  it('cancels unreleased orbs when the caster dies', () => {
    const { world, tick, enemy, player } = encounter('orbweaver');
    tick(82);
    expect(world.activeEnemyProjectileCount).toBe(1);
    enemy.state = 'dying';
    player.y = 350;
    tick(65);
    expect(world.activeEnemyProjectileCount).toBe(1);
  });

  it('leaps over contact range and deals one landing hit, then stays vulnerable', () => {
    const { enemy, player, tick } = encounter('pouncer');
    tick(46, true);
    expect(enemy.z).toBeGreaterThan(45);
    expect(player.hp).toBe(player.maxHp);
    tick(30, true);
    expect(enemy.aiPhase).toBe('recover');
    expect(enemy.z).toBe(0);
    expect(player.hp).toBe(player.maxHp - enemy.damage);
    player.invulnTimer = 0;
    tick(25, true);
    expect(player.hp).toBe(player.maxHp - enemy.damage);
  });

  it('pulls toward the original location, allows dashing and cancels on death', () => {
    const { enemy, player, tick, spawn } = encounter('monk');
    const ally = spawn('swarmer', -95, 0);
    tick(1);
    player.x = 70;
    tick(4);
    expect(player.vx).toBeLessThan(0);
    expect(ally.vx).toBeGreaterThan(0);
    player.dashTimer = 0.1;
    player.vx = 0;
    tick(4);
    expect(player.vx).toBe(0);
    enemy.state = 'dying';
    tick(180);
    expect(player.hp).toBe(player.maxHp);
  });

  it('rallies nearby pursuers only, charges on beat four and expires', () => {
    const { enemy, spawn, tick } = encounter('drummer');
    const near = spawn('swarmer', 165, 0);
    const far = spawn('swarmer', -350, 0);
    enemy.attackIndex = 3;
    tick(45);
    expect(near.rallyTimer).toBeGreaterThan(1);
    expect(near.vx).toBeLessThan(-400);
    expect(far.rallyTimer).toBe(0);
    tick(140, true);
    expect(near.rallyTimer).toBe(0);
  });
});
