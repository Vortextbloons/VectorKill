import { describe, expect, it } from 'vitest';
import { CombatSystem } from './CombatSystem';
import { getEnemySlowFraction } from './StatusEffectSystem';
import { World } from '../world/World';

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

function fireTestArrow(world: World, combat: CombatSystem, x: number, y: number, pierce = 1) {
  const proj = combat.weapons.fireWeaponProjectile(world, x, y, 26, 0, 0, false, false, {
    damage: 100,
    area: 1,
    radius: 20,
    speed: 0,
    life: 1,
    knockbackXY: 0,
    knockbackZ: 0,
    pierce,
    critChance: 0,
    critMultiplier: 2,
  })!;
  proj.x = x;
  proj.y = y;
  proj.vx = 0;
  proj.vy = 0;
  return proj;
}

describe('Yumi skill-tree reworks', () => {
  it('Tether Pin stacks up to 5, slows 10% per stack, stores 25% damage, and Piercing Dawn detonates it', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.player.skillRanks = { y_wpn_1: 1, y_wpn_2a: 1 };
    world.recomputeStats(true);
    expect(world.skillMechanics.tetherPin).toBe(true);

    const target = spawnEnemy(world, 100, 0, 50000);
    const bystander = spawnEnemy(world, 165, 30, 50000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    for (let i = 0; i < 6; i++) {
      const ar = fireTestArrow(world, combat, 100, 0);
      ar.x = 100;
      ar.y = 0;
      // Re-arm life so every arrow resolves a hit against the same target.
      ar.hitCount = 0;
      combat.updateProjectiles(world, 0.001);
    }

    expect(target.pinStacks).toBe(5);
    expect(getEnemySlowFraction(target)).toBeCloseTo(0.5, 5);
    expect(target.pinDamage).toBeGreaterThan(0);

    const stored = target.pinDamage;
    const bystanderHp = bystander.hp;
    world.player.weaponCooldownTimer = 0;
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    expect(combat.triggerAbility(world, 0)).toBe(true);
    combat.handleChargeStep(world, 0.016, 1, true);
    const lance = world.projectiles[0]!;
    expect(lance.isChargedShot).toBe(true);
    lance.x = target.x - 25;
    lance.y = target.y;
    lance.vx = 0;
    lance.vy = 0;
    lance.life = 1;
    combat.updateProjectiles(world, 0.001);

    expect(target.pinStacks).toBe(0);
    expect(target.pinDamage).toBe(0);
    expect(bystander.hp).toBeLessThan(bystanderHp - stored * 0.5);
  });

  it('Bastion Draw scales Piercing Dawn charge speed and crit multiplier from Damage Reduction while planted', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.player.skillRanks = { y_pas_1: 1, y_pas_2a: 2 };
    for (let i = 0; i < 5; i++) world.addItem('iron_bracer');
    world.recomputeStats(true);
    expect(world.skillMechanics.bastionDraw).toBe(true);

    const dr = world.computedWeaponStats.damageReduction;
    expect(dr).toBeGreaterThan(0.3);

    const baseCharge = world.player.abilities[0].params.chargeDuration;
    world.player.standStillTimer = 1;
    expect(combat.triggerAbility(world, 0)).toBe(true);
    const expectedCharge = baseCharge / (1 + dr * 100 * 0.03);
    expect(world.player.chargeDuration).toBeCloseTo(expectedCharge, 4);
    world.player.chargeTimer = 0;

    const e1 = spawnEnemy(world, 100, 0, 50000);
    const e2 = spawnEnemy(world, 100, 40, 50000);
    const reqBase = {
      source: 'projectile' as const,
      baseDamage: 100,
      dirX: 1,
      dirY: 0,
      fromPlayer: true,
      canCrit: true,
      critChance: 1,
      critMultiplier: 2,
      applySourceModifiers: false,
      applyTargetModifiers: true,
      triggerOnHitHooks: false,
      triggerOnKillHooks: false,
      triggerPassiveHit: false,
      showDamageNumber: false,
    };
    world.player.standStillTimer = 1;
    const plantedCrit = combat.damage.applyDamage(world, { ...reqBase, target: e1 });
    world.player.standStillTimer = 0;
    const movingCrit = combat.damage.applyDamage(world, { ...reqBase, target: e2 });
    expect(movingCrit.finalDamage).toBe(200);
    expect(plantedCrit.finalDamage).toBe(Math.round(100 * (2 + dr * 100 * 0.02)));
  });

  it('Guiding Star triggers on Fracture Marks alone (unified ailment check)', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.player.skillRanks = { y_ab2_3: 1 };
    world.recomputeStats(true);
    expect(world.skillMechanics.guidingStar).toBe(true);

    const e = spawnEnemy(world, 100, 0, 50000);
    e.fractureMarks = 3;
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    combat.damage.applyDamage(world, {
      source: 'projectile',
      target: e,
      baseDamage: 100,
      dirX: 1,
      dirY: 0,
      fromPlayer: true,
      canCrit: false,
      applySourceModifiers: true,
      applyTargetModifiers: true,
      triggerOnHitHooks: false,
      triggerOnKillHooks: false,
      triggerPassiveHit: false,
      showDamageNumber: false,
    });
    expect(world.player.guidingStarCd).toBeGreaterThan(0);
    expect(world.activeSkyArrowCount).toBeGreaterThan(0);
  });

  it('Over-Pierce Refraction turns unused pierce into homing spirit shards or shaves Starfall cooldown', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.player.skillRanks = { y_ab1_1: 1, y_ab1_2a: 1 };
    world.recomputeStats(true);
    expect(world.skillMechanics.overPierceRefraction).toBe(true);

    spawnEnemy(world, 90, 0, 50000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    world.player.abilities[1].charges = 0;
    world.player.abilities[1].cooldownLeft = 3;

    const arrow = fireTestArrow(world, combat, 0, 0, 1);
    arrow.life = 0.001;
    combat.updateProjectiles(world, 0.01);
    expect(world.activeProjectileCount).toBe(1);
    expect(world.projectiles[0]!.homing).toBe(true);
    expect(world.player.abilities[1].cooldownLeft).toBe(3);

    // With no enemies nearby, unused pierce instead shaves 0.25s per point off Starfall.
    const world2 = new World();
    const combat2 = new CombatSystem();
    world2.reset('yumi');
    world2.phase = 'PLAYING';
    world2.player.skillRanks = { y_ab1_1: 1, y_ab1_2a: 1 };
    world2.recomputeStats(true);
    world2.player.abilities[1].charges = 0;
    world2.player.abilities[1].cooldownLeft = 2;
    const arrow2 = fireTestArrow(world2, combat2, 0, 0, 2);
    arrow2.life = 0.001;
    combat2.updateProjectiles(world2, 0.01);
    expect(world2.player.abilities[1].cooldownLeft).toBeCloseTo(1.5, 5);
  });

  it('Ghost Anchor vaults, keeps a mini Starfall, and counts as planted for 1.5s for Overdraw and Bastion Draw', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.player.skillRanks = {
      y_wpn_1: 1,
      y_wpn_2a: 1,
      y_wpn_2b: 1,
      y_wpn_3: 1,
      y_pas_1: 1,
      y_pas_2a: 1,
      y_ab1_1: 1,
      y_ab1_2a: 1,
      y_ab1_2b: 1,
      y_ab1_3: 1,
    };
    world.recomputeStats(true);
    expect(world.skillMechanics.ghostAnchor).toBe(true);
    expect(world.skillMechanics.overdraw).toBe(true);
    expect(world.skillMechanics.bastionDraw).toBe(true);

    expect(combat.triggerAbility(world, 0)).toBe(true);
    combat.handleChargeStep(world, 0.016, 1, true);
    world.player.chargeTimer = 0;
    world.player.chargeKind = '';
    expect(world.player.ghostAnchorTimer).toBeCloseTo(1.5, 5);
    expect(world.activeSkyArrowCount).toBeGreaterThanOrEqual(4);

    // Moving with Ghost Anchor still qualifies as planted.
    world.player.standStillTimer = 0;
    world.player.vx = 200;
    const ab0 = world.player.abilities[0];
    ab0.charges = 0;
    ab0.cooldownLeft = 5;
    world.player.weaponCooldownTimer = 0;
    combat.updateAutoFire(world, 0.016);
    expect(ab0.cooldownLeft).toBeCloseTo(4.5, 4);

    const dr = world.computedWeaponStats.damageReduction;
    const enemy = spawnEnemy(world, 80, 0, 50000);
    world.player.vx = 0;
    const res = combat.damage.applyDamage(world, {
      source: 'projectile',
      target: enemy,
      baseDamage: 100,
      dirX: 1,
      dirY: 0,
      fromPlayer: true,
      canCrit: true,
      critChance: 1,
      critMultiplier: 2,
      applySourceModifiers: false,
      applyTargetModifiers: true,
      triggerOnHitHooks: false,
      triggerOnKillHooks: false,
      triggerPassiveHit: false,
      showDamageNumber: false,
    });
    expect(res.finalDamage).toBe(Math.round(100 * (2 + dr * 100 * 0.02)));
  });

  it('Brittle Frost adds slow-scaled crit damage, extends slow by 0.25s, and spreads slow on crit', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.player.skillRanks = { y_ab2_1: 1, y_ab2_2a: 1 };
    world.recomputeStats(true);
    expect(world.skillMechanics.brittleFrost).toBe(true);
    expect(world.player.abilities[1].params.starfallSlowDuration).toBeCloseTo(3, 4);

    const target = spawnEnemy(world, 0, 0, 50000);
    const neighbor = spawnEnemy(world, 60, 0, 50000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    combat.statuses.applySlow(target, 2.0);

    const res = combat.damage.applyDamage(world, {
      source: 'projectile',
      target,
      baseDamage: 100,
      dirX: 1,
      dirY: 0,
      fromPlayer: true,
      canCrit: true,
      critChance: 1,
      critMultiplier: 2,
      applySourceModifiers: false,
      applyTargetModifiers: true,
      triggerOnHitHooks: false,
      triggerOnKillHooks: false,
      triggerPassiveHit: false,
      showDamageNumber: false,
    });
    // 30% slow => +30% bonus crit damage => 100 * (2.0 + 0.3) = 230
    expect(res.finalDamage).toBe(230);
    expect(target.slowTimer).toBeCloseTo(2.25, 5);
    expect(neighbor.slowTimer).toBeGreaterThan(0);
    expect(neighbor.slowStrength).toBeCloseTo(0.35, 5);
  });

  it('Cinder Cadence accelerates burn ticks with attack speed and triggers 1s of burn on Supernova Seal pull', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.player.skillRanks = { y_ab2_1: 1, y_ab2_2b: 1 };
    world.recomputeStats(true);
    expect(world.skillMechanics.cinderCadence).toBe(true);

    // Double attack speed => burn tick interval 0.25s instead of 0.5s.
    world.statResolver.finalStats.cooldown = 0.5;
    world.player.weaponCooldownTimer = 999; // keep auto-fire out of this test
    const enemy = spawnEnemy(world, 50, 0, 50000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    const ticks: number[] = [];
    combat.statuses.applyBurn(enemy, 20, 4);
    combat.statuses.tickEnemyStatuses(world, enemy, 0.26, (_e, dmg) => ticks.push(dmg));
    expect(ticks).toEqual([5]); // 20 dps * 0.25s

    // Supernova Seal pull: burning enemies instantly take 1 full second of burn damage.
    const hpBefore = enemy.hp;
    const sa = world.acquireSkyArrow()!;
    sa.x = enemy.x;
    sa.y = enemy.y;
    sa.z = 1;
    sa.vz = -1000;
    sa.delay = 0;
    sa.radius = 90;
    sa.damage = 0;
    sa.isFinal = true;
    sa.color = 0xfbbf24;
    sa.slowDuration = 0;
    sa.burnDuration = 0;
    sa.implodePull = true;
    sa.critChance = 0;
    sa.critMultiplier = 2;
    combat.updateSkyArrows(world, 0.01);
    // 20 dps burn * 1s = 20 instant damage (+1 minimum from the 0-damage starfall burst)
    expect(hpBefore - enemy.hp).toBeGreaterThanOrEqual(20);
  });
});
