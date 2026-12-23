import { describe, expect, it } from 'vitest';
import { getDefaultLoadout, getLoadoutOptionIds, resolveCharacterConfig, resolveSkillTree } from './loadouts';
import { isMutationEligible, MUTATIONS } from './mutations';
import { getWeaponConfig } from './weapons';
import { World } from '../engine/world/World';
import { CombatSystem } from '../engine/combat/CombatSystem';
import { handleCryoSinkKill } from '../engine/combat/mechanics/cryoSink';
import { handleSpiritRepeaterHit } from '../engine/combat/mechanics/spiritRepeater';
import { triggerPrismConduitProc, updatePrismConduits } from '../engine/combat/mechanics/prismConduits';
import { updateAltWorldEntities } from '../engine/combat/mechanics/altWorldEntities';
import { updateGaleShurikenCurve } from '../engine/combat/mechanics/galeShuriken';
import { updateShadowEchoes } from '../engine/combat/mechanics/shadowEcho';

describe('Loadout System & 8 Alternate Modules', () => {
  it('resolves distinct base stats, skill branches, and scoped mutations when swapping loadouts', () => {
    const kBase = resolveCharacterConfig('kensei');
    const kAltSel = { ...getDefaultLoadout('kensei'), weapon: 'gale_shuriken', passive: 'shadow_echo' };
    const kAlt = resolveCharacterConfig('kensei', kAltSel);
    expect(kAlt.weaponId).toBe('gale_shuriken');
    expect(kAlt.passive.id).toBe('shadow_echo');
    expect(getWeaponConfig(kAlt.weaponId).stats.projectileCount).toBe(3);
    expect(getWeaponConfig(kAlt.weaponId).stats.range).toBeGreaterThan(getWeaponConfig(kBase.weaponId).stats.range);

    const kTree = resolveSkillTree('kensei', kAltSel);
    expect(kTree.branches.find((b) => b.id === 'weapon')?.name).toBe('Gale Shuriken');
    expect(kTree.branches.find((b) => b.id === 'passive')?.name).toBe('Shadow Echo');

    const altIds = getLoadoutOptionIds('kensei', kAltSel);
    const shurikenMut = MUTATIONS.find((m) => m.id === 'shuriken_whirl')!;
    const echoMut = MUTATIONS.find((m) => m.id === 'echo_severance')!;
    expect(isMutationEligible(shurikenMut, [], 'gale_shuriken', 'kensei', altIds)).toBe(true);
    expect(isMutationEligible(shurikenMut, [], 'kinetic_slash', 'kensei', getLoadoutOptionIds('kensei'))).toBe(false);
    expect(isMutationEligible(echoMut, [], 'gale_shuriken', 'kensei', altIds)).toBe(true);

    // Yumi alternate weapon has shorter range and no innate pierce; its burst cycle is
    // slower than Spirit Bow's single-shot cooldown after repeated attack-speed nerfs,
    // with the 3-bolt burst (behavior) making up the per-cycle output.
    const yBaseW = getWeaponConfig('spirit_bow');
    const yAltW = getWeaponConfig('spirit_repeater');
    expect(yAltW.stats.range).toBeLessThan(yBaseW.stats.range);
    expect(yAltW.stats.cooldown).toBeGreaterThan(yBaseW.stats.cooldown);

    // Raigo alternate weapon is faster with much higher linear knockback
    const rBaseW = getWeaponConfig('thruster_maul');
    const rAltW = getWeaponConfig('furnace_pilebunker');
    expect(rAltW.stats.cooldown).toBeLessThan(rBaseW.stats.cooldown);
    expect(rAltW.stats.knockbackXY).toBeGreaterThan(rBaseW.stats.knockbackXY);

    // Kyoka Refractive Overheat adapts Prism Shift (SPACE) into Thermal Vent
    const kyAlt = resolveCharacterConfig('kyoka', {
      ...getDefaultLoadout('kyoka'),
      passive: 'refractive_overheat',
      ability2: 'prism_conduit',
    });
    expect(kyAlt.abilities[0].name).toBe('Thermal Vent');
    expect(kyAlt.abilities[1].id).toBe('prism_conduit');
    expect(kyAlt.abilities[1].cooldown).toBe(15);
    expect(kyAlt.abilities[1].params?.radius).toBe(250);
    const kyTree = resolveSkillTree('kyoka', {
      ...getDefaultLoadout('kyoka'),
      passive: 'refractive_overheat',
      ability2: 'prism_conduit',
    });
    expect(kyTree.branches.find((b) => b.slotLabel === 'PASSIVE')?.name).toBe('Refractive Overheat');
    expect(kyTree.branches.find((b) => b.slotLabel === 'E')?.name).toBe('Prism Conduit');
  });

  it('curves Gale Shuriken projectiles laterally based on Kensei strafing', () => {
    const world = new World();
    world.reset('kensei', { weapon: 'gale_shuriken' });
    const proj = world.acquireProjectile()!;
    proj.isShuriken = true;
    proj.curveFactor = 2.65;
    proj.angle = 0;
    proj.speed = 780;
    world.player.vx = 0;
    world.player.vy = 280;
    updateGaleShurikenCurve(world, proj, 0.1);
    expect(proj.angle).toBeGreaterThan(0.1);
  });

  it('spawns and replays a Shadow Echo wind-ghost every 3rd action with zero Momentum stat bonus', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kensei', { passive: 'shadow_echo' });
    expect(world.character.passive.maxSpeedBonus).toBe(0);
    expect(world.character.passive.maxAttackRateBonus).toBe(0);

    const e = world.acquireEnemy()!;
    e.active = true;
    e.state = 'alive';
    e.spawnDelay = 0;
    e.hp = 200;
    e.maxHp = 200;
    e.x = 60;
    e.y = 0;
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    world.spawnShadowEcho(0, 0, 0, 'ability1', 0.2);
    expect(world.shadowEchoes.some((g) => g.active)).toBe(true);
    updateShadowEchoes(world, 0.25, combat.damage, combat.weapons);
    expect(world.shadowEchoes.some((g) => g.active)).toBe(false);
    expect(e.hp).toBeLessThan(200);
  });

  it('triggers Spirit Rupture on the 3rd Spirit Repeater bolt hitting the same target', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('yumi', { weapon: 'spirit_repeater' });
    const e = world.acquireEnemy()!;
    e.active = true;
    e.state = 'alive';
    e.spawnDelay = 0;
    e.hp = 300;
    e.maxHp = 300;
    e.x = 50;
    e.y = 0;
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    handleSpiritRepeaterHit(world, e, combat.damage, combat.weapons);
    expect(e.repeaterBurstHits).toBe(1);
    handleSpiritRepeaterHit(world, e, combat.damage, combat.weapons);
    expect(e.repeaterBurstHits).toBe(2);
    handleSpiritRepeaterHit(world, e, combat.damage, combat.weapons);
    expect(e.repeaterBurstHits).toBe(0);
    expect(e.hp).toBeLessThan(300);
  });

  it('fires a Conduit-to-Conduit relay beam when two Prism Conduits are active', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kyoka', { ability2: 'prism_conduit' });
    world.plantPrismConduit(0, 0, 200, 10, 2, 0);
    world.plantPrismConduit(160, 0, 200, 10, 2, 0);

    const e = world.acquireEnemy()!;
    e.active = true;
    e.state = 'alive';
    e.spawnDelay = 0;
    e.hp = 200;
    e.maxHp = 200;
    e.x = 80;
    e.y = 0;
    world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);

    triggerPrismConduitProc(world, 20, 0, 10, 0x22d3ee, 25, combat.damage, combat.weapons);
    expect(e.hp).toBeLessThan(200);
  });

  it('runs Refractive Overheat continuously with thermal vent band-locking', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('kyoka', { passive: 'refractive_overheat' });
    world.phase = 'PLAYING';
    expect(world.player.thermalActive).toBe(true);
    world.player.thermalHeat = 82;
    world.player.thermalBand = 2;

    combat.abilities.triggerAbility(world, 0);
    expect(world.player.thermalHeat).toBeCloseTo(47, 0);
    expect(world.player.thermalBandLockTimer).toBeGreaterThan(2.5);
    expect(world.player.thermalBandLocked).toBe(2);
  });

  it('launches Raigo airborne on Afterburner Vault and slams enemies down for shield', () => {
    const world = new World();
    const combat = new CombatSystem();
    world.reset('raigo', { ability1: 'afterburner_vault' });
    world.phase = 'PLAYING';
    expect(combat.abilities.triggerAbility(world, 0)).toBe(true);
    expect(world.player.vaultActive).toBe(true);
    expect(world.player.dashArcHeight).toBeGreaterThan(150);
  });

  it('completely swaps the mutation pool when an alternate module is equipped', () => {
    const eligibleIds = (characterId: string, sel: Partial<Parameters<typeof getLoadoutOptionIds>[1]>) => {
      const ids = getLoadoutOptionIds(characterId, sel);
      const weaponId = resolveCharacterConfig(characterId, sel).weaponId;
      return MUTATIONS.filter((m) => isMutationEligible(m, [], weaponId, characterId, ids)).map((m) => m.id);
    };
    // For every swappable slot: the default module's mutations leave the pool
    // and the alternate module's mutations enter it.
    const swapCases: { char: string; alt: Record<string, string>; out: string[]; in: string[] }[] = [
      {
        char: 'kensei',
        alt: { weapon: 'gale_shuriken' },
        out: ['vacuum_cut', 'orbiting_edge', 'sky_juggler', 'pinball_edge', 'ink_brand', 'far_crescent'],
        in: ['shuriken_whirl', 'whiplash_reversal', 'slipknot_saw', 'zephyr_ricochet'],
      },
      {
        char: 'kensei',
        alt: { passive: 'shadow_echo' },
        out: ['slipstream_surge', 'blood_tempo', 'resonant_edge'],
        in: ['echo_severance', 'ghost_relay', 'spectral_haste'],
      },
      {
        char: 'yumi',
        alt: { weapon: 'spirit_repeater' },
        out: ['spirit_loom', 'skewer_volley', 'gravity_well', 'echo_archer', 'ricochet_fletching'],
        in: ['impale_detonator', 'hair_trigger', 'emerald_fang', 'triangulate'],
      },
      {
        char: 'yumi',
        alt: { ability1: 'backstep_fan' },
        out: ['triple_dawn', 'rapid_dawn', 'horizon_sweep', 'dawn_lance'],
        in: ['fan_frost', 'wire_anchor', 'fan_reload'],
      },
      {
        char: 'raigo',
        alt: { weapon: 'furnace_pilebunker' },
        out: [
          'wrecking_ball',
          'thermite_core',
          'reverse_thrust',
          'hangfire',
          'ricochet_maul',
          'hammer_throw',
          'slag_geyser',
          'parry_furnace',
        ],
        in: ['piston_chain', 'reverse_piston', 'thermite_spike', 'over_stroke'],
      },
      {
        char: 'raigo',
        alt: { ability1: 'afterburner_vault' },
        out: ['rocket_harpoon', 'tether_tow'],
        in: ['vault_ember_rain', 'meteor_grab', 'vault_bunker_slam'],
      },
      {
        char: 'kyoka',
        alt: { passive: 'refractive_overheat' },
        out: ['shatter_resonance', 'empty_chamber_gambit', 'prismatic_debt'],
        in: ['thermal_surge', 'cryo_sink', 'melting_barrel'],
      },
      {
        char: 'kyoka',
        alt: { ability2: 'prism_conduit' },
        out: ['prism_dome', 'mirror_orbit', 'kaleidoscope_gate'],
        in: ['resonant_leash', 'conduit_sustain', 'conduit_prism_burst'],
      },
    ];
    for (const c of swapCases) {
      const defPool = eligibleIds(c.char, getDefaultLoadout(c.char));
      const altPool = eligibleIds(c.char, { ...getDefaultLoadout(c.char), ...c.alt });
      for (const id of c.out) {
        expect(defPool, `${c.char} default pool should offer ${id}`).toContain(id);
        expect(altPool, `${c.char} alt pool must not offer swapped-out ${id}`).not.toContain(id);
      }
      for (const id of c.in) {
        expect(altPool, `${c.char} alt pool should offer ${id}`).toContain(id);
        expect(defPool, `${c.char} default pool must not offer alt ${id}`).not.toContain(id);
      }
    }
    // Untouched slots keep their mutations under an alternate elsewhere:
    // Starfall Volley (E, no alternate) mutations survive swapping ability1 to Backstep Fan.
    const yumiAlt = eligibleIds('yumi', { ...getDefaultLoadout('yumi'), ability1: 'backstep_fan' });
    expect(yumiAlt).toContain('frostfall_ring');
    expect(yumiAlt).toContain('still_eye'); // Keen Sight passive has no alternate
  });

  it('unlocks alternate-branch skill nodes through the tier gates', () => {
    const world = new World();
    world.reset('kensei', { weapon: 'gale_shuriken' });
    world.player.skillPoints = 10;
    expect(world.unlockSkill('gs_wpn_1')).toBe(true);
    expect(world.unlockSkill('gs_wpn_1')).toBe(true);
    // Tier 1 gate (1 branch point) counts the alternate branch's own ranks.
    expect(world.unlockSkill('gs_wpn_2a')).toBe(true);
    expect(world.unlockSkill('gs_wpn_2b')).toBe(true);
    // Tier 2 gate (3 branch points), then tier 3 gate (5) for the keystone.
    expect(world.unlockSkill('gs_wpn_3')).toBe(true);
    expect(world.unlockSkill('gs_wpn_key')).toBe(true);

    const yumi = new World();
    yumi.reset('yumi', { ability1: 'backstep_fan' });
    yumi.player.skillPoints = 5;
    expect(yumi.unlockSkill('bf_ab1_1')).toBe(true);
    expect(yumi.unlockSkill('bf_ab1_2a')).toBe(true);
  });

  it('keeps the exact 27 alternate mutations and runs key reworked mechanics', () => {
    const altMuts = MUTATIONS.filter((m) => !!m.loadoutOptionId);
    expect(altMuts.length).toBe(27);

    // Shatter-Quench (cryo_sink) cools Heat and restores shield on kill
    const ky = new World();
    ky.reset('kyoka', { passive: 'refractive_overheat' });
    ky.progression.addMutation('cryo_sink');
    ky.player.thermalHeat = 80;
    ky.player.shieldMax = 40;
    ky.player.shieldHp = 10;
    handleCryoSinkKill(ky);
    expect(ky.player.thermalHeat).toBe(70);
    expect(ky.player.shieldHp).toBe(14);

    // Orbit Catch (shuriken_whirl) latches shurikens passing close to Kensei
    const ke = new World();
    ke.reset('kensei', { weapon: 'gale_shuriken' });
    ke.progression.addMutation('shuriken_whirl');
    const sh = ke.acquireProjectile()!;
    sh.isShuriken = true;
    sh.maxLife = 1.0;
    sh.life = 0.6;
    sh.x = ke.player.x + 40;
    sh.y = ke.player.y;
    sh.speed = 780;
    sh.angle = 0;
    updateGaleShurikenCurve(ke, sh, 0.016);
    expect(sh.shurikenOrbitDone).toBe(true);
    expect(sh.shurikenOrbitTimer).toBeGreaterThan(0);

    // Newton's Cradle transfers momentum to the rear enemy
    const ra = new World();
    const combat = new CombatSystem();
    ra.reset('raigo', { weapon: 'furnace_pilebunker' });
    ra.progression.addMutation('piston_chain');
    const a = ra.acquireEnemy()!;
    a.active = true;
    a.state = 'alive';
    a.x = 0;
    a.y = 0;
    a.vx = 600;
    a.vy = 0;
    a.maulFlight = 0.5;
    a.radius = 20;
    a.hp = 200;
    a.maxHp = 200;
    const b = ra.acquireEnemy()!;
    b.active = true;
    b.state = 'alive';
    b.x = 30;
    b.y = 0;
    b.vx = 0;
    b.vy = 0;
    b.radius = 20;
    b.hp = 200;
    b.maxHp = 200;
    ra.spatialHash.rebuild(ra.enemies, ra.activeEnemyCount);
    updateAltWorldEntities(ra, 0.016, combat.damage, combat.weapons);
    expect(b.vx).toBeGreaterThan(700);
    expect(a.vx).toBeLessThan(100);

    // Resonant Leash reels the older Prism Conduit toward the newer one
    const pc = new World();
    pc.reset('kyoka', { ability2: 'prism_conduit' });
    pc.progression.addMutation('resonant_leash');
    pc.plantPrismConduit(0, 0, 250, 10, 2, 0);
    pc.plantPrismConduit(220, 0, 250, 10, 2, 0);
    updatePrismConduits(pc, 0.5, combat.damage, combat.weapons);
    expect(pc.prismConduits[0]!.x).toBeGreaterThan(30);
  });
});
