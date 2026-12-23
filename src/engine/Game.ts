import { BURN_DURATION, WILDFIRE_REFRESH_BASE_RADIUS, WILDFIRE_REFRESH_STACK_RADIUS } from '../data/items';
import { loadLoadoutSelection, saveLoadoutSelection } from '../data/loadouts';
import type { CharacterLoadoutSelection, DamageSource, Enemy, HudChoice, HudSnapshot, RunPhase } from '../data/types';
import { AudioManager } from './AudioManager';
import {
  BenchmarkSession,
  prepareBenchmarkScenario,
  saveBenchmarkResult,
  type BenchmarkLiveState,
  type BenchmarkPresetChoice,
  type BenchmarkResult,
} from './Benchmark';
import { CombatSystem } from './combat/CombatSystem';
import { applyDamagePolicyInto, createDamageRequest } from './combat/DamagePolicies';
import { SOURCE_PROC_COEFF } from '../data/procScaling';
import type { SimEvent } from './Events';
import { buildHudSnapshot } from './HudSnapshotBuilder';
import { InputManager } from './InputManager';
import { LootSystem } from './LootSystem';
import { PhysicsSystem, type PhysicsCallbacks } from './PhysicsSystem';
import { isCombatPhase } from './RunPhases';
import { RunFlowController, SKILL_TREE_AUTO_CLOSE_SEC } from './RunFlowController';
import { loadBestScores, saveBestScores } from './ScorePersistence';
import { settingsStore, type FrameRateSetting, type QualityPreset } from './SettingsStore';
import { WaveDirector } from './WaveDirector';
import { World } from './world/World';
import { resolveRenderHzWithSetting } from './GameTiming';

export const FIXED_DT = 1 / 60;
const MAX_STEPS = 4;
const MAX_FRAME_DT = MAX_STEPS * FIXED_DT;
const HUD_PUSH_INTERVAL = 1 / 15; // 15Hz snapshot push
const RENDER_TOLERANCE = 0.0015; // absorb fractional-timestamp jitter (e.g. 16.6ms ticks against the 1/60 grid)
const STATIC_RENDER_INTERVAL = 0.25; // frozen modal scenes only need a slow heartbeat frame
const HIT_STOP_IMPACT_EPSILON = 1e-4; // re-arm immediate hit-stop frame when timer is extended

/** Phases with a live animated scene; all others are frozen modals behind a scrim. */
function isDynamicPhase(phase: RunPhase): boolean {
  return (
    phase === 'PLAYING' ||
    phase === 'BENCHMARK' ||
    phase === 'TITLE' ||
    phase === 'CHARACTER_SELECT' ||
    phase === 'CHEST_OPENING'
  );
}

export interface GameRenderHost {
  render(world: World, frameDt: number): void;
  resetCamera(world: World): void;
  destroy(): void;
  setQualityOverride?(preset: QualityPreset | null): void;
  setFrameRateOverride?(hz: FrameRateSetting | null): void;
  getQualityTier?(): number;
}

export interface GameCallbacks {
  onSnapshot?: (snap: HudSnapshot) => void;
  onBenchmarkLive?: (state: BenchmarkLiveState | null) => void;
  onBenchmarkResult?: (result: BenchmarkResult, history: BenchmarkResult[]) => void;
}

export class Game {
  readonly world = new World();
  readonly audio = new AudioManager();
  readonly physics = new PhysicsSystem();
  readonly combat = new CombatSystem();
  readonly loot = new LootSystem();
  readonly waves = new WaveDirector();
  readonly input: InputManager;
  private readonly flow: RunFlowController;

  private renderer: GameRenderHost | null = null;
  private onSnapshot?: (snap: HudSnapshot) => void;
  private onBenchmarkLive?: (state: BenchmarkLiveState | null) => void;
  private onBenchmarkResult?: (result: BenchmarkResult, history: BenchmarkResult[]) => void;
  private benchmark: BenchmarkSession | null = null;
  private settingsUnsub: (() => void) | null = null;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private accumulator = 0;
  private hudTimer = 0;
  private renderClock = 0;
  private renderElapsedDt = 0;
  private nextRenderTime = 0;
  private lastSubmitTime = 0;
  private lastRenderPhase: RunPhase | null = null;
  private renderInterval: number;
  private lastHitStopTimer = 0;
  private lastViewportW = 0;
  private lastViewportH = 0;
  private lastPixelRatio = 0;
  private running = false;
  private recentRewards: readonly HudChoice[] = [];
  private rewardsUntil = 0;

