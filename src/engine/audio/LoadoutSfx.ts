import type { AudioCore } from './AudioCore';

function jitter(span = 0.05): number {
  return 1 + (Math.random() - 0.5) * 2 * span;
}

/** Gale Shuriken: crisp spinning metal whip + whistling wind edge. */
export function playShurikenThrow(core: AudioCore): void {
  if (!core.canPlay('shuriken_throw', 55)) return;
  const p = jitter(0.06);
  core.noiseSweep(4800 * p, 1400 * p, 0.09, 0.11);
  core.tone(1860 * p, 720 * p, 0, 0.085, 0.065, 'triangle');
  core.tone(2880 * p, 1620 * p, 0.015, 0.06, 0.04, 'sine');
}

/** Shadow Echo spawn: hollow spectral chime + wind swell. */
export function playShadowEchoSpawn(core: AudioCore): void {
  if (!core.canPlay('shadow_echo_spawn', 85)) return;
  core.noiseSweep(1600, 4200, 0.22, 0.09);
  core.tone(440, 659.25, 0, 0.28, 0.095, 'sine');
  core.tone(880, 987.77, 0.04, 0.32, 0.06, 'triangle');
}

/** Shadow Echo replay trigger: snappy double-blade echo strike. */
export function playShadowEchoTrigger(core: AudioCore): void {
  if (!core.canPlay('shadow_echo_trigger', 80)) return;
  core.noiseSweep(5200, 900, 0.14, 0.14);
  core.tone(1320, 440, 0, 0.14, 0.11, 'triangle');
  core.tone(660, 330, 0.04, 0.18, 0.08, 'sine');
}

/** Spirit Repeater bolt: tight mechanical crossbow snap + crisp string tick. */
export function playRepeaterBolt(core: AudioCore): void {
  if (!core.canPlay('repeater_bolt', 42)) return;
  const p = jitter(0.04);
  core.noiseSweep(3800 * p, 950 * p, 0.045, 0.09);
  core.tone(920 * p, 260 * p, 0, 0.055, 0.12, 'triangle');
  core.tone(1640 * p, 1180 * p, 0.005, 0.04, 0.05, 'sine');
}

/** Spirit Rupture 3-hit burst: resonant emerald-gold shatter bell. */
export function playSpiritRupture(core: AudioCore): void {
  if (!core.canPlay('spirit_rupture', 75)) return;
  core.tone(240, 68, 0, 0.22, 0.26, 'triangle');
  core.tone(1046.5, 1567.98, 0, 0.28, 0.11, 'sine');
  core.tone(2093, 2349.32, 0.02, 0.32, 0.065, 'triangle');
  core.noiseSweep(5600, 720, 0.18, 0.14);
}

/** Backstep Fan: snappy boot-kick hop + multi-string volley twang. */
export function playBackstepFan(core: AudioCore): void {
  if (!core.canPlay('backstep_fan', 80)) return;
  core.noiseSweep(2200, 5400, 0.16, 0.14);
  core.tone(523.25, 1046.5, 0, 0.14, 0.11, 'triangle');
  core.tone(783.99, 587.33, 0.03, 0.18, 0.08, 'sine');
  core.tone(1318.51, 987.77, 0.05, 0.2, 0.055, 'sine');
}

/** Furnace Pilebunker: violent pneumatic hiss + hydraulic piston slam + sub punch. */
export function playPilebunkerFire(core: AudioCore): void {
  if (!core.canPlay('pilebunker_fire', 65)) return;
  const p = jitter(0.035);
  core.tone(185 * p, 34, 0, 0.26, 0.38, 'triangle');
  core.tone(95 * p, 40, 0.015, 0.18, 0.22, 'sawtooth');
  core.noiseSweep(4600, 260, 0.18, 0.22);
  core.tone(1280 * p, 420 * p, 0, 0.075, 0.09, 'square');
}

/** Afterburner Vault launch: roaring upward thruster ignition. */
export function playAfterburnerLaunch(core: AudioCore): void {
  if (!core.canPlay('afterburner_launch', 120)) return;
  core.tone(85, 340, 0, 0.34, 0.22, 'sawtooth');
  core.noiseSweep(650, 4200, 0.32, 0.22);
  core.tone(160, 52, 0, 0.24, 0.26, 'triangle');
}

/** Afterburner Vault crater slam: colossal seismic anvil crash. */
export function playAfterburnerSlam(core: AudioCore): void {
  if (!core.canPlay('afterburner_slam', 120)) return;
  core.tone(140, 28, 0, 0.48, 0.44, 'triangle');
  core.tone(240, 46, 0.02, 0.36, 0.22, 'sawtooth');
  core.noiseSweep(3600, 110, 0.34, 0.28);
  core.tone(880, 440, 0.02, 0.28, 0.075, 'triangle');
}

/** Refractive Overheat band shift: crisp harmonic step chime. */
export function playThermalBandShift(core: AudioCore): void {
  if (!core.canPlay('thermal_band_shift', 95)) return;
  core.tone(659.25, 987.77, 0, 0.12, 0.075, 'sine');
  core.tone(1318.51, 1480, 0.025, 0.14, 0.05, 'triangle');
}

/** Thermal Vent (SPACE): pressurized crystal steam hiss + cool chime. */
export function playThermalVent(core: AudioCore): void {
  if (!core.canPlay('thermal_vent', 90)) return;
  core.noiseSweep(7400, 1100, 0.26, 0.17);
  core.tone(1174.66, 587.33, 0, 0.22, 0.095, 'triangle');
  core.tone(1760, 1318.51, 0.04, 0.24, 0.06, 'sine');
}

/** Thermal Overheat forced vent: warning double-ping + heavy steam purge. */
export function playThermalOverheat(core: AudioCore): void {
  if (!core.canPlay('thermal_overheat', 140)) return;
  core.tone(987.77, 493.88, 0, 0.18, 0.15, 'sawtooth');
  core.tone(880, 349.23, 0.11, 0.24, 0.13, 'sawtooth');
  core.noiseSweep(6800, 520, 0.44, 0.22);
}

/** Prism Conduit plant: resonant metallic tuning-fork strike + shimmer. */
export function playConduitPlant(core: AudioCore): void {
  if (!core.canPlay('conduit_plant', 100)) return;
  core.tone(220, 88, 0, 0.18, 0.22, 'triangle');
  core.tone(1318.51, 1318.51, 0, 0.62, 0.1, 'sine');
  core.tone(2637.02, 2642, 0.015, 0.54, 0.055, 'sine');
  core.noiseSweep(2400, 6800, 0.16, 0.08);
}

/** Prism Conduit relay zap: crystalline ping + electric arc snap. */
export function playConduitRelay(core: AudioCore): void {
  if (!core.canPlay('conduit_relay', 55)) return;
  const p = jitter(0.06);
  core.tone(1567.98 * p, 2349.32 * p, 0, 0.11, 0.075, 'sine');
  core.noiseSweep(5200, 2200, 0.07, 0.065);
}
