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
import {
  depthKey,
  fitCameraZoom,
  ISO_SCALE_X,
  ISO_SCALE_Y,
  shadowScaleForHeight,
  ViewBounds,
  worldToScreen,
} from './IsoMath';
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
import { renderShadows, renderPillars } from './TerrainPropRenderer';
import {
  renderGems,
  renderBloodOrbs,
  renderStormCoils,
  renderTimeGhosts,
  renderMirrors,
  renderChests,
} from './WorldItemRenderer';
import { renderTravelItems } from './TravelItemRenderer';
import { renderTitleAtmosphere } from './TitleAtmosphereRenderer';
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
    sx: 0,
    sy: 0,
    hipX: 0,
    hipY: 0,
    neckX: 0,
    neckY: 0,
    headX: 0,
    headY: 0,
    lKneeX: 0,
    lKneeY: 0,
    lFootX: 0,
    lFootY: 0,
    rKneeX: 0,
    rKneeY: 0,
    rFootX: 0,
    rFootY: 0,
    lElbowX: 0,
    lElbowY: 0,
    lHandX: 0,
    lHandY: 0,
    rElbowX: 0,
    rElbowY: 0,
    rHandX: 0,
    rHandY: 0,
  };
}

export class Renderer implements GameRenderHost {
  readonly quality = new RenderQuality();
  touch = false;
  settings: GameSettings = engineSettingsStore.get();
  worldRef: World | null = null;
  settingsUnsub: (() => void) | null = null;
  benchmarkQualityOverride: QualityPreset | null = null;
  benchmarkHzOverride: FrameRateSetting | null = null;
  appliedPreset: QualityPreset | null = null;
  appliedHz: FrameRateSetting | null = null;
  shakeScale = 1;
  bloom: BloomFilter | null = null;
  readonly inactive = new Container();
  readonly app = new Application();
  readonly worldRoot = new Container();
  readonly floorLayer = new Container();
  readonly decalLayer = new Container();
  readonly shadowLayer = new Container();
  readonly entityLayer = new Container();
  readonly vfxLayer = new Container();
  readonly damageTextLayer = new Container();
  readonly flashOverlay = new Graphics();

  readonly shadowG = new Graphics();
  readonly afterimageG = new Graphics();
  readonly playerG = new Graphics();
  readonly titleFxG = new Graphics();
  readonly headband = new VerletHeadband();
  readonly view = new ViewBounds();
  atlas!: EnemyAtlas;
  textures!: EffectTextures;
  shadows!: SpritePool;
  readonly enemySprites: Sprite[] = [];
  readonly poseIds = new Int32Array(POOL_ENEMIES);
  // Stagger cache for distant vector enemies: last drawn enemy id + pose mode + frame per pool slot (zero alloc).
  readonly vectorPoseIds = new Int32Array(POOL_ENEMIES).fill(-1);
  readonly vectorPoseModes = new Int8Array(POOL_ENEMIES).fill(-1);
  readonly vectorPoseFrames = new Int32Array(POOL_ENEMIES).fill(-1);
  bloomFailed = false;
  lastHostW = 0;
  lastHostH = 0;
  lastDpr = 0;
  // Visual-only PRNG (mulberry32): cosmetic jitter/embers must not consume the combat Math.random stream,
  // so render-schedule changes (throttling) can never alter combat outcomes.
  visualRngState = 0x9e3779b9;
  previousEnemies = 0;
  previousGems = 0;
  readonly gemTrails = new Graphics();
  pillarStates!: Int8Array;
  frameIndex = 0;
  readonly enemyGraphics: Graphics[] = [];
  readonly gemSprites: Sprite[] = [];
  readonly chestGraphics: Graphics[] = [];
  readonly pillarGraphics: Graphics[] = [];
  readonly stormCoilGraphics: Graphics[] = [];
  readonly bloodOrbGraphics: Graphics[] = [];
  readonly timeGhostGraphics: Graphics[] = [];
  readonly mirrorGraphics: Graphics[] = [];
  readonly craneG = new Graphics();
  readonly strawG = new Graphics();
  readonly itemLinkG = new Graphics();

