import { BitmapFont, BitmapText, type Container } from 'pixi.js';
import type { World } from '../engine/World';
import { POOL_DAMAGE_NUMBERS } from '../engine/World';
import { worldToScreen } from './IsoMath';

const FONT_NAME = 'VectorKillDmgFont';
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

  update(world: World): void {
    const active = world.activeDamageNumberCount;

    for (let i = 0; i < active; i++) {
      const d = world.damageNumbers[i]!;
      const txt = this.items[i]!;
      const pos = worldToScreen(d.x, d.y, d.z);

      const age = 1 - d.life / d.maxLife;
      // Spring pop curve: overshoots slightly at start then settles
      const pop = age < 0.16 ? 0.65 + (age / 0.16) * 0.72 : 1 + Math.max(0, 0.37 * (1 - (age - 0.16) * 2.5));

      txt.visible = true;
      txt.text = d.isCrit ? `${d.value}!` : `${d.value}`;
      txt.position.set(pos.sx, pos.sy);
      txt.scale.set(d.scale * pop * 0.78);
      txt.alpha = age > 0.6 ? Math.max(0, (1 - age) / 0.4) : 1;

      if (d.isCrit) {
        txt.tint = age < 0.25 ? 0xfef08a : 0xf97316;
      } else if (d.isWallSlam) {
        txt.tint = 0xfbbf24;
      } else if (d.isHeal) {
        txt.tint = 0x4ade80;
      } else {
        txt.tint = 0xf8fafc;
      }
    }

    for (let i = active; i < this.items.length; i++) {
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
