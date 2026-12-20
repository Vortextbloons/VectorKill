import type { EliteModifierConfig, EliteModifierId, EnemyArchetype, EnemyAttackBehavior } from './types';

export const ENEMY_ARCHETYPES = {
  swarmer: {
    id: 'swarmer',
    name: 'Swarmer',
    maxHp: 22,
    speed: 152,
    radius: 15,
    damage: 16,
    displacementResist: 0,
    movement: { kind: 'chase', packSpread: 0.7 },
    attack: { kind: 'none' },
    appearance: {
      bodyColor: 0x1e1b24,
      accentColor: 0xf43f5e,
      outlineColor: 0xfda4af,
      heightScale: 0.88,
      widthScale: 0.88,
      strokeWidth: 4.2,
      headRadius: 7,
      headAccessory: 'none',
    },
    spawn: {
      cost: 1,
      minMinutes: 0,
      baseWeight: 5,
      weightRampPerMin: 0,
      weightRampDelayMin: 0,
      weightRampCap: 0,
    },
    death: {
      preferredKind: 'launch',
      baseDuration: 0.68,
    },
    loot: {
      xpValue: 2,
    },
  },
  striker: {
    id: 'striker',
    name: 'Striker',
    maxHp: 52,
    speed: 176,
    radius: 18,
    damage: 28,
    displacementResist: 0.3,
    movement: { kind: 'chase' },
    attack: {
      kind: 'dash',
      cooldown: 2.6,
      windup: 0.38,
      duration: 0.3,
      speedMult: 2.9,
      triggerRange: 330,
      minTriggerRange: 55,
    },
    appearance: {
      bodyColor: 0x241c17,
      accentColor: 0xf59e0b,
      outlineColor: 0xfcd34d,
      heightScale: 1.08,
      widthScale: 0.94,
      strokeWidth: 4.2,
      headRadius: 7,
      headAccessory: 'horns_side',
    },
    spawn: {
      cost: 2.5,
      minMinutes: 0.35,
      baseWeight: 2,
      weightRampPerMin: 0.9,
      weightRampDelayMin: 0,
      weightRampCap: 3,
    },
    death: {
      preferredKind: 'launch',
      baseDuration: 0.68,
    },
    loot: {
      xpValue: 4,
    },
  },
  acolyte: {
    id: 'acolyte',
    name: 'Acolyte',
    maxHp: 46,
    speed: 126,
    radius: 17,
    damage: 20,
    displacementResist: 0.25,
    movement: {
      kind: 'skirmish',
      preferredRange: 315,
    },
    attack: {
      kind: 'ranged',
      cooldown: 2.6,
      windup: 0.62,
      triggerRange: 560,
      projectileSpeed: 350,
      projectileDamage: 22,
      projectileCount: 2,
      spread: 0.24,
      projectileColor: 0xf472b6,
    },
    appearance: {
      bodyColor: 0x231326,
      accentColor: 0xf472b6,
      outlineColor: 0xfbcfe8,
      heightScale: 1.12,
      widthScale: 0.92,
      strokeWidth: 4.2,
      headRadius: 7,
      headAccessory: 'hood_orb',
    },
    spawn: {
      cost: 3.5,
      minMinutes: 0.55,
      baseWeight: 1.5,
      weightRampPerMin: 0.65,
      weightRampDelayMin: 0.4,
      weightRampCap: 2.2,
    },
    death: {
      preferredKind: 'launch',
      baseDuration: 0.68,
    },
    loot: {
      xpValue: 5,
    },
  },
  brute: {
    id: 'brute',
    name: 'Brute',
    maxHp: 160,
    speed: 100,
    radius: 28,
    damage: 46,
    displacementResist: 0.7,
    movement: { kind: 'chase' },
    attack: {
      kind: 'slam',
      cooldown: 3.1,
      windup: 0.86,
      recover: 0.44,
      radius: 132,
      aftershockRadius: 174,
      aftershockDelay: 0.42,
      aftershockDamageMult: 0.7,
    },
    appearance: {
      bodyColor: 0x1e162e,
      accentColor: 0xc026d3,
      outlineColor: 0xe879f9,
      heightScale: 1.38,
      widthScale: 1.42,
      strokeWidth: 7.2,
      headRadius: 9.5,
      headAccessory: 'horns_up',
      shoulderBar: true,
      showHpBarWhenDamaged: true,
    },
    spawn: {
      cost: 6,
      minMinutes: 0.85,
      baseWeight: 0.7,
      weightRampPerMin: 0.7,
      weightRampDelayMin: 0.5,
      weightRampCap: 2.2,
    },
    death: {
      preferredKind: 'shatter',
      baseDuration: 0.72,
    },
    loot: {
      xpValue: 9,
    },
  },
  lancer: {
    id: 'lancer',
    name: 'Flank Lancer',
    maxHp: 56,
    speed: 173,
    radius: 17,
    damage: 30,
    displacementResist: 0.3,
    movement: { kind: 'flank', preferredRange: 205 },
    attack: {
      kind: 'dash', cooldown: 2.65, windup: 0.62, duration: 0.39,
      speedMult: 3.65, triggerRange: 245, minTriggerRange: 65,
    },
    appearance: {
      bodyColor: 0x102629, accentColor: 0x2dd4bf, outlineColor: 0x99f6e4,
      heightScale: 1.22, widthScale: 0.86, strokeWidth: 4.4, headRadius: 7, headAccessory: 'visor',
    },
    spawn: {
      cost: 3.5, minMinutes: 0.9, baseWeight: 1.2,
      weightRampPerMin: 0.55, weightRampDelayMin: 1, weightRampCap: 2.2,
    },
    death: { preferredKind: 'bisect', baseDuration: 0.7 },
    loot: { xpValue: 5 },
  },
  fanweaver: {
    id: 'fanweaver',
    name: 'Fanweaver',
    maxHp: 52,
    speed: 116,
    radius: 18,
    damage: 20,
    displacementResist: 0.3,
    movement: { kind: 'skirmish', preferredRange: 340 },
    attack: {
      kind: 'ranged', cooldown: 3.55, windup: 0.88, triggerRange: 490,
      projectileSpeed: 300, projectileDamage: 18, projectileCount: 3, spread: 0.32,
    },
    appearance: {
      bodyColor: 0x17213a, accentColor: 0x818cf8, outlineColor: 0xc7d2fe,
      heightScale: 1.18, widthScale: 1.12, strokeWidth: 4.8, headRadius: 7.5, headAccessory: 'halo',
    },
    spawn: {
      cost: 5, minMinutes: 1.35, baseWeight: 0.95,
      weightRampPerMin: 0.5, weightRampDelayMin: 1.5, weightRampCap: 1.65,
    },
    death: { preferredKind: 'shatter', baseDuration: 0.74 },
    loot: { xpValue: 7 },
  },
  pouncer: {
    id: 'pouncer', name: 'Pouncer', maxHp: 55, speed: 168, radius: 16, damage: 30, displacementResist: 0.2,
    movement: { kind: 'chase' },
    attack: {
      kind: 'leap', triggerRange: 330, minTriggerRange: 68, windup: 0.34, duration: 0.78,
      radius: 94, recover: 0.68, cooldown: 2.1, homing: 0.34,
    },
    appearance: {
      bodyColor: 0x30131e, accentColor: 0xfb416b, outlineColor: 0xffb4be, heightScale: 0.96,
      widthScale: 1.14, strokeWidth: 5, headRadius: 7, headAccessory: 'horns_side',
    },
    spawn: { cost: 3, minMinutes: 0.7, maxActive: 6, baseWeight: 1.3, weightRampPerMin: 0.4, weightRampDelayMin: 1, weightRampCap: 1 },
    death: { preferredKind: 'launch', baseDuration: 0.7 }, loot: { xpValue: 5 },
  },
  gunslinger: {
    id: 'gunslinger', name: 'Gunslinger', maxHp: 44, speed: 148, radius: 16, damage: 16, displacementResist: 0.2,
    movement: { kind: 'flank', preferredRange: 275 },
    attack: {
      kind: 'burst', triggerRange: 425, windup: 0.65, projectileCount: 6, shotInterval: 0.15,
      projectileSpeed: 370, projectileDamage: 14, duration: 0.26, speedMult: 2.2, recover: 2, cooldown: 1.5,
    },
    appearance: {
      bodyColor: 0x13243b, accentColor: 0x38bdf8, outlineColor: 0xbae6fd, heightScale: 1.04,
      widthScale: 1, strokeWidth: 4.4, headRadius: 7, headAccessory: 'none',
    },
    spawn: { cost: 4, minMinutes: 1, maxActive: 3, baseWeight: 1.2, weightRampPerMin: 0.35, weightRampDelayMin: 1, weightRampCap: 1 },
    death: { preferredKind: 'bisect', baseDuration: 0.68 }, loot: { xpValue: 6 },
  },
  deadeye: {
    id: 'deadeye', name: 'Deadeye', maxHp: 39, speed: 119, radius: 16, damage: 18, displacementResist: 0.1,
    movement: { kind: 'skirmish', preferredRange: 415 },
    attack: {
      kind: 'snipe', triggerRange: 535, shotRange: 805, windup: 1.65, lockTime: 0.45, radius: 7,
      projectileDamage: 36, recover: 0.82, cooldown: 3.4,
    },
    appearance: {
      bodyColor: 0x29171b, accentColor: 0xff303b, outlineColor: 0xffb9a8, heightScale: 1.15,
      widthScale: 0.88, strokeWidth: 4, headRadius: 7, headAccessory: 'none',
    },
    spawn: { cost: 4.5, minMinutes: 1.25, maxActive: 2, baseWeight: 1.3, weightRampPerMin: 0.4, weightRampDelayMin: 1.5, weightRampCap: 1 },
    death: { preferredKind: 'launch', baseDuration: 0.7 }, loot: { xpValue: 7 },
  },
  orbweaver: {
    id: 'orbweaver', name: 'Orb Weaver', maxHp: 62, speed: 112, radius: 18, damage: 18, displacementResist: 0.2,
    movement: { kind: 'skirmish', preferredRange: 320 },
    attack: {
      kind: 'orbit', triggerRange: 460, windup: 1.25, projectileCount: 6, shotInterval: 0.22,
      orbitRadius: 54, projectileSpeed: 265, projectileDamage: 17, recover: 0.65, cooldown: 3.2,
    },
    appearance: {
      bodyColor: 0x291440, accentColor: 0xd478ff, outlineColor: 0xf5d0fe, heightScale: 1.14,
      widthScale: 0.94, strokeWidth: 4.4, headRadius: 7, headAccessory: 'halo',
    },
    spawn: { cost: 5.5, minMinutes: 1.75, maxActive: 2, baseWeight: 1, weightRampPerMin: 0.4, weightRampDelayMin: 2, weightRampCap: 1 },
    death: { preferredKind: 'shatter', baseDuration: 0.72 }, loot: { xpValue: 8 },
  },
  drummer: {
    id: 'drummer', name: 'War Drummer', maxHp: 115, speed: 118, radius: 21, damage: 20, displacementResist: 0.5,
    movement: { kind: 'skirmish', preferredRange: 235 },
    attack: { kind: 'rally', triggerRange: 470, radius: 300, windup: 0.62, duration: 2.2, recover: 0.22, cooldown: 1.9 },
    appearance: {
      bodyColor: 0x331c13, accentColor: 0xff9a32, outlineColor: 0xffdc92, heightScale: 1.2,
      widthScale: 1.28, strokeWidth: 5.6, headRadius: 8, headAccessory: 'none', shoulderBar: true, showHpBarWhenDamaged: true,
    },
    spawn: { cost: 6.5, minMinutes: 1.9, maxActive: 2, baseWeight: 1.05, weightRampPerMin: 0.35, weightRampDelayMin: 2, weightRampCap: 0.9 },
    death: { preferredKind: 'shatter', baseDuration: 0.75 }, loot: { xpValue: 10 },
  },
  monk: {
    id: 'monk', name: 'Gravity Monk', maxHp: 86, speed: 112, radius: 18, damage: 34, displacementResist: 0.55,
    movement: { kind: 'skirmish', preferredRange: 310 },
    attack: {
      kind: 'vortex', triggerRange: 455, windup: 2.6, radius: 102, fieldRadius: 236, pull: 1260,
      recover: 0.8, cooldown: 4,
    },
    appearance: {
      bodyColor: 0x111733, accentColor: 0x9374ff, outlineColor: 0xd7ceff, heightScale: 1.17,
      widthScale: 1.05, strokeWidth: 4.8, headRadius: 8, headAccessory: 'none',
    },
    spawn: { cost: 6, minMinutes: 2.25, maxActive: 1, baseWeight: 1.2, weightRampPerMin: 0.35, weightRampDelayMin: 2.25, weightRampCap: 1 },
    death: { preferredKind: 'shatter', baseDuration: 0.74 }, loot: { xpValue: 9 },
  },
  summoner: {
    id: 'summoner', name: 'Void Summoner', maxHp: 98, speed: 108, radius: 19, damage: 16, displacementResist: 0.35,
    movement: { kind: 'skirmish', preferredRange: 370 },
    attack: {
      kind: 'summon', triggerRange: 540, windup: 1.05, recover: 0.5, cooldown: 4.8,
      radius: 160, summonCount: 3, summonArchetype: 'swarmer', summonAltArchetype: 'striker',
      summonMaxActive: 6, summonRadius: 95,
    },
    appearance: {
      bodyColor: 0x1f1233, accentColor: 0xc084fc, outlineColor: 0xe9d5ff, heightScale: 1.2,
      widthScale: 1.08, strokeWidth: 4.8, headRadius: 8, headAccessory: 'crown',
    },
    spawn: { cost: 8.5, minMinutes: 2.5, maxActive: 2, baseWeight: 0.9, weightRampPerMin: 0.32, weightRampDelayMin: 2.5, weightRampCap: 0.8 },
    death: { preferredKind: 'shatter', baseDuration: 0.75 }, loot: { xpValue: 14 },
  },
  nullifier: {
    id: 'nullifier', name: 'Nullifier', maxHp: 118, speed: 106, radius: 20, damage: 18, displacementResist: 0.4,
    movement: { kind: 'skirmish', preferredRange: 400 },
    attack: {
      kind: 'null_field', triggerRange: 560, windup: 0.85, recover: 0.55, cooldown: 5.4,
      radius: 195, fieldDuration: 5.5,
    },
    appearance: {
      bodyColor: 0x100e24, accentColor: 0x8b5cf6, outlineColor: 0xd8b4fe, heightScale: 1.24,
      widthScale: 0.96, strokeWidth: 4.6, headRadius: 7.5, headAccessory: 'null_ring',
    },
    spawn: { cost: 8, minMinutes: 3.2, maxActive: 1, baseWeight: 1, weightRampPerMin: 0.35, weightRampDelayMin: 3.2, weightRampCap: 0.8 },
    death: { preferredKind: 'shatter', baseDuration: 0.75 }, loot: { xpValue: 15 },
  },
  juggernaut: {
    id: 'juggernaut', name: 'Juggernaut', maxHp: 340, speed: 82, radius: 33, damage: 54, displacementResist: 0.95,
    movement: { kind: 'chase' },
    attack: {
      kind: 'charge', triggerRange: 440, minTriggerRange: 130, windup: 0.95, duration: 0.86,
      speedMult: 5.2, radius: 165, recover: 0.78, cooldown: 4.6,
    },
    appearance: {
      bodyColor: 0x241c1c, accentColor: 0xff7a45, outlineColor: 0xffd0b0, heightScale: 1.55,
      widthScale: 1.68, strokeWidth: 8, headRadius: 10.5, headAccessory: 'ram_horns',
      shoulderBar: true, showHpBarWhenDamaged: true,
    },
    spawn: { cost: 11, minMinutes: 3.8, maxActive: 2, baseWeight: 0.85, weightRampPerMin: 0.28, weightRampDelayMin: 3.8, weightRampCap: 0.7 },
    death: { preferredKind: 'shatter', baseDuration: 0.8 }, loot: { xpValue: 20 },
  },
} as const satisfies Record<string, EnemyArchetype>;

