import type { AbilityParams, PassiveParams, WeaponStats } from './types';

export interface SkillNodeConfig {
  id: string;
  characterId: string;
  branchId: string;
  tier: 0 | 1 | 2;
  name: string;
  description: string;
  isKeystone: boolean;
  prereqId?: string;
  accentHex: string;
  modifyStatsFlat?: (stats: WeaponStats) => void;
  modifyStatsMult?: (stats: WeaponStats) => void;
  modifyAbility?: (abilityId: string, params: AbilityParams) => void;
  modifyPassive?: (params: PassiveParams) => void;
}

export interface SkillBranchConfig {
  id: string;
  name: string;
  accentHex: string;
  nodes: SkillNodeConfig[];
}

export interface SkillTreeConfig {
  characterId: string;
  name: string;
  branches: SkillBranchConfig[];
}

const pct = (v: number): string => `${Math.round(v * 100)}%`;

const K_GALE_DIST_MULT = 1.28;
const K_GALE_DMG_MULT = 1.55;
const K_GALE_BASE_DMG_MULT = 1.15;
const K_GALE_SPEED_BONUS = 0.06;
const K_TEMPEST_RAD_MULT = 1.28;
const K_TEMPEST_DMG_MULT = 1.3;
const K_TEMPEST_CD_MULT = 0.72;
const K_TEMPEST_EXEC = 0.22;
const K_TEMPEST_HEAL = 2;
const K_TEMPEST_HEAL_CAP = 18;
const K_BLADE_FLOW_SUSTAIN = 3;
const Y_BOW_LONGSHOT_RANGE = 160;
const Y_BOW_LONGSHOT_DMG = 0.8;
const Y_BOW_PIERCE = 2;
const Y_VAULT_CD_MULT = 0.78;
const Y_VAULT_EXTRA_FAN = 2;
const Y_STAR_RAD_MULT = 1.28;
const Y_STAR_EXTRA_ARROWS = 5;
const Y_STAR_CD_MULT = 0.74;

