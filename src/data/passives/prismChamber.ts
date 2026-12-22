import type { PassiveBehavior } from './types';

export const prismChamberPassive: PassiveBehavior = {
  id: 'prism_chamber',
  onUpdate({ player }) {
    // Mirror the magazine fill ratio (or reload progress while reloading) into momentum
    // so generic passive gauges/bars stay smoothly animated.
    if (player.prismTriadActive) {
      player.momentum = 1;
      player.passiveOverdriveTimer = Math.max(player.passiveOverdriveTimer, 0.1);
      return;
    }
    player.momentum = player.prismReloading
      ? (player.prismReloadProgress ?? 0)
      : (player.prismAmmoRatio ?? 1);
  },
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
