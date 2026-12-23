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

type ForgeNode = Pick<SkillNodeConfig, 'name' | 'description' | 'formatRank' | 'modifyStatsFlat' | 'modifyStatsMult' | 'modifyAbility' | 'modifyPassive' | 'modifyMechanics'>;

// Shared 5-node branch layout for every character; only the tier-2 max rank differs (3 for Raigo/Kyoka, 2 for Kensei/Yumi).
function forgeBranch(characterId: string, id: string, base: string, name: string, slotLabel: string, accentHex: string,
  x: number, tier2MaxRank: number, skills: [ForgeNode, ForgeNode, ForgeNode, ForgeNode, ForgeNode]): SkillBranchConfig {
  return { id, name, slotLabel, accentHex, nodes: skills.map((skill, i): SkillNodeConfig => ({
    ...skill, characterId, branchId: id, accentHex,
    id: base + ['1', '2a', '2b', '3', 'key'][i],
    tier: ([0, 1, 1, 2, 3] as const)[i]!,
    shape: i === 0 ? 'minor' : i === 4 ? 'keystone' : 'major',
    isKeystone: i === 4, maxRank: [4, 2, 2, tier2MaxRank, 1][i]!,
    prereqMode: 'any', prereqIds: i === 0 ? [] : i < 3 ? [base + '1'] :
      i === 3 ? [base + '2a', base + '2b'] : [base + '3'],
    x: x + (i === 1 ? -53 : i === 2 ? 53 : 0), y: [175, 300, 300, 422, 530][i]!,
  })) };
}

