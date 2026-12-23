import { audioRandom } from './audioRng';
import type { AudioCore } from './AudioCore';

// Subtle pitch variation so rapid 7.7/s prism-lock gunfire sounds crisp and alive, never fatiguing.
function jitter(span = 0.045): number {
  return 1 + (audioRandom() - 0.5) * 2 * span;
}

/** Primer shard: crisp glassy crystalline tick, slight pitch lift in final quarter of clip. */
export function playPrismPrimer(core: AudioCore, urgency = 1): void {
  if (!core.canPlay('prism_primer', 52)) return;
  const p = jitter(0.05) * (urgency > 1.1 ? 1.14 : 1);
  core.tone(1760 * p, 980 * p, 0, 0.065, 0.072, 'sine');
  core.tone(2640 * p, 2200 * p, 0.004, 0.048, 0.036, 'triangle');
  core.noiseSweep(6800, 2600, 0.032, 0.035);
}

/** Detonator bolt: punchy crystalline thump + bright magenta harmonic pop. */
export function playPrismDetonator(core: AudioCore, urgency = 1): void {
  if (!core.canPlay('prism_detonator', 68)) return;
  const p = jitter(0.04) * (urgency > 1.1 ? 1.1 : 1);
  core.tone(360 * p, 108 * p, 0, 0.11, 0.16, 'triangle');
  core.tone(1180 * p, 640 * p, 0, 0.085, 0.08, 'sawtooth');
  core.tone(2350 * p, 1980 * p, 0.01, 0.09, 0.04, 'sine');
  core.noiseSweep(3400, 900, 0.065, 0.065);
}

/** Lance rail: razor-sharp high-speed glass needle crack. */
export function playPrismLance(core: AudioCore, urgency = 1): void {
  if (!core.canPlay('prism_lance', 58)) return;
  const p = jitter(0.035) * (urgency > 1.1 ? 1.12 : 1);
  core.tone(3100 * p, 820 * p, 0, 0.095, 0.09, 'triangle');
  core.tone(1560 * p, 1480 * p, 0.005, 0.11, 0.045, 'sine');
  core.noiseSweep(9200, 1800, 0.055, 0.055);
}

/** Prism Shift (SPACE): unmistakable 3-note crystal chamber snap chime tuned to the new facet. */
export function playPrismShift(core: AudioCore, facet = 0): void {
  if (!core.canPlay('prism_shift', 70)) return;
  const base = facet === 1 ? 659.25 : facet === 2 ? 783.99 : 587.33;
  core.tone(base, base * 1.02, 0, 0.16, 0.11, 'triangle');
  core.tone(base * 1.5, base * 1.52, 0.022, 0.22, 0.09, 'sine');
  core.tone(base * 2.0, base * 2.01, 0.045, 0.28, 0.065, 'sine');
  core.noiseSweep(4800, 8800, 0.06, 0.06);
}

/** Natural reload start: descending crystalline chamber split-open click. */
export function playPrismReloadStart(core: AudioCore): void {
  if (!core.canPlay('prism_reload_start', 120)) return;
  core.tone(1480, 520, 0, 0.18, 0.095, 'triangle');
  core.tone(980, 340, 0.03, 0.22, 0.065, 'sine');
  core.noiseSweep(5400, 1100, 0.16, 0.08);
}

/** Natural reload complete: sparkling C6-G6-E7 re-crystallization lock chime. */
export function playPrismReloadDone(core: AudioCore): void {
  if (!core.canPlay('prism_reload_done', 100)) return;
  core.tone(1046.5, 1046.5, 0, 0.18, 0.095, 'sine');
  core.tone(1567.98, 1567.98, 0.028, 0.24, 0.085, 'triangle');
  core.tone(2637.02, 2637.02, 0.056, 0.34, 0.065, 'sine');
  core.noiseSweep(2400, 7600, 0.09, 0.05);
}

/** Mirror Lens plant: resonant floating glass pane bloom. */
export function playMirrorLensPlant(core: AudioCore): void {
  if (!core.canPlay('mirror_lens_plant', 120)) return;
  core.tone(440, 880, 0, 0.28, 0.11, 'sine');
  core.tone(1318.51, 1326, 0.02, 0.42, 0.085, 'triangle');
  core.tone(1975.53, 1965, 0.045, 0.48, 0.055, 'sine');
  core.noiseSweep(1600, 6400, 0.2, 0.09);
}

/** Lens shoot-through / enemy pass-through refraction ping. */
export function playLensRefract(core: AudioCore): void {
  if (!core.canPlay('lens_refract', 55)) return;
  const p = jitter(0.06);
  core.tone(1980 * p, 2640 * p, 0, 0.11, 0.055, 'sine');
  core.tone(2960 * p, 3120 * p, 0.008, 0.09, 0.032, 'triangle');
}

