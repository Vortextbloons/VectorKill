import { describe, expect, it } from 'vitest';
import { DOJO_MAP, getZoneAt } from './maps';
import { CombatSystem } from '../engine/combat/CombatSystem';
import { damageBrazier } from '../engine/PhysicsSystem';
import { World } from '../engine/world/World';

describe('Grand Obsidian Compound map & interactions', () => {
  it('resolves all districts and corner sanctums from world coordinates', () => {
    expect(getZoneAt(DOJO_MAP, 0, 0).id).toBe('courtyard');
    expect(getZoneAt(DOJO_MAP, 0, -2000).id).toBe('crimson_forge');
    expect(getZoneAt(DOJO_MAP, 0, 2000).id).toBe('jade_garden');
    expect(getZoneAt(DOJO_MAP, 2000, 0).id).toBe('storm_bastion');
    expect(getZoneAt(DOJO_MAP, -2000, 0).id).toBe('gilded_ossuary');
    expect(getZoneAt(DOJO_MAP, -2100, -2100).id).toBe('sanctum_nw');
    expect(getZoneAt(DOJO_MAP, 2100, -2100).id).toBe('sanctum_ne');
    expect(getZoneAt(DOJO_MAP, -2100, 2100).id).toBe('sanctum_sw');
    expect(getZoneAt(DOJO_MAP, 2100, 2100).id).toBe('sanctum_se');
  });

  it('keeps all pillars, shrines, windstreams, and braziers inside arena bounds and clear of spawn', () => {
    const hw = DOJO_MAP.halfWidth;
    const hh = DOJO_MAP.halfHeight;

    for (const p of DOJO_MAP.pillars) {
      expect(Math.abs(p.x) + p.radius).toBeLessThan(hw);
      expect(Math.abs(p.y) + p.radius).toBeLessThan(hh);
      expect(Math.hypot(p.x, p.y)).toBeGreaterThan(250);
    }
    for (const s of DOJO_MAP.shrines) {
      expect(Math.abs(s.x) + s.radius).toBeLessThan(hw);
      expect(Math.abs(s.y) + s.radius).toBeLessThan(hh);
      expect(Math.hypot(s.x, s.y)).toBeGreaterThan(500);
    }
    for (const b of DOJO_MAP.braziers) {
      expect(Math.abs(b.x) + b.radius).toBeLessThan(hw);
      expect(Math.abs(b.y) + b.radius).toBeLessThan(hh);
      expect(Math.hypot(b.x, b.y)).toBeGreaterThan(400);
    }
    for (const ws of DOJO_MAP.windstreams) {
      expect(Math.abs(ws.x) + ws.radius).toBeLessThan(hw);
      expect(Math.abs(ws.y) + ws.radius).toBeLessThan(hh);
    }
  });

  it('charges and activates the Wrath Shrine to grant the +40% damage buff', () => {
    const world = new World();
    const combat = new CombatSystem();
    const wrath = world.shrines.find((s) => s.kind === 'wrath')!;
    const baseDmg = world.computedWeaponStats.damage;

    world.player.x = wrath.x;
    world.player.y = wrath.y;

    combat.updateMapInteractions(world, wrath.chargeTime + 0.05, () => {});

    expect(world.shrinesActivated).toBe(1);
    expect(wrath.cooldownLeft).toBeGreaterThan(0);
    expect(world.player.wrathBuffTimer).toBeGreaterThan(9);
    expect(world.computedWeaponStats.damage).toBeCloseTo(baseDmg * 1.4, 4);
  });

  it('ignites, detonates, and damages nearby enemies when a brazier breaks', () => {
    const world = new World();
    const combat = new CombatSystem();
    const brazier = world.braziers[0]!;
    const enemy = world.acquireEnemy()!;
    enemy.x = brazier.x + 60;
    enemy.y = brazier.y;
    enemy.hp = 500;
    enemy.maxHp = 500;
    enemy.state = 'alive';
    enemy.spawnDelay = 0;
    enemy.eliteModifier = 'none';
    enemy.displacementResist = 0;
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    damageBrazier(world, brazier, brazier.maxHp + 10, 1, 0);
    expect(brazier.ignited).toBe(true);

    combat.updateMapInteractions(world, brazier.igniteTimer + 0.05, () => {});
    expect(brazier.destroyed).toBe(true);
    expect(brazier.respawnLeft).toBeGreaterThan(0);
    expect(enemy.hp).toBeLessThan(500);
    expect(enemy.vz).toBeGreaterThan(0);
  });
});
