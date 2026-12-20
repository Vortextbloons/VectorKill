import type { ActiveUpgrade } from './item';
import type { WeaponStats } from './weapon';

export type MutationRollMode = 'any' | 'new' | 'upgrade';

export interface UpgradeHookBase {
  id: string;
  name: string;
  description: string;
  maxStacks: number;
  accentColor: string;
  modifyStatsFlat?: (stats: WeaponStats, stacks: number) => void;
  modifyStatsMult?: (stats: WeaponStats, stacks: number) => void;
}

export interface UpgradeRegistryEntry {
  upgrade: ActiveUpgrade;
}
