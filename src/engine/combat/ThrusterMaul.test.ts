import { describe, expect, it } from 'vitest';
import { getAbilityBehavior } from '../../data/abilities';
import { isForgeWeapon } from '../../data/weaponBehavior';
import { createWeaponBehavior } from '../../data/weaponBehaviors';
import { WEAPONS } from '../../data/weapons';
import { CombatSystem } from './CombatSystem';
import { PhysicsSystem } from '../PhysicsSystem';
import { World } from '../world/World';

function setupRaigo() {
  const world = new World();
  const combat = new CombatSystem();
  const physics = new PhysicsSystem();
  world.reset('raigo');
  world.phase = 'PLAYING';
  world.player.x = 0;
  world.player.y = 0;
  world.player.weaponCooldownTimer = 0;
  world.computedWeaponStats.critChance = 0;
  world.player.shieldHp = 20;
  world.player.shieldMax = 40;
  return { world, combat, physics };
}

function spawnTarget(world: World, x: number, y: number, hp = 500) {
  const e = world.acquireEnemy()!;
  e.archetypeId = 'swarmer';
  e.x = x;
  e.y = y;
  e.z = 0;
  e.hp = hp;
  e.maxHp = hp;
  e.radius = 18;
  e.state = 'alive';
  e.spawnDelay = 0;
  e.displacementResist = 0;
  world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
  return e;
}

