import { CHARACTER_MAP, getCharacterConfig } from './characters';
import {
  getSkillTreeForCharacter,
  registerLoadoutBranch,
  type SkillBranchConfig,
  type SkillNodeConfig,
  type SkillTreeConfig,
} from './skillTrees';
import type {
  CharacterConfig,
  CharacterLoadoutSelection,
  LoadoutOption,
  LoadoutSlot,
} from './types';

type AltNodeSpec = Pick<
  SkillNodeConfig,
  | 'name'
  | 'description'
  | 'formatRank'
  | 'modifyStatsFlat'
  | 'modifyStatsMult'
  | 'modifyAbility'
  | 'modifyPassive'
  | 'modifyMechanics'
>;

function makeLoadoutBranch(
  characterId: string,
  branchId: string,
  base: string,
  name: string,
  slotLabel: string,
  accentHex: string,
  x: number,
  tier2MaxRank: number,
  skills: [AltNodeSpec, AltNodeSpec, AltNodeSpec, AltNodeSpec, AltNodeSpec],
): SkillBranchConfig {
  const branch: SkillBranchConfig = {
    id: branchId,
    name,
    slotLabel,
    accentHex,
    nodes: skills.map((skill, i): SkillNodeConfig => ({
      ...skill,
      characterId,
      branchId,
      accentHex,
      id: base + ['1', '2a', '2b', '3', 'key'][i],
      tier: ([0, 1, 1, 2, 3] as const)[i]!,
      shape: i === 0 ? 'minor' : i === 4 ? 'keystone' : 'major',
      isKeystone: i === 4,
      maxRank: [4, 2, 2, tier2MaxRank, 1][i]!,
      prereqMode: 'any',
      prereqIds:
        i === 0 ? [] : i < 3 ? [base + '1'] : i === 3 ? [base + '2a', base + '2b'] : [base + '3'],
      x: x + (i === 1 ? -53 : i === 2 ? 53 : 0),
      y: [175, 300, 300, 422, 530][i]!,
    })),
  };
  registerLoadoutBranch(branch);
  return branch;
}

const galeShurikenBranch = makeLoadoutBranch(
  'kensei', 'weapon', 'gs_wpn_', 'Gale Shuriken', 'WEAPON', '#06b6d4', 135, 2,
  [
    { name: 'Edge Balance', description: 'Each rank adds +15% shuriken damage and stronger curve control while strafing.', formatRank: (r) => `+${r * 15}% damage · +${r * 10}% curve`, modifyStatsMult(s, r) { s.damage *= 1 + 0.15 * r; } },
    { name: 'Razor Fan', description: 'Each rank adds +1 extra shuriken to every curved fan volley.', formatRank: (r) => `+${r} shuriken per volley` },
    { name: 'Tailwind Hook', description: 'Curved shurikens slice faster and deal extra critical damage per rank.', formatRank: (r) => `+${r * 12}% speed · +${r * 6}% crit chance`, modifyStatsMult(s, r) { s.projectileSpeed *= 1 + 0.12 * r; }, modifyStatsFlat(s, r) { s.critChance += 0.06 * r; } },
    { name: 'Return Gale', description: 'Each rank adds +1 pierce and +20% flight duration so curving arcs catch crowds twice.', formatRank: (r) => `+${r} pierce · +${r * 20}% duration`, modifyStatsFlat(s, r) { s.pierce += r; }, modifyStatsMult(s, r) { s.duration *= 1 + 0.2 * r; } },
    { name: 'Typhoon Chakram', description: 'Every 4th volley launches a giant spinning wind chakram that drags enemies inward as it curves.', formatRank: () => 'Every 4th volley fires a giant vortex chakram' },
  ],
);

const shadowEchoBranch = makeLoadoutBranch(
  'kensei', 'passive', 'se_pas_', 'Shadow Echo', 'PASSIVE', '#818cf8', 378, 2,
  [
    { name: 'Twin Tempo', description: 'Each rank increases Shadow Echo replay damage by +12%.', formatRank: (r) => `+${r * 12}% Echo replay power` },
    { name: 'Afterimage Step', description: 'Spawning an Echo ghost bursts your move speed upward per rank for 1.5s.', formatRank: (r) => `+${r * 18}% move speed on Echo` },
    { name: 'Phantom Reach', description: 'Replayed Echo slashes, bursts, and fans grow +25% wider per rank.', formatRank: (r) => `+${r * 25}% Echo area` },
    { name: 'Harmonic Cadence', description: 'Each Echo replay shaves 0.75s off your active ability cooldowns per rank.', formatRank: (r) => `-${(r * 0.75).toFixed(2)}s ability CD on Echo` },
    { name: 'Kage Bunshin', description: 'Every 3rd action leaves a second delayed wind-ghost 0.35s after the first.', formatRank: () => 'Double wind-ghost replay per cycle' },
  ],
);

