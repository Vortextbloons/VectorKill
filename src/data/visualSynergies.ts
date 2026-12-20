import type { ActiveUpgrade } from './types';
import { hexColor } from './mutationVisuals';

export type SynergyGlyph =
  | 'vortex'
  | 'well'
  | 'tempest'
  | 'prism'
  | 'gale'
  | 'stasis'
  | 'echo'
  | 'lattice'
  | 'reticle'
  | 'radiance'
  | 'orbit'
  | 'bulwark'
  | 'bloom'
  | 'ember';

export interface VisualSynergyDefinition {
  id: string;
  name: string;
  /** One-line in-world flavor describing the combined visual. */
  description: string;
  glyph: SynergyGlyph;
  accentA: string;
  accentB: string;
  /** Restricts the resonance to one character's kit. */
  characterId?: string;
  requiresMutations?: readonly string[];
  requiresItems?: readonly string[];
  requiresSkills?: readonly string[];
}

/**
 * Visual resonances: pairing these upgrades changes the player's aura and
 * attack styling into a combined signature. Purely presentational — the
 * underlying gameplay synergies already resolve through the normal hooks.
 */
export const VISUAL_SYNERGIES: readonly VisualSynergyDefinition[] = [
  // ---- Kensei / Kinetic Slash ----
  {
    id: 'maelstrom',
    name: 'Maelstrom',
    description: 'Vacuum Cut and Razor Tether braid into a violet-cyan spiral that orbits Kensei.',
    glyph: 'vortex',
    accentA: '#a855f7',
    accentB: '#22d3ee',
    characterId: 'kensei',
    requiresMutations: ['vacuum_cut', 'orbiting_edge'],
  },
  {
    id: 'ink_devour',
    name: 'Ink Devour',
    description: 'Ink Brand marks swirl inward in violet and pink eddies around Kensei.',
    glyph: 'well',
    accentA: '#a855f7',
    accentB: '#f472b6',
    characterId: 'kensei',
    requiresMutations: ['vacuum_cut', 'ink_brand'],
  },
  {
    id: 'skyfall_tempest',
    name: 'Skyfall Tempest',
    description: 'Sky-Juggler updrafts feed Twin Tempest into a double ring of sky-blue and crimson wind.',
    glyph: 'tempest',
    accentA: '#93c5fd',
    accentB: '#f43f5e',
    characterId: 'kensei',
    requiresMutations: ['sky_juggler', 'twin_tempest'],
  },
  {
    id: 'rebound_ricochet',
    name: 'Rebound Ricochet',
    description: 'Pinball Edge and Boomerang Arc refract into a golden-orange prism halo.',
    glyph: 'prism',
    accentA: '#fbbf24',
    accentB: '#fb923c',
    characterId: 'kensei',
    requiresMutations: ['pinball_edge', 'boomerang_arc'],
  },
  {
    id: 'horizon_dash',
    name: 'Horizon Dash',
    description: 'Far Crescent and Phantom Stride stretch into a lime-cyan afterimage halo.',
    glyph: 'gale',
    accentA: '#a3e635',
    accentB: '#38bdf8',
    characterId: 'kensei',
    requiresMutations: ['far_crescent', 'phantom_stride'],
  },
  {
    id: 'zero_g_juggler',
    name: 'Zero-G Juggler',
    description: 'Sky-Juggler and Hang-Time Anchor lock into an indigo suspension ring.',
    glyph: 'stasis',
    accentA: '#818cf8',
    accentB: '#93c5fd',
    characterId: 'kensei',
    requiresMutations: ['sky_juggler', 'hang_time_anchor'],
  },
  {
    id: 'crimson_gale',
    name: 'Crimson Gale',
    description: 'Slipstream Surge and Blood Tempo bleed violet wind-streaks around Kensei.',
    glyph: 'gale',
    accentA: '#a78bfa',
    accentB: '#c084fc',
    characterId: 'kensei',
    requiresMutations: ['slipstream_surge', 'blood_tempo'],
  },
  {
    id: 'resonant_echo',
    name: 'Resonant Echo',
    description: 'Resonant Edge and Echo Rhythm ring like a struck golden-fuchsia tuning fork.',
    glyph: 'echo',
    accentA: '#fde047',
    accentB: '#e879f9',
    characterId: 'kensei',
    requiresMutations: ['resonant_edge', 'twin_cadence'],
  },
  {
    id: 'endless_gale',
    name: 'Endless Gale',
    description: 'Endless Flow turns Slipstream Surge into orbiting violet-sky wind blades.',
    glyph: 'gale',
    accentA: '#a78bfa',
    accentB: '#38bdf8',
    characterId: 'kensei',
    requiresMutations: ['slipstream_surge'],
    requiresSkills: ['k_pas_key'],
  },
  {
    id: 'meteor_breaker',
    name: 'Meteor Breaker',
    description: 'Skybreaker and Hang-Time Anchor flare into a crimson-indigo impact halo.',
    glyph: 'stasis',
    accentA: '#f43f5e',
    accentB: '#818cf8',
    characterId: 'kensei',
    requiresMutations: ['hang_time_anchor'],
    requiresSkills: ['k_ab2_2a'],
  },

  // ---- Yumi / Spirit Bow ----
  {
    id: 'frozen_lattice',
    name: 'Frozen Lattice',
    description: 'Spirit Loom weaves Frostfall Ring into a mint-ice web halo around Yumi.',
    glyph: 'lattice',
    accentA: '#2dd4bf',
    accentB: '#67e8f9',
    characterId: 'yumi',
    requiresMutations: ['spirit_loom', 'frostfall_ring'],
  },
  {
    id: 'skewer_pinball',
    name: 'Skewer Pinball',
    description: 'Skewer Volley and Ricochet Fletching bounce rose-sky feathers around Yumi.',
    glyph: 'prism',
    accentA: '#fda4af',
    accentB: '#38bdf8',
    characterId: 'yumi',
    requiresMutations: ['skewer_volley', 'ricochet_fletching'],
  },
  {
    id: 'singularity_echo',
    name: 'Singularity Echo',
    description: 'Gravity Well and Echo Archer collapse into a violet-indigo vortex halo.',
    glyph: 'well',
    accentA: '#c084fc',
    accentB: '#a5b4fc',
    characterId: 'yumi',
    requiresMutations: ['gravity_well', 'echo_archer'],
  },
  {
    id: 'trident_stalker',
    name: 'Trident Stalker',
    description: "Hunter's Sight and Triple Dawn paint a violet-teal recall reticle on marked foes.",
    glyph: 'reticle',
    accentA: '#c084fc',
    accentB: '#2dd4bf',
    characterId: 'yumi',
    requiresMutations: ['hunters_mark', 'triple_dawn'],
  },
  {
    id: 'still_shutter',
    name: 'Still Shutter',
    description: 'Still Eye and Shutter Freeze lock Yumi inside a sky-violet clock seal.',
    glyph: 'stasis',
    accentA: '#38bdf8',
    accentB: '#a78bfa',
    characterId: 'yumi',
    requiresMutations: ['shutter_freeze', 'still_eye'],
  },
  {
    id: 'solar_horizon',
    name: 'Solar Horizon',
    description: 'Dawn Lance and Horizon Sweep radiate a golden-emerald sunburst around Yumi.',
    glyph: 'radiance',
    accentA: '#f59e0b',
    accentB: '#10b981',
    characterId: 'yumi',
    requiresMutations: ['dawn_lance', 'horizon_sweep'],
  },
  {
    id: 'glacier_curtain',
    name: 'Glacier Curtain',
    description: 'Curtain Barrage freezes Frostfall Ring into a gold-ice diamond lattice.',
    glyph: 'prism',
    accentA: '#facc15',
    accentB: '#67e8f9',
    characterId: 'yumi',
    requiresMutations: ['curtain_barrage', 'frostfall_ring'],
  },
  {
    id: 'rapid_orbit',
    name: 'Rapid Orbit',
    description: 'Orbital Halo and Quick Dawn spin golden-emerald sky arrows around Yumi.',
    glyph: 'orbit',
    accentA: '#fbbf24',
    accentB: '#34d399',
    characterId: 'yumi',
    requiresMutations: ['orbital_halo', 'rapid_dawn'],
  },
  {
    id: 'ghost_echoes',
    name: 'Ghost Echoes',
    description: 'Ghost Anchor and Echo Archer leave a teal-indigo echo seal around Yumi.',
    glyph: 'echo',
    accentA: '#5eead4',
    accentB: '#a5b4fc',
    characterId: 'yumi',
    requiresMutations: ['echo_archer'],
    requiresSkills: ['y_ab1_3'],
  },

  // ---- Universal mutations & item crossings ----
  {
    id: 'echo_adrenaline',
    name: 'Echo Adrenaline',
    description: 'Echo Rhythm and Adrenaline Surge pulse in fuchsia-rose afterbeats around you.',
    glyph: 'echo',
    accentA: '#e879f9',
    accentB: '#fb7185',
    requiresMutations: ['twin_cadence', 'frenzy_tempo'],
  },
  {
    id: 'bulwark_cycle',
    name: 'Bulwark Cycle',
    description: 'Phase Pulse and Titan Retaliation lock into a sky-amber rotating guard ring.',
    glyph: 'bulwark',
    accentA: '#38bdf8',
    accentB: '#f59e0b',
    requiresMutations: ['phase_shifter', 'titan_frame'],
  },
  {
    id: 'cycle_of_decay',
    name: 'Cycle of Decay',
    description: 'Enfeebling Edge and Verdant Cadence bloom as a violet-emerald growth ring.',
    glyph: 'bloom',
    accentA: '#a78bfa',
    accentB: '#34d399',
    requiresMutations: ['enfeebling_edge', 'verdant_cadence'],
  },
  {
    id: 'final_verdict',
    name: 'Final Verdict',
    description: 'Mark of Ruin and Soul Reaper brand targets under a crimson-gold execution seal.',
    glyph: 'reticle',
    accentA: '#f43f5e',
    accentB: '#fbbf24',
    requiresMutations: ['mark_of_ruin', 'executioners_edge'],
  },
  {
    id: 'jade_fortress',
    name: 'Jade Fortress',
    description: 'Jade Ward reinforces Titan Retaliation into an emerald-amber fortress halo.',
    glyph: 'bulwark',
    accentA: '#10b981',
    accentB: '#f59e0b',
    requiresMutations: ['titan_frame'],
    requiresItems: ['jade_ward'],
  },
  {
    id: 'cinder_brand',
    name: 'Cinder Brand',
    description: 'Ashen Talisman ignites Mark of Ruin into a crimson-orange ember seal.',
    glyph: 'ember',
    accentA: '#f43f5e',
    accentB: '#f97316',
    requiresMutations: ['mark_of_ruin'],
    requiresItems: ['ashen_talisman'],
  },
  {
    id: 'tectonic_suspension',
    name: 'Tectonic Suspension',
    description: 'Seismic Anvil and Hang-Time Anchor form an amber-indigo gravity seal.',
    glyph: 'stasis',
    accentA: '#fbbf24',
    accentB: '#818cf8',
    requiresMutations: ['hang_time_anchor'],
    requiresItems: ['seismic_anvil'],
  },
  {
    id: 'ricochet_storm',
    name: 'Ricochet Storm',
    description: 'Ricochet Spurs supercharge Boomerang Arc into a sky-orange rebound halo.',
    glyph: 'prism',
    accentA: '#38bdf8',
    accentB: '#fb923c',
    requiresMutations: ['boomerang_arc'],
    requiresItems: ['ricochet_spurs'],
  },

  // ---- Raigo / Thruster Maul ----
  {
    id: 'overpressure_geyser',
    name: 'Overpressure Eruption',
    description: 'Overpressure Gambit and Slag Geyser glow as a red-orange furnace seal around Raigo.',
    glyph: 'ember',
    accentA: '#ff5544',
    accentB: '#ff7a18',
    characterId: 'raigo',
    requiresMutations: ['overpressure_gambit', 'slag_geyser'],
  },
  {
    id: 'tempest_forge',
    name: 'Tempest Forge',
    description: 'Smelting Pit and Parry Furnace ring Raigo in a gold-teal anvil halo.',
    glyph: 'lattice',
    accentA: '#ffce68',
    accentB: '#5eead4',
    characterId: 'raigo',
    requiresMutations: ['smelting_pit', 'parry_furnace'],
  },
  {
    id: 'ventfire_arc',
    name: 'Ventfire Arc',
    description: 'Vent Jump and Hammer Throw trail Raigo in an orange-gold rocket arc.',
    glyph: 'gale',
    accentA: '#fb923c',
    accentB: '#ffd166',
    characterId: 'raigo',
    requiresMutations: ['vent_jump', 'hammer_throw'],
  },
];

