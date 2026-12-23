import { BloomFilter } from 'pixi-filters';
import { Application, Container, Graphics, RendererType, Sprite } from 'pixi.js';
import type { WebGLRenderer } from 'pixi.js';
import { getEnemyArchetype, getEnemyAttack } from '../data/enemies';
import { RenderQuality } from './RenderQuality';
import { EnemyAtlas } from './EnemyAtlas';
import { EffectTextures, SpritePool } from './SpritePool';
import type { GameRenderHost } from '../engine/Game';
import { GEM_COLORS, RARITY_COLORS } from '../data/items';
import {
  POOL_BLOOD_ORBS,
  POOL_CHESTS,
  POOL_ENEMIES,
  POOL_MIRROR_SILHOUETTES,
  POOL_STORM_COILS,
  POOL_TIME_GHOSTS,
  POOL_XP_GEMS,
  type World,
} from '../engine/world/World';
import { DamageTextPool } from './DamageTextPool';
import { FLASK_RADIUS } from '../data/relicItems';
import { DOME_RADIUS, PAD_RADIUS } from '../data/travelItems';
import { isAirborne } from '../data/procScaling';
import { isInsideNullField } from '../engine/combat/StatusEffectSystem';
import { depthKey, fitCameraZoom, ISO_SCALE_X, ISO_SCALE_Y, shadowScaleForHeight, ViewBounds, worldToScreen } from './IsoMath';
import { MapRenderer } from './MapRenderer';
import {
  VerletHeadband,
  drawEnemyStickman,
  drawEnemyStatus,
  spawnScale,
  drawPlayerAfterimage,
  drawPlayerStickman,
  type PlayerPoseSnapshot,
} from './StickmanRig';
import { VfxRenderer } from './VfxRenderer';
import { drawLoadoutVfx } from './LoadoutVfxRenderer';
import { OrdnanceRenderer } from './OrdnanceRenderer';
import { MutationAuraRenderer } from './MutationAuraRenderer';
import { getMutationDefinition } from '../data/mutations';
import { MUTATION_SIGILS } from '../data/mutationVisuals';
import { isCombatPhase } from '../engine/RunPhases';
import { resolveRenderHzWithSetting } from '../engine/GameTiming';
import {
  settingsStore as engineSettingsStore,
  type FrameRateSetting,
  type GameSettings,
  type QualityPreset,
} from '../engine/SettingsStore';

const MAX_AFTERIMAGES = 8;

/** Title/character showcase framing, including Settings opened over the title. */
function isShowcasePhase(world: World): boolean {
  return (
    world.phase === 'TITLE' ||
    world.phase === 'CHARACTER_SELECT' ||
    (world.phase === 'SETTINGS' && world.returnPhase === 'TITLE')
  );
}

function createPoseSnapshot(): PlayerPoseSnapshot {
  return {
    sx: 0, sy: 0,
    hipX: 0, hipY: 0, neckX: 0, neckY: 0, headX: 0, headY: 0,
    lKneeX: 0, lKneeY: 0, lFootX: 0, lFootY: 0,
    rKneeX: 0, rKneeY: 0, rFootX: 0, rFootY: 0,
    lElbowX: 0, lElbowY: 0, lHandX: 0, lHandY: 0,
    rElbowX: 0, rElbowY: 0, rHandX: 0, rHandY: 0,
  };
}

export class Renderer implements GameRenderHost {
  private readonly quality = new RenderQuality();
  private touch = false;
  private settings: GameSettings = engineSettingsStore.get();
  private worldRef: World | null = null;
  private settingsUnsub: (() => void) | null = null;
  private benchmarkQualityOverride: QualityPreset | null = null;
  private benchmarkHzOverride: FrameRateSetting | null = null;
  private appliedPreset: QualityPreset | null = null;
  private appliedHz: FrameRateSetting | null = null;
  private shakeScale = 1;
  private bloom: BloomFilter | null = null;
  private readonly inactive = new Container();
  private readonly app = new Application();
  private readonly worldRoot = new Container();
  private readonly floorLayer = new Container();
  private readonly decalLayer = new Container();
  private readonly shadowLayer = new Container();
  private readonly entityLayer = new Container();
  private readonly vfxLayer = new Container();
  private readonly damageTextLayer = new Container();
  private readonly flashOverlay = new Graphics();

  private readonly shadowG = new Graphics();
  private readonly afterimageG = new Graphics();
  private readonly playerG = new Graphics();
  private readonly titleFxG = new Graphics();
  private readonly headband = new VerletHeadband();
  private readonly view = new ViewBounds();
  private atlas!: EnemyAtlas;
  private textures!: EffectTextures;
  private shadows!: SpritePool;
  private readonly enemySprites: Sprite[] = [];
  private readonly poseIds = new Int32Array(POOL_ENEMIES);
  // Stagger cache for distant vector enemies: last drawn enemy id + pose mode + frame per pool slot (zero alloc).
  private readonly vectorPoseIds = new Int32Array(POOL_ENEMIES).fill(-1);
  private readonly vectorPoseModes = new Int8Array(POOL_ENEMIES).fill(-1);
  private readonly vectorPoseFrames = new Int32Array(POOL_ENEMIES).fill(-1);
  private bloomFailed = false;
  private lastHostW = 0;
  private lastHostH = 0;
  private lastDpr = 0;
  // Visual-only PRNG (mulberry32): cosmetic jitter/embers must not consume the combat Math.random stream,
  // so render-schedule changes (throttling) can never alter combat outcomes.
  private visualRngState = 0x9e3779b9;
  private previousEnemies = 0;
  private previousGems = 0;
  private readonly gemTrails = new Graphics();
  private pillarStates!: Int8Array;
  private frameIndex = 0;
  private readonly enemyGraphics: Graphics[] = [];
  private readonly gemSprites: Sprite[] = [];
  private readonly chestGraphics: Graphics[] = [];
  private readonly pillarGraphics: Graphics[] = [];
  private readonly stormCoilGraphics: Graphics[] = [];
  private readonly bloodOrbGraphics: Graphics[] = [];
  private readonly timeGhostGraphics: Graphics[] = [];
  private readonly mirrorGraphics: Graphics[] = [];
  private readonly craneG = new Graphics();
  private readonly strawG = new Graphics();
  private readonly itemLinkG = new Graphics();

  // Fixed pre-allocated ring buffer for Kensei speed/attack ghost afterimages (zero alloc)
  private readonly afterimages: PlayerPoseSnapshot[] = Array.from(
    { length: MAX_AFTERIMAGES },
    createPoseSnapshot,
  );
  private readonly afterimageLife = new Float32Array(MAX_AFTERIMAGES);
  private readonly afterimageColor = new Uint32Array(MAX_AFTERIMAGES);
  private afterimageWrite = 0;
  private afterimageTimer = 0;

  // Lightweight fixed array for ambient drifting embers on Title screen (zero alloc)
  private readonly emberX = new Float32Array(28);
  private readonly emberY = new Float32Array(28);
  private readonly emberSpeed = new Float32Array(28);
  private readonly emberSize = new Float32Array(28);
  private readonly emberPhase = new Float32Array(28);

  private mapRenderer!: MapRenderer;
  private vfx!: VfxRenderer;
  private ordnanceRenderer!: OrdnanceRenderer;
  private aura!: MutationAuraRenderer;
  private damageTextPool!: DamageTextPool;

  private camX = 0;
  private camY = 0;
  private camZoom = 1;
  private timeSec = 0;
  private ready = false;
  private destroyed = false;

  async init(canvas: HTMLCanvasElement, world: World): Promise<void> {
    const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    this.touch = coarsePointer;
    this.settings = engineSettingsStore.get();
    this.quality.init(coarsePointer, resolveRenderHzWithSetting(this.settings.frameRate));
    this.quality.applyPreset(this.settings.quality, coarsePointer);
    await this.app.init({
      canvas,
      background: world.map.palette.voidBg,
      antialias: !coarsePointer,
      autoDensity: true,
      // Manual submission only: Game's RAF is the single render schedule (see app.render() in render()).
      autoStart: false,
      resolution: this.quality.resolution,
      resizeTo: canvas.parentElement ?? window,
    });

    if (this.destroyed) {
      this.app.destroy(true, { children: true });
      return;
    }

    // Build exact layer stack
    this.entityLayer.sortableChildren = true;
    this.worldRoot.addChild(this.floorLayer);
    this.worldRoot.addChild(this.decalLayer);
    this.worldRoot.addChild(this.shadowLayer);
    this.worldRoot.addChild(this.entityLayer);
    this.worldRoot.addChild(this.vfxLayer);
    this.worldRoot.addChild(this.damageTextLayer);

    this.app.stage.addChild(this.worldRoot);
    this.app.stage.addChild(this.flashOverlay);

    // Bloom is created lazily by syncQualityTier only when a tier actually enables it (ultra).

    // Build chunked multi-biome compound floor, Torii gates, shrines, braziers & ambient motes
    this.mapRenderer = new MapRenderer(
      this.floorLayer,
      this.entityLayer,
      this.shadowLayer,
      this.vfxLayer,
      world,
    );

    // Single batched shadow Graphics on shadowLayer
    this.shadowLayer.addChild(this.shadowG);

    this.atlas = new EnemyAtlas(this.app.renderer);
    this.textures = new EffectTextures(this.app.renderer);
    this.shadows = new SpritePool(this.shadowLayer, POOL_ENEMIES + POOL_XP_GEMS);
    this.pillarStates = new Int8Array(world.pillars.length).fill(-1);

    // Pre-allocate pillar Graphics inside sortable entityLayer
    for (let i = 0; i < world.pillars.length; i++) {
      const g = new Graphics();
      this.entityLayer.addChild(g);
      this.pillarGraphics.push(g);
    }

    this.shadowLayer.addChild(this.gemTrails);
    for (let i = 0; i < POOL_XP_GEMS; i++) {
      const sprite = new Sprite();
      sprite.anchor.set(0.5);
      this.inactive.addChild(sprite);
      this.gemSprites.push(sprite);
    }

    // Pre-allocate World Chest Graphics pool inside sortable entityLayer
    for (let i = 0; i < POOL_CHESTS; i++) {
      const g = new Graphics();
      g.visible = false;
      this.entityLayer.addChild(g);
      this.chestGraphics.push(g);
    }

    // Only visible enemy poses and overlays participate in depth sorting.
    for (let i = 0; i < POOL_ENEMIES; i++) {
      const g = new Graphics();
      g.visible = false;
      this.inactive.addChild(g);
      this.enemyGraphics.push(g);
      const sprite = new Sprite();
      sprite.anchor.set(0.5, this.atlas.anchorY);
      sprite.visible = false;
      this.inactive.addChild(sprite);
      this.enemySprites.push(sprite);
    }

    // Player stickman rig & ghost afterimage trail inside sortable entityLayer
    this.entityLayer.addChild(this.craneG, this.strawG);
    this.itemLinkG.blendMode = 'add';
    this.vfxLayer.addChild(this.itemLinkG);
    for (let i = 0; i < POOL_STORM_COILS; i++) {
      const g = new Graphics();
      g.visible = false;
      this.entityLayer.addChild(g);
      this.stormCoilGraphics.push(g);
    }
    for (let i = 0; i < POOL_BLOOD_ORBS; i++) {
      const g = new Graphics();
      g.visible = false;
      this.entityLayer.addChild(g);
      this.bloodOrbGraphics.push(g);
    }
    for (let i = 0; i < POOL_TIME_GHOSTS; i++) {
      const g = new Graphics();
      g.visible = false;
      this.entityLayer.addChild(g);
      this.timeGhostGraphics.push(g);
    }
    for (let i = 0; i < POOL_MIRROR_SILHOUETTES; i++) {
      const g = new Graphics();
      g.visible = false;
      this.entityLayer.addChild(g);
      this.mirrorGraphics.push(g);
    }

    this.afterimageG.blendMode = 'add';
    this.entityLayer.addChild(this.afterimageG);
    this.entityLayer.addChild(this.playerG);

    // GPU decorative particles run only on Pixi's real GPU backends, checked
    // via the renderer's own type enum (no eager WebGPU import, no probe
    // contexts). Shader compilation is lazy, so a WebGL backend must also
    // prove a WebGL2 context (instancing + GLSL 300 es); WebGL1/canvas fall
    // back to CPU sprites. ?gpuParticles=0 forces the same fallback for A/B.
    // The engine flag is set from the constructed meshes, so physics and
    // rendering can never disagree about which path owns particle motion.
    const rendererType = this.app.renderer.type;
    let gpuBackend = rendererType === RendererType.WEBGPU;
    if (rendererType === RendererType.WEBGL) {
      const gl = (this.app.renderer as WebGLRenderer).gl;
      gpuBackend = !!gl && String(gl.getParameter(7938 /* gl.VERSION */)).startsWith('WebGL 2');
    }
    const gpuParticles =
      gpuBackend &&
      new URLSearchParams(globalThis.location?.search ?? '').get('gpuParticles') !== '0';
    this.vfx = new VfxRenderer(this.decalLayer, this.vfxLayer, this.textures, this.view, gpuParticles);
    this.ordnanceRenderer = new OrdnanceRenderer(this.entityLayer, this.vfxLayer);
    world.gpuParticles = this.vfx.gpuParticlesActive;
    this.aura = new MutationAuraRenderer(this.vfxLayer);
    this.titleFxG.blendMode = 'add';
    this.vfxLayer.addChild(this.titleFxG);
    for (let i = 0; i < this.emberX.length; i++) {
      this.emberX[i] = (this.visualRandom() - 0.5) * 900;
      this.emberY[i] = (this.visualRandom() - 0.5) * 520;
      this.emberSpeed[i] = 14 + this.visualRandom() * 24;
      this.emberSize[i] = 1.4 + this.visualRandom() * 2.2;
      this.emberPhase[i] = this.visualRandom() * Math.PI * 2;
    }
    this.damageTextPool = new DamageTextPool(this.damageTextLayer);

    this.resetCamera(world);
    this.syncQualityTier(world);
    this.worldRef = world;
    this.ready = true;
    this.appliedPreset = this.settings.quality;
    this.appliedHz = this.settings.frameRate;
    this.applySettingsVisuals();
    this.settingsUnsub = engineSettingsStore.subscribe(() => this.onSettingsChanged());
  }

