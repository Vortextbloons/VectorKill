import { getLoadoutOptionIds, resolveSkillTree } from '../data/loadouts';
import { rollItemChoices } from '../data/items';
import { getNextMutationRollMode, rollMutationChoices } from '../data/mutations';
import { canUnlockSkillNode } from '../data/skillTrees';
import type { ItemRarity, RunPhase } from '../data/types';
import type { World } from './world/World';

const LEVEL_UP_INPUT_GUARD_SEC = 0.25;
// Chests drop a single item — no choice to make, take what you opened.
export const CHEST_ITEM_COUNT = 1;
// Chest loot sits sealed for a short beat after the burst, then flips itself face-up card by card.
const CHEST_SEAL_HOLD_SEC = 0.45;
const CHEST_REVEAL_FIRST_SEC = 0.14;
const CHEST_REVEAL_INTERVAL_SEC = 0.17;
// Investing the last spendable point auto-closes the skill tree after the node's invest flourish plays.
export const SKILL_TREE_AUTO_CLOSE_SEC = 0.48;

export interface RunFlowHost {
  readonly world: World;
  unlockAudio(): void;
  drainAudio(): void;
  pushSnapshot(): void;
  resetTimestamp(): void;
}

/**
 * Owns phase transitions, chest/level-up modal queuing, chest reveal staging,
 * and spendable-skill-point overlay gating.
 */
export class RunFlowController {
  skillTreeAutoCloseTimer = 0;

  constructor(private readonly host: RunFlowHost) {}

  transitionTo(next: RunPhase, returnPhase?: RunPhase | null): void {
    const w = this.host.world;
    w.phase = next;
    if (next !== 'SKILL_TREE') this.skillTreeAutoCloseTimer = 0;
    if (returnPhase !== undefined) {
      w.returnPhase = returnPhase;
    } else if (next === 'PLAYING' || next === 'TITLE' || next === 'GAME_OVER') {
      w.returnPhase = null;
    }
    if (next === 'PLAYING') {
      this.host.resetTimestamp();
    }
    this.host.pushSnapshot();
  }

  tick(frameDt: number): void {
    const w = this.host.world;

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
        this.host.pushSnapshot();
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
  }

  checkPendingModals(): boolean {
    const w = this.host.world;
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
      w.progression.activeMutationRollMode = null;
      w.activeChestRarity = null;
      w.chestRevealStage = 'none';
      w.chestRevealCount = 0;
    }

    if (this.openSkillTreeGateIfNeeded()) return true;
    return false;
  }

  private openChestModal(rarity: ItemRarity): boolean {
    const w = this.host.world;
    const choices = rollItemChoices(w.activeItems, rarity, CHEST_ITEM_COUNT, w.rng.loot.next);
    if (choices.length === 0) {
      w.healPlayer(30);
      w.acquireDamageNumber(w.player.x, w.player.y, 56, 30, false, false, true);
      return false;
    }
    w.pendingChoices = choices;
    w.isItemChestOpen = true;
    w.progression.activeMutationRollMode = null;
    w.activeChestRarity = rarity;
    w.chestRevealStage = 'sealed';
    w.chestRevealCount = 0;
    w.chestRevealTimer = CHEST_SEAL_HOLD_SEC;
    w.levelUpInputGuardTimer = LEVEL_UP_INPUT_GUARD_SEC;
    this.transitionTo('CHEST', null);
    return true;
  }

  private openMutationModal(): boolean {
    const w = this.host.world;
    const preferredMode = getNextMutationRollMode(w.activeMutations.length, w.progression.lastMutationWasNew);
    let mode: 'new' | 'upgrade' = preferredMode;
    const loadoutIds = getLoadoutOptionIds(w.character.id, w.loadout);
    let choices = rollMutationChoices(
      w.activeMutations,
      w.weapon.id,
      3,
      w.rng.loot.next,
      w.character.id,
      mode,
      loadoutIds,
    );
    if (choices.length === 0) {
      mode = preferredMode === 'new' ? 'upgrade' : 'new';
      choices = rollMutationChoices(
        w.activeMutations,
        w.weapon.id,
        3,
        w.rng.loot.next,
        w.character.id,
        mode,
        loadoutIds,
      );
    }
    if (choices.length === 0) {
      return this.openChestModal('rare');
    }
    w.pendingChoices = choices;
    w.isItemChestOpen = false;
    w.progression.activeMutationRollMode = mode;
    w.activeChestRarity = null;
    w.chestRevealStage = 'none';
    w.chestRevealCount = 0;
    w.chestRevealTimer = 0;
    w.levelUpInputGuardTimer = LEVEL_UP_INPUT_GUARD_SEC;
    this.transitionTo('LEVEL_UP', null);
    return true;
  }

  private startChestReveal(): void {
    const w = this.host.world;
    w.chestRevealStage = 'revealing';
    w.chestRevealCount = 0;
    w.chestRevealTimer = CHEST_REVEAL_FIRST_SEC;
    this.host.unlockAudio();
    w.events.push('chest_charge', w.player.x, w.player.y, 24, 0, 0, 1, 0xfbbf24);
    this.host.pushSnapshot();
  }

  revealChest(): void {
    const w = this.host.world;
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
      this.host.pushSnapshot();
    }
  }

  hasSpendableSkillPoint(): boolean {
    const w = this.host.world;
    if (w.player.skillPoints <= 0) return false;
    const tree = resolveSkillTree(w.character.id, w.loadout);
    return tree.branches.some((b) =>
      b.nodes.some((n) => canUnlockSkillNode(w.character.id, n.id, w.player.skillRanks, w.player.skillPoints)),
    );
  }

  mustSpendSkillPoints(): boolean {
    return this.host.world.phase === 'SKILL_TREE' && this.hasSpendableSkillPoint();
  }

  openSkillTreeGateIfNeeded(returnPhase: RunPhase = 'PLAYING'): boolean {
    if (!this.hasSpendableSkillPoint()) return false;
    if (this.host.world.phase !== 'SKILL_TREE') {
      this.transitionTo('SKILL_TREE', returnPhase);
    }
    return true;
  }

  denySkillTreeExit(): void {
    const w = this.host.world;
    w.events.push('skill_denied', w.player.x, w.player.y, 24, 0, 0, w.player.skillPoints, 0xfbbf24);
    this.host.drainAudio();
  }

  closeOverlay(): void {
    if (this.mustSpendSkillPoints()) {
      this.denySkillTreeExit();
      return;
    }
    if (this.checkPendingModals()) return;
    const next = this.host.world.returnPhase === 'PAUSED' ? 'PAUSED' : 'PLAYING';
    this.transitionTo(next, null);
  }
}
