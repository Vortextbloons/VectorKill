import type { CharacterConfig } from './types';

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

const kenseiPassive: CharacterConfig['passive'] = {
  id: 'momentum',
  name: 'Momentum',
  description: '',
  accentHex: '#38bdf8',
  accentColor: 0x38bdf8,
  maxSpeedBonus: 0.25,
  maxAttackRateBonus: 0.4,
  maxCritBonus: 0.15,
  // Upkeep: 2.5s moving to fill, 1.0s stopped to drain (faster to lose than Wind Footing/Coyote Flow can buy back).
  buildTime: 2.5,
  decayTime: 1.0,
  overdriveAbilityCdRate: 1.35,
};
kenseiPassive.description = `Keep moving to build Momentum. The more Momentum you have, the faster you move (up to ${pct(kenseiPassive.maxSpeedBonus)} faster) and the faster you attack (up to ${pct(kenseiPassive.maxAttackRateBonus)} faster). When Momentum is full, you enter Flow State. Your hits land as critical hits ${pct(kenseiPassive.maxCritBonus)} more often. Your abilities (SPACE and E) recharge ${pct((kenseiPassive.overdriveAbilityCdRate ?? 1) - 1)} faster. Effects triggered by your hits, like item bursts and lightning, also grow stronger and chain further.`;

const yumiPassive: CharacterConfig['passive'] = {
  id: 'keen_sight',
  name: 'Keen Sight',
  description: '',
  accentHex: '#34d399',
  accentColor: 0x34d399,
  maxSpeedBonus: 0.1,
  maxAttackRateBonus: 0.35,
  maxCritBonus: 0.15,
  buildTime: 2.5,
  decayTime: 6,
  longshotRange: 220,
  longshotDamageBonus: 0.4,
  longshotCritBonus: 0.1,
};
yumiPassive.description = `Critical hits and long shots build Focus. A long shot is an arrow that flew a long way before it hit something. The more Focus you have, the faster you move (up to ${pct(yumiPassive.maxSpeedBonus)} faster), the faster you shoot (up to ${pct(yumiPassive.maxAttackRateBonus)} faster), and the more often your hits land as critical hits (up to ${pct(yumiPassive.maxCritBonus)} more often). Long shots also deal ${pct(yumiPassive.longshotDamageBonus ?? 0)} more damage and land as critical hits ${pct(yumiPassive.longshotCritBonus ?? 0)} more often. While Focus is full, effects triggered by your hits, like item bursts and lightning, also grow stronger and chain further.`;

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
        iconId: 'k_ab1_1',
        keyLabel: 'SPACE',
        description: 'Dash a short way in the direction you are moving. You cannot be hurt while dashing. Enemies you pass through take damage, and where you land a burst of wind damages enemies around you. You can save up to 3 dashes.',
        cooldown: 4.5,
        maxCharges: 3,
        accentHex: '#38bdf8',
        accentColor: 0x38bdf8,
        kind: 'gale_step',
        requiredWeaponId: 'kinetic_slash',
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
        iconId: 'k_ab2_1',
        keyLabel: 'E',
        description: 'Send out a ring of slashes all around you. It damages nearby enemies. The more Momentum you have, the bigger and stronger this ring is.',
        cooldown: 12,
        maxCharges: 1,
        accentHex: '#f43f5e',
        accentColor: 0xf43f5e,
        kind: 'tempest_draw',
        requiredWeaponId: 'kinetic_slash',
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
    description: 'A patient archer who stands still and shoots distant enemies. Long shots deal extra damage.',
    weaponId: 'spirit_bow',
    maxHp: 80,
    moveSpeed: 250,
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
        iconId: 'y_ab1_1',
        keyLabel: 'SPACE',
        description: 'Stand still for 1 second to charge up, then fire one arrow. It flies fast in a straight line and passes through many enemies.',
        cooldown: 15,
        maxCharges: 1,
        accentHex: '#34d399',
        accentColor: 0x34d399,
        kind: 'piercing_dawn',
        requiredWeaponId: 'spirit_bow',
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
        iconId: 'y_ab2_1',
        keyLabel: 'E',
        description: 'Call down a ring of arrows from the sky onto the enemy nearest you (or in front of you if there is none). The arrows pass through enemies.',
        cooldown: 20,
        maxCharges: 1,
        accentHex: '#fbbf24',
        accentColor: 0xfbbf24,
        kind: 'starfall_volley',
        requiredWeaponId: 'spirit_bow',
        params: {
          radius: 185,
          arrowCount: 12,
          damageMult: 1.0,
        },
      },
    ],
  },
  raigo: {
    id: 'raigo', name: 'Raigo', title: 'Furnace Vanguard',
    description: 'A shielded brawler who bats crowds into walls. Catch enemies with the tip of the hammer for a Perfect Impact.',
    weaponId: 'thruster_maul', maxHp: 135, moveSpeed: 225, radius: 22, magnetRadius: 135,
    bodyColor: 0x465469, outlineColor: 0x111827, headbandColor: 0xff7a18, headbandTipColor: 0xffd166,
    accentColor: 0xff7a18, accentHex: '#ff7a18',
    passive: {
      id: 'furnace_pressure', name: 'Furnace Pressure',
      description: 'Hits, collisions and shield blocks build Pressure. Your swing grows wider and stronger and your shield recharges faster. At full Pressure, you restore 20 shield and send out shockwaves for 6 seconds. Effects triggered by your hits, like item bursts and lightning, also grow stronger and chain further.',
      accentColor: 0xff7a18, accentHex: '#ff7a18', maxSpeedBonus: 0, maxAttackRateBonus: 0,
      maxCritBonus: 0, buildTime: 0, decayTime: 6, baseShield: 40,
    },
    abilities: [
      { id: 'jet_ram', slot: 0, name: 'Jet Ram', iconId: 'r_ab1_1', keyLabel: 'SPACE', kind: 'jet_ram', requiredWeaponId: 'thruster_maul',
        description: 'Brace behind 25 extra shield, then steer a charge. Pin an enemy and drive them into a wall or pillar.',
        cooldown: 7, maxCharges: 1, accentHex: '#ff7a18', accentColor: 0xff7a18,
        params: { dashSpeed: 480, dashDuration: 1.45, dashFinishBurstRadius: 88 } },
      { id: 'forge_bastion', slot: 1, name: 'Forge Bastion', iconId: 'r_ab2_1', keyLabel: 'E', kind: 'forge_bastion', requiredWeaponId: 'thruster_maul',
        description: 'Plant a furnace ring for 5 seconds. Inside, regain shield, slow enemy shots and shake the ground with each swing.',
        cooldown: 16, maxCharges: 1, accentHex: '#ffd166', accentColor: 0xffd166, params: { radius: 195 } },
    ],
  },
} as const satisfies Record<string, CharacterConfig>;

export const CHARACTERS: CharacterConfig[] = Object.values(CHARACTER_MAP);

export function getCharacterConfig(id: string): CharacterConfig {
  return (CHARACTER_MAP as Record<string, CharacterConfig>)[id] ?? CHARACTER_MAP.kensei;
}