  // Stable bound callbacks (zero per-frame closure allocations)
  private readonly handleAudioEvent = (ev: SimEvent): void => {
    this.audio.handleEvent(ev);
  };
  private readonly handleSpawnAmbush = (cx: number, cy: number, count: number): void => {
    this.waves.spawnAmbushRing(this.world, cx, cy, count);
  };
  // Reusable DoT-tick request (status ticks fire per enemy per tick — no allocation).
  private readonly bleedReq = createDamageRequest('statusTick', {
    source: 'dot', target: null!, baseDamage: 0, dirX: 0, dirY: 0,
  });
  private readonly handleTickBleed = (enemy: Enemy, dmg: number): void => {
    this.combat.damage.applyDamage(this.world, applyDamagePolicyInto(this.bleedReq, 'statusTick', {
      source: 'dot',
      target: enemy,
      baseDamage: dmg,
      dirX: -enemy.facingX,
      dirY: -enemy.facingY,
      inheritedCritTier: enemy.lastCritTier || undefined,
    }));
  };
  private readonly physicsCallbacks: PhysicsCallbacks;
  private readonly rafTick = (now: number): void => {
    if (!this.running) return;
    const rawDtMs = Math.max(0, now - this.lastTimestamp);
    const rawDt = rawDtMs / 1000;
    this.lastTimestamp = now;
    const frameDt = Math.max(0, Math.min(MAX_FRAME_DT, rawDt));

    const benchmark = this.benchmark;
    if (benchmark) benchmark.beginFrame(rawDtMs, this);
    const cpuStart = benchmark ? performance.now() : 0;
    this.frame(frameDt);
    if (benchmark) {
      const cpuMs = performance.now() - cpuStart;
      if (benchmark.endFrame(cpuMs, this)) this.completeBenchmark();
    }
    this.rafId = requestAnimationFrame(this.rafTick);
  };
  private readonly handleVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.hidden) {
      if (this.world.phase === 'BENCHMARK') this.cancelBenchmark();
      else if (this.world.phase === 'PLAYING') this.transitionTo('PAUSED', null);
    }
  };

  constructor(callbacks?: GameCallbacks) {
    this.onSnapshot = callbacks?.onSnapshot;
    this.onBenchmarkLive = callbacks?.onBenchmarkLive;
    this.onBenchmarkResult = callbacks?.onBenchmarkResult;
    this.renderInterval = 1 / resolveRenderHzWithSetting(settingsStore.get().frameRate);
    const initialSettings = settingsStore.get();
    this.audio.setMuted(initialSettings.muted);
    this.audio.setVolume(initialSettings.masterVolume / 100);
    this.settingsUnsub = settingsStore.subscribe((settings) => {
      this.audio.setMuted(settings.muted);
      this.audio.setVolume(settings.masterVolume / 100);
      this.applyRenderInterval(settings.frameRate);
    });
    this.flow = new RunFlowController({
      world: this.world,
      unlockAudio: () => this.audio.unlock(),
      drainAudio: () => this.world.events.drain(this.handleAudioEvent),
      pushSnapshot: () => this.pushSnapshot(),
      resetTimestamp: () => {
        this.lastTimestamp = typeof performance !== 'undefined' ? performance.now() : 0;
      },
    });
    this.physicsCallbacks = {
      onMoveHooks: (dt, moveMagnitude) => {
        this.combat.updateMoveHooks(this.world, dt, moveMagnitude);
      },
      onDashStep: (x, y, dirX, dirY, isFinish) => {
        this.combat.handleDashHit(this.world, x, y, dirX, dirY, isFinish);
      },
      onChargeStep: (dt, progress, isRelease) => {
        this.combat.handleChargeStep(this.world, dt, progress, isRelease);
      },
      onEnemyDamage: (enemy, baseDamage, dirX, dirY, source: DamageSource, isWallSlam = false, procCoeff?: number, critTier?: number) => {
        this.combat.damage.applyDamage(this.world, createDamageRequest('collision', {
          source,
          target: enemy,
          baseDamage,
          dirX,
          dirY,
          isWallSlam,
          procCoeff: procCoeff ?? SOURCE_PROC_COEFF[source],
          inheritedCritTier: critTier || undefined,
        }));
      },
      onLandingAoe: (enemy) => {
        this.combat.handleLandingAoe(this.world, enemy);
      },
      onSkyImpact: (enemy, damage) => {
        this.combat.handleSkyImpact(this.world, enemy, damage);
      },
      onTickStatuses: (enemy, dt) => {
        this.combat.statuses.tickEnemyStatuses(
          this.world,
          enemy,
          dt,
          this.handleTickBleed,
          (src, rad, dmg) => {
            this.combat.damage.triggerCatalystFracture(this.world, src, rad, dmg);
            this.combat.hooks.notifyItemProc(this.world, src, 'catalyst_core', src.lastProcCoeff, src.lastCritTier);
          },
        );
      },
      onWildfireDashRefresh: (x, y, excludeId) => {
        const wfStacks = this.world.getItemStacks('ashen_talisman');
        const rad = WILDFIRE_REFRESH_BASE_RADIUS + Math.max(0, wfStacks - 1) * WILDFIRE_REFRESH_STACK_RADIUS;
        this.combat.statuses.refreshNearbyBurns(this.world, x, y, rad, BURN_DURATION, excludeId);
      },
      onRicochetShockwave: (x, y, excludeId, procCoeff?: number, critTier = 0) => {
        this.combat.damage.triggerRicochetShockwave(this.world, x, y, excludeId, procCoeff, critTier);
      },
      onBrittleShatter: (x, y, procCoeff?: number, critTier = 0) => {
        this.combat.damage.triggerBrittleShatter(this.world, x, y, procCoeff, critTier);
      },
      onPrismLensDamage: (enemy, damage, dirX, dirY, kbXY, kbZ) => {
        this.combat.damage.applyDamage(this.world, createDamageRequest('secondaryEffect', {
          source: 'ability',
          target: enemy,
          baseDamage: damage,
          dirX,
          dirY,
          knockbackXY: kbXY,
          knockbackZ: kbZ,
          procCoeff: 0.55,
          color: 0x38bdf8,
        }));
      },
    };
    this.input = new InputManager({
      onPauseToggle: () => this.handleEscape(),
      onChoiceKey: (index) => this.pickUpgradeByIndex(index),
      onAbilityKey: (slot) => this.triggerAbility(slot),
      onSkillTreeToggle: () => this.toggleSkillTree(),
      onCharacterSheetToggle: () => this.toggleCharacterSheet(),
      onUserGesture: () => this.audio.unlock(),
    });
    loadBestScores(this.world);
  }

  transitionTo(next: RunPhase, returnPhase?: RunPhase | null): void {
    this.flow.transitionTo(next, returnPhase);
  }

  checkPendingModals(): boolean {
    return this.flow.checkPendingModals();
  }

  attachRenderer(renderer: GameRenderHost): void {
    this.renderer = renderer;
    this.resetRenderSchedule();
    renderer.resetCamera(this.world);
  }

  private resetRenderSchedule(): void {
    this.renderElapsedDt = 0;
    this.nextRenderTime = this.renderClock + this.renderInterval;
    this.lastSubmitTime = this.renderClock;
    this.lastRenderPhase = null;
    this.lastHitStopTimer = 0;
    this.lastViewportW = this.lastViewportH = 0;
    this.lastPixelRatio = 0;
  }

  startLoop(): void {
    if (this.running) return;
    this.running = true;
    this.input.attach();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    this.lastTimestamp = performance.now();
    this.resetRenderSchedule();
    this.pushSnapshot();
    this.rafId = requestAnimationFrame(this.rafTick);
  }

  destroy(): void {
    this.running = false;
    this.benchmark = null;
    this.settingsUnsub?.();
    this.settingsUnsub = null;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    this.input.detach();
    this.renderer?.destroy();
    this.renderer = null;
  }

  private applyRenderInterval(frameRate: FrameRateSetting = settingsStore.get().frameRate): void {
    const hz = this.benchmark ? 60 : resolveRenderHzWithSetting(frameRate);
    this.renderInterval = 1 / hz;
  }

  private frame(frameDt: number): void {
    const w = this.world;

    if (w.phase === 'CHEST_OPENING') {
      const burst = this.loot.updateChestOpening(w, frameDt);
      this.physics.updateParticlesAndEffects(w, frameDt);
      w.events.drain(this.handleAudioEvent);
      if (burst && !this.flow.checkPendingModals()) {
        this.transitionTo('PLAYING', null);
      }
      this.renderFrame(frameDt);
      return;
    }

    this.flow.tick(frameDt);

    if (isCombatPhase(w.phase)) {
      const frozen = Math.min(frameDt, w.hitStopTimer);
      if (frozen > 0) {
        w.hitStopTimer -= frozen;
        if (w.shakeMag > 0.05) w.shakeMag *= Math.exp(-10 * frozen);
        else w.shakeMag = 0;
      }
      if (frameDt > frozen) {
        this.accumulator += frameDt - frozen;
        let steps = 0;
        while (this.accumulator >= FIXED_DT && steps < MAX_STEPS) {
          const simStart = this.benchmark ? performance.now() : 0;
          this.stepSimulation(FIXED_DT);
          if (this.benchmark) this.benchmark.recordSimStep(performance.now() - simStart);
          this.accumulator -= FIXED_DT;
          steps++;
          if (!isCombatPhase(w.phase)) {
            this.accumulator = 0;
            break;
          }
        }
      }

      if (w.phase === 'BENCHMARK') {
        // Events are muted during the benchmark so stress results are not skewed by audio synthesis.
        w.events.clear();
      } else {
        w.events.drain(this.handleAudioEvent);
        this.hudTimer += frameDt;
        if (this.hudTimer >= HUD_PUSH_INTERVAL) {
          this.hudTimer = 0;
          this.pushSnapshot();
        }
      }
    } else if (w.phase === 'TITLE' || w.phase === 'CHARACTER_SELECT') {
      w.player.stridePhase = 0;
      w.events.clear();
    } else {
      w.events.drain(this.handleAudioEvent);
    }

    this.renderFrame(frameDt);
  }

  /**
   * Single render schedule: this RAF is the only driver (Pixi autoStart is off, Renderer submits manually).
   * Dynamic phases submit on a carried grid (1/60s default, opt-in 1/30s via ?renderHz=30) with
   * nextRenderTime advancing by one interval per submit so fractional RAF periods average a stable rate,
   * while simulation stays fixed-step at 60Hz. Frozen modal phases submit on entry, resize, or a slow
   * heartbeat. Hit-stop immediately forces the impact frame, then ongoing freeze frames follow the normal
   * cadence — a pending hitStopTimer never pins modals or high-refresh phones at full refresh.
   */
  private renderFrame(frameDt: number): void {
    this.renderClock += frameDt;
    this.renderElapsedDt += frameDt;
    const phase = this.world.phase;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 0;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 0;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const resized = vw !== this.lastViewportW || vh !== this.lastViewportH || dpr !== this.lastPixelRatio;
    const prevPhase = this.lastRenderPhase;
    const phaseChanged = phase !== prevPhase;
    this.lastViewportW = vw;
    this.lastViewportH = vh;
    this.lastPixelRatio = dpr;
    this.lastRenderPhase = phase;
    const dynamic = isDynamicPhase(phase);
    // Returning from a throttled static modal: drop the accumulated heartbeat gap so the first dynamic
    // submit passes only this tick's dt and never pollutes RenderQuality sampling with a ~250ms frame.
    if (phaseChanged && dynamic && prevPhase !== null && !isDynamicPhase(prevPhase)) {
      this.renderElapsedDt = frameDt;
    }
    const hitStopNow = isCombatPhase(phase) ? this.world.hitStopTimer : 0;
    const hitStopImpact =
      isCombatPhase(phase) && hitStopNow > this.lastHitStopTimer + HIT_STOP_IMPACT_EPSILON;
    this.lastHitStopTimer = hitStopNow;
    const renderer = this.renderer;
    if (!renderer) {
      this.renderElapsedDt = 0;
      this.nextRenderTime = this.renderClock + this.renderInterval;
      this.lastSubmitTime = this.renderClock;
      return;
    }
    const forced = resized || phaseChanged || hitStopImpact;
    const due =
      forced ||
      (dynamic
        ? this.renderClock >= this.nextRenderTime - RENDER_TOLERANCE
        : this.renderClock - this.lastSubmitTime >= STATIC_RENDER_INTERVAL);
    if (!due) return;
    renderer.render(this.world, this.renderElapsedDt);
    this.renderElapsedDt = 0;
    this.lastSubmitTime = this.renderClock;
    if (forced) {
      this.nextRenderTime = this.renderClock + this.renderInterval;
    } else {
      this.nextRenderTime += this.renderInterval;
      // Stall (tab switch, long modal): resync instead of bursting catch-up submits.
      if (this.nextRenderTime <= this.renderClock - this.renderInterval) {
        this.nextRenderTime = this.renderClock + this.renderInterval;
      }
    }
  }

  private stepSimulation(dt: number): void {
    const w = this.world;

    if (w.playerDeathTimer > 0) {
      w.playerDeathTimer -= dt;
      const slowDt = dt * 0.28;
      this.physics.updateParticlesAndEffects(w, slowDt);
      if (w.player.hitFlashTimer > 0) {
        w.player.hitFlashTimer = Math.max(0, w.player.hitFlashTimer - dt);
      }
      for (let i = 0; i < w.activeEnemyCount; i++) {
        const e = w.enemies[i]!;
        if (e.state === 'dying') {
          e.x += e.vx * slowDt;
          e.y += e.vy * slowDt;
          e.spinAngle += e.spinSpeed * slowDt;
        }
      }
      if (w.playerDeathTimer <= 0) {
        w.playerDeathTimer = 0;
        saveBestScores(w);
        this.transitionTo('GAME_OVER');
      }
      return;
    }

    w.elapsedSeconds += dt;

    if (w.phase === 'BENCHMARK') this.benchmark?.tickSimulation(this, dt);

    const move = this.input.getWorldMoveVector();
    this.physics.updatePlayer(w, move, dt, this.physicsCallbacks);

    w.spatialHash.rebuild(w.enemies, w.activeEnemyCount);

    if (w.phase !== 'BENCHMARK') this.waves.update(w, dt);
    this.combat.updateAutoFire(w, dt);
    this.combat.updateProjectiles(w, dt);
    this.combat.updateSkyArrows(w, dt);
    this.combat.updateActiveSkillEffects(w, dt);

    this.physics.updateEnemies(w, dt, this.physicsCallbacks);

    this.combat.updateEnemyAttacksAndTelegraphs(w, dt);
    this.combat.updateItemEntities(w, dt);
    this.combat.updateMapInteractions(w, dt, this.handleSpawnAmbush);
    this.loot.update(w, dt);
    w.relics.discharge(w, this.combat.damage);
    w.travel.dischargeBiwa(w, this.combat.damage);
    this.physics.updateParticlesAndEffects(w, dt);

    if (w.getOpeningChest()) {
      this.transitionTo('CHEST_OPENING', null);
      return;
    }

    if (w.player.hp <= 0) {
      w.playerDeathTimer = w.playerDeathDuration;
      w.hitStopTimer = 0.08;
      w.addShake(16, w.playerDeathDirX, w.playerDeathDirY);
      w.addScreenFlash(0xef4444, 0.52);
      w.spawnRingParticle(w.player.x, w.player.y, 12, 16, 175, 0xef4444, 0.48, true);
      w.spawnRingParticle(w.player.x, w.player.y, 10, 8, 95, 0xf8fafc, 0.28, true);
      w.spawnParticleBurst(w.player.x, w.player.y, 26, 22, 0xef4444, 90, 320, 2.5, 6.5, 0.25, 0.65, 220, 'spark', true);
      w.spawnParticleBurst(w.player.x, w.player.y, 24, 14, 0xf8fafc, 60, 210, 2, 5, 0.25, 0.6, 300, 'shard', true);
      w.spawnDecal(w.player.x, w.player.y, 44, 0x1e080b, 'ink', 25, 0.55);
      this.audio.playPlayerDefeat();
      return;
    }

    this.flow.checkPendingModals();
  }

  revealChest(): void {
    this.flow.revealChest();
  }

  private handleEscape(): void {
    const phase = this.world.phase;
    if (phase === 'BENCHMARK') {
      this.cancelBenchmark();
      return;
    }
    if (phase === 'SETTINGS') {
      this.closeSettings();
      return;
    }
    if (phase === 'CHARACTER_SELECT') {
      this.closeCharacterSelect();
      return;
    }
    if (phase === 'SKILL_TREE' || phase === 'CHARACTER_SHEET') {
      this.flow.closeOverlay();
      return;
    }
    this.togglePause();
  }

  // ---- UI Intents ----

  startGame(characterId = 'kensei', loadout?: Partial<CharacterLoadoutSelection>): void {
    this.audio.unlock();
    const resolved = loadout ? { ...loadLoadoutSelection(characterId), ...loadout } : loadLoadoutSelection(characterId);
    saveLoadoutSelection(characterId, resolved);
    this.world.reset(characterId, resolved);
    this.recentRewards = [];
    this.rewardsUntil = 0;
    this.combat.reset();
    this.waves.reset();
    this.accumulator = 0;
    this.hudTimer = 0;
    this.input.reset();
    this.transitionTo('PLAYING', null);
    // Reset camera after the phase switch so it frames gameplay, never the title/select showcase.
    this.renderer?.resetCamera(this.world);
  }

  restart(): void {
    this.startGame(this.world.character.id, this.world.loadout);
  }

  returnToTitle(): void {
    this.world.reset(this.world.character.id);
    this.recentRewards = [];
    this.rewardsUntil = 0;
    this.accumulator = 0;
    this.hudTimer = 0;
    this.input.reset();
    this.combat.reset();
    this.waves.reset();
    this.transitionTo('TITLE', null);
    // Phase is TITLE before resetting camera so the showcase framing is used.
    this.renderer?.resetCamera(this.world);
  }

  // ---- Settings & Benchmark ----

  openSettings(): void {
    const phase = this.world.phase;
    if (phase !== 'TITLE' && phase !== 'PAUSED') return;
    this.audio.unlock();
    this.transitionTo('SETTINGS', phase);
    this.renderer?.resetCamera(this.world);
  }

  closeSettings(): void {
    if (this.world.phase !== 'SETTINGS') return;
    if (this.world.returnPhase === 'PAUSED') {
      this.transitionTo('PAUSED', null);
      return;
    }
    // Settings/benchmark came from the title: reset the showcase world cleanly.
    this.world.reset(this.world.character.id);
    this.combat.reset();
    this.waves.reset();
    this.recentRewards = [];
    this.rewardsUntil = 0;
    this.accumulator = 0;
    this.hudTimer = 0;
    this.input.reset();
    this.transitionTo('TITLE', null);
    this.renderer?.resetCamera(this.world);
  }

  startBenchmark(choice: BenchmarkPresetChoice): void {
    this.audio.unlock();
    const characterId = this.world.character.id;
    const session = new BenchmarkSession(choice, characterId);
    this.world.reset(characterId);
    this.combat.reset();
    this.waves.reset();
    this.recentRewards = [];
    this.rewardsUntil = 0;
    this.accumulator = 0;
    this.hudTimer = 0;
    this.input.reset();
    prepareBenchmarkScenario(this);
    this.benchmark = session;
    this.renderer?.setQualityOverride?.(session.preset);
    this.renderer?.setFrameRateOverride?.(60);
    this.applyRenderInterval();
    this.transitionTo('BENCHMARK', 'SETTINGS');
    this.lastTimestamp = typeof performance !== 'undefined' ? performance.now() : 0;
    this.resetRenderSchedule();
    this.renderer?.resetCamera(this.world);
  }

  cancelBenchmark(): void {
    if (this.world.phase !== 'BENCHMARK') return;
    this.benchmark = null;
    this.renderer?.setQualityOverride?.(null);
    this.renderer?.setFrameRateOverride?.(null);
    this.applyRenderInterval();
    this.input.reset();
    this.world.events.clear();
    this.onBenchmarkLive?.(null);
    this.transitionTo('SETTINGS', 'TITLE');
    this.renderer?.resetCamera(this.world);
  }

  private completeBenchmark(): void {
    const session = this.benchmark;
    if (!session) return;
    this.benchmark = null;
    const result = session.finish(this);
    const history = saveBenchmarkResult(result);
    this.renderer?.setQualityOverride?.(null);
    this.renderer?.setFrameRateOverride?.(null);
    this.applyRenderInterval();
    this.input.reset();
    this.world.events.clear();
    this.onBenchmarkLive?.(null);
    this.onBenchmarkResult?.(result, history);
    this.transitionTo('SETTINGS', 'TITLE');
    this.renderer?.resetCamera(this.world);
  }

  emitBenchmarkLive(state: BenchmarkLiveState): void {
    this.onBenchmarkLive?.(state);
  }

  getQualityTier(): number | null {
    return this.renderer?.getQualityTier?.() ?? null;
  }

  openCharacterSelect(): void {
    this.audio.unlock();
    if (this.world.phase !== 'TITLE') return;
    this.renderer?.resetCamera(this.world);
    this.transitionTo('CHARACTER_SELECT', 'TITLE');
  }

  closeCharacterSelect(): void {
    if (this.world.phase !== 'CHARACTER_SELECT') return;
    this.renderer?.resetCamera(this.world);
    this.transitionTo('TITLE', null);
  }

  previewCharacter(characterId: string, loadout?: Partial<CharacterLoadoutSelection>): void {
    if (this.world.phase !== 'TITLE' && this.world.phase !== 'CHARACTER_SELECT') return;
    const resolved = loadout ? { ...loadLoadoutSelection(characterId), ...loadout } : loadLoadoutSelection(characterId);
    const sameChar = this.world.character.id === characterId;
    const sameLoadout =
      this.world.loadout.weapon === resolved.weapon &&
      this.world.loadout.passive === resolved.passive &&
      this.world.loadout.ability1 === resolved.ability1 &&
      this.world.loadout.ability2 === resolved.ability2;
    if (sameChar && sameLoadout) return;
    if (loadout) saveLoadoutSelection(characterId, resolved);
    const prevPhase = this.world.phase;
    const prevWeapon = this.world.weapon.id;
    this.world.reset(characterId, resolved);
    this.renderer?.resetCamera(this.world);
    this.transitionTo(prevPhase, this.world.returnPhase);
    const previewSound = this.world.weaponBehavior.previewSound;
    if (previewSound && (!sameChar || this.world.weapon.id !== prevWeapon)) {
      this.audio.unlock();
      this.world.events.push(previewSound, 0, 0, 0);
      this.world.events.drain(this.handleAudioEvent);
    } else if (!sameLoadout) {
      this.audio.unlock();
      this.world.events.push('skill_unlock', 0, 0, 0);
      this.world.events.drain(this.handleAudioEvent);
    }
  }

  toggleCharacterSheet(): void {
    const phase = this.world.phase;
    if (phase === 'PLAYING' || phase === 'PAUSED') {
      this.transitionTo('CHARACTER_SHEET', phase);
    } else if (phase === 'SKILL_TREE') {
      if (this.flow.mustSpendSkillPoints()) {
        this.flow.denySkillTreeExit();
        return;
      }
      this.transitionTo('CHARACTER_SHEET', this.world.returnPhase ?? 'PLAYING');
    } else if (phase === 'CHARACTER_SHEET') {
      this.flow.closeOverlay();
    }
  }

  togglePause(): void {
    if (this.world.phase === 'PLAYING') {
      this.transitionTo('PAUSED', null);
    } else if (this.world.phase === 'PAUSED') {
      if (this.flow.openSkillTreeGateIfNeeded('PAUSED')) return;
      this.transitionTo('PLAYING', null);
    }
  }

  toggleSkillTree(): void {
    const phase = this.world.phase;
    if (phase === 'PLAYING' || phase === 'PAUSED') {
      this.transitionTo('SKILL_TREE', phase);
    } else if (phase === 'CHARACTER_SHEET') {
      this.transitionTo('SKILL_TREE', this.world.returnPhase ?? 'PLAYING');
    } else if (phase === 'SKILL_TREE') {
      this.flow.closeOverlay();
    }
  }

  unlockSkill(nodeId: string): void {
    this.audio.unlock();
    if (this.world.unlockSkill(nodeId)) {
      this.pushSnapshot();
      if (this.world.phase === 'SKILL_TREE' && !this.flow.hasSpendableSkillPoint()) {
        this.flow.skillTreeAutoCloseTimer = SKILL_TREE_AUTO_CLOSE_SEC;
      }
    }
  }

  setTouchMoveVector(x: number, y: number): void {
    this.input.setTouchMoveVector(x, y);
  }

  triggerAbility(slot: 0 | 1): void {
    if (this.world.phase === 'CHEST_OPENING' && slot === 0) {
      this.audio.unlock();
      this.loot.hurryChestOpening(this.world);
      return;
    }
    if (this.world.phase !== 'PLAYING') return;
    this.audio.unlock();
    if (this.combat.triggerAbility(this.world, slot)) {
      this.pushSnapshot();
    }
  }

  toggleMute(): void {
    this.audio.unlock();
    settingsStore.update({ muted: !settingsStore.get().muted });
    this.pushSnapshot();
  }

  pickUpgrade(id: string): void {
    const w = this.world;
    if (w.phase !== 'LEVEL_UP' && w.phase !== 'CHEST') return;
    if (w.phase === 'CHEST' && w.chestRevealStage !== 'revealed') {
      this.flow.revealChest();
      return;
    }
    if (w.levelUpInputGuardTimer > 0) return;
    const choice = w.pendingChoices.find((c) => c.id === id);
    if (!choice) return;

    this.audio.unlock();
    if (choice.kind === 'item') {
      w.addItem(id);
    } else {
      w.progression.lastMutationWasNew = choice.stacks === 0;
      w.addMutation(id);
    }
    const { x, y } = w.player;
    const color = Number.parseInt(choice.accentColor.slice(1), 16);
    const item = choice.kind === 'item';
    const tier = choice.rarity === 'legendary' ? 3 : choice.rarity === 'rare' ? 2 : 1;
    const maxed = !choice.infinite && choice.stacks + 1 >= choice.maxStacks;
    const power = maxed ? 3 : item ? tier : Math.min(3, choice.stacks + 1);
    w.events.push(item ? 'item_taken' : 'mutation_taken', x, y, 24, 0, 0, power, color);
    w.spawnRingParticle(x, y, 4, 12, 65 + power * 15, color, 0.44, true);
    w.spawnRingParticle(x, y, 28, 44, 6, 0xffffff, 0.2, true);
    w.spawnParticleBurst(
      x,
      y,
      16,
      8 + power * 4,
      color,
      38,
      145,
      2,
      5,
      0.32,
      0.67,
      item ? -55 : 240,
      item ? 'ember' : 'spark',
      true,
    );
    const previous = w.elapsedSeconds < this.rewardsUntil ? this.recentRewards.slice(-2) : [];
    this.recentRewards = [...previous, choice];
    this.rewardsUntil = w.elapsedSeconds + 2.2;

    w.pendingChoices = [];
    w.isItemChestOpen = false;
    w.progression.activeMutationRollMode = null;
    w.activeChestRarity = null;
    w.chestRevealStage = 'none';
    w.chestRevealCount = 0;

    if (this.flow.checkPendingModals()) return;

    this.transitionTo('PLAYING', null);
  }

  pickUpgradeByIndex(index: number): void {
    if (this.world.phase !== 'LEVEL_UP' && this.world.phase !== 'CHEST') return;
    const choice = this.world.pendingChoices[index];
    if (choice) this.pickUpgrade(choice.id);
  }

  buildSnapshot(): HudSnapshot {
    return buildHudSnapshot(
      this.world,
      this.waves,
      this.audio.isMuted(),
      this.recentRewards,
      this.rewardsUntil,
    );
  }

  pushSnapshot(): void {
    this.onSnapshot?.(this.buildSnapshot());
  }
}
