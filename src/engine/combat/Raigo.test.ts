import { describe, expect, it } from 'vitest';
import { World } from '../world/World';
import { CombatSystem } from './CombatSystem';
import { PhysicsSystem } from '../PhysicsSystem';
import { SKILL_TREES } from '../../data/skillTrees';
import { MUTATIONS } from '../../data/mutations';

function arena() {
  const w = new World(),
    combat = new CombatSystem(),
    physics = new PhysicsSystem();
  w.reset('raigo');
  w.phase = 'PLAYING';
  const p = w.player;
  const callbacks = {
    onDashStep: (x: number, y: number, u: number, v: number, end: boolean) => combat.handleDashHit(w, x, y, u, v, end),
  };
  function enemy(x: number, y = 0, hp = 1000) {
    const e = w.acquireEnemy()!;
    Object.assign(e, {
      archetypeId: 'swarmer',
      x,
      y,
      hp,
      maxHp: hp,
      state: 'alive',
      radius: 15,
      speed: 0,
      displacementResist: 0,
      spawnDelay: 0,
    });
    return e;
  }
  function run(frames: number, move = { x: 0, y: 0, magnitude: 0 }) {
    for (let i = 0; i < frames; i++) {
      physics.updatePlayer(w, move, 1 / 60, callbacks);
      w.spatialHash.rebuild(w.enemies, w.activeEnemyCount);
      combat.updateAutoFire(w, 1 / 60);
      physics.updateEnemies(w, 1 / 60, callbacks);
      combat.updateEnemyAttacksAndTelegraphs(w, 1 / 60);
      physics.updateParticlesAndEffects(w, 1 / 60);
      w.events.clear();
    }
  }
  return { w, combat, p, enemy, run };
}

