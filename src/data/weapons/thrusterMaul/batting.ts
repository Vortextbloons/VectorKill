import type { WeaponWorld } from '../../../engine/world/WorldPorts';
import type { Enemy } from '../../types';
import type { ForgeField, ForgeFieldKind } from './config';
import { gold } from './config';

export interface MaulBattingHost {
  readonly fields: ForgeField[];
  readonly hot: boolean;
  place(
    kind: ForgeFieldKind,
    x: number,
    y: number,
    life: number,
    radius: number,
    damage: number,
    angle?: number,
    target?: Enemy | null,
    aux?: number,
  ): void;
}

/** Smelter Dome: bat suspended slag orbs outward as piercing molten shrapnel. */
export function batSlagOrbs(host: MaulBattingHost, w: WeaponWorld, angle: number, r: number, half: number): void {
  const p = w.player;
  const smelter = w.getSkillRank('r_ab2_2b');
  if (!smelter) return;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const base = w.computedWeaponStats.damage;
  const shardCount = 1 + smelter;
  for (let i = 0; i < host.fields.length; i++) {
    const f = host.fields[i]!;
    if (f.kind !== 'slag_orb' || f.life <= 0) continue;
    const u = f.x - p.x;
    const v = f.y - p.y;
    const d = Math.hypot(u, v);
    if (d > r + f.radius + 14) continue;
    if (d > 10 && u * dx + v * dy < d * Math.cos(Math.min(Math.PI, half + 0.35))) continue;
    f.life = 0;
    w.spawnParticleBurst(f.x, f.y, 24, 12, gold, 90, 280, 2, 5, 0.14, 0.32, 130, 'ember', true);
    w.events.pushOnce('maul_perfect', f.x, f.y);
    for (let s = 0; s < shardCount; s++) {
      const spread = shardCount === 1 ? 0 : ((s / (shardCount - 1)) - 0.5) * 0.42;
      host.place(
        'shrapnel',
        f.x,
        f.y,
        0.95,
        26,
        base * (0.65 + 0.25 * smelter),
        angle + spread,
        null,
        3,
      );
    }
  }
}

/** Boiling Point: bat enemy projectiles back as explosive embers while in Overdrive. */
export function batBoilingEmbers(host: MaulBattingHost, w: WeaponWorld, angle: number, r: number, half: number): void {
  const boil = w.getSkillRank('r_pas_3');
  if (!boil || (!host.hot && w.player.passiveOverdriveTimer <= 0)) return;
  const p = w.player;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const base = w.computedWeaponStats.damage;
  const blastR = 72 + 28 * boil;
  for (let i = w.activeEnemyProjectileCount - 1; i >= 0; i--) {
    const ep = w.enemyProjectiles[i]!;
    const u = ep.x - p.x;
    const v = ep.y - p.y;
    const d = Math.hypot(u, v);
    if (d > r + ep.radius + 18) continue;
    if (d > 8 && u * dx + v * dy < d * Math.cos(Math.min(Math.PI, half + 0.25))) continue;
    const outAngle = Math.atan2(v || dy, u || dx);
    host.place('ember', ep.x, ep.y, 0.85, blastR, base * (0.9 + 0.35 * boil), outAngle, null, ep.damage);
    w.spawnParticleBurst(ep.x, ep.y, ep.z, 8, gold, 80, 220, 2, 5, 0.14, 0.3, 120, 'ember', true);
    w.events.pushOnce('edge_reflect', ep.x, ep.y);
    w.releaseEnemyProjectile(i);
  }
}
