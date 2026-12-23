import { audioJitter } from './audioRng';
import type { AudioCore } from './AudioCore';

/** Gale Shuriken: crisp spinning metal whip + whistling wind edge. */
export function playShurikenThrow(core: AudioCore): void {
  if (!core.canPlay('shuriken_throw', 55)) return;
  const p = audioJitter(0.06);
  core.noiseSweep(4800 * p, 1400 * p, 0.09, 0.11);
  core.tone(1860 * p, 720 * p, 0, 0.085, 0.065, 'triangle');
  core.tone(2880 * p, 1620 * p, 0.015, 0.06, 0.04, 'sine');
}

/** Shadow Echo spawn: hollow spectral chime + wind swell. */
export function playShadowEchoSpawn(core: AudioCore): void {
  if (!core.canPlay('shadow_echo_spawn', 85)) return;
  core.noiseSweep(1600, 4200, 0.22, 0.09);
  core.tone(440, 659.25, 0, 0.28, 0.095, 'sine');
  core.tone(880, 987.77, 0.04, 0.32, 0.06, 'triangle');
}

/** Shadow Echo replay trigger: snappy double-blade echo strike. */
export function playShadowEchoTrigger(core: AudioCore): void {
  if (!core.canPlay('shadow_echo_trigger', 80)) return;
  core.noiseSweep(5200, 900, 0.14, 0.14);
  core.tone(1320, 440, 0, 0.14, 0.11, 'triangle');
  core.tone(660, 330, 0.04, 0.18, 0.08, 'sine');
}

/** Spirit Repeater bolt: tight mechanical crossbow snap + crisp string tick. */
export function playRepeaterBolt(core: AudioCore): void {
  if (!core.canPlay('repeater_bolt', 42)) return;
  const p = audioJitter(0.04);
  core.noiseSweep(3800 * p, 950 * p, 0.045, 0.09);
  core.tone(920 * p, 260 * p, 0, 0.055, 0.12, 'triangle');
  core.tone(1640 * p, 1180 * p, 0.005, 0.04, 0.05, 'sine');
}

/** Spirit Rupture 3-hit burst: resonant emerald-gold shatter bell. */
export function playSpiritRupture(core: AudioCore): void {
  if (!core.canPlay('spirit_rupture', 75)) return;
  core.tone(240, 68, 0, 0.22, 0.26, 'triangle');
  core.tone(1046.5, 1567.98, 0, 0.28, 0.11, 'sine');
  core.tone(2093, 2349.32, 0.02, 0.32, 0.065, 'triangle');
  core.noiseSweep(5600, 720, 0.18, 0.14);
}

/** Backstep Fan: snappy boot-kick hop + multi-string volley twang. */
export function playBackstepFan(core: AudioCore): void {
  if (!core.canPlay('backstep_fan', 80)) return;
  core.noiseSweep(2200, 5400, 0.16, 0.14);
  core.tone(523.25, 1046.5, 0, 0.14, 0.11, 'triangle');
  core.tone(783.99, 587.33, 0.03, 0.18, 0.08, 'sine');
  core.tone(1318.51, 987.77, 0.05, 0.2, 0.055, 'sine');
}

/** Furnace Pilebunker: violent pneumatic hiss + hydraulic piston slam + sub punch. */
export function playPilebunkerFire(core: AudioCore): void {
  if (!core.canPlay('pilebunker_fire', 65)) return;
  const p = audioJitter(0.035);
  core.tone(185 * p, 34, 0, 0.26, 0.38, 'triangle');
  core.tone(95 * p, 40, 0.015, 0.18, 0.22, 'sawtooth');
  core.noiseSweep(4600, 260, 0.18, 0.22);
  core.tone(1280 * p, 420 * p, 0, 0.075, 0.09, 'square');
}

/** Afterburner Vault launch: roaring upward thruster ignition. */
export function playAfterburnerLaunch(core: AudioCore): void {
  if (!core.canPlay('afterburner_launch', 120)) return;
  core.tone(85, 340, 0, 0.34, 0.22, 'sawtooth');
  core.noiseSweep(650, 4200, 0.32, 0.22);
  core.tone(160, 52, 0, 0.24, 0.26, 'triangle');
}

/** Afterburner Vault crater slam: colossal seismic anvil crash. */
export function playAfterburnerSlam(core: AudioCore): void {
  if (!core.canPlay('afterburner_slam', 120)) return;
  core.tone(140, 28, 0, 0.48, 0.44, 'triangle');
  core.tone(240, 46, 0.02, 0.36, 0.22, 'sawtooth');
  core.noiseSweep(3600, 110, 0.34, 0.28);
  core.tone(880, 440, 0.02, 0.28, 0.075, 'triangle');
}

