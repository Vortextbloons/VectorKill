import {
  BURN_DURATION,
  CATALYST_BASE_DMG_MULT,
  CATALYST_BASE_RADIUS,
  CATALYST_COOLDOWN,
  CATALYST_MIN_CONDITIONS,
  CATALYST_STACK_DMG_MULT,
  CATALYST_STACK_RADIUS,
  WILDFIRE_SPREAD_BONUS_RANGE,
  WILDFIRE_SPREAD_STACK_RANGE,
} from '../../data/items';
import type { Enemy } from '../../data/types';
import { RUIN_BRAND_MAX_JUMPS } from '../../data/mutations';
import { isAirborne } from '../../data/procScaling';
import { countStatusConditions, enemyHasStatus } from '../../data/statusEffects';
import type { World } from '../world/World';

/** Burn gains +8% damage per stack (bleed's per-stack bonus comes from its source and is higher). */
export const BURN_STACK_BONUS = 0.08;

const TICK_INTERVAL = 0.5;

export const BASE_SLOW_STRENGTH = 0.3;
export const TETHER_PIN_MAX_STACKS = 5;
export const TETHER_PIN_SLOW_PER_STACK = 0.10;
export const TETHER_PIN_STORE_RATIO = 0.25;
/** War Drummer / Warbanner rally buff: movement, damage and attack tempo. */
export const RALLY_SPEED_MULT = 1.42;
export const RALLY_DAMAGE_MULT = 1.18;
export const RALLY_HASTE_MULT = 1.35;

/** Effective movement slow fraction (0..0.85): strongest active slow. */
export function getEnemySlowFraction(enemy: Enemy): number {
  const generic = enemy.slowTimer > 0 ? Math.max(BASE_SLOW_STRENGTH, enemy.slowStrength) : 0;
  const pin = Math.min(8, Math.max(0, enemy.pinStacks)) * TETHER_PIN_SLOW_PER_STACK;
  return Math.min(0.85, Math.max(generic, pin, enemy.weakenPower * 0.1));
}

export function outgoingDamage(enemy: Enemy): number {
  return enemy.damage * (1 - enemy.weakenPower * 0.1) * (enemy.rallyTimer > 0 ? RALLY_DAMAGE_MULT : 1);
}

/** True while the point lies inside any active Nullifier field. */
export function isInsideNullField(world: World, x: number, y: number): boolean {
  for (let i = 0; i < world.activeTelegraphCount; i++) {
    const tg = world.telegraphs[i]!;
    if (!tg.active || tg.kind !== 'null_field') continue;
    const dx = x - tg.x;
    const dy = y - tg.y;
    if (dx * dx + dy * dy <= tg.radius * tg.radius) return true;
  }
  return false;
}

/**
 * Remaining/total lifetime of the Nullifier field containing the point (the one
 * expiring last when fields overlap). Writes into `out` and returns true when the
 * point is suppressed; callers reuse a scratch object to stay allocation-free.
 */
export function getNullFieldRemaining(
  world: World, x: number, y: number, out: { remaining: number; duration: number },
): boolean {
  let found = false;
  let bestRemaining = 0;
  let bestDuration = 0;
  for (let i = 0; i < world.activeTelegraphCount; i++) {
    const tg = world.telegraphs[i]!;
    if (!tg.active || tg.kind !== 'null_field') continue;
    const dx = x - tg.x;
    const dy = y - tg.y;
    if (dx * dx + dy * dy > tg.radius * tg.radius) continue;
    const remaining = Math.max(0, tg.duration - tg.timer);
    if (!found || remaining > bestRemaining) {
      found = true;
      bestRemaining = remaining;
      bestDuration = tg.duration;
    }
  }
  if (found) {
    out.remaining = bestRemaining;
    out.duration = bestDuration;
  }
  return found;
}

export const NULL_FIELD_MOVE_MULT = 0.62;
export const NULL_FIELD_COOLDOWN_MULT = 0.15;
export const CHILL_MOVE_MULT = 0.6;

