import { describe, expect, it } from 'vitest';
import { InputManager, TOUCH_STICK_DEADZONE } from './InputManager';

describe('virtual touch stick', () => {
  it('maps screen-right deflection to the isometric screen-right world direction', () => {
    const input = new InputManager();
    input.setTouchMoveVector(1, 0);
    const move = input.getWorldMoveVector();
    // Screen right = world (+1, -1) / sqrt(2) so the stickman runs visually right.
    expect(move.x).toBeCloseTo(Math.SQRT1_2);
    expect(move.y).toBeCloseTo(-Math.SQRT1_2);
    expect(move.magnitude).toBeCloseTo(1);
  });

  it('maps screen-down deflection to the isometric screen-down world direction', () => {
    const input = new InputManager();
    input.setTouchMoveVector(0, 1);
    const move = input.getWorldMoveVector();
    expect(move.x).toBeCloseTo(Math.SQRT1_2);
    expect(move.y).toBeCloseTo(Math.SQRT1_2);
  });

  it('rescales analog magnitude past the deadzone and clamps over-deflection', () => {
    const input = new InputManager();
    input.setTouchMoveVector(0.5, 0);
    // Radial rescale maps [0.12, 1] onto [0, 1]: (0.5 - 0.12) / 0.88.
    expect(input.getWorldMoveVector().magnitude).toBeCloseTo((0.5 - TOUCH_STICK_DEADZONE) / (1 - TOUCH_STICK_DEADZONE));

    input.setTouchMoveVector(1, 0);
    expect(input.getWorldMoveVector().magnitude).toBeCloseTo(1);

    input.setTouchMoveVector(3, 4);
    expect(input.getWorldMoveVector().magnitude).toBeCloseTo(1);
  });

  it('treats sub-deadzone nudges as no movement', () => {
    const input = new InputManager();
    input.setTouchMoveVector(TOUCH_STICK_DEADZONE / 2, 0);
    const move = input.getWorldMoveVector();
    expect(move.magnitude).toBe(0);
    expect(move.x).toBe(0);
    expect(move.y).toBe(0);
  });

  it('release to zero and detach both clear movement', () => {
    const input = new InputManager();
    input.setTouchMoveVector(0, -1);
    expect(input.getWorldMoveVector().magnitude).toBeGreaterThan(0);

    input.setTouchMoveVector(0, 0);
    expect(input.getWorldMoveVector().magnitude).toBe(0);

    input.setTouchMoveVector(1, 0);
    input.detach(); // no listeners attached in tests; detach must still reset state
    expect(input.getWorldMoveVector().magnitude).toBe(0);
  });
});
