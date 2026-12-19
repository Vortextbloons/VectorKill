import type { AbilityBehavior } from './types';

export const starfallVolleyBehavior: AbilityBehavior = {
  id: 'starfall_volley',
  onCast(ctx) {
    const { world, params, stats, nearest } = ctx;
    const p = world.player;
    const targetX = nearest ? nearest.x : p.x + p.facingX * 260;
    const targetY = nearest ? nearest.y : p.y + p.facingY * 260;
    const radius = params.radius * params.radiusMult;
    const arrowCount = params.arrowCount;

    world.spawnTelegraph(targetX, targetY, radius, 1.05, 0xfbbf24, 'starfall');
    world.spawnRingParticle(targetX, targetY, 8, 22, radius, 0xfbbf24, 0.36, true);
    world.events.push('starfall', targetX, targetY, 30, 0, 0, 1, 0xfbbf24);

    for (let i = 0; i < arrowCount; i++) {
      const slotArrow = world.acquireSkyArrow();
      if (!slotArrow) break;
      const isFinal = params.finalSupernova && i === arrowCount - 1;
      const r = isFinal ? 0 : Math.sqrt(Math.random()) * (radius * 0.85);
      const a = Math.random() * Math.PI * 2;
      slotArrow.x = targetX + Math.cos(a) * r;
      slotArrow.y = targetY + Math.sin(a) * r;
      slotArrow.z = 540;
      slotArrow.vz = -1450;
      slotArrow.radius = isFinal ? 160 : 58;
      slotArrow.damage = Math.round(stats.damage * (isFinal ? 3.2 : 1.15) * params.damageMult);
      slotArrow.critChance = stats.critChance + (isFinal ? 0.4 : 0.1);
      slotArrow.critMultiplier = stats.critMultiplier;
      slotArrow.isFinal = isFinal;
      slotArrow.color = isFinal ? 0xfef08a : 0x34d399;
      slotArrow.delay = isFinal ? 0.78 : i * 0.065;
    }
  },
};
