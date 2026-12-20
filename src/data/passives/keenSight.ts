import type { PassiveBehavior } from './types';

export const keenSightPassive: PassiveBehavior = {
  id: 'keen_sight',
  onUpdate(ctx, moveMagnitude, dt) {
    const p = ctx.player;
    const params = ctx.params;
    const planted = (moveMagnitude < 0.08 && p.dashTimer <= 0) || p.ghostAnchorTimer > 0;
    if (params.standStillFocusRate > 0 && planted) {
      p.momentum = Math.min(1, p.momentum + params.standStillFocusRate * dt);
      if (p.momentum >= 0.99 && params.overdriveSustainDuration > 0) {
        p.passiveOverdriveTimer = Math.max(p.passiveOverdriveTimer, params.overdriveSustainDuration);
      }
    } else {
      p.momentum = Math.max(0, p.momentum - dt / Math.max(0.05, params.decayTime));
    }
  },
  getAbilityCooldownRate() {
    return 1;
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
  onBeforeProjectileHit(ctx, proj, enemy, out) {
    const params = ctx.params;
    if (params.longshotRange <= 0) return;
    const travelDist = Math.hypot(enemy.x - proj.startX, enemy.y - proj.startY);
    if (travelDist >= params.longshotRange) {
      out.isLongshot = true;
      out.damageBonus += params.longshotDamageBonus;
      out.critBonus += params.longshotCritBonus;
      ctx.player.momentum = Math.min(1, ctx.player.momentum + 0.22);
      ctx.markStatsDirty();
    }
  },
  onProjectileCrit(ctx) {
    ctx.player.momentum = Math.min(1, ctx.player.momentum + 0.16);
    ctx.markStatsDirty();
  },
};
