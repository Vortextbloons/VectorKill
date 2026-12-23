import { Container, Graphics, Rectangle, Texture, type Renderer } from 'pixi.js';
import { ENEMY_LIST } from '../data/enemies';
import type { Enemy, EnemyArchetype } from '../data/types';
import { createEnemySlot } from '../engine/world/EntityFactories';
import { drawEnemyStickman } from './StickmanRig';
import {
  ATLAS_FRAMES,
  buildArchetypeTilePlan,
  LAUNCH_VARIANT,
  POSES_PER_ARCHETYPE,
  type AtlasTile,
} from './EnemyAtlasPlan';

const WIDTH = 112;
const HEIGHT = 96;
const FEET = 80;
/** Tiles per archetype sheet row; drawn counts (40/50/60) divide evenly. */
const SHEET_COLS = 10;
/** Idle warming slice budget; one sheet generation may exceed it slightly. */
const WARM_BUDGET_MS = 3;

/** Fully resolved pose bank for one archetype (one GPU sheet per archetype). */
interface ArchetypeBank {
  readonly archetype: EnemyArchetype;
  readonly tiles: readonly AtlasTile[];
  readonly cols: number;
  readonly rows: number;
  readonly poses: (Texture | undefined)[];
  readonly textures: Texture[];
  stage: Container | null;
  sheet: Texture | null;
  nextTile: number;
  ready: boolean;
}

interface IdleScheduler {
  request(cb: () => void): unknown;
  cancel(handle: unknown): void;
}

