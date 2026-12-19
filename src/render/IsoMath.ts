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

export function shadowScaleForHeight(z: number): number {
  return Math.max(0.35, 1 - z / 220);
}
