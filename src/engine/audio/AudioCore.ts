import { audioRandom } from './audioRng';
const MAX_CONCURRENT_VOICES = 28;
export const PENTATONIC_RATIOS = [1, 1.125, 1.25, 1.5, 1.667, 2, 2.25, 2.5];

/** Exact-envelope oscillator voice; defaults mirror tone(), overrides cover hand-tuned cues. */
interface ToneVoiceOpts {
  type?: OscillatorType;
  f0: number;
  f1?: number;
  f1At?: number;
  delay?: number;
  /** Gain-envelope end time; also the stop/track basis unless overridden. */
  dur: number;
  vol: number;
  /** Seconds to peak gain; 0 = instant at vol. Default 0.006 (tone()). */
  attack?: number;
  gainDur?: number;
  stop?: number;
  track?: number;
  filter?: { type: BiquadFilterType; f0: number; f1?: number; f1At?: number; q?: number };
}

/** Exact-envelope noise voice; defaults mirror the hand-rolled cues (instant attack). */
interface NoiseVoiceOpts {
  type?: BiquadFilterType;
  f0: number;
  f1?: number;
  f1At?: number;
  f2?: number;
  f2At?: number;
  q?: number;
  delay?: number;
  dur: number;
  vol: number;
  attack?: number;
  gainDur?: number;
  stop?: number;
  track?: number;
}

/**
 * Owns the Web Audio graph and shared voice budget/cooldowns.
 * Sound category modules synthesize cues through these primitives.
 */
export class AudioCore {
  ctx: AudioContext | null = null;
  compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  noiseBuffer: AudioBuffer | null = null;
  muted = false;
  /** Master volume multiplier (0..1), applied on top of the base 0.42 output gain. */
  volume = 1;
  activeVoices = 0;

  readonly lastPlayed = new Map<string, number>();
  gemStreak = 0;
  lastGemTime = 0;
  slashParity = 0;

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyGain();
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 1));
    this.applyGain();
  }

  private targetGain(): number {
    return this.muted ? 0 : 0.42 * this.volume;
  }

  private applyGain(): void {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.targetGain(), this.ctx.currentTime, 0.02);
    }
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.12;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.targetGain();

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Reusable 0.9s white noise buffer for full-tail explosion, rumble & slash bursts
      const sampleRate = this.ctx.sampleRate;
      const len = Math.floor(sampleRate * 0.9);
      this.noiseBuffer = this.ctx.createBuffer(1, len, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = audioRandom() * 2 - 1;
      }
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  canPlay(key: string, cooldownMs: number): boolean {
    if (this.muted || !this.ctx || !this.compressor || this.ctx.state !== 'running') return false;
    if (this.activeVoices >= MAX_CONCURRENT_VOICES) return false;
    const now = this.ctx.currentTime * 1000;
    const prev = this.lastPlayed.get(key) ?? -9999;
    if (now - prev < cooldownMs) return false;
    this.lastPlayed.set(key, now);
    return true;
  }

  trackVoice(durationSec: number): void {
    this.activeVoices++;
    setTimeout(
      () => {
        this.activeVoices = Math.max(0, this.activeVoices - 1);
      },
      Math.ceil(durationSec * 1000) + 20,
    );
  }

  noiseSweep(
    startHz: number,
    endHz: number,
    duration: number,
    volume: number,
    filterType: BiquadFilterType = 'bandpass',
    q = 1.2,
    delay = 0,
  ): void {
    if (!this.noiseBuffer || this.activeVoices >= MAX_CONCURRENT_VOICES) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(30, startHz), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, endHz), t + Math.max(0.01, duration));
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(volume, t + Math.min(0.008, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor!);
    src.start(t);
    src.stop(t + duration);
    this.trackVoice(delay + duration);
  }

  tone(
    startHz: number,
    endHz: number,
    delay: number,
    duration: number,
    volume: number,
    wave: OscillatorType = 'sine',
  ): void {
    if (this.activeVoices >= MAX_CONCURRENT_VOICES) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.exponentialRampToValueAtTime(endHz, t + duration * 0.55);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain);
    gain.connect(this.compressor!);
    osc.start(t);
    osc.stop(t + duration);
    this.trackVoice(delay + duration);
  }

  /**
   * Oscillator voice with explicit envelope timing. Callers gate with canPlay()
   * first (like the hand-rolled cues this replaces), so no extra voice-cap check.
   */
  toneVoice(o: ToneVoiceOpts): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + (o.delay ?? 0);
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.f0, t);
    if (o.f1 !== undefined) osc.frequency.exponentialRampToValueAtTime(o.f1, t + (o.f1At ?? o.dur));
    const gain = ctx.createGain();
    const attack = o.attack ?? 0.006;
    if (attack <= 0) {
      gain.gain.setValueAtTime(o.vol, t);
    } else {
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(o.vol, t + attack);
    }
    gain.gain.exponentialRampToValueAtTime(0.001, t + (o.gainDur ?? o.dur));
    let head: AudioNode = osc;
    if (o.filter) {
      const fl = ctx.createBiquadFilter();
      fl.type = o.filter.type;
      if (o.filter.q !== undefined) fl.Q.value = o.filter.q;
      fl.frequency.setValueAtTime(o.filter.f0, t);
      if (o.filter.f1 !== undefined)
        fl.frequency.exponentialRampToValueAtTime(o.filter.f1, t + (o.filter.f1At ?? o.dur));
      osc.connect(fl);
      head = fl;
    }
    head.connect(gain);
    gain.connect(this.compressor!);
    osc.start(t);
    osc.stop(t + (o.stop ?? o.dur));
    this.trackVoice(o.track ?? (o.delay ?? 0) + o.dur);
  }

  /** Filtered noise voice with explicit envelope timing (see toneVoice). */
  noiseVoice(o: NoiseVoiceOpts): void {
    if (!this.noiseBuffer) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime + (o.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const fl = ctx.createBiquadFilter();
    fl.type = o.type ?? 'bandpass';
    if (o.q !== undefined) fl.Q.value = o.q;
    fl.frequency.setValueAtTime(Math.max(30, o.f0), t);
    if (o.f1 !== undefined) fl.frequency.exponentialRampToValueAtTime(Math.max(30, o.f1), t + (o.f1At ?? o.dur));
    if (o.f2 !== undefined) fl.frequency.exponentialRampToValueAtTime(Math.max(30, o.f2), t + (o.f2At ?? o.dur));
    const gain = ctx.createGain();
    const attack = o.attack ?? 0;
    if (attack <= 0) {
      gain.gain.setValueAtTime(o.vol, t);
    } else {
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(o.vol, t + attack);
    }
    gain.gain.exponentialRampToValueAtTime(0.001, t + (o.gainDur ?? o.dur));
    src.connect(fl);
    fl.connect(gain);
    gain.connect(this.compressor!);
    src.start(t);
    src.stop(t + (o.stop ?? o.dur));
    this.trackVoice(o.track ?? (o.delay ?? 0) + o.dur);
  }
}
