import type { AudioCore } from "./AudioCore";

export function playStarfall(core: AudioCore): void {
  if (!core.canPlay('starfall', 160)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(1280, t);
  osc.frequency.exponentialRampToValueAtTime(340, t + 0.32);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(0.12, t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.36);
  core.trackVoice(0.36);
}

export function playLightning(core: AudioCore): void {
  if (!core.canPlay('lightning', 75)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(1600, t);
  osc.frequency.exponentialRampToValueAtTime(240, t + 0.08);
  g.gain.setValueAtTime(0.08, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.1);
  core.trackVoice(0.1);
}

export function playShrineCharge(core: AudioCore, progress: number): void {
  if (!core.canPlay('shrine_charge', 180)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  const base = 320 + Math.min(1, Math.max(0, progress)) * 520;
  osc.frequency.setValueAtTime(base, t);
  osc.frequency.exponentialRampToValueAtTime(base * 1.18, t + 0.14);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(0.11, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.18);
  core.trackVoice(0.18);
}

export function playShrineActivate(core: AudioCore): void {
  if (!core.canPlay('shrine_activate', 160)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;

  const gong = ctx.createOscillator();
  const gg = ctx.createGain();
  gong.type = 'triangle';
  gong.frequency.setValueAtTime(140, t);
  gong.frequency.exponentialRampToValueAtTime(68, t + 0.65);
  gg.gain.setValueAtTime(0.001, t);
  gg.gain.linearRampToValueAtTime(0.32, t + 0.015);
  gg.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
  gong.connect(gg);
  gg.connect(out);
  gong.start(t);
  gong.stop(t + 0.75);
  core.trackVoice(0.75);

  const chord = [523.25, 659.25, 783.99, 1046.5];
  for (let i = 0; i < chord.length; i++) {
    const start = t + i * 0.045;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(chord[i]!, start);
    g.gain.setValueAtTime(0.001, start);
    g.gain.linearRampToValueAtTime(0.1, start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, start + 0.5);
    osc.connect(g);
    g.connect(out);
    osc.start(start);
    osc.stop(start + 0.52);
    core.trackVoice(0.55);
  }
}

export function playWindstreamBoost(core: AudioCore): void {
  if (!core.canPlay('windstream', 140)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;

  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 2.6;
    filter.frequency.setValueAtTime(420, t);
    filter.frequency.exponentialRampToValueAtTime(2100, t + 0.16);
    filter.frequency.exponentialRampToValueAtTime(680, t + 0.34);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.24, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);

    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(t);
    src.stop(t + 0.36);
    core.trackVoice(0.36);
  }
}

export function playBrazierExplode(core: AudioCore): void {
  if (!core.canPlay('brazier_explode', 65)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;

  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sawtooth';
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(420, t);
  lp.frequency.exponentialRampToValueAtTime(85, t + 0.3);

  osc.frequency.setValueAtTime(118, t);
  osc.frequency.exponentialRampToValueAtTime(28, t + 0.32);
  g.gain.setValueAtTime(0.38, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
  osc.connect(lp);
  lp.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.36);
  core.trackVoice(0.36);

  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1150, t);
    filter.frequency.exponentialRampToValueAtTime(260, t + 0.28);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.3, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(out);
    src.start(t);
    src.stop(t + 0.32);
    core.trackVoice(0.32);
  }
}

export function playZoneEnter(core: AudioCore): void {
  if (!core.canPlay('zone_enter', 900)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;

  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(392, t);
  osc.frequency.exponentialRampToValueAtTime(523.25, t + 0.14);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(0.075, t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.38);
  core.trackVoice(0.38);
}

export function playVacuumPulse(core: AudioCore): void {
  if (!core.canPlay('vacuum', 90)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;

  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(420, t);
  osc.frequency.exponentialRampToValueAtTime(110, t + 0.16);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(0.12, t + 0.04);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.19);
  core.trackVoice(0.19);
}

export function playAbilityReady(core: AudioCore, slotNum = 1): void {
  if (!core.canPlay('ability_ready_' + Math.round(slotNum), 260)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const base = slotNum >= 2 ? 784 : 659.25;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(base, t);
  osc.frequency.setValueAtTime(base * 1.25, t + 0.045);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(0.075, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + 0.2);
  core.trackVoice(0.2);
}

export function playFlowState(core: AudioCore): void {
  if (!core.canPlay('flow_state', 800)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  const chord = [523.25, 659.25, 987.77];
  for (let i = 0; i < chord.length; i++) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(chord[i]!, t + i * 0.03);
    g.gain.setValueAtTime(0.001, t + i * 0.03);
    g.gain.linearRampToValueAtTime(0.08, t + i * 0.03 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.36 + i * 0.04);
    osc.connect(g);
    g.connect(out);
    osc.start(t + i * 0.03);
    osc.stop(t + 0.42 + i * 0.04);
    core.trackVoice(0.45);
  }
}

export function playVelocityEdge(core: AudioCore): void {
  if (!core.canPlay('velocity_edge', 140)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(620, t);
    filter.frequency.exponentialRampToValueAtTime(2100, t + 0.09);
    filter.frequency.exponentialRampToValueAtTime(700, t + 0.16);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.11, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(t);
    src.stop(t + 0.18);
    core.trackVoice(0.18);
  }
  core.tone(720, 1440, 0, 0.11, 0.04, 'sine');
}

export function playStormAegisPulse(core: AudioCore): void {
  if (!core.canPlay('storm_aegis_pulse', 120)) return;
  core.tone(196, 58, 0, 0.34, 0.3, 'triangle');
  core.tone(659, 988, 0.02, 0.3, 0.12, 'sine');
  core.tone(1318, 1760, 0.05, 0.22, 0.07, 'sine');
}

export function playAegisOverflow(core: AudioCore): void {
  if (!core.canPlay('aegis_overflow', 300)) return;
  core.tone(740, 1108, 0, 0.18, 0.07, 'sine');
  core.tone(1108, 1479, 0.05, 0.16, 0.05, 'sine');
}

export function playStoredKinetic(core: AudioCore): void {
  if (!core.canPlay('stored_kinetic', 150)) return;
  core.tone(320, 980, 0, 0.18, 0.12, 'triangle');
  core.tone(1440, 1920, 0.04, 0.14, 0.07, 'sine');
}

export function playSkybreakerSlam(core: AudioCore): void {
  if (!core.canPlay('skybreaker_slam', 80)) return;
  core.tone(170, 38, 0, 0.34, 0.34, 'triangle');
  core.tone(2600, 320, 0, 0.09, 0.13, 'square');
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1600;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(t);
    src.stop(t + 0.1);
    core.trackVoice(0.1);
  }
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
