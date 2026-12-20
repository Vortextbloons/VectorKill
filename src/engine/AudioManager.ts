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
      case 'travel_item': {
        const f = ev.magnitude;
        if (!this.canPlay('travel_item_' + f, 55)) break;
        if (f === 294) {
          this.noiseSweep(3400, 580, 0.035, 0.1);
          this.tone(970, 410, 0, 0.065, 0.16, 'triangle');
          this.tone(810, 360, 0.038, 0.08, 0.105, 'triangle');
          break;
        }
        if (f === 196 || f === 440 || f === 784 || f === 988) {
          this.noiseSweep(f * 5, f * 0.55, f === 196 ? 0.24 : 0.14, 0.09);
        }
        if (f === 523) {
          this.tone(225, 570, 0, 0.095, 0.11);
          this.tone(335, 720, 0.09, 0.11, 0.095);
        }
        const sustain = f === 392 || f === 110 ? 1.25 : 0.28;
        this.tone(f * 1.08, f, 0, sustain, 0.12, 'triangle');
        this.tone(f * 1.51, f * 1.5, 0.045, sustain * 0.8, 0.065);
        this.tone(f * 2, f * 2.01, 0.09, sustain * 0.7, 0.04);
        if (f === 110) this.tone(330, 440, 0.14, 1.4, 0.08, 'triangle');
        break;
      }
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
      case 'maul_ignite':
        if (!this.canPlay(ev.type, 90)) break;
        this.noiseSweep(400, 5400, 0.14, 0.14);
        this.tone(62, 215, 0, 0.13, 0.105, 'sawtooth');
        break;
      case 'maul_hit':
      case 'maul_perfect':
      case 'maul_crash':
        if (!this.canPlay(ev.type, 85)) break;
        this.tone(164, 36, 0, 0.31, 0.37);
        this.tone(93, 42, 0.035, 0.22, 0.17, 'triangle');
        this.noiseSweep(3500, 110, 0.15, 0.2);
        if (ev.type === 'maul_perfect') {
          this.tone(1400, 1070, 0, 0.37, 0.115);
          this.tone(2124, 2080, 0.02, 0.42, 0.058);
        } else this.tone(610, 320, 0.02, 0.095, 0.065, 'triangle');
        break;
      case 'jet_pin':
        if (!this.canPlay(ev.type, 100)) break;
        this.tone(670, 190, 0, 0.085, 0.14, 'square');
        this.tone(122, 47, 0.02, 0.19, 0.26);
        break;
      case 'jet_burn':
        if (!this.canPlay(ev.type, 195)) break;
        this.noiseSweep(1450, 320, 0.29, 0.12);
        this.tone(72, 54, 0, 0.27, 0.125, 'triangle');
        break;
      case 'jet_ram':
        if (!this.canPlay(ev.type, 110)) break;
        this.noiseSweep(5800, 270, 0.42, 0.24);
        this.tone(48, 173, 0, 0.34, 0.13, 'sawtooth');
        this.tone(168, 45, 0.02, 0.32, 0.2);
        break;
      case 'forge_start':
        if (!this.canPlay(ev.type, 300)) break;
        this.noiseSweep(240, 6200, 0.54, 0.17);
        this.tone(60, 196, 0, 0.65, 0.17, 'triangle');
        this.tone(196, 392, 0.12, 0.56, 0.12, 'triangle');
        this.tone(588, 784, 0.28, 0.43, 0.085);
        break;
      case 'forge_vent':
        if (!this.canPlay(ev.type, 220)) break;
        this.noiseSweep(7400, 800, 0.59, 0.16);
        this.tone(240, 48, 0.04, 0.44, 0.14, 'triangle');
        break;
      case 'forge_bastion':
        if (!this.canPlay(ev.type, 540)) break;
        this.tone(92, 55, 0, 0.44, 0.21);
        this.tone(330, 326, 0.04, 0.55, 0.062);
        this.tone(495, 490, 0.08, 0.48, 0.052);
        this.noiseSweep(1700, 110, 0.22, 0.12);
        break;
      case 'forge_blast':
        if (!this.canPlay(ev.type, 130)) break;
        this.tone(128, 43, 0, 0.17, 0.15);
        this.noiseSweep(2400, 180, 0.18, 0.145);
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
      case 'wire_whip':
        if (!this.canPlay(ev.type, 150)) break;
        this.noiseSweep(750, 7900, 0.16, 0.15);
        this.tone(1550, 370, 0.05, 0.16, 0.085, 'triangle');
        break;
      case 'edge_reflect':
        if (!this.canPlay(ev.type, 70)) break;
        this.tone(760, 1390, 0, 0.09, 0.13, 'triangle');
        this.tone(2100, 1860, 0.018, 0.22, 0.055);
        this.noiseSweep(4800, 1000, 0.07, 0.08);
        break;
      case 'spirit_string':
        if (!this.canPlay(ev.type, 100)) break;
        this.tone(990, 880, 0, 0.2, 0.08, 'triangle');
        this.tone(1320, 1320, 0.043, 0.28, 0.055);
        break;
      case 'prism_tick': {
        if (!this.canPlay(ev.type, 65)) break;
        const pitch = 240 + 220 * ev.magnitude;
        this.tone(pitch * 0.95, pitch, 0, 0.19, 0.064, 'triangle');
        this.tone(pitch * 2.02, pitch * 2, 0.01, 0.15, 0.025);
        break;
      }
      case 'echo_forming':
        if (!this.canPlay(ev.type, 220)) break;
        this.tone(330, 660, 0, 0.31, 0.08);
        this.tone(495, 990, 0.09, 0.36, 0.065);
        this.noiseSweep(2800, 610, 0.27, 0.07);
        break;
      case 'sky_lift':
        if (!this.canPlay(ev.type, 95)) break;
        this.noiseSweep(410, 5600, 0.17, 0.13);
        this.tone(180, 990, 0, 0.19, 0.083, 'triangle');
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
        if (!this.canPlay(ev.type, 600)) break;
        this.tone(150, 36, 0, 0.45, 0.34, 'triangle');
        this.noiseSweep(500, 4600, 0.38, 0.26);
        this.tone(330, 660, 0.06, 0.48, 0.14);
        this.tone(990, 990, 0.2, 0.65, 0.1);
        this.tone(1320, 1320, 0.32, 0.75, 0.08);
        break;
      case 'chain_arc':
        if (!this.canPlay(ev.type, 120)) break;
        for (let i = 0; i < Math.min(3, ev.magnitude); i++) {
          this.tone(1400 + 400 * i, 220, i * 0.035, 0.07, 0.075, 'sawtooth');
        }
        break;
      case 'kill_bell':
        if (!this.canPlay(ev.type, 320)) break;
        this.tone(523, 523, 0, 0.42, 0.09);
        this.tone(1410, 1400, 0, 0.17, 0.045);
        break;
      case 'bleed_apply':
        if (this.canPlay(ev.type, 180)) this.tone(1850, 320, 0, 0.085, 0.07, 'triangle');
        break;
      case 'ignite':
        if (this.canPlay(ev.type, 220)) this.noiseSweep(900, 5100, 0.16, 0.15);
        break;
      case 'bonus_hit':
        if (this.canPlay(ev.type, 230)) this.tone(980, 1470, 0.018, 0.085, 0.055);
        break;
      case 'shrapnel':
        if (!this.canPlay(ev.type, 160)) break;
        this.noiseSweep(6800, 650, 0.13, 0.23);
        this.tone(240, 56, 0, 0.15, 0.19, 'triangle');
        break;
      case 'ember_burst':
        if (!this.canPlay(ev.type, 210)) break;
        this.noiseSweep(1800, 160, 0.32, 0.32);
        this.tone(105, 40, 0.025, 0.24, 0.17);
        break;
      case 'heal':
        if (!this.canPlay(ev.type, 280)) break;
        this.tone(392, 523, 0, 0.16, 0.1);
        this.tone(659, 784, 0.075, 0.28, 0.09);
        break;
      case 'static_ready':
        if (!this.canPlay(ev.type, 300)) break;
        this.tone(740, 1480, 0, 0.14, 0.065, 'triangle');
        this.tone(1480, 1480, 0.09, 0.12, 0.05);
        break;
      case 'static_release':
        if (!this.canPlay(ev.type, 180)) break;
        this.tone(1100, 92, 0, 0.19, 0.095, 'sawtooth');
        this.tone(190, 48, 0.02, 0.27, 0.24);
        this.noiseSweep(5500, 400, 0.18, 0.22);
        break;
      case 'sky_bolt':
        if (!this.canPlay(ev.type, 120)) break;
        this.noiseSweep(7200, 260, 0.22, 0.28);
        this.tone(1800, 140, 0, 0.12, 0.1, 'sawtooth');
        this.tone(170, 38, 0.02, 0.3, 0.24, 'triangle');
        break;
      case 'coil_plant':
        if (!this.canPlay(ev.type, 120)) break;
        this.tone(240, 72, 0, 0.14, 0.22, 'triangle');
        this.tone(360, 880, 0.02, 0.18, 0.09, 'sine');
        this.noiseSweep(2400, 900, 0.09, 0.14);
        break;
      case 'coil_thunderclap':
        if (!this.canPlay(ev.type, 160)) break;
        this.noiseSweep(7800, 120, 0.36, 0.38);
        this.tone(2200, 130, 0, 0.11, 0.12, 'sawtooth');
        this.tone(145, 34, 0.02, 0.44, 0.34, 'triangle');
        this.tone(95, 42, 0.12, 0.32, 0.16);
        break;
      case 'blood_orb_drop':
        if (!this.canPlay(ev.type, 140)) break;
        this.tone(620, 940, 0, 0.09, 0.075, 'sine');
        break;
      case 'blood_orb_heal':
        if (!this.canPlay(ev.type, 180)) break;
        this.tone(440, 587, 0, 0.16, 0.11);
        this.tone(659, 880, 0.06, 0.26, 0.09);
        break;
      case 'blood_orb_overcharge': {
        if (!this.canPlay(ev.type, 120)) break;
        const s = Math.max(1, Math.min(3, Math.round(ev.magnitude)));
        const base = 360 * (1 + (s - 1) * 0.22);
        this.tone(base, base * 1.5, 0, 0.16, 0.12, 'triangle');
        this.tone(base * 2, base * 2.4, 0.05, 0.2, 0.08, 'sine');
        break;
      }
      case 'blood_overcharge_release':
        if (!this.canPlay(ev.type, 140)) break;
        this.tone(210, 52, 0, 0.24, 0.28, 'triangle');
        this.noiseSweep(3400, 280, 0.22, 0.26);
        this.tone(660, 180, 0.01, 0.14, 0.1, 'sawtooth');
        break;
      case 'wildfire_spread':
        if (!this.canPlay(ev.type, 190)) break;
        this.noiseSweep(1200, 4200, 0.12, 0.12);
        break;
      case 'wildfire_flare':
        if (!this.canPlay(ev.type, 220)) break;
        this.noiseSweep(2200, 220, 0.28, 0.28);
        this.tone(160, 52, 0, 0.22, 0.22, 'triangle');
        this.tone(520, 780, 0.02, 0.16, 0.06, 'sine');
        break;
      case 'seismic_domino':
        if (!this.canPlay(ev.type, 180)) break;
        this.tone(110, 32, 0, 0.3, 0.3, 'triangle');
        this.noiseSweep(680, 90, 0.24, 0.24);
        break;
      case 'time_ghost_spawn':
        if (!this.canPlay(ev.type, 160)) break;
        this.tone(880, 440, 0, 0.22, 0.1, 'triangle');
        this.tone(1320, 660, 0.08, 0.26, 0.075, 'sine');
        this.noiseSweep(3200, 600, 0.16, 0.1);
        break;
      case 'time_ghost_replay':
        if (!this.canPlay(ev.type, 160)) break;
        this.tone(587, 880, 0, 0.24, 0.13, 'triangle');
        this.tone(1174, 1760, 0.04, 0.32, 0.08, 'sine');
        this.tone(160, 48, 0.02, 0.26, 0.2, 'triangle');
        break;
      case 'mirror_unfold':
        if (!this.canPlay(ev.type, 220)) break;
        this.tone(988, 1480, 0, 0.2, 0.09, 'sine');
        this.tone(1318, 1975, 0.05, 0.26, 0.075, 'triangle');
        this.noiseSweep(5200, 2200, 0.14, 0.1);
        break;
      case 'mirror_reflect':
        if (!this.canPlay(ev.type, 100)) break;
        this.tone(1760, 2640, 0, 0.11, 0.11, 'sine');
        this.tone(2200, 880, 0.02, 0.09, 0.07, 'triangle');
        break;
      case 'phoenix_ready':
        if (!this.canPlay(ev.type, 400)) break;
        this.tone(440, 880, 0, 0.36, 0.14, 'triangle');
        this.tone(659, 1318, 0.09, 0.44, 0.11, 'sine');
        this.noiseSweep(800, 4800, 0.32, 0.16);
        break;
      case 'catalyst_fracture':
        if (!this.canPlay(ev.type, 160)) break;
        this.noiseSweep(6800, 420, 0.24, 0.26);
        this.tone(180, 42, 0, 0.26, 0.24, 'triangle');
        this.tone(1046, 1568, 0.01, 0.22, 0.085, 'sine');
        this.tone(1396, 1046, 0.06, 0.26, 0.07, 'triangle');
        break;
      case 'metronome_tick':
        if (!this.canPlay(ev.type, 140)) break;
        this.tone(1180, 640, 0, 0.055, 0.085, 'triangle');
        this.tone(1520, 920, 0.065, 0.05, 0.06, 'sine');
        break;
      case 'spiked_retaliate':
        if (!this.canPlay(ev.type, 160)) break;
        this.tone(920, 220, 0, 0.14, 0.14, 'sawtooth');
        this.tone(160, 52, 0, 0.16, 0.22, 'triangle');
        this.noiseSweep(4600, 750, 0.12, 0.18);
        break;
      case 'ricochet_shockwave':
        if (!this.canPlay(ev.type, 140)) break;
        this.tone(1680, 520, 0, 0.12, 0.12, 'triangle');
        this.tone(135, 38, 0.01, 0.28, 0.28, 'triangle');
        this.noiseSweep(5200, 320, 0.22, 0.22);
        break;
      case 'bounty_mark':
        if (!this.canPlay(ev.type, 300)) break;
        this.tone(660, 660, 0, 0.12, 0.09, 'triangle');
        this.tone(990, 1320, 0.07, 0.22, 0.1, 'sine');
        break;
      case 'bounty_claim':
        if (!this.canPlay(ev.type, 200)) break;
        this.tone(587, 587, 0, 0.18, 0.12, 'triangle');
        this.tone(880, 880, 0.06, 0.22, 0.11, 'triangle');
        this.tone(1174, 1568, 0.12, 0.34, 0.11, 'sine');
        break;
      case 'rift_pull':
        if (!this.canPlay(ev.type, 400)) break;
        this.noiseSweep(2800, 140, 0.36, 0.25);
        this.tone(80, 460, 0, 0.35, 0.17, 'triangle');
        this.tone(150, 35, 0.25, 0.32, 0.27);
        break;
      case 'mirror_shot':
        if (!this.canPlay(ev.type, 160)) break;
        this.tone(1568, 784, 0, 0.15, 0.075);
        this.tone(784, 1568, 0.045, 0.18, 0.07);
        break;
      case 'chrono_echo':
        if (!this.canPlay(ev.type, 240)) break;
        this.tone(1320, 660, 0, 0.125, 0.12, 'triangle');
        this.tone(1320, 660, 0.1, 0.16, 0.08, 'triangle');
        this.tone(1320, 660, 0.2, 0.2, 0.045, 'triangle');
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
      case 'tether_pin':
        this.playTetherPin();
        break;
      case 'tether_detonate':
        this.playTetherDetonate();
        break;
      case 'bastion_draw':
        this.playBastionDraw();
        break;
      case 'over_pierce':
        this.playOverPierce();
        break;
      case 'ghost_anchor':
        this.playGhostAnchor();
        break;
      case 'brittle_frost':
        this.playBrittleFrost();
        break;
      case 'cinder_tick':
        this.playCinderTick();
        break;
      case 'cinder_proc':
        this.playCinderProc();
        break;
      case 'overkill_bolt':
        if (!this.canPlay(ev.type, 75)) break;
        this.tone(180, 620, 0, 0.14, 0.16, 'sawtooth');
        this.tone(920, 260, 0.04, 0.16, 0.12, 'triangle');
        this.noiseSweep(2800, 520, 0.14, 0.18);
        break;
      case 'weaken':
        if (this.canPlay(ev.type, 100)) this.tone(390, 160, 0, 0.09, 0.055, 'triangle');
        break;
      case 'stagger':
        if (!this.canPlay(ev.type, 90)) break;
        this.noiseSweep(4900, 480, 0.14, 0.16);
        this.tone(240, 54, 0, 0.19, 0.19, 'triangle');
        this.tone(1320, 610, 0.025, 0.13, 0.07, 'sine');
        break;
      case 'verdant':
      case 'vitality':
      case 'bloom': {
        if (!this.canPlay(ev.type, 100)) break;
        const root = ev.type === 'verdant' ? 440 : ev.type === 'vitality' ? 880 : 660;
        this.tone(root * 0.8, root, 0, 0.12, 0.07, 'sine');
        if (ev.type !== 'vitality') this.tone(root, root * 1.5, 0.055, 0.19, 0.08, 'triangle');
        if (ev.type === 'bloom') this.tone(root * 2, root * 2, 0.12, 0.32, 0.07, 'sine');
        break;
      }
      case 'mark_bounce': {
        if (!this.canPlay(ev.type, 60)) break;
        const step = Math.max(0, Math.min(6, Math.round(ev.magnitude)));
        const base = 620 * Math.pow(1.09, step);
        this.tone(base, base * 1.45, 0, 0.11, 0.09, 'triangle');
        this.tone(base * 2, base * 2.2, 0.015, 0.1, 0.045, 'sine');
        break;
      }
      case 'boomerang_snap':
        if (!this.canPlay(ev.type, 70)) break;
        this.noiseSweep(3600, 820, 0.11, 0.14);
        this.tone(540, 1280, 0, 0.09, 0.1, 'triangle');
        this.tone(1280, 420, 0.08, 0.11, 0.08, 'sine');
        break;
      case 'hang_time_suspend':
        if (!this.canPlay(ev.type, 110)) break;
        this.tone(240, 980, 0, 0.18, 0.09, 'sine');
        this.tone(720, 1440, 0.03, 0.22, 0.055, 'triangle');
        break;
      case 'hang_time_slam':
        if (!this.canPlay(ev.type, 100)) break;
        this.tone(135, 34, 0, 0.32, 0.32, 'triangle');
        this.noiseSweep(1100, 120, 0.24, 0.26);
        break;
      case 'sky_vault_launch':
        if (!this.canPlay(ev.type, 110)) break;
        this.noiseSweep(450, 3200, 0.2, 0.22);
        this.tone(240, 880, 0, 0.22, 0.13, 'triangle');
        break;
      case 'sky_vault_slam':
        if (!this.canPlay(ev.type, 110)) break;
        this.tone(160, 42, 0, 0.3, 0.3, 'triangle');
        this.noiseSweep(3800, 260, 0.24, 0.25);
        this.tone(520, 1040, 0.02, 0.16, 0.07, 'sine');
        break;
      case 'squall_cast':
        if (!this.canPlay(ev.type, 160)) break;
        this.noiseSweep(380, 2600, 0.36, 0.28);
        this.tone(110, 280, 0, 0.32, 0.18, 'sawtooth');
        this.tone(220, 85, 0.1, 0.34, 0.2, 'triangle');
        break;
      case 'shutter_freeze':
        if (!this.canPlay(ev.type, 220)) break;
        this.noiseSweep(6400, 900, 0.07, 0.22);
        this.tone(1568, 1046, 0, 0.26, 0.11, 'sine');
        this.tone(2093, 1396, 0.03, 0.32, 0.08, 'triangle');
        break;
      case 'shutter_clear':
        if (!this.canPlay(ev.type, 55)) break;
        this.tone(1046, 1568, 0, 0.12, 0.1, 'sine');
        this.tone(2093, 2637, 0.02, 0.1, 0.055, 'triangle');
        break;
      case 'horizon_sweep':
        if (!this.canPlay(ev.type, 180)) break;
        this.noiseSweep(680, 5200, 0.34, 0.28);
        this.tone(420, 1320, 0, 0.18, 0.13, 'sawtooth');
        this.tone(1320, 340, 0.16, 0.22, 0.11, 'triangle');
        break;
      case 'dawn_lance_pull':
        if (!this.canPlay(ev.type, 140)) break;
        this.noiseSweep(2200, 420, 0.22, 0.26);
        this.tone(220, 1180, 0, 0.14, 0.15, 'triangle');
        this.tone(523.25, 1046.5, 0.08, 0.28, 0.11, 'sine');
        break;
      case 'curtain_barrage':
        if (!this.canPlay(ev.type, 180)) break;
        this.tone(293.66, 220, 0, 0.26, 0.16, 'triangle');
        this.tone(587.33, 880, 0.04, 0.22, 0.1, 'sine');
        this.noiseSweep(2400, 620, 0.28, 0.2);
        break;
      case 'orbital_halo':
        if (!this.canPlay(ev.type, 180)) break;
        this.tone(440, 660, 0, 0.24, 0.11, 'sine');
        this.tone(660, 990, 0.06, 0.28, 0.09, 'triangle');
        this.tone(990, 1320, 0.12, 0.32, 0.07, 'sine');
        break;
      case 'ability_ready':
        this.playAbilityReady(ev.magnitude);
        break;
      case 'flow_state':
        this.playFlowState();
        break;
      case 'velocity_edge':
        this.playVelocityEdge();
        break;
      case 'storm_aegis_pulse':
        this.playStormAegisPulse();
        break;
      case 'aegis_overflow':
        this.playAegisOverflow();
        break;
      case 'stored_kinetic':
        this.playStoredKinetic();
        break;
      case 'skybreaker_slam':
        this.playSkybreakerSlam();
        break;
      case 'crimson_price':
        this.playCrimsonPrice();
        break;
      case 'momentum_cashout':
        this.playMomentumCashout();
        break;
      case 'lightning':
        this.playLightning();
        break;
      case 'shield_block':
      case 'shield_break':
      case 'shield_ready':
        if (this.canPlay(ev.type, 100)) {
          if (ev.type === 'shield_ready') {
            this.tone(660, 990, 0, 0.25, 0.08);
            this.tone(1320, 1320, 0.08, 0.28, 0.055);
          } else {
            this.tone(1140, 740, 0, 0.14, 0.11);
            if (ev.type === 'shield_break') {
              this.noiseSweep(6200, 680, 0.21, 0.2);
              this.tone(580, 115, 0.035, 0.29, 0.14, 'triangle');
            } else {
              this.tone(320, 260, 0, 0.12, 0.1, 'triangle');
            }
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
      case 'scope_lock':
        if (!this.canPlay(ev.type, 55)) break;
        this.tone(1080, 1520, 0, 0.09, 0.075);
        this.tone(1520, 1520, 0.11, 0.06, 0.06);
        break;
      case 'rifle_fire':
        if (!this.canPlay(ev.type, 55)) break;
        this.tone(1720, 85, 0, 0.14, 0.105, 'sawtooth');
        this.tone(185, 42, 0, 0.23, 0.22, 'triangle');
        break;
      case 'war_beat':
        if (!this.canPlay(ev.type, 55)) break;
        this.tone(164, 49, 0, 0.33, 0.32, 'triangle');
        this.tone(330, 85, 0, 0.085, 0.105);
        if (ev.magnitude > 1) this.tone(155, 42, 0.13, 0.38, 0.28);
        break;
      case 'gravity_cast':
        if (!this.canPlay(ev.type, 55)) break;
        this.tone(460, 68, 0, 0.9, 0.1, 'triangle');
        this.tone(115, 230, 0.08, 1.2, 0.07);
        break;
      case 'orb_release':
        if (!this.canPlay(ev.type, 55)) break;
        this.tone(540 + ev.magnitude * 55, 320, 0, 0.17, 0.07, 'triangle');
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
        // Crit events carry their rolled tier in magnitude; pitch climbs with it.
        this.playCritOrBreak(Math.max(1, Math.round(ev.magnitude || 1)));
        break;
      case 'pillar_break':
      case 'wall_slam':
        this.playCritOrBreak();
        break;
      case 'pillar_hit':
        this.playHit();
        break;
      case 'landing_aoe':
        if (!this.canPlay(ev.type, 145)) break;
        this.tone(155, 35, 0, 0.28, 0.29, 'triangle');
        this.noiseSweep(960, 125, 0.22, 0.28);
        break;
      case 'death':
        this.playDeathPop(ev.magnitude >= 2);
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
      default: {
        const exhaustive: never = ev.type;
        void exhaustive;
        break;
      }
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

  /** Bright double chime when a level grants a skill point (every 2nd level). */
  playSkillPoint(): void {
    if (!this.canPlay('skill_point', 150)) return;
    this.tone(783.99, 783.99, 0, 0.18, 0.11, 'sine');
    this.tone(1174.66, 1174.66, 0.07, 0.3, 0.1, 'sine');
  }

  private noiseSweep(startHz: number, endHz: number, duration: number, volume: number): void {
    if (!this.noiseBuffer || this.activeVoices >= MAX_CONCURRENT_VOICES) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(startHz, t);
    filter.frequency.exponentialRampToValueAtTime(endHz, t + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor!);
    src.start(t);
    src.stop(t + duration);
    this.trackVoice(duration);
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

  /** Short triangle pitch-drop (260Hz -> 90Hz in 45ms) with Ã‚Â±12% random jitter */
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

  /** Layered metallic ring (two detuned high partials) + crisp noise transient.
   * Higher crit tiers pitch the ring up (capped) and add a sparkle partial. */
  playCritOrBreak(critTier = 1): void {
    if (!this.canPlay('crit', 45)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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

  /** Crisp needle-pluck as an arrow bites in and tethers the target. */
  playTetherPin(): void {
    if (!this.canPlay('tether_pin', 45)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.08);
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      this.trackVoice(0.05);
    }
  }

  /** Stored-energy burst: deep thump + metallic spirit shards scattering. */
  playTetherDetonate(): void {
    if (!this.canPlay('tether_detonate', 70)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.3);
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
      this.trackVoice(0.32);
    }
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      this.trackVoice(0.24);
    }
  }

  /** Golden resonant lock-in as Bastion Draw accelerates Piercing Dawn. */
  playBastionDraw(): void {
    if (!this.canPlay('bastion_draw', 120)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.28);
    this.tone(784, 1174.66, 0.04, 0.2, 0.07, 'sine');
  }

  /** Glassy refracted shimmer as unused pierce becomes homing spirit shards. */
  playOverPierce(): void {
    if (!this.canPlay('over_pierce', 60)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
      this.trackVoice(0.2);
    }
  }

  /** Airy spectral whoosh + soft anchor pulse on Ghost Anchor vault. */
  playGhostAnchor(): void {
    if (!this.canPlay('ghost_anchor', 120)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
    const t = ctx.currentTime;
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      this.trackVoice(0.32);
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
    this.trackVoice(0.24);
  }

  /** Icy crystalline crack + shimmer when Brittle Frost spreads a slow on crit. */
  playBrittleFrost(): void {
    if (!this.canPlay('brittle_frost', 60)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
      this.trackVoice(0.2);
    }
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      this.trackVoice(0.08);
    }
  }

  /** Soft sizzling ember tick for accelerated Cinder Cadence burns. */
  playCinderTick(): void {
    if (!this.canPlay('cinder_tick', 110)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
    const t = ctx.currentTime;
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      this.trackVoice(0.07);
    }
  }

  /** Fiery burst when Supernova Seal / Solar Nova force-triggers burn damage. */
  playCinderProc(): void {
    if (!this.canPlay('cinder_proc', 75)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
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
    this.trackVoice(0.28);
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      this.trackVoice(0.24);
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

  /** Short rising wind streak while Velocity Edge empowers moving slashes */
  playVelocityEdge(): void {
    if (!this.canPlay('velocity_edge', 140)) return;
    const ctx = this.ctx!;
    const out = this.compressor!;
    const t = ctx.currentTime;
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      this.trackVoice(0.18);
    }
    this.tone(720, 1440, 0, 0.11, 0.04, 'sine');
  }

  /** Deep bell-and-boom discharge when the Storm Aegis barrier is spent */
  playStormAegisPulse(): void {
    if (!this.canPlay('storm_aegis_pulse', 120)) return;
    this.tone(196, 58, 0, 0.34, 0.3, 'triangle');
    this.tone(659, 988, 0.02, 0.3, 0.12, 'sine');
    this.tone(1318, 1760, 0.05, 0.22, 0.07, 'sine');
  }

  /** Soft chime as overheal converts into Wind Barrier */
  playAegisOverflow(): void {
    if (!this.canPlay('aegis_overflow', 300)) return;
    this.tone(740, 1108, 0, 0.18, 0.07, 'sine');
    this.tone(1108, 1479, 0.05, 0.16, 0.05, 'sine');
  }

  /** Rising electric charge whine when a dash banks Stored Kinetic energy */
  playStoredKinetic(): void {
    if (!this.canPlay('stored_kinetic', 150)) return;
    this.tone(320, 980, 0, 0.18, 0.12, 'triangle');
    this.tone(1440, 1920, 0.04, 0.14, 0.07, 'sine');
  }

  /** Cracked-earth slam boom when a Skybreaker-launched enemy hits the ground */
  playSkybreakerSlam(): void {
    if (!this.canPlay('skybreaker_slam', 80)) return;
    this.tone(170, 38, 0, 0.34, 0.34, 'triangle');
    this.tone(2600, 320, 0, 0.09, 0.13, 'square');
    const ctx = this.ctx!;
    const out = this.compressor!;
    const t = ctx.currentTime;
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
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
      this.trackVoice(0.1);
    }
  }

  /** Twin heartbeat thumps + wet slice for the Crimson Price sacrifice */
  playCrimsonPrice(): void {
    if (!this.canPlay('crimson_price', 200)) return;
    this.tone(95, 48, 0, 0.16, 0.32, 'sine');
    this.tone(88, 44, 0.17, 0.15, 0.26, 'sine');
    this.tone(1900, 520, 0.01, 0.13, 0.1, 'triangle');
  }

  /** Deep gong + bright shimmer when Momentum Cashout detonates the stored Flow */
  playMomentumCashout(): void {
    if (!this.canPlay('momentum_cashout', 250)) return;
    this.tone(65, 32, 0, 0.45, 0.3, 'sine');
    this.tone(196, 98, 0, 0.5, 0.24, 'triangle');
    this.tone(1046, 1046, 0.03, 0.3, 0.09, 'sine');
    this.tone(1568, 1568, 0.07, 0.34, 0.08, 'sine');
    this.tone(2093, 2093, 0.11, 0.3, 0.06, 'sine');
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
