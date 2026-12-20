import type { WeaponCollisionContext } from '../../data/weaponBehavior';
import type { BrazierState, Enemy, PillarState } from '../../data/types';
import type { ObstacleWorldPort, WeaponWorld } from '../world/WorldPorts';

const BOUNCE_RESTITUTION = 0.45;
const WALL_SLAM_SPEED_THRESHOLD = 210;
const WALL_SLAM_BONUS_DAMAGE = 22;

const collisionCtxScratch: WeaponCollisionContext = {
  world: null!,
  enemy: null!,
  other: null,
  dx: 0,
  dy: 0,
  pillar: undefined,
};

export function notifyWeaponCollision(
  world: WeaponWorld,
  enemy: Enemy,
  other: Enemy | null,
  dx: number,
  dy: number,
  pillar?: PillarState,
): void {
  const onCollision = world.weaponBehavior.onCollision;
  if (!onCollision) return;
  collisionCtxScratch.world = world;
  collisionCtxScratch.enemy = enemy;
  collisionCtxScratch.other = other;
  collisionCtxScratch.dx = dx;
  collisionCtxScratch.dy = dy;
  collisionCtxScratch.pillar = pillar;
  onCollision.call(world.weaponBehavior, collisionCtxScratch);
}

export function damageBrazier(
  world: ObstacleWorldPort,
  brazier: BrazierState,
  amount: number,
  dirX: number,
  dirY: number,
  fuse = 0.22,
): void {
  if (brazier.destroyed || brazier.ignited) return;
  brazier.hp -= amount;
  brazier.hitFlashTimer = 0.06;
  world.spawnParticleBurst(
    brazier.x,
    brazier.y,
    30,
    5,
    0xf97316,
    70,
    180,
    2,
    4.5,
    0.16,
    0.34,
    260,
    'spark',
    true,
  );
  if (brazier.hp <= 0) {
    brazier.hp = 0;
    brazier.ignited = true;
    brazier.igniteTimer = fuse;
    world.spawnTelegraph(
      brazier.x,
      brazier.y,
      brazier.blastRadius,
      brazier.igniteTimer,
      0xf97316,
      'brazier_blast',
    );
    world.events.push('pillar_hit', brazier.x, brazier.y, 32, dirX, dirY, amount, 0xf97316);
  }
}

export function damagePillar(
  world: ObstacleWorldPort,
  pillar: PillarState,
  amount: number,
  dirX: number,
  dirY: number,
): void {
  if (pillar.destroyed) return;
  pillar.hp -= amount;
  pillar.hitFlashTimer = 0.05;
  pillar.shakeTimer = 0.14;
  world.events.push('pillar_hit', pillar.x, pillar.y, 48, dirX, dirY, amount, 0x94a3b8);
  world.spawnParticleBurst(
    pillar.x + dirX * pillar.radius * 0.6,
    pillar.y + dirY * pillar.radius * 0.6,
    42,
    5,
    0x64748b,
    90,
    220,
    3,
    6,
    0.2,
    0.42,
    520,
    'shard',
    false,
  );

  if (pillar.hp <= 0) {
    pillar.hp = 0;
    pillar.destroyed = true;
    world.pillarsBroken++;
    world.addShake(11, dirX, dirY);
    world.addHitStop(0.025);
    world.events.push('pillar_break', pillar.x, pillar.y, 50, dirX, dirY, 1, 0xfbbf24);
    world.spawnDecal(pillar.x, pillar.y, pillar.radius * 1.65, world.map.palette.rubble, 'rubble', 999, 0.72);
    world.spawnRingParticle(pillar.x, pillar.y, 8, pillar.radius * 0.6, pillar.radius * 2.8, 0xfbbf24, 0.34, true);
    world.spawnParticleBurst(
      pillar.x,
      pillar.y,
      46,
      20,
      0x94a3b8,
      140,
      360,
      4,
      10,
      0.35,
      0.75,
      640,
      'shard',
      false,
    );
    world.spawnParticleBurst(
      pillar.x,
      pillar.y,
      24,
      12,
      0xf59e0b,
      90,
      260,
      2,
      5,
      0.22,
      0.45,
      240,
      'spark',
      true,
    );
  }
}
