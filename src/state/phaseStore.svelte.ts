import type { RunPhase } from '../data/types';

export type RuntimeStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Tiny reactive shell state. Kept free of engine/data runtime imports so
 * App.svelte's initial entry chunk stays small while heavy chunks lazy-load.
 */
export const phaseState = $state<{
  phase: RunPhase;
  runtimeStatus: RuntimeStatus;
  runtimeError: string;
}>({ phase: 'TITLE', runtimeStatus: 'idle', runtimeError: '' });

export function setShellPhase(phase: RunPhase): void {
  phaseState.phase = phase;
}

export function setRuntimeStatus(status: RuntimeStatus, error = ''): void {
  phaseState.runtimeStatus = status;
  phaseState.runtimeError = error;
}
