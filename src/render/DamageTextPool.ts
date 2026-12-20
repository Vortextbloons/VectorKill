import { BitmapFont, BitmapText, type Container } from 'pixi.js';
import { getCritTierColor } from '../data/weaponStats';
import type { World } from '../engine/world/World';
import { POOL_DAMAGE_NUMBERS } from '../engine/world/World';
import { ISO_SCALE_X, ISO_SCALE_Y, type ViewBounds } from './IsoMath';

const FONT_NAME = 'VectorKillDmgFont';
const CRIT_SUFFIXES = ['', '!', '!!', '!!!', '!!!!', '!!!!!', '!!!!!!'];
let fontInstalled = false;

export class DamageTextPool {
  private readonly items: BitmapText[] = [];

  constructor(layer: Container) {
    if (!fontInstalled) {
      BitmapFont.install({
        name: FONT_NAME,
        chars: '0123456789!+- ',
        style: {
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          fontSize: 28,
          fontWeight: '900',
          fill: 0xffffff,
          stroke: { color: 0x090b10, width: 5, join: 'round' },
        },
        resolution: 2,
      });
      fontInstalled = true;
    }

    for (let i = 0; i < POOL_DAMAGE_NUMBERS; i++) {
      const txt = new BitmapText({
        text: '',
        style: {
          fontFamily: FONT_NAME,
          fontSize: 18,
        },
      });
      txt.anchor.set(0.5, 0.5);
      txt.visible = false;
      layer.addChild(txt);
      this.items.push(txt);
    }
  }

  update(world: World, view: ViewBounds, limit: number): void {
    const active = world.activeDamageNumberCount;

    let used = 0;
    // Keep healing and critical hits readable when many damage ticks overlap.
    for (let pass = 0; pass < 2 && used < limit; pass++) {
      for (let i = active - 1; i >= 0 && used < limit; i--) {
        const d = world.damageNumbers[i]!;
        if ((d.isHeal || d.isCrit || d.isWallSlam) !== (pass === 0)) continue;
        const sx = (d.x - d.y) * ISO_SCALE_X;
        const sy = (d.x + d.y) * ISO_SCALE_Y - d.z;
        if (!view.contains(sx, sy, 64)) continue;
        const txt = this.items[used++]!;

        const age = 1 - d.life / d.maxLife;
        // Punchy spring pop curve: rapid overshoot then crisp settle
        const pop =
          age < 0.14
            ? 0.52 + (age / 0.14) * 0.96
            : age < 0.34
              ? 1.48 - ((age - 0.14) / 0.2) * 0.48
              : 1.0;

        txt.visible = true;
        // One exclamation per crit tier, capped at six marks so infinite tiers
        // stay legible; color and scale keep signalling beyond that.
        txt.text = d.isCrit ? `${d.value}${CRIT_SUFFIXES[Math.max(1, Math.min(d.critTier || 1, 6))]}` : `${d.value}`;
        txt.position.set(sx, sy);
        txt.scale.set(d.scale * pop * 0.8);
        txt.rotation = d.isCrit
          ? Math.sin(age * 16) * 0.08 * Math.max(0, 1 - age * 2) - 0.08
          : d.isWallSlam
            ? 0.07
            : 0;
        txt.alpha = age > 0.6 ? Math.max(0, (1 - age) / 0.4) : 1;

        if (d.isCrit) {
          txt.tint = getCritTierColor(d.critTier || 1);
        } else if (d.isWallSlam) {
          txt.tint = 0xfbbf24;
        } else if (d.isHeal) {
          txt.tint = 0x4ade80;
        } else {
          txt.tint = 0xf8fafc;
        }
      }
    }

    for (let i = used; i < this.items.length; i++) {
      const txt = this.items[i]!;
      if (txt.visible) txt.visible = false;
    }
  }

  destroy(): void {
    for (let i = 0; i < this.items.length; i++) {
      this.items[i]!.destroy();
    }
    this.items.length = 0;
  }
}