export const MAX_VISUAL_SYNERGIES = 30;

export const SYNERGY_INDEX: Record<string, number> = {};
export const SYNERGY_COLOR_A: Record<string, number> = {};
export const SYNERGY_COLOR_B: Record<string, number> = {};
export const SYNERGIES_BY_MUTATION: Record<string, VisualSynergyDefinition[]> = {};

for (let i = 0; i < VISUAL_SYNERGIES.length; i++) {
  const def = VISUAL_SYNERGIES[i]!;
  SYNERGY_INDEX[def.id] = i;
  SYNERGY_COLOR_A[def.id] = hexColor(def.accentA);
  SYNERGY_COLOR_B[def.id] = hexColor(def.accentB);
  for (const mut of def.requiresMutations ?? []) {
    (SYNERGIES_BY_MUTATION[mut] ??= []).push(def);
  }
  for (const item of def.requiresItems ?? []) {
    (SYNERGIES_BY_MUTATION[item] ??= []).push(def);
  }
}

export function getSynergyDefinition(id: string): VisualSynergyDefinition | undefined {
  const idx = SYNERGY_INDEX[id];
  return idx === undefined ? undefined : VISUAL_SYNERGIES[idx];
}

function hasStacks(list: readonly ActiveUpgrade[], id: string): boolean {
  for (let i = 0; i < list.length; i++) {
    const u = list[i]!;
    if (u.id === id && u.stacks > 0) return true;
  }
  return false;
}

