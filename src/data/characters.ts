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
        description: '3-charge wind dash with brief i-frames that slices foes and erupts a wind-burst AoE.',
        cooldown: 4.5,
        maxCharges: 3,
        accentHex: '#38bdf8',
        accentColor: 0x38bdf8,
        kind: 'gale_step',
        params: {
          // 1080 * 0.24 = ~259px base dash (was 980 * 0.16 = ~157px)
          dashSpeed: 1080,
          dashDuration: 0.24,
          dashDamageMult: 1.05,
          dashFinishBurstRadius: 112,
          dashFinishBurstDamageMult: 0.95,
        },
      },
      {
        id: 'tempest_draw',
        slot: 1,
        name: 'Tempest Draw',
        keyLabel: 'E',
        description: 'Massive 360° iaijutsu AoE shockwave scaling power & radius with Momentum.',
        cooldown: 6.8,
        maxCharges: 1,
        accentHex: '#f43f5e',
        accentColor: 0xf43f5e,
        kind: 'tempest_draw',
        params: {
          radius: 215,
          damageMult: 1.1,
        },
      },
    ],
  },
  yumi: {
    id: 'yumi',
    name: 'Yumi',
    title: 'Spirit-Bow Warden',
    description: 'Deliberate single-target sniper who plants her feet for devastating charged spirit shots.',
    weaponId: 'spirit_bow',
    maxHp: 95,
    moveSpeed: 228,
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
        id: 'piercing_dawn',
        slot: 0,
        name: 'Piercing Dawn',
        keyLabel: 'SPACE',
        description: 'Plant feet for 1.0s to charge a massive high-velocity piercing spirit lance.',
        cooldown: 7.5,
        maxCharges: 1,
        accentHex: '#34d399',
        accentColor: 0x34d399,
        kind: 'piercing_dawn',
        params: {
          chargeDuration: 1.0,
          chargeDamageMult: 4.6,
          chargeArrowSpeed: 1680,
          chargeArrowRadius: 42,
          chargePierce: 16,
          chargeArmorBonus: 0.25,
        },
      },
      {
        id: 'starfall_volley',
        slot: 1,
        name: 'Starfall Volley',
        keyLabel: 'E',
        description: 'Summons a sacred spirit-arrow ring that rains piercing shafts onto the target area.',
        cooldown: 8.5,
        maxCharges: 1,
        accentHex: '#fbbf24',
        accentColor: 0xfbbf24,
        kind: 'starfall_volley',
        params: {
          radius: 185,
          arrowCount: 12,
          damageMult: 1.05,
        },
      },
    ],
  },
} as const satisfies Record<string, CharacterConfig>;

export const CHARACTERS: CharacterConfig[] = Object.values(CHARACTER_MAP);

export function getCharacterConfig(id: string): CharacterConfig {
  return (CHARACTER_MAP as Record<string, CharacterConfig>)[id] ?? CHARACTER_MAP.kensei;
}