  /** Applies frame-rate-independent visual settings fields (shake strength, HUD blur tier). */
  private applySettingsVisuals(): void {
    this.shakeScale =
      this.settings.screenShake === 'off' ? 0 : this.settings.screenShake === 'reduced' ? 0.4 : 1;
  }

  private onSettingsChanged(): void {
    this.settings = engineSettingsStore.get();
    this.applySettingsVisuals();
    this.applyEffectiveQuality();
  }

  /** Reconciles settings + benchmark overrides with the live quality tier and canvas buffer. */
  private applyEffectiveQuality(): void {
    const preset = this.benchmarkQualityOverride ?? this.settings.quality;
    const hz = this.benchmarkHzOverride ?? resolveRenderHzWithSetting(this.settings.frameRate);
    const presetChanged = preset !== this.appliedPreset;
    const hzChanged = hz !== this.appliedHz;
    this.quality.setCadence(hz);
    if (presetChanged) {
      this.quality.applyPreset(preset, this.touch);
      this.appliedPreset = preset;
    }
    this.appliedHz = hz;
    if (presetChanged && this.ready && this.worldRef) {
      this.resizeForQuality();
      this.syncQualityTier(this.worldRef);
    }
  }

  private resizeForQuality(): void {
    const hostEl = this.app.canvas.parentElement;
    const hostW = hostEl?.clientWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 0);
    const hostH = hostEl?.clientHeight ?? (typeof window !== 'undefined' ? window.innerHeight : 0);
    if (hostW <= 0 || hostH <= 0) return;
    this.lastHostW = hostW;
    this.lastHostH = hostH;
    this.lastDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.app.renderer.resize(hostW, hostH, this.quality.resolution);
  }

  setQualityOverride(preset: QualityPreset | null): void {
    this.benchmarkQualityOverride = preset;
    this.applyEffectiveQuality();
  }

  setFrameRateOverride(hz: FrameRateSetting | null): void {
    this.benchmarkHzOverride = hz;
    this.applyEffectiveQuality();
  }

  getQualityTier(): number {
    return this.quality.tier;
  }

  private visualRandom(): number {
    let t = (this.visualRngState = (this.visualRngState + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Applies the current quality tier: particle budget, bloom gate, and the CSS blur tier attribute. */
  private syncQualityTier(world: World): void {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.vkQuality = String(this.quality.tier);
    }
    world.setParticleBudget(this.quality.current.particles);
    if (this.quality.bloom) {
      if (!this.bloom && !this.bloomFailed) {
        try {
          this.bloom = new BloomFilter({ strength: 2.3, quality: 3, kernelSize: 5 });
        } catch (err) {
          this.bloomFailed = true;
          console.warn('[VectorKill] Bloom unavailable', err);
        }
      }
      this.vfxLayer.filters = this.bloom ? [this.bloom] : null;
    } else {
      this.vfxLayer.filters = null;
    }
  }

  resetCamera(world: World): void {
    const p = worldToScreen(world.player.x, world.player.y, 0);
    const isShowcase = isShowcasePhase(world);
    const viewW = this.app.screen?.width ?? 1280;
    const viewH = this.app.screen?.height ?? 720;
    const fitZoom = fitCameraZoom(viewW, viewH);
    this.camZoom = fitZoom * (isShowcase ? 1.32 : 1);
    // Left-docked showcase framing only when there is room beside the title copy.
    const showcaseOffset = isShowcase && viewW >= 760 ? (viewW * 0.14) / this.camZoom : 0;
    this.camX = p.sx - showcaseOffset;
    this.camY = isShowcase ? p.sy - 10 : p.sy;
    this.pillarStates?.fill(-1);
    this.poseIds.fill(-1);
    this.vectorPoseIds.fill(-1);
    this.vectorPoseModes.fill(-1);
    this.vectorPoseFrames.fill(-1);
    this.headband.reset(p.sx - 12, p.sy - 44);
    this.afterimageLife.fill(0);
    this.afterimageTimer = 0;
  }

  render(world: World, frameDt: number): void {
    if (!this.ready || this.destroyed) return;
    this.timeSec += frameDt;
    // Snap the backing buffer to the canvas box on the submitting frame (ResizePlugin may lag one frame);
    // Game forces a submit on viewport changes, so resize stays responsive even in static modals.
    const hostEl = this.app.canvas.parentElement;
    const hostW = hostEl?.clientWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 0);
    const hostH = hostEl?.clientHeight ?? (typeof window !== 'undefined' ? window.innerHeight : 0);
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    // DPR-only changes (browser zoom, moving between monitors) keep the CSS box but must re-apply resolution.
    if (hostW > 0 && hostH > 0 && (hostW !== this.lastHostW || hostH !== this.lastHostH || dpr !== this.lastDpr)) {
      this.lastHostW = hostW;
      this.lastHostH = hostH;
      this.lastDpr = dpr;
      this.app.renderer.resize(hostW, hostH, this.quality.resolution);
    }
    if (isCombatPhase(world.phase) && this.quality.sample(frameDt)) {
      // Fractional pixel ratios round the backing buffer. Reuse the layout size to avoid drift.
      this.app.renderer.resize(hostW || window.innerWidth,
        hostH || window.innerHeight, this.quality.resolution);
      this.syncQualityTier(world);
    }

    const p = world.player;
    const target = worldToScreen(p.x, p.y, 0);

    const isTitle = isShowcasePhase(world);
    const isDefeat = world.player.hp <= 0 || world.phase === 'GAME_OVER';
    const viewW = this.app.screen.width;
    const viewH = this.app.screen.height;

    // Gentle orbital framing & cinematic zoom on Title screen and Defeat collapse
    // Cinematic push-in toward the bursting chest while its seal cracks open.
    const openingChest = !isTitle && !isDefeat ? world.getOpeningChest() : null;
    const fitZoom = fitCameraZoom(viewW, viewH);
    const targetZoom = fitZoom * (isTitle
      ? 1.32
      : isDefeat
        ? 1.24
        : openingChest
          ? openingChest.rarity === 'legendary'
            ? 1.28
            : 1.18
          : 1);
    this.camZoom += (targetZoom - this.camZoom) * (1 - Math.exp((isDefeat ? -3.2 : -5) * frameDt));

    const showcaseOffset = viewW >= 760 ? (viewW * 0.14) / this.camZoom : 0;
    let goalCamX = isTitle ? target.sx - showcaseOffset + Math.sin(this.timeSec * 0.35) * 26 : target.sx;
    let goalCamY = isTitle ? target.sy - 10 + Math.cos(this.timeSec * 0.28) * 14 : target.sy;
    if (openingChest) {
      const cp = worldToScreen(openingChest.x, openingChest.y, openingChest.z);
      goalCamX = target.sx + (cp.sx - target.sx) * 0.62;
      goalCamY = target.sy + (cp.sy - target.sy) * 0.62;
    }

    // Smooth camera lerp: 1 - exp(-10 * dt)
    const lerpFactor = 1 - Math.exp(-10 * frameDt);
    this.camX += (goalCamX - this.camX) * lerpFactor;
    this.camY += (goalCamY - this.camY) * lerpFactor;

    // Directional decaying camera shake (scaled by the screen-shake accessibility setting)
    let shakeX = 0;
    let shakeY = 0;
    const shakeMag = world.shakeMag * this.shakeScale;
    if (shakeMag > 0.1) {
      const jitter = (this.visualRandom() - 0.5) * 0.7;
      const sxDir = world.shakeDirX - world.shakeDirY;
      const syDir = (world.shakeDirX + world.shakeDirY) * 0.5;
      const sLen = Math.hypot(sxDir, syDir) || 1;
      shakeX = ((sxDir / sLen) + jitter) * shakeMag;
      shakeY = ((syDir / sLen) + jitter) * shakeMag;
    }

    this.worldRoot.scale.set(this.camZoom);
    this.worldRoot.position.set(
      viewW * 0.5 - this.camX * this.camZoom + shakeX,
      viewH * 0.5 - this.camY * this.camZoom + shakeY,
    );

    this.view.x = this.camX - shakeX / this.camZoom;
    this.view.y = this.camY - shakeY / this.camZoom;
    this.view.halfWidth = viewW / (2 * this.camZoom);
    this.view.halfHeight = viewH / (2 * this.camZoom);
    this.frameIndex++;

    // 0) Frustum-culled biome floor, animated pools/magma, shrines, braziers, biome motes
    this.mapRenderer.update(
      world,
      this.camX,
      this.camY,
      viewW,
      viewH,
      this.camZoom,
      this.timeSec,
      frameDt,
    );

    // 1) Grounded shadows strictly at z = 0
    this.renderShadows(world);

    // 2) Pillars (isometric 2.5D beveled columns with cracks)
    this.renderPillars(world);

    // 3) XP gems, Blood Orbs, Storm Coils, Time Ghosts, Mirror Silhouettes & glowing World Chests
    this.renderGems(world);
    this.renderBloodOrbs(world);
    this.renderStormCoils(world);
    this.renderTravelItems(world);
    this.ordnanceRenderer.render(world, this.timeSec, this.view);
    this.renderTimeGhosts(world);
    this.renderMirrors(world);
    this.renderChests(world);

    // 4) Player stickman rig + Verlet headband + ghost afterimage trail
    const pScreenX = target.sx;
    const pScreenY = target.sy - p.z;
    this.playerG.position.set(pScreenX, pScreenY);
    this.playerG.zIndex = depthKey(p.x, p.y);
    const deathProgress =
      world.player.hp <= 0 && world.playerDeathDuration > 0
        ? Math.min(1, Math.max(0, 1 - world.playerDeathTimer / world.playerDeathDuration))
        : 0;

    // Sync Kensei's sword swing pose with Title showcase slash cycle
    const titleCycle = this.timeSec % 3.2;
    const titleAtkT = isTitle && titleCycle < 0.24 ? Math.max(0, 1 - titleCycle / 0.24) : 0;

    const wantAfterimage =
      !isTitle &&
      deathProgress === 0 &&
      (p.slipstreamTimer > 0 ||
        p.momentum > 0.52 ||
        p.attackPoseTimer > 0.04 ||
        p.ghostAnchorTimer > 0);
    this.afterimageTimer -= frameDt;
    const capturePose = wantAfterimage && this.afterimageTimer <= 0;
    const slot = capturePose ? this.afterimages[this.afterimageWrite]! : undefined;

    const hasPhoenixAura = world.statResolver.hasReviveItem && p.phoenixKillsLeft <= 0;
    const visualFlags =
      (world.getItemStacks('jade_ward') > 0 ? 1 : 0) |
      (world.skillMechanics.endlessFlowBlades && (p.momentum >= 0.99 || p.passiveOverdriveTimer > 0) ? 2 : 0) |
      (world.skillMechanics.overdraw && (p.standStillTimer >= 0.18 || (world.skillMechanics.ghostAnchor && p.ghostAnchorTimer > 0)) ? 4 : 0);
    // Weapon mutations tint the held weapon toward the newest weapon-scoped accent.
    let weaponTint = 0;
    for (let i = 0; i < world.activeMutations.length; i++) {
      const def = getMutationDefinition(world.activeMutations[i]!.id);
      if (def?.weaponId === world.character.weaponId) {
        const sigil = MUTATION_SIGILS[def.id];
        if (sigil) weaponTint = sigil.color;
      }
    }
    drawPlayerStickman(
      this.playerG,
      p,
      world.character,
      this.headband,
      pScreenX,
      pScreenY,
      frameDt,
      this.timeSec,
      deathProgress,
      titleAtkT,
      -0.32,
      slot,
      hasPhoenixAura,
      visualFlags,
      weaponTint,
    );

    if (capturePose) {
      this.afterimageLife[this.afterimageWrite] = p.slipstreamTimer > 0 ? 0.28 : 0.2;
      this.afterimageColor[this.afterimageWrite] =
        p.ghostAnchorTimer > 0
          ? 0x5eead4
          : p.wrathBuffTimer > 0
            ? 0xf97316
            : p.slipstreamTimer > 0
              ? 0x7dd3fc
              : world.character.accentColor;
      this.afterimageWrite = (this.afterimageWrite + 1) % MAX_AFTERIMAGES;
      this.afterimageTimer = p.slipstreamTimer > 0 || p.ghostAnchorTimer > 0 ? 0.036 : 0.055;
    }

    // Draw decaying ghost afterimages right behind player
    this.afterimageG.clear();
    this.afterimageG.position.set(pScreenX, pScreenY);
    this.afterimageG.zIndex = depthKey(p.x, p.y) - 0.5;
    for (let i = 0; i < MAX_AFTERIMAGES; i++) {
      const life = this.afterimageLife[i]!;
      if (life <= 0) continue;
      const nextLife = Math.max(0, life - frameDt);
      this.afterimageLife[i] = nextLife;
      if (nextLife > 0.005) {
        const a = Math.min(1, nextLife / 0.24) * 0.42;
        drawPlayerAfterimage(
          this.afterimageG,
          this.afterimages[i]!,
          pScreenX,
          pScreenY,
          this.afterimageColor[i]!,
          a,
        );
      }
    }

    // 5) Enemy stickmen (pre-allocated pool)
    const showWildfire = world.getItemStacks('ashen_talisman') > 0;
    const showAirborneVuln = world.getItemStacks('seismic_anvil') > 0;
    const markStyle =
      (world.getMutationStacks('mark_of_ruin') > 0 ? 1 : 0) |
      (world.getMutationStacks('hunters_mark') > 0 ? 2 : 0);
    const frostfallMark = world.getMutationStacks('frostfall_ring') > 0;
    const activeE = world.activeEnemyCount;
    for (let i = 0; i < activeE; i++) {
      const e = world.enemies[i]!;
      const g = this.enemyGraphics[i]!;
      const sprite = this.enemySprites[i]!;
      const sx = (e.x - e.y) * ISO_SCALE_X;
      const sy = (e.x + e.y) * ISO_SCALE_Y - e.z;
      // Windup lines can cross the viewport even when the attacker is outside.
      if (e.spawnDelay > 0 || (e.aiPhase !== 'windup' && !this.view.contains(sx, sy, 160))) {
        this.vectorPoseIds[i] = -1;
        this.showEntity(g, false);
        this.showEntity(sprite, false);
        continue;
      }
      const arch = getEnemyArchetype(e.archetypeId);
      const ordinary = !arch.boss && !e.isElite;
      const launch = ordinary && e.state === 'dying' && e.deathKind === 'launch';
      const chase = ordinary && e.state === 'alive' && e.aiPhase === 'chase';
      const left = e.facingX < e.facingY;
      const dxP = e.x - p.x;
      const dyP = e.y - p.y;
      const distSqP = dxP * dxP + dyP * dyP;
      const distant = distSqP > 200 * 200;
      const pose = launch
        ? this.atlas.launch(e.archetypeId, 1 - Math.max(0, e.deathTimer / e.deathMaxTime))
        : chase ? this.atlas.get(e.archetypeId, e.stridePhase, left, e.hitFlashTimer > 0) : undefined;
      this.showEntity(sprite, !!pose);
      const depth = depthKey(e.x, e.y);
      g.position.set(sx, sy);
      g.zIndex = pose ? depth + 0.001 : depth;
      if (pose) {
        // Atlas path takes over this slot's shared Graphics (status overlay below): drop any vector cache.
        this.vectorPoseIds[i] = -1;
        sprite.texture = pose;
        sprite.position.set(sx, sy);
        sprite.zIndex = depth;
        sprite.alpha = e.alpha;
        const pop = launch ? 1 : spawnScale(e.spawnPopTimer);
        sprite.scale.set((launch && left ? -pop : pop) * (1 + e.squash * 0.34), pop * (1 - e.squash * 0.28));
        sprite.rotation = launch ? e.spinAngle :
          Math.sign(e.hitRecoilDirX - e.hitRecoilDirY || (left ? -1 : 1)) * e.hitRecoilTimer;
        if (launch) {
          this.showEntity(g, false);
          continue;
        }
        const ap = arch.appearance;
        const status = e.rallyTimer > 0 || e.weakenStacks > 0 || e.vitalityTimer > 0 || e.markedTimer > 0 || e.slowTimer > 0 || e.pinStacks > 0 ||
          e.bleedStacks > 0 || e.floatTime > 0 || (e.fractureMarks ?? 0) > 0 || (e.refractTimer ?? 0) > 0 ||
          e.burnTimer > 0 || e.stunTimer > 0 || e.bountyTimer > 0 || (showAirborneVuln && isAirborne(e)) ||
          (ap.showHpBarWhenDamaged && e.hp < e.maxHp);
        if (!status) {
          this.showEntity(g, false);
          continue;
        }
        // Keep transforms live while staggering distant status animations across frames.
        g.scale.copyFrom(sprite.scale);
        g.rotation = sprite.rotation;
        if (g.visible && this.poseIds[i] === e.id && distSqP > 160 * 160 &&
          (this.frameIndex + e.id) % 3 !== 0) continue;
        this.poseIds[i] = e.id;
        this.showEntity(g, true);
        g.clear();
        const hs = ap.heightScale;
        const bob = Math.abs(Math.sin(e.stridePhase)) * 2.8 * hs;
        const lean = (left ? -1 : 1) * arch.speed * 0.016;
        drawEnemyStatus(g, e, this.timeSec, showWildfire, showAirborneVuln,
          lean * 1.22, (-41 - bob) * hs, ap.headRadius, 0, (-15 - bob) * hs,
          lean, (-32 - bob) * hs, hs, ap.widthScale, markStyle, frostfallMark);
        continue;
      }
      this.poseIds[i] = -1;
      this.showEntity(g, true);
      // Distant non-critical vector poses redraw every 3rd render (cached Graphics stay posed in between);
      // windup telegraphs, hit reactions, spawns, deaths, and bosses always redraw frame-accurately.
      // Position/zIndex above already updated, so movement and depth sorting stay responsive.
      // Critical poses are never cached and the cache key includes the pose mode, so a windup telegraph
      // can never leak into the frames after the windup (or any other phase) ends.
      const critical = arch.boss || e.aiPhase === 'windup' || e.state !== 'alive' ||
        e.hitFlashTimer > 0 || e.hitRecoilTimer > 0 || e.spawnPopTimer > 0;
      const poseMode = (e.state === 'alive' ? 0 : 4) +
        (e.aiPhase === 'chase' ? 0 : e.aiPhase === 'windup' ? 1 : e.aiPhase === 'action' ? 2 : 3);
      if (!critical && distant && this.vectorPoseIds[i] === e.id && this.vectorPoseModes[i] === poseMode &&
          this.frameIndex - this.vectorPoseFrames[i]! < 3 && (this.frameIndex + i) % 3 !== 0) {
        continue;
      }
      if (critical) {
        this.vectorPoseIds[i] = -1;
      } else {
        this.vectorPoseIds[i] = e.id;
        this.vectorPoseModes[i] = poseMode;
        this.vectorPoseFrames[i] = this.frameIndex;
      }
      // Summoner windup previews only the portals that will open this cast
      // (living-cap aware, mirroring EnemyAttackSystem.summon).
      let summonPortals: number | undefined;
      if (e.aiPhase === 'windup') {
        const atk = getEnemyAttack(arch, e.bossPhase, e.attackIndex);
        if (atk.kind === 'summon') {
          let living = 0;
          for (let k = 0; k < activeE; k++) {
            const other = world.enemies[k]!;
            if (other.active && other.state === 'alive' && other.summonedBy === e.id) living++;
          }
          summonPortals = Math.min(atk.summonCount ?? 2, Math.max(0, (atk.summonMaxActive ?? 5) - living));
        }
      }
      drawEnemyStickman(g, e, this.timeSec, showWildfire, showAirborneVuln,
        summonPortals, world.map.halfWidth, world.map.halfHeight, markStyle, frostfallMark);
    }
    for (let i = activeE; i < this.previousEnemies; i++) {
      this.showEntity(this.enemyGraphics[i]!, false);
      this.showEntity(this.enemySprites[i]!, false);
    }

    this.previousEnemies = activeE;

    // 6) VFX (decals, telegraphs, additive slashes & trails, particles) + mutation aura
    this.vfx.update(world, this.timeSec, this.quality.current);
    this.aura.update(world, this.timeSec);
    this.renderTitleAtmosphere(isTitle, target.sx, target.sy, frameDt);

    // 7) Damage numbers (can be disabled in settings)
    const damageNumberLimit = this.settings.damageNumbers ? this.quality.current.numbers : 0;
    this.damageTextPool.update(world, this.view, damageNumberLimit);

    // 8) Screen flash overlay (player hurt / level up) + subtle low-HP danger pulse
    // Simulation decays the flash in EffectsPhysics while PLAYING/CHEST_OPENING;
    // in paused/modal phases it never runs, so decay by render dt here at the
    // same rate instead of freezing the tint for the whole modal.
    if (!isCombatPhase(world.phase) && world.phase !== 'CHEST_OPENING') {
      if (world.screenFlashAlpha > 0.005) {
        world.screenFlashAlpha *= Math.exp(-10 * frameDt);
      } else {
        world.screenFlashAlpha = 0;
      }
    }
    this.flashOverlay.clear();
    if (world.screenFlashAlpha > 0.01) {
      this.flashOverlay
        .rect(0, 0, viewW, viewH)
        .fill({ color: world.screenFlashColor, alpha: world.screenFlashAlpha });
    }
    if (isCombatPhase(world.phase) && p.hp > 0 && p.hp / Math.max(1, p.maxHp) < 0.3) {
      const danger = 0.22 + (Math.sin(this.timeSec * 6.5) * 0.5 + 0.5) * 0.26;
      const edge = 36;
      this.flashOverlay
        .rect(0, 0, viewW, edge).fill({ color: 0xef4444, alpha: danger * 0.45 })
        .rect(0, viewH - edge, viewW, edge).fill({ color: 0xef4444, alpha: danger * 0.45 })
        .rect(0, 0, edge, viewH).fill({ color: 0xef4444, alpha: danger * 0.45 })
        .rect(viewW - edge, 0, edge, viewH).fill({ color: 0xef4444, alpha: danger * 0.45 });
    }
    if (isCombatPhase(world.phase) && p.hp > 0) {
      if (isInsideNullField(world, p.x, p.y)) {
        // Nullified: violet interference vignette + flickering scan edges.
        const pulse = 0.55 + Math.sin(this.timeSec * 9) * 0.45;
        const edge = 44;
        const alpha = 0.16 + pulse * 0.12;
        this.flashOverlay
          .rect(0, 0, viewW, edge).fill({ color: 0x8b5cf6, alpha })
          .rect(0, viewH - edge, viewW, edge).fill({ color: 0x8b5cf6, alpha })
          .rect(0, 0, edge, viewH).fill({ color: 0x8b5cf6, alpha })
          .rect(viewW - edge, 0, edge, viewH).fill({ color: 0x8b5cf6, alpha });
      }
      if (p.chillTimer > 0) {
        const frost = Math.min(1, p.chillTimer / 1.2) * (0.12 + Math.sin(this.timeSec * 14) * 0.03);
        const edge = 30;
        this.flashOverlay
          .rect(0, 0, viewW, edge).fill({ color: 0x67e8f9, alpha: frost })
          .rect(0, viewH - edge, viewW, edge).fill({ color: 0x67e8f9, alpha: frost })
          .rect(0, 0, edge, viewH).fill({ color: 0x67e8f9, alpha: frost })
          .rect(viewW - edge, 0, edge, viewH).fill({ color: 0x67e8f9, alpha: frost });
      }
    }

    // Single manual submission on Game's RAF schedule (Pixi autoStart is disabled).
    this.app.render();
  }

  private renderShadows(world: World): void {
    const g = this.shadowG;
    g.clear();

    // Player shadow + active Shrine/Windstream aura rings
    const pp = worldToScreen(world.player.x, world.player.y, 0);
    const ps = shadowScaleForHeight(world.player.z);
    g.ellipse(pp.sx, pp.sy, 17 * ps, 8.5 * ps).fill({ color: 0x05060a, alpha: 0.48 * ps });
    if (world.player.chillTimer > 0 && isCombatPhase(world.phase)) {
      const cPulse = 0.7 + Math.sin(this.timeSec * 12) * 0.25;
      g.ellipse(pp.sx, pp.sy, 27, 13.5).stroke({ width: 2.2, color: 0x67e8f9, alpha: 0.62 * cPulse });
      g.ellipse(pp.sx, pp.sy, 20, 10).stroke({ width: 1.2, color: 0xe0f7ff, alpha: 0.5 * cPulse });
      for (let k = 0; k < 4; k++) {
        const a = this.timeSec * 1.8 + k * Math.PI * 0.5;
        g.circle(pp.sx + Math.cos(a) * 27, pp.sy + Math.sin(a) * 13.5, 2.2).fill({ color: 0xe0f7ff, alpha: 0.8 });
      }
    }
    if (isCombatPhase(world.phase) && isInsideNullField(world, world.player.x, world.player.y)) {
      const nPulse = 0.6 + Math.sin(this.timeSec * 7) * 0.3;
      g.ellipse(pp.sx, pp.sy, 30, 15).stroke({ width: 2.2, color: 0x8b5cf6, alpha: 0.7 * nPulse });
      for (let k = 0; k < 4; k++) {
        const a = -this.timeSec * 2.1 + k * Math.PI * 0.5;
        const sx = pp.sx + Math.cos(a) * 30;
        const sy = pp.sy + Math.sin(a) * 15;
        g.moveTo(sx, sy - 4).lineTo(sx + 3.4, sy).lineTo(sx, sy + 4).lineTo(sx - 3.4, sy)
          .closePath().fill({ color: 0xd8b4fe, alpha: 0.85 });
      }
    }
    if (world.player.wrathBuffTimer > 0) {
      const pPulse = 0.65 + Math.sin(this.timeSec * 12) * 0.25;
      g.ellipse(pp.sx, pp.sy, 32 * pPulse, 16 * pPulse).stroke({
        width: 2.5,
        color: 0xf97316,
        alpha: 0.35,
      });
    }
    // Ghost Anchor: spectral teal ring that marks the post-vault planted window.
    if (world.player.ghostAnchorTimer > 0) {
      const gPulse = 0.75 + Math.sin(this.timeSec * 18) * 0.25;
      const gAlpha = Math.min(1, world.player.ghostAnchorTimer / 0.4);
      g.ellipse(pp.sx, pp.sy, 30 * gPulse, 15 * gPulse).stroke({
        width: 2.4,
        color: 0x5eead4,
        alpha: 0.78 * gAlpha,
      });
      g.ellipse(pp.sx, pp.sy, 22, 11).stroke({
        width: 1.4,
        color: 0xccfbf1,
        alpha: 0.55 * gAlpha,
      });
      for (let k = 0; k < 4; k++) {
        const a = this.timeSec * 1.8 + (k / 4) * Math.PI * 2;
        const ax = pp.sx + Math.cos(a) * 30 * gPulse;
        const ay = pp.sy + Math.sin(a) * 15 * gPulse;
        g.circle(ax, ay, 2.6).fill({ color: 0xccfbf1, alpha: 0.85 * gAlpha });
      }
    }
    // Bastion Draw: golden planted sigil while standing still / ghost-anchored.
    if (
      world.skillMechanics.bastionDraw &&
      (world.player.standStillTimer >= 0.15 || world.player.ghostAnchorTimer > 0)
    ) {
      const bPulse = 0.78 + Math.sin(this.timeSec * 11) * 0.22;
      g.ellipse(pp.sx, pp.sy, 34 * bPulse, 17 * bPulse)
        .stroke({ width: 2.2, color: 0xfbbf24, alpha: 0.62 })
        .stroke({ width: 1.0, color: 0xfef08a, alpha: 0.55 });
      for (let k = 0; k < 4; k++) {
        const a = -this.timeSec * 1.4 + (k / 4) * Math.PI * 2;
        const sx = pp.sx + Math.cos(a) * 34 * bPulse;
        const sy = pp.sy + Math.sin(a) * 17 * bPulse;
        g.poly([sx, sy - 4, sx + 4, sy, sx, sy + 4, sx - 4, sy]).fill({ color: 0xfef08a, alpha: 0.85 });
      }
    }

    // Raigo Afterburner Vault: glowing steerable landing zone reticle on ground (z = 0)
    if (world.player.vaultActive && world.player.dashTimer > 0) {
      const vp = worldToScreen(world.player.x, world.player.y, 0);
      const vr = 175 * (1 + world.getSkillRank('av_ab1_2a') * 0.22);
      const rx = vr * ISO_SCALE_X;
      const ry = vr * ISO_SCALE_Y;
      const vPulse = 0.72 + Math.sin(this.timeSec * 22) * 0.28;
      const progress = Math.max(0, Math.min(1, 1 - world.player.dashTimer / Math.max(0.05, world.player.vaultDuration ?? 0.82)));
      g.ellipse(vp.sx, vp.sy, rx, ry)
        .fill({ color: 0xff7a18, alpha: 0.12 + progress * 0.14 })
        .stroke({ width: 3.0, color: 0xff7a18, alpha: 0.85 * vPulse });
      g.ellipse(vp.sx, vp.sy, rx * (1 - progress * 0.75), ry * (1 - progress * 0.75))
        .stroke({ width: 2.0, color: 0xfef08a, alpha: 0.9 });
      g.moveTo(vp.sx - 12, vp.sy).lineTo(vp.sx + 12, vp.sy)
        .moveTo(vp.sx, vp.sy - 6).lineTo(vp.sx, vp.sy + 6)
        .stroke({ width: 2, color: 0xffffff, alpha: 0.9 });
    }

    // Kensei Shadow Echo wind-ghost silhouettes with shrinking countdown rings
    for (let i = 0; i < world.shadowEchoes.length; i++) {
      const echo = world.shadowEchoes[i]!;
      if (!echo.active) continue;
      const ep = worldToScreen(echo.x, echo.y, 0);
      const u = Math.max(0, Math.min(1, echo.timer / Math.max(0.05, echo.maxTimer)));
      const rad = (20 + u * 34) * echo.areaMult;
      g.ellipse(ep.sx, ep.sy, rad * ISO_SCALE_X, rad * ISO_SCALE_Y)
        .stroke({ width: 2.4, color: 0x818cf8, alpha: 0.82 });
      g.ellipse(ep.sx, ep.sy, 16, 8).fill({ color: 0x6366f1, alpha: 0.35 });
      // Spectral stickman ghost silhouette
      g.moveTo(ep.sx, ep.sy - 2).lineTo(ep.sx, ep.sy - 28)
        .stroke({ width: 5, color: 0x818cf8, alpha: 0.65, cap: 'round' });
      g.circle(ep.sx, ep.sy - 36, 7.5)
        .fill({ color: 0xa5b4fc, alpha: 0.58 })
        .stroke({ width: 1.6, color: 0xffffff, alpha: 0.85 });
      g.moveTo(ep.sx, ep.sy - 24)
        .lineTo(ep.sx + Math.cos(echo.angle) * 20, ep.sy - 24 + Math.sin(echo.angle) * 12)
        .stroke({ width: 3.2, color: 0xe0e7ff, alpha: 0.78, cap: 'round' });
    }

    drawLoadoutVfx(g, world, this.timeSec);

    // Pillar shadows (angled subtly to match light direction)
    for (let i = 0; i < world.pillars.length; i++) {
      const pil = world.pillars[i]!;
      if (pil.destroyed) continue;
      const sp = worldToScreen(pil.x, pil.y, 0);
      if (!this.view.contains(sp.sx, sp.sy, 80)) continue;
      g.ellipse(sp.sx + 10, sp.sy + 6, pil.radius * ISO_SCALE_X * 1.15, pil.radius * ISO_SCALE_Y * 1.25).fill({
        color: 0x05060a,
        alpha: 0.46,
      });
    }

    // Enemy shadows
    for (let i = 0; i < world.activeEnemyCount; i++) {
      const e = world.enemies[i]!;
      if (!e.active || e.spawnDelay > 0) continue;
      const sx = (e.x - e.y) * ISO_SCALE_X;
      const sy = (e.x + e.y) * ISO_SCALE_Y;
      if (!this.view.contains(sx, sy, e.radius)) continue;
      const sc = shadowScaleForHeight(e.z);
      const rx = Math.max(8, e.radius * 0.92 * sc);
      this.shadows.draw(this.textures.disc, sx, sy, rx * 2, rx * 0.96, 0x05060a, 0.42 * sc * e.alpha);
    }

    for (let i = 0; i < world.activeEnemyProjectileCount; i++) {
      const ep = world.enemyProjectiles[i]!;
      const sx = (ep.x - ep.y) * ISO_SCALE_X;
      const sy = (ep.x + ep.y) * ISO_SCALE_Y;
      if (!this.view.contains(sx, sy, ep.radius + 10)) continue;
      const size = ep.radius * shadowScaleForHeight(ep.z);
      g.ellipse(sx, sy, size, size * 0.5).fill({ color: 0x05060a, alpha: 0.35 });
    }

    // Airborne gem shadows
    for (let i = 0; i < world.activeGemCount; i++) {
      const gem = world.xpGems[i]!;
      if (!gem.active) continue;
      const sx = (gem.x - gem.y) * ISO_SCALE_X;
      const sy = (gem.x + gem.y) * ISO_SCALE_Y;
      if (!this.view.contains(sx, sy, 16)) continue;
      const sc = shadowScaleForHeight(gem.z);
      const r = 6 + gem.tier * 1.2;
      this.shadows.draw(this.textures.disc, sx, sy, 2 * r * sc, 0.96 * r * sc, 0x05060a, 0.36 * sc);
    }

    this.shadows.finish();

    // World Chest shadows
    for (let i = 0; i < world.activeChestCount; i++) {
      const ch = world.chests[i]!;
      if (!ch.active) continue;
      const cp = worldToScreen(ch.x, ch.y, 0);
      if (!this.view.contains(cp.sx, cp.sy, 60)) continue;
      const sc = shadowScaleForHeight(ch.z);
      g.ellipse(cp.sx, cp.sy, 18 * sc, 9 * sc).fill({ color: 0x05060a, alpha: 0.44 * sc });
    }

    // Storm Coil shadows
    this.ordnanceRenderer.renderShadows(world, g, this.view);
    for (let i = 0; i < world.activeStormCoilCount; i++) {
      const c = world.stormCoils[i]!;
      if (!c.active) continue;
      const cp = worldToScreen(c.x, c.y, 0);
      if (!this.view.contains(cp.sx, cp.sy, 60)) continue;
      g.ellipse(cp.sx, cp.sy, 18, 9).fill({ color: 0x05060a, alpha: 0.46 });
    }

    // Blood Orb shadows
    for (let i = 0; i < world.activeBloodOrbCount; i++) {
      const o = world.bloodOrbs[i]!;
      if (!o.active) continue;
      const op = worldToScreen(o.x, o.y, 0);
      if (!this.view.contains(op.sx, op.sy, 40)) continue;
      const sc = shadowScaleForHeight(o.z);
      g.ellipse(op.sx, op.sy, 8 * sc, 4 * sc).fill({ color: 0x05060a, alpha: 0.36 * sc });
    }

    // Time Ghost shadows
    for (let i = 0; i < world.activeTimeGhostCount; i++) {
      const tg = world.timeGhosts[i]!;
      if (!tg.active) continue;
      const gp = worldToScreen(tg.x, tg.y, 0);
      if (!this.view.contains(gp.sx, gp.sy, 60)) continue;
      g.ellipse(gp.sx, gp.sy, 16, 8).fill({ color: 0x05060a, alpha: 0.3 });
    }

    // Mirror Silhouette shadows
    for (let i = 0; i < world.activeMirrorSilhouetteCount; i++) {
      const m = world.mirrorSilhouettes[i]!;
      if (!m.active) continue;
      const mp = worldToScreen(m.x, m.y, 0);
      if (!this.view.contains(mp.sx, mp.sy, 60)) continue;
      g.ellipse(mp.sx, mp.sy, 15, 7.5).fill({ color: 0x05060a, alpha: 0.34 });
    }
  }

  private renderPillars(world: World): void {
    const pal = world.map.palette;
    for (let i = 0; i < world.pillars.length; i++) {
      const pil = world.pillars[i]!;
      const g = this.pillarGraphics[i]!;
      if (pil.destroyed) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      const shake = pil.shakeTimer > 0 ? Math.sin(this.timeSec * 90) * 3.5 : 0;
      const base = worldToScreen(pil.x, pil.y, 0);
      if (!this.view.contains(base.sx, base.sy, 300)) {
        g.visible = false;
        continue;
      }
      g.position.set(base.sx + shake, base.sy);
      g.zIndex = depthKey(pil.x, pil.y);

      const r = pil.radius * 0.92;
      const h = pil.height;
      const dx = r * ISO_SCALE_X;
      const dy = r * ISO_SCALE_Y;
      const flash = pil.hitFlashTimer > 0;
      const dmgFrac = 1 - pil.hp / pil.maxHp;
      const state = flash ? 3 : dmgFrac > 0.55 ? 2 : dmgFrac > 0.25 ? 1 : 0;
      if (this.pillarStates[i] === state) continue;
      this.pillarStates[i] = state;
      g.clear();

      // Left face (lit)
      g.poly([-dx, 0, 0, dy, 0, dy - h, -dx, -h]).fill({
        color: flash ? 0xffffff : pil.sideAColor,
      });
      // Right face (shaded)
      g.poly([0, dy, dx, 0, dx, -h, 0, dy - h]).fill({
        color: flash ? 0xffffff : pil.sideBColor,
      });
      // Top bevel cap
      g.poly([0, -dy - h, dx, -h, 0, dy - h, -dx, -h])
        .fill({ color: flash ? 0xffffff : pil.topColor })
        .stroke({ width: 1.5, color: 0x64748b, alpha: 0.55 });

      // Decorative district accent band
      if (!flash) {
        g.moveTo(-dx, -h * 0.72)
          .lineTo(0, dy - h * 0.72)
          .lineTo(dx, -h * 0.72)
          .stroke({ width: 4, color: pil.accentColor, alpha: 0.78 });
      }

      // Cracks proportional to damage taken
      if (dmgFrac > 0.25 && !flash) {
        g.moveTo(-dx * 0.5, -h * 0.65)
          .lineTo(-dx * 0.25, -h * 0.42)
          .lineTo(-dx * 0.42, -h * 0.2)
          .stroke({ width: 2, color: pal.pillarCrack, alpha: 0.85 });
      }
      if (dmgFrac > 0.55 && !flash) {
        g.moveTo(dx * 0.25, -h * 0.8)
          .lineTo(dx * 0.52, -h * 0.5)
          .lineTo(dx * 0.22, -h * 0.24)
          .stroke({ width: 2.4, color: pal.pillarCrack, alpha: 0.92 });
        g.moveTo(-dx * 0.1, dy - h * 0.95)
          .lineTo(dx * 0.15, dy - h * 0.4)
          .stroke({ width: 2, color: 0xf59e0b, alpha: 0.45 });
      }
    }
  }

  private showEntity(node: Sprite | Graphics, visible: boolean): void {
    const layer = visible ? this.entityLayer : this.inactive;
    if (node.parent !== layer) layer.addChild(node);
    node.visible = visible;
  }

  private renderGems(world: World): void {
    const active = world.activeGemCount;
    const trails = this.gemTrails.clear();
    for (let i = 0; i < active; i++) {
      const gem = world.xpGems[i]!;
      const g = this.gemSprites[i]!;
      const bob = Math.sin(gem.bobPhase) * 3;
      const sx = (gem.x - gem.y) * ISO_SCALE_X;
      const sy = (gem.x + gem.y) * ISO_SCALE_Y - gem.z - 10 - bob;
      this.showEntity(g, this.view.contains(sx, sy, gem.magnetized ? 128 : 24));
      if (!g.visible) continue;
      g.position.set(sx, sy);
      g.zIndex = depthKey(gem.x, gem.y);
      g.texture = this.textures.gems[gem.tier]!;
      const size = 5 + gem.tier * 1.9;
      const col = GEM_COLORS[gem.tier]!;
      if (gem.magnetized) {
        // Project the last 55 ms of velocity into the gem's local screen space.
        const tx = (gem.vy - gem.vx) * ISO_SCALE_X * 0.055;
        const ty = (gem.vz - (gem.vx + gem.vy) * ISO_SCALE_Y) * 0.055;
        trails.moveTo(sx + tx, sy + ty).lineTo(sx, sy).stroke({ width: size * 0.85, color: col, alpha: 0.32 });
        trails.moveTo(sx + tx * 0.62, sy + ty * 0.62).lineTo(sx, sy).stroke({ width: 1.6, color: 0xffffff, alpha: 0.72 });
      }
    }
    for (let i = active; i < this.previousGems; i++) this.showEntity(this.gemSprites[i]!, false);
    this.previousGems = active;
  }

  private renderBloodOrbs(world: World): void {
    const active = world.activeBloodOrbCount;
    for (let i = 0; i < active; i++) {
      const o = world.bloodOrbs[i]!;
      const g = this.bloodOrbGraphics[i]!;
      const bob = Math.sin(o.bobPhase) * 3.5;
      const op = worldToScreen(o.x, o.y, o.z + 10 + bob);
      if (!this.view.contains(op.sx, op.sy, 80)) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      g.clear();
      g.position.set(op.sx, op.sy);
      g.zIndex = depthKey(o.x, o.y);

      const blink = o.life < 2 ? 0.55 + Math.sin(this.timeSec * 24 + i) * 0.4 : 1;
      const pulse = 1 + Math.sin(this.timeSec * 7 + o.bobPhase) * 0.14;
      // Outer ruby aura
      g.circle(0, 0, 12.5 * pulse).fill({ color: 0xf43f5e, alpha: 0.22 * blink });
      g.circle(0, 0, 8.5 * pulse).fill({ color: 0xbe123c, alpha: 0.52 * blink });
      // Core glowing blood orb + specular rose glint
      g.circle(0, 0, 6.4).fill({ color: 0xf43f5e, alpha: 0.96 * blink }).stroke({ width: 1.4, color: 0xfda4af, alpha: 0.9 * blink });
      g.circle(-2, -2, 2.2).fill({ color: 0xffe4e6, alpha: 0.95 * blink });
      // Orbiting tether ring
      const ang = this.timeSec * 4 + o.bobPhase;
      g.circle(Math.cos(ang) * 9, Math.sin(ang) * 4.5, 1.8).fill({ color: 0xfda4af, alpha: 0.85 * blink });
    }
    for (let i = active; i < this.bloodOrbGraphics.length; i++) {
      const g = this.bloodOrbGraphics[i]!;
      if (g.visible) g.visible = false;
    }
  }

  private renderTravelItems(world: World): void {
    const t = world.travel;
    const fx = this.itemLinkG;
    const time = this.timeSec;
    const wave = Math.sin(time * 5);
    const relics = world.relics;
    const player = world.player;
    const px = (player.x - player.y) * ISO_SCALE_X;
    const py = (player.x + player.y) * ISO_SCALE_Y;
    if (relics.threads) {
      const strands = Math.min(5, Math.ceil(relics.threads / 2));
      for (let i = 0; i < strands; i++) {
        const phase = time * 6 + i * Math.PI * 2 / strands;
        const x = px + Math.cos(phase) * 29;
        const y = py - 16 + Math.sin(phase) * 13;
        fx.moveTo(x, y).quadraticCurveTo(px + Math.cos(phase - 0.7) * 36,
          y - 10, px + Math.cos(phase - 1.4) * 29, py - 16 + Math.sin(phase - 1.4) * 13)
          .stroke({ color: 0xf9a8d4, width: 1.6, alpha: 0.78 });
        fx.circle(x, y, 2).fill(0xffeff9);
      }
    }
    if (relics.flasks) {
      const x = px + 24, y = py - 54 + 3 * wave;
      fx.circle(x, y, 10).fill({ color: 0x42f5bb, alpha: 0.2 });
      fx.circle(x, y, 6).fill(0x134e4a).stroke({ color: 0xcafff1, width: 1.6 });
      fx.rect(x - 2, y - 9, 4, 5).fill(0xcafff1);
      fx.circle(x, y + 1, 4).fill(0x42f5bb);
    }
    for (let i = 0; i < relics.pools.length; i++) {
      const pool = relics.pools[i]!;
      if (!pool.life) continue;
      const x = (pool.x - pool.y) * ISO_SCALE_X, y = (pool.x + pool.y) * ISO_SCALE_Y;
      const r = FLASK_RADIUS * Math.SQRT2 * ISO_SCALE_X;
      if (!this.view.contains(x, y, r + 48)) continue;
      const alpha = Math.min(1, pool.life * 3);
      fx.ellipse(x, y, r, r / 2).fill({ color: 0x0fbf91, alpha: 0.2 * alpha })
        .stroke({ color: 0x42f5bb, width: 2, alpha });
      for (let j = 0; j < 9; j++) {
        const age = (time * 0.86 + j * 0.39) % 1;
        const radius = r * (0.32 + (j % 3) * 0.26);
        const u = x + Math.cos(j * 2.4) * radius;
        const v = y + Math.sin(j * 2.4) * radius / 2 - age * 22;
        fx.moveTo(u - 3, v).lineTo(u + 3, v).moveTo(u, v - 3).lineTo(u, v + 3)
          .stroke({ color: 0xcafff1, width: 2, alpha: alpha * Math.sin(age * Math.PI) });
      }
    }
    const crane = this.craneG;
    const straw = this.strawG;
    crane.visible = t.crane > 0 &&
      this.view.contains((t.craneX - t.craneY) * ISO_SCALE_X, (t.craneX + t.craneY) * ISO_SCALE_Y, 140);
    straw.visible = t.decoy > 0 &&
      this.view.contains((t.strawX - t.strawY) * ISO_SCALE_X, (t.strawX + t.strawY) * ISO_SCALE_Y, 120);
    if (crane.visible) {
      const x = (t.craneX - t.craneY) * ISO_SCALE_X;
      const y = (t.craneX + t.craneY) * ISO_SCALE_Y;
      this.shadowG.ellipse(x,y,14,6).fill({color:0x101328,alpha:0.45});
      crane.position.set(x,y-48-wave*5);
      crane.zIndex = depthKey(t.craneX,t.craneY);
      crane.scale.x = Math.cos(world.elapsedSeconds*2.2+Math.PI/4)>0 ? -1 : 1;
      const wing = Math.sin(time*9)*12;
      crane.clear();
      crane.moveTo(-5,1).lineTo(10,-14-wing).lineTo(8,2).fill(0xa6bad8);
      crane.moveTo(-22,-4).lineTo(6,-1).lineTo(14,-15).lineTo(22,-10)
        .lineTo(15,-11).lineTo(6,7).lineTo(-7,5).fill(0xfffcdf);
      crane.moveTo(-7,5).lineTo(-17,-14-wing).lineTo(6,0).fill(0xffffff);
      crane.moveTo(-7,5).lineTo(6,0).lineTo(6,7).fill(0xb4c6ec);
      crane.moveTo(14,-15).lineTo(22,-10).lineTo(15,-11).fill(0xf05240);
      if (t.catchCD<=0) crane.circle(4,1,3).fill(0xfbbf24);
    }
    if (straw.visible) {
      const x = (t.strawX-t.strawY)*ISO_SCALE_X;
      const y = (t.strawX+t.strawY)*ISO_SCALE_Y;
      this.shadowG.ellipse(x,y,18,8).fill({color:0x120e09,alpha:0.5});
      straw.position.set(x,y);
      straw.zIndex = depthKey(t.strawX,t.strawY);
      straw.rotation = wave*0.075;
      straw.clear().moveTo(0,0).lineTo(0,-40).moveTo(-21,-28).lineTo(21,-28)
        .stroke({width:5,color:0x774224});
      for (let i=-4;i<=4;i++) straw.moveTo(i*1.6,-32).lineTo(i*3,-9+Math.sin(i*4+time*7)*2)
        .stroke({width:3,color:i%2 ? 0xd39437 : 0xfcd779});
      straw.circle(0,-40,10).fill(0xffdf91);
      straw.moveTo(-17,-44).lineTo(0,-56).lineTo(17,-44).fill(0xbd7926);
      straw.moveTo(-5,-42).lineTo(-1,-39).moveTo(5,-42).lineTo(1,-39).stroke({width:2,color:0x402218});
      straw.moveTo(-9,-32).lineTo(10,-32).lineTo(23,-38+wave*4).stroke({width:4,color:0xf04434});
      fx.ellipse(x,y,37+wave*7,17+wave*3).stroke({color:0xfbbf24,width:2,alpha:0.6});
    }
    // Project a world-space circle using the lengths of the two isometric basis rows.
    for (let i=0;i<t.pads.length;i++) {
      const pad = t.pads[i]!;
      if (pad.life<=0) continue;
      const x = (pad.x-pad.y)*ISO_SCALE_X, y = (pad.x+pad.y)*ISO_SCALE_Y;
      const r = PAD_RADIUS*Math.SQRT2*ISO_SCALE_X;
      if (!this.view.contains(x, y, r + 48)) continue;
      const alpha = Math.min(1,pad.life)*(pad.armed ? 0.95 : 0.48);
      // Stylized layered swirling cloud puffs.
      fx.ellipse(x,y,r,r/2).fill({color:0x38bdf8,alpha:alpha*0.14}).stroke({width:2,color:0x7dd3fc,alpha});
      for (let c=0;c<5;c++) {
        const a = time*1.2 + c*1.2566;
        fx.circle(x+Math.cos(a)*r*0.52,y+Math.sin(a)*r*0.24,9+(c%2)*3).fill({color:0xe0f2fe,alpha:alpha*0.28});
      }
      for (let j=-1;j<=1;j++) {
        const u = x+j*13+wave*3;
        fx.moveTo(u-5,y-7).lineTo(u+4,y).lineTo(u-5,y+7).stroke({width:2.6,color:0xbae6fd,alpha});
      }
    }
    const domeX = (t.bellX-t.bellY)*ISO_SCALE_X, domeY = (t.bellX+t.bellY)*ISO_SCALE_Y;
    const domeR = DOME_RADIUS*Math.SQRT2*ISO_SCALE_X;
    if (t.dome>0 && this.view.contains(domeX, domeY, domeR + 48)) {
      const x = domeX, y = domeY;
      const r = domeR;
      const alpha = Math.min(1,t.dome*2);
      fx.ellipse(x,y,r,r/2).fill({color:0xffca54,alpha:0.09*alpha}).stroke({width:3,color:0xffdc76,alpha});
      for (let j=1;j<=3;j++) {
        const h = j*0.25+wave*0.025;
        const width = r*Math.sqrt(1-h*h);
        fx.ellipse(x,y-h*r*0.7,width,width/2).stroke({width:1.4,color:0xffefbc,alpha:alpha*0.21});
      }
      for (let j=0;j<16;j++) {
        const a = j*Math.PI/8+time*0.3;
        const u = x+r*Math.cos(a), v = y+r*0.5*Math.sin(a);
        fx.moveTo(u,v).lineTo(u,v-12-wave*4).stroke({width:2,color:0xffe895,alpha});
      }
      for (let i=0;i<world.activeEnemyProjectileCount;i++) {
        const ep = world.enemyProjectiles[i]!;
        if (ep.atBorder) fx.circle((ep.x-ep.y)*ISO_SCALE_X,(ep.x+ep.y)*ISO_SCALE_Y-ep.z,ep.radius+4)
          .stroke({width:2,color:0xffedb6,alpha});
      }
    }
    const p = world.player;
    const x = (p.x-p.y)*ISO_SCALE_X, y = (p.x+p.y)*ISO_SCALE_Y-p.z;
    // Traveler's Gourd: bobbing jade flask at the hip showing stored sips.
    if (world.getItemStacks('travelers_gourd') > 0) {
      const gx = x - 18, gy = y - 18 + wave * 2.5;
      fx.circle(gx, gy + 3, 5.2).fill({ color: t.sips > 0 ? 0x10b981 : 0x334155, alpha: 0.9 })
        .stroke({ width: 1.4, color: t.sips > 0 ? 0x6ee7b7 : 0x64748b, alpha: 0.9 });
      fx.circle(gx, gy - 2.5, 3.0).fill({ color: t.sips > 0 ? 0x34d399 : 0x475569, alpha: 0.9 });
      for (let i=0;i<t.sips;i++) fx.circle(gx-5+5*i,gy-9,2.2).fill(0x6ee7b7);
    }
    // Wayfarer's Lantern: warm swinging amber lantern + golden pull threads during zone vacuum.
    if (world.getItemStacks('wayfarers_lantern') > 0) {
      const lx = x + 20, ly = y - 34 + Math.sin(time * 4.5) * 3;
      const flare = t.vacuum > 0 ? 1.7 : 1;
      fx.circle(lx, ly, 9 * flare).fill({ color: 0xf59e0b, alpha: t.vacuum > 0 ? 0.34 : 0.16 });
      fx.poly([lx - 4, ly - 3, lx + 4, ly - 3, lx + 3, ly + 5, lx - 3, ly + 5])
        .fill({ color: 0xfef08a, alpha: 0.94 })
        .stroke({ width: 1.3, color: 0xb45309, alpha: 0.92 });
      if (t.vacuum > 0) {
        let drawn = 0;
        for (let i = 0; i < world.activeGemCount && drawn < 10; i++) {
          const gem = world.xpGems[i]!;
          if (!gem.active) continue;
          const gsx = (gem.x - gem.y) * ISO_SCALE_X;
          const gsy = (gem.x + gem.y) * ISO_SCALE_Y - gem.z - 10;
          if (!this.view.contains(gsx, gsy, 64)) continue;
          fx.moveTo(lx, ly).lineTo(gsx, gsy).stroke({ width: 1.4, color: 0xfbbf24, alpha: 0.42 });
          drawn++;
        }
      }
    }
    // Red-Ink Ledger: calligraphy brush-stroke circle + dripping crimson ink ticks proportional to debt.
    if (t.debt > 0) {
      const ratio = Math.min(1, t.debt / Math.max(1, p.maxHp));
      fx.arc(x,y-25,33,-Math.PI/2,-Math.PI/2+Math.PI*2*ratio)
        .stroke({width:4.5,color:0xfb365d,alpha:0.9,cap:'round'});
      fx.arc(x,y-25,30,-Math.PI/2,-Math.PI/2+Math.PI*2*ratio)
        .stroke({width:1.6,color:0xffb4bc,alpha:0.65,cap:'round'});
      const dropY = (time * 36) % 18;
      fx.circle(x + Math.sin(time * 5) * 18, y - 22 + dropY, 2.2).fill({ color: 0xfb365d, alpha: 1 - dropY / 18 });
    }
    // Wind-Chime: hanging fluttering cyan paper strip on graze.
    if (t.chime > 0) {
      const sway = Math.sin(time * 16) * 6;
      fx.moveTo(x - 16, y - 46).lineTo(x - 16 + sway, y - 22)
        .stroke({ width: 3.2, color: 0x67e8f9, alpha: 0.88, cap: 'round' });
      fx.circle(x - 16, y - 48, 3.2).fill(0xe0f2fe);
    }
    if (t.phase > 0) {
      // Swirling white-cyan cloud tufts trailing at feet while phasing.
      for (let j = 0; j < 2; j++) {
        fx.ellipse(x + (j ? -12 : 12) + wave * 4, y - 2, 10, 4.5).fill({ color: 0xe0f2fe, alpha: 0.45 });
      }
    }
  }

  private renderStormCoils(world: World): void {
    const link = this.itemLinkG;
    link.clear();

    const active = world.activeStormCoilCount;
    for (let i = 0; i < active; i++) {
      const c = world.stormCoils[i]!;
      const g = this.stormCoilGraphics[i]!;
      const cp = worldToScreen(c.x, c.y, c.dropZ);
      const rx = c.blastRadius * ISO_SCALE_X * Math.SQRT2;
      const ry = c.blastRadius * ISO_SCALE_Y * Math.SQRT2;
      if (!this.view.contains(cp.sx, cp.sy, Math.max(rx, ry) + 80)) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      g.clear();
      g.position.set(cp.sx, cp.sy);
      g.zIndex = depthKey(c.x, c.y);

      const ready = c.triggerCooldown <= 0;
      const lifeRatio = Math.max(0, c.life / Math.max(0.01, c.maxLife));
      const flash = c.pulseFlashTimer > 0;
      const pulse = 0.78 + Math.sin(this.timeSec * 12 + c.bobPhase) * 0.22;

      // Subtle floor thunderclap radius ring + duration sweep
      g.ellipse(0, 0, rx, ry).stroke({
        width: flash ? 2.6 : 1.4,
        color: ready ? 0x38bdf8 : 0x64748b,
        alpha: flash ? 0.65 : 0.24 * pulse,
      });
      // Remaining life arc at base
      g.ellipse(0, 0, 22, 11).stroke({ width: 2.2, color: 0x38bdf8, alpha: 0.28 });
      const endAng = -Math.PI * 0.5 + lifeRatio * Math.PI * 2;
      g.arc(0, 0, 18, -Math.PI * 0.5, endAng, false).stroke({ width: 2.4, color: 0x7dd3fc, alpha: 0.85 });

      // Tripod base
      g.moveTo(-12, 3).lineTo(0, -10).lineTo(12, 3)
        .moveTo(0, 6).lineTo(0, -10)
        .stroke({ width: 3.4, color: 0x334155, alpha: 0.96, cap: 'round' });
      // Central steel rod
      g.moveTo(0, -4).lineTo(0, -48).stroke({ width: 4.4, color: 0x94a3b8, alpha: 0.98, cap: 'round' });
      // Stacked glowing copper/cyan toroidal coils
      const coilCol = flash ? 0xffffff : ready ? 0x38bdf8 : 0x64748b;
      for (let k = 0; k < 3; k++) {
        const y = -18 - k * 9.5;
        const w = 10 - k * 1.2;
        g.ellipse(0, y, w, 3.6).stroke({ width: 2.6, color: coilCol, alpha: 0.95 });
      }
      // Capacitor sphere orb on top
      g.circle(0, -50, flash ? 14 : 10 * pulse).fill({ color: 0x38bdf8, alpha: flash ? 0.5 : 0.28 });
      g.circle(0, -50, 6.2).fill({ color: flash ? 0xffffff : coilCol, alpha: 0.98 });
      g.circle(0, -50, 3.0).fill({ color: 0xffffff, alpha: 0.98 });
    }
    for (let i = active; i < this.stormCoilGraphics.length; i++) {
      const g = this.stormCoilGraphics[i]!;
      if (g.visible) g.visible = false;
    }

    // Electric trap grid plasma tether between 2 active coils within 380px
    if (active >= 2) {
      const a = world.stormCoils[0]!;
      const b = world.stormCoils[1]!;
      if (a.active && b.active && Math.hypot(b.x - a.x, b.y - a.y) <= 380) {
        const sa = worldToScreen(a.x, a.y, a.dropZ + 48);
        const sb = worldToScreen(b.x, b.y, b.dropZ + 48);
        const j1 = Math.sin(this.timeSec * 38) * 6;
        const j2 = Math.cos(this.timeSec * 44) * 6;
        const mx1 = sa.sx + (sb.sx - sa.sx) * 0.33 + j1;
        const my1 = sa.sy + (sb.sy - sa.sy) * 0.33 - j1 * 0.6;
        const mx2 = sa.sx + (sb.sx - sa.sx) * 0.66 - j2;
        const my2 = sa.sy + (sb.sy - sa.sy) * 0.66 + j2 * 0.6;
        link.moveTo(sa.sx, sa.sy).lineTo(mx1, my1).lineTo(mx2, my2).lineTo(sb.sx, sb.sy)
          .stroke({ width: 3.6, color: 0x38bdf8, alpha: 0.35, cap: 'round', join: 'round' })
          .moveTo(sa.sx, sa.sy).lineTo(mx1, my1).lineTo(mx2, my2).lineTo(sb.sx, sb.sy)
          .stroke({ width: 1.4, color: 0xe0f2fe, alpha: 0.72, cap: 'round', join: 'round' });
      }
    }
  }

  private renderTimeGhosts(world: World): void {
    const active = world.activeTimeGhostCount;
    for (let i = 0; i < active; i++) {
      const tg = world.timeGhosts[i]!;
      const g = this.timeGhostGraphics[i]!;
      const gp = worldToScreen(tg.x, tg.y, 0);
      if (!this.view.contains(gp.sx, gp.sy, tg.slowRadius * 1.3 + 80)) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      g.clear();
      g.position.set(gp.sx, gp.sy);
      g.zIndex = depthKey(tg.x, tg.y) - 0.2;

      const prog = 1 - Math.max(0, tg.timer / Math.max(0.01, tg.duration));
      const pulse = 0.72 + Math.sin(this.timeSec * 16 + i) * 0.28;
      const rx = tg.slowRadius * ISO_SCALE_X * Math.SQRT2;
      const ry = tg.slowRadius * ISO_SCALE_Y * Math.SQRT2;

      // Temporal dilation bubble ring
      g.ellipse(0, 0, rx, ry).stroke({ width: 1.8, color: 0xfbbf24, alpha: 0.22 * (1 - prog * 0.4) });
      // Shrinking golden clock ring at feet
      const clockR = 34 - prog * 18;
      g.ellipse(0, 0, clockR, clockR * 0.5).stroke({ width: 2.6, color: 0xfef08a, alpha: 0.75 * pulse });
      // Rotating clock hand
      const handA = -Math.PI * 0.5 + prog * Math.PI * 2;
      g.moveTo(0, 0).lineTo(Math.cos(handA) * 20, Math.sin(handA) * 10)
        .stroke({ width: 2.2, color: 0xfbbf24, alpha: 0.9, cap: 'round' });

      // Translucent golden-cyan stickman ghost figure
      const a = 0.48 + prog * 0.35;
      g.moveTo(-7, 0).lineTo(0, -18).lineTo(7, 0)
        .moveTo(0, -18).lineTo(0, -37)
        .moveTo(-11, -24).lineTo(0, -34).lineTo(12, -25)
        .stroke({ width: 4.2, color: 0xfbbf24, alpha: a, cap: 'round', join: 'round' });
      g.circle(0, -46, 7.6).fill({ color: 0xfef08a, alpha: a });
      // Brass Hourglass glyph + falling golden sand motes above the ghost.
      const hy = -68;
      g.poly([-7, hy - 8, 7, hy - 8, 0, hy, 7, hy + 8, -7, hy + 8, 0, hy])
        .fill({ color: 0xfbbf24, alpha: 0.25 + prog * 0.35 })
        .stroke({ width: 1.5, color: 0xfef08a, alpha: 0.85 });
      const sandY = hy + ((this.timeSec * 22 + i * 3) % 7);
      g.circle(0, sandY, 1.5).fill({ color: 0xffffff, alpha: 0.92 });
    }
    for (let i = active; i < this.timeGhostGraphics.length; i++) {
      const g = this.timeGhostGraphics[i]!;
      if (g.visible) g.visible = false;
    }
  }

  private renderMirrors(world: World): void {
    const active = world.activeMirrorSilhouetteCount;
    const pScreen = worldToScreen(world.player.x, world.player.y, 24);
    for (let i = 0; i < active; i++) {
      const m = world.mirrorSilhouettes[i]!;
      const g = this.mirrorGraphics[i]!;
      const mp = worldToScreen(m.x, m.y, 0);
      if (!this.view.contains(mp.sx, mp.sy, 110)) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      g.clear();
      g.position.set(mp.sx, mp.sy);
      g.zIndex = depthKey(m.x, m.y);

      const flash = m.flashTimer > 0;
      const lifeRatio = Math.max(0, m.life / Math.max(0.01, m.maxLife));
      const alpha = lifeRatio < 0.15 ? (lifeRatio / 0.15) * 0.85 : 0.85;
      const pulse = 0.8 + Math.sin(this.timeSec * 10 + i) * 0.2;

      // Reflective tether shimmer line connecting player and Mirror Silhouette
      this.itemLinkG.moveTo(pScreen.sx, pScreen.sy)
        .lineTo(mp.sx, mp.sy - 24)
        .stroke({ width: 1.5, color: 0xe2e8f0, alpha: 0.22 * alpha });

      // Rotating crystalline diamond mirror halo at feet
      g.ellipse(0, 0, 28, 14).stroke({ width: 2.0, color: flash ? 0xffffff : 0x38bdf8, alpha: 0.65 * alpha });
      g.poly([0, -56, 20 * pulse, -28, 0, 0, -20 * pulse, -28]).stroke({
        width: flash ? 2.6 : 1.4,
        color: 0xe2e8f0,
        alpha: 0.45 * alpha,
      });

      // Crystalline silver-cyan mirrored stickman silhouette
      const bodyCol = flash ? 0xffffff : 0xe2e8f0;
      const outCol = 0x38bdf8;
      g.moveTo(-8, 0).lineTo(0, -18).lineTo(8, 0)
        .moveTo(0, -18).lineTo(0, -37)
        .moveTo(-12, -26).lineTo(0, -34).lineTo(13, -24)
        .stroke({ width: 6.2, color: outCol, alpha: 0.45 * alpha, cap: 'round', join: 'round' })
        .moveTo(-8, 0).lineTo(0, -18).lineTo(8, 0)
        .moveTo(0, -18).lineTo(0, -37)
        .moveTo(-12, -26).lineTo(0, -34).lineTo(13, -24)
        .stroke({ width: 3.4, color: bodyCol, alpha: alpha * 0.92, cap: 'round', join: 'round' });
      g.circle(0, -46, 7.6).fill({ color: bodyCol, alpha: alpha * 0.9 }).stroke({ width: 2.0, color: outCol, alpha: alpha * 0.85 });
    }
    for (let i = active; i < this.mirrorGraphics.length; i++) {
      const g = this.mirrorGraphics[i]!;
      if (g.visible) g.visible = false;
    }
  }

  private renderChests(world: World): void {
    const active = world.activeChestCount;
    for (let i = 0; i < active; i++) {
      const ch = world.chests[i]!;
      const g = this.chestGraphics[i]!;
      g.visible = true;
      g.clear();

      const col = RARITY_COLORS[ch.rarity].num;
      const isOpening = ch.state === 'opening';
      const progress = isOpening
        ? Math.min(1, Math.max(0, ch.openingTimer / Math.max(0.01, ch.openingDuration)))
        : 0;
      // Opening beats: 0-.22 rattle, .22-.55 charge, .55-.8 crack, .8-1 lid burst.
      const charge = Math.max(0, Math.min(1, (progress - 0.22) / 0.33));
      const crack = Math.max(0, Math.min(1, (progress - 0.55) / 0.25));
      const burstT = Math.max(0, Math.min(1, (progress - 0.8) / 0.2));
      const burstEase = 1 - Math.pow(1 - burstT, 3);
      const overshoot = burstT > 0 ? Math.sin(burstT * Math.PI) * 0.35 : 0;
      const rattle = isOpening && progress < 0.55 ? Math.sin(this.timeSec * 72 + i * 1.7) * 1.6 * (0.4 + progress) : 0;

      const bob = isOpening ? charge * -4 + burstEase * -6 : Math.sin(ch.bobPhase) * 3.5;
      const cp = worldToScreen(ch.x, ch.y, ch.z + 10 + bob);
      // Beam peaks at 390 * 1.55 = 605px upward (full charge + burst): cull
      // only when neither chest nor its tallest beam can enter the viewport.
      if (Math.abs(cp.sx - this.view.x) > this.view.halfWidth + 160 ||
          cp.sy - 605 > this.view.y + this.view.halfHeight ||
          cp.sy < this.view.y - this.view.halfHeight - 60) {
        g.visible = false;
        continue;
      }
      g.position.set(cp.sx + rattle, cp.sy);
      g.zIndex = depthKey(ch.x, ch.y);

      const scale = (ch.rarity === 'legendary' ? 1.22 : ch.rarity === 'rare' ? 1.1 : 1) * (1 + burstEase * 0.08);
      const beamBoost = 1 + charge * 0.9 + burstEase * 0.9;
      const beamAlpha = (ch.rarity === 'legendary' ? 0.16 : 0.11) * (1 + charge * 1.1 + burstEase * 1.4);
      const beamH = 390 * (1 + charge * 0.25 + burstEase * 0.3);

      // Layered sky beam, segmented so it fades with height (visible from across the dojo).
      const segs = 4;
      for (let s = 0; s < segs; s++) {
        const f0 = s / segs;
        const f1 = (s + 1) / segs;
        const w0 = (26 - f0 * 18) * scale * beamBoost;
        const w1 = (26 - f1 * 18) * scale * beamBoost;
        const y0 = 6 - f0 * beamH;
        const y1 = 6 - f1 * beamH;
        g.poly([-w0, y0, w0, y0, w1, y1, -w1, y1]).fill({
          color: col,
          alpha: beamAlpha * (1 - f0 * 0.72),
        });
      }
      // White-hot core thread, breathing with the seal.
      const corePulse = 0.75 + Math.sin(this.timeSec * 7 + ch.bobPhase) * 0.25;
      g.poly([
        -3.2 * beamBoost, 4,
        3.2 * beamBoost, 4,
        1.2, -beamH,
        -1.2, -beamH,
      ]).fill({ color: 0xffffff, alpha: (ch.rarity === 'legendary' ? 0.34 : 0.22) * corePulse * (1 + charge + burstEase) });

      // Ground rings: idle beacon pulses outward; while charging, a contraction ring reels energy in.
      const pulse = 1 + Math.sin(this.timeSec * 6.5 + i) * 0.16;
      g.ellipse(0, 4, 24 * scale * pulse, 12 * scale * pulse).stroke({ width: 2.2, color: col, alpha: 0.65 });
      for (let r = 0; r < 2; r++) {
        const phase = (this.timeSec * 0.5 + i * 0.31 + r * 0.5) % 1;
        const rr = (20 + phase * 34) * scale;
        g.ellipse(0, 4, rr, rr * 0.5).stroke({
          width: 1.8 * (1 - phase) + 0.4,
          color: col,
          alpha: (1 - phase) * 0.5 * (1 - charge * 0.6),
        });
      }
      if (isOpening && charge > 0) {
        const rr = (54 - charge * 28) * scale;
        g.ellipse(0, 4, rr, rr * 0.5).stroke({ width: 2.6, color: 0xffffff, alpha: 0.75 * charge });
      }

      // Orbiting diamond sparks + motes spiralling up the beam.
      const orbitSpeed = 1.9 + charge * 3.4 + burstEase * 4;
      for (let k = 0; k < 4; k++) {
        const ang = this.timeSec * orbitSpeed + k * (Math.PI * 0.5) + ch.bobPhase;
        const ox = Math.cos(ang) * 27 * scale;
        const oy = Math.sin(ang) * 13 * scale - 2;
        g.poly([ox, oy - 3.4, ox + 2.6, oy, ox, oy + 3.4, ox - 2.6, oy]).fill({
          color: k % 2 === 0 ? col : 0xffffff,
          alpha: 0.85,
        });
      }
      for (let m = 0; m < 3; m++) {
        const cyc = (this.timeSec * (0.16 + charge * 0.22) + m / 3 + ch.bobPhase * 0.06) % 1;
        const my = -8 - cyc * (105 + charge * 45);
        const mx = Math.sin(this.timeSec * 3.2 + m * 2.1 + ch.bobPhase) * (8 + cyc * 11);
        g.circle(mx, my, 1.6 + (1 - cyc) * 1.6).fill({
          color: m === 0 ? 0xffffff : col,
          alpha: (1 - cyc) * (0.45 + charge * 0.5),
        });
      }

      // Beveled 2.5D isometric chest box.
      g.poly([-14 * scale, -4, 0, 4, 0, 14, -14 * scale, 6]).fill({ color: 0x1e2433 }).stroke({ width: 1.5, color: col, alpha: 0.9 });
      g.poly([0, 4, 14 * scale, -4, 14 * scale, 6, 0, 14]).fill({ color: 0x141926 }).stroke({ width: 1.5, color: col, alpha: 0.9 });

      // Light leaking through the cracking seam, then blasting out at the burst.
      const leak = Math.max(crack, burstEase);
      if (leak > 0.02) {
        g.ellipse(0, 0 - crack * 3, (12 + burstEase * 8) * scale, (2.5 + crack * 2 + burstEase * 5)).fill({
          color: 0xffffff,
          alpha: leak * 0.9,
        });
        g.ellipse(0, -2 - crack * 3, (17 + burstEase * 12) * scale, (5 + burstEase * 7)).fill({
          color: col,
          alpha: leak * 0.55,
        });
      }

      // Lid: lifts, tilts back on its hinge, and pops with an overshoot at the burst.
      const lidLift = crack * 5 + burstEase * 17 + overshoot * 5;
      const lidTilt = burstEase * -0.42;
      const lidCx = -burstEase * 4;
      const lidCy = -4 - lidLift;
      const cosT = Math.cos(lidTilt);
      const sinT = Math.sin(lidTilt);
      const lx0 = 0, ly0 = -12, lx1 = 14 * scale, ly1 = -4, lx2 = 0, ly2 = 4, lx3 = -14 * scale, ly3 = -4;
      const rx0 = lidCx + (lx0 - 0) * cosT - (ly0 + 4) * sinT;
      const ry0 = lidCy + (lx0 - 0) * sinT + (ly0 + 4) * cosT;
      const rx1 = lidCx + (lx1 - 0) * cosT - (ly1 + 4) * sinT;
      const ry1 = lidCy + (lx1 - 0) * sinT + (ly1 + 4) * cosT;
      const rx2 = lidCx + (lx2 - 0) * cosT - (ly2 + 4) * sinT;
      const ry2 = lidCy + (lx2 - 0) * sinT + (ly2 + 4) * cosT;
      const rx3 = lidCx + (lx3 - 0) * cosT - (ly3 + 4) * sinT;
      const ry3 = lidCy + (lx3 - 0) * sinT + (ly3 + 4) * cosT;
      g.poly([rx0, ry0, rx1, ry1, rx2, ry2, rx3, ry3]).fill({ color: col, alpha: 0.92 }).stroke({ width: 1.6, color: 0xfefce8, alpha: 0.9 });

      // Latch clasp: rattles, then flies off as the lid pops.
      const latchX = rattle * 0.6 + burstEase * 5;
      const latchY = -1 + burstEase * 13;
      g.rect(-3 + latchX, latchY, 6, 7).fill({ color: 0xfefce8, alpha: 0.95 - burstEase * 0.45 });
    }

    for (let i = active; i < this.chestGraphics.length; i++) {
      const g = this.chestGraphics[i]!;
      if (g.visible) g.visible = false;
    }
  }

  private renderTitleAtmosphere(isTitle: boolean, px: number, py: number, dt: number): void {
    const g = this.titleFxG;
    g.clear();
    if (!isTitle) return;

    // Breathing vermilion spotlight & dojo ring accent around Kensei
    const pulse = 0.65 + Math.sin(this.timeSec * 2.1) * 0.25;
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
    for (let i = 0; i < this.emberX.length; i++) {
      let ey = this.emberY[i]! - this.emberSpeed[i]! * dt;
      if (ey < -260) {
        ey = 260;
        this.emberX[i] = (this.visualRandom() - 0.5) * 900;
      }
      this.emberY[i] = ey;
      const ex = this.emberX[i]! + Math.sin(this.timeSec * 1.4 + this.emberPhase[i]!) * 16;
      const alpha = (0.35 + Math.sin(this.timeSec * 3.1 + this.emberPhase[i]!) * 0.25) * Math.min(1, (ey + 260) / 140);
      const col = i % 3 === 0 ? 0xfbbf24 : 0xef4444;
      g.circle(px + ex, py + ey, this.emberSize[i]!).fill({ color: col, alpha: Math.max(0.05, alpha) });
    }

    // Periodic showcase Kinetic Slash crescent wave cutting through the dojo
    const cycle = this.timeSec % 3.2;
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

  destroy(): void {
    this.destroyed = true;
    this.settingsUnsub?.();
    this.settingsUnsub = null;
    if (this.ready) {
      this.inactive.destroy({ children: true });
      this.bloom?.destroy();
      this.mapRenderer.destroy();
      this.vfx.destroy();
      this.aura.destroy();
      this.damageTextPool.destroy();
      this.app.destroy(true, { children: true });
      this.atlas.destroy();
      this.textures.destroy();
    }
  }
}
