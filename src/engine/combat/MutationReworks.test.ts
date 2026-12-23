import { describe, expect, it } from 'vitest';
import {
  ANCHORED_CYCLONE_DURATION,
  BOOMERANG_RETURN_CRIT_BONUS,
  CURTAIN_BARRAGE_DURATION,
  HANG_TIME_DURATION,
  ORBITAL_HALO_DURATION,
  MUTATION_MAP,
  ORBITAL_HALO_RADIUS,
  RICOCHET_FLETCHING_DAMAGE_KEEP,
  RICOCHET_MAUL_DAMAGE_KEEP,
  SHUTTER_FREEZE_CD_SHAVE,
  SHUTTER_FREEZE_DURATION,
} from '../../data/mutations';
import { getEnemySlowFraction, outgoingDamage } from './StatusEffectSystem';
import { CombatSystem } from './CombatSystem';
import { PhysicsSystem } from '../PhysicsSystem';
import { World } from '../world/World';
import type { SimEventType } from '../Events';
import type { Projectile } from '../../data/types';

function spawnEnemy(world: World, x: number, y: number, hp = 1000) {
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

function collectEventTypes(world: World): SimEventType[] {
  const out: SimEventType[] = [];
  world.events.drain((ev) => out.push(ev.type));
  return out;
}

/** Lethal hit with 100 excess damage (300 vs 200 HP), kill hooks on, no source/target modifiers. */
function killWithOverkill(
  combat: CombatSystem,
  world: World,
  target: ReturnType<typeof spawnEnemy>,
  proj: Projectile | null = null,
): void {
  combat.damage.applyDamage(
    world,
    {
      source: 'projectile',
      target,
      baseDamage: 300,
      dirX: 1,
      dirY: 0,
      fromPlayer: true,
      canCrit: false,
      applySourceModifiers: false,
      applyTargetModifiers: false,
      triggerOnHitHooks: false,
      triggerOnKillHooks: true,
      triggerPassiveHit: false,
      showDamageNumber: false,
    },
    proj,
  );
}

describe('Universal hit effects', () => {
  function setup(id: string) {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.addMutation(id);
    const enemy = spawnEnemy(world, 100, 0);
    const fire = (count: number, echo = false, ability = false) => {
      world.player.attackCounter = count;
      return combat.weapons.fireWeaponProjectile(world, 0, 0, 26, 0, 0, echo, ability)!;
    };
    const hit = (proj: ReturnType<typeof fire>) =>
      combat.damage.applyDamage(
        world,
        {
          source: 'projectile',
          target: enemy,
          baseDamage: 30,
          dirX: 1,
          dirY: 0,
          fromPlayer: true,
          canCrit: false,
          applySourceModifiers: true,
          applyTargetModifiers: true,
          triggerOnHitHooks: true,
          triggerOnKillHooks: true,
          triggerPassiveHit: false,
          showDamageNumber: false,
        },
        proj,
      );
    return { world, combat, enemy, fire, hit };
  }

  it('interrupts only the weakened caster on hit three and expires suppression', () => {
    const { world, combat, enemy, fire, hit } = setup('enfeebling_edge');
    enemy.damage = 20;
    enemy.aiPhase = 'windup';
    world.spawnTelegraph(100, 0, 128, 1, 0, 'brute_slam', 0, enemy.id);
    world.spawnTelegraph(100, 0, 128, 1, 0, 'brute_slam', 0, enemy.id + 1);
    hit(fire(1));
    hit(fire(2));
    expect(enemy.aiPhase).toBe('windup');
    expect(getEnemySlowFraction(enemy)).toBeCloseTo(0.2);
    expect(outgoingDamage(enemy)).toBe(16);
    hit(fire(3));
    expect(enemy.aiPhase).toBe('recover');
    expect(enemy.stunTimer).toBe(0.5);
    expect(world.activeTelegraphCount).toBe(1);
    expect(world.telegraphs[0]!.casterId).toBe(enemy.id + 1);
    // Weaken magnitude holds at its 30% peak instead of sawtoothing back to 10% after the stagger.
    expect(getEnemySlowFraction(enemy)).toBeCloseTo(0.3);
    hit(fire(4));
    expect(getEnemySlowFraction(enemy)).toBeCloseTo(0.3);
    expect(outgoingDamage(enemy)).toBeCloseTo(14);
    combat.statuses.tickEnemyStatuses(world, enemy, 3.1, () => {});
    expect(outgoingDamage(enemy)).toBe(20);
    expect(getEnemySlowFraction(enemy)).toBe(0);
  });

  it('empowers only the fourth auto volley and pays out on lethal impact', () => {
    const { world, enemy, fire, hit } = setup('verdant_cadence');
    const regular = fire(3);
    expect(fire(4, true).verdant).toBe(false);
    expect(fire(4, false, true).verdant).toBe(false);
    const empowered = fire(4);
    expect(empowered.damage).toBeCloseTo(regular.damage * 1.5);
    world.player.hp = 20;
    enemy.hp = 1;
    hit(empowered);
    expect(world.player.hp).toBe(26);
    expect(world.player.slipstreamTimer).toBe(1.25);
  });

  it('does not reward kills after the mark expires', () => {
    const { world, combat, enemy, fire, hit } = setup('verdant_cadence');
    hit(fire(4));
    expect(enemy.vitalityTimer).toBe(4);
    combat.statuses.tickEnemyStatuses(world, enemy, 4.1, () => {});
    enemy.hp = 1;
    hit(fire(5));
    expect(world.player.slipstreamTimer).toBe(0);
  });

  it('grants the marked-target crit bonus only when Mark of Ruin is owned', () => {
    const { world, combat, enemy, fire } = setup('verdant_cadence');
    const crit = (target: typeof enemy, marked: boolean) => {
      target.markedTimer = marked ? 5 : 0;
      const proj = fire(1);
      proj.critChance = 1;
      return combat.damage.applyDamage(
        world,
        {
          source: 'projectile',
          target,
          baseDamage: 100,
          dirX: 1,
          dirY: 0,
          fromPlayer: true,
          canCrit: true,
          critChance: 1,
          applySourceModifiers: true,
          applyTargetModifiers: true,
          triggerOnHitHooks: true,
          triggerOnKillHooks: true,
          triggerPassiveHit: false,
          showDamageNumber: false,
        },
        proj,
      );
    };
    const other = spawnEnemy(world, 300, 0);
    expect(crit(enemy, true).finalDamage).toBe(crit(other, false).finalDamage);
  });

  it('shield-absorbed hits still trigger Titan Retaliation and Adrenaline Surge', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('raigo');
    world.phase = 'PLAYING';
    world.addMutation('titan_frame');
    world.addMutation('frenzy_tempo');
    const p = world.player;
    expect(p.shieldMax).toBeGreaterThan(0);
    p.shieldHp = p.shieldMax;
    const foe = spawnEnemy(world, 60, 0);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    combat.hurtPlayer(world, 10, 1, 0);
    expect(p.hp).toBe(p.maxHp);
    expect(foe.hp).toBeLessThan(1000);
    expect(p.adrenalineTimer).toBeGreaterThan(0);
  });

  it('Verdant Cadence marks through Hammer Throw hits', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('raigo');
    world.phase = 'PLAYING';
    world.addMutation('verdant_cadence');
    world.addMutation('hammer_throw');
    const foe = spawnEnemy(world, 55, 0, 5000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    world.player.attackCounter = 3; // next swing is the empowered 4th
    world.player.weaponCooldownTimer = 0;
    for (let i = 0; i < 30; i++) combat.updateAutoFire(world, 1 / 60);
    expect(foe.vitalityTimer).toBeGreaterThan(0);
  });
});

