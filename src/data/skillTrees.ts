import type { AbilityParams, PassiveParams, WeaponStats } from './types';

export type SkillNodeShape = 'origin' | 'minor' | 'major' | 'keystone';

export interface SkillNodeConfig {
  id: string;
  characterId: string;
  branchId: string;
  tier: 0 | 1 | 2 | 3;
  name: string;
  description: string;
  shape: SkillNodeShape;
  isKeystone: boolean;
  maxRank: number;
  prereqIds: string[];
  prereqMode: 'any' | 'all';
  /** Normalized canvas coordinates in a 1000 x 600 skill graph */
  x: number;
  y: number;
  accentHex: string;
  formatRank?: (rank: number) => string;
  modifyStatsFlat?: (stats: WeaponStats, rank: number) => void;
  modifyStatsMult?: (stats: WeaponStats, rank: number) => void;
  modifyAbility?: (abilityId: string, params: AbilityParams, rank: number) => void;
  modifyPassive?: (params: PassiveParams, rank: number) => void;
}

export interface SkillBranchConfig {
  id: string;
  name: string;
  slotLabel: string;
  accentHex: string;
  nodes: SkillNodeConfig[];
}

export interface SkillTreeConfig {
  characterId: string;
  name: string;
  originName: string;
  originX: number;
  originY: number;
  branches: SkillBranchConfig[];
}

const pct = (v: number): string => `${Math.round(v * 100)}%`;