const spiritRepeaterBranch = makeLoadoutBranch(
  'yumi', 'weapon', 'sr_wpn_', 'Spirit Repeater', 'WEAPON', '#10b981', 135, 2,
  [
    { name: 'Heavy Quarrels', description: 'Each rank boosts crossbow bolt damage by +15% and bolt velocity by +10%.', formatRank: (r) => `+${r * 15}% damage · +${r * 10}% speed`, modifyStatsMult(s, r) { s.damage *= 1 + 0.15 * r; s.projectileSpeed *= 1 + 0.1 * r; } },
    { name: 'Volatile Tip', description: 'Spirit Rupture bursts grow +30% wider and +35% stronger per rank.', formatRank: (r) => `+${r * 30}% Rupture radius · +${r * 35}% dmg` },
    { name: 'Quick Crank', description: 'Each rank trims repeater burst cooldown by 12%.', formatRank: (r) => `-${Math.round((1 - Math.pow(0.88, r)) * 100)}% burst cooldown`, modifyStatsMult(s, r) { s.cooldown *= Math.pow(0.88, r); } },
    { name: 'Splinter Rupture', description: 'Triggering Spirit Rupture launches 2 homing spirit needles per rank at nearby foes.', formatRank: (r) => `+${r * 2} homing needles on Rupture` },
    { name: 'Twin-Rail Auto', description: 'Every 3rd burst fires 6 bolts in rapid pairs; only 3 hits are still needed to trigger Spirit Rupture.', formatRank: () => 'Every 3rd burst fires 6 bolts' },
  ],
);

const backstepFanBranch = makeLoadoutBranch(
  'yumi', 'ability1', 'bf_ab1_', 'Backstep Fan', 'SPACE', '#2dd4bf', 622, 2,
  [
    { name: 'Nimble Vault', description: 'Each rank cuts Backstep Fan cooldown by 10% and raises fan damage by +10%.', formatRank: (r) => `-${r * 10}% CD · +${r * 10}% damage`, modifyAbility(id, p, r) { if (id === 'backstep_fan') { p.cooldownMult *= 1 - 0.1 * r; p.damageMult *= 1 + 0.1 * r; } } },
    { name: 'Wide Volley', description: 'Each rank adds +2 extra arrows to the horizontal backstep fan.', formatRank: (r) => `+${r * 2} arrows per fan` },
    { name: 'Point-Blank Peel', description: 'Enemies within 160px take +40% bonus damage and +60% knockback per rank.', formatRank: (r) => `+${r * 40}% close dmg · +${r * 60}% KB` },
    { name: 'Parting Caltrops', description: 'Leaping back leaves slowing spirit thorns that snare pursuers per rank.', formatRank: (r) => `Snare burst (${(2.5 + r * 0.75).toFixed(2)}s)` },
    { name: 'Double Flip', description: 'Gain +1 max charge and landing immediately resets your weapon cooldown.', formatRank: () => '+1 charge · resets weapon CD', modifyAbility(id, p) { if (id === 'backstep_fan') p.maxChargesBonus += 1; } },
  ],
);

