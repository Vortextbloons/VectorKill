import type { PassiveBehavior } from './types';

export const prismChamberPassive: PassiveBehavior = {
  id: 'prism_chamber',
  // The magazine gauge is rendered from prismAmmo/reload fields directly; it must
  // never feed player.momentum, which drives generic full-passive proc bonuses.
  getStatBonuses({ player }, out) {
    out.attackRateBonus = player.prismSurgeTimer && player.prismSurgeTimer > 0
      ? (player.prismSurgeAspdBonus ?? 0)
      : 0;
    if (player.prismTriadActive) {
      out.attackRateBonus += 0.25;
    }
    out.moveSpeedBonus = 0;
    out.critBonus = 0;
  },
};
