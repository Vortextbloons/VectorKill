import type { SimEvent } from './Events';

const MAX_CONCURRENT_VOICES = 16;
const PENTATONIC_RATIOS = [1, 1.125, 1.25, 1.5, 1.667, 2, 2.25, 2.5];

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private activeVoices = 0;

  private readonly lastPlayed = new Map<string, number>();
  private gemStreak = 0;
  private lastGemTime = 0;

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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
      this.masterGain.gain.value = this.muted ? 0 : 0.42;

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Reusable 0.4s white noise buffer for filtered slash / impact bursts
      const sampleRate = this.ctx.sampleRate;
      const len = Math.floor(sampleRate * 0.4);
      this.noiseBuffer = this.ctx.createBuffer(1, len, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private canPlay(key: string, cooldownMs: number): boolean {
    if (this.muted || !this.ctx || !this.compressor || this.ctx.state !== 'running') return false;
    if (this.activeVoices >= MAX_CONCURRENT_VOICES) return false;
    const now = this.ctx.currentTime * 1000;
    const prev = this.lastPlayed.get(key) ?? -9999;
    if (now - prev < cooldownMs) return false;
    this.lastPlayed.set(key, now);
    return true;
  }

  private trackVoice(durationSec: number): void {
    this.activeVoices++;
    setTimeout(() => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }, Math.ceil(durationSec * 1000) + 20);
  }

  handleEvent(ev: SimEvent): void {
    switch (ev.type) {
      case 'slash':
        this.playSlash(ev.isEcho);
        break;
      case 'hit':
        this.playHit();
        break;
      case 'crit':
      case 'pillar_break':
      case 'wall_slam':
        this.playCritOrBreak();
        break;
      case 'pillar_hit':
        this.playHit();
        break;
      case 'death':
      case 'landing_aoe':
        this.playDeathPop();
        break;
      case 'elite_death':
      case 'elite_blast':
      case 'brute_slam':
        this.playHeavySlam();
        break;
      case 'gem_pickup':
        this.playGemPickup();
        break;
      case 'level_up':
        this.playLevelUp();
        break;
      case 'player_hurt':
        this.playPlayerHurt();
        break;
      default:
        break;
    }
  }

  /** Filtered white noise burst (bandpass 1800Hz -> 400Hz over 90ms) + short sine thump */
  playSlash(isEcho = false): void {
    if (!this.canPlay(isEcho ? 'slash_echo' : 'slash', 45)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
    const t = ctx.currentTime;

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = isEcho ? 2.2 : 1.5;
      filter.frequency.setValueAtTime(isEcho ? 1350 : 1800, t);
      filter.frequency.exponentialRampToValueAtTime(isEcho ? 310 : 400, t + 0.095);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(isEcho ? 0.2 : 0.34, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      src.start(t);
      src.stop(t + 0.12);
      this.trackVoice(0.12);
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
    this.trackVoice(0.095);
  }

  /** Short triangle pitch-drop (260Hz -> 90Hz in 45ms) with ±12% random jitter */
  playHit(): void {
    if (!this.canPlay('hit', 35)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.06);
  }

  /** Layered metallic ring (two detuned high partials) + crisp noise transient */
  playCritOrBreak(): void {
    if (!this.canPlay('crit', 45)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
    const t = ctx.currentTime;

    const freqs = [1180, 1490];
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
      this.trackVoice(0.18);
    }

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      this.trackVoice(0.05);
    }
  }

  /** Soft low-mid punch (140Hz -> 50Hz) + brief filtered air pop */
  playDeathPop(): void {
    if (!this.canPlay('death', 38)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.11);

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      this.trackVoice(0.055);
    }
  }

  playHeavySlam(): void {
    if (!this.canPlay('slam', 70)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.3);

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      this.trackVoice(0.25);
    }
  }

  /** Sine/triangle bell chime stepping up a pentatonic scale on consecutive pickups within 0.4s */
  playGemPickup(): void {
    if (!this.canPlay('gem', 35)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
    const t = ctx.currentTime;

    if (t - this.lastGemTime > 0.4) {
      this.gemStreak = 0;
    } else {
      this.gemStreak = Math.min(PENTATONIC_RATIOS.length - 1, this.gemStreak + 1);
    }
    this.lastGemTime = t;

    const freq = 523.25 * PENTATONIC_RATIOS[this.gemStreak]!;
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
    this.trackVoice(0.15);
  }

  /** Warm 3-note rising arpeggio chord with light detune */
  playLevelUp(): void {
    if (!this.canPlay('level_up', 120)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
      this.trackVoice(0.42);
    }
  }

  /** Low sawtooth buzz + muffled sub-bass thud */
  playPlayerHurt(): void {
    if (!this.canPlay('hurt', 120)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.22);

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
    this.trackVoice(0.24);
  }
}