const furnacePilebunkerBranch = makeLoadoutBranch(
  'raigo', 'weapon', 'fp_wpn_', 'Furnace Pilebunker', 'WEAPON', '#f97316', 135, 3,
  [
    { name: 'Overbore Piston', description: 'Each rank adds +16% hydraulic punch damage and +12% reach.', formatRank: (r) => `+${r * 16}% damage · +${r * 12}% reach`, modifyStatsMult(s, r) { s.damage *= 1 + 0.16 * r; s.range *= 1 + 0.12 * r; } },
    { name: 'Rail Bowling', description: 'Punched enemies plow through +2 more enemies per rank with boosted collision force.', formatRank: (r) => `+${r * 2} bowling pierce`, modifyStatsMult(s, r) { s.knockbackXY *= 1 + 0.12 * r; } },
    { name: 'Steam Recoil', description: 'Your backward recoil kick vents a rear steam blast that pushes and burns flankers.', formatRank: (r) => `${r * 45}% dmg rear steam blast` },
    { name: 'Shrapnel Cone', description: 'Each rank extends the superheated concussive wave further downrange.', formatRank: (r) => `+${r * 18}% wave damage · +${r * 2} pierce` },
    { name: 'Bunker Breaker', description: 'Every 3rd punch overcharges the piston into a piercing magma blast that shatters pillars.', formatRank: () => 'Every 3rd punch deals 185% dmg' },
  ],
);

const afterburnerVaultBranch = makeLoadoutBranch(
  'raigo', 'ability1', 'av_ab1_', 'Afterburner Vault', 'SPACE', '#fb923c', 622, 3,
  [
    { name: 'Thrust Vector', description: 'Each rank reduces cooldown by 10% and speeds up mid-air landing steering by +15%.', formatRank: (r) => `-${r * 10}% CD · +${r * 15}% air steer`, modifyAbility(id, p, r) { if (id === 'afterburner_vault') p.cooldownMult *= 1 - 0.1 * r; } },
    { name: 'Crater Rim', description: 'Each rank expands crater slam radius by +22% and slam damage by +25%.', formatRank: (r) => `+${r * 22}% radius · +${r * 25}% dmg` },
    { name: 'Slag Plating', description: 'Gain +5 extra Blast Shield per enemy hit by the crater slam per rank.', formatRank: (r) => `+${8 + r * 5} shield per enemy hit` },
    { name: 'Ignition Drop', description: 'Takeoff also blasts and ignites enemies standing beneath your launch spot.', formatRank: (r) => `${r * 90}% launch blast + burn` },
    { name: 'Orbital Re-entry', description: 'Slamming 4+ enemies erupts a second shockwave and refunds 40% cooldown.', formatRank: () => 'Double ring + 40% CD refund on 4+ hits' },
  ],
);

const refractiveOverheatBranch = makeLoadoutBranch(
  'kyoka', 'passive', 'ro_pas_', 'Refractive Overheat', 'PASSIVE', '#d946ef', 378, 3,
  [
    { name: 'Heat Sinks', description: 'Each rank cools heat 12% faster and extends SPACE Band-Lock by +0.5s.', formatRank: (r) => `+${r * 12}% cooling · +${(r * 0.5).toFixed(1)}s lock` },
    { name: 'Lance Window', description: 'Mid-band Lance shots gain +15% critical-hit chance and +1 pierce per rank.', formatRank: (r) => `+${r * 15}% Lance crit · +${r} pierce` },
    { name: 'Redline Detonator', description: 'High-band Detonator shots deal +22% damage and +20% splash radius per rank.', formatRank: (r) => `+${r * 22}% Detonator dmg & splash` },
    { name: 'Flash Vent', description: 'Venting with SPACE releases a radial crystal steam wave that pushes back enemies.', formatRank: () => 'Vent shockwave + Fracture Marks' },
    { name: 'Thermal Equilibrium', description: 'At 90%+ heat gain +35% fire rate; hitting 100% supercharges Detonator before venting.', formatRank: () => '1.5s Detonator supercharge at 100%' },
  ],
);

const prismConduitBranch = makeLoadoutBranch(
  'kyoka', 'ability2', 'pc_ab2_', 'Prism Conduit', 'E', '#22d3ee', 865, 3,
  [
    { name: 'Resonant Tines', description: 'Each rank increases Conduit relay radius by +15% and homing shard damage by +18%.', formatRank: (r) => `+${r * 15}% radius · +${r * 18}% shard dmg`, modifyAbility(id, p, r) { if (id === 'prism_conduit') { p.radiusMult *= 1 + 0.15 * r; p.damageMult *= 1 + 0.18 * r; } } },
    { name: 'Twin Arc', description: 'Conduit-to-Conduit relay beams are +35% wider and deal +30% damage per rank.', formatRank: (r) => `+${r * 30}% relay beam dmg` },
    { name: 'Overcharge Fork', description: 'Procs inside a Conduit fire extra homing shards per rank.', formatRank: (r) => `+${r} extra shard chance` },
    { name: 'Harmonic Echo', description: 'Conduits last +2.5s longer per rank and apply extra Fracture Marks on relay hits.', formatRank: (r) => `+${(r * 2.5).toFixed(1)}s duration` },
    { name: 'Tri-Fork Array', description: 'Allows up to 3 active Prism Conduits, forming a blazing prismatic triangle relay.', formatRank: () => 'Max 3 Conduits (triangle relay)' },
  ],
);

