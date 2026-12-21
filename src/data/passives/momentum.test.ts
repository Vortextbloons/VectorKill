import { describe, expect, it } from 'vitest';
import { getCharacterConfig } from '../characters';
import type { PassiveParams, PlayerState } from '../types';
import { momentumPassive } from './momentum';
import type { PassiveContext } from './types';

function makeCtx(): PassiveContext {
  const passive = getCharacterConfig('kensei').passive;
  const player = {
    momentum: 0,
    dashTimer: 0,
    passiveOverdriveTimer: 0,
  } as unknown as PlayerState;
  const params = {
    buildTime: passive.buildTime,
    decayTime: passive.decayTime,
    overdriveSustainDuration: 0,
  } as unknown as PassiveParams;
  return { player, params, markStatsDirty: () => {} };
}

describe('Momentum passive upkeep', () => {
  it('takes 2.5s of movement to fill Momentum and drains it in 1.0s standing still', () => {
    const ctx = makeCtx();

    momentumPassive.onUpdate!(ctx, 1, 1.25);
    expect(ctx.player.momentum).toBeCloseTo(0.5, 5);
    momentumPassive.onUpdate!(ctx, 1, 1.25);
    expect(ctx.player.momentum).toBe(1);

    momentumPassive.onUpdate!(ctx, 0, 0.5);
    expect(ctx.player.momentum).toBeCloseTo(0.5, 5);
    momentumPassive.onUpdate!(ctx, 0, 0.5);
    expect(ctx.player.momentum).toBe(0);
  });

  it('still builds Momentum while dashing with no movement input', () => {
    const ctx = makeCtx();
    ctx.player.momentum = 0.5;
    ctx.player.dashTimer = 0.1;

    momentumPassive.onUpdate!(ctx, 0, 0.5);
    expect(ctx.player.momentum).toBeCloseTo(0.7, 5);
  });
});
