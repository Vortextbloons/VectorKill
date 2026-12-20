import type { WeaponWorld } from '../../../engine/world/WorldPorts';
import type { Enemy } from '../../types';
import type { WeaponCombatPort } from '../../weaponBehavior';
import { fire, gold, type ForgeFieldKind } from './config';

export interface SwingEffectsHost {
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
  triggerAnvilResonance(w: WeaponWorld, x: number, y: number): void;
}

/**
 * Post-hit swing footprint: molten wake, slash arc, Anvil Resonance,
 * slam fissures, and mutation-spawned fields (Double Tap, Fault Line, etc.).
 */
export function applySwingEffects(
  host: SwingEffectsHost,
  w: WeaponWorld,
  combat: WeaponCombatPort,
  x: number,
  y: number,
  _dx: number,
  _dy: number,
  angle: number,
  r: number,
  half: number,
  slam: boolean,
  echo: boolean,
  moltenWake: number,
): void {
  const p = w.player;
  const stats = w.computedWeaponStats;

  // Molten Wake (r_wpn_2b): leave a burning slag arc on the ground that slows enemies.
  if (moltenWake && !echo) {
    const slagCount = slam ? 6 : 4;
    const slagR = r * (0.24 + 0.06 * moltenWake);
    const slagLife = 2.6 + 0.65 * moltenWake;
    for (let j = 0; j < slagCount; j++) {
      const frac = (j / (slagCount - 1)) * 2 - 1;
      const a = angle + frac * half * 0.78;
      host.place(
        'slag',
        p.x + Math.cos(a) * r * 0.76,
        p.y + Math.sin(a) * r * 0.76,
        slagLife,
        slagR,
        stats.damage * (0.12 + 0.06 * moltenWake),
        a,
        null,
        moltenWake,
      );
    }
  }

  const segments = Math.ceil(half * 9);
  for (let i = 0; i <= segments; i++) {
    const a = angle + half * ((2 * i) / segments - 1);
    const sx = p.x + Math.cos(a) * r;
    const sy = p.y + Math.sin(a) * r;
    w.spawnSlashLine(sx, sy, 20, a + Math.PI / 2, r * 0.27, host.hot ? 0xfff4ce : fire, 0.18);
    if (i % 2 === 0) w.spawnParticleBurst(sx, sy, 20, 2, gold, 50, 185, 2, 4, 0.12, 0.32, 200, 'spark', true);
  }

  if (echo) return;

  // Anvil Resonance: hammer swings inside Forge Bastion send a delayed lifting shockwave from the center.
  host.triggerAnvilResonance(w, p.x, p.y);

  if (host.hot) {
    combat.dealRadialBurst(x, y, r * 0.65, stats.damage * 0.65, gold, -1, 230, 140);
  }
  if (slam) {
    p.vz = -320;
    const fissureArms = 6;
    for (let i = 0; i < fissureArms; i++) {
      const a = (i * Math.PI * 2) / fissureArms + angle;
      const fx = p.x + Math.cos(a) * r * 0.85;
      const fy = p.y + Math.sin(a) * r * 0.85;
      w.spawnSlashLine(fx, fy, 2, a, r * 0.95, gold, 0.55);
      host.place('slag', fx, fy, 2.8, r * 0.3, stats.damage * 0.22, a, null, Math.max(1, moltenWake));
      host.place('blast', fx + Math.cos(a) * r * 0.45, fy + Math.sin(a) * r * 0.45, 0.12 + i * 0.03, 72, stats.damage * 0.85);
    }
    w.spawnDecal(p.x, p.y, r * 1.15, 0x461908, 'scorch', 4.5, 0.68);
    w.spawnRingParticle(p.x, p.y, 12, 18, r * 1.4, gold, 0.38, true);
    host.place('blast', p.x, p.y, 0.32, r * 1.4, stats.damage * 1.5);
    w.events.pushOnce('maul_crash', p.x, p.y);
  }
  const well = w.getMutationStacks('graviton_anvil');
  if (well) host.place('well', x, y, 1.4, 145, stats.damage * 0.17 * well);
}
