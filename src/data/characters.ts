import type { CharacterConfig } from './types';

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

const kenseiPassive: CharacterConfig['passive'] = {
  id: 'momentum',
  name: 'Momentum',
  shortLabel: 'Mom',
  description: '',
  accentHex: '#38bdf8',
  accentColor: 0x38bdf8,
  maxSpeedBonus: 0.25,
  maxAttackRateBonus: 0.4,
  maxCritBonus: 0.15,
  buildTime: 2.1,
  decayTime: 1.5,
  overdriveAbilityCdRate: 1.35,
};
kenseiPassive.description = `Moving ramps speed (+${pct(kenseiPassive.maxSpeedBonus)}) and slash rate (+${pct(kenseiPassive.maxAttackRateBonus)}). Reaching 100% triggers Flow State (+${pct(kenseiPassive.maxCritBonus)} crit, +${pct((kenseiPassive.overdriveAbilityCdRate ?? 1) - 1)} ability recharge).`;

const yumiPassive: CharacterConfig['passive'] = {
  id: 'keen_sight',
  name: 'Keen Sight',
  shortLabel: 'Focus',
  description: '',
  accentHex: '#34d399',
  accentColor: 0x34d399,
  maxSpeedBonus: 0.12,
  maxAttackRateBonus: 0.35,
  maxCritBonus: 0.15,
  buildTime: 2.5,
  decayTime: 3.4,
  longshotRange: 220,
  longshotDamageBonus: 0.4,
  longshotCritBonus: 0.12,
};
yumiPassive.description = `Crits and longshots (>${yumiPassive.longshotRange}px) build Focus (up to +${pct(yumiPassive.maxSpeedBonus)} speed, +${pct(yumiPassive.maxAttackRateBonus)} fire rate, +${pct(yumiPassive.maxCritBonus)} crit). Longshots deal +${pct(yumiPassive.longshotDamageBonus ?? 0)} damage and +${pct(yumiPassive.longshotCritBonus ?? 0)} crit.`;

export const CHARACTER_MAP = {
  kensei: {
    id: 'kensei',
    name: 'Kensei',
    title: 'Wind-Blade Ronin',
    description: 'High-mobility duelist who chains kinetic crescent waves through dense swarms.',
    weaponId: 'kinetic_slash',
    maxHp: 115,
    moveSpeed: 312,
    radius: 18,
    magnetRadius: 128,
    bodyColor: 0xf8fafc,
    outlineColor: 0x0f172a,
    headbandColor: 0xef4444,
    headbandTipColor: 0xfca5a5,
    accentColor: 0x38bdf8,
    accentHex: '#38bdf8',
    passive: kenseiPassive,
    abilities: [
      {
        id: 'gale_step',
        slot: 0,
        name: 'Gale Step',
        keyLabel: 'SPACE',
        description: 'Invincible wind-dash slicing every enemy crossed and surging +30% Momentum.',
        cooldown: 3.4,
        maxCharges: 1,
        accentHex: '#38bdf8',
        accentColor: 0x38bdf8,
        kind: 'gale_step',
        params: {
          dashSpeed: 980,
          dashDuration: 0.19,
          dashDamageMult: 1.15,
        },
      },
      {
        id: 'tempest_draw',
        slot: 1,
        name: 'Tempest Draw',
        keyLabel: 'E',
        description: '360° iaijutsu ring slash scaling power & radius with Momentum.',
        cooldown: 6.5,
        maxCharges: 1,
        accentHex: '#f43f5e',
        accentColor: 0xf43f5e,
        kind: 'tempest_draw',
        params: {
          radius: 195,
          damageMult: 1,
        },
      },
    ],
  },
  yumi: {
    id: 'yumi',
    name: 'Yumi',
    title: 'Spirit-Bow Warden',
    description: 'Precision archer wielding a spirit recurve bow built for range, crits, and skyfall volleys.',
    weaponId: 'spirit_bow',
    maxHp: 95,
    moveSpeed: 298,
    radius: 17,
    magnetRadius: 140,
    bodyColor: 0xfefce8,
    outlineColor: 0x064e3b,
    headbandColor: 0x10b981,
    headbandTipColor: 0x6ee7b7,
    accentColor: 0x34d399,
    accentHex: '#34d399',
    passive: yumiPassive,
    abilities: [
      {
        id: 'vault_backstep',
        slot: 0,
        name: 'Vault Backstep',
        keyLabel: 'SPACE',
        description: 'Invincible evasive leap backward that fires a 3-arrow pinned fan ahead.',
        cooldown: 3.6,
        maxCharges: 1,
        accentHex: '#34d399',
        accentColor: 0x34d399,
        kind: 'vault_backstep',
        params: {
          dashSpeed: 820,
          dashDuration: 0.2,
          fanCount: 3,
          fanSpread: 0.16,
        },
      },
      {
        id: 'starfall_volley',
        slot: 1,
        name: 'Starfall Volley',
        keyLabel: 'E',
        description: 'Rains a barrage of piercing spirit arrows down onto the nearest cluster.',
        cooldown: 7.2,
        maxCharges: 1,
        accentHex: '#fbbf24',
        accentColor: 0xfbbf24,
        kind: 'starfall_volley',
        params: {
          radius: 175,
          arrowCount: 10,
          damageMult: 1,
        },
      },
    ],
  },
} as const satisfies Record<string, CharacterConfig>;

export const CHARACTERS: CharacterConfig[] = Object.values(CHARACTER_MAP);

export function getCharacterConfig(id: string): CharacterConfig {
  return (CHARACTER_MAP as Record<string, CharacterConfig>)[id] ?? CHARACTER_MAP.kensei;
}
