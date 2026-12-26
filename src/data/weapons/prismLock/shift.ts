import type { PrismFacetId, WeaponCombatPort } from '../../weaponBehavior';
import type { WeaponWorld } from '../../../engine/world/WorldPorts';
import { MAX_MIRROR_LENSES, getFacetProfile } from './config';
import type { PrismLockRifle } from './PrismLockRifle';

export function triggerPrismShift(
  host: PrismLockRifle,
  world: WeaponWorld,
  port: WeaponCombatPort,
  angle: number,
): void {
  const p = world.player;

  // Refractive Overheat transforms SPACE into Thermal Vent / Band-Lock!
  if (p.thermalActive) {
    const heatSinks = world.getSkillRank('ro_pas_1');
    const implosionVent = world.getSkillRank('ro_pas_3');
    const currentBand: 0 | 1 | 2 = p.thermalBand ?? 0;
    const prevHeat = p.thermalHeat ?? 0;
    const dumped = Math.min(35, prevHeat);
    p.thermalOverheated = false;
    p.thermalVentTimer = 0;
    p.thermalHeat = Math.max(0, prevHeat - 35);
    p.thermalBandLocked = currentBand;
    p.thermalBandLockTimer = 3.0 + heatSinks * 0.5;
    host.shiftFlash = 0.32;
    const bandColor = currentBand === 2 ? 0xd946ef : currentBand === 1 ? 0x818cf8 : 0x22d3ee;

    // Shatter-Quench threshold crossing wave on SPACE vent!
    if (
      world.getMutationStacks('cryo_sink') > 0 &&
      ((prevHeat >= 75 && p.thermalHeat < 75) || (prevHeat >= 40 && p.thermalHeat < 40))
    ) {
      const snapR = 185;
      const sCnt = world.spatialHash.queryRadius(p.x, p.y, snapR, host.enemyScratch);
      for (let k = 0; k < sCnt; k++) {
        const e = host.enemyScratch[k]!;
        if (e.state === 'alive') {
          e.slowTimer = Math.max(e.slowTimer, 2.5);
          e.slowStrength = Math.max(e.slowStrength, 0.5);
        }
      }
      for (let k = 0; k < world.activeEnemyProjectileCount; k++) {
        const ep = world.enemyProjectiles[k]!;
        if (Math.hypot(ep.x - p.x, ep.y - p.y) <= snapR * 1.15) ep.stallTimer = Math.max(ep.stallTimer, 1.5);
      }
      world.spawnRingParticle(p.x, p.y, 20, 14, snapR, 0x67e8f9, 0.34, true);
      world.events.push('cryo_snap_wave', p.x, p.y, 22, 0, 0, 1, 0x67e8f9);
    }

    // Melting Barrel: venting detonates all molten crystal puddles!
    if (world.getMutationStacks('melting_barrel') > 0) {
      let exploded = 0;
      for (let k = 0; k < world.moltenPuddles.length; k++) {
        const mp = world.moltenPuddles[k]!;
        if (!mp.active) continue;
        mp.active = false;
        exploded++;
        host.triggerDetonatorSplash(world, mp.x, mp.y, mp.damage * 2.8, -1, true, 240, 130, port, 2);
        world.spawnRingParticle(mp.x, mp.y, 12, 14, mp.radius * 1.45, 0xd946ef, 0.3, true);
      }
      if (exploded > 0) {
        world.addShake(6.5, 0, -1);
        world.events.push('melting_detonate', p.x, p.y, 16, 0, 0, exploded, 0xd946ef);
      }
    }

    // Heat Sinks (ro_pas_1): manual vent shreds up to rank nearby enemy shots into steam!
    if (heatSinks > 0 && world.activeEnemyProjectileCount > 0) {
      let cleared = 0;
      let ei = 0;
      const sinkR = 135 + heatSinks * 18;
      while (ei < world.activeEnemyProjectileCount && cleared < heatSinks) {
        const ep = world.enemyProjectiles[ei]!;
        if (Math.hypot(ep.x - p.x, ep.y - p.y) <= sinkR) {
          world.spawnParticleBurst(ep.x, ep.y, ep.z, 4, 0xe2e8f0, 40, 120, 1.8, 3.6, 0.12, 0.24, -30, 'dust', false);
          world.releaseEnemyProjectile(ei);
          cleared++;
          continue;
        }
        ei++;
      }
    }

    world.spawnRingParticle(p.x, p.y, 22, 12, implosionVent > 0 ? 185 : 92, bandColor, 0.32, true);
    world.spawnParticleBurst(p.x, p.y, 24, 12, 0xe2e8f0, 70, 210, 2.2, 4.8, 0.14, 0.3, -40, 'dust', false);
    // Implosion Vent (ro_pas_3): pull nearby enemies inward proportional to dumped Heat + deal heat-scaled crystal damage!
    if (implosionVent > 0) {
      const vr = 147 + implosionVent * 36 + dumped * 1.4;
      const pullForce = 260 + dumped * 6 + (implosionVent - 1) * 90;
      const vDmg = Math.max(8, Math.round(world.computedWeaponStats.damage * (0.08 * dumped * implosionVent)));
      const vCnt = world.spatialHash.queryRadius(p.x, p.y, vr, host.enemyScratch);
      for (let k = 0; k < vCnt; k++) {
        const e = host.enemyScratch[k]!;
        if (e.state !== 'alive') continue;
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        e.vx += (dx / d) * pullForce * (1 - e.displacementResist);
        e.vy += (dy / d) * pullForce * (1 - e.displacementResist);
        host.applyFractureMarks(world, e, implosionVent + (dumped >= 25 ? 1 : 0));
        if (dumped >= 15) {
          host.crossReq.target = e;
          host.crossReq.baseDamage = vDmg;
          host.crossReq.dirX = dx;
          host.crossReq.dirY = dy;
          host.crossReq.color = bandColor;
          host.crossReq.procCoeff = 0.45;
          port.applyDamage(host.crossReq);
          world.spawnLightningBolt(e.x, e.y, e.z + 20, p.x, p.y, 22, bandColor, 0.16);
        }
      }
      world.events.push('implosion_vent', p.x, p.y, 24, 0, 0, dumped, bandColor);
    }
    world.addShake(4.5, 0, -1);
    world.events.push('thermal_vent', p.x, p.y, 24, Math.cos(angle), Math.sin(angle), 1, bandColor);
    host.syncPlayerFields(world);
    return;
  }

  const oldFacet = host.facet;
  const leftoverFrac = host.mag.maxAmmo > 0 ? host.mag.ammo / host.mag.maxAmmo : 0;

  // Overflow Dump (Branch 3): shifting early dumps leftover shards (rank 2 pierces +1 & +20% dmg!)
  const dumpRank = world.getSkillRank('ky_shf_2a');
  if (dumpRank > 0 && leftoverFrac > 0.1 && !host.mag.reloading) {
    const maxShards = dumpRank >= 2 ? 10 : 5;
    const dumpCount = Math.max(1, Math.min(maxShards, Math.ceil(leftoverFrac * maxShards)));
    const fanSpan = 0.14 * (dumpCount - 1);
    for (let i = 0; i < dumpCount; i++) {
      const a = angle + (dumpCount > 1 ? -fanSpan * 0.5 + (i / (dumpCount - 1)) * fanSpan : 0);
      const s = host.fireFacetShard(world, port, p.x, p.y, 26, a, oldFacet, true, dumpRank >= 2 ? 1.25 : 1.0, 0.85);
      if (s && dumpRank >= 2) s.pierceLeft += 1;
    }
    world.spawnRingParticle(p.x, p.y, 26, 10, 56, getFacetProfile(oldFacet).color, 0.22, true);
  }

  // Quick Prism rank 2+: brief speed hop & rank 4 Fracture Mark ping!
  const shf1 = world.getSkillRank('ky_shf_1');
  if (shf1 >= 2) {
    p.slipstreamTimer = Math.max(p.slipstreamTimer, 1.2);
    p.slipstreamPower = Math.max(p.slipstreamPower ?? 0, 0.1 * shf1);
    if (shf1 >= 4) {
      const pCnt = world.spatialHash.queryRadius(p.x, p.y, 170, host.enemyScratch);
      for (let k = 0; k < pCnt; k++) {
        const e = host.enemyScratch[k]!;
        if (e.state === 'alive') host.applyFractureMarks(world, e, 1);
      }
    }
  }

  // Blink Shift: leave glass decoy and teleport!
  const blinkStacks = world.getMutationStacks('blink_shift');
  if (blinkStacks > 0) {
    host.decoy.active = true;
    host.decoy.x = p.x;
    host.decoy.y = p.y;
    host.decoy.angle = angle;
    host.decoy.life = 2.0 + (blinkStacks - 1) * 0.4;
    host.decoy.maxLife = host.decoy.life;
    host.decoy.flashTimer = 0.2;
    const moveLen = Math.hypot(p.vx, p.vy);
    const bx = moveLen > 20 ? p.vx / moveLen : Math.cos(angle);
    const by = moveLen > 20 ? p.vy / moveLen : Math.sin(angle);
    const hx = world.map.halfWidth - 36;
    const hy = world.map.halfHeight - 36;
    const blinkDist = 145 + 22 * (blinkStacks - 1);
    p.x = Math.max(-hx, Math.min(hx, p.x + bx * blinkDist));
    p.y = Math.max(-hy, Math.min(hy, p.y + by * blinkDist));
    world.spawnRingParticle(p.x, p.y, 18, 8, 52, 0x38bdf8, 0.24, true);
  }

  // Overclocked Spool: shifting resets heat & grants a speed burst on next clip
  if (world.getMutationStacks('overclocked_spool') > 0 && host.overclockHeat > 0.1) {
    host.overclockHeat = 0;
    p.prismSurgeAspdBonus = Math.max(p.prismSurgeAspdBonus ?? 0, 0.35);
    p.prismSurgeTimer = Math.max(p.prismSurgeTimer ?? 0, 1.5);
    world.recomputeStats();
  }

  const phaseSkip = world.getMutationStacks('phase_skip_lock') > 0;
  host.prevFacet = oldFacet;
  if (!phaseSkip) {
    host.facet = ((host.facet + 1) % 3) as PrismFacetId;
  } else {
    // Phase-Skip Lock: every Fracture-Marked enemy takes an instant cross-facet hit!
    for (let ei = 0; ei < world.activeEnemyCount; ei++) {
      const e = world.enemies[ei]!;
      if (e.state !== 'alive' || (e.fractureMarks ?? 0) <= 0) continue;
      if (host.facet === 0) {
        host.triggerDetonatorSplash(
          world,
          e.x,
          e.y,
          world.computedWeaponStats.damage * 1.4,
          -1,
          false,
          140,
          65,
          port,
          0,
        );
      } else if (host.facet === 1) {
        host.crossReq.target = e;
        host.crossReq.baseDamage = Math.max(6, Math.round(world.computedWeaponStats.damage * 1.2));
        host.crossReq.dirX = e.x - p.x;
        host.crossReq.dirY = e.y - p.y;
        host.crossReq.critChance = world.computedWeaponStats.critChance + 0.3;
        host.crossReq.procCoeff = 0.7;
        host.crossReq.color = 0x818cf8;
        port.applyDamage(host.crossReq);
      } else {
        host.applyFractureMarks(world, e, 3);
      }
    }
  }

  host.mag.reloading = false;
  host.mag.reloadTimer = 0;
  host.mag.maxAmmo = host.mag.computeMaxAmmo(world);
  const anchorStacks = world.getMutationStacks('anchor_shift');
  host.mag.ammo = anchorStacks > 0 ? Math.ceil(host.mag.maxAmmo * (1.2 + 0.1 * (anchorStacks - 1))) : host.mag.maxAmmo;
  host.shiftFlash = 0.35;

  // Anchor Shift: pull enemies inward, erase enemy shots at rank 2+, & Fracture-Mark pulled targets!
  if (anchorStacks > 0) {
    const aRad = 240 + 32 * (anchorStacks - 1);
    const aCnt = world.spatialHash.queryRadius(p.x, p.y, aRad, host.enemyScratch);
    world.spawnRingParticle(p.x, p.y, 16, aRad * 0.8, 22, 0xa855f7, 0.28, true);
    for (let i = 0; i < aCnt; i++) {
      const e = host.enemyScratch[i]!;
      if (e.state !== 'alive') continue;
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const res = 1 - e.displacementResist;
      e.vx += (dx / d) * (290 + 60 * (anchorStacks - 1)) * res;
      e.vy += (dy / d) * (290 + 60 * (anchorStacks - 1)) * res;
      if (anchorStacks >= 2) host.applyFractureMarks(world, e, Math.min(4, anchorStacks - 1));
    }
    if (anchorStacks >= 2) {
      const rSq = aRad * aRad;
      let ei = 0;
      while (ei < world.activeEnemyProjectileCount) {
        const ep = world.enemyProjectiles[ei]!;
        const dx = ep.x - p.x;
        const dy = ep.y - p.y;
        if (dx * dx + dy * dy <= rSq) {
          world.spawnParticleBurst(ep.x, ep.y, ep.z, 4, 0xa855f7, 40, 120, 1.4, 2.8, 0.1, 0.2, 40, 'shard', true);
          world.releaseEnemyProjectile(ei);
          continue;
        }
        ei++;
      }
    }
    for (let li = 0; li < MAX_MIRROR_LENSES; li++) {
      const l = host.lenses[li]!;
      if (!l.active || l.isOrbit || l.isDome) continue;
      const t = world.spatialHash.queryNearest(l.x, l.y, 600);
      if (t) {
        const ang = Math.atan2(t.y - l.y, t.x - l.x);
        l.nx = Math.cos(ang);
        l.ny = Math.sin(ang);
        l.tx = -l.ny;
        l.ty = l.nx;
        l.flashTimer = 0.22;
      }
    }
  }

  const ab0Params = p.abilities[0].params;
  const surgeBonus = ab0Params.shiftAspdBonus ?? 0;
  if (surgeBonus > 0) {
    p.prismSurgeAspdBonus = surgeBonus;
    p.prismSurgeTimer = ab0Params.shiftAspdDuration ?? 1.2;
    world.recomputeStats();
  }

  const echoRank = world.getSkillRank('ky_shf_3');
  if (echoRank > 0) {
    host.echoTimer = 2.5 + 0.5 * (echoRank - 1);
  }

  const parryRank = world.getSkillRank('ky_shf_2b');
  if (parryRank > 0) {
    host.parryRadius = ab0Params.shiftParryRadius ?? (parryRank >= 2 ? 175 : 150);
    host.parryShield = ab0Params.shiftParryShield ?? (parryRank >= 2 ? 15 : 10);
    host.parryTimer = ab0Params.shiftParryDuration ?? (parryRank >= 2 ? 0.65 : 0.45);
    host.sweepParry(world);
    world.spawnRingParticle(p.x, p.y, 22, 16, host.parryRadius, 0xe0f2fe, 0.28, true);
  }

  // Triad Lock (Branch 3 Keystone): cycle all 3 facets within 6s
  if (world.getSkillRank('ky_shf_key') > 0) {
    host.triadMask |= 1 << oldFacet;
    host.triadMask |= 1 << host.facet;
    host.triadWindow = 6.0;
    if (host.triadMask === 0b111 && host.triadTimer <= 0.2) {
      host.triadMask = 0;
      host.triadTimer = 3.5;
      world.recomputeStats();
      world.events.push('triad_lock', p.x, p.y, 28, 0, 0, 1, 0xd946ef);
      world.spawnRingParticle(p.x, p.y, 22, 14, 128, 0x22d3ee, 0.36, true);
      world.spawnRingParticle(p.x, p.y, 24, 10, 96, 0xd946ef, 0.32, true);
      world.spawnRingParticle(p.x, p.y, 26, 6, 72, 0x818cf8, 0.28, true);
      world.addShake(4.8, 0, 1);
    }
  }

  const prof = getFacetProfile(host.facet);
  world.events.push('prism_shift', p.x, p.y, 26, 0, 0, host.facet, prof.color);
  world.spawnRingParticle(p.x, p.y, 26, 8, 52, prof.color, 0.24, true);
  world.spawnParticleBurst(p.x, p.y, 26, 9, prof.color, 65, 195, 1.6, 3.6, 0.12, 0.26, 40, 'shard', true);
  host.syncPlayerFields(world);
}
