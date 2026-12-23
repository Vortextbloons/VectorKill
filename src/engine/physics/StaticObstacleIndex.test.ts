import { describe, expect, it } from 'vitest';
import type { BrazierState, Enemy, PillarState } from '../../data/types';
import { CombatSystem } from '../combat/CombatSystem';
import { World } from '../world/World';
import { updateEnemies } from './EnemyPhysics';
import { StaticObstacleIndex } from './StaticObstacleIndex';

function fakePillar(id: number, x: number, y: number, radius = 48): PillarState {
  return {
    id,
    x,
    y,
    radius,
    height: 100,
    hp: 100,
    maxHp: 100,
    destroyed: false,
    hitFlashTimer: 0,
    shakeTimer: 0,
    sideAColor: 0,
    sideBColor: 0,
    topColor: 0,
    accentColor: 0,
  };
}

function fakeBrazier(id: number, x: number, y: number, radius = 26): BrazierState {
  return {
    id,
    x,
    y,
    radius,
    hp: 24,
    maxHp: 24,
    blastRadius: 235,
    blastDamage: 90,
    respawnTime: 35,
    respawnLeft: 0,
    destroyed: false,
    hitFlashTimer: 0,
    ignited: false,
    igniteTimer: 0,
  };
}

describe('StaticObstacleIndex', () => {
  it('returns candidates in original array order regardless of cell traversal order', () => {
    const index = new StaticObstacleIndex();
    const pillars = [fakePillar(0, 500, 0), fakePillar(1, -500, 0), fakePillar(2, 0, 2500)];
    index.ensurePillars(pillars);
    const count = index.queryPillarsNear(0, 0, 600);
    expect(count).toBe(2);
    expect([...index.pillarCandidates.slice(0, count)]).toEqual([0, 1]);
  });

  it('filters by minIndexExclusive for remainder re-queries', () => {
    const index = new StaticObstacleIndex();
    const pillars = [fakePillar(0, 10, 0), fakePillar(1, 20, 0), fakePillar(2, 30, 0)];
    index.ensurePillars(pillars);
    const count = index.queryPillarsNear(0, 0, 100, 0);
    expect(count).toBe(2);
    expect([...index.pillarCandidates.slice(0, count)]).toEqual([1, 2]);
  });

  it('rebuilds when an obstacle moves or grows between ensures', () => {
    const index = new StaticObstacleIndex();
    const pillars = [fakePillar(0, 0, 0, 10)];
    index.ensurePillars(pillars);
    // Center at 280u is outside the small scan square.
    const nearby = [fakePillar(1, 280, 0, 10)];
    const index2 = new StaticObstacleIndex();
    index2.ensurePillars(nearby);
    expect(index2.queryPillarsNear(0, 0, 10)).toBe(0);
    // Growing the radius widens the scan (maxRadius tracked at rebuild).
    nearby[0]!.radius = 400;
    index2.ensurePillars(nearby);
    expect(index2.queryPillarsNear(0, 0, 10)).toBe(1);

    // Moving the obstacle carries it to the new neighbourhood.
    pillars[0]!.x = 2000;
    index.ensurePillars(pillars);
    expect(index.queryPillarsNear(0, 0, 50)).toBe(0);
    expect(index.queryPillarsNear(2000, 0, 50)).toBe(1);
  });

  it('does not filter destroyed obstacles (callers recheck live flags per candidate)', () => {
    const index = new StaticObstacleIndex();
    const pillars = [fakePillar(0, 0, 0)];
    pillars[0]!.destroyed = true;
    index.ensurePillars(pillars);
    expect(index.queryPillarsNear(0, 0, 10)).toBe(1);
  });

  it('falls back to every index in order for degenerate obstacles', () => {
    const index = new StaticObstacleIndex();
    const pillars = [fakePillar(0, Number.NaN, 0), fakePillar(1, 5000, 0)];
    index.ensurePillars(pillars);
    const count = index.queryPillarsNear(0, 0, 10);
    expect(count).toBe(2);
    expect([...index.pillarCandidates.slice(0, count)]).toEqual([0, 1]);
  });

  it('clamps out-of-grid obstacles into edge cells', () => {
    const index = new StaticObstacleIndex();
    const pillars = [fakePillar(0, 5000, 0), fakePillar(1, 5100, 0)];
    index.ensurePillars(pillars);
    expect(index.queryPillarsNear(2900, 0, 2500)).toBe(2);
    expect([...index.pillarCandidates.slice(0, 2)]).toEqual([0, 1]);
    expect(index.queryPillarsNear(0, 0, 100)).toBe(0);
  });

  it('indexes braziers independently of pillars', () => {
    const index = new StaticObstacleIndex();
    index.ensureBraziers([fakeBrazier(0, 0, 0), fakeBrazier(1, 3000, 3000)]);
    const count = index.queryBraziersNear(0, 0, 20);
    expect(count).toBe(1);
    expect(index.brazierCandidates[0]).toBe(0);
  });
});

