import type { AudioCore } from './AudioCore';

export function playPhasePulse(core: AudioCore): void {
  if (!core.canPlay('phase_pulse', 140)) return;
  core.tone(540, 110, 0, 0.24, 0.16, 'sine');
  core.tone(1080, 320, 0.02, 0.18, 0.09, 'triangle');
  core.noiseSweep(3600, 420, 0.18, 0.14);
}

export function playTitanRetaliate(core: AudioCore): void {
  if (!core.canPlay('titan_retaliate', 160)) return;
  core.tone(128, 34, 0, 0.36, 0.34, 'triangle');
  core.tone(440, 415, 0, 0.28, 0.12, 'square');
  core.tone(880, 820, 0.015, 0.32, 0.08, 'triangle');
  core.noiseSweep(2800, 180, 0.24, 0.22);
}

export function playSlipstreamBoom(core: AudioCore): void {
  if (!core.canPlay('slipstream_boom', 110)) return;
  core.noiseSweep(680, 4400, 0.09, 0.14);
  core.noiseSweep(4400, 600, 0.14, 0.12);
  core.tone(310, 880, 0, 0.12, 0.09, 'triangle');
}

export function playBloodTempoWhip(core: AudioCore): void {
  if (!core.canPlay('blood_tempo_whip', 95)) return;
  core.noiseSweep(4200, 650, 0.11, 0.16);
  core.tone(760, 190, 0, 0.11, 0.12, 'sawtooth');
  core.tone(1140, 1520, 0.04, 0.12, 0.07, 'sine');
}

export function playResonantPing(core: AudioCore, tier = 1): void {
  if (!core.canPlay('resonant_ping', 85)) return;
  const pitch = 1 + Math.min(4, Math.max(0, tier - 1)) * 0.12;
  core.tone(1046.5 * pitch, 1042 * pitch, 0, 0.38, 0.11, 'sine');
  core.tone(2093 * pitch, 2080 * pitch, 0.01, 0.28, 0.055, 'triangle');
  core.tone(3136 * pitch, 3110 * pitch, 0.02, 0.2, 0.035, 'sine');
}

export function playStillEyeShutter(core: AudioCore): void {
  if (!core.canPlay('still_eye_shutter', 160)) return;
  core.tone(180, 68, 0, 0.24, 0.16, 'sine');
  core.tone(1480, 740, 0, 0.055, 0.11, 'triangle');
  core.tone(2200, 1100, 0.035, 0.05, 0.08, 'square');
  core.noiseSweep(5200, 1200, 0.06, 0.14);
}

export function playEchoRhythmBeat(core: AudioCore): void {
  if (!core.canPlay('echo_rhythm_beat', 110)) return;
  core.tone(155, 62, 0, 0.14, 0.24, 'triangle');
  core.tone(195, 78, 0.095, 0.16, 0.2, 'triangle');
  core.tone(784, 523, 0.095, 0.18, 0.065, 'sine');
}

export function playAdrenalinePulse(core: AudioCore): void {
  if (!core.canPlay('adrenaline_pulse', 140)) return;
  core.tone(92, 46, 0, 0.12, 0.28, 'sine');
  core.tone(110, 52, 0.11, 0.16, 0.24, 'sine');
  core.tone(520, 1180, 0.04, 0.2, 0.08, 'sawtooth');
}

export function playJudgmentCut(core: AudioCore): void {
  if (!core.canPlay('judgment_cut', 180)) return;
  core.noiseSweep(8400, 1200, 0.09, 0.26);
  core.noiseSweep(3200, 260, 0.22, 0.22);
  core.tone(2400, 620, 0, 0.08, 0.14, 'triangle');
  core.tone(185, 34, 0.06, 0.36, 0.34, 'triangle');
  core.tone(1568, 1560, 0.09, 0.32, 0.09, 'sine');
  core.tone(2093, 2080, 0.11, 0.26, 0.06, 'sine');
}

