import { describe, expect, it } from 'vitest';
import { BOSS_LIST, ENEMY_ARCHETYPES, GREATER_ELITE_MIN_MINUTES, rollEliteAffixes } from '../../data/enemies';
import type { Enemy } from '../../data/types';
import { PhysicsSystem } from '../PhysicsSystem';
import { WaveDirector } from '../WaveDirector';
import { World } from '../world/World';
import { CombatSystem } from './CombatSystem';
import { RALLY_DAMAGE_MULT, RALLY_HASTE_MULT, outgoingDamage } from './StatusEffectSystem';

function setup() {
  const world = new World();
  world.reset('kensei');
  world.phase = 'PLAYING';
  const waves = new WaveDirector();
  const combat = new CombatSystem();
  const physics = new PhysicsSystem();
  const spawn = (
    kind: keyof typeof ENEMY_ARCHETYPES,
    x: number,
    y: number,
    modifier: Parameters<WaveDirector['spawnEnemy']>[4] = 'none',
    modifier2: Parameters<WaveDirector['spawnEnemy']>[6] = 'none',
  ) => waves.spawnEnemy(world, ENEMY_ARCHETYPES[kind], x, y, modifier, 0, modifier2)!;
  const events: string[] = [];
  const tick = (frames: number, move = false, dt = 1 / 60) => {
    for (let i = 0; i < frames; i++) {
      if (move) {
        world.spatialHash.rebuild(world.enemies, world.activeEnemyCount);
        physics.updateEnemies(world, dt, {});
      }
      combat.updateEnemyAttacksAndTelegraphs(world, dt);
      world.events.drain((ev) => events.push(ev.type));
    }
  };
  return { world, waves, combat, physics, spawn, tick, events, player: world.player };
}

function hitElite(world: World, combat: CombatSystem, target: Enemy, dirX: number, baseDamage = 20) {
  return combat.damage.applyDamage(world, {
    source: 'ability',
    target,
    baseDamage,
    dirX,
    dirY: 0,
    fromPlayer: true,
    canCrit: false,
    applyTargetModifiers: true,
    applySourceModifiers: false,
    triggerOnHitHooks: false,
    triggerOnKillHooks: false,
    triggerPassiveHit: false,
    showDamageNumber: false,
  }).finalDamage;
}

