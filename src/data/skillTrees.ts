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
        { name: 'Backblast Nozzle', description: 'Each rank adds 15% hammer damage. Every swing vents a rocket backblast behind you. It shoves enemies at your back and burns them.',
          modifyStatsMult(s, r) { s.damage *= 1 + 0.15 * r; } },
        { name: 'Home Run', description: 'Perfect Impacts bat enemies flat at high speed so they bowl through other enemies and shatter pillars. It passes through 2 more enemies per rank.' },
        { name: 'Molten Wake', description: 'Swings leave a burning slag arc on the ground that slows enemies. Hitting burning enemies with another rocket blast detonates the slag. Each rank makes the detonation wider and stronger.' },
        { name: 'Meteor Spike', description: 'Hitting an airborne enemy spikes them straight into the floor, creating a crater shockwave that bounces nearby enemies upward. Damage and bounce radius grow per rank.' },
        { name: 'World Breaker', description: 'Every fourth swing, or your first swing after Jet Ram, leaps onto the densest nearby cluster and slams for triple damage. The slam cracks the ground and shatters pillars on contact.' },
      ]),
      forgeBranch('passive', 'pas', 'Furnace Pressure', 'PASSIVE', '#ff5252', 378, [
        { name: 'Pressurized Hull', description: 'Each rank adds 15 max shield, builds Pressure 10% faster, and makes taking shield damage vent a short steam burst that pushes melee attackers back.' },
        { name: 'Slag Siphon', description: 'Slamming an enemy into a wall, pillar, or another enemy vents a molten spark that snaps back to you, restoring shield and Pressure per rank.' },
        { name: 'Redline Valve', description: 'When your shield breaks, spend up to 40 Pressure to create an instant emergency shield. It destroys nearby enemy shots. Each rank strengthens the conversion.' },
        { name: 'Boiling Point', description: 'While in Overdrive, your hammer swings bat enemy shots back as explosive embers. Each rank extends Overdrive by 1 second and enlarges the ember blast.',
          modifyPassive(p, r) { p.decayTime += r * 1.0; } },
        { name: 'Meltdown', description: 'Overdrive never expires while you keep hitting enemies or blocking damage. Heat climbs into Redline and grows your swing speed and size. When you stop fighting, vent all stored heat in a nova. The nova restores shield for each kill.' },
      ]),
      forgeBranch('ability1', 'ab1', 'Jet Ram', 'SPACE', '#fb923c', 622, [
        { name: 'Afterburner Trail', description: 'Each rank lets Jet Ram become ready again 10% sooner and leaves a rocket slipstream behind you. It boosts your move speed and slows chasing enemies.',
          modifyAbility(id, p, r) { if (id === 'jet_ram') { p.cooldownMult *= 1 - 0.10 * r; } } },
        { name: 'Cowcatcher', description: 'Scoop and pin up to 2 enemies per rank onto your hammer during the charge. Crashing into a wall, pillar, or Brute slams all pinned enemies together and stuns them.' },
        { name: 'Thruster Drift', description: 'Steer mid-charge. Grazing enemy shots pulls them into your thruster to extend your charge and enlarge your crash blast. Each rank tightens your turns and lengthens the boost.' },
        { name: 'Piledriver Bounce', description: 'Crashing into an Elite, Boss, or pillar launches you upward off the impact so you slam down a second time on the same spot. Second slam damage and shield gain grow per rank.' },
        { name: 'Freight Train', description: 'Store a second charge. Crashing lets you immediately chain the next ram in a new direction, carrying pinned enemies with you, resetting your hammer swing timing, and doubling knockback on the final crash.',
          modifyAbility(id, p) { if (id === 'jet_ram') p.maxChargesBonus++; } },
      ]),
      forgeBranch('ability2', 'ab2', 'Forge Bastion', 'E', '#ffd166', 865, [
        { name: 'Anvil Foundation', description: 'Each rank widens the ring by 15%, restores 5 more shield each second inside, and turns dropping the ring into a slam that launches enemies and cracks nearby pillars.',
          modifyAbility(id, p, r) { if (id === 'forge_bastion') p.radius *= 1 + 0.15 * r; } },
        { name: 'Thunderdome', description: 'The ring border becomes a one-way magnetic cage. Enemies inside cannot walk out, and knocking them into the rim bounces them back toward the center as a wall-slam. Bounce force and slam damage grow per rank.' },
        { name: 'Smelter Dome', description: 'Enemy shots crossing the ring melt into suspended slag orbs. Swinging your hammer bats those orbs outward as piercing molten shrapnel. More shrapnel and shield per melted shot per rank.' },
        { name: 'Anvil Resonance', description: 'Every hammer swing or Jet Ram crash inside the ring makes the floor ring like an anvil, sending a delayed shockwave from the center that lifts enemies airborne. Damage and lift grow per rank.' },
        { name: 'Walking Fortress', description: 'Carry the ring with you as you move. Its rim shoves enemies and deflects shots. Press E again early to collapse the ring into a magnetic implosion. The implosion pulls every nearby enemy into a guaranteed Perfect Impact.' },
      ]),
    ],
  },
  kyoka: {
    characterId: 'kyoka',
    name: 'Prism Alchemy',
    originName: 'Prism Core',
    originX: 500,
    originY: 66,
    branches: [
      {
        id: 'magazine',
        name: 'Crystal Chamber',
        slotLabel: 'WEAPON',
        accentHex: '#22d3ee',
        nodes: [
          {
            id: 'ky_mag_1',
            characterId: 'kyoka',
            branchId: 'magazine',
            tier: 0,
            name: 'Faceted Magazine',
            description: 'Your crystal magazine holds more shards, deals slightly more shard damage, and reloads faster naturally.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 135,
            y: 175,
            accentHex: '#22d3ee',
            formatRank: (r) => `${5 * r} extra shards, ${pct(0.10 * r)} faster natural reload, and ${pct(0.10 * r)} more shard damage${r >= 2 ? `, and every ${r >= 4 ? '4th' : '6th'} shard grows bigger and pierces 1 extra enemy` : ''}`,
            modifyStatsMult: (s, r) => {
              s.damage *= 1 + 0.10 * r;
            },
          },
          {
            id: 'ky_mag_2a',
            characterId: 'kyoka',
            branchId: 'magazine',
            tier: 1,
            name: 'Final Cut',
            description: 'Starve the clip for spiking power. The last quarter of your magazine deals much more damage and lands far more critical hits.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['ky_mag_1'],
            prereqMode: 'any',
            x: 82,
            y: 300,
            accentHex: '#22d3ee',
            formatRank: (r) => `Final ${r >= 2 ? '35%' : '25%'} of the clip deals ${r >= 2 ? '80%' : '50%'} more damage with ${r >= 2 ? '40%' : '25%'} higher critical-hit chance${r >= 2 ? ', passes through 1 extra enemy, and lifts targets upward' : ''}`,
          },
          {
            id: 'ky_mag_2b',
            characterId: 'kyoka',
            branchId: 'magazine',
            tier: 1,
            name: 'Recycle Matrix',
            description: 'Critical hits and Detonator splashes against Fracture-Marked enemies can refund 1 shard right back into your clip (up to 4 each second).',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['ky_mag_1'],
            prereqMode: 'any',
            x: 188,
            y: 300,
            accentHex: '#22d3ee',
            formatRank: (r) => `${r >= 2 ? '100%' : '50%'} chance to refund 1 shard (up to ${r >= 2 ? 10 : 5} per second)${r >= 2 ? ' and each refund fires a free cyan spark at the nearest enemy' : ''}`,
          },
          {
            id: 'ky_mag_3',
            characterId: 'kyoka',
            branchId: 'magazine',
            tier: 2,
            name: 'Shatter Reload',
            description: 'Emptying your clip naturally releases a crystal pulse that pushes, slows, chips pillars, and applies Fracture Marks to nearby enemies.',
            shape: 'major',
            isKeystone: false,
            maxRank: 3,
            prereqIds: ['ky_mag_2a', 'ky_mag_2b'],
            prereqMode: 'any',
            x: 135,
            y: 422,
            accentHex: '#22d3ee',
            formatRank: (r) => `Natural reload pulse applies ${r} Fracture ${r === 1 ? 'Mark' : 'Marks'} and reloads ${pct(0.10 * r)} faster${r >= 2 ? ', erases nearby enemy shots' : ''}${r >= 3 ? ', and lifts enemies upward' : ''}`,
          },
          {
            id: 'ky_mag_key',
            characterId: 'kyoka',
            branchId: 'magazine',
            tier: 3,
            name: 'Spent-Core Mine',
            description: 'Finishing a natural reload tosses your spent crystal core forward as a spinning mine that pulls enemies slightly and bursts based on your active ammo mode. Primer adds 5 Fracture Marks. Detonator shatters pillars with heavy knockback. Lance fires 8 piercing shards outward.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['ky_mag_3'],
            prereqMode: 'any',
            x: 135,
            y: 530,
            accentHex: '#22d3ee',
            formatRank: () => 'Natural reload tosses a spinning crystal mine tied to your ammo mode, and reloads 25% faster while a mine is armed',
          },
        ],
      },
      {
        id: 'alchemy',
        name: 'Cross-Alchemy',
        slotLabel: 'PASSIVE',
        accentHex: '#d946ef',
        nodes: [
          {
            id: 'ky_alc_1',
            characterId: 'kyoka',
            branchId: 'alchemy',
            tier: 0,
            name: 'Deep Refraction',
            description: 'Raises the maximum Fracture Marks on an enemy, boosts the critical-hit bonus of each mark, and widens Detonator crystal splashes.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 378,
            y: 175,
            accentHex: '#d946ef',
            formatRank: (r) => `${2 * r} higher Fracture Mark cap, ${pct(0.02 * r)} extra bonus damage per mark, ${pct(0.01 * r)} more critical-hit chance per mark, and ${pct(0.10 * r)} wider Detonator splash`,
          },
          {
            id: 'ky_alc_2a',
            characterId: 'kyoka',
            branchId: 'alchemy',
            tier: 1,
            name: 'Plague Lattice',
            description: 'Primer hits on enemies with 5 or more Fracture Marks spread marks to nearby enemies. Killing a marked enemy shatters half its marks outward.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['ky_alc_1'],
            prereqMode: 'any',
            x: 325,
            y: 300,
            accentHex: '#d946ef',
            formatRank: (r) => `Spreads ${r} Fracture ${r === 1 ? 'Mark' : 'Marks'} starting at ${r >= 2 ? 4 : 5} marks (to up to ${r >= 2 ? 4 : 2} enemies) and shatters marks on kills`,
          },
          {
            id: 'ky_alc_2b',
            characterId: 'kyoka',
            branchId: 'alchemy',
            tier: 1,
            name: 'Siege Crystal',
            description: 'Detonator splashes deal extra damage to pillars and launch enemies harder. Lance shards pierce extra enemies and hit harder after each enemy pierced.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['ky_alc_1'],
            prereqMode: 'any',
            x: 431,
            y: 300,
            accentHex: '#d946ef',
            formatRank: (r) => `Detonator deals ${pct(0.5 * r)} more pillar damage (${pct(1 + 0.5 * r)} of the hit's damage); Lance gains ${r} extra pierce and ${pct(0.2 * r)} more damage per enemy pierced${r >= 2 ? ', bursting a Detonator splash on its 3rd enemy hit' : ''}`,
          },
          {
            id: 'ky_alc_3',
            characterId: 'kyoka',
            branchId: 'alchemy',
            tier: 2,
            name: 'Catalytic Bridge',
            description: 'Cross-wire your ammo modes. Detonator splashes on marked enemies add a Fracture Mark to nearby targets. Lance critical hits trigger a mini Detonator splash on enemies with 3 or more marks. Primer hits on enemies at 8 or more marks fire a free Lance echo.',
            shape: 'major',
            isKeystone: false,
            maxRank: 3,
            prereqIds: ['ky_alc_2a', 'ky_alc_2b'],
            prereqMode: 'any',
            x: 378,
            y: 422,
            accentHex: '#d946ef',
            formatRank: (r) => `Cross-ammo echoes fire at ${pct(0.75 + 0.25 * r)} strength (Lance splash at ${Math.max(1, 4 - r)} marks, Primer Lance echo at ${Math.max(6, 9 - r)} marks)`,
          },
          {
            id: 'ky_alc_key',
            characterId: 'kyoka',
            branchId: 'alchemy',
            tier: 3,
            name: 'Chromatic Collapse',
            description: 'Hitting a maximally Fracture-Marked enemy with Detonator or Lance consumes half the marks to erupt in a crystal shockwave. It launches and slows nearby enemies, arcs lightning to 3 targets, and triggers hit-based item effects at full strength.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['ky_alc_3'],
            prereqMode: 'any',
            x: 378,
            y: 530,
            accentHex: '#d946ef',
            formatRank: () => 'Detonator and Lance trigger a full-strength crystal shockwave on max-marked enemies',
          },
        ],
      },
      {
        id: 'shift',
        name: 'Shift Tempo',
        slotLabel: 'SPACE',
        accentHex: '#a855f7',
        nodes: [
          {
            id: 'ky_shf_1',
            characterId: 'kyoka',
            branchId: 'shift',
            tier: 0,
            name: 'Quick Prism',
            description: 'Prism Shift (SPACE) is ready again sooner and gives you a brief fire-rate surge each time you snap to a new ammo mode.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 622,
            y: 175,
            accentHex: '#a855f7',
            formatRank: (r) => `Prism Shift is ready again ${pct(0.10 * r)} sooner and grants ${pct(0.15 * r)} faster firing${r >= 2 ? ` and ${pct(0.10 * r)} speed burst` : ''} for 1.2 seconds${r >= 4 ? ', marking nearby enemies on shift' : ''}`,
            modifyAbility: (id, p, r) => {
              if (id === 'prism_shift') {
                p.cooldownMult *= 1 - 0.10 * r;
                p.shiftAspdBonus = 0.15 * r;
                p.shiftAspdDuration = 1.2;
              }
            },
          },
          {
            id: 'ky_shf_2a',
            characterId: 'kyoka',
            branchId: 'shift',
            tier: 1,
            name: 'Overflow Dump',
            description: 'Rewards early-clip swaps. Shifting with leftover shards fires a fan of bonus shards matching the ammo mode you just left.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['ky_shf_1'],
            prereqMode: 'any',
            x: 569,
            y: 300,
            accentHex: '#a855f7',
            formatRank: (r) => `Dumps up to ${r >= 2 ? 10 : 5} shards from your previous mode when shifting early at ${r >= 2 ? '125%' : '100%'} damage${r >= 2 ? ', piercing 1 extra enemy' : ''}`,
          },
          {
            id: 'ky_shf_2b',
            characterId: 'kyoka',
            branchId: 'shift',
            tier: 1,
            name: 'Prism Parry',
            description: 'Briefly spinning the chamber shatters nearby enemy shots. Every shattered shot makes Prism Shift ready again sooner and grants shield.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['ky_shf_1'],
            prereqMode: 'any',
            x: 675,
            y: 300,
            accentHex: '#a855f7',
            formatRank: (r) => `Shatters enemy shots for ${r >= 2 ? '0.65' : '0.45'} seconds within ${r >= 2 ? 175 : 150} range, granting ${r >= 2 ? 15 : 10} shield each`,
            modifyAbility: (id, p, r) => {
              if (id === 'prism_shift') {
                p.shiftParryRadius = r >= 2 ? 175 : 150;
                p.shiftParryDuration = r >= 2 ? 0.65 : 0.45;
                p.shiftParryShield = r >= 2 ? 15 : 10;
              }
            },
          },
          {
            id: 'ky_shf_3',
            characterId: 'kyoka',
            branchId: 'shift',
            tier: 2,
            name: 'Harmonic Echo',
            description: 'After shifting, every 3rd shot also fires a smaller ghost shard matching your previous ammo mode.',
            shape: 'major',
            isKeystone: false,
            maxRank: 3,
            prereqIds: ['ky_shf_2a', 'ky_shf_2b'],
            prereqMode: 'any',
            x: 622,
            y: 422,
            accentHex: '#a855f7',
            formatRank: (r) => `Echoes your previous mode every ${r >= 3 ? '2nd' : '3rd'} shot at ${pct(0.75 + 0.25 * (r - 1))} damage for ${(2.5 + 0.5 * (r - 1)).toFixed(1)} seconds`,
          },
          {
            id: 'ky_shf_key',
            characterId: 'kyoka',
            branchId: 'shift',
            tier: 3,
            name: 'Triad Lock',
            description: 'Save 1 extra Prism Shift charge. Cycling through all 3 ammo modes within 6 seconds locks the chamber in Triad Resonance for 3.5 seconds: ammo never runs out, you fire 25% faster, and every shot stacks Fracture Marks, bursts like Detonator, and pierces like Lance.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['ky_shf_3'],
            prereqMode: 'any',
            x: 622,
            y: 530,
            accentHex: '#a855f7',
            formatRank: () => '1 extra Prism Shift charge, and cycling all 3 modes combines every ammo trait for 3.5 seconds with +25% fire rate and +25% critical-hit chance',
            modifyAbility: (id, p) => {
              if (id === 'prism_shift') p.maxChargesBonus += 1;
            },
          },
        ],
      },
      {
        id: 'lens',
        name: 'Spatial Refraction',
        slotLabel: 'E',
        accentHex: '#38bdf8',
        nodes: [
          {
            id: 'ky_lns_1',
            characterId: 'kyoka',
            branchId: 'lens',
            tier: 0,
            name: 'Wide Aperture',
            description: 'Prism Gem (E) grows a wider gem field, lasts longer, and gives you a stronger speed burst when you step inside it.',
            shape: 'minor',
            isKeystone: false,
            maxRank: 4,
            prereqIds: [],
            prereqMode: 'any',
            x: 865,
            y: 175,
            accentHex: '#38bdf8',
            formatRank: (r) => `${pct(0.15 * r)} wider gem field, ${r} extra ${r === 1 ? 'second' : 'seconds'} duration, and +${(0.1 * r).toFixed(1)} stronger speed burst per rank`,
            modifyAbility: (id, p, r) => {
              if (id === 'mirror_lens') {
                p.lensWidth = 202 * (1 + 0.15 * r);
                p.lensDuration = 6.5 + r;
                p.lensSpeedBoost = 0.35 + 0.1 * r;
              }
            },
          },
          {
            id: 'ky_lns_2a',
            characterId: 'kyoka',
            branchId: 'lens',
            tier: 1,
            name: 'Tri-Facet Optics',
            description: 'Your Prism Gem field reacts uniquely to each ammo mode. Primer splits into a fan of shards. Detonator grows wider, hits harder, and lifts enemies. Lance bends toward the nearest Fracture-Marked enemy.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['ky_lns_1'],
            prereqMode: 'any',
            x: 812,
            y: 300,
            accentHex: '#38bdf8',
            formatRank: (r) => `Unique field boost per mode; Primer splits into ${r >= 2 ? 5 : 3} shards, Detonator gains ${r >= 2 ? '75%' : '50%'} damage and ${r >= 2 ? '75%' : '50%'} width, Lance bends${r >= 2 ? ' and pierces 1 extra enemy' : ''}`,
          },
          {
            id: 'ky_lns_2b',
            characterId: 'kyoka',
            branchId: 'lens',
            tier: 1,
            name: 'Inversion Mirror',
            description: 'Enemy shots entering your Prism Gem field flip into friendly fast prism shards that deal multiplied damage, pass through enemies, and stack Fracture Marks.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['ky_lns_1'],
            prereqMode: 'any',
            x: 918,
            y: 300,
            accentHex: '#38bdf8',
            formatRank: (r) => `Flipped enemy shots deal ${r >= 2 ? '4' : '2.5'} times damage and pass through ${1 + r} enemies`,
          },
          {
            id: 'ky_lns_3',
            characterId: 'kyoka',
            branchId: 'lens',
            tier: 2,
            name: 'Hall of Mirrors',
            description: 'Keep extra Prism Gems active at once and make them ready again sooner. Knocking an enemy into a gem field deals crystal shatter damage.',
            shape: 'major',
            isKeystone: false,
            maxRank: 3,
            prereqIds: ['ky_lns_2a', 'ky_lns_2b'],
            prereqMode: 'any',
            x: 865,
            y: 422,
            accentHex: '#38bdf8',
            formatRank: (r) => `Up to ${Math.min(4, 2 + r)} active gems, ready again ${pct(0.10 * r)} sooner`,
            modifyAbility: (id, p, r) => {
              if (id === 'mirror_lens') {
                p.lensMaxCount = Math.min(4, 2 + r);
                p.cooldownMult *= 1 - 0.10 * r;
              }
            },
          },
          {
            id: 'ky_lns_key',
            characterId: 'kyoka',
            branchId: 'lens',
            tier: 3,
            name: 'Prism Corridor',
            description: 'Two floating prism gems near each other lock a cutting light beam between them that slows, refracts, and Fracture-Marks enemies crossing it. Firing any shard into either gem field shoots a linked copy out of the other gem straight toward the nearest enemy.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['ky_lns_3'],
            prereqMode: 'any',
            x: 865,
            y: 530,
            accentHex: '#38bdf8',
            formatRank: () => 'Links nearby prism gems with a cutting beam and echoes shots out of the partner gem',
          },
        ],
      },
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
            formatRank: (r) => `${pct(0.20 * r)} more slash damage and ${pct(0.10 * r)} wider slashes${Math.floor(r / 2) > 0 ? `, and slashes pass through ${Math.floor(r / 2)} more ${Math.floor(r / 2) === 1 ? 'enemy' : 'enemies'}` : ''}`,
            modifyStatsFlat: (s, r) => {
              s.pierce += Math.floor(r / 2);
            },
            modifyStatsMult: (s, r) => {
              s.damage *= 1 + 0.20 * r;
              s.area *= 1 + 0.10 * r;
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
            formatRank: (r) => `You attack ${pct(0.15 * r)} faster overall, and destroying an enemy shot makes you attack ${40 + (r - 1) * 10}% faster for 2 seconds`,
            modifyStatsMult: (s, r) => {
              s.cooldown /= 1 + 0.15 * r;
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
            description: 'Your slash damage, critical-hit chance, and slash size grow with how much faster you move than normal. For every 1% of extra move speed you have, slashes gain 2% damage, 2% critical-hit chance, and 3% size (up to +50% damage and +100% size). Rank 2 makes this growth 25% stronger.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_wpn_1'],
            prereqMode: 'any',
            x: 188,
            y: 300,
            accentHex: '#38bdf8',
            formatRank: () => `Slash damage, critical-hit chance, and size grow with your extra move speed (+2% damage, +2% critical hits, +3% size for every 1% extra speed, capped at +50% damage and +100% size)`,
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
            description: 'Stand still for a short moment and spend all of your Momentum on a wave of critical-hit slashes across the whole screen. The more Momentum you spend, the stronger it hits (3% more damage for every 1% of Momentum spent). Gale Step (SPACE) also comes back 1 second sooner.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['k_wpn_3'],
            prereqMode: 'any',
            x: 135,
            y: 530,
            accentHex: '#38bdf8',
            formatRank: () => `Stand still briefly to spend all Momentum on a critical-hit wave (3% more damage per 1% of Momentum spent). Gale Step is ready again 1 second sooner`,
            modifyStatsFlat: (s) => {
              s.critMultiplier += 0.5;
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
            formatRank: (r) => `Momentum build time is ${pct(0.1 * r)} lower, and your top speed is ${pct(0.05 * r)} higher`,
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
            description: 'Kills fill Momentum faster. While in Flow State, every 5th kill heals you for 10 health.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_pas_1'],
            prereqMode: 'any',
            x: 325,
            y: 300,
            accentHex: '#a78bfa',
            formatRank: (r) => `Kills fill ${pct(0.15 * r)} more Momentum, and every 5th kill in Flow State heals you for 10 health`,
            modifyPassive: (p, r) => {
              p.momentumOnKill += 0.15 * r;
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
            formatRank: (r) => `Dashing fills Momentum to full and keeps Flow State going for ${(2 + r).toFixed(1)} seconds`,
            modifyPassive: (p, r) => {
              p.overdriveSustainDuration = Math.max(p.overdriveSustainDuration, 2 + r);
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
            formatRank: (r) => `Extra healing fills your shield (up to half your health). Dashing or getting hit releases the shield as a burst dealing 250% of its strength. Dashing at full Momentum grants ${10 + 10 * r} shield`,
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
            description: 'While in Flow State, blades of wind automatically spin around you every 1.25 seconds and cut nearby enemies.',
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
              p.overdriveAbilityCdRate += 0.5;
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
            description: 'You can save 1 extra Gale Step dash per rank. For every Gale Step charge you are holding (including your base charges), you attack 20% faster. Dashing makes your next slash always land a critical hit.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_ab1_1'],
            prereqMode: 'any',
            x: 569,
            y: 300,
            accentHex: '#22d3ee',
            formatRank: (r) => `${r} extra saved dash${r > 1 ? 'es' : ''}, 20% faster attacks for each dash charge you hold, and your next slash after dashing always lands a critical hit`,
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
                params.dashFinishBurstRadius += 40 * r;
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
            formatRank: (r) => `Dash soon after Tempest Draw (E) to trigger a red slash ring where you land, and Gale Step is ready again ${pct(0.15 * r)} sooner`,
            modifyAbility: (id, params, r) => {
              if (id === 'gale_step') {
                params.cooldownMult *= 1 - 0.15 * r;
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
            description: 'Tempest Draw pulls enemies toward you and launches them into the air. When they land, they take damage equal to 60% of your weapon damage plus 10% to 20% of their max health, depending on launch height. Your slashes and Gale Step hits on enemies in the air always land critical hits.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_ab2_1'],
            prereqMode: 'any',
            x: 812,
            y: 300,
            accentHex: '#f43f5e',
            formatRank: (r) => `Tempest Draw pulls enemies in and launches them. Landing deals damage equal to 60% of your weapon damage plus 10% to 20% of their max health. Hits on airborne enemies always land critical hits, and Tempest Draw is ready again ${pct(0.15 * r)} sooner`,
            modifyAbility: (id, params, r) => {
              if (id === 'tempest_draw') {
                params.cooldownMult *= 1 - 0.15 * r;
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
            description: 'Using Tempest Draw costs you 15% of your current health (it can never kill you). In return, Tempest Draw is twice as wide, and for 4 seconds all of your damage goes up by 1% (1.5% at rank 2) for every 1% of health you are missing. Kills inside Tempest Draw still heal you, and extra healing that goes above full health fills your shield.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['k_ab2_1'],
            prereqMode: 'any',
            x: 918,
            y: 300,
            accentHex: '#f43f5e',
            formatRank: (r) => `Pay 15% of your current health. Tempest Draw is twice as wide. You deal ${r >= 2 ? '1.5%' : '1%'} more damage for every 1% of health missing for 4 seconds, and kills inside it heal you for ${5 * r} health each`,
            modifyAbility: (id, params, r) => {
              if (id === 'tempest_draw') {
                params.healPerKill += 5 * r;
                params.healCap = Math.max(params.healCap, 20 + 10 * r);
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
            formatRank: (r) => `${pct(0.20 * r)} more arrow damage${Math.floor(r / 2) > 0 ? `, and arrows pass through ${Math.floor(r / 2)} more ${Math.floor(r / 2) === 1 ? 'enemy' : 'enemies'}` : ''}, and arrows fly ${pct(0.05 * r)} faster`,
            modifyStatsFlat: (s, r) => {
              s.pierce += Math.floor(r / 2);
            },
            modifyStatsMult: (s, r) => {
              s.damage *= 1 + 0.20 * r;
              s.projectileSpeed *= 1 + 0.05 * r;
            },
          },
          {
            id: 'y_wpn_2a',
            characterId: 'yumi',
            branchId: 'weapon',
            tier: 1,
            name: 'Tether Pin',
            description: 'Your arrows pin enemies in place (up to 5 pins at once, 6 at rank 2). Each pin slows the enemy by 10% and stores 25% of that damage (35% at rank 2). Hitting a pinned enemy with Piercing Dawn or Starfall Volley releases all of the stored damage in an explosion around it.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_wpn_1'],
            prereqMode: 'any',
            x: 82,
            y: 300,
            accentHex: '#34d399',
            formatRank: (r) => `Arrows pin enemies (up to ${4 + r} pins, each slowing by 10% and storing ${15 + 10 * r}% of the damage), and your critical-hit chance rises by ${pct(0.1 * r)}`,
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
            formatRank: (r) => `${1 + r} extra angled arrows every 3rd shot, and you shoot ${pct(0.15 * r)} faster`,
            modifyStatsMult: (s, r) => {
              s.cooldown /= 1 + 0.15 * r;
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
            description: 'The farther an arrow flies, the more damage it deals (up to 75% more), and your arrows pierce 3 extra enemies. Critical hits from far away burst into spirit shards that damage nearby enemies.',
            shape: 'keystone',
            isKeystone: true,
            maxRank: 1,
            prereqIds: ['y_wpn_3'],
            prereqMode: 'any',
            x: 135,
            y: 530,
            accentHex: '#34d399',
            formatRank: () => `Arrows deal up to 75% more damage the farther they fly, pierce 3 extra enemies, and long-range critical hits burst into spirit shards`,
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
            description: 'While you are standing still, every 1% of damage reduction you have makes Piercing Dawn charge 3% faster and makes your critical hits deal 2% more damage. Standing still also builds Focus.',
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
            description: 'Every critical hit refills your Focus and gives you a burst of speed (20% faster for 2 seconds at rank 1, 25% for 2.5 seconds at rank 2).',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_pas_1'],
            prereqMode: 'any',
            x: 431,
            y: 300,
            accentHex: '#a78bfa',
            formatRank: (r) => `Critical hits refill 20% Focus and give a burst of speed (${r >= 2 ? '25% faster for 2.5 seconds' : '20% faster for 2 seconds'}), and Focus can grant ${pct(0.05 * r)} more critical-hit chance and speed`,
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
              p.overdriveSustainDuration = Math.max(p.overdriveSustainDuration, 5.0);
              p.focusCritMultBonus += 0.5;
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
            formatRank: (r) => `Piercing Dawn charges ${pct(0.15 * r)} faster and deals ${pct(0.20 * r)} more damage`,
            modifyAbility: (id, params, r) => {
              if (id === 'piercing_dawn') {
                params.chargeDuration = Math.max(0.2, params.chargeDuration * (1 - 0.15 * r));
                params.damageMult *= 1 + 0.20 * r;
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
                params.chargeExplosionRadius = Math.max(params.chargeExplosionRadius, 100 + 50 * r);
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
            formatRank: (r) => `Leaping back after Piercing Dawn leaves falling arrows where you stood, you keep your standing-still bonuses for ${(1.5 + 0.5 * (r - 1)).toFixed(1)} seconds, you take ${pct(0.1 * r)} less damage while charging, and Piercing Dawn is ready again ${pct(0.15 * r)} sooner`,
            modifyAbility: (id, params, r) => {
              if (id === 'piercing_dawn') {
                params.chargeArmorBonus += 0.1 * r;
                params.cooldownMult *= 1 - 0.15 * r;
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
                params.damageMult *= 1.50;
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
            formatRank: (r) => `Starfall Volley slows enemies by 35% for ${(3 * r).toFixed(1)} seconds. Slowed-down enemies take more critical-hit damage, and critical hits on them extend and spread the slowing`,
            modifyAbility: (id, params, r) => {
              if (id === 'starfall_volley') {
                params.starfallSlowDuration = Math.max(params.starfallSlowDuration, 3 * r);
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
            formatRank: (r) => `Burning ticks as fast as you attack${r >= 2 ? ' (50% faster at rank 2)' : ''}, and pulling or pushing burning enemies instantly deals a second of burning damage`,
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
            description: 'Hitting an enemy suffering any status effect (burning, bleeding, slowed, pinned, fractured, refracted, weakened, or marked) with your bow or Piercing Dawn calls down an extra arrow from the sky.',
            shape: 'major',
            isKeystone: false,
            maxRank: 2,
            prereqIds: ['y_ab2_2a', 'y_ab2_2b'],
            prereqMode: 'any',
            x: 865,
            y: 422,
            accentHex: '#fbbf24',
            formatRank: (r) => `Hits on slowed-down, burning, or marked enemies call down extra sky arrows, and Starfall Volley is ready again ${pct(0.15 * r)} sooner`,
            modifyAbility: (id, params, r) => {
              if (id === 'starfall_volley') {
                params.cooldownMult *= 1 - 0.15 * r;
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
