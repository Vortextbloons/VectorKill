import { galeStepBehavior } from './galeStep';
import { starfallVolleyBehavior } from './starfallVolley';
import { tempestDrawBehavior } from './tempestDraw';
import type { AbilityBehavior } from './types';
import { vaultBackstepBehavior } from './vaultBackstep';

export * from './types';

export const ABILITY_BEHAVIORS = {
  gale_step: galeStepBehavior,
  tempest_draw: tempestDrawBehavior,
  vault_backstep: vaultBackstepBehavior,
  starfall_volley: starfallVolleyBehavior,
} as const satisfies Record<string, AbilityBehavior>;

export function getAbilityBehavior(id: string): AbilityBehavior | undefined {
  return (ABILITY_BEHAVIORS as Record<string, AbilityBehavior>)[id];
}