/** Refractive Overheat band shift: crisp harmonic step chime. */
export function playThermalBandShift(core: AudioCore): void {
  if (!core.canPlay('thermal_band_shift', 95)) return;
  core.tone(659.25, 987.77, 0, 0.12, 0.075, 'sine');
  core.tone(1318.51, 1480, 0.025, 0.14, 0.05, 'triangle');
}

/** Thermal Vent (SPACE): pressurized crystal steam hiss + cool chime. */
export function playThermalVent(core: AudioCore): void {
  if (!core.canPlay('thermal_vent', 90)) return;
  core.noiseSweep(7400, 1100, 0.26, 0.17);
  core.tone(1174.66, 587.33, 0, 0.22, 0.095, 'triangle');
  core.tone(1760, 1318.51, 0.04, 0.24, 0.06, 'sine');
}

/** Thermal Overheat forced vent: warning double-ping + heavy steam purge. */
export function playThermalOverheat(core: AudioCore): void {
  if (!core.canPlay('thermal_overheat', 140)) return;
  core.tone(987.77, 493.88, 0, 0.18, 0.15, 'sawtooth');
  core.tone(880, 349.23, 0.11, 0.24, 0.13, 'sawtooth');
  core.noiseSweep(6800, 520, 0.44, 0.22);
}

/** Prism Conduit plant: resonant metallic tuning-fork strike + shimmer. */
export function playConduitPlant(core: AudioCore): void {
  if (!core.canPlay('conduit_plant', 100)) return;
  core.tone(220, 88, 0, 0.18, 0.22, 'triangle');
  core.tone(1318.51, 1318.51, 0, 0.62, 0.1, 'sine');
  core.tone(2637.02, 2642, 0.015, 0.54, 0.055, 'sine');
  core.noiseSweep(2400, 6800, 0.16, 0.08);
}

/** Prism Conduit relay zap: crystalline ping + electric arc snap. */
export function playConduitRelay(core: AudioCore): void {
  if (!core.canPlay('conduit_relay', 55)) return;
  const p = audioJitter(0.06);
  core.tone(1567.98 * p, 2349.32 * p, 0, 0.11, 0.075, 'sine');
  core.noiseSweep(5200, 2200, 0.07, 0.065);
}

/** Whiplash Reversal: sharp whip-crack wind snap. */
export function playShurikenWhiplash(core: AudioCore): void {
  if (!core.canPlay('shuriken_whiplash', 80)) return;
  core.noiseSweep(6800, 1200, 0.11, 0.18);
  core.tone(1980, 520, 0, 0.09, 0.1, 'triangle');
}

/** Slipknot Saw: metallic wire twang. */
export function playSlipknotSnap(core: AudioCore): void {
  if (!core.canPlay('slipknot_snap', 70)) return;
  core.tone(2400, 1180, 0, 0.12, 0.08, 'sawtooth');
  core.noiseSweep(5400, 2400, 0.08, 0.09);
}

/** Eye of the Hurricane dash-reset burst. */
export function playHurricaneBurst(core: AudioCore): void {
  if (!core.canPlay('hurricane_burst', 110)) return;
  core.noiseSweep(1800, 6200, 0.24, 0.16);
  core.tone(587.33, 1480, 0, 0.22, 0.12, 'triangle');
  core.tone(1174.66, 2349.32, 0.03, 0.18, 0.07, 'sine');
}

/** Ghost Relay swap chime. */
export function playGhostRelay(core: AudioCore): void {
  if (!core.canPlay('ghost_relay', 90)) return;
  core.tone(523.25, 1046.5, 0, 0.18, 0.11, 'sine');
  core.tone(783.99, 1567.98, 0.04, 0.2, 0.08, 'triangle');
}

/** Sync Parry: crystalline bell + crisp deflect. */
export function playSyncParry(core: AudioCore): void {
  if (!core.canPlay('sync_parry', 90)) return;
  core.tone(1396.91, 2093, 0, 0.24, 0.14, 'sine');
  core.tone(2793.83, 2793.83, 0.015, 0.2, 0.07, 'triangle');
  core.noiseSweep(6400, 1800, 0.12, 0.11);
}

/** Echo Tether snap: taut bass-to-high whip. */
export function playEchoTetherSnap(core: AudioCore): void {
  if (!core.canPlay('echo_tether_snap', 80)) return;
  core.tone(320, 960, 0, 0.12, 0.11, 'triangle');
  core.noiseSweep(4800, 900, 0.11, 0.11);
}

