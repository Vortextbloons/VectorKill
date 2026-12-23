import { describe, expect, it, vi } from 'vitest';
import {
  BANNER_BASE_KILLS,
  BANNER_DURATION,
  BANNER_MIN_KILLS,
  BANNER_RADIUS,
  MORTAR_DELAY,
  POWDER_FUSE_DELAY,
  SAWBLADE_BASE_INTERVAL,
  SAWBLADE_HOVER_TIME,
  SAWBLADE_MIN_INTERVAL,
  TURRET_BASE_INTERVAL,
  TURRET_DURATION,
  TURRET_MAX_ACTIVE,
  TURRET_MIN_INTERVAL,
  WAX_BOMB_FUSE,
} from '../../data/ordnanceItems';
import { World } from '../world/World';
import { CombatSystem } from './CombatSystem';
import { createDamageRequest } from './DamagePolicies';

function setup(...items: string[]) {
  const w = new World();
  w.reset('kensei');
  w.phase = 'PLAYING';
  for (const id of items) w.addItem(id);
  return { w, c: new CombatSystem() };
}

function addEnemy(w: World, x = 80, y = 0, hp = 1000) {
  const e = w.acquireEnemy()!;
  Object.assign(e, {
    x,
    y,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    hp,
    maxHp: hp,
    radius: 16,
    displacementResist: 0,
    spawnDelay: 0,
    state: 'alive',
    xpValue: 5,
    archetypeId: 'swarmer',
  });
  w.spatialHash.rebuild(w.enemies, w.activeEnemyCount);
  return e;
}

