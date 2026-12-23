import type { PassiveBehaviorId, PassiveHudSpec } from './types';

/**
 * HUD presentation for each character's signature passive. Content lives here so the
 * HUD never branches on character ids; adding a passive is one registry entry.
 */
export const PASSIVE_HUD_SPECS = {
  momentum: {
    title: 'Momentum',
    activeTitle: 'Flow State',
    icon: 'k_pas_key',
    gauge: 'chevrons',
    states: {
      building: 'Moving',
      holding: 'Cruising',
      decaying: 'Keep moving',
      idle: 'Keep moving',
      active: 'Flowing',
    },
    tip: 'Keep moving to build Momentum. At 100% you enter Flow State.',
  },
  keen_sight: {
    title: 'Keen Sight',
    activeTitle: 'Focus Locked',
    icon: 'y_pas_key',
    gauge: 'reticle',
    states: {
      building: 'Building',
      holding: 'Steady',
      decaying: 'Losing focus',
      idle: 'Crits & long shots',
      active: 'Locked in',
    },
    tip: 'Critical hits and long shots build Focus. At 100% you enter Focus Locked.',
  },
  furnace_pressure: {
    title: 'Pressure',
    activeTitle: 'Overdrive',
    icon: 'r_pas_key',
    gauge: 'furnace',
    states: {
      building: 'Building',
      holding: 'Pressurized',
      decaying: 'Cooling',
      idle: 'Hit · block · ram',
      active: 'Venting',
    },
    tip: 'Hits, blocks and collisions build Pressure. At 100% you enter Overdrive. Each level up: +5 maximum health.',
  },
  prism_chamber: {
    title: 'Chamber',
    activeTitle: 'Triad Lock',
    icon: 'ky_shf_key',
    gauge: 'prism',
    states: {
      building: 'Reloading',
      holding: 'Loaded',
      decaying: 'Low',
      idle: 'Ready',
      active: 'All facets',
    },
    tip: 'Fires 30 hard-light shards before reloading. Press SPACE to cycle between Primer, Detonator, and Lance and refill the clip immediately.',
  },
  shadow_echo: {
    title: 'Shadow Echo',
    activeTitle: 'Echo Ready',
    icon: 'k_pas_2b',
    gauge: 'echo',
    states: {
      building: 'Chaining',
      holding: 'Choreographed',
      decaying: 'Reset',
      idle: '0/3 Actions',
      active: 'Replaying',
    },
    tip: 'Every 3rd attack or ability leaves a wind-ghost that repeats your previous action 0.5s later.',
  },
  refractive_overheat: {
    title: 'Thermal Band',
    activeTitle: 'Detonator Band',
    icon: 'ky_mag_key',
    gauge: 'thermal',
    states: {
      building: 'Heating',
      holding: 'Stable',
      decaying: 'Cooling',
      idle: 'Primer Band',
      active: 'High Heat',
    },
    tip: 'No magazine or reload. Heat 0–40% fires Primer, 40–75% fires Lance, 75–100% fires Detonator. SPACE vents 35% heat and locks your band.',
  },
} as const satisfies Record<PassiveBehaviorId, PassiveHudSpec>;

export function getPassiveHudSpec(id: string): PassiveHudSpec {
  return (PASSIVE_HUD_SPECS as Record<string, PassiveHudSpec>)[id] ?? PASSIVE_HUD_SPECS.momentum;
}

export function getPassivePercent(momentum: number): number {
  return Math.round(Math.max(0, Math.min(1, momentum)) * 100);
}

export function getPassiveStateLabel(
  spec: PassiveHudSpec,
  overdrive: boolean,
  overdriveSeconds: number,
  momentum: number,
  trend: 1 | 0 | -1,
): string {
  if (overdrive) return overdriveSeconds > 0 ? 'Active' : spec.states.active;
  if (momentum <= 0.001) return spec.states.idle;
  if (trend > 0) return spec.states.building;
  if (trend < 0) return spec.states.decaying;
  return spec.states.holding;
}

export function getPassiveValueLabel(
  overdrive: boolean,
  overdriveSeconds: number,
  momentum: number,
): string {
  if (overdrive && overdriveSeconds > 0) return `${overdriveSeconds.toFixed(1)}s`;
  return `${getPassivePercent(momentum)}%`;
}
