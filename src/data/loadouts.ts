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
    { name: 'Edge Balance', description: 'Each rank adds 15% shuriken damage and stronger curve control while strafing. At rank 2 and higher, spinning shurikens slice away 1 enemy shot on contact, with a wider guard each rank.', formatRank: (r) => `+${r * 15}% damage, +${r * 10}% curve${r >= 2 ? ', slices away enemy shots with a wider guard each rank' : ''}`, modifyStatsMult(s, r) { s.damage *= 1 + 0.15 * r; } },
    { name: 'Razor Fan', description: 'Each rank adds 1 extra shuriken to every curved fan volley. Your outer blades fly larger and bend inward to pincer targets in front of you, growing bigger and hitting harder each rank.', formatRank: (r) => `+${r} shuriken per volley with pincer blades ${8 + r * 10}% larger${r >= 2 ? ` and ${12 * (r - 1)}% harder` : ''}` },
    { name: 'Crosswind Pin', description: 'Shurikens that curve more than 55 degrees knock hit enemies hard sideways. Landing 2 curved hits quickly triggers a cross-slash gust that lifts and damages nearby enemies.', formatRank: (r) => `+${r * 15}% curve damage, +${r * 25}% sideways force, stronger cross-slash lift burst` },
    { name: 'Return Gale', description: 'Each rank lets shurikens pass through 1 more enemy and fly 20% longer. In the last 40% of flight they snap back toward you faster each rank like a boomerang to cut crowds a second time.', formatRank: (r) => `+${r} pierce, +${r * 20}% duration, faster boomerang return${r >= 2 ? ' with stronger inward pull each rank' : ''}`, modifyStatsFlat(s, r) { s.pierce += r; }, modifyStatsMult(s, r) { s.duration *= 1 + 0.2 * r; } },
    { name: 'Eye of the Hurricane', description: 'Every 4th volley launches a spinning wind chakram that pulses cutting wind rings and drags enemies inward. Dashing through it with Gale Step resets its duration, doubles its pull, and slings 6 mini shurikens outward all around it.', formatRank: () => 'Vortex chakram every 4th volley; dash through it to burst 6 shurikens' },
  ],
);

const shadowEchoBranch = makeLoadoutBranch(
  'kensei', 'passive', 'se_pas_', 'Shadow Echo', 'PASSIVE', '#818cf8', 378, 2,
  [
    { name: 'Twin Tempo', description: 'Each rank increases Shadow Echo replay damage by 12% and grants a longer, stronger speed step each time a ghost spawns.', formatRank: (r) => `+${r * 12}% Echo replay power, +${10 + r * 5}% spawn speed burst for ${(0.5 + r * 0.15).toFixed(2)} seconds` },
    { name: 'Decoy Bait', description: 'Waiting wind-ghosts pull in and absorb nearby enemy shots during their windup. Each absorbed shot boosts replay damage and widens its burst, more at higher ranks. At rank 2, absorbing 2 or more shots guarantees a critical hit.', formatRank: (r) => `Absorbs enemy shots for +${r * 20}% Echo damage and a wider burst each${r >= 2 ? ', 2+ guarantees critical hit' : ''}` },
    { name: 'Phantom Reach', description: 'Replayed Echo slashes, bursts, and fans grow 25% wider per rank and pull nearby enemies inward harder right before striking.', formatRank: (r) => `+${r * 25}% Echo area and stronger inward pull before strike` },
    { name: 'Harmonic Cadence', description: 'Each Echo replay makes your active abilities ready again 1 second sooner per rank, resets your attack timing, and pulses back to restore health or shield.', formatRank: (r) => `-${r.toFixed(2)} seconds wait, weapon reset, +${3 * r} health or shield` },
    { name: 'Encore Line', description: 'Every 3rd action spawns a 3-ghost domino line from where you stood recently to your current spot. Each ghost strikes harder than the last, ending on a guaranteed critical hit.', formatRank: () => '3-ghost escalating domino combo line (100%, 125%, 160% critical hit)' },
  ],
);

