import type { WeaponStats } from './types';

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
            description: 'Keystone: Flow State lasts 3s after stopping & adds +15% attack rate.',
            isKeystone: true,
            prereqId: 'k_blade_2',
            accentHex: '#38bdf8',
            modifyStatsMult: (s) => {
              s.cooldown /= 1.15;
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
            description: '+25% Gale Step dash distance & +35% dash-cut damage.',
            isKeystone: false,
            accentHex: '#22d3ee',
            modifyStatsMult: (s) => {
              s.moveSpeedMult *= 1.06;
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
          },
          {
            id: 'k_gale_3',
            characterId: 'kensei',
            branchId: 'gale',
            tier: 2,
            name: 'Cyclone Wake',
            description: 'Keystone: Ending Gale Step erupts a slicing wind ring around you.',
            isKeystone: true,
            prereqId: 'k_gale_2',
            accentHex: '#22d3ee',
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
            description: '+28% Tempest Draw radius and +30% ring damage.',
            isKeystone: false,
            accentHex: '#f43f5e',
          },
          {
            id: 'k_tempest_2',
            characterId: 'kensei',
            branchId: 'tempest',
            tier: 1,
            name: 'Quick Sheathe',
            description: 'Tempest Draw cooldown reduced by 28%.',
            isKeystone: false,
            prereqId: 'k_tempest_1',
            accentHex: '#f43f5e',
          },
          {
            id: 'k_tempest_3',
            characterId: 'kensei',
            branchId: 'tempest',
            tier: 2,
            name: 'Crimson Lotus',
            description: 'Keystone: Tempest Draw executes enemies below 22% HP and heals +2 HP per kill.',
            isKeystone: true,
            prereqId: 'k_tempest_2',
            accentHex: '#f43f5e',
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
            description: 'Keystone: Longshot threshold drops to 160px & damage bonus doubles (+80%).',
            isKeystone: true,
            prereqId: 'y_bow_2',
            accentHex: '#34d399',
            modifyStatsFlat: (s) => {
              s.pierce += 2;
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
            description: '-22% Vault Backstep cooldown and fires +2 extra fan arrows.',
            isKeystone: false,
            accentHex: '#2dd4bf',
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
          },
          {
            id: 'y_vault_3',
            characterId: 'yumi',
            branchId: 'vault',
            tier: 2,
            name: 'Snare Trap',
            description: 'Keystone: Vault leaves a spirit snare ring that slows & damages pursuers.',
            isKeystone: true,
            prereqId: 'y_vault_2',
            accentHex: '#2dd4bf',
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
            description: '+28% Starfall radius and +5 falling spirit arrows.',
            isKeystone: false,
            accentHex: '#fbbf24',
          },
          {
            id: 'y_star_2',
            characterId: 'yumi',
            branchId: 'starfall',
            tier: 1,
            name: 'Swift Rain',
            description: 'Starfall Volley cooldown reduced by 26%.',
            isKeystone: false,
            prereqId: 'y_star_1',
            accentHex: '#fbbf24',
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
