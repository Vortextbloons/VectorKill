import type { AbilityParams, PassiveParams, SkillMechanics, WeaponStats } from './types';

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
  modifyMechanics?: (mechanics: SkillMechanics, rank: number) => void;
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
      // ---- PATH 1: MAIN WEAPON (KINETIC SLASH) ----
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
            description: 'Sharpens your katana for stronger, wider base slashes.',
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
            name: 'Riposte Arc',
            description: 'Style: Slashes deflect & destroy enemy projectiles, triggering a burst of attack speed.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_wpn_1'],
            prereqMode: 'any',
            x: 82,
            y: 300,
            accentHex: '#38bdf8',
            formatRank: (r) => `Parry orbs + ${pct(0.12 * r)} attack speed`,
            modifyStatsMult: (s, r) => {
              s.cooldown /= 1 + 0.06 * r;
            },
            modifyMechanics: (m) => {
              m.riposteParry = true;
            },
          },
          {
            id: 'k_wpn_2b',
            characterId: 'kensei',
            branchId: 'weapon',
            tier: 1,
            name: 'Slipstream Blade',
            description: 'Style: Swinging while moving fires faster, longer crescent lances.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_wpn_1'],
            prereqMode: 'any',
            x: 188,
            y: 300,
            accentHex: '#38bdf8',
            formatRank: (r) => `+${pct(0.18 * r)} moving wave speed & lifespan`,
            modifyStatsMult: (s, r) => {
              s.projectileSpeed *= 1 + 0.1 * r;
            },
            modifyMechanics: (m) => {
              m.slipstreamBlade = true;
            },
          },
          {
            id: 'k_wpn_3',
            characterId: 'kensei',
            branchId: 'weapon',
            tier: 2,
            name: 'Momentum Sheathe',
            description: 'Mastery: Every 4th slash spends a sliver of Momentum to fire a mini Tempest Draw wave.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_wpn_2a', 'k_wpn_2b'],
            prereqMode: 'any',
            x: 135,
            y: 422,
            accentHex: '#38bdf8',
            formatRank: (r) => `Mini ring slash every 4th hit (+${r - 1} bonus slash)`,
            modifyStatsFlat: (s, r) => {
              if (r >= 2) s.projectileCount += 1;
            },
            modifyMechanics: (m) => {
              m.momentumSheathe = true;
            },
          },
          {
            id: 'k_wpn_key',
            characterId: 'kensei',
            branchId: 'weapon',
            tier: 3,
            name: 'Iaido Rhythm',
            description: 'Keystone: Pausing briefly charges your next slash into a massive crit wave and trims 1s off Gale Step.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['k_wpn_3'],
            prereqMode: 'any',
            x: 135,
            y: 530,
            accentHex: '#38bdf8',
            formatRank: () => `Charged crit iaido slash + 1s Gale Step refund`,
            modifyStatsFlat: (s) => {
              s.critMultiplier += 0.3;
            },
            modifyMechanics: (m) => {
              m.iaidoRhythm = true;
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
            description: 'Builds Momentum faster and increases your peak move speed.',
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
              p.buildTime = Math.max(0.7, p.buildTime * (1 - 0.1 * r));
              p.maxSpeedBonus += 0.04 * r;
            },
          },
          {
            id: 'k_pas_2a',
            characterId: 'kensei',
            branchId: 'passive',
            tier: 1,
            name: 'Relentless',
            description: 'Style: Kills surge Momentum forward, and every 5th kill in Flow State heals +4 HP.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_pas_1'],
            prereqMode: 'any',
            x: 325,
            y: 300,
            accentHex: '#a78bfa',
            formatRank: (r) => `+${pct(0.08 * r)} Momentum/kill + Flow heal`,
            modifyPassive: (p, r) => {
              p.momentumOnKill += 0.08 * r;
            },
            modifyMechanics: (m) => {
              m.relentlessFlow = true;
            },
          },
          {
            id: 'k_pas_2b',
            characterId: 'kensei',
            branchId: 'passive',
            tier: 1,
            name: 'Coyote Flow',
            description: 'Style: Dashing immediately jumps Momentum to max and sustains Flow State briefly.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_pas_1'],
            prereqMode: 'any',
            x: 431,
            y: 300,
            accentHex: '#a78bfa',
            formatRank: (r) => `Dash maxes Flow for ${(1.8 + r * 0.8).toFixed(1)}s`,
            modifyPassive: (p, r) => {
              p.overdriveSustainDuration = Math.max(p.overdriveSustainDuration, 1.8 + r * 0.8);
            },
            modifyMechanics: (m) => {
              m.coyoteFlow = true;
            },
          },
          {
            id: 'k_pas_3',
            characterId: 'kensei',
            branchId: 'passive',
            tier: 2,
            name: 'Windshield',
            description: 'Mastery: Dashing at full Momentum generates a crisp wind barrier absorbing incoming hits.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_pas_2a', 'k_pas_2b'],
            prereqMode: 'any',
            x: 378,
            y: 422,
            accentHex: '#a78bfa',
            formatRank: (r) => `+${16 * r} barrier on Flow dash, +${pct(0.12 * r)} Flow dmg`,
            modifyPassive: (p, r) => {
              p.overdriveDamageBonus += 0.12 * r;
            },
            modifyMechanics: (m) => {
              m.windshield = true;
            },
          },
          {
            id: 'k_pas_key',
            characterId: 'kensei',
            branchId: 'passive',
            tier: 3,
            name: 'Endless Flow',
            description: 'Keystone: While in Flow State, orbiting wind blades erupt around you automatically every 1.2s.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['k_pas_3'],
            prereqMode: 'any',
            x: 378,
            y: 530,
            accentHex: '#a78bfa',
            formatRank: () => `Auto wind-blades in Flow + 4s sustain`,
            modifyPassive: (p) => {
              p.overdriveSustainDuration = Math.max(p.overdriveSustainDuration, 4.0);
              p.overdriveAbilityCdRate += 0.25;
            },
            modifyMechanics: (m) => {
              m.endlessFlowBlades = true;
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
            description: 'Dashes farther and slices harder along your path.',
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
            name: 'Blink Strike',
            description: 'Style: Dashing through an enemy refunds 35% of your dash recharge and adds +1 max charge per rank.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_ab1_1'],
            prereqMode: 'any',
            x: 569,
            y: 300,
            accentHex: '#22d3ee',
            formatRank: (r) => `Hit refunds 35% recharge, +${r} max charge`,
            modifyAbility: (id, params, r) => {
              if (id === 'gale_step') {
                params.maxChargesBonus += r;
              }
            },
            modifyMechanics: (m) => {
              m.blinkRefund = true;
            },
          },
          {
            id: 'k_ab1_2b',
            characterId: 'kensei',
            branchId: 'ability1',
            tier: 1,
            name: 'Cyclone Wake',
            description: 'Style: Gale Step finish burst turns into a wider vortex that pulls enemies inward.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_ab1_1'],
            prereqMode: 'any',
            x: 675,
            y: 300,
            accentHex: '#22d3ee',
            formatRank: (r) => `Vortex pull + ${32 * r}px burst size`,
            modifyAbility: (id, params, r) => {
              if (id === 'gale_step') {
                params.dashFinishBurstRadius += 32 * r;
                params.dashFinishBurstDamageMult *= 1 + 0.25 * r;
              }
            },
            modifyMechanics: (m) => {
              m.cyclonePull = true;
            },
          },
          {
            id: 'k_ab1_3',
            characterId: 'kensei',
            branchId: 'ability1',
            tier: 2,
            name: 'Tempest Reset',
            description: 'Mastery: Dashing right after Tempest Draw triggers an echoing crimson slash ring where you land.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_ab1_2a', 'k_ab1_2b'],
            prereqMode: 'any',
            x: 622,
            y: 422,
            accentHex: '#22d3ee',
            formatRank: (r) => `Echo ring on dash after E (-${pct(1 - Math.pow(0.9, r))} CD)`,
            modifyAbility: (id, params, r) => {
              if (id === 'gale_step') {
                params.cooldownMult *= Math.pow(0.9, r);
              }
            },
            modifyMechanics: (m) => {
              m.tempestDashEcho = true;
            },
          },
          {
            id: 'k_ab1_key',
            characterId: 'kensei',
            branchId: 'ability1',
            tier: 3,
            name: 'Phantom Step',
            description: 'Keystone: Every dash leaves a delayed slicing shadow wake behind you and supercharges the landing blast.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['k_ab1_3'],
            prereqMode: 'any',
            x: 622,
            y: 530,
            accentHex: '#22d3ee',
            formatRank: () => `Shadow slash trail + +40% finish blast dmg`,
            modifyAbility: (id, params) => {
              if (id === 'gale_step') {
                params.dashWakeEcho = true;
                params.dashFinishBurstDamageMult *= 1.4;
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
            description: 'Expands the iaijutsu ring radius and damage.',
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
            name: 'Storm Eye',
            description: 'Style: Pulls enemies tightly inward instead of knocking them away, then launches them skyward.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_ab2_1'],
            prereqMode: 'any',
            x: 812,
            y: 300,
            accentHex: '#f43f5e',
            formatRank: (r) => `Vortex pull + launch (-${pct(1 - Math.pow(0.9, r))} CD)`,
            modifyAbility: (id, params, r) => {
              if (id === 'tempest_draw') {
                params.cooldownMult *= Math.pow(0.9, r);
              }
            },
            modifyMechanics: (m) => {
              m.stormEye = true;
            },
          },
          {
            id: 'k_ab2_2b',
            characterId: 'kensei',
            branchId: 'ability2',
            tier: 1,
            name: 'Blood Lotus',
            description: 'Style: Tempest heals on kills and deals extra damage the lower your HP is.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_ab2_1'],
            prereqMode: 'any',
            x: 918,
            y: 300,
            accentHex: '#f43f5e',
            formatRank: (r) => `+${3 * r} HP/kill + low-HP damage surge`,
            modifyStatsFlat: (s, r) => {
              s.maxHpBonus += 12 * r;
            },
            modifyAbility: (id, params, r) => {
              if (id === 'tempest_draw') {
                params.healPerKill += 3 * r;
                params.healCap = Math.max(params.healCap, 14 + 10 * r);
              }
            },
            modifyMechanics: (m) => {
              m.bloodLotus = true;
            },
          },
          {
            id: 'k_ab2_3',
            characterId: 'kensei',
            branchId: 'ability2',
            tier: 2,
            name: 'Chain Draw',
            description: 'Mastery: Slaying 3+ enemies inside Tempest Draw refunds 25% CD and restores 1 Gale Step charge.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_ab2_2a', 'k_ab2_2b'],
            prereqMode: 'any',
            x: 865,
            y: 422,
            accentHex: '#f43f5e',
            formatRank: (r) => `3 kills = CD refund + 1 dash charge (+${pct(0.14 * r)} dmg)`,
            modifyAbility: (id, params, r) => {
              if (id === 'tempest_draw') {
                params.damageMult *= 1 + 0.14 * r;
              }
            },
            modifyMechanics: (m) => {
              m.chainDraw = true;
            },
          },
          {
            id: 'k_ab2_key',
            characterId: 'kensei',
            branchId: 'ability2',
            tier: 3,
            name: 'Judgment Cut',
            description: 'Keystone: Brands every hit enemy and slices the whole ring a second time 0.38s later, executing foes below 25% HP.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['k_ab2_3'],
            prereqMode: 'any',
            x: 865,
            y: 530,
            accentHex: '#f43f5e',
            formatRank: () => `Delayed 2nd ring cut + executes <25% HP`,
            modifyAbility: (id, params) => {
              if (id === 'tempest_draw') {
                params.executeThreshold = Math.max(params.executeThreshold, 0.25);
              }
            },
            modifyMechanics: (m) => {
              m.judgmentCut = true;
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
      // ---- PATH 1: MAIN WEAPON (SPIRIT BOW) ----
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
            description: 'Increases arrow damage and flight velocity.',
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
            name: 'Pinning Shot',
            description: 'Style: Consecutive hits on the same target ramp +15% damage each (up to +75% — boss melter!).',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_wpn_1'],
            prereqMode: 'any',
            x: 82,
            y: 300,
            accentHex: '#34d399',
            formatRank: (r) => `Ramping target dmg + ${pct(0.06 * r)} crit chance`,
            modifyStatsFlat: (s, r) => {
              s.critChance += 0.06 * r;
            },
            modifyMechanics: (m) => {
              m.pinningShot = true;
            },
          },
          {
            id: 'y_wpn_2b',
            characterId: 'yumi',
            branchId: 'weapon',
            tier: 1,
            name: 'Volley Cadence',
            description: 'Style: Every 3rd bow shot automatically fans out 2 extra angled arrows.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_wpn_1'],
            prereqMode: 'any',
            x: 188,
            y: 300,
            accentHex: '#34d399',
            formatRank: (r) => `Extra fan every 3rd shot (+${pct(0.08 * r)} atk speed)`,
            modifyStatsMult: (s, r) => {
              s.cooldown /= 1 + 0.08 * r;
            },
            modifyMechanics: (m) => {
              m.volleyCadence = true;
            },
          },
          {
            id: 'y_wpn_3',
            characterId: 'yumi',
            branchId: 'weapon',
            tier: 2,
            name: 'Overdraw',
            description: 'Mastery: Shooting while standing still grants +2 pierce and shaves 0.25s off Piercing Dawn cooldown.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_wpn_2a', 'y_wpn_2b'],
            prereqMode: 'any',
            x: 135,
            y: 422,
            accentHex: '#34d399',
            formatRank: (r) => `Still shots pierce +2 & refund SPACE CD (+${r - 1} arrow)`,
            modifyStatsFlat: (s, r) => {
              if (r >= 2) s.projectileCount += 1;
            },
            modifyMechanics: (m) => {
              m.overdraw = true;
            },
          },
          {
            id: 'y_wpn_key',
            characterId: 'yumi',
            branchId: 'weapon',
            tier: 3,
            name: 'Horizon Piercer',
            description: 'Keystone: Arrows deal up to +65% more damage the further they fly, and long-range crits burst spirit shards.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['y_wpn_3'],
            prereqMode: 'any',
            x: 135,
            y: 530,
            accentHex: '#34d399',
            formatRank: () => `Distance-scaling dmg + shard burst on long crits`,
            modifyStatsFlat: (s) => {
              s.pierce += 2;
            },
            modifyMechanics: (m) => {
              m.horizonScaling = true;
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
            formatRank: (r) => `+${pct(0.12 * r)} longshot dmg, -${15 * r}px range req`,
            modifyPassive: (p, r) => {
              p.longshotDamageBonus += 0.12 * r;
              p.longshotRange = Math.max(115, p.longshotRange - 15 * r);
            },
          },
          {
            id: 'y_pas_2a',
            characterId: 'yumi',
            branchId: 'passive',
            tier: 1,
            name: 'Turret Stance',
            description: 'Style: Standing still rapidly builds Focus and grants bonus armor while planted.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_pas_1'],
            prereqMode: 'any',
            x: 325,
            y: 300,
            accentHex: '#a78bfa',
            formatRank: (r) => `+${pct(0.22 * r)} Focus/sec still + ${pct(0.08 * r)} armor`,
            modifyStatsFlat: (s, r) => {
              s.damageReduction += 0.08 * r;
            },
            modifyPassive: (p, r) => {
              p.standStillFocusRate += 0.22 * r;
            },
            modifyMechanics: (m) => {
              m.turretStance = true;
            },
          },
          {
            id: 'y_pas_2b',
            characterId: 'yumi',
            branchId: 'passive',
            tier: 1,
            name: "Skirmisher's Eye",
            description: 'Style: Every critical hit refreshes Focus and bursts move speed (+22% for 1.8s).',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_pas_1'],
            prereqMode: 'any',
            x: 431,
            y: 300,
            accentHex: '#a78bfa',
            formatRank: (r) => `Crit speed surge + ${pct(0.05 * r)} max crit`,
            modifyPassive: (p, r) => {
              p.maxCritBonus += 0.05 * r;
              p.maxSpeedBonus += 0.06 * r;
            },
            modifyMechanics: (m) => {
              m.skirmisherEye = true;
            },
          },
          {
            id: 'y_pas_3',
            characterId: 'yumi',
            branchId: 'passive',
            tier: 2,
            name: 'Marked Prey',
            description: 'Mastery: Crits at full Focus call down a bonus Starfall sky arrow directly onto your target.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_pas_2a', 'y_pas_2b'],
            prereqMode: 'any',
            x: 378,
            y: 422,
            accentHex: '#a78bfa',
            formatRank: (r) => `Full-Focus crits summon sky arrow (+${pct(0.15 * r)} Focus dmg)`,
            modifyPassive: (p, r) => {
              p.overdriveDamageBonus += 0.15 * r;
            },
            modifyMechanics: (m) => {
              m.markedPrey = true;
            },
          },
          {
            id: 'y_pas_key',
            characterId: 'yumi',
            branchId: 'passive',
            tier: 3,
            name: 'Eagle Sovereign',
            description: 'Keystone: At full Focus, every shot counts as a longshot and every crit refracts a spirit shard to a nearby enemy.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['y_pas_3'],
            prereqMode: 'any',
            x: 378,
            y: 530,
            accentHex: '#a78bfa',
            formatRank: () => `Guaranteed longshots + auto shard crits in Focus`,
            modifyPassive: (p) => {
              p.overdriveSustainDuration = Math.max(p.overdriveSustainDuration, 4.5);
              p.focusCritMultBonus += 0.3;
            },
            modifyMechanics: (m) => {
              m.eagleSovereign = true;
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
            description: 'Charges faster and boosts Piercing Dawn damage.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 622,
            y: 175,
            accentHex: '#2dd4bf',
            formatRank: (r) => `-${(0.08 * r).toFixed(2)}s charge, +${pct(0.16 * r)} dmg`,
            modifyAbility: (id, params, r) => {
              if (id === 'piercing_dawn') {
                params.chargeDuration = Math.max(0.35, params.chargeDuration - 0.08 * r);
                params.damageMult *= 1 + 0.16 * r;
              }
            },
          },
          {
            id: 'y_ab1_2a',
            characterId: 'yumi',
            branchId: 'ability1',
            tier: 1,
            name: 'Railgun',
            description: 'Style: The beam erases every enemy projectile it touches and flies dramatically faster with extra pierce.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_ab1_1'],
            prereqMode: 'any',
            x: 569,
            y: 300,
            accentHex: '#2dd4bf',
            formatRank: (r) => `Erases orbs, +${6 * r} pierce, +${260 * r} speed`,
            modifyAbility: (id, params, r) => {
              if (id === 'piercing_dawn') {
                params.chargePierce += 6 * r;
                params.chargeArrowSpeed += 260 * r;
              }
            },
            modifyMechanics: (m) => {
              m.railgunBeam = true;
            },
          },
          {
            id: 'y_ab1_2b',
            characterId: 'yumi',
            branchId: 'ability1',
            tier: 1,
            name: 'Solar Nova',
            description: 'Style: Every enemy pierced by the lance detonates a wide emerald-gold shockwave blast.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_ab1_1'],
            prereqMode: 'any',
            x: 675,
            y: 300,
            accentHex: '#2dd4bf',
            formatRank: (r) => `${82 + 44 * r}px shockwave per pierced enemy`,
            modifyAbility: (id, params, r) => {
              if (id === 'piercing_dawn') {
                params.chargeExplosionRadius = Math.max(params.chargeExplosionRadius, 82 + 44 * r);
              }
            },
          },
          {
            id: 'y_ab1_3',
            characterId: 'yumi',
            branchId: 'ability1',
            tier: 2,
            name: 'Afterimage Vault',
            description: 'Mastery: Firing Piercing Dawn vaults you back safely and drops a mini Starfall arrow burst where you stood.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_ab1_2a', 'y_ab1_2b'],
            prereqMode: 'any',
            x: 622,
            y: 422,
            accentHex: '#2dd4bf',
            formatRank: (r) => `Vault recoil + mini arrow ring (+${pct(0.12 * r)} armor)`,
            modifyAbility: (id, params, r) => {
              if (id === 'piercing_dawn') {
                params.chargeArmorBonus += 0.12 * r;
                params.cooldownMult *= Math.pow(0.9, r);
              }
            },
            modifyMechanics: (m) => {
              m.afterimageVault = true;
            },
          },
          {
            id: 'y_ab1_key',
            characterId: 'yumi',
            branchId: 'ability1',
            tier: 3,
            name: 'Dawnbreaker',
            description: 'Keystone: Move slowly while charging and unleash 3 converging spirit lances at full draw.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['y_ab1_3'],
            prereqMode: 'any',
            x: 622,
            y: 530,
            accentHex: '#2dd4bf',
            formatRank: () => `Walk while charging + twin side lances`,
            modifyAbility: (id, params) => {
              if (id === 'piercing_dawn') {
                params.chargeExtraSideArrows += 2;
                params.damageMult *= 1.35;
              }
            },
            modifyMechanics: (m) => {
              m.dawnMoveCharge = true;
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
            description: 'Expands the sacred arrow ring and drops more arrows.',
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
            name: 'Frost Cage',
            description: 'Style: Starfall arrows freeze-slow enemies heavily inside the ring so crowds cannot escape.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_ab2_1'],
            prereqMode: 'any',
            x: 812,
            y: 300,
            accentHex: '#fbbf24',
            formatRank: (r) => `Slows ring for ${(2.4 * r).toFixed(1)}s`,
            modifyAbility: (id, params, r) => {
              if (id === 'starfall_volley') {
                params.starfallSlowDuration = Math.max(params.starfallSlowDuration, 2.4 * r);
              }
            },
          },
          {
            id: 'y_ab2_2b',
            characterId: 'yumi',
            branchId: 'ability2',
            tier: 1,
            name: 'Meteor Rain',
            description: 'Style: Bigger fiery crater arrows that ignite everyone they hit for heavy burn damage.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_ab2_1'],
            prereqMode: 'any',
            x: 918,
            y: 300,
            accentHex: '#fbbf24',
            formatRank: (r) => `Ignites foes + ${pct(0.24 * r)} arrow dmg`,
            modifyAbility: (id, params, r) => {
              if (id === 'starfall_volley') {
                params.damageMult *= 1 + 0.24 * r;
              }
            },
            modifyMechanics: (m) => {
              m.meteorRain = true;
            },
          },
          {
            id: 'y_ab2_3',
            characterId: 'yumi',
            branchId: 'ability2',
            tier: 2,
            name: 'Guiding Star',
            description: 'Mastery: Hitting a slowed, burning, or marked enemy with your bow or lance calls down a bonus sky arrow.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_ab2_2a', 'y_ab2_2b'],
            prereqMode: 'any',
            x: 865,
            y: 422,
            accentHex: '#fbbf24',
            formatRank: (r) => `Afflicted hits drop sky arrows (-${pct(1 - Math.pow(0.9, r))} E CD)`,
            modifyAbility: (id, params, r) => {
              if (id === 'starfall_volley') {
                params.cooldownMult *= Math.pow(0.9, r);
              }
            },
            modifyMechanics: (m) => {
              m.guidingStar = true;
            },
          },
          {
            id: 'y_ab2_key',
            characterId: 'yumi',
            branchId: 'ability2',
            tier: 3,
            name: 'Supernova Seal',
            description: 'Keystone: Starfall pulls every enemy to the center right before a giant golden supernova lance crashes down.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['y_ab2_3'],
            prereqMode: 'any',
            x: 865,
            y: 530,
            accentHex: '#fbbf24',
            formatRank: () => `Gravity implode + giant golden supernova`,
            modifyAbility: (id, params) => {
              if (id === 'starfall_volley') {
                params.finalSupernova = true;
              }
            },
            modifyMechanics: (m) => {
              m.supernovaImplode = true;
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

/**
 * Branch-investment gate per tier: descending to Tier 1/2/3 requires 2/4/6
 * points already invested in that same branch, so a keystone cannot be
 * beelined with a single point per tier. Tier 0 (branch starters) is ungated.
 */
export const TIER_BRANCH_INVESTMENT_REQUIREMENTS: Record<0 | 1 | 2 | 3, number> = {
  0: 0,
  1: 2,
  2: 4,
  3: 6,
};

const BRANCH_NODE_IDS: Record<string, string[]> = {};
for (const node of ALL_SKILL_NODES) {
  const key = `${node.characterId}:${node.branchId}`;
  (BRANCH_NODE_IDS[key] ??= []).push(node.id);
}

/** Points currently invested across one branch of one character's tree. */
export function getBranchInvestedPoints(
  characterId: string,
  branchId: string,
  skillRanks: Readonly<Record<string, number>>,
): number {
  const ids = BRANCH_NODE_IDS[`${characterId}:${branchId}`];
  if (!ids) return 0;
  let total = 0;
  for (let i = 0; i < ids.length; i++) total += skillRanks[ids[i]!] ?? 0;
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

  // Tier-descent gate: enough points must already sit in this branch.
  const required = TIER_BRANCH_INVESTMENT_REQUIREMENTS[node.tier];
  if (required > 0 && getBranchInvestedPoints(characterId, node.branchId, skillRanks) < required) {
    return false;
  }
  return true;
}
