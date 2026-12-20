const levels = [
  { resolution: 0.85, particles: 200, numbers: 35, trail: 3 },
  { resolution: 1.15, particles: 450, numbers: 70, trail: 5 },
  { resolution: 2, particles: 900, numbers: 120, trail: 8 },
] as const;

export class RenderQuality {
  private level = 2;
  private ceiling = 2;
  private elapsed = 0;
  private frames = 0;
  private fastSeconds = 0;
  private slowSeconds = 0;

  get current() { return levels[this.level]!; }
  get resolution() { return Math.min(window.devicePixelRatio || 1, this.current.resolution); }
  get bloom() { return this.level === 2; }

  init(touch: boolean): void {
    this.level = this.ceiling = touch ? 1 : 2;
  }

  sample(dt: number): boolean {
    this.elapsed += dt;
    this.frames++;
    if (this.elapsed < 1) return false;
    const ms = 1000 * this.elapsed / this.frames;
    this.elapsed = this.frames = 0;
    // Require sustained headroom before restoring detail to avoid repeated resizes.
    this.slowSeconds = ms > 22 ? this.slowSeconds + 1 : 0;
    this.fastSeconds = ms < 18 ? this.fastSeconds + 1 : 0;
    if (this.level > 0 && (this.slowSeconds >= 2 || ms > 32)) this.level--;
    else if (this.level < this.ceiling && this.fastSeconds >= 10) this.level++;
    else return false;
    this.slowSeconds = this.fastSeconds = 0;
    return true;
  }
}
