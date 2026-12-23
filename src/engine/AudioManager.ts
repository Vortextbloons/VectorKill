import type { SimEvent, SimEventType } from './Events';
import { AudioCore } from './audio/AudioCore';
import { playArrowShot, playCritOrBreak, playDash, playDeathPop, playEliteDeath, playEnemyShoot, playExplosion, playHeavySlam, playHit, playPillarBreak, playPillarHit, playPlayerDefeat, playPlayerHurt, playSlash, playWallSlam } from './audio/CombatSfx';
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
  playAfterburnerLaunch,
  playAfterburnerSlam,
  playAirburstPop,
  playAutoFusePop,
  playBackstepFan,
  playConduitPlant,
  playConduitRelay,
  playCradleClack,
  playCryoSnapWave,
  playDopplerShift,
  playEchoTetherSnap,
  playFrostPaneShatter,
  playGhostRelay,
  playHurricaneBurst,
  playLeashCollide,
  playMeltingDetonate,
  playOverStrokeFire,
  playPilebunkerFire,
  playRepeaterBolt,
  playShadowEchoSpawn,
  playShadowEchoTrigger,
  playShurikenThrow,
  playShurikenWhiplash,
  playSkipStoneBounce,
  playSlipknotSnap,
  playSpiritRupture,
  playSyncParry,
  playThermalBandShift,
  playThermalOverheat,
  playThermalVent,
  playTriangulateSnap,
  playWireAnchorSnap,
} from './audio/LoadoutSfx';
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

type SimAudioHandler = (core: AudioCore, ev: SimEvent) => void;

function playMaulImpact(core: AudioCore, ev: SimEvent): void {
  if (!core.canPlay(ev.type, 85)) return;
  core.tone(164, 36, 0, 0.31, 0.37);
  core.tone(93, 42, 0.035, 0.22, 0.17, 'triangle');
  core.noiseSweep(3500, 110, 0.15, 0.2);
  if (ev.type === 'maul_perfect') {
    core.tone(1400, 1070, 0, 0.37, 0.115);
    core.tone(2124, 2080, 0.02, 0.42, 0.058);
  } else core.tone(610, 320, 0.02, 0.095, 0.065, 'triangle');
}

function playVerdantChime(core: AudioCore, ev: SimEvent): void {
  if (!core.canPlay(ev.type, 100)) return;
  const root = ev.type === 'verdant' ? 440 : ev.type === 'vitality' ? 880 : 660;
  core.tone(root * 0.8, root, 0, 0.12, 0.07, 'sine');
  if (ev.type !== 'vitality') core.tone(root, root * 1.5, 0.055, 0.19, 0.08, 'triangle');
  if (ev.type === 'bloom') core.tone(root * 2, root * 2, 0.12, 0.32, 0.07, 'sine');
}

function playShieldCue(core: AudioCore, ev: SimEvent): void {
  if (core.canPlay(ev.type, 100)) {
    if (ev.type === 'shield_ready') {
      core.tone(660, 990, 0, 0.25, 0.08);
      core.tone(1320, 1320, 0.08, 0.28, 0.055);
    } else {
      core.tone(1140, 740, 0, 0.14, 0.11);
      if (ev.type === 'shield_break') {
        core.noiseSweep(6200, 680, 0.21, 0.2);
        core.tone(580, 115, 0.035, 0.29, 0.14, 'triangle');
      } else {
        core.tone(320, 260, 0, 0.12, 0.1, 'triangle');
      }
    }
  }
}

function playItemTaken(core: AudioCore, ev: SimEvent): void {
  if (core.canPlay(ev.type, 80)) {
    const item = ev.type === 'item_taken';
    const base = item ? 523.25 : 329.63;
    core.tone(item ? 180 : 90, base, 0, 0.16, 0.12, 'triangle');
    core.tone(base * 1.5, base * 1.5, 0.06, 0.28, 0.1);
    core.tone(base * 2, base * 2, 0.12, 0.36, 0.09, item ? 'sine' : 'triangle');
    if (ev.magnitude >= 2) core.tone(base * 2.5, base * 2.5, 0.18, 0.42, 0.065);
    if (ev.magnitude >= 3) core.tone(base * 3, base * 3, 0.24, 0.55, 0.055);
  }
}

