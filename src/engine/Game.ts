import { getUpgradeDefinition, rollUpgradeChoices } from '../data/mutations';
import type { HudSnapshot } from '../data/types';
import { AudioManager } from './AudioManager';
import { CombatSystem } from './CombatSystem';
import { InputManager } from './InputManager';
import { LootSystem } from './LootSystem';
import { PhysicsSystem } from './PhysicsSystem';
import { WaveDirector } from './WaveDirector';
import { World } from './World';

export const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;
const HUD_PUSH_INTERVAL = 1 / 15; // 15Hz snapshot push
const LEVEL_UP_INPUT_GUARD_SEC = 0.25;

export interface GameRenderHost {
  render(world: World, frameDt: number): void;
  resetCamera(world: World): void;
  destroy(): void;
}

export class Game {
  readonly world = new World();
  readonly audio = new AudioManager();
  readonly physics = new PhysicsSystem();
  readonly combat = new CombatSystem();
  readonly loot = new LootSystem();
  readonly waves = new WaveDirector();
  readonly input: InputManager;

  private renderer: GameRenderHost | null = null;
  private onSnapshot?: (snap: HudSnapshot) => void;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private accumulator = 0;
  private hudTimer = 0;
  private running = false;

  constructor(callbacks?: { onSnapshot?: (snap: HudSnapshot) => void }) {
    this.onSnapshot = callbacks?.onSnapshot;
    this.input = new InputManager({
      onPauseToggle: () => this.togglePause(),
      onChoiceKey: (index) => this.pickUpgradeByIndex(index),
      onUserGesture: () => this.audio.unlock(),
    });
    this.loadBestScores();
  }

