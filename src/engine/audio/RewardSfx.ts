import type { AudioCore } from './AudioCore';
import { PENTATONIC_RATIOS } from './AudioCore';

export function playChestSpawn(core: AudioCore, tier = 1): void {
  if (!core.canPlay('chest_spawn', 120)) return;
  const base = tier >= 3 ? 523.25 : tier === 2 ? 440 : 392;
  [1, 1.25, 1.5].forEach((m, i) => {
    core.toneVoice({
      type: 'triangle',
      f0: base * m,
      delay: i * 0.055,
      dur: 0.28,
      vol: 0.11,
      attack: 0.015,
      stop: 0.3,
      track: 0.32,
    });
  });
}

export function playChestOpen(core: AudioCore, tier = 1): void {
  if (!core.canPlay('chest_open', 120)) return;
  // Lid-pop thump + airy burst underneath the sparkle arpeggio.
  core.toneVoice({
    type: 'triangle',
    f0: tier >= 3 ? 210 : 175,
    f1: 52,
    f1At: 0.22,
    dur: 0.26,
    vol: 0.3,
    attack: 0,
    stop: 0.28,
    track: 0.3,
  });
  core.noiseVoice({ f0: 900, f1: 3200, f1At: 0.16, dur: 0.2, vol: 0.16, stop: 0.22, track: 0.24 });
  const notes = tier >= 3 ? [523, 659, 784, 1046] : tier === 2 ? [440, 554, 659] : [392, 494, 587];
  notes.forEach((f, i) => {
    core.toneVoice({ f0: f, delay: i * 0.05, dur: 0.34, vol: 0.13, attack: 0.012, stop: 0.36, track: 0.38 });
  });
}

export function playChestRattle(core: AudioCore, tier = 1): void {
  if (!core.canPlay('chest_rattle', 90)) return;
  const base = tier >= 3 ? 720 : tier === 2 ? 620 : 520;
  [0, 0.07].forEach((off, i) => {
    core.toneVoice({
      type: 'square',
      f0: base * (i === 0 ? 1 : 0.82),
      delay: off,
      dur: 0.045,
      vol: 0.05,
      attack: 0,
      stop: 0.05,
      track: 0.06,
    });
  });
  core.noiseVoice({ type: 'highpass', f0: 2800, dur: 0.05, vol: 0.09, stop: 0.06, track: 0.07 });
}

export function playChestCharge(core: AudioCore, tier = 1): void {
  if (!core.canPlay('chest_charge', 200)) return;
  const start = tier >= 3 ? 340 : tier === 2 ? 300 : 260;
  core.toneVoice({
    type: 'sawtooth',
    f0: start,
    f1: start * 2.6,
    f1At: 0.42,
    dur: 0.46,
    vol: 0.07,
    attack: 0.1,
    stop: 0.48,
    track: 0.5,
    filter: { type: 'lowpass', f0: 700, f1: 2600, f1At: 0.42 },
  });
}

export function playChestReveal(core: AudioCore, tier = 1): void {
  if (!core.canPlay('chest_reveal', 200)) return;
  core.toneVoice({
    type: 'triangle',
    f0: tier >= 3 ? 196 : 165,
    f1: 58,
    f1At: 0.3,
    dur: 0.34,
    vol: 0.24,
    attack: 0.015,
    stop: 0.36,
    track: 0.38,
  });
  const notes = tier >= 3 ? [784, 1046] : tier === 2 ? [659, 880] : [587, 784];
  notes.forEach((f, i) => {
    const d = 0.05 + i * 0.06;
    core.toneVoice({ f0: f, delay: d, dur: 0.25, vol: 0.1, attack: 0.015, stop: 0.27, track: 0.36 });
  });
}

export function playChestCardFlip(core: AudioCore, step = 1): void {
  if (!core.canPlay('chest_card', 80)) return;
  const freq = 659.25 * PENTATONIC_RATIOS[Math.min(PENTATONIC_RATIOS.length - 1, Math.max(0, step - 1))]!;
  core.toneVoice({ f0: freq, dur: 0.22, vol: 0.1, attack: 0.01, stop: 0.24, track: 0.26 });
}

export function playGemPickup(core: AudioCore, value = 1): void {
  if (!core.canPlay('gem', 35)) return;
  const ctx = core.ctx!;
  const t = ctx.currentTime;

  if (t - core.lastGemTime > 0.4) {
    core.gemStreak = 0;
  } else {
    core.gemStreak = Math.min(PENTATONIC_RATIOS.length - 1, core.gemStreak + 1);
  }
  core.lastGemTime = t;

  const freq = 523.25 * PENTATONIC_RATIOS[core.gemStreak]!;
  if (value >= 8) core.tone(freq * 1.5, freq * 1.5, 0.035, 0.19, 0.045);
  core.toneVoice({ f0: freq, dur: 0.14, vol: 0.14, attack: 0.008, stop: 0.15, track: 0.15 });
}

export function playLevelUp(core: AudioCore): void {
  if (!core.canPlay('level_up', 120)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const notes = [440, 554.37, 659.25];

  for (let i = 0; i < notes.length; i++) {
    const start = t + i * 0.075;
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const g = ctx.createGain();
    oscA.type = 'triangle';
    oscB.type = 'sine';
    oscA.frequency.setValueAtTime(notes[i]!, start);
    oscB.frequency.setValueAtTime(notes[i]! * 1.006, start);

    g.gain.setValueAtTime(0.001, start);
    g.gain.linearRampToValueAtTime(0.15, start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, start + 0.36);

    oscA.connect(g);
    oscB.connect(g);
    g.connect(out);
    oscA.start(start);
    oscB.start(start);
    oscA.stop(start + 0.38);
    oscB.stop(start + 0.38);
    core.trackVoice(0.42);
  }
}

export function playSkillUnlock(core: AudioCore, rank = 1): void {
  if (!core.canPlay('skill_unlock', 80)) return;
  const base = 523.25 * PENTATONIC_RATIOS[Math.min(rank - 1, 3)]!;
  core.tone(base, base, 0, 0.25, 0.12, 'triangle');
  core.tone(base * 1.5, base * 1.5, 0.06, 0.25, 0.12, 'triangle');
}

export function playSkillPoint(core: AudioCore): void {
  if (!core.canPlay('skill_point', 150)) return;
  core.tone(783.99, 783.99, 0, 0.18, 0.11, 'sine');
  core.tone(1174.66, 1174.66, 0.07, 0.3, 0.1, 'sine');
}

export function playSkillDenied(core: AudioCore): void {
  if (!core.canPlay('skill_denied', 150)) return;
  core.toneVoice({
    type: 'triangle',
    f0: 165,
    f1: 72,
    f1At: 0.13,
    dur: 0.15,
    vol: 0.16,
    attack: 0,
    stop: 0.16,
    track: 0.18,
  });
}
