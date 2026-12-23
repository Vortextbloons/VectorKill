import type { WeaponWorld } from '../../../engine/world/WorldPorts';

/** Prism Parry sweep window: erases nearby enemy shots, refunds SPACE and restores shield. */
export function sweepPrismParry(world: WeaponWorld, radius: number, shield: number): void {
  const p = world.player;
  const rSq = radius * radius;
  let idx = 0;
  while (idx < world.activeEnemyProjectileCount) {
    const ep = world.enemyProjectiles[idx]!;
    const dx = ep.x - p.x;
    const dy = ep.y - p.y;
    if (dx * dx + dy * dy <= rSq) {
      world.spawnRingParticle(ep.x, ep.y, ep.z, 4, 28, 0x22d3ee, 0.18, true);
      world.spawnParticleBurst(ep.x, ep.y, ep.z, 6, 0xe0f2fe, 60, 180, 1.5, 3.2, 0.1, 0.22, 60, 'shard', true);
      world.events.pushOnce('prism_parry', ep.x, ep.y, ep.z);
      world.releaseEnemyProjectile(idx);
      const ab0 = p.abilities[0];
      if (ab0 && ab0.charges < ab0.maxCharges) {
        ab0.cooldownLeft = Math.max(0.05, ab0.cooldownLeft - 0.4);
      }
      if (p.shieldMax > 0) {
        p.shieldHp = Math.min(p.shieldMax, p.shieldHp + shield);
      } else {
        p.temporaryShield = Math.min(35, p.temporaryShield + shield);
        world.recomputeStats();
        p.shieldHp = Math.min(p.shieldMax, p.shieldHp + shield);
      }
      continue;
    }
    idx++;
  }
}
