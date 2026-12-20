import { getKillThresholdForChestIndex } from '../../data/items';
import type { ActiveUpgrade, ChestRevealStage, HudChoice, ItemRarity } from '../../data/types';

export class ProgressionState {
  revision = 0;
  activeMutations: ActiveUpgrade[] = [];
  activeItems: ActiveUpgrade[] = [];
  pendingChoices: HudChoice[] = [];
  isItemChestOpen = false;
  activeMutationRollMode: 'new' | 'upgrade' | null = null;
  lastMutationWasNew = false;
  activeChestRarity: ItemRarity | null = null;
  chestRevealStage: ChestRevealStage = 'none';
  chestRevealCount = 0;
  chestRevealTimer = 0;
  chestThresholdIndex = 0;
  prevChestKills = 0;
  nextChestKills = getKillThresholdForChestIndex(0);

  reset(): void {
    this.revision++;
    this.activeMutations = [];
    this.activeItems = [];
    this.pendingChoices = [];
    this.isItemChestOpen = false;
    this.activeMutationRollMode = null;
    this.lastMutationWasNew = false;
    this.activeChestRarity = null;
    this.chestRevealStage = 'none';
    this.chestRevealCount = 0;
    this.chestRevealTimer = 0;
    this.chestThresholdIndex = 0;
    this.prevChestKills = 0;
    this.nextChestKills = getKillThresholdForChestIndex(0);
  }

  getMutationStacks(id: string): number {
    for (let i = 0; i < this.activeMutations.length; i++) {
      const u = this.activeMutations[i]!;
      if (u.id === id) return u.stacks;
    }
    return 0;
  }

  getItemStacks(id: string): number {
    for (let i = 0; i < this.activeItems.length; i++) {
      const u = this.activeItems[i]!;
      if (u.id === id) return u.stacks;
    }
    return 0;
  }

  addMutation(id: string): void {
    this.revision++;
    for (let i = 0; i < this.activeMutations.length; i++) {
      const u = this.activeMutations[i]!;
      if (u.id === id) {
        u.stacks++;
        return;
      }
    }
    this.activeMutations.push({ id, stacks: 1 });
  }

  addItem(id: string): void {
    this.revision++;
    for (let i = 0; i < this.activeItems.length; i++) {
      const u = this.activeItems[i]!;
      if (u.id === id) {
        u.stacks++;
        return;
      }
    }
    this.activeItems.push({ id, stacks: 1 });
  }
}
