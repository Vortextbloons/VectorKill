import { MUTATIONS, type MutationDefinition } from './mutations';

export type MutationSigilShape =
  | 'blade'
  | 'crescent'
  | 'vortex'
  | 'arrow'
  | 'bow'
  | 'web'
  | 'well'
  | 'echo'
  | 'mark'
  | 'droplet'
  | 'bolt'
  | 'shield'
  | 'launch'
  | 'ricochet'
  | 'eye'
  | 'frost'
  | 'clock'
  | 'orbit'
  | 'boomerang'
  | 'spike'
  | 'wind'
  | 'tempest'
  | 'fan'
  | 'flame'
  | 'anchor'
  | 'leaf'
  | 'ripple'
  | 'pulse'
  | 'wall';

export interface MutationSigilVisual {
  shape: MutationSigilShape;
  color: number;
}

export function hexColor(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

/** Hand-authored orbit sigils: each mutation gets a distinct glyph silhouette. */
const SHAPES: Record<string, MutationSigilShape> = {
  // Kensei / Kinetic Slash
  vacuum_cut: 'vortex',
  orbiting_edge: 'orbit',
  sky_juggler: 'launch',
  pinball_edge: 'ricochet',
  ink_brand: 'droplet',
  far_crescent: 'crescent',
  // Yumi / Spirit Bow
  spirit_loom: 'web',
  skewer_volley: 'spike',
  gravity_well: 'well',
  echo_archer: 'echo',
  ricochet_fletching: 'arrow',
  // Universal
  enfeebling_edge: 'mark',
  verdant_cadence: 'leaf',
  twin_cadence: 'echo',
  mark_of_ruin: 'mark',
  frenzy_tempo: 'bolt',
  executioners_edge: 'blade',
  boomerang_arc: 'boomerang',
  hang_time_anchor: 'anchor',
  phase_shifter: 'pulse',
  titan_frame: 'shield',
  // Kensei kit
  slipstream_surge: 'wind',
  blood_tempo: 'droplet',
  resonant_edge: 'pulse',
  phantom_stride: 'wind',
  twin_tempest: 'tempest',
  sky_step_vault: 'launch',
  stillwater_step: 'ripple',
  rolling_squall: 'tempest',
  anchored_cyclone: 'vortex',
  // Yumi kit
  still_eye: 'eye',
  hunters_mark: 'eye',
  triple_dawn: 'fan',
  rapid_dawn: 'bolt',
  frostfall_ring: 'frost',
  shutter_freeze: 'clock',
  horizon_sweep: 'crescent',
  dawn_lance: 'arrow',
  curtain_barrage: 'wall',
  orbital_halo: 'orbit',
  // Raigo / Thruster Maul
  wrecking_ball: 'well',
  thermite_core: 'flame',
  reverse_thrust: 'vortex',
  hangfire: 'clock',
  ricochet_maul: 'ricochet',
  hammer_throw: 'boomerang',
  slag_geyser: 'flame',
  parry_furnace: 'shield',
  vent_jump: 'launch',
  overpressure_gambit: 'pulse',
  rocket_harpoon: 'arrow',
  tether_tow: 'anchor',
  furnace_conveyor: 'wall',
  smelting_pit: 'ripple',
};

function fallbackShape(def: MutationDefinition): MutationSigilShape {
  if (def.tags.includes('vacuum')) return 'vortex';
  if (def.tags.includes('defense')) return 'shield';
  if (def.tags.includes('launch')) return 'launch';
  if (def.tags.includes('echo')) return 'echo';
  if (def.tags.includes('mark')) return 'mark';
  if (def.tags.includes('crit')) return 'pulse';
  if (def.tags.includes('ember')) return 'flame';
  if (def.weaponId === 'spirit_bow') return 'arrow';
  if (def.weaponId === 'thruster_maul') return 'flame';
  return 'blade';
}

/** Precomputed once at module load so per-frame rendering never parses strings. */
export const MUTATION_SIGILS: Record<string, MutationSigilVisual> = {};
for (const def of MUTATIONS) {
  MUTATION_SIGILS[def.id] = {
    shape: SHAPES[def.id] ?? fallbackShape(def),
    color: hexColor(def.accentColor),
  };
}

export function getMutationSigil(id: string): MutationSigilVisual | undefined {
  return MUTATION_SIGILS[id];
}