export const ENEMY_LIST: EnemyArchetype[] = Object.values(ENEMY_ARCHETYPES);

export const BOSS_LIST: readonly EnemyArchetype[] = [
  {
    ...ENEMY_ARCHETYPES.brute,
    id: 'iron_magistrate',
    name: 'Iron Magistrate',
    maxHp: 650,
    speed: 138,
    radius: 36,
    damage: 46,
    displacementResist: 0.9,
    appearance: {
      bodyColor: 0x2e1913, accentColor: 0xfb923c, outlineColor: 0xfed7aa,
      heightScale: 1.85, widthScale: 1.62, strokeWidth: 8, headRadius: 11,
      headAccessory: 'visor', shoulderBar: true, showHpBarWhenDamaged: true,
    },
    loot: { xpValue: 75 },
    boss: {
      earliestSeconds: 150, playerLevel: 6, fallbackSeconds: 195,
      phases: [
        { name: 'Judgment', healthThreshold: 1, attacks: [
          { kind: 'dash', windup: 0.8, cooldown: 1.3, recover: 0.55, duration: 0.48, speedMult: 4.3, triggerRange: 350 },
          { kind: 'slam', radius: 163, windup: 0.98, cooldown: 1.25, recover: 0.72, triggerRange: 235 },
        ] },
        { name: 'Fault Line', healthThreshold: 0.65, attacks: [
          { kind: 'hazard', radius: 70, windup: 1.02, cooldown: 1.35, triggerRange: 520,
            hazardCount: 5, hazardSpacing: 99, hazardStagger: 0.13 },
          { kind: 'dash', windup: 0.68, cooldown: 0.95, recover: 0.4, duration: 0.48, speedMult: 4.65, triggerRange: 385 },
          { kind: 'slam', radius: 185, windup: 0.88, cooldown: 1.1, recover: 0.65, triggerRange: 265 },
        ] },
        { name: 'Break the Ground', healthThreshold: 0.30, attacks: [
          { kind: 'hazard', radius: 78, windup: 0.9, cooldown: 0.65, triggerRange: 580,
            hazardCount: 5, hazardSpacing: 108, hazardStagger: 0.1 },
          { kind: 'dash', windup: 0.6, cooldown: 0.68, recover: 0.34, duration: 0.5, speedMult: 4.8, triggerRange: 420 },
          { kind: 'slam', radius: 213, windup: 0.83, cooldown: 0.85, recover: 0.54, triggerRange: 290 },
        ] },
      ],
    },
  },
  {
    ...ENEMY_ARCHETYPES.fanweaver,
    id: 'storm_regent',
    name: 'Storm Regent',
    maxHp: 790,
    speed: 147,
    radius: 32,
    damage: 44,
    displacementResist: 0.9,
    movement: { kind: 'skirmish', preferredRange: 290 },
    appearance: {
      bodyColor: 0x16152d, accentColor: 0xa78bfa, outlineColor: 0xe9d5ff,
      heightScale: 1.76, widthScale: 1.4, strokeWidth: 7, headRadius: 10,
      headAccessory: 'halo', shoulderBar: true, showHpBarWhenDamaged: true,
    },
    loot: { xpValue: 130 },
    boss: {
      earliestSeconds: 330, playerLevel: 10, fallbackSeconds: 390,
      phases: [
        { name: 'Gathering Storm', healthThreshold: 1, attacks: [
          { kind: 'ranged', windup: 0.92, cooldown: 1.35, projectileSpeed: 325,
            projectileDamage: 24, projectileCount: 5, spread: 0.27 },
          { kind: 'hazard', radius: 94, windup: 0.98, cooldown: 1.4, triggerRange: 540 },
        ] },
        { name: 'Thunderhead', healthThreshold: 0.65, attacks: [
          { kind: 'ranged', windup: 0.86, cooldown: 1.25, projectileSpeed: 284,
            projectileDamage: 26, projectileCount: 12, spread: Math.PI * 2 / 12 },
          { kind: 'hazard', radius: 83, windup: 0.96, cooldown: 0.88, triggerRange: 540,
            hazardCount: 3, hazardSpacing: 117, hazardStagger: 0.28 },
        ] },
        { name: 'Eye of the Storm', healthThreshold: 0.28, attacks: [
          { kind: 'hazard', radius: 85, windup: 0.85, cooldown: 0.66, triggerRange: 600,
            hazardCount: 5, hazardSpacing: 106, hazardStagger: 0.18 },
          { kind: 'ranged', windup: 0.78, cooldown: 0.82, projectileSpeed: 315,
            projectileDamage: 28, projectileCount: 16, spread: Math.PI * 2 / 16 },
          { kind: 'ranged', windup: 0.68, cooldown: 0.76, projectileSpeed: 390,
            projectileDamage: 28, projectileCount: 7, spread: 0.21 },
        ] },
      ],
    },
  },
];

