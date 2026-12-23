import { describe, expect, it } from 'vitest';
import { CombatSystem } from '../combat/CombatSystem';
import { createDamageRequest } from '../combat/DamagePolicies';
import { POOL_DAMAGE_NUMBERS } from './EntityFactories';
import { EntityPools } from './EntityPools';
import { EffectSpawner } from './EffectSpawner';
import {
  DAMAGE_NUMBER_AGGREGATION_THRESHOLD,
  DAMAGE_NUMBER_AGGREGATION_WINDOW,
  isDamageNumberMergeable,
} from './DamageNumberRules';
import { World } from './World';

function ordinary(fx: EffectSpawner, value: number, enemyId: number) {
  return fx.acquireDamageNumber(10, 20, 36, value, false, false, false, 0, enemyId);
}

function fillPool(fx: EffectSpawner, count: number): void {
  for (let i = 0; i < count; i++) {
    fx.acquireDamageNumber(0, 0, 0, 1, false, false, false, 0, 0);
  }
}

function spawnTestEnemy(world: World, hp = 10000) {
  const e = world.acquireEnemy()!;
  e.archetypeId = 'swarmer';
  e.x = 0;
  e.y = 0;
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
  e.eliteModifier2 = 'none';
  e.state = 'alive';
  e.spawnDelay = 0;
  return e;
}

