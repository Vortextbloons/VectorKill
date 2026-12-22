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

type ForgeNode = Pick<SkillNodeConfig, 'name' | 'description' | 'modifyStatsMult' | 'modifyAbility' | 'modifyPassive'>;

function forgeBranch(id: string, prefix: string, name: string, slotLabel: string, accentHex: string,
  x: number, skills: [ForgeNode, ForgeNode, ForgeNode, ForgeNode, ForgeNode]): SkillBranchConfig {
  const base = 'r_' + prefix + '_';
  return { id, name, slotLabel, accentHex, nodes: skills.map((skill, i): SkillNodeConfig => ({
    ...skill, characterId: 'raigo', branchId: id, accentHex,
    id: base + ['1', '2a', '2b', '3', 'key'][i],
    tier: ([0, 1, 1, 2, 3] as const)[i]!,
    shape: i === 0 ? 'minor' : i === 4 ? 'keystone' : 'major',
    isKeystone: i === 4, maxRank: [4, 2, 2, 3, 1][i]!,
    prereqMode: 'any', prereqIds: i === 0 ? [] : i < 3 ? [base + '1'] :
      i === 3 ? [base + '2a', base + '2b'] : [base + '3'],
    x: x + (i === 1 ? -53 : i === 2 ? 53 : 0), y: [175, 300, 300, 422, 530][i]!,
  })) };
}

