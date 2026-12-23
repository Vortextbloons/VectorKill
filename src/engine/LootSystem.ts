import { BLOOD_OVERCHARGE_MAX_STACKS, GEM_COLORS, getChestOpenDuration, rollChestRarity } from '../data/items';
import { getPassiveBehavior } from '../data/passives';
import { hasRemainingSkillTreeCapacity } from '../data/skillTrees';
import { grantsMutation, grantsSkillPoint, xpToNextLevel, type World } from './world/World';

export { grantsMutation, grantsSkillPoint, xpToNextLevel };

export const GEM_MERGE_THRESHOLD = 140;
const GEM_GRAVITY = 560;
const GEM_PICKUP_RADIUS = 28;
const BLOOD_ORB_PICKUP_RADIUS = 34;
const CHEST_PICKUP_RADIUS = 44;
// Every level-up mends this fraction of the player's max HP.
export const LEVEL_UP_HEAL_FRACTION = 0.2;

export function spawnXpGem(world: World, x: number, y: number, value: number, merged = false): void {
  const gem = world.acquireGem();
  if (!gem) return;

  const rng = world.rng.loot;
  const angle = rng.next() * Math.PI * 2;
  const speed = 55 + rng.next() * 85;
  gem.x = x;
  gem.y = y;
  gem.z = 12;
  gem.vx = Math.cos(angle) * speed;
  gem.vy = Math.sin(angle) * speed;
  gem.vz = 120 + rng.next() * 90;
  gem.value = value;
  gem.merged = merged;
  gem.tier = value >= 20 ? 3 : value >= 8 ? 2 : value >= 4 ? 1 : 0;
  gem.bobPhase = rng.next() * Math.PI * 2;
}