const kBase = CHARACTER_MAP.kensei;
const yBase = CHARACTER_MAP.yumi;
const rBase = CHARACTER_MAP.raigo;
const kyBase = CHARACTER_MAP.kyoka;

export const LOADOUT_OPTIONS: LoadoutOption[] = [
  // Kensei
  { id: 'kinetic_slash', characterId: 'kensei', slot: 'weapon', isDefault: true, name: 'Kinetic Slash', subtitle: 'Melee Wave', description: 'Sweeping sword waves toward the nearest enemy. Wide arcs with reliable pierce.', accentHex: '#38bdf8', accentColor: 0x38bdf8, iconId: 'k_wpn_1', weaponId: 'kinetic_slash' },
  { id: 'gale_shuriken', characterId: 'kensei', slot: 'weapon', isDefault: false, name: 'Gale Shuriken', subtitle: 'Curving Fan', description: 'Rapid 3-shuriken spread that curves with your movement direction. Strafing bends the blades into sweeping arcs.', accentHex: '#06b6d4', accentColor: 0x06b6d4, iconId: 'gs_wpn_1', weaponId: 'gale_shuriken', skillBranch: galeShurikenBranch, mutations: ['shuriken_whirl', 'needle_tempest', 'serrated_stars', 'zephyr_ricochet'] },
  { id: 'momentum', characterId: 'kensei', slot: 'passive', isDefault: true, name: 'Momentum', subtitle: 'Flow Meter', description: kBase.passive.description, accentHex: '#38bdf8', accentColor: 0x38bdf8, iconId: 'k_pas_key', passiveConfig: kBase.passive },
  {
    id: 'shadow_echo', characterId: 'kensei', slot: 'passive', isDefault: false, name: 'Shadow Echo', subtitle: 'Choreographed Ghost',
    description: 'Removes the Momentum meter completely. Every 3rd attack or ability leaves a brief wind-ghost at your spot that repeats your previous action 0.5s later.',
    accentHex: '#818cf8', accentColor: 0x818cf8, iconId: 'se_pas_key',
    passiveConfig: { id: 'shadow_echo', name: 'Shadow Echo', description: 'Every 3rd attack or ability leaves a wind-ghost at your spot that repeats your previous action on a half-second delay.', accentHex: '#818cf8', accentColor: 0x818cf8, maxSpeedBonus: 0, maxAttackRateBonus: 0, maxCritBonus: 0, buildTime: 0, decayTime: 0 },
    skillBranch: shadowEchoBranch, mutations: ['echo_severance', 'wind_converge', 'spectral_haste'],
  },
  { id: 'gale_step', characterId: 'kensei', slot: 'ability1', isDefault: true, name: kBase.abilities[0].name, subtitle: 'Wind Dash', description: kBase.abilities[0].description, accentHex: kBase.abilities[0].accentHex, accentColor: kBase.abilities[0].accentColor, iconId: kBase.abilities[0].iconId, abilityConfig: kBase.abilities[0] },
  { id: 'tempest_draw', characterId: 'kensei', slot: 'ability2', isDefault: true, name: kBase.abilities[1].name, subtitle: 'Slash Ring', description: kBase.abilities[1].description, accentHex: kBase.abilities[1].accentHex, accentColor: kBase.abilities[1].accentColor, iconId: kBase.abilities[1].iconId, abilityConfig: kBase.abilities[1] },

  // Yumi
  { id: 'spirit_bow', characterId: 'yumi', slot: 'weapon', isDefault: true, name: 'Spirit Bow', subtitle: 'Longshot Sniper', description: 'Slow, high-impact arrows that reward distance with bonus damage and crit.', accentHex: '#34d399', accentColor: 0x34d399, iconId: 'y_wpn_1', weaponId: 'spirit_bow' },
  { id: 'spirit_repeater', characterId: 'yumi', slot: 'weapon', isDefault: false, name: 'Spirit Repeater', subtitle: '3-Bolt Crossbow', description: 'Snappy 3-bolt bursts with shorter range and no innate pierce. Landing all 3 bolts on the same target triggers a Spirit Rupture burst.', accentHex: '#10b981', accentColor: 0x10b981, iconId: 'sr_wpn_key', weaponId: 'spirit_repeater', skillBranch: spiritRepeaterBranch, mutations: ['rupture_chain', 'hair_trigger', 'emerald_fang', 'scatter_quarrel'] },
  { id: 'keen_sight', characterId: 'yumi', slot: 'passive', isDefault: true, name: yBase.passive.name, subtitle: 'Focus Meter', description: yBase.passive.description, accentHex: yBase.passive.accentHex, accentColor: yBase.passive.accentColor, iconId: 'y_pas_key', passiveConfig: yBase.passive },
  { id: 'piercing_dawn', characterId: 'yumi', slot: 'ability1', isDefault: true, name: yBase.abilities[0].name, subtitle: 'Charged Lance', description: yBase.abilities[0].description, accentHex: yBase.abilities[0].accentHex, accentColor: yBase.abilities[0].accentColor, iconId: yBase.abilities[0].iconId, abilityConfig: yBase.abilities[0] },
  {
    id: 'backstep_fan', characterId: 'yumi', slot: 'ability1', isDefault: false, name: 'Backstep Fan', subtitle: 'Evasive Shotgun',
    description: 'Leap backward instantly while loosing a 5-arrow horizontal fan forward — active escape and point-blank peel in one.',
    accentHex: '#2dd4bf', accentColor: 0x2dd4bf, iconId: 'bf_ab1_2a',
    abilityConfig: { id: 'backstep_fan', slot: 0, name: 'Backstep Fan', iconId: 'bf_ab1_2a', keyLabel: 'SPACE', description: 'Leap backward while loosing a 5-arrow horizontal fan. Point-blank foes take bonus peel damage and knockback. Holds 2 charges.', cooldown: 8, maxCharges: 2, accentHex: '#2dd4bf', accentColor: 0x2dd4bf, kind: 'backstep_fan', params: { damageMult: 1.0, radius: 160 } },
    skillBranch: backstepFanBranch, mutations: ['fan_frost', 'fan_pin', 'fan_reload'],
  },
  { id: 'starfall_volley', characterId: 'yumi', slot: 'ability2', isDefault: true, name: yBase.abilities[1].name, subtitle: 'Sky Arrows', description: yBase.abilities[1].description, accentHex: yBase.abilities[1].accentHex, accentColor: yBase.abilities[1].accentColor, iconId: yBase.abilities[1].iconId, abilityConfig: yBase.abilities[1] },

  // Raigo
  { id: 'thruster_maul', characterId: 'raigo', slot: 'weapon', isDefault: true, name: 'Thruster Maul', subtitle: 'Rocket Hammer', description: 'Wide, heavy hammer sweep with a devastating sweet-spot tip.', accentHex: '#ff7a18', accentColor: 0xff7a18, iconId: 'r_wpn_1', weaponId: 'thruster_maul' },
  { id: 'furnace_pilebunker', characterId: 'raigo', slot: 'weapon', isDefault: false, name: 'Furnace Pilebunker', subtitle: 'Hydraulic Piston', description: 'Faster, narrow straight-line hydraulic punch firing a superheated concussive cone. Massive linear knockback with a recoil kick.', accentHex: '#f97316', accentColor: 0xf97316, iconId: 'fp_wpn_1', weaponId: 'furnace_pilebunker', skillBranch: furnacePilebunkerBranch, mutations: ['piston_chain', 'hydraulic_snap', 'thermite_spike', 'concussive_flare'] },
  { id: 'furnace_pressure', characterId: 'raigo', slot: 'passive', isDefault: true, name: rBase.passive.name, subtitle: 'Pressure Gauge', description: rBase.passive.description, accentHex: rBase.passive.accentHex, accentColor: rBase.passive.accentColor, iconId: 'r_pas_key', passiveConfig: rBase.passive },
  { id: 'jet_ram', characterId: 'raigo', slot: 'ability1', isDefault: true, name: rBase.abilities[0].name, subtitle: 'Bull Rush', description: rBase.abilities[0].description, accentHex: rBase.abilities[0].accentHex, accentColor: rBase.abilities[0].accentColor, iconId: rBase.abilities[0].iconId, abilityConfig: rBase.abilities[0] },
  {
    id: 'afterburner_vault', characterId: 'raigo', slot: 'ability1', isDefault: false, name: 'Afterburner Vault', subtitle: 'Rocket Leap-Slam',
    description: 'Fire thrusters downward to soar high into the air (clearing hazards and low projectiles). Steer your landing zone before slamming down in a crater shockwave that grants shield per hit.',
    accentHex: '#fb923c', accentColor: 0xfb923c, iconId: 'av_ab1_1',
    abilityConfig: { id: 'afterburner_vault', slot: 0, name: 'Afterburner Vault', iconId: 'av_ab1_1', keyLabel: 'SPACE', description: 'Launch high into the air (true z-height), steer your landing zone, and crash down in a shockwave that pops enemies sky-high and grants shield per target hit.', cooldown: 11, maxCharges: 1, accentHex: '#fb923c', accentColor: 0xfb923c, kind: 'afterburner_vault', params: { dashSpeed: 340, dashDuration: 0.82, radius: 175 } },
    skillBranch: afterburnerVaultBranch, mutations: ['vault_ember_rain', 'vault_shock_pop', 'vault_bunker_slam'],
  },
  { id: 'forge_bastion', characterId: 'raigo', slot: 'ability2', isDefault: true, name: rBase.abilities[1].name, subtitle: 'Furnace Ring', description: rBase.abilities[1].description, accentHex: rBase.abilities[1].accentHex, accentColor: rBase.abilities[1].accentColor, iconId: rBase.abilities[1].iconId, abilityConfig: rBase.abilities[1] },

  // Kyoka
  { id: 'prism_lock_rifle', characterId: 'kyoka', slot: 'weapon', isDefault: true, name: 'Prism-Lock Rifle', subtitle: '3-Facet Carbine', description: 'Rapid hard-light rifle switching between Primer, Detonator, and Lance.', accentHex: '#22d3ee', accentColor: 0x22d3ee, iconId: 'ky_wpn_1', weaponId: 'prism_lock_rifle' },
  { id: 'prism_chamber', characterId: 'kyoka', slot: 'passive', isDefault: true, name: kyBase.passive.name, subtitle: '30-Shard Mag', description: kyBase.passive.description, accentHex: kyBase.passive.accentHex, accentColor: kyBase.passive.accentColor, iconId: 'ky_shf_key', passiveConfig: kyBase.passive },
  {
    id: 'refractive_overheat', characterId: 'kyoka', slot: 'passive', isDefault: false, name: 'Refractive Overheat', subtitle: 'Thermal Band Engine',
    description: 'Removes the 30-shard magazine and reload completely. Continuous 0–100% Heat Gauge: low = Primer, mid = Lance, high (75–100%) = Detonator. SPACE becomes Thermal Vent / Band-Lock.',
    accentHex: '#d946ef', accentColor: 0xd946ef, iconId: 'ro_pas_1',
    passiveConfig: { id: 'refractive_overheat', name: 'Refractive Overheat', description: 'No magazine or reload. Continuous 0–100% Heat Gauge shifts Primer → Lance → Detonator. Hitting 100% forces a 1.5s vent; SPACE drops heat by 35% and locks your band.', accentHex: '#d946ef', accentColor: 0xd946ef, maxSpeedBonus: 0, maxAttackRateBonus: 0, maxCritBonus: 0, buildTime: 0, decayTime: 1.5 },
    skillBranch: refractiveOverheatBranch, mutations: ['thermal_surge', 'cryo_sink', 'slag_prism'],
  },
  { id: 'prism_shift', characterId: 'kyoka', slot: 'ability1', isDefault: true, name: kyBase.abilities[0].name, subtitle: 'Facet Snap', description: kyBase.abilities[0].description, accentHex: kyBase.abilities[0].accentHex, accentColor: kyBase.abilities[0].accentColor, iconId: kyBase.abilities[0].iconId, abilityConfig: kyBase.abilities[0] },
  { id: 'mirror_lens', characterId: 'kyoka', slot: 'ability2', isDefault: true, name: kyBase.abilities[1].name, subtitle: 'Refraction Field', description: kyBase.abilities[1].description, accentHex: kyBase.abilities[1].accentHex, accentColor: kyBase.abilities[1].accentColor, iconId: kyBase.abilities[1].iconId, abilityConfig: kyBase.abilities[1] },
  {
    id: 'prism_conduit', characterId: 'kyoka', slot: 'ability2', isDefault: false, name: 'Prism Conduit', subtitle: 'Proc-Powered Relay',
    description: 'Slam a spinning crystalline tuning fork into the arena (up to 2 active). Never fires on its own — every status proc or crit inside its radius triggers a homing shard or arcs a beam to your second Conduit.',
    accentHex: '#22d3ee', accentColor: 0x22d3ee, iconId: 'pc_ab2_1',
    abilityConfig: { id: 'prism_conduit', slot: 1, name: 'Prism Conduit', iconId: 'pc_ab2_1', keyLabel: 'E', description: 'Plant a spinning tuning-fork relay (up to 2 active). Absorbs every status proc and crit inside its radius to fire homing facet shards or arc relay beams between Conduits.', cooldown: 11, maxCharges: 1, accentHex: '#22d3ee', accentColor: 0x22d3ee, kind: 'prism_conduit', params: { radius: 185, damageMult: 1.0 } },
    skillBranch: prismConduitBranch, mutations: ['conduit_magnet', 'conduit_sustain', 'conduit_prism_burst'],
  },
];

