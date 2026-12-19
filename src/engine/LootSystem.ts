import { xpToNextLevel, type World } from './World';

export { xpToNextLevel };

export const GEM_MERGE_THRESHOLD = 140;
const GEM_GRAVITY = 560;
const GEM_PICKUP_RADIUS = 28;

export function spawnXpGem(
  world: World,
  x: number,
  y: number,
  value: number,
  isChest = false,
): void {
  const gem = world.acquireGem();
  if (!gem) return;

  const angle = Math.random() * Math.PI * 2;
  const speed = isChest ? 60 : 55 + Math.random() * 85;
  gem.x = x;
  gem.y = y;
  gem.z = 12;
  gem.vx = Math.cos(angle) * speed;
  gem.vy = Math.sin(angle) * speed;
  gem.vz = isChest ? 230 : 120 + Math.random() * 90;
  gem.value = value;
  gem.tier = isChest ? 5 : value >= 20 ? 3 : value >= 8 ? 2 : value >= 4 ? 1 : 0;
  gem.bobPhase = Math.random() * Math.PI * 2;
  gem.isChest = isChest;
}

/**
 * When active xpGems exceeds threshold (140), merge the two oldest unmagnetized
 * non-chest gems outside the player's magnet radius into one higher-tier gem.
 * Preserves exact combined XP value.
 */
export function mergeExcessGems(world: World, threshold = GEM_MERGE_THRESHOLD): number {
  let merges = 0;
  const px = world.player.x;
  const py = world.player.y;
  const magSq = world.player.magnetRadius * world.player.magnetRadius;

  while (world.activeGemCount > threshold) {
    let idxA = -1;
    let orderA = Number.POSITIVE_INFINITY;
    let idxB = -1;
    let orderB = Number.POSITIVE_INFINITY;

    for (let i = 0; i < world.activeGemCount; i++) {
      const g = world.xpGems[i]!;
      if (!g.active || g.isChest || g.magnetized) continue;
      const dx = g.x - px;
      const dy = g.y - py;
      if (dx * dx + dy * dy <= magSq) continue;

      if (g.spawnOrder < orderA) {
        idxB = idxA;
        orderB = orderA;
        idxA = i;
        orderA = g.spawnOrder;
      } else if (g.spawnOrder < orderB) {
        idxB = i;
        orderB = g.spawnOrder;
      }
    }

    if (idxA === -1 || idxB === -1) break;

    const gA = world.xpGems[idxA]!;
    const gB = world.xpGems[idxB]!;

    // Keep slot A, fold B's value into A, average position
    gA.x = (gA.x + gB.x) * 0.5;
    gA.y = (gA.y + gB.y) * 0.5;
    gA.value += gB.value;
    gA.tier = gA.value >= 24 ? 3 : gA.value >= 10 ? 2 : gA.value >= 4 ? 1 : Math.min(3, gA.tier + 1);
    gA.spawnOrder = world.nextGemOrder++;

    // Release B safely (swap-with-last)
    world.releaseGem(idxB);
    merges++;
  }

  return merges;
}

export class LootSystem {
  update(world: World, dt: number): void {
    const p = world.player;
    const magR = p.magnetRadius;
    const magRSq = magR * magR;
    const pickRSq = GEM_PICKUP_RADIUS * GEM_PICKUP_RADIUS;

    if (world.activeGemCount > GEM_MERGE_THRESHOLD) {
      mergeExcessGems(world, GEM_MERGE_THRESHOLD);
    }

    const boundX = world.map.halfWidth - 24;
    const boundY = world.map.halfHeight - 24;

    let i = 0;
    while (i < world.activeGemCount) {
      const g = world.xpGems[i]!;
      g.bobPhase += dt * 4.5;

      // Ground bounce on initial drop
      if (g.z > 0 || g.vz > 0) {
        g.vz -= GEM_GRAVITY * dt;
        g.z += g.vz * dt;
        if (g.z <= 0) {
          g.z = 0;
          if (Math.abs(g.vz) > 70) {
            g.vz = -g.vz * 0.38;
          } else {
            g.vz = 0;
          }
        }
      }

      const dx = p.x - g.x;
      const dy = p.y - g.y;
      const distSq = dx * dx + dy * dy;

      if (distSq <= magRSq) {
        g.magnetized = true;
      }

      if (g.magnetized) {
        const dist = Math.sqrt(Math.max(0.001, distSq));
        const pullSpeed = Math.max(420, p.moveSpeed * 2.15);
        const nx = dx / dist;
        const ny = dy / dist;
        g.vx += (nx * pullSpeed - g.vx) * (1 - Math.exp(-14 * dt));
        g.vy += (ny * pullSpeed - g.vy) * (1 - Math.exp(-14 * dt));
      } else {
        const drag = Math.pow(0.08, dt);
        g.vx *= drag;
        g.vy *= drag;
      }

      g.x = Math.max(-boundX, Math.min(boundX, g.x + g.vx * dt));
      g.y = Math.max(-boundY, Math.min(boundY, g.y + g.vy * dt));

      if (distSq <= pickRSq) {
        if (g.isChest) {
          p.pendingMutationChests++;
          world.addScreenFlash(0xfbbf24, 0.24);
          world.spawnRingParticle(p.x, p.y, 14, 18, 96, 0xfbbf24, 0.38, true);
          world.spawnParticleBurst(p.x, p.y, 20, 14, 0xfef08a, 90, 260, 2, 5, 0.25, 0.55, 160, 'spark', true);
          world.events.push('level_up', p.x, p.y, 20, 0, 0, 2, 0xfbbf24);
        } else {
          p.xp += g.value;
          world.events.push('gem_pickup', g.x, g.y, 10, 0, 0, g.value, 0x38bdf8);
          world.spawnParticleBurst(g.x, g.y, 12, 3, g.tier >= 2 ? 0xfbbf24 : 0x38bdf8, 40, 100, 1.5, 3, 0.12, 0.24, 40, 'spark', true);

          while (p.xp >= p.xpToNext) {
            p.xp -= p.xpToNext;
            p.level++;
            p.xpToNext = xpToNextLevel(p.level);
            p.pendingLevelUps++;
            // Small heal pulse on level up feels rewarding
            p.hp = Math.min(p.maxHp, p.hp + 8);
            world.addScreenFlash(0x38bdf8, 0.18);
            world.spawnRingParticle(p.x, p.y, 12, 20, 118, 0x38bdf8, 0.42, true);
            world.events.push('level_up', p.x, p.y, 24, 0, 0, 1, 0x38bdf8);
          }
        }

        world.releaseGem(i);
        continue;
      }

      i++;
    }
  }
}