export const SKILL_TREES: Record<string, SkillTreeConfig> = {
  kensei: {
    characterId: 'kensei',
    name: 'Ronin Mastery',
    branches: [
      {
        id: 'blade',
        name: 'Way of the Blade',
        accentHex: '#38bdf8',
        nodes: [
          {
            id: 'k_blade_1',
            characterId: 'kensei',
            branchId: 'blade',
            tier: 0,
            name: 'Keen Edge',
            description: '+20% slash damage and +1 pierce.',
            isKeystone: false,
            accentHex: '#38bdf8',
            modifyStatsFlat: (s) => {
              s.pierce += 1;
            },
            modifyStatsMult: (s) => {
              s.damage *= 1.2;
            },
          },
          {
            id: 'k_blade_2',
            characterId: 'kensei',
            branchId: 'blade',
            tier: 1,
            name: 'Twin Crescent',
            description: 'Kinetic Slash fires +1 additional crescent wave.',
            isKeystone: false,
            prereqId: 'k_blade_1',
            accentHex: '#38bdf8',
            modifyStatsFlat: (s) => {
              s.projectileCount += 1;
            },
          },
          {
            id: 'k_blade_3',
            characterId: 'kensei',
            branchId: 'blade',
            tier: 2,
            name: 'Sovereign Flow',
            description: `Keystone: Flow State lasts ${K_BLADE_FLOW_SUSTAIN}s after stopping & adds +15% attack rate.`,
            isKeystone: true,
            prereqId: 'k_blade_2',
            accentHex: '#38bdf8',
            modifyStatsMult: (s) => {
              s.cooldown /= 1.15;
            },
            modifyPassive: (params) => {
              params.overdriveSustainDuration = Math.max(params.overdriveSustainDuration, K_BLADE_FLOW_SUSTAIN);
            },
          },
        ],
      },
      {
        id: 'gale',
        name: 'Way of the Gale',
        accentHex: '#22d3ee',
        nodes: [
          {
            id: 'k_gale_1',
            characterId: 'kensei',
            branchId: 'gale',
            tier: 0,
            name: 'Long Stride',
            description: `+${pct(K_GALE_DIST_MULT - 1)} Gale Step distance, +${pct(K_GALE_DMG_MULT / K_GALE_BASE_DMG_MULT - 1)} dash-cut damage, and +${pct(K_GALE_SPEED_BONUS)} move speed.`,
            isKeystone: false,
            accentHex: '#22d3ee',
            modifyStatsMult: (s) => {
              s.moveSpeedMult *= 1 + K_GALE_SPEED_BONUS;
            },
            modifyAbility: (id, params) => {
              if (id === 'gale_step') {
                params.dashDistanceMult *= K_GALE_DIST_MULT;
                params.dashDamageMult = K_GALE_DMG_MULT;
              }
            },
          },
          {
            id: 'k_gale_2',
            characterId: 'kensei',
            branchId: 'gale',
            tier: 1,
            name: 'Second Wind',
            description: 'Gale Step gains +1 maximum charge.',
            isKeystone: false,
            prereqId: 'k_gale_1',
            accentHex: '#22d3ee',
            modifyAbility: (id, params) => {
              if (id === 'gale_step') {
                params.maxChargesBonus += 1;
              }
            },
          },
          {
            id: 'k_gale_3',
            characterId: 'kensei',
            branchId: 'gale',
            tier: 2,
            name: 'Cyclone Wake',
            description: 'Keystone: Ending Gale Step erupts a 148px slicing wind ring for 145% weapon damage.',
            isKeystone: true,
            prereqId: 'k_gale_2',
            accentHex: '#22d3ee',
            modifyAbility: (id, params) => {
              if (id === 'gale_step') {
                params.dashFinishBurstRadius = 148;
                params.dashFinishBurstDamageMult = 1.45;
              }
            },
          },
        ],
      },
      {
        id: 'tempest',
        name: 'Way of the Tempest',
        accentHex: '#f43f5e',
        nodes: [
          {
            id: 'k_tempest_1',
            characterId: 'kensei',
            branchId: 'tempest',
            tier: 0,
            name: 'Iron Draw',
            description: `+${pct(K_TEMPEST_RAD_MULT - 1)} Tempest Draw radius and +${pct(K_TEMPEST_DMG_MULT - 1)} ring damage.`,
            isKeystone: false,
            accentHex: '#f43f5e',
            modifyAbility: (id, params) => {
              if (id === 'tempest_draw') {
                params.radiusMult *= K_TEMPEST_RAD_MULT;
                params.damageMult *= K_TEMPEST_DMG_MULT;
              }
            },
          },
          {
            id: 'k_tempest_2',
            characterId: 'kensei',
            branchId: 'tempest',
            tier: 1,
            name: 'Quick Sheathe',
            description: `Tempest Draw cooldown reduced by ${pct(1 - K_TEMPEST_CD_MULT)}.`,
            isKeystone: false,
            prereqId: 'k_tempest_1',
            accentHex: '#f43f5e',
            modifyAbility: (id, params) => {
              if (id === 'tempest_draw') {
                params.cooldownMult *= K_TEMPEST_CD_MULT;
              }
            },
          },
          {
            id: 'k_tempest_3',
            characterId: 'kensei',
            branchId: 'tempest',
            tier: 2,
            name: 'Crimson Lotus',
            description: `Keystone: Tempest Draw executes enemies below ${pct(K_TEMPEST_EXEC)} HP and heals +${K_TEMPEST_HEAL} HP per kill (cap ${K_TEMPEST_HEAL_CAP}).`,
            isKeystone: true,
            prereqId: 'k_tempest_2',
            accentHex: '#f43f5e',
            modifyAbility: (id, params) => {
              if (id === 'tempest_draw') {
                params.executeThreshold = Math.max(params.executeThreshold, K_TEMPEST_EXEC);
                params.healPerKill += K_TEMPEST_HEAL;
                params.healCap = Math.max(params.healCap, K_TEMPEST_HEAL_CAP);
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
    branches: [
      {
        id: 'bow',
        name: 'Way of the Bow',
        accentHex: '#34d399',
        nodes: [
          {
            id: 'y_bow_1',
            characterId: 'yumi',
            branchId: 'bow',
            tier: 0,
            name: 'Recurve Limb',
            description: '+22% arrow damage and +18% arrow speed.',
            isKeystone: false,
            accentHex: '#34d399',
            modifyStatsMult: (s) => {
              s.damage *= 1.22;
              s.projectileSpeed *= 1.18;
            },
          },
          {
            id: 'y_bow_2',
            characterId: 'yumi',
            branchId: 'bow',
            tier: 1,
            name: 'Split String',
            description: 'Spirit Bow fires +1 additional arrow per shot.',
            isKeystone: false,
            prereqId: 'y_bow_1',
            accentHex: '#34d399',
            modifyStatsFlat: (s) => {
              s.projectileCount += 1;
            },
          },
          {
            id: 'y_bow_3',
            characterId: 'yumi',
            branchId: 'bow',
            tier: 2,
            name: 'Horizon Piercer',
            description: `Keystone: Longshot threshold drops to ${Y_BOW_LONGSHOT_RANGE}px, damage bonus rises to +${pct(Y_BOW_LONGSHOT_DMG)}, and +${Y_BOW_PIERCE} pierce.`,
            isKeystone: true,
            prereqId: 'y_bow_2',
            accentHex: '#34d399',
            modifyStatsFlat: (s) => {
              s.pierce += Y_BOW_PIERCE;
            },
            modifyPassive: (params) => {
              params.longshotRange = Math.min(params.longshotRange, Y_BOW_LONGSHOT_RANGE);
              params.longshotDamageBonus = Math.max(params.longshotDamageBonus, Y_BOW_LONGSHOT_DMG);
            },
          },
        ],
      },
      {
        id: 'vault',
        name: 'Way of the Vault',
        accentHex: '#2dd4bf',
        nodes: [
          {
            id: 'y_vault_1',
            characterId: 'yumi',
            branchId: 'vault',
            tier: 0,
            name: 'Feather Step',
            description: `-${pct(1 - Y_VAULT_CD_MULT)} Vault Backstep cooldown and fires +${Y_VAULT_EXTRA_FAN} extra fan arrows.`,
            isKeystone: false,
            accentHex: '#2dd4bf',
            modifyAbility: (id, params) => {
              if (id === 'vault_backstep') {
                params.cooldownMult *= Y_VAULT_CD_MULT;
                params.fanCount += Y_VAULT_EXTRA_FAN;
              }
            },
          },
          {
            id: 'y_vault_2',
            characterId: 'yumi',
            branchId: 'vault',
            tier: 1,
            name: 'Phantom Vault',
            description: 'Vault Backstep gains +1 maximum charge.',
            isKeystone: false,
            prereqId: 'y_vault_1',
            accentHex: '#2dd4bf',
            modifyAbility: (id, params) => {
              if (id === 'vault_backstep') {
                params.maxChargesBonus += 1;
              }
            },
          },
          {
            id: 'y_vault_3',
            characterId: 'yumi',
            branchId: 'vault',
            tier: 2,
            name: 'Snare Trap',
            description: 'Keystone: Vault leaves a 4s spirit snare ring that slows & damages pursuers.',
            isKeystone: true,
            prereqId: 'y_vault_2',
            accentHex: '#2dd4bf',
            modifyAbility: (id, params) => {
              if (id === 'vault_backstep') {
                params.leaveSnare = true;
              }
            },
          },
        ],
      },
      {
        id: 'starfall',
        name: 'Way of Starfall',
        accentHex: '#fbbf24',
        nodes: [
          {
            id: 'y_star_1',
            characterId: 'yumi',
            branchId: 'starfall',
            tier: 0,
            name: 'Wide Sky',
            description: `+${pct(Y_STAR_RAD_MULT - 1)} Starfall radius and +${Y_STAR_EXTRA_ARROWS} falling spirit arrows.`,
            isKeystone: false,
            accentHex: '#fbbf24',
            modifyAbility: (id, params) => {
              if (id === 'starfall_volley') {
                params.radiusMult *= Y_STAR_RAD_MULT;
                params.arrowCount += Y_STAR_EXTRA_ARROWS;
              }
            },
          },
          {
            id: 'y_star_2',
            characterId: 'yumi',
            branchId: 'starfall',
            tier: 1,
            name: 'Swift Rain',
            description: `Starfall Volley cooldown reduced by ${pct(1 - Y_STAR_CD_MULT)}.`,
            isKeystone: false,
            prereqId: 'y_star_1',
            accentHex: '#fbbf24',
            modifyAbility: (id, params) => {
              if (id === 'starfall_volley') {
                params.cooldownMult *= Y_STAR_CD_MULT;
              }
            },
          },
          {
            id: 'y_star_3',
            characterId: 'yumi',
            branchId: 'starfall',
            tier: 2,
            name: 'Supernova Seal',
            description: 'Keystone: Final Starfall arrow detonates in a huge golden shockwave.',
            isKeystone: true,
            prereqId: 'y_star_2',
            accentHex: '#fbbf24',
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

export function canUnlockSkillNode(
  characterId: string,
  nodeId: string,
  unlockedIds: string[],
  skillPoints: number,
): boolean {
  if (skillPoints <= 0) return false;
  const node = SKILL_NODE_MAP[nodeId];
  if (!node || node.characterId !== characterId) return false;
  if (unlockedIds.includes(nodeId)) return false;
  if (node.prereqId && !unlockedIds.includes(node.prereqId)) return false;
  return true;
}
