import type { MoveVector } from './InputManager';
import type { World } from './world/World';
import type { PhysicsCallbacks } from './physics/types';
import { updatePlayer as updatePlayerPhysics } from './physics/PlayerPhysics';
import { updateEnemies as updateEnemiesPhysics } from './physics/EnemyPhysics';
import { updateParticlesAndEffects as updateEffectsPhysics } from './physics/EffectsPhysics';

export { GRAVITY_Z } from './physics/types';
export type { PhysicsCallbacks } from './physics/types';
export { damageBrazier, damagePillar } from './physics/WorldObstacles';

/**
 * Compatibility facade over the split physics modules:
 * player motor, enemy collision/movement, obstacles, and effects.
 */
export class PhysicsSystem {
  updatePlayer(world: World, move: MoveVector, dt: number, callbacks?: PhysicsCallbacks): void {
    updatePlayerPhysics(world, move, dt, callbacks);
  }

  updateEnemies(world: World, dt: number, callbacks: PhysicsCallbacks): void {
    updateEnemiesPhysics(world, dt, callbacks);
  }

  updateParticlesAndEffects(world: World, dt: number): void {
    updateEffectsPhysics(world, dt);
  }
}
