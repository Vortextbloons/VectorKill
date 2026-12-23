import { describe, expect, it } from 'vitest';
import {
  PROC_COEFF_FLOOR,
  SOURCE_PROC_COEFF,
  boostedProcCoeff,
  canProc,
  childProcCoeff,
  critProcScale,
  isAirborne,
  normalizeProcCoeff,
  procCritTier,
} from '../../data/procScaling';
import { createDamageRequest, applyDamagePolicyInto } from './DamagePolicies';
import { CombatSystem } from './CombatSystem';
import { PhysicsSystem } from '../PhysicsSystem';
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

function baseReq(target: Enemy, baseDamage: number) {
  return { source: 'projectile' as const, target, baseDamage, dirX: 1, dirY: 0 };
}

describe('proc coefficient math', () => {
  it('defaults missing/NaN coefficients to primary 1.0 and clamps outliers', () => {
    expect(normalizeProcCoeff(undefined)).toBe(1);
    expect(normalizeProcCoeff(Number.NaN)).toBe(1);
    expect(normalizeProcCoeff(2)).toBe(1.5);
    expect(normalizeProcCoeff(-1)).toBe(0);
  });

  it('children multiply the parent and the cascade dies below the floor', () => {
    let coeff = 1;
    const line: number[] = [coeff];
    for (const own of [0.5, 0.6, 0.5, 0.5]) {
      coeff = childProcCoeff(coeff, own);
      line.push(coeff);
    }
    expect(line).toEqual([1, 0.5, 0.3, 0.15, 0.075]);
    expect(canProc(0.15)).toBe(true);
    expect(canProc(0.149)).toBe(false);
    expect(PROC_COEFF_FLOOR).toBe(0.15);
  });

  it('secondary sources sit in the 0.35-0.7 band, primaries at 1.0, hostile at 0', () => {
    expect(SOURCE_PROC_COEFF.projectile).toBe(1);
    for (const s of ['chain_lightning', 'landing_aoe', 'brazier', 'wall_slam', 'radial_burst'] as const) {
      expect(SOURCE_PROC_COEFF[s]).toBeGreaterThanOrEqual(0.35);
      expect(SOURCE_PROC_COEFF[s]).toBeLessThanOrEqual(0.7);
    }
    expect(SOURCE_PROC_COEFF.dot).toBe(0.35);
    expect(SOURCE_PROC_COEFF.crossfire).toBe(0);
  });

  it('full passive boosts coefficients (capped at 1) and grants +1 crit tier on crit procs', () => {
    expect(boostedProcCoeff(0.35, false)).toBeCloseTo(0.35);
    expect(boostedProcCoeff(0.35, true)).toBeCloseTo(0.525);
    expect(boostedProcCoeff(1, true)).toBe(1);
    expect(procCritTier(0, true)).toBe(0);
    expect(procCritTier(1, true)).toBe(2);
    expect(procCritTier(2, false)).toBe(2);
    expect(critProcScale(0)).toBe(1);
    expect(critProcScale(3)).toBe(3);
  });

  it('isAirborne covers launched enemies and Zero-G floaters alike', () => {
    expect(isAirborne({ z: 20, floatTime: 0 })).toBe(true);
    expect(isAirborne({ z: 0, floatTime: 2.5 })).toBe(true);
    expect(isAirborne({ z: 0, floatTime: -1 })).toBe(true);
    expect(isAirborne({ z: 0, floatTime: 0 })).toBe(false);
  });
});

describe('DamagePolicies carry coefficients', () => {
  it('coefficients resolve from the single per-source table (no competing policy defaults)', () => {
    const world = new World();
    world.reset('kensei');
    const e = spawnEnemy(world, 0, 0);
    const at = (source: Parameters<typeof createDamageRequest>[1]['source']) =>
      createDamageRequest('secondaryEffect', { source, target: e, baseDamage: 10, dirX: 1, dirY: 0 }).procCoeff;
    expect(at('projectile')).toBe(1);
    expect(at('chain_lightning')).toBe(0.5);
    expect(at('dot')).toBe(0.35);
    expect(at('brazier')).toBe(0.5);
    expect(at('shrine')).toBe(0.5);
    expect(at('wall_slam')).toBe(0.55);
    expect(at('crossfire')).toBe(0);
    // Explicit per-hit overrides still win over the source table.
    expect(createDamageRequest('explosion', { ...baseReq(e, 10), procCoeff: 0.3 }).procCoeff).toBe(0.3);

    const scratch: ReturnType<typeof createDamageRequest> = createDamageRequest('projectile', baseReq(e, 10));
    scratch.procCoeff = 0.77;
    scratch.inheritedCritTier = 3;
    applyDamagePolicyInto(scratch, 'secondaryEffect', {
      source: 'chain_lightning',
      target: e,
      baseDamage: 10,
      dirX: 1,
      dirY: 0,
    });
    expect(scratch.procCoeff).toBe(0.5);
    expect(scratch.inheritedCritTier).toBeUndefined();
  });
});

