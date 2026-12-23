import type { World } from '../../world/World';
import { applySlowEffect } from '../StatusEffectSystem';
/** Shatter-Quench (cryo_sink): on kill, cool Heat by 10% and restore 4 shield (+2 per extra rank). */
export function handleCryoSinkKill(world: World): void {
  const p = world.player;
  const stacks = world.getMutationStacks('cryo_sink');
  if (stacks <= 0 || !p.thermalActive) return;
  const prevHeat = p.thermalHeat ?? 0;
  p.thermalHeat = Math.max(0, prevHeat - 10);
  p.shieldMax = Math.max(p.shieldMax, 30);
  p.shieldHp = Math.min(p.shieldMax, p.shieldHp + 4 + (stacks - 1) * 2);
  checkCryoThresholdCross(world, prevHeat, p.thermalHeat);
}

/** Shatter-Quench threshold crossing downward past 75% or 40%: chilling crystal snap wave + freeze shots! */
export function checkCryoThresholdCross(world: World, prevHeat: number, nextHeat: number): void {
  if (world.getMutationStacks('cryo_sink') <= 0) return;
  const crossedHigh = prevHeat >= 75 && nextHeat < 75;
  const crossedMid = prevHeat >= 40 && nextHeat < 40;
  if (!crossedHigh && !crossedMid) return;
  const p = world.player;
  const rad = 185;
  const cnt = world.spatialHash.queryRadius(p.x, p.y, rad, world.queryScratch);
  for (let i = 0; i < cnt; i++) {
    const e = world.queryScratch[i]!;
    if (e.state !== 'alive') continue;
    applySlowEffect(e, 2.5, 0.5);
  }
  for (let i = 0; i < world.activeEnemyProjectileCount; i++) {
    const ep = world.enemyProjectiles[i]!;
    if (Math.hypot(ep.x - p.x, ep.y - p.y) <= rad * 1.15) {
      ep.stallTimer = Math.max(ep.stallTimer, 1.5);
    }
  }
  world.spawnRingParticle(p.x, p.y, 20, 14, rad, 0x67e8f9, 0.34, true);
  world.spawnParticleBurst(p.x, p.y, 22, 14, 0xa5f3fc, 80, 260, 2, 4.5, 0.16, 0.34, 40, 'shard', true);
  world.events.push('cryo_snap_wave', p.x, p.y, 22, 0, 0, 1, 0x67e8f9);
}
