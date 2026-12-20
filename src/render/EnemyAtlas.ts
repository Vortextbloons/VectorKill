import { Container, Graphics, Rectangle, Texture, type Renderer } from 'pixi.js';
import { ENEMY_LIST } from '../data/enemies';
import { createEnemySlot } from '../engine/world/EntityFactories';
import { drawEnemyStickman } from './StickmanRig';

const FRAMES = 12;
const WIDTH = 112;
const HEIGHT = 96;
const FEET = 80;

export class EnemyAtlas {
  private readonly sheet: Texture;
  private readonly poses = new Map<string, Texture[]>();
  readonly anchorY = FEET / HEIGHT;

  constructor(renderer: Renderer) {
    const stage = new Container();
    const enemy = createEnemySlot(0);
    // Each archetype has two directions in both normal and hit-flash colors.
    const rows = ENEMY_LIST.length * 4;
    for (let row = 0; row < rows; row++) {
      const arch = ENEMY_LIST[row >> 2]!;
      enemy.archetypeId = arch.id;
      enemy.radius = arch.radius;
      enemy.hitFlashTimer = row & 2 ? 1 : 0;
      enemy.hp = enemy.maxHp = arch.maxHp;
      enemy.facingX = row % 2 ? -1 : 1;
      enemy.vx = enemy.facingX * arch.speed;
      for (let frame = 0; frame < FRAMES; frame++) {
        const g = new Graphics();
        enemy.stridePhase = frame * Math.PI * 2 / FRAMES;
        drawEnemyStickman(g, enemy, enemy.stridePhase / 2);
        g.position.set(frame * WIDTH + WIDTH / 2, row * HEIGHT + FEET);
        stage.addChild(g);
      }
    }
    this.sheet = renderer.generateTexture({
      target: stage, frame: new Rectangle(0, 0, WIDTH * FRAMES, HEIGHT * rows),
      resolution: 1.5, antialias: true,
    });
    stage.destroy({ children: true });
    for (let row = 0; row < rows; row += 4) {
      const poses: Texture[] = [];
      for (let i = 0; i < FRAMES * 4; i++) {
        poses.push(new Texture({
          source: this.sheet.source,
          frame: new Rectangle((i % FRAMES) * WIDTH, (row + Math.floor(i / FRAMES)) * HEIGHT, WIDTH, HEIGHT),
        }));
      }
      this.poses.set(ENEMY_LIST[row >> 2]!.id, poses);
    }
  }

  get(id: string, stride: number, left: boolean, flash: boolean): Texture | undefined {
    const frame = Math.round(stride * FRAMES / (Math.PI * 2)) % FRAMES;
    return this.poses.get(id)?.[frame + (left ? FRAMES : 0) + (flash ? FRAMES * 2 : 0)];
  }

  destroy(): void {
    for (const poses of this.poses.values()) for (const pose of poses) pose.destroy();
    this.sheet.destroy(true);
  }
}
