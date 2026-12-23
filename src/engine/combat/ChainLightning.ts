import type { DamageRequest, Enemy, StormCoil } from '../../data/types';
import { CHAIN_HOP_DECAY, SOURCE_PROC_COEFF, canProc, childProcCoeff } from '../../data/procScaling';
import type { World } from '../world/World';
import { applyDamagePolicyInto } from './DamagePolicies';
import type { DamageSystem } from './DamageSystem';

export const MAX_CHAIN_BOUNCES = 16;

/** Chain lightning arcs through enemies and active storm coils with decaying proc coefficients. */
export function chainLightning(
  host: DamageSystem,
  world: World,
  startX: number,
  startY: number,
  startZ: number,
  excludeId: number,
  damage: number,
  bounces: number,
  parentProcCoeff = 1,
  parentCritTier = 0,
  itemProcId?: string,
): void {
  let cx = startX;
  let cy = startY;
  let cz = startZ;
  let lastId = excludeId;

  const maxSteps = Math.min(MAX_CHAIN_BOUNCES, bounces);
  host.chainHitIds[0] = excludeId;
  let hitCount = 1;
  let coilHitCount = 0;
  // Each hop is a child proc of the last (parent x own, then x0.85 per jump):
  // a deep cascade fizzles out on its own instead of needing a hard bounce ban.
  let hopCoeff = childProcCoeff(parentProcCoeff, SOURCE_PROC_COEFF.chain_lightning);

  for (let b = 0; b < maxSteps; b++) {
    if (!canProc(hopCoeff)) break;
    const count = world.spatialHash.queryRadius(cx, cy, 210, world.queryScratch);
    let best: Enemy | null = null;
    let bestDSq = Number.POSITIVE_INFINITY;
    for (let i = 0; i < count; i++) {
      const cand = world.queryScratch[i]!;
      if (cand.state !== 'alive' || cand.spawnDelay > 0 || cand.id === lastId) continue;
      let seen = false;
      for (let h = 0; h < hitCount; h++) {
        if (host.chainHitIds[h] === cand.id) {
          seen = true;
          break;
        }
      }
      if (seen) continue;
      const dx = cand.x - cx;
      const dy = cand.y - cy;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDSq) {
        bestDSq = dSq;
        best = cand;
      }
    }

    // Check active Lightning Rod Storm Coils within bounce range (250px)
    let bestCoil: StormCoil | null = null;
    let bestCoilDSq = 250 * 250;
    if (host.onCoilArc && world.activeStormCoilCount > 0) {
      for (let ci = 0; ci < world.activeStormCoilCount; ci++) {
        const coil = world.stormCoils[ci]!;
        if (!coil.active || coil.triggerCooldown > 0) continue;
        let seenCoil = false;
        for (let h = 0; h < coilHitCount; h++) {
          if (host.chainCoilIds[h] === coil.id) {
            seenCoil = true;
            break;
          }
        }
        if (seenCoil) continue;
        const dx = coil.x - cx;
        const dy = coil.y - cy;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestCoilDSq) {
          bestCoilDSq = dSq;
          bestCoil = coil;
        }
      }
    }

    if (bestCoil && (!best || bestCoilDSq <= bestDSq)) {
      if (coilHitCount < host.chainCoilIds.length) {
        host.chainCoilIds[coilHitCount++] = bestCoil.id;
      }
      host.onCoilArc!(world, bestCoil, cx, cy, cz, hopCoeff, parentCritTier);
      cx = bestCoil.x;
      cy = bestCoil.y;
      cz = 48;
      lastId = -1;
      hopCoeff *= CHAIN_HOP_DECAY;
      continue;
    }

    if (!best) break;
    if (hitCount < host.chainHitIds.length) {
      host.chainHitIds[hitCount++] = best.id;
    }

    world.spawnLightningBolt(cx, cy, cz, best.x, best.y, best.z + 24, 0x7dd3fc, 0.18);
    world.spawnRingParticle(best.x, best.y, best.z + 20, 6, 30, 0x7dd3fc, 0.16, true);
    world.spawnParticleBurst(best.x, best.y, best.z + 24, 5, 0xe0f2fe, 75, 220, 1.8, 3.8, 0.1, 0.22, 80, 'spark', true);

    host.applyDamage(
      world,
      applyDamagePolicyInto(host.chainReq, 'secondaryEffect', {
        source: 'chain_lightning',
        target: best,
        baseDamage: damage,
        dirX: best.x - cx,
        dirY: best.y - cy,
        forceCritDisplay: true,
        color: 0x7dd3fc,
        procCoeff: hopCoeff,
        inheritedCritTier: parentCritTier || undefined,
      }),
    );

    if (itemProcId) host.hooks.notifyItemProc(world, best, itemProcId, hopCoeff, parentCritTier);
    cx = best.x;
    cy = best.y;
    cz = best.z + 24;
    lastId = best.id;
    hopCoeff *= CHAIN_HOP_DECAY;
  }
  if (hitCount > 1) world.events.push('chain_arc', startX, startY, startZ, 0, 0, hitCount - 1, 0x7dd3fc);
}
