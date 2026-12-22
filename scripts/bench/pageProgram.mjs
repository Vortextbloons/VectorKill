// In-page benchmark program for VectorKill (scripts/bench/bench.mjs drives this
// via CDP Runtime.evaluate). Everything here runs INSIDE the built game page.
//
// The driver relies on the temporary-copy shim (see bench.mjs): the app exposes
//   window.__vkBench = { game, renderer, getEnemyArchetype? }
// All functions below are serialized with Function#toString and re-evaluated in
// the page, so they must be fully self-contained (no imports, no closure refs).

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Cheap WebGL probe (offscreen canvas picks the same ANGLE backend Pixi uses).
export function probeGpu() {
  const out = { renderer: 'unknown', vendor: 'unknown', version: 'unknown', webgl2: false };
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) { out.renderer = 'NO-WEBGL'; return out; }
    out.webgl2 = gl instanceof WebGL2RenderingContext;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      out.renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
      out.vendor = String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL));
    } else {
      out.renderer = String(gl.getParameter(gl.RENDERER));
      out.vendor = String(gl.getParameter(gl.VENDOR));
    }
    out.version = String(gl.getParameter(gl.VERSION));
  } catch (err) {
    out.renderer = 'ERROR: ' + String(err && err.message ? err.message : err);
  }
  // Try to report the actual Pixi context settings too (best effort).
  try {
    const b = window.__vkBench;
    const pr = b && b.renderer && b.renderer.app && b.renderer.app.renderer;
    const gl = pr && (pr.gl || (pr.context && pr.context.gl));
    if (gl && gl.getParameter) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) out.pixiRenderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
    }
    if (pr && pr.view && pr.view.width) out.pixiCanvasPx = [pr.view.width, pr.view.height];
  } catch (e) { /* probe only */ }
  return out;
}

// Scene catalog. Builds mirror src/engine/stressProfile.test.ts (late-game load).
const STRESS_BUILD = {
  mutations: ['pinball_edge', 'pinball_edge', 'orbiting_edge', 'orbiting_edge', 'mark_of_ruin', 'twin_cadence'],
  items: ['chain_spark', 'chain_spark', 'crimson_needle', 'static_anklet', 'shatter_gauntlet',
    'reapers_bell', 'seismic_anvil', 'twin_mirror', 'cracked_lens', 'cracked_lens',
    'quicksilver_charm', 'quicksilver_charm'],
};

export const SCENES = {
  'warm-early': {
    character: 'kensei', seed: 0x1001, enemies: 24, projectiles: 0, particles: 0, decals: 0, numbers: 0,
    build: null, abilityEverySteps: 0,
  },
  'dense-late': {
    character: 'kensei', seed: 0x2002, enemies: 220, projectiles: 0, particles: 0, decals: 0, numbers: 0,
    build: STRESS_BUILD, abilityEverySteps: 240,
  },
  'projectile-heavy': {
    character: 'yumi', seed: 0x3003, enemies: 110, projectiles: 240, particles: 0, decals: 0, numbers: 0,
    build: STRESS_BUILD, abilityEverySteps: 300,
  },
  // Particle load with a 330-particle top-up FLOOR on both versions (burst
  // top-up may overshoot and combat-emitted particles add more, so measured
  // means sit above 330 — NOT an exact pin; the controlled scenes below are
  // the exact pins). Numbers sit under the tier-1 draw cap (70).
  'particle-decal-heavy': {
    character: 'kensei', seed: 0x4004, enemies: 70, projectiles: 0, particles: 330, decals: 96, numbers: 60,
    build: STRESS_BUILD, abilityEverySteps: 240,
  },
  // OPT-IN ONLY (not in the default scene set): unbounded pool saturation.
  // 850 particles exceeds the tier-1 balanced budget (450; decorative ceiling
  // 354), so admission depends on each build's budget at the pinned tier —
  // this measures saturation behaviour, it is NOT a fixed-input comparison.
  // (A fixed 900-vs-450 baseline/current pairing was only ever true of the
  // historic 6858 baseline; post-f67d7b3 builds share the budget system.)
  //   node scripts/bench/bench.mjs --scenes particle-stress-unbounded
  'particle-stress-unbounded': {
    character: 'kensei', seed: 0x5005, enemies: 70, projectiles: 0, particles: 850, decals: 96, numbers: 60,
    build: STRESS_BUILD, abilityEverySteps: 240,
  },
  // OPT-IN ONLY (not in the default scene set): particle-only controlled
  // scenes for GPU particle prototype benchmarking. No enemies/projectiles/
  // decals/numbers/build — only seeded DECORATIVE bursts (spark/shard/ember/
  // dust) topped up to a pinned live count every frame, so the count is
  // identical on baseline and current when it sits under BOTH decorative
  // admission ceilings (budget minus the 96-slot important reserve):
  // tier 1 balanced 450-96=354 -> pin 340; tier 2 ultra 900-96=804 -> pin 800.
  //   node scripts/bench/bench.mjs --scenes particle-only-balanced,particle-only-high
  'particle-only-balanced': {
    character: 'kensei', seed: 0x6006, enemies: 0, projectiles: 0, particles: 340, decals: 0, numbers: 0,
    build: null, abilityEverySteps: 0, controlled: true, tier: 1,
  },
  'particle-only-high': {
    character: 'kensei', seed: 0x7007, enemies: 0, projectiles: 0, particles: 800, decals: 0, numbers: 0,
    build: null, abilityEverySteps: 0, controlled: true, tier: 2,
  },
  // OPT-IN ONLY (not in the default scene set): Gravity Well / Spirit Loom
  // art A/B (baseline 1a6e19a vs current). Controlled scene pins a fixed
  // visible field load every frame — 12 wells plus 16 anchors (7 charged in
  // one linked component, 5 uncharged in a chain, 4 unlinked singles) at
  // player-relative world offsets (iso-inverse of screen targets, so both
  // builds frame identically; linked neighbours <=260 world = the
  // renderer's `linked` range, no mixed charged/uncharged drawn links,
  // every well >=94 world from any anchor). Slot writes are harness-only
  // into the existing world.arts.fields array (same shape on both builds);
  // no gameplay code is modified. Life values span the growth phases at
  // 3-stack durations (wells 2.6s, anchors 5s; wells: fresh 2.55 /
  // growing 2.46 / full <=2.0 / fading 0.35-0.9 remaining).
  //   node scripts/bench/bench.mjs --scenes gravity-spirit-controlled
  'gravity-spirit-controlled': {
    character: 'yumi', seed: 0x9009, enemies: 0, projectiles: 0, particles: 0, decals: 0, numbers: 0,
    build: {
      mutations: ['gravity_well', 'gravity_well', 'gravity_well', 'spirit_loom', 'spirit_loom', 'spirit_loom'],
      items: [],
    },
    abilityEverySteps: 0, controlledFields: true, tier: 1, still: true,
    wellMaxLife: 2.6, anchorMaxLife: 5,
    fieldWells: [
      [118, -118, 2.55], [252, 18, 1.8], [420, 232, 2.46], [376, 376, 0.35],
      [232, 420, 2.55], [18, 252, 1.8], [-188, 188, 2.46], [-252, -18, 2.55],
      [-420, -232, 0.9], [-376, -376, 1.8], [-232, -420, 2.46], [-18, -252, 2.55],
    ],
    fieldAnchors: [
      [-106, 459, 4.5, 0], [47, 400, 3.8, 0], [129, 271, 2.6, 0], [271, 200, 1.4, 0], [353, 71, 4.9, 0],
      [-341, 12, 4.2, 4], [-282, -141, 3.4, 4], [-153, -224, 2.2, 4], [-82, -365, 4.8, 4], [71, -424, 1.1, 4],
      [12, -553, 2.9, 4], [165, -494, 0.4, 4],
      [-635, 24, 3.3, 0], [635, -24, 2.4, 0], [400, -259, 4.4, 0], [-376, 282, 1.8, 0],
    ],
  },
  // OPT-IN ONLY: live Yumi combat with the same field build (3x gravity_well
  // + 3x spirit_loom, plus mark_of_ruin + twin_cadence and the
  // projectile-heavy stress items; no sword mutations). Wells/anchors arise
  // from real combat (impact wells, expiry anchors) over the 50-arrow
  // top-up; field counts are natural and reported per repeat, not pinned.
  //   node scripts/bench/bench.mjs --scenes yumi-spirit-live
  'yumi-spirit-live': {
    character: 'yumi', seed: 0x8008, enemies: 220, projectiles: 50, particles: 0, decals: 0, numbers: 0,
    build: {
      mutations: ['gravity_well', 'gravity_well', 'gravity_well', 'spirit_loom', 'spirit_loom', 'spirit_loom', 'mark_of_ruin', 'twin_cadence'],
      items: [...STRESS_BUILD.items],
    },
    abilityEverySteps: 300,
  },
};

