import { describe, expect, it } from 'vitest';
import {
  isMutationEligible,
  MAX_EQUIPPED_MUTATIONS,
  MUTATION_MAP,
  MUTATIONS,
  resolveWeaponStats,
  rollMutationChoices,
  type MutationHookContext,
} from './mutations';
import type { Enemy, PassiveParams, Projectile } from './types';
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

  it('enforces safe clamps on cooldown and area', () => {
    const extremeItems = [
      { id: 'quicksilver_charm', stacks: 50 },
      { id: 'broadened_seal', stacks: 50 },
    ];
    const stats = resolveWeaponStats(slashBase, [], extremeItems, {}, 1, 1, 0.2);
    expect(stats.cooldown).toBe(0.08);
    expect(stats.area).toBe(3.5);
  });

  it('filters incompatible mutations for both Kensei and Yumi', () => {
    expect(
      isMutationEligible(MUTATION_MAP.splitting_wave!, [{ id: 'orbiting_edge', stacks: 1 }], 'kinetic_slash'),
    ).toBe(false);
    expect(
      isMutationEligible(MUTATION_MAP.orbiting_edge!, [{ id: 'splitting_wave', stacks: 1 }], 'kinetic_slash'),
    ).toBe(false);
    expect(
      isMutationEligible(MUTATION_MAP.piercing_gale!, [{ id: 'ricochet_fletching', stacks: 1 }], 'spirit_bow'),
    ).toBe(false);
    expect(
      isMutationEligible(MUTATION_MAP.ricochet_fletching!, [{ id: 'piercing_gale', stacks: 1 }], 'spirit_bow'),
    ).toBe(false);

    for (let i = 0; i < 15; i++) {
      const bowChoices = rollMutationChoices([{ id: 'ricochet_fletching', stacks: 1 }], 'spirit_bow', 3);
      expect(bowChoices.some((c) => c.id === 'piercing_gale')).toBe(false);
      expect(bowChoices.some((c) => c.id === 'orbiting_edge')).toBe(false);
    }
  });

  it('caps distinct mutations at 4 per run while allowing infinite stacking on owned ones', () => {
    const ownedFour = [
      { id: 'piercing_gale', stacks: 2 },
      { id: 'volley_fan', stacks: 3 },
      { id: 'still_eye', stacks: 1 },
      { id: 'triple_dawn', stacks: 4 },
    ];
    expect(MAX_EQUIPPED_MUTATIONS).toBe(4);
    // New 5th mutation is blocked
    expect(isMutationEligible(MUTATION_MAP.ember_tips!, ownedFour, 'spirit_bow', 'yumi')).toBe(false);
    // Already-owned mutations remain infinitely eligible
    expect(isMutationEligible(MUTATION_MAP.piercing_gale!, ownedFour, 'spirit_bow', 'yumi')).toBe(true);
    expect(isMutationEligible(MUTATION_MAP.volley_fan!, [{ id: 'volley_fan', stacks: 50 }], 'spirit_bow', 'yumi')).toBe(true);

    const choices = rollMutationChoices(ownedFour, 'spirit_bow', 3, Math.random, 'yumi');
    expect(choices.length).toBe(3);
    expect(choices.every((c) => ownedFour.some((o) => o.id === c.id))).toBe(true);
    expect(choices.every((c) => c.infinite === true)).toBe(true);
  });

  it('scales cleanly at very high stacks with no downsides or non-finite values', () => {
    const bowStats = resolveWeaponStats(
      bowBase,
      [
        { id: 'piercing_gale', stacks: 50 },
        { id: 'ember_tips', stacks: 50 },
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
    expect(bowStats.cooldown).toBeGreaterThanOrEqual(0.08);
    expect(bowStats.cooldown).toBeLessThanOrEqual(0.25);
    expect(Number.isFinite(bowStats.damage)).toBe(true);
    expect(Number.isFinite(bowStats.projectileSpeed)).toBe(true);
    expect(MUTATIONS.every((m) => m.infinite === true)).toBe(true);
    expect(MUTATIONS.filter((m) => m.weaponId === 'kinetic_slash').length).toBe(11);
    expect(MUTATIONS.filter((m) => m.weaponId === 'spirit_bow').length).toBe(12);
    expect(MUTATIONS.filter((m) => m.category === 'passive').length).toBe(4);
    expect(MUTATIONS.filter((m) => m.category === 'ability').length).toBe(5);
    expect(MUTATIONS.filter((m) => !m.weaponId && !m.characterId).length).toBe(7);
  });

  it('reflects Kensei range/lifespan nerfs and Yumi slower single-target baseline', () => {
    expect(slashBase.range).toBeLessThanOrEqual(290);
    expect(slashBase.duration).toBeLessThanOrEqual(0.32);
    expect(bowBase.cooldown).toBeGreaterThanOrEqual(0.85);
    expect(bowBase.pierce).toBe(1);
  });
});

