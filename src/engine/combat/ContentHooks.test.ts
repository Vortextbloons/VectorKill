import { describe, expect, it } from 'vitest';
import { createDamageRequest } from './DamagePolicies';
import { CombatSystem } from './CombatSystem';
import { World } from '../world/World';
import { isForgeWeapon } from '../../data/weaponBehavior';

function fresh(character = 'kensei', loadout?: Parameters<World['reset']>[1]) {
  const world = new World();
  world.reset(character, loadout);
  world.phase = 'PLAYING';
  return { world, combat: new CombatSystem() };
}

function spawnEnemy(world: World, x: number, y: number, hp = 5000) {
  const e = world.acquireEnemy()!;
  e.archetypeId = 'swarmer';
  e.x = x;
  e.y = y;
  e.z = 0;
  e.hp = hp;
  e.maxHp = hp;
  e.radius = 18;
  e.spawnDelay = 0;
  e.state = 'alive';
  e.displacementResist = 0;
  world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
  return e;
}

describe('Content-owned lifecycle hooks', () => {
  it('Kyoka conduits react to crits and burn/bleed statuses through the passive hooks', () => {
    const { world, combat } = fresh('kyoka');
    const enemy = spawnEnemy(world, 60, 0);
    const conduitIdx = world.plantPrismConduit(60, 0, 250, 10, 2, 0);
    const conduit = world.prismConduits[conduitIdx]!;
    const before = conduit.procCount;

    combat.damage.applyDamage(
      world,
      createDamageRequest('projectile', {
        source: 'projectile',
        target: enemy,
        baseDamage: 20,
        dirX: 1,
        dirY: 0,
        critChance: 1,
        critMultiplier: 2,
        triggerOnHitHooks: false,
        triggerOnKillHooks: false,
      }),
    );
    expect(conduit.procCount).toBeGreaterThan(before);

    // Ability crits intentionally do not trigger the passive conduit reaction.
    conduit.procCooldown = 0;
    const afterCrit = conduit.procCount;
    combat.damage.applyDamage(
      world,
      createDamageRequest('ability', {
        source: 'ability',
        target: enemy,
        baseDamage: 20,
        dirX: 1,
        dirY: 0,
        canCrit: true,
        critChance: 1,
        critMultiplier: 2,
        triggerOnHitHooks: false,
        triggerOnKillHooks: false,
      }),
    );
    expect(conduit.procCount).toBe(afterCrit);

    // Burn/bleed application via item hooks reaches the same content reaction.
    conduit.procCooldown = 0;
    world.addItem('ashen_talisman');
    const beforeBurn = conduit.procCount;
    combat.damage.applyDamage(
      world,
      createDamageRequest('ability', {
        source: 'ability',
        target: enemy,
        baseDamage: 10,
        dirX: 1,
        dirY: 0,
        triggerOnHitHooks: true,
        triggerOnKillHooks: false,
      }),
    );
    expect(enemy.burnTimer).toBeGreaterThan(0);
    expect(conduit.procCount).toBeGreaterThan(beforeBurn);

    conduit.procCooldown = 0;
    world.addItem('crimson_needle');
    const beforeBleed = conduit.procCount;
    combat.damage.applyDamage(
      world,
      createDamageRequest('ability', {
        source: 'ability',
        target: enemy,
        baseDamage: 10,
        dirX: 1,
        dirY: 0,
        triggerOnHitHooks: true,
        triggerOnKillHooks: false,
      }),
    );
    expect(enemy.bleedStacks).toBeGreaterThan(0);
    expect(conduit.procCount).toBeGreaterThan(beforeBleed);
  });

  it('non-Kyoka characters do not run the Kyoka conduit hook even if conduits exist', () => {
    const { world, combat } = fresh('kensei');
    const enemy = spawnEnemy(world, 60, 0);
    const idx = world.plantPrismConduit(60, 0, 250, 10, 2, 0);
    const conduit = world.prismConduits[idx]!;
    combat.damage.applyDamage(
      world,
      createDamageRequest('projectile', {
        source: 'projectile',
        target: enemy,
        baseDamage: 20,
        dirX: 1,
        dirY: 0,
        critChance: 1,
        critMultiplier: 2,
        triggerOnHitHooks: false,
        triggerOnKillHooks: false,
      }),
    );
    expect(conduit.procCount).toBe(0);
  });

  it('Gale Shuriken shadow echoes use the weapon behavior hook (3 shurikens vs generic 1)', () => {
    const gale = fresh('kensei', { weapon: 'gale_shuriken' });
    gale.combat.weapons.runShadowEcho(gale.world, 0, 0, 0, 12, 1, false);
    const galeShots = gale.world.projectiles.slice(0, gale.world.activeProjectileCount).filter((p) => p.active);
    expect(galeShots).toHaveLength(3);
    expect(galeShots.every((p) => p.isShuriken && p.curveFactor === 2.6)).toBe(true);

    const slash = fresh('kensei');
    slash.combat.weapons.runShadowEcho(slash.world, 0, 0, 0, 12, 1, false);
    const slashShots = slash.world.projectiles.slice(0, slash.world.activeProjectileCount).filter((p) => p.active);
    expect(slashShots).toHaveLength(1);
    expect(!!slashShots[0]!.isShuriken).toBe(false);
  });

  it('item lifecycle hooks own shield recharge delay and break burst', () => {
    const { world, combat } = fresh('kensei');
    world.addItem('jade_ward');
    world.addItem('jade_ward');
    world.player.shieldHp = world.player.shieldMax;
    const attacker = spawnEnemy(world, 30, 0);
    const hpBefore = attacker.hp;
    combat.hurtPlayer(world, 40, 1, 0);
    expect(attacker.hp).toBeLessThan(hpBefore);
    // 2 stacks shorten base recharge delay (5s) by 0.3s through the item modifier hook.
    expect(world.player.shieldDelayTimer).toBeCloseTo(4.7, 5);
  });

  it('Furnace Pilebunker advertises launch collision handling through its behavior flag', () => {
    const bench = fresh('raigo', { weapon: 'furnace_pilebunker' });
    expect(bench.world.weaponBehavior.launchesEnemyCollisions).toBe(true);
    expect(isForgeWeapon(bench.world.weaponBehavior)).toBe(false);
  });

  it('publishes item-owned presentation metadata through the resolver', () => {
    const { world } = fresh('kensei');
    expect(world.itemVisualFlags).toBe(0);
    expect(world.showWildfireAura).toBe(false);
    expect(world.showAirborneVulnerability).toBe(false);

    world.addItem('jade_ward');
    world.addItem('ashen_talisman');
    world.addItem('seismic_anvil');
    expect(world.itemVisualFlags & 1).toBe(1);
    expect(world.showWildfireAura).toBe(true);
    expect(world.showAirborneVulnerability).toBe(true);

    world.reset('kensei', undefined, 4242);
    expect(world.itemVisualFlags).toBe(0);
    expect(world.showWildfireAura).toBe(false);
    expect(world.showAirborneVulnerability).toBe(false);
  });
});
