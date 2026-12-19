import type { AbilityBehavior } from './types';

export const vaultBackstepBehavior: AbilityBehavior = {
  id: 'vault_backstep',
  onCast(ctx) {
    const { world, params, stats, aimAngle } = ctx;
    const p = world.player;
    p.dashDirX = -Math.cos(aimAngle);
    p.dashDirY = -Math.sin(aimAngle);
    p.dashDuration = params.dashDuration;
    p.dashTimer = p.dashDuration;
    p.dashSpeed = params.dashSpeed * params.dashDistanceMult;
    p.dashKind = 'vault_backstep';
    p.dashSlot = ctx.slot;
    p.dashTrailTimer = 0;
    p.invulnTimer = Math.max(p.invulnTimer, 0.36);
    p.facingAngle = aimAngle;
    p.facingX = Math.cos(aimAngle);
    p.facingY = Math.sin(aimAngle);

    const fanCount = params.fanCount;
    const spread = params.fanSpread;
    for (let i = 0; i < fanCount; i++) {
      const offset = (i - (fanCount - 1) * 0.5) * spread;
      ctx.fireProjectile(p.x, p.y, 26, aimAngle + offset, i, false, true, {
        damage: stats.damage * 1.15,
        area: stats.area * 1.05,
        radius: world.weapon.projectile.radius * stats.area,
        speed: stats.projectileSpeed * 1.12,
        life: stats.duration,
        knockbackXY: stats.knockbackXY * 1.6,
        knockbackZ: Math.max(stats.knockbackZ, 120),
        pierce: stats.pierce + 1,
        critChance: stats.critChance + 0.12,
        critMultiplier: stats.critMultiplier,
        color: 0x34d399,
        coreColor: 0xecfdf5,
      });
    }

    if (params.leaveSnare) {
      world.spawnDecal(p.x, p.y, params.snareRadius, 0x2dd4bf, 'snare', params.snareDuration, 0.55);
      world.spawnTelegraph(p.x, p.y, params.snareRadius, params.snareDuration, 0x2dd4bf, 'snare_ring');
    }

    world.addShake(4.2, p.dashDirX, p.dashDirY);
    world.spawnRingParticle(p.x, p.y, 12, 12, 58, 0x34d399, 0.25, true);
    world.events.push('dash', p.x, p.y, 20, p.dashDirX, p.dashDirY, 1, 0x34d399);
  },
  onDashTick(ctx, x, y) {
    ctx.world.spawnParticleBurst(x, y, 14, 2, 0x34d399, 40, 120, 2, 4, 0.14, 0.28, 60, 'spark', true);
  },
};
