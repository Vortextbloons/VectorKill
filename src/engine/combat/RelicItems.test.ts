import { describe, expect, it, vi } from 'vitest';
import { World } from '../world/World';
import { LootSystem, mergeExcessGems, spawnXpGem } from '../LootSystem';
import { getSkillTreeForCharacter } from '../../data/skillTrees';
import { CombatSystem } from './CombatSystem';
import { createDamageRequest } from './DamagePolicies';

function run(...items: string[]) {
  const w = new World();
  w.reset('kensei');
  w.phase = 'PLAYING';
  for (const id of items) w.addItem(id);
  return w;
}

function enemy(w: World, x = 50, hp = 1000) {
  const e = w.acquireEnemy()!;
  Object.assign(e, { x, y: 0, hp, maxHp: hp, spawnDelay: 0, state: 'alive', xpValue: 5, archetypeId: 'swarmer' });
  w.spatialHash.rebuild(w.enemies, w.activeEnemyCount);
  return e;
}

describe('Relic item interactions', () => {
  it('refreshes capped silk threads and removes both bonuses together', () => {
    const w = run('silk_bobbin', 'silk_bobbin');
    const { cooldown, knockbackXY } = w.computedWeaponStats;
    for (let i = 0; i < 16; i++) spawnXpGem(w, 0, 0, 1);
    new LootSystem().update(w, 0.01);
    expect(w.computedWeaponStats.cooldown).toBeCloseTo(cooldown / 1.6);
    expect(w.computedWeaponStats.knockbackXY).toBeCloseTo(knockbackXY * 1.6);
    w.relics.update(w, 2);
    w.relics.collect(w, 1, false);
    w.relics.update(w, 2);
    expect(w.relics.threads).toBe(15);
    w.relics.update(w, 0.51);
    expect(w.computedWeaponStats.cooldown).toBeCloseTo(cooldown);
    expect(w.computedWeaponStats.knockbackXY).toBeCloseTo(knockbackXY);
  });

  it('brews every 25 kills (no shrine brew) and heals 15 HP on E cast', () => {
    const w = run('alchemists_flask', 'alchemists_flask');
    const c = new CombatSystem();
    const p = w.player;
    for (let i = 0; i < 24; i++) w.relics.brew(w);
    const shrine = w.shrines[0]!;
    shrine.x = p.x;
    shrine.y = p.y;
    shrine.chargeProgress = 0.999;
    c.updateMapInteractions(w, 0.1, () => {});
    expect(w.shrinesActivated).toBe(1);
    expect(w.relics.flasks).toBe(0);
    c.killEnemy(w, enemy(w), 1, 0, true);
    expect(w.relics.flasks).toBe(1);
    p.hp = 50;
    expect(c.triggerAbility(w, 1)).toBe(true);
    expect(w.relics.flasks).toBe(0);
    expect(p.hp).toBeCloseTo(65);
    const e = enemy(w);
    expect(w.relics.incoming(w, e, true)).toBeCloseTo(1.3);
    e.x = w.relics.pools[0]!.x + 160;
    expect(w.relics.incoming(w, e, true)).toBe(1);
    w.relics.update(w, 4.1);
    e.x = 0;
    expect(w.relics.incoming(w, e, true)).toBe(1);
  });

  it('does not brew flasks on shrine completions', () => {
    const w = run('alchemists_flask');
    const c = new CombatSystem();
    for (const shrine of w.shrines) {
      w.player.x = shrine.x;
      w.player.y = shrine.y;
      shrine.chargeProgress = 0.999;
      c.updateMapInteractions(w, 0.1, () => {});
    }
    expect(w.relics.flasks).toBe(0);
  });

  it('converts nearby ailments and temporary speed into live damage and size', () => {
    const w = run('mercury_compass', 'ailment_ledger');
    const { damage, area, cooldown } = w.computedWeaponStats;
    const e = enemy(w);
    e.bleedTimer = 1;
    e.bleedStacks = 2;
    e.burnTimer = 1;
    e.burnStacks = 3;
    e.slowTimer = 1;
    e.z = 45;
    w.relics.update(w, 0.01);
    expect(w.computedWeaponStats.damage).toBeCloseTo(damage * (1 + ((7 * 0.02) / 3) * 0.5));
    expect(w.computedWeaponStats.cooldown).toBeCloseTo(cooldown / 1.07);
    e.x = 451;
    w.travel.chime = 1;
    w.relics.update(w, 0.01);
    expect(w.computedWeaponStats.area).toBeCloseTo(area * 1.1);
    w.travel.chime = 0;
    w.recomputeStats();
    expect(w.computedWeaponStats.damage).toBeCloseTo(damage);
  });

  it('Ailment Ledger counts Fracture Marks and Refracted as ailments', () => {
    const w = run('mercury_compass', 'ailment_ledger');
    const { damage, cooldown } = w.computedWeaponStats;
    const e = enemy(w);
    e.fractureMarks = 4;
    e.refractTimer = 2;
    w.relics.update(w, 0.01);
    // 2 ailments (fracture presence + refract presence): +1% cooldown rate and +0.67% move speed each.
    expect(w.computedWeaponStats.damage).toBeCloseTo(damage * (1 + ((2 * 0.02) / 3) * 0.5));
    expect(w.computedWeaponStats.cooldown).toBeCloseTo(cooldown / 1.02);
  });

  it('uses combined shield and health, distinct types and all damage including ticks', () => {
    const w = run('jade_ward');
    const base = w.computedWeaponStats.damage;
    w.addItem('ironclad_abacus');
    expect(w.computedWeaponStats.damage).toBeCloseTo(
      base * (1 + Math.floor((w.player.maxHp + w.player.shieldMax) / 10) * 0.01),
    );
    const cd = w.player.abilities[1].cooldownMax;
    w.addItem('collectors_rack');
    w.addItem('collectors_rack');
    // Collector's Rack grants +3% all damage per stack per distinct item and no ability haste.
    expect(w.player.abilities[1].cooldownMax).toBeCloseTo(cd);
    const e = enemy(w);
    const req = createDamageRequest('statusTick', { source: 'dot', target: e, baseDamage: 100, dirX: 1, dirY: 0 });
    expect(new CombatSystem().damage.applyDamage(w, req).finalDamage).toBe(118);
  });

  it('arcs on gem four, drops a mini-gem per kill and feeds a free targeted echo', () => {
    const w = run('static_loom', 'resonance_chime', 'resonance_chime', 'resonance_chime', 'resonance_chime');
    const c = new CombatSystem();
    enemy(w, 60, 1);
    enemy(w, 110, 1);
    for (let i = 0; i < 4; i++) spawnXpGem(w, 0, 0, 1);
    new LootSystem().update(w, 0.01);
    w.relics.discharge(w, c.damage);
    expect(w.kills).toBe(2);
    // Setup gems were collected by the pickup pulse; only the 2 kill gems remain.
    expect(w.activeGemCount).toBe(2);
    expect(w.relics.echoCount).toBe(1);
    w.player.weaponCooldownTimer = 1;
    w.player.facingAngle = Math.PI;
    c.updateAutoFire(w, 0.01);
    expect(w.player.attackCounter).toBe(0);
    expect(w.projectiles[0]!.damage).toBeCloseTo(w.computedWeaponStats.damage * 0.65);
    expect(w.projectiles[0]!.angle).toBeCloseTo(0);
  });

  it('plays a real maul echo without spending a normal swing or overcharge', () => {
    const w = run();
    w.reset('raigo');
    w.addItem('resonance_chime');
    const c = new CombatSystem();
    const e = enemy(w);
    const req = createDamageRequest('statusTick', { source: 'dot', target: e, baseDamage: 1, dirX: 1, dirY: 0 });
    for (let i = 0; i < 5; i++) c.damage.applyDamage(w, req);
    w.player.weaponCooldownTimer = 1;
    w.player.bloodOverchargeStacks = 2;
    const hp = e.hp;
    c.updateAutoFire(w, 0.01);
    expect(e.hp).toBeLessThan(hp);
    expect(w.player.attackCounter).toBe(0);
    expect(w.player.bloodOverchargeStacks).toBe(2);
  });

  it('holds a first-item Crucible copy until another item can be copied', () => {
    const w = run('alchemists_crucible', 'mercury_compass');
    expect(w.getItemStacks('mercury_compass')).toBe(2);
    expect(w.getItemStacks('alchemists_crucible')).toBe(1);
  });

  it.each([1, 3, 5, 6])('uses the minimum roll at rank %i on attack eight', (n) => {
    const w = run();
    for (let i = 0; i < n; i++) w.addItem('gamblers_dice');
    const c = new CombatSystem();
    const e = enemy(w);
    const random = vi.spyOn(w.rng.combat, 'next').mockReturnValue(0);
    try {
      for (let i = 0; i < 8; i++) {
        w.player.weaponCooldownTimer = 0;
        c.updateAutoFire(w, 0.01);
      }
      const first = w.projectiles[0]!;
      const last = w.projectiles[7]!;
      if (n === 1) expect(last.knockbackXY).toBeCloseTo(first.knockbackXY * 3);
      if (n === 3) expect(last.critChance).toBeGreaterThanOrEqual(1);
      if (n === 5) {
        expect(last.radius).toBeCloseTo(first.radius * 2);
        expect(last.pierceLeft).toBe(first.pierceLeft + 6);
      }
      if (n === 6) expect(e.hp).toBeLessThan(e.maxHp);
    } finally {
      random.mockRestore();
    }
  });

  it('rewards actual merges only once and changes the third level reward on a full tree', () => {
    const w = run('scholars_inkpot');
    w.player.xpToNext = 999;
    spawnXpGem(w, 800, 0, 10);
    spawnXpGem(w, 820, 0, 10);
    expect(mergeExcessGems(w, 1)).toBe(1);
    w.xpGems[0]!.x = 0;
    spawnXpGem(w, 0, 0, 20);
    new LootSystem().update(w, 0.01);
    expect(w.player.xp).toBeCloseTo(44);
    const points = w.player.skillPoints;
    for (let i = 0; i < 3; i++) w.relics.level(w);
    expect(w.player.skillPoints).toBe(points + 1);
    // Bonus skill points bypass the two-branch level-up cap.
    for (const b of getSkillTreeForCharacter(w.character.id).branches.slice(0, 2)) {
      for (const node of b.nodes) w.player.skillRanks[node.id] = node.maxRank;
    }
    w.player.skillPoints = 0;
    for (let i = 0; i < 3; i++) w.relics.level(w);
    expect(w.player.skillPoints).toBe(1);
    expect(w.relics.collect(w, 10, false)).toBeCloseTo(10);
    // Only a fully maxed tree converts the proc into XP.
    for (const b of getSkillTreeForCharacter(w.character.id).branches) {
      for (const node of b.nodes) w.player.skillRanks[node.id] = node.maxRank;
    }
    w.player.skillPoints = 0;
    for (let i = 0; i < 3; i++) w.relics.level(w);
    expect(w.relics.collect(w, 10, false)).toBeCloseTo(11);
  });

  it('upgrades one tier and duplicates eligible inventory on pickup and every third chest', () => {
    const w = run('smugglers_coin', 'alchemists_crucible');
    expect(w.getItemStacks('smugglers_coin')).toBe(2);
    w.relics.chestOpened(w);
    w.relics.chestOpened(w);
    expect(w.getItemStacks('smugglers_coin')).toBe(2);
    w.relics.chestOpened(w);
    expect(w.getItemStacks('smugglers_coin')).toBe(3);
    const random = vi.spyOn(w.rng.loot, 'next').mockReturnValue(0.25);
    try {
      expect(w.relics.rarity(w, 'common', 0, 0)).toBe('rare');
      expect(w.relics.rarity(w, 'rare', 0, 0)).toBe('legendary');
      expect(w.relics.rarity(w, 'legendary', 0, 0)).toBe('legendary');
    } finally {
      random.mockRestore();
    }
  });
});
