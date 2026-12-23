import type { PassiveBehavior } from './types';

export const shadowEchoPassive: PassiveBehavior = {
  id: 'shadow_echo',
  onUpdate({ player }) {
    const count = player.shadowEchoCount ?? 0;
    player.momentum = Math.min(0.67, count / 3);
    player.passiveOverdriveTimer = 0;
  },
  getAbilityCooldownRate() {
    return 1;
  },
  getStatBonuses(_ctx, out) {
    out.attackRateBonus = 0;
    out.moveSpeedBonus = 0;
    out.critBonus = 0;
  },
};
