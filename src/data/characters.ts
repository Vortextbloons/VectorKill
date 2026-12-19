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
  buildTime: 2.0,
  decayTime: 1.5,
  overdriveAbilityCdRate: 1.35,
};
kenseiPassive.description = `Keep moving to build Momentum. The more Momentum you have, the faster you move (up to ${pct(kenseiPassive.maxSpeedBonus)} faster) and the faster you attack (up to ${pct(kenseiPassive.maxAttackRateBonus)} faster). When Momentum is full, you enter Flow State: your hits land as critical hits ${pct(kenseiPassive.maxCritBonus)} more often, and your abilities (SPACE and E) recharge ${pct((kenseiPassive.overdriveAbilityCdRate ?? 1) - 1)} faster.`;

const yumiPassive: CharacterConfig['passive'] = {
  id: 'keen_sight',
  name: 'Keen Sight',
  shortLabel: 'Focus',
  description: '',
  accentHex: '#34d399',
  accentColor: 0x34d399,
  maxSpeedBonus: 0.1,
  maxAttackRateBonus: 0.35,
  maxCritBonus: 0.15,
  buildTime: 2.5,
  decayTime: 3.5,
  longshotRange: 220,
  longshotDamageBonus: 0.4,
  longshotCritBonus: 0.1,
};
yumiPassive.description = `Critical hits and long shots build Focus. A long shot is an arrow that flew a long way before it hit something. The more Focus you have, the faster you move (up to ${pct(yumiPassive.maxSpeedBonus)} faster), the faster you shoot (up to ${pct(yumiPassive.maxAttackRateBonus)} faster), and the more often your hits land as critical hits (up to ${pct(yumiPassive.maxCritBonus)} more often). Long shots also deal ${pct(yumiPassive.longshotDamageBonus ?? 0)} more damage and land as critical hits ${pct(yumiPassive.longshotCritBonus ?? 0)} more often.`;

export const CHARACTER_MAP = {
  kensei: {
    id: 'kensei',
    name: 'Kensei',
    title: 'Wind-Blade Ronin',
    description: 'A fast sword fighter who cuts through whole crowds with wide slashes. Best played moving non-stop.',
    weaponId: 'kinetic_slash',
    maxHp: 80,
    moveSpeed: 310,
    radius: 20,
    magnetRadius: 130,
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
        description: 'Dash a short way in the direction you are moving. You cannot be hurt while dashing. Enemies you pass through take damage, and where you land a burst of wind damages enemies around you. You can save up to 3 dashes.',
        cooldown: 4.5,
        maxCharges: 3,
        accentHex: '#38bdf8',
        accentColor: 0x38bdf8,
        kind: 'gale_step',
        params: {
          // 1080 * 0.25 = 270px base dash
          dashSpeed: 1080,
          dashDuration: 0.25,
          dashDamageMult: 1.0,
          dashFinishBurstRadius: 110,
          dashFinishBurstDamageMult: 1.0,
        },
      },
      {
        id: 'tempest_draw',
        slot: 1,
        name: 'Tempest Draw',
        keyLabel: 'E',
        description: 'Unleash a ring of slashes all around you that heavily damages nearby enemies. The more Momentum you have, the bigger and stronger this ring is.',
        cooldown: 12,
        maxCharges: 1,
        accentHex: '#f43f5e',
        accentColor: 0xf43f5e,
        kind: 'tempest_draw',
        params: {
          radius: 215,
          damageMult: 1.0,
        },
      },
    ],
  },
  yumi: {
    id: 'yumi',
    name: 'Yumi',
    title: 'Spirit-Bow Warden',
    description: 'A patient archer who likes to stand still and shoot distant enemies for huge damage.',
    weaponId: 'spirit_bow',
    maxHp: 80,
    moveSpeed: 230,
    radius: 15,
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
        id: 'piercing_dawn',
        slot: 0,
        name: 'Piercing Dawn',
        keyLabel: 'SPACE',
        description: 'Stand still for 1 second to charge up, then fire one huge arrow that flies very fast in a straight line and passes through many enemies.',
        cooldown: 15,
        maxCharges: 1,
        accentHex: '#34d399',
        accentColor: 0x34d399,
        kind: 'piercing_dawn',
        params: {
          chargeDuration: 1.0,
          chargeDamageMult: 5.0,
          chargeArrowSpeed: 1680,
          chargeArrowRadius: 40,
          chargePierce: 16,
          chargeArmorBonus: 0.25,
        },
      },
      {
        id: 'starfall_volley',
        slot: 1,
        name: 'Starfall Volley',
        keyLabel: 'E',
        description: 'Call down a ring of arrows from the sky onto the enemy nearest you (or in front of you if there is none). The arrows pass through enemies.',
        cooldown: 20,
        maxCharges: 1,
        accentHex: '#fbbf24',
        accentColor: 0xfbbf24,
        kind: 'starfall_volley',
        params: {
          radius: 185,
          arrowCount: 12,
          damageMult: 1.0,
        },
      },
    ],
  },
} as const satisfies Record<string, CharacterConfig>;

export const CHARACTERS: CharacterConfig[] = Object.values(CHARACTER_MAP);

export function getCharacterConfig(id: string): CharacterConfig {
  return (CHARACTER_MAP as Record<string, CharacterConfig>)[id] ?? CHARACTER_MAP.kensei;
}
