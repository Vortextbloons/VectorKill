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
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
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
    if (!gl) {
      out.renderer = 'NO-WEBGL';
      return out;
    }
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
  } catch (e) {
    /* probe only */
  }
  return out;
}

// Scene catalog. Builds mirror src/engine/stressProfile.test.ts (late-game load).
const STRESS_BUILD = {
  mutations: ['pinball_edge', 'pinball_edge', 'orbiting_edge', 'orbiting_edge', 'mark_of_ruin', 'twin_cadence'],
  items: [
    'chain_spark',
    'chain_spark',
    'crimson_needle',
    'static_anklet',
    'shatter_gauntlet',
    'reapers_bell',
    'seismic_anvil',
    'twin_mirror',
    'cracked_lens',
    'cracked_lens',
    'quicksilver_charm',
    'quicksilver_charm',
  ],
};

// 128 wells = every slot of WeaponArts.fields, arranged as a dense on-screen
// grid around the still player with mixed growth phases (3-stack life 2.6s).
const SATURATED_WELLS = Array.from({ length: 128 }, (_, i) => {
  const col = i % 16;
  const row = Math.floor(i / 16);
  const dx = Math.round((col - 7.5) * 78 + (row % 2 ? 26 : 0));
  const dy = Math.round((row - 3.5) * 88 + ((col % 3) - 1) * 12);
  const lives = [2.55, 2.46, 1.8, 0.9, 2.0, 1.2, 0.35, 2.46];
  return [dx, dy, lives[(i * 3) % lives.length]];
});

// Harness-pinned Kyoka lens layout: two normal aligned fields, one Prism Dome,
// one compact Mirror Orbit lens. Serialized as JSON in the page scene catalog.
const KYOKA_LENS_LAYOUT = [
  { dx: 145, dy: 0, nx: 1, ny: 0, halfWidth: 168, life: 6.2, maxLife: 6.5, isDome: false, isOrbit: false },
  { dx: -145, dy: 0, nx: -1, ny: 0, halfWidth: 200, life: 5.1, maxLife: 5.7, isDome: true, isOrbit: false },
  { dx: 0, dy: 150, nx: 0, ny: 1, halfWidth: 168, life: 5.8, maxLife: 6.5, isDome: false, isOrbit: false },
  {
    dx: 0,
    dy: -82,
    nx: 0,
    ny: -1,
    halfWidth: 90,
    life: 6.0,
    maxLife: 7.0,
    isDome: false,
    isOrbit: true,
    orbitAngle: -Math.PI / 2,
    orbitRadius: 82,
  },
];

