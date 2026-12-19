import type { Enemy } from '../../data/types';
import type { World } from '../world/World';

export class StatusEffectSystem {
  applyBleed(
    enemy: Enemy,
    dps: number,
    duration: number,
    maxStacks = 5,
    stackBonus = 0.35,
  ): void {
    enemy.bleedStacks = Math.min(maxStacks, enemy.bleedStacks + 1);
    enemy.bleedDps = Math.max(enemy.bleedDps, dps * (1 + (enemy.bleedStacks - 1) * stackBonus));
    enemy.bleedTimer = Math.max(enemy.bleedTimer, duration);
    if (enemy.bleedTickTimer <= 0) enemy.bleedTickTimer = 0.5;
  }

  markEnemy(enemy: Enemy, duration: number): void {
    enemy.markedTimer = Math.max(enemy.markedTimer, duration);
  }

  applySlow(enemy: Enemy, duration: number): void {
    enemy.slowTimer = Math.max(enemy.slowTimer, duration);
  }

  applyBurn(enemy: Enemy, dps: number, duration: number): void {
    enemy.burnDps = Math.max(enemy.burnDps, dps);
    enemy.burnTimer = Math.max(enemy.burnTimer, duration);
    if (enemy.burnTickTimer <= 0) enemy.burnTickTimer = 0.5;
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
      enemy.burnTimer = Math.max(0, enemy.burnTimer - dt);
      enemy.burnTickTimer -= dt;
      if (enemy.burnTickTimer <= 0) {
        enemy.burnTickTimer = 0.5;
        const fDmg = Math.max(2, Math.round(enemy.burnDps * 0.5));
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
      if (enemy.burnTimer === 0) {
        enemy.burnDps = 0;
      }
    }

    if (enemy.bleedTimer > 0 && enemy.state === 'alive') {
      enemy.bleedTimer = Math.max(0, enemy.bleedTimer - dt);
      enemy.bleedTickTimer -= dt;
      if (enemy.bleedTickTimer <= 0) {
        enemy.bleedTickTimer = 0.5;
        const bDmg = Math.max(2, Math.round(enemy.bleedDps * 0.5));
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
      }
      if (enemy.bleedTimer === 0) {
        enemy.bleedStacks = 0;
        enemy.bleedDps = 0;
      }
    }
  }
}