/** Triangulate spirit triangle snap. */
export function playTriangulateSnap(core: AudioCore): void {
  if (!core.canPlay('triangulate_snap', 90)) return;
  core.tone(880, 1318.51, 0, 0.16, 0.1, 'triangle');
  core.tone(1318.51, 1760, 0.035, 0.18, 0.08, 'sine');
  core.noiseSweep(5200, 1200, 0.14, 0.1);
}

/** Auto-Fuse chain detonation. */
export function playAutoFusePop(core: AudioCore): void {
  if (!core.canPlay('auto_fuse_pop', 90)) return;
  core.tone(260, 74, 0, 0.22, 0.24, 'triangle');
  core.noiseSweep(4200, 480, 0.18, 0.18);
}

/** Frost Pane shatter into ice splinters. */
export function playFrostPaneShatter(core: AudioCore): void {
  if (!core.canPlay('frost_pane_shatter', 85)) return;
  core.noiseSweep(7800, 1800, 0.18, 0.18);
  core.tone(1975.53, 2637.02, 0, 0.14, 0.09, 'triangle');
  core.tone(2959.96, 1760, 0.02, 0.16, 0.06, 'sine');
}

/** Wire Anchor reel snap-launch. */
export function playWireAnchorSnap(core: AudioCore): void {
  if (!core.canPlay('wire_anchor_snap', 85)) return;
  core.tone(420, 1240, 0, 0.14, 0.12, 'sawtooth');
  core.tone(210, 62, 0.03, 0.18, 0.2, 'triangle');
}

/** Newton's Cradle / Rivet Gun metallic clack. */
export function playCradleClack(core: AudioCore): void {
  if (!core.canPlay('cradle_clack', 48)) return;
  const p = audioJitter(0.08);
  core.tone(920 * p, 220 * p, 0, 0.08, 0.18, 'triangle');
  core.tone(2100 * p, 1280 * p, 0, 0.05, 0.09, 'square');
}

/** Over-Stroke wall recoil counter-punch. */
export function playOverStrokeFire(core: AudioCore): void {
  if (!core.canPlay('over_stroke_fire', 95)) return;
  core.tone(140, 32, 0, 0.34, 0.36, 'sawtooth');
  core.noiseSweep(5800, 220, 0.26, 0.24);
  core.tone(1120, 440, 0, 0.12, 0.12, 'square');
}

/** Airburst bomblet pop. */
export function playAirburstPop(core: AudioCore): void {
  if (!core.canPlay('airburst_pop', 70)) return;
  const p = audioJitter(0.07);
  core.tone(190 * p, 48 * p, 0, 0.18, 0.22, 'triangle');
  core.noiseSweep(3400, 420, 0.16, 0.16);
}

/** Skip-Stone Bounce rebound thump. */
export function playSkipStoneBounce(core: AudioCore): void {
  if (!core.canPlay('skip_stone_bounce', 110)) return;
  core.tone(120, 480, 0, 0.22, 0.22, 'sawtooth');
  core.noiseSweep(900, 4600, 0.2, 0.16);
}

/** Doppler Band harmonic surge. */
export function playDopplerShift(core: AudioCore): void {
  if (!core.canPlay('doppler_shift', 90)) return;
  core.tone(587.33, 1174.66, 0, 0.16, 0.09, 'sine');
  core.tone(880, 1760, 0.02, 0.14, 0.06, 'triangle');
}

/** Shatter-Quench chilling crystal snap wave. */
export function playCryoSnapWave(core: AudioCore): void {
  if (!core.canPlay('cryo_snap_wave', 110)) return;
  core.noiseSweep(8200, 1600, 0.24, 0.16);
  core.tone(1760, 880, 0, 0.22, 0.11, 'sine');
  core.tone(2637.02, 2093, 0.02, 0.2, 0.07, 'triangle');
}

/** Melting Barrel puddle eruption. */
export function playMeltingDetonate(core: AudioCore): void {
  if (!core.canPlay('melting_detonate', 95)) return;
  core.tone(220, 52, 0, 0.28, 0.26, 'sawtooth');
  core.noiseSweep(4800, 380, 0.24, 0.2);
}

/** Resonant Leash Conduit collision burst. */
export function playLeashCollide(core: AudioCore): void {
  if (!core.canPlay('leash_collide', 120)) return;
  core.tone(160, 36, 0, 0.42, 0.34, 'triangle');
  core.tone(1046.5, 2093, 0, 0.34, 0.14, 'sine');
  core.noiseSweep(6800, 420, 0.3, 0.22);
}

