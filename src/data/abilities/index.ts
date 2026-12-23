import { jetRam, forgeBastion } from './forge';
import { mirrorLensBehavior, prismShiftBehavior } from './prism';
import { galeStepBehavior } from './galeStep';
import { piercingDawnBehavior } from './piercingDawn';
import { starfallVolleyBehavior } from './starfallVolley';
import { tempestDrawBehavior } from './tempestDraw';
import { backstepFanBehavior } from './backstepFan';
import { afterburnerVaultBehavior } from './afterburnerVault';
import { prismConduitBehavior } from './prismConduit';
import type { AbilityBehavior } from './types';

export * from './types';

export const ABILITY_BEHAVIORS = {
  jet_ram: jetRam,
  forge_bastion: forgeBastion,
  gale_step: galeStepBehavior,
  tempest_draw: tempestDrawBehavior,
  piercing_dawn: piercingDawnBehavior,
  starfall_volley: starfallVolleyBehavior,
  prism_shift: prismShiftBehavior,
  mirror_lens: mirrorLensBehavior,
  backstep_fan: backstepFanBehavior,
  afterburner_vault: afterburnerVaultBehavior,
  prism_conduit: prismConduitBehavior,
} as const satisfies Record<string, AbilityBehavior>;

export function getAbilityBehavior(id: string): AbilityBehavior | undefined {
  return (ABILITY_BEHAVIORS as Record<string, AbilityBehavior>)[id];
}
