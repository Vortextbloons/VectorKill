import { describe, expect, it } from 'vitest';
import { isForgeWeapon } from '../../data/weaponBehavior';
import { ThrusterMaul } from '../../data/weapons/thrusterMaul';
import { applyBurnStack } from './StatusEffectSystem';
import { CombatSystem } from './CombatSystem';
import { PhysicsSystem } from '../PhysicsSystem';
import { World } from '../world/World';

function setup() {
  const w = new World();
  const combat = new CombatSystem();
  const physics = new PhysicsSystem();
  w.reset('raigo');
  w.phase = 'PLAYING';
  w.player.x = 0;
  w.player.y = 0;
  w.player.facingAngle = 0;
  w.player.facingX = 1;
  w.player.facingY = 0;
  w.player.weaponCooldownTimer = 0;
  w.computedWeaponStats.critChance = 0;
  for (const pil of w.pillars) pil.destroyed = true;

  const callbacks = {
    onDashStep: (x: number, y: number, dx: number, dy: number, end: boolean) =>
      combat.handleDashHit(w, x, y, dx, dy, end),
  };

  function enemy(x: number, y = 0, hp = 1000) {
    const e = w.acquireEnemy()!;
    Object.assign(e, {
      archetypeId: 'swarmer',
      x,
      y,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      hp,
      maxHp: hp,
      radius: 15,
      speed: 0,
      displacementResist: 0,
      spawnDelay: 0,
      state: 'alive',
    });
    w.spatialHash.rebuild(w.enemies, w.activeEnemyCount);
    return e;
  }

  function shot(x: number, y: number, vx = -200, vy = 0, dmg = 10) {
    const ep = w.acquireEnemyProjectile()!;
    Object.assign(ep, { x, y, z: 22, vx, vy, radius: 9, damage: dmg, life: 3, maxLife: 3 });
    return ep;
  }

  function step(frames: number, move = { x: 0, y: 0, magnitude: 0 }) {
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

  const maul = w.weaponBehavior as ThrusterMaul;
  return { w, p: w.player, maul, combat, physics, enemy, shot, step };
}

describe('Raigo Skill Tree Reworks', () => {
  // ---- Branch 1: Thruster Maul ----
  it('Backblast Nozzle (r_wpn_1) adds 15% damage per rank and shoves/scorches enemies behind you', () => {
    const { w, p, enemy, step } = setup();
    const baseDmg = w.computedWeaponStats.damage;
    p.skillRanks.r_wpn_1 = 2;
    w.recomputeStats(true);
    expect(w.computedWeaponStats.damage).toBeCloseTo(baseDmg * 1.3, 4);

    const front = enemy(45, 0);
    const back = enemy(-55, 0);
    step(12);

    expect(front.hp).toBeLessThan(1000);
    expect(back.hp).toBeLessThan(1000);
    expect(back.burnTimer).toBeGreaterThan(0);
    expect(back.vx).toBeLessThan(0);
  });

  it('Home Run (r_wpn_2a) bats Perfect Impacts flat at high speed, bowls through foes, and shatters pillars', () => {
    const { w, p, enemy, step } = setup();
    p.skillRanks.r_wpn_2a = 2;
    w.recomputeStats(true);

    const tip = enemy(72, 0);
    const bowling = enemy(135, 0);
    const pillar = w.pillars[0]!;
    pillar.destroyed = false;
    pillar.hp = 500;
    pillar.maxHp = 500;
    pillar.x = 185;
    pillar.y = 0;

    step(16);

    expect(tip.maulHomeRun).toBe(true);
    expect(tip.vx).toBeGreaterThan(250);
    expect(bowling.hp).toBeLessThan(1000);
    // Continue flight into the pillar.
    step(20);
    expect(pillar.destroyed).toBe(true);
  });

  it('Molten Wake (r_wpn_2b) leaves slowing burning slag and detonates burning foes on rocket blasts', () => {
    const { w, p, maul, enemy, step } = setup();
    p.skillRanks.r_wpn_1 = 1; // Backblast counts as rocket blast
    p.skillRanks.r_wpn_2b = 2;
    w.recomputeStats(true);

    const front = enemy(42, 0);
    const back = enemy(-50, 0);
    applyBurnStack(back, 5, 3);
    const bystander = enemy(-85, 0);

    step(12);

    const hasSlag = maul.fields.some((f) => f.kind === 'slag' && f.life > 0);
    expect(hasSlag).toBe(true);
    expect(front.slowTimer).toBeGreaterThan(0);
    expect(bystander.hp).toBeLessThan(1000); // Detonated slag blast reached bystander behind burning foe
  });

  it('Meteor Spike (r_wpn_3) spikes airborne enemies down into a bouncing crater shockwave', () => {
    const { w, p, enemy, step } = setup();
    p.skillRanks.r_wpn_3 = 2;
    w.recomputeStats(true);

    const airborne = enemy(60, 0);
    airborne.z = 50;
    airborne.vz = 10;
    const neighbor = enemy(95, 20);

    step(30);

    expect(airborne.z).toBe(0);
    expect(neighbor.hp).toBeLessThan(1000);
    expect(neighbor.z).toBeGreaterThan(0);
  });

  it('World Breaker (r_wpn_key) triggers on 4th swing and first swing after Jet Ram, leaping & shattering pillars', () => {
    const { w, p, enemy, step } = setup();
    p.skillRanks.r_wpn_key = 1;
    w.recomputeStats(true);

    const trigger = enemy(60, 0);
    const c1 = enemy(150, 0);
    enemy(165, 18);
    enemy(165, -18);
    const pil = w.pillars[0]!;
    pil.destroyed = false;
    pil.hp = 800;
    pil.x = 160;
    pil.y = 0;

    p.attackCounter = 3; // Next swing is #4
    step(14);
    expect(trigger.hp).toBeLessThan(1000);
    expect(p.x).toBeGreaterThan(40);
    expect(pil.destroyed).toBe(true);
    expect(c1.hp).toBeLessThan(900);
    expect(p.attackCounter).toBe(4);

    // Trigger Jet Ram and confirm the very next swing is empowered as World Breaker again.
    for (let i = w.activeEnemyCount - 1; i >= 0; i--) w.releaseEnemy(i);
    if (isForgeWeapon(w.weaponBehavior)) {
      w.weaponBehavior.armRamEmpoweredSwing();
    }
    p.weaponCooldownTimer = 0;
    const afterTarget = enemy(p.x + 60, p.y);
    step(12);
    expect(afterTarget.hp).toBeLessThan(900);
  });

  // ---- Branch 2: Furnace Pressure ----
  it('Pressurized Hull (r_pas_1) adds 15 shield/rank, 10% faster Pressure, and steam-bursts attackers on shield hit', () => {
    const { w, p, combat, enemy } = setup();
    p.skillRanks.r_pas_1 = 2;
    w.recomputeStats(true);
    expect(p.shieldMax).toBe(70);

    const attacker = enemy(40, 0);
    combat.hurtPlayer(w, 10, 1, 0);
    expect(p.momentum).toBeCloseTo((10 * (1 + 2 * 0.1)) / 100, 5);
    expect(attacker.vx).toBeGreaterThan(0);
    expect(attacker.hp).toBeLessThan(1000);
  });

  it('Slag Siphon (r_pas_2a) vents a homing molten spark on collision that restores shield and Pressure', () => {
    const { w, p, maul, enemy, step } = setup();
    p.skillRanks.r_pas_2a = 2;
    w.recomputeStats(true);
    p.shieldHp = 10;

    const e1 = enemy(55, 0);
    const e2 = enemy(80, 0);
    step(1); // initialize combat port on maul
    e1.maulFlight = 1.5;
    maul.onCollision({ world: w, enemy: e1, other: e2, dx: 1, dy: 0 });
    expect(maul.fields.some((f) => f.kind === 'siphon' && f.life > 0)).toBe(true);

    step(20);
    expect(p.shieldHp).toBeGreaterThan(10);
    expect(p.momentum).toBeGreaterThan(0.05);
  });

  it('Redline Valve (r_pas_2b) dumps up to 40 Pressure on shield break to forge emergency shield and delete shots', () => {
    const { w, p, combat, shot } = setup();
    p.skillRanks.r_pas_2b = 2;
    w.recomputeStats(true);
    p.shieldHp = 10;
    p.momentum = 0.6;
    shot(120, 0);
    expect(w.activeEnemyProjectileCount).toBe(1);

    combat.hurtPlayer(w, 10, 1, 0);
    expect(p.shieldHp).toBeGreaterThan(0);
    expect(p.momentum).toBeLessThan(0.6);
    expect(w.activeEnemyProjectileCount).toBe(0);
  });

  it('Boiling Point (r_pas_3) extends Overdrive and bats enemy shots back as explosive embers', () => {
    const { w, p, maul, enemy, shot, step } = setup();
    p.skillRanks.r_pas_3 = 2;
    w.recomputeStats(true);
    expect(w.passiveParams.decayTime).toBeCloseTo(8, 4);

    maul.addPressure(w, 100);
    enemy(70, 0);
    shot(60, 0, 0, 0);
    step(10);

    expect(w.activeEnemyProjectileCount).toBe(0);
    expect(maul.fields.some((f) => f.kind === 'ember')).toBe(true);
  });

  it('Meltdown (r_pas_key) keeps Overdrive alive in combat, ramps Redline speed/size, and vents nova on disengage', () => {
    const { w, p, maul, enemy, step } = setup();
    p.skillRanks.r_pas_key = 1;
    w.recomputeStats(true);
    const baseCd = w.computedWeaponStats.cooldown;

    maul.addPressure(w, 100);
    const e = enemy(60, 0, 5000);
    step(60);

    expect(p.passiveOverdriveTimer).toBeGreaterThan(0);
    expect(p.redlineHeat).toBeGreaterThan(0);
    expect(w.computedWeaponStats.cooldown).toBeLessThan(baseCd);

    // Move enemy out of range and disengage past the timeout.
    e.x = 600;
    p.shieldHp = 10;
    const closeFoe = enemy(180, 0, 1);
    step(180);
    expect(p.passiveOverdriveTimer).toBe(0);
    expect(p.redlineHeat).toBe(0);
    expect(closeFoe.state).toBe('dying');
    expect(p.shieldHp).toBeGreaterThanOrEqual(14);
  });

  // ---- Branch 3: Jet Ram ----
  it('Afterburner Trail (r_ab1_1) cuts cooldown 10%/rank and leaves a slipstream slowing foes', () => {
    const { w, p, combat, maul, enemy, step } = setup();
    p.skillRanks.r_ab1_1 = 2;
    w.recomputeStats(true);
    expect(p.abilities[0].cooldownMax).toBeCloseTo(9 * 0.8, 3);

    combat.triggerAbility(w, 0);
    step(30);
    expect(maul.fields.some((f) => f.kind === 'slipstream' && f.life > 0)).toBe(true);

    const slip = maul.fields.find((f) => f.kind === 'slipstream' && f.life > 0)!;
    const chaser = enemy(slip.x, slip.y);
    step(15);
    expect(chaser.slowTimer).toBeGreaterThan(0);
  });

  it('Cowcatcher (r_ab1_2a) pins up to 2 foes per rank and crashes into a Brute for heavy slam', () => {
    const { w, p, combat, enemy, step } = setup();
    p.skillRanks.r_ab1_2a = 1; // up to 2 pins
    w.recomputeStats(true);

    const f1 = enemy(80, 0);
    const f2 = enemy(110, 10);
    const brute = enemy(190, 0, 1200);
    brute.archetypeId = 'brute';

    combat.triggerAbility(w, 0);
    step(45);
    expect(p.dashTimer).toBe(0); // Crashed into brute while carrying pinned foes
    expect(f1.hp).toBeLessThan(900);
    expect(f2.hp).toBeLessThan(900);
    expect(brute.hp).toBeLessThan(1200);
    expect(f1.stunTimer).toBeGreaterThan(0);
  });

  it('Thruster Drift (r_ab1_2b) vacuums grazed enemy shots to extend charge and boost crash blast', () => {
    const { w, p, combat, maul, shot, step } = setup();
    p.skillRanks.r_ab1_2b = 2;
    w.recomputeStats(true);

    combat.triggerAbility(w, 0);
    step(20);
    const beforeTimer = p.dashTimer;
    shot(p.x + 28, p.y + 18, 0, 0);
    step(5);

    expect(w.activeEnemyProjectileCount).toBe(0);
    expect(maul.getRamDriftStacks()).toBeGreaterThanOrEqual(1);
    expect(p.dashTimer).toBeGreaterThan(beforeTimer - 0.08);
  });

  it('Piledriver Bounce (r_ab1_3) launches off a pillar crash and slams down a second time for shield gain', () => {
    const { w, p, combat, enemy, step } = setup();
    p.skillRanks.r_ab1_3 = 2;
    w.recomputeStats(true);

    const pil = w.pillars[0]!;
    pil.destroyed = false;
    pil.hp = 800;
    pil.x = 160;
    pil.y = 0;
    const foe = enemy(140, 45);
    p.shieldHp = 5;

    combat.triggerAbility(w, 0);
    step(40);
    expect(p.z).toBeGreaterThan(0); // Launched upward after pillar crash

    step(100);
    expect(p.z).toBe(0);
    expect(p.shieldHp).toBeGreaterThan(5);
    expect(foe.hp).toBeLessThan(1000);
  });

  it('Freight Train (r_ab1_key) grants 2 charges, chains rams with carried pins, and resets swing cooldown', () => {
    const { w, p, combat, enemy, step } = setup();
    p.skillRanks.r_ab1_key = 1;
    w.recomputeStats(true);
    expect(p.abilities[0].maxCharges).toBe(2);

    const pil = w.pillars[0]!;
    pil.destroyed = false;
    pil.hp = 800;
    pil.x = 200;
    pil.y = 0;
    const pinned = enemy(100, 0);
    p.weaponCooldownTimer = 2;

    const beforeAttacks = p.attackCounter;
    combat.triggerAbility(w, 0);
    step(45);
    expect(p.dashTimer).toBe(0);
    // Cooldown was reset on crash, enabling an immediate swing even though weaponCooldownTimer started at 2.
    expect(p.attackCounter > beforeAttacks || p.weaponCooldownTimer === 0).toBe(true);
    expect(pinned.ramSlot).toBeGreaterThanOrEqual(0); // Held for chained ram!

    // Chain second ram in a new direction immediately.
    expect(combat.triggerAbility(w, 0)).toBe(true);
    step(5);
    expect(pinned.ramSlot).toBeGreaterThanOrEqual(0);
  });

  // ---- Branch 4: Forge Bastion ----
  it('Anvil Foundation (r_ab2_1) widens ring 15%/rank, restores +5 shield/s, and cracks pillars on drop', () => {
    const { w, p, combat, enemy, step } = setup();
    p.skillRanks.r_ab2_1 = 2;
    w.recomputeStats(true);
    expect(p.abilities[1].params.radius * p.abilities[1].params.radiusMult).toBeCloseTo(195 * 1.3, 1);

    const pil = w.pillars[0]!;
    pil.destroyed = false;
    pil.hp = 500;
    pil.x = 120;
    pil.y = 0;
    const foe = enemy(80, 0);
    p.shieldHp = 0;
    p.shieldDelayTimer = 10;

    combat.triggerAbility(w, 1);
    expect(pil.hp).toBeLessThan(500);
    expect(foe.vz).toBeGreaterThan(150);

    step(60);
    expect(p.shieldHp).toBeCloseTo(20, 0); // 10 + 5*2 = 20 shield/s
  });

  it('Thunderdome (r_ab2_2a) traps enemies inside and bounces knocked enemies off the rim as a wall-slam', () => {
    const { w, p, combat, enemy, step } = setup();
    p.skillRanks.r_ab2_2a = 2;
    w.recomputeStats(true);

    combat.triggerAbility(w, 1);
    const foe = enemy(185, 0);
    foe.vx = 400; // Knocked outward into the rim
    step(15);

    expect(foe.x).toBeLessThan(195);
    expect(foe.vx).toBeLessThan(0);
    expect(foe.hp).toBeLessThan(1000);
  });

  it('Smelter Dome (r_ab2_2b) melts incoming shots into slag orbs that swings bat into piercing shrapnel', () => {
    const { w, p, combat, maul, enemy, shot, step } = setup();
    p.skillRanks.r_ab2_2b = 2;
    w.recomputeStats(true);
    p.shieldHp = 10;

    combat.triggerAbility(w, 1);
    shot(65, 0, -100, 0);
    step(2);
    expect(w.activeEnemyProjectileCount).toBe(0);
    expect(maul.fields.some((f) => f.kind === 'slag_orb' && f.life > 0)).toBe(true);
    expect(p.shieldHp).toBeGreaterThan(10);

    enemy(60, 0);
    step(14);
    expect(maul.fields.some((f) => f.kind === 'shrapnel' && f.life > 0)).toBe(true);
  });

  it('Anvil Resonance (r_ab2_3) fires a delayed lifting shockwave from Bastion center on swings inside the ring', () => {
    const { w, p, combat, maul, enemy, step } = setup();
    p.skillRanks.r_ab2_3 = 2;
    w.recomputeStats(true);

    combat.triggerAbility(w, 1);
    const target = enemy(45, 0);
    const bystander = enemy(110, 80);
    step(12);
    expect(maul.fields.some((f) => f.kind === 'anvil_wave' && f.life > 0)).toBe(true);

    const beforeHp = bystander.hp;
    step(25);
    expect(target.hp).toBeLessThan(1000);
    expect(bystander.hp).toBeLessThan(beforeHp);
    expect(bystander.z).toBeGreaterThan(0);
  });

  it('Walking Fortress (r_ab2_key) moves the ring, deflects shots, and collapses early on recast without spending a charge', () => {
    const { w, p, combat, maul, enemy, shot, step } = setup();
    p.skillRanks.r_ab2_key = 1;
    w.recomputeStats(true);

    combat.triggerAbility(w, 1);
    const chargesAfterCast = p.abilities[1].charges;
    step(20, { x: 1, y: 0, magnitude: 1 });
    expect(maul.bastionX).toBeCloseTo(p.x, 1);

    const ep = shot(p.x + 190, p.y, -200, 0);
    step(2);
    expect(ep.vx).toBeGreaterThan(0); // Deflected outward!

    const farFoe = enemy(p.x + 210, p.y);
    expect(combat.triggerAbility(w, 1)).toBe(true); // Early recast collapse
    expect(p.abilities[1].charges).toBe(chargesAfterCast); // Did NOT spend another charge
    expect(maul.bastionTime).toBe(0);
    expect(Math.hypot(farFoe.x - p.x, farFoe.y - p.y)).toBeLessThan(130);
    expect(p.weaponCooldownTimer).toBe(0);
  });
});
