import { describe, expect, it, vi } from 'vitest';
import { ITEMS } from '../../data/items';
import { getSkillTreeForCharacter } from '../../data/skillTrees';
import { Game } from '../Game';
import { PhysicsSystem } from '../PhysicsSystem';
import { CombatSystem } from './CombatSystem';
import { World } from '../world/World';

function spawnTestEnemy(world: World, x: number, y: number, hp = 100) {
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

describe('CombatSystem correctness & architectural regressions', () => {
  it('P0.1: uncapped items keep chest rewards available at any stack count', () => {
    const game = new Game();
    const w = game.world;
    w.reset('kensei');
    w.phase = 'PLAYING';
    w.player.hp = 20;

    // Stack every item well past its old cap; the chest pool must never exhaust.
    for (const item of ITEMS) {
      for (let i = 0; i < 25; i++) w.addItem(item.id);
    }

    w.player.pendingChests.push('rare', 'legendary');

    const opened = game.checkPendingModals();
    expect(opened).toBe(true);
    expect(w.phase).toBe('CHEST');
    expect(w.pendingChoices.length).toBe(1);
    expect(w.pendingChoices.every((c) => c.infinite)).toBe(true);
    // Remaining chest stays queued until this one is picked.
    expect(w.player.pendingChests).toEqual(['legendary']);
  });

  it('P0.2: normalizes killEnemy knockback directions consistently across distances and zero vectors', () => {
    const world = new World();
    const combat = new CombatSystem();

    const near = spawnTestEnemy(world, 10, 0, 1);
    const far = spawnTestEnemy(world, 1000, 0, 1);
    const zero = spawnTestEnemy(world, 0, 0, 1);

    combat.killEnemy(world, near, 1, 0, true, 'launch');
    combat.killEnemy(world, far, 1000, 0, true, 'launch');
    combat.killEnemy(world, zero, 0, 0, true, 'launch');

    const nearSpeed = Math.hypot(near.vx, near.vy);
    const farSpeed = Math.hypot(far.vx, far.vy);
    const zeroSpeed = Math.hypot(zero.vx, zero.vy);

    expect(farSpeed).toBeCloseTo(nearSpeed, 3);
    expect(zeroSpeed).toBeCloseTo(nearSpeed, 3);
    expect(Number.isFinite(zero.deathSplitAngle)).toBe(true);
  });

  it("P0.3: triggers Reaper's Bell every 10 kills on non-projectile kills (ability, dot, chain lightning, brazier)", () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.addItem('reapers_bell');

    const sources = ['ability', 'dot', 'chain_lightning', 'brazier'] as const;
    for (const source of sources) {
      world.player.weaponCooldownTimer = 1.0;
      world.player.abilities[0].charges = 0;
      world.player.abilities[0].cooldownLeft = 4.0;
      for (let k = 0; k < 9; k++) {
        combat.killEnemy(world, spawnTestEnemy(world, 50, 50, 10), 50, 50, true, 'launch', source);
      }
      expect(world.player.weaponCooldownTimer).toBe(1.0);
      expect(world.player.abilities[0].cooldownLeft).toBe(4.0);
      combat.killEnemy(world, spawnTestEnemy(world, 50, 50, 10), 50, 50, true, 'launch', source);
      expect(world.player.weaponCooldownTimer).toBeLessThan(1.0);
      expect(world.player.abilities[0].cooldownLeft).toBeLessThan(4.0);
    }
  });

  it('charges once while moving and spends Static Anklet on just the first hit', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.addItem('static_anklet');
    combat.updateMoveHooks(world, 2, 0);
    expect(world.player.staticCharge).toBe(0);
    combat.updateMoveHooks(world, 2, 1);
    combat.updateMoveHooks(world, 1, 1);
    expect(world.player.staticCharge).toBe(1);

    const enemy = spawnTestEnemy(world, 30, 0, 500);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    const shot = world.acquireProjectile()!;
    shot.damage = 100;
    for (let i = 0; i < 2; i++) {
      combat.hooks.runOnHit(world, shot, enemy, 0, 100, { xy: 0, z: 0 });
    }
    expect(world.player.staticCharge).toBe(0);
    expect(enemy.hp).toBe(415); // 500 - 85 (one Static Anklet shock at 85% weapon damage)
    const events: string[] = [];
    world.events.drain((ev) => events.push(ev.type));
    expect(events.filter((type) => type.startsWith('static_'))).toEqual(['static_ready', 'static_release']);
  });

  it('stacks bleed and fire across a crowd without repeating their initial cues', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.addItem('crimson_needle');
    world.addItem('ashen_talisman');
    const shot = world.acquireProjectile()!;
    shot.damage = 100;
    const enemies = [spawnTestEnemy(world, 30, 0), spawnTestEnemy(world, 50, 0)];
    const events: string[] = [];
    for (let i = 1; i <= 2; i++) {
      for (const enemy of enemies) {
        combat.hooks.runOnHit(world, shot, enemy, 0, 100, { xy: 0, z: 0 });
        expect(enemy.bleedStacks).toBe(i);
        expect(enemy.burnStacks).toBe(i);
        expect(enemy.burnTimer).toBe(4);
      }
      world.events.drain((ev) => events.push(ev.type));
    }
    expect(events.sort()).toEqual(['bleed_apply', 'ignite']);
  });

  it('P0.3: guards Shatter Gauntlet against infinite recursion on dense kill clusters', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.addItem('shatter_gauntlet');
    world.addItem('shatter_gauntlet');
    world.addItem('shatter_gauntlet');

    for (let i = 0; i < 12; i++) {
      spawnTestEnemy(world, i * 6, 0, 1);
    }
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    expect(() => {
      combat.killEnemy(world, world.enemies[0]!, 1, 0, true, 'launch', 'projectile');
    }).not.toThrow();

    expect(world.kills).toBeGreaterThanOrEqual(2);
  });

  it('regression: bleed-tick kill with Mark of Ruin bursts instead of dereferencing a null world', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('mark_of_ruin');

    const victim = spawnTestEnemy(world, 0, 0, 10);
    victim.markedTimer = 5; // marked, so Mark of Ruin's kill burst triggers on death
    const bystander = spawnTestEnemy(world, 40, 0, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    combat.statuses.applyBleed(victim, 1000, 5);
    // Mirrors Game.handleTickBleed: damage applied directly, outside CombatSystem.withWorld.
    const handleTickBleed = (enemy: typeof victim, dmg: number): void => {
      combat.damage.applyDamage(world, {
        source: 'dot',
        target: enemy,
        baseDamage: dmg,
        dirX: -enemy.facingX,
        dirY: -enemy.facingY,
        fromPlayer: true,
        canCrit: false,
        applySourceModifiers: false,
        applyTargetModifiers: false,
        triggerOnHitHooks: false,
        triggerOnKillHooks: true,
        triggerPassiveHit: false,
        showDamageNumber: true,
      });
    };

    expect(() => combat.statuses.tickEnemyStatuses(world, victim, 0.6, handleTickBleed)).not.toThrow();
    expect(world.kills).toBeGreaterThanOrEqual(1);
    expect(bystander.hp).toBeLessThan(1000); // ruin burst actually resolved
  });

  it('bleed stacks without a cap and each stack expires on its own timer', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';

    const e = spawnTestEnemy(world, 0, 0, 100000);
    combat.statuses.applyBleed(e, 20, 1.0);
    combat.statuses.applyBleed(e, 20, 3.0);
    combat.statuses.applyBleed(e, 20, 3.0);
    expect(e.bleedStacks).toBe(3);

    const uncapped = spawnTestEnemy(world, 100, 0, 100000);
    for (let i = 0; i < 20; i++) combat.statuses.applyBleed(uncapped, 20, 4.0);
    expect(uncapped.bleedStacks).toBe(20);

    const ticks: number[] = [];
    const onTick = (_enemy: typeof e, dmg: number): void => {
      ticks.push(dmg);
    };
    // 20 base DPS, +35% per extra stack, ticks are 50% of aggregate DPS every 0.5s.
    combat.statuses.tickEnemyStatuses(world, e, 0.6, onTick);
    expect(ticks).toEqual([17]); // 3 stacks: 20 * 1.7 * 0.5
    combat.statuses.tickEnemyStatuses(world, e, 0.6, onTick);
    expect(ticks).toEqual([17, 14]); // short stack expired independently: 20 * 1.35 * 0.5
    expect(e.bleedStacks).toBe(2);
    for (let i = 0; i < 4; i++) combat.statuses.tickEnemyStatuses(world, e, 0.6, onTick);
    expect(ticks).toEqual([17, 14, 14, 14, 14]);
    expect(e.bleedStacks).toBe(0);
    combat.statuses.tickEnemyStatuses(world, e, 0.6, onTick);
    expect(ticks).toEqual([17, 14, 14, 14, 14]); // fully expired: no further ticks
  });

  it('burn stacks without a cap, refreshes its shared duration, and scales lower than bleed', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';

    const e = spawnTestEnemy(world, 0, 0, 100000);
    const ticks: number[] = [];
    const onTick = (_enemy: typeof e, dmg: number): void => {
      ticks.push(dmg);
    };

    combat.statuses.applyBurn(e, 20, 1.0);
    combat.statuses.tickEnemyStatuses(world, e, 0.6, onTick);
    expect(ticks).toEqual([10]); // 1 stack: 20 * 0.5

    combat.statuses.applyBurn(e, 20, 1.0);
    expect(e.burnStacks).toBe(2);
    expect(e.burnTimer).toBe(1.0); // refreshed, not left at 0.4
    combat.statuses.tickEnemyStatuses(world, e, 0.6, onTick);
    // 2 stacks at burn's +8% scaling (bleed would deal 14 here): 20 * 1.08 * 0.5 = 10.8 -> 11
    expect(ticks).toEqual([10, 11]);
    combat.statuses.tickEnemyStatuses(world, e, 0.6, onTick);
    expect(ticks).toEqual([10, 11, 11]);
    expect(e.burnStacks).toBe(0);
    expect(e.burnDps).toBe(0);
  });

  it('P1.6/P1.9: drives ability params from skill nodes and revive from item hooks without hardcoded IDs', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.player.skillPoints = 7;
    expect(world.unlockSkill('k_ab1_1')).toBe(true);
    expect(world.unlockSkill('k_ab1_1')).toBe(true);
    expect(world.unlockSkill('k_ab1_2a')).toBe(true);
    expect(world.unlockSkill('k_ab1_2b')).toBe(true);
    expect(world.unlockSkill('k_ab1_3')).toBe(true);
    expect(world.unlockSkill('k_ab1_1')).toBe(true); // Tier 3 gate: 5 branch points (already met)
    expect(world.unlockSkill('k_ab1_key')).toBe(true);

    const galeParams = world.player.abilities[0].params;
    expect(galeParams.dashDistanceMult).toBeCloseTo(1.3, 4);
    expect(galeParams.maxChargesBonus).toBe(1);
    expect(galeParams.dashFinishBurstRadius).toBe(110 + 40);
    expect(galeParams.cooldownMult).toBeCloseTo(0.85, 4);
    expect(galeParams.dashWakeEcho).toBe(true);
    expect(world.skillMechanics.storedKinetic).toBe(true);
    expect(world.skillMechanics.cyclonePull).toBe(true);
    expect(world.skillMechanics.tempestDashEcho).toBe(true);

    // Phoenix Ember revives via onFatalDamage hook
    world.addItem('phoenix_ember');
    world.player.hp = 5;
    combat.hurtPlayer(world, 999, 1, 0);
    expect(world.player.hp).toBe(Math.round(world.player.maxHp * 0.5));
    expect(world.player.phoenixKillsLeft).toBeGreaterThan(0);
  });

  it('Yumi Piercing Dawn plants feet for ~0.8s then releases a massive charged piercing shot', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    const baseMove = world.player.moveSpeed;
    expect(baseMove).toBe(260); // retuned movement baseline

    expect(combat.triggerAbility(world, 0)).toBe(true);
    expect(world.player.chargeTimer).toBeCloseTo(0.8, 2);
    expect(world.player.chargeKind).toBe('piercing_dawn');
    expect(world.activeProjectileCount).toBe(0);

    // Simulate release
    combat.handleChargeStep(world, 0.016, 1, true);
    expect(world.activeProjectileCount).toBe(1);
    const shot = world.projectiles[0]!;
    expect(shot.isChargedShot).toBe(true);
    expect(shot.pierceLeft).toBeGreaterThanOrEqual(16);
    expect(shot.damage).toBeGreaterThan(world.computedWeaponStats.damage * 4);
  });

  it('Executioner Pact boosts damage vs wounded foes and penalizes vs healthy foes', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('executioners_edge');

    const healthy = spawnTestEnemy(world, 50, 0, 1000);
    const wounded = spawnTestEnemy(world, 80, 0, 1000);
    wounded.hp = 200;

    const rHealthy = combat.damage.applyDamage(world, {
      source: 'projectile',
      target: healthy,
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
    });
    const rWounded = combat.damage.applyDamage(world, {
      source: 'projectile',
      target: wounded,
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
    });

    expect(rHealthy.finalDamage).toBe(100);
    expect(rWounded.finalDamage).toBe(135);
  });

  it('Jade Ward absorbs incoming hits and Hunters Compass boosts damage vs afflicted foes', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.addItem('jade_ward');
    expect(world.player.shieldMax).toBe(20);
    expect(world.player.shieldHp).toBe(20);

    const startHp = world.player.hp;
    combat.hurtPlayer(world, 10, 1, 0);
    expect(world.player.hp).toBe(startHp);
    expect(world.player.shieldHp).toBe(10);
    const hits: [string, number][] = [];
    world.events.drain((ev) => hits.push([ev.type, ev.magnitude]));
    expect(hits).toEqual([['shield_block', 10]]);
    expect(world.player.invulnTimer).toBeGreaterThan(0);
    world.player.invulnTimer = 0;
    combat.hurtPlayer(world, 15, 1, 0);
    world.events.drain((ev) => hits.push([ev.type, ev.magnitude]));
    expect(hits.slice(1)).toEqual([
      ['shield_break', 10],
      ['player_hurt', 5],
    ]);
    expect(world.player.hp).toBe(startHp - 5);

    world.addItem('hunters_compass');
    const normal = spawnTestEnemy(world, 50, 0, 1000);
    const burning = spawnTestEnemy(world, 80, 0, 1000);
    burning.burnTimer = 2.0;

    const rNorm = combat.damage.applyDamage(world, {
      source: 'projectile',
      target: normal,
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
    });
    const rBurn = combat.damage.applyDamage(world, {
      source: 'projectile',
      target: burning,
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
    });

    expect(rNorm.finalDamage).toBe(100);
    expect(rBurn.finalDamage).toBe(115);
  });

  it('Rift Pendulum (Rare) pulls on a 6s rhythm and stalls enemy projectiles caught in the pull', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addItem('rift_pendulum');

    const enemy = spawnTestEnemy(world, 120, 0, 500);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    const inside = world.acquireEnemyProjectile()!;
    inside.x = world.player.x + 180;
    inside.y = world.player.y;
    inside.z = 22;
    inside.vx = -330;
    inside.vy = 0;
    inside.life = 2.4;
    inside.maxLife = 2.4;
    inside.damage = 10;

    const outside = world.acquireEnemyProjectile()!;
    outside.x = world.player.x + 600;
    outside.y = world.player.y;
    outside.z = 22;
    outside.vx = -330;
    outside.vy = 0;
    outside.life = 2.4;
    outside.maxLife = 2.4;
    outside.damage = 10;

    // 6s interval: a 5.9s tick must not fire the pull yet, the next tick must.
    combat.updateMoveHooks(world, 5.9, 0);
    expect(inside.stallTimer).toBe(0);
    combat.updateMoveHooks(world, 0.2, 0);
    expect(inside.stallTimer).toBeCloseTo(1.25, 5);
    expect(outside.stallTimer).toBe(0);
    expect(enemy.vx).toBeLessThan(0);

    // While stalled the bolt neither moves, ages, nor hits the player standing in its path.
    const frozenX = inside.x;
    const frozenLife = inside.life;
    combat.updateEnemyAttacksAndTelegraphs(world, 0.5);
    expect(inside.x).toBe(frozenX);
    expect(inside.life).toBe(frozenLife);
    expect(inside.stallTimer).toBeCloseTo(0.75, 5);
    expect(world.player.hp).toBe(world.player.maxHp);

    // Once the stall expires the bolt resumes its original flight.
    combat.updateEnemyAttacksAndTelegraphs(world, 1.0);
    expect(inside.stallTimer).toBeLessThanOrEqual(0);
    expect(inside.x).toBeLessThan(frozenX);
  });

  it('displacement resist scales enemy knockback centrally, with the 45% launch floor', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';

    const sturdy = spawnTestEnemy(world, 0, 0, 10000);
    sturdy.displacementResist = 0.8;
    combat.damage.applyDamage(world, {
      source: 'projectile',
      target: sturdy,
      baseDamage: 10,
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
      knockbackXY: 200,
      knockbackZ: 200,
    });
    expect(sturdy.vx).toBeCloseTo(40, 5); // XY scales by (1 - 0.8)
    expect(sturdy.vz).toBeCloseTo(90, 5); // Z floors at 45% of 200

    const fragile = spawnTestEnemy(world, 0, 0, 10000);
    combat.damage.applyDamage(world, {
      source: 'projectile',
      target: fragile,
      baseDamage: 10,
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
      knockbackXY: 200,
      knockbackZ: 200,
    });
    expect(fragile.vx).toBeCloseTo(200, 5);
    expect(fragile.vz).toBeCloseTo(200, 5);
  });

  it('player displacement resist scales shoves and launches, and the airborne arc lands', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    const p = world.player;

    world.computedWeaponStats.displacementResist = 0;
    expect(combat.hurtPlayer(world, 10, 1, 0)).toBe(true);
    expect(p.vx).toBeCloseTo(560, 5);
    p.invulnTimer = 0;
    p.vx = 0;
    p.vy = 0;

    world.computedWeaponStats.displacementResist = 0.75;
    expect(combat.hurtPlayer(world, 10, 1, 0, 320)).toBe(true);
    expect(p.vx).toBeCloseTo(140, 5);
    expect(p.vz).toBeCloseTo(80, 5);
    expect(combat.hurtPlayer(world, 10, 1, 0)).toBe(false); // invulnerable from the landed hit

    // Airborne arc: z rises under launch velocity, then gravity lands the player.
    const physics = new PhysicsSystem();
    physics.updatePlayer(world, { x: 0, y: 0, magnitude: 0 }, 0.05);
    expect(p.z).toBeGreaterThan(0);
    for (let i = 0; i < 40; i++) physics.updatePlayer(world, { x: 0, y: 0, magnitude: 0 }, 0.05);
    expect(p.z).toBe(0);
    expect(p.vz).toBe(0);
  });

  it('Whole-kit mutations trigger on ability casts, taking damage, and periodic aura ticks', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('titan_frame');
    world.addMutation('frenzy_tempo');
    world.addMutation('phase_shifter');

    const baseMaxHp = world.player.maxHp;
    expect(baseMaxHp).toBe(world.character.maxHp + 24);

    const e = spawnTestEnemy(world, 60, 0, 500);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    // Casting an ability triggers Adrenaline Surge
    expect(combat.triggerAbility(world, 1)).toBe(true);
    expect(world.player.adrenalineTimer).toBeGreaterThan(0);
    expect(e.hp).toBeLessThan(500);

    // Taking damage triggers Titan Retaliation shockwave & refreshes Adrenaline
    const hpBeforeRetaliate = e.hp;
    world.player.invulnTimer = 0;
    combat.hurtPlayer(world, 12, 1, 0);
    expect(e.hp).toBeLessThan(hpBeforeRetaliate);

    // Phase Pulse clears enemy projectiles & slows nearby enemies on interval
    const ep = world.acquireEnemyProjectile()!;
    ep.x = 50;
    ep.y = 0;
    ep.z = 22;
    ep.life = 2;
    combat.updateMoveHooks(world, 6.0, 0);
    expect(e.slowTimer).toBeGreaterThan(0);
    expect(world.activeEnemyProjectileCount).toBe(0);
  });

  it('P3.22: remembers PAUSED as returnPhase when opening and closing overlays', () => {
    const game = new Game();
    game.world.reset('kensei');
    game.transitionTo('PAUSED', null);

    game.toggleCharacterSheet();
    expect(game.world.phase).toBe('CHARACTER_SHEET');
    expect(game.world.returnPhase).toBe('PAUSED');

    game.toggleCharacterSheet();
    expect(game.world.phase).toBe('PAUSED');

    game.toggleSkillTree();
    expect(game.world.phase).toBe('SKILL_TREE');
    game.toggleCharacterSheet();
    expect(game.world.phase).toBe('CHARACTER_SHEET');
    game.toggleCharacterSheet();
    expect(game.world.phase).toBe('PAUSED');
  });

  it('locks every skill-tree exit until the held skill point is spent (but never traps a maxed tree)', () => {
    const game = new Game();
    const world = game.world;
    world.reset('kensei');
    game.transitionTo('PLAYING', null);
    world.player.skillPoints = 1;

    game.toggleSkillTree();
    expect(world.phase).toBe('SKILL_TREE');

    // T, ESC, and switching to the sheet all refuse to leave with a spendable point in hand.
    game.toggleSkillTree();
    expect(world.phase).toBe('SKILL_TREE');
    (game as unknown as { handleEscape(): void }).handleEscape();
    expect(world.phase).toBe('SKILL_TREE');
    game.toggleCharacterSheet();
    expect(world.phase).toBe('SKILL_TREE');
    expect(world.player.skillPoints).toBe(1);

    // Spending the last point auto-closes the tree once the invest flourish plays.
    game.unlockSkill('k_ab1_1');
    expect(world.player.skillPoints).toBe(0);
    expect(world.phase).toBe('SKILL_TREE');
    (game as unknown as { frame(dt: number): void }).frame(0.5);
    expect(world.phase).toBe('PLAYING');

    // With nothing left to buy, unspendable points must not soft-lock the player in the tree.
    for (const branch of getSkillTreeForCharacter('kensei').branches) {
      for (const node of branch.nodes) {
        world.player.skillRanks[node.id] = node.maxRank;
      }
    }
    world.player.skillPoints = 3;
    game.toggleSkillTree();
    expect(world.phase).toBe('SKILL_TREE');
    game.toggleSkillTree();
    expect(world.phase).toBe('PLAYING');
    // No game.destroy(): InputManager touches `window`, which node tests don't provide.
  });

  it('forces skill-tree spend after the granting level-up before resuming play', () => {
    const game = new Game();
    const world = game.world;
    world.reset('kensei');
    game.transitionTo('PLAYING', null);

    // Reaching Lv3 granted a point; a second level-up is queued behind it.
    world.player.skillPoints = 1;
    world.player.pendingLevelUps = 2;

    expect(game.checkPendingModals()).toBe(true);
    expect(world.phase).toBe('LEVEL_UP');

    world.levelUpInputGuardTimer = 0;
    game.pickUpgradeByIndex(0);
    expect(world.phase).toBe('LEVEL_UP'); // queued level-up claimed next

    world.levelUpInputGuardTimer = 0;
    game.pickUpgradeByIndex(0);
    // All queued rewards claimed, but the held point forces the skill tree.
    expect(world.phase).toBe('SKILL_TREE');
    expect(world.player.pendingLevelUps).toBe(0);

    game.toggleSkillTree(); // refused while the point is unspent
    expect(world.phase).toBe('SKILL_TREE');

    game.unlockSkill('k_ab1_1');
    expect(world.phase).toBe('SKILL_TREE'); // invest flourish still playing
    (game as unknown as { frame(dt: number): void }).frame(0.5);
    expect(world.phase).toBe('PLAYING');
    // No game.destroy(): InputManager touches `window`, which node tests don't provide.
  });

  it('auto-closes the skill tree only after the last spendable point, and never from the character sheet', () => {
    const game = new Game();
    const world = game.world;
    world.reset('kensei');
    game.transitionTo('PLAYING', null);
    const advance = (dt: number) => (game as unknown as { frame(step: number): void }).frame(dt);

    // Two spendable points: investing the first keeps the tree open.
    world.player.skillPoints = 2;
    game.toggleSkillTree();
    expect(world.phase).toBe('SKILL_TREE');
    game.unlockSkill('k_ab1_1');
    advance(1);
    expect(world.phase).toBe('SKILL_TREE');
    expect(world.player.skillPoints).toBe(1);

    // Investing the last one closes it on its own.
    game.unlockSkill('k_ab1_1');
    expect(world.player.skillPoints).toBe(0);
    advance(1);
    expect(world.phase).toBe('PLAYING');

    // Investing from the character sheet leaves the sheet open.
    world.player.skillPoints = 1;
    game.toggleCharacterSheet();
    expect(world.phase).toBe('CHARACTER_SHEET');
    game.unlockSkill('k_ab1_1');
    advance(1);
    expect(world.phase).toBe('CHARACTER_SHEET');
    expect(world.player.skillPoints).toBe(0);
  });

  it('Velocity Edge scales slash crit and width with the current move-speed bonus', () => {
    const world = new World();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.player.skillPoints = 10;
    world.player.momentum = 1;
    world.recomputeStats();
    const critBefore = world.computedWeaponStats.critChance;
    const areaBefore = world.computedWeaponStats.area;

    expect(world.unlockSkill('k_wpn_1')).toBe(true);
    expect(world.unlockSkill('k_wpn_1')).toBe(true);
    expect(world.unlockSkill('k_wpn_2b')).toBe(true);
    expect(world.skillMechanics.velocityEdge).toBe(true);
    expect(world.skillMechanics.velocityEdgeRank).toBe(1);

    world.player.momentum = 1;
    world.recomputeStats();
    expect(world.computedWeaponStats.critChance).toBeGreaterThan(critBefore);
    expect(world.computedWeaponStats.area).toBeGreaterThan(areaBefore);
  });

  it('Stored Kinetic grants attack speed per banked dash charge', () => {
    const world = new World();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.player.skillPoints = 10;
    expect(world.unlockSkill('k_ab1_1')).toBe(true);
    expect(world.unlockSkill('k_ab1_1')).toBe(true);
    expect(world.unlockSkill('k_ab1_2a')).toBe(true);
    expect(world.skillMechanics.storedKinetic).toBe(true);

    world.player.abilities[0].charges = world.player.abilities[0].maxCharges;
    world.recomputeStats();
    const bankedCd = world.computedWeaponStats.cooldown;
    world.player.abilities[0].charges = 0;
    world.recomputeStats();
    expect(world.computedWeaponStats.cooldown).toBeGreaterThan(bankedCd);
  });

  it('Crimson Price buff scales damage with missing HP while the timer runs', () => {
    const world = new World();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.player.skillPoints = 10;
    expect(world.unlockSkill('k_ab2_1')).toBe(true);
    expect(world.unlockSkill('k_ab2_1')).toBe(true);
    expect(world.unlockSkill('k_ab2_2b')).toBe(true);
    expect(world.skillMechanics.crimsonPrice).toBe(true);
    expect(world.skillMechanics.crimsonPriceRank).toBe(1);

    world.player.hp = Math.round(world.player.maxHp * 0.5);
    world.player.crimsonPriceTimer = 0;
    world.recomputeStats();
    const plain = world.computedWeaponStats.damage;
    world.player.crimsonPriceTimer = 4;
    world.recomputeStats();
    expect(world.computedWeaponStats.damage).toBeGreaterThan(plain);
  });

  it('Storm Aegis converts overheal into barrier and discharges it on hit', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.player.skillPoints = 10;
    expect(world.unlockSkill('k_pas_1')).toBe(true);
    expect(world.unlockSkill('k_pas_1')).toBe(true);
    expect(world.unlockSkill('k_pas_2a')).toBe(true);
    expect(world.unlockSkill('k_pas_2b')).toBe(true);
    expect(world.unlockSkill('k_pas_3')).toBe(true);
    expect(world.skillMechanics.stormAegis).toBe(true);

    const p = world.player;
    p.hp = p.maxHp;
    p.shieldHp = 0;
    world.healPlayer(40);
    expect(p.hp).toBe(p.maxHp);
    expect(p.shieldHp).toBeGreaterThan(0);
    world.healPlayer(9999);
    expect(p.shieldHp).toBe(Math.round(p.maxHp * 0.5));

    const bystander = spawnTestEnemy(world, 50, 0, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    p.invulnTimer = 0;
    combat.hurtPlayer(world, 5, 1, 0);
    expect(p.shieldHp).toBe(0);
    expect(bystander.hp).toBeLessThan(1000 - 30);
  });

  it('Skybreaker crits airborne targets and slams launched enemies on landing', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.player.skillPoints = 10;
    expect(world.unlockSkill('k_ab2_1')).toBe(true);
    expect(world.unlockSkill('k_ab2_1')).toBe(true);
    expect(world.unlockSkill('k_ab2_2a')).toBe(true);
    expect(world.skillMechanics.skybreaker).toBe(true);

    const proj = world.acquireProjectile()!;
    proj.kind = 'slash';

    const airborne = spawnTestEnemy(world, 100, 0, 100000);
    airborne.z = 60;
    const grounded = spawnTestEnemy(world, 140, 0, 100000);
    const baseReq = {
      source: 'projectile' as const,
      baseDamage: 10,
      dirX: 1,
      dirY: 0,
      fromPlayer: true,
      canCrit: true,
      critChance: 0,
      critMultiplier: 2,
      applySourceModifiers: false,
      applyTargetModifiers: false,
      triggerOnHitHooks: false,
      triggerOnKillHooks: false,
      triggerPassiveHit: false,
      showDamageNumber: false,
    };
    expect(combat.damage.applyDamage(world, { ...baseReq, target: airborne }, proj).isCrit).toBe(true);
    expect(combat.damage.applyDamage(world, { ...baseReq, target: grounded }, proj).isCrit).toBe(false);

    const launched = spawnTestEnemy(world, 180, 0, 100000);
    combat.damage.applyDamage(world, {
      ...baseReq,
      source: 'ability' as const,
      target: launched,
      canCrit: false,
      knockbackZ: 300,
    });
    const impact = launched.skyImpactDamage ?? 0;
    expect(impact).toBeGreaterThan(0);
    const hpBefore = launched.hp;
    combat.handleSkyImpact(world, launched, impact);
    expect(hpBefore - launched.hp).toBe(impact);
  });

  it('crit tiers scale infinitely: 100% is tier 1, 200% tier 2, 300% tier 3, and beyond', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';

    const hit = (critChance: number, canCrit = true, x = 100) =>
      combat.damage.applyDamage(world, {
        source: 'projectile' as const,
        target: spawnTestEnemy(world, x, 0, 100000),
        baseDamage: 10,
        dirX: 1,
        dirY: 0,
        fromPlayer: true,
        canCrit,
        critChance,
        critMultiplier: 2,
        applySourceModifiers: false,
        applyTargetModifiers: false,
        triggerOnHitHooks: false,
        triggerOnKillHooks: false,
        triggerPassiveHit: false,
        showDamageNumber: false,
      });

    // Guaranteed tiers at exact multiples of 100% (2.0x crit damage, additive per tier).
    expect(hit(1).critTier).toBe(1);
    expect(hit(1).finalDamage).toBe(20);
    expect(hit(2).critTier).toBe(2);
    expect(hit(2).finalDamage).toBe(30);
    expect(hit(3).critTier).toBe(3);
    expect(hit(3).finalDamage).toBe(40);
    // No cap: tier 7 at 700% chance.
    expect(hit(7).critTier).toBe(7);
    expect(hit(7).finalDamage).toBe(80);
    // canCrit false never tiers, however high the chance is.
    expect(hit(5, false).critTier).toBe(0);
    expect(hit(5, false).finalDamage).toBe(10);

    // Fractional remainder rolls for the next tier: 150% is tier 2 below the roll, tier 1 above it.
    const random = vi.spyOn(world.rng.combat, 'next').mockReturnValue(0.4);
    try {
      const upgraded = hit(1.5);
      expect(upgraded.critTier).toBe(2);
      expect(upgraded.finalDamage).toBe(30);
      random.mockReturnValue(0.6);
      const plain = hit(1.5);
      expect(plain.critTier).toBe(1);
      expect(plain.finalDamage).toBe(20);
    } finally {
      random.mockRestore();
    }
  });

  it('Momentum Cashout drains Momentum into the next slash after a 0.35s pause', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.player.skillPoints = 20;
    expect(world.unlockSkill('k_wpn_1')).toBe(true);
    expect(world.unlockSkill('k_wpn_1')).toBe(true);
    expect(world.unlockSkill('k_wpn_2a')).toBe(true);
    expect(world.unlockSkill('k_wpn_2b')).toBe(true);
    expect(world.unlockSkill('k_wpn_3')).toBe(true);
    expect(world.unlockSkill('k_wpn_3')).toBe(true);
    expect(world.unlockSkill('k_wpn_key')).toBe(true);
    expect(world.skillMechanics.momentumCashout).toBe(true);

    spawnTestEnemy(world, 200, 0, 100000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    const p = world.player;
    p.momentum = 0.8;
    p.standStillTimer = 0.4;
    p.weaponCooldownTimer = 0;
    p.abilities[0].charges = 1;
    p.abilities[0].cooldownLeft = 2.5;

    combat.updateAutoFire(world, 0.016);

    expect(p.momentum).toBe(0);
    expect(p.abilities[0].cooldownLeft).toBeCloseTo(1.5, 4);
    expect(world.activeProjectileCount).toBeGreaterThan(0);
    const shot = world.projectiles[0]!;
    expect(shot.critChance).toBe(1);
    expect(shot.damage).toBeGreaterThan(world.computedWeaponStats.damage * 3);
  });
});