export const SCENES = {
  'warm-early': {
    character: 'kensei',
    seed: 0x1001,
    enemies: 24,
    projectiles: 0,
    particles: 0,
    decals: 0,
    numbers: 0,
    build: null,
    abilityEverySteps: 0,
  },
  'dense-late': {
    character: 'kensei',
    seed: 0x2002,
    enemies: 220,
    projectiles: 0,
    particles: 0,
    decals: 0,
    numbers: 0,
    build: STRESS_BUILD,
    abilityEverySteps: 240,
  },
  'projectile-heavy': {
    character: 'yumi',
    seed: 0x3003,
    enemies: 110,
    projectiles: 240,
    particles: 0,
    decals: 0,
    numbers: 0,
    build: STRESS_BUILD,
    abilityEverySteps: 300,
  },
  // Particle load with a 330-particle top-up FLOOR on both versions (burst
  // top-up may overshoot and combat-emitted particles add more, so measured
  // means sit above 330 — NOT an exact pin; the controlled scenes below are
  // the exact pins). Numbers sit under the tier-1 draw cap (70).
  'particle-decal-heavy': {
    character: 'kensei',
    seed: 0x4004,
    enemies: 70,
    projectiles: 0,
    particles: 330,
    decals: 96,
    numbers: 60,
    build: STRESS_BUILD,
    abilityEverySteps: 240,
  },
  // OPT-IN ONLY (not in the default scene set): unbounded pool saturation.
  // 850 particles exceeds the tier-1 balanced budget (450; decorative ceiling
  // 354), so admission depends on each build's budget at the pinned tier —
  // this measures saturation behaviour, it is NOT a fixed-input comparison.
  // (A fixed 900-vs-450 baseline/current pairing was only ever true of the
  // historic 6858 baseline; post-f67d7b3 builds share the budget system.)
  //   node scripts/bench/bench.mjs --scenes particle-stress-unbounded
  'particle-stress-unbounded': {
    character: 'kensei',
    seed: 0x5005,
    enemies: 70,
    projectiles: 0,
    particles: 850,
    decals: 96,
    numbers: 60,
    build: STRESS_BUILD,
    abilityEverySteps: 240,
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
    character: 'kensei',
    seed: 0x6006,
    enemies: 0,
    projectiles: 0,
    particles: 340,
    decals: 0,
    numbers: 0,
    build: null,
    abilityEverySteps: 0,
    controlled: true,
    tier: 1,
  },
  'particle-only-high': {
    character: 'kensei',
    seed: 0x7007,
    enemies: 0,
    projectiles: 0,
    particles: 800,
    decals: 0,
    numbers: 0,
    build: null,
    abilityEverySteps: 0,
    controlled: true,
    tier: 2,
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
    character: 'yumi',
    seed: 0x9009,
    enemies: 0,
    projectiles: 0,
    particles: 0,
    decals: 0,
    numbers: 0,
    build: {
      mutations: ['gravity_well', 'gravity_well', 'gravity_well', 'spirit_loom', 'spirit_loom', 'spirit_loom'],
      items: [],
    },
    abilityEverySteps: 0,
    controlledFields: true,
    tier: 1,
    still: true,
    wellMaxLife: 2.6,
    anchorMaxLife: 5,
    fieldWells: [
      [118, -118, 2.55],
      [252, 18, 1.8],
      [420, 232, 2.46],
      [376, 376, 0.35],
      [232, 420, 2.55],
      [18, 252, 1.8],
      [-188, 188, 2.46],
      [-252, -18, 2.55],
      [-420, -232, 0.9],
      [-376, -376, 1.8],
      [-232, -420, 2.46],
      [-18, -252, 2.55],
    ],
    fieldAnchors: [
      [-106, 459, 4.5, 0],
      [47, 400, 3.8, 0],
      [129, 271, 2.6, 0],
      [271, 200, 1.4, 0],
      [353, 71, 4.9, 0],
      [-341, 12, 4.2, 4],
      [-282, -141, 3.4, 4],
      [-153, -224, 2.2, 4],
      [-82, -365, 4.8, 4],
      [71, -424, 1.1, 4],
      [12, -553, 2.9, 4],
      [165, -494, 0.4, 4],
      [-635, 24, 3.3, 0],
      [635, -24, 2.4, 0],
      [400, -259, 4.4, 0],
      [-376, 282, 1.8, 0],
    ],
  },
  // OPT-IN ONLY: live Yumi combat with the same field build (3x gravity_well
  // + 3x spirit_loom, plus mark_of_ruin + twin_cadence and the
  // projectile-heavy stress items; no sword mutations). Wells/anchors arise
  // from real combat (impact wells, expiry anchors) over the 50-arrow
  // top-up; field counts are natural and reported per repeat, not pinned.
  //   node scripts/bench/bench.mjs --scenes yumi-spirit-live
  'yumi-spirit-live': {
    character: 'yumi',
    seed: 0x8008,
    enemies: 220,
    projectiles: 50,
    particles: 0,
    decals: 0,
    numbers: 0,
    build: {
      mutations: [
        'gravity_well',
        'gravity_well',
        'gravity_well',
        'spirit_loom',
        'spirit_loom',
        'spirit_loom',
        'mark_of_ruin',
        'twin_cadence',
      ],
      items: [...STRESS_BUILD.items],
    },
    abilityEverySteps: 300,
  },
  // ---- OPT-IN ONLY: feature-focused scenarios (not in the default set) ----
  // 320-enemy swarm floor around Kensei with no build overhead. Exact top-up
  // target; workload stays at 320 active enemies on both variants.
  //   node scripts/bench/bench.mjs --scenes swarm-320
  'swarm-320': {
    character: 'kensei',
    seed: 0xa1320,
    enemies: 320,
    projectiles: 0,
    particles: 0,
    decals: 0,
    numbers: 0,
    build: null,
    abilityEverySteps: 0,
  },
  // Kyoka with 4 harness-pinned Prism lenses (2 normal, 1 dome, 1 orbit) held
  // live every frame while her Prism-Lock rifle fires through them into 140
  // enemies. Requires the Prism-Lock lens slot shape; gated below.
  //   node scripts/bench/bench.mjs --scenes kyoka-lenses
  'kyoka-lenses': {
    character: 'kyoka',
    seed: 0xb2420,
    enemies: 140,
    projectiles: 0,
    particles: 0,
    decals: 0,
    numbers: 0,
    build: {
      mutations: [
        'tri_chamber_volley',
        'tri_chamber_volley',
        'overclocked_spool',
        'overclocked_spool',
        'mirror_orbit',
        'mirror_orbit',
        'kaleidoscope_gate',
        'twin_cadence',
      ],
      items: [...STRESS_BUILD.items],
    },
    abilityEverySteps: 0,
    controlledLenses: true,
    lensTarget: 4,
    lensLayout: KYOKA_LENS_LAYOUT,
  },
  // Raigo launch build (hammer launches, ricochets, hangfire, reverse thrust,
  // twin echo) with 180 enemies. Jet Ram (SPACE slot 0) is re-triggered every
  // 120 measured sim steps; the scenario keeps the charge ready before each
  // cast so launches recur throughout the window. Airborne count is tracked.
  //   node scripts/bench/bench.mjs --scenes raigo-launch
  'raigo-launch': {
    character: 'raigo',
    seed: 0xc3520,
    enemies: 180,
    projectiles: 0,
    particles: 0,
    decals: 0,
    numbers: 0,
    build: {
      mutations: [
        'wrecking_ball',
        'wrecking_ball',
        'ricochet_maul',
        'ricochet_maul',
        'hangfire',
        'reverse_thrust',
        'twin_cadence',
      ],
      items: [...STRESS_BUILD.items],
    },
    abilityEverySteps: 120,
    abilitySlot: 0,
    freeAbilityReady: true,
    trackAirborne: true,
  },
  // XP magnet pickup: 120 gems pinned each frame inside magnet range around
  // the moving player, two Gilded Magnets for wider pull/XP bonus. Level-up
  // modals are suppressed by pinning xpToNext high so this measures magnet
  // attraction + gem collection, not level-up choice flow.
  //   node scripts/bench/bench.mjs --scenes xp-magnet-pickup
  'xp-magnet-pickup': {
    character: 'kensei',
    seed: 0xd4620,
    enemies: 0,
    projectiles: 0,
    particles: 0,
    decals: 0,
    numbers: 0,
    gems: 120,
    allowGems: true,
    build: { mutations: [], items: ['gilded_magnet', 'gilded_magnet'] },
    abilityEverySteps: 0,
  },
  // Saturated Gravity Well: all 128 WeaponArts.fields slots pinned as wells
  // every frame (mixed growth phases) with 140 enemies in pull range, so the
  // O(fields x enemies) well-pull loop and renderer run at pool saturation.
  //   node scripts/bench/bench.mjs --scenes gravity-well-saturated
  'gravity-well-saturated': {
    character: 'yumi',
    seed: 0xe5720,
    enemies: 140,
    projectiles: 0,
    particles: 0,
    decals: 0,
    numbers: 0,
    build: { mutations: ['gravity_well', 'gravity_well', 'gravity_well'], items: [] },
    abilityEverySteps: 0,
    controlledFields: true,
    still: true,
    wellMaxLife: 2.6,
    anchorMaxLife: 5,
    fieldWells: SATURATED_WELLS,
    fieldAnchors: [],
  },
  // High-status: 160 enemies held alive at high HP with burn/bleed/slow/
  // refract/fracture/mark/vitality/weaken/pin/bounty pinned each frame plus a
  // subset stunned. Status ticking still runs every step (and emits its
  // normal particles); controlled status gate proves the overlays were live.
  //   node scripts/bench/bench.mjs --scenes high-status
  'high-status': {
    character: 'kensei',
    seed: 0xf6820,
    enemies: 160,
    projectiles: 0,
    particles: 0,
    decals: 0,
    numbers: 0,
    build: null,
    abilityEverySteps: 0,
    enemyHp: 2000,
    pinStatuses: true,
    controlledStatuses: true,
    trackStatuses: true,
  },
  // Chain-heavy seeded scenario: 220 enemies with lightnings/bleed/shatter
  // proc builds; exercises damage cascades and proc bridging.
  //   node scripts/bench/bench.mjs --scenes chain-storm
  'chain-storm': {
    character: 'kensei',
    seed: 0x1a2b3c,
    enemies: 220,
    projectiles: 0,
    particles: 0,
    decals: 0,
    numbers: 0,
    build: {
      mutations: ['mark_of_ruin', 'twin_cadence', 'pinball_edge', 'pinball_edge'],
      items: [
        'chain_spark',
        'chain_spark',
        'cracked_lens',
        'cracked_lens',
        'static_anklet',
        'shatter_gauntlet',
        'reapers_bell',
        'twin_mirror',
      ],
    },
    abilityEverySteps: 180,
  },
  // Long-run endurance scenario: mixed enemy/projectile/particle workload meant
  // to be run with many measured steps, e.g.
  //   node scripts/bench/bench.mjs --scenes endurance-long-run --repeats 1 --warmup-steps 120 --measure-steps 3600 --cpu-profile
  'endurance-long-run': {
    character: 'kensei',
    seed: 0x2b3c4d,
    enemies: 260,
    projectiles: 60,
    particles: 120,
    decals: 24,
    numbers: 20,
    build: STRESS_BUILD,
    abilityEverySteps: 180,
  },
  // Alternate character coverage with the same staged particle/projectile load.
  'yumi-endurance': {
    character: 'yumi',
    seed: 0x3c4d5e,
    enemies: 180,
    projectiles: 120,
    particles: 80,
    decals: 20,
    numbers: 20,
    build: STRESS_BUILD,
    abilityEverySteps: 180,
  },
  'raigo-endurance': {
    character: 'raigo',
    seed: 0x4d5e6f,
    enemies: 180,
    projectiles: 40,
    particles: 80,
    decals: 20,
    numbers: 20,
    build: STRESS_BUILD,
    abilityEverySteps: 180,
  },
  'kyoka-endurance': {
    character: 'kyoka',
    seed: 0x5e6f70,
    enemies: 150,
    projectiles: 80,
    particles: 80,
    decals: 20,
    numbers: 20,
    build: STRESS_BUILD,
    abilityEverySteps: 180,
  },
};