/** Return Gale boomerang snap-back whistle. */
export function playShurikenReturn(core: AudioCore): void {
  if (!core.canPlay('shuriken_return', 65)) return;
  const p = audioJitter(0.06);
  core.noiseSweep(1600 * p, 5200 * p, 0.12, 0.1);
  core.tone(740 * p, 1480 * p, 0, 0.11, 0.085, 'triangle');
  core.tone(1480 * p, 1975 * p, 0.025, 0.09, 0.045, 'sine');
}

/** Edge Balance shuriken shot deflection ping. */
export function playShurikenDeflect(core: AudioCore): void {
  if (!core.canPlay('shuriken_deflect', 55)) return;
  const p = audioJitter(0.07);
  core.tone(2200 * p, 3136 * p, 0, 0.09, 0.1, 'sine');
  core.tone(1480 * p, 988 * p, 0, 0.06, 0.06, 'triangle');
  core.noiseSweep(7000, 2800, 0.05, 0.07);
}

/** Crosswind Pin intersecting gale cut. */
export function playShurikenCrosswind(core: AudioCore): void {
  if (!core.canPlay('shuriken_crosswind', 65)) return;
  const p = audioJitter(0.05);
  core.noiseSweep(5800 * p, 1400 * p, 0.13, 0.15);
  core.tone(1174.66 * p, 2349.32 * p, 0, 0.1, 0.09, 'triangle');
  core.tone(440 * p, 180 * p, 0, 0.12, 0.14, 'triangle');
}

/** Decoy Bait absorbed enemy shot sparkle. */
export function playEchoAbsorb(core: AudioCore, magnitude = 1): void {
  if (!core.canPlay('echo_absorb', 55)) return;
  const boost = 1 + Math.min(5, magnitude) * 0.09;
  core.tone(660 * boost, 1320 * boost, 0, 0.12, 0.085, 'sine');
  core.tone(990 * boost, 1980 * boost, 0.02, 0.1, 0.05, 'triangle');
}

/** Harmonic Cadence ghost-to-player indigo pulse chime. */
export function playEchoCadence(core: AudioCore): void {
  if (!core.canPlay('echo_cadence', 75)) return;
  core.tone(587.33, 880, 0, 0.16, 0.095, 'sine');
  core.tone(1174.66, 1760, 0.03, 0.18, 0.065, 'triangle');
}

/** Quick Crank crossbow ratchet lock after a Rupture. */
export function playRepeaterCrank(core: AudioCore): void {
  if (!core.canPlay('repeater_crank', 70)) return;
  core.tone(620, 980, 0, 0.055, 0.1, 'square');
  core.tone(1240, 1660, 0.045, 0.065, 0.09, 'triangle');
  core.noiseSweep(4800, 1800, 0.05, 0.08);
}

/** Auto-Fuse twin-rail paired bolt snap. */
export function playRepeaterTwin(core: AudioCore): void {
  if (!core.canPlay('repeater_twin', 50)) return;
  const p = audioJitter(0.04);
  core.tone(1120 * p, 310 * p, 0, 0.075, 0.14, 'triangle');
  core.tone(1480 * p, 420 * p, 0.018, 0.075, 0.12, 'triangle');
  core.noiseSweep(5200 * p, 1100 * p, 0.065, 0.12);
}

/** Nimble Vault takeoff draft clearing enemy shots. */
export function playBackstepDraft(core: AudioCore): void {
  if (!core.canPlay('backstep_draft', 80)) return;
  core.noiseSweep(3400, 7200, 0.15, 0.14);
  core.tone(880, 1760, 0, 0.14, 0.085, 'sine');
}

/** Point-Blank Peel airborne slam crunch. */
export function playPeelSlam(core: AudioCore): void {
  if (!core.canPlay('peel_slam', 80)) return;
  core.tone(220, 56, 0, 0.18, 0.24, 'triangle');
  core.noiseSweep(4200, 620, 0.14, 0.16);
  core.tone(1046.5, 523.25, 0.01, 0.12, 0.07, 'sine');
}

/** Pendulum Volley double-sided aerial flip chime. */
export function playPendulumFlip(core: AudioCore): void {
  if (!core.canPlay('pendulum_flip', 100)) return;
  core.noiseSweep(2400, 6400, 0.2, 0.14);
  core.tone(587.33, 1174.66, 0, 0.18, 0.11, 'sine');
  core.tone(880, 1760, 0.04, 0.22, 0.085, 'triangle');
  core.tone(1318.51, 2093, 0.07, 0.2, 0.055, 'sine');
}