describe('Thruster Maul', () => {
  it('cleaves inside the arc and rewards the outer quarter with extra damage and launch', () => {
    const { w, p, enemy, run } = arena();
    const inner = enemy(36),
      outer = enemy(63, 40),
      behind = enemy(-65);
    w.computedWeaponStats.critChance = 0;
    p.weaponCooldownTimer = 0;
    run(10);
    expect(inner.hp).toBe(965);
    expect(outer.hp).toBe(947);
    expect(behind.hp).toBe(1000);
    expect(Math.hypot(outer.vx, outer.vy)).toBeGreaterThan(inner.vx * 1.8);
    expect(outer.z).toBeGreaterThan(0);
    expect(p.momentum).toBeCloseTo(0.09);
    expect(w.activeProjectileCount).toBe(0);
  });

  it('limits the base swing to 35 degrees on each side and 80 units of reach', () => {
    const { p, enemy, run } = arena();
    enemy(39);
    const a = Math.PI / 180;
    const inside = enemy(79 * Math.cos(34 * a), 79 * Math.sin(34 * a));
    const outside = enemy(76 * Math.cos(36 * a), -76 * Math.sin(36 * a));
    const distant = enemy(81);
    p.weaponCooldownTimer = 0;
    run(10);
    expect(inside.hp).toBeLessThan(1000);
    expect(outside.hp).toBe(1000);
    expect(distant.hp).toBe(1000);
  });

  it('damages both living enemies when a launched target collides outside the swing', () => {
    const { w, p, enemy, run } = arena();
    w.computedWeaponStats.critChance = 0;
    const first = enemy(53),
      second = enemy(121);
    p.weaponCooldownTimer = 0;
    run(18);
    expect(first.hp).toBeLessThan(965);
    expect(second.hp).toBeLessThan(1000);
    expect(second.vx).toBeGreaterThan(0);
  });

  it('keeps lethal hits in flight, transfers momentum and scales Wrecking Ball damage', () => {
    function impact(stacks: number) {
      const { w, p, enemy, run } = arena();
      for (let i = 0; i < stacks; i++) w.addMutation('wrecking_ball');
      const first = enemy(51, 0, 22),
        second = enemy(140);
      p.weaponCooldownTimer = 0;
      run(19);
      expect(first.state).toBe('dying');
      expect(second.vx).toBeGreaterThan(0);
      expect(p.momentum).toBeGreaterThan(0.03);
      return second.maxHp - second.hp;
    }
    expect(impact(1)).toBeGreaterThan(impact(0));
    expect(impact(3)).toBeGreaterThan(impact(1));
  });

  it('blocks, vents once at full Pressure and cools before Pressure can rebuild', () => {
    const { w, p, combat, run } = arena();
    p.momentum = 0.8;
    combat.hurtPlayer(w, 20, 1, 0);
    expect(p.hp).toBe(135);
    expect(p.shieldHp).toBe(40);
    expect(p.passiveOverdriveTimer).toBe(6);
    run(90);
    combat.hurtPlayer(w, 5, 1, 0);
    expect(p.momentum).toBeCloseTo(0.75);
    run(275);
    expect(p.momentum).toBe(0);
    expect(p.passiveOverdriveTimer).toBe(0);
    combat.hurtPlayer(w, 8, 1, 0);
    expect(p.momentum).toBeCloseTo(0.08);
  });

  it('pins a brute until a pillar impact, stuns and removes only unused temporary shield', () => {
    const { w, p, combat, run, enemy } = arena();
    const pillar = w.pillars[0]!;
    pillar.x = 315;
    pillar.y = 0;
    const brute = enemy(95);
    const bystander = enemy(125, 34);
    brute.archetypeId = 'brute';
    p.shieldHp = 17;
    expect(combat.triggerAbility(w, 0)).toBe(true);
    expect(p.shieldHp).toBe(42);
    combat.hurtPlayer(w, 12, 1, 0);
    run(7);
    expect(p.x).toBe(0);
    run(24);
    expect(p.dashTimer).toBeGreaterThan(0.8);
    expect(brute.x).toBeGreaterThan(130);
    expect(bystander.vy).toBeGreaterThan(0);
    run(17);
    expect(brute.hp).toBeLessThan(820);
    expect(p.dashTimer).toBe(0);
    expect(p.shieldMax).toBe(40);
    expect(p.shieldHp).toBe(17);
    expect(brute.stunTimer).toBeGreaterThan(0);
  });

  it('accelerates into a sustained charge with limited steering and releases on timeout', () => {
    const { w, p, combat, run } = arena();
    for (const pillar of w.pillars) pillar.destroyed = true;
    combat.triggerAbility(w, 0);
    run(30);
    expect(p.dashSpeed).toBeCloseTo(480);
    expect(p.x).toBeLessThan(125);
    run(15, { x: 0, y: 1, magnitude: 1 });
    expect(p.dashDirY).toBeGreaterThan(0.2);
    expect(p.dashDirX).toBeGreaterThan(0.9);
    run(33);
    expect(p.dashTimer).toBeGreaterThan(0);
    run(12);
    expect(p.dashTimer).toBe(0);
    expect(p.shieldMax).toBe(40);
  });

  it('limits Bastion recovery and shot slowing to the ring and its lifetime', () => {
    const { w, p, combat, run } = arena();
    p.shieldHp = 0;
    p.shieldDelayTimer = 10;
    combat.triggerAbility(w, 1);
    run(60);
    expect(p.shieldHp).toBeCloseTo(10);
    expect(w.weaponBehavior.shotSpeed?.(100, 0)).toBe(0.25);
    p.x = 400;
    run(251);
    expect(p.shieldHp).toBeCloseTo(10);
    expect(w.weaponBehavior.shotSpeed?.(100, 0)).toBe(1);
  });

  it('combines Forge Mastery with batches of maul mutations and clears run state on reset', () => {
    const mutations = MUTATIONS.filter((m) => m.weaponId === 'thruster_maul');
    for (let j = 0; j < mutations.length; j += 5) {
      const { w, p, combat, run, enemy } = arena();
      for (const b of SKILL_TREES.raigo!.branches) for (const n of b.nodes) p.skillRanks[n.id] = n.maxRank;
      for (const m of mutations.slice(j, j + 5)) w.addMutation(m.id);
      w.recomputeStats(true);
      expect(p.shieldMax).toBe(100);
      expect(p.abilities[0].maxCharges).toBe(2);
      for (let i = 0; i < 20; i++) enemy(43 + i * 14, ((i % 3) - 1) * 32, 3000);
      p.attackCounter = 4;
      p.momentum = 0.98;
      p.weaponCooldownTimer = 0;
      combat.triggerAbility(w, 1);
      run(28);
      expect(p.passiveOverdriveTimer).toBeGreaterThan(7);
      combat.triggerAbility(w, 0);
      run(510);
      expect(Number.isFinite(p.shieldHp)).toBe(true);
      expect(Number.isFinite(p.redlineHeat)).toBe(true);
      expect(w.enemies[0]!.hp).toBeLessThan(3000);
      w.reset('kensei');
      expect(w.weaponBehavior.shotSpeed).toBeUndefined();
      expect(w.player.shieldMax).toBe(0);
    }
  });
});
