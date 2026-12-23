import { describe, expect, it, vi } from 'vitest';
import { CombatSystem } from './CombatSystem';
import { World } from '../world/World';
import type { Enemy } from '../../data/types';

function spawnEnemy(world: World, x: number, y: number, hp = 1000): Enemy {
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

function setup(mutations: string[] = []) {
  const world = new World();
  world.reset('yumi');
  world.player.x = world.player.y = 0;
  for (const pillar of world.pillars) pillar.destroyed = true;
  for (const id of mutations) world.addMutation(id);
  const combat = new CombatSystem();
  return { world, combat };
}

function setField(
  world: World,
  index: number,
  kind: 'anchor' | 'well' | 'clone',
  x: number,
  y: number,
  life = 5,
  power = 0,
  charge = 0,
) {
  const f = world.arts.fields[index]!;
  f.kind = kind;
  f.x = f.u = x;
  f.y = f.v = y;
  f.life = life;
  f.maxLife = life;
  f.power = power;
  f.charge = charge;
  f.id = index;
  return f;
}

function liveLightning(world: World) {
  const out: { x: number; y: number; tx: number; ty: number }[] = [];
  for (let i = 0; i < world.activeParticleCount; i++) {
    const p = world.particles[i]!;
    if (p.kind === 'lightning') out.push({ x: p.x, y: p.y, tx: p.tx ?? 0, ty: p.ty ?? 0 });
  }
  return out;
}

describe('Gravity Well and Spirit Loom field simulation', () => {
  it('pulls enemies through multiple wells sequentially with the exact displacement formula', () => {
    const { world, combat } = setup(['gravity_well', 'gravity_well', 'gravity_well']);
    const wells = [
      { x: 0, y: 0 },
      { x: 120, y: 40 },
    ];
    setField(world, 1, 'well', wells[0]!.x, wells[0]!.y, 5);
    setField(world, 5, 'well', wells[1]!.x, wells[1]!.y, 5);
    const radius = Math.min(280, 172 + (3 - 1) * 12);
    const pull = 270 + (3 - 1) * 30;

    const enemies: Enemy[] = [];
    for (let i = 0; i < 64; i++) {
      const angle = i * 2.399963229728653;
      const dist = 20 + (i % 11) * 17;
      const e = spawnEnemy(world, wells[0]!.x + Math.cos(angle) * dist, wells[0]!.y + Math.sin(angle) * dist);
      e.displacementResist = i % 3 === 0 ? 0.35 : 0;
      enemies.push(e);
    }
    // Straddle cell boundaries so moved enemies must re-bucket between wells.
    const straddler = spawnEnemy(world, 196, 0);
    straddler.displacementResist = 0.1;
    enemies.push(straddler);
    const dead = spawnEnemy(world, 10, 10);
    dead.state = 'dying';
    const delayed = spawnEnemy(world, 20, 20);
    delayed.spawnDelay = 0.5;
    const reference = enemies.map((e) => ({ x: e.x, y: e.y, resist: e.displacementResist }));

    const dt = 0.25;
    for (let frame = 0; frame < 2; frame++) {
      for (const well of wells) {
        for (const ref of reference) {
          const x = well.x - ref.x;
          const y = well.y - ref.y;
          const r = Math.hypot(x, y);
          if (r > radius || r < 6) continue;
          const k = Math.min(1, (dt * pull) / r) * (1 - ref.resist);
          ref.x += x * k;
          ref.y += y * k;
        }
      }
    }
    const deadBefore = { x: dead.x, y: dead.y };
    const delayedBefore = { x: delayed.x, y: delayed.y };

    for (let frame = 0; frame < 2; frame++) {
      world.arts.update(world, combat.damage, combat.weapons, dt);
    }
    for (let i = 0; i < enemies.length; i++) {
      expect(enemies[i]!.x).toBeCloseTo(reference[i]!.x, 10);
      expect(enemies[i]!.y).toBeCloseTo(reference[i]!.y, 10);
    }
    expect(dead.x).toBe(deadBefore.x);
    expect(dead.y).toBe(deadBefore.y);
    expect(delayed.x).toBe(delayedBefore.x);
    expect(delayed.y).toBe(delayedBefore.y);
  });

  it('applies Gravity Well pull radius and center thresholds with squared rejects', () => {
    const { world, combat } = setup(['gravity_well']);
    setField(world, 0, 'well', 0, 0, 5);
    const insideEdge = spawnEnemy(world, 171.99, 0);
    const exactEdge = spawnEnemy(world, 172, 0);
    const outsideEdge = spawnEnemy(world, 172.01, 0);
    const exactCenter = spawnEnemy(world, 6, 0);
    const insideCenter = spawnEnemy(world, 5.99, 0);
    const normal = spawnEnemy(world, 100, 0);

    world.arts.update(world, combat.damage, combat.weapons, 0.1);

    expect(insideEdge.x).toBeLessThan(171.99);
    expect(exactEdge.x).toBeLessThan(172);
    expect(outsideEdge.x).toBe(172.01);
    expect(exactCenter.x).toBeLessThan(6);
    expect(insideCenter.x).toBe(5.99);
    const r = 100;
    const k = Math.min(1, (0.1 * 270) / r);
    expect(normal.x).toBeCloseTo(100 - 100 * k, 12);
  });

  it('bends arrows through indexed wells in field order and clears stale well grid entries', () => {
    const { world, combat } = setup(['gravity_well']);
    setField(world, 0, 'well', 280, 80, 5);
    setField(world, 4, 'well', 260, -70, 5);
    const q = combat.weapons.fireWeaponProjectile(world, 0, 0, 26, 0, 0)!;
    q.x = 100;
    q.y = 0;
    q.speed = 500;
    q.angle = 0;
    q.vx = 500;
    q.vy = 0;
    const expected = { x: q.x, y: q.y, angle: 0, vx: 500, vy: 0, speed: 500 };
    for (const well of [
      { x: 280, y: 80 },
      { x: 260, y: -70 },
    ]) {
      const dx = well.x - expected.x;
      const dy = well.y - expected.y;
      if (dx * dx + dy * dy >= 210 * 210 || dx * dx + dy * dy <= 25) continue;
      const turn = Math.atan2(expected.vx * dy - expected.vy * dx, expected.vx * dx + expected.vy * dy);
      expected.angle += turn * Math.min(1, 0.02 * 8);
      expected.vx = Math.cos(expected.angle) * expected.speed;
      expected.vy = Math.sin(expected.angle) * expected.speed;
    }
    world.arts.travel(world, combat.damage, q, 0.02, 100, 0);
    expect(q.angle).toBeCloseTo(expected.angle, 12);
    expect(q.vx).toBeCloseTo(expected.vx, 10);
    expect(q.vy).toBeCloseTo(expected.vy, 10);

    // Directly move the wells away: validation must refresh the cached spatial index.
    world.arts.fields[0]!.x = 1500;
    world.arts.fields[4]!.x = 1500;
    q.x = 100;
    q.y = 0;
    q.angle = 0;
    q.vx = 500;
    q.vy = 0;
    world.arts.travel(world, combat.damage, q, 0.02, 100, 0);
    expect(q.angle).toBe(0);
    expect(q.vx).toBe(500);
    expect(q.vy).toBe(0);
  });

  it('pulls enemies spawned by an earlier field callback in the same update', () => {
    const { world, combat } = setup(['spirit_loom', 'gravity_well']);
    const victim = spawnEnemy(world, 100, 0, 10);
    victim.isElite = true;
    victim.eliteModifier = 'mitotic';
    victim.eliteModifier2 = 'none';
    setField(world, 0, 'well', 0, 0, 10);
    setField(world, 3, 'well', 0, 0, 10);
    setField(world, 1, 'anchor', 0, 0, 10);
    setField(world, 2, 'anchor', 200, 0, 10, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    const dt = 0.1;
    world.arts.update(world, combat.damage, combat.weapons, dt);
    expect(victim.state).toBe('dying');
    expect(world.activeEnemyCount).toBe(3);
    const spawnX = victim.x;
    const spawnOffset = victim.radius * 0.85;
    const clones = world.enemies.slice(0, world.activeEnemyCount).filter((e) => e.summonedBy === victim.id);
    expect(clones).toHaveLength(2);
    for (const clone of clones) {
      const spawnY = victim.y + (clone.y > victim.y ? spawnOffset : -spawnOffset);
      const r = Math.hypot(spawnX, spawnY);
      const k = Math.min(1, (dt * 270) / r);
      expect(clone.x).toBeCloseTo(spawnX - spawnX * k, 10);
      expect(clone.y).toBeCloseTo(spawnY - spawnY * k, 10);
    }
  });

  it('does not bend an arrow at the exact 5px or 210px bend boundaries', () => {
    const { world, combat } = setup(['gravity_well']);
    const q = () => {
      const p = combat.weapons.fireWeaponProjectile(world, 0, 0, 26, 0, 0)!;
      p.x = 100;
      p.y = 0;
      p.speed = 500;
      p.angle = 0;
      p.vx = 500;
      p.vy = 0;
      return p;
    };
    setField(world, 0, 'well', 226, 168, 5);
    let p = q();
    world.arts.travel(world, combat.damage, p, 0.02, 100, 0);
    expect(p.angle).toBe(0);

    setField(world, 0, 'well', 103, 4, 5);
    p = q();
    world.arts.travel(world, combat.damage, p, 0.02, 100, 0);
    expect(p.angle).toBe(0);

    setField(world, 0, 'well', 103, 4.1, 5);
    p = q();
    world.arts.travel(world, combat.damage, p, 0.02, 100, 0);
    expect(p.angle).not.toBe(0);
  });

  it('walks Spirit Loom links in field-index pair order and propagates charge', () => {
    const { world, combat } = setup(['spirit_loom']);
    setField(world, 0, 'anchor', 0, 0, 5, 10, 0);
    setField(world, 2, 'anchor', 200, 0, 5, 20, 0);
    setField(world, 5, 'anchor', 100, 200, 5, 30, 0);
    const e02 = spawnEnemy(world, 100, 0);
    const e05 = spawnEnemy(world, 50, 100);
    const e25 = spawnEnemy(world, 150, 100);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    const hits: { target: Enemy; damage: number }[] = [];
    const original = combat.damage.applyDamage.bind(combat.damage);
    vi.spyOn(combat.damage, 'applyDamage').mockImplementation((w, req, proj, out) => {
      if (req.target === e02 || req.target === e05 || req.target === e25) {
        hits.push({ target: req.target, damage: req.baseDamage });
      }
      return original(w, req, proj, out);
    });

    world.arts.update(world, combat.damage, combat.weapons, 0.01);
    expect(hits.map((h) => h.target)).toEqual([e02, e05, e25]);
    expect(hits.map((h) => h.damage)).toEqual([6, 9, 9]);
    expect(e02.hp).toBeLessThan(1000);
    expect(e05.hp).toBeLessThan(1000);
    expect(e25.hp).toBeLessThan(1000);

    // Charge from anchor 0 flows to both linked partners in the same pass order.
    setField(world, 0, 'anchor', 0, 0, 5, 10, 4);
    setField(world, 2, 'anchor', 200, 0, 5, 20, 0);
    setField(world, 5, 'anchor', 100, 200, 5, 30, 0);
    e02.webCd = e05.webCd = e25.webCd = 0;
    hits.length = 0;
    world.arts.update(world, combat.damage, combat.weapons, 0.01);
    expect(hits.map((h) => h.target)).toEqual([e02, e05, e25]);
    expect(hits.map((h) => h.damage)).toEqual([17, 25.5, 25.5]);
    expect(world.arts.fields[0]!.charge).toBeGreaterThan(3);
    expect(world.arts.fields[2]!.charge).toBeGreaterThan(3);
    expect(world.arts.fields[5]!.charge).toBeGreaterThan(3);
  });

  it('invalidates cached Spirit Loom adjacency on range growth and direct field moves', () => {
    const { world, combat } = setup(['spirit_loom']);
    setField(world, 0, 'anchor', 0, 0, 10, 10);
    setField(world, 3, 'anchor', 270, 0, 10, 10);
    const enemy = spawnEnemy(world, 135, 0);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    // Rank 1 range 260 does not reach 270.
    world.arts.update(world, combat.damage, combat.weapons, 0.01);
    expect(enemy.hp).toBe(1000);

    // Rank 2 range 275 must rebuild adjacency and connect the pair.
    world.addMutation('spirit_loom');
    world.arts.update(world, combat.damage, combat.weapons, 0.01);
    expect(enemy.hp).toBeLessThan(1000);

    // Directly moving the anchor away must be detected without add/expire calls.
    enemy.hp = 1000;
    enemy.webCd = 0;
    world.arts.fields[3]!.x = 1000;
    world.arts.update(world, combat.damage, combat.weapons, 0.01);
    expect(enemy.hp).toBe(1000);

    enemy.webCd = 0;
    world.arts.fields[3]!.x = 270;
    world.arts.update(world, combat.damage, combat.weapons, 0.01);
    expect(enemy.hp).toBeLessThan(1000);
  });

  it('floods only the crossed charged anchor component in deterministic bolt order', () => {
    const { world, combat } = setup(['spirit_loom']);
    setField(world, 1, 'anchor', 0, 0, 10);
    setField(world, 4, 'anchor', 150, 0, 10);
    setField(world, 8, 'anchor', 300, 0, 10);
    setField(world, 12, 'anchor', 1000, 0, 10);
    setField(world, 15, 'anchor', 1150, 0, 10);
    const q = combat.weapons.fireWeaponProjectile(world, 0, 0, 26, 0, 0)!;
    q.isChargedShot = true;
    q.x = 75;
    q.y = 20;

    world.arts.travel(world, combat.damage, q, 0.01, 75, -20);
    expect(world.arts.fields[1]!.charge).toBe(4);
    expect(world.arts.fields[4]!.charge).toBe(4);
    expect(world.arts.fields[8]!.charge).toBe(4);
    expect(world.arts.fields[12]!.charge).toBe(0);
    expect(world.arts.fields[15]!.charge).toBe(0);
    expect(liveLightning(world)).toEqual([
      { x: 0, y: 0, tx: 150, ty: 0 },
      { x: 150, y: 0, tx: 150, ty: 0 },
    ]);

    // Moving a cached neighbor directly must invalidate the projectile adjacency.
    for (const i of [1, 4, 8, 12, 15]) world.arts.fields[i]!.charge = 0;
    world.arts.fields[4]!.x = 1000;
    world.arts.fields[4]!.y = 500;
    q.x = 75;
    q.y = 20;
    const lightningBefore = liveLightning(world).length;
    world.arts.travel(world, combat.damage, q, 0.01, 75, -20);
    expect(world.arts.fields[1]!.charge).toBe(0);
    expect(world.arts.fields[8]!.charge).toBe(0);
    expect(liveLightning(world).length).toBe(lightningBefore);

    // A later shot through the untouched component reuses the rebuilt adjacency.
    q.x = 1075;
    q.y = 20;
    world.arts.travel(world, combat.damage, q, 0.05, 1075, -20);
    expect(world.arts.fields[12]!.charge).toBe(4);
    expect(world.arts.fields[15]!.charge).toBe(4);
    expect(world.arts.fields[1]!.charge).toBe(0);
  });
});