describe('same-enemy ordinary damage aggregation', () => {
  it('waits for high density, then merges rapid ordinary hits on the same enemy', () => {
    const pools = new EntityPools();
    const fx = new EffectSpawner(pools);

    // Below the threshold, same-enemy ordinary hits stay separate feedback.
    fillPool(fx, DAMAGE_NUMBER_AGGREGATION_THRESHOLD - 2);
    const firstLow = ordinary(fx, 10, 11);
    const secondLow = ordinary(fx, 10, 11);
    expect(secondLow).not.toBe(firstLow);
    expect(pools.activeDamageNumberCount).toBe(DAMAGE_NUMBER_AGGREGATION_THRESHOLD);

    // At high density the newest slot becomes the merge target.
    const beforeDense = pools.activeDamageNumberCount;
    const beforeValue = secondLow.value;
    const merged = ordinary(fx, 15, 11);
    expect(merged).toBe(secondLow);
    expect(merged.value).toBe(beforeValue + 15);
    expect(pools.activeDamageNumberCount).toBe(beforeDense);

    const otherEnemy = ordinary(fx, 7, 12);
    expect(otherEnemy).not.toBe(merged);
    expect(pools.activeDamageNumberCount).toBe(beforeDense + 1);
    expect(merged.value).toBe(beforeValue + 15);
  });

  it('preserves crit, wall-slam and heal numbers as separate readable entries', () => {
    const pools = new EntityPools();
    const fx = new EffectSpawner(pools);
    fillPool(fx, DAMAGE_NUMBER_AGGREGATION_THRESHOLD);

    const base = ordinary(fx, 10, 21);
    const crit = fx.acquireDamageNumber(10, 20, 36, 30, true, false, false, 2, 21);
    const wall = fx.acquireDamageNumber(10, 20, 36, 40, false, true, false, 0, 21);
    const heal = fx.acquireDamageNumber(10, 20, 36, 50, false, false, true, 0, 21);

    expect(crit).not.toBe(base);
    expect(wall).not.toBe(base);
    expect(heal).not.toBe(base);
    expect(new Set([base, crit, wall, heal]).size).toBe(4);
    expect([crit.isCrit, crit.critTier, crit.value]).toEqual([true, 2, 30]);
    expect([wall.isWallSlam, wall.value]).toEqual([true, 40]);
    expect([heal.isHeal, heal.value]).toEqual([true, 50]);
    expect(pools.activeDamageNumberCount).toBe(DAMAGE_NUMBER_AGGREGATION_THRESHOLD + 4);

    // Ordinary hits still merge into their ordinary number, never into crit/wall/heal.
    const merged = ordinary(fx, 5, 21);
    expect(merged).toBe(base);
    expect(base.value).toBe(15);
    expect(crit.value).toBe(30);
  });

  it('stops merging once the short window expires and starts a fresh number', () => {
    const pools = new EntityPools();
    const fx = new EffectSpawner(pools);
    fillPool(fx, DAMAGE_NUMBER_AGGREGATION_THRESHOLD);

    const first = ordinary(fx, 10, 31);
    first.life = first.maxLife - (DAMAGE_NUMBER_AGGREGATION_WINDOW - 0.001);
    expect(isDamageNumberMergeable(first, 31)).toBe(true);
    const merged = ordinary(fx, 5, 31);
    expect(merged).toBe(first);
    expect(first.value).toBe(15);

    first.life = first.maxLife - (DAMAGE_NUMBER_AGGREGATION_WINDOW + 0.001);
    expect(isDamageNumberMergeable(first, 31)).toBe(false);
    const fresh = ordinary(fx, 7, 31);
    expect(fresh).not.toBe(first);
    expect(fresh.value).toBe(7);
    expect(first.value).toBe(15);
    expect(pools.activeDamageNumberCount).toBe(DAMAGE_NUMBER_AGGREGATION_THRESHOLD + 2);
  });

  it('merges at pool saturation instead of overwriting another live number', () => {
    const pools = new EntityPools();
    const fx = new EffectSpawner(pools);
    fillPool(fx, POOL_DAMAGE_NUMBERS);
    const slotZero = pools.damageNumbers[0]!;

    const first = ordinary(fx, 10, 41);
    expect(first).toBe(slotZero);
    expect(pools.activeDamageNumberCount).toBe(POOL_DAMAGE_NUMBERS);
    const second = ordinary(fx, 12, 41);
    expect(second).toBe(first);
    expect(pools.activeDamageNumberCount).toBe(POOL_DAMAGE_NUMBERS);
    expect(first.value).toBe(22);
  });

  it('clears aggregation state on reset even for the same enemy id', () => {
    const pools = new EntityPools();
    const fx = new EffectSpawner(pools);
    fillPool(fx, DAMAGE_NUMBER_AGGREGATION_THRESHOLD);
    const first = ordinary(fx, 10, 51);

    pools.reset();
    fx.reset();
    expect(first.active).toBe(false);
    expect(first.value).toBe(10);
    fillPool(fx, DAMAGE_NUMBER_AGGREGATION_THRESHOLD);
    const fresh = ordinary(fx, 8, 51);
    expect(fresh.value).toBe(8);
    expect(fresh.active).toBe(true);
  });

  it('DamageSystem tags enemy hits with the enemy id so dense cannon-fire aggregates per target', () => {
    const world = new World();
    world.reset('kensei');
    const combat = new CombatSystem();
    const enemy = spawnTestEnemy(world);
    while (world.activeDamageNumberCount < DAMAGE_NUMBER_AGGREGATION_THRESHOLD) {
      world.acquireDamageNumber(0, 0, 0, 1);
    }
    const before = world.activeDamageNumberCount;
    const hit = () =>
      combat.damage.applyDamage(
        world,
        createDamageRequest('statusTick', {
          source: 'dot',
          target: enemy,
          baseDamage: 9,
          dirX: 1,
          dirY: 0,
        }),
      );

    hit();
    expect(world.activeDamageNumberCount).toBe(before + 1);
    const slot = world.damageNumbers[before]!;
    expect(slot.enemyId).toBe(enemy.id);
    expect(slot.value).toBe(9);

    hit();
    expect(world.activeDamageNumberCount).toBe(before + 1);
    expect(slot.value).toBe(18);

    // Heals and player damage never aggregate through the enemy cache.
    world.acquireDamageNumber(world.player.x, world.player.y, 56, 25, false, false, true);
    world.acquireDamageNumber(world.player.x, world.player.y, 56, 25, false, false, true);
    expect(world.activeDamageNumberCount).toBe(before + 3);
  });
});