/** Player slipstream boost through Mirror Lens. */
export function playLensSlipstream(core: AudioCore): void {
  if (!core.canPlay('lens_slipstream', 140)) return;
  core.noiseSweep(900, 5600, 0.18, 0.12);
  core.tone(523.25, 1046.5, 0, 0.18, 0.085, 'triangle');
  core.tone(1567.98, 2093, 0.04, 0.22, 0.055, 'sine');
}

/** Inversion Mirror: dramatic crystalline reverse-flip chime. */
export function playLensInvert(core: AudioCore): void {
  if (!core.canPlay('lens_invert', 90)) return;
  core.tone(520, 1880, 0, 0.14, 0.11, 'triangle');
  core.tone(2400, 1320, 0.04, 0.16, 0.08, 'sine');
  core.noiseSweep(2200, 7400, 0.1, 0.075);
}

/** Chromatic Collapse keystone supernova shatter. */
export function playPrismCollapse(core: AudioCore): void {
  if (!core.canPlay('prism_collapse', 120)) return;
  core.tone(210, 46, 0, 0.36, 0.32, 'triangle');
  core.noiseSweep(7800, 480, 0.26, 0.2);
  core.tone(1046.5, 1567.98, 0, 0.32, 0.09, 'sine');
  core.tone(1567.98, 2349.32, 0.025, 0.38, 0.075, 'triangle');
  core.tone(2637.02, 2637.02, 0.05, 0.44, 0.06, 'sine');
}

/** Spent-Core Mine crystal implosion burst. */
export function playPrismMineBoom(core: AudioCore): void {
  if (!core.canPlay('prism_mine_boom', 110)) return;
  core.tone(165, 38, 0, 0.32, 0.3, 'triangle');
  core.noiseSweep(6400, 320, 0.22, 0.22);
  core.tone(1318.51, 987.77, 0.01, 0.26, 0.085, 'triangle');
  core.tone(2637.02, 1975.53, 0.03, 0.3, 0.055, 'sine');
}

/** Prism Parry shot shatter ping. */
export function playPrismParry(core: AudioCore): void {
  if (!core.canPlay('prism_parry', 55)) return;
  core.tone(2400, 1920, 0, 0.12, 0.1, 'triangle');
  core.tone(3520, 3200, 0.008, 0.16, 0.06, 'sine');
  core.noiseSweep(7600, 2400, 0.05, 0.1);
}

/** Triad Lock keystone: triumphant iridescent major-9th prism chord swell! */
export function playTriadLock(core: AudioCore): void {
  if (!core.canPlay('triad_lock', 250)) return;
  const notes = [523.25, 659.25, 783.99, 1046.5, 1174.66, 1567.98];
  for (let i = 0; i < notes.length; i++) {
    const freq = notes[i]!;
    core.tone(freq, freq * 1.008, i * 0.032, 0.55 - i * 0.04, 0.065, i % 2 === 0 ? 'sine' : 'triangle');
  }
  core.noiseSweep(1800, 9200, 0.24, 0.08);
}

/** Overclocked Spool heat vent blast. */
export function playPrismOverheat(core: AudioCore): void {
  if (!core.canPlay('prism_overheat', 140)) return;
  core.noiseSweep(6200, 720, 0.22, 0.16);
  core.tone(420, 95, 0, 0.2, 0.2, 'sawtooth');
  core.tone(1760, 660, 0.02, 0.16, 0.065, 'triangle');
}

/** Shatter Resonance prism node split ping. */
export function playPrismNodeSplit(core: AudioCore): void {
  if (!core.canPlay('prism_node_split', 65)) return;
  const p = jitter(0.06);
  core.tone(1568 * p, 2349 * p, 0, 0.1, 0.06, 'sine');
  core.tone(2637 * p, 3136 * p, 0.012, 0.12, 0.035, 'triangle');
}

/** Empty-Chamber Gambit brittle blank click. */
export function playPrismBlank(core: AudioCore): void {
  if (!core.canPlay('prism_blank', 60)) return;
  core.tone(680, 290, 0, 0.045, 0.075, 'triangle');
  core.noiseSweep(4800, 1400, 0.03, 0.06);
}

/** Kaleidoscope Gate portal warp chime. */
export function playPrismGateWarp(core: AudioCore): void {
  if (!core.canPlay('prism_gate_warp', 150)) return;
  core.tone(392, 1174.66, 0, 0.18, 0.1, 'sine');
  core.tone(1567.98, 2093, 0.04, 0.22, 0.07, 'triangle');
  core.noiseSweep(1400, 7600, 0.14, 0.09);
}
