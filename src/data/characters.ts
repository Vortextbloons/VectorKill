import type { CharacterConfig } from './types';

export const CHARACTERS: CharacterConfig[] = [
  {
    id: 'kensei',
    name: 'Kensei',
    title: 'Wind-Blade Ronin',
    description: 'High-mobility duelist who chains kinetic crescent waves through dense swarms.',
    passiveName: 'Momentum',
    passiveDescription: 'Continuous movement ramps speed up to +25% and slash rate up to +40%.',
    weaponId: 'kinetic_slash',
    maxHp: 110,
    moveSpeed: 310,
    radius: 18,
    magnetRadius: 128,
    bodyColor: 0xf8fafc,
    outlineColor: 0x0f172a,
    headbandColor: 0xef4444,
    headbandTipColor: 0xfca5a5,
    accentColor: 0x38bdf8,
    momentumMaxSpeedBonus: 0.25,
    momentumMaxAttackRateBonus: 0.4,
    momentumBuildTime: 2.2,
    momentumDecayTime: 1.4,
  },
];

export function getCharacterConfig(id: string): CharacterConfig {
  return CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0]!;
}
