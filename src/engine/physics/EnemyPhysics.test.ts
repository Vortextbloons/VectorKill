import { describe, expect, it } from 'vitest';
import { ENEMY_ARCHETYPES } from '../../data/enemies';
import type { Enemy } from '../../data/types';
import { World } from '../world/World';
import { updateEnemies } from './EnemyPhysics';

function createIsolatedWorld(): World {
  const world = new World();
  for (const p of world.pillars) p.destroyed = true;
  for (const b of world.braziers) b.destroyed = true;
  world.player.x = 0;
  world.player.y = 0;
  return world;
}

function spawnEnemy(
  world: World,
  archetype: keyof typeof ENEMY_ARCHETYPES,
  x: number,
  y: number,
): Enemy {
  const cfg = ENEMY_ARCHETYPES[archetype];
  const e = world.acquireEnemy()!;
  e.archetypeId = archetype;
  e.x = x;
  e.y = y;
  e.z = 0;
  e.vx = 0;
  e.vy = 0;
  e.vz = 0;
  e.hp = 10000;
  e.maxHp = 10000;
  e.radius = cfg.radius;
  e.speed = cfg.speed;
  e.damage = 0;
  e.displacementResist = 0;
  e.isElite = false;
  e.eliteModifier = 'none';
  e.eliteModifier2 = 'none';
  e.state = 'alive';
  e.spawnDelay = 0;
  e.aiPhase = 'chase';
  e.aiTimer = 0;
  e.shotsLeft = 0;
  e.hitFlashTimer = 0;
  e.hitRecoilTimer = 0;
  e.squash = 0;
  e.spawnPopTimer = 0;
  e.wallSlamCooldown = 0;
  e.impulseTime = 0;
  e.floatTime = 0;
  e.hangTimeTimer = 0;
  e.hangTimeArmed = false;
  e.hangTimeSlamming = false;
  e.stunTimer = 0;
  e.slowTimer = 0;
  e.slowStrength = 0;
  e.pinStacks = 0;
  e.pinTimer = 0;
  e.weakenTimer = 0;
  e.weakenPower = 0;
  e.weakenStacks = 0;
  e.rallyTimer = 0;
  e.enraged = false;
  e.lastHitByPlayer = false;
  e.bounced = false;
  e.stridePhase = 0;
  e.facingX = 1;
  e.facingY = 0;
  e.deathTimer = 0;
  e.deathMaxTime = 0.65;
  e.alpha = 1;
  e.spinAngle = 0;
  e.spinSpeed = 0;
  e.launchAoeDamage = 0;
  return e;
}