  private loadBestScores(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem('vectorkill_best_v1');
      if (!raw) return;
      const parsed = JSON.parse(raw) as { time?: number; kills?: number };
      this.world.bestTimeSeconds = Math.max(0, Number(parsed.time) || 0);
      this.world.bestKills = Math.max(0, Number(parsed.kills) || 0);
    } catch {
      // Ignore storage access errors
    }
  }

  private saveBestScores(): void {
    const w = this.world;
    let changed = false;
    if (w.elapsedSeconds > w.bestTimeSeconds) {
      w.bestTimeSeconds = w.elapsedSeconds;
      changed = true;
    }
    if (w.kills > w.bestKills) {
      w.bestKills = w.kills;
      changed = true;
    }
    if (!changed) return;
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(
        'vectorkill_best_v1',
        JSON.stringify({ time: Math.floor(w.bestTimeSeconds), kills: w.bestKills }),
      );
    } catch {
      // Ignore storage access errors
    }
  }

  attachRenderer(renderer: GameRenderHost): void {
    this.renderer = renderer;
    renderer.resetCamera(this.world);
  }

  startLoop(): void {
    if (this.running) return;
    this.running = true;
    this.input.attach();
    this.lastTimestamp = performance.now();
    this.pushSnapshot();
    const tick = (now: number) => {
      if (!this.running) return;
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const frameDt = Math.max(0, Math.min(MAX_FRAME_DT, rawDt));

      this.frame(frameDt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  destroy(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.input.detach();
    this.renderer?.destroy();
    this.renderer = null;
  }

  private frame(frameDt: number): void {
    const w = this.world;

    if (w.phase === 'LEVEL_UP' && w.levelUpInputGuardTimer > 0) {
      w.levelUpInputGuardTimer = Math.max(0, w.levelUpInputGuardTimer - frameDt);
    }

    if (w.phase === 'PLAYING') {
      if (w.hitStopTimer > 0) {
        w.hitStopTimer = Math.max(0, w.hitStopTimer - frameDt);
        // Keep decaying shake & flash visually during hit-stop
        if (w.shakeMag > 0.05) w.shakeMag *= Math.exp(-10 * frameDt);
        else w.shakeMag = 0;
      } else {
        this.accumulator += frameDt;
        let steps = 0;
        while (this.accumulator >= FIXED_DT && steps < 4) {
          this.stepSimulation(FIXED_DT);
          this.accumulator -= FIXED_DT;
          steps++;
          if (w.phase !== 'PLAYING') {
            this.accumulator = 0;
            break;
          }
        }
      }

      // Consume queued audio events
      w.events.drain((ev) => {
        this.audio.handleEvent(ev);
      });

      this.hudTimer += frameDt;
      if (this.hudTimer >= HUD_PUSH_INTERVAL) {
        this.hudTimer = 0;
        this.pushSnapshot();
      }
    } else if (w.phase === 'TITLE') {
      // Gentle living dojo idle sway in background
      w.player.stridePhase = 0;
      w.events.clear();
    } else {
      // Drain lingering events on transition (e.g. player death / level up chime)
      w.events.drain((ev) => {
        this.audio.handleEvent(ev);
      });
    }

    this.renderer?.render(w, frameDt);
  }

  private stepSimulation(dt: number): void {
    const w = this.world;
    w.elapsedSeconds += dt;

    const move = this.input.getWorldMoveVector();
    this.physics.updatePlayer(w, move, dt);

    // Rebuild spatial hash once per simulation tick before combat & physics queries
    w.spatialHash.rebuild(w.enemies, w.activeEnemyCount);

    this.waves.update(w, dt);
    this.combat.updateAutoFire(w, dt);
    this.combat.updateProjectiles(w, dt);

    this.physics.updateEnemies(
      w,
      dt,
      (enemy, dirX, dirY, fromPlayer) => this.combat.killEnemy(w, enemy, dirX, dirY, fromPlayer),
      (enemy) => this.combat.handleLandingAoe(w, enemy),
    );

    this.combat.updateEnemyAttacksAndTelegraphs(w, dt);
    this.loot.update(w, dt);
    this.physics.updateParticlesAndEffects(w, dt);

    // Check game over
    if (w.player.hp <= 0) {
      w.phase = 'GAME_OVER';
      this.saveBestScores();
      this.pushSnapshot();
      return;
    }

    // Open Mutation Chest (priority) or Level-Up 3-card modal
    if (w.player.pendingMutationChests > 0) {
      w.player.pendingMutationChests--;
      this.openUpgradeModal(true);
    } else if (w.player.pendingLevelUps > 0) {
      w.player.pendingLevelUps--;
      this.openUpgradeModal(false);
    }
  }

  private openUpgradeModal(mutationsOnly: boolean): void {
    const w = this.world;
    const choices = rollUpgradeChoices(w.activeUpgrades, w.weapon.id, 3, mutationsOnly);
    if (choices.length === 0) {
      // Fallback if all mutations are maxed out: offer universal stat tuners or small heal
      const fallback = rollUpgradeChoices(w.activeUpgrades, w.weapon.id, 3, false);
      if (fallback.length === 0) {
        w.player.hp = Math.min(w.player.maxHp, w.player.hp + 25);
        this.pushSnapshot();
        return;
      }
      w.pendingChoices = fallback;
      w.isMutationChestOpen = false;
    } else {
      w.pendingChoices = choices;
      w.isMutationChestOpen = mutationsOnly;
    }

    w.phase = 'LEVEL_UP';
    w.levelUpInputGuardTimer = LEVEL_UP_INPUT_GUARD_SEC;
    this.pushSnapshot();
  }

  // ---- UI Intents ----

  startGame(characterId = 'kensei'): void {
    this.audio.unlock();
    this.world.reset(characterId);
    this.combat.reset();
    this.waves.reset();
    this.accumulator = 0;
    this.hudTimer = 0;
    this.world.phase = 'PLAYING';
    this.renderer?.resetCamera(this.world);
    this.pushSnapshot();
  }

  restart(): void {
    this.startGame(this.world.character.id);
  }

  returnToTitle(): void {
    this.world.reset(this.world.character.id);
    this.combat.reset();
    this.waves.reset();
    this.world.phase = 'TITLE';
    this.renderer?.resetCamera(this.world);
    this.pushSnapshot();
  }

  togglePause(): void {
    if (this.world.phase === 'PLAYING') {
      this.world.phase = 'PAUSED';
      this.pushSnapshot();
    } else if (this.world.phase === 'PAUSED') {
      this.world.phase = 'PLAYING';
      this.lastTimestamp = performance.now();
      this.pushSnapshot();
    }
  }

  toggleMute(): void {
    this.audio.unlock();
    this.audio.toggleMute();
    this.pushSnapshot();
  }

  pickUpgrade(id: string): void {
    const w = this.world;
    if (w.phase !== 'LEVEL_UP') return;
    if (w.levelUpInputGuardTimer > 0) return;
    if (!w.pendingChoices.some((c) => c.id === id)) return;

    this.audio.unlock();
    w.addUpgrade(id);
    w.pendingChoices = [];
    w.isMutationChestOpen = false;

    // Immediately chain another modal if multiple level-ups/chests were queued
    if (w.player.pendingMutationChests > 0) {
      w.player.pendingMutationChests--;
      this.openUpgradeModal(true);
      return;
    }
    if (w.player.pendingLevelUps > 0) {
      w.player.pendingLevelUps--;
      this.openUpgradeModal(false);
      return;
    }

    w.phase = 'PLAYING';
    this.lastTimestamp = performance.now();
    this.pushSnapshot();
  }

  pickUpgradeByIndex(index: number): void {
    if (this.world.phase !== 'LEVEL_UP') return;
    const choice = this.world.pendingChoices[index];
    if (choice) this.pickUpgrade(choice.id);
  }

  buildSnapshot(): HudSnapshot {
    const w = this.world;
    const p = w.player;
    return {
      phase: w.phase,
      characterId: w.character.id,
      characterName: w.character.name,
      hp: Math.ceil(p.hp),
      maxHp: p.maxHp,
      xp: Math.floor(p.xp),
      xpToNext: p.xpToNext,
      level: p.level,
      elapsedSeconds: w.elapsedSeconds,
      kills: w.kills,
      eliteKills: w.eliteKills,
      momentum: p.momentum,
      isMutationChest: w.isMutationChestOpen,
      activeMutations: w.activeUpgrades.map((u) => {
        const def = getUpgradeDefinition(u.id);
        return {
          id: u.id,
          name: def?.name ?? u.id,
          stacks: u.stacks,
          tags: def ? [...def.tags] : [],
          isMutation: def?.isMutation ?? false,
          accentColor: def?.accentColor ?? '#38bdf8',
        };
      }),
      pendingChoices: w.pendingChoices.map((c) => ({ ...c, tags: [...c.tags] })),
      muted: this.audio.isMuted(),
      bestTimeSeconds: w.bestTimeSeconds,
      bestKills: w.bestKills,
      wavePhase: w.wavePhase,
      nextEliteSeconds: w.nextEliteSeconds,
      damageDealt: Math.round(w.damageDealt),
      pillarsBroken: w.pillarsBroken,
    };
  }

  pushSnapshot(): void {
    this.onSnapshot?.(this.buildSnapshot());
  }
}