describe('ThrusterMaul & Raigo mechanics', () => {
  it('registers a weapon behavior for every weapon and narrows forge capabilities safely', () => {
    for (const id of Object.keys(WEAPONS) as (keyof typeof WEAPONS)[]) {
      const behavior = createWeaponBehavior(id);
      expect(behavior).toBeDefined();
      expect(typeof behavior.onFire).toBe('function');
      expect(isForgeWeapon(behavior)).toBe(id === 'thruster_maul');
    }

    const kenseiWorld = new World();
    kenseiWorld.reset('kensei');
    expect(getAbilityBehavior('jet_ram')?.canCast?.(kenseiWorld)).toBe(false);
    expect(getAbilityBehavior('forge_bastion')?.canCast?.(kenseiWorld)).toBe(false);
  });

  it('builds Furnace Pressure and triggers overheat shield repair at 100%', () => {
    const { world } = setupRaigo();
    expect(isForgeWeapon(world.weaponBehavior)).toBe(true);
    if (!isForgeWeapon(world.weaponBehavior)) return;

    world.player.shieldHp = 10;
    world.weaponBehavior.addPressure(world, 60);
    expect(world.player.momentum).toBeCloseTo(0.6, 5);
    expect(world.player.passiveOverdriveTimer).toBe(0);

    world.weaponBehavior.addPressure(world, 45);
    expect(world.player.momentum).toBe(1);
    expect(world.player.passiveOverdriveTimer).toBeGreaterThan(0);
    expect(world.player.shieldHp).toBe(30); // +20 overheat repair
  });

  it('rewards outer-quarter tip hits with higher damage and knockback than close hits', () => {
    const closeRun = setupRaigo();
    const closeEnemy = spawnTarget(closeRun.world, 45, 0, 500);
    closeEnemy.displacementResist = 0;
    closeRun.combat.updateAutoFire(closeRun.world, 0.016);
    closeRun.combat.updateAutoFire(closeRun.world, 0.2);

    const tipRun = setupRaigo();
    const tipEnemy = spawnTarget(tipRun.world, 72, 0, 500);
    tipEnemy.displacementResist = 0;
    tipRun.combat.updateAutoFire(tipRun.world, 0.016);
    tipRun.combat.updateAutoFire(tipRun.world, 0.2);

    const closeDmg = closeEnemy.maxHp - closeEnemy.hp;
    const tipDmg = tipEnemy.maxHp - tipEnemy.hp;
    expect(closeDmg).toBeGreaterThan(0);
    expect(tipDmg).toBeGreaterThan(closeDmg);
    expect(tipEnemy.vx).toBeGreaterThan(closeEnemy.vx);
  });

  it('chains collision damage when a launched enemy slams into another enemy', () => {
    const { world, combat } = setupRaigo();
    const launched = spawnTarget(world, 70, 0, 500);
    const bystander = spawnTarget(world, 200, 0, 500);

    combat.updateAutoFire(world, 0.016);
    combat.updateAutoFire(world, 0.2);
    expect(launched.maulFlight).toBeGreaterThan(0);

    const beforeHp = bystander.hp;
    world.weaponBehavior.onCollision?.({
      world,
      enemy: launched,
      other: bystander,
      dx: 1,
      dy: 0,
    });
    expect(bystander.hp).toBeLessThan(beforeHp);
  });

  it('grants temporary shield during Jet Ram, crashes into pillars, and cleans up shield on end', () => {
    const { world, combat, physics } = setupRaigo();
    const pil = world.pillars.find((p) => !p.destroyed)!;
    world.player.x = pil.x - pil.radius - world.player.radius - 6;
    world.player.y = pil.y;
    world.player.facingAngle = 0;
    world.player.facingX = 1;
    world.player.facingY = 0;
    world.player.shieldDelayTimer = 2;
    const baseShieldHp = world.player.shieldHp;
    const baseShieldMax = world.player.shieldMax;

    expect(combat.triggerAbility(world, 0)).toBe(true);
    expect(world.player.temporaryShield).toBe(25);
    expect(world.player.shieldMax).toBe(baseShieldMax + 25);

    const callbacks = {
      onDashStep: (x: number, y: number, dx: number, dy: number, end: boolean) =>
        combat.handleDashHit(world, x, y, dx, dy, end),
    };
    for (let i = 0; i < 24 && world.player.dashTimer > 0; i++) {
      physics.updatePlayer(world, { x: 0, y: 0, magnitude: 0 }, 1 / 60, callbacks);
    }
    expect(world.player.dashTimer).toBe(0);
    expect(world.player.temporaryShield).toBe(0);
    expect(world.player.shieldMax).toBe(baseShieldMax);
    expect(world.player.shieldHp).toBeLessThanOrEqual(baseShieldHp);
  });

  it('deploys Forge Bastion that slows enemy projectiles inside its ring and repairs shield', () => {
    const { world, combat } = setupRaigo();
    world.player.shieldHp = 10;
    expect(combat.triggerAbility(world, 1)).toBe(true);

    expect(world.weaponBehavior.shotSpeed?.(0, 0)).toBe(0.25);
    expect(world.weaponBehavior.shotSpeed?.(500, 500)).toBe(1);

    combat.updateAutoFire(world, 0.5);
    expect(world.player.shieldHp).toBeGreaterThan(10);
  });

  it('preserves Blood Overcharge stacks and attackCounter when Jet Ram cancels windup', () => {
    const { world, combat } = setupRaigo();
    const target = spawnTarget(world, 60, 0, 500);
    world.player.bloodOverchargeStacks = 2;
    expect(world.player.attackCounter).toBe(0);

    // Start windup (does not commit yet)
    combat.updateAutoFire(world, 0.016);
    expect(world.player.bloodOverchargeStacks).toBe(2);
    expect(world.player.attackCounter).toBe(0);

    // Interrupt windup with Jet Ram
    expect(combat.triggerAbility(world, 0)).toBe(true);
    combat.updateAutoFire(world, 0.05);
    expect(world.player.bloodOverchargeStacks).toBe(2);
    expect(world.player.attackCounter).toBe(0);

    // Finish dash and let the next swing commit; stacks should now be consumed and empower damage
    world.player.dashTimer = 0;
    world.player.weaponCooldownTimer = 0;
    combat.updateAutoFire(world, 0.016);
    combat.updateAutoFire(world, 0.2);
    expect(world.player.bloodOverchargeStacks).toBe(0);
    expect(world.player.attackCounter).toBe(1);
    expect(target.maxHp - target.hp).toBeGreaterThan(world.computedWeaponStats.damage);
  });

  it('routes Momentum Sheathe kills through normal DamageSystem and DeathSystem', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.player.x = 0;
    world.player.y = 0;
    world.player.attackCounter = 3; // Next slash is the 4th (triggers Momentum Sheathe)
    world.player.momentum = 0.5;
    world.player.weaponCooldownTimer = 0;
    world.skillMechanics.momentumSheathe = true;

    const e = spawnTarget(world, 80, 0, 1);
    combat.updateAutoFire(world, 0.016);

    expect(e.state).toBe('dying');
    expect(e.hp).toBe(0);
    expect(world.kills).toBe(1);
  });
});