export function playRiposteDeflect(core: AudioCore): void {
  if (!core.canPlay('riposte_deflect', 55)) return;
  core.tone(2200, 1850, 0, 0.11, 0.11, 'triangle');
  core.tone(3300, 2900, 0.008, 0.14, 0.065, 'sine');
  core.noiseSweep(6800, 2200, 0.045, 0.12);
}

export function playMomentumSheathe(core: AudioCore): void {
  if (!core.canPlay('momentum_sheathe', 90)) return;
  core.noiseSweep(2200, 7400, 0.08, 0.16);
  core.tone(1320, 480, 0.02, 0.14, 0.12, 'triangle');
  core.tone(190, 56, 0, 0.18, 0.2, 'triangle');
}

export function playChainDrawReset(core: AudioCore): void {
  if (!core.canPlay('chain_draw_reset', 140)) return;
  core.tone(587.33, 880, 0, 0.14, 0.11, 'triangle');
  core.tone(880, 1318.51, 0.055, 0.18, 0.095, 'sine');
  core.tone(1760, 2093, 0.1, 0.2, 0.06, 'sine');
}

export function playEndlessFlowSpin(core: AudioCore): void {
  if (!core.canPlay('endless_flow_spin', 260)) return;
  core.noiseSweep(1400, 3800, 0.12, 0.11);
  core.noiseSweep(3800, 900, 0.14, 0.09);
  core.tone(660, 990, 0, 0.14, 0.065, 'sine');
}

export function playSkirmisherSnap(core: AudioCore): void {
  if (!core.canPlay('skirmisher_snap', 110)) return;
  core.noiseSweep(1800, 4800, 0.075, 0.11);
  core.tone(620, 1240, 0, 0.09, 0.08, 'triangle');
}

export function playSkyArrowCall(core: AudioCore): void {
  if (!core.canPlay('sky_arrow_call', 95)) return;
  core.tone(1568, 1174.66, 0, 0.13, 0.075, 'sine');
  core.tone(2349.32, 1760, 0.025, 0.12, 0.05, 'triangle');
}

export function playSolarNova(core: AudioCore): void {
  if (!core.canPlay('solar_nova', 90)) return;
  core.tone(210, 32, 0, 0.38, 0.36, 'triangle');
  core.tone(86, 26, 0.015, 0.42, 0.24, 'sine');
  core.tone(660, 1320, 0, 0.16, 0.11, 'sine');
  core.tone(1320, 1980, 0.02, 0.22, 0.06, 'triangle');
  core.noiseSweep(4400, 220, 0.32, 0.26, 'lowpass', 1.0);
  core.noiseSweep(6400, 1600, 0.12, 0.16, 'highpass', 0.8);
}

export function playVolleyFan(core: AudioCore): void {
  if (!core.canPlay('volley_fan', 85)) return;
  core.tone(740, 260, 0, 0.08, 0.1, 'triangle');
  core.tone(880, 310, 0.022, 0.085, 0.085, 'triangle');
  core.tone(1046, 360, 0.044, 0.09, 0.07, 'triangle');
}

export function playLongshotHit(core: AudioCore): void {
  if (!core.canPlay('longshot_hit', 70)) return;
  core.tone(1320, 620, 0, 0.09, 0.09, 'triangle');
  core.tone(2640, 1980, 0.01, 0.08, 0.045, 'sine');
}

export function playStillwaterFreeze(core: AudioCore): void {
  if (!core.canPlay('stillwater_freeze', 70)) return;
  core.noiseSweep(5800, 1400, 0.14, 0.14);
  core.tone(1680, 820, 0, 0.15, 0.09, 'sine');
  core.tone(2520, 1680, 0.02, 0.14, 0.055, 'triangle');
}

export function playPrismShard(core: AudioCore): void {
  if (!core.canPlay('prism_shard', 65)) return;
  core.tone(1975.53, 2637.02, 0, 0.09, 0.065, 'sine');
  core.tone(2960, 2489, 0.015, 0.08, 0.04, 'triangle');
}

