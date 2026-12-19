import type { ABILITY_BEHAVIORS } from '../abilities';
import type { CHARACTER_MAP } from '../characters';
import type { ENEMY_ARCHETYPES } from '../enemies';
import type { ITEM_REGISTRY } from '../items';
import type { MUTATION_REGISTRY } from '../mutations';
import type { PASSIVE_BEHAVIORS } from '../passives';
import type { WEAPONS } from '../weapons';

export type WeaponId = keyof typeof WEAPONS;
export type EnemyArchetypeId = keyof typeof ENEMY_ARCHETYPES;
export type CharacterId = keyof typeof CHARACTER_MAP;
export type AbilityBehaviorId = keyof typeof ABILITY_BEHAVIORS;
export type PassiveBehaviorId = keyof typeof PASSIVE_BEHAVIORS;
export type ItemId = keyof typeof ITEM_REGISTRY;
export type MutationId = keyof typeof MUTATION_REGISTRY;