describe('Enemy roster buffs', () => {
  it('Acolyte fires a two-orb fan instead of a single slow bolt', () => {
    const { world, spawn, tick } = setup();
    const acolyte = spawn('acolyte', 420, 0);
    acolyte.aiTimer = 0;
    tick(1);
    tick(45);
    expect(world.activeEnemyProjectileCount).toBe(2);
    expect(world.enemyProjectiles[0]!.vy * world.enemyProjectiles[1]!.vy).toBeLessThan(0);
  });

  it('Brute slam spawns a delayed wider aftershock ring', () => {
    const { world, spawn, tick } = setup();
    const brute = spawn('brute', 140, 0);
    brute.aiTimer = 0;
    tick(1);
    tick(54);
    const aftershock = world.telegraphs.find(
      (tg) => tg.active && tg.kind === 'enemy_hazard' && tg.radius === 174,
    );
    expect(aftershock).toBeDefined();
    expect(aftershock!.damage).toBe(Math.round(brute.damage * 0.7));
  });

  it('hasted Brute cannot slam before its warning telegraph finishes', () => {
    const { spawn, tick, events } = setup();
    const brute = spawn('brute', 140, 0);
    brute.aiTimer = 0;
    brute.rallyTimer = 5; // rally haste would compress an unprotected windup to 0.86 / 1.35s
    tick(1); // enters windup and spawns the brute_slam telegraph (duration = windup)
    expect(brute.aiPhase).toBe('windup');
    let frames = 0;
    while (!events.includes('brute_slam') && frames < 120) {
      tick(1);
      frames++;
    }
    expect(events).toContain('brute_slam');
    // Slam impact must wait for the full 0.86s warning (~52 frames at 60fps),
    // not the hasted 0.64s (~38 frames) the rally timer alone would produce.
    expect(frames).toBeGreaterThanOrEqual(50);
  });

  it('hasted boss hazards stay in windup until their telegraphs land', () => {
    const { world, waves, tick, events } = setup();
    const boss = waves.spawnEnemy(world, BOSS_LIST[0]!, 300, 0, 'none')!;
    boss.bossPhase = 1; // Fault Line: hazard attack, windup 1.02s
    boss.attackIndex = 0;
    boss.aiTimer = 0;
    boss.rallyTimer = 5;
    tick(1);
    expect(boss.aiPhase).toBe('windup');
    // 48 frames = 0.8s: past the hasted windup (1.02 / 1.35 = 0.76s) but inside the warning.
    tick(48);
    expect(boss.aiPhase).toBe('windup');
    let guard = 0;
    while (!events.includes('enemy_hazard') && guard++ < 60) tick(1);
    expect(events).toContain('enemy_hazard');
  });

  it('Pouncer tracks the player briefly after takeoff before committing', () => {
    const { enemy, player, tick } = (() => {
      const s = setup();
      const enemy = s.spawn('pouncer', 260, 0);
      enemy.aiTimer = 0;
      s.tick(1);
      while (enemy.aiPhase !== 'action') s.tick(1);
      return { ...s, enemy };
    })();
    player.y = 140;
    tick(3);
    expect(enemy.vy).toBeGreaterThan(15);
  });

  it('War Drummer rallies skirmishers too and buffs their damage and attack tempo', () => {
    const { spawn, tick, events } = setup();
    const drummer = spawn('drummer', 220, 0);
    const ally = spawn('fanweaver', 150, 0);
    ally.aiTimer = 0;
    drummer.aiTimer = 0;
    tick(1);
    tick(40);
    expect(ally.rallyTimer).toBeGreaterThan(1);
    expect(events).toContain('war_beat');
    const baseDamage = ally.damage;
    expect(outgoingDamage(ally)).toBeCloseTo(baseDamage * RALLY_DAMAGE_MULT, 4);
    // Windup timer drains faster while rallied.
    ally.aiPhase = 'windup';
    ally.aiTimer = 1;
    ally.attackIndex = 0;
    ally.shotsLeft = 0;
    const before = ally.aiTimer;
    tick(1);
    expect(before - ally.aiTimer).toBeCloseTo((1 / 60) * RALLY_HASTE_MULT, 5);
  });
});

