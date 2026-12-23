import { resolveRenderHz, type RenderCadenceHz } from '../engine/GameTiming';

const levels = [
  { resolution: 0.85, particles: 200, numbers: 35, trail: 3 },
  { resolution: 1.15, particles: 450, numbers: 70, trail: 5 },
  { resolution: 2, particles: 900, numbers: 120, trail: 8 },
] as const;

// Budgets scale with the requested render interval so intentional 30Hz render
// is not treated as a slow 60Hz frame. Promotion stays anchored to the 60Hz
// fast budget so throttled headroom cannot drive promote/demote churn.
const SLOW_AVG_RATIO = 1.2; // >20ms at 60Hz, >40ms at 30Hz
const FAST_AVG_MS = 18;
const TAIL_FRAME_RATIO = 1.75; // >29.2ms at 60Hz, >58.3ms at 30Hz
const SEVERE_FRAME_RATIO = 3; // single-frame >50ms at 60Hz, >100ms at 30Hz
const TAIL_FRAME_FRACTION_DENOM = 20; // >=5% of window frames above tail frame budget
const WINDOW_EPSILON = 1e-9;

export class RenderQuality {
  private level = 1;
  private ceiling = 2;
  private elapsed = 0;
  private frames = 0;
  private fastSeconds = 0;
  private tailFrames = 0;
  private maxFrameMs = 0;
  private cadenceHz: RenderCadenceHz = 60;

  get current() { return levels[this.level]!; }
  get resolution() { return Math.min(window.devicePixelRatio || 1, this.current.resolution); }
  get bloom() { return this.level === 2; }
  /** Current tier index (0 low, 1 balanced, 2 ultra); additive accessor for tier-change side effects. */
  get tier() { return this.level; }

  init(touch: boolean): void {
    // Balanced startup everywhere; touch caps below ultra so bloom/high resolution never engage on mobile.
    this.level = 1;
    this.ceiling = touch ? 1 : 2;
    this.fastSeconds = 0;
    this.cadenceHz = resolveRenderHz();
    this.resetWindow();
  }

  private resetWindow(): void {
    this.elapsed = 0;
    this.frames = 0;
    this.tailFrames = 0;
    this.maxFrameMs = 0;
  }

  sample(dt: number): boolean {
    if (!(dt > 0) || !Number.isFinite(dt)) return false;
    const expectedMs = 1000 / this.cadenceHz;
    const frameMs = dt * 1000;
    if (frameMs > expectedMs * TAIL_FRAME_RATIO) this.tailFrames++;
    if (frameMs > this.maxFrameMs) this.maxFrameMs = frameMs;
    this.elapsed += dt;
    this.frames++;
    if (this.elapsed < 1 - WINDOW_EPSILON) return false;
    const ms = 1000 * this.elapsed / this.frames;
    const tailShare = this.tailFrames * TAIL_FRAME_FRACTION_DENOM >= this.frames;
    const badTail = tailShare || this.maxFrameMs > expectedMs * SEVERE_FRAME_RATIO;
    const slowAvg = ms > expectedMs * SLOW_AVG_RATIO;
    this.resetWindow();
    this.fastSeconds = !badTail && ms < FAST_AVG_MS ? this.fastSeconds + 1 : 0;
    // Faster demotion: one averaged slow second or a severe latency tail drops a tier right away.
    if (this.level > 0 && (slowAvg || badTail)) this.level--;
    // Sustained recovery: promotion needs a long fast streak so resizes do not oscillate under load spikes.
    else if (this.level < this.ceiling && this.fastSeconds >= 8) this.level++;
    else return false;
    this.fastSeconds = 0;
    return true;
  }
}