export const SKILL_TREES: Record<string, SkillTreeConfig> = {
  raigo: {
    characterId: 'raigo', name: 'Forge Mastery', originName: 'Forge Core', originX: 500, originY: 66,
    branches: [
      forgeBranch('raigo', 'weapon', 'r_wpn_', 'Thruster Maul', 'WEAPON', '#ff7a18', 135, 3, [
        {
          name: 'Backblast Nozzle',
          description: 'Each rank adds 15% hammer damage. Every swing vents a rocket backblast behind you. It shoves enemies at your back and burns them.',
          modifyStatsMult(s, r) { s.damage *= 1 + 0.15 * r; },
        },
        {
          name: 'Home Run',
          description: 'Perfect Impacts bat enemies flat at high speed so they bowl through other enemies and shatter pillars. It passes through 2 more enemies per rank.',
        },
        {
          name: 'Molten Wake',
          description: 'Swings leave a burning slag arc on the ground that slows enemies. Hitting burning enemies with another rocket blast detonates the slag. Each rank makes the detonation wider and stronger.',
        },
        {
          name: 'Meteor Spike',
          description: 'Hitting an airborne enemy spikes them straight into the floor, creating a crater shockwave that bounces nearby enemies upward. Damage and bounce radius grow per rank.',
        },
        {
          name: 'World Breaker',
          description: 'Every fourth swing, or your first swing after Jet Ram, leaps onto the densest nearby cluster and slams for triple damage. The slam cracks the ground and shatters pillars on contact.',
        },
      ]),
      forgeBranch('raigo', 'passive', 'r_pas_', 'Furnace Pressure', 'PASSIVE', '#ff5252', 378, 3, [
        {
          name: 'Pressurized Hull',
          description: 'Each rank adds 15 max shield, builds Pressure 10% faster, and makes taking shield damage vent a short steam burst that pushes melee attackers back.',
        },
        {
          name: 'Slag Siphon',
          description: 'Slamming an enemy into a wall, pillar, or another enemy vents a molten spark that snaps back to you, restoring shield and Pressure per rank.',
        },
        {
          name: 'Redline Valve',
          description: 'When your shield breaks, spend up to 40 Pressure to create an instant emergency shield. It destroys nearby enemy shots. Each rank strengthens the conversion.',
        },
        {
          name: 'Boiling Point',
          description: 'While in Overdrive, your hammer swings bat enemy shots back as explosive embers. Each rank extends Overdrive by 1 second and enlarges the ember blast.',
          modifyPassive(p, r) { p.decayTime += r * 1.0; },
        },
        {
          name: 'Meltdown',
          description: 'Overdrive never expires while you keep hitting enemies or blocking damage. Heat climbs into Redline and grows your swing speed and size. When you stop fighting, vent all stored heat in a nova. The nova restores shield for each kill.',
        },
      ]),
      forgeBranch('raigo', 'ability1', 'r_ab1_', 'Jet Ram', 'SPACE', '#fb923c', 622, 3, [
        {
          name: 'Afterburner Trail',
          description: 'Each rank lets Jet Ram become ready again 10% sooner and leaves a rocket slipstream behind you. It boosts your move speed and slows chasing enemies.',
          modifyAbility(id, p, r) { if (id === 'jet_ram') { p.cooldownMult *= 1 - 0.10 * r; } },
        },
        {
          name: 'Cowcatcher',
          description: 'Scoop and pin up to 2 enemies per rank onto your hammer during the charge. Crashing into a wall, pillar, or Brute slams all pinned enemies together and stuns them.',
        },
        {
          name: 'Thruster Drift',
          description: 'Steer mid-charge. Grazing enemy shots pulls them into your thruster to extend your charge and enlarge your crash blast. Each rank tightens your turns and lengthens the boost.',
        },
        {
          name: 'Piledriver Bounce',
          description: 'Crashing into an Elite, Boss, or pillar launches you upward off the impact so you slam down a second time on the same spot. Second slam damage and shield gain grow per rank.',
        },
        {
          name: 'Freight Train',
          description: 'Store a second charge. Crashing lets you immediately chain the next ram in a new direction, carrying pinned enemies with you, resetting your hammer swing timing, and doubling knockback on the final crash.',
          modifyAbility(id, p) { if (id === 'jet_ram') p.maxChargesBonus++; },
        },
      ]),
      forgeBranch('raigo', 'ability2', 'r_ab2_', 'Forge Bastion', 'E', '#ffd166', 865, 3, [
        {
          name: 'Anvil Foundation',
          description: 'Each rank widens the ring by 15%, restores 5 more shield each second inside, and turns dropping the ring into a slam that launches enemies and cracks nearby pillars.',
          modifyAbility(id, p, r) { if (id === 'forge_bastion') p.radius *= 1 + 0.15 * r; },
        },
        {
          name: 'Thunderdome',
          description: 'The ring border becomes a one-way magnetic cage. Enemies inside cannot walk out, and knocking them into the rim bounces them back toward the center as a wall-slam. Bounce force and slam damage grow per rank.',
        },
        {
          name: 'Smelter Dome',
          description: 'Enemy shots crossing the ring melt into suspended slag orbs. Swinging your hammer bats those orbs outward as piercing molten shrapnel. More shrapnel and shield per melted shot per rank.',
        },
        {
          name: 'Anvil Resonance',
          description: 'Every hammer swing or Jet Ram crash inside the ring makes the floor ring like an anvil, sending a delayed shockwave from the center that lifts enemies airborne. Damage and lift grow per rank.',
        },
        {
          name: 'Walking Fortress',
          description: 'Carry the ring with you as you move. Its rim shoves enemies and deflects shots. Press E again early to collapse the ring into a magnetic implosion. The implosion pulls every nearby enemy into a guaranteed Perfect Impact.',
        },
      ]),
    ],
  },
  kyoka: {
    characterId: 'kyoka', name: 'Prism Alchemy', originName: 'Prism Core', originX: 500, originY: 66,
    branches: [
      forgeBranch('kyoka', 'magazine', 'ky_mag_', 'Crystal Chamber', 'WEAPON', '#22d3ee', 135, 3, [
        {
          name: 'Faceted Magazine',
          description: 'Your crystal magazine holds more shards, deals slightly more shard damage, and reloads faster naturally.',
          formatRank: (r) => `${5 * r} extra shards, ${pct(0.10 * r)} faster natural reload, and ${pct(0.10 * r)} more shard damage${r >= 2 ? `, and every ${r >= 4 ? '4th' : '6th'} shard grows bigger and pierces 1 extra enemy` : ''}`,
          modifyStatsMult: (s, r) => {
            s.damage *= 1 + 0.10 * r;
          },
        },
        {
          name: 'Final Cut',
          description: 'Starve the clip for spiking power. The last quarter of your magazine deals much more damage and lands far more critical hits.',
          formatRank: (r) => `Final ${r >= 2 ? '35%' : '25%'} of the clip deals ${r >= 2 ? '80%' : '50%'} more damage with ${r >= 2 ? '40%' : '25%'} higher critical-hit chance${r >= 2 ? ', passes through 1 extra enemy, and lifts targets upward' : ''}`,
        },
        {
          name: 'Recycle Matrix',
          description: 'Critical hits and Detonator splashes against Fracture-Marked enemies can refund 1 shard right back into your clip (up to 4 each second).',
          formatRank: (r) => `${r >= 2 ? '100%' : '50%'} chance to refund 1 shard (up to ${r >= 2 ? 10 : 5} per second)${r >= 2 ? ' and each refund fires a free cyan spark at the nearest enemy' : ''}`,
        },
        {
          name: 'Shatter Reload',
          description: 'Emptying your clip naturally releases a crystal pulse that pushes, slows, chips pillars, and applies Fracture Marks to nearby enemies.',
          formatRank: (r) => `Natural reload pulse applies ${r} Fracture ${r === 1 ? 'Mark' : 'Marks'} and reloads ${pct(0.10 * r)} faster${r >= 2 ? ', erases nearby enemy shots' : ''}${r >= 3 ? ', and lifts enemies upward' : ''}`,
        },
        {
          name: 'Spent-Core Mine',
          description: 'Finishing a natural reload tosses your spent crystal core forward as a spinning mine that pulls enemies slightly and bursts based on your active ammo mode. Primer adds 5 Fracture Marks. Detonator shatters pillars with heavy knockback. Lance fires 8 piercing shards outward.',
          formatRank: () => 'Natural reload tosses a spinning crystal mine tied to your ammo mode, and reloads 25% faster while a mine is armed',
        },
      ]),
      forgeBranch('kyoka', 'alchemy', 'ky_alc_', 'Cross-Alchemy', 'PASSIVE', '#d946ef', 378, 3, [
        {
          name: 'Deep Refraction',
          description: 'Raises the maximum Fracture Marks on an enemy, boosts the critical-hit bonus of each mark, and widens Detonator crystal splashes.',
          formatRank: (r) => `${2 * r} higher Fracture Mark cap, ${pct(0.02 * r)} extra bonus damage per mark, ${pct(0.01 * r)} more critical-hit chance per mark, and ${pct(0.10 * r)} wider Detonator splash`,
        },
        {
          name: 'Plague Lattice',
          description: 'Primer hits on enemies with 5 or more Fracture Marks spread marks to nearby enemies. Killing a marked enemy shatters half its marks outward.',
          formatRank: (r) => `Spreads ${r} Fracture ${r === 1 ? 'Mark' : 'Marks'} starting at ${r >= 2 ? 4 : 5} marks (to up to ${r >= 2 ? 4 : 2} enemies) and shatters marks on kills`,
        },
        {
          name: 'Siege Crystal',
          description: 'Detonator splashes deal extra damage to pillars and launch enemies harder. Lance shards pierce extra enemies and hit harder after each enemy pierced.',
          formatRank: (r) => `Detonator deals ${pct(0.5 * r)} more pillar damage (${pct(1 + 0.5 * r)} of the hit's damage); Lance gains ${r} extra pierce and ${pct(0.2 * r)} more damage per enemy pierced${r >= 2 ? ', bursting a Detonator splash on its 3rd enemy hit' : ''}`,
        },
        {
          name: 'Catalytic Bridge',
          description: 'Cross-wire your ammo modes. Detonator splashes on marked enemies add a Fracture Mark to nearby targets. Lance critical hits trigger a mini Detonator splash on enemies with 3 or more marks. Primer hits on enemies at 8 or more marks fire a free Lance echo.',
          formatRank: (r) => `Cross-ammo echoes fire at ${pct(0.75 + 0.25 * r)} strength (Lance splash at ${Math.max(1, 4 - r)} marks, Primer Lance echo at ${Math.max(6, 9 - r)} marks)`,
        },
        {
          name: 'Chromatic Collapse',
          description: 'Hitting a maximally Fracture-Marked enemy with Detonator or Lance consumes half the marks to erupt in a crystal shockwave. It launches and slows nearby enemies, arcs lightning to 3 targets, and triggers hit-based item effects at full strength.',
          formatRank: () => 'Detonator and Lance trigger a full-strength crystal shockwave on max-marked enemies',
        },
      ]),
      forgeBranch('kyoka', 'shift', 'ky_shf_', 'Shift Tempo', 'SPACE', '#a855f7', 622, 3, [
        {
          name: 'Quick Prism',
          description: 'Prism Shift (SPACE) is ready again sooner and gives you a brief fire-rate surge each time you snap to a new ammo mode.',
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
          name: 'Overflow Dump',
          description: 'Rewards early-clip swaps. Shifting with leftover shards fires a fan of bonus shards matching the ammo mode you just left.',
          formatRank: (r) => `Dumps up to ${r >= 2 ? 10 : 5} shards from your previous mode when shifting early at ${r >= 2 ? '125%' : '100%'} damage${r >= 2 ? ', piercing 1 extra enemy' : ''}`,
        },
        {
          name: 'Prism Parry',
          description: 'Briefly spinning the chamber shatters nearby enemy shots. Every shattered shot makes Prism Shift ready again sooner and grants shield.',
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
          name: 'Harmonic Echo',
          description: 'After shifting, every 3rd shot also fires a smaller ghost shard matching your previous ammo mode.',
          formatRank: (r) => `Echoes your previous mode every ${r >= 3 ? '2nd' : '3rd'} shot at ${pct(0.75 + 0.25 * (r - 1))} damage for ${(2.5 + 0.5 * (r - 1)).toFixed(1)} seconds`,
        },
        {
          name: 'Triad Lock',
          description: 'Save 1 extra Prism Shift charge. Cycling through all 3 ammo modes within 6 seconds locks the chamber in Triad Resonance for 3.5 seconds: ammo never runs out, you fire 25% faster, and every shot stacks Fracture Marks, bursts like Detonator, and pierces like Lance.',
          formatRank: () => '1 extra Prism Shift charge, and cycling all 3 modes combines every ammo trait for 3.5 seconds with +25% fire rate and +25% critical-hit chance',
          modifyAbility: (id, p) => {
            if (id === 'prism_shift') p.maxChargesBonus += 1;
          },
        },
      ]),
      forgeBranch('kyoka', 'lens', 'ky_lns_', 'Spatial Refraction', 'E', '#38bdf8', 865, 3, [
        {
          name: 'Wide Aperture',
          description: 'Prism Gem (E) grows a wider gem field, lasts longer, and gives you a stronger speed burst when you step inside it.',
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
          name: 'Tri-Facet Optics',
          description: 'Your Prism Gem field reacts uniquely to each ammo mode. Primer splits into a fan of shards. Detonator grows wider, hits harder, and lifts enemies. Lance bends toward the nearest Fracture-Marked enemy.',
          formatRank: (r) => `Unique field boost per mode; Primer splits into ${r >= 2 ? 5 : 3} shards, Detonator gains ${r >= 2 ? '75%' : '50%'} damage and ${r >= 2 ? '75%' : '50%'} width, Lance bends${r >= 2 ? ' and pierces 1 extra enemy' : ''}`,
        },
        {
          name: 'Inversion Mirror',
          description: 'Enemy shots entering your Prism Gem field flip into friendly fast prism shards that deal multiplied damage, pass through enemies, and stack Fracture Marks.',
          formatRank: (r) => `Flipped enemy shots deal ${r >= 2 ? '4' : '2.5'} times damage and pass through ${1 + r} enemies`,
        },
        {
          name: 'Hall of Mirrors',
          description: 'Keep extra Prism Gems active at once and make them ready again sooner. Knocking an enemy into a gem field deals crystal shatter damage.',
          formatRank: (r) => `Up to ${Math.min(4, 2 + r)} active gems, ready again ${pct(0.10 * r)} sooner`,
          modifyAbility: (id, p, r) => {
            if (id === 'mirror_lens') {
              p.lensMaxCount = Math.min(4, 2 + r);
              p.cooldownMult *= 1 - 0.10 * r;
            }
          },
        },
        {
          name: 'Prism Corridor',
          description: 'Two floating prism gems near each other lock a cutting light beam between them that slows, refracts, and Fracture-Marks enemies crossing it. Firing any shard into either gem field shoots a linked copy out of the other gem straight toward the nearest enemy.',
          formatRank: () => 'Links nearby prism gems with a cutting beam and echoes shots out of the partner gem',
        },
      ]),
    ],
  },
  kensei: {
    characterId: 'kensei', name: 'Ronin Mastery', originName: 'Ronin Core', originX: 500, originY: 66,
    branches: [
      forgeBranch('kensei', 'weapon', 'k_wpn_', 'Kinetic Slash', 'WEAPON', '#38bdf8', 135, 2, [
        {
          name: 'Keen Edge',
          description: 'Your sword slashes deal more damage and grow wider. At higher ranks they also pass through more enemies.',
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
          name: 'Riposte Arc',
          description: 'Your slashes knock away and destroy enemy shots. Destroying one makes you attack faster for a short time.',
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
          name: 'Velocity Edge',
          description: 'Your slash damage, critical-hit chance, and slash size grow with how much faster you move than normal. For every 1% of extra move speed you have, slashes gain 2% damage, 2% critical-hit chance, and 3% size (up to +50% damage and +100% size). Rank 2 makes this growth 25% stronger.',
          formatRank: () => `Slash damage, critical-hit chance, and size grow with your extra move speed (+2% damage, +2% critical hits, +3% size for every 1% extra speed, capped at +50% damage and +100% size)`,
          modifyMechanics: (m, r) => {
            m.velocityEdge = true;
            m.velocityEdgeRank = r;
          },
        },
        {
          name: 'Momentum Sheathe',
          description: 'Every 4th slash spends some Momentum to send out a mini Tempest Draw ring.',
          formatRank: (r) => `Every 4th slash sends out a mini ring${r >= 2 ? ', and you throw 1 extra slash' : ''}`,
          modifyStatsFlat: (s, r) => {
            if (r >= 2) s.projectileCount += 1;
          },
          modifyMechanics: (m) => {
            m.momentumSheathe = true;
          },
        },
        {
          name: 'Momentum Cashout',
          description: 'Stand still for a short moment and spend all of your Momentum on a wave of critical-hit slashes across the whole screen. The more Momentum you spend, the stronger it hits (3% more damage for every 1% of Momentum spent). Gale Step (SPACE) also comes back 1 second sooner.',
          formatRank: () => `Stand still briefly to spend all Momentum on a critical-hit wave (3% more damage per 1% of Momentum spent). Gale Step is ready again 1 second sooner`,
          modifyStatsFlat: (s) => {
            s.critMultiplier += 0.5;
          },
          modifyMechanics: (m) => {
            m.momentumCashout = true;
          },
        },
      ]),
      forgeBranch('kensei', 'passive', 'k_pas_', 'Momentum', 'PASSIVE', '#a78bfa', 378, 2, [
        {
          name: 'Wind Footing',
          description: 'Momentum builds faster, and your top speed goes up.',
          formatRank: (r) => `Momentum build time is ${pct(0.1 * r)} lower, and your top speed is ${pct(0.05 * r)} higher`,
          modifyPassive: (p, r) => {
            p.buildTime = Math.max(0.7, p.buildTime * (1 - 0.1 * r));
            p.maxSpeedBonus += 0.05 * r;
          },
        },
        {
          name: 'Relentless',
          description: 'Kills fill Momentum faster. While in Flow State, every 5th kill heals you for 10 health.',
          formatRank: (r) => `Kills fill ${pct(0.15 * r)} more Momentum, and every 5th kill in Flow State heals you for 10 health`,
          modifyPassive: (p, r) => {
            p.momentumOnKill += 0.15 * r;
          },
          modifyMechanics: (m) => {
            m.relentlessFlow = true;
          },
        },
        {
          name: 'Coyote Flow',
          description: 'Dashing instantly fills your Momentum to full and keeps you in Flow State for a while after you stop.',
          formatRank: (r) => `Dashing fills Momentum to full and keeps Flow State going for ${(2 + r).toFixed(1)} seconds`,
          modifyPassive: (p, r) => {
            p.overdriveSustainDuration = Math.max(p.overdriveSustainDuration, 2 + r);
          },
          modifyMechanics: (m) => {
            m.coyoteFlow = true;
          },
        },
        {
          name: 'Storm Aegis',
          description: 'Healing that would take you above full health instead fills a shield (up to half of your maximum health). While the shield is up, dashing or taking a hit releases it as a burst dealing damage equal to 250% of the remaining shield strength to enemies around you. Dashing while Momentum is full also gives you shield.',
          formatRank: (r) => `Extra healing fills your shield (up to half your health). Dashing or getting hit releases the shield as a burst dealing 250% of its strength. Dashing at full Momentum grants ${10 + 10 * r} shield`,
          modifyMechanics: (m, r) => {
            m.stormAegis = true;
            m.stormAegisRank = r;
          },
        },
        {
          name: 'Endless Flow',
          description: 'While in Flow State, blades of wind automatically spin around you every 1.25 seconds and cut nearby enemies.',
          formatRank: () => `Wind blades automatically spin around you in Flow State, Flow State lasts up to 6 seconds after you stop, and your abilities recharge much faster in Flow State`,
          modifyPassive: (p) => {
            p.overdriveSustainDuration = Math.max(p.overdriveSustainDuration, 6.0);
            p.overdriveAbilityCdRate += 0.5;
          },
          modifyMechanics: (m) => {
            m.endlessFlowBlades = true;
          },
        },
      ]),
      forgeBranch('kensei', 'ability1', 'k_ab1_', 'Gale Step', 'SPACE', '#22d3ee', 622, 2, [
        {
          name: 'Long Stride',
          description: 'Your dash goes farther and cuts enemies harder as you pass through them.',
          formatRank: (r) => `${pct(0.1 * r)} farther dashes, and ${pct(0.2 * r)} more dash damage`,
          modifyAbility: (id, params, r) => {
            if (id === 'gale_step') {
              params.dashDistanceMult *= 1 + 0.1 * r;
              params.dashDamageMult *= 1 + 0.2 * r;
            }
          },
        },
        {
          name: 'Stored Kinetic',
          description: 'You can save 1 extra Gale Step dash per rank. For every Gale Step charge you are holding (including your base charges), you attack 20% faster. Dashing makes your next slash always land a critical hit.',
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
          name: 'Cyclone Wake',
          description: 'The burst of wind at the end of Gale Step becomes a wider whirlwind that pulls enemies toward you instead of pushing them away.',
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
          name: 'Tempest Reset',
          description: 'If you dash shortly after using Tempest Draw, a second red slash ring bursts out where you land.',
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
          name: 'Phantom Step',
          description: 'Every dash leaves a delayed shadow slash behind you and makes the burst where you land 100% stronger.',
          formatRank: () => `A delayed shadow slash is left behind every dash, and the landing burst deals 100% more damage`,
          modifyAbility: (id, params) => {
            if (id === 'gale_step') {
              params.dashWakeEcho = true;
              params.dashFinishBurstDamageMult *= 2;
            }
          },
        },
      ]),
      forgeBranch('kensei', 'ability2', 'k_ab2_', 'Tempest Draw', 'E', '#f43f5e', 865, 2, [
        {
          name: 'Iron Draw',
          description: 'Tempest Draw (E) reaches more enemies around you and deals more damage.',
          formatRank: (r) => `Tempest Draw reaches ${pct(0.1 * r)} farther and deals ${pct(0.2 * r)} more damage`,
          modifyAbility: (id, params, r) => {
            if (id === 'tempest_draw') {
              params.radiusMult *= 1 + 0.1 * r;
              params.damageMult *= 1 + 0.2 * r;
            }
          },
        },
        {
          name: 'Skybreaker',
          description: 'Tempest Draw pulls enemies toward you and launches them into the air. When they land, they take damage equal to 60% of your weapon damage plus 10% to 20% of their max health, depending on launch height. Your slashes and Gale Step hits on enemies in the air always land critical hits.',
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
          name: 'Crimson Price',
          description: 'Using Tempest Draw costs you 15% of your current health (it can never kill you). In return, Tempest Draw is twice as wide, and for 4 seconds all of your damage goes up by 1% (1.5% at rank 2) for every 1% of health you are missing. Kills inside Tempest Draw still heal you, and extra healing that goes above full health fills your shield.',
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
          name: 'Chain Draw',
          description: 'Killing 3 or more enemies with one Tempest Draw makes Tempest Draw ready again 25% sooner and gives you back 1 dash.',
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
          name: 'Judgment Cut',
          description: 'Enemies hit by Tempest Draw are marked, and the whole ring cuts a second time a moment later. Enemies below 25% health are killed outright.',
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
      ]),
    ],
  },
  yumi: {
    characterId: 'yumi', name: 'Warden Mastery', originName: 'Warden Core', originX: 500, originY: 66,
    branches: [
      forgeBranch('yumi', 'weapon', 'y_wpn_', 'Spirit Bow', 'WEAPON', '#34d399', 135, 2, [
        {
          name: 'Recurve Limb',
          description: 'Your arrows deal more damage, fly faster, and at higher ranks pass through more enemies.',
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
          name: 'Tether Pin',
          description: 'Your arrows pin enemies in place (up to 5 pins at once, 6 at rank 2). Each pin slows the enemy by 10% and stores 25% of that damage (35% at rank 2). Hitting a pinned enemy with Piercing Dawn or Starfall Volley releases all of the stored damage in an explosion around it.',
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
          name: 'Volley Cadence',
          description: 'Every 3rd arrow you shoot automatically splits into 2 extra arrows angled off to the sides (3 extra at rank 2).',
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
          name: 'Overdraw',
          description: 'Shots fired while you are standing still pass through 2 extra enemies, and Piercing Dawn (SPACE) is ready again a little sooner.',
          formatRank: (r) => `Shots while standing still pass through 2 extra enemies and make Piercing Dawn ready again sooner${r >= 2 ? ', and you fire 1 extra arrow' : ''}`,
          modifyStatsFlat: (s, r) => {
            if (r >= 2) s.projectileCount += 1;
          },
          modifyMechanics: (m) => {
            m.overdraw = true;
          },
        },
        {
          name: 'Horizon Piercer',
          description: 'The farther an arrow flies, the more damage it deals (up to 75% more), and your arrows pierce 3 extra enemies. Critical hits from far away burst into spirit shards that damage nearby enemies.',
          formatRank: () => `Arrows deal up to 75% more damage the farther they fly, pierce 3 extra enemies, and long-range critical hits burst into spirit shards`,
          modifyStatsFlat: (s) => {
            s.pierce += 3;
          },
          modifyMechanics: (m) => {
            m.horizonScaling = true;
          },
        },
      ]),
      forgeBranch('yumi', 'passive', 'y_pas_', 'Keen Sight', 'PASSIVE', '#a78bfa', 378, 2, [
        {
          name: 'Hawk Eye',
          description: 'Long shots trigger sooner (closer enemies count) and deal more damage.',
          formatRank: (r) => `Long shots deal ${pct(0.25 * r)} more damage and trigger from closer away`,
          modifyPassive: (p, r) => {
            p.longshotDamageBonus += 0.25 * r;
            p.longshotRange = Math.max(115, p.longshotRange - 25 * r);
          },
        },
        {
          name: 'Bastion Draw',
          description: 'While you are standing still, every 1% of damage reduction you have makes Piercing Dawn charge 3% faster and makes your critical hits deal 2% more damage. Standing still also builds Focus.',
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
          name: "Skirmisher's Eye",
          description: 'Every critical hit refills your Focus and gives you a burst of speed (20% faster for 2 seconds at rank 1, 25% for 2.5 seconds at rank 2).',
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
          name: 'Marked Prey',
          description: 'When Focus is full, your critical hits call down an extra arrow from the sky right onto the enemy you hit.',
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
          name: 'Eagle Sovereign',
          description: 'While Focus is full, every shot counts as a long shot, and every critical hit sends a spirit shard flying to a nearby enemy.',
          formatRank: () => `At full Focus every shot counts as a long shot, and critical hits send spirit shards to nearby enemies`,
          modifyPassive: (p) => {
            p.overdriveSustainDuration = Math.max(p.overdriveSustainDuration, 5.0);
            p.focusCritMultBonus += 0.5;
          },
          modifyMechanics: (m) => {
            m.eagleSovereign = true;
          },
        },
      ]),
      forgeBranch('yumi', 'ability1', 'y_ab1_', 'Piercing Dawn', 'SPACE', '#2dd4bf', 622, 2, [
        {
          name: 'Steady Stance',
          description: 'Piercing Dawn charges faster and deals more damage.',
          formatRank: (r) => `Piercing Dawn charges ${pct(0.15 * r)} faster and deals ${pct(0.20 * r)} more damage`,
          modifyAbility: (id, params, r) => {
            if (id === 'piercing_dawn') {
              params.chargeDuration = Math.max(0.2, params.chargeDuration * (1 - 0.15 * r));
              params.damageMult *= 1 + 0.20 * r;
            }
          },
        },
        {
          name: 'Over-Pierce Refraction',
          description: 'When an arrow or Piercing Dawn lance reaches the end of its flight, however many extra enemies it could still pass through turn into spirit shards that hunt nearby enemies. If there is no enemy nearby, Starfall Volley (E) is ready again sooner instead.',
          formatRank: (r) => `Unused passes become homing spirit shards (up to ${4 + 2 * r}), or Starfall Volley is ready again sooner`,
          modifyMechanics: (m, r) => {
            m.overPierceRefraction = true;
            m.overPierceRefractionRank = Math.max(m.overPierceRefractionRank, r);
          },
        },
        {
          name: 'Solar Nova',
          description: 'Every enemy Piercing Dawn passes through explodes in a wide burst of light that damages nearby enemies.',
          formatRank: (r) => `A wide explosion happens for every enemy Piercing Dawn passes through, and it grows wider each rank`,
          modifyAbility: (id, params, r) => {
            if (id === 'piercing_dawn') {
              params.chargeExplosionRadius = Math.max(params.chargeExplosionRadius, 100 + 50 * r);
            }
          },
        },
        {
          name: 'Ghost Anchor',
          description: 'Firing Piercing Dawn makes you leap backward to safety and leaves a small ring of falling arrows where you stood. For 1.5 seconds after leaping, you still count as standing still for bonuses that need you to stay put.',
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
          name: 'Dawnbreaker',
          description: 'While charging Piercing Dawn you can keep moving (slowly), and firing it at full charge launches 3 lances that come together in the middle.',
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
      ]),
      forgeBranch('yumi', 'ability2', 'y_ab2_', 'Starfall Volley', 'E', '#fbbf24', 865, 2, [
        {
          name: 'Wide Sky',
          description: 'Starfall Volley (E) covers a wider area and calls down more arrows.',
          formatRank: (r) => `Starfall Volley covers a ${pct(0.25 * r)} wider area and drops ${2 * r} more arrows`,
          modifyAbility: (id, params, r) => {
            if (id === 'starfall_volley') {
              params.radiusMult *= 1 + 0.25 * r;
              params.arrowCount += 2 * r;
            }
          },
        },
        {
          name: 'Brittle Frost',
          description: 'Starfall Volley arrows chill enemies and slow them down. Slowed-down enemies take 1% more critical-hit damage for every 1% they are slowed. Critical hits on slowed-down enemies make the slowing last longer and spread it to nearby enemies.',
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
          name: 'Cinder Cadence',
          description: 'Burn damage ticks faster when you attack faster. Pulling or pushing a burning enemy with Supernova Seal or Solar Nova instantly deals a full second of burning damage.',
          formatRank: (r) => `Burning ticks as fast as you attack${r >= 2 ? ' (50% faster at rank 2)' : ''}, and pulling or pushing burning enemies instantly deals a second of burning damage`,
          modifyMechanics: (m, r) => {
            m.cinderCadence = true;
            m.cinderCadenceRank = Math.max(m.cinderCadenceRank, r);
          },
        },
        {
          name: 'Guiding Star',
          description: 'Hitting an enemy suffering any status effect (burning, bleeding, slowed, pinned, fractured, refracted, weakened, or marked) with your bow or Piercing Dawn calls down an extra arrow from the sky.',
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
          name: 'Supernova Seal',
          description: 'Starfall Volley first pulls every enemy to the center, then a golden arrow drops in the middle.',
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
      ]),
    ],
  },
};

export const ALL_SKILL_NODES: SkillNodeConfig[] = Object.values(SKILL_TREES).flatMap((t) =>
  t.branches.flatMap((b) => b.nodes),
);

export const SKILL_NODE_MAP: Record<string, SkillNodeConfig> = Object.fromEntries(
  ALL_SKILL_NODES.map((n) => [n.id, n]),
);

const EXTERNAL_BRANCH_NODE_IDS: Record<string, string[]> = {};

/** Registers nodes from an alternate loadout skill branch so lookup & unlock work seamlessly. */
export function registerLoadoutBranch(branch: SkillBranchConfig): void {
  for (const node of branch.nodes) {
    SKILL_NODE_MAP[node.id] = node;
    const key = `${node.characterId}:${node.branchId}`;
    const list = (EXTERNAL_BRANCH_NODE_IDS[key] ??= []);
    if (!list.includes(node.id)) list.push(node.id);
  }
}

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
  const key = `${characterId}:${branchId}`;
  // Alternate loadout branches reuse the base slot's branchId, so count both node sets:
  // ranks only ever land on the equipped branch's ids, and tier gates must see them.
  const baseIds = BRANCH_NODE_IDS[key] ?? [];
  const altIds = EXTERNAL_BRANCH_NODE_IDS[key] ?? [];
  let total = 0;
  for (let i = 0; i < baseIds.length; i++) total += skillRanks[baseIds[i]!] ?? 0;
  for (let i = 0; i < altIds.length; i++) total += skillRanks[altIds[i]!] ?? 0;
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
