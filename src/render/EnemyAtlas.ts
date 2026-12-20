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
    // Four walking variants plus a launch sequence mirrored at runtime.
    const archetypes = ENEMY_LIST.filter(arch => !arch.boss);
    const rows = archetypes.length * 5;
    const bankRows = Math.ceil(rows / 2);
    for (let row = 0; row < rows; row++) {
      const arch = archetypes[Math.floor(row / 5)]!;
      const variant = row % 5;
      enemy.state = variant === 4 ? 'dying' : 'alive';
      enemy.deathKind = 'launch';
      enemy.deathMaxTime = arch.death.baseDuration;
      enemy.archetypeId = arch.id;
      enemy.radius = arch.radius;
      enemy.hitFlashTimer = variant & 2 ? 1 : 0;
      enemy.hp = enemy.maxHp = arch.maxHp;
      enemy.facingX = variant % 2 ? -1 : 1;
      enemy.vx = enemy.facingX * arch.speed;
      for (let frame = 0; frame < FRAMES; frame++) {
        const g = new Graphics();
        enemy.stridePhase = frame * Math.PI * 2 / FRAMES;
        enemy.deathTimer = enemy.deathMaxTime * (1 - frame / (FRAMES - 1));
        if (variant === 4) enemy.hitFlashTimer = frame === 0 ? 1 : 0;
        drawEnemyStickman(g, enemy, enemy.stridePhase / 2);
        g.position.set((frame + Math.floor(row / bankRows) * FRAMES) * WIDTH + WIDTH / 2, (row % bankRows) * HEIGHT + FEET);
        stage.addChild(g);
      }
    }
    this.sheet = renderer.generateTexture({
      target: stage, frame: new Rectangle(0, 0, WIDTH * FRAMES * 2, HEIGHT * bankRows),
      resolution: Math.min(1.5, Math.floor(4096 / (HEIGHT * bankRows) * 4) / 4), antialias: true,
    });
    stage.destroy({ children: true });
    for (let row = 0; row < rows; row += 5) {
      const poses: Texture[] = [];
      for (let i = 0; i < FRAMES * 5; i++) {
        const poseRow = row + Math.floor(i / FRAMES);
        poses.push(new Texture({
          source: this.sheet.source,
          frame: new Rectangle((i % FRAMES + Math.floor(poseRow / bankRows) * FRAMES) * WIDTH, (poseRow % bankRows) * HEIGHT, WIDTH, HEIGHT),
        }));
      }
      this.poses.set(archetypes[row / 5]!.id, poses);
    }
  }

  get(id: string, stride: number, left: boolean, flash: boolean): Texture | undefined {
    const frame = Math.round(stride * FRAMES / (Math.PI * 2)) % FRAMES;
    return this.poses.get(id)?.[frame + (left ? FRAMES : 0) + (flash ? FRAMES * 2 : 0)];
  }

  launch(id: string, progress: number): Texture | undefined {
    return this.poses.get(id)?.[4 * FRAMES + Math.round(progress * (FRAMES - 1))];
  }

  destroy(): void {
    for (const poses of this.poses.values()) for (const pose of poses) pose.destroy();
    this.sheet.destroy(true);
  }
}