export const SKILL_TREES: Record<string, SkillTreeConfig> = {
  raigo: {
    characterId: 'raigo', name: 'Forge Mastery', originName: 'Forge Core', originX: 500, originY: 66,
    branches: [
      forgeBranch('weapon', 'wpn', 'Thruster Maul', 'WEAPON', '#ff7a18', 135, [
        { name: 'Backblast Nozzle', description: 'Each rank adds 10% hammer damage. Every swing vents a rocket backblast behind you. It shoves enemies at your back and burns them.',
          modifyStatsMult(s, r) { s.damage *= 1 + 0.1 * r; } },
        { name: 'Home Run', description: 'Perfect Impacts bat enemies flat at high speed so they bowl through other enemies and shatter pillars. It passes through 2 more enemies per rank.' },
        { name: 'Molten Wake', description: 'Swings leave a burning slag arc on the ground that slows enemies. Hitting burning enemies with another rocket blast detonates the slag. Each rank makes the detonation wider and stronger.' },
        { name: 'Meteor Spike', description: 'Hitting an airborne enemy spikes them straight into the floor, creating a crater shockwave that bounces nearby enemies upward. Damage and bounce radius grow per rank.' },
        { name: 'World Breaker', description: 'Every fourth swing, or your first swing after Jet Ram, leaps onto the densest nearby cluster and slams for triple damage. The slam cracks the ground and shatters pillars on contact.' },
      ]),
      forgeBranch('passive', 'pas', 'Furnace Pressure', 'PASSIVE', '#ff5252', 378, [
        { name: 'Pressurized Hull', description: 'Each rank adds 10 max shield, builds Pressure 6% faster, and makes taking shield damage vent a short steam burst that pushes melee attackers back.' },
        { name: 'Slag Siphon', description: 'Slamming an enemy into a wall, pillar, or another enemy vents a molten spark that snaps back to you, restoring shield and Pressure per rank.' },
        { name: 'Redline Valve', description: 'When your shield breaks, spend up to 40 Pressure to create an instant emergency shield. It destroys nearby enemy shots. Each rank strengthens the conversion.' },
        { name: 'Boiling Point', description: 'While in Overdrive, your hammer swings bat enemy shots back as explosive embers. Each rank extends Overdrive by 0.75 seconds and enlarges the ember blast.',
          modifyPassive(p, r) { p.decayTime += r * 0.75; } },
        { name: 'Meltdown', description: 'Overdrive never expires while you keep hitting enemies or blocking damage. Heat climbs into Redline and grows your swing speed and size. When you stop fighting, vent all stored heat in a nova. The nova restores shield for each kill.' },
      ]),
      forgeBranch('ability1', 'ab1', 'Jet Ram', 'SPACE', '#fb923c', 622, [
        { name: 'Afterburner Trail', description: 'Each rank lets Jet Ram become ready again 6% sooner and leaves a rocket slipstream behind you. It boosts your move speed and slows chasing enemies.',
          modifyAbility(id, p, r) { if (id === 'jet_ram') { p.cooldownMult *= 1 - 0.05 * r; } } },
        { name: 'Cowcatcher', description: 'Scoop and pin up to 2 enemies per rank onto your hammer during the charge. Crashing into a wall, pillar, or Brute slams all pinned enemies together and stuns them.' },
        { name: 'Thruster Drift', description: 'Steer mid-charge. Grazing enemy shots pulls them into your thruster to extend your charge and enlarge your crash blast. Each rank tightens your turns and lengthens the boost.' },
        { name: 'Piledriver Bounce', description: 'Crashing into an Elite, Boss, or pillar launches you upward off the impact so you slam down a second time on the same spot. Second slam damage and shield gain grow per rank.' },
        { name: 'Freight Train', description: 'Store a second charge. Crashing lets you immediately chain the next ram in a new direction, carrying pinned enemies with you, resetting your hammer swing timing, and doubling knockback on the final crash.',
          modifyAbility(id, p) { if (id === 'jet_ram') p.maxChargesBonus++; } },
      ]),
      forgeBranch('ability2', 'ab2', 'Forge Bastion', 'E', '#ffd166', 865, [
        { name: 'Anvil Foundation', description: 'Each rank widens the ring by 10%, restores 2 more shield each second inside, and turns dropping the ring into a slam that launches enemies and cracks nearby pillars.',
          modifyAbility(id, p, r) { if (id === 'forge_bastion') p.radius *= 1 + 0.1 * r; } },
        { name: 'Thunderdome', description: 'The ring border becomes a one-way magnetic cage. Enemies inside cannot walk out, and knocking them into the rim bounces them back toward the center as a wall-slam. Bounce force and slam damage grow per rank.' },
        { name: 'Smelter Dome', description: 'Enemy shots crossing the ring melt into suspended slag orbs. Swinging your hammer bats those orbs outward as piercing molten shrapnel. More shrapnel and shield per melted shot per rank.' },
        { name: 'Anvil Resonance', description: 'Every hammer swing or Jet Ram crash inside the ring makes the floor ring like an anvil, sending a delayed shockwave from the center that lifts enemies airborne. Damage and lift grow per rank.' },
        { name: 'Walking Fortress', description: 'Carry the ring with you as you move. Its rim shoves enemies and deflects shots. Press E again early to collapse the ring into a magnetic implosion. The implosion pulls every nearby enemy into a guaranteed Perfect Impact.' },
      ]),
    ],
  },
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
            description: 'Your sword slashes deal more damage and grow wider. At higher ranks they also pass through more enemies.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 135,
            y: 175,
            accentHex: '#38bdf8',
            formatRank: (r) => `${pct(0.15 * r)} more slash damage${Math.floor(r / 2) > 0 ? `, and slashes pass through ${Math.floor(r / 2)} more ${Math.floor(r / 2) === 1 ? 'enemy' : 'enemies'}` : ''}`,
            modifyStatsFlat: (s, r) => {
              s.pierce += Math.floor(r / 2);
            },
            modifyStatsMult: (s, r) => {
              s.damage *= 1 + 0.15 * r;
            },
          },
          {
            id: 'k_wpn_2a',
            characterId: 'kensei',
            branchId: 'weapon',
            tier: 1,
            name: 'Riposte Arc',
            description: 'Your slashes knock away and destroy enemy shots. Destroying one makes you attack faster for a short time.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_wpn_1'],
            prereqMode: 'any',
            x: 82,
            y: 300,
            accentHex: '#38bdf8',
            formatRank: (r) => `You attack ${pct(0.1 * r)} faster overall, and destroying an enemy shot makes you attack ${28 + (r - 1) * 8}% faster for a moment`,
            modifyStatsMult: (s, r) => {
              s.cooldown /= 1 + 0.1 * r;
            },
            modifyMechanics: (m, r) => {
              m.riposteParry = true;
              m.riposteParryRank = Math.max(m.riposteParryRank, r);
            },
          },
          {
            id: 'k_wpn_2b',
            characterId: 'kensei',
            branchId: 'weapon',
            tier: 1,
            name: 'Velocity Edge',
            description: 'Your slash damage, critical-hit chance, and slash size grow with how much faster you move than normal. For every 1% of extra move speed you have, slashes gain 1% damage, 1.5% critical-hit chance, and 2% size. Rank 2 makes this growth 25% stronger.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_wpn_1'],
            prereqMode: 'any',
            x: 188,
            y: 300,
            accentHex: '#38bdf8',
            formatRank: () => `Slash damage, critical-hit chance, and size grow with your extra move speed (+1% damage, +1.5% critical hits, +2% size for every 1% extra speed)`,
            modifyMechanics: (m, r) => {
              m.velocityEdge = true;
              m.velocityEdgeRank = r;
            },
          },
          {
            id: 'k_wpn_3',
            characterId: 'kensei',
            branchId: 'weapon',
            tier: 2,
            name: 'Momentum Sheathe',
            description: 'Every 4th slash spends some Momentum to send out a mini Tempest Draw ring.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_wpn_2a', 'k_wpn_2b'],
            prereqMode: 'any',
            x: 135,
            y: 422,
            accentHex: '#38bdf8',
            formatRank: (r) => `Every 4th slash sends out a mini ring${r >= 2 ? ', and you throw 1 extra slash' : ''}`,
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
            name: 'Momentum Cashout',
            description: 'Stand still for a short moment and spend all of your Momentum on a wave of critical-hit slashes across the whole screen. The more Momentum you spend, the stronger it hits (2.5% more damage for every 1% of Momentum spent). Gale Step (SPACE) also comes back 1 second sooner.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['k_wpn_3'],
            prereqMode: 'any',
            x: 135,
            y: 530,
            accentHex: '#38bdf8',
            formatRank: () => `Stand still briefly to spend all Momentum on a critical-hit wave (2.5% more damage per 1% of Momentum spent). Gale Step is ready again 1 second sooner`,
            modifyStatsFlat: (s) => {
              s.critMultiplier += 0.3;
            },
            modifyMechanics: (m) => {
              m.momentumCashout = true;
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
            description: 'Momentum builds faster, and your top speed goes up.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 378,
            y: 175,
            accentHex: '#a78bfa',
            formatRank: (r) => `Momentum builds ${pct(0.1 * r)} faster, and your top speed is ${pct(0.05 * r)} higher`,
            modifyPassive: (p, r) => {
              p.buildTime = Math.max(0.7, p.buildTime * (1 - 0.1 * r));
              p.maxSpeedBonus += 0.05 * r;
            },
          },
          {
            id: 'k_pas_2a',
            characterId: 'kensei',
            branchId: 'passive',
            tier: 1,
            name: 'Relentless',
            description: 'Kills fill Momentum faster. While in Flow State, every 5th kill heals you for 8 health.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_pas_1'],
            prereqMode: 'any',
            x: 325,
            y: 300,
            accentHex: '#a78bfa',
            formatRank: (r) => `Kills fill ${pct(0.1 * r)} more Momentum, and kills in Flow State can heal you`,
            modifyPassive: (p, r) => {
              p.momentumOnKill += 0.1 * r;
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
            description: 'Dashing instantly fills your Momentum to full and keeps you in Flow State for a while after you stop.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_pas_1'],
            prereqMode: 'any',
            x: 431,
            y: 300,
            accentHex: '#a78bfa',
            formatRank: (r) => `Dashing fills Momentum to full and keeps Flow State going for ${(1.8 + r * 0.8).toFixed(1)} seconds`,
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
            name: 'Storm Aegis',
            description: 'Healing that would take you above full health instead fills a shield (up to half of your maximum health). While the shield is up, dashing or taking a hit releases it as a burst dealing damage equal to 250% of the remaining shield strength to enemies around you. Dashing while Momentum is full also gives you shield.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_pas_2a', 'k_pas_2b'],
            prereqMode: 'any',
            x: 378,
            y: 422,
            accentHex: '#a78bfa',
            formatRank: (r) => `Extra healing fills your shield (up to half your health). Dashing or getting hit releases the shield as a burst dealing 250% of its strength. Dashing at full Momentum grants ${12 + 6 * r} shield`,
            modifyMechanics: (m, r) => {
              m.stormAegis = true;
              m.stormAegisRank = r;
            },
          },
          {
            id: 'k_pas_key',
            characterId: 'kensei',
            branchId: 'passive',
            tier: 3,
            name: 'Endless Flow',
            description: 'While in Flow State, blades of wind automatically spin around you every 1.2 seconds and cut nearby enemies.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['k_pas_3'],
            prereqMode: 'any',
            x: 378,
            y: 530,
            accentHex: '#a78bfa',
            formatRank: () => `Wind blades automatically spin around you in Flow State, Flow State lasts up to 6 seconds after you stop, and your abilities recharge much faster in Flow State`,
            modifyPassive: (p) => {
              p.overdriveSustainDuration = Math.max(p.overdriveSustainDuration, 6.0);
              p.overdriveAbilityCdRate += 0.4;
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
            description: 'Your dash goes farther and cuts enemies harder as you pass through them.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 622,
            y: 175,
            accentHex: '#22d3ee',
            formatRank: (r) => `${pct(0.1 * r)} farther dashes, and ${pct(0.2 * r)} more dash damage`,
            modifyAbility: (id, params, r) => {
              if (id === 'gale_step') {
                params.dashDistanceMult *= 1 + 0.1 * r;
                params.dashDamageMult *= 1 + 0.2 * r;
              }
            },
          },
          {
            id: 'k_ab1_2a',
            characterId: 'kensei',
            branchId: 'ability1',
            tier: 1,
            name: 'Stored Kinetic',
            description: 'You can save 1 extra Gale Step dash per rank. For every saved dash you are holding, you attack 20% faster. Dashing makes your next slash always land a critical hit.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_ab1_1'],
            prereqMode: 'any',
            x: 569,
            y: 300,
            accentHex: '#22d3ee',
            formatRank: (r) => `${r} extra saved dash${r > 1 ? 'es' : ''}, 20% faster attacks for each saved dash, and your next slash after dashing always lands a critical hit`,
            modifyAbility: (id, params, r) => {
              if (id === 'gale_step') {
                params.maxChargesBonus += r;
              }
            },
            modifyMechanics: (m) => {
              m.storedKinetic = true;
            },
          },
          {
            id: 'k_ab1_2b',
            characterId: 'kensei',
            branchId: 'ability1',
            tier: 1,
            name: 'Cyclone Wake',
            description: 'The burst of wind at the end of Gale Step becomes a wider whirlwind that pulls enemies toward you instead of pushing them away.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_ab1_1'],
            prereqMode: 'any',
            x: 675,
            y: 300,
            accentHex: '#22d3ee',
            formatRank: (r) => `The end-of-dash burst becomes a wider whirlwind that pulls enemies inward, and deals ${pct(0.25 * r)} more damage`,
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
            description: 'If you dash shortly after using Tempest Draw, a second red slash ring bursts out where you land.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_ab1_2a', 'k_ab1_2b'],
            prereqMode: 'any',
            x: 622,
            y: 422,
            accentHex: '#22d3ee',
            formatRank: (r) => `Dash soon after Tempest Draw (E) to trigger a red slash ring where you land, and Gale Step is ready again ${pct(1 - Math.pow(0.9, r))} sooner`,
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
            description: 'Every dash leaves a delayed shadow slash behind you and makes the burst where you land 100% stronger.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['k_ab1_3'],
            prereqMode: 'any',
            x: 622,
            y: 530,
            accentHex: '#22d3ee',
            formatRank: () => `A delayed shadow slash is left behind every dash, and the landing burst deals 100% more damage`,
            modifyAbility: (id, params) => {
              if (id === 'gale_step') {
                params.dashWakeEcho = true;
                params.dashFinishBurstDamageMult *= 2;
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
            description: 'Tempest Draw (E) reaches more enemies around you and deals more damage.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 865,
            y: 175,
            accentHex: '#f43f5e',
            formatRank: (r) => `Tempest Draw reaches ${pct(0.1 * r)} farther and deals ${pct(0.2 * r)} more damage`,
            modifyAbility: (id, params, r) => {
              if (id === 'tempest_draw') {
                params.radiusMult *= 1 + 0.1 * r;
                params.damageMult *= 1 + 0.2 * r;
              }
            },
          },
          {
            id: 'k_ab2_2a',
            characterId: 'kensei',
            branchId: 'ability2',
            tier: 1,
            name: 'Skybreaker',
            description: 'Tempest Draw pulls enemies toward you and launches them into the air. When they land, they take damage equal to 60% of your weapon damage plus 7% to 20% of their max health, depending on launch height. Your slashes and Gale Step hits on enemies in the air always land critical hits.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_ab2_1'],
            prereqMode: 'any',
            x: 812,
            y: 300,
            accentHex: '#f43f5e',
            formatRank: (r) => `Tempest Draw pulls enemies in and launches them. Landing deals damage equal to 60% of your weapon damage plus 7% to 20% of their max health. Hits on airborne enemies always land critical hits, and Tempest Draw is ready again ${pct(1 - Math.pow(0.9, r))} sooner`,
            modifyAbility: (id, params, r) => {
              if (id === 'tempest_draw') {
                params.cooldownMult *= Math.pow(0.9, r);
              }
            },
            modifyMechanics: (m) => {
              m.skybreaker = true;
            },
          },
          {
            id: 'k_ab2_2b',
            characterId: 'kensei',
            branchId: 'ability2',
            tier: 1,
            name: 'Crimson Price',
            description: 'Using Tempest Draw costs you 15% of your current health (it can never kill you). In return, Tempest Draw is twice as wide, and for 4 seconds all of your damage goes up by 1% for every 1% of health you are missing. Kills inside Tempest Draw still heal you, and extra healing that goes above full health fills your shield.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_ab2_1'],
            prereqMode: 'any',
            x: 918,
            y: 300,
            accentHex: '#f43f5e',
            formatRank: (r) => `Pay 15% of your current health. Tempest Draw is twice as wide. You deal 1% more damage for every 1% of health missing for 4 seconds, and kills inside it heal you for ${3 * r} health each`,
            modifyAbility: (id, params, r) => {
              if (id === 'tempest_draw') {
                params.healPerKill += 3 * r;
                params.healCap = Math.max(params.healCap, 14 + 10 * r);
              }
            },
            modifyMechanics: (m, r) => {
              m.crimsonPrice = true;
              m.crimsonPriceRank = r;
            },
          },
          {
            id: 'k_ab2_3',
            characterId: 'kensei',
            branchId: 'ability2',
            tier: 2,
            name: 'Chain Draw',
            description: 'Killing 3 or more enemies with one Tempest Draw makes Tempest Draw ready again 25% sooner and gives you back 1 dash.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_ab2_2a', 'k_ab2_2b'],
            prereqMode: 'any',
            x: 865,
            y: 422,
            accentHex: '#f43f5e',
            formatRank: (r) => `Kill 3 or more enemies with Tempest Draw to make it ready again 25% sooner and regain 1 dash, and Tempest Draw deals ${pct(0.15 * r)} more damage`,
            modifyAbility: (id, params, r) => {
              if (id === 'tempest_draw') {
                params.damageMult *= 1 + 0.15 * r;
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
            description: 'Enemies hit by Tempest Draw are marked, and the whole ring cuts a second time a moment later. Enemies below 25% health are killed outright.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['k_ab2_3'],
            prereqMode: 'any',
            x: 865,
            y: 530,
            accentHex: '#f43f5e',
            formatRank: () => `The ring cuts a second time shortly after, and enemies below 25% health are killed outright`,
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
            description: 'Your arrows deal more damage, fly faster, and at higher ranks pass through more enemies.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 135,
            y: 175,
            accentHex: '#34d399',
            formatRank: (r) => `${pct(0.15 * r)} more arrow damage${Math.floor(r / 2) > 0 ? `, and arrows pass through ${Math.floor(r / 2)} more ${Math.floor(r / 2) === 1 ? 'enemy' : 'enemies'}` : ''}, and arrows fly ${pct(0.04 * r)} faster`,
            modifyStatsFlat: (s, r) => {
              s.pierce += Math.floor(r / 2);
            },
            modifyStatsMult: (s, r) => {
              s.damage *= 1 + 0.15 * r;
              s.projectileSpeed *= 1 + 0.04 * r;
            },
          },
          {
            id: 'y_wpn_2a',
            characterId: 'yumi',
            branchId: 'weapon',
            tier: 1,
            name: 'Tether Pin',
            description: 'Your arrows pin enemies in place (up to 5 pins at once, 6 at rank 2). Each pin slows the enemy by 8% and stores 20% of that damage (25% at rank 2). Hitting a pinned enemy with Piercing Dawn or Starfall Volley releases all of the stored damage in an explosion around it.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_wpn_1'],
            prereqMode: 'any',
            x: 82,
            y: 300,
            accentHex: '#34d399',
            formatRank: (r) => `Arrows pin enemies (up to ${4 + r} pins, each slowing by 8% and storing ${15 + 5 * r}% of the damage), and your critical-hit chance rises by ${pct(0.1 * r)}`,
            modifyStatsFlat: (s, r) => {
              s.critChance += 0.1 * r;
            },
            modifyMechanics: (m, r) => {
              m.tetherPin = true;
              m.tetherPinRank = Math.max(m.tetherPinRank, r);
            },
          },
          {
            id: 'y_wpn_2b',
            characterId: 'yumi',
            branchId: 'weapon',
            tier: 1,
            name: 'Volley Cadence',
            description: 'Every 3rd arrow you shoot automatically splits into 2 extra arrows angled off to the sides (3 extra at rank 2).',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_wpn_1'],
            prereqMode: 'any',
            x: 188,
            y: 300,
            accentHex: '#34d399',
            formatRank: (r) => `${1 + r} extra angled arrows every 3rd shot, and you shoot ${pct(0.1 * r)} faster`,
            modifyStatsMult: (s, r) => {
              s.cooldown /= 1 + 0.1 * r;
            },
            modifyMechanics: (m, r) => {
              m.volleyCadence = true;
              m.volleyCadenceRank = Math.max(m.volleyCadenceRank, r);
            },
          },
          {
            id: 'y_wpn_3',
            characterId: 'yumi',
            branchId: 'weapon',
            tier: 2,
            name: 'Overdraw',
            description: 'Shots fired while you are standing still pass through 2 extra enemies, and Piercing Dawn (SPACE) is ready again a little sooner.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_wpn_2a', 'y_wpn_2b'],
            prereqMode: 'any',
            x: 135,
            y: 422,
            accentHex: '#34d399',
            formatRank: (r) => `Shots while standing still pass through 2 extra enemies and make Piercing Dawn ready again sooner${r >= 2 ? ', and you fire 1 extra arrow' : ''}`,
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
            description: 'The farther an arrow flies, the more damage it deals (up to 65% more). Critical hits from far away burst into spirit shards that damage nearby enemies.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['y_wpn_3'],
            prereqMode: 'any',
            x: 135,
            y: 530,
            accentHex: '#34d399',
            formatRank: () => `Arrows deal up to 65% more damage the farther they fly, and long-range critical hits burst into spirit shards`,
            modifyStatsFlat: (s) => {
              s.pierce += 3;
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
            description: 'Long shots trigger sooner (closer enemies count) and deal more damage.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 378,
            y: 175,
            accentHex: '#a78bfa',
            formatRank: (r) => `Long shots deal ${pct(0.25 * r)} more damage and trigger from closer away`,
            modifyPassive: (p, r) => {
              p.longshotDamageBonus += 0.25 * r;
              p.longshotRange = Math.max(115, p.longshotRange - 25 * r);
            },
          },
          {
            id: 'y_pas_2a',
            characterId: 'yumi',
            branchId: 'passive',
            tier: 1,
            name: 'Bastion Draw',
            description: 'While you are standing still, every 1% of damage reduction you have makes Piercing Dawn charge 2% faster and makes your critical hits deal 1.5% more damage. Standing still also builds Focus.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_pas_1'],
            prereqMode: 'any',
            x: 325,
            y: 300,
            accentHex: '#a78bfa',
            formatRank: (r) => `Standing still builds Focus ${pct(0.2 * r)} faster each second, you take ${pct(0.1 * r)} less damage, and damage reduction also speeds up Piercing Dawn charging and strengthens critical hits`,
            modifyStatsFlat: (s, r) => {
              s.damageReduction += 0.1 * r;
            },
            modifyPassive: (p, r) => {
              p.standStillFocusRate += 0.2 * r;
            },
            modifyMechanics: (m) => {
              m.bastionDraw = true;
            },
          },
          {
            id: 'y_pas_2b',
            characterId: 'yumi',
            branchId: 'passive',
            tier: 1,
            name: "Skirmisher's Eye",
            description: 'Every critical hit refills your Focus and gives you a burst of speed (20% faster for 1.8 seconds).',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_pas_1'],
            prereqMode: 'any',
            x: 431,
            y: 300,
            accentHex: '#a78bfa',
            formatRank: (r) => `Critical hits refill Focus and give a burst of speed, and Focus can grant ${pct(0.05 * r)} more critical-hit chance`,
            modifyPassive: (p, r) => {
              p.maxCritBonus += 0.05 * r;
              p.maxSpeedBonus += 0.05 * r;
            },
            modifyMechanics: (m, r) => {
              m.skirmisherEye = true;
              m.skirmisherEyeRank = Math.max(m.skirmisherEyeRank, r);
            },
          },
          {
            id: 'y_pas_3',
            characterId: 'yumi',
            branchId: 'passive',
            tier: 2,
            name: 'Marked Prey',
            description: 'When Focus is full, your critical hits call down an extra arrow from the sky right onto the enemy you hit.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_pas_2a', 'y_pas_2b'],
            prereqMode: 'any',
            x: 378,
            y: 422,
            accentHex: '#a78bfa',
            formatRank: (r) => `Critical hits at full Focus call down an extra sky arrow (more often at rank 2), and full Focus deals ${pct(0.2 * r)} more damage`,
            modifyPassive: (p, r) => {
              p.overdriveDamageBonus += 0.2 * r;
            },
            modifyMechanics: (m, r) => {
              m.markedPrey = true;
              m.markedPreyRank = Math.max(m.markedPreyRank, r);
            },
          },
          {
            id: 'y_pas_key',
            characterId: 'yumi',
            branchId: 'passive',
            tier: 3,
            name: 'Eagle Sovereign',
            description: 'While Focus is full, every shot counts as a long shot, and every critical hit sends a spirit shard flying to a nearby enemy.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['y_pas_3'],
            prereqMode: 'any',
            x: 378,
            y: 530,
            accentHex: '#a78bfa',
            formatRank: () => `At full Focus every shot counts as a long shot, and critical hits send spirit shards to nearby enemies`,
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
            description: 'Piercing Dawn charges faster and deals more damage.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 622,
            y: 175,
            accentHex: '#2dd4bf',
            formatRank: (r) => `Piercing Dawn charges ${(0.2 * r).toFixed(2)} seconds faster and deals ${pct(0.15 * r)} more damage`,
            modifyAbility: (id, params, r) => {
              if (id === 'piercing_dawn') {
                params.chargeDuration = Math.max(0.35, params.chargeDuration - 0.2 * r);
                params.damageMult *= 1 + 0.15 * r;
              }
            },
          },
          {
            id: 'y_ab1_2a',
            characterId: 'yumi',
            branchId: 'ability1',
            tier: 1,
            name: 'Over-Pierce Refraction',
            description: 'When an arrow or Piercing Dawn lance reaches the end of its flight, however many extra enemies it could still pass through turn into spirit shards that hunt nearby enemies. If there is no enemy nearby, Starfall Volley (E) is ready again sooner instead.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_ab1_1'],
            prereqMode: 'any',
            x: 569,
            y: 300,
            accentHex: '#2dd4bf',
            formatRank: (r) => `Unused passes become homing spirit shards (up to ${4 + 2 * r}), or Starfall Volley is ready again sooner`,
            modifyMechanics: (m, r) => {
              m.overPierceRefraction = true;
              m.overPierceRefractionRank = Math.max(m.overPierceRefractionRank, r);
            },
          },
          {
            id: 'y_ab1_2b',
            characterId: 'yumi',
            branchId: 'ability1',
            tier: 1,
            name: 'Solar Nova',
            description: 'Every enemy Piercing Dawn passes through explodes in a wide burst of light that damages nearby enemies.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_ab1_1'],
            prereqMode: 'any',
            x: 675,
            y: 300,
            accentHex: '#2dd4bf',
            formatRank: (r) => `A wide explosion happens for every enemy Piercing Dawn passes through, and it grows wider each rank`,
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
            name: 'Ghost Anchor',
            description: 'Firing Piercing Dawn makes you leap backward to safety and leaves a small ring of falling arrows where you stood. For 1.5 seconds after leaping, you still count as standing still for bonuses that need you to stay put.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_ab1_2a', 'y_ab1_2b'],
            prereqMode: 'any',
            x: 622,
            y: 422,
            accentHex: '#2dd4bf',
            formatRank: (r) => `Leaping back after Piercing Dawn leaves falling arrows where you stood, you keep your standing-still bonuses for 1.5 seconds, and you take ${pct(0.1 * r)} less damage while charging`,
            modifyAbility: (id, params, r) => {
              if (id === 'piercing_dawn') {
                params.chargeArmorBonus += 0.1 * r;
                params.cooldownMult *= Math.pow(0.9, r);
              }
            },
            modifyMechanics: (m, r) => {
              m.ghostAnchor = true;
              m.ghostAnchorRank = Math.max(m.ghostAnchorRank, r);
            },
          },
          {
            id: 'y_ab1_key',
            characterId: 'yumi',
            branchId: 'ability1',
            tier: 3,
            name: 'Dawnbreaker',
            description: 'While charging Piercing Dawn you can keep moving (slowly), and firing it at full charge launches 3 lances that come together in the middle.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['y_ab1_3'],
            prereqMode: 'any',
            x: 622,
            y: 530,
            accentHex: '#2dd4bf',
            formatRank: () => `Move slowly while charging, and fire 3 lances at full charge`,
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
            description: 'Starfall Volley (E) covers a wider area and calls down more arrows.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 865,
            y: 175,
            accentHex: '#fbbf24',
            formatRank: (r) => `Starfall Volley covers a ${pct(0.25 * r)} wider area and drops ${2 * r} more arrows`,
            modifyAbility: (id, params, r) => {
              if (id === 'starfall_volley') {
                params.radiusMult *= 1 + 0.25 * r;
                params.arrowCount += 2 * r;
              }
            },
          },
          {
            id: 'y_ab2_2a',
            characterId: 'yumi',
            branchId: 'ability2',
            tier: 1,
            name: 'Brittle Frost',
            description: 'Starfall Volley arrows chill enemies and slow them down. Slowed-down enemies take 1% more critical-hit damage for every 1% they are slowed. Critical hits on slowed-down enemies make the slowing last longer and spread it to nearby enemies.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_ab2_1'],
            prereqMode: 'any',
            x: 812,
            y: 300,
            accentHex: '#fbbf24',
            formatRank: (r) => `Starfall Volley slows enemies for ${(2.4 * r).toFixed(1)} seconds. Slowed-down enemies take more critical-hit damage, and critical hits on them extend and spread the slowing`,
            modifyAbility: (id, params, r) => {
              if (id === 'starfall_volley') {
                params.starfallSlowDuration = Math.max(params.starfallSlowDuration, 2.4 * r);
              }
            },
            modifyMechanics: (m) => {
              m.brittleFrost = true;
            },
          },
          {
            id: 'y_ab2_2b',
            characterId: 'yumi',
            branchId: 'ability2',
            tier: 1,
            name: 'Cinder Cadence',
            description: 'Burn damage ticks faster when you attack faster. Pulling or pushing a burning enemy with Supernova Seal or Solar Nova instantly deals a full second of burning damage.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_ab2_1'],
            prereqMode: 'any',
            x: 918,
            y: 300,
            accentHex: '#fbbf24',
            formatRank: (r) => `Burning ticks as fast as you attack${r >= 2 ? ' (25% faster at rank 2)' : ''}, and pulling or pushing burning enemies instantly deals a second of burning damage`,
            modifyMechanics: (m, r) => {
              m.cinderCadence = true;
              m.cinderCadenceRank = Math.max(m.cinderCadenceRank, r);
            },
          },
          {
            id: 'y_ab2_3',
            characterId: 'yumi',
            branchId: 'ability2',
            tier: 2,
            name: 'Guiding Star',
            description: 'Hitting a slowed-down, burning, or marked enemy with your bow or Piercing Dawn calls down an extra arrow from the sky.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_ab2_2a', 'y_ab2_2b'],
            prereqMode: 'any',
            x: 865,
            y: 422,
            accentHex: '#fbbf24',
            formatRank: (r) => `Hits on slowed-down, burning, or marked enemies call down extra sky arrows, and Starfall Volley is ready again ${pct(1 - Math.pow(0.9, r))} sooner`,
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
            description: 'Starfall Volley first pulls every enemy to the center, then a golden arrow drops in the middle.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['y_ab2_3'],
            prereqMode: 'any',
            x: 865,
            y: 530,
            accentHex: '#fbbf24',
            formatRank: () => `Pulls all enemies to the center, then a golden arrow drops`,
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