const spiritRepeaterBranch = makeLoadoutBranch(
  'yumi', 'weapon', 'sr_wpn_', 'Spirit Repeater', 'WEAPON', '#10b981', 135, 2,
  [
    { name: 'Heavy Quarrels', description: 'Each rank boosts crossbow bolt damage by 15% and bolt speed by 10%. Repeated hits on the same enemy deal rising bonus damage for each bolt already stuck in it.', formatRank: (r) => `+${r * 15}% damage, +${r * 10}% speed, +${r * 12}% per stuck bolt`, modifyStatsMult(s, r) { s.damage *= 1 + 0.15 * r; s.projectileSpeed *= 1 + 0.1 * r; } },
    { name: 'Volatile Tip', description: 'Spirit Rupture bursts grow 30% wider and 35% stronger per rank, slow blasted enemies harder, leave a scorch mark, and crack nearby pillars.', formatRank: (r) => `+${r * 30}% Rupture radius, +${r * 35}% damage, ${20 + r * 10}% slow, scorch mark, and pillar damage` },
    { name: 'Quick Crank', description: 'Each rank makes repeater bursts ready again 12% sooner. Triggering a Rupture locks the ratchet so your next burst fires tighter and faster, more at higher ranks.', formatRank: (r) => `-${Math.round((1 - Math.pow(0.88, r)) * 100)}% burst wait, tighter follow-up burst ${15 + r * 7}% sooner after a Rupture`, modifyStatsMult(s, r) { s.cooldown *= Math.pow(0.88, r); } },
    { name: 'Splinter Rupture', description: 'Triggering Spirit Rupture launches 2 piercing homing spirit needles per rank, hitting harder each rank. Critical hits from these needles make your abilities ready again sooner, more at higher ranks.', formatRank: (r) => `+${r * 2} piercing homing needles at ${70 + r * 15}% damage; critical hits cut ${(0.15 + r * 0.1).toFixed(2)} seconds wait` },
    { name: 'Auto-Fuse Magazine', description: 'Every 3rd burst fires 6 bolts in rapid side-by-side pairs, and bolts stuck in enemies glow with a fuse. Casting Backstep Fan or Starfall Volley triggers a full Spirit Rupture on every stuck bolt at once.', formatRank: () => '6-bolt paired bursts; abilities trigger full Ruptures on all stuck bolts' },
  ],
);

const backstepFanBranch = makeLoadoutBranch(
  'yumi', 'ability1', 'bf_ab1_', 'Backstep Fan', 'SPACE', '#2dd4bf', 622, 2,
  [
    { name: 'Nimble Vault', description: 'Each rank makes Backstep Fan ready again 10% sooner, raises fan damage by 10%, and clears nearby enemy shots right where you leap off.', formatRank: (r) => `-${r * 10}% wait, +${r * 10}% damage, clears shots at takeoff`, modifyAbility(id, p, r) { if (id === 'backstep_fan') { p.cooldownMult *= 1 - 0.1 * r; p.damageMult *= 1 + 0.1 * r; } } },
    { name: 'Wide Volley', description: 'Each rank adds 2 extra arrows to the horizontal backstep fan, firing staggered outer tips that fly farther and hit harder each rank. Rank 2 lets every fan arrow pass through 1 more enemy.', formatRank: (r) => `+${r * 2} staggered arrows per fan hitting ${2 + r * 6}% harder${r >= 2 ? ', +1 pierce' : ''}` },
    { name: 'Point-Blank Peel', description: 'Enemies right in front of you take 40% more damage and 60% stronger pushback per rank, launching them upward with a shockwave slam.', formatRank: (r) => `+${r * 40}% close damage, +${r * 60}% pushback, upward slam wave` },
    { name: 'Tripwire Briar', description: 'Leaping back lays a line of spiked spirit thorns with snare rings at both ends that slows pursuing enemies harder each rank. Enemies knocked fast into the briar take heavy bonus pop damage.', formatRank: (r) => `Briar line (${(2.5 + r * 0.75).toFixed(2)} seconds) slowing ${Math.min(70, 40 + r * 15)}%, bonus knock-in pop grows each rank` },
    { name: 'Pendulum Volley', description: 'Save 1 extra charge. Your 2nd Backstep Fan in a row fires arrows both forward and behind you mid-flip while hovering higher, boosting your speed, and guaranteeing critical hits on your next burst.', formatRank: () => '+1 charge, double-sided flip, speed burst, next burst guaranteed critical hit', modifyAbility(id, p) { if (id === 'backstep_fan') p.maxChargesBonus += 1; } },
  ],
);

