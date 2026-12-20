import type { ViewBounds } from './IsoMath';

/**
 * Conservative view tests: a false positive (drawn while off-screen) only
 * costs a little CPU, while a false negative would erase crossing trails,
 * beams or links — so every test here errs toward drawing.
 */
export function rectVisible(
  view: ViewBounds, minX: number, minY: number, maxX: number, maxY: number,
): boolean {
  return (
    minX <= view.x + view.halfWidth &&
    maxX >= view.x - view.halfWidth &&
    minY <= view.y + view.halfHeight &&
    maxY >= view.y - view.halfHeight
  );
}

/** Segment AABB expanded by `pad` (stroke half-width + cap/jitter slack). */
export function segmentVisible(
  view: ViewBounds, x0: number, y0: number, x1: number, y1: number, pad: number,
): boolean {
  return rectVisible(
    view,
    Math.min(x0, x1) - pad,
    Math.min(y0, y1) - pad,
    Math.max(x0, x1) + pad,
    Math.max(y0, y1) + pad,
  );
}

export function circleVisible(view: ViewBounds, x: number, y: number, radius: number): boolean {
  return view.contains(x, y, radius);
}
