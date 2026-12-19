import type { WeaponConfig } from './types';

export const WEAPONS = {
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
      range: 275,
      projectileSpeed: 600,
      projectileCount: 1,
      spreadAngle: 0.24,
      area: 1,
      duration: 0.29,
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
    projectile: {
      radius: 48,
      collisionScale: 0.78,
      trailInterval: 0.02,
      arcWidth: 1.65,
      spawnOffset: 24,
      echoRadius: 52,
      mirrorRadius: 48,
    },
    animation: {
      attackDuration: 0.13,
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
      damage: 34,
      cooldown: 0.92,
      range: 650,
      projectileSpeed: 1060,
      projectileCount: 1,
      spreadAngle: 0.14,
      area: 1,
      duration: 0.78,
      pierce: 1,
      knockbackXY: 185,
      knockbackZ: 45,
      critChance: 0.22,
      critMultiplier: 2.05,
      magnetRadius: 130,
      moveSpeedMult: 1,
      damageReduction: 0,
      maxHpBonus: 0,
      abilityCooldownMult: 1,
    },
    projectile: {
      radius: 22,
      collisionScale: 0.92,
      trailInterval: 0.012,
      arcWidth: 0.5,
      spawnOffset: 20,
      echoRadius: 24,
      mirrorRadius: 22,
    },
    animation: {
      attackDuration: 0.16,
    },
  },
} as const satisfies Record<string, WeaponConfig>;

export function getWeaponConfig(id: string): WeaponConfig {
  const cfg = (WEAPONS as Record<string, WeaponConfig>)[id];
  if (!cfg) {
    throw new Error(`Unknown weapon id: ${id}`);
  }
  return cfg;
}
