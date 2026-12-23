import { describe, expect, it } from 'vitest';
import {
  getNextMutationRollMode,
  isMutationEligible,
  MAX_EQUIPPED_MUTATIONS,
  MUTATION_MAP,
  MUTATIONS,
  rollMutationChoices,
  type MutationHookContext,
} from './mutations';
import { resolveWeaponStats } from './statResolution';
import type { AbilityParams, Enemy, PassiveParams, Projectile } from './types';
import { getWeaponConfig } from './weapons';

describe('Weapon mutations & decoupled stat resolution', () => {
  const slashBase = getWeaponConfig('kinetic_slash').stats;
  const bowBase = getWeaponConfig('spirit_bow').stats;

  it('applies flat bonuses before multipliers deterministically across items & skills', () => {
    const activeItems = [{ id: 'weighted_whetstone', stacks: 2 }];
    const stats = resolveWeaponStats(slashBase, [], activeItems, {});
    // weighted_whetstone adds +2 * stacks flat damage, then multiplies by (1 + 0.2 * stacks)
    const expected = (slashBase.damage + 4) * (1 + 0.4);
    expect(stats.damage).toBeCloseTo(expected, 5);
  });

  it('enforces safe clamps on cooldown and area, overflowing into speed and pierce', () => {
    const extremeItems = [
      { id: 'quicksilver_charm', stacks: 50 },
      { id: 'broadened_seal', stacks: 50 },
    ];
    const stats = resolveWeaponStats(slashBase, [], extremeItems, {}, 1, 1, 0.2);
    // Quicksilver attack-rate contribution caps at +120% (cooldown 0.5 / 2.2 / passive 2);
    // the overflow converts to projectile speed instead of pinning at the 0.1 floor.
    expect(stats.cooldown).toBeCloseTo(slashBase.cooldown / 2.2 / 2, 5);
    expect(stats.projectileSpeed).toBeGreaterThan(slashBase.projectileSpeed * 3);
    expect(stats.area).toBe(3.5);
    // Broadened overflow past the area cap converts to pierce, which then hits its own 40 clamp.
    expect(stats.pierce).toBe(40);
  });

  it('filters incompatible mutations for both Kensei and Yumi', () => {
    expect(isMutationEligible(MUTATION_MAP.pinball_edge!, [{ id: 'orbiting_edge', stacks: 1 }], 'kinetic_slash')).toBe(
      false,
    );
    expect(isMutationEligible(MUTATION_MAP.orbiting_edge!, [{ id: 'pinball_edge', stacks: 1 }], 'kinetic_slash')).toBe(
      false,
    );
    expect(
      isMutationEligible(
        MUTATION_MAP.stillwater_step!,
        [{ id: 'sky_step_vault', stacks: 1 }],
        'kinetic_slash',
        'kensei',
      ),
    ).toBe(false);
    expect(
      isMutationEligible(
        MUTATION_MAP.sky_step_vault!,
        [{ id: 'stillwater_step', stacks: 1 }],
        'kinetic_slash',
        'kensei',
      ),
    ).toBe(false);
    expect(
      isMutationEligible(
        MUTATION_MAP.anchored_cyclone!,
        [{ id: 'rolling_squall', stacks: 1 }],
        'kinetic_slash',
        'kensei',
      ),
    ).toBe(false);
    expect(
      isMutationEligible(
        MUTATION_MAP.rolling_squall!,
        [{ id: 'anchored_cyclone', stacks: 1 }],
        'kinetic_slash',
        'kensei',
      ),
    ).toBe(false);
    expect(
      isMutationEligible(MUTATION_MAP.gravity_well!, [{ id: 'ricochet_fletching', stacks: 1 }], 'spirit_bow'),
    ).toBe(false);
    expect(
      isMutationEligible(MUTATION_MAP.ricochet_fletching!, [{ id: 'gravity_well', stacks: 1 }], 'spirit_bow'),
    ).toBe(false);

    for (let i = 0; i < 15; i++) {
      const bowChoices = rollMutationChoices([{ id: 'ricochet_fletching', stacks: 1 }], 'spirit_bow', 3);
      expect(bowChoices.some((c) => c.id === 'gravity_well')).toBe(false);
      expect(bowChoices.some((c) => c.id === 'orbiting_edge')).toBe(false);
    }
  });

  it('Boomerang Arc conflicts with orbit/well/loom and never rolls for the maul', () => {
    expect(isMutationEligible(MUTATION_MAP.boomerang_arc!, [], 'thruster_maul', 'raigo')).toBe(false);
    expect(isMutationEligible(MUTATION_MAP.boomerang_arc!, [], 'kinetic_slash', 'kensei')).toBe(true);
    expect(isMutationEligible(MUTATION_MAP.boomerang_arc!, [{ id: 'orbiting_edge', stacks: 1 }], 'kinetic_slash')).toBe(
      false,
    );
    expect(isMutationEligible(MUTATION_MAP.orbiting_edge!, [{ id: 'boomerang_arc', stacks: 1 }], 'kinetic_slash')).toBe(
      false,
    );
    expect(
      isMutationEligible(MUTATION_MAP.boomerang_arc!, [{ id: 'gravity_well', stacks: 1 }], 'spirit_bow', 'yumi'),
    ).toBe(false);
    expect(
      isMutationEligible(MUTATION_MAP.gravity_well!, [{ id: 'boomerang_arc', stacks: 1 }], 'spirit_bow', 'yumi'),
    ).toBe(false);
    expect(
      isMutationEligible(MUTATION_MAP.boomerang_arc!, [{ id: 'spirit_loom', stacks: 1 }], 'spirit_bow', 'yumi'),
    ).toBe(false);
    expect(
      isMutationEligible(MUTATION_MAP.spirit_loom!, [{ id: 'boomerang_arc', stacks: 1 }], 'spirit_bow', 'yumi'),
    ).toBe(false);
  });

  it('caps distinct mutations at 5 per run while allowing infinite stacking on owned ones', () => {
    const ownedFive = [
      { id: 'ricochet_fletching', stacks: 2 },
      { id: 'echo_archer', stacks: 3 },
      { id: 'still_eye', stacks: 1 },
      { id: 'triple_dawn', stacks: 4 },
      { id: 'mark_of_ruin', stacks: 1 },
    ];
    expect(MAX_EQUIPPED_MUTATIONS).toBe(5);
    // A new mutation is still eligible at 4 distinct, blocked at 5.
    expect(isMutationEligible(MUTATION_MAP.skewer_volley!, ownedFive.slice(0, 4), 'spirit_bow', 'yumi')).toBe(true);
    expect(isMutationEligible(MUTATION_MAP.skewer_volley!, ownedFive, 'spirit_bow', 'yumi')).toBe(false);
    // Already-owned mutations remain infinitely eligible
    expect(isMutationEligible(MUTATION_MAP.ricochet_fletching!, ownedFive, 'spirit_bow', 'yumi')).toBe(true);
    expect(
      isMutationEligible(MUTATION_MAP.gravity_well!, [{ id: 'gravity_well', stacks: 50 }], 'spirit_bow', 'yumi'),
    ).toBe(true);

    const choices = rollMutationChoices(ownedFive, 'spirit_bow', 3, Math.random, 'yumi');
    expect(choices.length).toBe(3);
    expect(choices.every((c) => ownedFive.some((o) => o.id === c.id))).toBe(true);
    expect(choices.every((c) => c.infinite === true)).toBe(true);
  });

  it('scales cleanly at very high stacks with no downsides or non-finite values', () => {
    const bowStats = resolveWeaponStats(
      bowBase,
      [
        { id: 'gravity_well', stacks: 50 },
        { id: 'ricochet_fletching', stacks: 50 },
        { id: 'frenzy_tempo', stacks: 50 },
      ],
      [
        { id: 'weighted_whetstone', stacks: 20 },
        { id: 'quicksilver_charm', stacks: 50 },
      ],
      { y_wpn_1: 1, y_wpn_3: 2 },
    );
    expect(bowStats.projectileCount).toBe(bowBase.projectileCount + 1);
    expect(bowStats.damage).toBeGreaterThan(bowBase.damage * 10);
    expect(bowStats.cooldown).toBeGreaterThanOrEqual(0.1);
    // Gravity Well's attack-speed penalty heals to -20% and Quicksilver overflows to speed,
    // so the cooldown settles higher than the old uncapped-stacking floor.
    expect(bowStats.cooldown).toBeLessThanOrEqual(0.6);
    expect(bowStats.projectileSpeed).toBeGreaterThan(bowBase.projectileSpeed);
    expect(Number.isFinite(bowStats.damage)).toBe(true);
    expect(Number.isFinite(bowStats.projectileSpeed)).toBe(true);
    expect(MUTATIONS.every((m) => m.infinite === true)).toBe(true);
    expect(MUTATIONS.filter((m) => m.weaponId === 'kinetic_slash').length).toBe(6);
    expect(MUTATIONS.filter((m) => m.weaponId === 'spirit_bow').length).toBe(5);
    // Raigo runs 8 focused, behavior-changing weapon mutations + 6 kit mutations.
    const defaultMuts = MUTATIONS.filter((m) => !m.loadoutOptionId);
    expect(defaultMuts.filter((m) => m.weaponId === 'thruster_maul').length).toBe(8);
    expect(defaultMuts.filter((m) => m.weaponId === 'prism_lock_rifle').length).toBe(6);
    expect(defaultMuts.filter((m) => m.category === 'passive').length).toBe(11);
    expect(defaultMuts.filter((m) => m.category === 'ability').length).toBe(23);
    expect(defaultMuts.filter((m) => !m.weaponId && !m.characterId).length).toBe(10);
    // Kensei, Yumi, and Kyoka each have 15 character-exclusive default mutations;
    // Raigo has 14 (8 weapon + 2 passive + 4 ability).
    const exclusive = (weaponId: string, characterId: string) =>
      defaultMuts.filter((m) => m.weaponId === weaponId || m.characterId === characterId).length;
    expect(exclusive('kinetic_slash', 'kensei')).toBe(15);
    expect(exclusive('kinetic_slash', 'kensei')).toBe(exclusive('spirit_bow', 'yumi'));
    expect(exclusive('prism_lock_rifle', 'kyoka')).toBe(15);
    expect(exclusive('thruster_maul', 'raigo')).toBe(14);
  });

  it('reflects Kensei range/lifespan nerfs and Yumi slower single-target baseline', () => {
    expect(slashBase.range).toBeLessThanOrEqual(290);
    expect(slashBase.duration).toBeLessThanOrEqual(0.32);
    expect(bowBase.cooldown).toBeGreaterThanOrEqual(0.85);
    expect(bowBase.pierce).toBe(1);
  });

  it('Far Crescent applies its trade-off only while owned, and only to Kinetic Slash', () => {
    const owned = resolveWeaponStats(slashBase, [{ id: 'far_crescent', stacks: 1 }]);
    // Base attack speed reduced by 0.15 (15%): 2.0/s -> 1.7/s (0.5s -> ~0.588s cooldown).
    expect(owned.cooldown).toBeCloseTo(slashBase.cooldown / 0.85, 5);
    expect(1 / owned.cooldown).toBeCloseTo(1.7, 5);
    expect(owned.range).toBeCloseTo(slashBase.range * 1.5, 5);
    // Finite lifespan tripled: 0.3s -> 0.9s (still expires, never infinite).
    expect(owned.duration).toBeCloseTo(slashBase.duration * 3, 5);
    expect(Number.isFinite(owned.duration)).toBe(true);
    expect(owned.damage).toBe(slashBase.damage);

    // Extra ranks heal the trade-off and extend reach/lifespan: -15% -> -11% attack speed,
    // range 1.5x -> 1.65x, duration 3x -> 3.3x, damage 1.2x at rank 3.
    const ranked = resolveWeaponStats(slashBase, [{ id: 'far_crescent', stacks: 3 }]);
    expect(ranked.damage).toBeCloseTo(slashBase.damage * 1.2, 5);
    expect(ranked.cooldown).toBeCloseTo(slashBase.cooldown / 0.89, 5);
    expect(ranked.range).toBeCloseTo(slashBase.range * 1.65, 5);
    expect(ranked.duration).toBeCloseTo(slashBase.duration * 3.3, 5);

    expect(isMutationEligible(MUTATION_MAP.far_crescent!, [], 'spirit_bow')).toBe(false);
    expect(isMutationEligible(MUTATION_MAP.far_crescent!, [], 'kinetic_slash')).toBe(true);
  });

  it('Razor Tether trades 50% attack speed and 20% base damage for its orbit, scaling +10% damage per extra rank', () => {
    // Rank 1: attack speed halved (cooldown doubled: 0.5s -> 1.0s) and damage cut to 80% of base.
    const base = resolveWeaponStats(slashBase, [{ id: 'orbiting_edge', stacks: 1 }]);
    expect(base.cooldown).toBeCloseTo(slashBase.cooldown / 0.5, 5);
    expect(base.damage).toBeCloseTo(slashBase.damage * 0.8, 5);

    // Extra ranks keep the attack-speed trade-off and add +10% damage each on the reduced base:
    // rank 4 = 0.8 * 1.3 = 1.04x base damage at the same doubled cooldown.
    const ranked = resolveWeaponStats(slashBase, [{ id: 'orbiting_edge', stacks: 4 }]);
    expect(ranked.cooldown).toBeCloseTo(slashBase.cooldown / 0.5, 5);
    expect(ranked.damage).toBeCloseTo(slashBase.damage * 0.8 * 1.3, 5);
  });

  it('ability reshapes scale their shape, not just damage, with stacks', () => {
    const params = {
      damageMult: 1,
      squallSpeed: 225,
      squallLife: 2.8,
      squallRadiusBonus: 0,
      haloRadius: 220,
      haloDuration: 4.5,
      haloTickInterval: 0.22,
      haloNodeCount: 2,
      beamArcRad: 1.30899694,
      beamRange: 540,
      beamDuration: 0.34,
    } as unknown as AbilityParams;
    MUTATION_MAP.rolling_squall!.modifyAbility!('tempest_draw', params, 5);
    expect(params.squallSpeed).toBe(285);
    expect(params.squallLife).toBeCloseTo(4.0, 5);
    expect(params.squallRadiusBonus).toBe(40);
    expect(params.damageMult).toBeCloseTo(1.5, 5);

    MUTATION_MAP.orbital_halo!.modifyAbility!('starfall_volley', params, 5);
    expect(params.haloRadius).toBe(268);
    expect(params.haloDuration).toBeCloseTo(6.5, 5);
    expect(params.haloNodeCount).toBe(6);
    expect(params.haloTickInterval).toBeCloseTo(0.18, 5);
  });

  it('Cracked Lens stacks crit chance past 100% into higher tiers instead of going dead', () => {
    const stats = resolveWeaponStats(slashBase, [], [{ id: 'cracked_lens', stacks: 30 }]);
    // 0.1 base + 30*0.05 = 1.6 total chance (tier 1 guaranteed, 60% at tier 2).
    // Crit mult would be 2.0 + 30*0.2 = 8.0, still clamped to the 5.0 stat cap;
    // the chance itself is never capped, so tiers keep scaling.
    expect(stats.critChance).toBeCloseTo(1.6, 5);
    expect(stats.critMultiplier).toBeCloseTo(5, 5);
  });
});

