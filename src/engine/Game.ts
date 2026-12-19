import { getItemDefinition, rollItemChoices } from '../data/items';
import { getZoneAt } from '../data/maps';
import { getMutationDefinition, rollMutationChoices } from '../data/mutations';
import { canUnlockSkillNode, getSkillTreeForCharacter } from '../data/skillTrees';
import type { HudMinimapPoint, HudSkillBranch, HudSnapshot, ItemRarity } from '../data/types';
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

      w.events.drain((ev) => {
        this.audio.handleEvent(ev);
      });

      this.hudTimer += frameDt;
      if (this.hudTimer >= HUD_PUSH_INTERVAL) {
        this.hudTimer = 0;
        this.pushSnapshot();
      }
    } else if (w.phase === 'TITLE' || w.phase === 'CHARACTER_SELECT') {
      w.player.stridePhase = 0;
      w.events.clear();
    } else {
      w.events.drain((ev) => {
        this.audio.handleEvent(ev);
      });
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
        w.phase = 'GAME_OVER';
        this.saveBestScores();
        this.pushSnapshot();
      }
      return;
    }

    w.elapsedSeconds += dt;

    const move = this.input.getWorldMoveVector();
    this.physics.updatePlayer(w, move, dt, (dx, dy, dirX, dirY, isFinish) => {
      if (w.player.dashKind === 'gale_step') {
        this.combat.handleDashHit(w, dx, dy, dirX, dirY, isFinish);
      }
    });

    w.spatialHash.rebuild(w.enemies, w.activeEnemyCount);

    this.waves.update(w, dt);
    this.combat.updateAutoFire(w, dt);
    this.combat.updateProjectiles(w, dt);
    this.combat.updateSkyArrows(w, dt);

    this.physics.updateEnemies(
      w,
      dt,
      (enemy, dirX, dirY, fromPlayer) => this.combat.killEnemy(w, enemy, dirX, dirY, fromPlayer),
      (enemy) => this.combat.handleLandingAoe(w, enemy),
    );

    this.combat.updateEnemyAttacksAndTelegraphs(w, dt);
    this.combat.updateMapInteractions(w, dt, (cx, cy, count) =>
      this.waves.spawnAmbushRing(w, cx, cy, count),
    );
    this.loot.update(w, dt);
    this.physics.updateParticlesAndEffects(w, dt);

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

  private checkPendingModals(): boolean {
    const w = this.world;
    if (w.player.pendingChests.length > 0) {
      const rarity = w.player.pendingChests.shift()!;
      this.openChestModal(rarity);
      return true;
    }
    if (w.player.pendingLevelUps > 0) {
      w.player.pendingLevelUps--;
      this.openMutationModal();
      return true;
    }
    return false;
  }

  private openChestModal(rarity: ItemRarity): void {
    const w = this.world;
    const choices = rollItemChoices(w.activeItems, rarity, 3);
    if (choices.length === 0) {
      w.player.hp = Math.min(w.player.maxHp, w.player.hp + 30);
      this.pushSnapshot();
      return;
    }
    w.pendingChoices = choices;
    w.isItemChestOpen = true;
    w.activeChestRarity = rarity;
    w.phase = 'CHEST';
    w.levelUpInputGuardTimer = LEVEL_UP_INPUT_GUARD_SEC;
    this.pushSnapshot();
  }

  private openMutationModal(): void {
    const w = this.world;
    const choices = rollMutationChoices(w.activeMutations, w.weapon.id, 3);
    if (choices.length === 0) {
      // If every mutation is maxed out, reward a Rare item roll instead
      this.openChestModal('rare');
      return;
    }
    w.pendingChoices = choices;
    w.isItemChestOpen = false;
    w.activeChestRarity = null;
    w.phase = 'LEVEL_UP';
    w.levelUpInputGuardTimer = LEVEL_UP_INPUT_GUARD_SEC;
    this.pushSnapshot();
  }

  private handleEscape(): void {
    if (this.world.phase === 'CHARACTER_SELECT') {
      this.closeCharacterSelect();
      return;
    }
    if (this.world.phase === 'SKILL_TREE' || this.world.phase === 'CHARACTER_SHEET') {
      this.world.phase = 'PLAYING';
      this.lastTimestamp = performance.now();
      this.pushSnapshot();
      return;
    }
    this.togglePause();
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

  openCharacterSelect(): void {
    this.audio.unlock();
    if (this.world.phase !== 'TITLE') return;
    this.world.phase = 'CHARACTER_SELECT';
    this.renderer?.resetCamera(this.world);
    this.pushSnapshot();
  }

  closeCharacterSelect(): void {
    if (this.world.phase !== 'CHARACTER_SELECT') return;
    this.world.phase = 'TITLE';
    this.renderer?.resetCamera(this.world);
    this.pushSnapshot();
  }

  previewCharacter(characterId: string): void {
    if (this.world.phase !== 'TITLE' && this.world.phase !== 'CHARACTER_SELECT') return;
    if (this.world.character.id === characterId) return;
    const prevPhase = this.world.phase;
    this.world.reset(characterId);
    this.world.phase = prevPhase;
    this.renderer?.resetCamera(this.world);
    this.pushSnapshot();
  }

  toggleCharacterSheet(): void {
    if (this.world.phase === 'PLAYING' || this.world.phase === 'SKILL_TREE' || this.world.phase === 'PAUSED') {
      this.world.phase = 'CHARACTER_SHEET';
      this.pushSnapshot();
    } else if (this.world.phase === 'CHARACTER_SHEET') {
      this.world.phase = 'PLAYING';
      this.lastTimestamp = performance.now();
      this.pushSnapshot();
    }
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

  toggleSkillTree(): void {
    if (this.world.phase === 'PLAYING' || this.world.phase === 'CHARACTER_SHEET' || this.world.phase === 'PAUSED') {
      this.world.phase = 'SKILL_TREE';
      this.pushSnapshot();
    } else if (this.world.phase === 'SKILL_TREE') {
      this.world.phase = 'PLAYING';
      this.lastTimestamp = performance.now();
      this.pushSnapshot();
    }
  }

  unlockSkill(nodeId: string): void {
    this.audio.unlock();
    if (this.world.unlockSkill(nodeId)) {
      this.pushSnapshot();
    }
  }

  triggerAbility(slot: 0 | 1): void {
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
    if (w.levelUpInputGuardTimer > 0) return;
    const choice = w.pendingChoices.find((c) => c.id === id);
    if (!choice) return;

    this.audio.unlock();
    if (choice.kind === 'item') {
      w.addItem(id);
    } else {
      w.addMutation(id);
    }
    w.pendingChoices = [];
    w.isItemChestOpen = false;
    w.activeChestRarity = null;

    if (this.checkPendingModals()) return;

    w.phase = 'PLAYING';
    this.lastTimestamp = performance.now();
    this.pushSnapshot();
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

    const skillBranches: HudSkillBranch[] = tree.branches.map((b) => ({
      id: b.id,
      name: b.name,
      accentHex: b.accentHex,
      nodes: b.nodes.map((n) => ({
        id: n.id,
        branchId: n.branchId,
        tier: n.tier,
        name: n.name,
        description: n.description,
        isKeystone: n.isKeystone,
        unlocked: p.unlockedSkills.includes(n.id),
        canUnlock: canUnlockSkillNode(w.character.id, n.id, p.unlockedSkills, p.skillPoints),
        prereqId: n.prereqId,
        accentHex: n.accentHex,
      })),
    }));

    const eliteDots: HudMinimapPoint[] = [];
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.active && e.isElite && e.state === 'alive') {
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
      elapsedSeconds: w.elapsedSeconds,
      kills: w.kills,
      eliteKills: w.eliteKills,
      nextChestKills: w.nextChestKills,
      prevChestKills: w.prevChestKills,
      momentum: p.momentum,
      skillPoints: p.skillPoints,
      skillTreeName: tree.name,
      skillBranches,
      abilities: [
        {
          id: ab0.id,
          slot: 0,
          name: ab0.name,
          keyLabel: ab0.keyLabel,
          description: ab0.description,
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
          charges: rt1.charges,
          maxCharges: rt1.maxCharges,
          cooldownLeft: rt1.cooldownLeft,
          cooldownMax: rt1.cooldownMax,
          accentHex: ab1.accentHex,
        },
      ],
      isItemChest: w.isItemChestOpen,
      activeChestRarity: w.activeChestRarity,
      activeMutations: w.activeMutations.map((u) => {
        const def = getMutationDefinition(u.id);
        return {
          id: u.id,
          name: def?.name ?? u.id,
          description: def?.description ?? '',
          stacks: u.stacks,
          maxStacks: def?.maxStacks ?? 3,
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
          maxStacks: def?.maxStacks ?? 5,
          tags: def ? [...def.tags] : [],
          isMutation: false,
          rarity: def?.rarity ?? 'common',
          accentColor: def?.accentColor ?? '#94a3b8',
        };
      }),
      stats: (() => {
        const cs = w.computedWeaponStats;
        const rate = 1 / Math.max(0.01, cs.cooldown);
        const avgCritMult = 1 + cs.critChance * (cs.critMultiplier - 1);
        return {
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
          abilityCooldownMult: cs.abilityCooldownMult,
          phoenixCooldown: p.phoenixCooldown,
          hasPhoenix: w.getItemStacks('phoenix_ember') > 0,
        };
      })(),
      pendingChoices: w.pendingChoices.map((c) => ({ ...c, tags: [...c.tags] })),
      muted: this.audio.isMuted(),
      bestTimeSeconds: w.bestTimeSeconds,
      bestKills: w.bestKills,
      wavePhase: w.wavePhase,
      nextEliteSeconds: w.nextEliteSeconds,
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