export function applySlowEffect(enemy: Enemy, duration: number, strength = BASE_SLOW_STRENGTH): void {
  if (duration <= 0) return;
  const prevStrength = enemy.slowTimer > 0 ? enemy.slowStrength : 0;
  enemy.slowTimer = Math.max(enemy.slowTimer, duration);
  enemy.slowStrength = Math.max(BASE_SLOW_STRENGTH, prevStrength, strength);
}

export function getAggregateBurnDps(enemy: Enemy): number {
  const stacks = Math.max(1, enemy.burnStacks);
  return enemy.burnDps * (1 + (stacks - 1) * BURN_STACK_BONUS);
}

/** Cinder Cadence scales burn tick cadence with weapon attack speed (baseline 1 attack/s = 0.5s ticks). */
export function getBurnTickInterval(world: World): number {
  if (!world.skillMechanics.cinderCadence) return TICK_INTERVAL;
  const stats = world.computedWeaponStats;
  const attacksPerSec = 1 / Math.max(0.04, stats.cooldown);
  const rankBonus = 1 + 0.5 * Math.max(0, world.skillMechanics.cinderCadenceRank - 1);
  const haste = Math.max(0.5, attacksPerSec * rankBonus);
  return Math.max(0.08, Math.min(TICK_INTERVAL, TICK_INTERVAL / haste));
}

/** Adds one burn stack: stacks are unbounded, share one duration, and every application refreshes it. */
export function applyBurnStack(enemy: Enemy, dps: number, duration: number): void {
  enemy.burnStacks++;
  enemy.burnDps = Math.max(enemy.burnDps, dps);
  enemy.burnTimer = duration;
  if (enemy.burnTickTimer <= 0) enemy.burnTickTimer = TICK_INTERVAL;
}

/**
 * Catalyst Core spread: copies every spreadable active status from `from` onto `to`. Driven by the unified registry
 * so newly tagged effects spread without touching this function. Airborne and
 * Pin have no spread (pin damage is per-enemy stored bow damage).
 */
export function spreadStatusEffects(from: Enemy, to: Enemy, statuses: StatusEffectSystem | null): void {
  if (statuses && enemyHasStatus(from, 'bleed')) {
    statuses.applyBleed(to, Math.max(4, from.bleedBaseDps), 3.5, from.bleedStackBonus || 0.35);
  }
  if (enemyHasStatus(from, 'burn')) {
    applyBurnStack(to, Math.max(5, from.burnDps), BURN_DURATION);
  }
  if (enemyHasStatus(from, 'slow')) {
    applySlowEffect(to, Math.max(2.0, from.slowTimer), Math.max(BASE_SLOW_STRENGTH, from.slowStrength));
  }
  if (enemyHasStatus(from, 'fracture')) {
    // Fracture cap is 18 at max Deep Refraction (base 10 + 2 per rank x4).
    to.fractureMarks = Math.min(18, (to.fractureMarks ?? 0) + (from.fractureMarks ?? 0));
    to.fractureTimer = Math.max(to.fractureTimer ?? 0, from.fractureTimer ?? 0);
  }
  if (enemyHasStatus(from, 'refract')) {
    to.refractTimer = Math.max(to.refractTimer ?? 0, from.refractTimer ?? 0);
  }
  if (enemyHasStatus(from, 'weaken')) {
    to.weakenStacks = Math.max(to.weakenStacks, from.weakenStacks);
    to.weakenPower = Math.max(to.weakenPower, from.weakenPower);
    to.weakenTimer = Math.max(to.weakenTimer, from.weakenTimer);
  }
  if (enemyHasStatus(from, 'marked')) {
    to.markedTimer = Math.max(to.markedTimer, from.markedTimer);
  }
}

export class StatusEffectSystem {
  /** Adds one bleed stack with its own independent duration; stacks are unbounded (ring buffer refreshes the soonest-expiring stack when full). */
  applyBleed(enemy: Enemy, dps: number, duration: number, stackBonus = 0.35): void {
    const arr = enemy.bleedDurations;
    if (enemy.bleedStacks < arr.length) {
      arr[enemy.bleedStacks++] = duration;
    } else {
      let soonest = 0;
      for (let i = 1; i < arr.length; i++) {
        if (arr[i]! < arr[soonest]!) soonest = i;
      }
      arr[soonest] = Math.max(arr[soonest]!, duration);
    }
    enemy.bleedBaseDps = Math.max(enemy.bleedBaseDps, dps);
    enemy.bleedStackBonus = stackBonus;
    if (duration > enemy.bleedTimer) enemy.bleedTimer = duration;
    if (enemy.bleedTickTimer <= 0) enemy.bleedTickTimer = TICK_INTERVAL;
  }