describe('New specialist enemies', () => {
  it('Summoner opens portals for minions, mixes strikers, and respects its living cap', () => {
    const { world, spawn, tick, events } = setup();
    const summoner = spawn('summoner', 420, 0);
    summoner.aiTimer = 0;
    tick(1);
    tick(65);
    const firstWave = world.enemies.filter((e) => e.active && e.state === 'alive' && e.summonedBy === summoner.id);
    expect(firstWave.length).toBe(3);
    expect(events).toContain('summon_cast');
    expect(events).toContain('summon_spawn');
    // Let several more casts play out; cap must hold and alternate casts mix in a Striker.
    tick(60 * 9);
    const living = world.enemies.filter((e) => e.active && e.state === 'alive' && e.summonedBy === summoner.id);
    expect(living.length).toBeLessThanOrEqual(6);
    expect(living.length).toBeGreaterThanOrEqual(3);
    expect(living.some((e) => e.archetypeId === 'striker')).toBe(true);
  });

  it('Summoner minions materialize on the summonRadius ring at the previewed portal angles', () => {
    const { world, spawn, tick } = setup();
    const summoner = spawn('summoner', 420, 0);
    summoner.aiTimer = 0;
    tick(1); // windup begins; the rig previews portals from summonSpawnOffset
    expect(summoner.aiPhase).toBe('windup');
    const castX = summoner.x;
    const castY = summoner.y;
    const attackIndex = summoner.attackIndex;
    tick(65); // windup (1.05s) elapses and portals open
    const wave = world.enemies.filter((e) => e.active && e.state === 'alive' && e.summonedBy === summoner.id);
    expect(wave).toHaveLength(3);
    // Every portal sits exactly summonRadius (95) from the Summoner, spaced a
    // third of a turn apart starting at id*0.83 + attackIndex*1.1 — the same
    // points the StickmanRig windup glyphs are drawn on.
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + summoner.id * 0.83 + attackIndex * 1.1;
      const ex = castX + Math.cos(ang) * 95;
      const ey = castY + Math.sin(ang) * 95;
      const match = wave.find((m) => Math.hypot(m.x - ex, m.y - ey) < 1);
      expect(match, `portal ${i} at (${ex.toFixed(1)}, ${ey.toFixed(1)})`).toBeDefined();
    }
    for (const m of wave) {
      expect(Math.hypot(m.x - castX, m.y - castY)).toBeCloseTo(95, 5);
    }
  });

  it('Nullifier plants a null field that suppresses cooldown and movement, then collapses on death', () => {
    const { world, spawn, tick, events, physics } = setup();
    const nullifier = spawn('nullifier', 420, 0);
    nullifier.aiTimer = 0;
    tick(1);
    tick(52);
    const field = world.telegraphs.find((tg) => tg.active && tg.kind === 'null_field');
    expect(field).toBeDefined();
    expect(field!.radius).toBe(195);
    expect(field!.duration).toBe(5.5);

    // Compare 1 second of cooldown drain inside the field vs a clean control world.
    const control = new World();
    control.reset('kensei');
    control.phase = 'PLAYING';
    const controlPhysics = new PhysicsSystem();
    const move = { x: 1, y: 0, magnitude: 1 };
    for (let w = 0; w < 2; w++) {
      const target = w === 0 ? world : control;
      target.player.abilities[0].charges = target.player.abilities[0].maxCharges - 1;
      target.player.abilities[0].cooldownLeft = 5;
    }
    const startX = world.player.x;
    for (let i = 0; i < 30; i++) {
      physics.updatePlayer(world, move, 1 / 60);
      controlPhysics.updatePlayer(control, move, 1 / 60);
    }
    world.events.drain((ev) => events.push(ev.type));
    const fieldDrain = 5 - world.player.abilities[0].cooldownLeft;
    const controlDrain = 5 - control.player.abilities[0].cooldownLeft;
    expect(fieldDrain).toBeGreaterThan(0);
    expect(fieldDrain).toBeLessThan(controlDrain * 0.25);
    expect(world.player.x - startX).toBeLessThan(control.player.x * 0.9);
    expect(events).toContain('null_pulse');

    // Killing the caster collapses the field early.
    nullifier.state = 'dying';
    tick(1);
    expect(world.telegraphs.some((tg) => tg.active && tg.kind === 'null_field')).toBe(false);
    expect(events).toContain('null_collapse');
  });

  it('Juggernaut charges in a straight line and crashes into the arena wall with a shockwave', () => {
    const { spawn, tick, events, player } = setup();
    player.x = 2700;
    player.y = 0;
    const jugg = spawn('juggernaut', 2500, 0);
    jugg.aiTimer = 0;
    tick(1, true);
    let guard = 0;
    while (jugg.aiPhase !== 'action' && guard++ < 120) tick(1, true);
    expect(jugg.aiPhase).toBe('action');
    tick(45, true);
    expect(events).toContain('juggernaut_charge');
    expect(events).toContain('juggernaut_crash');
    expect(jugg.aiPhase).toBe('recover');
    expect(jugg.aiTimer).toBeGreaterThan(1);
    expect(jugg.vx).toBe(0);
    expect(jugg.vy).toBe(0);
  });
});