const OPTION_BY_ID: Record<string, LoadoutOption> = Object.fromEntries(LOADOUT_OPTIONS.map((o) => [o.id, o]));
const STORAGE_KEY = 'vectorkill_loadouts_v1';

export function getLoadoutOption(id: string): LoadoutOption | undefined {
  return OPTION_BY_ID[id];
}

export function getLoadoutOptionsForSlot(characterId: string, slot: LoadoutSlot): LoadoutOption[] {
  return LOADOUT_OPTIONS.filter((o) => o.characterId === characterId && o.slot === slot);
}

export function getDefaultLoadout(characterId: string): CharacterLoadoutSelection {
  const base = getCharacterConfig(characterId);
  return { weapon: base.weaponId, passive: base.passive.id, ability1: base.abilities[0].id, ability2: base.abilities[1].id };
}

export function normalizeLoadoutSelection(characterId: string, partial?: Partial<CharacterLoadoutSelection>): CharacterLoadoutSelection {
  const def = getDefaultLoadout(characterId);
  if (!partial) return def;
  const pick = (slot: LoadoutSlot, candidate: string | undefined, fallback: string): string => {
    if (!candidate) return fallback;
    const opt = OPTION_BY_ID[candidate];
    return opt && opt.characterId === characterId && opt.slot === slot ? opt.id : fallback;
  };
  return {
    weapon: pick('weapon', partial.weapon, def.weapon),
    passive: pick('passive', partial.passive, def.passive),
    ability1: pick('ability1', partial.ability1, def.ability1),
    ability2: pick('ability2', partial.ability2, def.ability2),
  };
}