function idleScheduler(): IdleScheduler {
  const global = globalThis as {
    requestIdleCallback?: (cb: () => void, options?: { timeout?: number }) => unknown;
    cancelIdleCallback?: (handle: unknown) => void;
  };
  if (typeof global.requestIdleCallback === 'function' && typeof global.cancelIdleCallback === 'function') {
    const request = global.requestIdleCallback.bind(globalThis);
    const cancel = global.cancelIdleCallback.bind(globalThis);
    return {
      request: (cb) => request(cb, { timeout: 300 }),
      cancel: (handle) => cancel(handle),
    };
  }
  return {
    request: (cb) => setTimeout(cb, 0),
    cancel: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  };
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

/**
 * Enemy pose sheets, built lazily per archetype instead of one synchronous
 * 900-pose sheet at startup. Duplicate stride frames share one tile (see
 * EnemyAtlasPlan), the earliest-spawning archetype is built eagerly, the
 * rest warm during idle time, and a lookup for a not-yet-built archetype
 * finishes it synchronously so
 * first encounters never miss a pose. Pose addressing and the texel
 * resolution match the previous single-sheet atlas exactly.
 */
export class EnemyAtlas {
  private readonly renderer: Renderer;
  private readonly resolution: number;
  private readonly banks = new Map<string, ArchetypeBank>();
  private readonly orderedBanks: ArchetypeBank[] = [];
  private readonly enemy: Enemy;
  private readonly scheduler: IdleScheduler;
  private warmHandle: unknown = null;
  private warmScheduled = false;
  private destroyed = false;
  readonly anchorY = FEET / HEIGHT;

  constructor(renderer: Renderer) {
    this.renderer = renderer;
    this.enemy = createEnemySlot(0);
    this.scheduler = idleScheduler();

    const archetypes = ENEMY_LIST.filter((arch) => !arch.boss);
    // Keep the original single-sheet texel density: resolution derived from
    // the un-deduped row count, capped so per-archetype sheets stay 1:1.
    const bankRows = Math.ceil((archetypes.length * 5) / 2);
    this.resolution = Math.min(1.5, Math.floor((4096 / (HEIGHT * bankRows)) * 4) / 4);

    // Warm in spawn order so the next archetype to appear is ready first.
    const ordered = archetypes
      .map((archetype, index) => ({ archetype, index }))
      .sort((a, b) => a.archetype.spawn.minMinutes - b.archetype.spawn.minMinutes || a.index - b.index)
      .map((entry) => entry.archetype);

    for (let i = 0; i < ordered.length; i++) {
      const archetype = ordered[i]!;
      const tiles = buildArchetypeTilePlan(archetype);
      const bank: ArchetypeBank = {
        archetype,
        tiles,
        cols: SHEET_COLS,
        rows: Math.ceil(tiles.length / SHEET_COLS),
        poses: new Array<Texture | undefined>(POSES_PER_ARCHETYPE),
        textures: [],
        stage: null,
        sheet: null,
        nextTile: 0,
        ready: false,
      };
      this.banks.set(archetype.id, bank);
      this.orderedBanks.push(bank);
    }

    // Only the first archetype to spawn is built synchronously; everything
    // else is warmed in idle slices before its spawn window opens.
    if (this.orderedBanks.length > 0) this.buildBank(this.orderedBanks[0]!);
    this.scheduleWarm();
  }

  get(id: string, stride: number, left: boolean, flash: boolean): Texture | undefined {
    const bank = this.ensureBank(id);
    if (!bank) return undefined;
    const frame = Math.round((stride * ATLAS_FRAMES) / (Math.PI * 2)) % ATLAS_FRAMES;
    return bank.poses[frame + (left ? ATLAS_FRAMES : 0) + (flash ? ATLAS_FRAMES * 2 : 0)];
  }

  launch(id: string, progress: number): Texture | undefined {
    const bank = this.ensureBank(id);
    if (!bank) return undefined;
    return bank.poses[LAUNCH_VARIANT * ATLAS_FRAMES + Math.round(progress * (ATLAS_FRAMES - 1))];
  }

  destroy(): void {
    this.destroyed = true;
    if (this.warmScheduled) {
      this.scheduler.cancel(this.warmHandle);
      this.warmScheduled = false;
      this.warmHandle = null;
    }
    for (let i = 0; i < this.orderedBanks.length; i++) {
      const bank = this.orderedBanks[i]!;
      if (bank.stage) {
        bank.stage.destroy({ children: true });
        bank.stage = null;
      }
      for (let t = 0; t < bank.textures.length; t++) bank.textures[t]!.destroy();
      bank.textures.length = 0;
      if (bank.sheet) {
        bank.sheet.destroy(true);
        bank.sheet = null;
      }
      bank.ready = false;
    }
  }

  /** Ready bank for `id`, finishing its sheet synchronously if still pending. */
  private ensureBank(id: string): ArchetypeBank | undefined {
    const bank = this.banks.get(id);
    if (!bank) return undefined;
    if (!bank.ready) this.buildBank(bank);
    return bank;
  }

  private scheduleWarm(): void {
    if (this.destroyed || this.warmScheduled) return;
    if (this.orderedBanks.every((bank) => bank.ready)) return;
    this.warmScheduled = true;
    this.warmHandle = this.scheduler.request(() => {
      this.warmScheduled = false;
      this.warmHandle = null;
      if (this.destroyed) return;
      this.warmSlice(WARM_BUDGET_MS);
      this.scheduleWarm();
    });
  }

  /** Draws tiles of the earliest pending archetype within the time budget. */
  private warmSlice(budgetMs: number): void {
    for (let i = 0; i < this.orderedBanks.length; i++) {
      const bank = this.orderedBanks[i]!;
      if (bank.ready) continue;
      const deadline = nowMs() + budgetMs;
      while (bank.nextTile < bank.tiles.length) {
        this.drawTile(bank, bank.nextTile);
        bank.nextTile++;
        if (bank.nextTile < bank.tiles.length && nowMs() >= deadline) return;
      }
      this.finalizeBank(bank);
      return;
    }
  }

  private buildBank(bank: ArchetypeBank): void {
    while (bank.nextTile < bank.tiles.length) {
      this.drawTile(bank, bank.nextTile);
      bank.nextTile++;
    }
    this.finalizeBank(bank);
  }

  private drawTile(bank: ArchetypeBank, tileIndex: number): void {
    if (!bank.stage) bank.stage = new Container();
    const tile = bank.tiles[tileIndex]!;
    const arch = bank.archetype;
    const enemy = this.enemy;
    const variant = tile.variant;
    const frame = tile.sourceFrame;
    enemy.state = variant === LAUNCH_VARIANT ? 'dying' : 'alive';
    enemy.deathKind = 'launch';
    enemy.deathMaxTime = arch.death.baseDuration;
    enemy.archetypeId = arch.id;
    enemy.radius = arch.radius;
    enemy.hitFlashTimer = variant & 2 ? 1 : 0;
    enemy.hp = enemy.maxHp = arch.maxHp;
    enemy.facingX = variant % 2 ? -1 : 1;
    enemy.vx = enemy.facingX * arch.speed;
    const g = new Graphics();
    enemy.stridePhase = (frame * Math.PI * 2) / ATLAS_FRAMES;
    enemy.deathTimer = enemy.deathMaxTime * (1 - frame / (ATLAS_FRAMES - 1));
    if (variant === LAUNCH_VARIANT) enemy.hitFlashTimer = frame === 0 ? 1 : 0;
    drawEnemyStickman(g, enemy, enemy.stridePhase / 2);
    g.position.set((tileIndex % bank.cols) * WIDTH + WIDTH / 2, Math.floor(tileIndex / bank.cols) * HEIGHT + FEET);
    bank.stage.addChild(g);
  }

  private finalizeBank(bank: ArchetypeBank): void {
    if (bank.ready || !bank.stage) return;
    bank.sheet = this.renderer.generateTexture({
      target: bank.stage,
      frame: new Rectangle(0, 0, bank.cols * WIDTH, bank.rows * HEIGHT),
      resolution: this.resolution,
      antialias: true,
    });
    bank.stage.destroy({ children: true });
    bank.stage = null;
    const source = bank.sheet.source;
    for (let i = 0; i < bank.tiles.length; i++) {
      const texture = new Texture({
        source,
        frame: new Rectangle((i % bank.cols) * WIDTH, Math.floor(i / bank.cols) * HEIGHT, WIDTH, HEIGHT),
      });
      bank.textures.push(texture);
      const destIndices = bank.tiles[i]!.destPoseIndices;
      for (let d = 0; d < destIndices.length; d++) bank.poses[destIndices[d]!] = texture;
    }
    bank.ready = true;
  }
}
