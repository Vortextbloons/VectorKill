import { isPrismWeapon } from '../weaponBehavior';
import type { AbilityBehavior } from './types';

export const prismConduitBehavior: AbilityBehavior = {
  id: 'prism_conduit',
  onCast({ world, params, aimAngle }) {
    const p = world.player;
    const dist = 115;
    const tx = Math.max(-world.map.halfWidth + 45, Math.min(world.map.halfWidth - 45, p.x + Math.cos(aimAngle) * dist));
    const ty = Math.max(
      -world.map.halfHeight + 45,
      Math.min(world.map.halfHeight - 45, p.y + Math.sin(aimAngle) * dist),
    );

    const maxActive = world.hasSkill('pc_ab2_key') ? 3 : 2;
    const echoRank = world.getSkillRank('pc_ab2_3');
    const duration = 10 + echoRank * 2.5;
    // Base radius lives in the loadout config; radiusMult carries Resonant Tines + Conduit Magnet.
    const radius = params.radius * params.radiusMult;

    const facet: 0 | 1 | 2 = isPrismWeapon(world.weaponBehavior)
      ? world.weaponBehavior.getFacet()
      : (p.prismFacet ?? 0);

    const conduit = (
      world as unknown as {
        plantPrismConduit?: (
          x: number,
          y: number,
          radius: number,
          duration: number,
          maxActive: number,
          facet: 0 | 1 | 2,
        ) => void;
      }
    ).plantPrismConduit;
    conduit?.call(world, tx, ty, radius, duration, maxActive, facet);

    world.spawnRingParticle(tx, ty, 12, 16, radius * 0.65, 0x22d3ee, 0.36, true);
    world.spawnRingParticle(tx, ty, 20, 8, 52, 0xe879f9, 0.28, true);
    world.spawnParticleBurst(tx, ty, 22, 14, 0x67e8f9, 70, 230, 2, 4.5, 0.16, 0.38, -40, 'shard', true);
    world.addShake(5.5, 0, 1);
    world.events.push('conduit_plant', tx, ty, 20, 0, 0, maxActive, 0x22d3ee);
  },
};