const ARCHETYPE_LOOKUP: Record<string, EnemyArchetype> = { ...ENEMY_ARCHETYPES };
for (const boss of BOSS_LIST) ARCHETYPE_LOOKUP[boss.id] = boss;

/** Minutes after which an elite can roll a second affix (Greater Elite). */
export const GREATER_ELITE_MIN_MINUTES = 4;

export const ELITE_MODIFIERS: Record<Exclude<EliteModifierId, 'none'>, EliteModifierConfig> = {
  armored: {
    id: 'armored',
    name: 'Armored',
    hpMult: 3.2,
    speedMult: 0.95,
    scaleMult: 1.3,
    damageMult: 1.45,
    xpMult: 4,
    armorDamageReduction: 0.3,
    explosionRadius: 0,
    explosionDamage: 0,
    ringColor: 0xfbbf24,
    minMinutes: 0,
    weight: 1,
  },
  explosive: {
    id: 'explosive',
    name: 'Explosive',
    hpMult: 2.8,
    speedMult: 1.1,
    scaleMult: 1.3,
    damageMult: 1.4,
    xpMult: 4,
    armorDamageReduction: 0,
    explosionRadius: 155,
    explosionDamage: 62,
    ringColor: 0xf97316,
    minMinutes: 0,
    weight: 1,
  },
  warded: {
    id: 'warded', name: 'Warded',
    hpMult: 2.3, speedMult: 1, scaleMult: 1.25, damageMult: 1.35, xpMult: 4,
    armorDamageReduction: 0, guard: { reduction: 0.65, duration: 2.7, opening: 1.2 },
    explosionRadius: 0, explosionDamage: 0,
    ringColor: 0x5eead4,
    minMinutes: 0, weight: 1,
  },
  stormbound: {
    id: 'stormbound', name: 'Stormbound',
    hpMult: 2.4, speedMult: 1.05, scaleMult: 1.2, damageMult: 1.35, xpMult: 4,
    armorDamageReduction: 0, explosionRadius: 0, explosionDamage: 0, ringColor: 0xa78bfa,
    minMinutes: 0.3, weight: 1,
    storm: { cooldown: 4, windup: 0.85, radius: 86, damage: 36 },
  },
  frenzied: {
    id: 'frenzied', name: 'Frenzied',
    hpMult: 2.5, speedMult: 1.05, scaleMult: 1.2, damageMult: 1.4, xpMult: 4,
    armorDamageReduction: 0, explosionRadius: 0, explosionDamage: 0, ringColor: 0xff3b5c,
    minMinutes: 0.6, weight: 1,
    frenzy: { threshold: 0.5, speedMult: 1.45, haste: 1.35 },
  },
  warbanner: {
    id: 'warbanner', name: 'Warbanner',
    hpMult: 2.6, speedMult: 1, scaleMult: 1.25, damageMult: 1.3, xpMult: 4,
    armorDamageReduction: 0, explosionRadius: 0, explosionDamage: 0, ringColor: 0xfb923c,
    minMinutes: 1.2, weight: 0.9,
    banner: { cooldown: 4.6, radius: 290, duration: 3.2 },
  },
  volatile: {
    id: 'volatile', name: 'Volatile',
    hpMult: 2.6, speedMult: 1.05, scaleMult: 1.2, damageMult: 1.35, xpMult: 4,
    armorDamageReduction: 0, explosionRadius: 0, explosionDamage: 0, ringColor: 0xf43f5e,
    minMinutes: 1.5, weight: 0.9,
    volatile: { hits: 10, radius: 152, damage: 48, windup: 0.55 },
  },
  chilling: {
    id: 'chilling', name: 'Chilling',
    hpMult: 2.4, speedMult: 1, scaleMult: 1.2, damageMult: 1.35, xpMult: 4,
    armorDamageReduction: 0, explosionRadius: 0, explosionDamage: 0, ringColor: 0x67e8f9,
    minMinutes: 2, weight: 0.9,
    chill: { cooldown: 5.2, windup: 0.82, radius: 136, damage: 24, slowDuration: 2.2 },
  },
  mitotic: {
    id: 'mitotic', name: 'Mitotic',
    hpMult: 2.5, speedMult: 1, scaleMult: 1.2, damageMult: 1.3, xpMult: 4,
    armorDamageReduction: 0, explosionRadius: 0, explosionDamage: 0, ringColor: 0x34d399,
    minMinutes: 2.5, weight: 0.8,
    mitotic: { clones: 2, hpMult: 0.35, scaleMult: 0.7, speedMult: 1.1 },
  },
};

