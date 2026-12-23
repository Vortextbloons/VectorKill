import type { Container } from 'pixi.js';
import { getCritTierColor } from '../data/weaponStats';
import type { World } from '../engine/world/World';
import { POOL_DAMAGE_NUMBERS } from '../engine/world/World';
import { GlyphMeshBatch } from './GlyphMeshBatch';
import { ISO_SCALE_X, ISO_SCALE_Y, type ViewBounds } from './IsoMath';

export class DamageTextPool {
  private readonly batch: GlyphMeshBatch;
  private readonly maxNumbers: number;

  constructor(layer: Container) {
    this.maxNumbers = POOL_DAMAGE_NUMBERS;
    this.batch = new GlyphMeshBatch(this.maxNumbers);
    layer.addChild(this.batch.mesh);
  }

  update(world: World, view: ViewBounds, limit: number): void {
    const active = world.activeDamageNumberCount;
    const cap = Math.max(0, Math.min(Math.floor(limit), this.maxNumbers));
    const batch = this.batch;
    batch.begin();

    let used = 0;
    // Keep healing and critical hits readable when many damage ticks overlap.
    for (let pass = 0; pass < 2 && used < cap; pass++) {
      for (let i = active - 1; i >= 0 && used < cap; i--) {
        const d = world.damageNumbers[i]!;
        if ((d.isHeal || d.isCrit || d.isWallSlam) !== (pass === 0)) continue;
        const sx = (d.x - d.y) * ISO_SCALE_X;
        const sy = (d.x + d.y) * ISO_SCALE_Y - d.z;
        if (!view.contains(sx, sy, 64)) continue;

        const age = 1 - d.life / d.maxLife;
        // Punchy spring pop curve: rapid overshoot then crisp settle
        const pop =
          age < 0.14
            ? 0.52 + (age / 0.14) * 0.96
            : age < 0.34
              ? 1.48 - ((age - 0.14) / 0.2) * 0.48
              : 1.0;

        const rotation = d.isCrit
          ? Math.sin(age * 16) * 0.08 * Math.max(0, 1 - age * 2) - 0.08
          : d.isWallSlam
            ? 0.07
            : 0;
        const alpha = age > 0.6 ? Math.max(0, (1 - age) / 0.4) : 1;
        const tint = d.isCrit
          ? getCritTierColor(d.critTier || 1)
          : d.isWallSlam
            ? 0xfbbf24
            : d.isHeal
              ? 0x4ade80
              : 0xf8fafc;

        batch.pushDamageNumber(
          d.value,
          d.isCrit,
          d.critTier,
          sx,
          sy,
          d.scale * pop * 0.8,
          rotation,
          tint,
          alpha,
        );
        used++;
      }
    }

    batch.finish();
  }

  destroy(): void {
    this.batch.destroy();
  }
}