describe('Signature weapon mutations', () => {
  function setup(id: string, yumi = false) {
    const world = new World();
    world.reset(yumi ? 'yumi' : 'kensei');
    world.player.x = world.player.y = 0;
    for (const pillar of world.pillars) pillar.destroyed = true;
    world.addMutation(id);
    const combat = new CombatSystem();
    return { world, combat };
  }
  it('Razor Tether flies to range, holds for 1.5 seconds and sweeps during Gale Step', () => {
    const { world: w, combat: c } = setup('orbiting_edge');
    const q = c.weapons.fireWeaponProjectile(w, 0, 0, 26, 0, 0)!;
    c.updateProjectiles(w, q.life - 1.5 + 0.00001);
    expect(q.x).toBeCloseTo(w.computedWeaponStats.range, 1);
    expect(q.speed).toBe(0);
    const e = spawnTestEnemy(w, 110, 45, 1000);
    w.player.dashTimer = 0.2;
    c.updateProjectiles(w, 0.03);
    expect(q.y).toBeGreaterThan(50);
    expect(e.hp).toBeLessThan(1000);
    c.updateProjectiles(w, 1.48);
    expect(w.activeProjectileCount).toBe(0);
  });
  it('only snaps marks crossed by the dash segment', () => {
    const { world: w, combat: c } = setup('ink_brand');
    const a = spawnTestEnemy(w, 60, 0, 1000),
      b = spawnTestEnemy(w, 60, 150, 1000);
    a.ink = b.ink = 100;
    c.updateAutoFire(w, 0.016);
    w.player.dashTimer = 0.1;
    w.player.x = 120;
    c.updateAutoFire(w, 0.016);
    expect(a.hp).toBe(820);
    expect(b.hp).toBe(1000);
    expect(b.ink).toBe(100);
  });
  it('brands retain full pre-discount damage until Tempest Draw', () => {
    const { world: w, combat: c } = setup('ink_brand');
    const e = spawnTestEnemy(w, 40, 0, 1000);
    expect(w.arts.onDamage(w, c.weapons.fireWeaponProjectile(w, 0, 0, 26, 0, 0)!, e, 100)).toBe(35);
    w.arts.cast(w, c.damage, 1);
    expect(e.hp).toBe(820);
    expect(e.ink).toBe(0);
  });
  it('reflects, grows, and refreshes on a dash', () => {
    const { world: w, combat: c } = setup('pinball_edge');
    const q = c.weapons.fireWeaponProjectile(w, w.map.halfWidth - 30, 0, 26, 0, 0)!;
    const speed = q.speed;
    c.updateProjectiles(w, 0.05);
    expect(q.vx).toBeCloseTo(-speed * 1.25);
    expect(q.bounces).toBe(2);
    w.player.x = q.x;
    w.player.dashTimer = 0.2;
    c.updateProjectiles(w, 0.01);
    expect(q.critChance).toBe(1);
    expect(q.bounces).toBe(3);
  });
  it('caps cumulative bounce growth and restores base values on dash-refresh', () => {
    const { world: w, combat: c } = setup('pinball_edge');
    const q = c.weapons.fireWeaponProjectile(w, w.map.halfWidth - 30, 0, 26, 0, 0)!;
    const baseDamage = q.damage;
    const baseScale = q.scale;
    const baseSpeed = q.speed;
    // Bounce off the east wall repeatedly (bounce count topped up as a dash-refresh would).
    for (let i = 0; i < 30; i++) {
      q.x = w.map.halfWidth - 5;
      q.y = 0;
      q.vx = Math.abs(q.vx);
      q.vy = 0;
      q.angle = 0;
      q.bounces = 9;
      c.updateProjectiles(w, 0.05);
    }
    expect(q.damage).toBeLessThanOrEqual(baseDamage * 2 + 1e-9);
    expect(q.scale).toBeLessThanOrEqual(baseScale * 2 + 1e-9);
    expect(q.speed).toBeLessThanOrEqual(baseSpeed * 2 + 1e-9);
    // Dash-refresh restores the base values instead of compounding further.
    w.player.x = q.x;
    w.player.y = q.y;
    w.player.dashTimer = 0.2;
    c.updateProjectiles(w, 0.01);
    expect(q.damage).toBeCloseTo(baseDamage);
    expect(q.scale).toBeCloseTo(baseScale);
    expect(q.speed).toBeCloseTo(baseSpeed);
  });
  it('juggles airborne targets ahead of closer enemies and slams on landing', () => {
    const { world: w, combat: c } = setup('sky_juggler');
    spawnTestEnemy(w, 40, 0);
    const e = spawnTestEnemy(w, 120, 0, 1000);
    e.z = 32;
    w.spatialHash.rebuild(w.enemies, 2);
    expect(w.arts.target(w, 0, 0, 200)).toBe(e);
    w.arts.onDamage(w, c.weapons.fireWeaponProjectile(w, 0, 0, 26, 0, 0)!, e, 12);
    expect(e.airHits).toBe(1);
    expect(e.vz).toBeGreaterThan(0);
    e.z = e.vz = 0;
    c.updateAutoFire(w, 0.01);
    expect(e.hp).toBeLessThan(1000);
  });
  it('electrifies the connected component and leaves distant anchors alone', () => {
    const { world: w, combat: c } = setup('spirit_loom', true);
    const q = c.weapons.fireWeaponProjectile(w, 0, 0, 26, 0, 0)!;
    let attack = 0;
    for (const x of [0, 200, 400, 850]) {
      q.x = x;
      q.attackId = ++attack; // each placement is its own attack under the one-anchor-per-attack cap
      w.arts.expire(w, q);
    }
    q.isChargedShot = true;
    q.x = 100;
    q.y = 20;
    w.arts.travel(w, c.damage, q, 0.01, 100, -20);
    expect(w.arts.fields.filter((f) => f.charge > 0)).toHaveLength(3);
    const e = spawnTestEnemy(w, 300, 0, 1000);
    w.spatialHash.rebuild(w.enemies, 1);
    c.updateAutoFire(w, 0.01);
    expect(e.slowTimer).toBeGreaterThan(0);
    expect(e.hp).toBeLessThan(1000);
  });
  it('Spirit Loom anchors at most one arrow per attack, not per arrow', () => {
    const { world: w, combat: c } = setup('spirit_loom', true);
    const anchors = () => w.arts.fields.filter((f) => f.kind === 'anchor' && f.life > 0).length;
    const a = c.weapons.fireWeaponProjectile(w, 0, 0, 26, 0, 0)!;
    const b = c.weapons.fireWeaponProjectile(w, 0, 0, 26, 0, 0.2)!;
    a.attackId = b.attackId = 7; // sibling arrows from one volley share an attack id
    a.x = 0;
    w.arts.expire(w, a);
    b.x = 100;
    w.arts.expire(w, b);
    expect(anchors()).toBe(1);
    b.attackId = 8; // next attack anchors again
    b.x = 200;
    w.arts.expire(w, b);
    expect(anchors()).toBe(2);
  });
  it('carries a kill into a pillar and passes crit to the splinters', () => {
    const { world: w, combat: c } = setup('skewer_volley', true);
    const e = spawnTestEnemy(w, 30, 0, 1);
    w.spatialHash.rebuild(w.enemies, 1);
    const q = c.weapons.fireWeaponProjectile(w, 0, 0, 26, 0, 0)!;
    q.critChance = 1;
    c.updateProjectiles(w, 0.012);
    expect(q.body).toBe(e);
    w.arts.pillar(w, q, -1, 0, c.weapons);
    expect(w.activeProjectileCount).toBe(8);
    expect(w.projectiles[1]!.critChance).toBe(1);
    expect(w.projectiles[1]!.procCoeff).toBeCloseTo(0.4); // splinters inherit parent coeff x 0.4
  });
  it('pulls enemies and curves other arrows toward a well', () => {
    const { world: w, combat: c } = setup('gravity_well', true);
    const e = spawnTestEnemy(w, 80, 50);
    const q = c.weapons.fireWeaponProjectile(w, 0, 0, 26, 0, 0)!;
    expect(q.speed).toBeCloseTo(w.computedWeaponStats.projectileSpeed * 0.6);
    w.arts.impact(w, q, e, c.weapons);
    c.updateAutoFire(w, 0.01);
    expect(e.y).toBeLessThan(50);
    const other = c.weapons.fireWeaponProjectile(w, -60, 60, 26, 0, 0)!;
    c.updateProjectiles(w, 0.02);
    expect(other.vy).toBeLessThan(0);
  });
  it('stores the stacked gravity well total duration the renderer growth is based on', () => {
    const { world: w, combat: c } = setup('gravity_well', true);
    w.addMutation('gravity_well'); // rank 2 -> 2.3s wells, beyond the old hard-coded 2s
    const e = spawnTestEnemy(w, 80, 50);
    const q = c.weapons.fireWeaponProjectile(w, 0, 0, 26, 0, 0)!;
    w.arts.impact(w, q, e, c.weapons);
    const well = w.arts.fields.find((f) => f.kind === 'well' && f.life > 0);
    expect(well?.maxLife).toBeCloseTo(2.3, 4);
    expect(well?.life).toBeCloseTo(2.3, 4);
  });
  it('gravity well pull and juggler launches respect displacement resist', () => {
    const { world: w, combat: c } = setup('gravity_well', true);
    const free = spawnTestEnemy(w, 80, 50, 1000);
    const sturdy = spawnTestEnemy(w, 80, 50, 1000);
    sturdy.displacementResist = 0.8;
    const q = c.weapons.fireWeaponProjectile(w, 0, 0, 26, 0, 0)!;
    w.arts.impact(w, q, free, c.weapons);
    c.updateAutoFire(w, 0.01);
    expect(free.y).toBeLessThan(50);
    expect(sturdy.y).toBeGreaterThan(free.y);
    expect(50 - sturdy.y).toBeLessThan((50 - free.y) * 0.5);

    const j = setup('sky_juggler');
    const target = spawnTestEnemy(j.world, 0, 0, 1000);
    target.z = 10;
    target.displacementResist = 0.8;
    j.world.arts.onDamage(j.world, j.combat.weapons.fireWeaponProjectile(j.world, 0, 0, 26, 0, 0)!, target, 12);
    expect(target.vz).toBeCloseTo(340 * 0.45, 5); // launch floor applies, not full 340
  });
  it('caps clones at two and duplicates charged shots at 45%', () => {
    const { world: w, combat: c } = setup('echo_archer', true);
    w.player.weaponCooldownTimer = 100;
    for (let i = 0; i < 3; i++) {
      w.player.vx = 120;
      c.updateAutoFire(w, 0.02);
      w.player.x += 80;
      w.player.vx = 0;
      c.updateAutoFire(w, 1.21);
    }
    c.weapons.fireWeaponProjectile(w, 0, 0, 26, 0, 0, false, true, {
      ...w.computedWeaponStats,
      damage: 100,
      isChargedShot: true,
      radius: 20,
      speed: 1100,
      life: 1,
    });
    expect(w.activeProjectileCount).toBe(3);
    expect(w.projectiles[1]!.damage).toBe(45);
    expect(w.projectiles[1]!.isChargedShot).toBe(true);
  });
});
