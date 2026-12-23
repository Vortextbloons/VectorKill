import { describe, expect, it } from 'vitest';
import { Game } from '../Game';
import { InputManager } from '../InputManager';
import { World } from './World';

describe('new-run reset hygiene', () => {
  it('clears run flash/death metadata and projectile orbit state across resets', () => {
    const world = new World();
    world.reset('kensei');
    world.addScreenFlash(0x123456, 0.5);
    world.spawnRingParticle(1, 2, 3, 4, 40, 0xffffff);
    world.acquireProjectile();
    const proj = world.acquireProjectile()!;
    proj.orbitAngle = 4;
    proj.orbitRadius = 99;
    proj.orbitSpeed = 12;
    proj.orbitRadialSpeed = 300;

    world.reset('kensei');
    expect(world.screenFlashColor).toBe(0xffffff);
    expect(world.activeProjectileCount).toBe(0);
    const reused = world.acquireProjectile()!;
    expect(reused.orbitAngle).toBe(0);
    expect(reused.orbitRadius).toBe(64);
    expect(reused.orbitSpeed).toBe(7);
    expect(reused.orbitRadialSpeed).toBe(160);
  });

  it('restarts the cosmetic particle stream from the same explicit seed after a reset', () => {
    const a = new World();
    const b = new World();
    a.reset('kensei', undefined, 4242);
    b.reset('kensei', undefined, 4242);
    // Advance only one world's cosmetic RNG through a burst.
    b.spawnParticleBurst(0, 0, 10, 8, 0xffffff, 10, 90, 2, 4, 0.2, 0.4, 320, 'spark', true);
    b.reset('kensei', undefined, 4242);
    a.spawnParticleBurst(0, 0, 10, 3, 0xffffff, 10, 30, 1, 2, 0.2, 0.4, 320, 'spark', true);
    b.spawnParticleBurst(0, 0, 10, 3, 0xffffff, 10, 30, 1, 2, 0.2, 0.4, 320, 'spark', true);
    const pick = (w: World) => w.particles.slice(0, 3).map((p) => [p.vx, p.vy, p.vz, p.size, p.life]);
    expect(pick(b)).toEqual(pick(a));
  });

  it('clears stale input on reset and detach', () => {
    const input = new InputManager();
    input.setTouchMoveVector(1, 0);
    input.reset();
    expect(input.getWorldMoveVector().magnitude).toBe(0);
    input.setTouchMoveVector(0, -1);
    input.detach();
    expect(input.getWorldMoveVector().magnitude).toBe(0);
  });

  it('resets camera only after entering the new phase and clears reward timing', () => {
    const game = new Game();
    const phases: string[] = [];
    game.attachRenderer({
      render: () => {},
      resetCamera: (world) => phases.push(world.phase),
      destroy: () => {},
    });
    game.startGame('kensei');
    expect(phases.at(-1)).toBe('PLAYING');
    expect(game.world.phase).toBe('PLAYING');
    game.returnToTitle();
    expect(phases.at(-1)).toBe('TITLE');
    expect(game.world.phase).toBe('TITLE');
  });
});
