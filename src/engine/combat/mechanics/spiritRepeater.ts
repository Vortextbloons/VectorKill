import type { Enemy } from '../../../data/types';
import type { World } from '../../world/World';
import type { DamageSystem } from '../DamageSystem';
import { createDamageRequest } from '../DamagePolicies';
import type { WeaponSystem } from '../WeaponSystem';
import { findNearestOtherEnemy } from './geometry';
const ruptureReq = createDamageRequest('secondaryEffect', {
  source: 'radial_burst',
  target: null!,
  baseDamage: 0,
  dirX: 1,
  dirY: 0,
  color: 0xfef08a,
});

/** Tracks Yumi's Spirit Repeater 3-bolt hits on an enemy, Spirit Rupture, Impale Detonator, Slamfire Crank, Leech Quarrel & Triangulate. */
export function handleSpiritRepeaterHit(
  world: World,
  enemy: Enemy,
  damage: DamageSystem,
  weapons: WeaponSystem,
  dirX = 1,
  dirY = 0,
): void {
  const p = world.player;
  const prevHits = (enemy.repeaterBurstTimer ?? 0) > 0 ? (enemy.repeaterBurstHits ?? 0) : 0;
  const nextHits = prevHits + 1;
  enemy.repeaterBurstTimer = 1.45;

  // Triangulate mutation: track 3 distinct marked enemies inside one burst window!
  const triStacks = world.getMutationStacks('triangulate');
  if (triStacks > 0) {
    if ((p.triMarkTimer ?? 0) <= 0) {
      p.triMark0 = 0;
      p.triMark1 = 0;
      p.triMark2 = 0;
    }
    p.triMarkTimer = 1.45;
    if (enemy.id !== p.triMark0 && enemy.id !== p.triMark1 && enemy.id !== p.triMark2) {
      if (!p.triMark0) p.triMark0 = enemy.id;
      else if (!p.triMark1) p.triMark1 = enemy.id;
      else {
        p.triMark2 = enemy.id;
        triggerTriangulateSnap(world, p.triMark0, p.triMark1, p.triMark2, triStacks, damage);
        p.triMark0 = 0;
        p.triMark1 = 0;
        p.triMark2 = 0;
        p.triMarkTimer = 0;
      }
    }
  }

  if (nextHits < 3) {
    enemy.repeaterBurstHits = nextHits;
    world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 28, 6, 20 + nextHits * 6, 0x34d399, 0.16, true);
    return;
  }

  triggerSpiritRupture(world, enemy, damage, weapons, dirX, dirY);
}

function triggerTriangulateSnap(
  world: World,
  id0: number,
  id1: number,
  id2: number,
  stacks: number,
  damage: DamageSystem,
): void {
  let e0: Enemy | null = null;
  let e1: Enemy | null = null;
  let e2: Enemy | null = null;
  for (let i = 0; i < world.activeEnemyCount; i++) {
    const e = world.enemies[i]!;
    if (e.state !== 'alive') continue;
    if (e.id === id0) e0 = e;
    else if (e.id === id1) e1 = e;
    else if (e.id === id2) e2 = e;
  }
  if (!e0 || !e1 || !e2) return;
  const cx = (e0.x + e1.x + e2.x) / 3;
  const cy = (e0.y + e1.y + e2.y) / 3;
  const dmg = Math.max(18, Math.round(world.computedWeaponStats.damage * (2.2 + stacks * 0.45)));

  world.spawnAltWire('snap', e0.x, e0.y, e1.x, e1.y, 0.36, 0, 0xfbbf24, 10, 99);
  world.spawnAltWire('snap', e1.x, e1.y, e2.x, e2.y, 0.36, 0, 0xfbbf24, 10, 99);
  world.spawnAltWire('snap', e2.x, e2.y, e0.x, e0.y, 0.36, 0, 0xfbbf24, 10, 99);
  world.spawnRingParticle(cx, cy, 20, 14, 92, 0xfbbf24, 0.32, true);
  world.addShake(5.5, 0, -1);
  world.events.push('triangulate_snap', cx, cy, 22, 0, 0, stacks, 0xfbbf24);

  const targets = [e0, e1, e2];
  for (let i = 0; i < 3; i++) {
    const t = targets[i]!;
    ruptureReq.target = t;
    ruptureReq.baseDamage = dmg;
    ruptureReq.dirX = cx - t.x;
    ruptureReq.dirY = cy - t.y;
    ruptureReq.knockbackXY = 360;
    ruptureReq.knockbackZ = 85;
    ruptureReq.canCrit = true;
    ruptureReq.critChance = world.computedWeaponStats.critChance + 0.2;
    ruptureReq.critMultiplier = world.computedWeaponStats.critMultiplier;
    ruptureReq.color = 0xfbbf24;
    damage.applyDamage(world, ruptureReq);
  }
}

