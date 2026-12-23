import { audioRandom } from './audioRng';
import type { AudioCore } from './AudioCore';

export function playArrowShot(core: AudioCore, isEcho = false): void {
  if (!core.canPlay(isEcho ? 'arrow_echo' : 'arrow', 45)) return;
  const pitch = 0.94 + audioRandom() * 0.12;
  // Crisp bowstring snap + taut harmonic release + airy fletch whistle
  core.tone((isEcho ? 680 : 920) * pitch, 210 * pitch, 0, 0.095, isEcho ? 0.09 : 0.145, 'triangle');
  core.tone((isEcho ? 1360 : 1820) * pitch, 540 * pitch, 0.003, 0.06, isEcho ? 0.035 : 0.055, 'sine');
  core.noiseSweep(isEcho ? 3400 : 4800, 1200, 0.068, isEcho ? 0.065 : 0.11, 'bandpass', 1.8);
}

export function playDash(core: AudioCore): void {
  if (!core.canPlay('dash', 80)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  // Sub impulse kick underneath the air-split whoosh
  core.tone(190, 62, 0, 0.14, 0.18, 'triangle');
  core.tone(720, 260, 0.01, 0.09, 0.065, 'sine');
  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.4;
    filter.frequency.setValueAtTime(520, t);
    filter.frequency.exponentialRampToValueAtTime(3100, t + 0.065);
    filter.frequency.exponentialRampToValueAtTime(360, t + 0.22);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.3, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(t);
    src.stop(t + 0.25);
    core.trackVoice(0.25);
  }
}

export function playSlash(core: AudioCore, isEcho = false): void {
  if (!core.canPlay(isEcho ? 'slash_echo' : 'slash', 45)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const parity = core.slashParity;
  core.slashParity = 1 - parity;
  const pitchMult = parity === 0 ? 1.0 : 1.14;

  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = isEcho ? 2.2 : 1.5;
    filter.frequency.setValueAtTime((isEcho ? 1350 : 1800) * pitchMult, t);
    filter.frequency.exponentialRampToValueAtTime((isEcho ? 310 : 400) * pitchMult, t + 0.095);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(isEcho ? 0.2 : 0.34, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(t);
    src.stop(t + 0.12);
    core.trackVoice(0.12);
  }

  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(isEcho ? 185 : 220, t);
  osc.frequency.exponentialRampToValueAtTime(75, t + 0.085);
  g.gain.setValueAtTime(isEcho ? 0.09 : 0.16, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.095);
  core.trackVoice(0.095);
}

export function playHit(core: AudioCore): void {
  if (!core.canPlay('hit', 35)) return;
  const jitter = 0.88 + audioRandom() * 0.24;
  // Meaty low-mid knock + crisp transient snap
  core.tone(275 * jitter, 76 * jitter, 0, 0.068, 0.25, 'triangle');
  core.tone(135 * jitter, 52 * jitter, 0, 0.065, 0.15, 'sine');
  core.noiseSweep(2800 * jitter, 780 * jitter, 0.04, 0.13, 'bandpass', 1.4);
}

export function playCritOrBreak(core: AudioCore, critTier = 1): void {
  if (!core.canPlay('crit', 45)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const tierPop = Math.max(0, Math.min(Math.round(critTier) - 1, 8));
  const pitch = 1 + 0.09 * tierPop;

  // Low-mid impact punch gives crits physical weight beneath the ring
  core.tone(215 * (1 - Math.min(0.2, tierPop * 0.02)), 54, 0, 0.13, 0.24, 'triangle');

  const freqs = [
    1180 * pitch,
    1490 * pitch,
    ...(critTier >= 2 ? [1980 * pitch] : []),
    ...(critTier >= 3 ? [2360 * pitch] : []),
  ];
  for (let i = 0; i < freqs.length; i++) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = i === 0 ? 'square' : 'sine';
    osc.frequency.setValueAtTime(freqs[i]! * (0.96 + audioRandom() * 0.08), t);
    osc.frequency.exponentialRampToValueAtTime(freqs[i]! * 0.82, t + 0.17);
    gain.gain.setValueAtTime(i === 0 ? 0.075 : 0.115, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.185);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.195);
    core.trackVoice(0.195);
  }

  core.noiseSweep(5200, 1400, 0.065, 0.21, 'highpass', 0.9);
}

