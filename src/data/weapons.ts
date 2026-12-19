import type { WeaponConfig } from './types';

export const WEAPONS: Record<string, WeaponConfig> = {
  kinetic_slash: {
    id: 'kinetic_slash',
    name: 'Kinetic Slash',
    description: 'Crescent blade wave aimed automatically at the nearest enemy.',
    color: 0x38bdf8,
    coreColor: 0xe0f2fe,
    tags: ['slash', 'melee'],
    stats: {
      damage: 24,
      cooldown: 0.58,
      range: 460,
      projectileSpeed: 640,
      projectileCount: 1,
      spreadAngle: 0.24,
      area: 1,
      duration: 0.52,
      pierce: 3,
      knockbackXY: 220,
      knockbackZ: 70,
      critChance: 0.12,
      critMultiplier: 1.75,
      magnetRadius: 120,
      moveSpeedMult: 1,
    },
  },
};

export function getWeaponConfig(id: string): WeaponConfig {
  const cfg = WEAPONS[id];
  if (!cfg) {
    throw new Error(`Unknown weapon id: ${id}`);
  }
  return cfg;
}
