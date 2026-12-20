import { expect, it } from 'vitest';
import { RunState } from './RunState';

it('limits repeated combat freezes without blocking major impacts or the next run', () => {
  const run = new RunState();
  run.addImpactStop(0.02);
  expect(run.hitStopTimer).toBe(0.02);
  run.hitStopTimer = 0;
  run.elapsedSeconds = 0.1;
  run.addImpactStop(0.024);
  expect(run.hitStopTimer).toBe(0);
  run.addHitStop(0.09);
  expect(run.hitStopTimer).toBe(0.09);
  run.elapsedSeconds = 0.25;
  run.hitStopTimer = 0;
  run.addImpactStop(0.024);
  expect(run.hitStopTimer).toBe(0.024);
  run.reset();
  run.addImpactStop(0.02);
  expect(run.hitStopTimer).toBe(0.02);
});
