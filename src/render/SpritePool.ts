import { Graphics, Sprite, type Container, type Renderer, type Texture } from 'pixi.js';

export class SpritePool {
  private readonly sprites: Sprite[] = [];
  private used = 0;
  private previous = 0;

  constructor(layer: Container, capacity: number, additive = false) {
    for (let i = 0; i < capacity; i++) {
      const sprite = new Sprite();
      sprite.anchor.set(0.5);
      sprite.visible = false;
      if (additive) sprite.blendMode = 'add';
      layer.addChild(sprite);
      this.sprites.push(sprite);
    }
  }

  draw(texture: Texture, x: number, y: number, width: number, height: number,
    tint: number, alpha: number, rotation = 0): void {
    const sprite = this.sprites[this.used++]!;
    sprite.texture = texture;
    sprite.position.set(x, y);
    sprite.scale.set(width / texture.width, height / texture.height);
    sprite.rotation = rotation;
    sprite.tint = tint;
    sprite.alpha = alpha;
    sprite.visible = true;
  }

  finish(): void {
    for (let i = this.used; i < this.previous; i++) this.sprites[i]!.visible = false;
    this.previous = this.used;
    this.used = 0;
  }
}

export class EffectTextures {
  readonly disc: Texture;
  readonly diamond: Texture;
  readonly streak: Texture;

  constructor(renderer: Renderer) {
    const g = new Graphics();
    this.disc = renderer.generateTexture(g.circle(16, 16, 16).fill(0xffffff));
    this.diamond = renderer.generateTexture(g.clear().poly([0, 16, 16, 0, 32, 16, 16, 32]).fill(0xffffff));
    this.streak = renderer.generateTexture(g.clear().roundRect(0, 0, 32, 8, 4).fill(0xffffff));
    g.destroy();
  }

  destroy(): void {
    this.disc.destroy(true);
    this.diamond.destroy(true);
    this.streak.destroy(true);
  }
}