export function playCyclonePull(core: AudioCore): void {
  if (!core.canPlay('cyclone_pull', 120)) return;
  core.noiseSweep(480, 2200, 0.16, 0.18);
  core.noiseSweep(2200, 340, 0.22, 0.16);
  core.tone(320, 120, 0, 0.28, 0.13, 'triangle');
}

export function playRelentlessSiphon(core: AudioCore): void {
  if (!core.canPlay('relentless_siphon', 180)) return;
  core.tone(493.88, 739.99, 0, 0.18, 0.09, 'sine');
  core.tone(739.99, 987.77, 0.06, 0.22, 0.075, 'triangle');
}

export function playMeteorSpikeSlam(core: AudioCore): void {
  if (!core.canPlay('meteor_spike_slam', 85)) return;
  core.tone(340, 32, 0, 0.34, 0.38, 'triangle');
  core.tone(118, 38, 0.03, 0.28, 0.24, 'sawtooth');
  core.noiseSweep(4200, 110, 0.24, 0.28);
}

export function playSlagDetonate(core: AudioCore): void {
  if (!core.canPlay('slag_detonate', 80)) return;
  core.noiseSweep(5200, 220, 0.22, 0.24);
  core.tone(220, 48, 0, 0.24, 0.26, 'sawtooth');
  core.tone(1280, 520, 0.015, 0.1, 0.06, 'sine');
}

export function playAnvilResonance(core: AudioCore): void {
  if (!core.canPlay('anvil_resonance', 140)) return;
  core.tone(440, 436, 0, 0.56, 0.14, 'triangle');
  core.tone(659.25, 654, 0.01, 0.52, 0.095, 'sine');
  core.tone(1318.5, 1300, 0.02, 0.38, 0.055, 'sine');
  core.tone(110, 42, 0, 0.28, 0.28, 'triangle');
}

export function playRedlineValve(core: AudioCore): void {
  if (!core.canPlay('redline_valve', 180)) return;
  core.noiseSweep(6800, 950, 0.42, 0.24);
  core.tone(1480, 420, 0, 0.28, 0.12, 'sawtooth');
  core.tone(160, 40, 0.05, 0.34, 0.3, 'triangle');
}

export function playThunderdomeZap(core: AudioCore): void {
  if (!core.canPlay('thunderdome_zap', 70)) return;
  core.tone(1900, 380, 0, 0.09, 0.11, 'sawtooth');
  core.tone(720, 680, 0.01, 0.2, 0.1, 'triangle');
  core.noiseSweep(5800, 1100, 0.08, 0.15);
}

export function playZeroGDrop(core: AudioCore): void {
  if (!core.canPlay('zero_g_drop', 95)) return;
  core.tone(220, 55, 0, 0.24, 0.24, 'triangle');
  core.tone(440, 165, 0.01, 0.2, 0.11, 'sine');
  core.noiseSweep(1600, 260, 0.16, 0.15);
}

export function playHuntersCompass(core: AudioCore): void {
  if (!core.canPlay('hunters_compass', 120)) return;
  core.tone(1174.66, 1568, 0, 0.11, 0.08, 'sine');
  core.tone(2349.32, 1760, 0.02, 0.1, 0.04, 'triangle');
  core.noiseSweep(4600, 2200, 0.045, 0.055, 'bandpass', 2.4);
}

export function playJadeWardShatter(core: AudioCore): void {
  if (!core.canPlay('jade_ward_shatter', 120)) return;
  const notes = [1480, 1975.53, 2489, 3136];
  for (let i = 0; i < notes.length; i++) {
    core.tone(notes[i]!, notes[i]! * 0.85, i * 0.016, 0.16, 0.07, 'sine');
  }
  core.noiseSweep(5600, 1400, 0.12, 0.16);
}
