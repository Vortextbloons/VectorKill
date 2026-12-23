import { audioRandom } from './audioRng';
const MAX_CONCURRENT_VOICES = 28;
export const PENTATONIC_RATIOS = [1, 1.125, 1.25, 1.5, 1.667, 2, 2.25, 2.5];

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
}
