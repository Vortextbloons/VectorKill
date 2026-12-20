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
  // Fixed-input particle load: 330 active particles on BOTH versions, under
  // the tier-1 balanced budget (450; decorative admission ceiling 450-96=354
  // on the budgeted build) and numbers under the tier-1 draw cap (70), so this
  // scene is satisfiable identically on both versions.
  'particle-decal-heavy': {
    character: 'kensei', seed: 0x4004, enemies: 70, projectiles: 0, particles: 330, decals: 96, numbers: 60,
    build: STRESS_BUILD, abilityEverySteps: 240,
  },
  // OPT-IN ONLY (not in the default scene set): unbounded pool saturation.
  // 850 particles exceeds the balanced 450 budget, so baseline (900 pool)
  // admits them while the budgeted build caps admission — this measures
  // saturation behaviour, it is NOT a fixed-input comparison.
  //   node scripts/bench/bench.mjs --scenes particle-stress-unbounded
  'particle-stress-unbounded': {
    character: 'kensei', seed: 0x5005, enemies: 70, projectiles: 0, particles: 850, decals: 96, numbers: 60,
    build: STRESS_BUILD, abilityEverySteps: 240,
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
    // Baseline: Pixi autoStart ticker submits on its own RAF; submission time
    //   accumulated during Renderer.render is 0, so prep == render total.
    // Current:  autoStart off; Renderer.render ends with this.app.render(), whose
    //   duration is captured by the Pixi-renderer wrapper during the same call.
    let S = window.__vkState;
    if (!S) {
      S = window.__vkState = {
        installed: false, measuring: false, wrapErrors: [],
        simSamples: [], renderSamples: [], prepSamples: [], submitSamples: [],
        curSteps: 0, curSimMs: 0, lastRenderMs: 0, lastPrepMs: 0,
        renderCalls: 0, submissions: 0, measFrames: 0, submitAccum: 0,
        hasStep: typeof game.stepSimulation === 'function',
        hasPixiRenderWrap: false,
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
      // app.render is bypassed by the baseline autoStart ticker. Both paths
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
    if (quality) {
      if (quality.__vkPinned === true) {
        pinSource = 'pre-init shim';
      } else {
        try {
          quality.level = 1; quality.ceiling = 1;
          quality.sample = () => false;
          quality.__vkPinned = true;
          pinSource = 'runtime-fallback (after init - bloom/resolution may NOT match; see verification)';
          pageErrors.push('quality tier pin fell back to runtime (pre-init shim missing)');
        } catch (e) { pageErrors.push('quality pin failed: ' + String(e && e.message || e)); }
      }
    }
    const qualityStart = captureQuality();

    // ---- deterministic inputs ----
    const realRandom = Math.random;
    const simRng = mulberry32((sceneCfg.seed + cfg.repeat * 7919) >>> 0);
    const benchRng = mulberry32(((sceneCfg.seed ^ 0x9e3779b9) + cfg.repeat * 104729) >>> 0);
    Math.random = simRng; // sim-side randomness (spawns, bursts, crits) becomes reproducible

    let spawnCounter = 0;
    let topupErrors = { enemies: null, projectiles: null, particles: null, decals: null, numbers: null };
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

    function topUpAll() {
      topUpEnemies(sceneCfg.enemies);
      topUpProjectiles(sceneCfg.projectiles);
      topUpParticles(sceneCfg.particles);
      topUpDecals(sceneCfg.decals);
      topUpNumbers(sceneCfg.numbers);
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
    S.simSamples.length = 0; S.renderSamples.length = 0; S.prepSamples.length = 0; S.submitSamples.length = 0;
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
        resolve({
          rows,
          simSamples: S.simSamples.slice(),
          renderSamples: S.renderSamples.slice(),
          prepSamples: S.prepSamples.slice(),
          submitSamples: S.submitSamples.slice(),
          counters: {
            renderCalls: S.renderCalls, submissions: S.submissions,
            measFrames: S.measFrames, hasPixiRenderWrap: S.hasPixiRenderWrap, wrapErrors: S.wrapErrors,
          },
          autoPicks, autoSkillCloses, abilityUses, pickupsCleared, warmupRestarts,
          pickupClearError,
          kills: world.kills, elapsedSeconds: world.elapsedSeconds,
          phase: world.phase,
          finalCounts: {
            enemies: world.activeEnemyCount, projectiles: world.activeProjectileCount,
            particles: world.activeParticleCount, decals: world.activeDecalCount,
            numbers: world.activeDamageNumberCount, gems: world.activeGemCount,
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
            rows.push({
              d: delta, sim: simMs, render: S.lastRenderMs, prep: S.lastPrepMs, steps, rc, sub,
              e: world.activeEnemyCount, p: world.activeProjectileCount,
              pt: world.activeParticleCount, dec: world.activeDecalCount,
              num: world.activeDamageNumberCount, gems: world.activeGemCount,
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
    result.scene = cfg.scene;
    result.repeat = cfg.repeat;
    result.targets = { enemies: sceneCfg.enemies, projectiles: sceneCfg.projectiles, particles: sceneCfg.particles, decals: sceneCfg.decals, numbers: sceneCfg.numbers };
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