export function spawnChest(world: World, x: number, y: number, source: 'kill_threshold' | 'elite' | 'shrine'): void {
  const rarity = world.relics.rarity(
    world,
    rollChestRarity(source, world.elapsedSeconds / 60, world.rng.loot.next),
    x,
    y,
  );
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
    const rng = world.rng.loot;
    const angle = rng.next() * Math.PI * 2;
    const dist = 160 + rng.next() * 110;
    const tx = world.player.x + Math.cos(angle) * dist;
    const ty = world.player.y + Math.sin(angle) * dist;
    spawnChest(world, tx, ty, 'kill_threshold');

    world.prevChestKills = world.nextChestKills;
    world.chestThresholdIndex++;
    world.nextChestKills = world.travel.chestGoal(world);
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
    gA.merged = true;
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
    if (world.kills >= world.nextChestKills) checkKillThresholdChest(world);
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

      // Opening chests are locked to their cinematic; Game ticks them outside the sim step.
      if (c.state === 'opening') {
        ci++;
        continue;
      }

      const dx = p.x - c.x;
      const dy = p.y - c.y;
      if (dx * dx + dy * dy <= chestPickRSq && c.z < 46 && p.hp > 0 && !world.getOpeningChest()) {
        // Touching a chest starts its opening cinematic instead of instantly revealing loot.
        const col = c.rarity === 'legendary' ? 0xfbbf24 : c.rarity === 'rare' ? 0x38bdf8 : 0x94a3b8;
        c.state = 'opening';
        c.openingTimer = 0;
        c.openingDuration = getChestOpenDuration(c.rarity);
        c.openStage = 0;
        c.fxTimer = 0;
        c.vx = 0;
        c.vy = 0;
        c.vz = 0;
        world.events.push(
          'chest_rattle',
          c.x,
          c.y,
          24,
          0,
          0,
          c.rarity === 'legendary' ? 3 : c.rarity === 'rare' ? 2 : 1,
          col,
        );
        world.spawnRingParticle(c.x, c.y, 10, 10, 54, col, 0.3, true);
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

      const cranePickup =
        world.travel.crane > 0 && Math.hypot(g.x - world.travel.craneX, g.y - world.travel.craneY) <= 140;
      if (distSq <= magRSq || world.travel.vacuum > 0) {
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

      if (distSq <= pickRSq || cranePickup) {
        world.travel.collect(world);
        let baseXp = g.value;
        const xpGainHooks = world.statResolver.itemHookBuckets.xpGain.hooks;
        for (let hi = 0; hi < xpGainHooks.length; hi++) {
          const entry = xpGainHooks[hi]!;
          baseXp = entry.def.modifyXpGain?.(baseXp, entry.stacks) ?? baseXp;
        }
        const xpGain = world.relics.collect(world, baseXp, g.merged, g.magnetized);
        p.xp += xpGain;
        const color = GEM_COLORS[g.tier]!;
        world.events.push('gem_pickup', g.x, g.y, 10, 0, 0, xpGain, color);
        world.spawnParticleBurst(g.x, g.y, 12, 3 + g.tier, color, 40, 100, 1.5, 3, 0.12, 0.24, 40, 'spark', true);
        if (g.tier >= 2) world.spawnRingParticle(p.x, p.y, 14, 8, 18 + g.tier * 8, color, 0.23, true);

        while (p.xp >= p.xpToNext) {
          p.xp -= p.xpToNext;
          p.level++;
          world.relics.level(world);
          p.xpToNext = xpToNextLevel(p.level);
          // Alternate rewards so no level pops both modals: even levels grant a mutation,
          // odd levels grant a skill point (falling back to a mutation rank-up once the tree is full).
          if (grantsSkillPoint(p.level)) {
            if (hasRemainingSkillTreeCapacity(world.character.id, p.skillRanks, p.skillPoints)) {
              p.skillPoints++;
              world.events.push('skill_point', p.x, p.y, 56, 0, 0, 1, 0xfbbf24);
            } else {
              p.pendingLevelUps++;
            }
          } else if (grantsMutation(p.level)) {
            p.pendingLevelUps++;
          }
          // Passive level-up perk (e.g. Furnace Pressure: +5 max HP) lands before the mend,
          // so the 20% heal is calculated on the grown max HP.
          const maxHpBefore = p.maxHp;
          getPassiveBehavior(world.character.passive.id).onLevelUp?.({
            player: p,
            params: world.passiveParams,
            markStatsDirty: () => world.recomputeStats(),
          });
          const gainedMaxHp = p.maxHp - maxHpBefore;
          if (gainedMaxHp > 0) {
            const accent = world.character.passive.accentColor;
            world.spawnRingParticle(p.x, p.y, 14, 18, 64, accent, 0.36, true);
            world.spawnParticleBurst(p.x, p.y, 20, 8, accent, 40, 130, 1.8, 3.4, 0.14, 0.3, 60, 'ember', true);
            world.events.push('vitality', p.x, p.y, 40, 0, 0, gainedMaxHp, accent);
          }
          // Level-up mend: 20% of max HP, shown as a floating heal number.
          const healed = world.healPlayer(Math.max(1, Math.round(p.maxHp * LEVEL_UP_HEAL_FRACTION)));
          if (healed > 0) {
            world.acquireDamageNumber(p.x, p.y, 56, healed, false, false, true);
          }
          world.addScreenFlash(0x38bdf8, 0.2);
          world.spawnRingParticle(p.x, p.y, 12, 20, 120, 0x38bdf8, 0.44, true);
          world.events.push('level_up', p.x, p.y, 24, 0, 0, 1, 0x38bdf8);
        }

        world.releaseGem(i);
        continue;
      }

      i++;
    }

    // 3) Blood Orbs (Blood Tether: heal 5 HP on pickup, or overcharge next attack at full HP up to 3 stacks)
    const orbMagRSq = magR * 0.72 * (magR * 0.72);
    const orbPickRSq = BLOOD_ORB_PICKUP_RADIUS * BLOOD_ORB_PICKUP_RADIUS;
    let oi = 0;
    while (oi < world.activeBloodOrbCount) {
      const orb = world.bloodOrbs[oi]!;
      orb.life -= dt;
      orb.bobPhase += dt * 5.2;
      if (orb.life <= 0) {
        world.releaseBloodOrb(oi);
        continue;
      }

      if (orb.z > 0 || orb.vz > 0) {
        orb.vz -= GEM_GRAVITY * dt;
        orb.z += orb.vz * dt;
        if (orb.z <= 0) {
          orb.z = 0;
          if (Math.abs(orb.vz) > 75) {
            orb.vz = -orb.vz * 0.36;
          } else {
            orb.vz = 0;
          }
        }
      }

      const dx = p.x - orb.x;
      const dy = p.y - orb.y;
      const distSq = dx * dx + dy * dy;
      if (distSq <= orbMagRSq) orb.magnetized = true;

      if (orb.magnetized) {
        const dist = Math.sqrt(Math.max(0.001, distSq));
        const pullSpeed = Math.max(400, p.moveSpeed * 2.0);
        orb.vx += ((dx / dist) * pullSpeed - orb.vx) * (1 - Math.exp(-13 * dt));
        orb.vy += ((dy / dist) * pullSpeed - orb.vy) * (1 - Math.exp(-13 * dt));
      } else {
        const drag = Math.pow(0.08, dt);
        orb.vx *= drag;
        orb.vy *= drag;
      }

      orb.x = Math.max(-boundX, Math.min(boundX, orb.x + orb.vx * dt));
      orb.y = Math.max(-boundY, Math.min(boundY, orb.y + orb.vy * dt));

      if (distSq <= orbPickRSq) {
        if (p.hp < p.maxHp) {
          const healed = world.healPlayer(orb.healAmount);
          world.spawnRingParticle(p.x, p.y, 18, 12, 44, 0x4ade80, 0.25, true);
          world.spawnParticleBurst(p.x, p.y, 20, 6, 0xf43f5e, 50, 140, 1.8, 3.6, 0.14, 0.28, 60, 'ember', true);
          world.events.push('blood_orb_heal', p.x, p.y, 22, 0, 0, orb.healAmount, 0x4ade80);
          if (healed > 0) {
            world.acquireDamageNumber(p.x, p.y, 54, healed, false, false, true);
          }
        } else {
          let bloodCap = BLOOD_OVERCHARGE_MAX_STACKS;
          const capHooks = world.statResolver.itemHookBuckets.bloodOverchargeCap.hooks;
          for (let hi = 0; hi < capHooks.length; hi++) {
            const entry = capHooks[hi]!;
            bloodCap = entry.def.modifyBloodOverchargeCap?.(bloodCap, entry.stacks) ?? bloodCap;
          }
          p.bloodOverchargeStacks = Math.min(bloodCap, p.bloodOverchargeStacks + 1);
          world.spawnRingParticle(p.x, p.y, 20, 10, 48 + p.bloodOverchargeStacks * 8, 0xf43f5e, 0.28, true);
          world.spawnLightningBolt(orb.x, orb.y, orb.z + 10, p.x, p.y, 24, 0xfb7185, 0.14);
          world.spawnParticleBurst(p.x, p.y, 24, 8, 0xf43f5e, 60, 180, 2, 4.2, 0.15, 0.3, -40, 'ember', true);
          world.events.push('blood_orb_overcharge', p.x, p.y, 24, 0, 0, p.bloodOverchargeStacks, 0xf43f5e);
        }
        world.releaseBloodOrb(oi);
        continue;
      }

      oi++;
    }
  }

  /** Player hurry-up (Space / screen tap): jumps the opening cinematic a third of the way along. */
  hurryChestOpening(world: World): void {
    const c = world.getOpeningChest();
    if (!c) return;
    c.openingTimer = Math.min(c.openingDuration, c.openingTimer + c.openingDuration * 0.34);
  }

  /**
   * Advances the in-world chest opening cinematic (rattle -> charge -> crack -> burst).
   * Returns true on the burst frame, once the chest is released and its rarity is queued.
   */
  updateChestOpening(world: World, dt: number): boolean {
    const c = world.getOpeningChest();
    if (!c) return false;

    c.openingTimer += dt;
    const progress = Math.min(1, c.openingTimer / Math.max(0.01, c.openingDuration));
    const tier = c.rarity === 'legendary' ? 3 : c.rarity === 'rare' ? 2 : 1;
    const col = c.rarity === 'legendary' ? 0xfbbf24 : c.rarity === 'rare' ? 0x38bdf8 : 0x94a3b8;

    // Settle any leftover bounce and hurry the bob as energy builds.
    c.z *= Math.exp(-8 * dt);
    if (c.z < 0.5) c.z = 0;
    c.bobPhase += dt * (3.6 + progress * 11);

    // Staged beats: latch rattle, rising charge, lid crack.
    if (c.openStage === 0 && progress >= 0.22) {
      c.openStage = 1;
      world.events.push('chest_rattle', c.x, c.y, 24, 0, 0, tier, col);
      world.spawnRingParticle(c.x, c.y, 8, 8, 48, col, 0.28, true);
      world.spawnParticleBurst(c.x, c.y, 20, 6, col, 40, 130, 2, 4, 0.16, 0.34, 120, 'spark', true);
      world.addShake(2.5, 0, 1);
    } else if (c.openStage === 1 && progress >= 0.5) {
      c.openStage = 2;
      world.events.push('chest_charge', c.x, c.y, 24, 0, 0, tier, col);
      world.spawnRingParticle(c.x, c.y, 10, 42, 78, col, 0.36, true);
      world.addShake(4, 0, 1);
    } else if (c.openStage === 2 && progress >= 0.78) {
      c.openStage = 3;
      world.events.push('chest_rattle', c.x, c.y, 24, 0, 0, tier, col);
      world.spawnParticleBurst(c.x, c.y, 26, 10, col, 70, 200, 2.5, 5, 0.2, 0.42, 160, 'spark', true);
      world.addScreenFlash(col, 0.14);
      world.addShake(5, 0, 1);
    }

    // Light motes spiral up the beam while the seal decides to break.
    c.fxTimer -= dt;
    if (c.fxTimer <= 0 && progress < 1) {
      c.fxTimer = 0.055;
      world.spawnParticleBurst(c.x, c.y, 14, 1, col, 8, 34, 2, 4, 0.5, 0.9, -70, 'ember', true);
    }

    if (progress < 1) return false;

    // Burst: flash, shockwave rings, rising sparks — contents stay hidden behind the modal seal.
    const cx = c.x;
    const cy = c.y;
    const rarity = c.rarity;
    world.relics.chestOpened(world);
    world.player.pendingChests.push(rarity);
    world.addScreenFlash(col, rarity === 'legendary' ? 0.5 : 0.38);
    world.addShake(rarity === 'legendary' ? 10 : 6.5, 0, 1);
    world.spawnRingParticle(cx, cy, 12, 14, 118, col, 0.44, true);
    world.spawnRingParticle(cx, cy, 10, 6, 62, 0xffffff, 0.3, true);
    world.spawnParticleBurst(cx, cy, 22, 26, col, 90, 300, 2.5, 5.5, 0.3, 0.62, 170, 'spark', true);
    world.spawnParticleBurst(cx, cy, 16, 14, 0xffffff, 40, 150, 2, 4, 0.4, 0.8, -50, 'ember', true);
    world.events.push('chest_open', cx, cy, 24, 0, 0, tier, col);

    for (let i = 0; i < world.activeChestCount; i++) {
      if (world.chests[i] === c) {
        world.releaseChest(i);
        break;
      }
    }
    return true;
  }
}
