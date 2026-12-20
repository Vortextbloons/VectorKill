export const ISO_SCALE_X = 0.85;
export const ISO_SCALE_Y = 0.425; // 2:1 isometric ratio

export function worldToScreen(x: number, y: number, z: number): { sx: number; sy: number } {
  return {
    sx: (x - y) * ISO_SCALE_X,
    sy: (x + y) * ISO_SCALE_Y - z,
  };
}

export function worldToScreenInto(
  x: number,
  y: number,
  z: number,
  out: { sx: number; sy: number },
): void {
  out.sx = (x - y) * ISO_SCALE_X;
  out.sy = (x + y) * ISO_SCALE_Y - z;
}

export function screenToWorldGround(sx: number, sy: number): { x: number; y: number } {
  // Inverse of sx = (x - y) * ISO_SCALE_X, sy = (x + y) * ISO_SCALE_Y (at z = 0)
  const dx = sx / ISO_SCALE_X;
  const dy = sy / ISO_SCALE_Y;
  return {
    x: (dx + dy) * 0.5,
    y: (dy - dx) * 0.5,
  };
}

export function depthKey(x: number, y: number): number {
  return x + y;
}

/**
 * Camera fit-zoom for the viewport: 1 at desktop reference sizes, zooming out on
 * small/narrow screens so the playfield stays readable under the HUD instead of
 * cropping to a keyhole. Multiplied by showcase factors (title/chest/defeat) in the renderer.
 */
export function fitCameraZoom(viewW: number, viewH: number): number {
  if (viewW <= 0 || viewH <= 0) return 1;
  const fit = Math.min(viewW / 1150, viewH / 680);
  return Math.max(0.56, Math.min(1, fit));
}

export function shadowScaleForHeight(z: number): number {
  return Math.max(0.35, 1 - z / 220);
}

export class ViewBounds {
  x = 0;
  y = 0;
  halfWidth = 0;
  halfHeight = 0;

  contains(x: number, y: number, padding: number): boolean {
    return Math.abs(x - this.x) <= this.halfWidth + padding &&
      Math.abs(y - this.y) <= this.halfHeight + padding;
  }
}