describe('Ordnance item suite', () => {
  it('Wax-Seal Bomb sticks on hit and pops after 1.5s in a tight AoE with knockback', () => {
    const { w, c } = setup('wax_seal_bomb');
    const target = addEnemy(w, 100, 0, 1000);
    const neighbor = addEnemy(w, 140, 0, 1000);
    const rng = vi.spyOn(w.rng.combat, 'next').mockReturnValue(0);
    try {
      c.damage.applyDamage(
        w,
        createDamageRequest('projectile', {
          source: 'projectile',
          target,
          baseDamage: 10,
          dirX: 1,
          dirY: 0,
        }),
      );
      expect(w.ordnance.bombs.some((b) => b.active)).toBe(true);
      const hpBefore = neighbor.hp;
      c.updateItemEntities(w, WAX_BOMB_FUSE + 0.05);
      expect(w.ordnance.bombs.some((b) => b.active)).toBe(false);
      expect(neighbor.hp).toBeLessThan(hpBefore);
      expect(neighbor.vx).toBeGreaterThan(0);
    } finally {
      rng.mockRestore();
    }
  });

  it('Paper Dart fires a homing dart on hit and scales damage per stack', () => {
    const { w, c } = setup('paper_dart', 'paper_dart');
    const first = addEnemy(w, 90, 0, 1000);
    const second = addEnemy(w, 200, 0, 1000);
    const rng = vi.spyOn(w.rng.combat, 'next').mockReturnValue(0);
    try {
      c.damage.applyDamage(
        w,
        createDamageRequest('projectile', {
          source: 'projectile',
          target: first,
          baseDamage: 10,
          dirX: 1,
          dirY: 0,
        }),
      );
      const dart = w.ordnance.darts.find((d) => d.active)!;
      expect(dart).toBeDefined();
      expect(dart.damage).toBe(Math.round(w.computedWeaponStats.damage * 2.0));
      for (let i = 0; i < 30; i++) c.updateItemEntities(w, 0.03);
      expect(second.hp).toBeLessThan(1000);
    } finally {
      rng.mockRestore();
    }
  });

  it('Tattered Banner plants every 25 kills (-3/stack, min 12) and buffs attack/move/damage inside', () => {
    const { w, c } = setup('tattered_banner');
    const baseCd = w.computedWeaponStats.cooldown;
    const baseSpd = w.player.moveSpeed;
    for (let i = 0; i < BANNER_BASE_KILLS - 1; i++) {
      w.ordnance.onKill(w, 0, 0);
    }
    expect(w.ordnance.banners.some((b) => b.active)).toBe(false);
    w.ordnance.onKill(w, w.player.x, w.player.y);
    expect(w.ordnance.banners.some((b) => b.active)).toBe(true);
    expect(w.ordnance.inBanner).toBe(true);
    expect(w.computedWeaponStats.cooldown).toBeCloseTo(baseCd / 1.2);
    expect(w.player.moveSpeed).toBeCloseTo(baseSpd * 1.2);
    expect(w.ordnance.outgoingMult()).toBeCloseTo(1.2);

    // Move outside ring -> buffs drop cleanly
    w.player.x += BANNER_RADIUS + 40;
    c.updateItemEntities(w, 0.05);
    expect(w.ordnance.inBanner).toBe(false);
    expect(w.computedWeaponStats.cooldown).toBeCloseTo(baseCd);
    expect(w.ordnance.outgoingMult()).toBe(1);

    // Expire banner
    c.updateItemEntities(w, BANNER_DURATION + 0.1);
    expect(w.ordnance.banners.some((b) => b.active)).toBe(false);

    // Min threshold clamp at 12 kills with high stacks
    for (let i = 0; i < 10; i++) w.addItem('tattered_banner');
    w.ordnance.bannerKills = 0;
    for (let i = 0; i < BANNER_MIN_KILLS; i++) w.ordnance.onKill(w, 0, 0);
    expect(w.ordnance.banners.some((b) => b.active)).toBe(true);
  });

  it('Iron Sawblade launches every 8th attack (min 4), hovers to grind, triggers on-hit bleeds, and returns', () => {
    const { w, c } = setup('iron_sawblade', 'crimson_needle');
    for (let i = 0; i < SAWBLADE_BASE_INTERVAL; i++) {
      w.ordnance.onAttack(w, 0);
    }
    const saw = w.ordnance.sawblades.find((s) => s.active)!;
    expect(saw).toBeDefined();
    expect(saw.phase).toBe(0);

    // Fly out to max range -> hover/grind
    for (let i = 0; i < 25; i++) c.updateItemEntities(w, 0.04);
    expect(saw.phase).toBe(1);

    const e = addEnemy(w, saw.x, saw.y, 2000);
    // Grind multiple ticks -> stacks Crimson Needle bleeds!
    for (let i = 0; i < 10; i++) c.updateItemEntities(w, 0.08);
    expect(e.bleedStacks).toBeGreaterThanOrEqual(2);
    expect(e.hp).toBeLessThan(2000);

    // Finish hover -> return phase -> catch by player
    c.updateItemEntities(w, SAWBLADE_HOVER_TIME);
    expect(saw.phase).toBe(2);
    for (let i = 0; i < 40; i++) c.updateItemEntities(w, 0.04);
    expect(saw.active).toBe(false);

    // Stack interval clamps at min 4
    for (let i = 0; i < 10; i++) w.addItem('iron_sawblade');
    w.ordnance.sawAttackCount = 0;
    for (let i = 0; i < SAWBLADE_MIN_INTERVAL; i++) w.ordnance.onAttack(w, 0);
    expect(w.ordnance.sawblades.some((s) => s.active)).toBe(true);
  });

  it('Brass Chime-Turret spawns max 2 active, fires high-knockback chimes, and scales interval down to 10s', () => {
    const { w, c } = setup('brass_chime_turret');
    c.updateItemEntities(w, TURRET_BASE_INTERVAL + 0.1);
    expect(w.ordnance.turrets.filter((t) => t.active).length).toBe(1);

    // Spawn 2 more via direct drop -> capped at 2 active
    w.ordnance.dropTurret(w);
    w.ordnance.dropTurret(w);
    expect(w.ordnance.turrets.filter((t) => t.active).length).toBe(TURRET_MAX_ACTIVE);

    // Land turrets and fire high-knockback chimes at nearby enemy
    const e = addEnemy(w, w.ordnance.turrets[0]!.x + 90, w.ordnance.turrets[0]!.y, 1000);
    for (let i = 0; i < 20; i++) c.updateItemEntities(w, 0.05);
    expect(e.hp).toBeLessThan(1000);
    expect(e.vx).toBeGreaterThan(200);

    // Expire turrets
    c.updateItemEntities(w, TURRET_DURATION + 0.5);
    expect(w.ordnance.turrets.filter((t) => t.active).length).toBe(0);

    // Stack interval clamps at 10s
    for (let i = 0; i < 10; i++) w.addItem('brass_chime_turret');
    w.ordnance.turretTimer = 0;
    c.updateItemEntities(w, TURRET_MIN_INTERVAL + 0.05);
    expect(w.ordnance.turrets.filter((t) => t.active).length).toBe(1);
  });

  it('Spring-Trap Nail launches hit enemy upward and backward away from player', () => {
    const { w, c } = setup('spring_trap_nail');
    const e = addEnemy(w, w.player.x + 80, w.player.y, 1000);
    const rng = vi.spyOn(w.rng.combat, 'next').mockReturnValue(0);
    try {
      c.damage.applyDamage(
        w,
        createDamageRequest('projectile', {
          source: 'projectile',
          target: e,
          baseDamage: 10,
          dirX: 1,
          dirY: 0,
        }),
      );
      expect(e.vz).toBeGreaterThan(200);
      expect(e.vx).toBeGreaterThan(300);
      expect(w.ordnance.springs.some((s) => s.active)).toBe(true);
    } finally {
      rng.mockRestore();
    }
  });

  it('Sky-Mortar Seal calls down a delayed crater shell dealing heavy scaled damage and launching', () => {
    const { w, c } = setup('sky_mortar_seal', 'sky_mortar_seal');
    const e = addEnemy(w, 120, 0, 2000);
    const rng = vi.spyOn(w.rng.combat, 'next').mockReturnValue(0);
    try {
      c.damage.applyDamage(
        w,
        createDamageRequest('projectile', {
          source: 'projectile',
          target: e,
          baseDamage: 10,
          dirX: 1,
          dirY: 0,
        }),
      );
      expect(w.ordnance.mortars.some((m) => m.active)).toBe(true);
      const hpBefore = e.hp;
      c.updateItemEntities(w, MORTAR_DELAY + 0.05);
      expect(hpBefore - e.hp).toBeGreaterThanOrEqual(Math.round(w.computedWeaponStats.damage * 5.0));
      expect(e.vz).toBeGreaterThan(200);
    } finally {
      rng.mockRestore();
    }
  });

  it('Powder-Keg Core splashes all attacks and triggers a single 1.5s second fuse on explosions', () => {
    const { w, c } = setup('powder_keg_core', 'wax_seal_bomb');
    const target = addEnemy(w, 100, 0, 5000);
    const neighbor = addEnemy(w, 145, 0, 5000);
    const rng = vi.spyOn(w.rng.combat, 'next').mockReturnValue(0);
    try {
      // Splash on attack hit
      c.damage.applyDamage(
        w,
        createDamageRequest('projectile', {
          source: 'projectile',
          target,
          baseDamage: 100,
          dirX: 1,
          dirY: 0,
        }),
      );
      expect(neighbor.hp).toBeLessThan(5000);

      // Wax-Seal Bomb pops -> queues a Powder-Keg second fuse
      c.updateItemEntities(w, WAX_BOMB_FUSE + 0.05);
      expect(w.ordnance.fuses.filter((f) => f.active).length).toBeGreaterThanOrEqual(1);

      const hpBeforeSecond = neighbor.hp;
      // Second fuse blows up -> does NOT queue a third fuse (no infinite recursion!)
      c.updateItemEntities(w, POWDER_FUSE_DELAY + 0.05);
      expect(neighbor.hp).toBeLessThan(hpBeforeSecond);
      expect(w.ordnance.fuses.filter((f) => f.active).length).toBe(0);
    } finally {
      rng.mockRestore();
    }
  });
});