export function triggerSpiritRupture(
  world: World,
  enemy: Enemy,
  damage: DamageSystem,
  weapons: WeaponSystem,
  dirX = 1,
  dirY = 0,
): void {
  const p = world.player;
  enemy.repeaterBurstHits = 0;
  enemy.repeaterBurstTimer = 0;

  // Slamfire Crank streak tracking
  p.repeaterBurstRuptured = true;
  const hairStacks = world.getMutationStacks('hair_trigger');
  if (hairStacks > 0) {
    p.slamfireStreak = Math.min(5, (p.slamfireStreak ?? 0) + 1);
  }

  // Leech Quarrel: heal + slipstream on Spirit Rupture!
  const leechStacks = world.getMutationStacks('emerald_fang');
  if (leechStacks > 0) {
    p.hp = Math.min(p.maxHp, p.hp + 3 * leechStacks);
    p.slipstreamTimer = Math.max(p.slipstreamTimer, 1.35);
    p.slipstreamPower = Math.max(p.slipstreamPower ?? 1, 1.38);
    world.spawnLightningBolt(enemy.x, enemy.y, enemy.z + 22, p.x, p.y, 26, 0x6ee7b7, 0.2);
  }

  const volatileRank = world.getSkillRank('sr_wpn_2a');
  const splinterRank = world.getSkillRank('sr_wpn_3');
  const impaleStacks = world.getMutationStacks('impale_detonator');
  const stats = world.computedWeaponStats;
  const radius = 112 * (1 + volatileRank * 0.3);
  const burstDmg = stats.damage * (2.0 + volatileRank * 0.7);

  world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 18, 12, radius, 0x34d399, 0.32, true);
  world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 22, 8, radius * 0.65, 0xfef08a, 0.24, true);
  world.spawnParticleBurst(
    enemy.x,
    enemy.y,
    enemy.z + 22,
    14,
    0xfef08a,
    90,
    260,
    2,
    4.6,
    0.16,
    0.34,
    100,
    'spark',
    true,
  );
  world.addShake(4.8, 0, -1);
  world.events.push('spirit_rupture', enemy.x, enemy.y, enemy.z + 22, 0, 0, 1.2, 0x34d399);

  if (impaleStacks > 0) {
    // Blast backward out the far side as a piercing shrapnel cone!
    const len = Math.hypot(dirX, dirY) || 1;
    const fx = dirX / len;
    const fy = dirY / len;
    const coneReach = 220 + impaleStacks * 38;
    const coneDmg = burstDmg * (1.1 + impaleStacks * 0.2);
    world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 20, Math.atan2(fy, fx), coneReach, 0xfef08a, 0.2);
    world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 20, Math.atan2(fy, fx) + 0.28, coneReach * 0.85, 0x34d399, 0.18);
    world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 20, Math.atan2(fy, fx) - 0.28, coneReach * 0.85, 0x34d399, 0.18);
    const cnt = world.spatialHash.queryRadius(
      enemy.x + fx * coneReach * 0.5,
      enemy.y + fy * coneReach * 0.5,
      coneReach * 0.65,
      world.queryScratch,
    );
    for (let i = 0; i < cnt; i++) {
      const t = world.queryScratch[i]!;
      if (t.state !== 'alive' || t.spawnDelay > 0) continue;
      const ex = t.x - enemy.x;
      const ey = t.y - enemy.y;
      const along = ex * fx + ey * fy;
      if (along < -24 || along > coneReach + t.radius) continue;
      const side = Math.abs(ey * fx - ex * fy);
      if (side > 34 + along * Math.tan(0.38 + impaleStacks * 0.05) + t.radius) continue;
      ruptureReq.target = t;
      ruptureReq.baseDamage = coneDmg;
      ruptureReq.dirX = fx;
      ruptureReq.dirY = fy;
      ruptureReq.knockbackXY = 560;
      ruptureReq.knockbackZ = 140;
      ruptureReq.canCrit = true;
      ruptureReq.critChance = stats.critChance + 0.2;
      ruptureReq.critMultiplier = stats.critMultiplier;
      ruptureReq.procCoeff = 0.6;
      damage.applyDamage(world, ruptureReq);
    }
  } else {
    const cnt = world.spatialHash.queryRadius(enemy.x, enemy.y, radius, world.queryScratch);
    for (let i = 0; i < cnt; i++) {
      const t = world.queryScratch[i]!;
      if (t.state !== 'alive' || t.spawnDelay > 0) continue;
      ruptureReq.target = t;
      ruptureReq.baseDamage = burstDmg;
      ruptureReq.dirX = t.x - enemy.x;
      ruptureReq.dirY = t.y - enemy.y;
      ruptureReq.knockbackXY = 210;
      ruptureReq.knockbackZ = 140;
      ruptureReq.canCrit = true;
      ruptureReq.critChance = stats.critChance + 0.15;
      ruptureReq.critMultiplier = stats.critMultiplier;
      ruptureReq.procCoeff = 0.55;
      damage.applyDamage(world, ruptureReq);
    }
  }

  if (splinterRank > 0) {
    const needles = splinterRank * 2;
    for (let k = 0; k < needles; k++) {
      weapons.spawnPrismShard(
        world,
        enemy.x,
        enemy.y,
        enemy.z + 22,
        enemy.id,
        Math.round(stats.damage * 0.85),
        0.35,
        0x6ee7b7,
      );
    }
  }
}

