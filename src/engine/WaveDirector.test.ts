import { describe, expect, it } from 'vitest';
import {
  BURST_DURATION,
  creditsPerSecond,
  enemyHpMultiplier,
  enemySpeedMultiplier,
  getWavePhase,
  LULL_DURATION,
} from './WaveDirector';

describe('WaveDirector credit rate, rhythm, and scaling caps', () => {
  it('computes credit rate accurately and ramps monotonically', () => {
    expect(creditsPerSecond(0)).toBeCloseTo(1.4, 5);
    const at2m = creditsPerSecond(120);
    expect(at2m).toBeCloseTo(1.4 + 2 * 1.1 + Math.pow(2, 1.6) * 0.35, 5);
    expect(at2m).toBeGreaterThan(creditsPerSecond(60));
  });

  it('alternates 3s lull and 9s burst rhythm', () => {
    expect(LULL_DURATION).toBe(3);
    expect(BURST_DURATION).toBe(9);
    expect(getWavePhase(0)).toBe('lull');
    expect(getWavePhase(2.9)).toBe('lull');
    expect(getWavePhase(3.1)).toBe('burst');
    expect(getWavePhase(11.9)).toBe('burst');
    expect(getWavePhase(12.2)).toBe('lull');
  });

  it('scales enemy HP smoothly and caps speed multiplier at 1.35', () => {
    expect(enemyHpMultiplier(0)).toBe(1);
    expect(enemyHpMultiplier(120)).toBeCloseTo(1 + 0.5 + 0.16, 5);

    expect(enemySpeedMultiplier(0)).toBe(1);
    expect(enemySpeedMultiplier(600)).toBeCloseTo(1.3, 5);
    expect(enemySpeedMultiplier(3600)).toBe(1.35);
  });
});