describe('EnemyPhysics steering exactness', () => {
  it('updates distant swarmer pack steering every tick bit-exactly', () => {
    const world = createIsolatedWorld();
    const dt = 1 / 60;
    const spread = ENEMY_ARCHETYPES.swarmer.movement.packSpread!;
    const enemies: Enemy[] = [];
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + 0.3;
      enemies.push(spawnEnemy(world, 'swarmer', Math.cos(ang) * 1500, Math.sin(ang) * 1500));
    }

    for (let tick = 0; tick < 4; tick++) {
      const expected = enemies.map((e) => {
        const toPx = world.player.x - e.x;
        const toPy = world.player.y - e.y;
        const distP = Math.hypot(toPx, toPy);
        const dirX = distP > 0.001 ? toPx / distP : 1;
        const dirY = distP > 0.001 ? toPy / distP : 0;
        const hash = (((e.id * 2654435761) >>> 0) % 1000) / 999;
        const ang = (hash * 2 - 1) * spread;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const moveDirX = dirX * ca - dirY * sa;
        const moveDirY = dirX * sa + dirY * ca;
        const desiredX = moveDirX * e.speed;
        const desiredY = moveDirY * e.speed;
        const blend = 1 - Math.exp(-8 * dt);
        const vx = e.vx + (desiredX - e.vx) * blend;
        const vy = e.vy + (desiredY - e.vy) * blend;
        const speed = Math.hypot(vx, vy);
        return {
          vx,
          vy,
          x: e.x + vx * dt,
          y: e.y + vy * dt,
          facingX: dirX,
          facingY: dirY,
          stridePhase: e.stridePhase + (speed > 12 ? speed * 0.045 * dt : 0),
        };
      });

      world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
      updateEnemies(world, dt, {});
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i]!;
        const ex = expected[i]!;
        expect(e.vx).toBe(ex.vx);
        expect(e.vy).toBe(ex.vy);
        expect(e.x).toBe(ex.x);
        expect(e.y).toBe(ex.y);
        expect(e.facingX).toBe(ex.facingX);
        expect(e.facingY).toBe(ex.facingY);
        expect(e.stridePhase).toBe(ex.stridePhase);
      }
    }
  });

  it('uses decoy targeting for chasers but keeps float steering anchored to the player', () => {
    const world = createIsolatedWorld();
    const dt = 1 / 60;
    world.travel.decoy = 5;
    world.travel.strawX = 200;
    world.travel.strawY = 0;

    const chaser = spawnEnemy(world, 'striker', 100, 0);
    const floater = spawnEnemy(world, 'striker', -1000, 300);
    floater.floatTime = 1;
    const fx = floater.x;
    const fy = floater.y;
    const floatAngle = Math.atan2(fy - world.player.y, fx - world.player.x);
    const floatVx = 56 * Math.cos(floatAngle);
    const floatVy = 56 * Math.sin(floatAngle);

    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    updateEnemies(world, dt, {});

    expect(chaser.facingX).toBe(1);
    expect(chaser.facingY).toBe(0);
    expect(chaser.vx).toBeGreaterThan(0);
    expect(floater.vx).toBe(floatVx);
    expect(floater.vy).toBe(floatVy);
    expect(floater.x).toBe(fx + floatVx * dt);
    expect(floater.y).toBe(fy + floatVy * dt);
  });

  it('applies per-phase damping and gravity with exact shared tick factors', () => {
    const world = createIsolatedWorld();
    const dt = 0.02;

    const windup = spawnEnemy(world, 'swarmer', -1500, -1500);
    windup.aiPhase = 'windup';
    windup.vx = 120;
    windup.vy = -60;

    const recover = spawnEnemy(world, 'swarmer', 1500, -1500);
    recover.aiPhase = 'recover';
    recover.vx = 200;
    recover.vy = -100;

    const stunned = spawnEnemy(world, 'swarmer', -1500, 1500);
    stunned.stunTimer = 0.5;
    stunned.vx = 80;
    stunned.vy = 40;

    const dying = spawnEnemy(world, 'swarmer', 1500, 1500);
    dying.state = 'dying';
    dying.deathTimer = 1;
    dying.deathMaxTime = 1;
    dying.z = 100;
    dying.vx = 100;
    dying.vy = -50;

    const float = spawnEnemy(world, 'swarmer', 0, -2200);
    float.floatTime = 1;
    const floatAngle = Math.atan2(float.y - world.player.y, float.x - world.player.x);
    const floatVx = 56 * Math.cos(floatAngle);
    const floatVy = 56 * Math.sin(floatAngle);

    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    updateEnemies(world, dt, {});

    const windupBlend = 1 - Math.exp(-10 * dt);
    expect(windup.vx).toBe(120 + (0 - 120) * windupBlend);
    expect(windup.vy).toBe(-60 + (0 - -60) * windupBlend);
    expect(recover.vx).toBe(200 * Math.pow(0.05, dt));
    expect(recover.vy).toBe(-100 * Math.pow(0.05, dt));
    expect(stunned.vx).toBe(80 * Math.pow(0.06, dt));
    expect(stunned.vy).toBe(40 * Math.pow(0.06, dt));
    expect(dying.x).toBe(1500 + 100 * dt);
    expect(dying.y).toBe(1500 + -50 * dt);
    expect(dying.vx).toBe(100 * Math.pow(0.25, dt));
    expect(dying.vy).toBe(-50 * Math.pow(0.25, dt));
    expect(dying.vz).toBe(-720 * dt);
    expect(dying.z).toBe(100 + (-720 * dt) * dt);
    expect(float.vx).toBe(floatVx);
    expect(float.vy).toBe(floatVy);
    expect(float.z).toBe(105 * (1 - Math.exp(-2 * dt)));
  });
});
