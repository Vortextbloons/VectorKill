export interface MoveVector {
  x: number;
  y: number;
  magnitude: number;
}

/**
 * Maps screen-space input (WASD/Arrows/Gamepad) into isometric ground-plane world direction
 * so pressing Up moves visually straight up on screen, Right moves visually straight right.
 */
/** Screen-space deadzone for the touch stick (fraction of full deflection). */
export const TOUCH_STICK_DEADZONE = 0.12;

export class InputManager {
  private readonly keys = new Set<string>();
  private readonly moveOut: MoveVector = { x: 0, y: 0, magnitude: 0 };
  // Virtual touch stick in screen space, fed by the HUD joystick (already deadzone-shaped).
  private touchX = 0;
  private touchY = 0;
  // Benchmark autopilot move vector (screen space); cleared on reset/finish.
  private autoX = 0;
  private autoY = 0;
  private readonly keydownHandler: (e: KeyboardEvent) => void;
  private readonly keyupHandler: (e: KeyboardEvent) => void;
  private readonly blurHandler: () => void;

  private onPauseToggle?: () => void;
  private onChoiceKey?: (index: number) => void;
  private onAbilityKey?: (slot: 0 | 1) => void;
  private onSkillTreeToggle?: () => void;
  private onCharacterSheetToggle?: () => void;
  private onUserGesture?: () => void;

  constructor(callbacks?: {
    onPauseToggle?: () => void;
    onChoiceKey?: (index: number) => void;
    onAbilityKey?: (slot: 0 | 1) => void;
    onSkillTreeToggle?: () => void;
    onCharacterSheetToggle?: () => void;
    onUserGesture?: () => void;
  }) {
    this.onPauseToggle = callbacks?.onPauseToggle;
    this.onChoiceKey = callbacks?.onChoiceKey;
    this.onAbilityKey = callbacks?.onAbilityKey;
    this.onSkillTreeToggle = callbacks?.onSkillTreeToggle;
    this.onCharacterSheetToggle = callbacks?.onCharacterSheetToggle;
    this.onUserGesture = callbacks?.onUserGesture;

    this.keydownHandler = (e: KeyboardEvent) => {
      this.onUserGesture?.();

      const code = e.code;
      if (
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space' ||
        code === 'Tab'
      ) {
        e.preventDefault();
      }

      if (!e.repeat) {
        if (code === 'Escape' || code === 'KeyP') {
          this.onPauseToggle?.();
          return;
        }
        if (code === 'KeyT' || code === 'Tab') {
          this.onSkillTreeToggle?.();
          return;
        }
        if (code === 'KeyC') {
          this.onCharacterSheetToggle?.();
          return;
        }
        if (code === 'Space') {
          this.onAbilityKey?.(0);
        }
        if (code === 'KeyE' || code === 'ShiftLeft' || code === 'ShiftRight') {
          this.onAbilityKey?.(1);
        }
        if (code === 'Digit1' || code === 'Numpad1') this.onChoiceKey?.(0);
        if (code === 'Digit2' || code === 'Numpad2') this.onChoiceKey?.(1);
        if (code === 'Digit3' || code === 'Numpad3') this.onChoiceKey?.(2);
      }

      this.keys.add(code);
    };

    this.keyupHandler = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    this.blurHandler = () => {
      this.keys.clear();
      this.touchX = 0;
      this.touchY = 0;
    };
  }

  attach(): void {
    if (typeof window === 'undefined') return;
    window.addEventListener('keydown', this.keydownHandler, { passive: false });
    window.addEventListener('keyup', this.keyupHandler);
    window.addEventListener('blur', this.blurHandler);
  }

  /** Drops held movement input so a new round never starts moving on stale keys/touch. */
  reset(): void {
    this.keys.clear();
    this.touchX = 0;
    this.touchY = 0;
    this.autoX = 0;
    this.autoY = 0;
  }

  /** Scripted screen-space move vector for the benchmark autopilot (bypasses user gesture unlock). */
  setAutomatedMove(screenX: number, screenY: number): void {
    this.autoX = screenX;
    this.autoY = screenY;
  }

  detach(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.keydownHandler);
      window.removeEventListener('keyup', this.keyupHandler);
      window.removeEventListener('blur', this.blurHandler);
    }
    this.reset();
  }

  /**
   * Feed the virtual touch stick (screen-space, x right / y down, magnitude 0..1).
   * Takes precedence over keyboard/gamepad while deflected so thumb input never
   * fights a stray key; releasing to (0, 0) hands control straight back.
   */
  setTouchMoveVector(x: number, y: number): void {
    this.onUserGesture?.();
    const len = Math.hypot(x, y);
    if (len < TOUCH_STICK_DEADZONE || len < 0.001) {
      this.touchX = 0;
      this.touchY = 0;
      return;
    }
    // Radial deadzone rescale: [deadzone, 1] maps onto [0, 1] so small thumb
    // deflections start from zero speed instead of jumping to deadzone speed.
    const mag = Math.min(1, (len - TOUCH_STICK_DEADZONE) / (1 - TOUCH_STICK_DEADZONE));
    this.touchX = (x / len) * mag;
    this.touchY = (y / len) * mag;
  }

  /**
   * Returns normalized isometric world-plane movement vector.
   * Screen right = (+1, -1) / sqrt(2); screen down = (+1, +1) / sqrt(2).
   */
  getWorldMoveVector(): MoveVector {
    let sx = 0;
    let sy = 0;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) sx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) sx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) sy -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) sy += 1;

    // Benchmark autopilot wins, then the virtual touch stick while the thumb is down,
    // then keyboard; gamepad is the fallback when all are idle.
    if (this.autoX !== 0 || this.autoY !== 0) {
      sx = this.autoX;
      sy = this.autoY;
    } else if (this.touchX !== 0 || this.touchY !== 0) {
      sx = this.touchX;
      sy = this.touchY;
    } else if (sx === 0 && sy === 0 && typeof navigator !== 'undefined' && navigator.getGamepads) {
      const pads = navigator.getGamepads();
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i];
        if (!pad) continue;
        const ax = pad.axes[0] ?? 0;
        const ay = pad.axes[1] ?? 0;
        const dead = 0.18;
        if (Math.hypot(ax, ay) > dead) {
          sx = ax;
          sy = ay;
          break;
        }
      }
    }

    const sLen = Math.hypot(sx, sy);
    if (sLen < 0.001) {
      this.moveOut.x = 0;
      this.moveOut.y = 0;
      this.moveOut.magnitude = 0;
      return this.moveOut;
    }

    const nsx = sx / sLen;
    const nsy = sy / sLen;
    const mag = Math.min(1, sLen);

    // Rotate screen vector into iso world axes: wx = nsx + nsy, wy = nsy - nsx
    const wx = nsx + nsy;
    const wy = nsy - nsx;
    const wLen = Math.hypot(wx, wy);

    this.moveOut.x = (wx / wLen) * mag;
    this.moveOut.y = (wy / wLen) * mag;
    this.moveOut.magnitude = mag;
    return this.moveOut;
  }
}
