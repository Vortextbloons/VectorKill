import type { SimEvent } from './Events';
import { AudioCore } from './audio/AudioCore';
import { playArrowShot, playCritOrBreak, playDash, playDeathPop, playEnemyShoot, playHeavySlam, playHit, playPlayerDefeat, playPlayerHurt, playSlash } from './audio/CombatSfx';
import { playEliteBanner, playEliteChill, playEliteFrenzy, playEliteNova, playEliteSplit, playGreaterEliteSpawn, playJuggernautCharge, playJuggernautCrash, playNullCast, playNullCollapse, playNullPulse, playSummonCast, playSummonSpawn } from './audio/EnemySfx';
import { playChestCardFlip, playChestCharge, playChestOpen, playChestRattle, playChestReveal, playChestSpawn, playGemPickup, playLevelUp, playSkillDenied, playSkillPoint, playSkillUnlock } from './audio/RewardSfx';
import { playBastionDraw, playBrittleFrost, playChargeStart, playChargeTick, playChargedShot, playCinderProc, playCinderTick, playCrossCut, playFrostShatter, playGaleBurst, playGhostAnchor, playOverPierce, playTempestDraw, playTetherDetonate, playTetherPin } from './audio/WeaponSfx';
import {
  playAdrenalinePulse,
  playAnvilResonance,
  playBloodTempoWhip,
  playChainDrawReset,
  playCyclonePull,
  playEchoRhythmBeat,
  playEndlessFlowSpin,
  playHuntersCompass,
  playJadeWardShatter,
  playJudgmentCut,
  playLongshotHit,
  playMeteorSpikeSlam,
  playMomentumSheathe,
  playPhasePulse,
  playPrismShard,
  playRedlineValve,
  playRelentlessSiphon,
  playResonantPing,
  playRiposteDeflect,
  playSkirmisherSnap,
  playSkyArrowCall,
  playSlagDetonate,
  playSlipstreamBoom,
  playSolarNova,
  playStillEyeShutter,
  playStillwaterFreeze,
  playThunderdomeZap,
  playTitanRetaliate,
  playVolleyFan,
  playZeroGDrop,
} from './audio/EffectSfx';
import {
  playLensInvert,
  playLensRefract,
  playLensSlipstream,
  playMirrorLensPlant,
  playPrismBlank,
  playPrismCollapse,
  playPrismDetonator,
  playPrismGateWarp,
  playPrismLance,
  playPrismMineBoom,
  playPrismNodeSplit,
  playPrismOverheat,
  playPrismParry,
  playPrismPrimer,
  playPrismReloadDone,
  playPrismReloadStart,
  playPrismShift,
  playTriadLock,
} from './audio/PrismSfx';
import { playAbilityReady, playAegisOverflow, playBrazierExplode, playCrimsonPrice, playFlowState, playLightning, playMomentumCashout, playShrineActivate, playShrineCharge, playSkybreakerSlam, playStarfall, playStoredKinetic, playStormAegisPulse, playVacuumPulse, playVelocityEdge, playWindstreamBoost, playZoneEnter } from './audio/WorldSfx';
import {
  playBannerPlant,
  playMortarBoom,
  playMortarWhistle,
  playPaperDartFire,
  playPaperDartHit,
  playPowderFuseBoom,
  playPowderFuseLight,
  playPowderSplash,
  playSawbladeCatch,
  playSawbladeGrind,
  playSawbladeLaunch,
  playSpringSnap,
  playTurretChime,
  playTurretDrop,
  playWaxBombPop,
  playWaxBombStick,
} from './audio/OrdnanceSfx';

/**
 * Public audio facade: owns the shared Web Audio core and routes SimEvents
 * to per-category synth modules in ./audio/.
 */
export class AudioManager {
  private readonly core = new AudioCore();

  isMuted(): boolean {
    return this.core.isMuted();
  }

  toggleMute(): boolean {
    return this.core.toggleMute();
  }

  unlock(): void {
    this.core.unlock();
  }

  playPlayerDefeat(): void {
    playPlayerDefeat(this.core);
  }

