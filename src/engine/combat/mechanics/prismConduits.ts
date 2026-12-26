import type { Projectile } from '../../../data/types';
import { applySlowEffect } from '../StatusEffectSystem';
import type { World } from '../../world/World';
import type { WeaponWorld } from '../../world/WorldPorts';
import { isPrismWeapon } from '../../../data/weaponBehavior';
import type { DamageSystem } from '../DamageSystem';
import { createDamageRequest } from '../DamagePolicies';
import type { WeaponSystem } from '../WeaponSystem';
import { distToSegmentSq, pointInTriangle } from './geometry';
const relayReq = createDamageRequest('secondaryEffect', {
  source: 'ability',
  target: null!,
  baseDamage: 0,
  dirX: 1,
  dirY: 0,
  color: 0x22d3ee,
});

/** Updates active Prism Conduits, Resonant Leash moving laser, Overclock Capacitor expiry bursts, and Prism Cage ticks! */
export function updatePrismConduits(world: World, dt: number, damage?: DamageSystem, weapons?: WeaponSystem): void {
  const leashStacks = world.getMutationStacks('resonant_leash');
  const capStacks = world.getMutationStacks('conduit_sustain');

  // Resonant Leash: pull older Conduit straight toward newer Conduit & sweep laser!
  if (leashStacks > 0) {
    let newestIdx = -1;
    let newestOrder = -1;
    for (let i = 0; i < world.prismConduits.length; i++) {
      const c = world.prismConduits[i]!;
      if (c.active && c.plantedAt > newestOrder) {
        newestOrder = c.plantedAt;
        newestIdx = i;
      }
    }
    if (newestIdx >= 0) {
      const dest = world.prismConduits[newestIdx]!;
      for (let i = 0; i < world.prismConduits.length; i++) {
        if (i === newestIdx) continue;
        const c = world.prismConduits[i]!;
        if (!c.active) continue;
        const dx = dest.x - c.x;
        const dy = dest.y - c.y;
        const d = Math.hypot(dx, dy);
        if (d > 28) {
          const step = Math.min(d, 108 * dt);
          c.x += (dx / d) * step;
          c.y += (dy / d) * step;
          c.relayFlashTimer = Math.max(c.relayFlashTimer, 0.08);
          if (damage && c.procCooldown <= 0) {
            c.procCooldown = 0.16;
            const cutDmg = Math.max(10, Math.round(world.computedWeaponStats.damage * (0.75 + leashStacks * 0.2)));
            for (let k = 0; k < world.activeEnemyCount; k++) {
              const e = world.enemies[k]!;
              if (e.state !== 'alive') continue;
              if (distToSegmentSq(e.x, e.y, c.x, c.y, dest.x, dest.y) <= (24 + e.radius) ** 2) {
                relayReq.target = e;
                relayReq.baseDamage = cutDmg;
                relayReq.dirX = dx;
                relayReq.dirY = dy;
                relayReq.color = 0x22d3ee;
                relayReq.procCoeff = 0.2;
                damage.applyDamage(world, relayReq);
              }
            }
          }
        } else if (damage) {
          // Collision burst!
          c.active = false;
          const boomR = 195 + leashStacks * 25;
          const boomDmg = world.computedWeaponStats.damage * (3.0 + leashStacks * 0.75);
          world.spawnRingParticle(dest.x, dest.y, 20, 18, boomR, 0x22d3ee, 0.4, true);
          world.spawnRingParticle(dest.x, dest.y, 24, 12, boomR * 0.65, 0xe879f9, 0.3, true);
          world.spawnParticleBurst(dest.x, dest.y, 28, 22, 0xffffff, 110, 340, 2.2, 5.2, 0.18, 0.42, 60, 'shard', true);
          world.addShake(8, 0, -1);
          world.addHitStop(0.045);
          world.events.push('leash_collide', dest.x, dest.y, 26, 0, 0, leashStacks, 0x22d3ee);
          damage.dealRadialBurst(world, dest.x, dest.y, boomR, boomDmg, 0x22d3ee, -1, 280, 160, true, 'ability');
        }
      }
    }
  }

  // Prism Cage (pc_ab2_key): 3 active Conduits trap enemies inside the triangle!
  if (damage && world.hasSkill('pc_ab2_key')) {
    let i0 = -1,
      i1 = -1,
      i2 = -1;
    for (let i = 0; i < world.prismConduits.length; i++) {
      if (!world.prismConduits[i]!.active) continue;
      if (i0 < 0) i0 = i;
      else if (i1 < 0) i1 = i;
      else {
        i2 = i;
        break;
      }
    }
    if (i2 >= 0) {
      const a = world.prismConduits[i0!]!;
      const b = world.prismConduits[i1!]!;
      const c = world.prismConduits[i2!]!;
      for (let k = 0; k < world.activeEnemyCount; k++) {
        const e = world.enemies[k]!;
        if (e.state !== 'alive' || (e.prismCageCd ?? 0) > 0) continue;
        if (pointInTriangle(e.x, e.y, a.x, a.y, b.x, b.y, c.x, c.y)) {
          e.prismCageCd = 0.36;
          e.fractureMarks = Math.min(16, (e.fractureMarks ?? 0) + 2);
          e.fractureTimer = 4;
          relayReq.target = e;
          relayReq.baseDamage = Math.max(8, Math.round(world.computedWeaponStats.damage * 0.95));
          relayReq.dirX = 0;
          relayReq.dirY = -1;
          relayReq.color = 0xe879f9;
          relayReq.procCoeff = 0.2;
          damage.applyDamage(world, relayReq);
          world.spawnParticleBurst(e.x, e.y, e.z + 24, 3, 0xe879f9, 30, 100, 1.4, 2.8, 0.1, 0.2, 20, 'shard', true);
        }
      }
    }
  }

  const tineRank = world.getSkillRank('pc_ab2_1');
  for (let i = 0; i < world.prismConduits.length; i++) {
    const c = world.prismConduits[i]!;
    if (!c.active) continue;
    c.life -= dt;
    const speedBoost = 1 + Math.min(3.5, c.storedCharges * 0.35);
    c.spin += dt * 5.2 * speedBoost;
    if (c.flashTimer > 0) c.flashTimer = Math.max(0, c.flashTimer - dt);
    if (c.relayFlashTimer > 0) c.relayFlashTimer = Math.max(0, c.relayFlashTimer - dt);
    if (c.procCooldown > 0) c.procCooldown = Math.max(0, c.procCooldown - dt);
    // Resonant Tines (pc_ab2_1): ground field hums and slows enemies walking inside!
    if (tineRank > 0) {
      const sCnt = world.spatialHash.queryRadius(c.x, c.y, c.radius, world.queryScratch);
      const slowAmt = Math.min(0.5, 0.1 + tineRank * 0.15);
      for (let k = 0; k < sCnt; k++) {
        const e = world.queryScratch[k]!;
        if (e.state === 'alive') applySlowEffect(e, 0.25, slowAmt);
      }
    }
    if (c.life <= 0) {
      c.active = false;
      // Overclock Capacitor expiry volley: dump all stored charges as rapid homing shards!
      if (capStacks > 0 && c.storedCharges > 0 && weapons) {
        const count = Math.min(14, c.storedCharges);
        const shardDmg = Math.max(10, Math.round(world.computedWeaponStats.damage * (1.05 + capStacks * 0.15)));
        for (let s = 0; s < count; s++) {
          weapons.spawnPrismShard(world, c.x, c.y, 44, -1, shardDmg, 0.3, 0x818cf8);
        }
        world.spawnRingParticle(c.x, c.y, 32, 16, 118, 0x818cf8, 0.34, true);
        world.events.push('conduit_relay', c.x, c.y, 44);
      } else {
        world.spawnRingParticle(c.x, c.y, 16, 48, 8, 0x22d3ee, 0.24, true);
      }
    }
  }
}