/** Exhaustive SimEvent routing: every event type maps to exactly one synth handler. */
const SIM_AUDIO_REGISTRY: Record<SimEventType, SimAudioHandler> = {
  'relic_item': (core, ev) => {
    const f = ev.magnitude;
    if (!core.canPlay('relic_' + f, f === 1319 ? 110 : 70)) return;
    if (f === 349) {
      core.noiseSweep(8100, 620, 0.23, 0.14);
      for (let i = 0; i < 4; i++) core.tone(2450 + i * 350, 950 + i * 180, i * 0.021, 0.12, 0.042);
    } else if (f === 932) {
      core.tone(270, 580, 0, 0.09, 0.12);
      core.tone(440, 932, 0.1, 0.14, 0.09);
    } else if (f >= 350 && f <= 600 && f % 50 === 0) {
      for (let i = 0; i < 3; i++) core.tone(900 + i * 200, 170, i * 0.04, 0.034, 0.095, 'triangle');
      core.tone(f, f * 1.5, 0.13, 0.22, 0.11);
    } else if (f === 1319) {
      core.tone(f, f, 0, 0.65, 0.068);
      core.tone(f * 2.01, f * 2, 0.012, 0.41, 0.028);
    } else {
      if (f === 247 || f === 165 || f === 220) core.noiseSweep(5200, 300, 0.14, 0.1);
      core.tone(f * 1.2, f, 0, 0.15, 0.075, 'triangle');
      core.tone(f * 1.5, f * 1.51, 0.04, 0.18, 0.045);
      if (f === 1047 || f === 1175) core.tone(f * 2, f * 2, 0.12, 0.45, 0.06);
    }
  },
  'travel_item': (core, ev) => {
    const f = ev.magnitude;
    if (!core.canPlay('travel_item_' + f, 55)) return;
    if (f === 294) {
      core.noiseSweep(3400, 580, 0.035, 0.1);
      core.tone(970, 410, 0, 0.065, 0.16, 'triangle');
      core.tone(810, 360, 0.038, 0.08, 0.105, 'triangle');
      return;
    }
    if (f === 196 || f === 440 || f === 784 || f === 988) {
      core.noiseSweep(f * 5, f * 0.55, f === 196 ? 0.24 : 0.14, 0.09);
    }
    if (f === 523) {
      core.tone(225, 570, 0, 0.095, 0.11);
      core.tone(335, 720, 0.09, 0.11, 0.095);
    }
    const sustain = f === 392 || f === 110 ? 1.25 : 0.28;
    core.tone(f * 1.08, f, 0, sustain, 0.12, 'triangle');
    core.tone(f * 1.51, f * 1.5, 0.045, sustain * 0.8, 0.065);
    core.tone(f * 2, f * 2.01, 0.09, sustain * 0.7, 0.04);
    if (f === 110) core.tone(330, 440, 0.14, 1.4, 0.08, 'triangle');
  },
  'slash': (core, ev) => playSlash(core, ev.isEcho),
  'shuriken_throw': (core) => playShurikenThrow(core),
  'shadow_echo_spawn': (core) => playShadowEchoSpawn(core),
  'shadow_echo_trigger': (core) => playShadowEchoTrigger(core),
  'repeater_bolt': (core) => playRepeaterBolt(core),
  'spirit_rupture': (core) => playSpiritRupture(core),
  'backstep_fan': (core) => playBackstepFan(core),
  'pilebunker_fire': (core) => playPilebunkerFire(core),
  'afterburner_launch': (core) => playAfterburnerLaunch(core),
  'afterburner_slam': (core) => playAfterburnerSlam(core),
  'thermal_band_shift': (core) => playThermalBandShift(core),
  'thermal_vent': (core) => playThermalVent(core),
  'thermal_overheat': (core) => playThermalOverheat(core),
  'conduit_plant': (core) => playConduitPlant(core),
  'conduit_relay': (core) => playConduitRelay(core),
  'shuriken_whiplash': (core) => playShurikenWhiplash(core),
  'slipknot_snap': (core) => playSlipknotSnap(core),
  'hurricane_burst': (core) => playHurricaneBurst(core),
  'ghost_relay': (core) => playGhostRelay(core),
  'sync_parry': (core) => playSyncParry(core),
  'echo_tether_snap': (core) => playEchoTetherSnap(core),
  'triangulate_snap': (core) => playTriangulateSnap(core),
  'auto_fuse_pop': (core) => playAutoFusePop(core),
  'frost_pane_shatter': (core) => playFrostPaneShatter(core),
  'wire_anchor_snap': (core) => playWireAnchorSnap(core),
  'cradle_clack': (core) => playCradleClack(core),
  'over_stroke_fire': (core) => playOverStrokeFire(core),
  'airburst_pop': (core) => playAirburstPop(core),
  'skip_stone_bounce': (core) => playSkipStoneBounce(core),
  'doppler_shift': (core) => playDopplerShift(core),
  'cryo_snap_wave': (core) => playCryoSnapWave(core),
  'melting_detonate': (core) => playMeltingDetonate(core),
  'leash_collide': (core) => playLeashCollide(core),
  'prism_primer': (core, ev) => playPrismPrimer(core, ev.magnitude),
  'prism_detonator': (core, ev) => playPrismDetonator(core, ev.magnitude),
  'prism_lance': (core, ev) => playPrismLance(core, ev.magnitude),
  'prism_shift': (core, ev) => playPrismShift(core, Math.round(ev.magnitude)),
  'prism_reload_start': (core) => playPrismReloadStart(core),
  'prism_reload_done': (core) => playPrismReloadDone(core),
  'mirror_lens_plant': (core) => playMirrorLensPlant(core),
  'lens_refract': (core) => playLensRefract(core),
  'lens_slipstream': (core) => playLensSlipstream(core),
  'lens_invert': (core) => playLensInvert(core),
  'prism_collapse': (core) => playPrismCollapse(core),
  'prism_mine_boom': (core) => playPrismMineBoom(core),
  'prism_parry': (core) => playPrismParry(core),
  'triad_lock': (core) => playTriadLock(core),
  'prism_overheat': (core) => playPrismOverheat(core),
  'prism_node_split': (core) => playPrismNodeSplit(core),
  'prism_blank': (core) => playPrismBlank(core),
  'prism_gate_warp': (core) => playPrismGateWarp(core),
  'arrow': (core, ev) => playArrowShot(core, ev.isEcho),
  'chest_spawn': (core, ev) => playChestSpawn(core, ev.magnitude),
  'chest_open': (core, ev) => playChestOpen(core, ev.magnitude),
  'chest_rattle': (core, ev) => playChestRattle(core, ev.magnitude),
  'chest_charge': (core, ev) => playChestCharge(core, ev.magnitude),
  'chest_reveal': (core, ev) => playChestReveal(core, ev.magnitude),
  'chest_card': (core, ev) => playChestCardFlip(core, Math.round(ev.magnitude)),
  'maul_ignite': (core, ev) => {
    if (!core.canPlay(ev.type, 90)) return;
    core.noiseSweep(400, 5400, 0.14, 0.14);
    core.tone(62, 215, 0, 0.13, 0.105, 'sawtooth');
  },
  'maul_hit': playMaulImpact,
  'maul_perfect': playMaulImpact,
  'maul_crash': playMaulImpact,
  'jet_pin': (core, ev) => {
    if (!core.canPlay(ev.type, 100)) return;
    core.tone(670, 190, 0, 0.085, 0.14, 'square');
    core.tone(122, 47, 0.02, 0.19, 0.26);
  },
  'jet_burn': (core, ev) => {
    if (!core.canPlay(ev.type, 195)) return;
    core.noiseSweep(1450, 320, 0.29, 0.12);
    core.tone(72, 54, 0, 0.27, 0.125, 'triangle');
  },
  'jet_ram': (core, ev) => {
    if (!core.canPlay(ev.type, 110)) return;
    core.noiseSweep(5800, 270, 0.42, 0.24);
    core.tone(48, 173, 0, 0.34, 0.13, 'sawtooth');
    core.tone(168, 45, 0.02, 0.32, 0.2);
  },
  'forge_start': (core, ev) => {
    if (!core.canPlay(ev.type, 300)) return;
    core.noiseSweep(240, 6200, 0.54, 0.17);
    core.tone(60, 196, 0, 0.65, 0.17, 'triangle');
    core.tone(196, 392, 0.12, 0.56, 0.12, 'triangle');
    core.tone(588, 784, 0.28, 0.43, 0.085);
  },
  'forge_vent': (core, ev) => {
    if (!core.canPlay(ev.type, 220)) return;
    core.noiseSweep(7400, 800, 0.59, 0.16);
    core.tone(240, 48, 0.04, 0.44, 0.14, 'triangle');
  },
  'forge_bastion': (core, ev) => {
    if (!core.canPlay(ev.type, 540)) return;
    core.tone(92, 55, 0, 0.44, 0.21);
    core.tone(330, 326, 0.04, 0.55, 0.062);
    core.tone(495, 490, 0.08, 0.48, 0.052);
    core.noiseSweep(1700, 110, 0.22, 0.12);
  },
  'forge_blast': (core, ev) => {
    if (!core.canPlay(ev.type, 130)) return;
    core.tone(128, 43, 0, 0.17, 0.15);
    core.noiseSweep(2400, 180, 0.18, 0.145);
  },
  'maul_ricochet': (core, ev) => {
    if (!core.canPlay(ev.type, 55)) return;
    const step = Math.max(0, Math.min(7, Math.round(ev.magnitude)));
    const base = 520 * Math.pow(1.13, step);
    core.tone(base, base * 0.86, 0, 0.22, 0.16, 'triangle');
    core.tone(base * 2.02, base * 1.94, 0.01, 0.28, 0.085, 'sine');
    core.tone(185, 58, 0, 0.14, 0.2);
    core.noiseSweep(3600 + step * 350, 720, 0.09, 0.13);
  },
  'maul_throw': (core, ev) => {
    if (!core.canPlay(ev.type, 80)) return;
    core.noiseSweep(650, 5600, 0.18, 0.19);
    core.tone(95, 290, 0, 0.16, 0.14, 'sawtooth');
    core.tone(860, 420, 0.04, 0.1, 0.08, 'square');
  },
  'maul_reel': (core, ev) => {
    if (!core.canPlay(ev.type, 85)) return;
    core.tone(240, 880, 0, 0.14, 0.11, 'triangle');
    core.tone(1240, 620, 0.07, 0.1, 0.08, 'sine');
    core.noiseSweep(4200, 980, 0.1, 0.12);
  },
  'thermite_chain': (core, ev) => {
    if (!core.canPlay(ev.type, 70)) return;
    core.noiseSweep(6200, 120, 0.28, 0.3);
    core.tone(190, 38, 0, 0.32, 0.32, 'triangle');
    core.tone(1180, 260, 0, 0.11, 0.1, 'sawtooth');
    core.tone(1760, 880, 0.03, 0.18, 0.06, 'sine');
  },
  'slag_geyser': (core, ev) => {
    if (!core.canPlay(ev.type, 220)) return;
    core.tone(72, 30, 0, 0.52, 0.34, 'triangle');
    core.tone(118, 46, 0.06, 0.44, 0.22, 'sawtooth');
    core.noiseSweep(160, 2400, 0.34, 0.26);
    core.noiseSweep(2400, 180, 0.42, 0.18);
  },
  'slag_monolith_break': (core, ev) => {
    if (!core.canPlay(ev.type, 90)) return;
    core.noiseSweep(5400, 160, 0.3, 0.28);
    core.tone(160, 38, 0, 0.34, 0.3, 'triangle');
    core.tone(780, 180, 0.015, 0.18, 0.12, 'sawtooth');
    core.tone(1420, 660, 0.03, 0.22, 0.06, 'sine');
  },
  'parry_furnace': (core, ev) => {
    if (!core.canPlay(ev.type, 80)) return;
    core.tone(1318, 1280, 0, 0.52, 0.14, 'sine');
    core.tone(1975, 1940, 0.015, 0.58, 0.09, 'triangle');
    core.tone(2637, 2580, 0.025, 0.44, 0.055, 'sine');
    core.tone(210, 52, 0, 0.24, 0.28, 'triangle');
    core.noiseSweep(5200, 900, 0.14, 0.18);
  },
  'vent_jump': (core, ev) => {
    if (!core.canPlay(ev.type, 100)) return;
    core.noiseSweep(360, 5900, 0.2, 0.22);
    core.tone(140, 460, 0, 0.19, 0.16, 'sawtooth');
    core.tone(90, 42, 0.02, 0.24, 0.24, 'triangle');
  },
  'overpressure_dump': (core, ev) => {
    if (!core.canPlay(ev.type, 200)) return;
    core.noiseSweep(7800, 260, 0.58, 0.26);
    core.tone(360, 58, 0, 0.48, 0.26, 'sawtooth');
    core.tone(660, 990, 0.08, 0.34, 0.1, 'sine');
    core.tone(990, 1320, 0.16, 0.38, 0.075, 'sine');
  },
  'rocket_harpoon': (core, ev) => {
    if (!core.canPlay(ev.type, 110)) return;
    core.noiseSweep(6400, 320, 0.42, 0.26);
    core.tone(80, 420, 0, 0.24, 0.18, 'sawtooth');
    core.tone(980, 260, 0.06, 0.2, 0.12, 'square');
    core.tone(160, 44, 0.02, 0.3, 0.26);
  },
  'tether_whip': (core, ev) => {
    if (!core.canPlay(ev.type, 110)) return;
    core.tone(420, 1180, 0, 0.18, 0.13, 'triangle');
    core.noiseSweep(920, 4800, 0.26, 0.2);
    core.tone(130, 62, 0.02, 0.28, 0.2, 'sawtooth');
  },
  'conveyor_deploy': (core, ev) => {
    if (!core.canPlay(ev.type, 220)) return;
    core.tone(82, 164, 0, 0.38, 0.24, 'triangle');
    core.tone(246, 328, 0.06, 0.44, 0.11, 'sawtooth');
    core.noiseSweep(1900, 240, 0.26, 0.16);
  },
  'smelting_pit_bounce': (core, ev) => {
    if (!core.canPlay(ev.type, 60)) return;
    const step = Math.max(0, Math.min(5, Math.round(ev.magnitude)));
    const base = 390 * Math.pow(1.12, step);
    core.tone(base * 0.72, base * 1.18, 0, 0.18, 0.18, 'triangle');
    core.tone(base * 2.1, base * 1.75, 0.01, 0.22, 0.07, 'sine');
    core.noiseSweep(3100, 420, 0.12, 0.14);
  },
  'dash': (core) => playDash(core),
  'gale_burst': (core) => playGaleBurst(core),
  'charge_start': (core) => playChargeStart(core),
  'wire_whip': (core, ev) => {
    if (!core.canPlay(ev.type, 150)) return;
    core.noiseSweep(750, 7900, 0.16, 0.15);
    core.tone(1550, 370, 0.05, 0.16, 0.085, 'triangle');
  },
  'edge_reflect': (core, ev) => {
    if (!core.canPlay(ev.type, 70)) return;
    core.tone(760, 1390, 0, 0.09, 0.13, 'triangle');
    core.tone(2100, 1860, 0.018, 0.22, 0.055);
    core.noiseSweep(4800, 1000, 0.07, 0.08);
  },
  'spirit_string': (core, ev) => {
    if (!core.canPlay(ev.type, 100)) return;
    core.tone(990, 880, 0, 0.2, 0.08, 'triangle');
    core.tone(1320, 1320, 0.043, 0.28, 0.055);
  },
  'echo_forming': (core, ev) => {
    if (!core.canPlay(ev.type, 220)) return;
    core.tone(330, 660, 0, 0.31, 0.08);
    core.tone(495, 990, 0.09, 0.36, 0.065);
    core.noiseSweep(2800, 610, 0.27, 0.07);
  },
  'sky_lift': (core, ev) => {
    if (!core.canPlay(ev.type, 95)) return;
    core.noiseSweep(410, 5600, 0.17, 0.13);
    core.tone(180, 990, 0, 0.19, 0.083, 'triangle');
  },
  'charge_tick': (core, ev) => playChargeTick(core, ev.magnitude),
  'charged_shot': (core) => playChargedShot(core),
  'tempest': (core) => playTempestDraw(core),
  'phoenix': (core, ev) => {
    if (!core.canPlay(ev.type, 600)) return;
    core.tone(150, 36, 0, 0.45, 0.34, 'triangle');
    core.noiseSweep(500, 4600, 0.38, 0.26);
    core.tone(330, 660, 0.06, 0.48, 0.14);
    core.tone(990, 990, 0.2, 0.65, 0.1);
    core.tone(1320, 1320, 0.32, 0.75, 0.08);
  },
  'chain_arc': (core, ev) => {
    if (!core.canPlay(ev.type, 120)) return;
    for (let i = 0; i < Math.min(3, ev.magnitude); i++) {
      core.tone(1400 + 400 * i, 220, i * 0.035, 0.07, 0.075, 'sawtooth');
    }
  },
  'kill_bell': (core, ev) => {
    if (!core.canPlay(ev.type, 320)) return;
    core.tone(523, 523, 0, 0.42, 0.09);
    core.tone(1410, 1400, 0, 0.17, 0.045);
  },
  'bleed_apply': (core, ev) => {
    if (!core.canPlay(ev.type, 180)) return;
    core.tone(1850, 320, 0, 0.085, 0.08, 'triangle');
    core.noiseSweep(5200, 1400, 0.055, 0.09, 'highpass', 1.0);
  },
  'ignite': (core, ev) => {
    if (!core.canPlay(ev.type, 220)) return;
    core.noiseSweep(900, 5600, 0.2, 0.19, 'bandpass', 1.1);
    core.tone(240, 580, 0, 0.14, 0.11, 'sawtooth');
  },
  'bonus_hit': (core, ev) => {
    if (!core.canPlay(ev.type, 230)) return;
    core.tone(980, 1470, 0.012, 0.095, 0.07, 'triangle');
    core.tone(1960, 2349, 0.025, 0.08, 0.04, 'sine');
  },
  'shrapnel': (core, ev) => {
    if (!core.canPlay(ev.type, 160)) return;
    core.noiseSweep(7400, 480, 0.22, 0.28, 'highpass', 0.8);
    core.noiseSweep(2200, 160, 0.24, 0.24, 'lowpass', 1.0);
    core.tone(240, 42, 0, 0.24, 0.28, 'triangle');
    core.tone(86, 28, 0.015, 0.26, 0.2, 'sine');
  },
  'ember_burst': (core, ev) => {
    if (!core.canPlay(ev.type, 210)) return;
    playExplosion(core, 0.92, 'ember_burst', 0);
  },
  'heal': (core, ev) => {
    if (!core.canPlay(ev.type, 280)) return;
    core.tone(392, 523, 0, 0.16, 0.1);
    core.tone(659, 784, 0.075, 0.28, 0.09);
  },
  'static_ready': (core, ev) => {
    if (!core.canPlay(ev.type, 300)) return;
    core.tone(740, 1480, 0, 0.14, 0.065, 'triangle');
    core.tone(1480, 1480, 0.09, 0.12, 0.05);
  },
  'static_release': (core, ev) => {
    if (!core.canPlay(ev.type, 180)) return;
    core.tone(1100, 92, 0, 0.19, 0.095, 'sawtooth');
    core.tone(190, 48, 0.02, 0.27, 0.24);
    core.noiseSweep(5500, 400, 0.18, 0.22);
  },
  'coil_plant': (core, ev) => {
    if (!core.canPlay(ev.type, 120)) return;
    core.tone(240, 72, 0, 0.14, 0.22, 'triangle');
    core.tone(360, 880, 0.02, 0.18, 0.09, 'sine');
    core.noiseSweep(2400, 900, 0.09, 0.14);
  },
  'coil_thunderclap': (core, ev) => {
    if (!core.canPlay(ev.type, 160)) return;
    core.noiseSweep(7800, 120, 0.36, 0.38);
    core.tone(2200, 130, 0, 0.11, 0.12, 'sawtooth');
    core.tone(145, 34, 0.02, 0.44, 0.34, 'triangle');
    core.tone(95, 42, 0.12, 0.32, 0.16);
  },
  'blood_orb_drop': (core, ev) => {
    if (!core.canPlay(ev.type, 140)) return;
    core.tone(620, 940, 0, 0.12, 0.09, 'sine');
    core.tone(1240, 1480, 0.02, 0.12, 0.045, 'triangle');
  },
  'blood_orb_heal': (core, ev) => {
    if (!core.canPlay(ev.type, 180)) return;
    core.tone(440, 587, 0, 0.16, 0.11);
    core.tone(659, 880, 0.06, 0.26, 0.09);
  },
  'blood_orb_overcharge': (core, ev) => {
    if (!core.canPlay(ev.type, 120)) return;
    const s = Math.max(1, Math.min(3, Math.round(ev.magnitude)));
    const base = 360 * (1 + (s - 1) * 0.22);
    core.tone(base, base * 1.5, 0, 0.16, 0.12, 'triangle');
    core.tone(base * 2, base * 2.4, 0.05, 0.2, 0.08, 'sine');
  },
  'blood_overcharge_release': (core, ev) => {
    if (!core.canPlay(ev.type, 140)) return;
    core.tone(210, 52, 0, 0.24, 0.28, 'triangle');
    core.noiseSweep(3400, 280, 0.22, 0.26);
    core.tone(660, 180, 0.01, 0.14, 0.1, 'sawtooth');
  },
  'wildfire_spread': (core, ev) => {
    if (!core.canPlay(ev.type, 190)) return;
    core.noiseSweep(1200, 4800, 0.16, 0.16, 'bandpass', 1.2);
    core.tone(360, 680, 0, 0.1, 0.065, 'triangle');
  },
  'wildfire_flare': (core, ev) => {
    if (!core.canPlay(ev.type, 220)) return;
    core.noiseSweep(2800, 190, 0.32, 0.3, 'lowpass', 1.0);
    core.tone(160, 42, 0, 0.28, 0.26, 'triangle');
    core.tone(520, 880, 0.02, 0.18, 0.075, 'sine');
  },
  'seismic_domino': (core, ev) => {
    if (!core.canPlay(ev.type, 180)) return;
    core.tone(116, 26, 0, 0.36, 0.36, 'triangle');
    core.tone(68, 22, 0.02, 0.38, 0.24, 'sine');
    core.noiseSweep(920, 85, 0.32, 0.28, 'lowpass', 1.0);
    core.noiseSweep(4800, 900, 0.14, 0.18, 'highpass', 0.8);
  },
  'time_ghost_spawn': (core, ev) => {
    if (!core.canPlay(ev.type, 160)) return;
    core.tone(880, 440, 0, 0.22, 0.1, 'triangle');
    core.tone(1320, 660, 0.08, 0.26, 0.075, 'sine');
    core.noiseSweep(3200, 600, 0.16, 0.1);
  },
  'time_ghost_replay': (core, ev) => {
    if (!core.canPlay(ev.type, 160)) return;
    core.tone(587, 880, 0, 0.24, 0.13, 'triangle');
    core.tone(1174, 1760, 0.04, 0.32, 0.08, 'sine');
    core.tone(160, 48, 0.02, 0.26, 0.2, 'triangle');
  },
  'mirror_unfold': (core, ev) => {
    if (!core.canPlay(ev.type, 220)) return;
    core.tone(988, 1480, 0, 0.2, 0.09, 'sine');
    core.tone(1318, 1975, 0.05, 0.26, 0.075, 'triangle');
    core.noiseSweep(5200, 2200, 0.14, 0.1);
  },
  'mirror_reflect': (core, ev) => {
    if (!core.canPlay(ev.type, 100)) return;
    core.tone(1760, 2640, 0, 0.11, 0.11, 'sine');
    core.tone(2200, 880, 0.02, 0.09, 0.07, 'triangle');
  },
  'phoenix_ready': (core, ev) => {
    if (!core.canPlay(ev.type, 400)) return;
    core.tone(440, 880, 0, 0.36, 0.14, 'triangle');
    core.tone(659, 1318, 0.09, 0.44, 0.11, 'sine');
    core.noiseSweep(800, 4800, 0.32, 0.16);
  },
  'catalyst_fracture': (core, ev) => {
    if (!core.canPlay(ev.type, 160)) return;
    core.noiseSweep(6800, 420, 0.24, 0.26);
    core.tone(180, 42, 0, 0.26, 0.24, 'triangle');
    core.tone(1046, 1568, 0.01, 0.22, 0.085, 'sine');
    core.tone(1396, 1046, 0.06, 0.26, 0.07, 'triangle');
  },
  'metronome_tick': (core, ev) => {
    if (!core.canPlay(ev.type, 140)) return;
    core.tone(1180, 640, 0, 0.055, 0.085, 'triangle');
    core.tone(1520, 920, 0.065, 0.05, 0.06, 'sine');
  },
  'spiked_retaliate': (core, ev) => {
    if (!core.canPlay(ev.type, 160)) return;
    core.tone(920, 220, 0, 0.14, 0.14, 'sawtooth');
    core.tone(160, 52, 0, 0.16, 0.22, 'triangle');
    core.noiseSweep(4600, 750, 0.12, 0.18);
  },
  'ricochet_shockwave': (core, ev) => {
    if (!core.canPlay(ev.type, 140)) return;
    core.tone(1680, 520, 0, 0.12, 0.12, 'triangle');
    core.tone(135, 38, 0.01, 0.28, 0.28, 'triangle');
    core.noiseSweep(5200, 320, 0.22, 0.22);
  },
  'bounty_mark': (core, ev) => {
    if (!core.canPlay(ev.type, 300)) return;
    core.tone(660, 660, 0, 0.12, 0.09, 'triangle');
    core.tone(990, 1320, 0.07, 0.22, 0.1, 'sine');
  },
  'bounty_claim': (core, ev) => {
    if (!core.canPlay(ev.type, 200)) return;
    core.tone(587, 587, 0, 0.18, 0.12, 'triangle');
    core.tone(880, 880, 0.06, 0.22, 0.11, 'triangle');
    core.tone(1174, 1568, 0.12, 0.34, 0.11, 'sine');
  },
  'rift_pull': (core, ev) => {
    if (!core.canPlay(ev.type, 400)) return;
    core.noiseSweep(2800, 140, 0.36, 0.25);
    core.tone(80, 460, 0, 0.35, 0.17, 'triangle');
    core.tone(150, 35, 0.25, 0.32, 0.27);
  },
  'starfall': (core) => playStarfall(core),
  'frost_shatter': (core) => playFrostShatter(core),
  'cross_cut': (core) => playCrossCut(core),
  'tether_pin': (core) => playTetherPin(core),
  'tether_detonate': (core) => playTetherDetonate(core),
  'bastion_draw': (core) => playBastionDraw(core),
  'over_pierce': (core) => playOverPierce(core),
  'ghost_anchor': (core) => playGhostAnchor(core),
  'brittle_frost': (core) => playBrittleFrost(core),
  'cinder_tick': (core) => playCinderTick(core),
  'cinder_proc': (core) => playCinderProc(core),
  'overkill_bolt': (core, ev) => {
    if (!core.canPlay(ev.type, 75)) return;
    core.tone(180, 620, 0, 0.14, 0.16, 'sawtooth');
    core.tone(920, 260, 0.04, 0.16, 0.12, 'triangle');
    core.noiseSweep(2800, 520, 0.14, 0.18);
  },
  'weaken': (core, ev) => {
    if (!core.canPlay(ev.type, 100)) return;
    core.tone(390, 145, 0, 0.12, 0.075, 'triangle');
    core.noiseSweep(1400, 320, 0.09, 0.07, 'bandpass', 2.0);
  },
  'stagger': (core, ev) => {
    if (!core.canPlay(ev.type, 90)) return;
    core.noiseSweep(4900, 480, 0.14, 0.16);
    core.tone(240, 54, 0, 0.19, 0.19, 'triangle');
    core.tone(1320, 610, 0.025, 0.13, 0.07, 'sine');
  },
  'verdant': playVerdantChime,
  'vitality': playVerdantChime,
  'bloom': playVerdantChime,
  'mark_bounce': (core, ev) => {
    if (!core.canPlay(ev.type, 60)) return;
    const step = Math.max(0, Math.min(6, Math.round(ev.magnitude)));
    const base = 620 * Math.pow(1.09, step);
    core.tone(base, base * 1.45, 0, 0.11, 0.09, 'triangle');
    core.tone(base * 2, base * 2.2, 0.015, 0.1, 0.045, 'sine');
  },
  'boomerang_snap': (core, ev) => {
    if (!core.canPlay(ev.type, 70)) return;
    core.noiseSweep(3600, 820, 0.11, 0.14);
    core.tone(540, 1280, 0, 0.09, 0.1, 'triangle');
    core.tone(1280, 420, 0.08, 0.11, 0.08, 'sine');
  },
  'hang_time_suspend': (core, ev) => {
    if (!core.canPlay(ev.type, 110)) return;
    core.tone(240, 980, 0, 0.18, 0.09, 'sine');
    core.tone(720, 1440, 0.03, 0.22, 0.055, 'triangle');
  },
  'hang_time_slam': (core, ev) => {
    if (!core.canPlay(ev.type, 100)) return;
    core.tone(135, 26, 0, 0.38, 0.38, 'triangle');
    core.tone(72, 22, 0.02, 0.42, 0.26, 'sine');
    core.noiseSweep(1600, 95, 0.32, 0.3, 'lowpass', 1.0);
    core.noiseSweep(5200, 900, 0.14, 0.18, 'highpass', 0.8);
  },
  'sky_vault_launch': (core, ev) => {
    if (!core.canPlay(ev.type, 110)) return;
    core.noiseSweep(450, 3200, 0.2, 0.22);
    core.tone(240, 880, 0, 0.22, 0.13, 'triangle');
  },
  'sky_vault_slam': (core, ev) => {
    if (!core.canPlay(ev.type, 110)) return;
    core.tone(160, 42, 0, 0.3, 0.3, 'triangle');
    core.noiseSweep(3800, 260, 0.24, 0.25);
    core.tone(520, 1040, 0.02, 0.16, 0.07, 'sine');
  },
  'squall_cast': (core, ev) => {
    if (!core.canPlay(ev.type, 160)) return;
    core.noiseSweep(380, 2600, 0.36, 0.28);
    core.tone(110, 280, 0, 0.32, 0.18, 'sawtooth');
    core.tone(220, 85, 0.1, 0.34, 0.2, 'triangle');
  },
  'shutter_freeze': (core, ev) => {
    if (!core.canPlay(ev.type, 220)) return;
    core.noiseSweep(6400, 900, 0.07, 0.22);
    core.tone(1568, 1046, 0, 0.26, 0.11, 'sine');
    core.tone(2093, 1396, 0.03, 0.32, 0.08, 'triangle');
  },
  'shutter_clear': (core, ev) => {
    if (!core.canPlay(ev.type, 55)) return;
    core.tone(1046, 1568, 0, 0.12, 0.1, 'sine');
    core.tone(2093, 2637, 0.02, 0.1, 0.055, 'triangle');
  },
  'horizon_sweep': (core, ev) => {
    if (!core.canPlay(ev.type, 180)) return;
    core.noiseSweep(680, 5200, 0.34, 0.28);
    core.tone(420, 1320, 0, 0.18, 0.13, 'sawtooth');
    core.tone(1320, 340, 0.16, 0.22, 0.11, 'triangle');
  },
  'dawn_lance_pull': (core, ev) => {
    if (!core.canPlay(ev.type, 140)) return;
    core.noiseSweep(2200, 420, 0.22, 0.26);
    core.tone(220, 1180, 0, 0.14, 0.15, 'triangle');
    core.tone(523.25, 1046.5, 0.08, 0.28, 0.11, 'sine');
  },
  'curtain_barrage': (core, ev) => {
    if (!core.canPlay(ev.type, 180)) return;
    core.tone(293.66, 220, 0, 0.26, 0.16, 'triangle');
    core.tone(587.33, 880, 0.04, 0.22, 0.1, 'sine');
    core.noiseSweep(2400, 620, 0.28, 0.2);
  },
  'orbital_halo': (core, ev) => {
    if (!core.canPlay(ev.type, 180)) return;
    core.tone(440, 660, 0, 0.24, 0.11, 'sine');
    core.tone(660, 990, 0.06, 0.28, 0.09, 'triangle');
    core.tone(990, 1320, 0.12, 0.32, 0.07, 'sine');
  },
  'phase_pulse': (core) => playPhasePulse(core),
  'titan_retaliate': (core) => playTitanRetaliate(core),
  'slipstream_boom': (core) => playSlipstreamBoom(core),
  'blood_tempo_whip': (core) => playBloodTempoWhip(core),
  'resonant_ping': (core, ev) => playResonantPing(core, ev.magnitude),
  'still_eye_shutter': (core) => playStillEyeShutter(core),
  'echo_rhythm_beat': (core) => playEchoRhythmBeat(core),
  'adrenaline_pulse': (core) => playAdrenalinePulse(core),
  'judgment_cut': (core) => playJudgmentCut(core),
  'riposte_deflect': (core) => playRiposteDeflect(core),
  'momentum_sheathe': (core) => playMomentumSheathe(core),
  'chain_draw_reset': (core) => playChainDrawReset(core),
  'endless_flow_spin': (core) => playEndlessFlowSpin(core),
  'skirmisher_snap': (core) => playSkirmisherSnap(core),
  'sky_arrow_call': (core) => playSkyArrowCall(core),
  'solar_nova': (core) => playSolarNova(core),
  'volley_fan': (core) => playVolleyFan(core),
  'longshot_hit': (core) => playLongshotHit(core),
  'stillwater_freeze': (core) => playStillwaterFreeze(core),
  'prism_shard': (core) => playPrismShard(core),
  'cyclone_pull': (core) => playCyclonePull(core),
  'relentless_siphon': (core) => playRelentlessSiphon(core),
  'meteor_spike_slam': (core) => playMeteorSpikeSlam(core),
  'slag_detonate': (core) => playSlagDetonate(core),
  'anvil_resonance': (core) => playAnvilResonance(core),
  'redline_valve': (core) => playRedlineValve(core),
  'thunderdome_zap': (core) => playThunderdomeZap(core),
  'zero_g_drop': (core) => playZeroGDrop(core),
  'hunters_compass': (core) => playHuntersCompass(core),
  'jade_ward_shatter': (core) => playJadeWardShatter(core),
  'ability_ready': (core, ev) => playAbilityReady(core, ev.magnitude),
  'flow_state': (core) => playFlowState(core),
  'velocity_edge': (core) => playVelocityEdge(core),
  'storm_aegis_pulse': (core) => playStormAegisPulse(core),
  'aegis_overflow': (core) => playAegisOverflow(core),
  'stored_kinetic': (core) => playStoredKinetic(core),
  'skybreaker_slam': (core) => playSkybreakerSlam(core),
  'crimson_price': (core) => playCrimsonPrice(core),
  'momentum_cashout': (core) => playMomentumCashout(core),
  'lightning': (core) => playLightning(core),
  'shield_block': playShieldCue,
  'shield_break': playShieldCue,
  'shield_ready': playShieldCue,
  'item_taken': playItemTaken,
  'mutation_taken': playItemTaken,
  'skill_unlock': (core, ev) => playSkillUnlock(core, ev.magnitude),
  'skill_denied': (core) => playSkillDenied(core),
  'skill_point': (core) => playSkillPoint(core),
  'scope_lock': (core, ev) => {
    if (!core.canPlay(ev.type, 55)) return;
    core.tone(1080, 1520, 0, 0.09, 0.075);
    core.tone(1520, 1520, 0.11, 0.06, 0.06);
  },
  'rifle_fire': (core, ev) => {
    if (!core.canPlay(ev.type, 55)) return;
    core.tone(1720, 85, 0, 0.14, 0.105, 'sawtooth');
    core.tone(185, 42, 0, 0.23, 0.22, 'triangle');
  },
  'war_beat': (core, ev) => {
    if (!core.canPlay(ev.type, 55)) return;
    core.tone(164, 49, 0, 0.33, 0.32, 'triangle');
    core.tone(330, 85, 0, 0.085, 0.105);
    if (ev.magnitude > 1) core.tone(155, 42, 0.13, 0.38, 0.28);
  },
  'gravity_cast': (core, ev) => {
    if (!core.canPlay(ev.type, 55)) return;
    core.tone(460, 68, 0, 0.9, 0.1, 'triangle');
    core.tone(115, 230, 0.08, 1.2, 0.07);
  },
  'orb_release': (core, ev) => {
    if (!core.canPlay(ev.type, 55)) return;
    core.tone(540 + ev.magnitude * 55, 320, 0, 0.17, 0.07, 'triangle');
  },
  'enemy_shoot': (core) => playEnemyShoot(core),
  'enemy_signal': (core, ev) => {
    if (ev.magnitude >= 2) playHeavySlam(core);
    playShrineCharge(core, Math.min(1, ev.magnitude));
  },
  'enemy_dash': (core) => playDash(core),
  'enemy_hazard': (core) => playHeavySlam(core),
  'summon_cast': (core) => playSummonCast(core),
  'summon_spawn': (core) => playSummonSpawn(core),
  'juggernaut_charge': (core) => playJuggernautCharge(core),
  'juggernaut_crash': (core) => playJuggernautCrash(core),
  'null_cast': (core) => playNullCast(core),
  'null_pulse': (core) => playNullPulse(core),
  'null_collapse': (core) => playNullCollapse(core),
  'elite_frenzy': (core) => playEliteFrenzy(core),
  'elite_banner': (core) => playEliteBanner(core),
  'elite_chill': (core) => playEliteChill(core),
  'elite_nova': (core) => playEliteNova(core),
  'elite_split': (core) => playEliteSplit(core),
  'elite_greater_spawn': (core) => playGreaterEliteSpawn(core),
  'hit': (core) => playHit(core),
  'crit': (core, ev) => {
    // Crit events carry their rolled tier in magnitude; pitch climbs with it.
    playCritOrBreak(core, Math.max(1, Math.round(ev.magnitude || 1)));
  },
  'pillar_break': (core) => playPillarBreak(core),
  'wall_slam': (core) => playWallSlam(core),
  'pillar_hit': (core) => playPillarHit(core),
  'landing_aoe': (core, ev) => {
    if (!core.canPlay(ev.type, 145)) return;
    core.tone(155, 28, 0, 0.34, 0.34, 'triangle');
    core.tone(78, 24, 0.015, 0.36, 0.22, 'sine');
    core.noiseSweep(1400, 110, 0.28, 0.3, 'lowpass', 1.0);
    core.noiseSweep(4600, 1100, 0.12, 0.16, 'highpass', 0.8);
  },
  'death': (core, ev) => playDeathPop(core, ev.magnitude >= 2),
  'vacuum_pulse': (core) => playVacuumPulse(core),
  'elite_death': (core, ev) => playEliteDeath(core, ev.magnitude >= 2),
  'elite_blast': (core) => playExplosion(core, 1.2, 'elite_blast', 70),
  'brute_slam': (core) => playHeavySlam(core),
  'gem_pickup': (core, ev) => playGemPickup(core, ev.magnitude),
  'level_up': (core) => playLevelUp(core),
  'player_hurt': (core) => playPlayerHurt(core),
  'shrine_charge': (core, ev) => playShrineCharge(core, ev.magnitude),
  'shrine_activate': (core) => playShrineActivate(core),
  'windstream_boost': (core) => playWindstreamBoost(core),
  'brazier_explode': (core) => playBrazierExplode(core),
  'zone_enter': (core) => playZoneEnter(core),
  'reed_split': (core, ev) => {
    if (!core.canPlay(ev.type, 60)) return;
    core.tone(980, 1480, 0, 0.08, 0.075, 'triangle');
    core.tone(1480, 1970, 0.045, 0.12, 0.045);
    core.noiseSweep(5800, 1900, 0.07, 0.055);
  },
  'reed_echo': (core, ev) => {
    if (!core.canPlay(ev.type, 42)) return;
    core.tone(1240, 1880, 0, 0.055, 0.065, 'triangle');
    core.tone(1880, 2480, 0.03, 0.07, 0.034);
    core.noiseSweep(6800, 2400, 0.045, 0.04);
  },
  'chimera_bridge': (core, ev) => {
    if (!core.canPlay(ev.type, 48)) return;
    core.noiseSweep(7400, 820, 0.055, 0.085);
    core.tone(310, 780, 0, 0.14, 0.11, 'triangle');
    core.tone(780, 1175, 0.05, 0.16, 0.06);
  },
  'wax_bomb_stick': (core) => playWaxBombStick(core),
  'wax_bomb_pop': (core) => playWaxBombPop(core),
  'paper_dart_fire': (core) => playPaperDartFire(core),
  'paper_dart_hit': (core) => playPaperDartHit(core),
  'banner_plant': (core) => playBannerPlant(core),
  'sawblade_launch': (core) => playSawbladeLaunch(core),
  'sawblade_grind': (core) => playSawbladeGrind(core),
  'sawblade_catch': (core) => playSawbladeCatch(core),
  'turret_drop': (core) => playTurretDrop(core),
  'turret_chime': (core) => playTurretChime(core),
  'spring_snap': (core) => playSpringSnap(core),
  'mortar_whistle': (core) => playMortarWhistle(core),
  'mortar_boom': (core) => playMortarBoom(core),
  'powder_splash': (core) => playPowderSplash(core),
  'powder_fuse_light': (core) => playPowderFuseLight(core),
  'powder_fuse_boom': (core) => playPowderFuseBoom(core),
};

/**
 * Public audio facade: owns the shared Web Audio core and routes SimEvents
 * to per-category synth modules in ./audio/. Routing lives in the exhaustive
 * SIM_AUDIO_REGISTRY above; adding a SimEventType without a handler is a
 * compile error.
 */
export class AudioManager {
  private readonly core = new AudioCore();

  isMuted(): boolean {
    return this.core.isMuted();
  }

  toggleMute(): boolean {
    return this.core.toggleMute();
  }

  setMuted(muted: boolean): void {
    this.core.setMuted(muted);
  }

  setVolume(volume: number): void {
    this.core.setVolume(volume);
  }

  unlock(): void {
    this.core.unlock();
  }

  playPlayerDefeat(): void {
    playPlayerDefeat(this.core);
  }

  handleEvent(ev: SimEvent): void {
    SIM_AUDIO_REGISTRY[ev.type](this.core, ev);
  }
}
