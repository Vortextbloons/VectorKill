import { describe, expect, it } from 'vitest';
import type { ItemDefinition, ItemHookContext } from '../../data/items';
import type { MutationDefinition } from '../../data/mutations';
import type { Enemy, Projectile } from '../../data/types';
import { World } from '../world/World';
import { HookBucket, rebuildHookBuckets } from '../world/HookRegistry';
import { CombatHooks } from './CombatHooks';
import { CombatSystem } from './CombatSystem';

function spawnEnemy(world: World, x = 60, y = 0, hp = 1000): Enemy {
  const e = world.acquireEnemy()!;
  e.archetypeId = 'swarmer';
  e.x = x;
  e.y = y;
  e.z = 0;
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

describe('combat hook infrastructure', () => {
  it('preserves effects, proc state, and contexts across a deep bounded hook chain', () => {
    const world = new World();
    world.reset('kensei');
    world.player.momentum = 1;
    const hooks = new CombatHooks();
    const proj = world.acquireProjectile()!;
    const enemy = spawnEnemy(world);
    const maxDepth = 10;
    const coeffAt = (level: number): number => 1 - level * 0.05;

    const seen: number[] = [];
    let nextLevel = 1;
    let fatalCalls = 0;
    let entry!: { def: ItemDefinition; stacks: number };
    const def = {
      id: 'test_deep_item',
      onHit: (_proj: Projectile, _enemy: Enemy, ctx: ItemHookContext) => {
        const level = nextLevel;
        const coeff = coeffAt(level);
        seen.push(level);
        expect(ctx.stacks).toBe(level);
        expect(ctx.critTier).toBe(level);
        expect(ctx.procCoeff).toBeCloseTo(coeff, 5);
        expect(ctx.procCritTier).toBe(level + 1);
        expect(hooks.currentProcCoeff()).toBeCloseTo(coeff, 5);
        expect(hooks.currentProcCritTier()).toBe(level);
        expect(hooks.getWorld()).toBe(world);
        expect(hooks.canTriggerCopy()).toBe(level < 8);

        // Fatal-damage hooks must still run deep inside a cascade (not dropped by a depth guard).
        if (level === 9) {
          expect(hooks.runOnFatalDamage(world)).toBe(false);
          expect(fatalCalls).toBe(1);
          expect(hooks.currentProcCoeff()).toBeCloseTo(coeff, 5);
          expect(hooks.currentProcCritTier()).toBe(level);
          expect(hooks.getWorld()).toBe(world);
        }

        if (level < maxDepth) {
          nextLevel = level + 1;
          entry.stacks = level + 1;
          hooks.runOnHit(world, proj, enemy, level + 1, 10, { xy: 0, z: 0 }, 1, 0, coeffAt(level + 1));
          // Inner dispatch must leave the still-running outer context and proc frame untouched.
          expect(ctx.stacks).toBe(level);
          expect(ctx.critTier).toBe(level);
          expect(ctx.procCoeff).toBeCloseTo(coeff, 5);
          expect(ctx.procCritTier).toBe(level + 1);
          expect(hooks.currentProcCoeff()).toBeCloseTo(coeff, 5);
          expect(hooks.currentProcCritTier()).toBe(level);
          expect(hooks.getWorld()).toBe(world);
        }
        return {};
      },
    } as unknown as ItemDefinition;
    entry = { def, stacks: 1 };
    world.statResolver.itemHookBuckets.hit.hooks.push(entry);
    const fatalDef = {
      id: 'test_deep_fatal',
      onFatalDamage: () => {
        fatalCalls++;
        return false;
      },
    } as unknown as ItemDefinition;
    world.statResolver.itemHookBuckets.fatalDamage.hooks.push({ def: fatalDef, stacks: 1 });

    hooks.runOnHit(world, proj, enemy, 1, 10, { xy: 0, z: 0 }, 1, 0, coeffAt(1));

    expect(seen).toEqual(Array.from({ length: maxDepth }, (_, i) => i + 1));
    expect(fatalCalls).toBe(1);
    expect(hooks.getWorld()).toBeNull();
    expect(hooks.currentProcCoeff()).toBe(1);
    expect(hooks.currentProcCritTier()).toBe(0);
    expect(hooks.canTriggerCopy()).toBe(true);
  });

  it('dispatches each hook family in order with the world published', () => {
    const world = new World();
    world.reset('kensei');
    const hooks = new CombatHooks();
    const proj = world.acquireProjectile()!;
    const enemy = spawnEnemy(world);
    const order: string[] = [];
    const mark = (tag: string, checkWorld = true): void => {
      if (checkWorld) expect(hooks.getWorld()).toBe(world);
      order.push(tag);
    };

    const itemDef = {
      id: 'test_order_item',
      onMove: () => mark('item:move'),
      onFire: () => mark('item:fire'),
      onHit: () => {
        mark('item:hit');
        return {};
      },
      onKill: () => mark('item:kill'),
      onAbilityCast: () => mark('item:cast'),
      getTargetDamageMult: () => {
        mark('item:mult', false);
        return 1;
      },
    } as unknown as ItemDefinition;
    const mutDef = {
      id: 'test_order_mutation',
      onTick: () => mark('mut:move'),
      onFire: () => mark('mut:fire'),
      onHit: () => {
        mark('mut:hit');
        return {};
      },
      onKill: () => mark('mut:kill'),
      onAbilityCast: () => mark('mut:cast'),
      getDamageMult: () => {
        mark('mut:mult', false);
        return 1;
      },
    } as unknown as MutationDefinition;

    const sr = world.statResolver;
    sr.itemHookBuckets.move.hooks.push({ def: itemDef, stacks: 1 });
    sr.mutationHookBuckets.tick.hooks.push({ def: mutDef, stacks: 1 });
    sr.itemHookBuckets.fire.hooks.push({ def: itemDef, stacks: 1 });
    sr.mutationHookBuckets.fire.hooks.push({ def: mutDef, stacks: 1 });
    sr.itemHookBuckets.hit.hooks.push({ def: itemDef, stacks: 1 });
    sr.mutationHookBuckets.hit.hooks.push({ def: mutDef, stacks: 1 });
    sr.itemHookBuckets.kill.hooks.push({ def: itemDef, stacks: 1 });
    sr.mutationHookBuckets.kill.hooks.push({ def: mutDef, stacks: 1 });
    sr.itemHookBuckets.abilityCast.hooks.push({ def: itemDef, stacks: 1 });
    sr.mutationHookBuckets.abilityCast.hooks.push({ def: mutDef, stacks: 1 });
    sr.itemHookBuckets.targetDamageMult.hooks.push({ def: itemDef, stacks: 1 });
    sr.mutationHookBuckets.damageMult.hooks.push({ def: mutDef, stacks: 1 });

    const expectOrder = (expected: string[]): void => expect(order.splice(0)).toEqual(expected);
    hooks.runOnMove(world, 0.016, 0);
    expectOrder(['item:move', 'mut:move']);
    hooks.runOnFire(world, proj);
    expectOrder(['mut:fire', 'item:fire']);
    hooks.runOnHit(world, proj, enemy, 0, 40, { xy: 0, z: 0 });
    expectOrder(['mut:hit', 'item:hit']);
    hooks.runOnKill(world, proj, enemy, 'projectile', 0, 40, 1);
    expectOrder(['mut:kill', 'item:kill']);
    hooks.runOnAbilityCast(world, 0);
    expectOrder(['item:cast', 'mut:cast']);
    expect(hooks.runGetDamageMult(world, enemy)).toBe(1);
    expectOrder(['mut:mult', 'item:mult']);
    expect(hooks.getWorld()).toBeNull();
  });

  it('restores world, proc state, and depths after throwing hooks', () => {
    const world = new World();
    world.reset('kensei');
    const otherWorld = new World();
    otherWorld.reset('kensei');
    const hooks = new CombatHooks();
    const proj = world.acquireProjectile()!;
    const enemy = spawnEnemy(world);

    let shouldThrow = true;
    const def = {
      id: 'test_throwing_item',
      onHit: () => {
        if (shouldThrow) throw new Error('hook boom');
        return {};
      },
    } as unknown as ItemDefinition;
    world.statResolver.itemHookBuckets.hit.hooks.push({ def, stacks: 1 });

    expect(() => hooks.runOnHit(world, proj, enemy, 1, 10, { xy: 0, z: 0 }, 1, 0, 0.5)).toThrow('hook boom');
    expect(hooks.getWorld()).toBeNull();
    expect(hooks.currentProcCoeff()).toBe(1);
    expect(hooks.currentProcCritTier()).toBe(0);
    expect(hooks.canTriggerCopy()).toBe(true);

    shouldThrow = false;
    hooks.withWorld(world, () => {
      expect(hooks.getWorld()).toBe(world);
      expect(() =>
        hooks.withWorld(otherWorld, () => {
          expect(hooks.getWorld()).toBe(otherWorld);
          throw new Error('nested boom');
        }),
      ).toThrow('nested boom');
      expect(hooks.getWorld()).toBe(world);
    });
    expect(hooks.getWorld()).toBeNull();

    // reset() mid-dispatch clears depth counters so later calls are not stuck at the copy gate.
    def.onHit = () => {
      hooks.reset();
      return {};
    };
    hooks.runOnHit(world, proj, enemy, 0, 10, { xy: 0, z: 0 });
    expect(hooks.canTriggerCopy()).toBe(true);
    expect(hooks.currentProcCoeff()).toBe(1);
    expect(hooks.getWorld()).toBeNull();
  });

  it('resolves delegate worlds for direct damage kills outside CombatSystem wrappers', () => {
    const world = new World();
    world.reset('kensei');
    world.phase = 'PLAYING';
    const combat = new CombatSystem();
    const source = spawnEnemy(world, 0, 0, 10);
    const bystander = spawnEnemy(world, 40, 0, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    const def = {
      id: 'test_direct_damage_world',
      onKill: (_proj: Projectile | null, enemy: Enemy, ctx: ItemHookContext) => {
        ctx.triggerShatterExplosion(enemy.x, enemy.y, 120, 50, enemy.id, 'shrapnel');
      },
    } as unknown as ItemDefinition;
    world.statResolver.itemHookBuckets.kill.hooks.push({ def, stacks: 1 });

    combat.damage.applyDamage(world, {
      source: 'projectile',
      target: source,
      baseDamage: 50,
      dirX: 1,
      dirY: 0,
      fromPlayer: true,
      canCrit: false,
      applySourceModifiers: false,
      applyTargetModifiers: false,
      triggerOnHitHooks: false,
      triggerOnKillHooks: true,
      triggerPassiveHit: false,
      showDamageNumber: false,
    });

    expect(source.state).toBe('dying');
    expect(bystander.hp).toBeLessThan(1000);
    expect(combat.hooks.getWorld()).toBeNull();
  });

  it('rebuilds hook buckets in place and applies cached dynamic item cooldown bonuses', () => {
    type TestDef = { id: string; onHit?: () => void; onKill?: () => void };
    const both: TestDef = { id: 'both', onHit: () => {}, onKill: () => {} };
    const killOnly: TestDef = { id: 'kill', onKill: () => {} };
    const defs = new Map<string, TestDef>([
      ['both', both],
      ['kill', killOnly],
    ]);
    const buckets = [new HookBucket<TestDef>('onHit'), new HookBucket<TestDef>('onKill')];

    rebuildHookBuckets(
      buckets,
      [
        { id: 'both', stacks: 2 },
        { id: 'kill', stacks: 1 },
        { id: 'missing', stacks: 1 },
      ],
      (id) => defs.get(id),
    );
    expect(buckets[0]!.hooks).toEqual([{ def: both, stacks: 2 }]);
    expect(buckets[1]!.hooks).toEqual([
      { def: both, stacks: 2 },
      { def: killOnly, stacks: 1 },
    ]);

    rebuildHookBuckets(buckets, [{ id: 'kill', stacks: 3 }], (id) => defs.get(id));
    expect(buckets[0]!.hooks).toEqual([]);
    expect(buckets[1]!.hooks).toEqual([{ def: killOnly, stacks: 3 }]);

    const world = new World();
    world.reset('kensei');
    const baseCooldown = world.computedWeaponStats.cooldown;
    world.player.metronomeTimer = 2;
    world.addItem('tempo_metronome');
    const oneStack = world.computedWeaponStats.cooldown;
    expect(oneStack).toBeLessThan(baseCooldown);
    world.addItem('tempo_metronome');
    expect(world.computedWeaponStats.cooldown).toBeLessThan(oneStack);

    world.reset('kensei');
    const basePhoenixCooldown = world.computedWeaponStats.cooldown;
    world.addItem('phoenix_ember');
    world.player.phoenixKillsLeft = 0;
    world.recomputeStats();
    const phoenixReady = world.computedWeaponStats.cooldown;
    expect(phoenixReady).toBeLessThan(basePhoenixCooldown);
    world.addItem('phoenix_ember');
    expect(world.computedWeaponStats.cooldown).toBeLessThan(phoenixReady);
    world.reset('kensei');
    world.player.metronomeTimer = 2;
    world.recomputeStats();
    expect(world.computedWeaponStats.cooldown).toBeCloseTo(baseCooldown, 5);
  });
});
