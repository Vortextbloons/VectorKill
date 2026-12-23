import type { Graphics } from 'pixi.js';

const HEADBAND_NODES = 6;
const HEADBAND_SPACING = 6.2;
const HEADBAND_DRAG = 0.87;

export class VerletHeadband {
  private readonly nx = new Float32Array(HEADBAND_NODES);
  private readonly ny = new Float32Array(HEADBAND_NODES);
  private readonly ox = new Float32Array(HEADBAND_NODES);
  private readonly oy = new Float32Array(HEADBAND_NODES);
  // Secondary shorter split tail for a flowing twin-ribbon silhouette
  private readonly bx = new Float32Array(HEADBAND_NODES - 1);
  private readonly by = new Float32Array(HEADBAND_NODES - 1);
  private readonly box = new Float32Array(HEADBAND_NODES - 1);
  private readonly boy = new Float32Array(HEADBAND_NODES - 1);
  private initialized = false;
  private windTime = 0;

  reset(anchorX: number, anchorY: number): void {
    for (let i = 0; i < HEADBAND_NODES; i++) {
      this.nx[i] = anchorX - i * HEADBAND_SPACING;
      this.ny[i] = anchorY + i * 0.6;
      this.ox[i] = this.nx[i]!;
      this.oy[i] = this.ny[i]!;
    }
    for (let i = 0; i < HEADBAND_NODES - 1; i++) {
      this.bx[i] = anchorX - i * (HEADBAND_SPACING * 0.9);
      this.by[i] = anchorY + 2 + i * 1.4;
      this.box[i] = this.bx[i]!;
      this.boy[i] = this.by[i]!;
    }
    this.initialized = true;
  }

  private stepRibbon(
    rx: Float32Array,
    ry: Float32Array,
    rox: Float32Array,
    roy: Float32Array,
    count: number,
    spacing: number,
    anchorX: number,
    anchorY: number,
    windX: number,
    windY: number,
    dt: number,
  ): void {
    rx[0] = anchorX;
    ry[0] = anchorY;
    rox[0] = anchorX;
    roy[0] = anchorY;

    const dtSq16 = dt * dt * 16;
    for (let i = 1; i < count; i++) {
      const cx = rx[i]!;
      const cy = ry[i]!;
      const vx = (cx - rox[i]!) * HEADBAND_DRAG;
      const vy = (cy - roy[i]!) * HEADBAND_DRAG;
      rox[i] = cx;
      roy[i] = cy;
      const wave = Math.sin(this.windTime * 11 - i * 0.9) * 14;
      rx[i] = cx + vx + windX * dtSq16;
      ry[i] = cy + vy + (windY + wave) * dtSq16;
    }

    // Distance constraints (3 relaxation passes)
    for (let iter = 0; iter < 3; iter++) {
      rx[0] = anchorX;
      ry[0] = anchorY;
      for (let i = 1; i < count; i++) {
        const px = rx[i - 1]!;
        const py = ry[i - 1]!;
        const cx = rx[i]!;
        const cy = ry[i]!;
        const dx = cx - px;
        const dy = cy - py;
        const dist = Math.hypot(dx, dy) || 0.001;
        const diff = (dist - spacing) / dist;
        if (i === 1) {
          rx[i] = cx - dx * diff;
          ry[i] = cy - dy * diff;
        } else {
          rx[i - 1] = px + dx * diff * 0.3;
          ry[i - 1] = py + dy * diff * 0.3;
          rx[i] = cx - dx * diff * 0.7;
          ry[i] = cy - dy * diff * 0.7;
        }
      }
    }
  }

  update(
    anchorX: number,
    anchorY: number,
    facingScreenX: number,
    velScreenX: number,
    velScreenY: number,
    dt: number,
  ): void {
    if (!this.initialized) {
      this.reset(anchorX, anchorY);
    }

    const safeDt = Math.min(0.04, Math.max(0.001, dt));
    this.windTime += safeDt;
    const windDir = facingScreenX >= 0 ? -1 : 1;
    const windX = windDir * (28 + Math.sin(this.windTime * 7.2) * 16) - velScreenX * 0.14;
    const windY = Math.cos(this.windTime * 9.5) * 10 - 2 - velScreenY * 0.1;

    this.stepRibbon(
      this.nx,
      this.ny,
      this.ox,
      this.oy,
      HEADBAND_NODES,
      HEADBAND_SPACING,
      anchorX,
      anchorY,
      windX,
      windY,
      safeDt,
    );
    this.stepRibbon(
      this.bx,
      this.by,
      this.box,
      this.boy,
      HEADBAND_NODES - 1,
      HEADBAND_SPACING * 0.88,
      anchorX,
      anchorY + 2,
      windX * 0.86,
      windY + 14,
      safeDt,
    );
  }

  private drawRibbon(
    g: Graphics,
    rx: Float32Array,
    ry: Float32Array,
    count: number,
    headScreenX: number,
    headScreenY: number,
    baseColor: number,
    tipColor: number,
    baseWidth: number,
    alpha: number,
  ): void {
    for (let i = 0; i < count - 1; i++) {
      const t = i / (count - 1);
      const width = baseWidth * (1 - t * 0.68);
      const col = i >= count - 2 ? tipColor : baseColor;
      const ax = rx[i]! - headScreenX;
      const ay = ry[i]! - headScreenY;
      const bx = rx[i + 1]! - headScreenX;
      const by = ry[i + 1]! - headScreenY;

      g.moveTo(ax, ay).lineTo(bx, by).stroke({ width, color: col, alpha, cap: 'round', join: 'round' });
    }
  }

  draw(g: Graphics, headScreenX: number, headScreenY: number, baseColor: number, tipColor: number, alpha = 0.96): void {
    this.drawRibbon(
      g,
      this.bx,
      this.by,
      HEADBAND_NODES - 1,
      headScreenX,
      headScreenY,
      baseColor,
      tipColor,
      4.1,
      alpha * 0.82,
    );
    this.drawRibbon(g, this.nx, this.ny, HEADBAND_NODES, headScreenX, headScreenY, baseColor, tipColor, 5.5, alpha);
  }
}