function spawnEnemy(world: World, x: number, y: number, radius = 15): Enemy {
  const e = world.acquireEnemy()!;
  e.archetypeId = 'swarmer';
  e.x = x;
  e.y = y;
  e.z = 0;
  e.vx = 0;
  e.vy = 0;
  e.vz = 0;
  e.hp = 1000;
  e.maxHp = 1000;
  e.radius = radius;
  e.speed = 0;
  e.displacementResist = 0;
  e.isElite = false;
  e.eliteModifier = 'none';
  e.eliteModifier2 = 'none';
  e.state = 'alive';
  e.spawnDelay = 0;
  e.lastHitByPlayer = false;
  return e;
}

function isolateObstacles(world: World): void {
  for (const p of world.pillars) p.destroyed = true;
  for (const b of world.braziers) b.destroyed = true;
}

describe('enemy obstacle broad phase (integration)', () => {
  it('pushes an enemy out of chained pillars in original order after re-query', () => {
    const world = new World();
    isolateObstacles(world);
    const p0 = world.pillars[0]!;
    const p1 = world.pillars[1]!;
    p0.destroyed = false;
    p0.x = 0;
    p0.y = 0;
    p0.radius = 48;
    p0.hp = 1000;
    p1.destroyed = false;
    p1.x = 120;
    p1.y = 0;
    p1.radius = 48;
    p1.hp = 1000;
    const e = spawnEnemy(world, 30, 0);
    updateEnemies(world, 0.001, {});
    // Pillar 0 pushes e to x=63; that lands it inside pillar 1 (dist 57 < 63),
    // which the original sequential scan then pushes back to x=57.
    expect(e.x).toBeGreaterThan(55);
    expect(e.x).toBeLessThan(59);
    expect(p0.hp).toBe(1000);
    expect(p1.hp).toBe(1000);
  });

  it('stops the pillar scan when a slam callback kills the enemy (original break)', () => {
    const world = new World();
    isolateObstacles(world);
    const p0 = world.pillars[0]!;
    const p1 = world.pillars[1]!;
    p0.destroyed = false;
    p0.x = 0;
    p0.y = 0;
    p0.radius = 48;
    p0.hp = 1000;
    p1.destroyed = false;
    p1.x = 120;
    p1.y = 0;
    p1.radius = 48;
    p1.hp = 1000;
    const e = spawnEnemy(world, 30, 0);
    e.vx = -500;
    e.lastHitByPlayer = true;
    updateEnemies(world, 0.001, {
      onEnemyDamage: (target) => {
        target.state = 'dying';
      },
    });
    // Push-out from pillar 0 happened, second pillar never processed.
    expect(e.x).toBeGreaterThan(60);
    expect(e.x).toBeLessThan(66);
    expect(p1.hp).toBe(1000);
    expect(p0.hp).toBeLessThan(1000); // wall-slam damagePillar(18) landed first
  });

  it('sees a pillar moved onto the enemy between updates', () => {
    const world = new World();
    isolateObstacles(world);
    const p0 = world.pillars[0]!;
    p0.destroyed = false;
    p0.x = 0;
    p0.y = 0;
    p0.radius = 48;
    p0.hp = 1000;
    const e = spawnEnemy(world, 500, 0);
    updateEnemies(world, 0.001, {});
    expect(e.x).toBeCloseTo(500, 0);
    p0.x = 500;
    updateEnemies(world, 0.001, {});
    expect(e.x).toBeGreaterThan(560);
  });

  it('pushes an enemy out of chained braziers in original order', () => {
    const world = new World();
    isolateObstacles(world);
    const b0 = world.braziers[0]!;
    const b1 = world.braziers[1]!;
    b0.destroyed = false;
    b0.x = 0;
    b0.y = 0;
    b0.radius = 26;
    b0.hp = 1000;
    b1.destroyed = false;
    b1.x = 80;
    b1.y = 0;
    b1.radius = 26;
    b1.hp = 1000;
    const e = spawnEnemy(world, 20, 0);
    updateEnemies(world, 0.001, {});
    // Brazier 0 pushes e to x=41, brazier 1 (dist 39 < 41) pushes back to x=39.
    expect(e.x).toBeGreaterThan(37);
    expect(e.x).toBeLessThan(41);
  });
});