  // Fixed pre-allocated ring buffer for Kensei speed/attack ghost afterimages (zero alloc)
  readonly afterimages: PlayerPoseSnapshot[] = Array.from({ length: MAX_AFTERIMAGES }, createPoseSnapshot);
  readonly afterimageLife = new Float32Array(MAX_AFTERIMAGES);
  readonly afterimageColor = new Uint32Array(MAX_AFTERIMAGES);
  afterimageWrite = 0;
  afterimageTimer = 0;

  // Lightweight fixed array for ambient drifting embers on Title screen (zero alloc)
  readonly emberX = new Float32Array(28);
  readonly emberY = new Float32Array(28);
  readonly emberSpeed = new Float32Array(28);
  readonly emberSize = new Float32Array(28);
  readonly emberPhase = new Float32Array(28);

  mapRenderer!: MapRenderer;
  vfx!: VfxRenderer;
  ordnanceRenderer!: OrdnanceRenderer;
  aura!: MutationAuraRenderer;
  damageTextPool!: DamageTextPool;

  camX = 0;
  camY = 0;
  camZoom = 1;
  timeSec = 0;
  ready = false;
  destroyed = false;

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
    this.mapRenderer = new MapRenderer(this.floorLayer, this.entityLayer, this.shadowLayer, this.vfxLayer, world);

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
      gpuBackend && new URLSearchParams(globalThis.location?.search ?? '').get('gpuParticles') !== '0';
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
  applySettingsVisuals(): void {
    this.shakeScale = this.settings.screenShake === 'off' ? 0 : this.settings.screenShake === 'reduced' ? 0.4 : 1;
  }

  onSettingsChanged(): void {
    this.settings = engineSettingsStore.get();
    this.applySettingsVisuals();
    this.applyEffectiveQuality();
  }