  markEnemy(enemy: Enemy, duration: number): void {
    enemy.markedTimer = Math.max(enemy.markedTimer, duration);
  }

  /** Bouncing Brand: transfers Mark of Ruin to the nearest unmarked enemy behind `source`. */
  bounceMark(world: World, source: Enemy, dirX: number, dirY: number, duration: number): boolean {
    const maxJumps = RUIN_BRAND_MAX_JUMPS;
    if (source.markedJumps >= maxJumps) {
      source.markedTimer = Math.max(source.markedTimer, duration);
      return false;
    }
    const nextJump = source.markedJumps + 1;
    const len = Math.hypot(dirX, dirY) || 1;
    const nx = dirX / len;
    const ny = dirY / len;
    const cnt = world.spatialHash.queryRadius(source.x, source.y, 280, world.queryScratch);
    let best: Enemy | null = null;
    let bestDSq = Number.POSITIVE_INFINITY;
    for (let i = 0; i < cnt; i++) {
      const cand = world.queryScratch[i]!;
      if (cand.id === source.id || cand.state !== 'alive' || cand.spawnDelay > 0) continue;
      if (cand.markedTimer > 0) continue;
      const dx = cand.x - source.x;
      const dy = cand.y - source.y;
      // Prefer enemies strictly behind the struck enemy along the hit vector
      if (dx * nx + dy * ny <= 0) continue;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDSq) {
        bestDSq = dSq;
        best = cand;
      }
    }
    if (!best) {
      source.markedTimer = Math.max(source.markedTimer, duration);
      return false;
    }
    if (source.markedJumps < maxJumps) {
      source.markedTimer = 0;
      source.markedJumps = 0;
    } else {
      source.markedTimer = Math.max(source.markedTimer, duration);
    }
    best.markedTimer = Math.max(best.markedTimer, duration);
    best.markedJumps = nextJump;
    world.spawnLightningBolt(source.x, source.y, source.z + 24, best.x, best.y, best.z + 24, 0xf43f5e, 0.2);
    world.spawnRingParticle(best.x, best.y, best.z + 18, 34, 12, 0xf43f5e, 0.24, true);
    world.spawnParticleBurst(best.x, best.y, best.z + 24, 6, 0xfb7185, 55, 160, 1.8, 3.6, 0.12, 0.26, 60, 'spark', true);
    world.events.push('mark_bounce', best.x, best.y, best.z + 24, nx, ny, nextJump, 0xf43f5e);
    return true;
  }

  applySlow(enemy: Enemy, duration: number, strength = BASE_SLOW_STRENGTH): void {
    applySlowEffect(enemy, duration, strength);
  }

  applyBurn(enemy: Enemy, dps: number, duration: number): void {
    applyBurnStack(enemy, dps, duration);
  }

  /** Refreshes burn timers on all living burning enemies within `radius` (Wildfire dash/launch flare). */
  refreshNearbyBurns(
    world: World,
    x: number,
    y: number,
    radius: number,
    duration: number,
    excludeId = -1,
  ): number {
    let refreshed = 0;
    const cnt = world.spatialHash.queryRadius(x, y, radius, world.queryScratch);
    for (let i = 0; i < cnt; i++) {
      const other = world.queryScratch[i]!;
      if (other.state !== 'alive' || other.spawnDelay > 0 || other.burnTimer <= 0) continue;
      if (other.id !== excludeId) {
        other.burnTimer = Math.max(other.burnTimer, duration);
        refreshed++;
        world.spawnLightningBolt(x, y, 22, other.x, other.y, other.z + 22, 0xfb923c, 0.16);
      } else {
        other.burnTimer = Math.max(other.burnTimer, duration);
        refreshed++;
      }
      world.spawnParticleBurst(other.x, other.y, other.z + 22, 3, 0xfbbf24, 30, 100, 1.8, 3.6, 0.14, 0.3, -55, 'ember', true);
    }
    world.spawnRingParticle(x, y, 10, 16, radius, 0xf97316, 0.32, true);
    world.spawnRingParticle(x, y, 14, 10, radius * 0.62, 0xfef08a, 0.22, true);
    world.events.pushOnce('wildfire_flare', x, y, 20);
    return refreshed;
  }

  /** Counts Catalyst Core conditions active on an enemy (every ailment-tagged status in the registry, plus airborne). */
  countConditions(enemy: Enemy): number {
    return countStatusConditions(enemy);
  }

  tickEnemyStatuses(
    world: World,
    enemy: Enemy,
    dt: number,
    onBleedTick: (enemy: Enemy, dmg: number) => void,
    onCatalystFracture?: (enemy: Enemy, radius: number, damage: number) => void,
  ): void {
    if (enemy.markedTimer > 0) {
      enemy.markedTimer = Math.max(0, enemy.markedTimer - dt);
      if (enemy.markedTimer <= 0) enemy.markedJumps = 0;
    }
    if (enemy.weakenTimer > 0) {
      enemy.weakenTimer = Math.max(0, enemy.weakenTimer - dt);
      if (!enemy.weakenTimer) {
        enemy.weakenStacks = 0;
        enemy.weakenPower = 0;
      }
    }
    if (enemy.vitalityTimer > 0) enemy.vitalityTimer = Math.max(0, enemy.vitalityTimer - dt);
    if (enemy.stunTimer > 0) enemy.stunTimer = Math.max(0, enemy.stunTimer - dt);
    if (enemy.bountyTimer > 0) enemy.bountyTimer = Math.max(0, enemy.bountyTimer - dt);
    if (enemy.burnSpreadCooldown > 0) enemy.burnSpreadCooldown = Math.max(0, enemy.burnSpreadCooldown - dt);
    if (enemy.burnRefreshCooldown > 0) enemy.burnRefreshCooldown = Math.max(0, enemy.burnRefreshCooldown - dt);
    if (enemy.catalystCooldown > 0) enemy.catalystCooldown = Math.max(0, enemy.catalystCooldown - dt);
    if (enemy.chimeraProcCooldown > 0) enemy.chimeraProcCooldown = Math.max(0, enemy.chimeraProcCooldown - dt);
    if (enemy.slowTimer > 0) {
      enemy.slowTimer = Math.max(0, enemy.slowTimer - dt);
      if (enemy.slowTimer <= 0) enemy.slowStrength = 0;
    }
    if (enemy.pinTimer > 0) {
      enemy.pinTimer = Math.max(0, enemy.pinTimer - dt);
      if (enemy.pinTimer <= 0) {
        enemy.pinStacks = 0;
        enemy.pinDamage = 0;
      }
    }

    if (enemy.burnTimer > 0 && enemy.state === 'alive') {
      const cinder = world.skillMechanics.cinderCadence;
      const tickInterval = getBurnTickInterval(world);
      if (cinder && enemy.burnTickTimer > tickInterval) enemy.burnTickTimer = tickInterval;
      enemy.burnTimer -= dt;
      enemy.burnTickTimer -= dt;
      if (enemy.burnTickTimer <= 0) {
        enemy.burnTickTimer = tickInterval;
        const aggDps = getAggregateBurnDps(enemy);
        const fDmg = Math.max(2, Math.round(aggDps * tickInterval));
        world.spawnParticleBurst(
          enemy.x,
          enemy.y,
          enemy.z + 24,
          cinder ? 3 : 2,
          cinder ? 0xffb347 : 0xf97316,
          20,
          cinder ? 85 : 65,
          1.8,
          cinder ? 4.2 : 3.5,
          0.16,
          0.32,
          -40,
          'ember',
          true,
        );
        if (cinder) {
          world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 16, 4, 24, 0xf97316, 0.14, true);
          world.events.pushOnce('cinder_tick', enemy.x, enemy.y, enemy.z + 24);
        }
        onBleedTick(enemy, fDmg);
      }
      if (enemy.burnTimer <= 0) {
        enemy.burnTimer = 0;
        enemy.burnTickTimer = 0;
        enemy.burnDps = 0;
        enemy.burnStacks = 0;
      } else if (enemy.burnSpreadCooldown <= 0) {
        const wfStacks = world.getItemStacks('ashen_talisman');
        if (wfStacks > 0) {
          enemy.burnSpreadCooldown = 0.25;
          const touchPad = WILDFIRE_SPREAD_BONUS_RANGE + (wfStacks - 1) * WILDFIRE_SPREAD_STACK_RANGE;
          const queryR = enemy.radius + 36 + touchPad;
          const cnt = world.spatialHash.queryRadius(enemy.x, enemy.y, queryR, world.queryScratch);
          for (let j = 0; j < cnt; j++) {
            const other = world.queryScratch[j]!;
            if (other.id === enemy.id || other.state !== 'alive' || other.spawnDelay > 0 || other.burnTimer > 0) continue;
            const dx = other.x - enemy.x;
            const dy = other.y - enemy.y;
            const touchR = enemy.radius + other.radius + touchPad;
            if (dx * dx + dy * dy > touchR * touchR) continue;
            applyBurnStack(other, Math.max(4, enemy.burnDps * 0.85), BURN_DURATION);
            world.spawnLightningBolt(enemy.x, enemy.y, enemy.z + 20, other.x, other.y, other.z + 20, 0xf97316, 0.14);
            world.spawnParticleBurst(other.x, other.y, other.z + 22, 4, 0xfb923c, 35, 110, 1.8, 3.8, 0.14, 0.3, -45, 'ember', true);
            world.events.pushOnce('wildfire_spread', other.x, other.y, other.z + 20);
          }
        }
      }
    }

    if (enemy.bleedStacks > 0 && enemy.state === 'alive') {
      enemy.bleedTickTimer -= dt;
      if (enemy.bleedTickTimer <= 0) {
        enemy.bleedTickTimer = TICK_INTERVAL;
        // Age every stack by one tick, dropping the ones that expire (packed in place, zero allocation).
        const arr = enemy.bleedDurations;
        let write = 0;
        let maxRemaining = 0;
        for (let i = 0; i < enemy.bleedStacks; i++) {
          const remaining = arr[i]! - TICK_INTERVAL;
          if (remaining > 0) {
            arr[write++] = remaining;
            if (remaining > maxRemaining) maxRemaining = remaining;
          }
        }
        enemy.bleedStacks = write;
        enemy.bleedTimer = maxRemaining;
        if (write > 0) {
          const aggDps = enemy.bleedBaseDps * (1 + (write - 1) * enemy.bleedStackBonus);
          const bDmg = Math.max(2, Math.round(aggDps * 0.5));
          world.spawnParticleBurst(
            enemy.x,
            enemy.y,
            enemy.z + 20,
            2,
            0xef4444,
            25,
            70,
            1.5,
            3,
            0.14,
            0.28,
            220,
            'spark',
            false,
          );
          onBleedTick(enemy, bDmg);
        } else {
          enemy.bleedBaseDps = 0;
        }
      }
    }

    // Catalyst Core: enemies suffering 2+ conditions (Bleed, Burn, Slow, Airborne) Fracture!
    // Rank 3+: 3-condition enemies mega-fracture at double size; cooldown shrinks with stacks.
    if (enemy.state === 'alive' && enemy.catalystCooldown <= 0 && onCatalystFracture) {
      const catStacks = world.getItemStacks('catalyst_core');
      const conditions = this.countConditions(enemy);
      if (catStacks > 0 && conditions >= CATALYST_MIN_CONDITIONS) {
        enemy.catalystCooldown = Math.max(0.5, CATALYST_COOLDOWN - (catStacks - 1) * 0.1);
        const mega = catStacks >= 3 && conditions >= 3;
        const rad = (CATALYST_BASE_RADIUS + (catStacks - 1) * CATALYST_STACK_RADIUS) * (mega ? 2 : 1);
        const dmg = Math.max(
          28,
          Math.round(
            world.computedWeaponStats.damage *
              (CATALYST_BASE_DMG_MULT + (catStacks - 1) * CATALYST_STACK_DMG_MULT) *
              (mega ? 1.6 : 1),
          ),
        );
        onCatalystFracture(enemy, rad, dmg);
      }
    }
  }
}
