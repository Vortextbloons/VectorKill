import type { PassiveBehavior } from './types';

export const prismChamberPassive: PassiveBehavior = {
  id: 'prism_chamber',
  // The magazine gauge is rendered from prismAmmo/reload fields directly; it must
  // never feed player.momentum, which drives generic full-passive proc bonuses.
  getStatBonuses({ player }, out) {
    out.attackRateBonus = player.prismSurgeTimer && player.prismSurgeTimer > 0 ? (player.prismSurgeAspdBonus ?? 0) : 0;
    if (player.prismTriadActive) {
      out.attackRateBonus += 0.25;
    }
    out.moveSpeedBonus = 0;
    out.critBonus = 0;
  },
  onPlayerCrit(ctx) {
    // Kyoka's conduits absorb every non-ability critical hit and fire a homing shard.
    if (ctx.source === 'ability') return;
    ctx.triggerPrismConduit(ctx.enemy.x, ctx.enemy.y, ctx.enemy.z, ctx.color || 0x22d3ee, ctx.weaponDamage * 1.15);
  },
  onStatusApplied(ctx) {
    // Burn + bleed status applications feed Kyoka's prism conduits too.
    ctx.triggerPrismConduit(ctx.enemy.x, ctx.enemy.y, ctx.enemy.z, ctx.color, ctx.weaponDamage);
  },
};