const furnacePilebunkerBranch = makeLoadoutBranch(
  'raigo', 'weapon', 'fp_wpn_', 'Furnace Pilebunker', 'WEAPON', '#f97316', 135, 3,
  [
    { name: 'Overbore Piston', description: 'Each rank adds 16% hydraulic punch damage, 12% reach, and strips 1 enemy shot right in front of the muzzle with a steam vent.', formatRank: (r) => `+${r * 16}% damage, +${r * 12}% reach, shreds ${r} enemy ${r === 1 ? 'shot' : 'shots'}`, modifyStatsMult(s, r) { s.damage *= 1 + 0.16 * r; s.range *= 1 + 0.12 * r; } },
    { name: 'Rail Bowling', description: 'Punched enemies plow through 2 more enemies per rank with stronger knockback and longer flight. Every enemy-to-enemy collision sparks molten damage and builds extra Pressure.', formatRank: (r) => `+${r * 2} bowling hits, longer bowled flight, collision sparks and Pressure gain`, modifyStatsMult(s, r) { s.knockbackXY *= 1 + 0.12 * r; } },
    { name: 'Rocket Drift', description: 'Moving opposite your aim during the recoil kick bursts your speed backward and leaves a longer burning scorch line that pops chasing enemies into the air.', formatRank: (r) => `${20 + r * 45}% weapon damage drift line and upward pop, longer scorch line each rank` },
    { name: 'Shrapnel Cone', description: 'Each rank extends the superheated concussive wave further downrange and fires 2 more hot jagged slag needles per rank to either side that burn enemies.', formatRank: (r) => `+${r * 18}% wave damage, +${r * 2} pierce, ${r * 2} burning slag needles per punch` },
    { name: 'Bunker Breaker', description: 'Every 3rd punch overcharges the piston into a magma trench blast that erases enemy shots in its lane, burns enemies, and shatters pillars.', formatRank: () => 'Every 3rd punch deals 185% damage, burns a trench, and clears shots' },
  ],
);

const afterburnerVaultBranch = makeLoadoutBranch(
  'raigo', 'ability1', 'av_ab1_', 'Afterburner Vault', 'SPACE', '#fb923c', 622, 3,
  [
    { name: 'Thrust Vector', description: 'Each rank makes Afterburner Vault ready again 10% sooner, speeds up mid-air steering by 15%, leaves more thruster rings mid-air each rank, and grants a speed burst on landing.', formatRank: (r) => `-${r * 10}% wait, +${r * 15}% air steer, landing speed burst, more thruster rings mid-air`, modifyAbility(id, p, r) { if (id === 'afterburner_vault') p.cooldownMult *= 1 - 0.1 * r; } },
    { name: 'Crater Rim', description: 'Each rank expands crater slam radius by 22% and slam damage by 25%. Landing sends a wider second molten aftershock ring outward 0.28 seconds later, wider each rank.', formatRank: (r) => `+${r * 22}% radius, +${r * 25}% damage, wider delayed outer aftershock each rank` },
    { name: 'Slag Rampart', description: 'Gain extra shield per enemy hit, and landing throws up a curved rim of linked molten slag posts that last longer, block more shots, and ignite enemies slammed into them harder each rank.', formatRank: (r) => `+${8 + r * 5} shield per enemy hit, ${2 + r} fiery slag posts blocking ${2 + 2 * r} shots each` },
    { name: 'Ignition Drop', description: 'Takeoff blasts, scorches, and ignites enemies beneath you, launching them harder each rank. Landing deals bonus crater damage for every burning enemy caught in the slam.', formatRank: (r) => `${r * 90}% launch blast with harder launch each rank, bonus slam damage per burning enemy` },
    { name: 'Skip-Stone Bounce', description: 'Slamming 4 or more enemies clears nearby enemy shots, rebounds you into a second wider and stronger steerable hop, and refunds 40% wait time.', formatRank: () => 'Shot clear, rebound hop, and 40% wait refund on 4 or more hits' },
  ],
);

