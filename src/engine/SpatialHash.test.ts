import { describe, expect, it } from 'vitest';
import { MAX_BLEED_STACKS, type Enemy } from '../data/types';
import { SpatialHash } from './SpatialHash';

function makeEnemy(id: number, x: number, y: number, radius = 15, state: Enemy['state'] = 'alive'): Enemy {
  return {
    id,
    active: true,
    archetypeId: 'swarmer',
    x,
    y,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    hp: 20,
    maxHp: 20,
    radius,
    speed: 150,
    damage: 8,
    xpValue: 2,
    displacementResist: 0,
    isElite: false,
    eliteModifier: 'none',
    eliteModifier2: 'none',
    hitFlashTimer: 0,
    state,
    deathTimer: 0,
    deathMaxTime: 0.65,
    deathKind: 'launch',
    deathSplitAngle: 0,
    hitRecoilTimer: 0,
    hitRecoilDirX: 0,
    hitRecoilDirY: 0,
    squash: 0,
    spawnPopTimer: 0,
    bounced: false,
    spinAngle: 0,
    spinSpeed: 0,
    facingX: 1,
    facingY: 0,
    stridePhase: 0,
    launchAoeDamage: 0,
    launchAoeRadius: 0,
    lastLaunchVz: 0,
    lastProcCoeff: 1,
    lastCritTier: 0,
    seismicChainDepth: 0,
    catalystCooldown: 0,
    bleedTimer: 0,
    bleedTickTimer: 0,
    bleedBaseDps: 0,
    bleedStackBonus: 0,
    bleedStacks: 0,
    bleedDurations: new Float32Array(MAX_BLEED_STACKS),
    burnTimer: 0,
    burnTickTimer: 0,
    burnDps: 0,
    burnStacks: 0,
    burnSpreadCooldown: 0,
    burnRefreshCooldown: 0,
    markedTimer: 0,
    markedJumps: 0,
    hangTimeTimer: 0,
    hangTimeArmed: false,
    hangTimeSlamming: false,
    ink: 0, airHits: 0, launched: false, webCd: 0, wireCd: 0,
    slowTimer: 0,
    slowStrength: 0,
    weakenTimer: 0,
    weakenStacks: 0,
    weakenPower: 0,
    vitalityTimer: 0,
    floatTime: 0,
    impulseTime: 0,
    stunTimer: 0,
    bountyTimer: 0,
    pinStacks: 0,
    pinTimer: 0,
    pinDamage: 0,
    aiTimer: 0,
    shotsLeft: 0,
    rallyTimer: 0,
    aiPhase: 'chase',
    attackIndex: 0,
    bossPhase: 0,
    modifierTimer: 0,
    modifierTimer2: 0,
    affixCounter: 0,
    enraged: false,
    summonedBy: 0,
    guardAngle: 0,
    aimX: 1,
    aimY: 0,
    spawnDelay: 0,
    lastHitByPlayer: false,
    wallSlamCooldown: 0,
    alpha: 1,
  };
}

describe('SpatialHash', () => {
  it('finds enemies inside radius across cell boundaries and excludes distant ones', () => {
    const hash = new SpatialHash();
    const enemies = [
      makeEnemy(1, 90, 90), // right beside 96u cell edge
      makeEnemy(2, 108, 102), // adjacent cell, within radius
      makeEnemy(3, 500, 500), // far away
      makeEnemy(4, 96, 96, 15, 'dying'), // excluded because dying
    ];

    hash.rebuild(enemies, enemies.length);

    const out: Enemy[] = new Array(16);
    const count = hash.queryRadius(96, 96, 40, out);
    const ids = out.slice(0, count).map((e) => e.id).sort((a, b) => a - b);

    expect(ids).toEqual([1, 2]);
  });

  it('includes large-radius enemies whose center sits in an adjacent cell', () => {
    const hash = new SpatialHash();
    const brute = makeEnemy(10, 145, 0, 35); // edge touches x = 110
    hash.rebuild([brute], 1);

    const out: Enemy[] = new Array(8);
    const count = hash.queryRadius(90, 0, 25, out); // distance is 55 <= 25 + 35
    expect(count).toBe(1);
    expect(out[0]?.id).toBe(10);
  });

  it('bounds separation to six actual overlaps without truncating combat queries', () => {
    const hash = new SpatialHash();
    const self = makeEnemy(1, 10, 10);
    const enemies = [self, makeEnemy(2, 10, 10), makeEnemy(3, 41, 10)];
    for (let i = 0; i < 9; i++) enemies.push(makeEnemy(4 + i, 12 + i, 10));
    hash.rebuild(enemies, enemies.length);
    const out: Enemy[] = [];
    expect(hash.queryRadius(10, 10, 16.5, out, self)).toBe(6);
    expect(out.map(e => e.id)).toEqual([4, 5, 6, 7, 8, 9]);
    expect(hash.queryRadius(10, 10, 16.5, out)).toBe(enemies.length);
  });

  it('returns nearest living enemy within maxRange and null beyond', () => {
    const hash = new SpatialHash();
    const enemies = [makeEnemy(1, 200, 0), makeEnemy(2, 85, 0), makeEnemy(3, -120, 0)];
    hash.rebuild(enemies, enemies.length);

    expect(hash.queryNearest(0, 0, 150)?.id).toBe(2);
    expect(hash.queryNearest(0, 0, 50)).toBeNull();
  });

  it('handles expanded outer arena boundary coordinates cleanly and clears between rebuilds', () => {
    const hash = new SpatialHash();
    const enemies = [makeEnemy(1, -2760, -2760), makeEnemy(2, 2760, 2760)];
    hash.rebuild(enemies, enemies.length);

    const out: Enemy[] = new Array(8);
    expect(hash.queryRadius(-2760, -2760, 20, out)).toBe(1);
    expect(out[0]?.id).toBe(1);
    expect(hash.queryRadius(2760, 2760, 20, out)).toBe(1);
    expect(out[0]?.id).toBe(2);

    // Clearing removes old entries
    hash.rebuild([], 0);
    expect(hash.queryRadius(-2760, -2760, 200, out)).toBe(0);
  });
});