describe('projectile obstacle broad phase (integration)', () => {
  it('damages only the overlapping live pillar and re-queries after bounce growth', () => {
    const world = new World();
    const combat = new CombatSystem();
    isolateObstacles(world);
    const p0 = world.pillars[0]!;
    const p1 = world.pillars[1]!;
    const p2 = world.pillars[2]!;
    p0.destroyed = false;
    p0.x = 0;
    p0.y = 0;
    p0.radius = 48;
    p0.hp = 1000;
    p0.maxHp = 1000;
    p1.destroyed = false;
    p1.x = 117;
    p1.y = 0;
    p1.radius = 48;
    p1.hp = 1000;
    p1.maxHp = 1000;
    p2.destroyed = true;
    p2.x = 55;
    p2.y = 0;
    p2.radius = 48;
    p2.hp = 1000;

    const proj = world.acquireProjectile()!;
    proj.x = 55;
    proj.y = 0;
    proj.z = 24;
    proj.vx = -100;
    proj.vy = 0;
    proj.angle = Math.PI;
    proj.speed = 100;
    proj.radius = 20;
    proj.scale = 1;
    proj.damage = 100;
    proj.bounces = 2;
    proj.pinballScaleMult = 1;
    proj.pinballDamageMult = 1;
    proj.life = 1;
    proj.maxLife = 1;
    proj.kind = 'slash';

    combat.updateProjectiles(world, 0.001);

    // Pillar 0 overlaps at the original radius (55 <= 48 + 20*0.58).
    expect(p0.hp).toBeLessThan(1000);
    // Pillar 1 at distance 62 only overlaps after the bounce grows the
    // projectile radius to 25 (48 + 25*0.58 = 62.5) — requires the re-query.
    expect(p1.hp).toBeLessThan(1000);
    // Destroyed pillar overlapping the spawn point is skipped live.
    expect(p2.hp).toBe(1000);
  });

  it('damages an overlapping brazier once per projectile', () => {
    const world = new World();
    const combat = new CombatSystem();
    isolateObstacles(world);
    const b0 = world.braziers[0]!;
    b0.destroyed = false;
    b0.ignited = false;
    b0.x = 0;
    b0.y = 0;
    b0.radius = 26;
    b0.hp = 1000;
    b0.maxHp = 1000;

    const proj = world.acquireProjectile()!;
    proj.x = 30;
    proj.y = 0;
    proj.z = 24;
    proj.vx = 0;
    proj.vy = 0;
    proj.speed = 0;
    proj.radius = 20;
    proj.damage = 100;
    proj.bounces = -1;
    proj.life = 1;
    proj.maxLife = 1;
    proj.kind = 'slash';

    combat.updateProjectiles(world, 0.001);
    // 30 <= 26 + 20*0.62 = 38.4, damage = max(14, 100*0.8) = 80, recorded once.
    expect(b0.hp).toBe(920);
  });
});