export function isSynergyEligible(
  def: VisualSynergyDefinition,
  activeMutations: readonly ActiveUpgrade[],
  activeItems: readonly ActiveUpgrade[],
  skillRanks: Record<string, number>,
  characterId?: string,
): boolean {
  if (def.characterId && characterId && def.characterId !== characterId) return false;
  for (const id of def.requiresMutations ?? []) {
    if (!hasStacks(activeMutations, id)) return false;
  }
  for (const id of def.requiresItems ?? []) {
    if (!hasStacks(activeItems, id)) return false;
  }
  for (const id of def.requiresSkills ?? []) {
    if ((skillRanks[id] ?? 0) <= 0) return false;
  }
  return true;
}

/** Bitmask of active visual resonances; recomputed only on permanent stat rebuilds. */
export function computeSynergyMask(
  activeMutations: readonly ActiveUpgrade[],
  activeItems: readonly ActiveUpgrade[],
  skillRanks: Record<string, number>,
  characterId?: string,
): number {
  let mask = 0;
  const n = Math.min(VISUAL_SYNERGIES.length, MAX_VISUAL_SYNERGIES);
  for (let i = 0; i < n; i++) {
    if (isSynergyEligible(VISUAL_SYNERGIES[i]!, activeMutations, activeItems, skillRanks, characterId)) {
      mask |= 1 << i;
    }
  }
  return mask >>> 0;
}