export const SKILL_TREES: Record<string, SkillTreeConfig> = {
  kensei: {
    characterId: 'kensei',
    name: 'Ronin Mastery',
    originName: 'Ronin Core',
    originX: 500,
    originY: 66,
    branches: [
      // ---- PATH 1: MAIN WEAPON ----
      {
        id: 'weapon',
        name: 'Kinetic Slash',
        slotLabel: 'WEAPON',
        accentHex: '#38bdf8',
        nodes: [
          {
            id: 'k_wpn_1',
            characterId: 'kensei',
            branchId: 'weapon',
            tier: 0,
            name: 'Keen Edge',
            description: 'Boosts slash damage and pierce.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 135,
            y: 175,
            accentHex: '#38bdf8',
            formatRank: (r) => `+${pct(0.1 * r)} damage, +${Math.floor(r / 2)} pierce`,
            modifyStatsFlat: (s, r) => {
              s.pierce += Math.floor(r / 2);
            },
            modifyStatsMult: (s, r) => {
              s.damage *= 1 + 0.1 * r;
            },
          },
          {
            id: 'k_wpn_2a',
            characterId: 'kensei',
            branchId: 'weapon',
            tier: 1,
            name: 'Swift Draw',
            description: 'Swings your katana faster.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 3,
            prereqIds: ['k_wpn_1'],
            prereqMode: 'any',
            x: 82,
            y: 300,
            accentHex: '#38bdf8',
            formatRank: (r) => `+${pct(0.08 * r)} attack speed`,
            modifyStatsMult: (s, r) => {
              s.cooldown /= 1 + 0.08 * r;
            },
          },
          {
            id: 'k_wpn_2b',
            characterId: 'kensei',
            branchId: 'weapon',
            tier: 1,
            name: 'Wide Crescent',
            description: 'Makes every slash wave larger and slightly widens Tempest Draw.',
            shape: 'major',
            isKeystone: false,
            maxRank: 3,
            prereqIds: ['k_wpn_1'],
            prereqMode: 'any',
            x: 188,
            y: 300,
            accentHex: '#38bdf8',
            formatRank: (r) => `+${pct(0.1 * r)} slash size, +${pct(0.06 * r)} Tempest radius`,
            modifyStatsMult: (s, r) => {
              s.area *= 1 + 0.1 * r;
              s.knockbackXY *= 1 + 0.08 * r;
            },
            modifyAbility: (id, params, r) => {
              if (id === 'tempest_draw') params.radiusMult *= 1 + 0.06 * r;
            },
          },
          {
            id: 'k_wpn_3',
            characterId: 'kensei',
            branchId: 'weapon',
            tier: 2,
            name: 'Twin Crescent',
            description: 'Fires extra crescent waves with every swing.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_wpn_2a', 'k_wpn_2b'],
            prereqMode: 'any',
            x: 135,
            y: 422,
            accentHex: '#38bdf8',
            formatRank: (r) => `+${r} extra slash wave${r === 1 ? '' : 's'}`,
            modifyStatsFlat: (s, r) => {
              s.projectileCount += r;
            },
          },
          {
            id: 'k_wpn_key',
            characterId: 'kensei',
            branchId: 'weapon',
            tier: 3,
            name: 'Sovereign Blade',
            description: 'Keystone: Heavy crit boost and faster katana swings.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['k_wpn_3'],
            prereqMode: 'any',
            x: 135,
            y: 530,
            accentHex: '#38bdf8',
            formatRank: () => `+12% crit chance, +25% crit dmg, +14% atk speed`,
            modifyStatsFlat: (s) => {
              s.critChance += 0.12;
              s.critMultiplier += 0.25;
            },
            modifyStatsMult: (s) => {
              s.cooldown /= 1.14;
            },
          },
        ],
      },
      // ---- PATH 2: PASSIVE (MOMENTUM) ----
      {
        id: 'passive',
        name: 'Momentum',
        slotLabel: 'PASSIVE',
        accentHex: '#a78bfa',
        nodes: [
          {
            id: 'k_pas_1',
            characterId: 'kensei',
            branchId: 'passive',
            tier: 0,
            name: 'Wind Footing',
            description: 'Builds Momentum faster and raises its speed bonus.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 378,
            y: 175,
            accentHex: '#a78bfa',
            formatRank: (r) => `-${pct(0.1 * r)} ramp time, +${pct(0.04 * r)} max speed`,
            modifyPassive: (p, r) => {
              p.buildTime = Math.max(0.75, p.buildTime * (1 - 0.1 * r));
              p.maxSpeedBonus += 0.04 * r;
            },
          },
          {
            id: 'k_pas_2a',
            characterId: 'kensei',
            branchId: 'passive',
            tier: 1,
            name: 'Kill Surge',
            description: 'Kills refill your Momentum meter.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 3,
            prereqIds: ['k_pas_1'],
            prereqMode: 'any',
            x: 325,
            y: 300,
            accentHex: '#a78bfa',
            formatRank: (r) => `+${pct(0.06 * r)} Momentum per kill`,
            modifyPassive: (p, r) => {
              p.momentumOnKill += 0.06 * r;
            },
          },
          {
            id: 'k_pas_2b',
            characterId: 'kensei',
            branchId: 'passive',
            tier: 1,
            name: 'Flow Power',
            description: 'Increases the attack speed and crit bonus from Momentum.',
            shape: 'major',
            isKeystone: false,
            maxRank: 3,
            prereqIds: ['k_pas_1'],
            prereqMode: 'any',
            x: 431,
            y: 300,
            accentHex: '#a78bfa',
            formatRank: (r) => `+${pct(0.08 * r)} max atk speed, +${pct(0.04 * r)} max crit`,
            modifyPassive: (p, r) => {
              p.maxAttackRateBonus += 0.08 * r;
              p.maxCritBonus += 0.04 * r;
            },
          },
          {
            id: 'k_pas_3',
            characterId: 'kensei',
            branchId: 'passive',
            tier: 2,
            name: 'Flow Edge',
            description: 'Full Momentum (Flow State) grants bonus weapon damage.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_pas_2a', 'k_pas_2b'],
            prereqMode: 'any',
            x: 378,
            y: 422,
            accentHex: '#a78bfa',
            formatRank: (r) => `+${pct(0.15 * r)} damage during Flow State`,
            modifyPassive: (p, r) => {
              p.overdriveDamageBonus += 0.15 * r;
            },
          },
          {
            id: 'k_pas_key',
            characterId: 'kensei',
            branchId: 'passive',
            tier: 3,
            name: 'Endless Flow',
            description: 'Keystone: Flow State lasts 4 seconds after stopping and recharges abilities faster.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['k_pas_3'],
            prereqMode: 'any',
            x: 378,
            y: 530,
            accentHex: '#a78bfa',
            formatRank: () => `4s Flow linger, +25% ability recharge in Flow`,
            modifyPassive: (p) => {
              p.overdriveSustainDuration = Math.max(p.overdriveSustainDuration, 4.0);
              p.overdriveAbilityCdRate += 0.25;
            },
          },
        ],
      },
      // ---- PATH 3: ABILITY 1 (SPACE — GALE STEP) ----
      {
        id: 'ability1',
        name: 'Gale Step',
        slotLabel: 'SPACE',
        accentHex: '#22d3ee',
        nodes: [
          {
            id: 'k_ab1_1',
            characterId: 'kensei',
            branchId: 'ability1',
            tier: 0,
            name: 'Long Stride',
            description: 'Dashes farther and slices harder along the path.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 622,
            y: 175,
            accentHex: '#22d3ee',
            formatRank: (r) => `+${pct(0.08 * r)} distance, +${pct(0.14 * r)} dash dmg`,
            modifyAbility: (id, params, r) => {
              if (id === 'gale_step') {
                params.dashDistanceMult *= 1 + 0.08 * r;
                params.dashDamageMult *= 1 + 0.14 * r;
              }
            },
          },
          {
            id: 'k_ab1_2a',
            characterId: 'kensei',
            branchId: 'ability1',
            tier: 1,
            name: 'Extra Wind',
            description: 'Grants an extra Gale Step charge.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_ab1_1'],
            prereqMode: 'any',
            x: 569,
            y: 300,
            accentHex: '#22d3ee',
            formatRank: (r) => `+${r} max dash charge${r === 1 ? '' : 's'}`,
            modifyAbility: (id, params, r) => {
              if (id === 'gale_step') {
                params.maxChargesBonus += r;
              }
            },
          },
          {
            id: 'k_ab1_2b',
            characterId: 'kensei',
            branchId: 'ability1',
            tier: 1,
            name: 'Cyclone Wake',
            description: 'Makes the finish explosion wider and stronger.',
            shape: 'major',
            isKeystone: false,
            maxRank: 3,
            prereqIds: ['k_ab1_1'],
            prereqMode: 'any',
            x: 675,
            y: 300,
            accentHex: '#22d3ee',
            formatRank: (r) => `+${24 * r}px blast size, +${pct(0.24 * r)} blast dmg`,
            modifyAbility: (id, params, r) => {
              if (id === 'gale_step') {
                params.dashFinishBurstRadius += 24 * r;
                params.dashFinishBurstDamageMult *= 1 + 0.24 * r;
              }
            },
          },
          {
            id: 'k_ab1_3',
            characterId: 'kensei',
            branchId: 'ability1',
            tier: 2,
            name: 'Slipstream Cut',
            description: 'Faster Gale Step recharge, plus a global speed and attack boost.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_ab1_2a', 'k_ab1_2b'],
            prereqMode: 'any',
            x: 622,
            y: 422,
            accentHex: '#22d3ee',
            formatRank: (r) => `-${pct(1 - Math.pow(0.88, r))} dash CD, +${pct(0.05 * r)} move & atk speed`,
            modifyStatsMult: (s, r) => {
              s.moveSpeedMult *= 1 + 0.05 * r;
              s.cooldown /= 1 + 0.05 * r;
            },
            modifyAbility: (id, params, r) => {
              if (id === 'gale_step') {
                params.cooldownMult *= Math.pow(0.88, r);
                params.dashMomentumGain += 0.1 * r;
              }
            },
          },
          {
            id: 'k_ab1_key',
            characterId: 'kensei',
            branchId: 'ability1',
            tier: 3,
            name: 'Wind Phantom',
            description: 'Keystone: Dash leaves an echoing wind-slash wake and blasts even harder.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['k_ab1_3'],
            prereqMode: 'any',
            x: 622,
            y: 530,
            accentHex: '#22d3ee',
            formatRank: () => `Echo slash wake, +35% finish blast dmg`,
            modifyAbility: (id, params) => {
              if (id === 'gale_step') {
                params.dashWakeEcho = true;
                params.dashFinishBurstDamageMult *= 1.35;
              }
            },
          },
        ],
      },
      // ---- PATH 4: ABILITY 2 (E — TEMPEST DRAW) ----
      {
        id: 'ability2',
        name: 'Tempest Draw',
        slotLabel: 'E',
        accentHex: '#f43f5e',
        nodes: [
          {
            id: 'k_ab2_1',
            characterId: 'kensei',
            branchId: 'ability2',
            tier: 0,
            name: 'Iron Draw',
            description: 'Expands the ring slash radius and damage.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 865,
            y: 175,
            accentHex: '#f43f5e',
            formatRank: (r) => `+${pct(0.1 * r)} radius, +${pct(0.12 * r)} ring dmg`,
            modifyAbility: (id, params, r) => {
              if (id === 'tempest_draw') {
                params.radiusMult *= 1 + 0.1 * r;
                params.damageMult *= 1 + 0.12 * r;
              }
            },
          },
          {
            id: 'k_ab2_2a',
            characterId: 'kensei',
            branchId: 'ability2',
            tier: 1,
            name: 'Quick Sheathe',
            description: 'Reduces Tempest Draw cooldown and trims all ability cooldowns slightly.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 3,
            prereqIds: ['k_ab2_1'],
            prereqMode: 'any',
            x: 812,
            y: 300,
            accentHex: '#f43f5e',
            formatRank: (r) => `-${pct(1 - Math.pow(0.9, r))} Tempest CD, -${pct(1 - Math.pow(0.96, r))} all CDs`,
            modifyStatsMult: (s, r) => {
              s.abilityCooldownMult *= Math.pow(0.96, r);
            },
            modifyAbility: (id, params, r) => {
              if (id === 'tempest_draw') {
                params.cooldownMult *= Math.pow(0.9, r);
              }
            },
          },
          {
            id: 'k_ab2_2b',
            characterId: 'kensei',
            branchId: 'ability2',
            tier: 1,
            name: 'Blood Drain',
            description: 'Tempest kills restore health, and you gain extra max HP.',
            shape: 'major',
            isKeystone: false,
            maxRank: 3,
            prereqIds: ['k_ab2_1'],
            prereqMode: 'any',
            x: 918,
            y: 300,
            accentHex: '#f43f5e',
            formatRank: (r) => `+${2 * r} HP/kill, +${10 * r} max HP`,
            modifyStatsFlat: (s, r) => {
              s.maxHpBonus += 10 * r;
            },
            modifyAbility: (id, params, r) => {
              if (id === 'tempest_draw') {
                params.healPerKill += 2 * r;
                params.healCap = Math.max(params.healCap, 10 + 8 * r);
              }
            },
          },
          {
            id: 'k_ab2_3',
            characterId: 'kensei',
            branchId: 'ability2',
            tier: 2,
            name: 'Severing Ring',
            description: 'Massive damage boost to Tempest Draw.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_ab2_2a', 'k_ab2_2b'],
            prereqMode: 'any',
            x: 865,
            y: 422,
            accentHex: '#f43f5e',
            formatRank: (r) => `+${pct(0.22 * r)} ring dmg, +${pct(0.08 * r)} radius`,
            modifyAbility: (id, params, r) => {
              if (id === 'tempest_draw') {
                params.damageMult *= 1 + 0.22 * r;
                params.radiusMult *= 1 + 0.08 * r;
              }
            },
          },
          {
            id: 'k_ab2_key',
            characterId: 'kensei',
            branchId: 'ability2',
            tier: 3,
            name: 'Crimson Lotus',
            description: 'Keystone: Tempest Draw executes low-HP enemies and echoes a second ring.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['k_ab2_3'],
            prereqMode: 'any',
            x: 865,
            y: 530,
            accentHex: '#f43f5e',
            formatRank: () => `Executes below 24% HP + second ring`,
            modifyAbility: (id, params) => {
              if (id === 'tempest_draw') {
                params.executeThreshold = Math.max(params.executeThreshold, 0.24);
                params.tempestDoubleRing = true;
              }
            },
          },
        ],
      },
    ],
  },
  yumi: {
    characterId: 'yumi',
    name: 'Warden Mastery',
    originName: 'Warden Core',
    originX: 500,
    originY: 66,
    branches: [
      // ---- PATH 1: MAIN WEAPON ----
      {
        id: 'weapon',
        name: 'Spirit Bow',
        slotLabel: 'WEAPON',
        accentHex: '#34d399',
        nodes: [
          {
            id: 'y_wpn_1',
            characterId: 'yumi',
            branchId: 'weapon',
            tier: 0,
            name: 'Recurve Limb',
            description: 'Boosts arrow damage and flight speed.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 135,
            y: 175,
            accentHex: '#34d399',
            formatRank: (r) => `+${pct(0.1 * r)} damage, +${pct(0.08 * r)} arrow speed`,
            modifyStatsMult: (s, r) => {
              s.damage *= 1 + 0.1 * r;
              s.projectileSpeed *= 1 + 0.08 * r;
            },
          },
          {
            id: 'y_wpn_2a',
            characterId: 'yumi',
            branchId: 'weapon',
            tier: 1,
            name: 'Keen Tips',
            description: 'Higher critical chance and critical damage.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 3,
            prereqIds: ['y_wpn_1'],
            prereqMode: 'any',
            x: 82,
            y: 300,
            accentHex: '#34d399',
            formatRank: (r) => `+${pct(0.05 * r)} crit chance, +${pct(0.14 * r)} crit dmg`,
            modifyStatsFlat: (s, r) => {
              s.critChance += 0.05 * r;
              s.critMultiplier += 0.14 * r;
            },
          },
          {
            id: 'y_wpn_2b',
            characterId: 'yumi',
            branchId: 'weapon',
            tier: 1,
            name: 'Quick String',
            description: 'Draws arrows faster and shaves time off Piercing Dawn.',
            shape: 'major',
            isKeystone: false,
            maxRank: 3,
            prereqIds: ['y_wpn_1'],
            prereqMode: 'any',
            x: 188,
            y: 300,
            accentHex: '#34d399',
            formatRank: (r) => `+${pct(0.09 * r)} atk speed, -${(0.04 * r).toFixed(2)}s charge`,
            modifyStatsMult: (s, r) => {
              s.cooldown /= 1 + 0.09 * r;
            },
            modifyAbility: (id, params, r) => {
              if (id === 'piercing_dawn') {
                params.chargeDuration = Math.max(0.36, params.chargeDuration - 0.04 * r);
              }
            },
          },
          {
            id: 'y_wpn_3',
            characterId: 'yumi',
            branchId: 'weapon',
            tier: 2,
            name: 'Split String',
            description: 'Fires additional arrows with every shot.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_wpn_2a', 'y_wpn_2b'],
            prereqMode: 'any',
            x: 135,
            y: 422,
            accentHex: '#34d399',
            formatRank: (r) => `+${r} extra arrow${r === 1 ? '' : 's'}`,
            modifyStatsFlat: (s, r) => {
              s.projectileCount += r;
            },
          },
          {
            id: 'y_wpn_key',
            characterId: 'yumi',
            branchId: 'weapon',
            tier: 3,
            name: 'Horizon Piercer',
            description: 'Keystone: Arrows pierce more enemies and hit much harder.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['y_wpn_3'],
            prereqMode: 'any',
            x: 135,
            y: 530,
            accentHex: '#34d399',
            formatRank: () => `+2 pierce, +22% arrow damage`,
            modifyStatsFlat: (s) => {
              s.pierce += 2;
            },
            modifyStatsMult: (s) => {
              s.damage *= 1.22;
            },
          },
        ],
      },
      // ---- PATH 2: PASSIVE (KEEN SIGHT) ----
      {
        id: 'passive',
        name: 'Keen Sight',
        slotLabel: 'PASSIVE',
        accentHex: '#a78bfa',
        nodes: [
          {
            id: 'y_pas_1',
            characterId: 'yumi',
            branchId: 'passive',
            tier: 0,
            name: 'Hawk Eye',
            description: 'Longshot bonus triggers closer and hits harder.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 378,
            y: 175,
            accentHex: '#a78bfa',
            formatRank: (r) => `+${pct(0.12 * r)} longshot dmg, closer range`,
            modifyPassive: (p, r) => {
              p.longshotDamageBonus += 0.12 * r;
              p.longshotRange = Math.max(120, p.longshotRange - 15 * r);
            },
          },
          {
            id: 'y_pas_2a',
            characterId: 'yumi',
            branchId: 'passive',
            tier: 1,
            name: 'Still Mind',
            description: 'Standing still builds Focus and steadies your defenses.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 3,
            prereqIds: ['y_pas_1'],
            prereqMode: 'any',
            x: 325,
            y: 300,
            accentHex: '#a78bfa',
            formatRank: (r) => `+${pct(0.16 * r)} Focus/sec still, +${pct(0.04 * r)} armor`,
            modifyStatsFlat: (s, r) => {
              s.damageReduction += 0.04 * r;
            },
            modifyPassive: (p, r) => {
              p.standStillFocusRate += 0.16 * r;
            },
          },
          {
            id: 'y_pas_2b',
            characterId: 'yumi',
            branchId: 'passive',
            tier: 1,
            name: 'Steady Breath',
            description: 'Raises the attack speed and crit bonus granted by Focus.',
            shape: 'major',
            isKeystone: false,
            maxRank: 3,
            prereqIds: ['y_pas_1'],
            prereqMode: 'any',
            x: 431,
            y: 300,
            accentHex: '#a78bfa',
            formatRank: (r) => `+${pct(0.08 * r)} max atk speed, +${pct(0.04 * r)} max crit`,
            modifyPassive: (p, r) => {
              p.maxAttackRateBonus += 0.08 * r;
              p.maxCritBonus += 0.04 * r;
            },
          },
          {
            id: 'y_pas_3',
            characterId: 'yumi',
            branchId: 'passive',
            tier: 2,
            name: 'Deadeye Focus',
            description: 'Full Focus boosts all damage and crit damage.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_pas_2a', 'y_pas_2b'],
            prereqMode: 'any',
            x: 378,
            y: 422,
            accentHex: '#a78bfa',
            formatRank: (r) => `+${pct(0.15 * r)} damage & +${pct(0.18 * r)} crit dmg at full Focus`,
            modifyPassive: (p, r) => {
              p.overdriveDamageBonus += 0.15 * r;
              p.focusCritMultBonus += 0.18 * r;
            },
          },
          {
            id: 'y_pas_key',
            characterId: 'yumi',
            branchId: 'passive',
            tier: 3,
            name: 'Eagle Sovereign',
            description: 'Keystone: Kills refill Focus and full Focus lasts much longer.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['y_pas_3'],
            prereqMode: 'any',
            x: 378,
            y: 530,
            accentHex: '#a78bfa',
            formatRank: () => `+12% Focus/kill, 5s Focus linger`,
            modifyPassive: (p) => {
              p.momentumOnKill += 0.12;
              p.overdriveSustainDuration = Math.max(p.overdriveSustainDuration, 5.0);
            },
          },
        ],
      },
      // ---- PATH 3: ABILITY 1 (SPACE — PIERCING DAWN) ----
      {
        id: 'ability1',
        name: 'Piercing Dawn',
        slotLabel: 'SPACE',
        accentHex: '#2dd4bf',
        nodes: [
          {
            id: 'y_ab1_1',
            characterId: 'yumi',
            branchId: 'ability1',
            tier: 0,
            name: 'Steady Stance',
            description: 'Charges faster and increases Piercing Dawn damage.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 622,
            y: 175,
            accentHex: '#2dd4bf',
            formatRank: (r) => `-${(0.09 * r).toFixed(2)}s charge, +${pct(0.16 * r)} damage`,
            modifyAbility: (id, params, r) => {
              if (id === 'piercing_dawn') {
                params.chargeDuration = Math.max(0.36, params.chargeDuration - 0.09 * r);
                params.damageMult *= 1 + 0.16 * r;
              }
            },
          },
          {
            id: 'y_ab1_2a',
            characterId: 'yumi',
            branchId: 'ability1',
            tier: 1,
            name: 'Broad Lance',
            description: 'Makes the charged shot wider, faster, and pierce more.',
            shape: 'major',
            isKeystone: false,
            maxRank: 3,
            prereqIds: ['y_ab1_1'],
            prereqMode: 'any',
            x: 569,
            y: 300,
            accentHex: '#2dd4bf',
            formatRank: (r) => `+${10 * r}px width, +${4 * r} pierce, +${140 * r} speed`,
            modifyAbility: (id, params, r) => {
              if (id === 'piercing_dawn') {
                params.chargeArrowRadius += 10 * r;
                params.chargePierce += 4 * r;
                params.chargeArrowSpeed += 140 * r;
              }
            },
          },
          {
            id: 'y_ab1_2b',
            characterId: 'yumi',
            branchId: 'ability1',
            tier: 1,
            name: 'Solar Flare',
            description: 'Charged shot triggers an explosive shockwave on hits.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_ab1_1'],
            prereqMode: 'any',
            x: 675,
            y: 300,
            accentHex: '#2dd4bf',
            formatRank: (r) => `${64 + 48 * r}px blast shockwave`,
            modifyAbility: (id, params, r) => {
              if (id === 'piercing_dawn') {
                params.chargeExplosionRadius = Math.max(params.chargeExplosionRadius, 64 + 48 * r);
              }
            },
          },
          {
            id: 'y_ab1_3',
            characterId: 'yumi',
            branchId: 'ability1',
            tier: 2,
            name: 'Dawn Armor',
            description: 'More armor while charging, plus bonus max HP and crit chance.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_ab1_2a', 'y_ab1_2b'],
            prereqMode: 'any',
            x: 622,
            y: 422,
            accentHex: '#2dd4bf',
            formatRank: (r) => `+${pct(0.12 * r)} charge armor, +${12 * r} HP, +${pct(0.04 * r)} crit`,
            modifyStatsFlat: (s, r) => {
              s.maxHpBonus += 12 * r;
              s.critChance += 0.04 * r;
            },
            modifyAbility: (id, params, r) => {
              if (id === 'piercing_dawn') {
                params.chargeArmorBonus += 0.12 * r;
                params.cooldownMult *= Math.pow(0.88, r);
              }
            },
          },
          {
            id: 'y_ab1_key',
            characterId: 'yumi',
            branchId: 'ability1',
            tier: 3,
            name: 'Dawnbreaker',
            description: 'Keystone: Fires twin side lances alongside the main beam for massive damage.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['y_ab1_3'],
            prereqMode: 'any',
            x: 622,
            y: 530,
            accentHex: '#2dd4bf',
            formatRank: () => `+2 angled side lances, +45% dmg`,
            modifyAbility: (id, params) => {
              if (id === 'piercing_dawn') {
                params.chargeExtraSideArrows += 2;
                params.damageMult *= 1.45;
              }
            },
          },
        ],
      },
      // ---- PATH 4: ABILITY 2 (E — STARFALL VOLLEY) ----
      {
        id: 'ability2',
        name: 'Starfall Volley',
        slotLabel: 'E',
        accentHex: '#fbbf24',
        nodes: [
          {
            id: 'y_ab2_1',
            characterId: 'yumi',
            branchId: 'ability2',
            tier: 0,
            name: 'Wide Sky',
            description: 'Expands the arrow ring and drops more arrows.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 865,
            y: 175,
            accentHex: '#fbbf24',
            formatRank: (r) => `+${pct(0.1 * r)} radius, +${2 * r} arrows`,
            modifyAbility: (id, params, r) => {
              if (id === 'starfall_volley') {
                params.radiusMult *= 1 + 0.1 * r;
                params.arrowCount += 2 * r;
              }
            },
          },
          {
            id: 'y_ab2_2a',
            characterId: 'yumi',
            branchId: 'ability2',
            tier: 1,
            name: 'Swift Rain',
            description: 'Reduces Starfall Volley cooldown.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 3,
            prereqIds: ['y_ab2_1'],
            prereqMode: 'any',
            x: 812,
            y: 300,
            accentHex: '#fbbf24',
            formatRank: (r) => `-${pct(1 - Math.pow(0.9, r))} cooldown`,
            modifyAbility: (id, params, r) => {
              if (id === 'starfall_volley') {
                params.cooldownMult *= Math.pow(0.9, r);
              }
            },
          },
          {
            id: 'y_ab2_2b',
            characterId: 'yumi',
            branchId: 'ability2',
            tier: 1,
            name: 'Celestial Tips',
            description: 'Boosts every falling arrow’s damage.',
            shape: 'major',
            isKeystone: false,
            maxRank: 3,
            prereqIds: ['y_ab2_1'],
            prereqMode: 'any',
            x: 918,
            y: 300,
            accentHex: '#fbbf24',
            formatRank: (r) => `+${pct(0.18 * r)} arrow damage`,
            modifyAbility: (id, params, r) => {
              if (id === 'starfall_volley') {
                params.damageMult *= 1 + 0.18 * r;
              }
            },
          },
          {
            id: 'y_ab2_3',
            characterId: 'yumi',
            branchId: 'ability2',
            tier: 2,
            name: 'Frost Ring',
            description: 'Starfall arrows slow enemies and boost your overall crit damage.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_ab2_2a', 'y_ab2_2b'],
            prereqMode: 'any',
            x: 865,
            y: 422,
            accentHex: '#fbbf24',
            formatRank: (r) => `${(1.8 * r).toFixed(1)}s slow, +${pct(0.12 * r)} crit dmg`,
            modifyStatsFlat: (s, r) => {
              s.critMultiplier += 0.12 * r;
            },
            modifyAbility: (id, params, r) => {
              if (id === 'starfall_volley') {
                params.starfallSlowDuration = Math.max(params.starfallSlowDuration, 1.8 * r);
              }
            },
          },
          {
            id: 'y_ab2_key',
            characterId: 'yumi',
            branchId: 'ability2',
            tier: 3,
            name: 'Supernova Seal',
            description: 'Keystone: Final golden lance crashes dead-center in a huge blast.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['y_ab2_3'],
            prereqMode: 'any',
            x: 865,
            y: 530,
            accentHex: '#fbbf24',
            formatRank: () => `Massive golden supernova finale`,
            modifyAbility: (id, params) => {
              if (id === 'starfall_volley') {
                params.finalSupernova = true;
              }
            },
          },
        ],
      },
    ],
  },
};

