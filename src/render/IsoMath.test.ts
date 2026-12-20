import { describe, expect, it } from 'vitest';
import { fitCameraZoom } from './IsoMath';

describe('fitCameraZoom', () => {
  it('keeps desktop framing untouched at reference sizes', () => {
    expect(fitCameraZoom(1920, 1080)).toBe(1);
    expect(fitCameraZoom(1280, 720)).toBe(1);
    expect(fitCameraZoom(1150, 680)).toBe(1);
  });

  it('zooms out on a landscape phone so the field stays readable', () => {
    const zoom = fitCameraZoom(844, 390);
    expect(zoom).toBeGreaterThan(0.56);
    expect(zoom).toBeLessThan(0.65);
  });

  it('zooms out on a portrait phone instead of cropping horizontally', () => {
    const zoom = fitCameraZoom(390, 844);
    expect(zoom).toBeGreaterThanOrEqual(0.56);
    expect(zoom).toBeLessThan(0.7);
  });

  it('never collapses below the floor on tiny viewports', () => {
    expect(fitCameraZoom(320, 568)).toBeGreaterThanOrEqual(0.56);
    expect(fitCameraZoom(0, 0)).toBe(1);
  });
});
