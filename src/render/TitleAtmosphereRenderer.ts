import { Graphics, Sprite } from 'pixi.js';
import type { Renderer } from './Renderer';
import type { World } from '../engine/world/World';
import { getEnemyArchetype, getEnemyAttack } from '../data/enemies';
import { GEM_COLORS, RARITY_COLORS } from '../data/items';
import { FLASK_RADIUS } from '../data/relicItems';
import { DOME_RADIUS, PAD_RADIUS } from '../data/travelItems';
import { isAirborne } from '../data/procScaling';
import { isInsideNullField } from '../engine/combat/StatusEffectSystem';
import { depthKey, ISO_SCALE_X, ISO_SCALE_Y, shadowScaleForHeight, worldToScreen } from './IsoMath';
import { drawEnemyStatus } from './EnemyRig';
import { drawLoadoutVfx } from './LoadoutVfxRenderer';
import { getMutationDefinition } from '../data/mutations';
import { MUTATION_SIGILS } from '../data/mutationVisuals';
import { isCombatPhase } from '../engine/RunPhases';
import {
  POOL_BLOOD_ORBS,
  POOL_CHESTS,
  POOL_ENEMIES,
  POOL_MIRROR_SILHOUETTES,
  POOL_STORM_COILS,
  POOL_TIME_GHOSTS,
  POOL_XP_GEMS,
} from '../engine/world/World';

export function renderTitleAtmosphere(host: Renderer, isTitle: boolean, px: number, py: number, dt: number): void {
  const g = host.titleFxG;
  g.clear();
  if (!isTitle) return;

  // Breathing vermilion spotlight & dojo ring accent around Kensei
  const pulse = 0.65 + Math.sin(host.timeSec * 2.1) * 0.25;
  g.ellipse(px, py, 128, 64).stroke({
    width: 2.2,
    color: 0xef4444,
    alpha: 0.28 + pulse * 0.22,
  });
  g.ellipse(px, py, 74, 37).stroke({
    width: 1.4,
    color: 0x38bdf8,
    alpha: 0.18 + pulse * 0.18,
  });

  // Floating warm dojo embers drifting upward across right backdrop
  for (let i = 0; i < host.emberX.length; i++) {
    let ey = host.emberY[i]! - host.emberSpeed[i]! * dt;
    if (ey < -260) {
      ey = 260;
      host.emberX[i] = (host.visualRandom() - 0.5) * 900;
    }
    host.emberY[i] = ey;
    const ex = host.emberX[i]! + Math.sin(host.timeSec * 1.4 + host.emberPhase[i]!) * 16;
    const alpha = (0.35 + Math.sin(host.timeSec * 3.1 + host.emberPhase[i]!) * 0.25) * Math.min(1, (ey + 260) / 140);
    const col = i % 3 === 0 ? 0xfbbf24 : 0xef4444;
    g.circle(px + ex, py + ey, host.emberSize[i]!).fill({ color: col, alpha: Math.max(0.05, alpha) });
  }

  // Periodic showcase Kinetic Slash crescent wave cutting through the dojo
  const cycle = host.timeSec % 3.2;
  if (cycle < 0.52) {
    const t = cycle / 0.52;
    const alpha = Math.sin(t * Math.PI) * 0.85;
    const travel = t * 210;
    const baseAngle = -0.32;
    const segs = 12;
    const arc = 1.48;
    const radius = 64;
    const cx = px + Math.cos(baseAngle) * (24 + travel);
    const cy = py - 24 + Math.sin(baseAngle) * (24 + travel) * 0.5;

    for (let s = 0; s <= segs; s++) {
      const ang = baseAngle - arc * 0.5 + (s / segs) * arc;
      const sx = cx + Math.cos(ang) * radius * 0.72;
      const sy = cy + Math.sin(ang) * radius * 0.44;
      if (s === 0) g.moveTo(sx, sy);
      else g.lineTo(sx, sy);
    }
    g.stroke({ width: 12, color: 0x38bdf8, alpha: alpha * 0.55, cap: 'round', join: 'round' });

    for (let s = 0; s <= segs; s++) {
      const ang = baseAngle - arc * 0.46 + (s / segs) * arc * 0.92;
      const sx = cx + Math.cos(ang) * radius * 0.76;
      const sy = cy + Math.sin(ang) * radius * 0.46;
      if (s === 0) g.moveTo(sx, sy);
      else g.lineTo(sx, sy);
    }
    g.stroke({ width: 4.5, color: 0xe0f2fe, alpha, cap: 'round', join: 'round' });
  }
}
