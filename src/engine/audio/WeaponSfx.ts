import { audioRandom } from './audioRng';
import type { AudioCore } from './AudioCore';
import { playHeavySlam } from './CombatSfx';

export function playGaleBurst(core: AudioCore): void {
  if (!core.canPlay('gale_burst', 65)) return;
  core.toneVoice({
    type: 'triangle',
    f0: 520,
    f1: 140,
    f1At: 0.18,
    dur: 0.2,
    vol: 0.22,
    attack: 0.012,
    stop: 0.21,
    track: 0.21,
  });
  core.noiseVoice({ f0: 2200, f1: 480, f1At: 0.18, q: 1.8, dur: 0.19, vol: 0.22, stop: 0.2, track: 0.2 });
}

export function playTempestDraw(core: AudioCore): void {
  if (!core.canPlay('tempest', 100)) return;
  playHeavySlam(core);
  const freqs = [1567.98, 2093, 2637.02];
  for (let i = 0; i < freqs.length; i++) {
    const d = i * 0.018;
    core.toneVoice({
      type: i === 0 ? 'triangle' : 'sine',
      f0: freqs[i]!,
      f1: freqs[i]! * 0.78,
      f1At: 0.28 + i * 0.04 - d,
      delay: d,
      dur: 0.34 + i * 0.04 - d,
      vol: 0.085,
      attack: 0.008,
      stop: 0.38 + i * 0.04 - d,
      track: 0.42,
    });
  }
}

export function playChargeStart(core: AudioCore): void {
  if (!core.canPlay('charge_start', 120)) return;
  core.toneVoice({
    type: 'sawtooth',
    f0: 160,
    f1: 520,
    f1At: 0.72,
    dur: 0.75,
    vol: 0.11,
    attack: 0.08,
    stop: 0.78,
    track: 0.78,
    filter: { type: 'lowpass', f0: 320, f1: 1600, f1At: 0.65 },
  });
}

export function playChargeTick(core: AudioCore, progress: number): void {
  if (!core.canPlay('charge_tick', 95)) return;
  const freq = 420 + Math.max(0, Math.min(1, progress)) * 780;
  core.toneVoice({
    f0: freq,
    f1: freq * 1.12,
    f1At: 0.09,
    dur: 0.11,
    vol: 0.08 + progress * 0.05,
    attack: 0.01,
    stop: 0.12,
    track: 0.12,
  });
}

export function playChargedShot(core: AudioCore): void {
  if (!core.canPlay('charged_shot', 120)) return;
  core.toneVoice({
    type: 'triangle',
    f0: 220,
    f1: 38,
    f1At: 0.36,
    dur: 0.4,
    vol: 0.42,
    attack: 0,
    stop: 0.42,
    track: 0.42,
  });
  core.toneVoice({
    type: 'sawtooth',
    f0: 980,
    f1: 180,
    f1At: 0.3,
    dur: 0.32,
    vol: 0.22,
    attack: 0,
    stop: 0.34,
    track: 0.34,
    filter: { type: 'bandpass', f0: 1800, f1: 420, f1At: 0.28, q: 1.6 },
  });
  core.noiseVoice({ type: 'highpass', f0: 1200, dur: 0.16, vol: 0.24, stop: 0.18, track: 0.18 });
}

export function playFrostShatter(core: AudioCore): void {
  if (!core.canPlay('frost_shatter', 60)) return;
  const notes = [1760, 2349.32, 3135.96];
  for (let i = 0; i < notes.length; i++) {
    const d = i * 0.014;
    core.toneVoice({
      f0: notes[i]! * (0.94 + audioRandom() * 0.12),
      delay: d,
      dur: 0.15 + i * 0.02 - d,
      vol: 0.075,
      attack: 0,
      stop: 0.18 + i * 0.02 - d,
      track: 0.2,
    });
  }
}

export function playCrossCut(core: AudioCore): void {
  if (!core.canPlay('cross_cut', 55)) return;
  core.tone(1380, 440, 0, 0.11, 0.11, 'triangle');
  core.tone(1820, 520, 0.014, 0.1, 0.095, 'triangle');
  core.noiseSweep(6800, 1200, 0.085, 0.18, 'highpass', 0.9);
  core.noiseSweep(4800, 900, 0.08, 0.14, 'bandpass', 1.5, 0.018);
}

export function playTetherPin(core: AudioCore): void {
  if (!core.canPlay('tether_pin', 45)) return;
  core.toneVoice({
    type: 'triangle',
    f0: 1480,
    f1: 720,
    f1At: 0.055,
    dur: 0.07,
    vol: 0.09,
    attack: 0.005,
    stop: 0.08,
    track: 0.08,
  });
  core.noiseVoice({ f0: 2600, q: 4, dur: 0.04, vol: 0.07, stop: 0.05, track: 0.05 });
}

