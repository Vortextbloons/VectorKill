import type { EliteModifierConfig, EliteModifierId, EnemyArchetype } from './types';

export const ENEMY_ARCHETYPES = {
  swarmer: {
    id: 'swarmer',
    name: 'Swarmer',
    maxHp: 22,
    speed: 152,
    radius: 15,
    damage: 16,
    displacementResist: 0,
    movement: { kind: 'chase' },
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
    maxHp: 46,
    speed: 170,
    radius: 18,
    damage: 26,
    displacementResist: 0.3,
    movement: { kind: 'chase' },
    attack: {
      kind: 'dash',
      cooldown: 2.9,
      windup: 0.42,
      duration: 0.28,
      speedMult: 2.75,
      triggerRange: 290,
      minTriggerRange: 60,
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
    maxHp: 38,
    speed: 122,
    radius: 17,
    damage: 18,
    displacementResist: 0.2,
    movement: {
      kind: 'skirmish',
      preferredRange: 310,
    },
    attack: {
      kind: 'ranged',
      cooldown: 3.1,
      windup: 0.72,
      triggerRange: 540,
      projectileSpeed: 330,
      projectileDamage: 24,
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
    maxHp: 145,
    speed: 96,
    radius: 28,
    damage: 44,
    displacementResist: 0.68,
    movement: { kind: 'chase' },
    attack: {
      kind: 'slam',
      cooldown: 3.4,
      windup: 0.92,
      recover: 0.48,
      radius: 128,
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
    displacementResist: 0.28,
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
    displacementResist: 0.88,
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

export const ELITE_MODIFIERS: Record<Exclude<EliteModifierId, 'none'>, EliteModifierConfig> = {
  armored: {
    id: 'armored',
    name: 'Armored',
    hpMult: 3.9,
    speedMult: 0.95,
    scaleMult: 1.32,
    damageMult: 1.5,
    xpMult: 4,
    armorDamageReduction: 0.35,
    explosionRadius: 0,
    explosionDamage: 0,
    ringColor: 0xfbbf24,
  },
  explosive: {
    id: 'explosive',
    name: 'Explosive',
    hpMult: 3.2,
    speedMult: 1.08,
    scaleMult: 1.28,
    damageMult: 1.45,
    xpMult: 4,
    armorDamageReduction: 0,
    explosionRadius: 155,
    explosionDamage: 62,
    ringColor: 0xf97316,
  },
  warded: {
    id: 'warded', name: 'Warded',
    hpMult: 2.3, speedMult: 1, scaleMult: 1.23, damageMult: 1.35, xpMult: 4,
    armorDamageReduction: 0, guard: { reduction: 0.65, duration: 2.7, opening: 1.2 },
    explosionRadius: 0, explosionDamage: 0,
    ringColor: 0x5eead4,
  },
  stormbound: {
    id: 'stormbound', name: 'Stormbound',
    hpMult: 2.75, speedMult: 1.06, scaleMult: 1.22, damageMult: 1.35, xpMult: 4,
    armorDamageReduction: 0, explosionRadius: 0, explosionDamage: 0, ringColor: 0xa78bfa,
    storm: { cooldown: 4.25, windup: 0.91, radius: 82, damage: 36 },
  },
};

export const ELITE_ROTATION = [
  { modifier: 'warded', archetypes: ['swarmer', 'lancer'] },
  { modifier: 'explosive', archetypes: ['striker', 'brute'] },
  { modifier: 'stormbound', archetypes: ['acolyte', 'fanweaver'] },
  { modifier: 'armored', archetypes: ['striker', 'brute'] },
] as const;

export function getEnemyArchetype(id: string): EnemyArchetype {
  return ARCHETYPE_LOOKUP[id] ?? ENEMY_ARCHETYPES.swarmer;
}

export function getEnemyAttack(
  archetype: EnemyArchetype, phase: number, attackIndex: number,
) {
  const attacks = archetype.boss?.phases[phase]?.attacks;
  return attacks?.[attackIndex % attacks.length] ?? archetype.attack;
}