const refractiveOverheatBranch = makeLoadoutBranch(
  'kyoka', 'passive', 'ro_pas_', 'Refractive Overheat', 'PASSIVE', '#d946ef', 378, 3,
  [
    { name: 'Heat Sinks', description: 'Each rank cools heat 12% faster, extends Band-Lock by 0.5 seconds, and shreds 1 nearby enemy shot into steam each time you vent with SPACE.', formatRank: (r) => `+${r * 12}% cooling, +${(r * 0.5).toFixed(1)} seconds lock, shreds ${r} enemy ${r === 1 ? 'shot' : 'shots'}` },
    { name: 'Sweet-Spot Needle', description: 'Holding the middle heat band (45% to 65%) rings you with an indigo aura, bends Lance shots toward Fracture-Marked enemies harder each rank, and briefly pauses heat buildup per pierce, longer each rank.', formatRank: (r) => `+${r * 15}% Lance critical hit, stronger homing bends, longer heat pause per pierce` },
    { name: 'Redline Detonator', description: 'High-band Detonator shots (75% heat or higher) deal 22% more damage, burst 20% wider, and lift enemies higher per rank with a golden-magenta flare.', formatRank: (r) => `+${r * 22}% Detonator damage, +${r * 20}% splash width, extra lift` },
    { name: 'Implosion Vent', description: 'Venting with SPACE pulls nearby enemies inward harder and wider each rank, applies Fracture Marks, and arcs heat-scaled crystal damage back into them based on how much heat you dumped.', formatRank: (r) => `Stronger wider vacuum vent pull each rank, Fracture Marks, and ${r * 8}% weapon damage per heat dumped` },
    { name: 'Thermal Equilibrium', description: 'At 90% Heat or higher, fire 35% faster inside a magenta glow. Reaching 100% supercharges Detonator for 1.5 seconds before venting.', formatRank: () => '1.5 seconds Detonator supercharge at 100% with +45% fire rate' },
  ],
);

const prismConduitBranch = makeLoadoutBranch(
  'kyoka', 'ability2', 'pc_ab2_', 'Prism Conduit', 'E', '#22d3ee', 865, 3,
  [
    { name: 'Resonant Tines', description: 'Each rank increases Conduit relay radius by 15% and homing shard damage by 18%, and slows enemies standing inside the resonant field harder each rank.', formatRank: (r) => `+${r * 15}% radius, +${r * 18}% shard damage, ${Math.min(50, 10 + r * 15)}% field slow`, modifyAbility(id, p, r) { if (id === 'prism_conduit') { p.radiusMult *= 1 + 0.15 * r; p.damageMult *= 1 + 0.18 * r; } } },
    { name: 'Twin Arc', description: 'Conduit-to-Conduit relay beams are 35% wider, deal 30% more damage per rank, lift hit enemies upward, and chain stronger sparks to nearby enemies each rank.', formatRank: (r) => `+${r * 30}% relay beam damage, lift, and stronger chain sparks each rank` },
    { name: 'Overcharge Fork', description: 'Triggers inside a single Conduit always fire extra homing prism shards per rank, hitting harder each rank, instead of relying on chance.', formatRank: (r) => `+${r} guaranteed extra homing ${r === 1 ? 'shard' : 'shards'} at ${70 + r * 15}% damage each` },
    { name: 'Harmonic Echo', description: 'Conduits last 2.5 seconds longer per rank, apply that many Fracture Marks on relay hits, and pulse a damaging wave every 3rd trigger that Fracture-Marks the whole field.', formatRank: (r) => `+${(r * 2.5).toFixed(1)} seconds duration, ${r} Fracture Marks per relay hit, damaging mark pulse every 3rd trigger` },
    { name: 'Prism Cage', description: 'Allows up to 3 active Prism Conduits. Forming a triangle traps enemies inside a scanning laser cage with double Fracture Marks, and your shots bounce twice inside for 25% more damage per bounce.', formatRank: () => 'Max 3 Conduits, scanning laser cage, and +25% damage shot bounces' },
  ],
);

