import { describe, expect, it } from 'vitest';
import { Game } from './Game';
import { buildHudSnapshot } from './HudSnapshotBuilder';
import { CombatSystem } from './combat/CombatSystem';
import { World } from './world/World';

function spawnDummy(world: World, hp = 10000) {
  const e = world.acquireEnemy()!;
  e.archetypeId = 'swarmer';
  e.x = 80;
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
  e.state = 'alive';
  e.spawnDelay = 0;
  return e;
}

const baseHit = {
  source: 'projectile' as const,
  dirX: 1,
  dirY: 0,
  fromPlayer: true,
  applySourceModifiers: false,
  applyTargetModifiers: false,
  triggerOnHitHooks: false,
  triggerOnKillHooks: false,
  triggerPassiveHit: false,
  showDamageNumber: false,
};

describe('end-of-run combat telemetry', () => {
  it('tracks highest hits, crits, damage taken, healing, and resets per run', () => {
    const game = new Game();
    game.startGame('yumi');
    const world = game.world;
    const combat = new CombatSystem();
    const dummy = spawnDummy(world);

    combat.damage.applyDamage(world, { ...baseHit, target: dummy, baseDamage: 150, canCrit: false });
    combat.damage.applyDamage(world, {
      ...baseHit,
      target: dummy,
      baseDamage: 100,
      canCrit: true,
      critChance: 1,
      critMultiplier: 2,
    });
    expect(world.damageDealt).toBe(350);
    expect(world.highestHitDealt).toBe(200);
    expect(world.hitsLanded).toBe(2);
    expect(world.critHits).toBe(1);

    world.addItem('jade_ward'); // 20-point barrier
    combat.hurtPlayer(world, 10, 1, 0);
    expect(world.damageTaken).toBe(10);
    expect(world.highestHitTaken).toBe(10);
    expect(world.hitsTaken).toBe(1);
    expect(world.player.hp).toBe(world.player.maxHp);

    world.player.invulnTimer = 0;
    combat.hurtPlayer(world, 30, 1, 0);
    expect(world.damageTaken).toBe(40); // 10 barrier + 20 barrier + 10 HP
    expect(world.highestHitTaken).toBe(30);
    expect(world.hitsTaken).toBe(2);

    const hpBefore = world.player.hp;
    world.player.hp -= 20;
    expect(world.healPlayer(15)).toBe(15);
    expect(world.healingDone).toBe(15);
    expect(world.player.hp).toBe(hpBefore - 5);

    const snap = buildHudSnapshot(world, game.waves, false, [], 0);
    expect(snap.highestHitDealt).toBe(200);
    expect(snap.damageTaken).toBe(40);
    expect(snap.highestHitTaken).toBe(30);
    expect(snap.healingDone).toBe(15);
    expect(snap.hitsLanded).toBe(2);
    expect(snap.critHits).toBe(1);
    expect(snap.hitsTaken).toBe(2);

    world.reset('yumi');
    expect(world.damageDealt).toBe(0);
    expect(world.highestHitDealt).toBe(0);
    expect(world.damageTaken).toBe(0);
    expect(world.highestHitTaken).toBe(0);
    expect(world.healingDone).toBe(0);
    expect(world.hitsLanded).toBe(0);
    expect(world.critHits).toBe(0);
    expect(world.hitsTaken).toBe(0);
  });
});