const ELITE_MODIFIER_LIST: Exclude<EliteModifierId, 'none'>[] = Object.keys(ELITE_MODIFIERS) as Exclude<EliteModifierId, 'none'>[];
const ELITE_UNLOCKED_BUF: Exclude<EliteModifierId, 'none'>[] = [];
const ELITE_WEIGHT_BUF: number[] = [];

/** Weighted roll of one elite affix among those unlocked at `minutes`; optionally excludes one already chosen. */
export function rollEliteModifier(minutes: number, exclude: EliteModifierId = 'none', rng: () => number = Math.random): EliteModifierId {
  ELITE_UNLOCKED_BUF.length = 0;
  ELITE_WEIGHT_BUF.length = 0;
  let total = 0;
  for (let i = 0; i < ELITE_MODIFIER_LIST.length; i++) {
    const id = ELITE_MODIFIER_LIST[i]!;
    if (id === exclude) continue;
    const cfg = ELITE_MODIFIERS[id];
    if (minutes < (cfg.minMinutes ?? 0)) continue;
    const w = cfg.weight ?? 1;
    ELITE_UNLOCKED_BUF.push(id);
    ELITE_WEIGHT_BUF.push(w);
    total += w;
  }
  if (ELITE_UNLOCKED_BUF.length === 0) return 'armored';
  let r = rng() * total;
  for (let i = 0; i < ELITE_UNLOCKED_BUF.length; i++) {
    r -= ELITE_WEIGHT_BUF[i]!;
    if (r <= 0) return ELITE_UNLOCKED_BUF[i]!;
  }
  return ELITE_UNLOCKED_BUF[ELITE_UNLOCKED_BUF.length - 1]!;
}