export const MAX_COMPLETED_BRANCHES = 2;

/**
 * Total earnable skill points: enough to fully complete the two largest branches
 * of this character's tree, so a run can master at most two full paths.
 */
export function getSkillPointCap(characterId: string): number {
  const tree = getSkillTreeForCharacter(characterId);
  const branchTotals = tree.branches
    .map((branch) => branch.nodes.reduce((sum, node) => sum + node.maxRank, 0))
    .sort((a, b) => b - a);
  let cap = 0;
  for (let i = 0; i < Math.min(MAX_COMPLETED_BRANCHES, branchTotals.length); i++) {
    cap += branchTotals[i]!;
  }
  return cap;
}

export function getTotalMaxSkillPoints(characterId: string): number {
  const tree = getSkillTreeForCharacter(characterId);
  let total = 0;
  for (let i = 0; i < tree.branches.length; i++) {
    const nodes = tree.branches[i]!.nodes;
    for (let j = 0; j < nodes.length; j++) {
      total += nodes[j]!.maxRank;
    }
  }
  return total;
}

export function hasRemainingSkillTreeCapacity(
  characterId: string,
  skillRanks: Readonly<Record<string, number>>,
  unspentPoints: number,
): boolean {
  return getTotalInvestedPoints(skillRanks) + unspentPoints < getSkillPointCap(characterId);
}

/**
 * Branch-investment gate per tier: descending to Tier 1/2/3 requires 1/3/5
 * points already invested in that same branch. Tier 1 opens after a single
 * point in the starter, so splashing a second branch unlocks a mechanic
 * immediately instead of forcing a flat-damage tax first. Tier 0 is ungated.
 */
export const TIER_BRANCH_INVESTMENT_REQUIREMENTS: Record<0 | 1 | 2 | 3, number> = {
  0: 0,
  1: 1,
  2: 3,
  3: 5,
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
