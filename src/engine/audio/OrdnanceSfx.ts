import type { AudioCore } from './AudioCore';

const CHIME_SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5] as const;
let chimeStep = 0;

/** Wax-Seal Bomb stick: soft waxy thump + tiny fuse hiss. */
export function playWaxBombStick(core: AudioCore): void {
  if (!core.canPlay('wax_bomb_stick', 65)) return;
  core.tone(280, 140, 0, 0.08, 0.1, 'triangle');
  core.noiseSweep(4800, 2200, 0.09, 0.06);
}

/** Wax-Seal Bomb pop: punchy ember blast with deep pop and crisp debris crack. */
export function playWaxBombPop(core: AudioCore): void {
  if (!core.canPlay('wax_bomb_pop', 75)) return;
  core.tone(210, 34, 0, 0.28, 0.32, 'triangle');
  core.tone(92, 26, 0.01, 0.32, 0.22, 'sine');
  core.noiseSweep(4800, 160, 0.28, 0.28, 'lowpass', 1.0);
  core.noiseSweep(6200, 1300, 0.1, 0.18, 'highpass', 0.8);
  core.tone(680, 180, 0.01, 0.11, 0.085, 'sawtooth');
}

/** Paper Dart launch: crisp origami flutter snap. */
export function playPaperDartFire(core: AudioCore): void {
  if (!core.canPlay('paper_dart_fire', 55)) return;
  core.noiseSweep(2600, 6200, 0.07, 0.08);
  core.tone(920, 1480, 0, 0.065, 0.055, 'triangle');
}

/** Paper Dart hit: tight papery slicing tick. */
export function playPaperDartHit(core: AudioCore): void {
  if (!core.canPlay('paper_dart_hit', 45)) return;
  core.noiseSweep(6400, 1800, 0.045, 0.085);
  core.tone(1520, 640, 0, 0.055, 0.065, 'triangle');
}

/** Tattered Banner plant: deep taiko slam + rallying bronze chord. */
export function playBannerPlant(core: AudioCore): void {
  if (!core.canPlay('banner_plant', 220)) return;
  core.tone(140, 42, 0, 0.34, 0.3, 'triangle');
  core.noiseSweep(2200, 280, 0.22, 0.16);
  core.tone(293.66, 293.66, 0.05, 0.42, 0.1, 'triangle');
  core.tone(440, 440, 0.11, 0.48, 0.09, 'sine');
  core.tone(587.33, 587.33, 0.17, 0.56, 0.07, 'sine');
}

/** Iron Sawblade launch: heavy rip-whir spin-up. */
export function playSawbladeLaunch(core: AudioCore): void {
  if (!core.canPlay('sawblade_launch', 120)) return;
  core.tone(180, 620, 0, 0.18, 0.13, 'sawtooth');
  core.noiseSweep(900, 5200, 0.16, 0.16);
}

/** Iron Sawblade grind tick: gritty metallic buzz. */
export function playSawbladeGrind(core: AudioCore): void {
  if (!core.canPlay('sawblade_grind', 65)) return;
  core.tone(440, 240, 0, 0.055, 0.085, 'sawtooth');
  core.noiseSweep(5200, 1400, 0.05, 0.09);
}

/** Iron Sawblade catch: sharp magnetic lock click. */
export function playSawbladeCatch(core: AudioCore): void {
  if (!core.canPlay('sawblade_catch', 100)) return;
  core.tone(1280, 540, 0, 0.09, 0.1, 'triangle');
  core.tone(1920, 1620, 0.015, 0.07, 0.05, 'sine');
}

/** Brass Chime-Turret drop: weighty bronze pedestal thud + bell resonance. */
export function playTurretDrop(core: AudioCore): void {
  if (!core.canPlay('turret_drop', 220)) return;
  core.tone(165, 52, 0, 0.24, 0.26, 'triangle');
  core.tone(523.25, 518, 0.02, 0.45, 0.11, 'sine');
  core.tone(1046.5, 1030, 0.03, 0.32, 0.055, 'triangle');
  core.noiseSweep(2400, 420, 0.14, 0.14);
}

/** Brass Chime-Turret shot: bright pentatonic bronze chime. */
export function playTurretChime(core: AudioCore): void {
  if (!core.canPlay('turret_chime', 80)) return;
  const f = CHIME_SCALE[chimeStep++ % CHIME_SCALE.length]!;
  core.tone(f, f * 0.995, 0, 0.22, 0.09, 'sine');
  core.tone(f * 2.01, f * 1.98, 0.008, 0.14, 0.04, 'triangle');
}

/** Spring-Trap Nail snap: punchy upward coiled-spring boing! */
export function playSpringSnap(core: AudioCore): void {
  if (!core.canPlay('spring_snap', 65)) return;
  core.tone(190, 920, 0, 0.14, 0.14, 'triangle');
  core.tone(920, 420, 0.07, 0.1, 0.08, 'sine');
  core.noiseSweep(3400, 900, 0.05, 0.09);
}

/** Sky-Mortar Seal incoming whistle: descending artillery scream. */
export function playMortarWhistle(core: AudioCore): void {
  if (!core.canPlay('mortar_whistle', 140)) return;
  core.tone(1680, 320, 0, 0.52, 0.075, 'sine');
  core.noiseSweep(3200, 640, 0.45, 0.06);
}

/** Sky-Mortar Seal detonation: colossal deep crater explosion with rolling tail. */
export function playMortarBoom(core: AudioCore): void {
  if (!core.canPlay('mortar_boom', 110)) return;
  core.tone(155, 22, 0, 0.62, 0.44, 'triangle');
  core.tone(72, 19, 0.02, 0.72, 0.34, 'sine');
  core.tone(112, 28, 0.03, 0.48, 0.26, 'sawtooth');
  core.noiseSweep(5800, 82, 0.62, 0.36, 'lowpass', 0.9);
  core.noiseSweep(7400, 1400, 0.18, 0.26, 'highpass', 0.8);
  core.noiseSweep(1600, 95, 0.48, 0.2, 'lowpass', 1.1, 0.14);
}

/** Powder-Keg Core splash: tight crackly ember pop. */
export function playPowderSplash(core: AudioCore): void {
  if (!core.canPlay('powder_splash', 60)) return;
  core.noiseSweep(5200, 420, 0.12, 0.15, 'bandpass', 1.1);
  core.tone(260, 62, 0, 0.12, 0.15, 'triangle');
}

/** Powder-Keg Core fuse lit: sizzling gunpowder spark hiss. */
export function playPowderFuseLight(core: AudioCore): void {
  if (!core.canPlay('powder_fuse_light', 90)) return;
  core.noiseSweep(6800, 2600, 0.24, 0.08);
  core.tone(540, 320, 0, 0.09, 0.05, 'triangle');
}

/** Powder-Keg Core secondary boom: heavy cannon-barrel keg detonation. */
export function playPowderFuseBoom(core: AudioCore): void {
  if (!core.canPlay('powder_fuse_boom', 85)) return;
  core.tone(175, 26, 0, 0.44, 0.38, 'triangle');
  core.tone(78, 22, 0.02, 0.5, 0.28, 'sine');
  core.tone(125, 34, 0.03, 0.32, 0.22, 'sawtooth');
  core.noiseSweep(5200, 110, 0.42, 0.32, 'lowpass', 1.0);
  core.noiseSweep(6800, 1300, 0.15, 0.22, 'highpass', 0.8);
}
