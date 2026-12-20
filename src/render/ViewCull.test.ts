import { describe, expect, it } from 'vitest';
import { ViewBounds } from './IsoMath';
import { circleVisible, rectVisible, segmentVisible } from './ViewCull';

function testView(): ViewBounds {
  const v = new ViewBounds();
  v.x = 0;
  v.y = 0;
  v.halfWidth = 100;
  v.halfHeight = 50;
  return v;
}

describe('ViewCull', () => {
  it('keeps segments that cross the view even when both endpoints are outside', () => {
    const v = testView();
    expect(segmentVisible(v, -300, 0, 300, 0, 0)).toBe(true);
    expect(segmentVisible(v, 0, -300, 0, 300, 0)).toBe(true);
    expect(segmentVisible(v, -300, -200, 300, 200, 0)).toBe(true);
  });

  it('rejects segments fully outside, and padding can rescue near misses', () => {
    const v = testView();
    expect(segmentVisible(v, -300, -200, -150, -120, 0)).toBe(false);
    expect(segmentVisible(v, 150, 0, 300, 0, 49)).toBe(false);
    expect(segmentVisible(v, 150, 0, 300, 0, 50)).toBe(true);
  });

  it('tests rects and circles against the view bounds', () => {
    const v = testView();
    expect(rectVisible(v, -10, -10, 10, 10)).toBe(true);
    expect(rectVisible(v, 200, 200, 300, 300)).toBe(false);
    expect(circleVisible(v, 150, 0, 49)).toBe(false);
    expect(circleVisible(v, 150, 0, 50)).toBe(true);
    expect(circleVisible(v, 0, 0, 0)).toBe(true);
  });
});