/** Rail Bowling molten enemy collision clang. */
export function playRailBowlingClang(core: AudioCore): void {
  if (!core.canPlay('rail_bowling_clang', 55)) return;
  const p = audioJitter(0.08);
  core.tone(740 * p, 240 * p, 0, 0.11, 0.18, 'triangle');
  core.tone(1680 * p, 1120 * p, 0, 0.09, 0.095, 'sine');
  core.noiseSweep(4600, 900, 0.08, 0.11);
}

/** Bunker Breaker seismic magma trench eruption. */
export function playBunkerBreaker(core: AudioCore): void {
  if (!core.canPlay('bunker_breaker', 110)) return;
  core.tone(132, 26, 0, 0.46, 0.44, 'triangle');
  core.tone(195, 38, 0.02, 0.38, 0.26, 'sawtooth');
  core.noiseSweep(5200, 140, 0.36, 0.3);
  core.tone(920, 260, 0, 0.14, 0.11, 'square');
}

/** Crater Rim delayed outer molten aftershock. */
export function playCraterAftershock(core: AudioCore): void {
  if (!core.canPlay('crater_aftershock', 110)) return;
  core.tone(108, 24, 0, 0.42, 0.36, 'triangle');
  core.noiseSweep(2800, 95, 0.32, 0.24);
  core.tone(520, 140, 0.02, 0.22, 0.09, 'sawtooth');
}

/** Redline Detonator sizzling magenta flare burst. */
export function playRedlineDetonate(core: AudioCore): void {
  if (!core.canPlay('redline_detonate', 65)) return;
  const p = audioJitter(0.06);
  core.tone(240 * p, 72 * p, 0, 0.16, 0.2, 'sawtooth');
  core.noiseSweep(6800 * p, 920 * p, 0.16, 0.16);
  core.tone(1174.66 * p, 1760 * p, 0, 0.14, 0.08, 'sine');
}

/** Implosion Vent heat-scaled vacuum collapse chime. */
export function playImplosionVent(core: AudioCore): void {
  if (!core.canPlay('implosion_vent', 95)) return;
  core.noiseSweep(6400, 240, 0.26, 0.2);
  core.tone(987.77, 220, 0, 0.22, 0.16, 'triangle');
  core.tone(164.81, 48, 0.06, 0.24, 0.24, 'triangle');
}

/** Thermal Equilibrium 100% supercharge chord. */
export function playThermalSupercharge(core: AudioCore): void {
  if (!core.canPlay('thermal_supercharge', 160)) return;
  core.tone(440, 880, 0, 0.32, 0.14, 'sawtooth');
  core.tone(659.25, 1318.51, 0.03, 0.36, 0.12, 'triangle');
  core.tone(987.77, 1975.53, 0.06, 0.38, 0.09, 'sine');
  core.noiseSweep(1400, 7400, 0.28, 0.18);
}

/** Overcharge Fork guaranteed multi-target prism fork. */
export function playConduitFork(core: AudioCore): void {
  if (!core.canPlay('conduit_fork', 55)) return;
  const p = audioJitter(0.06);
  core.tone(1318.51 * p, 1975.53 * p, 0, 0.12, 0.085, 'triangle');
  core.tone(1975.53 * p, 2637.02 * p, 0.025, 0.12, 0.06, 'sine');
  core.noiseSweep(6000, 2600, 0.07, 0.06);
}

/** Harmonic Echo 3rd-trigger prism ring chime. */
export function playConduitHarmonic(core: AudioCore): void {
  if (!core.canPlay('conduit_harmonic', 95)) return;
  core.tone(659.25, 659.25, 0, 0.52, 0.1, 'sine');
  core.tone(987.77, 987.77, 0.02, 0.48, 0.08, 'sine');
  core.tone(1975.53, 1982, 0.04, 0.44, 0.055, 'triangle');
  core.noiseSweep(2200, 6200, 0.18, 0.08);
}

/** Prism Cage triangle laser ricochet ping. */
export function playCageRicochet(core: AudioCore): void {
  if (!core.canPlay('cage_ricochet', 50)) return;
  const p = audioJitter(0.08);
  core.tone(1760 * p, 2960 * p, 0, 0.095, 0.085, 'sine');
  core.tone(2637 * p, 1318 * p, 0.02, 0.08, 0.05, 'triangle');
}