export function playDeathPop(core: AudioCore, isBisect = false): void {
  if (!core.canPlay('death', 38)) return;
  const j = 0.9 + audioRandom() * 0.2;
  // Punchy low pop + crisp harmonic crack + filtered burst
  core.tone(165 * j, 44 * j, 0, 0.125, 0.28, 'triangle');
  core.tone(420 * j, 120 * j, 0, 0.06, 0.1, 'sine');
  core.noiseSweep(1600 * j, 340, 0.085, 0.17, 'bandpass', 1.3);

  if (isBisect) {
    core.tone(2050 * j, 620 * j, 0, 0.11, 0.105, 'triangle');
    core.tone(3100 * j, 1400 * j, 0.008, 0.08, 0.055, 'sine');
    core.noiseSweep(6200, 1500, 0.06, 0.12, 'highpass', 0.8);
  }
}

export function playHeavySlam(core: AudioCore): void {
  if (!core.canPlay('slam', 70)) return;
  // Deep seismic drop + low distorted crunch + debris crackle
  core.tone(132, 28, 0, 0.32, 0.42, 'triangle');
  core.tone(72, 24, 0.01, 0.38, 0.28, 'sine');
  core.tone(190, 48, 0, 0.16, 0.16, 'sawtooth');
  core.noiseSweep(1400, 110, 0.32, 0.32, 'lowpass', 1.1);
  core.noiseSweep(4600, 900, 0.12, 0.18, 'highpass', 0.8);
}

/** Multi-layered explosion boom scaled by intensity (1 = standard, 1.3+ = huge). */
export function playExplosion(core: AudioCore, intensity = 1, key = 'explosion', cooldownMs = 70): void {
  if (!core.canPlay(key, cooldownMs)) return;
  const k = Math.max(0.65, Math.min(1.6, intensity));
  const dur = 0.34 + k * 0.18;
  // Instant sub-bass shockwave punch + roaring low saw + crackling wide noise + high shrapnel snap
  core.tone(148 * (1.12 - k * 0.1), 24, 0, dur, Math.min(0.46, 0.34 * k), 'triangle');
  core.tone(68, 20, 0.015, dur * 1.12, Math.min(0.36, 0.26 * k), 'sine');
  core.tone(160, 38, 0, dur * 0.65, Math.min(0.24, 0.18 * k), 'sawtooth');
  core.noiseSweep(4800, 85, dur, Math.min(0.36, 0.28 * k), 'lowpass', 1.0);
  core.noiseSweep(6400, 1200, 0.14 * k, Math.min(0.26, 0.2 * k), 'highpass', 0.8);
}

/** Dramatic elite / greater-elite defeat boom with resonant golden shatter chord. */
export function playEliteDeath(core: AudioCore, isGreater = false): void {
  if (!core.canPlay('elite_death', 80)) return;
  const dur = isGreater ? 0.68 : 0.52;
  core.tone(130, 24, 0, dur, isGreater ? 0.46 : 0.4, 'triangle');
  core.tone(64, 20, 0.02, dur * 1.1, 0.32, 'sine');
  core.noiseSweep(5400, 110, dur * 0.85, 0.32, 'lowpass', 1.0);
  core.noiseSweep(7200, 1600, 0.18, 0.22, 'highpass', 0.8);
  const chord = isGreater ? [523.25, 783.99, 1046.5, 1567.98] : [440, 659.25, 880];
  for (let i = 0; i < chord.length; i++) {
    core.tone(
      chord[i]!,
      chord[i]! * 0.96,
      0.02 + i * 0.022,
      0.42 + i * 0.06,
      0.095 - i * 0.012,
      i % 2 === 0 ? 'triangle' : 'sine',
    );
  }
}

