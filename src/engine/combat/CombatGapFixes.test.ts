import { describe, expect, it } from 'vitest';
import { getPassiveBehavior } from '../../data/passives';
import { extendStatus } from '../../data/statusEffects';
import { createDamageRequest } from './DamagePolicies';
import { CombatSystem } from './CombatSystem';
import { World } from '../world/World';

function spawnEnemy(world: World, x: number, y: number, hp = 1000) {
  const e = world.acquireEnemy()!;
  e.archetypeId = 'swarmer';
  e.x = x;
  e.y = y;
  e.z = 0;
  e.hp = hp;
  e.maxHp = hp;
  e.radius = 15;
  e.spawnDelay = 0;
  e.state = 'alive';
  e.isElite = false;
  e.eliteModifier = 'none';
  e.eliteModifier2 = 'none';
  return e;
}

function fresh(character = 'kensei') {
  const world = new World();
  world.reset(character);
  world.phase = 'PLAYING';
  return { world, combat: new CombatSystem() };
}

describe('combat interaction gap fixes', () => {
  it('non-projectile hits trigger onHit item hooks, while DoTs do not', () => {
    const { world, combat } = fresh();
    world.addItem('ashen_talisman');
    world.addItem('crimson_needle');
    const enemy = spawnEnemy(world, 60, 0);
    const req = createDamageRequest('ability', {
      source: 'ability',
      target: enemy,
      baseDamage: 50,
      dirX: 1,
      dirY: 0,
      applyTargetModifiers: false,
    });
    combat.damage.applyDamage(world, req);
    expect(enemy.burnTimer).toBeGreaterThan(0);

    enemy.burnTimer = 0;
    enemy.burnStacks = 0;
    enemy.bleedTimer = 0;
    enemy.bleedStacks = 0;
    const dot = createDamageRequest('statusTick', {
      source: 'dot',
      target: enemy,
      baseDamage: 10,
      dirX: 1,
      dirY: 0,
    });
    combat.damage.applyDamage(world, dot);
    expect(enemy.burnTimer).toBe(0);
    expect(enemy.bleedStacks).toBe(0);
  });

  it('target damage multipliers apply to non-projectile hits too', () => {
    const { world, combat } = fresh();
    world.addItem('hunters_compass');
    const enemy = spawnEnemy(world, 60, 0);
    enemy.slowTimer = 2;
    const res = combat.damage.applyDamage(
      world,
      createDamageRequest('ability', {
        source: 'ability',
        target: enemy,
        baseDamage: 100,
        dirX: 1,
        dirY: 0,
      }),
    );
    expect(res.finalDamage).toBe(115);
  });

  it('sky arrows use their stored crit chance and crit multiplier', () => {
    const { world, combat } = fresh();
    const enemy = spawnEnemy(world, 60, 0);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    const sa = world.acquireSkyArrow()!;
    sa.active = true;
    sa.x = 60;
    sa.y = 0;
    sa.z = 10;
    sa.vz = -1500;
    sa.radius = 80;
    sa.damage = 100;
    sa.critChance = 1;
    sa.critMultiplier = 2;
    sa.isFinal = false;
    sa.color = 0;
    sa.delay = 0;
    sa.slowDuration = 0;
    sa.burnDuration = 0;
    sa.implodePull = false;
    combat.updateSkyArrows(world, 0.05);
    expect(enemy.hp).toBe(800);
  });

  it('nested onCrit shard damage does not clobber the outer hit stage', () => {
    const { world, combat } = fresh('yumi');
    world.player.skillRanks.y_wpn_2a = 1; // Tether Pin
    world.player.skillRanks.y_pas_key = 1; // Eagle Sovereign
    world.recomputeStats(true);
    world.player.momentum = 1;
    const enemy = spawnEnemy(world, 80, 0);
    const bystander = spawnEnemy(world, 140, 0);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    const proj = world.acquireProjectile()!;
    proj.kind = 'arrow';
    proj.startX = 70;
    proj.startY = 0;
    proj.damage = 100;
    combat.damage.applyDamage(
      world,
      createDamageRequest('projectile', {
        source: 'projectile',
        target: enemy,
        baseDamage: 100,
        dirX: 1,
        dirY: 0,
        critChance: 1,
        critMultiplier: 2,
        applySourceModifiers: true,
        applyTargetModifiers: true,
        triggerOnHitHooks: false,
        triggerOnKillHooks: true,
        triggerPassiveHit: true,
        showDamageNumber: false,
      }),
      proj,
    );
    expect(enemy.pinStacks).toBe(1);
    expect(bystander.hp).toBeLessThan(1000);
  });

  it('bleed ailment extension ages every bleed stack', () => {
    const { world, combat } = fresh();
    const enemy = spawnEnemy(world, 60, 0);
    combat.statuses.applyBleed(enemy, 10, 2, 0.25);
    combat.statuses.applyBleed(enemy, 10, 2, 0.25);
    extendStatus(enemy, 'bleed', 3);
    expect(enemy.bleedDurations[0]).toBeCloseTo(5);
    expect(enemy.bleedDurations[1]).toBeCloseTo(5);
    expect(enemy.bleedTimer).toBeCloseTo(5);
    // tick once: stacks must still be alive instead of expiring on the old timer
    combat.statuses.tickEnemyStatuses(world, enemy, 0.5, () => {});
    expect(enemy.bleedStacks).toBe(2);
  });

  it('Kyoka magazine ratio no longer feeds full-passive momentum or caps haste at +30%', () => {
    const { world } = fresh('kyoka');
    const passive = getPassiveBehavior('prism_chamber');
    world.player.prismAmmoRatio = 1;
    passive.onUpdate?.({ player: world.player, params: world.passiveParams, markStatsDirty: () => {} }, 0, 0.016);
    expect(world.player.momentum).toBe(0);

    world.player.prismSurgeTimer = 1;
    world.player.prismSurgeAspdBonus = 1.2;
    world.recomputeStats();
    expect(world.computedWeaponStats.cooldown).toBeLessThan(0.07);
  });
});