describe('Mutation reworks & new kit mutations', () => {
  it('Soul Reaper Overkill Conduit launches a piercing spirit bolt carrying 50% (+25%/rank) excess damage', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('executioners_edge');
    world.addMutation('executioners_edge'); // rank 2 -> 75% overkill carry

    const victim = spawnEnemy(world, 60, 0, 200);
    spawnEnemy(world, 180, 0, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    combat.damage.applyDamage(world, {
      source: 'projectile',
      target: victim,
      baseDamage: 300, // 100 overkill damage; rank-2 cap is 300, so the carry is uncapped here
      dirX: 1,
      dirY: 0,
      fromPlayer: true,
      canCrit: false,
      applySourceModifiers: false,
      applyTargetModifiers: false,
      triggerOnHitHooks: false,
      triggerOnKillHooks: true,
      triggerPassiveHit: false,
      showDamageNumber: false,
    });

    expect(victim.state).toBe('dying');
    expect(world.activeProjectileCount).toBe(1);
    const bolt = world.projectiles[0]!;
    expect(bolt.isOverkillBolt).toBe(true);
    expect(bolt.pierceLeft).toBeGreaterThanOrEqual(3);
    expect(bolt.damage).toBe(75); // 100 overkill * 0.75
    expect(bolt.procCoeff).toBe(0.5); // child of the parent kill (1.0 x 0.5): bolt kills cannot re-chain at full strength
    expect(collectEventTypes(world)).toContain('overkill_bolt');
  });

  it('Soul Reaper carry-over is capped at 100% (+50%/rank) of the victim max health', () => {
    const boltDamageFor = (rank: number, victimMaxHp: number, damage: number) => {
      const world = new World();
      const combat = new CombatSystem();
      world.reset('kensei');
      world.phase = 'PLAYING';
      for (let i = 0; i < rank; i++) world.addMutation('executioners_edge');
      const victim = spawnEnemy(world, 60, 0, victimMaxHp);
      spawnEnemy(world, 180, 0, 100000);
      world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
      combat.damage.applyDamage(world, {
        source: 'projectile',
        target: victim,
        baseDamage: damage,
        dirX: 1,
        dirY: 0,
        fromPlayer: true,
        canCrit: false,
        applySourceModifiers: false,
        applyTargetModifiers: false,
        triggerOnHitHooks: false,
        triggerOnKillHooks: true,
        triggerPassiveHit: false,
        showDamageNumber: false,
      });
      expect(victim.state).toBe('dying');
      expect(world.activeProjectileCount).toBe(1);
      return world.projectiles[0]!.damage;
    };
    // 1000 overkill: rank 1 carries 500 but caps at 100% of 40; rank 2 caps at 150% of 40.
    expect(boltDamageFor(1, 40, 1040)).toBe(40);
    expect(boltDamageFor(2, 40, 1040)).toBe(60);
  });

  it('Soul Reaper no longer heals on every 8th kill', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('executioners_edge');
    world.player.hp = 10;

    for (let i = 0; i < 8; i++) {
      const victim = spawnEnemy(world, 60, 0, 40);
      world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
      combat.damage.applyDamage(world, {
        source: 'projectile',
        target: victim,
        baseDamage: 140,
        dirX: 1,
        dirY: 0,
        fromPlayer: true,
        canCrit: false,
        applySourceModifiers: false,
        applyTargetModifiers: false,
        triggerOnHitHooks: false,
        triggerOnKillHooks: true,
        triggerPassiveHit: false,
        showDamageNumber: false,
      });
      expect(victim.state).toBe('dying');
    }

    expect(world.player.hp).toBe(10);
  });

  it('Soul Reaper execute threshold keeps scaling past the old 45% cap', () => {
    const world = new World();
    world.reset('kensei');
    const def = MUTATION_MAP.executioners_edge!;
    const e = spawnEnemy(world, 0, 0, 1000);

    e.hp = 500; // 50%: above the old 45% cap, at the rank-20 threshold (35% + 15%)
    expect(def.getDamageMult!(e, 20)).toBeGreaterThan(1);
    e.hp = 600; // 60%: above the rank-20 threshold
    expect(def.getDamageMult!(e, 20)).toBe(1);
    e.hp = 440; // 44%: above the rank-1 threshold (35%)
    expect(def.getDamageMult!(e, 1)).toBe(1);
  });

  it('Soul Reaper carry-over spawns no bolt on an exact-lethal kill (no flat fallback)', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('executioners_edge');

    const victim = spawnEnemy(world, 60, 0, 140);
    spawnEnemy(world, 180, 0, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    combat.damage.applyDamage(world, {
      source: 'projectile',
      target: victim,
      baseDamage: 140, // exactly lethal: 0 overkill to carry over
      dirX: 1,
      dirY: 0,
      fromPlayer: true,
      canCrit: false,
      applySourceModifiers: false,
      applyTargetModifiers: false,
      triggerOnHitHooks: false,
      triggerOnKillHooks: true,
      triggerPassiveHit: false,
      showDamageNumber: false,
    });

    expect(victim.state).toBe('dying');
    expect(world.activeProjectileCount).toBe(0);
  });

  it('Soul Reaper bolt inherits the player weapon crit chance and crit damage exactly', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('executioners_edge');
    world.addItem('cracked_lens');
    world.addItem('cracked_lens');

    const victim = spawnEnemy(world, 60, 0, 200);
    spawnEnemy(world, 180, 0, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    const expectedCritChance = world.computedWeaponStats.critChance;
    const expectedCritMultiplier = world.computedWeaponStats.critMultiplier;
    killWithOverkill(combat, world, victim);

    expect(world.activeProjectileCount).toBe(1);
    const bolt = world.projectiles[0]!;
    expect(bolt.isOverkillBolt).toBe(true);
    expect(bolt.critChance).toBe(expectedCritChance);
    expect(bolt.critMultiplier).toBe(expectedCritMultiplier);
  });

  it('Soul Reaper spawns only one bolt in flight instead of fanning out on multi-kills', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('executioners_edge');

    const first = spawnEnemy(world, 60, 0, 200);
    const second = spawnEnemy(world, 90, 0, 200);
    const third = spawnEnemy(world, 180, 0, 200);
    spawnEnemy(world, 260, 0, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    killWithOverkill(combat, world, first);
    expect(world.activeProjectileCount).toBe(1);
    expect(collectEventTypes(world).filter((t) => t === 'overkill_bolt')).toHaveLength(1);

    // Second overkill kill while the first bolt is still flying: no fan-out.
    killWithOverkill(combat, world, second);
    expect(world.activeProjectileCount).toBe(1);
    expect(world.projectiles[0]!.isOverkillBolt).toBe(true);
    expect(collectEventTypes(world).filter((t) => t === 'overkill_bolt')).toHaveLength(0);

    // Once that bolt is gone, the next overkill kill may launch a fresh one.
    let boltIndex = -1;
    for (let i = 0; i < world.activeProjectileCount; i++) {
      if (world.projectiles[i]!.isOverkillBolt) boltIndex = i;
    }
    world.releaseProjectile(boltIndex);
    expect(world.activeProjectileCount).toBe(0);

    killWithOverkill(combat, world, third);
    expect(world.activeProjectileCount).toBe(1);
    expect(world.projectiles[0]!.isOverkillBolt).toBe(true);
    expect(collectEventTypes(world).filter((t) => t === 'overkill_bolt')).toHaveLength(1);
  });

  it('Soul Reaper bolts chain on their own kills without ever having two live at once', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('executioners_edge'); // rank 1: 50% of overkill carries

    const first = spawnEnemy(world, 60, 0, 200);
    const second = spawnEnemy(world, 120, 0, 200);
    spawnEnemy(world, 220, 0, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    killWithOverkill(combat, world, first);
    const bolt = world.projectiles[0]!;
    expect(bolt.isOverkillBolt).toBe(true);
    collectEventTypes(world);

    // The bolt itself lands the killing blow on the second enemy: it chains into
    // a successor carrying 50% of that kill's 100 overkill, and spends itself.
    killWithOverkill(combat, world, second, bolt);
    expect(bolt.life).toBe(0);
    const liveBolts = world.projectiles
      .slice(0, world.activeProjectileCount)
      .filter((p) => p.isOverkillBolt && p.life > 0);
    expect(liveBolts).toHaveLength(1);
    expect(liveBolts[0]).not.toBe(bolt);
    expect(liveBolts[0]!.damage).toBe(50);
    expect(collectEventTypes(world).filter((t) => t === 'overkill_bolt')).toHaveLength(1);

    // The spent parent is released by the projectile loop after the hit, leaving
    // exactly the successor in flight.
    let spentIndex = -1;
    for (let i = 0; i < world.activeProjectileCount; i++) {
      if (world.projectiles[i] === bolt) spentIndex = i;
    }
    world.releaseProjectile(spentIndex);
    expect(world.activeProjectileCount).toBe(1);
    expect(world.projectiles[0]).toBe(liveBolts[0]);
  });

  it('Mark of Ruin Bouncing Brand transfers mark behind target and amps damage by +10% per jump up to 6 jumps', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.addMutation('mark_of_ruin');

    const e1 = spawnEnemy(world, 100, 0, 10000);
    const e2 = spawnEnemy(world, 180, 0, 10000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    const proj = combat.weapons.fireWeaponProjectile(world, 0, 0, 26, 0, 0)!;
    // First hit marks e1
    combat.damage.applyDamage(
      world,
      {
        source: 'projectile',
        target: e1,
        baseDamage: 50,
        dirX: 1,
        dirY: 0,
        fromPlayer: true,
        canCrit: false,
        applySourceModifiers: true,
        applyTargetModifiers: true,
        triggerOnHitHooks: true,
        triggerOnKillHooks: false,
        triggerPassiveHit: false,
        showDamageNumber: false,
      },
      proj,
    );
    expect(e1.markedTimer).toBeGreaterThan(0);
    expect(e2.markedTimer).toBe(0);

    // Second hit on marked e1 bounces mark behind to e2 with markedJumps = 1
    combat.damage.applyDamage(
      world,
      {
        source: 'projectile',
        target: e1,
        baseDamage: 50,
        dirX: 1,
        dirY: 0,
        fromPlayer: true,
        canCrit: false,
        applySourceModifiers: true,
        applyTargetModifiers: true,
        triggerOnHitHooks: true,
        triggerOnKillHooks: false,
        triggerPassiveHit: false,
        showDamageNumber: false,
      },
      proj,
    );
    expect(e1.markedTimer).toBe(0);
    expect(e2.markedTimer).toBeGreaterThan(0);
    expect(e2.markedJumps).toBe(1);
    expect(collectEventTypes(world)).toContain('mark_bounce');

    // Damage amp: +10% per jump (100 * 1.1 = 110)
    const rAmp = combat.damage.applyDamage(world, {
      source: 'projectile',
      target: e2,
      baseDamage: 100,
      dirX: 1,
      dirY: 0,
      fromPlayer: true,
      canCrit: false,
      applySourceModifiers: false,
      applyTargetModifiers: true,
      triggerOnHitHooks: false,
      triggerOnKillHooks: false,
      triggerPassiveHit: false,
      showDamageNumber: false,
    });
    expect(rAmp.finalDamage).toBe(110);
  });

  it('Boomerang Arc pauses at max range, snaps back at 60% damage, and grants +20% crit damage on return', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('boomerang_arc');

    const proj = combat.weapons.fireWeaponProjectile(world, 0, 0, 26, 0, 0)!;
    expect(proj.boomerangMode).toBe(true);
    expect(proj.boomerangReturnCritBonus).toBeCloseTo(BOOMERANG_RETURN_CRIT_BONUS, 4);

    // Advance past halfway life to trigger apex pause
    proj.life = proj.maxLife * 0.45;
    combat.updateProjectiles(world, 0.016);
    expect(proj.boomerangState).toBe(1);
    expect(collectEventTypes(world)).toContain('boomerang_snap');

    // Finish pause -> snaps back toward player at 60% of outgoing damage
    proj.damage = 100;
    proj.x = 200;
    proj.y = 0;
    proj.boomerangPauseTimer = 0.01;
    combat.updateProjectiles(world, 0.02);
    expect(proj.boomerangState).toBe(2);
    expect(proj.vx).toBeLessThan(0);
    expect(proj.damage).toBeCloseTo(60, 4);

    // Return hit: 60 damage at crit x2.0 + 0.2 return bonus = 132
    const e = spawnEnemy(world, 120, 0, 10000);
    const res = combat.damage.applyDamage(
      world,
      {
        source: 'projectile',
        target: e,
        baseDamage: proj.damage,
        dirX: -1,
        dirY: 0,
        fromPlayer: true,
        canCrit: true,
        critChance: 1,
        critMultiplier: 2.0,
        applySourceModifiers: false,
        applyTargetModifiers: true,
        triggerOnHitHooks: false,
        triggerOnKillHooks: false,
        triggerPassiveHit: false,
        showDamageNumber: false,
      },
      proj,
    );
    expect(res.finalDamage).toBe(132);
  });

  it('Boomerang Arc ranks add +15% damage, +15% return crit damage, and a faster return', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('boomerang_arc');
    const rank1Damage = world.computedWeaponStats.damage;

    world.addMutation('boomerang_arc');
    world.addMutation('boomerang_arc'); // rank 3
    expect(world.computedWeaponStats.damage).toBeCloseTo(rank1Damage * 1.3, 4);

    const proj = combat.weapons.fireWeaponProjectile(world, 0, 0, 26, 0, 0)!;
    // +20% base return crit damage plus +15% per extra rank
    expect(proj.boomerangReturnCritBonus).toBeCloseTo(0.5, 4);

    // Apex pause shortens per rank (0.16s base - 0.03s/rank at rank 3)
    proj.life = proj.maxLife * 0.45;
    combat.updateProjectiles(world, 0.016);
    expect(proj.boomerangState).toBe(1);
    expect(proj.boomerangPauseTimer).toBeCloseTo(0.1, 4);

    // Return speed: 1.25x base + 0.1x per extra rank
    proj.x = 200;
    proj.y = 0;
    proj.boomerangPauseTimer = 0.01;
    combat.updateProjectiles(world, 0.02);
    expect(proj.boomerangState).toBe(2);
    expect(Math.hypot(proj.vx, proj.vy)).toBeCloseTo(proj.speed * 1.45, 3);
  });

  it('Hang-Time Anchor suspends launched foes above z = 20 for 0.75s, slams at 2x gravity, and pulls crater', () => {
    const world = new World();
    const physics = new PhysicsSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('hang_time_anchor');

    const e = spawnEnemy(world, 50, 0, 1000);
    const neighbor = spawnEnemy(world, 120, 0, 1000);
    world.player.x = 50;
    world.player.y = 0;
    e.z = 36;
    e.vz = 10;
    e.hangTimeArmed = true;
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    physics.updateEnemies(world, 0.016, {});
    expect(e.hangTimeTimer).toBeCloseTo(HANG_TIME_DURATION, 4);
    // The renderer clock hand divides by this stored total, so it must track the trigger.
    expect(e.hangTimeDuration).toBeCloseTo(HANG_TIME_DURATION, 4);
    expect(collectEventTypes(world)).toContain('hang_time_suspend');

    // Finish hang time -> begins slamming down
    physics.updateEnemies(world, HANG_TIME_DURATION + 0.02, {});
    expect(e.hangTimeSlamming).toBe(true);

    // Position neighbor right outside e and rebuild spatial hash, then step until touchdown
    neighbor.x = 120;
    neighbor.y = 0;
    neighbor.vx = 0;
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    for (let s = 0; s < 30 && e.z > 0; s++) {
      physics.updateEnemies(world, 0.03, {});
    }
    expect(e.z).toBe(0);
    expect(e.hangTimeSlamming).toBe(false);
    expect(neighbor.vx).toBeLessThan(-100);
    expect(collectEventTypes(world)).toContain('hang_time_slam');
  });

  it('Sky-Step Vault arcs Gale Step into the air over hazards and slams down popping foes upward', () => {
    const world = new World();
    const combat = new CombatSystem();
    const physics = new PhysicsSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('sky_step_vault');

    expect(combat.triggerAbility(world, 0)).toBe(true);
    expect(world.player.dashArcHeight).toBeGreaterThan(80);
    expect(collectEventTypes(world)).toContain('sky_vault_launch');

    // Mid-dash height should lift player off the ground
    physics.updatePlayer(world, { x: 1, y: 0, magnitude: 1 }, world.player.dashDuration * 0.5, {});
    expect(world.player.z).toBeGreaterThan(60);

    // Landing shockwave pops nearby enemy upward
    const foe = spawnEnemy(world, world.player.x + 40, world.player.y, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    combat.handleDashHit(world, world.player.x, world.player.y, 1, 0, true);
    expect(foe.vz).toBeGreaterThan(200);
    expect(collectEventTypes(world)).toContain('sky_vault_slam');
  });

  it('Rolling Squall launches Tempest Draw forward as a traveling tornado scooping enemies', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('rolling_squall');

    expect(combat.triggerAbility(world, 1)).toBe(true);
    expect(world.activeProjectileCount).toBe(1);
    const squall = world.projectiles[0]!;
    expect(squall.isSquall).toBe(true);
    expect(collectEventTypes(world)).toContain('squall_cast');

    const foe = spawnEnemy(world, squall.x + 40, squall.y + 30, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    combat.updateProjectiles(world, 0.06);
    expect(Math.hypot(foe.vx, foe.vy)).toBeGreaterThan(0);
  });

  it('Shutter Freeze pulses on full Focus, freezes nearby enemy shots, and walking through shaves Piercing Dawn CD', () => {
    const world = new World();
    const combat = new CombatSystem();
    const physics = new PhysicsSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.addMutation('shutter_freeze');

    const ep = world.acquireEnemyProjectile()!;
    ep.x = 120;
    ep.y = 0;
    ep.z = 22;
    ep.vx = -200;
    ep.vy = 0;
    ep.radius = 9;
    ep.damage = 10;
    ep.life = 2;
    ep.maxLife = 2;

    world.player.momentum = 1;
    physics.updatePlayer(world, { x: 0, y: 0, magnitude: 0 }, 0.016, {});
    expect(ep.frozenByShutter).toBe(true);
    expect(ep.stallTimer).toBeCloseTo(SHUTTER_FREEZE_DURATION, 4);
    expect(collectEventTypes(world)).toContain('shutter_freeze');

    // Walk onto frozen projectile -> erased and shaves 0.15s off Piercing Dawn (slot 0)
    const ab0 = world.player.abilities[0];
    ab0.charges = 0;
    ab0.cooldownLeft = 4.0;
    world.player.x = ep.x;
    world.player.y = ep.y;
    combat.updateEnemyAttacksAndTelegraphs(world, 0.016);
    expect(world.activeEnemyProjectileCount).toBe(0);
    expect(ab0.cooldownLeft).toBeCloseTo(4.0 - SHUTTER_FREEZE_CD_SHAVE, 4);
    expect(collectEventTypes(world)).toContain('shutter_clear');
  });

  it('Horizon Sweep & Dawn Lance sweep Piercing Dawn, erase enemy shots, pull Yumi forward, and refresh Focus', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.addMutation('horizon_sweep');
    world.addMutation('dawn_lance');

    const foe = spawnEnemy(world, 220, 0, 10000);
    const ep = world.acquireEnemyProjectile()!;
    ep.x = 160;
    ep.y = 0;
    ep.z = 22;
    ep.vx = -150;
    ep.vy = 0;
    ep.radius = 9;
    ep.damage = 10;
    ep.life = 2;
    ep.maxLife = 2;
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    expect(combat.triggerAbility(world, 0)).toBe(true);
    world.player.momentum = 0.2;
    combat.handleChargeStep(world, 0.016, 1, true);
    world.player.chargeTimer = 0;
    expect(world.player.beamSweepTimer).toBeGreaterThan(0);
    expect(world.player.dawnLancePending).toBe(true);
    expect(collectEventTypes(world)).toContain('horizon_sweep');

    // Step across the full sweep duration
    for (let s = 0; s < 25; s++) {
      combat.updateActiveSkillEffects(world, 0.02);
    }
    expect(foe.hp).toBeLessThan(10000);
    expect(world.activeEnemyProjectileCount).toBe(0);
    expect(world.player.x).toBeGreaterThan(100);
    expect(world.player.momentum).toBe(1);
    expect(collectEventTypes(world)).toContain('dawn_lance_pull');
  });

  it('Curtain Barrage and Orbital Halo reshape Starfall Volley and are mutually exclusive', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    world.addMutation('curtain_barrage');
    expect(world.player.abilities[1].cooldownMax).toBeCloseTo(12, 3);

    expect(combat.triggerAbility(world, 1)).toBe(true);
    expect(world.player.curtainTimer).toBeCloseTo(CURTAIN_BARRAGE_DURATION, 4);
    expect(collectEventTypes(world)).toContain('curtain_barrage');
    const startX = world.player.curtainX;
    combat.updateActiveSkillEffects(world, 0.3);
    expect(Math.hypot(world.player.curtainX - startX, world.player.curtainY)).toBeGreaterThan(0);
    expect(world.activeSkyArrowCount).toBeGreaterThan(0);

    const world2 = new World();
    const combat2 = new CombatSystem();
    world2.reset('yumi');
    world2.phase = 'PLAYING';
    world2.addMutation('orbital_halo');

    expect(combat2.triggerAbility(world2, 1)).toBe(true);
    expect(world2.player.orbitalHaloTimer).toBeCloseTo(ORBITAL_HALO_DURATION, 4);
    expect(world2.player.orbitalHaloRadius).toBe(ORBITAL_HALO_RADIUS);
    expect(world2.player.haloNodeCount).toBe(4);
    expect(collectEventTypes(world2)).toContain('orbital_halo');
    combat2.updateActiveSkillEffects(world2, 0.3);
    expect(world2.activeSkyArrowCount).toBeGreaterThan(0);
  });

  it('Resonant Edge bursts a ring that damages neighbors only when the slash critically hits', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('resonant_edge');

    const victim = spawnEnemy(world, 100, 0, 10000);
    const neighbor = spawnEnemy(world, 150, 0, 10000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    const proj = combat.weapons.fireWeaponProjectile(world, 0, 0, 26, 0, 0)!;

    const hit = (critChance: number) =>
      combat.damage.applyDamage(
        world,
        {
          source: 'projectile',
          target: victim,
          baseDamage: 50,
          dirX: 1,
          dirY: 0,
          fromPlayer: true,
          canCrit: critChance > 0,
          critChance,
          critMultiplier: 2.0,
          applySourceModifiers: false,
          applyTargetModifiers: false,
          triggerOnHitHooks: true,
          triggerOnKillHooks: false,
          triggerPassiveHit: false,
          showDamageNumber: false,
        },
        proj,
      );

    hit(0);
    expect(neighbor.hp).toBe(10000);
    hit(1);
    expect(neighbor.hp).toBeLessThan(10000);
  });

  it('Stillwater Step deeply slows enemies Gale Step dashes through', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('stillwater_step');

    const foe = spawnEnemy(world, world.player.x + 20, world.player.y, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    expect(combat.triggerAbility(world, 0)).toBe(true);
    combat.handleDashHit(world, world.player.x, world.player.y, 1, 0, false);
    expect(foe.hp).toBeLessThan(1000);
    expect(foe.slowTimer).toBeGreaterThan(0);
    expect(foe.slowStrength).toBeGreaterThanOrEqual(0.55);
  });

  it('Anchored Cyclone cuts around you at once, then drags a nearby foe in and keeps cutting', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    world.addMutation('anchored_cyclone');

    expect(combat.triggerAbility(world, 1)).toBe(true);
    expect(world.activeProjectileCount).toBe(1);
    const cyclone = world.projectiles[0]!;
    expect(cyclone.isSquall).toBe(true);
    expect(cyclone.speed).toBe(0);
    expect(cyclone.life).toBeCloseTo(ANCHORED_CYCLONE_DURATION, 4);
    expect(collectEventTypes(world)).toContain('squall_cast');

    const foe = spawnEnemy(world, cyclone.x + 70, cyclone.y + 40, 1000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    for (let s = 0; s < 5; s++) {
      combat.updateProjectiles(world, 0.06);
    }
    expect(foe.hp).toBeLessThan(1000);
    // Dragged inward: velocity points toward the cyclone center (position integrates in PhysicsSystem).
    expect((cyclone.x - foe.x) * foe.vx + (cyclone.y - foe.y) * foe.vy).toBeGreaterThan(0);
  });

  it('Pinball Edge gains a bounce every two ranks and Rolling Squall scales with stacks', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei');
    world.phase = 'PLAYING';
    for (let i = 0; i < 5; i++) world.addMutation('pinball_edge');
    const proj = combat.weapons.fireWeaponProjectile(world, 0, 0, 26, 0, 0)!;
    expect(proj.bounces).toBe(5); // 3 + floor((5 - 1) / 2)

    const world2 = new World();
    const combat2 = new CombatSystem();
    world2.reset('kensei');
    world2.phase = 'PLAYING';
    for (let i = 0; i < 5; i++) world2.addMutation('rolling_squall');
    expect(combat2.triggerAbility(world2, 1)).toBe(true);
    const squall = world2.projectiles[0]!;
    expect(squall.speed).toBe(285); // 225 + 4 * 15
    expect(squall.life).toBeCloseTo(4.0, 4); // 2.8 + 4 * 0.3
  });

  it('Raigo pool is trimmed to behavior-changing weapon and kit mutations', () => {
    const cut = [
      'fault_line',
      'double_tap',
      'demolition_crew',
      'afterburner',
      'molten_rain',
      'white_heat',
      'shatterproof',
      'iron_harvest',
      'blast_plating',
      'orbital_hammer',
      'rocket_propelled',
      'recoil_engine',
      'meteor_driver',
      'bell_ringer',
      'flashpoint',
      'boiler_rupture',
      'reactive_armor',
      'scrap_collector',
      'pressure_vessel',
      'graviton_anvil',
      'pressure_cooker',
      'redline_vent',
      'longburn_ram',
      'jetwash',
      'anvil_drop',
      'overclocked_anvil',
    ];
    for (const id of cut) expect(MUTATION_MAP[id], id).toBeUndefined();
    const keepers = [
      'wrecking_ball',
      'thermite_core',
      'reverse_thrust',
      'hangfire',
      'ricochet_maul',
      'hammer_throw',
      'slag_geyser',
      'parry_furnace',
    ];
    for (const id of keepers) expect(MUTATION_MAP[id]!.weaponId, id).toBe('thruster_maul');
    const kit = [
      'vent_jump',
      'overpressure_gambit',
      'rocket_harpoon',
      'tether_tow',
      'furnace_conveyor',
      'smelting_pit',
    ];
    for (const id of kit) expect(MUTATION_MAP[id]!.characterId, id).toBe('raigo');
  });

  it('Ricochet Maul bounces launched enemies off arena walls with fading clangs', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('raigo');
    world.phase = 'PLAYING';
    world.addMutation('ricochet_maul');

    const foe = spawnEnemy(world, world.map.halfWidth - 30, 0, 10000);
    world.player.x = world.map.halfWidth - 78;
    world.player.y = 0;
    world.player.weaponCooldownTimer = 0;
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    const events: string[] = [];
    for (let i = 0; i < 20; i++) {
      combat.updateAutoFire(world, 1 / 60);
      world.events.drain((ev) => events.push(ev.type));
    }
    const maul = world.weaponBehavior as import('../../data/weapons/thrusterMaul').ThrusterMaul;
    foe.maulFlight = 1.5;
    foe.maulCooldown = 0;
    foe.vx = 600;
    maul.onCollision({ world, enemy: foe, other: null, dx: 1, dy: 0 });
    world.events.drain((ev) => events.push(ev.type));
    expect(foe.vx).toBeLessThan(0);
    expect(foe.maulBounces).toBeGreaterThanOrEqual(1);
    expect(events).toContain('maul_ricochet');
  });

  it('Ricochet Maul loses damage on each bounce', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('raigo');
    world.phase = 'PLAYING';
    world.addMutation('ricochet_maul');
    world.player.x = world.map.halfWidth - 78;
    world.player.y = 0;
    combat.updateAutoFire(world, 1 / 60);

    const foe = spawnEnemy(world, world.map.halfWidth - 30, 0, 10000);
    const maul = world.weaponBehavior as import('../../data/weapons/thrusterMaul').ThrusterMaul;

    foe.maulFlight = 1.5;
    foe.maulCooldown = 0;
    foe.vx = 600;
    foe.vy = 0;
    const beforeFirst = foe.hp;
    maul.onCollision({ world, enemy: foe, other: null, dx: 1, dy: 0 });
    const firstLoss = beforeFirst - foe.hp;
    expect(firstLoss).toBeGreaterThan(0);
    expect(foe.maulBounces).toBe(1);

    foe.maulCooldown = 0;
    foe.vx = 600;
    foe.vy = 0;
    const beforeSecond = foe.hp;
    maul.onCollision({ world, enemy: foe, other: null, dx: 1, dy: 0 });
    const secondLoss = beforeSecond - foe.hp;
    expect(foe.maulBounces).toBe(2);
    // Damage is rounded to whole numbers, so assert the halved band rather than an exact value.
    expect(secondLoss).toBeLessThan(firstLoss);
    expect(secondLoss / firstLoss).toBeGreaterThan(RICOCHET_MAUL_DAMAGE_KEEP - 0.15);
    expect(secondLoss / firstLoss).toBeLessThan(RICOCHET_MAUL_DAMAGE_KEEP + 0.15);
  });

  it('Ricochet Fletching is uncapped and loses half its damage per bounce', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi');
    world.phase = 'PLAYING';
    for (let i = 0; i < 20; i++) world.addMutation('ricochet_fletching');

    const first = spawnEnemy(world, 100, 0, 10000);
    const second = spawnEnemy(world, 170, 60, 10000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    const proj = combat.weapons.fireWeaponProjectile(world, 0, 0, 26, 0, 0)!;
    expect(proj.ricochetLeft).toBe(21);
    const fullDamage = proj.damage;

    proj.x = 88;
    proj.y = 0;
    proj.vx = proj.speed;
    proj.vy = 0;
    proj.angle = 0;
    combat.updateProjectiles(world, 0.016);

    expect(first.hp).toBeLessThan(10000);
    expect(proj.damage).toBeCloseTo(fullDamage * RICOCHET_FLETCHING_DAMAGE_KEEP, 4);
    expect(proj.ricochetLeft).toBe(20);
    expect(proj.angle).toBeCloseTo(Math.atan2(60, 70), 4);
    expect(second.hp).toBe(10000);
  });

  it('Hammer Throw launches a tethered rocket maul and Slag Geyser erupts monoliths on Overdrive', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('raigo');
    world.phase = 'PLAYING';
    world.addMutation('hammer_throw');
    world.addMutation('slag_geyser');

    const maul = world.weaponBehavior as import('../../data/weapons/thrusterMaul').ThrusterMaul;
    const events: string[] = [];
    maul.addPressure(world, 100);
    world.events.drain((ev) => events.push(ev.type));
    expect(events).toContain('slag_geyser');
    expect(maul.fields.filter((f) => f.kind === 'monolith' && f.life > 0).length).toBe(3);

    spawnEnemy(world, 55, 0, 5000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    world.player.weaponCooldownTimer = 0;
    for (let i = 0; i < 15; i++) {
      combat.updateAutoFire(world, 1 / 60);
      world.events.drain((ev) => events.push(ev.type));
    }
    expect(events).toContain('maul_throw');
    expect(maul.fields.some((f) => f.kind === 'thrown_maul' && f.life > 0)).toBe(true);
  });

  it('Rocket Harpoon launches unmanned without dashing Raigo, and Tether Tow anchors an orbit whip', () => {
    const w1 = new World();
    const c1 = new CombatSystem();
    w1.reset('raigo');
    w1.phase = 'PLAYING';
    w1.addMutation('rocket_harpoon');
    expect(w1.player.abilities[0].cooldownMax).toBeCloseTo(7, 3);
    const ev1: string[] = [];
    expect(c1.triggerAbility(w1, 0)).toBe(true);
    w1.events.drain((ev) => ev1.push(ev.type));
    expect(w1.player.dashTimer).toBe(0);
    expect(ev1).toContain('rocket_harpoon');
    const m1 = w1.weaponBehavior as import('../../data/weapons/thrusterMaul').ThrusterMaul;
    expect(m1.fields.some((f) => f.kind === 'harpoon' && f.life > 0)).toBe(true);

    // Rocket Harpoon: hammer hits restore 2 shield and add 2 Pressure per rank.
    const foe = spawnEnemy(w1, 60, 0, 5000);
    w1.spatialHash.rebuild(w1.enemies, w1.activeEnemyCount);
    w1.player.shieldHp = 0;
    w1.player.momentum = 0;
    c1.damage.applyDamage(w1, {
      source: 'projectile',
      target: foe,
      baseDamage: 10,
      dirX: 1,
      dirY: 0,
      fromPlayer: true,
      canCrit: false,
      applySourceModifiers: true,
      applyTargetModifiers: true,
      triggerOnHitHooks: true,
      triggerOnKillHooks: false,
      triggerPassiveHit: false,
      showDamageNumber: false,
    });
    expect(w1.player.shieldHp).toBeCloseTo(2, 3);
    expect(w1.player.momentum).toBeCloseTo(0.02, 5);

    const w2 = new World();
    const c2 = new CombatSystem();
    w2.reset('raigo');
    w2.phase = 'PLAYING';
    w2.addMutation('tether_tow');
    w2.player.shieldHp = 0;
    const ev2: string[] = [];
    expect(c2.triggerAbility(w2, 0)).toBe(true);
    w2.events.drain((ev) => ev2.push(ev.type));
    expect(w2.player.dashTimer).toBeGreaterThan(0);
    expect(ev2).toContain('tether_whip');
    const m2 = w2.weaponBehavior as import('../../data/weapons/thrusterMaul').ThrusterMaul;
    expect(m2.getTetherAnchor().active).toBe(true);
    // Tether Tow: using the tow restores 10 shield and adds 10 Pressure.
    expect(w2.player.shieldHp).toBeGreaterThanOrEqual(10);
    expect(w2.player.momentum).toBeGreaterThanOrEqual(0.1);
  });

  it('Furnace Conveyor deploys a directional belt and Smelting Pit enables bumper-wall mode', () => {
    const w1 = new World();
    const c1 = new CombatSystem();
    w1.reset('raigo');
    w1.phase = 'PLAYING';
    w1.addMutation('furnace_conveyor');
    const foe = spawnEnemy(w1, 120, 0, 5000);
    w1.spatialHash.rebuild(w1.enemies, w1.activeEnemyCount);
    const ev1: string[] = [];
    expect(c1.triggerAbility(w1, 1)).toBe(true);
    w1.events.drain((ev) => ev1.push(ev.type));
    expect(ev1).toContain('conveyor_deploy');
    const m1 = w1.weaponBehavior as import('../../data/weapons/thrusterMaul').ThrusterMaul;
    expect(m1.getBastionMode()).toBe('conveyor');
    for (let i = 0; i < 10; i++) c1.updateAutoFire(w1, 1 / 60);
    expect(foe.vx).toBeGreaterThan(0);

    const w2 = new World();
    const c2 = new CombatSystem();
    w2.reset('raigo');
    w2.phase = 'PLAYING';
    w2.addMutation('smelting_pit');
    w2.addMutation('overpressure_gambit');
    const m2 = w2.weaponBehavior as import('../../data/weapons/thrusterMaul').ThrusterMaul;
    m2.addPressure(w2, 100);
    m2.addPressure(w2, 40);
    expect(m2.currentOverpressure).toBeGreaterThan(0);
    w2.player.shieldHp = 0;
    const ev2: string[] = [];
    expect(c2.triggerAbility(w2, 1)).toBe(true);
    w2.events.drain((ev) => ev2.push(ev.type));
    expect(m2.getBastionMode()).toBe('pit');
    expect(ev2).toContain('overpressure_dump');
    expect(w2.player.shieldHp).toBeGreaterThan(0);
  });

  it('Parry Furnace resets cooldown and fires an instant counter-swing on shield absorb', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('raigo');
    world.phase = 'PLAYING';
    world.addMutation('parry_furnace');
    world.player.weaponCooldownTimer = 10;
    const foe = spawnEnemy(world, 65, 0, 5000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    const events: string[] = [];
    combat.hurtPlayer(world, 10, -1, 0);
    combat.updateAutoFire(world, 1 / 60);
    world.events.drain((ev) => events.push(ev.type));
    expect(events).toContain('parry_furnace');
    expect(foe.hp).toBeLessThan(5000);
  });

  it('Vent Jump spends Pressure to leap onto an out-of-reach enemy cluster', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('raigo');
    world.phase = 'PLAYING';
    world.addMutation('vent_jump');
    world.player.momentum = 0.6;
    world.player.weaponCooldownTimer = 0;
    const foe = spawnEnemy(world, 210, 0, 5000);
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
    const events: string[] = [];
    combat.updateAutoFire(world, 1 / 60);
    world.events.drain((ev) => events.push(ev.type));
    expect(events).toContain('vent_jump');
    expect(world.player.x).toBeGreaterThan(100);
    expect(world.player.momentum).toBeLessThan(0.6);
    expect(foe.hp).toBeLessThan(5000);
  });
});
