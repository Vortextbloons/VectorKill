import type { AudioCore } from "./AudioCore";
import { playHeavySlam } from "./CombatSfx";

export function playGaleBurst(core: AudioCore): void {
  if (!core.canPlay('gale_burst', 65)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;

  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(520, t);
  osc.frequency.exponentialRampToValueAtTime(140, t + 0.18);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(0.22, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.21);
  core.trackVoice(0.21);

  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.8;
    filter.frequency.setValueAtTime(2200, t);
    filter.frequency.exponentialRampToValueAtTime(480, t + 0.18);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.22, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(out);
    src.start(t);
    src.stop(t + 0.2);
    core.trackVoice(0.2);
  }
}

export function playTempestDraw(core: AudioCore): void {
  if (!core.canPlay('tempest', 100)) return;
  playHeavySlam(core);
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const freqs = [1567.98, 2093, 2637.02];
  for (let i = 0; i < freqs.length; i++) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = i === 0 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freqs[i]!, t + i * 0.018);
    osc.frequency.exponentialRampToValueAtTime(freqs[i]! * 0.78, t + 0.28 + i * 0.04);
    g.gain.setValueAtTime(0.001, t + i * 0.018);
    g.gain.linearRampToValueAtTime(0.085, t + i * 0.018 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.34 + i * 0.04);
    osc.connect(g);
    g.connect(out);
    osc.start(t + i * 0.018);
    osc.stop(t + 0.38 + i * 0.04);
    core.trackVoice(0.42);
  }
}

export function playChargeStart(core: AudioCore): void {
  if (!core.canPlay('charge_start', 120)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sawtooth';
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(320, t);
  lp.frequency.exponentialRampToValueAtTime(1600, t + 0.65);
  osc.frequency.setValueAtTime(160, t);
  osc.frequency.exponentialRampToValueAtTime(520, t + 0.72);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(0.11, t + 0.08);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
  osc.connect(lp);
  lp.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.78);
  core.trackVoice(0.78);
}

export function playChargeTick(core: AudioCore, progress: number): void {
  if (!core.canPlay('charge_tick', 95)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const freq = 420 + Math.max(0, Math.min(1, progress)) * 780;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(freq * 1.12, t + 0.09);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(0.08 + progress * 0.05, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.12);
  core.trackVoice(0.12);
}

export function playChargedShot(core: AudioCore): void {
  if (!core.canPlay('charged_shot', 120)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;

  const sub = ctx.createOscillator();
  const sg = ctx.createGain();
  sub.type = 'triangle';
  sub.frequency.setValueAtTime(220, t);
  sub.frequency.exponentialRampToValueAtTime(38, t + 0.36);
  sg.gain.setValueAtTime(0.42, t);
  sg.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
  sub.connect(sg);
  sg.connect(out);
  sub.start(t);
  sub.stop(t + 0.42);
  core.trackVoice(0.42);

  const beam = ctx.createOscillator();
  const bg = ctx.createGain();
  beam.type = 'sawtooth';
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.6;
  bp.frequency.setValueAtTime(1800, t);
  bp.frequency.exponentialRampToValueAtTime(420, t + 0.28);
  beam.frequency.setValueAtTime(980, t);
  beam.frequency.exponentialRampToValueAtTime(180, t + 0.3);
  bg.gain.setValueAtTime(0.22, t);
  bg.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
  beam.connect(bp);
  bp.connect(bg);
  bg.connect(out);
  beam.start(t);
  beam.stop(t + 0.34);
  core.trackVoice(0.34);

  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1200, t);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.24, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    src.connect(hp);
    hp.connect(ng);
    ng.connect(out);
    src.start(t);
    src.stop(t + 0.18);
    core.trackVoice(0.18);
  }
}

export function playFrostShatter(core: AudioCore): void {
  if (!core.canPlay('frost_shatter', 60)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const notes = [1760, 2349.32, 3135.96];
  for (let i = 0; i < notes.length; i++) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(notes[i]! * (0.94 + Math.random() * 0.12), t + i * 0.014);
    g.gain.setValueAtTime(0.075, t + i * 0.014);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15 + i * 0.02);
    osc.connect(g);
    g.connect(out);
    osc.start(t + i * 0.014);
    osc.stop(t + 0.18 + i * 0.02);
    core.trackVoice(0.2);
  }
}

export function playCrossCut(core: AudioCore): void {
  if (!core.canPlay('cross_cut', 55)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  for (const f of [1320, 1760]) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, t);
    osc.frequency.exponentialRampToValueAtTime(480, t + 0.09);
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.11);
    core.trackVoice(0.11);
  }
}

export function playTetherPin(core: AudioCore): void {
  if (!core.canPlay('tether_pin', 45)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1480, t);
  osc.frequency.exponentialRampToValueAtTime(720, t + 0.055);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(0.09, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.08);
  core.trackVoice(0.08);
  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 4;
    f.frequency.setValueAtTime(2600, t);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.07, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    src.connect(f);
    f.connect(ng);
    ng.connect(out);
    src.start(t);
    src.stop(t + 0.05);
    core.trackVoice(0.05);
  }
}