  /** Reconciles settings + benchmark overrides with the live quality tier and canvas buffer. */
  applyEffectiveQuality(): void {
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

  resizeForQuality(): void {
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

  visualRandom(): number {
    let t = (this.visualRngState = (this.visualRngState + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Applies the current quality tier: particle budget, bloom gate, and the CSS blur tier attribute. */
  syncQualityTier(world: World): void {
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
      this.app.renderer.resize(hostW || window.innerWidth, hostH || window.innerHeight, this.quality.resolution);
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
    const targetZoom =
      fitZoom *
      (isTitle ? 1.32 : isDefeat ? 1.24 : openingChest ? (openingChest.rarity === 'legendary' ? 1.28 : 1.18) : 1);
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
      shakeX = (sxDir / sLen + jitter) * shakeMag;
      shakeY = (syDir / sLen + jitter) * shakeMag;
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
    this.mapRenderer.update(world, this.camX, this.camY, viewW, viewH, this.camZoom, this.timeSec, frameDt);

    // 1) Grounded shadows strictly at z = 0
    renderShadows(this, world);

    // 2) Pillars (isometric 2.5D beveled columns with cracks)
    renderPillars(this, world);

    // 3) XP gems, Blood Orbs, Storm Coils, Time Ghosts, Mirror Silhouettes & glowing World Chests
    renderGems(this, world);
    renderBloodOrbs(this, world);
    renderStormCoils(this, world);
    renderTravelItems(this, world);
    this.ordnanceRenderer.render(world, this.timeSec, this.view);
    renderTimeGhosts(this, world);
    renderMirrors(this, world);
    renderChests(this, world);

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
      (p.slipstreamTimer > 0 || p.momentum > 0.52 || p.attackPoseTimer > 0.04 || p.ghostAnchorTimer > 0);
    this.afterimageTimer -= frameDt;
    const capturePose = wantAfterimage && this.afterimageTimer <= 0;
    const slot = capturePose ? this.afterimages[this.afterimageWrite]! : undefined;

    const hasPhoenixAura = world.statResolver.hasReviveItem && p.phoenixKillsLeft <= 0;
    const visualFlags =
      world.itemVisualFlags |
      (world.skillMechanics.endlessFlowBlades && (p.momentum >= 0.99 || p.passiveOverdriveTimer > 0) ? 2 : 0) |
      (world.skillMechanics.overdraw &&
      (p.standStillTimer >= 0.18 || (world.skillMechanics.ghostAnchor && p.ghostAnchorTimer > 0))
        ? 4
        : 0);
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
        drawPlayerAfterimage(this.afterimageG, this.afterimages[i]!, pScreenX, pScreenY, this.afterimageColor[i]!, a);
      }
    }

    // 5) Enemy stickmen (pre-allocated pool)
    const showWildfire = world.showWildfireAura;
    const showAirborneVuln = world.showAirborneVulnerability;
    const markStyle =
      (world.getMutationStacks('mark_of_ruin') > 0 ? 1 : 0) | (world.getMutationStacks('hunters_mark') > 0 ? 2 : 0);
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
        : chase
          ? this.atlas.get(e.archetypeId, e.stridePhase, left, e.hitFlashTimer > 0)
          : undefined;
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
        sprite.rotation = launch
          ? e.spinAngle
          : Math.sign(e.hitRecoilDirX - e.hitRecoilDirY || (left ? -1 : 1)) * e.hitRecoilTimer;
        if (launch) {
          this.showEntity(g, false);
          continue;
        }
        const ap = arch.appearance;
        const status =
          e.rallyTimer > 0 ||
          e.weakenStacks > 0 ||
          e.vitalityTimer > 0 ||
          e.markedTimer > 0 ||
          e.slowTimer > 0 ||
          e.pinStacks > 0 ||
          e.bleedStacks > 0 ||
          e.floatTime > 0 ||
          (e.fractureMarks ?? 0) > 0 ||
          (e.refractTimer ?? 0) > 0 ||
          e.burnTimer > 0 ||
          e.stunTimer > 0 ||
          e.bountyTimer > 0 ||
          (showAirborneVuln && isAirborne(e)) ||
          (ap.showHpBarWhenDamaged && e.hp < e.maxHp);
        if (!status) {
          this.showEntity(g, false);
          continue;
        }
        // Keep transforms live while staggering distant status animations across frames.
        g.scale.copyFrom(sprite.scale);
        g.rotation = sprite.rotation;
        if (g.visible && this.poseIds[i] === e.id && distSqP > 160 * 160 && (this.frameIndex + e.id) % 3 !== 0)
          continue;
        this.poseIds[i] = e.id;
        this.showEntity(g, true);
        g.clear();
        const hs = ap.heightScale;
        const bob = Math.abs(Math.sin(e.stridePhase)) * 2.8 * hs;
        const lean = (left ? -1 : 1) * arch.speed * 0.016;
        drawEnemyStatus(
          g,
          e,
          this.timeSec,
          showWildfire,
          showAirborneVuln,
          lean * 1.22,
          (-41 - bob) * hs,
          ap.headRadius,
          0,
          (-15 - bob) * hs,
          lean,
          (-32 - bob) * hs,
          hs,
          ap.widthScale,
          markStyle,
          frostfallMark,
        );
        continue;
      }
      this.poseIds[i] = -1;
      this.showEntity(g, true);
      // Distant non-critical vector poses redraw every 3rd render (cached Graphics stay posed in between);
      // windup telegraphs, hit reactions, spawns, deaths, and bosses always redraw frame-accurately.
      // Position/zIndex above already updated, so movement and depth sorting stay responsive.
      // Critical poses are never cached and the cache key includes the pose mode, so a windup telegraph
      // can never leak into the frames after the windup (or any other phase) ends.
      const critical =
        arch.boss ||
        e.aiPhase === 'windup' ||
        e.state !== 'alive' ||
        e.hitFlashTimer > 0 ||
        e.hitRecoilTimer > 0 ||
        e.spawnPopTimer > 0;
      const poseMode =
        (e.state === 'alive' ? 0 : 4) +
        (e.aiPhase === 'chase' ? 0 : e.aiPhase === 'windup' ? 1 : e.aiPhase === 'action' ? 2 : 3);
      if (
        !critical &&
        distant &&
        this.vectorPoseIds[i] === e.id &&
        this.vectorPoseModes[i] === poseMode &&
        this.frameIndex - this.vectorPoseFrames[i]! < 3 &&
        (this.frameIndex + i) % 3 !== 0
      ) {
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
      drawEnemyStickman(
        g,
        e,
        this.timeSec,
        showWildfire,
        showAirborneVuln,
        summonPortals,
        world.map.halfWidth,
        world.map.halfHeight,
        markStyle,
        frostfallMark,
      );
    }
    for (let i = activeE; i < this.previousEnemies; i++) {
      this.showEntity(this.enemyGraphics[i]!, false);
      this.showEntity(this.enemySprites[i]!, false);
    }

    this.previousEnemies = activeE;

    // 6) VFX (decals, telegraphs, additive slashes & trails, particles) + mutation aura
    this.vfx.update(world, this.timeSec, this.quality.current);
    this.aura.update(world, this.timeSec);
    renderTitleAtmosphere(this, isTitle, target.sx, target.sy, frameDt);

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
      this.flashOverlay.rect(0, 0, viewW, viewH).fill({ color: world.screenFlashColor, alpha: world.screenFlashAlpha });
    }
    if (isCombatPhase(world.phase) && p.hp > 0 && p.hp / Math.max(1, p.maxHp) < 0.3) {
      const danger = 0.22 + (Math.sin(this.timeSec * 6.5) * 0.5 + 0.5) * 0.26;
      const edge = 36;
      this.flashOverlay
        .rect(0, 0, viewW, edge)
        .fill({ color: 0xef4444, alpha: danger * 0.45 })
        .rect(0, viewH - edge, viewW, edge)
        .fill({ color: 0xef4444, alpha: danger * 0.45 })
        .rect(0, 0, edge, viewH)
        .fill({ color: 0xef4444, alpha: danger * 0.45 })
        .rect(viewW - edge, 0, edge, viewH)
        .fill({ color: 0xef4444, alpha: danger * 0.45 });
    }
    if (isCombatPhase(world.phase) && p.hp > 0) {
      if (isInsideNullField(world, p.x, p.y)) {
        // Nullified: violet interference vignette + flickering scan edges.
        const pulse = 0.55 + Math.sin(this.timeSec * 9) * 0.45;
        const edge = 44;
        const alpha = 0.16 + pulse * 0.12;
        this.flashOverlay
          .rect(0, 0, viewW, edge)
          .fill({ color: 0x8b5cf6, alpha })
          .rect(0, viewH - edge, viewW, edge)
          .fill({ color: 0x8b5cf6, alpha })
          .rect(0, 0, edge, viewH)
          .fill({ color: 0x8b5cf6, alpha })
          .rect(viewW - edge, 0, edge, viewH)
          .fill({ color: 0x8b5cf6, alpha });
      }
      if (p.chillTimer > 0) {
        const frost = Math.min(1, p.chillTimer / 1.2) * (0.12 + Math.sin(this.timeSec * 14) * 0.03);
        const edge = 30;
        this.flashOverlay
          .rect(0, 0, viewW, edge)
          .fill({ color: 0x67e8f9, alpha: frost })
          .rect(0, viewH - edge, viewW, edge)
          .fill({ color: 0x67e8f9, alpha: frost })
          .rect(0, 0, edge, viewH)
          .fill({ color: 0x67e8f9, alpha: frost })
          .rect(viewW - edge, 0, edge, viewH)
          .fill({ color: 0x67e8f9, alpha: frost });
      }
    }

    // Single manual submission on Game's RAF schedule (Pixi autoStart is disabled).
    this.app.render();
  }

  showEntity(node: Sprite | Graphics, visible: boolean): void {
    const layer = visible ? this.entityLayer : this.inactive;
    if (node.parent !== layer) layer.addChild(node);
    node.visible = visible;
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