export function playTetherDetonate(core: AudioCore): void {
  if (!core.canPlay('tether_detonate', 70)) return;
  core.toneVoice({
    type: 'triangle',
    f0: 190,
    f1: 42,
    f1At: 0.24,
    dur: 0.28,
    vol: 0.32,
    attack: 0,
    stop: 0.3,
    track: 0.3,
  });
  const notes = [987.77, 1318.51, 1975.53];
  for (let i = 0; i < notes.length; i++) {
    const d = i * 0.018;
    core.toneVoice({
      type: i === 0 ? 'triangle' : 'sine',
      f0: notes[i]! * (0.94 + audioRandom() * 0.12),
      f1: notes[i]! * 0.72,
      f1At: 0.2 + i * 0.03 - d,
      delay: d,
      dur: 0.24 + i * 0.03 - d,
      vol: 0.09,
      attack: 0.008,
      stop: 0.28 + i * 0.03 - d,
      track: 0.32,
    });
  }
  core.noiseVoice({ f0: 1800, f1: 420, f1At: 0.2, q: 1.2, dur: 0.22, vol: 0.2, stop: 0.24, track: 0.24 });
}

export function playBastionDraw(core: AudioCore): void {
  if (!core.canPlay('bastion_draw', 120)) return;
  core.toneVoice({
    type: 'triangle',
    f0: 196,
    f1: 392,
    f1At: 0.18,
    dur: 0.26,
    vol: 0.16,
    attack: 0.015,
    stop: 0.28,
    track: 0.28,
  });
  core.tone(784, 1174.66, 0.04, 0.2, 0.07, 'sine');
}

export function playOverPierce(core: AudioCore): void {
  if (!core.canPlay('over_pierce', 60)) return;
  const notes = [1174.66, 1567.98, 2093];
  for (let i = 0; i < notes.length; i++) {
    core.toneVoice({
      f0: notes[i]!,
      f1: notes[i]! * 1.12,
      f1At: 0.09,
      delay: i * 0.022,
      dur: 0.16,
      vol: 0.075,
      attack: 0.006,
      stop: 0.18,
      track: 0.2,
    });
  }
}

export function playGhostAnchor(core: AudioCore): void {
  if (!core.canPlay('ghost_anchor', 120)) return;
  core.noiseVoice({
    f0: 480,
    f1: 1900,
    f1At: 0.12,
    f2: 360,
    f2At: 0.28,
    q: 2.4,
    dur: 0.3,
    vol: 0.2,
    attack: 0.025,
    stop: 0.32,
    track: 0.32,
  });
  core.toneVoice({
    type: 'triangle',
    f0: 330,
    f1: 165,
    f1At: 0.18,
    dur: 0.22,
    vol: 0.12,
    attack: 0.015,
    stop: 0.24,
    track: 0.24,
  });
}

export function playBrittleFrost(core: AudioCore): void {
  if (!core.canPlay('brittle_frost', 60)) return;
  const notes = [1318.51, 1975.53, 2637.02, 3135.96];
  for (let i = 0; i < notes.length; i++) {
    core.toneVoice({
      type: 'triangle',
      f0: notes[i]!,
      delay: i * 0.012,
      dur: 0.17,
      vol: 0.065,
      attack: 0.005,
      stop: 0.19,
      track: 0.2,
    });
  }
  core.noiseVoice({ type: 'highpass', f0: 3400, dur: 0.07, vol: 0.1, stop: 0.08, track: 0.08 });
}

export function playCinderTick(core: AudioCore): void {
  if (!core.canPlay('cinder_tick', 110)) return;
  core.noiseSweep(2800, 820, 0.065, 0.075, 'bandpass', 2.4);
  core.tone(640, 220, 0, 0.045, 0.04, 'triangle');
}

export function playCinderProc(core: AudioCore): void {
  if (!core.canPlay('cinder_proc', 75)) return;
  core.toneVoice({
    type: 'sawtooth',
    f0: 280,
    f1: 64,
    f1At: 0.24,
    dur: 0.26,
    vol: 0.22,
    attack: 0,
    stop: 0.28,
    track: 0.28,
    filter: { type: 'lowpass', f0: 1600, f1: 260, f1At: 0.22 },
  });
  core.noiseVoice({ f0: 1300, f1: 320, f1At: 0.2, dur: 0.22, vol: 0.2, stop: 0.24, track: 0.24 });
}
