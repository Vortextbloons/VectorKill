export type ItemRarity = 'common' | 'rare' | 'legendary';

export type ChestSource = 'kill_threshold' | 'elite' | 'shrine';

export interface ActiveUpgrade {
  id: string;
  stacks: number;
}
