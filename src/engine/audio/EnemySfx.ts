import type { AudioCore } from './AudioCore';

/** Void Summoner begins casting portals: reverse-swell warp with sub rumble. */
export function playSummonCast(core: AudioCore): void {
  if (!core.canPlay('summon_cast', 80)) return;
  core.tone(110, 420, 0, 0.55, 0.13, 'sawtooth');
  core.tone(55, 190, 0.04, 0.62, 0.11, 'sine');
  core.noiseSweep(280, 2100, 0.5, 0.15);
}

/** A portal tears open and releases a minion. */
export function playSummonSpawn(core: AudioCore): void {
  if (!core.canPlay('summon_spawn', 55)) return;
  core.tone(760, 190, 0, 0.2, 0.12, 'triangle');
  core.tone(380, 96, 0.03, 0.26, 0.1, 'sine');
  core.noiseSweep(2600, 460, 0.22, 0.16);
}

/** Juggernaut commits to a charge: sub drop + gravel rush. */
export function playJuggernautCharge(core: AudioCore): void {
  if (!core.canPlay('juggernaut_charge', 70)) return;
  core.tone(92, 36, 0, 0.5, 0.34, 'triangle');
  core.tone(46, 28, 0.02, 0.6, 0.26, 'sawtooth');
  core.noiseSweep(260, 1600, 0.46, 0.24);
}

/** Juggernaut slams into a wall or pillar: heavy metallic crash. */
export function playJuggernautCrash(core: AudioCore): void {
  if (!core.canPlay('juggernaut_crash', 90)) return;
  const ctx = core.ctx!;
  const out = core.compressor!;
  const t = ctx.currentTime;
  core.tone(140, 30, 0, 0.48, 0.38, 'sawtooth');
  core.tone(420, 84, 0.01, 0.34, 0.16, 'square');
  core.noiseSweep(900, 90, 0.42, 0.32);
  if (core.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = core.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1800;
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

/** Nullifier plants a null field: detuned descending chord. */
export function playNullCast(core: AudioCore): void {
  if (!core.canPlay('null_cast', 70)) return;
  core.tone(540, 130, 0, 0.5, 0.13, 'sine');
  core.tone(404, 98, 0.05, 0.56, 0.11, 'triangle');
  core.tone(270, 64, 0.1, 0.62, 0.1, 'sawtooth');
  core.noiseSweep(1900, 190, 0.5, 0.16);
}

/** Player stands inside a null field (throttled): glitchy suppression warble. */
export function playNullPulse(core: AudioCore): void {
  if (!core.canPlay('null_pulse', 180)) return;
  core.tone(190, 118, 0, 0.3, 0.085, 'square');
  core.tone(236, 142, 0.06, 0.24, 0.06, 'sine');
  core.noiseSweep(2400, 900, 0.12, 0.05);
}

/** Null field collapses (caster killed or field expired). */
export function playNullCollapse(core: AudioCore): void {
  if (!core.canPlay('null_collapse', 60)) return;
  core.tone(96, 380, 0, 0.22, 0.12, 'sine');
  core.noiseSweep(380, 2400, 0.24, 0.14);
  core.tone(620, 190, 0.06, 0.2, 0.07, 'triangle');
}

/** Frenzied elite crosses its health threshold and enrages. */
export function playEliteFrenzy(core: AudioCore): void {
  if (!core.canPlay('elite_frenzy', 70)) return;
  core.tone(120, 320, 0, 0.3, 0.2, 'sawtooth');
  core.tone(320, 120, 0.22, 0.42, 0.2, 'sawtooth');
  core.tone(68, 44, 0, 0.5, 0.26, 'sine');
  core.noiseSweep(900, 320, 0.35, 0.18);
}

/** Warbanner elite pulses its rally aura. */
export function playEliteBanner(core: AudioCore): void {
  if (!core.canPlay('elite_banner', 75)) return;
  core.tone(196, 262, 0, 0.28, 0.16, 'triangle');
  core.tone(392, 523, 0.12, 0.34, 0.12, 'triangle');
  core.tone(98, 131, 0, 0.4, 0.14, 'sine');
}

/** Chilling elite releases a frost nova. */
export function playEliteChill(core: AudioCore): void {
  if (!core.canPlay('elite_chill', 70)) return;
  core.tone(1760, 1180, 0, 0.18, 0.1, 'sine');
  core.tone(2350, 1560, 0.03, 0.22, 0.08, 'triangle');
  core.noiseSweep(5600, 1400, 0.28, 0.17);
}

/** Volatile elite primes a retaliation nova after absorbing hits. */
export function playEliteNova(core: AudioCore): void {
  if (!core.canPlay('elite_nova', 60)) return;
  core.tone(880, 1760, 0, 0.16, 0.1, 'square');
  core.tone(1320, 660, 0.12, 0.2, 0.1, 'triangle');
}

/** Mitotic elite splits into lesser clones. */
export function playEliteSplit(core: AudioCore): void {
  if (!core.canPlay('elite_split', 75)) return;
  core.tone(330, 120, 0, 0.22, 0.16, 'triangle');
  core.tone(390, 150, 0.09, 0.24, 0.13, 'triangle');
  core.noiseSweep(1400, 420, 0.26, 0.18);
}

/** Greater Elite (double affix) arrives with a menacing two-note chime. */
export function playGreaterEliteSpawn(core: AudioCore): void {
  if (!core.canPlay('elite_greater_spawn', 60)) return;
  core.tone(146.8, 146.8, 0, 0.42, 0.15, 'triangle');
  core.tone(207.7, 207.7, 0.14, 0.5, 0.13, 'triangle');
  core.tone(73.4, 73.4, 0, 0.6, 0.16, 'sine');
}