export const ALL_SKILL_NODES: SkillNodeConfig[] = Object.values(SKILL_TREES).flatMap((t) =>
  t.branches.flatMap((b) => b.nodes),
);

export const SKILL_NODE_MAP: Record<string, SkillNodeConfig> = Object.fromEntries(
  ALL_SKILL_NODES.map((n) => [n.id, n]),
);

export function getSkillTreeForCharacter(characterId: string): SkillTreeConfig {
  return SKILL_TREES[characterId] ?? SKILL_TREES.kensei!;
}

export function getSkillNode(id: string): SkillNodeConfig | undefined {
  return SKILL_NODE_MAP[id];
}

export function getSkillRank(skillRanks: Readonly<Record<string, number>>, nodeId: string): number {
  return skillRanks[nodeId] ?? 0;
}

export function getTotalInvestedPoints(skillRanks: Readonly<Record<string, number>>): number {
  let total = 0;
  for (const key in skillRanks) {
    total += skillRanks[key] ?? 0;
  }
  return total;
}

export function canUnlockSkillNode(
  characterId: string,
  nodeId: string,
  skillRanks: Readonly<Record<string, number>>,
  skillPoints: number,
): boolean {
  if (skillPoints <= 0) return false;
  const node = SKILL_NODE_MAP[nodeId];
  if (!node || node.characterId !== characterId) return false;
  const curr = skillRanks[nodeId] ?? 0;
  if (curr >= node.maxRank) return false;

  if (node.prereqIds.length > 0) {
    if (node.prereqMode === 'all') {
      if (!node.prereqIds.every((pid) => (skillRanks[pid] ?? 0) > 0)) return false;
    } else {
      if (!node.prereqIds.some((pid) => (skillRanks[pid] ?? 0) > 0)) return false;
    }
  }
  return true;
}
