import type { HudBuffDefinition } from './types';

/**
 * Presentation registry for timed buffs, binary ready procs, and player debuffs shown
 * in the HUD buff bar. Runtime timers are mapped in HudSnapshotBuilder (single source).
 */
export const HUD_BUFF_DEFS = {
  chill: {
    id: 'chill',
    name: 'Chilled',
    icon: 'snowflake',
    accentHex: '#7dd3fc',
    kind: 'debuff',
    duration: 2.2,
  },
  null_field: {
    id: 'null_field',
    name: 'Suppressed',
    icon: 'ban',
    accentHex: '#a78bfa',
    kind: 'debuff',
    duration: 5.5,
  },
  wrath: {
    id: 'wrath',
    name: 'Wrath',
    icon: 'flame',
    accentHex: '#fb923c',
    kind: 'buff',
    duration: 10,
  },
  slipstream: {
    id: 'slipstream',
    name: 'Gale',
    icon: 'wind',
    accentHex: '#38bdf8',
    kind: 'buff',
    duration: 2.5,
  },
  adrenaline: {
    id: 'adrenaline',
    name: 'Adrenaline',
    icon: 'zap',
    accentHex: '#fb7185',
    kind: 'buff',
    duration: 3,
  },
  riposte: {
    id: 'riposte',
    name: 'Riposte',
    icon: 'swords',
    accentHex: '#fbbf24',
    kind: 'buff',
    duration: 1.6,
  },
  skirmisher: {
    id: 'skirmisher',
    name: 'Skirmisher',
    icon: 'crosshair',
    accentHex: '#34d399',
    kind: 'buff',
    duration: 1.8,
  },
  metronome: {
    id: 'metronome',
    name: 'Metronome',
    icon: 'timer',
    accentHex: '#facc15',
    kind: 'buff',
    duration: 2,
  },
  crimson_price: {
    id: 'crimson_price',
    name: 'Crimson Price',
    icon: 'activity',
    accentHex: '#f43f5e',
    kind: 'buff',
    duration: 4,
  },
  tempest_echo: {
    id: 'tempest_echo',
    name: 'Tempest Echo',
    icon: 'wind',
    accentHex: '#fb7185',
    kind: 'buff',
    duration: 3.5,
  },
  ghost_anchor: {
    id: 'ghost_anchor',
    name: 'Ghost Anchor',
    icon: 'anchor',
    accentHex: '#5eead4',
    kind: 'buff',
    duration: 1.6,
  },
  kinetic_crit: {
    id: 'kinetic_crit',
    name: 'Stored Kinetic',
    icon: 'swords',
    accentHex: '#fbbf24',
    kind: 'ready',
    duration: 0,
  },
  static_ready: {
    id: 'static_ready',
    name: 'Static Charge',
    icon: 'zap',
    accentHex: '#7dd3fc',
    kind: 'ready',
    duration: 0,
  },
  phoenix_ready: {
    id: 'phoenix_ready',
    name: 'Phoenix Ember',
    icon: 'flame',
    accentHex: '#fbbf24',
    kind: 'ready',
    duration: 0,
  },
} as const satisfies Record<string, HudBuffDefinition>;

export type HudBuffId = keyof typeof HUD_BUFF_DEFS;

export function getHudBuffDefinition(id: HudBuffId): HudBuffDefinition {
  return HUD_BUFF_DEFS[id];
}
