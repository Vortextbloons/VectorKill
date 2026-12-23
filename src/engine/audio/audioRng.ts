/** Audio-only PRNG: synth jitter never consumes gameplay/cosmetic world RNG streams. */
let audioRngState = 0x51f15e5d;

export function audioRandom(): number {
  audioRngState = (audioRngState + 0x6d2b79f5) | 0;
  let t = audioRngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