/** Greater Elites from minute 4 gain a second distinct affix with a rising chance. */
export function rollEliteAffixes(minutes: number, rng: () => number = Math.random): { primary: EliteModifierId; secondary: EliteModifierId } {
  const primary = rollEliteModifier(minutes, 'none', rng);
  if (minutes < GREATER_ELITE_MIN_MINUTES) return { primary, secondary: 'none' };
  const chance = Math.min(0.85, 0.45 + (minutes - GREATER_ELITE_MIN_MINUTES) * 0.09);
  if (rng() >= chance) return { primary, secondary: 'none' };
  return { primary, secondary: rollEliteModifier(minutes, primary, rng) };
}

export function orbitAngle(index: number, count: number, attackIndex: number): number {
  return index * Math.PI * 2 / count + attackIndex * 0.55;
}

/** Arena inset (world units from the wall) applied to Summoner portal spawns. */
export const SUMMON_SPAWN_PAD = 56;

/** World distance from the Summoner at which every portal minion materializes. */
export function summonSpawnDistance(attack: EnemyAttackBehavior): number {
  return attack.summonRadius ?? 95;
}

/**
 * Angle of the i-th Summoner portal. Shared by the simulation (actual spawn points)
 * and the renderer (windup portal indicators) so the telegraph always previews the
 * real arrival positions. The denominator is the full summon count, not the
 * cap-limited subset, so a portal's position never shifts as the cap frees up.
 */
export function summonPortalAngle(
  enemyId: number, attackIndex: number, index: number, count: number,
): number {
  return (index / Math.max(1, count)) * Math.PI * 2 + enemyId * 0.83 + attackIndex * 1.1;
}

/** World-space offset of the i-th portal from its Summoner; writes into `out` (zero alloc). */
export function summonSpawnOffset(
  attack: EnemyAttackBehavior,
  enemyId: number, attackIndex: number, index: number, count: number,
  out: { dx: number; dy: number },
): void {
  const ang = summonPortalAngle(enemyId, attackIndex, index, count);
  const dist = summonSpawnDistance(attack);
  out.dx = Math.cos(ang) * dist;
  out.dy = Math.sin(ang) * dist;
}

export function getEnemyArchetype(id: string): EnemyArchetype {
  return ARCHETYPE_LOOKUP[id] ?? ENEMY_ARCHETYPES.swarmer;
}

export function getEnemyAttack(
  archetype: EnemyArchetype, phase: number, attackIndex: number,
) {
  const attacks = archetype.boss?.phases[phase]?.attacks;
  return attacks?.[attackIndex % attacks.length] ?? archetype.attack;
}
