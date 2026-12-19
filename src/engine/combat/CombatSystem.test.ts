import { describe, expect, it } from 'vitest';
import { ITEMS } from '../../data/items';
import { getSkillTreeForCharacter } from '../../data/skillTrees';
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
    expect(w.pendingChoices.length).toBe(3);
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

  it('regression: bleed-tick kill with Frost Edge shatters instead of dereferencing a null world', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('frost_edge');

    const victim = spawnTestEnemy(world, 0, 0, 10);
    victim.slowTimer = 5; // chilled, so Frost Edge triggers on death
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
    expect(bystander.hp).toBeLessThan(1000); // frost burst actually resolved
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
    // 2 stacks at burn's +15% scaling (bleed would deal 14 here): 20 * 1.15 * 0.5 = 11.5 -> 12
    expect(ticks).toEqual([10, 12]);
    combat.statuses.tickEnemyStatuses(world, e, 0.6, onTick);
    expect(ticks).toEqual([10, 12, 12]);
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
    expect(world.unlockSkill('k_ab1_1')).toBe(true); // Tier 3 gate: 6 branch points
    expect(world.unlockSkill('k_ab1_key')).toBe(true);

    const galeParams = world.player.abilities[0].params;
    expect(galeParams.dashDistanceMult).toBeCloseTo(1.24, 4);
    expect(galeParams.maxChargesBonus).toBe(1);
    expect(galeParams.dashFinishBurstRadius).toBe(110 + 32);
    expect(galeParams.cooldownMult).toBeCloseTo(0.9, 4);
    expect(galeParams.dashWakeEcho).toBe(true);
    expect(world.skillMechanics.blinkRefund).toBe(true);
    expect(world.skillMechanics.cyclonePull).toBe(true);
    expect(world.skillMechanics.tempestDashEcho).toBe(true);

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

    expect(rHealthy.finalDamage).toBe(100);
    expect(rWounded.finalDamage).toBe(135);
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
    const hits: [string, number][] = [];
    world.events.drain((ev) => hits.push([ev.type, ev.magnitude]));
    expect(hits).toEqual([['shield_block', 10]]);
    expect(world.player.invulnTimer).toBeGreaterThan(0);
    world.player.invulnTimer = 0;
    combat.hurtPlayer(world, 10, 1, 0);
    world.events.drain((ev) => hits.push([ev.type, ev.magnitude]));
    expect(hits.slice(1)).toEqual([['shield_break', 6], ['player_hurt', 4]]);
    expect(world.player.hp).toBe(startHp - 4);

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

  it('Whole-kit mutations trigger on ability casts, taking damage, and periodic aura ticks', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('storm_sovereign');
    world.addMutation('titan_frame');
    world.addMutation('frenzy_tempo');
    world.addMutation('phase_shifter');

    const baseMaxHp = world.player.maxHp;
    expect(baseMaxHp).toBe(world.character.maxHp + 24);

    const e = spawnTestEnemy(world, 60, 0, 500);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    // Casting an ability triggers Adrenaline Surge + Storm Sovereign lightning strike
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

    // Spending the point unlocks the exit again.
    game.unlockSkill('k_ab1_1');
    expect(world.player.skillPoints).toBe(0);
    game.toggleSkillTree();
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

    expect(world.unlockSkill('k_ab1_1')).toBe(true);
    game.toggleSkillTree();
    expect(world.phase).toBe('PLAYING');
    // No game.destroy(): InputManager touches `window`, which node tests don't provide.
  });
});
