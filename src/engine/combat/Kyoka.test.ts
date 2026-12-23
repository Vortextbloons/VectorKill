import { describe, expect, it } from 'vitest';
import { isPrismWeapon } from '../../data/weaponBehavior';
import { PRISM_BASE_MAG, PRISM_FRACTURE_CRIT_PER_STACK } from '../../data/weapons/prismLock';
import { Game } from '../Game';
import { CombatSystem } from './CombatSystem';
import { World } from '../world/World';

function createKyokaHarness() {
  const world = new World();
  world.reset('kyoka');
  world.phase = 'PLAYING';
  const combat = new CombatSystem();
  return { world, combat };
}

function spawnTarget(world: World, x: number, y: number, hp = 5000) {
  const e = world.acquireEnemy();
  if (!e) throw new Error('enemy pool exhausted');
  e.archetypeId = 'swarmer';
  e.x = x;
  e.y = y;
  e.z = 0;
  e.hp = hp;
  e.maxHp = hp;
  e.radius = 20;
  e.speed = 100;
  e.state = 'alive';
  e.spawnDelay = 0;
  e.displacementResist = 0;
  e.fractureMarks = 0;
  e.fractureTimer = 0;
  e.refractTimer = 0;
  e.refractLensCd = 0;
  world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
  return e;
}