export function isSynergyActive(mask: number, id: string): boolean {
  const idx = SYNERGY_INDEX[id];
  return idx !== undefined && (mask & (1 << idx)) !== 0;
}

export function activeSynergyDefs(mask: number): VisualSynergyDefinition[] {
  const out: VisualSynergyDefinition[] = [];
  if (mask === 0) return out;
  const n = Math.min(VISUAL_SYNERGIES.length, MAX_VISUAL_SYNERGIES);
  for (let i = 0; i < n; i++) {
    if ((mask & (1 << i)) !== 0) out.push(VISUAL_SYNERGIES[i]!);
  }
  return out;
}

/** First active resonance in registry order (zero allocation; used for shared attack accents). */
export function firstActiveSynergy(mask: number): VisualSynergyDefinition | undefined {
  if (mask === 0) return undefined;
  const n = Math.min(VISUAL_SYNERGIES.length, MAX_VISUAL_SYNERGIES);
  for (let i = 0; i < n; i++) {
    if ((mask & (1 << i)) !== 0) return VISUAL_SYNERGIES[i]!;
  }
  return undefined;
}

/** First active resonance that includes this mutation or item, if any. */
export function firstActiveSynergyFor(
  mask: number,
  mutationOrItemId: string,
): VisualSynergyDefinition | undefined {
  if (mask === 0) return undefined;
  const list = SYNERGIES_BY_MUTATION[mutationOrItemId];
  if (!list) return undefined;
  for (let i = 0; i < list.length; i++) {
    const def = list[i]!;
    const idx = SYNERGY_INDEX[def.id];
    if (idx !== undefined && (mask & (1 << idx)) !== 0) return def;
  }
  return undefined;
}