describe('proc cascades (integration)', () => {
  it('shatter bursts chain through kills until the coefficient falls below the floor', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addItem('shatter_gauntlet');

    const a = spawnEnemy(world, 0, 0, 10);
    const b = spawnEnemy(world, 60, 0, 5);
    const c = spawnEnemy(world, 130, 0, 5);
    const d = spawnEnemy(world, 200, 0, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    // Parent 0.3: shatter child = 0.18 (fires), grandchild = 0.108 (below floor, fizzles).
    combat.damage.applyDamage(
      world,
      createDamageRequest('explosion', {
        ...baseReq(a, 50),
        procCoeff: 0.3,
      }),
    );
    expect(b.state).toBe('dying');
    expect(c.state).toBe('dying');
    expect(d.hp).toBe(1000);
  });

  it('a kill whose coefficient is below the floor spawns no shatter at all', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addItem('shatter_gauntlet');

    const a = spawnEnemy(world, 0, 0, 10);
    const b = spawnEnemy(world, 60, 0, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    combat.damage.applyDamage(
      world,
      createDamageRequest('explosion', {
        ...baseReq(a, 50),
        procCoeff: 0.1,
      }),
    );
    expect(a.state).toBe('dying');
    expect(b.hp).toBe(1000);
  });

  it('Blood Tempo kill shockwave respects the proc floor', () => {
    const setup = (coeff: number) => {
      const world = new World();
      const combat = new CombatSystem();
      world.reset('kensei');
      world.phase = 'PLAYING';
      world.addMutation('blood_tempo');
      world.player.momentum = 1; // Flow State (overdrive)
      world.player.slipstreamTimer = 2; // slipstreaming
      const a = spawnEnemy(world, 0, 0, 10);
      const bystander = spawnEnemy(world, 60, 0, 1000);
      world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
      combat.damage.applyDamage(
        world,
        createDamageRequest('explosion', {
          ...baseReq(a, 50),
          procCoeff: coeff,
        }),
      );
      return bystander.hp;
    };
    // 0.08 x1.5 (full passive) = 0.12 < floor: no shockwave. Primary-strength kill: shockwave fires.
    expect(setup(0.08)).toBe(1000);
    expect(setup(1)).toBeLessThan(1000);
  });

  it('full passive boost applies exactly once — a below-floor cascade is not revived', () => {
    const setup = (coeff: number) => {
      const world = new World();
      const combat = new CombatSystem();
      world.reset('kensei');
      world.phase = 'PLAYING';
      world.addItem('shatter_gauntlet');
      world.player.momentum = 1;
      const a = spawnEnemy(world, 0, 0, 10);
      const b = spawnEnemy(world, 60, 0, 1000);
      world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
      combat.damage.applyDamage(
        world,
        createDamageRequest('explosion', {
          ...baseReq(a, 50),
          procCoeff: coeff,
        }),
      );
      return b.hp;
    };
    // 0.08 x1.5 = 0.12 < floor: no shatter. (Double-boosting gave 0.18 and wrongly fired.)
    expect(setup(0.08)).toBe(1000);
    // 0.10 x1.5 = 0.15 = floor: shatter fires.
    expect(setup(0.1)).toBeLessThan(1000);
  });

  it('Blood Tether does not double-drop on a lethal direct critical hit', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.addItem('vampiric_knot');

    const enemy = spawnEnemy(world, 60, 0, 10);
    const proj = world.acquireProjectile()!;
    proj.damage = 50;
    combat.damage.applyDamage(
      world,
      createDamageRequest('projectile', {
        source: 'projectile',
        target: enemy,
        baseDamage: 50,
        dirX: 1,
        dirY: 0,
        critChance: 1,
        critMultiplier: 2,
      }),
      proj,
    );
    expect(enemy.state).toBe('dying');
    expect(world.activeBloodOrbCount).toBe(1);
  });

  it('Blood Tether drops from a lightning kill via the inherited crit tier', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.addItem('chain_spark');
    world.addItem('vampiric_knot');

    const primary = spawnEnemy(world, 0, 0, 1000);
    const neighbor = spawnEnemy(world, 60, 0, 5);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    const proj = world.acquireProjectile()!;
    proj.damage = 40;
    // Direct crit on primary: Voltaic chains (killing neighbor) + Tether onHit orb = 1.
    // Lightning kill inherits tier 1 -> Tether onKill orb = +1 (total 2).
    combat.hooks.runOnHit(world, proj, primary, 1, 40, { xy: 0, z: 0 });
    expect(neighbor.state).toBe('dying');
    expect(world.activeBloodOrbCount).toBe(2);
  });

  it('full passive boosts the effective coefficient reported on the damage result', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    const e = spawnEnemy(world, 60, 0, 10000);

    const plain = combat.damage.applyDamage(
      world,
      createDamageRequest('secondaryEffect', {
        ...baseReq(e, 10),
        procCoeff: 0.35,
      }),
    );
    expect(plain.procCoeff).toBeCloseTo(0.35);

    world.player.momentum = 1;
    const boosted = combat.damage.applyDamage(
      world,
      createDamageRequest('secondaryEffect', {
        ...baseReq(e, 10),
        procCoeff: 0.35,
      }),
    );
    expect(boosted.procCoeff).toBeCloseTo(0.525);
    expect(e.lastProcCoeff).toBeCloseTo(0.525);
  });

  it('Voltaic Battery jumps double at crit tier 2 (full Momentum grants the extra tier)', () => {
    const setup = (fullPassive: boolean) => {
      const world = new World();
      const combat = new CombatSystem();
      world.reset('kensei');
      world.phase = 'PLAYING';
      world.addItem('chain_spark');
      if (fullPassive) world.player.momentum = 1;
      const primary = spawnEnemy(world, 0, 0, 1000);
      const line = [60, 120, 180, 240].map((x) => spawnEnemy(world, x, 0, 1000));
      world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
      const proj = world.acquireProjectile()!;
      proj.damage = 40;
      combat.hooks.runOnHit(world, proj, primary, 1, 40, { xy: 0, z: 0 });
      return line.map((e) => e.hp < 1000);
    };
    // Tier 1: 2 jumps (hits the first two). Tier 1 + full passive = effective
    // tier 2: jumps double to 4, reaching the whole line.
    expect(setup(false)).toEqual([true, true, false, false]);
    expect(setup(true)).toEqual([true, true, true, true]);
  });

  it('Blood Tether drops one orb per crit tier, Crimson Needle stacks bleed per tier', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.addItem('vampiric_knot');
    world.addItem('crimson_needle');

    const enemy = spawnEnemy(world, 60, 0, 1000);
    const proj = world.acquireProjectile()!;
    proj.damage = 40;
    combat.hooks.runOnHit(world, proj, enemy, 2, 40, { xy: 0, z: 0 });
    expect(world.activeBloodOrbCount).toBe(2);
    expect(enemy.bleedStacks).toBe(2);
  });

  it('Zero-G floaters satisfy Seismic Anvil airborne bonus', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addItem('seismic_anvil');

    const grounded = spawnEnemy(world, 40, 0, 1000);
    const floater = spawnEnemy(world, 80, 0, 1000);
    floater.floatTime = 2.5; // Zero-G Biwa: z still 0 on the first frames
    const hit = (target: Enemy) =>
      combat.damage.applyDamage(
        world,
        createDamageRequest('statusTick', {
          source: 'dot',
          target,
          baseDamage: 100,
          dirX: 1,
          dirY: 0,
        }),
      );
    expect(hit(grounded).finalDamage).toBe(100);
    expect(hit(floater).finalDamage).toBe(140);
  });
});

