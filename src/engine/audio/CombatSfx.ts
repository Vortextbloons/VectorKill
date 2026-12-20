import type { AudioCore } from "./AudioCore";

export function playArrowShot(core: AudioCore, isEcho = false): void {
  if (!core.canPlay(isEcho ? 'arrow_echo' : 'arrow', 45)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(isEcho ? 680 : 880, t);
  osc.frequency.exponentialRampToValueAtTime(220, t + 0.085);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(isEcho ? 0.09 : 0.14, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.1);
  core.trackVoice(0.1);
}

export function playDash(core: AudioCore): void {
  if (!core.canPlay('dash', 80)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(600, t);
    filter.frequency.exponentialRampToValueAtTime(2400, t + 0.07);
    filter.frequency.exponentialRampToValueAtTime(420, t + 0.2);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.26, t + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(t);
    src.stop(t + 0.23);
    core.trackVoice(0.23);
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
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const jitter = 0.88 + Math.random() * 0.24;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(260 * jitter, t);
  osc.frequency.exponentialRampToValueAtTime(90 * jitter, t + 0.045);

  gain.gain.setValueAtTime(0.22, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);

  osc.connect(gain);
  gain.connect(out);
  osc.start(t);
  osc.stop(t + 0.06);
  core.trackVoice(0.06);
}

export function playCritOrBreak(core: AudioCore, critTier = 1): void {
  if (!core.canPlay('crit', 45)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const tierPop = Math.max(0, Math.min(Math.round(critTier) - 1, 8));
  const pitch = 1 + 0.09 * tierPop;

  const freqs = [1180 * pitch, 1490 * pitch, ...(critTier >= 3 ? [2360 * pitch] : [])];
  for (let i = 0; i < freqs.length; i++) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = i === 0 ? 'square' : 'sine';
    osc.frequency.setValueAtTime(freqs[i]! * (0.96 + Math.random() * 0.08), t);
    osc.frequency.exponentialRampToValueAtTime(freqs[i]! * 0.82, t + 0.16);
    gain.gain.setValueAtTime(i === 0 ? 0.07 : 0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.18);
    core.trackVoice(0.18);
  }

  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2400;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(t);
    src.stop(t + 0.05);
    core.trackVoice(0.05);
  }
}

export function playDeathPop(core: AudioCore, isBisect = false): void {
  if (!core.canPlay('death', 38)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;

  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(140 * (0.92 + Math.random() * 0.16), t);
  osc.frequency.exponentialRampToValueAtTime(50, t + 0.09);
  g.gain.setValueAtTime(0.24, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.11);
  core.trackVoice(0.11);

  if (isBisect) {
    const slice = ctx.createOscillator();
    const sg = ctx.createGain();
    slice.type = 'triangle';
    slice.frequency.setValueAtTime(1920 + Math.random() * 260, t);
    slice.frequency.exponentialRampToValueAtTime(680, t + 0.085);
    sg.gain.setValueAtTime(0.085, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    slice.connect(sg);
    sg.connect(out);
    slice.start(t);
    slice.stop(t + 0.1);
    core.trackVoice(0.1);
  }

  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, t);
    filter.Q.value = 1.6;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.12, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(out);
    src.start(t);
    src.stop(t + 0.055);
    core.trackVoice(0.055);
  }
}

export function playHeavySlam(core: AudioCore): void {
  if (!core.canPlay('slam', 70)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;

  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(125, t);
  osc.frequency.exponentialRampToValueAtTime(34, t + 0.24);
  g.gain.setValueAtTime(0.38, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.3);
  core.trackVoice(0.3);

  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(850, t);
    filter.frequency.exponentialRampToValueAtTime(140, t + 0.22);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.24, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(out);
    src.start(t);
    src.stop(t + 0.25);
    core.trackVoice(0.25);
  }
}

export function playEnemyShoot(core: AudioCore): void {
  if (!core.canPlay('enemy_shoot', 110)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(340, t);
  osc.frequency.exponentialRampToValueAtTime(150, t + 0.1);
  g.gain.setValueAtTime(0.045, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.12);
  core.trackVoice(0.12);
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
  saw.frequency.setValueAtTime(145, t);
  saw.frequency.exponentialRampToValueAtTime(58, t + 0.18);
  filter.type = 'lowpass';
  filter.frequency.value = 520;
  sg.gain.setValueAtTime(0.2, t);
  sg.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
  saw.connect(filter);
  filter.connect(sg);
  sg.connect(out);
  saw.start(t);
  saw.stop(t + 0.22);
  core.trackVoice(0.22);

  const sub = ctx.createOscillator();
  const bg = ctx.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(92, t);
  sub.frequency.exponentialRampToValueAtTime(34, t + 0.2);
  bg.gain.setValueAtTime(0.32, t);
  bg.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
  sub.connect(bg);
  bg.connect(out);
  sub.start(t);
  sub.stop(t + 0.24);
  core.trackVoice(0.24);
}

export function playPlayerDefeat(core: AudioCore): void {
  if (!core.canPlay('defeat', 300)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;

  const sub = ctx.createOscillator();
  const sg = ctx.createGain();
  sub.type = 'triangle';
  sub.frequency.setValueAtTime(110, t);
  sub.frequency.exponentialRampToValueAtTime(28, t + 0.72);
  sg.gain.setValueAtTime(0.001, t);
  sg.gain.linearRampToValueAtTime(0.4, t + 0.02);
  sg.gain.exponentialRampToValueAtTime(0.001, t + 0.78);
  sub.connect(sg);
  sg.connect(out);
  sub.start(t);
  sub.stop(t + 0.8);
  core.trackVoice(0.8);

  const bell = ctx.createOscillator();
  const bg = ctx.createGain();
  bell.type = 'sine';
  bell.frequency.setValueAtTime(293.66, t + 0.06);
  bell.frequency.exponentialRampToValueAtTime(220, t + 0.65);
  bg.gain.setValueAtTime(0.001, t + 0.06);
  bg.gain.linearRampToValueAtTime(0.14, t + 0.09);
  bg.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
  bell.connect(bg);
  bg.connect(out);
  bell.start(t + 0.06);
  bell.stop(t + 0.72);
  core.trackVoice(0.72);
}
