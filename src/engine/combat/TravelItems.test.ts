import { describe, expect, it } from 'vitest';
import { World } from '../world/World';
import { PhysicsSystem } from '../PhysicsSystem';
import { LootSystem, spawnXpGem, checkKillThresholdChest } from '../LootSystem';
import { CombatSystem } from './CombatSystem';

function run(...items: string[]) {
  const w = new World();
  w.reset('kensei');
  w.phase = 'PLAYING';
  w.player.invulnTimer = 0;
  for (const id of items) w.addItem(id);
  return w;
}

function bolt(w: World, x: number, y: number, vx: number) {
  const shot = w.acquireEnemyProjectile()!;
  Object.assign(shot, { x, y, vx, vy: 0, radius: 5, life: 3, damage: 10 });
  return shot;
}

describe('Travel items', () => {
  it('counts gems rather than their value, caps sips and drinks only after shield damage spills over', () => {
    const w = run('travelers_gourd', 'travelers_gourd', 'straw_decoy', 'straw_decoy');
    const combat = new CombatSystem();
    const p = w.player;
    p.xpToNext = 9999;
    for (let i = 0; i < 100; i++) spawnXpGem(w, 0, 0, 5);
    new LootSystem().update(w, 0.01);
    expect(w.travel.sips).toBe(3);
    p.shieldHp = 10;
    combat.hurtPlayer(w, 10, 1, 0);
    expect(w.travel.sips).toBe(3);
    expect(p.x).toBeCloseTo(140);
    expect(w.travel.decoy).toBeCloseTo(1.9);
    p.invulnTimer = 0;
    const speed = p.moveSpeed;
    combat.hurtPlayer(w, 20, 1, 0);
    expect(p.x).toBeCloseTo(140);
    expect(p.hp).toBeCloseTo(p.maxHp - 6);
    expect(w.travel.sips).toBe(2);
    expect(p.moveSpeed).toBeCloseTo(speed * 1.2);
    w.travel.update(w, 1.5, false);
    expect(p.moveSpeed).toBeCloseTo(speed);
  });

  it('awards a graze only on a miss and restores magnet range after stacked duration', () => {
    const w = run('wind_chime', 'wind_chime');
    const combat = new CombatSystem();
    const base = w.player.magnetRadius;
    bolt(w, -10, 30, 100);
    combat.updateEnemyAttacksAndTelegraphs(w, 0.05);
    expect(w.player.magnetRadius).toBe(base);
    combat.updateEnemyAttacksAndTelegraphs(w, 0.1);
    expect(w.player.magnetRadius).toBe(base + 80);
    w.travel.update(w, 2.5, false);
    expect(w.player.magnetRadius).toBe(base);
    bolt(w, -2, 0, 100);
    combat.updateEnemyAttacksAndTelegraphs(w, 0.02);
    expect(w.player.magnetRadius).toBe(base);
  });

  it('keeps separate debt deadlines and forgives debt before it can drain', () => {
    const w = run('red_ink_ledger', 'red_ink_ledger');
    const combat = new CombatSystem();
    combat.hurtPlayer(w, 20, 1, 0);
    expect(w.travel.debt).toBe(10);
    combat.updateEnemyAttacksAndTelegraphs(w, 2);
    expect(w.player.hp).toBeCloseTo(w.player.maxHp - 15);
    w.player.invulnTimer = 0;
    combat.hurtPlayer(w, 20, 1, 0);
    combat.updateEnemyAttacksAndTelegraphs(w, 2);
    expect(w.travel.debt).toBeCloseTo(5);
    w.travel.collect(w);
    w.travel.erase(w, 2);
    expect(w.travel.debt).toBeCloseTo(2);
    combat.updateEnemyAttacksAndTelegraphs(w, 2);
    expect(w.player.hp).toBeCloseTo(w.player.maxHp - 37);
  });

  it('discounts each remaining chest interval and respects the vacuum lockout', () => {
    const w = run('wayfarers_lantern');
    expect(w.nextChestKills).toBe(18);
    w.kills = 18;
    checkKillThresholdChest(w);
    expect(w.nextChestKills).toBe(45);
    w.travel.enterZone(w);
    spawnXpGem(w, 900, 0, 1);
    new LootSystem().update(w, 0.01);
    expect(w.xpGems[0]!.magnetized).toBe(true);
    w.travel.update(w, 4, false);
    w.travel.enterZone(w);
    expect(w.travel.vacuum).toBeLessThanOrEqual(0);
  });

  it('arms pads on exit and prevents contact hits on re-entry', () => {
    const w = run('cloud_step_sandals', 'cloud_step_sandals');
    w.travel.update(w, 5.4, true);
    expect(w.travel.phase).toBeLessThanOrEqual(0);
    w.player.x = 80;
    w.travel.update(w, 0.1, true);
    w.player.x = 0;
    w.travel.update(w, 0.1, true);
    expect(w.travel.phase).toBe(10);
    const enemy = w.acquireEnemy()!;
    Object.assign(enemy, { x: 0, y: 0, archetypeId: 'swarmer', state: 'alive', damage: 10 });
    new CombatSystem().updateEnemyAttacksAndTelegraphs(w, 0.01);
    expect(w.player.hp).toBe(w.player.maxHp);
  });

  it('transfers stacked impulse once and stuns both enemies', () => {
    const w = run('billiard_sash', 'billiard_sash');
    const a = w.acquireEnemy()!,
      b = w.acquireEnemy()!;
    w.travel.update(w, 0.01, false);
    a.vx = 200;
    a.impulseTime = 0.3;
    w.travel.collide(w, a, b, -1, 0);
    w.travel.collide(w, a, b, -1, 0);
    expect(b.vx).toBeCloseTo(280);
    expect(a.vx).toBeLessThan(0);
    expect(a.stunTimer).toBe(0.6);
    expect(b.stunTimer).toBe(0.6);
  });

  it('parks the crane at a shrine, collects gems there and catches only one bolt per interval', () => {
    const w = run('origami_crane', 'origami_crane');
    const s = w.shrines[0]!;
    w.player.x = s.x - 220;
    w.player.y = s.y;
    w.travel.update(w, 0.01, false);
    const combat = new CombatSystem();
    combat.updateMapInteractions(w, 0.1, () => {});
    expect(s.chargeProgress).toBeGreaterThan(0);
    spawnXpGem(w, s.x, s.y, 1);
    new LootSystem().update(w, 0.01);
    expect(w.player.xp).toBe(1);
    bolt(w, s.x, s.y, 100);
    bolt(w, s.x, s.y, 100);
    combat.updateEnemyAttacksAndTelegraphs(w, 0.01);
    expect(w.activeEnemyProjectileCount).toBe(1);
    expect(w.travel.catchCD).toBeCloseTo(1.55);
  });

  it('casts a stacked dome on E and releases frozen bolts on expiry', () => {
    const w = run('sanctuary_bell', 'sanctuary_bell');
    const combat = new CombatSystem();
    expect(combat.triggerAbility(w, 1)).toBe(true);
    expect(w.travel.dome).toBe(6);
    const ep = bolt(w, 190, 0, -100);
    combat.updateEnemyAttacksAndTelegraphs(w, 0.1);
    expect(ep.atBorder).toBe(true);
    combat.updateEnemyAttacksAndTelegraphs(w, 0.01);
    expect(ep.x).toBe(190);
    w.player.hp -= 10;
    w.travel.update(w, 1, false);
    expect(w.player.hp).toBeCloseTo(w.player.maxHp - 4);
    w.travel.update(w, 5, false);
    combat.updateEnemyAttacksAndTelegraphs(w, 0.1);
    expect(ep.x).toBeCloseTo(180);
  });

  it('doubles only SPACE recharge inside the dome', () => {
    const w = run('sanctuary_bell');
    const physics = new PhysicsSystem();
    const move = { x: 0, y: 0, magnitude: 0 };
    w.travel.cast(w, 1);
    const [space, secondary] = w.player.abilities;
    space.charges = secondary.charges = 0;
    space.cooldownLeft = secondary.cooldownLeft = 5;
    physics.updatePlayer(w, move, 0.1);
    expect(space.cooldownLeft).toBeCloseTo(4.8);
    expect(secondary.cooldownLeft).toBeCloseTo(4.9);
    w.player.x += 250;
    physics.updatePlayer(w, move, 0.1);
    expect(space.cooldownLeft).toBeCloseTo(4.7);
  });

  it('does not bounce a transferred launch straight back into the same overlapping enemy', () => {
    const w = run('billiard_sash');
    const physics = new PhysicsSystem();
    const a = w.acquireEnemy()!,
      b = w.acquireEnemy()!;
    for (const e of [a, b]) {
      Object.assign(e, { state: 'alive', archetypeId: 'swarmer', radius: 15, hp: 100, y: 0 });
    }
    a.x = 0;
    b.x = 18;
    a.vx = 200;
    a.impulseTime = 0.4;
    w.spatialHash.rebuild(w.enemies, 2);
    w.travel.update(w, 0.01, false);
    physics.updateEnemies(w, 0.01, {});
    expect(a.vx).toBeLessThan(0);
    expect(b.vx).toBeGreaterThan(180);
    expect(b.impulseTime).toBeGreaterThan(0);
  });

  it('lifts nearby enemies and restores gravity and attacks after landing', () => {
    const w = run('zero_g_biwa', 'zero_g_biwa');
    const e = w.acquireEnemy()!;
    Object.assign(e, { x: 60, y: 0, state: 'alive', archetypeId: 'swarmer', hp: 100 });
    const physics = new PhysicsSystem();
    w.travel.update(w, 10.5, false);
    w.travel.dischargeBiwa(w, new CombatSystem().damage);
    expect(e.hp).toBeLessThan(100);
    for (let i = 0; i < 120; i++) physics.updateEnemies(w, 1 / 60, {});
    expect(e.z).toBeGreaterThan(90);
    expect(e.x).toBeGreaterThan(60);
    for (let i = 0; i < 90; i++) physics.updateEnemies(w, 1 / 60, {});
    expect(e.z).toBe(0);
    expect(e.floatTime).toBe(0);
  });
});
