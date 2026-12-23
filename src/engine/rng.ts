/**
 * Deterministic, re-entrant gameplay RNG.
 *
 * Four independent streams keep combat rolls (crits/procs), loot rolls
 * (chests/items/gems), wave generation, and cosmetic-only jitter from
 * perturbing each other. A run is fully reproducible from its seed; snapshot /
 * restore exists for replay and benchmark tooling.
 */

export const DEFAULT_RUN_SEED = 0x51ed270b;

/** Fresh 32-bit run seed for ordinary player runs. Explicit seeds bypass this. */
export function generateRunSeed(): number {
  const cryptoObj = (globalThis as { crypto?: Pick<Crypto, 'getRandomValues'> }).crypto;
  if (cryptoObj?.getRandomValues) {
    const buf = new Uint32Array(1);
    cryptoObj.getRandomValues(buf);
    return buf[0]! >>> 0;
  }
  return (Math.floor(Math.random() * 0x100000000) ^ (Date.now() & 0xffffffff)) >>> 0;
}

export const RNG_STREAMS = ['combat', 'loot', 'wave', 'cosmetic'] as const;
export type RngStreamName = (typeof RNG_STREAMS)[number];

/** Mulberry32 value step for a given post-advance state (allocation-free). */
function mulberry32Value(state: number): number {
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Mulberry32 step. Exported so render/audio code can keep local visual streams. */
export function stepMulberry32(state: number): { state: number; value: number } {
  const next = (state + 0x6d2b79f5) | 0;
  return { state: next, value: mulberry32Value(next) };
}

export class RngStream {
  private state: number;

  constructor(seed: number) {
    this.state = seed | 0;
  }

  /** Bound `() => number` sampler so call sites can pass it without per-call closures. */
  readonly next = (): number => {
    const nextState = (this.state + 0x6d2b79f5) | 0;
    this.state = nextState;
    return mulberry32Value(nextState);
  };

  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  int(minInclusive: number, maxExclusive: number): number {
    return minInclusive + Math.floor(this.next() * Math.max(1, maxExclusive - minInclusive));
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }

  getState(): number {
    return this.state;
  }

  setState(state: number): void {
    this.state = state | 0;
  }

  reset(seed: number): void {
    this.state = seed | 0;
  }
}

/** Hashes a seed + stream label into an independent 32-bit sub-seed. */
function deriveStreamSeed(seed: number, name: RngStreamName): number {
  let h = (seed ^ 0x9e3779b9) | 0;
  for (let i = 0; i < name.length; i++) {
    h = Math.imul(h ^ name.charCodeAt(i), 0x85ebca6b);
    h = (h ^ (h >>> 13)) | 0;
  }
  h = Math.imul(h ^ 0xc2b2ae35, 0x27d4eb2d);
  return (h ^ (h >>> 16)) | 0;
}

export class GameRng {
  private seedValue: number;
  combat: RngStream;
  loot: RngStream;
  wave: RngStream;
  cosmetic: RngStream;

  constructor(seed = DEFAULT_RUN_SEED) {
    this.seedValue = seed | 0;
    this.combat = new RngStream(deriveStreamSeed(this.seedValue, 'combat'));
    this.loot = new RngStream(deriveStreamSeed(this.seedValue, 'loot'));
    this.wave = new RngStream(deriveStreamSeed(this.seedValue, 'wave'));
    this.cosmetic = new RngStream(deriveStreamSeed(this.seedValue, 'cosmetic'));
  }

  get seed(): number {
    return this.seedValue;
  }

  /** Reseeds every stream from a run seed (also resets all stream cursors). */
  reset(seed = DEFAULT_RUN_SEED): void {
    this.seedValue = seed | 0;
    this.combat.reset(deriveStreamSeed(this.seedValue, 'combat'));
    this.loot.reset(deriveStreamSeed(this.seedValue, 'loot'));
    this.wave.reset(deriveStreamSeed(this.seedValue, 'wave'));
    this.cosmetic.reset(deriveStreamSeed(this.seedValue, 'cosmetic'));
  }

  stream(name: RngStreamName): RngStream {
    switch (name) {
      case 'combat':
        return this.combat;
      case 'loot':
        return this.loot;
      case 'wave':
        return this.wave;
      case 'cosmetic':
        return this.cosmetic;
    }
  }

  snapshot(): { seed: number; states: Record<RngStreamName, number> } {
    return {
      seed: this.seedValue,
      states: {
        combat: this.combat.getState(),
        loot: this.loot.getState(),
        wave: this.wave.getState(),
        cosmetic: this.cosmetic.getState(),
      },
    };
  }

  restore(snapshot: { seed: number; states: Record<RngStreamName, number> }): void {
    this.seedValue = snapshot.seed | 0;
    this.combat.setState(snapshot.states.combat);
    this.loot.setState(snapshot.states.loot);
    this.wave.setState(snapshot.states.wave);
    this.cosmetic.setState(snapshot.states.cosmetic);
  }

  /** Deterministic hash of the current stream cursor states, handy for run digests. */
  digest(): number {
    let h = this.seedValue | 0;
    h = Math.imul(h ^ this.combat.getState(), 0x9e3779b1);
    h = Math.imul(h ^ this.loot.getState(), 0x85ebca77);
    h = Math.imul(h ^ this.wave.getState(), 0xc2b2ae3d);
    h = Math.imul(h ^ this.cosmetic.getState(), 0x27d4eb2f);
    return h | 0;
  }
}