export function getLoadoutOptionIds(characterId: string, loadout?: Partial<CharacterLoadoutSelection>): string[] {
  const sel = normalizeLoadoutSelection(characterId, loadout);
  return [sel.weapon, sel.passive, sel.ability1, sel.ability2];
}

export function resolveCharacterConfig(characterId: string, loadout?: Partial<CharacterLoadoutSelection>): CharacterConfig {
  const base = getCharacterConfig(characterId);
  const sel = normalizeLoadoutSelection(characterId, loadout);
  const wOpt = OPTION_BY_ID[sel.weapon];
  const pOpt = OPTION_BY_ID[sel.passive];
  const a1Opt = OPTION_BY_ID[sel.ability1];
  const a2Opt = OPTION_BY_ID[sel.ability2];
  const ab0 = a1Opt?.abilityConfig ?? base.abilities[0];
  const ab1 = a2Opt?.abilityConfig ?? base.abilities[1];

  const adaptedAb0 =
    sel.passive === 'refractive_overheat' && ab0.id === 'prism_shift'
      ? {
          ...ab0,
          name: 'Thermal Vent',
          cooldown: 3.5,
          accentHex: '#d946ef',
          accentColor: 0xd946ef,
          description: 'Drop Heat by 35%, clear any forced overheat, and lock your current thermal band (Primer, Lance, or Detonator) for 3 seconds.',
        }
      : ab0;

  // Visually reflect equipped alternate modules on the character's colors & headband
  let headbandColor = base.headbandColor;
  let headbandTipColor = base.headbandTipColor;
  let accentColor = base.accentColor;
  let accentHex = base.accentHex;
  if (sel.weapon === 'gale_shuriken') {
    headbandColor = 0x06b6d4;
    headbandTipColor = 0xa5f3fc;
    accentColor = 0x06b6d4;
    accentHex = '#06b6d4';
  } else if (sel.weapon === 'spirit_repeater') {
    headbandColor = 0x059669;
    headbandTipColor = 0xfef08a;
    accentColor = 0x10b981;
    accentHex = '#10b981';
  } else if (sel.weapon === 'furnace_pilebunker') {
    headbandColor = 0xf97316;
    headbandTipColor = 0xfef08a;
    accentColor = 0xf97316;
    accentHex = '#f97316';
  }
  if (sel.passive === 'shadow_echo') {
    headbandColor = 0x6366f1;
    headbandTipColor = 0xc7d2fe;
    if (sel.weapon === 'kinetic_slash') {
      accentColor = 0x818cf8;
      accentHex = '#818cf8';
    }
  } else if (sel.passive === 'refractive_overheat') {
    headbandColor = 0xd946ef;
    headbandTipColor = 0xf5d0fe;
    accentColor = 0xd946ef;
    accentHex = '#d946ef';
  }

  return {
    ...base,
    weaponId: wOpt?.weaponId ?? base.weaponId,
    headbandColor,
    headbandTipColor,
    accentColor,
    accentHex,
    passive: pOpt?.passiveConfig ?? base.passive,
    abilities: [adaptedAb0, ab1],
  };
}

