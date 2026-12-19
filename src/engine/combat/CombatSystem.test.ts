import { describe, expect, it } from 'vitest';
import { ITEMS } from '../../data/items';
import { MUTATIONS } from '../../data/mutations';
import { Game } from '../Game';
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
  e.knockbackResist = 0;
  e.isElite = false;
  e.eliteModifier = 'none';
  e.state = 'alive';
  e.spawnDelay = 0;
  return e;
}

describe('CombatSystem correctness & architectural regressions', () => {
  it('P0.1: heals and returns to PLAYING when all chest and mutation rewards are exhausted', () => {
    const game = new Game();
    const w = game.world;
    w.reset('kensei');
    w.phase = 'PLAYING';
    w.player.hp = 20;

    // Max out every item and every mutation for Kensei
    for (const item of ITEMS) {
      for (let i = 0; i < item.maxStacks; i++) w.addItem(item.id);
    }
    for (const mut of MUTATIONS) {
      if (!mut.weaponId || mut.weaponId === w.weapon.id) {
        if (mut.incompatibleWith?.some((id) => w.getMutationStacks(id) > 0)) continue;
        for (let i = 0; i < mut.maxStacks; i++) w.addMutation(mut.id);
      }
    }

    w.player.pendingChests.push('rare', 'legendary');
    w.player.pendingLevelUps = 2;

    const opened = game.checkPendingModals();
    expect(opened).toBe(false);
    expect(w.phase).toBe('PLAYING');
    expect(w.pendingChoices).toEqual([]);
    expect(w.player.pendingChests).toEqual([]);
    expect(w.player.pendingLevelUps).toBe(0);
    expect(w.player.hp).toBeGreaterThan(20);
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

  it("P0.3: triggers Reaper's Bell on non-projectile kills (ability, dot, chain lightning, brazier)", () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.addItem('reapers_bell');

    const sources = ['ability', 'dot', 'chain_lightning', 'brazier'] as const;
    for (const source of sources) {
      world.player.weaponCooldownTimer = 1.0;
      world.player.abilities[0].charges = 0;
      world.player.abilities[0].cooldownLeft = 4.0;
      const e = spawnTestEnemy(world, 50, 50, 10);
      combat.killEnemy(world, e, 50, 50, true, 'launch', source);
      expect(world.player.weaponCooldownTimer).toBeLessThan(1.0);
      expect(world.player.abilities[0].cooldownLeft).toBeLessThan(4.0);
    }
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

  it('P1.6/P1.9: drives ability params from skill nodes and revive from item hooks without hardcoded IDs', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.player.skillPoints = 5;
    expect(world.unlockSkill('k_ab1_1')).toBe(true);
    expect(world.unlockSkill('k_ab1_2a')).toBe(true);
    expect(world.unlockSkill('k_ab1_2b')).toBe(true);
    expect(world.unlockSkill('k_ab1_3')).toBe(true);
    expect(world.unlockSkill('k_ab1_key')).toBe(true);

    const galeParams = world.player.abilities[0].params;
    expect(galeParams.dashDistanceMult).toBeCloseTo(1.08, 4);
    expect(galeParams.maxChargesBonus).toBe(1);
    expect(galeParams.dashFinishBurstRadius).toBe(112 + 24);
    expect(galeParams.cooldownMult).toBeCloseTo(0.88, 4);
    expect(galeParams.dashWakeEcho).toBe(true);

    // Phoenix Ember revives via onFatalDamage hook
    world.addItem('phoenix_ember');
    world.player.hp = 5;
    combat.hurtPlayer(world, 999, 1, 0);
    expect(world.player.hp).toBe(Math.round(world.player.maxHp * 0.45));
    expect(world.player.phoenixCooldown).toBeGreaterThan(0);
  });

  it('Yumi Piercing Dawn plants feet for ~1.0s then releases a massive charged piercing shot', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    const baseMove = world.player.moveSpeed;
    expect(baseMove).toBeLessThan(240); // slower than before

    expect(combat.triggerAbility(world, 0)).toBe(true);
    expect(world.player.chargeTimer).toBeCloseTo(1.0, 2);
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

    expect(rHealthy.finalDamage).toBe(86);
    expect(rWounded.finalDamage).toBe(140);
  });

  it('Jade Ward absorbs incoming hits and Hunters Compass boosts damage vs afflicted foes', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.addItem('jade_ward');
    expect(world.player.shieldMax).toBe(16);
    expect(world.player.shieldHp).toBe(16);

    const startHp = world.player.hp;
    combat.hurtPlayer(world, 10, 1, 0);
    expect(world.player.hp).toBe(startHp);
    expect(world.player.shieldHp).toBe(6);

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
    expect(rBurn.finalDamage).toBe(118);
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
});
