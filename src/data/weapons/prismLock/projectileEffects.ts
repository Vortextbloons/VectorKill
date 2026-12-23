import type { Enemy, Projectile } from '../../types';
import type { PrismFacetId, WeaponCombatPort } from '../../weaponBehavior';
import type { WeaponWorld } from '../../../engine/world/WorldPorts';
import { applySlowEffect } from '../../../engine/combat/StatusEffectSystem';
import { PRISM_DETONATOR_BASE_RADIUS, getFacetProfile } from './config';
import type { PrismLockRifle } from './PrismLockRifle';

export function fireFacetShard(
  host: PrismLockRifle,
  world: WeaponWorld,
  port: WeaponCombatPort,
  x: number,
  y: number,
  z: number,
  angle: number,
  facet: PrismFacetId,
  isEcho: boolean,
  damageScale = 1,
  procScale = 1,
): Projectile | null {
  const stats = world.computedWeaponStats;
  const prof = getFacetProfile(facet);
  const siegeRank = world.getSkillRank('ky_alc_2b');
  const finalCutRank = world.getSkillRank('ky_mag_2a');
  const isFinalQuarter = !isEcho && !host.mag.reloading && host.mag.ammo <= Math.ceil(host.mag.maxAmmo * 0.25);
  const gambitStacks = world.getMutationStacks('empty_chamber_gambit');
  const singleBoreStacks = world.getMutationStacks('single_bore_prism');
  const singleBore = singleBoreStacks > 0;
  const scatterStacks = world.getMutationStacks('scatter_crystal');
  const mag1Rank = world.getSkillRank('ky_mag_1');
  const reboundStacks = world.getMutationStacks('rebounding_facets');

  let dmg = stats.damage * prof.damageMult * damageScale;
  let critChance = stats.critChance * prof.critMult + prof.critAdd;
  let pierce = stats.pierce + prof.pierceAdd;
  let kbXY = stats.knockbackXY * prof.kbXYMult;
  let kbZ = stats.knockbackZ * prof.kbZMult;
  let color = prof.color;
  let coreColor = prof.coreColor;
  let procCoeff = prof.procCoeff * procScale * (isEcho ? 0.65 : 1);
  let areaMult = 1;

  if (singleBore && !isEcho) {
    dmg *= 3.2;
    pierce += 4 + (singleBoreStacks - 1);
    areaMult *= 1.25 + 0.18 * (singleBoreStacks - 1);
    procCoeff = 1.0;
  }

  if (scatterStacks >= 2 && !isEcho) {
    pierce += 1;
    kbXY += 25 * (scatterStacks - 1);
  }

  // Faceted Magazine rank 2+: every 6th shard (4th at rank 4) is oversized & pierces +1!
  if (!isEcho && mag1Rank >= 2 && world.player.attackCounter % (mag1Rank >= 4 ? 4 : 6) === 0) {
    areaMult *= 1.2;
    pierce += 1;
    coreColor = 0xffffff;
  }

  if (facet === 2 && siegeRank > 0) {
    pierce += siegeRank;
  }
  if (facet === 1 && siegeRank > 0) {
    kbXY += 65 * siegeRank;
    kbZ += 45 * siegeRank;
  }

  // Redline Detonator (ro_pas_2b): high-band (75%+) Detonator shots deal +22% dmg/rank & launch harder!
  const redlineRank =
    world.player.thermalActive && facet === 1 && (world.player.thermalHeat ?? 0) >= 75
      ? world.getSkillRank('ro_pas_2b')
      : 0;
  if (redlineRank > 0) {
    dmg *= 1 + 0.22 * redlineRank;
    kbZ += 55 * redlineRank;
    coreColor = 0xfef08a;
  }

  // Final Cut: rank 1 final 25%; rank 2 widens to 35% + extra pierce & lift!
  const finalThreshold = finalCutRank >= 2 ? 0.35 : 0.25;
  if (
    !isEcho &&
    !host.mag.reloading &&
    finalCutRank > 0 &&
    host.mag.ammo <= Math.ceil(host.mag.maxAmmo * finalThreshold)
  ) {
    dmg *= finalCutRank >= 2 ? 1.8 : 1.5;
    critChance += finalCutRank >= 2 ? 0.4 : 0.25;
    if (finalCutRank >= 2) {
      pierce += 1;
      kbZ += 75;
    }
    coreColor = 0xfef08a;
  }

  // Empty-Chamber Gambit: rank widens boosted clip window up to 55% and adds crit!
  const gambitRatio = Math.min(0.55, 0.3 + 0.05 * Math.max(0, gambitStacks - 1));
  if (!isEcho && gambitStacks > 0 && host.mag.ammo <= Math.ceil(host.mag.maxAmmo * gambitRatio)) {
    dmg *= 2.2 + 0.25 * (gambitStacks - 1);
    critChance += 0.4 + 0.1 * (gambitStacks - 1);
    procCoeff += 0.4;
    coreColor = 0xfef08a;
  }

  // Triad Lock rainbow prism overdrive
  if (host.triadTimer > 0 && !isEcho) {
    const huePick = (world.player.attackCounter + facet) % 3;
    color = getFacetProfile(huePick).color;
    coreColor = 0xffffff;
    pierce = Math.max(pierce, stats.pierce + 2);
    critChance = Math.max(critChance, stats.critChance + 0.25);
  }

  const proj = port.fireProjectile(x, y, z, angle, facet, isEcho, false, {
    damage: Math.max(1, dmg),
    area: stats.area * areaMult,
    radius: prof.radius * stats.area * areaMult,
    speed: stats.projectileSpeed * prof.speedMult * (singleBore && !isEcho ? 1.35 : 1),
    life: stats.duration,
    knockbackXY: kbXY,
    knockbackZ: kbZ,
    pierce,
    critChance,
    critMultiplier: stats.critMultiplier,
    color,
    coreColor,
    procCoeff: Math.min(1.2, procCoeff),
  });
  if (proj) {
    proj.prismFacet = facet;
    proj.lensMask = 0;
    proj.prismBoosted = false;
    proj.prismPierceHits = 0;
    proj.prismCorridorChild = false;
    if (reboundStacks > 0 && !isEcho) {
      proj.bounces = 1 + reboundStacks;
    }
  }
  return proj;
}
export function triggerDetonatorSplash(
  host: PrismLockRifle,
  world: WeaponWorld,
  x: number,
  y: number,
  baseDamage: number,
  excludeId: number,
  boosted: boolean,
  kbXY: number,
  kbZ: number,
  port: WeaponCombatPort,
  markSpread: number,
): void {
  const alc1 = world.getSkillRank('ky_alc_1');
  const optics = world.getSkillRank('ky_lns_2a');
  const redlineRank =
    world.player.thermalActive && (world.player.thermalHeat ?? 0) >= 75 ? world.getSkillRank('ro_pas_2b') : 0;
  const triStacks = world.getMutationStacks('tri_chamber_volley');
  const triWidth = triStacks > 1 ? 1 + 0.12 * (triStacks - 1) : 1;
  const debtMult = world.getMutationStacks('prismatic_debt') > 0 ? 1 + host.prismCharges * 0.15 : 1;
  const rad =
    PRISM_DETONATOR_BASE_RADIUS *
    (1 + 0.1 * alc1) *
    (1 + 0.2 * redlineRank) *
    triWidth *
    debtMult *
    (boosted && optics > 0 ? (optics >= 2 ? 1.75 : 1.5) : 1);

  if (redlineRank > 0) {
    baseDamage *= 1 + 0.22 * redlineRank;
    kbZ += 60 * redlineRank;
    world.spawnRingParticle(x, y, 18, 12, rad * 1.12, 0xfef08a, 0.28, true);
    world.events.pushOnce('redline_detonate', x, y, 18);
  }
  world.spawnRingParticle(x, y, 16, 8, rad, redlineRank > 0 ? 0xf43f5e : 0xd946ef, 0.24, true);
  world.spawnParticleBurst(x, y, 18, boosted ? 10 : 6, 0xe879f9, 55, 195, 1.5, 3.6, 0.12, 0.26, 120, 'shard', true);
  world.ordnance.queueFuse(world, x, y, rad, baseDamage, 0xd946ef, 'radial_burst');

  const cnt = world.spatialHash.queryRadius(x, y, rad, host.enemyScratch);
  let refunded = false;
  for (let i = 0; i < cnt; i++) {
    const e = host.enemyScratch[i]!;
    if (e.id === excludeId || e.state !== 'alive' || e.spawnDelay > 0) continue;
    const marks = e.fractureMarks ?? 0;
    if (markSpread > 0) host.applyFractureMarks(world, e, markSpread);
    const dmg = Math.max(1, Math.round(baseDamage * (0.72 + marks * 0.06)));
    host.splashReq.target = e;
    host.splashReq.baseDamage = dmg;
    host.splashReq.dirX = e.x - x;
    host.splashReq.dirY = e.y - y;
    host.splashReq.knockbackXY = kbXY * 0.72;
    host.splashReq.knockbackZ = kbZ * 0.65;
    host.splashReq.procCoeff = Math.min(1, 0.28 + marks * 0.04);
    host.splashReq.color = 0xd946ef;
    host.splashReq.coreColor = 0xfdf4ff;
    port.applyDamage(host.splashReq);

    if (!refunded && marks > 0) {
      host.tryRecycleRefund(world, port);
      refunded = true;
    }
  }
}
export function tryRecycleRefund(host: PrismLockRifle, world: WeaponWorld, port?: WeaponCombatPort): void {
  const rank = world.getSkillRank('ky_mag_2b');
  if (rank <= 0 || host.mag.reloading || host.mag.ammo >= host.mag.maxAmmo) return;
  if (host.recycleWindow <= 0) {
    host.recycleWindow = 1.0;
    host.recycleCount = 0;
  }
  const cap = rank >= 2 ? 10 : 5;
  if (host.recycleCount >= cap) return;
  if (rank >= 2 || world.rng.combat.next() < 0.5) {
    host.mag.ammo = Math.min(host.mag.maxAmmo, host.mag.ammo + 1);
    host.recycleCount++;
    // Rank 2: every refunded shard fires a free cyan spark at the nearest enemy!
    if (rank >= 2 && port) {
      const p = world.player;
      const target = world.spatialHash.queryNearest(p.x, p.y, 460);
      if (target) {
        const ang = Math.atan2(target.y - p.y, target.x - p.x);
        const sp = host.fireFacetShard(world, port, p.x, p.y, 26, ang, 0, true, 0.7, 0.7);
        if (sp) sp.isSplitChild = true;
      }
    }
  }
}
export function triggerChromaticCollapse(
  host: PrismLockRifle,
  world: WeaponWorld,
  enemy: Enemy,
  port: WeaponCombatPort,
): void {
  const marks = enemy.fractureMarks ?? 0;
  const consume = Math.max(1, Math.ceil(marks * 0.5));
  enemy.fractureMarks = Math.max(0, marks - consume);
  const rad = 165;
  const dmg = Math.max(24, Math.round(world.computedWeaponStats.damage * (3.0 + consume * 0.25)));

  world.events.push('prism_collapse', enemy.x, enemy.y, enemy.z + 20, 0, 0, consume, 0xd946ef);
  world.spawnRingParticle(enemy.x, enemy.y, 14, 16, rad, 0x22d3ee, 0.34, true);
  world.spawnRingParticle(enemy.x, enemy.y, 18, 10, rad * 0.72, 0xd946ef, 0.28, true);
  world.spawnRingParticle(enemy.x, enemy.y, 22, 6, rad * 0.45, 0xffffff, 0.22, true);
  world.spawnParticleBurst(enemy.x, enemy.y, 20, 18, 0x818cf8, 90, 310, 2, 5, 0.16, 0.38, 150, 'shard', true);
  world.addShake(6.5, 0, 1);
  world.addHitStop(0.024);

  const cnt = world.spatialHash.queryRadius(enemy.x, enemy.y, rad, host.enemyScratch);
  let arcs = 0;
  for (let i = 0; i < cnt; i++) {
    const e = host.enemyScratch[i]!;
    if (e.state !== 'alive' || e.spawnDelay > 0) continue;
    applySlowEffect(e, 1.8, 0.35);
    host.collapseReq.target = e;
    host.collapseReq.baseDamage = dmg;
    host.collapseReq.dirX = e.x - enemy.x;
    host.collapseReq.dirY = e.y - enemy.y;
    host.collapseReq.knockbackXY = 210;
    host.collapseReq.knockbackZ = 145;
    // Full 1.0 procCoeff to ignite Catalyst Core, Voltaic Battery, Cracked Lens chains!
    host.collapseReq.procCoeff = 1.0;
    host.collapseReq.color = 0xc084fc;
    host.collapseReq.coreColor = 0xffffff;
    port.applyDamage(host.collapseReq);
    if (e.id !== enemy.id && arcs < 3) {
      world.spawnLightningBolt(enemy.x, enemy.y, enemy.z + 22, e.x, e.y, e.z + 22, 0x22d3ee, 0.2);
      arcs++;
    }
  }
}
