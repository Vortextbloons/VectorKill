import type { Enemy } from '../../data/types';
import type { World } from '../world/World';

/** Burn gains +15% damage per stack (bleed's per-stack bonus comes from its source and is higher). */
export const BURN_STACK_BONUS = 0.15;

const TICK_INTERVAL = 0.5;

/** Adds one burn stack: stacks are unbounded, share one duration, and every application refreshes it. */
export function applyBurnStack(enemy: Enemy, dps: number, duration: number): void {
  enemy.burnStacks++;
  enemy.burnDps = Math.max(enemy.burnDps, dps);
  enemy.burnTimer = duration;
  if (enemy.burnTickTimer <= 0) enemy.burnTickTimer = TICK_INTERVAL;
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

  applySlow(enemy: Enemy, duration: number): void {
    enemy.slowTimer = Math.max(enemy.slowTimer, duration);
  }

  applyBurn(enemy: Enemy, dps: number, duration: number): void {
    applyBurnStack(enemy, dps, duration);
  }

  tickEnemyStatuses(
    world: World,
    enemy: Enemy,
    dt: number,
    onBleedTick: (enemy: Enemy, dmg: number) => void,
  ): void {
    if (enemy.markedTimer > 0) enemy.markedTimer = Math.max(0, enemy.markedTimer - dt);
    if (enemy.slowTimer > 0) enemy.slowTimer = Math.max(0, enemy.slowTimer - dt);

    if (enemy.burnTimer > 0 && enemy.state === 'alive') {
      enemy.burnTimer -= dt;
      enemy.burnTickTimer -= dt;
      if (enemy.burnTickTimer <= 0) {
        enemy.burnTickTimer = TICK_INTERVAL;
        const stacks = Math.max(1, enemy.burnStacks);
        const aggDps = enemy.burnDps * (1 + (stacks - 1) * BURN_STACK_BONUS);
        const fDmg = Math.max(2, Math.round(aggDps * 0.5));
        world.spawnParticleBurst(
          enemy.x,
          enemy.y,
          enemy.z + 24,
          2,
          0xf97316,
          20,
          65,
          1.8,
          3.5,
          0.16,
          0.32,
          -40,
          'ember',
          true,
        );
        onBleedTick(enemy, fDmg);
      }
      if (enemy.burnTimer <= 0) {
        enemy.burnTimer = 0;
        enemy.burnDps = 0;
        enemy.burnStacks = 0;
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
  }
}
