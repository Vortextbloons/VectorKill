import type { WeaponConfig } from './types';

export const WEAPONS = {
  kinetic_slash: {
    id: 'kinetic_slash',
    name: 'Kinetic Slash',
    kind: 'slash',
    description: 'A wave of sword energy that automatically flies toward the nearest enemy.',
    color: 0x38bdf8,
    coreColor: 0xe0f2fe,
    tags: ['slash', 'melee'],
    stats: {
      damage: 15,
      cooldown: 0.5,
      range: 275,
      projectileSpeed: 600,
      projectileCount: 1,
      spreadAngle: 0.25,
      area: 1,
      duration: 0.3,
      pierce: 3,
      knockbackXY: 220,
      knockbackZ: 70,
      critChance: 0.1,
      critMultiplier: 2.0,
      magnetRadius: 120,
      moveSpeedMult: 1,
      damageReduction: 0,
      displacementResist: 0,
      maxHpBonus: 0,
      abilityCooldownMult: 1,
    },
    projectile: {
      radius: 50,
      collisionScale: 0.8,
      trailInterval: 0.02,
      arcWidth: 1.65,
      spawnOffset: 25,
      echoRadius: 50,
      mirrorRadius: 50,
    },
    animation: {
      attackDuration: 0.15,
    },
  },
  spirit_bow: {
    id: 'spirit_bow',
    name: 'Spirit Bow',
    kind: 'arrow',
    description: 'Fast arrows that pass through enemies and hit hardest from far away.',
    color: 0x34d399,
    coreColor: 0xecfdf5,
    tags: ['arrow', 'ranged'],
    stats: {
      damage: 25,
      cooldown: 1.0,
      range: 650,
      projectileSpeed: 1060,
      projectileCount: 1,
      spreadAngle: 0.15,
      area: 1,
      duration: 0.8,
      pierce: 1,
      knockbackXY: 185,
      knockbackZ: 45,
      critChance: 0.2,
      critMultiplier: 2.0,
      magnetRadius: 130,
      moveSpeedMult: 1,
      damageReduction: 0,
      displacementResist: 0,
      maxHpBonus: 0,
      abilityCooldownMult: 1,
    },
    projectile: {
      radius: 20,
      collisionScale: 0.9,
      trailInterval: 0.015,
      arcWidth: 0.5,
      spawnOffset: 20,
      echoRadius: 25,
      mirrorRadius: 20,
    },
    animation: {
      attackDuration: 0.15,
    },
  },
  thruster_maul: {
    id: 'thruster_maul', name: 'Thruster Maul', kind: 'slash', tags: ['melee', 'launch'],
    description: 'Launch enemies into each other with a focused swing. The outer quarter deals 50% more damage and doubles knockback.',
    color: 0xff7a18, coreColor: 0xffedab,
    stats: {
      damage: 35, cooldown: 1.15, range: 80, projectileSpeed: 620, projectileCount: 1,
      spreadAngle: 0.24, area: 1, duration: 0.48, pierce: 3, knockbackXY: 620, knockbackZ: 255,
      critChance: 0.08, critMultiplier: 2, magnetRadius: 135, moveSpeedMult: 1,
      damageReduction: 0, displacementResist: 0.75, maxHpBonus: 0, abilityCooldownMult: 1,
    },
    projectile: { radius: 34, collisionScale: 0.85, trailInterval: 0.02, arcWidth: 70 * Math.PI / 180,
      spawnOffset: 0, echoRadius: 34, mirrorRadius: 34 },
    animation: { attackDuration: 0.44 },
  },
} as const satisfies Record<string, WeaponConfig>;

export function getWeaponConfig(id: string): WeaponConfig {
  const cfg = (WEAPONS as Record<string, WeaponConfig>)[id];
  if (!cfg) {
    throw new Error(`Unknown weapon id: ${id}`);
  }
  return cfg;
}
