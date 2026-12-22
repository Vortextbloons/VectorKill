import type { DamageSource } from '../../data/types';
import type { Enemy } from '../../data/types';

export const GRAVITY_Z = 720;

export interface PhysicsCallbacks {
  onMoveHooks?: (dt: number, moveMagnitude: number) => void;
  onDashStep?: (x: number, y: number, dirX: number, dirY: number, isFinish: boolean) => void;
  onChargeStep?: (dt: number, progress: number, isRelease: boolean) => void;
  onEnemyDamage?: (
    enemy: Enemy,
    baseDamage: number,
    dirX: number,
    dirY: number,
    source: DamageSource,
    isWallSlam?: boolean,
    procCoeff?: number,
    critTier?: number,
  ) => void;
  onLandingAoe?: (enemy: Enemy) => void;
  onSkyImpact?: (enemy: Enemy, damage: number) => void;
  onTickStatuses?: (enemy: Enemy, dt: number) => void;
  onWildfireDashRefresh?: (x: number, y: number, excludeId: number) => void;
  onRicochetShockwave?: (x: number, y: number, excludeId: number, procCoeff?: number, critTier?: number) => void;
  /** Brittle shatter: slowed/pinned enemy slammed hard into an obstacle or foe. */
  onBrittleShatter?: (x: number, y: number, procCoeff?: number, critTier?: number) => void;
  onPrismLensDamage?: (enemy: Enemy, damage: number, dirX: number, dirY: number, kbXY: number, kbZ: number) => void;
}
