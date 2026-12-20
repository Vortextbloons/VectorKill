import type { AudioCore } from "./AudioCore";
import { PENTATONIC_RATIOS } from "./AudioCore";

export function playChestSpawn(core: AudioCore, tier = 1): void {
  if (!core.canPlay('chest_spawn', 120)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const base = tier >= 3 ? 523.25 : tier === 2 ? 440 : 392;
  [1, 1.25, 1.5].forEach((m, i) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(base * m, t + i * 0.055);
    g.gain.setValueAtTime(0.001, t + i * 0.055);
    g.gain.linearRampToValueAtTime(0.11, t + i * 0.055 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.055 + 0.28);
    osc.connect(g);
    g.connect(out);
    osc.start(t + i * 0.055);
    osc.stop(t + i * 0.055 + 0.3);
    core.trackVoice(0.32);
  });
}

export function playChestOpen(core: AudioCore, tier = 1): void {
  if (!core.canPlay('chest_open', 120)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  // Lid-pop thump + airy burst underneath the sparkle arpeggio.
  const thump = ctx.createOscillator();
  const tg = ctx.createGain();
  thump.type = 'triangle';
  thump.frequency.setValueAtTime(tier >= 3 ? 210 : 175, t);
  thump.frequency.exponentialRampToValueAtTime(52, t + 0.22);
  tg.gain.setValueAtTime(0.3, t);
  tg.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
  thump.connect(tg);
  tg.connect(out);
  thump.start(t);
  thump.stop(t + 0.28);
  core.trackVoice(0.3);
  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.exponentialRampToValueAtTime(3200, t + 0.16);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.16, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(out);
    src.start(t);
    src.stop(t + 0.22);
    core.trackVoice(0.24);
  }
  const notes = tier >= 3 ? [523, 659, 784, 1046] : tier === 2 ? [440, 554, 659] : [392, 494, 587];
  notes.forEach((f, i) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, t + i * 0.05);
    g.gain.setValueAtTime(0.001, t + i * 0.05);
    g.gain.linearRampToValueAtTime(0.13, t + i * 0.05 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.05 + 0.34);
    osc.connect(g);
    g.connect(out);
    osc.start(t + i * 0.05);
    osc.stop(t + i * 0.05 + 0.36);
    core.trackVoice(0.38);
  });
}

export function playChestRattle(core: AudioCore, tier = 1): void {
  if (!core.canPlay('chest_rattle', 90)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const base = tier >= 3 ? 720 : tier === 2 ? 620 : 520;
  [0, 0.07].forEach((off, i) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(base * (i === 0 ? 1 : 0.82), t + off);
    g.gain.setValueAtTime(0.05, t + off);
    g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.045);
    osc.connect(g);
    g.connect(out);
    osc.start(t + off);
    osc.stop(t + off + 0.05);
    core.trackVoice(0.06);
  });
  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2800;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.09, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(out);
    src.start(t);
    src.stop(t + 0.06);
    core.trackVoice(0.07);
  }
}

export function playChestCharge(core: AudioCore, tier = 1): void {
  if (!core.canPlay('chest_charge', 200)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const start = tier >= 3 ? 340 : tier === 2 ? 300 : 260;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(start, t);
  osc.frequency.exponentialRampToValueAtTime(start * 2.6, t + 0.42);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(700, t);
  lp.frequency.exponentialRampToValueAtTime(2600, t + 0.42);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(0.07, t + 0.1);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.46);
  osc.connect(lp);
  lp.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.48);
  core.trackVoice(0.5);
}

export function playChestReveal(core: AudioCore, tier = 1): void {
  if (!core.canPlay('chest_reveal', 200)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const sub = ctx.createOscillator();
  const sg = ctx.createGain();
  sub.type = 'triangle';
  sub.frequency.setValueAtTime(tier >= 3 ? 196 : 165, t);
  sub.frequency.exponentialRampToValueAtTime(58, t + 0.3);
  sg.gain.setValueAtTime(0.001, t);
  sg.gain.linearRampToValueAtTime(0.24, t + 0.015);
  sg.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
  sub.connect(sg);
  sg.connect(out);
  sub.start(t);
  sub.stop(t + 0.36);
  core.trackVoice(0.38);
  const notes = tier >= 3 ? [784, 1046] : tier === 2 ? [659, 880] : [587, 784];
  notes.forEach((f, i) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, t + 0.05 + i * 0.06);
    g.gain.setValueAtTime(0.001, t + 0.05 + i * 0.06);
    g.gain.linearRampToValueAtTime(0.1, t + 0.07 + i * 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3 + i * 0.06);
    osc.connect(g);
    g.connect(out);
    osc.start(t + 0.05 + i * 0.06);
    osc.stop(t + 0.32 + i * 0.06);
    core.trackVoice(0.36);
  });
}

export function playChestCardFlip(core: AudioCore, step = 1): void {
  if (!core.canPlay('chest_card', 80)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const freq = 659.25 * PENTATONIC_RATIOS[Math.min(PENTATONIC_RATIOS.length - 1, Math.max(0, step - 1))]!;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(0.1, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.24);
  core.trackVoice(0.26);
}

export function playGemPickup(core: AudioCore, value = 1): void {
  if (!core.canPlay('gem', 35)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;

  if (t - core.lastGemTime > 0.4) {
    core.gemStreak = 0;
  } else {
    core.gemStreak = Math.min(PENTATONIC_RATIOS.length - 1, core.gemStreak + 1);
  }
  core.lastGemTime = t;

  const freq = 523.25 * PENTATONIC_RATIOS[core.gemStreak]!;
  if (value >= 8) core.tone(freq * 1.5, freq * 1.5, 0.035, 0.19, 0.045);
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(0.14, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.15);
  core.trackVoice(0.15);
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
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(165, t);
  osc.frequency.exponentialRampToValueAtTime(72, t + 0.13);
  g.gain.setValueAtTime(0.16, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.16);
  core.trackVoice(0.18);
}