let conduitProcDepth = 0;

/**
 * Called when a status proc or crit triggers at (x, y). Any active Prism Conduit
 * containing that point absorbs the spark and fires a homing shard of Kyoka's
 * current ammo facet — OR arcs a blinding relay beam straight to another Conduit!
 */
export function triggerPrismConduitProc(
  world: World,
  x: number,
  y: number,
  z: number,
  sourceColor: number,
  baseDmg: number,
  damage: DamageSystem,
  weapons?: WeaponSystem | null,
): void {
  if (conduitProcDepth > 0) return;
  conduitProcDepth++;
  try {
    triggerPrismConduitProcInner(world, x, y, z, sourceColor, baseDmg, damage, weapons);
  } finally {
    conduitProcDepth--;
  }
}

function triggerPrismConduitProcInner(
  world: World,
  x: number,
  y: number,
  z: number,
  sourceColor: number,
  baseDmg: number,
  damage: DamageSystem,
  weapons?: WeaponSystem | null,
): void {
  const facet: 0 | 1 | 2 = isPrismWeapon(world.weaponBehavior)
    ? world.weaponBehavior.getFacet()
    : (world.player.prismFacet ?? 0);
  const facetColor = facet === 1 ? 0xd946ef : facet === 2 ? 0x818cf8 : 0x22d3ee;
  const tineRank = world.getSkillRank('pc_ab2_1');
  const twinRank = world.getSkillRank('pc_ab2_2a');
  const overchargeRank = world.getSkillRank('pc_ab2_2b');
  const echoRank = world.getSkillRank('pc_ab2_3');
  const capStacks = world.getMutationStacks('conduit_sustain');
  const splitStacks = world.getMutationStacks('conduit_prism_burst');

  for (let i = 0; i < world.prismConduits.length; i++) {
    const c = world.prismConduits[i]!;
    if (!c.active || c.procCooldown > 0) continue;
    const dx = x - c.x;
    const dy = y - c.y;
    if (dx * dx + dy * dy > c.radius * c.radius) continue;

    c.procCooldown = 0.22;
    c.flashTimer = 0.28;
    c.facet = facet;
    c.procCount++;
    if (capStacks > 0) {
      c.storedCharges = Math.min(14, c.storedCharges + 1);
    }

    world.spawnLightningBolt(x, y, z + 10, c.x, c.y, 44, sourceColor, 0.14);

    let partnerIdx = -1;
    for (let j = 0; j < world.prismConduits.length; j++) {
      if (j === i || !world.prismConduits[j]!.active) continue;
      partnerIdx = j;
      break;
    }

    const relayDmg = Math.max(8, Math.round(baseDmg * (1 + tineRank * 0.18 + twinRank * 0.3)));

    if (partnerIdx >= 0) {
      const p2 = world.prismConduits[partnerIdx]!;
      c.relayFlashTimer = 0.26;
      c.relayTargetIdx = partnerIdx;
      p2.flashTimer = Math.max(p2.flashTimer, 0.22);
      world.spawnLightningBolt(c.x, c.y, 46, p2.x, p2.y, 46, facetColor, 0.22);
      world.spawnLightningBolt(c.x, c.y, 42, p2.x, p2.y, 42, 0xffffff, 0.14);

      const bx = p2.x - c.x;
      const by = p2.y - c.y;
      const bLenSq = bx * bx + by * by || 1;
      const halfWidth = 26 * (1 + twinRank * 0.35);
      for (let k = 0; k < world.activeEnemyCount; k++) {
        const e = world.enemies[k]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        if (distToSegmentSq(e.x, e.y, c.x, c.y, p2.x, p2.y) <= (halfWidth + e.radius) ** 2) {
          relayReq.target = e;
          relayReq.baseDamage = relayDmg;
          relayReq.dirX = bx;
          relayReq.dirY = by;
          relayReq.knockbackZ = twinRank > 0 ? 115 + twinRank * 40 : 0;
          relayReq.procCoeff = 0.25;
          relayReq.color = facetColor;
          damage.applyDamage(world, relayReq);
          if (echoRank > 0) {
            e.fractureMarks = Math.min(12, (e.fractureMarks ?? 0) + echoRank);
            e.fractureTimer = 4;
          }
          if (twinRank > 0 && k % 3 === 0) {
            const chain = world.spatialHash.queryNearest(e.x, e.y, 110 + twinRank * 20);
            if (chain && chain.id !== e.id && chain.state === 'alive') {
              world.spawnLightningBolt(e.x, e.y, e.z + 22, chain.x, chain.y, chain.z + 22, facetColor, 0.16);
              relayReq.target = chain;
              relayReq.baseDamage = relayDmg * (0.4 + 0.15 * twinRank);
              damage.applyDamage(world, relayReq);
            }
          }
        }
      }
      relayReq.knockbackZ = 0;
      void bLenSq;
    } else {
      const fireShard = (dmg: number) => {
        if (weapons) {
          weapons.spawnPrismShard(world, c.x, c.y, 46, -1, dmg, 0.3, facetColor);
          return;
        }
        const target = world.spatialHash.queryNearest(c.x, c.y, 420);
        if (!target) return;
        const proj = world.acquireProjectile();
        if (!proj) return;
        const ang = Math.atan2(target.y - c.y, target.x - c.x);
        proj.kind = 'arrow';
        proj.x = c.x;
        proj.y = c.y;
        proj.z = 46;
        proj.startX = c.x;
        proj.startY = c.y;
        proj.angle = ang;
        proj.baseAngle = ang;
        proj.speed = 1120;
        proj.vx = Math.cos(ang) * proj.speed;
        proj.vy = Math.sin(ang) * proj.speed;
        proj.scale = 0.9;
        proj.radius = 18;
        proj.collisionScale = 0.95;
        proj.trailInterval = 0.014;
        proj.arcWidth = 0.4;
        proj.damage = dmg;
        proj.critChance = world.computedWeaponStats.critChance;
        proj.critMultiplier = world.computedWeaponStats.critMultiplier;
        proj.knockbackXY = 95;
        proj.knockbackZ = 20;
        proj.pierceLeft = 1;
        proj.maxLife = 0.95;
        proj.life = 0.95;
        proj.color = facetColor;
        proj.coreColor = 0xffffff;
        proj.alpha = 1;
        proj.homing = true;
        proj.procCoeff = 0.25;
        proj.prismFacet = facet;
        proj.hitCount = 0;
        proj.trailCount = 0;
        proj.trailStart = 0;
        proj.trailTimer = 0;
      };
      fireShard(relayDmg);
      // Overcharge Fork (pc_ab2_2b): guaranteed extra forked shards every trigger!
      if (overchargeRank > 0) {
        for (let f = 0; f < overchargeRank; f++) {
          fireShard(relayDmg * (0.7 + 0.15 * overchargeRank));
        }
        world.events.pushOnce('conduit_fork', c.x, c.y, 44);
      }
    }

    // Harmonic Echo (pc_ab2_3): every 3rd relay trigger pulses a damaging Fracture-Mark wave across the field!
    if (echoRank > 0 && c.procCount % 3 === 0) {
      world.spawnRingParticle(c.x, c.y, 18, 16, c.radius, 0xe879f9, 0.36, true);
      const hCnt = world.spatialHash.queryRadius(c.x, c.y, c.radius, world.queryScratch);
      for (let k = 0; k < hCnt; k++) {
        const e = world.queryScratch[k]!;
        if (e.state !== 'alive') continue;
        e.fractureMarks = Math.min(16, (e.fractureMarks ?? 0) + echoRank);
        e.fractureTimer = 4;
      }
      damage.dealRadialBurst(
        world,
        c.x,
        c.y,
        c.radius,
        Math.max(10, Math.round(world.computedWeaponStats.damage * 0.35 * echoRank)),
        0xe879f9,
        -1,
        160,
        90,
        true,
        'ability',
      );
      world.events.pushOnce('conduit_harmonic', c.x, c.y, 44);
    }

    // Facet Split mutation: every 5th proc refracts off nearest enemy like a mirror!
    if (splitStacks > 0 && c.procCount % 5 === 0) {
      const mirror = world.spatialHash.queryNearest(c.x, c.y, c.radius * 1.15);
      if (mirror && mirror.state === 'alive') {
        const targets = 2 + splitStacks;
        let hit = 0;
        world.spawnRingParticle(mirror.x, mirror.y, mirror.z + 24, 10, 88, 0xe879f9, 0.28, true);
        const cnt = world.spatialHash.queryRadius(mirror.x, mirror.y, 210, world.queryScratch);
        for (let m = 0; m < cnt && hit < targets; m++) {
          const t = world.queryScratch[m]!;
          if (t.state !== 'alive' || t.id === mirror.id) continue;
          hit++;
          t.fractureMarks = Math.min(16, (t.fractureMarks ?? 0) + 2);
          t.fractureTimer = 4;
          world.spawnLightningBolt(mirror.x, mirror.y, mirror.z + 24, t.x, t.y, t.z + 24, 0xe879f9, 0.22);
          relayReq.target = t;
          relayReq.baseDamage = relayDmg * (1.1 + splitStacks * 0.2);
          relayReq.dirX = t.x - mirror.x;
          relayReq.dirY = t.y - mirror.y;
          relayReq.color = 0xe879f9;
          relayReq.procCoeff = 0.25;
          damage.applyDamage(world, relayReq);
        }
      }
    }

    world.events.pushOnce('conduit_relay', c.x, c.y, 44);
    break;
  }
}

