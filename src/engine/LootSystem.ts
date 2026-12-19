import { getKillThresholdForChestIndex, rollChestRarity } from '../data/items';
import { xpToNextLevel, type World } from './World';

export { xpToNextLevel };

export const GEM_MERGE_THRESHOLD = 140;
const GEM_GRAVITY = 560;
const GEM_PICKUP_RADIUS = 28;
const CHEST_PICKUP_RADIUS = 44;

export function spawnXpGem(
  world: World,
  x: number,
  y: number,
  value: number,
): void {
  const gem = world.acquireGem();
  if (!gem) return;

  const angle = Math.random() * Math.PI * 2;
  const speed = 55 + Math.random() * 85;
  gem.x = x;
  gem.y = y;
  gem.z = 12;
  gem.vx = Math.cos(angle) * speed;
  gem.vy = Math.sin(angle) * speed;
  gem.vz = 120 + Math.random() * 90;
  gem.value = value;
  gem.tier = value >= 20 ? 3 : value >= 8 ? 2 : value >= 4 ? 1 : 0;
  gem.bobPhase = Math.random() * Math.PI * 2;
}

export function spawnChest(
  world: World,
  x: number,
  y: number,
  source: 'kill_threshold' | 'elite' | 'shrine',
): void {
  const rarity = rollChestRarity(source, world.elapsedSeconds / 60);
  const boundX = world.map.halfWidth - 90;
  const boundY = world.map.halfHeight - 90;
  const cx = Math.max(-boundX, Math.min(boundX, x));
  const cy = Math.max(-boundY, Math.min(boundY, y));
  const chest = world.acquireChest(cx, cy, rarity, source);
  if (!chest) return;

  const color = rarity === 'legendary' ? 0xfbbf24 : rarity === 'rare' ? 0x38bdf8 : 0x94a3b8;
  world.spawnRingParticle(cx, cy, 12, 16, 86, color, 0.42, true);
  world.spawnParticleBurst(cx, cy, 24, 14, color, 70, 220, 2.5, 5.5, 0.25, 0.55, 140, 'spark', true);
  world.events.push('chest_spawn', cx, cy, 24, 0, 0, rarity === 'legendary' ? 3 : rarity === 'rare' ? 2 : 1, color);
}

/**
 * Checks whether player's kill count crossed the next kill-threshold chest milestone.
 * Spawns the chest in a visible ring around the player so it feels rewarding to grab.
 */
export function checkKillThresholdChest(world: World): void {
  while (world.kills >= world.nextChestKills) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 160 + Math.random() * 110;
    const tx = world.player.x + Math.cos(angle) * dist;
    const ty = world.player.y + Math.sin(angle) * dist;
    spawnChest(world, tx, ty, 'kill_threshold');

    world.prevChestKills = world.nextChestKills;
    world.chestThresholdIndex++;
    world.nextChestKills = getKillThresholdForChestIndex(world.chestThresholdIndex);
  }
}

/**
 * When active xpGems exceeds threshold (140), merge the two oldest unmagnetized
 * gems outside the player's magnet radius into one higher-tier gem.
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
      if (!g.active || g.magnetized) continue;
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

    gA.x = (gA.x + gB.x) * 0.5;
    gA.y = (gA.y + gB.y) * 0.5;
    gA.value += gB.value;
    gA.tier = gA.value >= 24 ? 3 : gA.value >= 10 ? 2 : gA.value >= 4 ? 1 : Math.min(3, gA.tier + 1);
    gA.spawnOrder = world.nextGemOrder++;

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
    const chestPickRSq = CHEST_PICKUP_RADIUS * CHEST_PICKUP_RADIUS;

    if (world.activeGemCount > GEM_MERGE_THRESHOLD) {
      mergeExcessGems(world, GEM_MERGE_THRESHOLD);
    }

    const boundX = world.map.halfWidth - 24;
    const boundY = world.map.halfHeight - 24;

    // 1) World Chests (physics bounce + pickup -> Item modal)
    let ci = 0;
    while (ci < world.activeChestCount) {
      const c = world.chests[ci]!;
      c.bobPhase += dt * 3.6;

      if (c.z > 0 || c.vz > 0) {
        c.vz -= GEM_GRAVITY * dt;
        c.z += c.vz * dt;
        if (c.z <= 0) {
          c.z = 0;
          if (Math.abs(c.vz) > 85) {
            c.vz = -c.vz * 0.34;
            const col = c.rarity === 'legendary' ? 0xfbbf24 : c.rarity === 'rare' ? 0x38bdf8 : 0x94a3b8;
            world.spawnRingParticle(c.x, c.y, 4, 8, 42, col, 0.25, true);
          } else {
            c.vz = 0;
          }
        }
      }

      const drag = Math.pow(0.06, dt);
      c.vx *= drag;
      c.vy *= drag;
      c.x = Math.max(-boundX, Math.min(boundX, c.x + c.vx * dt));
      c.y = Math.max(-boundY, Math.min(boundY, c.y + c.vy * dt));

      const dx = p.x - c.x;
      const dy = p.y - c.y;
      if (dx * dx + dy * dy <= chestPickRSq && c.z < 46) {
        const col = c.rarity === 'legendary' ? 0xfbbf24 : c.rarity === 'rare' ? 0x38bdf8 : 0x94a3b8;
        p.pendingChests.push(c.rarity);
        world.addScreenFlash(col, 0.26);
        world.spawnRingParticle(p.x, p.y, 14, 18, 108, col, 0.42, true);
        world.spawnParticleBurst(p.x, p.y, 24, 18, col, 90, 280, 2.5, 5.5, 0.25, 0.55, 160, 'spark', true);
        world.events.push('chest_open', p.x, p.y, 24, 0, 0, c.rarity === 'legendary' ? 3 : c.rarity === 'rare' ? 2 : 1, col);
        world.releaseChest(ci);
        continue;
      }
      ci++;
    }

    // 2) XP Gems
    let i = 0;
    while (i < world.activeGemCount) {
      const g = world.xpGems[i]!;
      g.bobPhase += dt * 4.5;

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
        p.xp += g.value;
        world.events.push('gem_pickup', g.x, g.y, 10, 0, 0, g.value, 0x38bdf8);
        world.spawnParticleBurst(g.x, g.y, 12, 3, g.tier >= 2 ? 0xfbbf24 : 0x38bdf8, 40, 100, 1.5, 3, 0.12, 0.24, 40, 'spark', true);

        while (p.xp >= p.xpToNext) {
          p.xp -= p.xpToNext;
          p.level++;
          p.xpToNext = xpToNextLevel(p.level);
          p.pendingLevelUps++;
          // Award 1 Skill Point every 2 levels (levels 2, 4, 6, 8...)
          if (p.level % 2 === 0) {
            p.skillPoints++;
          }
          // Small heal pulse on level up feels rewarding
          p.hp = Math.min(p.maxHp, p.hp + 10);
          world.addScreenFlash(0x38bdf8, 0.2);
          world.spawnRingParticle(p.x, p.y, 12, 20, 120, 0x38bdf8, 0.44, true);
          world.events.push('level_up', p.x, p.y, 24, 0, 0, 1, 0x38bdf8);
        }

        world.releaseGem(i);
        continue;
      }

      i++;
    }
  }
}
