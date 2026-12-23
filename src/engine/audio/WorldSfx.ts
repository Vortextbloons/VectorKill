import { audioRandom } from './audioRng';
import type { AudioCore } from './AudioCore';

export function playStarfall(core: AudioCore): void {
  if (!core.canPlay('starfall', 160)) return;
  core.tone(1320, 320, 0, 0.36, 0.135, 'sine');
  core.tone(2640, 880, 0.02, 0.28, 0.065, 'triangle');
  core.noiseSweep(4600, 620, 0.34, 0.16, 'bandpass', 1.6);
  core.tone(210, 68, 0.08, 0.28, 0.16, 'triangle');
}

export function playLightning(core: AudioCore): void {
  if (!core.canPlay('lightning', 75)) return;
  const j = 0.9 + audioRandom() * 0.2;
  core.tone(1900 * j, 180 * j, 0, 0.11, 0.11, 'sawtooth');
  core.tone(210 * j, 48, 0, 0.12, 0.18, 'triangle');
  core.noiseSweep(7800, 900, 0.11, 0.2, 'highpass', 0.8);
}

export function playShrineCharge(core: AudioCore, progress: number): void {
  if (!core.canPlay('shrine_charge', 180)) return;
  const pr = Math.min(1, Math.max(0, progress));
  const base = 320 + pr * 540;
  core.tone(base, base * 1.18, 0, 0.17, 0.11, 'sine');
  core.tone(base * 1.5, base * 1.77, 0.015, 0.15, 0.06 + pr * 0.03, 'triangle');
  core.noiseSweep(900 + pr * 1600, 2200 + pr * 2200, 0.12, 0.04 + pr * 0.04, 'bandpass', 2.4);
}

export function playShrineActivate(core: AudioCore): void {
  if (!core.canPlay('shrine_activate', 160)) return;
  core.toneVoice({
    type: 'triangle',
    f0: 140,
    f1: 68,
    f1At: 0.65,
    dur: 0.72,
    vol: 0.32,
    attack: 0.015,
    stop: 0.75,
    track: 0.75,
  });
  const chord = [523.25, 659.25, 783.99, 1046.5];
  for (let i = 0; i < chord.length; i++) {
    core.toneVoice({ f0: chord[i]!, delay: i * 0.045, dur: 0.5, vol: 0.1, attack: 0.02, stop: 0.52, track: 0.55 });
  }
}

export function playWindstreamBoost(core: AudioCore): void {
  if (!core.canPlay('windstream', 140)) return;
  core.noiseVoice({
    f0: 420,
    f1: 2100,
    f1At: 0.16,
    f2: 680,
    f2At: 0.34,
    q: 2.6,
    dur: 0.35,
    vol: 0.24,
    attack: 0.04,
    stop: 0.36,
    track: 0.36,
  });
}

export function playBrazierExplode(core: AudioCore): void {
  if (!core.canPlay('brazier_explode', 65)) return;
  // Thunderous fiery blast: sub-bass drop + distorted saw roar + wide fire noise + debris snap
  core.tone(128, 24, 0, 0.46, 0.44, 'triangle');
  core.tone(66, 20, 0.015, 0.54, 0.34, 'sine');
  core.tone(160, 36, 0, 0.34, 0.24, 'sawtooth');
  core.noiseSweep(4600, 95, 0.46, 0.36, 'lowpass', 1.0);
  core.noiseSweep(6800, 1200, 0.16, 0.24, 'highpass', 0.8);
}

export function playZoneEnter(core: AudioCore): void {
  if (!core.canPlay('zone_enter', 900)) return;
  core.tone(392, 523.25, 0, 0.38, 0.085, 'triangle');
  core.tone(587.33, 783.99, 0.05, 0.44, 0.06, 'sine');
  core.noiseSweep(600, 2200, 0.32, 0.055, 'bandpass', 2.0);
}

export function playVacuumPulse(core: AudioCore): void {
  if (!core.canPlay('vacuum', 90)) return;
  core.tone(480, 92, 0, 0.22, 0.16, 'sine');
  core.tone(240, 62, 0.02, 0.2, 0.12, 'triangle');
  core.noiseSweep(2800, 320, 0.2, 0.15, 'bandpass', 2.2);
}

