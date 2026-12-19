import type { PassiveBehavior } from './types';

export const momentumPassive: PassiveBehavior = {
  id: 'momentum',
  onUpdate(ctx, moveMagnitude, dt) {
    const p = ctx.player;
    const params = ctx.params;
    if (moveMagnitude > 0.1 || p.dashTimer > 0) {
      p.momentum = Math.min(1, p.momentum + dt / Math.max(0.05, params.buildTime));
      if (p.momentum >= 0.99 && params.overdriveSustainDuration > 0) {
        p.passiveOverdriveTimer = Math.max(p.passiveOverdriveTimer, params.overdriveSustainDuration);
      }
    } else {
      p.momentum = Math.max(0, p.momentum - dt / Math.max(0.05, params.decayTime));
    }
  },
  getAbilityCooldownRate(ctx) {
    const p = ctx.player;
    const isOverdrive = p.momentum >= 0.99 || p.passiveOverdriveTimer > 0;
    return isOverdrive ? ctx.params.overdriveAbilityCdRate : 1;
  },
  getStatBonuses(ctx, out) {
    const p = ctx.player;
    const params = ctx.params;
    const isOverdrive = p.momentum >= 0.99 || p.passiveOverdriveTimer > 0;
    const eff = isOverdrive ? 1 : p.momentum;
    out.attackRateBonus = eff * params.maxAttackRateBonus;
    out.moveSpeedBonus = eff * params.maxSpeedBonus;
    out.critBonus = isOverdrive ? params.maxCritBonus : eff * params.maxCritBonus * 0.45;
  },
};