describe('physics/status glue', () => {
  it('a burning enemy slammed into a brazier insta-detonates it with bonus radius and burn spread', () => {
    const world = new World();
    const combat = new CombatSystem();
    const physics = new PhysicsSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';

    const b = world.braziers[0]!;
    const burner = spawnEnemy(world, b.x + 36, b.y, 1000);
    burner.burnTimer = 4;
    burner.burnDps = 20;
    burner.vx = -400;
    burner.vy = 0;
    burner.aiPhase = 'recover';
    burner.lastHitByPlayer = true;
    const farVictim = spawnEnemy(world, b.x + b.blastRadius * 1.15, b.y, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    physics.updateEnemies(world, 0.016, {});
    expect(b.ignited).toBe(true);
    expect(b.igniteTimer).toBeLessThan(0.1);

    combat.updateMapInteractions(world, 0.1, () => {});
    expect(b.destroyed).toBe(true);
    expect(farVictim.hp).toBeLessThan(1000);
    expect(farVictim.burnTimer).toBeGreaterThan(0);
  });

  it('a slowed enemy slammed into the arena wall brittle-shatters onto bystanders (no Ricochet item needed)', () => {
    const world = new World();
    const combat = new CombatSystem();
    const physics = new PhysicsSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';

    const victim = spawnEnemy(world, world.map.halfWidth - 20, 0, 1000);
    victim.vx = 400;
    victim.lastHitByPlayer = true;
    victim.slowTimer = 3;
    const bystander = spawnEnemy(world, world.map.halfWidth - 65, 0, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    physics.updateEnemies(world, 0.05, {
      onEnemyDamage: (enemy, baseDamage, dirX, dirY, source, isWallSlam, proc) => {
        combat.damage.applyDamage(
          world,
          createDamageRequest('collision', {
            source,
            target: enemy,
            baseDamage,
            dirX,
            dirY,
            isWallSlam,
            procCoeff: proc ?? 0.7,
          }),
        );
      },
      onBrittleShatter: (x, y, proc, tier) => {
        combat.damage.triggerBrittleShatter(world, x, y, proc, tier);
      },
    });
    expect(victim.hp).toBeLessThan(1000);
    expect(bystander.hp).toBeLessThan(1000);
    expect(bystander.slowTimer).toBeGreaterThan(0);
  });
});
