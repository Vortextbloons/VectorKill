import type { RunPhase } from '../data/types';

/** Phases where the combat simulation and its feedback are live. */
export function isCombatPhase(phase: RunPhase): boolean {
  return phase === 'PLAYING' || phase === 'BENCHMARK';
}