describe('Pruned generic mutation patterns', () => {
  const bowBase = getWeaponConfig('spirit_bow').stats;

  type Delayed = Parameters<MutationHookContext['spawnDelayedSlash']>[0];
  function makeCtx(over: Partial<MutationHookContext> = {}) {
    const calls = {
      delayed: [] as Delayed[],
      marked: [] as [Enemy, number][],
      slipstream: [] as number[],
      shockwaves: 0,
    };
    const ctx: MutationHookContext = {
      stacks: 1,
      attackCounter: 0,
      isCrit: false,
      critTier: 0,
      procCoeff: 1,
      procCritTier: 0,
      damageDealt: 0,
      weaponDamage: 20,
      damageSource: 'projectile',
      killDepth: 0,
      overkillDamage: 0,
      hitDirX: 1,
      hitDirY: 0,
      spawnDelayedSlash: (o) => calls.delayed.push(o),
      spawnEmberBurst: () => {},
      spawnFrostBurst: () => {},
      spawnPrismShard: () => {},
      spawnOverkillBolt: () => {},
      applySlow: () => {},
      applyBurn: () => {},
      markEnemy: (e, d) => calls.marked.push([e, d]),
      bounceMark: () => {},
      emitVacuumPulse: () => {},
      triggerShockwave: () => {
        calls.shockwaves++;
      },
      triggerAdrenaline: () => {},
      reduceAbilityCooldownRatio: () => {},
      grantSlipstream: (d) => calls.slipstream.push(d),
      healPlayer: () => {},
      interruptAttack: () => {},
      pulse: () => {},
      tickTimer: () => false,
      isOverdrive: false,
      isStandingStill: false,
      playerX: 0,
      playerY: 0,
      playerVx: 0,
      playerVy: 0,
      playerFacingAngle: 0,
      isDashing: false,
      ...over,
    };
    return { ctx, calls };
  }

  function fakeProj(over: Record<string, unknown> = {}): Projectile {
    return {
      x: 0,
      y: 0,
      z: 26,
      startX: 0,
      startY: 0,
      vx: 1060,
      vy: 0,
      angle: 0,
      baseAngle: 0,
      speed: 1060,
      damage: 25,
      pierceLeft: 1,
      isEcho: false,
      isSplitChild: false,
      isAbility: false,
      hasSplit: false,
      orbitActive: true,
      orbitAngle: 0,
      orbitRadius: 58,
      orbitSpeed: 10,
      orbitRadialSpeed: 140,
      swingIndex: 0,
      attackId: 0,
      tags: [],
      ...over,
    } as unknown as Projectile;
  }

  function fakeEnemy(over: Record<string, unknown> = {}): Enemy {
    return { id: 1, x: 100, y: 0, z: 0, hp: 100, maxHp: 100, ...over } as unknown as Enemy;
  }

  it('cuts pure-stat-only mutations from the pool (filler tuners live in items/skill minors)', () => {
    expect(MUTATION_MAP.razor_arc).toBeUndefined();
    expect(MUTATION_MAP.siege_arrow).toBeUndefined();
    expect(MUTATION_MAP.aftershock_dash).toBeUndefined();
  });

  it('has no attack-counter cadence mutations; cadence belongs to the skill tree', () => {
    const cadence = /every\s+\d+(?:st|nd|rd|th)\s+(?:slash|shot|attack)/i;
    for (const def of MUTATIONS) {
      expect(def.description, def.id).not.toMatch(cadence);
    }
    expect(MUTATION_MAP.twin_cadence!.onFire).toBeUndefined();
  });

  it('Echo Rhythm triggers on ability casts, not attacks', () => {
    const def = MUTATION_MAP.twin_cadence!;
    const { ctx, calls } = makeCtx({ playerFacingAngle: 1.2 });
    def.onAbilityCast!(1, ctx);
    expect(calls.delayed).toHaveLength(1);
    expect(calls.delayed[0]!.angle).toBe(1.2);
    expect(calls.shockwaves).toBe(1);
  });

  it('Adrenaline Surge grants no permanent stats; its surge is cast/hurt-triggered', () => {
    const stats = resolveWeaponStats(bowBase, [{ id: 'frenzy_tempo', stacks: 10 }]);
    expect(stats.cooldown).toBe(bowBase.cooldown);
    expect(stats.moveSpeedMult).toBe(bowBase.moveSpeedMult);
  });

  it('Blood Tempo drops flat attack rate and rewards Flow kills with slipstream', () => {
    const def = MUTATION_MAP.blood_tempo!;
    const params = { maxAttackRateBonus: 0.4, overdriveSustainDuration: 0 } as unknown as PassiveParams;
    def.modifyPassive!(params, 4);
    expect(params.maxAttackRateBonus).toBe(0.4);
    expect(params.overdriveSustainDuration).toBeGreaterThan(0);

    const flowing = makeCtx({ isOverdrive: true, stacks: 2 });
    def.onKill!(null, fakeEnemy(), flowing.ctx);
    expect(flowing.calls.slipstream).toHaveLength(1);

    const grounded = makeCtx({ isOverdrive: false, stacks: 2 });
    def.onKill!(null, fakeEnemy(), grounded.ctx);
    expect(grounded.calls.slipstream).toHaveLength(0);
  });

  it('Still Eye empowers shots loosed while planted and sustains Focus', () => {
    const def = MUTATION_MAP.still_eye!;
    const params = {
      standStillFocusRate: 0,
      overdriveDamageBonus: 0,
      overdriveSustainDuration: 0,
    } as unknown as PassiveParams;
    def.modifyPassive!(params, 2);
    expect(params.standStillFocusRate).toBeCloseTo(0.4);
    expect(params.overdriveDamageBonus).toBeCloseTo(0.4);
    expect(params.overdriveSustainDuration).toBeGreaterThan(0);

    const planted = makeCtx({ isStandingStill: true, stacks: 2 });
    const proj = fakeProj();
    def.onFire!(proj, planted.ctx);
    expect(proj.damage).toBeCloseTo(25 * 1.5);

    const moving = makeCtx({ isStandingStill: false, stacks: 2 });
    const proj2 = fakeProj();
    def.onFire!(proj2, moving.ctx);
    expect(proj2.damage).toBe(25);
  });

  it("Hunter's Sight marks longshots instead of granting flat crit stats", () => {
    const def = MUTATION_MAP.hunters_mark!;
    expect(def.modifyPassive).toBeUndefined();
    expect(def.modifyStatsFlat).toBeUndefined();
    expect(def.modifyStatsMult).toBeUndefined();

    const near = makeCtx();
    def.onHit!(fakeProj(), fakeEnemy({ x: 50 }), near.ctx);
    expect(near.calls.marked).toHaveLength(0);

    const far = makeCtx({ stacks: 2 });
    def.onHit!(fakeProj(), fakeEnemy({ x: 300 }), far.ctx);
    expect(far.calls.marked).toHaveLength(1);
  });

  it('Resonant Edge rings out only on weapon-slash critical hits', () => {
    const def = MUTATION_MAP.resonant_edge!;
    expect(def.modifyPassive).toBeUndefined();
    expect(def.modifyStatsFlat).toBeUndefined();
    expect(def.modifyStatsMult).toBeUndefined();

    const plain = makeCtx({ isCrit: false, critTier: 0 });
    def.onHit!(fakeProj(), fakeEnemy(), plain.ctx);
    expect(plain.calls.shockwaves).toBe(0);

    const crit = makeCtx({ isCrit: true, critTier: 1 });
    def.onHit!(fakeProj(), fakeEnemy(), crit.ctx);
    expect(crit.calls.shockwaves).toBe(1);

    const abilityCrit = makeCtx({ isCrit: true, critTier: 1 });
    def.onHit!(fakeProj({ isAbility: true }), fakeEnemy(), abilityCrit.ctx);
    expect(abilityCrit.calls.shockwaves).toBe(0);
  });

  it('alternates new mutation slots and rank-ups once 3 mutations are owned', () => {
    expect(getNextMutationRollMode(0, false)).toBe('new');
    expect(getNextMutationRollMode(1, true)).toBe('new');
    expect(getNextMutationRollMode(2, true)).toBe('new');
    expect(getNextMutationRollMode(3, true)).toBe('upgrade');
    expect(getNextMutationRollMode(3, false)).toBe('new');
    expect(getNextMutationRollMode(4, true)).toBe('upgrade');
    expect(getNextMutationRollMode(4, false)).toBe('new');
    expect(getNextMutationRollMode(5, true)).toBe('upgrade');
    expect(getNextMutationRollMode(5, false)).toBe('upgrade');

    const ownedThree = [
      { id: 'ricochet_fletching', stacks: 1 },
      { id: 'echo_archer', stacks: 1 },
      { id: 'still_eye', stacks: 1 },
    ];
    const newChoices = rollMutationChoices(ownedThree, 'spirit_bow', 3, Math.random, 'yumi', 'new');
    expect(newChoices).toHaveLength(3);
    expect(newChoices.every((c) => c.stacks === 0)).toBe(true);

    const upgradeChoices = rollMutationChoices(ownedThree, 'spirit_bow', 3, Math.random, 'yumi', 'upgrade');
    expect(upgradeChoices).toHaveLength(3);
    expect(upgradeChoices.every((c) => c.stacks > 0)).toBe(true);
  });
});