export function resolveSkillTree(characterId: string, loadout?: Partial<CharacterLoadoutSelection>): SkillTreeConfig {
  const baseTree = getSkillTreeForCharacter(characterId);
  const sel = normalizeLoadoutSelection(characterId, loadout);
  const wOpt = OPTION_BY_ID[sel.weapon];
  const pOpt = OPTION_BY_ID[sel.passive];
  const a1Opt = OPTION_BY_ID[sel.ability1];
  const a2Opt = OPTION_BY_ID[sel.ability2];

  return {
    ...baseTree,
    branches: baseTree.branches.map((branch) => {
      if (branch.slotLabel === 'WEAPON' && wOpt?.skillBranch) return wOpt.skillBranch;
      if (branch.slotLabel === 'PASSIVE' && pOpt?.skillBranch) return pOpt.skillBranch;
      if (branch.slotLabel === 'SPACE' && a1Opt?.skillBranch) return a1Opt.skillBranch;
      if (branch.slotLabel === 'E' && a2Opt?.skillBranch) return a2Opt.skillBranch;
      return branch;
    }),
  };
}

export function hasAlternateLoadout(characterId: string, loadout?: Partial<CharacterLoadoutSelection>): boolean {
  const def = getDefaultLoadout(characterId);
  const sel = normalizeLoadoutSelection(characterId, loadout);
  return sel.weapon !== def.weapon || sel.passive !== def.passive || sel.ability1 !== def.ability1 || sel.ability2 !== def.ability2;
}

export function loadAllLoadouts(): Record<string, CharacterLoadoutSelection> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<CharacterLoadoutSelection>>;
    const out: Record<string, CharacterLoadoutSelection> = {};
    for (const key of Object.keys(CHARACTER_MAP)) {
      if (parsed[key]) out[key] = normalizeLoadoutSelection(key, parsed[key]);
    }
    return out;
  } catch {
    return {};
  }
}

export function loadLoadoutSelection(characterId: string): CharacterLoadoutSelection {
  const all = loadAllLoadouts();
  return all[characterId] ?? getDefaultLoadout(characterId);
}

export function saveLoadoutSelection(characterId: string, selection: CharacterLoadoutSelection): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const all = loadAllLoadouts();
    all[characterId] = normalizeLoadoutSelection(characterId, selection);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}
