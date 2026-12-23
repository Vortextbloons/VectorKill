import type { AbilityConfig } from './ability';
import type { CharacterPassiveConfig } from './character';
import type { MutationId, WeaponId } from './ids';
import type { SkillBranchConfig } from '../skillTrees';

export type LoadoutSlot = 'weapon' | 'passive' | 'ability1' | 'ability2';

export interface CharacterLoadoutSelection {
  weapon: string;
  passive: string;
  ability1: string;
  ability2: string;
}

export interface LoadoutOption {
  id: string;
  characterId: string;
  slot: LoadoutSlot;
  isDefault: boolean;
  name: string;
  subtitle: string;
  description: string;
  accentHex: string;
  accentColor: number;
  iconId: string;
  /** Present when slot === 'weapon' */
  weaponId?: WeaponId;
  /** Present when slot === 'passive' */
  passiveConfig?: CharacterPassiveConfig;
  /** Present when slot === 'ability1' | 'ability2' */
  abilityConfig?: AbilityConfig;
  /** Alternate skill tree branch that replaces this slot's branch when equipped. */
  skillBranch?: SkillBranchConfig;
  /** Mutations scoped specifically to this option (shown/rolled only when equipped). */
  mutations?: readonly MutationId[];
}