export function playAbilityReady(core: AudioCore, slotNum = 1): void {
  if (!core.canPlay('ability_ready_' + Math.round(slotNum), 260)) return;
  const base = slotNum >= 2 ? 784 : 659.25;
  core.tone(base, base, 0, 0.11, 0.08, 'sine');
  core.tone(base * 1.25, base * 1.25, 0.042, 0.18, 0.085, 'triangle');
  core.tone(base * 2.5, base * 2.5, 0.048, 0.2, 0.045, 'sine');
}

export function playFlowState(core: AudioCore): void {
  if (!core.canPlay('flow_state', 800)) return;
  const chord = [523.25, 659.25, 987.77];
  for (let i = 0; i < chord.length; i++) {
    const d = i * 0.03;
    core.toneVoice({
      type: 'triangle',
      f0: chord[i]!,
      delay: d,
      dur: 0.36 + i * 0.04 - d,
      vol: 0.08,
      attack: 0.02,
      stop: 0.42 + i * 0.04 - d,
      track: 0.45,
    });
  }
}

export function playVelocityEdge(core: AudioCore): void {
  if (!core.canPlay('velocity_edge', 140)) return;
  core.noiseVoice({
    f0: 620,
    f1: 2100,
    f1At: 0.09,
    f2: 700,
    f2At: 0.16,
    q: 1.6,
    dur: 0.17,
    vol: 0.11,
    attack: 0.02,
    stop: 0.18,
    track: 0.18,
  });
  core.tone(720, 1440, 0, 0.11, 0.04, 'sine');
}

export function playStormAegisPulse(core: AudioCore): void {
  if (!core.canPlay('storm_aegis_pulse', 120)) return;
  core.tone(196, 48, 0, 0.36, 0.34, 'triangle');
  core.tone(659, 988, 0.02, 0.3, 0.12, 'sine');
  core.tone(1318, 1760, 0.05, 0.24, 0.075, 'sine');
  core.noiseSweep(5200, 420, 0.26, 0.2, 'bandpass', 1.2);
}

export function playAegisOverflow(core: AudioCore): void {
  if (!core.canPlay('aegis_overflow', 300)) return;
  core.tone(740, 1108, 0, 0.18, 0.07, 'sine');
  core.tone(1108, 1479, 0.05, 0.16, 0.05, 'sine');
}

export function playStoredKinetic(core: AudioCore): void {
  if (!core.canPlay('stored_kinetic', 150)) return;
  core.tone(320, 980, 0, 0.2, 0.14, 'triangle');
  core.tone(1440, 1920, 0.04, 0.16, 0.08, 'sine');
  core.noiseSweep(1600, 5600, 0.14, 0.12, 'bandpass', 1.8);
}

export function playSkybreakerSlam(core: AudioCore): void {
  if (!core.canPlay('skybreaker_slam', 80)) return;
  core.tone(170, 38, 0, 0.34, 0.34, 'triangle');
  core.tone(2600, 320, 0, 0.09, 0.13, 'square');
  core.noiseVoice({ type: 'highpass', f0: 1600, dur: 0.09, vol: 0.2, stop: 0.1, track: 0.1 });
}

export function playCrimsonPrice(core: AudioCore): void {
  if (!core.canPlay('crimson_price', 200)) return;
  core.tone(95, 48, 0, 0.16, 0.32, 'sine');
  core.tone(88, 44, 0.17, 0.15, 0.26, 'sine');
  core.tone(1900, 520, 0.01, 0.13, 0.1, 'triangle');
}

export function playMomentumCashout(core: AudioCore): void {
  if (!core.canPlay('momentum_cashout', 250)) return;
  core.tone(65, 32, 0, 0.45, 0.3, 'sine');
  core.tone(196, 98, 0, 0.5, 0.24, 'triangle');
  core.tone(1046, 1046, 0.03, 0.3, 0.09, 'sine');
  core.tone(1568, 1568, 0.07, 0.34, 0.08, 'sine');
  core.tone(2093, 2093, 0.11, 0.3, 0.06, 'sine');
}