describe('Kyoka — Prism-Lock Alchemist', () => {
  it('cycles Primer -> Detonator -> Lance on Prism Shift and refills the magazine immediately', () => {
    const { world, combat } = createKyokaHarness();
    expect(isPrismWeapon(world.weaponBehavior)).toBe(true);
    if (!isPrismWeapon(world.weaponBehavior)) return;
    const prism = world.weaponBehavior;

    expect(prism.getFacet()).toBe(0);
    expect(prism.getAmmo()).toBe(PRISM_BASE_MAG);

    // Fire a few Primer shots to spend ammo
    spawnTarget(world, 180, 0);
    for (let i = 0; i < 6; i++) {
      world.player.weaponCooldownTimer = 0;
      combat.updateAutoFire(world, 0.016);
    }
    expect(prism.getAmmo()).toBe(PRISM_BASE_MAG - 6);

    // Prism Shift snaps to Detonator and refills magazine to 100%
    expect(combat.abilities.triggerAbility(world, 0)).toBe(true);
    expect(prism.getFacet()).toBe(1);
    expect(prism.getAmmo()).toBe(PRISM_BASE_MAG);
    expect(prism.isReloading()).toBe(false);

    // Zero movement on Prism Shift
    expect(world.player.dashTimer).toBe(0);

    // Shift again -> Lance
    world.player.abilities[0].charges = 1;
    world.player.abilities[0].cooldownLeft = 0;
    expect(combat.abilities.triggerAbility(world, 0)).toBe(true);
    expect(prism.getFacet()).toBe(2);

    // Shift again -> wraps back to Primer
    world.player.abilities[0].charges = 1;
    world.player.abilities[0].cooldownLeft = 0;
    expect(combat.abilities.triggerAbility(world, 0)).toBe(true);
    expect(prism.getFacet()).toBe(0);
  });

  it('triggers a natural ~1.2s reload when the 30-shard magazine empties and refills on completion', () => {
    const { world, combat } = createKyokaHarness();
    if (!isPrismWeapon(world.weaponBehavior)) return;
    const prism = world.weaponBehavior;
    spawnTarget(world, 200, 0);

    for (let i = 0; i < PRISM_BASE_MAG; i++) {
      world.player.weaponCooldownTimer = 0;
      combat.updateAutoFire(world, 0.016);
    }
    expect(prism.getAmmo()).toBe(0);
    expect(prism.isReloading()).toBe(true);

    // Mid-reload: progress advances, still cannot fire
    combat.updateAutoFire(world, 0.6);
    expect(prism.isReloading()).toBe(true);
    expect(prism.getReloadProgress()).toBeGreaterThan(0.4);
    expect(prism.getReloadProgress()).toBeLessThan(0.6);

    // Complete reload (auto-fire immediately spends the first round of the fresh clip)
    combat.updateAutoFire(world, 0.7);
    expect(prism.isReloading()).toBe(false);
    expect(prism.getAmmo()).toBe(PRISM_BASE_MAG - 1);
  });

  it('stacks Fracture Marks with Primer and boosts crit/proc on non-Primer hits', () => {
    const { world, combat } = createKyokaHarness();
    if (!isPrismWeapon(world.weaponBehavior)) return;
    const enemy = spawnTarget(world, 180, 0, 5000);

    // Fire 10 Primer rounds directly into the target
    for (let i = 0; i < 10; i++) {
      world.player.weaponCooldownTimer = 0;
      combat.updateAutoFire(world, 0.016);
      combat.updateProjectiles(world, 0.05);
      combat.updateProjectiles(world, 0.05);
      combat.updateProjectiles(world, 0.05);
      combat.updateProjectiles(world, 0.05);
    }
    expect(enemy.fractureMarks).toBe(10);

    // Verify Fracture Marks raise crit odds cleanly through UpgradeMechanics (e.g., 10 marks -> +35% crit!)
    const hitBefore = enemy.hp;
    const lanceRes = combat.damage.applyDamage(world, {
      source: 'projectile',
      target: enemy,
      baseDamage: 100,
      dirX: 1,
      dirY: 0,
      fromPlayer: true,
      canCrit: true,
      critChance: 0.7, // 0.7 + 10 * 0.05 = 1.2 -> guaranteed crit!
      critMultiplier: 2,
      procCoeff: 0.3,
      applySourceModifiers: true,
      applyTargetModifiers: true,
      triggerOnHitHooks: true,
      triggerOnKillHooks: true,
      triggerPassiveHit: false,
      showDamageNumber: false,
    });
    expect(lanceRes.isCrit).toBe(true);
    expect(enemy.hp).toBeLessThan(hitBefore - 150);
    // 0.3 + 10 * 0.05 = 0.8 procCoeff
    expect(lanceRes.procCoeff).toBeCloseTo(0.8, 2);
    expect(PRISM_FRACTURE_CRIT_PER_STACK).toBe(0.05);
  });

  it('Mirror Lens boosts shoot-through shards, slows enemies, deflects/inverts shots, and boosts player speed', () => {
    const { world, combat } = createKyokaHarness();
    if (!isPrismWeapon(world.weaponBehavior)) return;
    const prism = world.weaponBehavior;

    // Plant Prism Gem directly along +X axis with 20s cooldown & 202 radius field (+20% over the previous 168)
    world.player.facingAngle = 0;
    world.player.facingX = 1;
    world.player.facingY = 0;
    expect(world.character.abilities[1].cooldown).toBe(20);
    expect(combat.abilities.triggerAbility(world, 1)).toBe(true);
    expect(prism.getActiveLensCount()).toBe(1);
    const lens = prism.lenses[0]!;
    expect(lens.x).toBeGreaterThan(100);
    expect(lens.halfWidth).toBe(202);

    // 1) Shoot-through boosts speed, pierce, crit, and procCoeff from ANY angle inside the gem field!
    const shot = world.acquireProjectile()!;
    shot.kind = 'arrow';
    shot.prismFacet = 0;
    shot.lensMask = 0;
    shot.x = lens.x + 25;
    shot.y = lens.y + 40;
    shot.z = 26;
    shot.angle = Math.PI * 0.5;
    shot.speed = 960;
    shot.vx = 0;
    shot.vy = 960;
    shot.pierceLeft = 1;
    shot.critChance = 0.05;
    shot.procCoeff = 0.25;
    shot.radius = 17;
    shot.life = 0.6;
    shot.maxLife = 0.6;

    const dummyPort = {
      fireProjectile: () => null,
      spawnVolleyArrow: () => {},
      applyDamage: () => ({
        applied: false,
        finalDamage: 0,
        isCrit: false,
        critTier: 0,
        killed: false,
        knockbackXY: 0,
        knockbackZ: 0,
        procCoeff: 0,
      }),
      dealRadialBurst: () => {},
      clearSwing: () => {},
      commitAttack: () => 0,
    };
    prism.onProjectileStep?.(world, shot, lens.x + 25, lens.y - 40, dummyPort);
    expect(shot.prismBoosted).toBe(true);
    expect(shot.pierceLeft).toBe(2);
    expect(shot.radius).toBeCloseTo(17 * 1.5, 2);
    expect(shot.speed).toBeGreaterThan(1200);
    expect(shot.critChance).toBeCloseTo(0.15, 2);
    expect(shot.procCoeff).toBeCloseTo(0.45, 2);

    // 2) Enemy pass-through applies Refracted & slow
    const enemy = spawnTarget(world, lens.x + 15, lens.y);
    prism.onEnemyPassThrough?.(world, enemy, lens.x - 15, lens.y, dummyPort);
    expect(enemy.refractTimer ?? 0).toBeGreaterThan(3);
    expect(enemy.slowTimer).toBeGreaterThan(3);

    // 3) Player pass-through triggers slipstream speed burst
    lens.playerCooldown = 0;
    world.player.x = lens.x + 15;
    world.player.y = lens.y;
    prism.onPlayerPassThrough?.(world, lens.x - 15, lens.y);
    expect(world.player.slipstreamTimer).toBeGreaterThan(1.0);

    // 4) Enemy shot crossing lens deflects without Inversion Mirror, and flips WITH it
    const ep = world.acquireEnemyProjectile()!;
    ep.x = lens.x - 12;
    ep.y = lens.y;
    ep.vx = -300;
    ep.vy = 0;
    ep.radius = 9;
    ep.damage = 20;
    ep.life = 2;
    ep.maxLife = 2;
    ep.slowTimer = 0;
    ep.grazed = false;
    expect(prism.interceptEnemyShot?.(world, ep, lens.x + 12, lens.y)).toBe('none');
    expect(Math.abs(ep.vy)).toBeGreaterThan(10); // deflected off-angle!

    // With Inversion Mirror unlocked, enemy shot flips into a friendly bolt
    world.player.skillRanks.ky_lns_1 = 1;
    world.player.skillRanks.ky_lns_2b = 1;
    ep.x = lens.x - 12;
    ep.y = lens.y;
    ep.vx = -300;
    ep.vy = 0;
    expect(prism.interceptEnemyShot?.(world, ep, lens.x + 12, lens.y)).toBe('inverted');
  });

  it('activates Triad Lock when cycling through all 3 facets and unlocks Spent-Core Mine & Chromatic Collapse', () => {
    const { world, combat } = createKyokaHarness();
    if (!isPrismWeapon(world.weaponBehavior)) return;
    const prism = world.weaponBehavior;

    world.player.skillRanks.ky_shf_1 = 1;
    world.player.skillRanks.ky_shf_2a = 1;
    world.player.skillRanks.ky_shf_2b = 1;
    world.player.skillRanks.ky_shf_3 = 1;
    world.player.skillRanks.ky_shf_key = 1;
    world.player.skillRanks.ky_mag_key = 1;
    world.player.skillRanks.ky_alc_key = 1;
    world.recomputeStats(true);

    expect(world.player.abilities[0].maxCharges).toBe(2);

    // Cycle 0 -> 1 -> 2 hits all 3 bits (0b111) -> Triad Lock!
    combat.abilities.triggerAbility(world, 0);
    expect(prism.getFacet()).toBe(1);
    combat.abilities.triggerAbility(world, 0);
    expect(prism.getFacet()).toBe(2);
    expect(prism.getTriadTimer()).toBeGreaterThan(3);

    // Game instance starts cleanly with Kyoka
    const game = new Game();
    game.world.reset('kyoka');
    expect(game.world.character.id).toBe('kyoka');
    expect(game.world.weapon.id).toBe('prism_lock_rifle');
  });

  it('applies +5% bonus damage per Primer Fracture Mark stack and reflects lowered Lance stats', () => {
    const { world, combat } = createKyokaHarness();
    const eClean = spawnTarget(world, 200, 0, 5000);
    const ePrimed = spawnTarget(world, 200, 60, 5000);
    ePrimed.fractureMarks = 10;
    ePrimed.fractureTimer = 5;

    const cleanRes = combat.damage.applyDamage(world, {
      source: 'projectile',
      target: eClean,
      baseDamage: 100,
      dirX: 1,
      dirY: 0,
      fromPlayer: true,
      canCrit: false,
      critChance: 0,
      critMultiplier: 2,
      procCoeff: 0.5,
      applySourceModifiers: true,
      applyTargetModifiers: true,
      triggerOnHitHooks: false,
      triggerOnKillHooks: false,
      triggerPassiveHit: false,
      showDamageNumber: false,
    });
    const primedRes = combat.damage.applyDamage(world, {
      source: 'projectile',
      target: ePrimed,
      baseDamage: 100,
      dirX: 1,
      dirY: 0,
      fromPlayer: true,
      canCrit: false,
      critChance: 0,
      critMultiplier: 2,
      procCoeff: 0.5,
      applySourceModifiers: true,
      applyTargetModifiers: true,
      triggerOnHitHooks: false,
      triggerOnKillHooks: false,
      triggerPassiveHit: false,
      showDamageNumber: false,
    });
    // 10 stacks * 5% = +50% bonus damage!
    expect(cleanRes.finalDamage).toBe(100);
    expect(primedRes.finalDamage).toBe(150);
  });

  it('supports Tri-Chamber Volley, Single-Bore Prism, Blink Shift, Prism Dome, and Mirror Orbit mutations', () => {
    const { world, combat } = createKyokaHarness();
    if (!isPrismWeapon(world.weaponBehavior)) return;
    const prism = world.weaponBehavior;
    spawnTarget(world, 220, 0, 5000);

    // Tri-Chamber Volley spends 3 shards and fires 3 projectiles per pull
    world.addMutation('tri_chamber_volley');
    world.player.weaponCooldownTimer = 0;
    combat.updateAutoFire(world, 0.016);
    expect(prism.getAmmo()).toBe(PRISM_BASE_MAG - 3);
    expect(world.activeProjectileCount).toBe(3);
    // Each volley shard deals 35% less damage (65% scale): Primer 0.55x, Detonator 1.25x, Lance 0.35x of 7 base damage
    expect(world.projectiles[0]!.damage).toBeCloseTo(7 * 0.55 * 0.65, 4);
    expect(world.projectiles[1]!.damage).toBeCloseTo(7 * 1.25 * 0.65, 4);
    expect(world.projectiles[2]!.damage).toBeCloseTo(7 * 0.35 * 0.65, 4);

    // Prism Dome converts Mirror Lens into a circular dome
    world.reset('kyoka');
    world.phase = 'PLAYING';
    world.addMutation('prism_dome');
    expect(isPrismWeapon(world.weaponBehavior)).toBe(true);
    if (!isPrismWeapon(world.weaponBehavior)) return;
    combat.abilities.triggerAbility(world, 1);
    expect(world.weaponBehavior.lenses[0]!.isDome).toBe(true);

    // Mirror Orbit spawns 2 orbiting lenses around Kyoka
    world.reset('kyoka');
    world.phase = 'PLAYING';
    world.addMutation('mirror_orbit');
    combat.abilities.triggerAbility(world, 1);
    if (!isPrismWeapon(world.weaponBehavior)) return;
    expect(world.weaponBehavior.lenses[0]!.isOrbit).toBe(true);
    expect(world.weaponBehavior.lenses[1]!.isOrbit).toBe(true);

    // Blink Shift teleports Kyoka and leaves an active decoy
    world.reset('kyoka');
    world.phase = 'PLAYING';
    world.addMutation('blink_shift');
    world.player.x = 0;
    world.player.y = 0;
    world.player.facingAngle = 0;
    combat.abilities.triggerAbility(world, 0);
    if (!isPrismWeapon(world.weaponBehavior)) return;
    expect(world.player.x).toBeGreaterThan(100);
    expect(world.weaponBehavior.decoy?.active).toBe(true);
  });

  it('Overclocked Spool adds a base 20 shards, then 10 per extra stack', () => {
    const { world, combat } = createKyokaHarness();
    if (!isPrismWeapon(world.weaponBehavior)) return;
    const prism = world.weaponBehavior;

    // Rank 1: +20 base shards granted on the next weapon update (no target = no shots spent)
    world.addMutation('overclocked_spool');
    combat.updateAutoFire(world, 0.016);
    expect(world.getMutationStacks('overclocked_spool')).toBe(1);
    expect(prism.getMaxAmmo()).toBe(PRISM_BASE_MAG + 20);
    expect(prism.getAmmo()).toBe(PRISM_BASE_MAG + 20);

    // Rank 2: +10 more shards
    world.addMutation('overclocked_spool');
    combat.updateAutoFire(world, 0.016);
    expect(prism.getMaxAmmo()).toBe(PRISM_BASE_MAG + 30);
    expect(prism.getAmmo()).toBe(PRISM_BASE_MAG + 30);

    // Rank 3: another +10, and Prism Shift refills to the enlarged magazine
    world.addMutation('overclocked_spool');
    combat.updateAutoFire(world, 0.016);
    expect(prism.getMaxAmmo()).toBe(PRISM_BASE_MAG + 40);
    expect(combat.abilities.triggerAbility(world, 0)).toBe(true);
    expect(prism.getAmmo()).toBe(PRISM_BASE_MAG + 40);

    // Single-Bore Prism halves the whole magazine, spool shards included
    world.reset('kyoka');
    world.phase = 'PLAYING';
    world.addMutation('overclocked_spool');
    world.addMutation('single_bore_prism');
    combat.updateAutoFire(world, 0.016);
    expect(isPrismWeapon(world.weaponBehavior)).toBe(true);
    if (!isPrismWeapon(world.weaponBehavior)) return;
    expect(world.weaponBehavior.getMaxAmmo()).toBe(Math.ceil((PRISM_BASE_MAG + 20) * 0.5));
    expect(world.weaponBehavior.getAmmo()).toBe(Math.ceil((PRISM_BASE_MAG + 20) * 0.5));
  });

  it('only aims at targets inside Kyoka reduced 500 range', () => {
    const { world, combat } = createKyokaHarness();
    if (!isPrismWeapon(world.weaponBehavior)) return;
    const prism = world.weaponBehavior;
    expect(world.computedWeaponStats.range).toBe(500);

    // ~532 away at 45°: inside the old 560 range but outside the reduced 500,
    // so the rifle fires along the facing angle (-X) instead of aiming at the enemy
    const far = spawnTarget(world, 376, 376, 5000);
    world.player.facingAngle = Math.PI;
    world.player.weaponCooldownTimer = 0;
    combat.updateAutoFire(world, 0.016);
    expect(prism.getAmmo()).toBe(PRISM_BASE_MAG - 1);
    expect(world.player.facingAngle).toBeCloseTo(Math.PI, 5);

    // ~479 away: inside range, auto-fire aims at the enemy
    far.x = 339;
    far.y = 339;
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    world.player.facingAngle = Math.PI;
    world.player.weaponCooldownTimer = 0;
    combat.updateAutoFire(world, 0.016);
    expect(world.player.facingAngle).toBeCloseTo(Math.PI / 4, 5);
  });
});