export function playTetherDetonate(core: AudioCore): void {
  if (!core.canPlay('tether_detonate', 70)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const sub = ctx.createOscillator();
  const sg = ctx.createGain();
  sub.type = 'triangle';
  sub.frequency.setValueAtTime(190, t);
  sub.frequency.exponentialRampToValueAtTime(42, t + 0.24);
  sg.gain.setValueAtTime(0.32, t);
  sg.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
  sub.connect(sg);
  sg.connect(out);
  sub.start(t);
  sub.stop(t + 0.3);
  core.trackVoice(0.3);
  const notes = [987.77, 1318.51, 1975.53];
  for (let i = 0; i < notes.length; i++) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = i === 0 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(notes[i]! * (0.94 + Math.random() * 0.12), t + i * 0.018);
    osc.frequency.exponentialRampToValueAtTime(notes[i]! * 0.72, t + 0.2 + i * 0.03);
    g.gain.setValueAtTime(0.001, t + i * 0.018);
    g.gain.linearRampToValueAtTime(0.09, t + i * 0.018 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24 + i * 0.03);
    osc.connect(g);
    g.connect(out);
    osc.start(t + i * 0.018);
    osc.stop(t + 0.28 + i * 0.03);
    core.trackVoice(0.32);
  }
  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(1800, t);
    f.frequency.exponentialRampToValueAtTime(420, t + 0.2);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.2, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    src.connect(f);
    f.connect(ng);
    ng.connect(out);
    src.start(t);
    src.stop(t + 0.24);
    core.trackVoice(0.24);
  }
}

export function playBastionDraw(core: AudioCore): void {
  if (!core.canPlay('bastion_draw', 120)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(196, t);
  osc.frequency.exponentialRampToValueAtTime(392, t + 0.18);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(0.16, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.28);
  core.trackVoice(0.28);
  core.tone(784, 1174.66, 0.04, 0.2, 0.07, 'sine');
}

export function playOverPierce(core: AudioCore): void {
  if (!core.canPlay('over_pierce', 60)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const notes = [1174.66, 1567.98, 2093];
  for (let i = 0; i < notes.length; i++) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(notes[i]!, t + i * 0.022);
    osc.frequency.exponentialRampToValueAtTime(notes[i]! * 1.12, t + i * 0.022 + 0.09);
    g.gain.setValueAtTime(0.001, t + i * 0.022);
    g.gain.linearRampToValueAtTime(0.075, t + i * 0.022 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.022 + 0.16);
    osc.connect(g);
    g.connect(out);
    osc.start(t + i * 0.022);
    osc.stop(t + i * 0.022 + 0.18);
    core.trackVoice(0.2);
  }
}

export function playGhostAnchor(core: AudioCore): void {
  if (!core.canPlay('ghost_anchor', 120)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 2.4;
    f.frequency.setValueAtTime(480, t);
    f.frequency.exponentialRampToValueAtTime(1900, t + 0.12);
    f.frequency.exponentialRampToValueAtTime(360, t + 0.28);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.001, t);
    ng.gain.linearRampToValueAtTime(0.2, t + 0.025);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    src.connect(f);
    f.connect(ng);
    ng.connect(out);
    src.start(t);
    src.stop(t + 0.32);
    core.trackVoice(0.32);
  }
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(330, t);
  osc.frequency.exponentialRampToValueAtTime(165, t + 0.18);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(0.12, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.24);
  core.trackVoice(0.24);
}

export function playBrittleFrost(core: AudioCore): void {
  if (!core.canPlay('brittle_frost', 60)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const notes = [1318.51, 1975.53, 2637.02, 3135.96];
  for (let i = 0; i < notes.length; i++) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(notes[i]!, t + i * 0.012);
    g.gain.setValueAtTime(0.001, t + i * 0.012);
    g.gain.linearRampToValueAtTime(0.065, t + i * 0.012 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.012 + 0.17);
    osc.connect(g);
    g.connect(out);
    osc.start(t + i * 0.012);
    osc.stop(t + i * 0.012 + 0.19);
    core.trackVoice(0.2);
  }
  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 3400;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.1, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    src.connect(f);
    f.connect(ng);
    ng.connect(out);
    src.start(t);
    src.stop(t + 0.08);
    core.trackVoice(0.08);
  }
}

export function playCinderTick(core: AudioCore): void {
  if (!core.canPlay('cinder_tick', 110)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(2200, t);
    f.frequency.exponentialRampToValueAtTime(900, t + 0.05);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.045, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    src.connect(f);
    f.connect(ng);
    ng.connect(out);
    src.start(t);
    src.stop(t + 0.07);
    core.trackVoice(0.07);
  }
}

export function playCinderProc(core: AudioCore): void {
  if (!core.canPlay('cinder_proc', 75)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(1600, t);
  lp.frequency.exponentialRampToValueAtTime(260, t + 0.22);
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(280, t);
  osc.frequency.exponentialRampToValueAtTime(64, t + 0.24);
  g.gain.setValueAtTime(0.22, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
  osc.connect(lp);
  lp.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.28);
  core.trackVoice(0.28);
  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(1300, t);
    f.frequency.exponentialRampToValueAtTime(320, t + 0.2);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.2, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    src.connect(f);
    f.connect(ng);
    ng.connect(out);
    src.start(t);
    src.stop(t + 0.24);
    core.trackVoice(0.24);
  }
}
