const levels = [
  { resolution: 0.85, particles: 200, numbers: 35, trail: 3 },
  { resolution: 1.15, particles: 450, numbers: 70, trail: 5 },
  { resolution: 2, particles: 900, numbers: 120, trail: 8 },
] as const;

export class RenderQuality {
  private level = 1;
  private ceiling = 2;
  private elapsed = 0;
  private frames = 0;
  private fastSeconds = 0;

  get current() { return levels[this.level]!; }
  get resolution() { return Math.min(window.devicePixelRatio || 1, this.current.resolution); }
  get bloom() { return this.level === 2; }
  /** Current tier index (0 low, 1 balanced, 2 ultra); additive accessor for tier-change side effects. */
  get tier() { return this.level; }

  init(touch: boolean): void {
    // Balanced startup everywhere; touch caps below ultra so bloom/high resolution never engage on mobile.
    this.level = 1;
    this.ceiling = touch ? 1 : 2;
    this.elapsed = this.frames = this.fastSeconds = 0;
  }

  sample(dt: number): boolean {
    this.elapsed += dt;
    this.frames++;
    if (this.elapsed < 1) return false;
    const ms = 1000 * this.elapsed / this.frames;
    this.elapsed = this.frames = 0;
    this.fastSeconds = ms < 18 ? this.fastSeconds + 1 : 0;
    // Faster demotion: one averaged slow second (>20ms across the whole window) drops a tier right away.
    if (this.level > 0 && ms > 20) this.level--;
    // Sustained recovery: promotion needs a long fast streak so resizes do not oscillate under load spikes.
    else if (this.level < this.ceiling && this.fastSeconds >= 8) this.level++;
    else return false;
    this.fastSeconds = 0;
    return true;
  }
}