/** Heavy stone-and-iron crunch when an enemy slams into a wall, pillar, or foe. */
export function playWallSlam(core: AudioCore): void {
  if (!core.canPlay('wall_slam', 60)) return;
  core.tone(185, 42, 0, 0.22, 0.34, 'triangle');
  core.tone(420, 110, 0, 0.12, 0.14, 'square');
  core.noiseSweep(3400, 260, 0.18, 0.26, 'bandpass', 1.1);
  core.noiseSweep(5800, 1400, 0.08, 0.16, 'highpass', 0.8);
}

/** Thunderous stone collapse when a pillar shatters into rubble. */
export function playPillarBreak(core: AudioCore): void {
  if (!core.canPlay('pillar_break', 80)) return;
  core.tone(135, 26, 0, 0.46, 0.42, 'triangle');
  core.tone(74, 22, 0.02, 0.52, 0.3, 'sine');
  core.noiseSweep(2800, 120, 0.46, 0.32, 'lowpass', 1.0);
  core.noiseSweep(5600, 1100, 0.22, 0.22, 'highpass', 0.8, 0.02);
  core.noiseSweep(4200, 800, 0.24, 0.16, 'bandpass', 1.6, 0.1);
}

/** Crisp stony knock when a pillar takes a glancing hit. */
export function playPillarHit(core: AudioCore): void {
  if (!core.canPlay('pillar_hit', 45)) return;
  const j = 0.9 + audioRandom() * 0.2;
  core.tone(360 * j, 120 * j, 0, 0.075, 0.18, 'triangle');
  core.noiseSweep(2400 * j, 620, 0.055, 0.14, 'bandpass', 2.2);
}

export function playEnemyShoot(core: AudioCore): void {
  if (!core.canPlay('enemy_shoot', 110)) return;
  const j = 0.92 + audioRandom() * 0.16;
  // Dark bolt plasma puff + crisp release hiss
  core.tone(420 * j, 118 * j, 0, 0.12, 0.095, 'sawtooth');
  core.tone(190 * j, 76 * j, 0, 0.09, 0.11, 'triangle');
  core.noiseSweep(3200, 720, 0.075, 0.085, 'bandpass', 1.6);
}

export function playPlayerHurt(core: AudioCore): void {
  if (!core.canPlay('hurt', 120)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;

  const saw = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const sg = ctx.createGain();
  saw.type = 'sawtooth';
  saw.frequency.setValueAtTime(165, t);
  saw.frequency.exponentialRampToValueAtTime(52, t + 0.22);
  filter.type = 'lowpass';
  filter.frequency.value = 620;
  sg.gain.setValueAtTime(0.24, t);
  sg.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
  saw.connect(filter);
  filter.connect(sg);
  sg.connect(out);
  saw.start(t);
  saw.stop(t + 0.25);
  core.trackVoice(0.25);

  const sub = ctx.createOscillator();
  const bg = ctx.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(102, t);
  sub.frequency.exponentialRampToValueAtTime(30, t + 0.24);
  bg.gain.setValueAtTime(0.36, t);
  bg.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
  sub.connect(bg);
  bg.connect(out);
  sub.start(t);
  sub.stop(t + 0.28);
  core.trackVoice(0.28);

  // Sharp crunch transient so taking a hit breaks through dense combat audio
  core.noiseSweep(4400, 620, 0.11, 0.24, 'bandpass', 1.1);
}

export function playPlayerDefeat(core: AudioCore): void {
  if (!core.canPlay('defeat', 300)) return;
  core.tone(118, 22, 0, 0.92, 0.44, 'triangle');
  core.tone(68, 20, 0.04, 1.05, 0.34, 'sine');
  core.noiseSweep(2400, 95, 0.72, 0.24, 'lowpass', 0.9);
  core.tone(293.66, 212, 0.05, 0.85, 0.16, 'sine');
  core.tone(440, 293.66, 0.09, 0.78, 0.11, 'triangle');
  core.tone(174.61, 130.81, 0.14, 0.9, 0.12, 'triangle');
}
