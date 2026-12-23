import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHIMERA_PROC_ICD, SPLIT_REED_ECHO_COUNT, SPLIT_REED_ECHO_DURATION } from '../../data/items';
import { World } from '../world/World';
import { CombatSystem } from './CombatSystem';

function spawnEnemy(world: World, x: number, y: number, hp = 10000) {
  const e = world.acquireEnemy()!;
  e.archetypeId = 'swarmer';
  e.x = x;
  e.y = y;
  e.z = 0;
  e.vx = 0;
  e.vy = 0;
  e.vz = 0;
  e.hp = hp;
  e.maxHp = hp;
  e.radius = 15;
  e.displacementResist = 0;
  e.isElite = false;
  e.eliteModifier = 'none';
  e.state = 'alive';
  e.spawnDelay = 0;
  return e;
}

describe('Proc synergy items', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Split-Reed Whistle fractures high-damage or critical hits into 3 timed echoes with stack scaling', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addItem('split_reed_whistle');
    const enemy = spawnEnemy(world, 80, 0);
    const proj = world.acquireProjectile()!;
    const base = world.computedWeaponStats.damage;
    proj.damage = base;

    // Ordinary hit under the 150% threshold does not fracture.
    combat.hooks.runOnHit(world, proj, enemy, 0, base, { xy: 0, z: 0 });
    expect(world.activeMicroEchoCount).toBe(0);

    // Critical hit fractures into 3 echoes at 25% of the hit damage each.
    combat.hooks.runOnHit(world, proj, enemy, 1, base * 2, { xy: 0, z: 0 });
    expect(world.activeMicroEchoCount).toBe(SPLIT_REED_ECHO_COUNT);
    for (let i = 0; i < SPLIT_REED_ECHO_COUNT; i++) {
      expect(world.microEchoes[i]!.damage).toBeCloseTo(base * 2 * 0.25, 4);
    }

    // 0.15s cadence across 0.45s: none fire before the first tick, then one per tick.
    const hp0 = enemy.hp;
    combat.updateItemEntities(world, SPLIT_REED_ECHO_DURATION / 3 - 0.01);
    expect(world.activeMicroEchoCount).toBe(3);
    expect(enemy.hp).toBe(hp0);

    combat.updateItemEntities(world, 0.02);
    expect(world.activeMicroEchoCount).toBe(2);
    const hp1 = enemy.hp;
    expect(hp1).toBeLessThan(hp0);

    combat.updateItemEntities(world, SPLIT_REED_ECHO_DURATION / 3);
    expect(world.activeMicroEchoCount).toBe(1);
    const hp2 = enemy.hp;
    expect(hp2).toBeLessThan(hp1);

    combat.updateItemEntities(world, SPLIT_REED_ECHO_DURATION / 3);
    expect(world.activeMicroEchoCount).toBe(0);
    expect(enemy.hp).toBeLessThan(hp2);

    // Second stack raises each echo to 40% of the triggering hit.
    world.addItem('split_reed_whistle');
    combat.hooks.runOnHit(world, proj, enemy, 1, base * 2, { xy: 0, z: 0 });
    expect(world.activeMicroEchoCount).toBe(SPLIT_REED_ECHO_COUNT);
    expect(world.microEchoes[0]!.damage).toBeCloseTo(base * 2 * 0.4, 4);
  });

  it('Split-Reed Whistle echoes roll their own on-hit procs', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addItem('split_reed_whistle');
    world.addItem('crimson_needle');
    const enemy = spawnEnemy(world, 80, 0);
    const proj = world.acquireProjectile()!;
    const base = world.computedWeaponStats.damage;
    proj.damage = base;

    combat.hooks.runOnHit(world, proj, enemy, 1, base * 2, { xy: 0, z: 0 });
    const bleedBefore = enemy.bleedStacks;
    expect(bleedBefore).toBeGreaterThan(0);

    combat.updateItemEntities(world, SPLIT_REED_ECHO_DURATION + 0.05);
    expect(world.activeMicroEchoCount).toBe(0);
    expect(enemy.bleedStacks).toBeGreaterThan(bleedBefore + 2);
  });

  it('Chimera Spool bridges item procs into a different owned proc item with stack chance and per-target ICD', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addItem('chimera_spool');
    world.addItem('crimson_needle');
    const enemy = spawnEnemy(world, 60, 0);
    const random = vi.spyOn(world.rng.combat, 'next').mockReturnValue(0);

    combat.hooks.notifyItemProc(world, enemy, 'chain_spark', 1, 0);
    const bleedAfterBridge = enemy.bleedStacks;
    expect(bleedAfterBridge).toBeGreaterThan(0);
    expect(enemy.chimeraProcCooldown).toBeCloseTo(CHIMERA_PROC_ICD, 3);

    // Short per-target ICD blocks a second bridge on the same enemy.
    combat.hooks.notifyItemProc(world, enemy, 'chain_spark', 1, 0);
    expect(enemy.bleedStacks).toBe(bleedAfterBridge);

    // After the ICD elapsed, the only other proc item is the source itself, so nothing fires.
    combat.statuses.tickEnemyStatuses(world, enemy, CHIMERA_PROC_ICD + 0.05, () => {});
    expect(enemy.chimeraProcCooldown).toBe(0);
    combat.hooks.notifyItemProc(world, enemy, 'crimson_needle', 1, 0);
    expect(enemy.bleedStacks).toBe(bleedAfterBridge);
    expect(enemy.chimeraProcCooldown).toBe(0);

    // Stack 1 has a 25% roll; stack 2 raises it to 40%.
    random.mockReturnValue(0.3);
    combat.hooks.notifyItemProc(world, enemy, 'chain_spark', 1, 0);
    expect(enemy.bleedStacks).toBe(bleedAfterBridge);
    world.addItem('chimera_spool');
    combat.hooks.notifyItemProc(world, enemy, 'chain_spark', 1, 0);
    expect(enemy.bleedStacks).toBeGreaterThan(bleedAfterBridge);
  });
});
