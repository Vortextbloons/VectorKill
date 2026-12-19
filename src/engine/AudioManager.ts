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
  private slashParity = 0;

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
      case 'arrow':
        this.playArrowShot(ev.isEcho);
        break;
      case 'chest_spawn':
        this.playChestSpawn(ev.magnitude);
        break;
      case 'chest_open':
        this.playChestOpen(ev.magnitude);
        break;
      case 'chest_rattle':
        this.playChestRattle(ev.magnitude);
        break;
      case 'chest_charge':
        this.playChestCharge(ev.magnitude);
        break;
      case 'chest_reveal':
        this.playChestReveal(ev.magnitude);
        break;
      case 'chest_card':
        this.playChestCardFlip(Math.round(ev.magnitude));
        break;
      case 'dash':
        this.playDash();
        break;
      case 'gale_burst':
        this.playGaleBurst();
        break;
      case 'charge_start':
        this.playChargeStart();
        break;
      case 'charge_tick':
        this.playChargeTick(ev.magnitude);
        break;
      case 'charged_shot':
        this.playChargedShot();
        break;
      case 'tempest':
        this.playTempestDraw();
        break;
      case 'phoenix':
        this.playHeavySlam();
        break;
      case 'starfall':
        this.playStarfall();
        break;
      case 'frost_shatter':
        this.playFrostShatter();
        break;
      case 'cross_cut':
        this.playCrossCut();
        break;
      case 'ability_ready':
        this.playAbilityReady(ev.magnitude);
        break;
      case 'flow_state':
        this.playFlowState();
        break;
      case 'lightning':
        this.playLightning();
        break;
      case 'shield_block':
      case 'shield_break':
      case 'shield_ready':
        if (this.canPlay(ev.type, 100)) {
          if (ev.type === 'shield_ready') {
            this.tone(660, 990, 0, 0.25, 0.06);
          } else {
            this.tone(1140, 740, 0, 0.14, 0.11);
            if (ev.type === 'shield_break') this.tone(580, 115, 0.035, 0.29, 0.14, 'triangle');
          }
        }
        break;
      case 'item_taken':
      case 'mutation_taken':
        if (this.canPlay(ev.type, 80)) {
          const item = ev.type === 'item_taken';
          const base = item ? 523.25 : 329.63;
          this.tone(item ? 180 : 90, base, 0, 0.16, 0.12, 'triangle');
          this.tone(base * 1.5, base * 1.5, 0.06, 0.28, 0.1);
          this.tone(base * 2, base * 2, 0.12, 0.36, 0.09, item ? 'sine' : 'triangle');
          if (ev.magnitude >= 2) this.tone(base * 2.5, base * 2.5, 0.18, 0.42, 0.065);
          if (ev.magnitude >= 3) this.tone(base * 3, base * 3, 0.24, 0.55, 0.055);
        }
        break;
      case 'skill_unlock':
        this.playSkillUnlock(ev.magnitude);
        break;
      case 'skill_denied':
        this.playSkillDenied();
        break;
      case 'skill_point':
        this.playSkillPoint();
        break;
      case 'enemy_shoot':
        this.playEnemyShoot();
        break;
      case 'enemy_signal':
        if (ev.magnitude >= 2) this.playHeavySlam();
        this.playShrineCharge(Math.min(1, ev.magnitude));
        break;
      case 'enemy_dash':
        this.playDash();
        break;
      case 'enemy_hazard':
        this.playHeavySlam();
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
        this.playDeathPop(ev.type === 'death' && ev.magnitude >= 2);
        break;
      case 'vacuum_pulse':
        this.playVacuumPulse();
        break;
      case 'elite_death':
      case 'elite_blast':
      case 'brute_slam':
        this.playHeavySlam();
        break;
      case 'gem_pickup':
        this.playGemPickup(ev.magnitude);
        break;
      case 'level_up':
        this.playLevelUp();
        break;
      case 'player_hurt':
        this.playPlayerHurt();
        break;
      case 'shrine_charge':
        this.playShrineCharge(ev.magnitude);
        break;
      case 'shrine_activate':
        this.playShrineActivate();
        break;
      case 'windstream_boost':
        this.playWindstreamBoost();
        break;
      case 'brazier_explode':
        this.playBrazierExplode();
        break;
      case 'zone_enter':
        this.playZoneEnter();
        break;
      default:
        break;
    }
  }

  playArrowShot(isEcho = false): void {
    if (!this.canPlay(isEcho ? 'arrow_echo' : 'arrow', 45)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.1);
  }

  playDash(): void {
    if (!this.canPlay('dash', 80)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
    const t = ctx.currentTime;
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      this.trackVoice(0.23);
    }
  }

  playChestSpawn(tier = 1): void {
    if (!this.canPlay('chest_spawn', 120)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
      this.trackVoice(0.32);
    });
  }

  playChestOpen(tier = 1): void {
    if (!this.canPlay('chest_open', 120)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.3);
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      this.trackVoice(0.24);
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
      this.trackVoice(0.38);
    });
  }

  /** Dry latch taps as the seal rattles before it gives. */
  playChestRattle(tier = 1): void {
    if (!this.canPlay('chest_rattle', 90)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
      this.trackVoice(0.06);
    });
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      this.trackVoice(0.07);
    }
  }

  /** Rising tension sweep while the chest charges up to the crack. */
  playChestCharge(tier = 1): void {
    if (!this.canPlay('chest_charge', 200)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.5);
  }

  /** Deep seal-break clunk + shimmering downbeat when the chest finishes revealing. */
  playChestReveal(tier = 1): void {
    if (!this.canPlay('chest_reveal', 200)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.38);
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
      this.trackVoice(0.36);
    });
  }

  /** Tiny ascending bell tick as each sealed card flips face-up. */
  playChestCardFlip(step = 1): void {
    if (!this.canPlay('chest_card', 80)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.26);
  }

  playStarfall(): void {
    if (!this.canPlay('starfall', 160)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.36);
  }

  playLightning(): void {
    if (!this.canPlay('lightning', 75)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.1);
  }

  playSkillUnlock(rank = 1): void {
    if (!this.canPlay('skill_unlock', 80)) return;
    const base = 523.25 * PENTATONIC_RATIOS[Math.min(rank - 1, 3)]!;
    this.tone(base, base, 0, 0.25, 0.12, 'triangle');
    this.tone(base * 1.5, base * 1.5, 0.06, 0.25, 0.12, 'triangle');
  }

  /** Bright double chime when a level grants a skill point (every 3rd level). */
  playSkillPoint(): void {
    if (!this.canPlay('skill_point', 150)) return;
    this.tone(783.99, 783.99, 0, 0.18, 0.11, 'sine');
    this.tone(1174.66, 1174.66, 0.07, 0.3, 0.1, 'sine');
  }

  private tone(startHz: number, endHz: number, delay: number, duration: number, volume: number, wave: OscillatorType = 'sine'): void {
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

  /** Dull locked-out thud when leaving the skill tree with a point still unspent. */
  playSkillDenied(): void {
    if (!this.canPlay('skill_denied', 150)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.18);
  }

  playEnemyShoot(): void {
    if (!this.canPlay('enemy_shoot', 110)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.12);
  }

  /** Filtered white noise burst (bandpass 1800Hz -> 400Hz over 90ms) + short sine thump */
  playSlash(isEcho = false): void {
    if (!this.canPlay(isEcho ? 'slash_echo' : 'slash', 45)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
    const t = ctx.currentTime;
    const parity = this.slashParity;
    this.slashParity = 1 - parity;
    const pitchMult = parity === 0 ? 1.0 : 1.14;

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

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

  /** Soft low-mid punch (140Hz -> 50Hz) + brief filtered air pop (+ optional bisect blade glint) */
  playDeathPop(isBisect = false): void {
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
      this.trackVoice(0.1);
    }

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
  playGemPickup(value = 1): void {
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
    if (value >= 8) this.tone(freq * 1.5, freq * 1.5, 0.035, 0.19, 0.045);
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

  /** Rising resonant chime as a district shrine charges */
  playShrineCharge(progress: number): void {
    if (!this.canPlay('shrine_charge', 180)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.18);
  }

  /** Deep dojo gong + rising crystalline chord on shrine activation */
  playShrineActivate(): void {
    if (!this.canPlay('shrine_activate', 160)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.75);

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
      this.trackVoice(0.55);
    }
  }

  /** Airy sweeping wind whoosh when triggering a Windstream pad */
  playWindstreamBoost(): void {
    if (!this.canPlay('windstream', 140)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
    const t = ctx.currentTime;

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      this.trackVoice(0.36);
    }
  }

  /** Heavy fiery detonation for explosive powder braziers */
  playBrazierExplode(): void {
    if (!this.canPlay('brazier_explode', 65)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.36);

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      this.trackVoice(0.32);
    }
  }

  /** Subtle airy note when crossing into a new district */
  playZoneEnter(): void {
    if (!this.canPlay('zone_enter', 900)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.38);
  }

  /** Resonant inward air implosion for Vacuum Cut pulses */
  playVacuumPulse(): void {
    if (!this.canPlay('vacuum', 90)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.19);
  }

  /** Crisp wind-ring AoE pop at the end of Kensei's Gale Step */
  playGaleBurst(): void {
    if (!this.canPlay('gale_burst', 65)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.21);

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      this.trackVoice(0.2);
    }
  }

  /** Metallic iaijutsu unsheathe chime + sub thunder slice for Tempest Draw */
  playTempestDraw(): void {
    if (!this.canPlay('tempest', 100)) return;
    this.playHeavySlam();
    const ctx = this.ctx!;
    const out = this.compressor!;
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
      this.trackVoice(0.42);
    }
  }

  /** Taut bowstring tension draw when Yumi plants her feet for Piercing Dawn */
  playChargeStart(): void {
    if (!this.canPlay('charge_start', 120)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.78);
  }

  /** Escalating harmonic ping during Piercing Dawn charge */
  playChargeTick(progress: number): void {
    if (!this.canPlay('charge_tick', 95)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.12);
  }

  /** Massive thunder-bow release SFX for Piercing Dawn */
  playChargedShot(): void {
    if (!this.canPlay('charged_shot', 120)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.42);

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
    this.trackVoice(0.34);

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      this.trackVoice(0.18);
    }
  }

  /** Crystalline ice shatter pop for Frost Edge */
  playFrostShatter(): void {
    if (!this.canPlay('frost_shatter', 60)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
      this.trackVoice(0.2);
    }
  }

  /** Crisp twin-blade metallic snip for Cross Cut */
  playCrossCut(): void {
    if (!this.canPlay('cross_cut', 55)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
      this.trackVoice(0.11);
    }
  }

  /** Subtle crisp ready-ping when an ability charge refreshes */
  playAbilityReady(slotNum = 1): void {
    if (!this.canPlay('ability_ready_' + Math.round(slotNum), 260)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.2);
  }

  /** Rising resonant shimmer when entering Flow State / Keen Sight overdrive */
  playFlowState(): void {
    if (!this.canPlay('flow_state', 800)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
      this.trackVoice(0.45);
    }
  }

  /** Heavy dramatic defeat sting on lethal blow */
  playPlayerDefeat(): void {
    if (!this.canPlay('defeat', 300)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.8);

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
    this.trackVoice(0.72);
  }
}
