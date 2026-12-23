import { GEM_COLORS } from '../data/items';
import { Graphics, Sprite, type Container, type Renderer, type Texture } from 'pixi.js';

export class SpritePool {
  private readonly sprites: Sprite[] = [];
  private readonly defaultBlendMode: 'add' | 'normal';
  private used = 0;
  private previous = 0;
  private lastTexture: Texture | null = null;
  private invWidth = 1;
  private invHeight = 1;

  constructor(layer: Container, capacity: number, additive = false) {
    this.defaultBlendMode = additive ? 'add' : 'normal';
    for (let i = 0; i < capacity; i++) {
      const sprite = new Sprite();
      sprite.anchor.set(0.5);
      sprite.visible = false;
      if (additive) sprite.blendMode = 'add';
      layer.addChild(sprite);
      this.sprites.push(sprite);
    }
  }

  // `blendMode` overrides the pool default for this draw only (pooled sprites
  // are reused, so it is re-applied every draw rather than left sticky).
  draw(
    texture: Texture,
    x: number,
    y: number,
    width: number,
    height: number,
    tint: number,
    alpha: number,
    rotation = 0,
    blendMode?: 'add' | 'normal',
  ): void {
    // Saturated pools drop the excess draw instead of indexing past the array.
    if (this.used >= this.sprites.length) return;
    const sprite = this.sprites[this.used++]!;
    sprite.texture = texture;
    sprite.position.set(x, y);
    if (texture !== this.lastTexture) {
      this.lastTexture = texture;
      this.invWidth = 1 / (texture.width || 1);
      this.invHeight = 1 / (texture.height || 1);
    }
    sprite.scale.set(width * this.invWidth, height * this.invHeight);
    sprite.rotation = rotation;
    sprite.blendMode = blendMode ?? this.defaultBlendMode;
    sprite.tint = tint;
    sprite.alpha = alpha;
    sprite.visible = true;
  }

  finish(): void {
    for (let i = this.used; i < this.previous; i++) this.sprites[i]!.visible = false;
    this.previous = this.used;
    this.used = 0;
  }

  /** Destroys pooled sprites only; textures stay owned by the caller. */
  destroy(): void {
    for (const sprite of this.sprites) sprite.destroy({ texture: false });
    this.sprites.length = 0;
    this.used = 0;
    this.previous = 0;
    this.lastTexture = null;
  }
}

export class EffectTextures {
  readonly gems: Texture[];
  readonly disc: Texture;
  readonly diamond: Texture;
  readonly streak: Texture;

  constructor(renderer: Renderer) {
    const g = new Graphics();
    this.disc = renderer.generateTexture(g.circle(16, 16, 16).fill(0xffffff));
    this.diamond = renderer.generateTexture(g.clear().poly([0, 16, 16, 0, 32, 16, 16, 32]).fill(0xffffff));
    this.streak = renderer.generateTexture(g.clear().roundRect(0, 0, 32, 8, 4).fill(0xffffff));
    this.gems = GEM_COLORS.map((color, tier) => {
      const r = 5 + tier * 1.9;
      g.clear()
        .circle(0, 0, r * 1.55)
        .fill({ color, alpha: 0.18 })
        .poly([0, -r * 1.25, r * 0.9, 0, 0, r * 1.1, -r * 0.9, 0])
        .fill(color)
        .stroke({ width: 1.4, color: 0xf8fafc, alpha: 0.9 });
      return renderer.generateTexture({ target: g, resolution: 2, antialias: true });
    });
    g.destroy();
  }

  destroy(): void {
    for (const gem of this.gems) gem.destroy(true);
    this.disc.destroy(true);
    this.diamond.destroy(true);
    this.streak.destroy(true);
  }
}