  handleEvent(ev: SimEvent): void {
  switch (ev.type) {
    case 'relic_item': {
      const f = ev.magnitude;
      if (!this.core.canPlay('relic_' + f, f === 1319 ? 110 : 70)) break;
      if (f === 349) {
        this.core.noiseSweep(8100, 620, 0.23, 0.14);
        for (let i = 0; i < 4; i++) this.core.tone(2450 + i * 350, 950 + i * 180, i * 0.021, 0.12, 0.042);
      } else if (f === 932) {
        this.core.tone(270, 580, 0, 0.09, 0.12);
        this.core.tone(440, 932, 0.1, 0.14, 0.09);
      } else if (f >= 350 && f <= 600 && f % 50 === 0) {
        for (let i = 0; i < 3; i++) this.core.tone(900 + i * 200, 170, i * 0.04, 0.034, 0.095, 'triangle');
        this.core.tone(f, f * 1.5, 0.13, 0.22, 0.11);
      } else if (f === 1319) {
        this.core.tone(f, f, 0, 0.65, 0.068);
        this.core.tone(f * 2.01, f * 2, 0.012, 0.41, 0.028);
      } else {
        if (f === 247 || f === 165 || f === 220) this.core.noiseSweep(5200, 300, 0.14, 0.1);
        this.core.tone(f * 1.2, f, 0, 0.15, 0.075, 'triangle');
        this.core.tone(f * 1.5, f * 1.51, 0.04, 0.18, 0.045);
        if (f === 1047 || f === 1175) this.core.tone(f * 2, f * 2, 0.12, 0.45, 0.06);
      }
      break;
    }
    case 'travel_item': {
      const f = ev.magnitude;
      if (!this.core.canPlay('travel_item_' + f, 55)) break;
      if (f === 294) {
        this.core.noiseSweep(3400, 580, 0.035, 0.1);
        this.core.tone(970, 410, 0, 0.065, 0.16, 'triangle');
        this.core.tone(810, 360, 0.038, 0.08, 0.105, 'triangle');
        break;
      }
      if (f === 196 || f === 440 || f === 784 || f === 988) {
        this.core.noiseSweep(f * 5, f * 0.55, f === 196 ? 0.24 : 0.14, 0.09);
      }
      if (f === 523) {
        this.core.tone(225, 570, 0, 0.095, 0.11);
        this.core.tone(335, 720, 0.09, 0.11, 0.095);
      }
      const sustain = f === 392 || f === 110 ? 1.25 : 0.28;
      this.core.tone(f * 1.08, f, 0, sustain, 0.12, 'triangle');
      this.core.tone(f * 1.51, f * 1.5, 0.045, sustain * 0.8, 0.065);
      this.core.tone(f * 2, f * 2.01, 0.09, sustain * 0.7, 0.04);
      if (f === 110) this.core.tone(330, 440, 0.14, 1.4, 0.08, 'triangle');
      break;
    }
    case 'slash':
      playSlash(this.core, ev.isEcho);
      break;
    case 'prism_primer':
      playPrismPrimer(this.core, ev.magnitude);
      break;
    case 'prism_detonator':
      playPrismDetonator(this.core, ev.magnitude);
      break;
    case 'prism_lance':
      playPrismLance(this.core, ev.magnitude);
      break;
    case 'prism_shift':
      playPrismShift(this.core, Math.round(ev.magnitude));
      break;
    case 'prism_reload_start':
      playPrismReloadStart(this.core);
      break;
    case 'prism_reload_done':
      playPrismReloadDone(this.core);
      break;
    case 'mirror_lens_plant':
      playMirrorLensPlant(this.core);
      break;
    case 'lens_refract':
      playLensRefract(this.core);
      break;
    case 'lens_slipstream':
      playLensSlipstream(this.core);
      break;
    case 'lens_invert':
      playLensInvert(this.core);
      break;
    case 'prism_collapse':
      playPrismCollapse(this.core);
      break;
    case 'prism_mine_boom':
      playPrismMineBoom(this.core);
      break;
    case 'prism_parry':
      playPrismParry(this.core);
      break;
    case 'triad_lock':
      playTriadLock(this.core);
      break;
    case 'prism_overheat':
      playPrismOverheat(this.core);
      break;
    case 'prism_node_split':
      playPrismNodeSplit(this.core);
      break;
    case 'prism_blank':
      playPrismBlank(this.core);
      break;
    case 'prism_gate_warp':
      playPrismGateWarp(this.core);
      break;
    case 'arrow':
      playArrowShot(this.core, ev.isEcho);
      break;
    case 'chest_spawn':
      playChestSpawn(this.core, ev.magnitude);
      break;
    case 'chest_open':
      playChestOpen(this.core, ev.magnitude);
      break;
    case 'chest_rattle':
      playChestRattle(this.core, ev.magnitude);
      break;
    case 'chest_charge':
      playChestCharge(this.core, ev.magnitude);
      break;
    case 'chest_reveal':
      playChestReveal(this.core, ev.magnitude);
      break;
    case 'chest_card':
      playChestCardFlip(this.core, Math.round(ev.magnitude));
      break;
    case 'maul_ignite':
      if (!this.core.canPlay(ev.type, 90)) break;
      this.core.noiseSweep(400, 5400, 0.14, 0.14);
      this.core.tone(62, 215, 0, 0.13, 0.105, 'sawtooth');
      break;
    case 'maul_hit':
    case 'maul_perfect':
    case 'maul_crash':
      if (!this.core.canPlay(ev.type, 85)) break;
      this.core.tone(164, 36, 0, 0.31, 0.37);
      this.core.tone(93, 42, 0.035, 0.22, 0.17, 'triangle');
      this.core.noiseSweep(3500, 110, 0.15, 0.2);
      if (ev.type === 'maul_perfect') {
        this.core.tone(1400, 1070, 0, 0.37, 0.115);
        this.core.tone(2124, 2080, 0.02, 0.42, 0.058);
      } else this.core.tone(610, 320, 0.02, 0.095, 0.065, 'triangle');
      break;
    case 'jet_pin':
      if (!this.core.canPlay(ev.type, 100)) break;
      this.core.tone(670, 190, 0, 0.085, 0.14, 'square');
      this.core.tone(122, 47, 0.02, 0.19, 0.26);
      break;
    case 'jet_burn':
      if (!this.core.canPlay(ev.type, 195)) break;
      this.core.noiseSweep(1450, 320, 0.29, 0.12);
      this.core.tone(72, 54, 0, 0.27, 0.125, 'triangle');
      break;
    case 'jet_ram':
      if (!this.core.canPlay(ev.type, 110)) break;
      this.core.noiseSweep(5800, 270, 0.42, 0.24);
      this.core.tone(48, 173, 0, 0.34, 0.13, 'sawtooth');
      this.core.tone(168, 45, 0.02, 0.32, 0.2);
      break;
    case 'forge_start':
      if (!this.core.canPlay(ev.type, 300)) break;
      this.core.noiseSweep(240, 6200, 0.54, 0.17);
      this.core.tone(60, 196, 0, 0.65, 0.17, 'triangle');
      this.core.tone(196, 392, 0.12, 0.56, 0.12, 'triangle');
      this.core.tone(588, 784, 0.28, 0.43, 0.085);
      break;
    case 'forge_vent':
      if (!this.core.canPlay(ev.type, 220)) break;
      this.core.noiseSweep(7400, 800, 0.59, 0.16);
      this.core.tone(240, 48, 0.04, 0.44, 0.14, 'triangle');
      break;
    case 'forge_bastion':
      if (!this.core.canPlay(ev.type, 540)) break;
      this.core.tone(92, 55, 0, 0.44, 0.21);
      this.core.tone(330, 326, 0.04, 0.55, 0.062);
      this.core.tone(495, 490, 0.08, 0.48, 0.052);
      this.core.noiseSweep(1700, 110, 0.22, 0.12);
      break;
    case 'forge_blast':
      if (!this.core.canPlay(ev.type, 130)) break;
      this.core.tone(128, 43, 0, 0.17, 0.15);
      this.core.noiseSweep(2400, 180, 0.18, 0.145);
      break;
    case 'maul_ricochet': {
      if (!this.core.canPlay(ev.type, 55)) break;
      const step = Math.max(0, Math.min(7, Math.round(ev.magnitude)));
      const base = 520 * Math.pow(1.13, step);
      this.core.tone(base, base * 0.86, 0, 0.22, 0.16, 'triangle');
      this.core.tone(base * 2.02, base * 1.94, 0.01, 0.28, 0.085, 'sine');
      this.core.tone(185, 58, 0, 0.14, 0.2);
      this.core.noiseSweep(3600 + step * 350, 720, 0.09, 0.13);
      break;
    }
    case 'maul_throw':
      if (!this.core.canPlay(ev.type, 80)) break;
      this.core.noiseSweep(650, 5600, 0.18, 0.19);
      this.core.tone(95, 290, 0, 0.16, 0.14, 'sawtooth');
      this.core.tone(860, 420, 0.04, 0.1, 0.08, 'square');
      break;
    case 'maul_reel':
      if (!this.core.canPlay(ev.type, 85)) break;
      this.core.tone(240, 880, 0, 0.14, 0.11, 'triangle');
      this.core.tone(1240, 620, 0.07, 0.1, 0.08, 'sine');
      this.core.noiseSweep(4200, 980, 0.1, 0.12);
      break;
    case 'thermite_chain':
      if (!this.core.canPlay(ev.type, 70)) break;
      this.core.noiseSweep(6200, 120, 0.28, 0.3);
      this.core.tone(190, 38, 0, 0.32, 0.32, 'triangle');
      this.core.tone(1180, 260, 0, 0.11, 0.1, 'sawtooth');
      this.core.tone(1760, 880, 0.03, 0.18, 0.06, 'sine');
      break;
    case 'slag_geyser':
      if (!this.core.canPlay(ev.type, 220)) break;
      this.core.tone(72, 30, 0, 0.52, 0.34, 'triangle');
      this.core.tone(118, 46, 0.06, 0.44, 0.22, 'sawtooth');
      this.core.noiseSweep(160, 2400, 0.34, 0.26);
      this.core.noiseSweep(2400, 180, 0.42, 0.18);
      break;
    case 'slag_monolith_break':
      if (!this.core.canPlay(ev.type, 90)) break;
      this.core.noiseSweep(5400, 160, 0.3, 0.28);
      this.core.tone(160, 38, 0, 0.34, 0.3, 'triangle');
      this.core.tone(780, 180, 0.015, 0.18, 0.12, 'sawtooth');
      this.core.tone(1420, 660, 0.03, 0.22, 0.06, 'sine');
      break;
    case 'parry_furnace':
      if (!this.core.canPlay(ev.type, 80)) break;
      this.core.tone(1318, 1280, 0, 0.52, 0.14, 'sine');
      this.core.tone(1975, 1940, 0.015, 0.58, 0.09, 'triangle');
      this.core.tone(2637, 2580, 0.025, 0.44, 0.055, 'sine');
      this.core.tone(210, 52, 0, 0.24, 0.28, 'triangle');
      this.core.noiseSweep(5200, 900, 0.14, 0.18);
      break;
    case 'vent_jump':
      if (!this.core.canPlay(ev.type, 100)) break;
      this.core.noiseSweep(360, 5900, 0.2, 0.22);
      this.core.tone(140, 460, 0, 0.19, 0.16, 'sawtooth');
      this.core.tone(90, 42, 0.02, 0.24, 0.24, 'triangle');
      break;
    case 'overpressure_dump':
      if (!this.core.canPlay(ev.type, 200)) break;
      this.core.noiseSweep(7800, 260, 0.58, 0.26);
      this.core.tone(360, 58, 0, 0.48, 0.26, 'sawtooth');
      this.core.tone(660, 990, 0.08, 0.34, 0.1, 'sine');
      this.core.tone(990, 1320, 0.16, 0.38, 0.075, 'sine');
      break;
    case 'rocket_harpoon':
      if (!this.core.canPlay(ev.type, 110)) break;
      this.core.noiseSweep(6400, 320, 0.42, 0.26);
      this.core.tone(80, 420, 0, 0.24, 0.18, 'sawtooth');
      this.core.tone(980, 260, 0.06, 0.2, 0.12, 'square');
      this.core.tone(160, 44, 0.02, 0.3, 0.26);
      break;
    case 'tether_whip':
      if (!this.core.canPlay(ev.type, 110)) break;
      this.core.tone(420, 1180, 0, 0.18, 0.13, 'triangle');
      this.core.noiseSweep(920, 4800, 0.26, 0.2);
      this.core.tone(130, 62, 0.02, 0.28, 0.2, 'sawtooth');
      break;
    case 'conveyor_deploy':
      if (!this.core.canPlay(ev.type, 220)) break;
      this.core.tone(82, 164, 0, 0.38, 0.24, 'triangle');
      this.core.tone(246, 328, 0.06, 0.44, 0.11, 'sawtooth');
      this.core.noiseSweep(1900, 240, 0.26, 0.16);
      break;
    case 'smelting_pit_bounce': {
      if (!this.core.canPlay(ev.type, 60)) break;
      const step = Math.max(0, Math.min(5, Math.round(ev.magnitude)));
      const base = 390 * Math.pow(1.12, step);
      this.core.tone(base * 0.72, base * 1.18, 0, 0.18, 0.18, 'triangle');
      this.core.tone(base * 2.1, base * 1.75, 0.01, 0.22, 0.07, 'sine');
      this.core.noiseSweep(3100, 420, 0.12, 0.14);
      break;
    }
    case 'dash':
      playDash(this.core);
      break;
    case 'gale_burst':
      playGaleBurst(this.core);
      break;
    case 'charge_start':
      playChargeStart(this.core);
      break;
    case 'wire_whip':
      if (!this.core.canPlay(ev.type, 150)) break;
      this.core.noiseSweep(750, 7900, 0.16, 0.15);
      this.core.tone(1550, 370, 0.05, 0.16, 0.085, 'triangle');
      break;
    case 'edge_reflect':
      if (!this.core.canPlay(ev.type, 70)) break;
      this.core.tone(760, 1390, 0, 0.09, 0.13, 'triangle');
      this.core.tone(2100, 1860, 0.018, 0.22, 0.055);
      this.core.noiseSweep(4800, 1000, 0.07, 0.08);
      break;
    case 'spirit_string':
      if (!this.core.canPlay(ev.type, 100)) break;
      this.core.tone(990, 880, 0, 0.2, 0.08, 'triangle');
      this.core.tone(1320, 1320, 0.043, 0.28, 0.055);
      break;
    case 'prism_tick': {
      if (!this.core.canPlay(ev.type, 65)) break;
      const pitch = 240 + 220 * ev.magnitude;
      this.core.tone(pitch * 0.95, pitch, 0, 0.19, 0.064, 'triangle');
      this.core.tone(pitch * 2.02, pitch * 2, 0.01, 0.15, 0.025);
      break;
    }
    case 'echo_forming':
      if (!this.core.canPlay(ev.type, 220)) break;
      this.core.tone(330, 660, 0, 0.31, 0.08);
      this.core.tone(495, 990, 0.09, 0.36, 0.065);
      this.core.noiseSweep(2800, 610, 0.27, 0.07);
      break;
    case 'sky_lift':
      if (!this.core.canPlay(ev.type, 95)) break;
      this.core.noiseSweep(410, 5600, 0.17, 0.13);
      this.core.tone(180, 990, 0, 0.19, 0.083, 'triangle');
      break;
    case 'charge_tick':
      playChargeTick(this.core, ev.magnitude);
      break;
    case 'charged_shot':
      playChargedShot(this.core);
      break;
    case 'tempest':
      playTempestDraw(this.core);
      break;
    case 'phoenix':
      if (!this.core.canPlay(ev.type, 600)) break;
      this.core.tone(150, 36, 0, 0.45, 0.34, 'triangle');
      this.core.noiseSweep(500, 4600, 0.38, 0.26);
      this.core.tone(330, 660, 0.06, 0.48, 0.14);
      this.core.tone(990, 990, 0.2, 0.65, 0.1);
      this.core.tone(1320, 1320, 0.32, 0.75, 0.08);
      break;
    case 'chain_arc':
      if (!this.core.canPlay(ev.type, 120)) break;
      for (let i = 0; i < Math.min(3, ev.magnitude); i++) {
        this.core.tone(1400 + 400 * i, 220, i * 0.035, 0.07, 0.075, 'sawtooth');
      }
      break;
    case 'kill_bell':
      if (!this.core.canPlay(ev.type, 320)) break;
      this.core.tone(523, 523, 0, 0.42, 0.09);
      this.core.tone(1410, 1400, 0, 0.17, 0.045);
      break;
    case 'bleed_apply':
      if (this.core.canPlay(ev.type, 180)) this.core.tone(1850, 320, 0, 0.085, 0.07, 'triangle');
      break;
    case 'ignite':
      if (this.core.canPlay(ev.type, 220)) this.core.noiseSweep(900, 5100, 0.16, 0.15);
      break;
    case 'bonus_hit':
      if (this.core.canPlay(ev.type, 230)) this.core.tone(980, 1470, 0.018, 0.085, 0.055);
      break;
    case 'shrapnel':
      if (!this.core.canPlay(ev.type, 160)) break;
      this.core.noiseSweep(6800, 650, 0.13, 0.23);
      this.core.tone(240, 56, 0, 0.15, 0.19, 'triangle');
      break;
    case 'ember_burst':
      if (!this.core.canPlay(ev.type, 210)) break;
      this.core.noiseSweep(1800, 160, 0.32, 0.32);
      this.core.tone(105, 40, 0.025, 0.24, 0.17);
      break;
    case 'heal':
      if (!this.core.canPlay(ev.type, 280)) break;
      this.core.tone(392, 523, 0, 0.16, 0.1);
      this.core.tone(659, 784, 0.075, 0.28, 0.09);
      break;
    case 'static_ready':
      if (!this.core.canPlay(ev.type, 300)) break;
      this.core.tone(740, 1480, 0, 0.14, 0.065, 'triangle');
      this.core.tone(1480, 1480, 0.09, 0.12, 0.05);
      break;
    case 'static_release':
      if (!this.core.canPlay(ev.type, 180)) break;
      this.core.tone(1100, 92, 0, 0.19, 0.095, 'sawtooth');
      this.core.tone(190, 48, 0.02, 0.27, 0.24);
      this.core.noiseSweep(5500, 400, 0.18, 0.22);
      break;
    case 'sky_bolt':
      if (!this.core.canPlay(ev.type, 120)) break;
      this.core.noiseSweep(7200, 260, 0.22, 0.28);
      this.core.tone(1800, 140, 0, 0.12, 0.1, 'sawtooth');
      this.core.tone(170, 38, 0.02, 0.3, 0.24, 'triangle');
      break;
    case 'coil_plant':
      if (!this.core.canPlay(ev.type, 120)) break;
      this.core.tone(240, 72, 0, 0.14, 0.22, 'triangle');
      this.core.tone(360, 880, 0.02, 0.18, 0.09, 'sine');
      this.core.noiseSweep(2400, 900, 0.09, 0.14);
      break;
    case 'coil_thunderclap':
      if (!this.core.canPlay(ev.type, 160)) break;
      this.core.noiseSweep(7800, 120, 0.36, 0.38);
      this.core.tone(2200, 130, 0, 0.11, 0.12, 'sawtooth');
      this.core.tone(145, 34, 0.02, 0.44, 0.34, 'triangle');
      this.core.tone(95, 42, 0.12, 0.32, 0.16);
      break;
    case 'blood_orb_drop':
      if (!this.core.canPlay(ev.type, 140)) break;
      this.core.tone(620, 940, 0, 0.09, 0.075, 'sine');
      break;
    case 'blood_orb_heal':
      if (!this.core.canPlay(ev.type, 180)) break;
      this.core.tone(440, 587, 0, 0.16, 0.11);
      this.core.tone(659, 880, 0.06, 0.26, 0.09);
      break;
    case 'blood_orb_overcharge': {
      if (!this.core.canPlay(ev.type, 120)) break;
      const s = Math.max(1, Math.min(3, Math.round(ev.magnitude)));
      const base = 360 * (1 + (s - 1) * 0.22);
      this.core.tone(base, base * 1.5, 0, 0.16, 0.12, 'triangle');
      this.core.tone(base * 2, base * 2.4, 0.05, 0.2, 0.08, 'sine');
      break;
    }
    case 'blood_overcharge_release':
      if (!this.core.canPlay(ev.type, 140)) break;
      this.core.tone(210, 52, 0, 0.24, 0.28, 'triangle');
      this.core.noiseSweep(3400, 280, 0.22, 0.26);
      this.core.tone(660, 180, 0.01, 0.14, 0.1, 'sawtooth');
      break;
    case 'wildfire_spread':
      if (!this.core.canPlay(ev.type, 190)) break;
      this.core.noiseSweep(1200, 4200, 0.12, 0.12);
      break;
    case 'wildfire_flare':
      if (!this.core.canPlay(ev.type, 220)) break;
      this.core.noiseSweep(2200, 220, 0.28, 0.28);
      this.core.tone(160, 52, 0, 0.22, 0.22, 'triangle');
      this.core.tone(520, 780, 0.02, 0.16, 0.06, 'sine');
      break;
    case 'seismic_domino':
      if (!this.core.canPlay(ev.type, 180)) break;
      this.core.tone(110, 32, 0, 0.3, 0.3, 'triangle');
      this.core.noiseSweep(680, 90, 0.24, 0.24);
      break;
    case 'time_ghost_spawn':
      if (!this.core.canPlay(ev.type, 160)) break;
      this.core.tone(880, 440, 0, 0.22, 0.1, 'triangle');
      this.core.tone(1320, 660, 0.08, 0.26, 0.075, 'sine');
      this.core.noiseSweep(3200, 600, 0.16, 0.1);
      break;
    case 'time_ghost_replay':
      if (!this.core.canPlay(ev.type, 160)) break;
      this.core.tone(587, 880, 0, 0.24, 0.13, 'triangle');
      this.core.tone(1174, 1760, 0.04, 0.32, 0.08, 'sine');
      this.core.tone(160, 48, 0.02, 0.26, 0.2, 'triangle');
      break;
    case 'mirror_unfold':
      if (!this.core.canPlay(ev.type, 220)) break;
      this.core.tone(988, 1480, 0, 0.2, 0.09, 'sine');
      this.core.tone(1318, 1975, 0.05, 0.26, 0.075, 'triangle');
      this.core.noiseSweep(5200, 2200, 0.14, 0.1);
      break;
    case 'mirror_reflect':
      if (!this.core.canPlay(ev.type, 100)) break;
      this.core.tone(1760, 2640, 0, 0.11, 0.11, 'sine');
      this.core.tone(2200, 880, 0.02, 0.09, 0.07, 'triangle');
      break;
    case 'phoenix_ready':
      if (!this.core.canPlay(ev.type, 400)) break;
      this.core.tone(440, 880, 0, 0.36, 0.14, 'triangle');
      this.core.tone(659, 1318, 0.09, 0.44, 0.11, 'sine');
      this.core.noiseSweep(800, 4800, 0.32, 0.16);
      break;
    case 'catalyst_fracture':
      if (!this.core.canPlay(ev.type, 160)) break;
      this.core.noiseSweep(6800, 420, 0.24, 0.26);
      this.core.tone(180, 42, 0, 0.26, 0.24, 'triangle');
      this.core.tone(1046, 1568, 0.01, 0.22, 0.085, 'sine');
      this.core.tone(1396, 1046, 0.06, 0.26, 0.07, 'triangle');
      break;
    case 'metronome_tick':
      if (!this.core.canPlay(ev.type, 140)) break;
      this.core.tone(1180, 640, 0, 0.055, 0.085, 'triangle');
      this.core.tone(1520, 920, 0.065, 0.05, 0.06, 'sine');
      break;
    case 'spiked_retaliate':
      if (!this.core.canPlay(ev.type, 160)) break;
      this.core.tone(920, 220, 0, 0.14, 0.14, 'sawtooth');
      this.core.tone(160, 52, 0, 0.16, 0.22, 'triangle');
      this.core.noiseSweep(4600, 750, 0.12, 0.18);
      break;
    case 'ricochet_shockwave':
      if (!this.core.canPlay(ev.type, 140)) break;
      this.core.tone(1680, 520, 0, 0.12, 0.12, 'triangle');
      this.core.tone(135, 38, 0.01, 0.28, 0.28, 'triangle');
      this.core.noiseSweep(5200, 320, 0.22, 0.22);
      break;
    case 'bounty_mark':
      if (!this.core.canPlay(ev.type, 300)) break;
      this.core.tone(660, 660, 0, 0.12, 0.09, 'triangle');
      this.core.tone(990, 1320, 0.07, 0.22, 0.1, 'sine');
      break;
    case 'bounty_claim':
      if (!this.core.canPlay(ev.type, 200)) break;
      this.core.tone(587, 587, 0, 0.18, 0.12, 'triangle');
      this.core.tone(880, 880, 0.06, 0.22, 0.11, 'triangle');
      this.core.tone(1174, 1568, 0.12, 0.34, 0.11, 'sine');
      break;
    case 'rift_pull':
      if (!this.core.canPlay(ev.type, 400)) break;
      this.core.noiseSweep(2800, 140, 0.36, 0.25);
      this.core.tone(80, 460, 0, 0.35, 0.17, 'triangle');
      this.core.tone(150, 35, 0.25, 0.32, 0.27);
      break;
    case 'mirror_shot':
      if (!this.core.canPlay(ev.type, 160)) break;
      this.core.tone(1568, 784, 0, 0.15, 0.075);
      this.core.tone(784, 1568, 0.045, 0.18, 0.07);
      break;
    case 'chrono_echo':
      if (!this.core.canPlay(ev.type, 240)) break;
      this.core.tone(1320, 660, 0, 0.125, 0.12, 'triangle');
      this.core.tone(1320, 660, 0.1, 0.16, 0.08, 'triangle');
      this.core.tone(1320, 660, 0.2, 0.2, 0.045, 'triangle');
      break;
    case 'starfall':
      playStarfall(this.core);
      break;
    case 'frost_shatter':
      playFrostShatter(this.core);
      break;
    case 'cross_cut':
      playCrossCut(this.core);
      break;
    case 'tether_pin':
      playTetherPin(this.core);
      break;
    case 'tether_detonate':
      playTetherDetonate(this.core);
      break;
    case 'bastion_draw':
      playBastionDraw(this.core);
      break;
    case 'over_pierce':
      playOverPierce(this.core);
      break;
    case 'ghost_anchor':
      playGhostAnchor(this.core);
      break;
    case 'brittle_frost':
      playBrittleFrost(this.core);
      break;
    case 'cinder_tick':
      playCinderTick(this.core);
      break;
    case 'cinder_proc':
      playCinderProc(this.core);
      break;
    case 'overkill_bolt':
      if (!this.core.canPlay(ev.type, 75)) break;
      this.core.tone(180, 620, 0, 0.14, 0.16, 'sawtooth');
      this.core.tone(920, 260, 0.04, 0.16, 0.12, 'triangle');
      this.core.noiseSweep(2800, 520, 0.14, 0.18);
      break;
    case 'weaken':
      if (this.core.canPlay(ev.type, 100)) this.core.tone(390, 160, 0, 0.09, 0.055, 'triangle');
      break;
    case 'stagger':
      if (!this.core.canPlay(ev.type, 90)) break;
      this.core.noiseSweep(4900, 480, 0.14, 0.16);
      this.core.tone(240, 54, 0, 0.19, 0.19, 'triangle');
      this.core.tone(1320, 610, 0.025, 0.13, 0.07, 'sine');
      break;
    case 'verdant':
    case 'vitality':
    case 'bloom': {
      if (!this.core.canPlay(ev.type, 100)) break;
      const root = ev.type === 'verdant' ? 440 : ev.type === 'vitality' ? 880 : 660;
      this.core.tone(root * 0.8, root, 0, 0.12, 0.07, 'sine');
      if (ev.type !== 'vitality') this.core.tone(root, root * 1.5, 0.055, 0.19, 0.08, 'triangle');
      if (ev.type === 'bloom') this.core.tone(root * 2, root * 2, 0.12, 0.32, 0.07, 'sine');
      break;
    }
    case 'mark_bounce': {
      if (!this.core.canPlay(ev.type, 60)) break;
      const step = Math.max(0, Math.min(6, Math.round(ev.magnitude)));
      const base = 620 * Math.pow(1.09, step);
      this.core.tone(base, base * 1.45, 0, 0.11, 0.09, 'triangle');
      this.core.tone(base * 2, base * 2.2, 0.015, 0.1, 0.045, 'sine');
      break;
    }
    case 'boomerang_snap':
      if (!this.core.canPlay(ev.type, 70)) break;
      this.core.noiseSweep(3600, 820, 0.11, 0.14);
      this.core.tone(540, 1280, 0, 0.09, 0.1, 'triangle');
      this.core.tone(1280, 420, 0.08, 0.11, 0.08, 'sine');
      break;
    case 'hang_time_suspend':
      if (!this.core.canPlay(ev.type, 110)) break;
      this.core.tone(240, 980, 0, 0.18, 0.09, 'sine');
      this.core.tone(720, 1440, 0.03, 0.22, 0.055, 'triangle');
      break;
    case 'hang_time_slam':
      if (!this.core.canPlay(ev.type, 100)) break;
      this.core.tone(135, 34, 0, 0.32, 0.32, 'triangle');
      this.core.noiseSweep(1100, 120, 0.24, 0.26);
      break;
    case 'sky_vault_launch':
      if (!this.core.canPlay(ev.type, 110)) break;
      this.core.noiseSweep(450, 3200, 0.2, 0.22);
      this.core.tone(240, 880, 0, 0.22, 0.13, 'triangle');
      break;
    case 'sky_vault_slam':
      if (!this.core.canPlay(ev.type, 110)) break;
      this.core.tone(160, 42, 0, 0.3, 0.3, 'triangle');
      this.core.noiseSweep(3800, 260, 0.24, 0.25);
      this.core.tone(520, 1040, 0.02, 0.16, 0.07, 'sine');
      break;
    case 'squall_cast':
      if (!this.core.canPlay(ev.type, 160)) break;
      this.core.noiseSweep(380, 2600, 0.36, 0.28);
      this.core.tone(110, 280, 0, 0.32, 0.18, 'sawtooth');
      this.core.tone(220, 85, 0.1, 0.34, 0.2, 'triangle');
      break;
    case 'shutter_freeze':
      if (!this.core.canPlay(ev.type, 220)) break;
      this.core.noiseSweep(6400, 900, 0.07, 0.22);
      this.core.tone(1568, 1046, 0, 0.26, 0.11, 'sine');
      this.core.tone(2093, 1396, 0.03, 0.32, 0.08, 'triangle');
      break;
    case 'shutter_clear':
      if (!this.core.canPlay(ev.type, 55)) break;
      this.core.tone(1046, 1568, 0, 0.12, 0.1, 'sine');
      this.core.tone(2093, 2637, 0.02, 0.1, 0.055, 'triangle');
      break;
    case 'horizon_sweep':
      if (!this.core.canPlay(ev.type, 180)) break;
      this.core.noiseSweep(680, 5200, 0.34, 0.28);
      this.core.tone(420, 1320, 0, 0.18, 0.13, 'sawtooth');
      this.core.tone(1320, 340, 0.16, 0.22, 0.11, 'triangle');
      break;
    case 'dawn_lance_pull':
      if (!this.core.canPlay(ev.type, 140)) break;
      this.core.noiseSweep(2200, 420, 0.22, 0.26);
      this.core.tone(220, 1180, 0, 0.14, 0.15, 'triangle');
      this.core.tone(523.25, 1046.5, 0.08, 0.28, 0.11, 'sine');
      break;
    case 'curtain_barrage':
      if (!this.core.canPlay(ev.type, 180)) break;
      this.core.tone(293.66, 220, 0, 0.26, 0.16, 'triangle');
      this.core.tone(587.33, 880, 0.04, 0.22, 0.1, 'sine');
      this.core.noiseSweep(2400, 620, 0.28, 0.2);
      break;
    case 'orbital_halo':
      if (!this.core.canPlay(ev.type, 180)) break;
      this.core.tone(440, 660, 0, 0.24, 0.11, 'sine');
      this.core.tone(660, 990, 0.06, 0.28, 0.09, 'triangle');
      this.core.tone(990, 1320, 0.12, 0.32, 0.07, 'sine');
      break;
    case 'phase_pulse':
      playPhasePulse(this.core);
      break;
    case 'titan_retaliate':
      playTitanRetaliate(this.core);
      break;
    case 'slipstream_boom':
      playSlipstreamBoom(this.core);
      break;
    case 'blood_tempo_whip':
      playBloodTempoWhip(this.core);
      break;
    case 'resonant_ping':
      playResonantPing(this.core, ev.magnitude);
      break;
    case 'still_eye_shutter':
      playStillEyeShutter(this.core);
      break;
    case 'echo_rhythm_beat':
      playEchoRhythmBeat(this.core);
      break;
    case 'adrenaline_pulse':
      playAdrenalinePulse(this.core);
      break;
    case 'judgment_cut':
      playJudgmentCut(this.core);
      break;
    case 'riposte_deflect':
      playRiposteDeflect(this.core);
      break;
    case 'momentum_sheathe':
      playMomentumSheathe(this.core);
      break;
    case 'chain_draw_reset':
      playChainDrawReset(this.core);
      break;
    case 'endless_flow_spin':
      playEndlessFlowSpin(this.core);
      break;
    case 'skirmisher_snap':
      playSkirmisherSnap(this.core);
      break;
    case 'sky_arrow_call':
      playSkyArrowCall(this.core);
      break;
    case 'solar_nova':
      playSolarNova(this.core);
      break;
    case 'volley_fan':
      playVolleyFan(this.core);
      break;
    case 'longshot_hit':
      playLongshotHit(this.core);
      break;
    case 'stillwater_freeze':
      playStillwaterFreeze(this.core);
      break;
    case 'prism_shard':
      playPrismShard(this.core);
      break;
    case 'cyclone_pull':
      playCyclonePull(this.core);
      break;
    case 'relentless_siphon':
      playRelentlessSiphon(this.core);
      break;
    case 'meteor_spike_slam':
      playMeteorSpikeSlam(this.core);
      break;
    case 'slag_detonate':
      playSlagDetonate(this.core);
      break;
    case 'anvil_resonance':
      playAnvilResonance(this.core);
      break;
    case 'redline_valve':
      playRedlineValve(this.core);
      break;
    case 'thunderdome_zap':
      playThunderdomeZap(this.core);
      break;
    case 'zero_g_drop':
      playZeroGDrop(this.core);
      break;
    case 'hunters_compass':
      playHuntersCompass(this.core);
      break;
    case 'jade_ward_shatter':
      playJadeWardShatter(this.core);
      break;
    case 'ability_ready':
      playAbilityReady(this.core, ev.magnitude);
      break;
    case 'flow_state':
      playFlowState(this.core);
      break;
    case 'velocity_edge':
      playVelocityEdge(this.core);
      break;
    case 'storm_aegis_pulse':
      playStormAegisPulse(this.core);
      break;
    case 'aegis_overflow':
      playAegisOverflow(this.core);
      break;
    case 'stored_kinetic':
      playStoredKinetic(this.core);
      break;
    case 'skybreaker_slam':
      playSkybreakerSlam(this.core);
      break;
    case 'crimson_price':
      playCrimsonPrice(this.core);
      break;
    case 'momentum_cashout':
      playMomentumCashout(this.core);
      break;
    case 'lightning':
      playLightning(this.core);
      break;
    case 'shield_block':
    case 'shield_break':
    case 'shield_ready':
      if (this.core.canPlay(ev.type, 100)) {
        if (ev.type === 'shield_ready') {
          this.core.tone(660, 990, 0, 0.25, 0.08);
          this.core.tone(1320, 1320, 0.08, 0.28, 0.055);
        } else {
          this.core.tone(1140, 740, 0, 0.14, 0.11);
          if (ev.type === 'shield_break') {
            this.core.noiseSweep(6200, 680, 0.21, 0.2);
            this.core.tone(580, 115, 0.035, 0.29, 0.14, 'triangle');
          } else {
            this.core.tone(320, 260, 0, 0.12, 0.1, 'triangle');
          }
        }
      }
      break;
    case 'item_taken':
    case 'mutation_taken':
      if (this.core.canPlay(ev.type, 80)) {
        const item = ev.type === 'item_taken';
        const base = item ? 523.25 : 329.63;
        this.core.tone(item ? 180 : 90, base, 0, 0.16, 0.12, 'triangle');
        this.core.tone(base * 1.5, base * 1.5, 0.06, 0.28, 0.1);
        this.core.tone(base * 2, base * 2, 0.12, 0.36, 0.09, item ? 'sine' : 'triangle');
        if (ev.magnitude >= 2) this.core.tone(base * 2.5, base * 2.5, 0.18, 0.42, 0.065);
        if (ev.magnitude >= 3) this.core.tone(base * 3, base * 3, 0.24, 0.55, 0.055);
      }
      break;
    case 'skill_unlock':
      playSkillUnlock(this.core, ev.magnitude);
      break;
    case 'skill_denied':
      playSkillDenied(this.core);
      break;
    case 'skill_point':
      playSkillPoint(this.core);
      break;
    case 'scope_lock':
      if (!this.core.canPlay(ev.type, 55)) break;
      this.core.tone(1080, 1520, 0, 0.09, 0.075);
      this.core.tone(1520, 1520, 0.11, 0.06, 0.06);
      break;
    case 'rifle_fire':
      if (!this.core.canPlay(ev.type, 55)) break;
      this.core.tone(1720, 85, 0, 0.14, 0.105, 'sawtooth');
      this.core.tone(185, 42, 0, 0.23, 0.22, 'triangle');
      break;
    case 'war_beat':
      if (!this.core.canPlay(ev.type, 55)) break;
      this.core.tone(164, 49, 0, 0.33, 0.32, 'triangle');
      this.core.tone(330, 85, 0, 0.085, 0.105);
      if (ev.magnitude > 1) this.core.tone(155, 42, 0.13, 0.38, 0.28);
      break;
    case 'gravity_cast':
      if (!this.core.canPlay(ev.type, 55)) break;
      this.core.tone(460, 68, 0, 0.9, 0.1, 'triangle');
      this.core.tone(115, 230, 0.08, 1.2, 0.07);
      break;
    case 'orb_release':
      if (!this.core.canPlay(ev.type, 55)) break;
      this.core.tone(540 + ev.magnitude * 55, 320, 0, 0.17, 0.07, 'triangle');
      break;
    case 'enemy_shoot':
      playEnemyShoot(this.core);
      break;
    case 'enemy_signal':
      if (ev.magnitude >= 2) playHeavySlam(this.core);
      playShrineCharge(this.core, Math.min(1, ev.magnitude));
      break;
    case 'enemy_dash':
      playDash(this.core);
      break;
    case 'enemy_hazard':
      playHeavySlam(this.core);
      break;
    case 'summon_cast':
      playSummonCast(this.core);
      break;
    case 'summon_spawn':
      playSummonSpawn(this.core);
      break;
    case 'juggernaut_charge':
      playJuggernautCharge(this.core);
      break;
    case 'juggernaut_crash':
      playJuggernautCrash(this.core);
      break;
    case 'null_cast':
      playNullCast(this.core);
      break;
    case 'null_pulse':
      playNullPulse(this.core);
      break;
    case 'null_collapse':
      playNullCollapse(this.core);
      break;
    case 'elite_frenzy':
      playEliteFrenzy(this.core);
      break;
    case 'elite_banner':
      playEliteBanner(this.core);
      break;
    case 'elite_chill':
      playEliteChill(this.core);
      break;
    case 'elite_nova':
      playEliteNova(this.core);
      break;
    case 'elite_split':
      playEliteSplit(this.core);
      break;
    case 'elite_greater_spawn':
      playGreaterEliteSpawn(this.core);
      break;
    case 'hit':
      playHit(this.core);
      break;
    case 'crit':
      // Crit events carry their rolled tier in magnitude; pitch climbs with it.
      playCritOrBreak(this.core, Math.max(1, Math.round(ev.magnitude || 1)));
      break;
    case 'pillar_break':
    case 'wall_slam':
      playCritOrBreak(this.core);
      break;
    case 'pillar_hit':
      playHit(this.core);
      break;
    case 'landing_aoe':
      if (!this.core.canPlay(ev.type, 145)) break;
      this.core.tone(155, 35, 0, 0.28, 0.29, 'triangle');
      this.core.noiseSweep(960, 125, 0.22, 0.28);
      break;
    case 'death':
      playDeathPop(this.core, ev.magnitude >= 2);
      break;
    case 'vacuum_pulse':
      playVacuumPulse(this.core);
      break;
    case 'elite_death':
    case 'elite_blast':
    case 'brute_slam':
      playHeavySlam(this.core);
      break;
    case 'gem_pickup':
      playGemPickup(this.core, ev.magnitude);
      break;
    case 'level_up':
      playLevelUp(this.core);
      break;
    case 'player_hurt':
      playPlayerHurt(this.core);
      break;
    case 'shrine_charge':
      playShrineCharge(this.core, ev.magnitude);
      break;
    case 'shrine_activate':
      playShrineActivate(this.core);
      break;
    case 'windstream_boost':
      playWindstreamBoost(this.core);
      break;
    case 'brazier_explode':
      playBrazierExplode(this.core);
      break;
    case 'zone_enter':
      playZoneEnter(this.core);
      break;
    case 'reed_split':
      if (!this.core.canPlay(ev.type, 60)) break;
      this.core.tone(980, 1480, 0, 0.08, 0.075, 'triangle');
      this.core.tone(1480, 1970, 0.045, 0.12, 0.045);
      this.core.noiseSweep(5800, 1900, 0.07, 0.055);
      break;
    case 'reed_echo':
      if (!this.core.canPlay(ev.type, 42)) break;
      this.core.tone(1240, 1880, 0, 0.055, 0.065, 'triangle');
      this.core.tone(1880, 2480, 0.03, 0.07, 0.034);
      this.core.noiseSweep(6800, 2400, 0.045, 0.04);
      break;
    case 'chimera_bridge':
      if (!this.core.canPlay(ev.type, 48)) break;
      this.core.noiseSweep(7400, 820, 0.055, 0.085);
      this.core.tone(310, 780, 0, 0.14, 0.11, 'triangle');
      this.core.tone(780, 1175, 0.05, 0.16, 0.06);
      break;
    case 'wax_bomb_stick':
      playWaxBombStick(this.core);
      break;
    case 'wax_bomb_pop':
      playWaxBombPop(this.core);
      break;
    case 'paper_dart_fire':
      playPaperDartFire(this.core);
      break;
    case 'paper_dart_hit':
      playPaperDartHit(this.core);
      break;
    case 'banner_plant':
      playBannerPlant(this.core);
      break;
    case 'sawblade_launch':
      playSawbladeLaunch(this.core);
      break;
    case 'sawblade_grind':
      playSawbladeGrind(this.core);
      break;
    case 'sawblade_catch':
      playSawbladeCatch(this.core);
      break;
    case 'turret_drop':
      playTurretDrop(this.core);
      break;
    case 'turret_chime':
      playTurretChime(this.core);
      break;
    case 'spring_snap':
      playSpringSnap(this.core);
      break;
    case 'mortar_whistle':
      playMortarWhistle(this.core);
      break;
    case 'mortar_boom':
      playMortarBoom(this.core);
      break;
    case 'powder_splash':
      playPowderSplash(this.core);
      break;
    case 'powder_fuse_light':
      playPowderFuseLight(this.core);
      break;
    case 'powder_fuse_boom':
      playPowderFuseBoom(this.core);
      break;
    default: {
      const exhaustive: never = ev.type;
      void exhaustive;
      break;
    }
  }
  }
}