const kBase = CHARACTER_MAP.kensei;
const yBase = CHARACTER_MAP.yumi;
const rBase = CHARACTER_MAP.raigo;
const kyBase = CHARACTER_MAP.kyoka;

const LOADOUT_OPTIONS: LoadoutOption[] = [
  // Kensei
  { id: 'kinetic_slash', characterId: 'kensei', slot: 'weapon', isDefault: true, name: 'Kinetic Slash', subtitle: 'Melee Wave', description: 'Sweeping sword waves toward the nearest enemy. Wide arcs with reliable pierce.', accentHex: '#38bdf8', accentColor: 0x38bdf8, iconId: 'k_wpn_1', weaponId: 'kinetic_slash' },
  { id: 'gale_shuriken', characterId: 'kensei', slot: 'weapon', isDefault: false, name: 'Gale Shuriken', subtitle: 'Curving Fan', description: 'Rapid 3-shuriken spread that curves with your movement direction. Strafing bends the blades into sweeping arcs.', accentHex: '#06b6d4', accentColor: 0x06b6d4, iconId: 'gs_wpn_1', weaponId: 'gale_shuriken', skillBranch: galeShurikenBranch, mutations: ['shuriken_whirl', 'whiplash_reversal', 'slipknot_saw', 'zephyr_ricochet'] },
  { id: 'momentum', characterId: 'kensei', slot: 'passive', isDefault: true, name: 'Momentum', subtitle: 'Flow Meter', description: kBase.passive.description, accentHex: '#38bdf8', accentColor: 0x38bdf8, iconId: 'k_pas_key', passiveConfig: kBase.passive },
  {
    id: 'shadow_echo', characterId: 'kensei', slot: 'passive', isDefault: false, name: 'Shadow Echo', subtitle: 'Choreographed Ghost',
    description: 'Removes the Momentum meter completely. Every 3rd attack or ability leaves a brief wind-ghost at your spot that repeats your previous action 0.5s later.',
    accentHex: '#818cf8', accentColor: 0x818cf8, iconId: 'se_pas_key',
    passiveConfig: { id: 'shadow_echo', name: 'Shadow Echo', description: 'Every 3rd attack or ability leaves a wind-ghost at your spot that repeats your previous action on a half-second delay.', accentHex: '#818cf8', accentColor: 0x818cf8, maxSpeedBonus: 0, maxAttackRateBonus: 0, maxCritBonus: 0, buildTime: 0, decayTime: 0 },
    skillBranch: shadowEchoBranch, mutations: ['echo_severance', 'ghost_relay', 'spectral_haste'],
  },
  { id: 'gale_step', characterId: 'kensei', slot: 'ability1', isDefault: true, name: kBase.abilities[0].name, subtitle: 'Wind Dash', description: kBase.abilities[0].description, accentHex: kBase.abilities[0].accentHex, accentColor: kBase.abilities[0].accentColor, iconId: kBase.abilities[0].iconId, abilityConfig: kBase.abilities[0] },
  { id: 'tempest_draw', characterId: 'kensei', slot: 'ability2', isDefault: true, name: kBase.abilities[1].name, subtitle: 'Slash Ring', description: kBase.abilities[1].description, accentHex: kBase.abilities[1].accentHex, accentColor: kBase.abilities[1].accentColor, iconId: kBase.abilities[1].iconId, abilityConfig: kBase.abilities[1] },

  // Yumi
  { id: 'spirit_bow', characterId: 'yumi', slot: 'weapon', isDefault: true, name: 'Spirit Bow', subtitle: 'Longshot Sniper', description: 'Slow, high-impact arrows that reward distance with bonus damage and crit.', accentHex: '#34d399', accentColor: 0x34d399, iconId: 'y_wpn_1', weaponId: 'spirit_bow' },
  { id: 'spirit_repeater', characterId: 'yumi', slot: 'weapon', isDefault: false, name: 'Spirit Repeater', subtitle: '3-Bolt Crossbow', description: 'Snappy 3-bolt bursts with shorter range and no innate pierce. Landing all 3 bolts on the same target triggers a Spirit Rupture burst.', accentHex: '#10b981', accentColor: 0x10b981, iconId: 'sr_wpn_key', weaponId: 'spirit_repeater', skillBranch: spiritRepeaterBranch, mutations: ['impale_detonator', 'hair_trigger', 'emerald_fang', 'triangulate'] },
  { id: 'keen_sight', characterId: 'yumi', slot: 'passive', isDefault: true, name: yBase.passive.name, subtitle: 'Focus Meter', description: yBase.passive.description, accentHex: yBase.passive.accentHex, accentColor: yBase.passive.accentColor, iconId: 'y_pas_key', passiveConfig: yBase.passive },
  { id: 'piercing_dawn', characterId: 'yumi', slot: 'ability1', isDefault: true, name: yBase.abilities[0].name, subtitle: 'Charged Lance', description: yBase.abilities[0].description, accentHex: yBase.abilities[0].accentHex, accentColor: yBase.abilities[0].accentColor, iconId: yBase.abilities[0].iconId, abilityConfig: yBase.abilities[0] },
  {
    id: 'backstep_fan', characterId: 'yumi', slot: 'ability1', isDefault: false, name: 'Backstep Fan', subtitle: 'Evasive Shotgun',
    description: 'Leap backward instantly while loosing a 5-arrow horizontal fan forward — active escape and point-blank peel in one.',
    accentHex: '#2dd4bf', accentColor: 0x2dd4bf, iconId: 'bf_ab1_2a',
    abilityConfig: { id: 'backstep_fan', slot: 0, name: 'Backstep Fan', iconId: 'bf_ab1_2a', keyLabel: 'SPACE', description: 'Leap backward while loosing a 5-arrow horizontal fan. Point-blank foes take bonus peel damage and knockback. Holds 2 charges.', cooldown: 8, maxCharges: 2, accentHex: '#2dd4bf', accentColor: 0x2dd4bf, kind: 'backstep_fan', params: { damageMult: 1.0, radius: 160 } },
    skillBranch: backstepFanBranch, mutations: ['fan_frost', 'wire_anchor', 'fan_reload'],
  },
  { id: 'starfall_volley', characterId: 'yumi', slot: 'ability2', isDefault: true, name: yBase.abilities[1].name, subtitle: 'Sky Arrows', description: yBase.abilities[1].description, accentHex: yBase.abilities[1].accentHex, accentColor: yBase.abilities[1].accentColor, iconId: yBase.abilities[1].iconId, abilityConfig: yBase.abilities[1] },

  // Raigo
  { id: 'thruster_maul', characterId: 'raigo', slot: 'weapon', isDefault: true, name: 'Thruster Maul', subtitle: 'Rocket Hammer', description: 'Wide, heavy hammer sweep with a devastating sweet-spot tip.', accentHex: '#ff7a18', accentColor: 0xff7a18, iconId: 'r_wpn_1', weaponId: 'thruster_maul' },
  { id: 'furnace_pilebunker', characterId: 'raigo', slot: 'weapon', isDefault: false, name: 'Furnace Pilebunker', subtitle: 'Hydraulic Piston', description: 'Faster, narrow straight-line hydraulic punch firing a superheated concussive cone. Massive linear knockback with a recoil kick.', accentHex: '#f97316', accentColor: 0xf97316, iconId: 'fp_wpn_1', weaponId: 'furnace_pilebunker', skillBranch: furnacePilebunkerBranch, mutations: ['piston_chain', 'reverse_piston', 'thermite_spike', 'over_stroke'] },
  { id: 'furnace_pressure', characterId: 'raigo', slot: 'passive', isDefault: true, name: rBase.passive.name, subtitle: 'Pressure Gauge', description: rBase.passive.description, accentHex: rBase.passive.accentHex, accentColor: rBase.passive.accentColor, iconId: 'r_pas_key', passiveConfig: rBase.passive },
  { id: 'jet_ram', characterId: 'raigo', slot: 'ability1', isDefault: true, name: rBase.abilities[0].name, subtitle: 'Bull Rush', description: rBase.abilities[0].description, accentHex: rBase.abilities[0].accentHex, accentColor: rBase.abilities[0].accentColor, iconId: rBase.abilities[0].iconId, abilityConfig: rBase.abilities[0] },
  {
    id: 'afterburner_vault', characterId: 'raigo', slot: 'ability1', isDefault: false, name: 'Afterburner Vault', subtitle: 'Rocket Leap-Slam',
    description: 'Fire thrusters downward to soar high into the air (clearing hazards and low projectiles). Steer your landing zone before slamming down in a crater shockwave that grants shield per hit.',
    accentHex: '#fb923c', accentColor: 0xfb923c, iconId: 'av_ab1_1',
    abilityConfig: { id: 'afterburner_vault', slot: 0, name: 'Afterburner Vault', iconId: 'av_ab1_1', keyLabel: 'SPACE', description: 'Launch high into the air (true z-height), steer your landing zone, and crash down in a shockwave that pops enemies sky-high and grants shield per target hit.', cooldown: 11, maxCharges: 1, accentHex: '#fb923c', accentColor: 0xfb923c, kind: 'afterburner_vault', params: { dashSpeed: 340, dashDuration: 0.82, radius: 175 } },
    skillBranch: afterburnerVaultBranch, mutations: ['vault_ember_rain', 'meteor_grab', 'vault_bunker_slam'],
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
    skillBranch: refractiveOverheatBranch, mutations: ['thermal_surge', 'cryo_sink', 'melting_barrel'],
  },
  { id: 'prism_shift', characterId: 'kyoka', slot: 'ability1', isDefault: true, name: kyBase.abilities[0].name, subtitle: 'Facet Snap', description: kyBase.abilities[0].description, accentHex: kyBase.abilities[0].accentHex, accentColor: kyBase.abilities[0].accentColor, iconId: kyBase.abilities[0].iconId, abilityConfig: kyBase.abilities[0] },
  { id: 'mirror_lens', characterId: 'kyoka', slot: 'ability2', isDefault: true, name: kyBase.abilities[1].name, subtitle: 'Refraction Field', description: kyBase.abilities[1].description, accentHex: kyBase.abilities[1].accentHex, accentColor: kyBase.abilities[1].accentColor, iconId: kyBase.abilities[1].iconId, abilityConfig: kyBase.abilities[1] },
  {
    id: 'prism_conduit', characterId: 'kyoka', slot: 'ability2', isDefault: false, name: 'Prism Conduit', subtitle: 'Proc-Powered Relay',
    description: 'Slam a spinning crystalline tuning fork into the arena (up to 2 active). Never fires on its own — every status proc or crit inside its radius triggers a homing shard or arcs a beam to your second Conduit.',
    accentHex: '#22d3ee', accentColor: 0x22d3ee, iconId: 'pc_ab2_1',
    abilityConfig: { id: 'prism_conduit', slot: 1, name: 'Prism Conduit', iconId: 'pc_ab2_1', keyLabel: 'E', description: 'Plant a spinning tuning-fork relay (up to 2 active). Absorbs every status proc and crit inside its radius to fire homing facet shards or arc relay beams between Conduits.', cooldown: 15, maxCharges: 1, accentHex: '#22d3ee', accentColor: 0x22d3ee, kind: 'prism_conduit', params: { radius: 250, damageMult: 1.0 } },
    skillBranch: prismConduitBranch, mutations: ['resonant_leash', 'conduit_sustain', 'conduit_prism_burst'],
  },
];

const OPTION_BY_ID: Record<string, LoadoutOption> = Object.fromEntries(LOADOUT_OPTIONS.map((o) => [o.id, o]));
const STORAGE_KEY = 'vectorkill_loadouts_v1';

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