// Runs one scene repeat inside the page. cfg: { scene, repeat, warmupSteps, measureSteps, timeoutMs }.
// Resolves with raw samples; the Node driver computes statistics.
export function runBenchScene(cfg) {
  // Self-contained: everything used by the serialized copy lives in here.
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  return (async () => {
    const B = window.__vkBench;
    if (!B || !B.game || !B.renderer) throw new Error('__vkBench shim missing (game/renderer not exposed)');
    const game = B.game,
      renderer = B.renderer,
      world = game.world;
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
        if (sink.n >= sink.buf.length) {
          const nb = new Float64Array(sink.buf.length * 2);
          nb.set(sink.buf);
          sink.buf = nb;
        }
        sink.buf[sink.n++] = ms;
      };
      S = window.__vkState = {
        installed: false,
        measuring: false,
        wrapErrors: [],
        simSamples: [],
        renderSamples: [],
        prepSamples: [],
        submitSamples: [],
        curSteps: 0,
        curSimMs: 0,
        lastRenderMs: 0,
        lastPrepMs: 0,
        renderCalls: 0,
        submissions: 0,
        measFrames: 0,
        submitAccum: 0,
        hasStep: typeof game.stepSimulation === 'function',
        hasPixiRenderWrap: false,
        particleUpdateSink: makeSink(16384),
        particleRenderSink: makeSink(16384),
        particleUpdateTotalMs: 0,
        particleRenderTotalMs: 0,
        particleUpdateCalls: 0,
        particleRenderCalls: 0,
        initialPinCaptured: false,
        initialPinTier: null,
        initialPinCeiling: null,
        hasParticleUpdateWrap: false,
        hasParticleRenderWrap: false,
        particleUpdateOwner: null,
        particleRenderOwner: null,
      };
      if (S.hasStep) {
        const origStep = game.stepSimulation.bind(game);
        game.stepSimulation = (dt) => {
          const t0 = performance.now();
          origStep(dt);
          const ms = performance.now() - t0;
          S.curSteps++;
          S.curSimMs += ms;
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
              S.submissions++;
              S.submitAccum += ms;
              if (S.measuring) S.submitSamples.push(ms);
            }
            return r;
          };
          S.hasPixiRenderWrap = true;
        }
      } catch (e) {
        S.wrapErrors.push('pixi renderer.render wrap: ' + String((e && e.message) || e));
      }
      const origRender = renderer.render.bind(renderer);
      renderer.render = (w, dt) => {
        const t0 = performance.now();
        S.submitAccum = 0;
        S.renderCalls++;
        origRender(w, dt);
        const total = performance.now() - t0;
        const prep = Math.max(0, total - S.submitAccum);
        S.lastRenderMs = total;
        S.lastPrepMs = prep;
        if (S.measuring) {
          S.renderSamples.push(total);
          S.prepSamples.push(prep);
        }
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
            if (v && (typeof v === 'object' || typeof v === 'function') && typeof v[method] === 'function')
              return { owner: v, label: 'nested' };
          }
        } catch (e) {
          S.wrapErrors.push('findMethodOwner ' + method + ': ' + String((e && e.message) || e));
        }
        return null;
      }
      try {
        const found = findMethodOwner(game, 'physics', 'updateParticlesAndEffects');
        if (found) {
          const phys = found.owner,
            origUpd = phys.updateParticlesAndEffects;
          phys.updateParticlesAndEffects = function (w, dt) {
            const t0 = performance.now();
            const r = origUpd.call(phys, w, dt);
            const ms = performance.now() - t0;
            if (S.measuring) {
              pushSample(S.particleUpdateSink, ms);
              S.particleUpdateTotalMs += ms;
              S.particleUpdateCalls++;
            }
            return r;
          };
          S.hasParticleUpdateWrap = true;
          S.particleUpdateOwner = found.label;
        } else S.wrapErrors.push('particle update wrapper: updateParticlesAndEffects owner not found');
      } catch (e) {
        S.wrapErrors.push('particle update wrap: ' + String((e && e.message) || e));
      }
      try {
        const found = findMethodOwner(renderer, 'vfx', 'renderParticles');
        if (found) {
          const vfx = found.owner,
            origRen = vfx.renderParticles;
          vfx.renderParticles = function (w, timeSec, remaining) {
            const t0 = performance.now();
            const r = origRen.call(vfx, w, timeSec, remaining);
            const ms = performance.now() - t0;
            if (S.measuring) {
              pushSample(S.particleRenderSink, ms);
              S.particleRenderTotalMs += ms;
              S.particleRenderCalls++;
            }
            return r;
          };
          S.hasParticleRenderWrap = true;
          S.particleRenderOwner = found.label;
        } else S.wrapErrors.push('particle render wrapper: renderParticles owner not found');
      } catch (e) {
        S.wrapErrors.push('particle render wrap: ' + String((e && e.message) || e));
      }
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
        found: !!quality,
        pinned: false,
        tier: null,
        level: null,
        ceiling: null,
        bloomQuality: null,
        bloomFilter: null,
        bloomObject: null,
        datasetTier: null,
        resolution: null,
        rendererResolution: null,
        particlesCap: null,
        numbersCap: null,
        trailCap: null,
        particleBudget: null,
        pixelRatio: null,
        canvasPx: null,
        cssPx: null,
        screen: null,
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
        if (cur) {
          out.particlesCap = cur.particles;
          out.numbersCap = cur.numbers;
          out.trailCap = cur.trail;
        }
      } catch (e) {
        /* recorded as nulls */
      }
      try {
        out.bloomObject = renderer.bloom != null;
      } catch (e) {
        /* noop */
      }
      try {
        const f = renderer.vfxLayer && renderer.vfxLayer.filters;
        out.bloomFilter = !!(f && f.length);
      } catch (e) {
        /* noop */
      }
      try {
        out.datasetTier = document.documentElement.dataset.vkQuality || null;
      } catch (e) {
        /* noop */
      }
      try {
        out.particleBudget = typeof world.getParticleBudget === 'function' ? world.getParticleBudget() : null;
      } catch (e) {
        /* noop */
      }
      try {
        const app = renderer.app,
          cv = app && app.canvas;
        out.canvasPx = cv ? [cv.width, cv.height] : null;
        out.cssPx = cv ? [cv.clientWidth, cv.clientHeight] : null;
        out.pixelRatio = cv && cv.clientWidth ? cv.width / cv.clientWidth : null;
        out.screen = app && app.screen ? [app.screen.width, app.screen.height] : null;
        const pr = app && app.renderer;
        if (pr && typeof pr.resolution === 'number') out.rendererResolution = pr.resolution;
      } catch (e) {
        /* noop */
      }
      return out;
    }
    // Immutable pre-init shim pin: capture once before ANY scene-level runtime
    // override mutates quality.level, so later scenes cannot inherit a prior
    // scene's tier (e.g. mobile-like tier 0 -> gravity-spirit-controlled tier 1
    // -> next scene must restore tier 0). S persists across repeats/scenes.
    if (!S.initialPinCaptured) {
      S.initialPinCaptured = true;
      if (quality && quality.__vkPinned === true && typeof quality.level === 'number') {
        S.initialPinTier = quality.level;
        S.initialPinCeiling = typeof quality.ceiling === 'number' ? quality.ceiling : quality.level;
      }
    }
    const initialPinTier = typeof S.initialPinTier === 'number' ? S.initialPinTier : null;
    const initialPinCeiling = typeof S.initialPinCeiling === 'number' ? S.initialPinCeiling : initialPinTier;
    const baseTier = initialPinTier !== null ? initialPinTier : 1;
    const baseCeiling = initialPinCeiling !== null ? initialPinCeiling : baseTier;
    const sceneTier = typeof sceneCfg.tier === 'number' ? sceneCfg.tier : baseTier;

    // Force Pixi's actual renderer/canvas resolution to match the resolved
    // quality tier (syncQualityTier only changes caps/bloom; it does not resize).
    function applyQualityResolution() {
      try {
        const app = renderer.app;
        const cv = app && app.canvas;
        const hostEl = cv && cv.parentElement;
        const hostW = (hostEl && hostEl.clientWidth) || (typeof window !== 'undefined' ? window.innerWidth : 0);
        const hostH = (hostEl && hostEl.clientHeight) || (typeof window !== 'undefined' ? window.innerHeight : 0);
        const pr = app && app.renderer;
        if (
          pr &&
          typeof pr.resize === 'function' &&
          hostW > 0 &&
          hostH > 0 &&
          quality &&
          typeof quality.resolution === 'number'
        ) {
          pr.resize(hostW, hostH, quality.resolution);
        }
      } catch (e) {
        pageErrors.push('scene resolution apply failed: ' + String((e && e.message) || e));
      }
    }
    if (quality) {
      const shimPinned = quality.__vkPinned === true;
      const restoringInitial = initialPinTier !== null && sceneTier === initialPinTier;
      const targetCeiling = restoringInitial ? baseCeiling : sceneTier;
      const ceilingOk = typeof quality.ceiling !== 'number' || quality.ceiling === targetCeiling;
      if (shimPinned && quality.level === sceneTier && ceilingOk) {
        pinSource =
          initialPinTier !== null && sceneTier !== initialPinTier
            ? 'runtime scene-tier pin (already active tier ' + sceneTier + ')'
            : sceneTier === 0
              ? 'pre-init shim (mobile-like low tier)'
              : 'pre-init shim';
      } else {
        try {
          quality.level = sceneTier;
          quality.ceiling = targetCeiling;
          quality.sample = () => false;
          quality.__vkPinned = true;
          let synced = false;
          try {
            if (typeof renderer.syncQualityTier === 'function') {
              renderer.syncQualityTier(world);
              synced = true;
            }
          } catch (e) {
            pageErrors.push('syncQualityTier failed: ' + String((e && e.message) || e));
          }
          if (!synced) {
            try {
              if (quality.current && typeof world.setParticleBudget === 'function')
                world.setParticleBudget(quality.current.particles);
            } catch (e) {
              pageErrors.push('setParticleBudget fallback failed: ' + String((e && e.message) || e));
            }
          }
          const mode = restoringInitial ? 'restore initial tier ' + sceneTier : 'scene-tier pin';
          pinSource = 'runtime ' + mode + ' (' + (synced ? 'syncQualityTier' : 'setParticleBudget fallback') + ')';
          if (sceneTier === 1 && !shimPinned)
            pageErrors.push('quality tier pin fell back to runtime (pre-init shim missing)');
        } catch (e) {
          pageErrors.push('quality pin failed: ' + String((e && e.message) || e));
        }
      }
      applyQualityResolution();
    }
    const qualityStart = captureQuality();
    // Verify the actual renderer/canvas resolution (not just the mutable
    // quality getter) matches the active scene tier on every scene.
    if (qualityStart.found && typeof qualityStart.resolution === 'number') {
      if (qualityStart.tier !== sceneTier) {
        pageErrors.push(
          'quality tier mismatch scene=' + cfg.scene + ': expected tier ' + sceneTier + ' actual ' + qualityStart.tier,
        );
      }
      if (
        typeof qualityStart.rendererResolution === 'number' &&
        Math.abs(qualityStart.rendererResolution - qualityStart.resolution) > 0.01
      ) {
        pageErrors.push(
          'quality resolution mismatch scene=' +
            cfg.scene +
            ' tier=' +
            sceneTier +
            ': quality.resolution=' +
            qualityStart.resolution +
            ' renderer.resolution=' +
            qualityStart.rendererResolution,
        );
      }
      if (
        typeof qualityStart.pixelRatio === 'number' &&
        Math.abs(qualityStart.pixelRatio - qualityStart.resolution) > 0.02
      ) {
        pageErrors.push(
          'canvas resolution mismatch scene=' +
            cfg.scene +
            ' tier=' +
            sceneTier +
            ': quality.resolution=' +
            qualityStart.resolution +
            ' canvas ratio=' +
            qualityStart.pixelRatio,
        );
      }
    }

    // On low tier 0 (mobile-like), cap top-up particle floors to the tier's
    // achievable decorative ceiling (budget - important reserve) so default
    // scenes like particle-decal-heavy do not chase an impossible 330 floor
    // against a 200 budget (200 - 50 = 150). Desktop tier 1/2 floors unchanged.
    let particleTarget = sceneCfg.particles;
    if (sceneTier === 0 && particleTarget > 0) {
      try {
        let budget = typeof world.getParticleBudget === 'function' ? world.getParticleBudget() : null;
        if (!(budget > 0) && quality && quality.current && typeof quality.current.particles === 'number')
          budget = quality.current.particles;
        if (budget > 0) {
          let reserve = null;
          try {
            if (world.pools && typeof world.pools.getParticleReserve === 'function')
              reserve = world.pools.getParticleReserve();
          } catch (e) {
            /* fallback formula below */
          }
          if (!(typeof reserve === 'number' && reserve >= 0)) {
            reserve = Math.min(96, budget, Math.max(1, Math.floor(budget * 0.25)));
          }
          const decorativeCeiling = Math.max(0, budget - reserve);
          if (particleTarget > decorativeCeiling) particleTarget = decorativeCeiling;
        }
      } catch (e) {
        pageErrors.push('particle target clamp failed: ' + String((e && e.message) || e));
      }
    }
    // Instanced GPU particle activation probe (generic: reads only the two
    // known fields, absent/false on builds without the GPU path). Reported
    // per repeat at scene start and end; the end value is the headline —
    // activation may be lazy, so only the post-run capture proves it ran.
    function captureGpuParticles() {
      let dustGpu = false,
        sparkGpu = false;
      try {
        dustGpu = !!(renderer.vfx && renderer.vfx.dustGpu);
        sparkGpu = !!(renderer.vfx && renderer.vfx.sparkGpu);
      } catch (e) {
        /* absent fields stay false */
      }
      return { dustGpu, sparkGpu, active: !!(renderer.vfx?.dustGpu && renderer.vfx?.sparkGpu) };
    }
    const gpuParticlesStart = captureGpuParticles();

    // ---- deterministic inputs ----
    const realRandom = Math.random;
    const simRng = mulberry32((sceneCfg.seed + cfg.repeat * 7919) >>> 0);
    const benchRng = mulberry32(((sceneCfg.seed ^ 0x9e3779b9) + cfg.repeat * 104729) >>> 0);
    Math.random = simRng; // sim-side randomness (spawns, bursts, crits) becomes reproducible

    let spawnCounter = 0;
    let topupErrors = {
      enemies: null,
      projectiles: null,
      particles: null,
      decals: null,
      numbers: null,
      fields: null,
      gems: null,
      lenses: null,
      statuses: null,
      pickups: null,
    };
    const clampMap = (v, half) => Math.max(-half + 48, Math.min(half - 48, v));

    function topUpEnemies(target) {
      if (!target || topupErrors.enemies) return;
      try {
        const p = world.player,
          halfW = world.map.halfWidth,
          halfH = world.map.halfHeight;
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
      } catch (e) {
        topupErrors.enemies = String((e && e.message) || e);
      }
    }

    function topUpProjectiles(target) {
      if (!target || topupErrors.projectiles) return;
      try {
        const p = world.player,
          prof = world.weapon.projectile,
          stats = world.computedWeaponStats;
        let guard = target * 3 + 16;
        while (world.activeProjectileCount < target && guard-- > 0) {
          const proj = world.acquireProjectile();
          if (!proj) break;
          const ang = benchRng() * Math.PI * 2;
          const px = p.x + (benchRng() - 0.5) * 560;
          const py = p.y + (benchRng() - 0.5) * 560;
          proj.kind = world.weapon.kind;
          proj.x = px;
          proj.y = py;
          proj.z = 8 + benchRng() * 40;
          proj.startX = px;
          proj.startY = py;
          proj.angle = ang;
          proj.baseAngle = ang;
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
          if (proj.tags) {
            proj.tags.length = 0;
            for (let i = 0; i < world.weapon.tags.length; i++) proj.tags.push(world.weapon.tags[i]);
          }
          if (proj.trailX) proj.trailX[0] = px;
          if (proj.trailY) proj.trailY[0] = py;
          proj.trailCount = 1;
        }
      } catch (e) {
        topupErrors.projectiles = String((e && e.message) || e);
      }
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
          world.spawnParticleBurst(
            x,
            y,
            benchRng() * 60,
            22,
            P_COLORS[(benchRng() * P_COLORS.length) | 0],
            20,
            190,
            1,
            4.5,
            0.5,
            1.5,
            300,
            P_KINDS[(benchRng() * P_KINDS.length) | 0],
            benchRng() > 0.35,
          );
        }
      } catch (e) {
        topupErrors.particles = String((e && e.message) || e);
      }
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
          if (kr < 0.45)
            world.spawnParticleBurst(
              x,
              y,
              z,
              count,
              color,
              70,
              280,
              2,
              5,
              0.18,
              0.42,
              120 + benchRng() * 140,
              'spark',
              true,
            );
          else if (kr < 0.7)
            world.spawnParticleBurst(
              x,
              y,
              z,
              count,
              color,
              60,
              240,
              2,
              5.5,
              0.16,
              0.36,
              300 + benchRng() * 120,
              'shard',
              true,
            );
          else if (kr < 0.88)
            world.spawnParticleBurst(
              x,
              y,
              z,
              count,
              color,
              25,
              120,
              2,
              4.5,
              0.18,
              0.45,
              -60 + benchRng() * 220,
              'ember',
              true,
            );
          else
            world.spawnParticleBurst(
              x,
              y,
              z,
              count,
              color,
              35,
              130,
              5,
              11,
              0.3,
              0.55,
              20 + benchRng() * 20,
              'dust',
              false,
            );
        }
      } catch (e) {
        topupErrors.particles = String((e && e.message) || e);
      }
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
          world.spawnDecal(
            x,
            y,
            16 + benchRng() * 30,
            P_COLORS[(benchRng() * P_COLORS.length) | 0],
            D_KINDS[(benchRng() * D_KINDS.length) | 0],
            60,
            0.4,
          );
        }
      } catch (e) {
        topupErrors.decals = String((e && e.message) || e);
      }
    }

    function topUpNumbers(target) {
      if (!target || topupErrors.numbers) return;
      try {
        const p = world.player;
        let guard = target * 2 + 8;
        while (world.activeDamageNumberCount < target && guard-- > 0) {
          world.acquireDamageNumber(
            p.x + (benchRng() - 0.5) * 480,
            p.y + (benchRng() - 0.5) * 480,
            24 + benchRng() * 40,
            Math.round(10 + benchRng() * 900),
            benchRng() > 0.7,
            false,
            false,
            (benchRng() * 3) | 0,
          );
        }
      } catch (e) {
        topupErrors.numbers = String((e && e.message) || e);
      }
    }

    // Live WeaponArts field counts (wells / anchors / charged anchors) for
    // per-frame rows + finalCounts on every scene (0 where the build/combat
    // produces none). Cheap fixed scan of the pooled slots.
    function countFields() {
      const c = { wells: 0, anchors: 0, chargedAnchors: 0 };
      try {
        const fields = world.arts && world.arts.fields;
        if (fields)
          for (let i = 0; i < fields.length; i++) {
            const f = fields[i];
            if (!f || f.life <= 0) continue;
            if (f.kind === 'well') c.wells++;
            else if (f.kind === 'anchor') {
              c.anchors++;
              if (f.charge > 0) c.chargedAnchors++;
            }
          }
      } catch (e) {
        /* absent arts leaves zeros; the pin below records the real error */
      }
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
        if (!fields || !fields.length) {
          topupErrors.fields = 'world.arts.fields missing on this build';
          return;
        }
        const p = world.player;
        const dmg = (world.computedWeaponStats && world.computedWeaponStats.damage) || 10;
        let slot = 0;
        const put = (kind, dx, dy, life, maxLife, power, charge) => {
          const f = fields[slot];
          if (!f) {
            topupErrors.fields = 'field slot ' + slot + ' missing';
            return false;
          }
          if (!('kind' in f) || !('life' in f) || !('maxLife' in f) || !('charge' in f) || !('x' in f) || !('y' in f)) {
            topupErrors.fields = 'field slot shape changed on this build (kind/life/maxLife/charge/x/y missing)';
            return false;
          }
          f.kind = kind;
          f.x = f.u = p.x + dx;
          f.y = f.v = p.y + dy;
          f.life = life;
          f.maxLife = maxLife;
          f.power = power;
          f.charge = charge;
          f.id = slot;
          slot++;
          return true;
        };
        for (const w of sceneCfg.fieldWells || [])
          if (!put('well', w[0], w[1], w[2], sceneCfg.wellMaxLife || 2.6, 0, 0)) return;
        for (const a of sceneCfg.fieldAnchors || [])
          if (!put('anchor', a[0], a[1], a[2], sceneCfg.anchorMaxLife || 5, dmg, a[3] || 0)) return;
        // Clear every remaining slot so stray gameplay-spawned fields (e.g.
        // a Yumi auto-fire arrow expiring into an anchor) cannot drift the
        // pinned counts between builds.
        for (let i = slot; i < fields.length; i++) if (fields[i]) fields[i].life = 0;
      } catch (e) {
        topupErrors.fields = String((e && e.message) || e);
      }
    }

    // Opt-in XP magnet scene: deterministic gems planted inside magnet range
    // around the moving player so LootSystem magnetizes and collects them.
    function topUpGems(target) {
      if (!target || topupErrors.gems) return;
      try {
        const p = world.player;
        const magR = Math.max(80, p.magnetRadius || world.computedWeaponStats.magnetRadius || 130);
        let guard = target * 3 + 16;
        while (world.activeGemCount < target && guard-- > 0) {
          const g = world.acquireGem();
          if (!g) break;
          const ang = benchRng() * Math.PI * 2;
          const minR = Math.max(64, magR * 0.55);
          const maxR = Math.max(minR + 12, magR - 12);
          const r = minR + benchRng() * (maxR - minR);
          g.x = p.x + Math.cos(ang) * r;
          g.y = p.y + Math.sin(ang) * r;
          g.z = 0;
          g.vx = 0;
          g.vy = 0;
          g.vz = 0;
          const val = 1 + ((benchRng() * 3) | 0);
          g.value = val;
          g.tier = val >= 20 ? 3 : val >= 8 ? 2 : val >= 4 ? 1 : 0;
          g.merged = false;
          g.magnetized = false;
          g.bobPhase = benchRng() * Math.PI * 2;
        }
      } catch (e) {
        topupErrors.gems = String((e && e.message) || e);
      }
    }

    // Controlled Kyoka lens pin: rewrites the Prism-Lock lens slots every
    // frame with a fixed player-relative layout (normal, dome, orbit). Slot
    // shape changes fail loudly via topupErrors.lenses and the driver gate.
    function topUpControlledLenses() {
      if (topupErrors.lenses) return;
      try {
        const behavior = world.weaponBehavior;
        const lenses = behavior && behavior.lenses;
        if (!lenses || !lenses.length) {
          topupErrors.lenses = 'world.weaponBehavior.lenses missing on this build';
          return;
        }
        const p = world.player;
        const layout = sceneCfg.lensLayout || [];
        let slot = 0;
        for (const spec of layout) {
          const lens = lenses[slot];
          if (!lens) {
            topupErrors.lenses = 'lens slot ' + slot + ' missing';
            return;
          }
          if (
            !('active' in lens) ||
            !('x' in lens) ||
            !('y' in lens) ||
            !('halfWidth' in lens) ||
            !('life' in lens) ||
            !('maxLife' in lens) ||
            !('nx' in lens) ||
            !('ny' in lens)
          ) {
            topupErrors.lenses =
              'lens slot shape changed on this build (active/x/y/halfWidth/life/maxLife/nx/ny missing)';
            return;
          }
          lens.active = true;
          lens.id = slot;
          lens.x = p.x + spec.dx;
          lens.y = p.y + spec.dy;
          lens.nx = spec.nx;
          lens.ny = spec.ny;
          lens.tx = -spec.ny;
          lens.ty = spec.nx;
          lens.halfWidth = spec.halfWidth;
          lens.life = spec.life;
          lens.maxLife = spec.maxLife;
          lens.flashTimer = 0.12;
          lens.playerCooldown = 0;
          lens.speedBoost = 0.35;
          lens.isDome = !!spec.isDome;
          lens.isOrbit = !!spec.isOrbit;
          if (spec.isOrbit) {
            lens.orbitAngle = spec.orbitAngle ?? 0;
            lens.orbitRadius = spec.orbitRadius ?? 82;
          }
          slot++;
        }
        for (let i = slot; i < lenses.length; i++) {
          const lens = lenses[i];
          if (lens) {
            lens.active = false;
            lens.life = 0;
          }
        }
      } catch (e) {
        topupErrors.lenses = String((e && e.message) || e);
      }
    }

    // High-status pin: re-applies a rich multi-status mix to every living
    // enemy each frame (and pins enemy HP so status ticks stay on-screen).
    function topUpStatuses() {
      if (topupErrors.statuses) return;
      try {
        const hp = sceneCfg.enemyHp > 0 ? sceneCfg.enemyHp : 0;
        for (let i = 0; i < world.activeEnemyCount; i++) {
          const e = world.enemies[i];
          if (!e || e.state !== 'alive') continue;
          if (hp > 0) {
            e.maxHp = hp;
            e.hp = hp;
          }
          e.burnTimer = 4;
          e.burnStacks = 12;
          e.burnDps = 4;
          if (!(e.burnTickTimer > 0)) e.burnTickTimer = 0.5;
          if (e.bleedDurations && e.bleedDurations.length) {
            for (let k = 0; k < e.bleedDurations.length; k++) e.bleedDurations[k] = 4;
            e.bleedStacks = e.bleedDurations.length;
          } else {
            e.bleedStacks = 5;
          }
          e.bleedTimer = 4;
          e.bleedBaseDps = 4;
          e.bleedStackBonus = 0.35;
          if (!(e.bleedTickTimer > 0)) e.bleedTickTimer = 0.5;
          e.slowTimer = 4;
          e.slowStrength = 0.5;
          e.refractTimer = 4;
          e.refractLensCd = 0;
          e.fractureMarks = 10;
          e.fractureTimer = 5;
          e.markedTimer = 4;
          e.markedJumps = 0;
          e.weakenTimer = 4;
          e.weakenStacks = 3;
          e.weakenPower = 3;
          e.vitalityTimer = 4;
          e.pinTimer = 4;
          e.pinStacks = 4;
          e.pinDamage = 4;
          if (e.id % 4 === 0) {
            e.stunTimer = 0.4;
            e.bountyTimer = 4;
          } else {
            e.stunTimer = 0;
            e.bountyTimer = 0;
          }
        }
      } catch (e) {
        topupErrors.statuses = String((e && e.message) || e);
      }
    }

    function countLenses() {
      const c = { lenses: 0, domeLenses: 0, orbitLenses: 0 };
      try {
        const lenses = world.weaponBehavior && world.weaponBehavior.lenses;
        if (lenses)
          for (let i = 0; i < lenses.length; i++) {
            const l = lenses[i];
            if (l && l.active) {
              c.lenses++;
              if (l.isDome) c.domeLenses++;
              if (l.isOrbit) c.orbitLenses++;
            }
          }
      } catch (e) {
        /* absent lenses leave zeros */
      }
      return c;
    }

    function countStatuses() {
      const c = { statusedEnemies: 0, statusFields: 0 };
      try {
        for (let i = 0; i < world.activeEnemyCount; i++) {
          const e = world.enemies[i];
          if (!e || e.state !== 'alive') continue;
          let n = 0;
          if (e.burnTimer > 0) n++;
          if (e.bleedStacks > 0) n++;
          if (e.slowTimer > 0) n++;
          if ((e.refractTimer ?? 0) > 0) n++;
          if ((e.fractureMarks ?? 0) > 0) n++;
          if (e.markedTimer > 0) n++;
          if (e.weakenTimer > 0) n++;
          if (e.vitalityTimer > 0) n++;
          if (e.stunTimer > 0) n++;
          if (e.pinTimer > 0) n++;
          if (e.bountyTimer > 0) n++;
          if (n > 0) c.statusedEnemies++;
          c.statusFields += n;
        }
      } catch (e) {
        /* absent fields leave zeros */
      }
      return c;
    }

    function countAirborne() {
      let n = 0;
      try {
        for (let i = 0; i < world.activeEnemyCount; i++) {
          const e = world.enemies[i];
          if (e && (e.z > 3 || (e.vz || 0) > 0)) n++;
        }
      } catch (e) {
        /* absent fields leave zero */
      }
      return n;
    }

    function countMagnetizedGems() {
      let n = 0;
      try {
        for (let i = 0; i < world.activeGemCount; i++) if (world.xpGems[i] && world.xpGems[i].magnetized) n++;
      } catch (e) {
        /* absent gems leave zero */
      }
      return n;
    }

    function pinPickupScene() {
      if (!sceneCfg.allowGems || topupErrors.pickups) return;
      try {
        const p = world.player;
        if (p) p.xpToNext = Math.max(1e12, p.xpToNext || 0);
      } catch (e) {
        topupErrors.pickups = String((e && e.message) || e);
      }
    }

    function topUpAll() {
      topUpEnemies(sceneCfg.enemies);
      topUpProjectiles(sceneCfg.projectiles);
      if (sceneCfg.controlled) topUpControlledParticles(particleTarget);
      else topUpParticles(particleTarget);
      topUpDecals(sceneCfg.decals);
      topUpNumbers(sceneCfg.numbers);
      if (sceneCfg.controlledFields) topUpControlledFields();
      if (sceneCfg.controlledLenses) topUpControlledLenses();
      if (sceneCfg.pinStatuses) topUpStatuses();
      if (sceneCfg.gems) topUpGems(sceneCfg.gems);
      pinPickupScene();
    }

    // Scenario-only pickup suppression: XP gems / blood orbs / chests are
    // removed before they can level the player, heal, or open chest/hit-stop
    // phase gates that would freeze fixed sim steps. Build/progression from
    // kills still happens for combat load; pickups simply never land.
    let pickupClearError = null;
    function clearPickups(keepGems = false) {
      let n = 0;
      try {
        if (!keepGems)
          while (world.activeGemCount > 0) {
            world.releaseGem(world.activeGemCount - 1);
            n++;
          }
        while (world.activeBloodOrbCount > 0) {
          world.releaseBloodOrb(world.activeBloodOrbCount - 1);
          n++;
        }
        while (world.activeChestCount > 0) {
          world.releaseChest(world.activeChestCount - 1);
          n++;
        }
      } catch (e) {
        if (!pickupClearError) pickupClearError = String((e && e.message) || e);
      }
      return n;
    }

    // ---- scene setup (also reused for a warmup-only GAME_OVER restart) ----
    const applied = { mutations: {}, items: {} };
    function setupScene() {
      game.startGame(sceneCfg.character, undefined, sceneCfg.seed);
      try {
        game.waves.update = () => {};
      } catch (e) {
        /* wave spawns frozen for pinned workload */
      }
      try {
        world.hitStopTimer = 0;
      } catch (e) {
        /* noop */
      }
      if (sceneCfg.build) {
        for (const id of sceneCfg.build.mutations) {
          try {
            world.addMutation(id);
          } catch (e) {
            pageErrors.push('addMutation ' + id + ': ' + String((e && e.message) || e));
          }
        }
        for (const id of sceneCfg.build.items) {
          try {
            world.addItem(id);
          } catch (e) {
            pageErrors.push('addItem ' + id + ': ' + String((e && e.message) || e));
          }
        }
        for (const id of sceneCfg.build.mutations) applied.mutations[id] = world.getMutationStacks(id);
        for (const id of sceneCfg.build.items) applied.items[id] = world.getItemStacks(id);
      }
      clearPickups(!!sceneCfg.allowGems);
      topUpAll();
    }
    setupScene();

    // ---- measurement loop (own rAF runs right after the game's frame) ----
    function resetParticleTiming() {
      if (!S.particleUpdateSink) return;
      S.particleUpdateSink.n = 0;
      S.particleRenderSink.n = 0;
      S.particleUpdateTotalMs = 0;
      S.particleRenderTotalMs = 0;
      S.particleUpdateCalls = 0;
      S.particleRenderCalls = 0;
    }
    S.simSamples.length = 0;
    S.renderSamples.length = 0;
    S.prepSamples.length = 0;
    S.submitSamples.length = 0;
    resetParticleTiming();
    S.measuring = false;
    const rows = [];
    let prevRc = 0,
      prevSub = 0;
    let frameIdx = 0,
      warmSteps = 0,
      measSteps = 0,
      autoPicks = 0,
      autoSkillCloses = 0,
      abilityUses = 0,
      lastAbilityStep = -1;
    let pickupsCleared = 0,
      warmupRestarts = 0;
    let zeroStepFrames = 0;
    let lastTs = null,
      done = false;
    const startedAt = performance.now();

    const result = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        done = true;
        reject(new Error('scene timeout after ' + cfg.timeoutMs + 'ms (scene=' + cfg.scene + ')'));
      }, cfg.timeoutMs);
      function finish() {
        done = true;
        clearTimeout(timer);
        // Freshest possible pin for finalCounts + the driver's repeat-0
        // screenshot (captured right after this resolves): controlled
        // fields restart at their pinned life/charge this frame.
        if (sceneCfg.controlledFields) topUpControlledFields();
        if (sceneCfg.controlledLenses) topUpControlledLenses();
        if (sceneCfg.pinStatuses) topUpStatuses();
        const finFields = countFields();
        const finalCounts = {
          enemies: world.activeEnemyCount,
          projectiles: world.activeProjectileCount,
          particles: world.activeParticleCount,
          decals: world.activeDecalCount,
          numbers: world.activeDamageNumberCount,
          gems: world.activeGemCount,
          wells: finFields.wells,
          anchors: finFields.anchors,
          chargedAnchors: finFields.chargedAnchors,
        };
        if (sceneCfg.controlledLenses) Object.assign(finalCounts, countLenses());
        if (sceneCfg.trackStatuses || sceneCfg.controlledStatuses) Object.assign(finalCounts, countStatuses());
        if (sceneCfg.trackAirborne) finalCounts.airborne = countAirborne();
        if (sceneCfg.allowGems) finalCounts.magnetizedGems = countMagnetizedGems();
        resolve({
          rows,
          simSamples: S.simSamples.slice(),
          renderSamples: S.renderSamples.slice(),
          prepSamples: S.prepSamples.slice(),
          submitSamples: S.submitSamples.slice(),
          particleUpdateSamples: S.particleUpdateSink
            ? Array.from(S.particleUpdateSink.buf.subarray(0, S.particleUpdateSink.n))
            : [],
          particleRenderSamples: S.particleRenderSink
            ? Array.from(S.particleRenderSink.buf.subarray(0, S.particleRenderSink.n))
            : [],
          particleUpdateTotalMs: S.particleUpdateTotalMs || 0,
          particleRenderTotalMs: S.particleRenderTotalMs || 0,
          particleTiming: {
            updateWrapFound: !!S.hasParticleUpdateWrap,
            renderWrapFound: !!S.hasParticleRenderWrap,
            updateOwner: S.particleUpdateOwner || null,
            renderOwner: S.particleRenderOwner || null,
            updateCalls: S.particleUpdateCalls || 0,
            renderCalls: S.particleRenderCalls || 0,
          },
          counters: {
            renderCalls: S.renderCalls,
            submissions: S.submissions,
            measFrames: S.measFrames,
            hasPixiRenderWrap: S.hasPixiRenderWrap,
            wrapErrors: S.wrapErrors,
            particleUpdateCalls: S.particleUpdateCalls || 0,
            particleRenderCalls: S.particleRenderCalls || 0,
          },
          autoPicks,
          autoSkillCloses,
          abilityUses,
          pickupsCleared,
          warmupRestarts,
          pickupClearError,
          kills: world.kills,
          elapsedSeconds: world.elapsedSeconds,
          phase: world.phase,
          xpGained: sceneCfg.allowGems && world.player ? world.player.xp || 0 : null,
          finalCounts,
        });
      }
      function onFrame(ts) {
        if (done) return;
        const delta = lastTs === null ? 0 : ts - lastTs;
        lastTs = ts;

        // Deterministic movement: slowly rotating touch vector, clamped at map edge.
        const a = frameIdx * 0.013;
        let mx = Math.cos(a) * 0.9,
          my = Math.sin(a) * 0.9;
        const halfW = world.map.halfWidth,
          halfH = world.map.halfHeight;
        if (world.player.x > halfW - 220) mx = -Math.abs(mx);
        if (world.player.x < -halfW + 220) mx = Math.abs(mx);
        if (world.player.y > halfH - 220) my = -Math.abs(my);
        if (world.player.y < -halfH + 220) my = Math.abs(my);
        if (sceneCfg.still) {
          mx = 0;
          my = 0;
        } // controlled-fields scenes hold position for a stable screenshot framing
        try {
          game.setTouchMoveVector(mx, my);
        } catch (e) {
          /* touch vector optional */
        }

        // Keep the run alive and in PLAYING without letting modals shrink the workload.
        if (world.phase === 'LEVEL_UP' || world.phase === 'CHEST') {
          const ch = world.pendingChoices && world.pendingChoices[0];
          if (ch) {
            try {
              game.pickUpgrade(ch.id);
              autoPicks++;
            } catch (e) {
              pageErrors.push('autoPick: ' + String((e && e.message) || e));
            }
          }
        }
        // Skill-point gate can auto-open SKILL_TREE on level-ups in dense
        // scenes; zero the unspent point (deterministic on both versions) and
        // close the overlay so simulation steps keep flowing.
        if (world.phase === 'SKILL_TREE') {
          world.player.skillPoints = 0;
          autoSkillCloses++;
          try {
            game.toggleSkillTree();
          } catch (e) {
            pageErrors.push('skillTreeClose: ' + String((e && e.message) || e));
          }
        }
        if (world.phase === 'CHARACTER_SHEET') {
          world.player.skillPoints = 0;
          autoSkillCloses++;
          try {
            game.toggleCharacterSheet();
          } catch (e) {
            pageErrors.push('sheetClose: ' + String((e && e.message) || e));
          }
        }
        if (world.phase === 'PAUSED') {
          try {
            game.togglePause();
          } catch (e) {
            /* noop */
          }
        }
        if (world.phase === 'CHEST_OPENING' && frameIdx % 30 === 0) {
          try {
            game.triggerAbility(0);
          } catch (e) {
            /* hurry cinematic */
          }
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
        try {
          world.hitStopTimer = 0;
        } catch (e) {
          /* noop */
        }
        pickupsCleared += clearPickups(!!sceneCfg.allowGems);
        if (world.player.maxHp > 0 && world.player.hp < world.player.maxHp) world.player.hp = world.player.maxHp;
        world.player.invulnTimer = 1;

        if (
          sceneCfg.abilityEverySteps > 0 &&
          measSteps > 0 &&
          measSteps % sceneCfg.abilityEverySteps === 0 &&
          lastAbilityStep !== measSteps
        ) {
          lastAbilityStep = measSteps;
          const slot = sceneCfg.abilitySlot === 0 ? 0 : 1;
          try {
            if (sceneCfg.freeAbilityReady && world.player.abilities && world.player.abilities[slot]) {
              const ab = world.player.abilities[slot];
              if (typeof ab.maxCharges === 'number') ab.charges = Math.max(1, ab.maxCharges);
              ab.cooldownLeft = 0;
            }
            game.triggerAbility(slot);
            abilityUses++;
          } catch (e) {
            pageErrors.push('ability: ' + String((e && e.message) || e));
          }
        }

        topUpAll();

        // Fallback when stepSimulation cannot be wrapped (renamed in a future
        // bundle): count rAF frames as steps so the scene still completes;
        // sim samples stay empty and the driver warns about it.
        const steps = S.hasStep ? S.curSteps : 1,
          simMs = S.curSimMs;
        S.curSteps = 0;
        S.curSimMs = 0;
        // Dead-loop guard: if the game's own RAF died (e.g. renderer threw),
        // sim steps stop forever — fail fast instead of hanging to timeout.
        if (steps === 0) {
          if (++zeroStepFrames > 180) {
            done = true;
            clearTimeout(timer);
            let diag = 'phase=?';
            try {
              diag =
                'phase=' +
                world.phase +
                ' hp=' +
                world.player.hp +
                '/' +
                world.player.maxHp +
                ' deathTimer=' +
                world.playerDeathTimer +
                ' elapsed=' +
                world.elapsedSeconds.toFixed(1) +
                ' enemies=' +
                world.activeEnemyCount +
                ' pendingChoices=' +
                (world.pendingChoices ? world.pendingChoices.length : '?');
            } catch (e) {
              diag = 'diag failed: ' + String((e && e.message) || e);
            }
            reject(
              new Error(
                'simulation not advancing: 0 steps for 180 frames (' +
                  diag +
                  '; pageErrors=' +
                  pageErrors.slice(0, 3).join(' | ') +
                  ')',
              ),
            );
            return;
          }
        } else zeroStepFrames = 0;

        if (!S.measuring) {
          warmSteps += steps;
          if (warmSteps >= cfg.warmupSteps) {
            S.measuring = true;
            S.simSamples.length = 0;
            S.renderSamples.length = 0;
            S.prepSamples.length = 0;
            S.submitSamples.length = 0;
            resetParticleTiming();
            S.renderCalls = 0;
            S.submissions = 0;
            S.measFrames = 0;
            prevRc = 0;
            prevSub = 0;
            rows.length = 0;
            measSteps = 0;
          }
        } else {
          measSteps += steps;
          S.measFrames++;
          const rc = S.renderCalls - prevRc,
            sub = S.submissions - prevSub;
          prevRc = S.renderCalls;
          prevSub = S.submissions;
          if (delta > 0) {
            const fc = countFields();
            const row = {
              d: delta,
              sim: simMs,
              render: S.lastRenderMs,
              prep: S.lastPrepMs,
              steps,
              rc,
              sub,
              e: world.activeEnemyCount,
              p: world.activeProjectileCount,
              pt: world.activeParticleCount,
              dec: world.activeDecalCount,
              num: world.activeDamageNumberCount,
              gems: world.activeGemCount,
              fw: fc.wells,
              fa: fc.anchors,
              fc: fc.chargedAnchors,
            };
            if (sceneCfg.controlledLenses) {
              const lc = countLenses();
              row.ln = lc.lenses;
              row.ld = lc.domeLenses;
              row.lo = lc.orbitLenses;
            }
            if (sceneCfg.trackStatuses || sceneCfg.controlledStatuses) {
              const sc = countStatuses();
              row.st = sc.statusedEnemies;
              row.sf = sc.statusFields;
            }
            if (sceneCfg.trackAirborne) row.air = countAirborne();
            if (sceneCfg.allowGems) row.gm = countMagnetizedGems();
            rows.push(row);
          }
          if (measSteps >= cfg.measureSteps) {
            finish();
            return;
          }
        }
        frameIdx++;
        requestAnimationFrame(onFrame);
      }
      requestAnimationFrame(onFrame);
    })
      .catch((e) => {
        done = true;
        throw e;
      })
      .finally(() => {
        S.measuring = false;
        Math.random = realRandom;
        window.removeEventListener('error', onErr);
        try {
          game.setTouchMoveVector(0, 0);
        } catch (e) {
          /* noop */
        }
      });

    result.qualityPinSource = pinSource;
    result.quality = { pinSource, start: qualityStart, end: captureQuality() };
    result.gpuParticles = { start: gpuParticlesStart, end: captureGpuParticles() };
    result.gpuParticlesActive = !!result.gpuParticles.end.active;
    result.scene = cfg.scene;
    result.repeat = cfg.repeat;
    result.targets = {
      enemies: sceneCfg.enemies,
      projectiles: sceneCfg.projectiles,
      particles: particleTarget,
      particlesConfigured: sceneCfg.particles,
      decals: sceneCfg.decals,
      numbers: sceneCfg.numbers,
      gems: sceneCfg.gems || 0,
      tier: sceneTier,
      controlled: !!sceneCfg.controlled,
      wells: (sceneCfg.fieldWells || []).length,
      anchors: (sceneCfg.fieldAnchors || []).length,
      chargedAnchors: (sceneCfg.fieldAnchors || []).filter((a) => a[3] > 0).length,
      controlledFields: !!sceneCfg.controlledFields,
      lenses: (sceneCfg.lensLayout || []).length,
      controlledLenses: !!sceneCfg.controlledLenses,
      allowGems: !!sceneCfg.allowGems,
      pinStatuses: !!sceneCfg.pinStatuses,
      controlledStatuses: !!sceneCfg.controlledStatuses,
      enemyHp: sceneCfg.enemyHp || null,
      trackAirborne: !!sceneCfg.trackAirborne,
    };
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
    } catch (e) {
      /* optional */
    }
    return result;
  })();
}
