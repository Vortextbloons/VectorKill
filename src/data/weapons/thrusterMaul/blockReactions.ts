import type { WeaponWorld } from '../../../engine/world/WorldPorts';
import type { WeaponBlockContext } from '../../weaponBehavior';
import { fire, gold, steamColor } from './config';

export interface MaulBlockHost {
  ramShield: number;
  stored: number;
  redlineLock: boolean;
  readonly hot: boolean;
  bumpMeltdown(w: WeaponWorld, heatGain: number): void;
  addPressure(w: WeaponWorld, amount: number): void;
}

/**
 * Shield-block reactions: Redline Valve emergency dump, Pressurized Hull steam burst,
 * Reactive Armor / Meltdown counterblast, and Shatterproof blast.
 */
export function resolveMaulBlock(host: MaulBlockHost, ctx: WeaponBlockContext): void {
  const { world: w, amount, broken, dx, dy, dealRadialBurst } = ctx;
  const p = w.player;
  const base = w.computedWeaponStats.damage;
  host.ramShield = Math.max(0, host.ramShield - amount);
  if (host.hot) {
    host.stored += amount;
    host.bumpMeltdown(w, 0.08);
  }

  // Redline Valve (r_pas_2b): on shield break, dump up to 40 Pressure for emergency shield & delete nearby enemy shots.
  const valve = broken && !host.redlineLock ? w.getSkillRank('r_pas_2b') : 0;
  if (valve && (p.momentum > 0 || host.hot)) {
    host.redlineLock = true;
    const available = host.hot ? Math.max(0.4, p.momentum) : p.momentum;
    const dump = Math.min(0.4, available);
    if (dump > 0.001) {
      if (!host.hot) {
        p.momentum = Math.max(0, p.momentum - dump);
      } else if (!w.hasSkill('r_pas_key')) {
        p.passiveOverdriveTimer = Math.max(0.1, p.passiveOverdriveTimer - w.passiveParams.decayTime * dump);
      }
      const forged = Math.round(dump * 100 * (0.65 + 0.35 * valve));
      p.shieldHp = Math.min(p.shieldMax, p.shieldHp + forged);
      const clearR = 180 + 55 * valve;
      const rSq = clearR * clearR;
      for (let i = w.activeEnemyProjectileCount - 1; i >= 0; i--) {
        const ep = w.enemyProjectiles[i]!;
        if ((ep.x - p.x) ** 2 + (ep.y - p.y) ** 2 <= rSq) {
          w.spawnParticleBurst(ep.x, ep.y, ep.z, 5, gold, 50, 170, 2, 4, 0.12, 0.28, 120, 'spark', true);
          w.releaseEnemyProjectile(i);
        }
      }
      w.spawnRingParticle(p.x, p.y, 18, 16, clearR, 0xff5252, 0.3, true);
      w.spawnRingParticle(p.x, p.y, 22, 12, 86, gold, 0.24, true);
      w.addScreenFlash(0xff5252, 0.16);
      w.events.pushOnce('forge_vent', p.x, p.y);
    }
    host.redlineLock = false;
  }

  host.addPressure(w, amount);

  // Pressurized Hull (r_pas_1): taking shield damage vents a short steam burst that pushes melee attackers back.
  const hull = w.getSkillRank('r_pas_1');
  const len = Math.hypot(dx, dy) || 1;
  if (hull) {
    const steamR = 95 + 15 * hull;
    const sx = p.x - (dx * 32) / len;
    const sy = p.y - (dy * 32) / len;
    dealRadialBurst(sx, sy, steamR, base * (0.18 * hull), steamColor, -1, 280 + 70 * hull, 90);
    w.spawnParticleBurst(sx, sy, 22, 10, steamColor, 70, 210, 3, 6, 0.18, 0.36, -60, 'dust', true);
    w.events.pushOnce('forge_vent', p.x, p.y);
  }

  const reactive = w.getMutationStacks('reactive_armor');
  const shatter = broken ? w.getMutationStacks('shatterproof') : 0;
  if (reactive || host.hot) {
    dealRadialBurst(
      p.x - (dx * 65) / len,
      p.y - (dy * 65) / len,
      95,
      base * (reactive * 0.6 + (host.hot ? 0.5 : 0)),
      fire,
      -1,
    );
    w.events.pushOnce('forge_blast', p.x, p.y);
  }
  if (shatter) {
    dealRadialBurst(p.x, p.y, 215, base * shatter, gold, -1, 700, 280);
    w.events.pushOnce('maul_crash', p.x, p.y);
  }
}