/** Leech Quarrel: on kill, transfer remaining 1-2 stuck repeater bolts to the nearest living enemy! */
export function handleSpiritRepeaterKill(world: World, enemy: Enemy): void {
  const hits = (enemy.repeaterBurstTimer ?? 0) > 0 ? (enemy.repeaterBurstHits ?? 0) : 0;
  if (hits <= 0 || world.getMutationStacks('emerald_fang') <= 0) return;
  enemy.repeaterBurstHits = 0;
  enemy.repeaterBurstTimer = 0;
  const near = findNearestOtherEnemy(world, enemy.x, enemy.y, 290, enemy.id);
  if (!near || near.state !== 'alive') return;
  near.repeaterBurstHits = Math.min(2, (near.repeaterBurstHits ?? 0) + hits);
  near.repeaterBurstTimer = 1.45;
  world.spawnLightningBolt(enemy.x, enemy.y, enemy.z + 20, near.x, near.y, near.z + 20, 0x6ee7b7, 0.2);
  world.spawnRingParticle(near.x, near.y, near.z + 24, 6, 30, 0x34d399, 0.18, true);
}

/** Auto-Fuse Magazine (sr_wpn_key): casting Backstep Fan or Starfall Volley detonates every stuck bolt at once! */
export function detonateAutoFuseBolts(world: World, damage: DamageSystem, weapons: WeaponSystem): void {
  if (!world.hasSkill('sr_wpn_key')) return;
  let detonated = 0;
  for (let i = 0; i < world.activeEnemyCount; i++) {
    const e = world.enemies[i]!;
    if (e.state !== 'alive') continue;
    const hits = (e.repeaterBurstTimer ?? 0) > 0 ? (e.repeaterBurstHits ?? 0) : 0;
    if (hits <= 0) continue;
    triggerSpiritRupture(world, e, damage, weapons, e.x - world.player.x, e.y - world.player.y);
    detonated++;
  }
  if (detonated > 0) {
    world.addShake(6.5, 0, -1);
    world.addHitStop(0.035);
    world.events.push('auto_fuse_pop', world.player.x, world.player.y, 22, 0, 0, detonated, 0xfef08a);
  }
}