describe('Elite affix depth', () => {
  it('rolls affixes by unlock minute, exclusion, and Greater Elite chance', () => {
    expect(rollEliteAffixes(0, () => 0)).toEqual({ primary: 'armored', secondary: 'none' });
    expect(rollEliteAffixes(GREATER_ELITE_MIN_MINUTES, () => 0)).toEqual({
      primary: 'armored',
      secondary: 'explosive',
    });
    // At minute 0 stormbound is still locked, so excluding armored/explosive leaves warded.
    let picked = 'none';
    for (let i = 0; i < 20; i++) {
      picked = rollEliteAffixes(0, () => 0.99).primary;
      expect(picked === 'armored' || picked === 'explosive' || picked === 'warded').toBe(true);
    }
  });

  it('Greater Elites layer both affixes on stats and damage reduction', () => {
    const { world, spawn, combat } = setup();
    const normal = spawn('swarmer', -300, 0);
    const greater = spawn('swarmer', -300, 0, 'armored', 'frenzied');
    expect(greater.eliteModifier2).toBe('frenzied');
    expect(greater.maxHp / normal.maxHp).toBeGreaterThan(4);
    expect(greater.damage).toBeGreaterThan(normal.damage);

    const guardian = spawn('swarmer', -300, 0, 'armored', 'warded');
    guardian.modifierTimer2 = 3.9;
    // Frontal hit eats 30% armor and 65% frontal guard; flanking hit only eats armor.
    expect(hitElite(world, combat, guardian, -1)).toBe(5);
    expect(hitElite(world, combat, guardian, 1)).toBe(14);
  });

  it('Frenzied enrages once below half health with an event burst', () => {
    const { spawn, tick, events } = setup();
    const elite = spawn('swarmer', -400, 0, 'frenzied');
    elite.hp = elite.maxHp * 0.4;
    tick(1);
    expect(elite.enraged).toBe(true);
    expect(events).toContain('elite_frenzy');
  });

  it('Volatile primes a retaliation blast after absorbing the configured number of hits', () => {
    const { world, spawn, combat } = setup();
    const elite = spawn('swarmer', -400, 0, 'volatile');
    elite.maxHp = 500;
    elite.hp = 500;
    for (let i = 0; i < 9; i++) hitElite(world, combat, elite, -1, 1);
    expect(world.telegraphs.some((tg) => tg.active && tg.kind === 'elite_blast')).toBe(false);
    hitElite(world, combat, elite, -1, 1);
    expect(world.telegraphs.some((tg) => tg.active && tg.kind === 'elite_blast' && tg.radius === 152)).toBe(true);
  });

  it('Mitotic splits into two lesser non-elite clones on death', () => {
    const { world, spawn, combat, events } = setup();
    const elite = spawn('swarmer', 400, 0, 'mitotic');
    elite.hp = 1;
    combat.killEnemy(world, elite, 1, 0, true, 'shatter', 'projectile', null, 0, 0, 1);
    const clones = world.enemies.filter((e) => e.active && e.state === 'alive' && e.summonedBy === elite.id);
    expect(clones).toHaveLength(2);
    for (const clone of clones) {
      expect(clone.isElite).toBe(false);
      expect(clone.maxHp).toBeLessThan(elite.maxHp);
      expect(clone.radius).toBeLessThan(elite.radius);
    }
    world.events.drain((ev) => events.push(ev.type));
    expect(events).toContain('elite_split');
  });

  it('Chilling elite telegraphs a frost nova that chills and slows the player', () => {
    const { world, spawn, tick, events, player } = setup();
    const elite = spawn('swarmer', 90, 0, 'chilling');
    elite.modifierTimer = 0;
    tick(1);
    const chillTg = world.telegraphs.find((tg) => tg.active && tg.kind === 'elite_chill');
    expect(chillTg).toBeDefined();
    tick(52);
    expect(events).toContain('elite_chill');
    expect(player.chillTimer).toBeGreaterThan(0);
  });

  it('Chilling elite frost nova does not chill an invulnerable player', () => {
    const { world, spawn, tick, events, player } = setup();
    const elite = spawn('swarmer', 90, 0, 'chilling');
    elite.modifierTimer = 0;
    tick(1);
    expect(world.telegraphs.some((tg) => tg.active && tg.kind === 'elite_chill')).toBe(true);
    player.invulnTimer = 5; // i-frames: the nova's damage (and chill) must be fully negated
    const hpBefore = player.hp;
    tick(52);
    expect(events).toContain('elite_chill');
    expect(player.hp).toBe(hpBefore);
    expect(player.chillTimer).toBe(0);
  });

  it('Warbanner pulses rally buff onto nearby allies', () => {
    const { spawn, tick, events } = setup();
    const elite = spawn('swarmer', -400, 0, 'warbanner');
    const ally = spawn('swarmer', -360, 0);
    elite.modifierTimer = 0;
    tick(1);
    expect(events).toContain('elite_banner');
    expect(ally.rallyTimer).toBeGreaterThan(1);
  });
});