describe('Pruned generic mutation patterns', () => {
  const bowBase = getWeaponConfig('spirit_bow').stats;

  type Delayed = Parameters<MutationHookContext['spawnDelayedSlash']>[0];
  function makeCtx(over: Partial<MutationHookContext> = {}) {
    const calls = {
      delayed: [] as Delayed[],
      cross: 0,
      volley: [] as [number, number][],
      marked: [] as [Enemy, number][],
      slipstream: [] as number[],
      shockwaves: 0,
    };
    const ctx: MutationHookContext = {
      stacks: 1,
      attackCounter: 0,
      isCrit: false,
      damageDealt: 0,
      weaponDamage: 20,
      damageSource: 'projectile',
      killDepth: 0,
      spawnDelayedSlash: (o) => calls.delayed.push(o),
      spawnSplitChild: () => {},
      spawnVolleyArrow: (a, m) => calls.volley.push([a, m]),
      spawnEmberBurst: () => {},
      spawnFrostBurst: () => {},
      spawnCrossCut: () => {
        calls.cross++;
      },
      spawnPrismShard: () => {},
      applySlow: () => {},
      markEnemy: (e, d) => calls.marked.push([e, d]),
      emitVacuumPulse: () => {},
      triggerLightningStrikes: () => {},
      triggerShockwave: () => {
        calls.shockwaves++;
      },
      triggerAdrenaline: () => {},
      reduceAbilityCooldownRatio: () => {},
      grantSlipstream: (d) => calls.slipstream.push(d),
      healPlayer: () => {},
      tickSoulHeal: () => {},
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
    expect(MUTATION_MAP.echo_form!.onFire).toBeUndefined();
    expect(MUTATION_MAP.volley_fan!.onFire).toBeUndefined();
    expect(MUTATION_MAP.twin_cadence!.onFire).toBeUndefined();
  });

  it('Echo Form triggers on kills, not on an attack counter', () => {
    const def = MUTATION_MAP.echo_form!;
    const { ctx, calls } = makeCtx({ stacks: 2, attackCounter: 3 });
    def.onKill!(fakeProj(), fakeEnemy({ x: 120, y: 40 }), ctx);
    expect(calls.delayed).toHaveLength(1);
    expect(calls.delayed[0]!.x).toBe(120);
    expect(calls.delayed[0]!.damageMult).toBeCloseTo(0.66, 5);

    const echo = makeCtx({ stacks: 2 });
    def.onKill!(fakeProj({ isEcho: true }), fakeEnemy(), echo.ctx);
    expect(echo.calls.delayed).toHaveLength(0);
  });

  it('Cross Cut triggers on crits and airborne hits only', () => {
    const def = MUTATION_MAP.cross_cut!;
    const plain = makeCtx();
    def.onHit!(fakeProj(), fakeEnemy({ z: 0 }), plain.ctx);
    expect(plain.calls.cross).toBe(0);

    const crit = makeCtx({ isCrit: true });
    def.onHit!(fakeProj(), fakeEnemy({ z: 0 }), crit.ctx);
    expect(crit.calls.cross).toBe(1);

    const airborne = makeCtx();
    def.onHit!(fakeProj(), fakeEnemy({ z: 40 }), airborne.ctx);
    expect(airborne.calls.cross).toBe(1);
  });

  it('Volley Fan triggers when an arrow lands a kill', () => {
    const def = MUTATION_MAP.volley_fan!;
    const { ctx, calls } = makeCtx({ stacks: 2 });
    def.onKill!(fakeProj(), fakeEnemy(), ctx);
    expect(calls.volley).toHaveLength(4);

    const ability = makeCtx({ stacks: 2 });
    def.onKill!(fakeProj({ isAbility: true }), fakeEnemy(), ability.ctx);
    expect(ability.calls.volley).toHaveLength(0);
  });

  it('Echo Rhythm triggers on ability casts, not attacks', () => {
    const def = MUTATION_MAP.twin_cadence!;
    const { ctx, calls } = makeCtx({ playerFacingAngle: 1.2 });
    def.onAbilityCast!(1, ctx);
    expect(calls.delayed).toHaveLength(1);
    expect(calls.delayed[0]!.angle).toBe(1.2);
    expect(calls.shockwaves).toBe(1);
  });

  it('Piercing Gale ramps through pierces instead of granting flat stats', () => {
    const def = MUTATION_MAP.piercing_gale!;
    const stats = resolveWeaponStats(bowBase, [{ id: 'piercing_gale', stacks: 10 }]);
    expect(stats.pierce).toBe(bowBase.pierce);
    expect(stats.damage).toBe(bowBase.damage);
    expect(stats.projectileSpeed).toBe(bowBase.projectileSpeed);

    const proj = fakeProj({ pierceLeft: 1 });
    def.onFire!(proj, makeCtx().ctx);
    expect(proj.pierceLeft).toBeGreaterThanOrEqual(2);

    const beforeDamage = proj.damage;
    const beforeSpeed = Math.hypot(proj.vx, proj.vy);
    def.onHit!(proj, fakeEnemy(), makeCtx({ stacks: 3 }).ctx);
    expect(proj.damage).toBeGreaterThan(beforeDamage);
    expect(Math.hypot(proj.vx, proj.vy)).toBeGreaterThan(beforeSpeed);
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

  it('blocks incompatible beam conversions in either order', () => {
    expect(isMutationEligible(MUTATION_MAP.prism_beam!, [{id:'spirit_loom',stacks:1}], 'spirit_bow')).toBe(false);
    expect(isMutationEligible(MUTATION_MAP.spirit_loom!, [{id:'prism_beam',stacks:1}], 'spirit_bow')).toBe(false);
  });
});