/** Prism Cage triangle bounce check: returns true if the projectile bounced inside the triangle! */
export function tryPrismCageBounce(world: WeaponWorld, proj: Projectile): boolean {
  if (!world.hasSkill('pc_ab2_key') || (proj.shurikenTriangleBounces ?? 0) >= 2) return false;
  let i0 = -1,
    i1 = -1,
    i2 = -1;
  for (let i = 0; i < world.prismConduits.length; i++) {
    if (!world.prismConduits[i]!.active) continue;
    if (i0 < 0) i0 = i;
    else if (i1 < 0) i1 = i;
    else {
      i2 = i;
      break;
    }
  }
  if (i2 < 0) return false;
  const a = world.prismConduits[i0!]!;
  const b = world.prismConduits[i1!]!;
  const c = world.prismConduits[i2!]!;
  const inside = pointInTriangle(proj.x, proj.y, a.x, a.y, b.x, b.y, c.x, c.y);
  if (!inside) return false;
  // Reflect once off triangle edge when close to leaving
  const nearEdge =
    distToSegmentSq(proj.x, proj.y, a.x, a.y, b.x, b.y) < 34 * 34 ||
    distToSegmentSq(proj.x, proj.y, b.x, b.y, c.x, c.y) < 34 * 34 ||
    distToSegmentSq(proj.x, proj.y, c.x, c.y, a.x, a.y) < 34 * 34;
  if (!nearEdge) return false;
  const cx = (a.x + b.x + c.x) / 3;
  const cy = (a.y + b.y + c.y) / 3;
  const ang = Math.atan2(cy - proj.y, cx - proj.x) + (world.rng.combat.next() - 0.5) * 0.45;
  proj.angle = ang;
  proj.vx = Math.cos(ang) * proj.speed;
  proj.vy = Math.sin(ang) * proj.speed;
  proj.shurikenTriangleBounces = (proj.shurikenTriangleBounces ?? 0) + 1;
  proj.life = Math.max(proj.life, 0.36);
  proj.damage *= 1.25;
  proj.coreColor = 0xffffff;
  world.spawnRingParticle(proj.x, proj.y, proj.z, 6, 32, 0xe879f9, 0.18, true);
  world.spawnParticleBurst(proj.x, proj.y, proj.z, 5, 0xfdf4ff, 50, 160, 1.4, 3, 0.1, 0.2, 30, 'shard', true);
  world.events.pushOnce('cage_ricochet', proj.x, proj.y, proj.z);
  return true;
}
