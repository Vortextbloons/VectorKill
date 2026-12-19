import type { WeaponConfig } from './types';

export const WEAPONS: Record<string, WeaponConfig> = {
  kinetic_slash: {
    id: 'kinetic_slash',
    name: 'Kinetic Slash',
    kind: 'slash',
    description: 'Crescent blade wave aimed automatically at the nearest enemy.',
    color: 0x38bdf8,
    coreColor: 0xe0f2fe,
    tags: ['slash', 'melee'],
    stats: {
      damage: 25,
      cooldown: 0.56,
      range: 460,
      projectileSpeed: 650,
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
      damageReduction: 0,
      maxHpBonus: 0,
      abilityCooldownMult: 1,
    },
  },
  spirit_bow: {
    id: 'spirit_bow',
    name: 'Spirit Bow',
    kind: 'arrow',
    description: 'High-velocity piercing spirit arrows that excel at long range.',
    color: 0x34d399,
    coreColor: 0xecfdf5,
    tags: ['arrow', 'ranged'],
    stats: {
      damage: 28,
      cooldown: 0.52,
      range: 700,
      projectileSpeed: 1020,
      projectileCount: 1,
      spreadAngle: 0.14,
      area: 1,
      duration: 0.85,
      pierce: 2,
      knockbackXY: 160,
      knockbackZ: 40,
      critChance: 0.18,
      critMultiplier: 1.9,
      magnetRadius: 130,
      moveSpeedMult: 1,
      damageReduction: 0,
      maxHpBonus: 0,
      abilityCooldownMult: 1,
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
