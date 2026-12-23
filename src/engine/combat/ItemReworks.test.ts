import { describe, expect, it } from 'vitest';
import { BURN_DURATION, ITEM_MAP } from '../../data/items';
import { LootSystem } from '../LootSystem';
import { PhysicsSystem } from '../PhysicsSystem';
import { World } from '../world/World';
import { CombatSystem } from './CombatSystem';

function spawnEnemy(world: World, x: number, y: number, hp = 500) {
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

describe('Rare & Legendary Item Reworks', () => {
  it('Lightning Rod plants max 2 coils on cast and triggers thunderclap on weapon attack and chain lightning', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addItem('storm_coil');

    world.player.x = 0;
    world.player.y = 0;
    expect(combat.triggerAbility(world, 1)).toBe(true);
    world.player.x = 220;
    expect(combat.triggerAbility(world, 0)).toBe(true);
    expect(world.activeStormCoilCount).toBe(2);

    // Planting a 3rd coil replaces the oldest, keeping max 2 active.
    world.player.x = 400;
    world.player.abilities[1].charges = 1;
    expect(combat.triggerAbility(world, 1)).toBe(true);
    expect(world.activeStormCoilCount).toBe(2);

    // Weapon projectile flying near a coil triggers a thunderclap damaging nearby enemies.
    const coil = world.stormCoils[0]!;
    const target = spawnEnemy(world, coil.x + 80, coil.y, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    const proj = world.acquireProjectile()!;
    proj.x = coil.x;
    proj.y = coil.y;
    proj.z = 24;
    proj.radius = 28;
    proj.life = 0.5;
    proj.maxLife = 0.5;
    proj.pierceLeft = 3;
    proj.damage = 25;
    combat.updateProjectiles(world, 0.016);
    expect(target.hp).toBeLessThan(1000);
    expect(coil.triggerCooldown).toBeGreaterThan(0);

    // Chain lightning arcs to an off-cooldown coil and triggers thunderclap.
    coil.triggerCooldown = 0;
    const hpAfterProj = target.hp;
    const chainOrigin = spawnEnemy(world, coil.x - 120, coil.y, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    combat.damage.chainLightning(world, chainOrigin.x, chainOrigin.y, 20, chainOrigin.id, 30, 3);
    expect(target.hp).toBeLessThan(hpAfterProj);
  });

  it('Blood Tether drops Blood Orbs on crit, heals when hurt, and stacks 3x overcharge at full HP', () => {
    const world = new World();
    const combat = new CombatSystem();
    const loot = new LootSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.addItem('vampiric_knot');

    const enemy = spawnEnemy(world, 60, 0, 1000);
    const proj = world.acquireProjectile()!;
    proj.damage = 40;
    combat.hooks.runOnHit(world, proj, enemy, 1, 40, { xy: 0, z: 0 });
    expect(world.activeBloodOrbCount).toBe(1);

    // Picking up while hurt heals 5 HP.
    world.player.hp = world.player.maxHp - 15;
    const orb = world.bloodOrbs[0]!;
    orb.x = world.player.x;
    orb.y = world.player.y;
    orb.z = 0;
    loot.update(world, 0.016);
    expect(world.player.hp).toBe(world.player.maxHp - 10);
    expect(world.player.bloodOverchargeStacks).toBe(0);

    // Picking up 4 orbs at full HP caps overcharge at 3 stacks.
    world.player.hp = world.player.maxHp;
    for (let i = 0; i < 4; i++) {
      combat.hooks.runOnHit(world, proj, enemy, 1, 40, { xy: 0, z: 0 });
      const o = world.bloodOrbs[0]!;
      o.x = world.player.x;
      o.y = world.player.y;
      o.z = 0;
      loot.update(world, 0.016);
    }
    expect(world.player.bloodOverchargeStacks).toBe(3);

    // Next weapon attack consumes all 3 stacks for +150% damage (2.5x) and +90% size (1.9x).
    const baseDmg = world.computedWeaponStats.damage;
    const baseArea = world.computedWeaponStats.area;
    world.player.weaponCooldownTimer = 0;
    combat.updateAutoFire(world, 0.016);
    expect(world.player.bloodOverchargeStacks).toBe(0);
    const shot = world.projectiles[world.activeProjectileCount - 1]!;
    expect(shot.damage).toBeCloseTo(baseDmg * 2.5, 2);
    expect(shot.scale).toBeCloseTo(baseArea * 1.9, 2);
  });

  it('Wildfire Talisman spreads burn to touching enemies and refreshes nearby timers on launch/dash', () => {
    const world = new World();
    const combat = new CombatSystem();
    const physics = new PhysicsSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addItem('ashen_talisman');

    const a = spawnEnemy(world, 0, 0, 1000);
    const b = spawnEnemy(world, 34, 0, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    combat.statuses.applyBurn(a, 20, BURN_DURATION);
    combat.statuses.tickEnemyStatuses(world, a, 0.016, () => {});
    expect(b.burnTimer).toBe(BURN_DURATION);

    // Launching a burning enemy refreshes nearby burn timers back to full duration.
    a.burnTimer = 1.0;
    b.burnTimer = 0.8;
    combat.damage.applyDamage(world, {
      source: 'projectile',
      target: a,
      baseDamage: 10,
      dirX: 1,
      dirY: 0,
      fromPlayer: true,
      canCrit: false,
      knockbackZ: 180,
      applySourceModifiers: false,
      applyTargetModifiers: false,
      triggerOnHitHooks: false,
      triggerOnKillHooks: false,
      triggerPassiveHit: false,
      showDamageNumber: false,
    });
    expect(b.burnTimer).toBe(BURN_DURATION);

    // Dashing past a burning enemy also refreshes nearby burn timers.
    a.burnTimer = 0.9;
    a.burnRefreshCooldown = 0;
    b.burnTimer = 0.7;
    world.player.x = 0;
    world.player.y = 0;
    world.player.dashTimer = 0.12;
    world.player.dashDirX = 1;
    world.player.dashDirY = 0;
    world.player.dashSpeed = 100;
    physics.updatePlayer(world, { x: 1, y: 0, magnitude: 1 }, 0.016, {
      onWildfireDashRefresh: (x, y, excludeId) => {
        combat.statuses.refreshNearbyBurns(world, x, y, 175, BURN_DURATION, excludeId);
      },
    });
    expect(b.burnTimer).toBe(BURN_DURATION);
  });

  it('Seismic Anvil grants +40% airborne damage from all sources and domino-launches at 70% height', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addItem('seismic_anvil');

    const grounded = spawnEnemy(world, 40, 0, 1000);
    const airborne = spawnEnemy(world, 80, 0, 1000);
    airborne.z = 40;
    const baseReq = {
      source: 'dot' as const,
      baseDamage: 100,
      dirX: 1,
      dirY: 0,
      fromPlayer: true,
      canCrit: false,
      applySourceModifiers: false,
      applyTargetModifiers: false,
      triggerOnHitHooks: false,
      triggerOnKillHooks: false,
      triggerPassiveHit: false,
      showDamageNumber: false,
    };
    expect(combat.damage.applyDamage(world, { ...baseReq, target: grounded }).finalDamage).toBe(100);
    expect(combat.damage.applyDamage(world, { ...baseReq, target: airborne }).finalDamage).toBe(140);

    // Domino landing shockwave launches nearby enemies at 70% of source launch velocity.
    airborne.lastLaunchVz = 300;
    airborne.launchAoeDamage = 40;
    airborne.launchAoeRadius = 110;
    airborne.seismicChainDepth = 0;
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    combat.handleLandingAoe(world, airborne);
    expect(grounded.vz).toBeCloseTo(210, 1);
  });

  it('Brass Hourglass slows nearby foes/bolts 50% for 1.5s and replays the ability 1.2s later', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    const baseCd = world.player.abilities[1].cooldownMax;
    world.addItem('chrono_hourglass');
    expect(world.player.abilities[1].cooldownMax).toBeCloseTo(baseCd * 0.85, 2);

    const enemy = spawnEnemy(world, 100, 0, 1000);
    const ep = world.acquireEnemyProjectile()!;
    ep.x = 80;
    ep.y = 0;
    ep.vx = -200;
    ep.vy = 0;
    ep.life = 3;
    ep.maxLife = 3;
    ep.damage = 10;
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    expect(combat.triggerAbility(world, 1)).toBe(true);
    expect(world.activeTimeGhostCount).toBe(1);
    expect(enemy.slowTimer).toBeCloseTo(1.5, 2);
    expect(enemy.slowStrength).toBeCloseTo(0.5, 2);
    expect(ep.slowTimer).toBeCloseTo(1.5, 2);
    expect(ep.slowMult).toBeCloseTo(0.5, 2);

    const hpBeforeReplay = enemy.hp;
    combat.updateItemEntities(world, 1.3);
    expect(world.activeTimeGhostCount).toBe(0);
    expect(enemy.hp).toBeLessThan(hpBeforeReplay);
  });

  it('Folding Mirror unfolds on SPACE, mimics weapon attacks, and reflects enemy bolts at 3x damage', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.addItem('twin_mirror');

    expect(combat.triggerAbility(world, 0)).toBe(true);
    expect(world.activeMirrorSilhouetteCount).toBe(1);
    const mirror = world.mirrorSilhouettes[0]!;
    expect(mirror.life).toBe(5);

    // Enemy projectile hitting the mirror is reflected as a 3x player projectile.
    const ep = world.acquireEnemyProjectile()!;
    ep.x = mirror.x;
    ep.y = mirror.y;
    ep.vx = 150;
    ep.vy = 0;
    ep.radius = 9;
    ep.damage = 12;
    ep.life = 2;
    ep.maxLife = 2;
    combat.updateEnemyAttacksAndTelegraphs(world, 0.016);
    expect(world.activeEnemyProjectileCount).toBe(0);
    expect(world.activeProjectileCount).toBe(1);
    expect(world.projectiles[0]!.damage).toBe(36);
    expect(world.projectiles[0]!.vx).toBeLessThan(0);

    // Weapon auto-fire (once charge completes) is mirrored from opposite angle at 60% damage.
    const projBefore = world.activeProjectileCount;
    world.player.chargeTimer = 0;
    world.player.weaponCooldownTimer = 0;
    combat.updateAutoFire(world, 0.016);
    expect(world.activeProjectileCount).toBe(projBefore + 2);
    const main = world.projectiles[projBefore]!;
    const echoed = world.projectiles[projBefore + 1]!;
    expect(echoed.damage).toBeCloseTo(main.damage * 0.6, 2);
  });

  it('Phoenix Ember grants active attack speed + burn aura while ready and spends it for 500 kills on revive', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    const baseCd = world.computedWeaponStats.cooldown;
    world.addItem('phoenix_ember');
    expect(world.player.phoenixKillsLeft).toBe(0);
    expect(world.computedWeaponStats.cooldown).toBeCloseTo(baseCd / 1.2, 3);

    const enemy = spawnEnemy(world, 50, 0, 1000);
    const proj = world.acquireProjectile()!;
    proj.damage = 40;
    combat.hooks.runOnHit(world, proj, enemy, 0, 40, { xy: 0, z: 0 });
    expect(enemy.burnTimer).toBeGreaterThan(0);

    // Dying revives at 50% HP, spends the aura, and requires 500 kills to recharge.
    world.player.hp = 10;
    combat.hurtPlayer(world, 999, 1, 0);
    expect(world.player.hp).toBe(Math.round(world.player.maxHp * 0.5));
    expect(world.player.phoenixKillsLeft).toBe(500);
    expect(world.computedWeaponStats.cooldown).toBeCloseTo(baseCd, 3);

    // Killing enemies decrements the recharge counter.
    const victim = spawnEnemy(world, 30, 0, 1);
    combat.killEnemy(world, victim, 1, 0, true, 'launch');
    expect(world.player.phoenixKillsLeft).toBe(499);
  });

  it('Catalyst Core Fractures enemies with 2+ conditions and spreads them to nearby foes', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addItem('catalyst_core');
    expect(ITEM_MAP.catalyst_core?.rarity).toBe('legendary');

    const src = spawnEnemy(world, 0, 0, 1000);
    const neighbor = spawnEnemy(world, 60, 0, 1000);
    combat.statuses.applyBurn(src, 15, 4);
    combat.statuses.applySlow(src, 3, 0.35);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    combat.statuses.tickEnemyStatuses(
      world,
      src,
      0.016,
      () => {},
      (e, rad, dmg) => combat.damage.triggerCatalystFracture(world, e, rad, dmg),
    );

    expect(src.catalystCooldown).toBeCloseTo(1.0, 2);
    expect(neighbor.hp).toBeLessThan(1000);
    expect(neighbor.burnTimer).toBeGreaterThan(0);
    expect(neighbor.slowTimer).toBeGreaterThan(0);
  });

  it('Catalyst Core counts Fracture and Weaken as conditions and spreads them', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addItem('catalyst_core');

    const src = spawnEnemy(world, 0, 0, 1000);
    const neighbor = spawnEnemy(world, 60, 0, 1000);
    src.fractureMarks = 4;
    src.fractureTimer = 5;
    src.weakenTimer = 2;
    src.weakenStacks = 2;
    src.weakenPower = 2;
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    combat.statuses.tickEnemyStatuses(
      world,
      src,
      0.016,
      () => {},
      (e, rad, dmg) => combat.damage.triggerCatalystFracture(world, e, rad, dmg),
    );

    expect(src.catalystCooldown).toBeGreaterThan(0);
    expect(neighbor.fractureMarks).toBeGreaterThanOrEqual(4);
    expect(neighbor.weakenTimer).toBeGreaterThan(0);
    expect(neighbor.weakenStacks).toBeGreaterThanOrEqual(2);
  });

  it('Catalyst Core fracture below the proc floor still damages but does not spread conditions', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addItem('catalyst_core');

    const src = spawnEnemy(world, 0, 0, 1000);
    const neighbor = spawnEnemy(world, 60, 0, 1000);
    src.lastProcCoeff = 0.1; // fracture lineage 0.1 x 0.6 = 0.06 < floor: no chain-spread
    combat.statuses.applyBurn(src, 15, 4);
    combat.statuses.applySlow(src, 3, 0.35);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    combat.statuses.tickEnemyStatuses(
      world,
      src,
      0.016,
      () => {},
      (e, rad, dmg) => combat.damage.triggerCatalystFracture(world, e, rad, dmg),
    );

    expect(neighbor.hp).toBeLessThan(1000); // fracture damage still applies
    expect(neighbor.burnTimer).toBe(0);
    expect(neighbor.slowTimer).toBe(0);
  });

  it('Lead Weight boosts vertical launch height by 20% and airborne damage by 15%', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    const baseZ = world.computedWeaponStats.knockbackZ;
    world.addItem('lead_weight');
    expect(world.computedWeaponStats.knockbackZ).toBeCloseTo(baseZ * 1.2, 2);

    const grounded = spawnEnemy(world, 40, 0, 1000);
    const airborne = spawnEnemy(world, 80, 0, 1000);
    airborne.z = 30;
    const req = {
      source: 'projectile' as const,
      baseDamage: 100,
      dirX: 1,
      dirY: 0,
      fromPlayer: true,
      canCrit: false,
      applySourceModifiers: true,
      applyTargetModifiers: false,
      triggerOnHitHooks: false,
      triggerOnKillHooks: false,
      triggerPassiveHit: false,
      showDamageNumber: false,
    };
    expect(combat.damage.applyDamage(world, { ...req, target: grounded }).finalDamage).toBe(100);
    expect(combat.damage.applyDamage(world, { ...req, target: airborne }).finalDamage).toBe(115);
  });

  it('Tempo Metronome cuts ability cooldowns by 5% and grants +12% attack speed for 2.5s on cast', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    const baseAbCd = world.player.abilities[1].cooldownMax;
    const baseAtkCd = world.computedWeaponStats.cooldown;
    world.addItem('tempo_metronome');
    expect(world.player.abilities[1].cooldownMax).toBeCloseTo(baseAbCd * 0.95, 2);

    expect(combat.triggerAbility(world, 1)).toBe(true);
    expect(world.player.metronomeTimer).toBeCloseTo(2.5, 2);
    expect(world.computedWeaponStats.cooldown).toBeCloseTo(baseAtkCd / 1.12, 3);
  });

  it('Spiked Pauldron grants 5% DR and knocks back + slows attackers on HP or barrier hit', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addItem('jade_ward');
    world.addItem('spiked_pauldron');
    expect(world.computedWeaponStats.damageReduction).toBeCloseTo(0.05, 3);

    const attacker = spawnEnemy(world, 30, 0, 500);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    // Barrier absorbs the entire hit; Spiked Pauldron must still retaliate.
    combat.hurtPlayer(world, 10, 1, 0);
    expect(world.player.hp).toBe(world.player.maxHp);
    expect(attacker.vx).toBeGreaterThan(200);
    expect(attacker.slowTimer).toBeCloseTo(1.5, 2);
  });

  it('Gilded Magnet boosts XP gained by 20% and increases magnet radius', () => {
    const world = new World();
    const loot = new LootSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    const baseMag = world.computedWeaponStats.magnetRadius;
    world.addItem('gilded_magnet');
    expect(world.computedWeaponStats.magnetRadius).toBeGreaterThan(baseMag);

    const gem = world.acquireGem()!;
    gem.x = world.player.x;
    gem.y = world.player.y;
    gem.z = 0;
    gem.value = 10;
    loot.update(world, 0.016);
    expect(world.player.xp).toBe(12);
  });

  it('Ricochet Spurs triggers bonus wall-slam damage and stun shockwave on wall and enemy slams', () => {
    const world = new World();
    const combat = new CombatSystem();
    const physics = new PhysicsSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addItem('ricochet_spurs');

    // Arena wall slam
    const wallVictim = spawnEnemy(world, world.map.halfWidth - 20, 0, 1000);
    wallVictim.vx = 400;
    wallVictim.lastHitByPlayer = true;
    const bystander = spawnEnemy(world, world.map.halfWidth - 65, 0, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    physics.updateEnemies(world, 0.05, {
      onEnemyDamage: (enemy, baseDamage, dirX, dirY, source, isWallSlam) => {
        combat.damage.applyDamage(world, {
          source,
          target: enemy,
          baseDamage,
          dirX,
          dirY,
          fromPlayer: true,
          canCrit: false,
          applySourceModifiers: false,
          applyTargetModifiers: false,
          triggerOnHitHooks: false,
          triggerOnKillHooks: true,
          triggerPassiveHit: false,
          showDamageNumber: false,
          isWallSlam,
        });
      },
      onRicochetShockwave: (x, y, excludeId) => {
        combat.damage.triggerRicochetShockwave(world, x, y, excludeId);
      },
    });
    expect(wallVictim.hp).toBeLessThan(1000);
    expect(wallVictim.stunTimer).toBeGreaterThan(0);
    expect(bystander.hp).toBeLessThan(1000);
    expect(bystander.stunTimer).toBeGreaterThan(0);
  });

  it('Bounty Seal marks highest-HP enemy every 10s, resets SPACE CD, and drops a merged XP gem on kill', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addItem('bounty_seal');

    const lowHp = spawnEnemy(world, 100, 0, 100);
    const highHp = spawnEnemy(world, 150, 0, 600);
    highHp.xpValue = 5;
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    combat.updateMoveHooks(world, 10.1, 0);
    expect(lowHp.bountyTimer).toBe(0);
    expect(highHp.bountyTimer).toBeGreaterThan(0);

    // Spend SPACE charge and verify killing the marked target resets it & drops a merged gem.
    world.player.abilities[0].charges = 0;
    world.player.abilities[0].cooldownLeft = 4;
    combat.killEnemy(world, highHp, 1, 0, true, 'launch');
    expect(world.player.abilities[0].charges).toBe(world.player.abilities[0].maxCharges);
    expect(world.player.abilities[0].cooldownLeft).toBe(0);
    expect(world.activeGemCount).toBeGreaterThanOrEqual(2);
    const maxGemValue = Math.max(
      ...world.xpGems.slice(0, world.activeGemCount).map((g) => g.value),
    );
    expect(maxGemValue).toBeGreaterThanOrEqual(20);
  });
});
