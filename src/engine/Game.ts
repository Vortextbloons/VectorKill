import { getEnemyArchetype } from '../data/enemies';
import {
  BURN_DURATION,
  WILDFIRE_REFRESH_BASE_RADIUS,
  WILDFIRE_REFRESH_STACK_RADIUS,
  getItemDefinition,
  rollItemChoices,
} from '../data/items';
import { getZoneAt } from '../data/maps';
import { getMutationDefinition, rollMutationChoices } from '../data/mutations';
import { canUnlockSkillNode, getSkillTreeForCharacter } from '../data/skillTrees';
import type {
  DamageSource,
  Enemy,
  HudChoice,
  HudMinimapPoint,
  HudSkillBranch,
  HudSnapshot,
  ItemRarity,
  RunPhase,
} from '../data/types';
import { AudioManager } from './AudioManager';
import { CombatSystem } from './combat/CombatSystem';
import type { SimEvent } from './Events';
import { InputManager } from './InputManager';
import { LootSystem } from './LootSystem';
import { PhysicsSystem, type PhysicsCallbacks } from './PhysicsSystem';
import { getDifficultyLabel, getEnemyLevel, WaveDirector } from './WaveDirector';
import { World } from './world/World';

export const FIXED_DT = 1 / 60;
const NO_REWARDS: readonly HudChoice[] = [];
const MAX_FRAME_DT = 0.05;
const HUD_PUSH_INTERVAL = 1 / 15; // 15Hz snapshot push
const LEVEL_UP_INPUT_GUARD_SEC = 0.25;
// Chest loot sits sealed for a short beat after the burst, then flips itself face-up card by card.
const CHEST_SEAL_HOLD_SEC = 0.45;
const CHEST_REVEAL_FIRST_SEC = 0.14;
const CHEST_REVEAL_INTERVAL_SEC = 0.17;
// Investing the last spendable point auto-closes the skill tree after the node's invest flourish (rank-wave animation) has played.
const SKILL_TREE_AUTO_CLOSE_SEC = 0.48;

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
  private skillTreeAutoCloseTimer = 0;
  private recentRewards: readonly HudChoice[] = [];
  private rewardsUntil = 0;

  // Stable bound callbacks (zero per-frame closure allocations)
  private readonly handleAudioEvent = (ev: SimEvent): void => {
    this.audio.handleEvent(ev);
  };
  private readonly handleSpawnAmbush = (cx: number, cy: number, count: number): void => {
    this.waves.spawnAmbushRing(this.world, cx, cy, count);
  };
  private readonly handleTickBleed = (enemy: Enemy, dmg: number): void => {
    this.combat.damage.applyDamage(this.world, {
      source: 'dot',
      target: enemy,
      baseDamage: dmg,
      dirX: -enemy.facingX,
      dirY: -enemy.facingY,
      fromPlayer: true,
      canCrit: false,
      applySourceModifiers: false,
      applyTargetModifiers: false,
      triggerOnHitHooks: false,
      triggerOnKillHooks: true,
      triggerPassiveHit: false,
      showDamageNumber: true,
    });
  };
  private readonly physicsCallbacks: PhysicsCallbacks;
  private readonly rafTick = (now: number): void => {
    if (!this.running) return;
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const frameDt = Math.max(0, Math.min(MAX_FRAME_DT, rawDt));

    this.frame(frameDt);
    this.rafId = requestAnimationFrame(this.rafTick);
  };

  constructor(callbacks?: { onSnapshot?: (snap: HudSnapshot) => void }) {
    this.onSnapshot = callbacks?.onSnapshot;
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
      onEnemyDamage: (enemy, baseDamage, dirX, dirY, source: DamageSource, isWallSlam = false) => {
        this.combat.damage.applyDamage(this.world, {
          source,
          target: enemy,
          baseDamage,
          dirX,
          dirY,
          fromPlayer: true,
          canCrit: false,
          applySourceModifiers: false,
          applyTargetModifiers: true,
          triggerOnHitHooks: false,
          triggerOnKillHooks: true,
          triggerPassiveHit: false,
          showDamageNumber: true,
          isWallSlam,
        });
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
          (src, rad, dmg) => this.combat.damage.triggerCatalystFracture(this.world, src, rad, dmg),
        );
      },
      onWildfireDashRefresh: (x, y, excludeId) => {
        const wfStacks = this.world.getItemStacks('ashen_talisman');
        const rad = WILDFIRE_REFRESH_BASE_RADIUS + Math.max(0, wfStacks - 1) * WILDFIRE_REFRESH_STACK_RADIUS;
        this.combat.statuses.refreshNearbyBurns(this.world, x, y, rad, BURN_DURATION, excludeId);
      },
      onRicochetShockwave: (x, y, excludeId) => {
        this.combat.damage.triggerRicochetShockwave(this.world, x, y, excludeId);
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

  /**
   * Centralized phase transition handler with optional remembered return phase.
   */
  transitionTo(next: RunPhase, returnPhase?: RunPhase | null): void {
    const w = this.world;
    w.phase = next;
    if (next !== 'SKILL_TREE') this.skillTreeAutoCloseTimer = 0;
    if (returnPhase !== undefined) {
      w.returnPhase = returnPhase;
    } else if (next === 'PLAYING' || next === 'TITLE' || next === 'GAME_OVER') {
      w.returnPhase = null;
    }
    if (next === 'PLAYING') {
      this.lastTimestamp = typeof performance !== 'undefined' ? performance.now() : 0;
    }
    this.pushSnapshot();
  }

  attachRenderer(renderer: GameRenderHost): void {
    this.renderer = renderer;
    renderer.resetCamera(this.world);
  }

  private readonly handleVisibilityChange = (): void => {
    // Background tabs / locked phones suspend rAF — park the run instead of
    // resuming into a pile-up the moment the player returns.
    if (typeof document !== 'undefined' && document.hidden && this.world.phase === 'PLAYING') {
      this.transitionTo('PAUSED', null);
    }
  };

  startLoop(): void {
    if (this.running) return;
    this.running = true;
    this.input.attach();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    this.lastTimestamp = performance.now();
    this.pushSnapshot();
    this.rafId = requestAnimationFrame(this.rafTick);
  }

  destroy(): void {
    this.running = false;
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

  private frame(frameDt: number): void {
    const w = this.world;

    if (w.phase === 'CHEST_OPENING') {
      const burst = this.loot.updateChestOpening(w, frameDt);
      this.physics.updateParticlesAndEffects(w, frameDt);
      w.events.drain(this.handleAudioEvent);
      if (burst) {
        if (!this.checkPendingModals()) {
          this.transitionTo('PLAYING', null);
        }
      }
      this.renderer?.render(w, frameDt);
      return;
    }

    if (w.phase === 'CHEST' && w.chestRevealStage === 'sealed') {
      w.chestRevealTimer -= frameDt;
      if (w.chestRevealTimer <= 0) {
        this.startChestReveal();
      }
    }

    if (w.phase === 'CHEST' && w.chestRevealStage === 'revealing') {
      w.chestRevealTimer -= frameDt;
      if (w.chestRevealTimer <= 0) {
        w.chestRevealCount = Math.min(w.pendingChoices.length, w.chestRevealCount + 1);
        w.events.push('chest_card', w.player.x, w.player.y, 24, 0, 0, w.chestRevealCount, 0xfbbf24);
        if (w.chestRevealCount >= w.pendingChoices.length) {
          w.chestRevealStage = 'revealed';
          w.chestRevealTimer = 0;
          w.events.push(
            'chest_reveal',
            w.player.x,
            w.player.y,
            24,
            0,
            0,
            w.activeChestRarity === 'legendary' ? 3 : w.activeChestRarity === 'rare' ? 2 : 1,
            0xfbbf24,
          );
          w.levelUpInputGuardTimer = Math.max(w.levelUpInputGuardTimer, 0.12);
        } else {
          w.chestRevealTimer = CHEST_REVEAL_INTERVAL_SEC;
        }
        this.pushSnapshot();
      }
    }

    if (w.phase === 'SKILL_TREE' && this.skillTreeAutoCloseTimer > 0) {
      this.skillTreeAutoCloseTimer -= frameDt;
      if (this.skillTreeAutoCloseTimer <= 0) {
        this.skillTreeAutoCloseTimer = 0;
        this.closeOverlay();
      }
    }

    if ((w.phase === 'LEVEL_UP' || w.phase === 'CHEST') && w.levelUpInputGuardTimer > 0) {
      w.levelUpInputGuardTimer = Math.max(0, w.levelUpInputGuardTimer - frameDt);
    }

    if (w.phase === 'PLAYING') {
      if (w.hitStopTimer > 0) {
        w.hitStopTimer = Math.max(0, w.hitStopTimer - frameDt);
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

      w.events.drain(this.handleAudioEvent);

      this.hudTimer += frameDt;
      if (this.hudTimer >= HUD_PUSH_INTERVAL) {
        this.hudTimer = 0;
        this.pushSnapshot();
      }
    } else if (w.phase === 'TITLE' || w.phase === 'CHARACTER_SELECT') {
      w.player.stridePhase = 0;
      w.events.clear();
    } else {
      w.events.drain(this.handleAudioEvent);
    }

    this.renderer?.render(w, frameDt);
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
        this.saveBestScores();
        this.transitionTo('GAME_OVER');
      }
      return;
    }

    w.elapsedSeconds += dt;

    const move = this.input.getWorldMoveVector();
    this.physics.updatePlayer(w, move, dt, this.physicsCallbacks);

    w.spatialHash.rebuild(w.enemies, w.activeEnemyCount);

    this.waves.update(w, dt);
    this.combat.updateAutoFire(w, dt);
    this.combat.updateProjectiles(w, dt);
    this.combat.updateSkyArrows(w, dt);
    this.combat.updateActiveSkillEffects(w, dt);

    this.physics.updateEnemies(w, dt, this.physicsCallbacks);

    this.combat.updateEnemyAttacksAndTelegraphs(w, dt);
    this.combat.updateItemEntities(w, dt);
    this.combat.updateMapInteractions(w, dt, this.handleSpawnAmbush);
    this.loot.update(w, dt);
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

    this.checkPendingModals();
  }

  /**
   * Drains pending chests & level-ups until a modal actually opens with choices.
   * When rewards are exhausted and fallback heals occur, continues processing the
   * queue and returns false so the caller cleanly resumes PLAYING. A held
   * spendable skill point forces the skill tree open instead of resuming.
   */
  checkPendingModals(): boolean {
    const w = this.world;
    let healed = false;

    while (w.player.pendingChests.length > 0 || w.player.pendingLevelUps > 0) {
      if (w.player.pendingChests.length > 0) {
        const rarity = w.player.pendingChests.shift()!;
        if (this.openChestModal(rarity)) {
          return true;
        }
        healed = true;
        continue;
      }
      if (w.player.pendingLevelUps > 0) {
        w.player.pendingLevelUps--;
        if (this.openMutationModal()) {
          return true;
        }
        healed = true;
      }
    }

    if (healed) {
      w.pendingChoices = [];
      w.isItemChestOpen = false;
      w.activeChestRarity = null;
      w.chestRevealStage = 'none';
      w.chestRevealCount = 0;
      // No internal PLAYING transition: callers resume (stepSimulation is
      // already PLAYING; closeOverlay honours its remembered return phase).
    }

    // Forced spend: queued rewards are claimed, but play cannot resume while
    // a spendable skill point is uninvested — the skill tree opens instead.
    if (this.openSkillTreeGateIfNeeded()) return true;
    return false;
  }

  private openChestModal(rarity: ItemRarity): boolean {
    const w = this.world;
    const choices = rollItemChoices(w.activeItems, rarity, 3);
    if (choices.length === 0) {
      w.healPlayer(30);
      w.acquireDamageNumber(w.player.x, w.player.y, 56, 30, false, false, true);
      return false;
    }
    w.pendingChoices = choices;
    w.isItemChestOpen = true;
    w.activeChestRarity = rarity;
    w.chestRevealStage = 'sealed';
    w.chestRevealCount = 0;
    w.chestRevealTimer = CHEST_SEAL_HOLD_SEC;
    w.levelUpInputGuardTimer = LEVEL_UP_INPUT_GUARD_SEC;
    this.transitionTo('CHEST', null);
    return true;
  }

  private openMutationModal(): boolean {
    const w = this.world;
    const choices = rollMutationChoices(w.activeMutations, w.weapon.id, 3, Math.random, w.character.id);
    if (choices.length === 0) {
      return this.openChestModal('rare');
    }
    w.pendingChoices = choices;
    w.isItemChestOpen = false;
    w.activeChestRarity = null;
    w.chestRevealStage = 'none';
    w.chestRevealCount = 0;
    w.chestRevealTimer = 0;
    w.levelUpInputGuardTimer = LEVEL_UP_INPUT_GUARD_SEC;
    this.transitionTo('LEVEL_UP', null);
    return true;
  }

  /** Sealed -> revealing: the rising charge sweep, then cards flip on their own (see frame()). */
  private startChestReveal(): void {
    const w = this.world;
    w.chestRevealStage = 'revealing';
    w.chestRevealCount = 0;
    w.chestRevealTimer = CHEST_REVEAL_FIRST_SEC;
    this.audio.unlock();
    w.events.push('chest_charge', w.player.x, w.player.y, 24, 0, 0, 1, 0xfbbf24);
    this.pushSnapshot();
  }

  /** Player skip-ahead only: chest loot now reveals itself, clicking just hurries it along. */
  revealChest(): void {
    const w = this.world;
    if (w.phase !== 'CHEST') return;
    if (w.chestRevealStage === 'sealed') {
      this.startChestReveal();
    } else if (w.chestRevealStage === 'revealing') {
      w.chestRevealCount = w.pendingChoices.length;
      w.chestRevealStage = 'revealed';
      w.chestRevealTimer = 0;
      w.events.push(
        'chest_reveal',
        w.player.x,
        w.player.y,
        24,
        0,
        0,
        w.activeChestRarity === 'legendary' ? 3 : w.activeChestRarity === 'rare' ? 2 : 1,
        0xfbbf24,
      );
      this.pushSnapshot();
    }
  }

  /** True while the skill tree holds a point the player could still spend (never traps a maxed tree). */
  private hasSpendableSkillPoint(): boolean {
    const w = this.world;
    if (w.player.skillPoints <= 0) return false;
    const tree = getSkillTreeForCharacter(w.character.id);
    return tree.branches.some((b) =>
      b.nodes.some((n) => canUnlockSkillNode(w.character.id, n.id, w.player.skillRanks, w.player.skillPoints)),
    );
  }

  private mustSpendSkillPoints(): boolean {
    return this.world.phase === 'SKILL_TREE' && this.hasSpendableSkillPoint();
  }

  /**
   * Opens the skill tree while a spendable point is held, so PLAYING cannot
   * resume until it is invested. Returns true when the tree is (or already
   * was) open. A maxed tree has no spendable node, so it never traps anyone.
   */
  private openSkillTreeGateIfNeeded(returnPhase: RunPhase = 'PLAYING'): boolean {
    if (!this.hasSpendableSkillPoint()) return false;
    if (this.world.phase !== 'SKILL_TREE') {
      this.transitionTo('SKILL_TREE', returnPhase);
    }
    return true;
  }

  private denySkillTreeExit(): void {
    const w = this.world;
    w.events.push('skill_denied', w.player.x, w.player.y, 24, 0, 0, w.player.skillPoints, 0xfbbf24);
    w.events.drain(this.handleAudioEvent);
  }

  private closeOverlay(): void {
    if (this.mustSpendSkillPoints()) {
      this.denySkillTreeExit();
      return;
    }
    // Rewards queued behind the (forced) skill tree open before resuming.
    if (this.checkPendingModals()) return;
    const next = this.world.returnPhase === 'PAUSED' ? 'PAUSED' : 'PLAYING';
    this.transitionTo(next, null);
  }

  private handleEscape(): void {
    if (this.world.phase === 'CHARACTER_SELECT') {
      this.closeCharacterSelect();
      return;
    }
    if (this.world.phase === 'SKILL_TREE' || this.world.phase === 'CHARACTER_SHEET') {
      this.closeOverlay();
      return;
    }
    this.togglePause();
  }

  // ---- UI Intents ----

  startGame(characterId = 'kensei'): void {
    this.audio.unlock();
    this.world.reset(characterId);
    this.recentRewards = [];
    this.combat.reset();
    this.waves.reset();
    this.accumulator = 0;
    this.hudTimer = 0;
    this.renderer?.resetCamera(this.world);
    this.transitionTo('PLAYING', null);
  }

  restart(): void {
    this.startGame(this.world.character.id);
  }

  returnToTitle(): void {
    this.world.reset(this.world.character.id);
    this.combat.reset();
    this.waves.reset();
    this.renderer?.resetCamera(this.world);
    this.transitionTo('TITLE', null);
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

  previewCharacter(characterId: string): void {
    if (this.world.phase !== 'TITLE' && this.world.phase !== 'CHARACTER_SELECT') return;
    if (this.world.character.id === characterId) return;
    const prevPhase = this.world.phase;
    this.world.reset(characterId);
    this.renderer?.resetCamera(this.world);
    this.transitionTo(prevPhase, this.world.returnPhase);
  }

  toggleCharacterSheet(): void {
    const phase = this.world.phase;
    if (phase === 'PLAYING' || phase === 'PAUSED') {
      this.transitionTo('CHARACTER_SHEET', phase);
    } else if (phase === 'SKILL_TREE') {
      if (this.mustSpendSkillPoints()) {
        this.denySkillTreeExit();
        return;
      }
      this.transitionTo('CHARACTER_SHEET', this.world.returnPhase ?? 'PLAYING');
    } else if (phase === 'CHARACTER_SHEET') {
      this.closeOverlay();
    }
  }

  togglePause(): void {
    if (this.world.phase === 'PLAYING') {
      this.transitionTo('PAUSED', null);
    } else if (this.world.phase === 'PAUSED') {
      // Never resume into PLAYING holding a spendable skill point.
      if (this.openSkillTreeGateIfNeeded('PAUSED')) return;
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
      this.closeOverlay();
    }
  }

  unlockSkill(nodeId: string): void {
    this.audio.unlock();
    if (this.world.unlockSkill(nodeId)) {
      this.pushSnapshot();
      // Investing the last spendable point dismisses the (forced) tree on its
      // own instead of leaving the player to hunt for the close button. Points
      // still held keep the tree open; investing from the character sheet does
      // not close that screen.
      if (this.world.phase === 'SKILL_TREE' && !this.hasSpendableSkillPoint()) {
        this.skillTreeAutoCloseTimer = SKILL_TREE_AUTO_CLOSE_SEC;
      }
    }
  }

  /** Virtual touch-stick input from the HUD joystick (screen space, magnitude 0..1). */
  setTouchMoveVector(x: number, y: number): void {
    this.input.setTouchMoveVector(x, y);
  }

  triggerAbility(slot: 0 | 1): void {
    // Space / tap during the chest cinematic hurries the seal toward its burst.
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
    this.audio.toggleMute();
    this.pushSnapshot();
  }

  pickUpgrade(id: string): void {
    const w = this.world;
    if (w.phase !== 'LEVEL_UP' && w.phase !== 'CHEST') return;
    if (w.phase === 'CHEST' && w.chestRevealStage !== 'revealed') {
      this.revealChest();
      return;
    }
    if (w.levelUpInputGuardTimer > 0) return;
    const choice = w.pendingChoices.find((c) => c.id === id);
    if (!choice) return;

    this.audio.unlock();
    if (choice.kind === 'item') {
      w.addItem(id);
    } else {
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
    w.spawnParticleBurst(x, y, 16, 8 + power * 4, color, 38, 145, 2, 5, 0.32, 0.67, item ? -55 : 240, item ? 'ember' : 'spark', true);
    // Keep chained choices visible together once the final modal closes.
    const previous = w.elapsedSeconds < this.rewardsUntil ? this.recentRewards.slice(-2) : [];
    this.recentRewards = [...previous, choice];
    this.rewardsUntil = w.elapsedSeconds + 2.2;

    w.pendingChoices = [];
    w.isItemChestOpen = false;
    w.activeChestRarity = null;
    w.chestRevealStage = 'none';
    w.chestRevealCount = 0;

    if (this.checkPendingModals()) return;

    this.transitionTo('PLAYING', null);
  }

  pickUpgradeByIndex(index: number): void {
    if (this.world.phase !== 'LEVEL_UP' && this.world.phase !== 'CHEST') return;
    const choice = this.world.pendingChoices[index];
    if (choice) this.pickUpgrade(choice.id);
  }

  buildSnapshot(): HudSnapshot {
    const w = this.world;
    const p = w.player;
    const zone = getZoneAt(w.map, p.x, p.y);
    const tree = getSkillTreeForCharacter(w.character.id);

    let totalSkillPointsInvested = 0;
    let totalSkillPointsMax = 0;
    const skillBranches: HudSkillBranch[] = tree.branches.map((b) => {
      let investedPoints = 0;
      let maxPoints = 0;
      const nodes = b.nodes.map((n) => {
        const rank = p.skillRanks[n.id] ?? 0;
        investedPoints += rank;
        maxPoints += n.maxRank;
        return {
          id: n.id,
          branchId: n.branchId,
          tier: n.tier,
          name: n.name,
          description: n.description,
          shape: n.shape,
          isKeystone: n.isKeystone,
          rank,
          maxRank: n.maxRank,
          currentEffect: rank > 0 && n.formatRank ? n.formatRank(rank) : '',
          nextEffect: rank < n.maxRank && n.formatRank ? n.formatRank(rank + 1) : '',
          unlocked: rank > 0,
          maxed: rank >= n.maxRank,
          canUnlock: canUnlockSkillNode(w.character.id, n.id, p.skillRanks, p.skillPoints),
          prereqIds: n.prereqIds,
          prereqMode: n.prereqMode,
          x: n.x,
          y: n.y,
          accentHex: n.accentHex,
        };
      });
      totalSkillPointsInvested += investedPoints;
      totalSkillPointsMax += maxPoints;
      return {
        id: b.id,
        name: b.name,
        slotLabel: b.slotLabel,
        accentHex: b.accentHex,
        investedPoints,
        maxPoints,
        nodes,
      };
    });

    const boss = this.waves.activeBoss;
    const bossArchetype = boss ? getEnemyArchetype(boss.archetypeId) : undefined;
    const phases = bossArchetype?.boss?.phases;
    const nextBoss = this.waves.nextBoss;
    const enemyLevel = getEnemyLevel(w.elapsedSeconds, p.level);
    const eliteDots: HudMinimapPoint[] = [];
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.active && (e.isElite || e === boss) && e.state === 'alive') {
        eliteDots.push({ x: e.x, y: e.y });
      }
    }

    const chestDots: HudMinimapPoint[] = [];
    for (let i = 0; i < w.activeChestCount; i++) {
      const chest = w.chests[i]!;
      if (chest.active) {
        chestDots.push({ x: chest.x, y: chest.y, rarity: chest.rarity });
      }
    }

    const brazierDots: HudMinimapPoint[] = [];
    for (let i = 0; i < w.braziers.length; i++) {
      const b = w.braziers[i]!;
      if (!b.destroyed) {
        brazierDots.push({ x: b.x, y: b.y });
      }
    }

    const ab0 = w.character.abilities[0];
    const ab1 = w.character.abilities[1];
    const rt0 = p.abilities[0];
    const rt1 = p.abilities[1];
    const cs = w.computedWeaponStats;
    const rate = 1 / Math.max(0.01, cs.cooldown);
    const avgCritMult = 1 + cs.critChance * (cs.critMultiplier - 1);

    return {
      phase: w.phase,
      characterId: w.character.id,
      characterName: w.character.name,
      weaponName: w.weapon.name,
      passiveName: w.character.passive.name,
      passiveShortLabel: w.character.passive.shortLabel,
      passiveAccentHex: w.character.passive.accentHex,
      passiveOverdrive: p.momentum >= 0.99 || p.passiveOverdriveTimer > 0,
      hp: Math.ceil(p.hp),
      maxHp: p.maxHp,
      xp: Math.floor(p.xp),
      xpToNext: p.xpToNext,
      level: p.level,
      recentRewards: w.elapsedSeconds < this.rewardsUntil ? this.recentRewards : NO_REWARDS,
      shieldHp: p.shieldHp,
      shieldMax: p.shieldMax,
      elapsedSeconds: w.elapsedSeconds,
      kills: w.kills,
      eliteKills: w.eliteKills,
      nextChestKills: w.nextChestKills,
      prevChestKills: w.prevChestKills,
      momentum: p.momentum,
      skillPoints: p.skillPoints,
      skillTreeName: tree.name,
      skillTreeOriginName: tree.originName,
      skillTreeOriginX: tree.originX,
      skillTreeOriginY: tree.originY,
      totalSkillPointsInvested,
      totalSkillPointsMax,
      skillBranches,
      abilities: [
        {
          id: ab0.id,
          slot: 0,
          name: ab0.name,
          keyLabel: ab0.keyLabel,
          description: ab0.description,
          flashing: rt0.flashTimer > 0,
          charges: rt0.charges,
          maxCharges: rt0.maxCharges,
          cooldownLeft: rt0.cooldownLeft,
          cooldownMax: rt0.cooldownMax,
          accentHex: ab0.accentHex,
        },
        {
          id: ab1.id,
          slot: 1,
          name: ab1.name,
          keyLabel: ab1.keyLabel,
          description: ab1.description,
          flashing: rt1.flashTimer > 0,
          charges: rt1.charges,
          maxCharges: rt1.maxCharges,
          cooldownLeft: rt1.cooldownLeft,
          cooldownMax: rt1.cooldownMax,
          accentHex: ab1.accentHex,
        },
      ],
      isItemChest: w.isItemChestOpen,
      activeChestRarity: w.activeChestRarity,
      chestRevealStage: w.chestRevealStage,
      chestRevealCount: w.chestRevealCount,
      activeMutations: w.activeMutations.map((u) => {
        const def = getMutationDefinition(u.id);
        const cat = def?.category ?? (def?.weaponId ? 'weapon' : 'universal');
        const slotBadge =
          def?.slotBadge ?? (cat === 'weapon' ? 'WEAPON' : cat === 'passive' ? 'PASSIVE' : cat === 'ability' ? 'ABILITY' : 'UNIVERSAL');
        return {
          id: u.id,
          name: def?.name ?? u.id,
          description: def?.description ?? '',
          locksOut: def?.locksOut,
          slotBadge,
          stacks: u.stacks,
          maxStacks: def?.maxStacks ?? 999,
          infinite: def?.infinite ?? true,
          tags: def ? [...def.tags] : [],
          isMutation: true,
          accentColor: def?.accentColor ?? '#38bdf8',
        };
      }),
      activeItems: w.activeItems.map((u) => {
        const def = getItemDefinition(u.id);
        return {
          id: u.id,
          name: def?.name ?? u.id,
          description: def?.description ?? '',
          synergyHint: def?.synergyHint,
          stacks: u.stacks,
          maxStacks: def?.maxStacks ?? 999,
          infinite: def?.infinite ?? true,
          tags: def ? [...def.tags] : [],
          isMutation: false,
          rarity: def?.rarity ?? 'common',
          accentColor: def?.accentColor ?? '#94a3b8',
        };
      }),
      stats: {
        damage: Math.round(cs.damage),
        attackRate: rate,
        dpsEstimate: Math.round(cs.damage * cs.projectileCount * rate * avgCritMult),
        critChance: cs.critChance,
        critMultiplier: cs.critMultiplier,
        projectileCount: cs.projectileCount,
        pierce: cs.pierce,
        area: cs.area,
        range: Math.round(cs.range),
        projectileSpeed: Math.round(cs.projectileSpeed),
        knockbackXY: Math.round(cs.knockbackXY),
        knockbackZ: Math.round(cs.knockbackZ),
        moveSpeed: Math.round(p.moveSpeed),
        magnetRadius: Math.round(p.magnetRadius),
        damageReduction: cs.damageReduction,
        displacementResist: cs.displacementResist,
        abilityCooldownMult: cs.abilityCooldownMult,
        phoenixCooldown: p.phoenixKillsLeft,
        hasPhoenix: w.statResolver.hasReviveItem,
      },
      pendingChoices: w.pendingChoices.map((c) => ({ ...c, tags: [...c.tags] })),
      muted: this.audio.isMuted(),
      bestTimeSeconds: w.bestTimeSeconds,
      bestKills: w.bestKills,
      wavePhase: w.wavePhase,
      nextEliteSeconds: w.nextEliteSeconds,
      enemyLevel,
      difficultyLabel: getDifficultyLabel(enemyLevel),
      boss: boss && bossArchetype && phases ? {
        name: bossArchetype.name,
        phase: boss.bossPhase + 1,
        phaseName: phases[boss.bossPhase]!.name,
        phaseCount: phases.length,
        phaseBreaks: phases.slice(1).map((phase) => phase.healthThreshold),
        health: Math.max(0, boss.hp / boss.maxHp),
        arriving: boss.spawnDelay > 0,
        color: '#' + bossArchetype.appearance.accentColor.toString(16).padStart(6, '0'),
      } : null,
      nextBoss: nextBoss?.boss ? {
        name: nextBoss.name,
        earliestSeconds: nextBoss.boss.earliestSeconds,
        requiredLevel: nextBoss.boss.playerLevel,
        arrivalSeconds: w.elapsedSeconds + this.waves.getNextBossSeconds(w),
      } : null,
      damageDealt: Math.round(w.damageDealt),
      pillarsBroken: w.pillarsBroken,
      zoneId: zone.id,
      zoneName: zone.name,
      zoneAccentHex: zone.accentHex,
      wrathBuffSeconds: p.wrathBuffTimer,
      slipstreamSeconds: p.slipstreamTimer,
      mapHalfWidth: w.map.halfWidth,
      mapHalfHeight: w.map.halfHeight,
      playerX: p.x,
      playerY: p.y,
      playerFacingAngle: p.facingAngle,
      shrineDots: w.shrines.map((s) => ({
        id: s.id,
        kind: s.kind,
        x: s.x,
        y: s.y,
        ready: s.cooldownLeft <= 0,
        progress: s.chargeProgress,
        accentHex: s.accentHex,
      })),
      eliteDots,
      chestDots,
      brazierDots,
      shrinesActivated: w.shrinesActivated,
    };
  }

  pushSnapshot(): void {
    this.onSnapshot?.(this.buildSnapshot());
  }
}
