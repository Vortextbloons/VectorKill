import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../data/characters';
import { getPassiveHudSpec } from '../data/passiveHud';
import { Game } from './Game';
import { buildHudSnapshot } from './HudSnapshotBuilder';

function snapshotOf(game: Game) {
  return buildHudSnapshot(game.world, game.waves, false, [], 0);
}

describe('HUD passive and buff snapshot data', () => {
  it('exposes data-driven passive identity and ability icons for every character', () => {
    for (const char of CHARACTERS) {
      const game = new Game();
      game.startGame(char.id);
      const initial = snapshotOf(game);
      expect(initial.passiveId).toBe(char.passive.id);
      expect(initial.passiveActiveTitle).toBe(getPassiveHudSpec(char.passive.id).activeTitle);
      expect(initial.abilities[0].iconId).toBe(char.abilities[0].iconId);
      expect(initial.abilities[1].iconId).toBe(char.abilities[1].iconId);
      expect(initial.buffs).toHaveLength(0);
    }
    expect(getPassiveHudSpec('momentum').activeTitle).toBe('Flow State');
    expect(getPassiveHudSpec('keen_sight').title).toBe('Keen Sight');
    expect(getPassiveHudSpec('furnace_pressure').activeTitle).toBe('Overdrive');
  });

  it('derives passive trend and timed overdrive remaining', () => {
    const game = new Game();
    game.startGame('kensei');
    const p = game.world.player;
    p.momentum = 0.4;
    snapshotOf(game); // baseline sample
    p.momentum = 0.6;
    expect(snapshotOf(game).passiveTrend).toBe(1);
    p.momentum = 0.3;
    expect(snapshotOf(game).passiveTrend).toBe(-1);
    // Direction is held briefly to avoid flicker between rapid snapshot pushes, then settles.
    expect(snapshotOf(game).passiveTrend).toBe(-1);
    game.world.elapsedSeconds += 0.4;
    expect(snapshotOf(game).passiveTrend).toBe(0);

    p.momentum = 1;
    p.passiveOverdriveTimer = 3.2;
    const active = snapshotOf(game);
    expect(active.passiveOverdrive).toBe(true);
    expect(active.passiveOverdriveSeconds).toBeCloseTo(3.2);
    expect(active.passiveActiveTitle).toBe('Flow State');
  });

  it('maps timed buffs, ready procs, and debuffs into the unified buff list', () => {
    const game = new Game();
    game.startGame('kensei');
    const p = game.world.player;
    p.chillTimer = 1.4;
    p.wrathBuffTimer = 8.4;
    p.slipstreamTimer = 2.1;
    p.adrenalineTimer = 4.0;
    p.riposteBuffTimer = 1.6;
    p.skirmisherBuffTimer = 1.8;
    p.metronomeTimer = 2.0;
    p.crimsonPriceTimer = 4.0;
    p.tempestEchoWindowTimer = 3.5;
    p.ghostAnchorTimer = 1.6;
    p.kineticCritReady = true;
    p.staticCharge = 1;

    const buffs = snapshotOf(game).buffs;
    expect(buffs.map((b) => b.id)).toEqual([
      'chill',
      'wrath',
      'slipstream',
      'adrenaline',
      'riposte',
      'skirmisher',
      'metronome',
      'crimson_price',
      'tempest_echo',
      'ghost_anchor',
      'kinetic_crit',
      'static_ready',
    ]);
    const wrath = buffs.find((b) => b.id === 'wrath')!;
    expect(wrath.kind).toBe('buff');
    expect(wrath.secondsLeft).toBeCloseTo(8.4);
    expect(wrath.fraction).toBeCloseTo(0.84);
    const chill = buffs.find((b) => b.id === 'chill')!;
    expect(chill.kind).toBe('debuff');
    const kinetic = buffs.find((b) => b.id === 'kinetic_crit')!;
    expect(kinetic.kind).toBe('ready');
    expect(kinetic.secondsLeft).toBeNull();
    expect(kinetic.fraction).toBe(1);

    p.wrathBuffTimer = 0;
    p.chillTimer = 0;
    expect(snapshotOf(game).buffs.some((b) => b.id === 'wrath' || b.id === 'chill')).toBe(false);
  });

  it('surfaces Null Field suppression as a debuff while the player stands inside', () => {
    const game = new Game();
    game.startGame('kensei');
    const p = game.world.player;
    p.x = 0;
    p.y = 0;
    expect(snapshotOf(game).buffs.some((b) => b.id === 'null_field')).toBe(false);

    game.world.spawnTelegraph(0, 0, 195, 5.5, 0x8b5cf6, 'null_field', 0, -1);
    const tg = game.world.telegraphs.find((t) => t.active && t.kind === 'null_field')!;
    tg.timer = 1.1; // 4.4s of the 5.5s field remain
    const buffs = snapshotOf(game).buffs;
    const suppressed = buffs.find((b) => b.id === 'null_field');
    expect(suppressed).toBeDefined();
    expect(suppressed!.kind).toBe('debuff');
    expect(suppressed!.name).toBe('Suppressed');
    expect(suppressed!.secondsLeft).toBeCloseTo(4.4);
    expect(suppressed!.fraction).toBeCloseTo(0.8);

    // Leaving the field ends the suppression (and the indicator) immediately.
    p.x = 1000;
    expect(snapshotOf(game).buffs.some((b) => b.id === 'null_field')).toBe(false);
  });

  it('exposes shield recharge and delay state for the passive module', () => {
    const game = new Game();
    game.startGame('raigo');
    const p = game.world.player;
    p.shieldHp = 12;
    p.shieldMax = 40;
    p.shieldDelayTimer = 1.5;
    let snap = snapshotOf(game);
    expect(snap.passiveId).toBe('furnace_pressure');
    expect(snap.shieldDelaySeconds).toBeCloseTo(1.5);
    expect(snap.shieldRecharging).toBe(false);
    p.shieldDelayTimer = 0;
    snap = snapshotOf(game);
    expect(snap.shieldRecharging).toBe(true);
  });
});