// Runs one scene repeat inside the page. cfg: { scene, repeat, warmupSteps, measureSteps, timeoutMs }.
// Resolves with raw samples; the Node driver computes statistics.
export function runBenchScene(cfg) {
  // Self-contained: everything used by the serialized copy lives in here.
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  return (async () => {
    const B = window.__vkBench;
    if (!B || !B.game || !B.renderer) throw new Error('__vkBench shim missing (game/renderer not exposed)');
    const game = B.game, renderer = B.renderer, world = game.world;
    const sceneCfg = window.__vkSceneCatalog[cfg.scene];
    if (!sceneCfg) throw new Error('unknown scene: ' + cfg.scene);

    // ---- global (once per page) instrumentation state ----
    // Scene PREP (Renderer.render minus Pixi submission) is separated from Pixi
    // SUBMISSION (app.render) so versions with different render schedules can be
    // compared per submitted frame and per sim-second, never per skipped frame.
    // Ticker-scheduled builds (only the historic 6858 baseline): Pixi
    //   autoStart submits on its own RAF; submission time accumulated during
    //   Renderer.render is 0, so prep == render total there.
    // Manual builds (post-f67d7b3 baseline AND current): autoStart off;
    //   Renderer.render ends with this.app.render(), whose duration is
    //   captured by the Pixi-renderer wrapper during the same call. Never
    //   assume the schedule by variant name — counters record which ran.
    let S = window.__vkState;
    if (!S) {
      // Preallocated sample sinks: wrappers push into typed arrays with no
      // per-call allocation (the buffer only doubles if a run overflows it).
      const makeSink = (cap) => ({ buf: new Float64Array(cap), n: 0 });
      const pushSample = (sink, ms) => {
        if (sink.n >= sink.buf.length) { const nb = new Float64Array(sink.buf.length * 2); nb.set(sink.buf); sink.buf = nb; }
        sink.buf[sink.n++] = ms;
      };
      S = window.__vkState = {
        installed: false, measuring: false, wrapErrors: [],
        simSamples: [], renderSamples: [], prepSamples: [], submitSamples: [],
        curSteps: 0, curSimMs: 0, lastRenderMs: 0, lastPrepMs: 0,
        renderCalls: 0, submissions: 0, measFrames: 0, submitAccum: 0,
        hasStep: typeof game.stepSimulation === 'function',
        hasPixiRenderWrap: false,
        particleUpdateSink: makeSink(16384), particleRenderSink: makeSink(16384),
        particleUpdateTotalMs: 0, particleRenderTotalMs: 0,
        particleUpdateCalls: 0, particleRenderCalls: 0,
        hasParticleUpdateWrap: false, hasParticleRenderWrap: false,
        particleUpdateOwner: null, particleRenderOwner: null,
      };
      if (S.hasStep) {
        const origStep = game.stepSimulation.bind(game);
        game.stepSimulation = (dt) => {
          const t0 = performance.now();
          origStep(dt);
          const ms = performance.now() - t0;
          S.curSteps++; S.curSimMs += ms;
          if (S.measuring) S.simSamples.push(ms);
        };
      }
      // Wrap Pixi's renderer, NOT app.render: Pixi's TickerPlugin captures the
      // prototype app.render reference at init, so an instance override on
      // app.render is bypassed on ticker-scheduled builds. Both paths
      // (ticker app.render and manual app.render) converge on
      // renderer.render({ container: stage }); count only root-stage calls.
      try {
        const app = renderer.app;
        const pr = app && app.renderer;
        const stage = app && app.stage;
        if (pr && typeof pr.render === 'function' && stage) {
          const origPixiRender = pr.render.bind(pr);
          pr.render = (...args) => {
            const t0 = performance.now();
            const r = origPixiRender(...args);
            const ms = performance.now() - t0;
            const a0 = args[0];
            const isStage = a0 === stage || (a0 && a0.container === stage);
            if (isStage) {
              S.submissions++; S.submitAccum += ms;
              if (S.measuring) S.submitSamples.push(ms);
            }
            return r;
          };
          S.hasPixiRenderWrap = true;
        }
      } catch (e) { S.wrapErrors.push('pixi renderer.render wrap: ' + String(e && e.message || e)); }
      const origRender = renderer.render.bind(renderer);
      renderer.render = (w, dt) => {
        const t0 = performance.now();
        S.submitAccum = 0;
        S.renderCalls++;
        origRender(w, dt);
        const total = performance.now() - t0;
        const prep = Math.max(0, total - S.submitAccum);
        S.lastRenderMs = total; S.lastPrepMs = prep;
        if (S.measuring) { S.renderSamples.push(total); S.prepSamples.push(prep); }
      };
      // Particle-path timing (minified production builds keep property/method
      // names, so an instance shadow wrap works; internal `this.` calls
      // dispatch to it). Fixed-arity wrappers over preallocated sinks: no
      // per-call allocations. Best-effort: if a future build renames or
      // removes a method (e.g. a GPU replacement for renderParticles), the
      // found flags/counts record that instead of silently timing nothing.
      function findMethodOwner(root, directKey, method) {
        try {
          const direct = directKey ? root[directKey] : null;
          if (direct && typeof direct[method] === 'function') return { owner: direct, label: directKey };
          for (const v of Object.values(root || {})) {
            if (v && (typeof v === 'object' || typeof v === 'function') && typeof v[method] === 'function') return { owner: v, label: 'nested' };
          }
        } catch (e) { S.wrapErrors.push('findMethodOwner ' + method + ': ' + String(e && e.message || e)); }
        return null;
      }
      try {
        const found = findMethodOwner(game, 'physics', 'updateParticlesAndEffects');
        if (found) {
          const phys = found.owner, origUpd = phys.updateParticlesAndEffects;
          phys.updateParticlesAndEffects = function (w, dt) {
            const t0 = performance.now();
            const r = origUpd.call(phys, w, dt);
            const ms = performance.now() - t0;
            if (S.measuring) { pushSample(S.particleUpdateSink, ms); S.particleUpdateTotalMs += ms; S.particleUpdateCalls++; }
            return r;
          };
          S.hasParticleUpdateWrap = true; S.particleUpdateOwner = found.label;
        } else S.wrapErrors.push('particle update wrapper: updateParticlesAndEffects owner not found');
      } catch (e) { S.wrapErrors.push('particle update wrap: ' + String(e && e.message || e)); }
      try {
        const found = findMethodOwner(renderer, 'vfx', 'renderParticles');
        if (found) {
          const vfx = found.owner, origRen = vfx.renderParticles;
          vfx.renderParticles = function (w, timeSec, remaining) {
            const t0 = performance.now();
            const r = origRen.call(vfx, w, timeSec, remaining);
            const ms = performance.now() - t0;
            if (S.measuring) { pushSample(S.particleRenderSink, ms); S.particleRenderTotalMs += ms; S.particleRenderCalls++; }
            return r;
          };
          S.hasParticleRenderWrap = true; S.particleRenderOwner = found.label;
        } else S.wrapErrors.push('particle render wrapper: renderParticles owner not found');
      } catch (e) { S.wrapErrors.push('particle render wrap: ' + String(e && e.message || e)); }
      S.installed = true;
    }
    const pageErrors = [];
    const onErr = (e) => pageErrors.push(String((e && e.message) || e));
    window.addEventListener('error', onErr);

    // ---- verify (and, only as fallback, pin) render quality tier ----
    // The harness shim forces tier 1 (balanced: no bloom, 450-particle budget,
    // 70 damage numbers) BEFORE Renderer.init runs on both versions; the check
    // below proves bloom/resolution/budgets actually match. A runtime re-pin
    // here could not undo init-time bloom/resolution choices, so it is flagged
    // loudly as pinSource=runtime-fallback if the shim ever fails to apply.
    const quality = renderer.quality || null;
    let pinSource = 'none';
    function captureQuality() {
      const out = {
        found: !!quality, pinned: false, tier: null, level: null, ceiling: null,
        bloomQuality: null, bloomFilter: null, bloomObject: null, datasetTier: null,
        resolution: null, particlesCap: null, numbersCap: null, trailCap: null,
        particleBudget: null, pixelRatio: null, canvasPx: null, cssPx: null, screen: null,
      };
      if (!quality) return out;
      try {
        out.pinned = quality.__vkPinned === true;
        out.level = typeof quality.level === 'number' ? quality.level : null;
        out.tier = typeof quality.tier === 'number' ? quality.tier : out.level;
        out.ceiling = typeof quality.ceiling === 'number' ? quality.ceiling : null;
        out.bloomQuality = !!quality.bloom;
        out.resolution = quality.resolution;
        const cur = quality.current;
        if (cur) { out.particlesCap = cur.particles; out.numbersCap = cur.numbers; out.trailCap = cur.trail; }
      } catch (e) { /* recorded as nulls */ }
      try { out.bloomObject = renderer.bloom != null; } catch (e) { /* noop */ }
      try { const f = renderer.vfxLayer && renderer.vfxLayer.filters; out.bloomFilter = !!(f && f.length); } catch (e) { /* noop */ }
      try { out.datasetTier = document.documentElement.dataset.vkQuality || null; } catch (e) { /* noop */ }
      try { out.particleBudget = typeof world.getParticleBudget === 'function' ? world.getParticleBudget() : null; } catch (e) { /* noop */ }
      try {
        const app = renderer.app, cv = app && app.canvas;
        out.canvasPx = cv ? [cv.width, cv.height] : null;
        out.cssPx = cv ? [cv.clientWidth, cv.clientHeight] : null;
        out.pixelRatio = cv && cv.clientWidth ? cv.width / cv.clientWidth : null;
        out.screen = app && app.screen ? [app.screen.width, app.screen.height] : null;
      } catch (e) { /* noop */ }
      return out;
    }
    // Scene-requested tier (default 1). The pre-init shim pins tier 1; a
    // scene asking for another tier (particle-only-high = tier 2) is pinned
    // at runtime per scene — level/ceiling + sampler off, then syncQualityTier
    // if reachable (sets particle budget + bloom), else setParticleBudget
    // from quality.current. The capture below proves what actually applied,
    // and a later tier-1 scene demotes the same way, so scene order is safe.
    const sceneTier = typeof sceneCfg.tier === 'number' ? sceneCfg.tier : 1;
    if (quality) {
      if (quality.__vkPinned === true && quality.level === sceneTier) {
        pinSource = 'pre-init shim';
      } else {
        const shimPinned = quality.__vkPinned === true;
        try {
          quality.level = sceneTier; quality.ceiling = sceneTier;
          quality.sample = () => false;
          quality.__vkPinned = true;
          let synced = false;
          try {
            if (typeof renderer.syncQualityTier === 'function') { renderer.syncQualityTier(world); synced = true; }
          } catch (e) { pageErrors.push('syncQualityTier failed: ' + String(e && e.message || e)); }
          if (!synced) {
            try { if (quality.current && typeof world.setParticleBudget === 'function') world.setParticleBudget(quality.current.particles); }
            catch (e) { pageErrors.push('setParticleBudget fallback failed: ' + String(e && e.message || e)); }
          }
          pinSource = 'runtime scene-tier pin (' + (synced ? 'syncQualityTier' : 'setParticleBudget fallback') + ')';
          if (sceneTier === 1 && !shimPinned) pageErrors.push('quality tier pin fell back to runtime (pre-init shim missing)');
        } catch (e) { pageErrors.push('quality pin failed: ' + String(e && e.message || e)); }
      }
    }
    const qualityStart = captureQuality();
    // Instanced GPU particle activation probe (generic: reads only the two
    // known fields, absent/false on builds without the GPU path). Reported
    // per repeat at scene start and end; the end value is the headline —
    // activation may be lazy, so only the post-run capture proves it ran.
    function captureGpuParticles() {
      let dustGpu = false, sparkGpu = false;
      try {
        dustGpu = !!(renderer.vfx && renderer.vfx.dustGpu);
        sparkGpu = !!(renderer.vfx && renderer.vfx.sparkGpu);
      } catch (e) { /* absent fields stay false */ }
      return { dustGpu, sparkGpu, active: !!(renderer.vfx?.dustGpu && renderer.vfx?.sparkGpu) };
    }
    const gpuParticlesStart = captureGpuParticles();

    // ---- deterministic inputs ----
    const realRandom = Math.random;
    const simRng = mulberry32((sceneCfg.seed + cfg.repeat * 7919) >>> 0);
    const benchRng = mulberry32(((sceneCfg.seed ^ 0x9e3779b9) + cfg.repeat * 104729) >>> 0);
    Math.random = simRng; // sim-side randomness (spawns, bursts, crits) becomes reproducible

    let spawnCounter = 0;
    let topupErrors = { enemies: null, projectiles: null, particles: null, decals: null, numbers: null, fields: null };
    const clampMap = (v, half) => Math.max(-half + 48, Math.min(half - 48, v));

    function topUpEnemies(target) {
      if (!target || topupErrors.enemies) return;
      try {
        const p = world.player, halfW = world.map.halfWidth, halfH = world.map.halfHeight;
        let guard = target * 4 + 16;
        while (world.activeEnemyCount < target && guard-- > 0) {
          const ang = benchRng() * Math.PI * 2;
          const dist = 90 + benchRng() * 330;
          const x = clampMap(p.x + Math.cos(ang) * dist, halfW);
          const y = clampMap(p.y + Math.sin(ang) * dist, halfH);
          if (typeof B.getEnemyArchetype === 'function') {
            const arch = B.getEnemyArchetype(spawnCounter++ % 15 === 0 ? 'brute' : 'swarmer');
            game.waves.spawnEnemy(world, arch, x, y, 'none', 0);
          } else {
            game.waves.spawnAmbushRing(world, p.x, p.y, target - world.activeEnemyCount);
          }
        }
      } catch (e) { topupErrors.enemies = String(e && e.message || e); }
    }

    function topUpProjectiles(target) {
      if (!target || topupErrors.projectiles) return;
      try {
        const p = world.player, prof = world.weapon.projectile, stats = world.computedWeaponStats;
        let guard = target * 3 + 16;
        while (world.activeProjectileCount < target && guard-- > 0) {
          const proj = world.acquireProjectile();
          if (!proj) break;
          const ang = benchRng() * Math.PI * 2;
          const px = p.x + (benchRng() - 0.5) * 560;
          const py = p.y + (benchRng() - 0.5) * 560;
          proj.kind = world.weapon.kind;
          proj.x = px; proj.y = py; proj.z = 8 + benchRng() * 40;
          proj.startX = px; proj.startY = py;
          proj.angle = ang; proj.baseAngle = ang;
          proj.speed = stats.projectileSpeed * (0.8 + benchRng() * 0.4);
          proj.vx = Math.cos(ang) * proj.speed;
          proj.vy = Math.sin(ang) * proj.speed;
          proj.scale = stats.area;
          proj.radius = prof.radius * stats.area;
          proj.collisionScale = prof.collisionScale;
          proj.trailInterval = prof.trailInterval;
          proj.arcWidth = prof.arcWidth;
          proj.damage = 8;
          proj.critChance = stats.critChance;
          proj.critMultiplier = stats.critMultiplier;
          proj.procCoeff = 1;
          proj.knockbackXY = stats.knockbackXY;
          proj.knockbackZ = stats.knockbackZ;
          proj.pierceLeft = 3;
          proj.maxLife = 1.4;
          proj.life = proj.maxLife * (0.7 + benchRng() * 0.6);
          proj.color = world.weapon.color;
          proj.coreColor = world.weapon.coreColor;
          proj.alpha = 1;
          if (proj.tags) { proj.tags.length = 0; for (let i = 0; i < world.weapon.tags.length; i++) proj.tags.push(world.weapon.tags[i]); }
          if (proj.trailX) proj.trailX[0] = px;
          if (proj.trailY) proj.trailY[0] = py;
          proj.trailCount = 1;
        }
      } catch (e) { topupErrors.projectiles = String(e && e.message || e); }
    }

    const P_COLORS = [0x38bdf8, 0xf43f5e, 0xfbbf24, 0x34d399, 0xf8fafc, 0xa78bfa];
    const P_KINDS = ['spark', 'ember', 'dust', 'shard', 'slashLine'];
    function topUpParticles(target) {
      if (!target || topupErrors.particles) return;
      try {
        const p = world.player;
        let guard = 40;
        while (world.activeParticleCount < target && guard-- > 0) {
          const x = p.x + (benchRng() - 0.5) * 520;
          const y = p.y + (benchRng() - 0.5) * 520;
          world.spawnParticleBurst(x, y, benchRng() * 60, 22, P_COLORS[(benchRng() * P_COLORS.length) | 0],
            20, 190, 1, 4.5, 0.5, 1.5, 300, P_KINDS[(benchRng() * P_KINDS.length) | 0], benchRng() > 0.35);
        }
      } catch (e) { topupErrors.particles = String(e && e.message || e); }
    }

    // Controlled-scene top-up: realistic decorative bursts only (same kinds/
    // ranges combat DeathSystem/WeaponSystem emit: spark ~45%, shard ~25%,
    // ember ~18%, dust ~12%; 18-28 per burst), seeded via benchRng and
    // positioned/drifted around the player so renderParticles culling keeps
    // them on screen. Decorative-only keeps admission under the pinned
    // budget-minus-reserve ceiling identical on both versions.
    function topUpControlledParticles(target) {
      if (!target || topupErrors.particles) return;
      try {
        const p = world.player;
        let guard = 96;
        while (world.activeParticleCount < target && guard-- > 0) {
          const kr = benchRng();
          const x = p.x + (benchRng() - 0.5) * 520;
          const y = p.y + (benchRng() - 0.5) * 520;
          const z = 6 + benchRng() * 36;
          const color = P_COLORS[(benchRng() * P_COLORS.length) | 0];
          // Trim the final burst to the exact shortfall so the pinned count
          // lands on target (admission then admits it identically on both
          // versions) instead of overshooting toward the ceiling.
          const count = Math.min(18 + ((benchRng() * 11) | 0), target - world.activeParticleCount);
          if (kr < 0.45) world.spawnParticleBurst(x, y, z, count, color, 70, 280, 2, 5, 0.18, 0.42, 120 + benchRng() * 140, 'spark', true);
          else if (kr < 0.70) world.spawnParticleBurst(x, y, z, count, color, 60, 240, 2, 5.5, 0.16, 0.36, 300 + benchRng() * 120, 'shard', true);
          else if (kr < 0.88) world.spawnParticleBurst(x, y, z, count, color, 25, 120, 2, 4.5, 0.18, 0.45, -60 + benchRng() * 220, 'ember', true);
          else world.spawnParticleBurst(x, y, z, count, color, 35, 130, 5, 11, 0.30, 0.55, 20 + benchRng() * 20, 'dust', false);
        }
      } catch (e) { topupErrors.particles = String(e && e.message || e); }
    }

    const D_KINDS = ['ink', 'scorch', 'rubble', 'snare'];
    function topUpDecals(target) {
      if (!target || topupErrors.decals) return;
      try {
        const p = world.player;
        let guard = target * 2 + 8;
        while (world.activeDecalCount < target && guard-- > 0) {
          const x = p.x + (benchRng() - 0.5) * 520;
          const y = p.y + (benchRng() - 0.5) * 520;
          world.spawnDecal(x, y, 16 + benchRng() * 30, P_COLORS[(benchRng() * P_COLORS.length) | 0],
            D_KINDS[(benchRng() * D_KINDS.length) | 0], 60, 0.4);
        }
      } catch (e) { topupErrors.decals = String(e && e.message || e); }
    }

    function topUpNumbers(target) {
      if (!target || topupErrors.numbers) return;
      try {
        const p = world.player;
        let guard = target * 2 + 8;
        while (world.activeDamageNumberCount < target && guard-- > 0) {
          world.acquireDamageNumber(p.x + (benchRng() - 0.5) * 480, p.y + (benchRng() - 0.5) * 480,
            24 + benchRng() * 40, Math.round(10 + benchRng() * 900),
            benchRng() > 0.7, false, false, (benchRng() * 3) | 0);
        }
      } catch (e) { topupErrors.numbers = String(e && e.message || e); }
    }

    // Live WeaponArts field counts (wells / anchors / charged anchors) for
    // per-frame rows + finalCounts on every scene (0 where the build/combat
    // produces none). Cheap fixed scan of the pooled slots.
    function countFields() {
      const c = { wells: 0, anchors: 0, chargedAnchors: 0 };
      try {
        const fields = world.arts && world.arts.fields;
        if (fields) for (let i = 0; i < fields.length; i++) {
          const f = fields[i];
          if (!f || f.life <= 0) continue;
          if (f.kind === 'well') c.wells++;
          else if (f.kind === 'anchor') { c.anchors++; if (f.charge > 0) c.chargedAnchors++; }
        }
      } catch (e) { /* absent arts leaves zeros; the pin below records the real error */ }
      return c;
    }

    // Controlled-scene field pin (gravity-spirit-controlled only): rewrites
    // the first N world.arts.fields slots every frame with the scene's fixed
    // player-relative layout — the same slot shape WeaponArts.add fills
    // (kind/x/y/u/v/life/maxLife/power/charge), read by the art renderer on
    // this and the baseline build. Re-pinning each frame holds growth phase
    // and charge steady against update() ageing, so positions/counts/phases
    // are equivalent across builds without touching gameplay code. A slot
    // shape change on a future build fails loudly via topupErrors.fields
    // (and the driver's mean-count gate) instead of passing silently.
    function topUpControlledFields() {
      if (topupErrors.fields) return;
      try {
        const fields = world.arts && world.arts.fields;
        if (!fields || !fields.length) { topupErrors.fields = 'world.arts.fields missing on this build'; return; }
        const p = world.player;
        const dmg = (world.computedWeaponStats && world.computedWeaponStats.damage) || 10;
        let slot = 0;
        const put = (kind, dx, dy, life, maxLife, power, charge) => {
          const f = fields[slot];
          if (!f) { topupErrors.fields = 'field slot ' + slot + ' missing'; return false; }
          if (!('kind' in f) || !('life' in f) || !('maxLife' in f) || !('charge' in f) || !('x' in f) || !('y' in f)) {
            topupErrors.fields = 'field slot shape changed on this build (kind/life/maxLife/charge/x/y missing)';
            return false;
          }
          f.kind = kind; f.x = f.u = p.x + dx; f.y = f.v = p.y + dy;
          f.life = life; f.maxLife = maxLife; f.power = power; f.charge = charge; f.id = slot;
          slot++;
          return true;
        };
        for (const w of sceneCfg.fieldWells || []) if (!put('well', w[0], w[1], w[2], sceneCfg.wellMaxLife || 2.6, 0, 0)) return;
        for (const a of sceneCfg.fieldAnchors || []) if (!put('anchor', a[0], a[1], a[2], sceneCfg.anchorMaxLife || 5, dmg, a[3] || 0)) return;
        // Clear every remaining slot so stray gameplay-spawned fields (e.g.
        // a Yumi auto-fire arrow expiring into an anchor) cannot drift the
        // pinned counts between builds.
        for (let i = slot; i < fields.length; i++) if (fields[i]) fields[i].life = 0;
      } catch (e) { topupErrors.fields = String(e && e.message || e); }
    }

    function topUpAll() {
      topUpEnemies(sceneCfg.enemies);
      topUpProjectiles(sceneCfg.projectiles);
      if (sceneCfg.controlled) topUpControlledParticles(sceneCfg.particles);
      else topUpParticles(sceneCfg.particles);
      topUpDecals(sceneCfg.decals);
      topUpNumbers(sceneCfg.numbers);
      if (sceneCfg.controlledFields) topUpControlledFields();
    }

    // Scenario-only pickup suppression: XP gems / blood orbs / chests are
    // removed before they can level the player, heal, or open chest/hit-stop
    // phase gates that would freeze fixed sim steps. Build/progression from
    // kills still happens for combat load; pickups simply never land.
    let pickupClearError = null;
    function clearPickups() {
      let n = 0;
      try {
        while (world.activeGemCount > 0) { world.releaseGem(world.activeGemCount - 1); n++; }
        while (world.activeBloodOrbCount > 0) { world.releaseBloodOrb(world.activeBloodOrbCount - 1); n++; }
        while (world.activeChestCount > 0) { world.releaseChest(world.activeChestCount - 1); n++; }
      } catch (e) { if (!pickupClearError) pickupClearError = String(e && e.message || e); }
      return n;
    }

    // ---- scene setup (also reused for a warmup-only GAME_OVER restart) ----
    const applied = { mutations: {}, items: {} };
    function setupScene() {
      game.startGame(sceneCfg.character);
      try { game.waves.update = () => {}; } catch (e) { /* wave spawns frozen for pinned workload */ }
      try { world.hitStopTimer = 0; } catch (e) { /* noop */ }
      if (sceneCfg.build) {
        for (const id of sceneCfg.build.mutations) { try { world.addMutation(id); } catch (e) { pageErrors.push('addMutation ' + id + ': ' + String(e && e.message || e)); } }
        for (const id of sceneCfg.build.items) { try { world.addItem(id); } catch (e) { pageErrors.push('addItem ' + id + ': ' + String(e && e.message || e)); } }
        for (const id of sceneCfg.build.mutations) applied.mutations[id] = world.getMutationStacks(id);
        for (const id of sceneCfg.build.items) applied.items[id] = world.getItemStacks(id);
      }
      clearPickups();
      topUpAll();
    }
    setupScene();

    // ---- measurement loop (own rAF runs right after the game's frame) ----
    function resetParticleTiming() {
      if (!S.particleUpdateSink) return;
      S.particleUpdateSink.n = 0; S.particleRenderSink.n = 0;
      S.particleUpdateTotalMs = 0; S.particleRenderTotalMs = 0;
      S.particleUpdateCalls = 0; S.particleRenderCalls = 0;
    }
    S.simSamples.length = 0; S.renderSamples.length = 0; S.prepSamples.length = 0; S.submitSamples.length = 0;
    resetParticleTiming();
    S.measuring = false;
    const rows = [];
    let prevRc = 0, prevSub = 0;
    let frameIdx = 0, warmSteps = 0, measSteps = 0, autoPicks = 0, autoSkillCloses = 0, abilityUses = 0, lastAbilityStep = -1;
    let pickupsCleared = 0, warmupRestarts = 0;
    let zeroStepFrames = 0;
    let lastTs = null, done = false;
    const startedAt = performance.now();

    const result = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { done = true; reject(new Error('scene timeout after ' + cfg.timeoutMs + 'ms (scene=' + cfg.scene + ')')); }, cfg.timeoutMs);
      function finish() {
        done = true;
        clearTimeout(timer);
        // Freshest possible pin for finalCounts + the driver's repeat-0
        // screenshot (captured right after this resolves): controlled
        // fields restart at their pinned life/charge this frame.
        if (sceneCfg.controlledFields) topUpControlledFields();
        const finFields = countFields();
        resolve({
          rows,
          simSamples: S.simSamples.slice(),
          renderSamples: S.renderSamples.slice(),
          prepSamples: S.prepSamples.slice(),
          submitSamples: S.submitSamples.slice(),
          particleUpdateSamples: S.particleUpdateSink ? Array.from(S.particleUpdateSink.buf.subarray(0, S.particleUpdateSink.n)) : [],
          particleRenderSamples: S.particleRenderSink ? Array.from(S.particleRenderSink.buf.subarray(0, S.particleRenderSink.n)) : [],
          particleUpdateTotalMs: S.particleUpdateTotalMs || 0,
          particleRenderTotalMs: S.particleRenderTotalMs || 0,
          particleTiming: {
            updateWrapFound: !!S.hasParticleUpdateWrap, renderWrapFound: !!S.hasParticleRenderWrap,
            updateOwner: S.particleUpdateOwner || null, renderOwner: S.particleRenderOwner || null,
            updateCalls: S.particleUpdateCalls || 0, renderCalls: S.particleRenderCalls || 0,
          },
          counters: {
            renderCalls: S.renderCalls, submissions: S.submissions,
            measFrames: S.measFrames, hasPixiRenderWrap: S.hasPixiRenderWrap, wrapErrors: S.wrapErrors,
            particleUpdateCalls: S.particleUpdateCalls || 0, particleRenderCalls: S.particleRenderCalls || 0,
          },
          autoPicks, autoSkillCloses, abilityUses, pickupsCleared, warmupRestarts,
          pickupClearError,
          kills: world.kills, elapsedSeconds: world.elapsedSeconds,
          phase: world.phase,
          finalCounts: {
            enemies: world.activeEnemyCount, projectiles: world.activeProjectileCount,
            particles: world.activeParticleCount, decals: world.activeDecalCount,
            numbers: world.activeDamageNumberCount, gems: world.activeGemCount,
            wells: finFields.wells, anchors: finFields.anchors, chargedAnchors: finFields.chargedAnchors,
          },
        });
      }
      function onFrame(ts) {
        if (done) return;
        const delta = lastTs === null ? 0 : ts - lastTs;
        lastTs = ts;

        // Deterministic movement: slowly rotating touch vector, clamped at map edge.
        const a = frameIdx * 0.013;
        let mx = Math.cos(a) * 0.9, my = Math.sin(a) * 0.9;
        const halfW = world.map.halfWidth, halfH = world.map.halfHeight;
        if (world.player.x > halfW - 220) mx = -Math.abs(mx);
        if (world.player.x < -halfW + 220) mx = Math.abs(mx);
        if (world.player.y > halfH - 220) my = -Math.abs(my);
        if (world.player.y < -halfH + 220) my = Math.abs(my);
        if (sceneCfg.still) { mx = 0; my = 0; } // controlled-fields scenes hold position for a stable screenshot framing
        try { game.setTouchMoveVector(mx, my); } catch (e) { /* touch vector optional */ }

        // Keep the run alive and in PLAYING without letting modals shrink the workload.
        if (world.phase === 'LEVEL_UP' || world.phase === 'CHEST') {
          const ch = world.pendingChoices && world.pendingChoices[0];
          if (ch) { try { game.pickUpgrade(ch.id); autoPicks++; } catch (e) { pageErrors.push('autoPick: ' + String(e && e.message || e)); } }
        }
        // Skill-point gate can auto-open SKILL_TREE on level-ups in dense
        // scenes; zero the unspent point (deterministic on both versions) and
        // close the overlay so simulation steps keep flowing.
        if (world.phase === 'SKILL_TREE') {
          world.player.skillPoints = 0; autoSkillCloses++;
          try { game.toggleSkillTree(); } catch (e) { pageErrors.push('skillTreeClose: ' + String(e && e.message || e)); }
        }
        if (world.phase === 'CHARACTER_SHEET') {
          world.player.skillPoints = 0; autoSkillCloses++;
          try { game.toggleCharacterSheet(); } catch (e) { pageErrors.push('sheetClose: ' + String(e && e.message || e)); }
        }
        if (world.phase === 'PAUSED') { try { game.togglePause(); } catch (e) { /* noop */ } }
        if (world.phase === 'CHEST_OPENING' && frameIdx % 30 === 0) {
          try { game.triggerAbility(0); } catch (e) { /* hurry cinematic */ }
        }
        // Warmup-only death recovery: restart the set-up scene so measuring
        // never starts from a frozen GAME_OVER phase. During measurement a
        // GAME_OVER is left to the dead-loop guard (recorded as a failure).
        if (world.phase === 'GAME_OVER' && !S.measuring) {
          warmupRestarts++;
          setupScene();
          warmSteps = 0;
        }
        // Keep fixed sim steps flowing: hit-stop would otherwise eat the
        // frame's accumulator, and landed pickups would open phase gates.
        try { world.hitStopTimer = 0; } catch (e) { /* noop */ }
        pickupsCleared += clearPickups();
        if (world.player.maxHp > 0 && world.player.hp < world.player.maxHp) world.player.hp = world.player.maxHp;
        world.player.invulnTimer = 1;

        if (sceneCfg.abilityEverySteps > 0 && measSteps > 0 &&
            measSteps % sceneCfg.abilityEverySteps === 0 && lastAbilityStep !== measSteps) {
          lastAbilityStep = measSteps;
          try { game.triggerAbility(1); abilityUses++; } catch (e) { pageErrors.push('ability: ' + String(e && e.message || e)); }
        }

        topUpAll();

        // Fallback when stepSimulation cannot be wrapped (renamed in a future
        // bundle): count rAF frames as steps so the scene still completes;
        // sim samples stay empty and the driver warns about it.
        const steps = S.hasStep ? S.curSteps : 1, simMs = S.curSimMs;
        S.curSteps = 0; S.curSimMs = 0;
        // Dead-loop guard: if the game's own RAF died (e.g. renderer threw),
        // sim steps stop forever — fail fast instead of hanging to timeout.
        if (steps === 0) {
          if (++zeroStepFrames > 180) {
            done = true; clearTimeout(timer);
            let diag = 'phase=?';
            try { diag = 'phase=' + world.phase + ' hp=' + world.player.hp + '/' + world.player.maxHp + ' deathTimer=' + world.playerDeathTimer + ' elapsed=' + world.elapsedSeconds.toFixed(1) + ' enemies=' + world.activeEnemyCount + ' pendingChoices=' + (world.pendingChoices ? world.pendingChoices.length : '?'); } catch (e) { diag = 'diag failed: ' + String(e && e.message || e); }
            reject(new Error('simulation not advancing: 0 steps for 180 frames (' + diag + '; pageErrors=' + pageErrors.slice(0, 3).join(' | ') + ')'));
            return;
          }
        } else zeroStepFrames = 0;

        if (!S.measuring) {
          warmSteps += steps;
          if (warmSteps >= cfg.warmupSteps) {
            S.measuring = true;
            S.simSamples.length = 0; S.renderSamples.length = 0; S.prepSamples.length = 0; S.submitSamples.length = 0;
            resetParticleTiming();
            S.renderCalls = 0; S.submissions = 0; S.measFrames = 0;
            prevRc = 0; prevSub = 0;
            rows.length = 0; measSteps = 0;
          }
        } else {
          measSteps += steps;
          S.measFrames++;
          const rc = S.renderCalls - prevRc, sub = S.submissions - prevSub;
          prevRc = S.renderCalls; prevSub = S.submissions;
          if (delta > 0) {
            const fc = countFields();
            rows.push({
              d: delta, sim: simMs, render: S.lastRenderMs, prep: S.lastPrepMs, steps, rc, sub,
              e: world.activeEnemyCount, p: world.activeProjectileCount,
              pt: world.activeParticleCount, dec: world.activeDecalCount,
              num: world.activeDamageNumberCount, gems: world.activeGemCount,
              fw: fc.wells, fa: fc.anchors, fc: fc.chargedAnchors,
            });
          }
          if (measSteps >= cfg.measureSteps) { finish(); return; }
        }
        frameIdx++;
        requestAnimationFrame(onFrame);
      }
      requestAnimationFrame(onFrame);
    }).catch((e) => { done = true; throw e; }).finally(() => {
      S.measuring = false;
      Math.random = realRandom;
      window.removeEventListener('error', onErr);
      try { game.setTouchMoveVector(0, 0); } catch (e) { /* noop */ }
    });

    result.qualityPinSource = pinSource;
    result.quality = { pinSource, start: qualityStart, end: captureQuality() };
    result.gpuParticles = { start: gpuParticlesStart, end: captureGpuParticles() };
    result.gpuParticlesActive = !!result.gpuParticles.end.active;
    result.scene = cfg.scene;
    result.repeat = cfg.repeat;
    result.targets = { enemies: sceneCfg.enemies, projectiles: sceneCfg.projectiles, particles: sceneCfg.particles, decals: sceneCfg.decals, numbers: sceneCfg.numbers, tier: sceneTier, controlled: !!sceneCfg.controlled, wells: (sceneCfg.fieldWells || []).length, anchors: (sceneCfg.fieldAnchors || []).length, chargedAnchors: (sceneCfg.fieldAnchors || []).filter((a) => a[3] > 0).length, controlledFields: !!sceneCfg.controlledFields };
    result.appliedBuild = applied;
    result.topupErrors = topupErrors;
    result.pageErrors = pageErrors;
    result.wallMs = performance.now() - startedAt;
    // (quality verification object set above)
    result.instrumentedStep = S.hasStep;
    result.simStepCount = result.simSamples.length;
    result.renderCallCount = result.renderSamples.length;
    try {
      result.screen = { w: renderer.app.screen.width, h: renderer.app.screen.height };
      result.canvasPx = [renderer.app.renderer.view.width, renderer.app.renderer.view.height];
    } catch (e) { /* optional */ }
    return result;
  })();
}
