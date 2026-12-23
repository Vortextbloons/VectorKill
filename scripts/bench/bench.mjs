#!/usr/bin/env node
// VectorKill reproducible performance benchmark: baseline git ref vs working tree.
//
// METHOD (never touches the checkout under test):
//   1. `git archive <baseline>` is extracted into a TEMP scratch dir.
//   2. The working tree is copied (excluding .git/node_modules/dist) into TEMP.
//   3. Each TEMP copy gets ONE harness-only shim in src/App.svelte that exposes
//      window.__vkBench = { game, renderer, getEnemyArchetype } plus a
//      deterministic in-page scene driver (pageProgram.mjs, injected via CDP).
//      The real working tree is never patched, reset, or built in place.
//   4. Each copy is built with `vite build` (production bundle), served over
//      localhost, and driven in headless Chrome (real GPU via ANGLE by default)
//      through the DevTools Protocol — no extra dependencies required.
//   5. Scenes pin their workload (enemy/projectile/particle/decal top-up each
//      frame from a seeded RNG, wave director frozen, RenderQuality forced to
//      tier 1 BEFORE init with sample() disabled) and measure fixed SIMULATION
//      steps, separating sim / scene-prep / Pixi submission timings:
//      warm early game, dense late game, projectile-heavy, particle/decal-heavy.
//      Opt-in controlled scenes (particle-only-balanced @ tier 1, 340 live;
//      particle-only-high @ tier 2, 800 live) additionally time
//      updateParticlesAndEffects / VfxRenderer.renderParticles per call.
//      Opt-in Gravity Well / Spirit Loom art scenes (gravity-spirit-
//      controlled: 12 pinned wells + 16 pinned anchors incl. 7 charged;
//      yumi-spirit-live: live 220-enemy Yumi field build) report live
//      WeaponArts field counts per repeat (meanCounts wells/anchors/
//      chargedAnchors); the controlled scene gates on them (see README).
//
// Usage:
//   node scripts/bench/bench.mjs [--baseline <sha>] [--variants both|baseline|current]
//     [--scenes warm-early,dense-late,...] [--repeats 2] [--measure-steps 480]
//     [--warmup-steps 120] [--gpu hardware|swiftshader] [--chrome <path-or-name>]
//     [--mobile-like] [--out <dir>] [--scratch <dir>] [--keep-scratch]
//     [--require-gpu-particles] [--cpu-profile]
//   --require-gpu-particles: exit 1 unless the current variant actually
//     activated instanced GPU particles (vfx dustGpu && sparkGpu) at runtime.
//   --mobile-like: force coarse-pointer emulation + low RenderQuality tier 0
//     pre-init on both variants (and coarse matchMedia in the page).
//   --cpu-profile: capture a CDP V8 CPU profile for repeat 0 of each scene
//     into <out>/profiles/<variant>-<scene>.cpuprofile (open in Chrome DevTools).
//   Env: VK_CHROME=<path to chrome.exe/msedge.exe>
//
// Exit code: 0 if every requested variant/scene ran with no page errors, else 1.
// Results: summary.json + summary.md under --out (default scripts/bench/results/<timestamp>/).
// Requires Node >= 22 (global WebSocket) and git in PATH. See README.md in this folder.

import { spawn, spawnSync } from 'node:child_process';
import {
  cpSync,
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer, get as httpGet } from 'node:http';
import { tmpdir, platform, cpus, totalmem } from 'node:os';
import { basename, dirname, join, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { probeGpu, runBenchScene, SCENES } from './pageProgram.mjs';

const BASELINE_DEFAULT = '6858b757b7844340460cca91e936f567512b89c1';
const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, '..', '..');

// ---------------------------------------------------------------- args
function parseArgs(argv) {
  const o = {
    baseline: BASELINE_DEFAULT,
    variants: 'both',
    // Default = fixed-input comparable scenes only; particle-stress-unbounded is opt-in.
    scenes: ['warm-early', 'dense-late', 'projectile-heavy', 'particle-decal-heavy'],
    repeats: 2,
    measureSteps: 480,
    warmupSteps: 120,
    gpu: 'hardware',
    chrome: process.env.VK_CHROME || null,
    out: null,
    scratch: null,
    keepScratch: false,
    requireGpuParticles: false,
    mobileLike: false,
    cpuProfile: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const eq = a.indexOf('=');
    const key = eq > 0 ? a.slice(0, eq) : a;
    const val = () => (eq > 0 ? a.slice(eq + 1) : argv[++i]);
    switch (key) {
      case '--baseline':
        o.baseline = val();
        break;
      case '--variants':
        o.variants = val();
        break;
      case '--scenes':
        o.scenes = val()
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        break;
      case '--repeats':
        o.repeats = parseInt(val(), 10);
        break;
      case '--measure-steps':
        o.measureSteps = parseInt(val(), 10);
        break;
      case '--warmup-steps':
        o.warmupSteps = parseInt(val(), 10);
        break;
      case '--gpu':
        o.gpu = val();
        break;
      case '--chrome':
        o.chrome = val();
        break;
      case '--out':
        o.out = val();
        break;
      case '--scratch':
        o.scratch = val();
        break;
      case '--keep-scratch':
        o.keepScratch = true;
        break;
      case '--require-gpu-particles':
        o.requireGpuParticles = true;
        break;
      case '--mobile-like':
        o.mobileLike = true;
        break;
      case '--cpu-profile':
        o.cpuProfile = true;
        break;
      case '-h':
      case '--help':
        console.log(
          readFileSync(fileURLToPath(import.meta.url), 'utf8')
            .split('Usage:')[1]
            .split('Exit code:')[0],
        );
        process.exit(0);
        break;
      default:
        throw new Error('unknown argument: ' + a);
    }
  }
  if (!['both', 'baseline', 'current'].includes(o.variants))
    throw new Error('--variants must be both|baseline|current');
  if (!['hardware', 'swiftshader'].includes(o.gpu)) throw new Error('--gpu must be hardware|swiftshader');
  for (const s of o.scenes)
    if (!SCENES[s]) throw new Error('unknown scene "' + s + '" (known: ' + Object.keys(SCENES).join(', ') + ')');
  if (!(o.repeats >= 1) || !(o.measureSteps >= 30) || !(o.warmupSteps >= 0))
    throw new Error('bad repeats/steps values');
  return o;
}

// ---------------------------------------------------------------- small helpers
const now = () => performance.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256File = (p) => createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 16);

// Content hash over src/** (sorted relpaths+contents) so a results file proves
// exactly which working-tree snapshot was copied, even while other agents edit.
function hashSourceTree() {
  const base = join(repoRoot, 'src');
  const files = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile())
        files.push(
          p
            .slice(base.length + 1)
            .split(sep)
            .join('/'),
        );
    }
  };
  walk(base);
  files.sort();
  const h = createHash('sha256');
  for (const f of files) {
    h.update(f + '\0');
    h.update(readFileSync(join(base, f)));
    h.update('\0');
  }
  return { files: files.length, sha16: h.digest('hex').slice(0, 16) };
}
const tail = (s, n = 4000) => (s && s.length > n ? s.slice(-n) : s || '');

function runFile(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    timeout: opts.timeoutMs || 900000,
    shell: false,
    ...opts,
  });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '', error: r.error ? String(r.error) : null };
}

// pnpm on Windows is a .cmd/.ps1 shim: must go through cmd.exe. All args used
// here are fixed safe tokens (no spaces/globs), so join unquoted — quoting each
// arg breaks cmd parsing and pnpm receives literal quote characters.
function runPnpm(args, cwd, timeoutMs) {
  for (const a of args) if (/[\s"&|<>^]/.test(a)) throw new Error('unsafe pnpm arg: ' + a);
  const cmdLine = ['pnpm', ...args].join(' ');
  const r = spawnSync(
    platform() === 'win32' ? 'cmd.exe' : 'pnpm',
    platform() === 'win32' ? ['/d', '/s', '/c', cmdLine] : args,
    { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: timeoutMs || 900000, shell: false },
  );
  return {
    status: r.status,
    stdout: r.stdout || '',
    stderr: (r.stderr || '') + (r.stdout && r.status !== 0 ? '\n' + r.stdout : ''),
    error: r.error ? String(r.error) : null,
  };
}

function git(args, opts = {}) {
  return runFile('git', args, opts);
}

function stats(arr) {
  if (!arr || arr.length === 0) return null;
  const s = [...arr].sort((a, b) => a - b);
  const sum = s.reduce((a, b) => a + b, 0);
  const mean = sum / s.length;
  const pct = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  let sd = 0;
  for (const v of s) sd += (v - mean) * (v - mean);
  return {
    n: s.length,
    mean,
    median: pct(0.5),
    p95: pct(0.95),
    p99: pct(0.99),
    max: s[s.length - 1],
    min: s[0],
    stdev: Math.sqrt(sd / s.length),
  };
}
const r3 = (v) => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 1000) / 1000);
const statsOut = (st) =>
  st && {
    n: st.n,
    mean: r3(st.mean),
    median: r3(st.median),
    p95: r3(st.p95),
    p99: r3(st.p99),
    max: r3(st.max),
    min: r3(st.min),
    stdev: r3(st.stdev),
  };

function summarizeRepeat(res) {
  const rows = res.rows || [];
  const frameDelta = rows.map((r) => r.d).filter((v) => v > 0);
  // JS per SUBMITTED frame only (rows where Renderer.render actually ran);
  // counting render-skipped ticks as cheap frames would credit throttling as speed.
  const jsPerSubmittedFrame = rows.filter((r) => (r.rc || 0) > 0).map((r) => r.sim + r.render);
  const residual = rows.filter((r) => (r.rc || 0) > 0).map((r) => Math.max(0, r.d - r.sim - r.render));
  const avg = (k) => (rows.length ? rows.reduce((a, r) => a + (r[k] || 0), 0) / rows.length : 0);
  const stepsPerFrame = avg('steps');
  const simSt = stats(res.simSamples),
    renderSt = stats(res.renderSamples),
    frameSt = stats(frameDelta);
  const prepSt = stats(res.prepSamples),
    submitSt = stats(res.submitSamples),
    jsSt = stats(jsPerSubmittedFrame);
  const sum = (a) => (a || []).reduce((x, y) => x + y, 0);
  const simSeconds = (res.simSamples ? res.simSamples.length : 0) / 60;
  // Rate-normalized CPU cost: total JS (sim + scene prep + Pixi submission) per
  // simulated second. Comparable even if submission cadences differ.
  const jsPerSimSecond =
    simSeconds > 0 ? r3((sum(res.simSamples) + sum(res.prepSamples) + sum(res.submitSamples)) / simSeconds) : null;
  // Particle-path timing (updateParticlesAndEffects / renderParticles samples
  // from the page wrappers). Per-sim-second totals use the same simulated-time
  // basis as JS/sim-s, falling back to counted frame steps if step samples
  // are unavailable; null (not 0) when a wrapper was absent/unreachable.
  const pUpdSt = stats(res.particleUpdateSamples),
    pRenSt = stats(res.particleRenderSamples);
  const pt = res.particleTiming || {};
  const pUpdCalls = pt.updateCalls ?? (res.counters || {}).particleUpdateCalls ?? 0;
  const pRenCalls = pt.renderCalls ?? (res.counters || {}).particleRenderCalls ?? 0;
  const measuredSteps = (res.simSamples ? res.simSamples.length : 0) || rows.reduce((a, r) => a + (r.steps || 0), 0);
  const particleSimSeconds = measuredSteps / 60;
  const pCounts = rows.map((r) => r.pt).filter((v) => typeof v === 'number');
  const c = res.counters || {};
  return {
    scene: res.scene,
    repeat: res.repeat,
    simStepMs: statsOut(simSt),
    renderMs: statsOut(renderSt),
    frameDeltaMs: statsOut(frameSt),
    jsPerSubmittedFrameMs: statsOut(jsSt),
    prepMs: statsOut(prepSt),
    submitMs: statsOut(submitSt),
    jsPerSimSecondMs: jsPerSimSecond,
    particleUpdateMs: statsOut(pUpdSt),
    particleRenderMs: statsOut(pRenSt),
    particleUpdateTotalMs: pUpdCalls > 0 ? r3(res.particleUpdateTotalMs || 0) : null,
    particleRenderTotalMs: pRenCalls > 0 ? r3(res.particleRenderTotalMs || 0) : null,
    particleUpdatePerSimSecondMs:
      pUpdCalls > 0 && particleSimSeconds > 0 ? r3((res.particleUpdateTotalMs || 0) / particleSimSeconds) : null,
    particleRenderPerSimSecondMs:
      pRenCalls > 0 && particleSimSeconds > 0 ? r3((res.particleRenderTotalMs || 0) / particleSimSeconds) : null,
    particleTiming: res.particleTiming || null,
    particleCountMin: pCounts.length ? Math.min(...pCounts) : null,
    particleCountMax: pCounts.length ? Math.max(...pCounts) : null,
    residualMsMedian: r3((stats(residual) || {}).median),
    residualMsP95: r3((stats(residual) || {}).p95),
    residualMsP99: r3((stats(residual) || {}).p99),
    stepsPerFrame: r3(stepsPerFrame),
    effectiveFps: frameSt && frameSt.mean > 0 ? r3(1000 / frameSt.mean) : null,
    counters: {
      renderCalls: c.renderCalls ?? null,
      submissions: c.submissions ?? null,
      measFrames: c.measFrames ?? null,
      hasPixiRenderWrap: c.hasPixiRenderWrap ?? null,
      wrapErrors: c.wrapErrors || [],
      submissionsPerRenderCall: c.renderCalls > 0 ? r3(c.submissions / c.renderCalls) : null,
      submissionsPerGameFrame: c.measFrames > 0 ? r3(c.submissions / c.measFrames) : null,
      skippedFrames: c.measFrames !== undefined && c.renderCalls !== undefined ? c.measFrames - c.renderCalls : null,
      skippedPct:
        c.measFrames > 0 && c.renderCalls !== undefined
          ? r3(((c.measFrames - c.renderCalls) / c.measFrames) * 100)
          : null,
    },
    meanCounts: {
      enemies: r3(avg('e')),
      projectiles: r3(avg('p')),
      particles: r3(avg('pt')),
      decals: r3(avg('dec')),
      numbers: r3(avg('num')),
      gems: r3(avg('gems')),
      wells: rows.some((r) => typeof r.fw === 'number') ? r3(avg('fw')) : null,
      anchors: rows.some((r) => typeof r.fa === 'number') ? r3(avg('fa')) : null,
      chargedAnchors: rows.some((r) => typeof r.fc === 'number') ? r3(avg('fc')) : null,
      lenses: rows.some((r) => typeof r.ln === 'number') ? r3(avg('ln')) : null,
      domeLenses: rows.some((r) => typeof r.ld === 'number') ? r3(avg('ld')) : null,
      orbitLenses: rows.some((r) => typeof r.lo === 'number') ? r3(avg('lo')) : null,
      magnetizedGems: rows.some((r) => typeof r.gm === 'number') ? r3(avg('gm')) : null,
      statusedEnemies: rows.some((r) => typeof r.st === 'number') ? r3(avg('st')) : null,
      statusFields: rows.some((r) => typeof r.sf === 'number') ? r3(avg('sf')) : null,
      airborne: rows.some((r) => typeof r.air === 'number') ? r3(avg('air')) : null,
    },
    targets: res.targets,
    finalCounts: res.finalCounts,
    kills: res.kills,
    elapsedSeconds: r3(res.elapsedSeconds),
    wallMs: Math.round(res.wallMs),
    autoPicks: res.autoPicks,
    autoSkillCloses: res.autoSkillCloses ?? null,
    abilityUses: res.abilityUses,
    phase: res.phase,
    xpGained: res.xpGained !== null && res.xpGained !== undefined ? r3(res.xpGained) : null,
    pickupsCleared: res.pickupsCleared ?? null,
    pickupClearError: res.pickupClearError ?? null,
    warmupRestarts: res.warmupRestarts ?? null,
    quality: res.quality,
    qualityPinSource: res.qualityPinSource,
    instrumentedStep: res.instrumentedStep,
    gpuParticles: res.gpuParticles || null,
    gpuParticlesActive: typeof res.gpuParticlesActive === 'boolean' ? res.gpuParticlesActive : null,
    simStepCount: res.simStepCount,
    renderCallCount: res.renderCallCount,
    frames: rows.length,
    topupErrors: res.topupErrors,
    pageErrors: res.pageErrors,
    appliedBuild: res.appliedBuild,
    screen: res.screen,
    canvasPx: res.canvasPx,
  };
}

// ---------------------------------------------------------------- chrome discovery
function findChrome(explicit) {
  const candidates = [];
  if (explicit) candidates.push(explicit);
  if (process.env.VK_CHROME) candidates.push(process.env.VK_CHROME);
  if (platform() === 'win32') {
    for (const base of [
      process.env.ProgramFiles,
      process.env['ProgramFiles(x86)'],
      join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome'),
    ]) {
      if (base) candidates.push(join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    }
    for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)']]) {
      if (base) candidates.push(join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
    }
  } else {
    candidates.push('google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge');
  }
  for (const c of candidates) {
    if (!c) continue;
    if (c.includes('/') || c.includes('\\')) {
      if (existsSync(c)) return c;
    } else {
      const r = runFile(platform() === 'win32' ? 'where' : 'which', [c]);
      if (r.status === 0) return c;
    }
  }
  return null;
}

// Scratch cleanup: fs.rmSync only, on a validated scratch dir that is a direct
// child of os.tmpdir() named vk-bench-* (mkdtempSync output) and a real
// directory (not a symlink). Refuses anything else — never shells out to
// rmdir/rm and never removes user-supplied directories that fail validation.
function removeScratchValidated(dir) {
  try {
    const root = resolve(tmpdir());
    const target = resolve(dir);
    if (dirname(target) !== root) return { ok: false, reason: 'not a direct child of OS temp: ' + target };
    if (!basename(target).startsWith('vk-bench-'))
      return { ok: false, reason: 'unexpected scratch name: ' + basename(target) };
    const st = lstatSync(target);
    if (st.isSymbolicLink() || !st.isDirectory()) return { ok: false, reason: 'scratch is not a real directory' };
    rmSync(target, { recursive: true, force: true });
    return { ok: !existsSync(target), reason: existsSync(target) ? 'still exists after rmSync' : 'removed' };
  } catch (e) {
    return { ok: false, reason: String((e && e.message) || e) };
  }
}

async function freePort() {
  return new Promise((res, rej) => {
    const s = createServer();
    s.on('error', rej);
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => res(p));
    });
  });
}

function httpJson(url) {
  return new Promise((res, rej) => {
    httpGet(url, (r) => {
      let d = '';
      r.on('data', (c) => (d += c));
      r.on('end', () => {
        try {
          res(JSON.parse(d));
        } catch (e) {
          rej(e);
        }
      });
    }).on('error', rej);
  });
}

// ---------------------------------------------------------------- static server
const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
};
function serveDir(dir) {
  return freePort().then(
    (port) =>
      new Promise((res, rej) => {
        const server = createServer(async (req, resp) => {
          try {
            let u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
            if (u === '/') u = '/index.html';
            let file = join(dir, u);
            if (!file.startsWith(dir) || !existsSync(file) || statSync(file).isDirectory())
              file = join(dir, 'index.html');
            resp.writeHead(200, {
              'content-type': MIME[extname(file)] || 'application/octet-stream',
              'cache-control': 'no-store',
            });
            await pipeline(createReadStream(file), resp);
          } catch (e) {
            resp.writeHead(500);
            resp.end(String(e));
          }
        });
        server.on('error', rej);
        server.listen(port, '127.0.0.1', () => res({ port, close: () => new Promise((r) => server.close(r)) }));
      }),
  );
}

// ---------------------------------------------------------------- CDP client (zero deps)
class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.handlers = new Map();
    ws.onmessage = (ev) => {
      let m;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (m.id && this.pending.has(m.id)) {
        const { res, rej } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) rej(new Error(m.error.message || JSON.stringify(m.error)));
        else res(m.result);
      } else if (m.method && this.handlers.has(m.method)) {
        for (const fn of this.handlers.get(m.method)) {
          try {
            fn(m.params);
          } catch {
            /* listener bug */
          }
        }
      }
    };
    ws.onopen = () => {
      if (this._open) this._open();
    };
    ws.onerror = (e) => {
      if (this._err) this._err(new Error('websocket error: ' + (e.message || 'unknown')));
    };
  }
  static connect(url) {
    return new Promise((res, rej) => {
      const ws = new WebSocket(url);
      const c = new Cdp(ws);
      c._open = () => res(c);
      c._err = rej;
      setTimeout(() => rej(new Error('CDP websocket connect timeout')), 15000);
    });
  }
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression, timeoutMs) {
    const call = this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    let timer;
    const timeout = new Promise((_, rej) => {
      timer = setTimeout(() => rej(new Error('Runtime.evaluate timeout after ' + timeoutMs + 'ms')), timeoutMs);
    });
    let r;
    try {
      r = await Promise.race([call, timeout]);
    } finally {
      clearTimeout(timer);
    }
    if (process.env.VK_DEBUG)
      console.log(
        '  [cdp result keys]',
        r ? Object.keys(r).join(',') : 'null',
        'exc=' +
          (r && r.exceptionDetails
            ? String(
                (r.exceptionDetails.exception && r.exceptionDetails.exception.description) ||
                  r.exceptionDetails.text ||
                  '',
              ).split('\n')[0]
            : 'none'),
        'valueType=' + (r && r.result ? r.result.type + '/' + r.result.subtype : '?'),
      );
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      const msg = (d.exception && (d.exception.description || d.exception.value)) || d.text || 'page exception';
      throw new Error(String(msg).split('\n')[0]);
    }
    return r.result ? r.result.value : undefined;
  }
  close() {
    try {
      this.ws.close();
    } catch {
      /* noop */
    }
  }
}

// ---------------------------------------------------------------- variant preparation (TEMP copies only)
function patchAppSvelte(dir, opts = {}) {
  const appFile = join(dir, 'src', 'App.svelte');
  const runtimeFile = join(dir, 'src', 'runtime.ts');
  const anchor = 'const renderer = new Renderer();';
  const lazyRuntime = existsSync(runtimeFile) && readFileSync(runtimeFile, 'utf8').includes(anchor);
  const file = lazyRuntime ? runtimeFile : appFile;
  let src = readFileSync(file, 'utf8');
  if (!src.includes(anchor))
    throw new Error(
      'shim anchor not found in ' + file + ' (App/runtime changed? update scripts/bench/bench.mjs patchAppSvelte)',
    );
  const hasEnemies = existsSync(join(dir, 'src', 'data', 'enemies.ts'));
  if (hasEnemies && !src.includes("from './data/enemies'")) {
    const firstImportEnd = src.indexOf('\n');
    src =
      src.slice(0, firstImportEnd + 1) +
      "import { getEnemyArchetype } from './data/enemies';\n" +
      src.slice(firstImportEnd + 1);
  }
  const expose = hasEnemies
    ? '(window as unknown as { __vkBench?: unknown }).__vkBench = { game, renderer, getEnemyArchetype };'
    : '(window as unknown as { __vkBench?: unknown }).__vkBench = { game, renderer };';
  // Force the SAME quality tier BEFORE Renderer.init() runs, on both versions:
  // tier 1 desktop default (balanced: no bloom, 450 caps), or tier 0 with
  // --mobile-like (low: 0.85 resolution, 200/35 caps, plus coarse pointer).
  // Wrapping quality.init makes the pin survive init() itself (baseline init
  // would otherwise select tier 2 on desktop, creating bloom + 2x resolution).
  const pinTier = opts.mobileLike ? 0 : 1;
  const tierPin = [
    'try { const q = (renderer as unknown as { quality?: { init: (t: boolean) => void; level: number; ceiling: number; sample: (dt: number) => boolean } }).quality;',
    'if (q) { const origInit = q.init.bind(q); q.init = (touch: boolean) => { origInit(touch); q.level = ' +
      pinTier +
      '; q.ceiling = ' +
      pinTier +
      '; }; q.level = ' +
      pinTier +
      '; q.ceiling = ' +
      pinTier +
      '; q.sample = () => false; (q as unknown as { __vkPinned?: boolean }).__vkPinned = true; } } catch { /* quality pin unavailable; page verification will flag it */ }',
  ].join('\n    ');
  src = src.replace(anchor, anchor + '\n    ' + expose + '\n    ' + tierPin);
  writeFileSync(file, src);
  if (lazyRuntime) {
    // Current shell lazy-boots Game/Renderer on first intent; force that boot in
    // the TEMP bench copy so __vkBench appears without a user click.
    let appSrc = readFileSync(appFile, 'utf8');
    const bootMarker = '// __VK_BENCH_BOOT__';
    if (!appSrc.includes(bootMarker))
      throw new Error(
        'bench boot marker not found in ' + appFile + ' (App.svelte changed? update scripts/bench/bench.mjs)',
      );
    appSrc = appSrc.replace(bootMarker, 'void ensureRuntime();');
    writeFileSync(appFile, appSrc);
    src = readFileSync(file, 'utf8');
  }
  return {
    patched: true,
    exposedArchetypes: hasEnemies,
    patchedSha16: createHash('sha256').update(src).digest('hex').slice(0, 16),
  };
}

async function prepareBaseline(scratch, sha) {
  const dir = join(scratch, 'baseline');
  mkdirSync(dir, { recursive: true });
  const tarFile = join(scratch, 'baseline.tar');
  const arch = git(['archive', '--format=tar', '-o', tarFile, sha]);
  if (arch.status !== 0) throw new Error('git archive failed for ' + sha + ': ' + tail(arch.stderr + arch.stdout));
  const untar = runFile('tar', ['-xf', tarFile, '-C', dir]);
  if (untar.status !== 0) throw new Error('tar extract failed: ' + tail(untar.stderr + untar.stdout));
  return dir;
}

function prepareCurrent(scratch) {
  const dir = join(scratch, 'current');
  const excludeTop = new Set(['.git', 'node_modules', 'dist']);
  let files = 0;
  cpSync(repoRoot, dir, {
    recursive: true,
    filter: (src) => {
      const rel = src.slice(repoRoot.length).replace(/^[\\/]/, '');
      const top = rel.split(/[\\/]/)[0];
      if (excludeTop.has(top)) return false;
      if (rel.startsWith(join('scripts', 'bench', 'results'))) return false;
      if (statSync(src).isFile()) files++;
      return true;
    },
  });
  return { dir, files };
}

function installDeps(dir, label) {
  const t0 = now();
  let r = runPnpm(['install', '--frozen-lockfile', '--prefer-offline'], dir, 900000);
  if (r.status === 0) return { method: 'pnpm install --frozen-lockfile --prefer-offline', ms: Math.round(now() - t0) };
  const log = tail(r.stderr + r.stdout);
  // Fallback: junction to the checkout's node_modules iff lockfiles are identical.
  const lock = join(dir, 'pnpm-lock.yaml'),
    repoLock = join(repoRoot, 'pnpm-lock.yaml'),
    repoNm = join(repoRoot, 'node_modules');
  if (
    platform() === 'win32' &&
    existsSync(lock) &&
    existsSync(repoLock) &&
    existsSync(repoNm) &&
    sha256File(lock) === sha256File(repoLock)
  ) {
    const j = runFile('cmd.exe', ['/d', '/c', 'mklink', '/J', join(dir, 'node_modules'), repoNm]);
    if (j.status === 0)
      return {
        method:
          'junction to checkout node_modules (identical lockfile ' + sha256File(lock) + ') after pnpm install failed',
        ms: Math.round(now() - t0),
        installErrorTail: log,
      };
  }
  throw new Error(label + ': dependency install failed.\n' + log);
}

function buildVariant(dir, label) {
  const t0 = now();
  const r = runPnpm(['exec', 'vite', 'build'], dir, 900000);
  if (r.status !== 0) throw new Error(label + ': vite build failed.\n' + tail(r.stdout + r.stderr));
  if (!existsSync(join(dir, 'dist', 'index.html'))) throw new Error(label + ': dist/index.html missing after build');
  return { ms: Math.round(now() - t0), tail: tail(r.stdout, 1200) };
}

// ---------------------------------------------------------------- browser run
async function runVariantInBrowser({
  name,
  distDir,
  chromePath,
  gpu,
  scenes,
  repeats,
  warmupSteps,
  measureSteps,
  scratch,
  outDir,
  mobileLike,
  cpuProfile,
}) {
  const port = await freePort();
  const profile = join(scratch, 'chrome-profile-' + name);
  mkdirSync(profile, { recursive: true });
  const chromeArgs = [
    '--headless=new',
    '--remote-debugging-port=' + port,
    '--remote-debugging-address=127.0.0.1',
    '--user-data-dir=' + profile,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--mute-audio',
    '--window-size=1280,720',
    '--force-device-scale-factor=1',
    '--hide-scrollbars',
    // No frame-rate-limit overrides: headless runs on a 60 Hz virtual vsync so
    // baseline (Pixi ticker) and current (manual app.render, 60 Hz-capped in
    // Game) submit at the same cadence and frames stay comparable.
  ];
  if (gpu === 'swiftshader') chromeArgs.push('--use-angle=swiftshader');
  chromeArgs.push('about:blank');
  const child = spawn(chromePath, chromeArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
  let chromeLog = '';
  child.stdout.on('data', (d) => (chromeLog += d));
  child.stderr.on('data', (d) => (chromeLog += d));

  const killChrome = () => {
    try {
      if (platform() === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
      else child.kill('SIGKILL');
    } catch {
      /* already gone */
    }
  };

  const server = await serveDir(distDir);
  const pageErrors = [];
  let cdp = null;
  try {
    // wait for devtools target list (page target created from about:blank)
    let targets = null;
    for (let i = 0; i < 120; i++) {
      try {
        targets = await httpJson('http://127.0.0.1:' + port + '/json/list');
        if (targets && targets.some((t) => t.type === 'page' && t.webSocketDebuggerUrl)) break;
      } catch {
        /* not up yet */
      }
      if (child.exitCode !== null)
        throw new Error('chrome exited early (code ' + child.exitCode + '): ' + tail(chromeLog, 1500));
      await sleep(250);
    }
    const target = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    if (!target) throw new Error('no page target from chrome: ' + tail(chromeLog, 1500));
    const versionInfo = await httpJson('http://127.0.0.1:' + port + '/json/version').catch(() => ({}));

    cdp = await Cdp.connect(target.webSocketDebuggerUrl);
    cdp.on('Runtime.exceptionThrown', (p) => {
      const d = p.exceptionDetails || {};
      const desc = (d.exception && (d.exception.description || d.exception.value)) || d.text || 'unknown';
      pageErrors.push(
        'exception: ' +
          String(desc).split('\n').slice(0, 3).join(' ') +
          (d.url ? ' @' + d.url + ':' + (d.lineNumber + 1) : ''),
      );
    });
    cdp.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error')
        pageErrors.push(
          'console.error: ' +
            (p.args || [])
              .map((a) => a.value ?? a.description ?? '')
              .join(' ')
              .slice(0, 300),
        );
    });
    cdp.on('Log.entryAdded', (p) => {
      if (p.entry && p.entry.level === 'error') pageErrors.push('log: ' + String(p.entry.text || '').slice(0, 300));
    });

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    if (mobileLike) {
      // Forced coarse-pointer emulation before app scripts evaluate, so
      // Renderer.init sees matchMedia('(pointer: coarse)').matches === true
      // (antialias off + touch quality init) just like a touch device.
      try {
        await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
          source: `(() => {
            const orig = window.matchMedia ? window.matchMedia.bind(window) : null;
            if (!orig) return;
            window.matchMedia = (query) => {
              const q = String(query || '');
              const isCoarse = /\\(\\s*(any-)?pointer\\s*:\\s*coarse\\s*\\)/i.test(q);
              const isFine = /\\(\\s*(any-)?pointer\\s*:\\s*fine\\s*\\)/i.test(q);
              if (!isCoarse && !isFine) return orig(query);
              const list = orig(query);
              try {
                return new Proxy(list, {
                  get(target, prop) {
                    if (prop === 'matches') return isCoarse;
                    const v = target[prop];
                    return typeof v === 'function' ? v.bind(target) : v;
                  },
                });
              } catch (e) { return list; }
            };
          })();`,
        });
      } catch (e) {
        pageErrors.push('mobile-like matchMedia emulation failed: ' + String((e && e.message) || e));
      }
      try {
        await cdp.send('Emulation.setEmulatedMedia', {
          features: [
            { name: 'pointer', value: 'coarse' },
            { name: 'any-pointer', value: 'coarse' },
            { name: 'hover', value: 'none' },
          ],
        });
      } catch {
        /* CSS media override optional; JS matchMedia override above applies */
      }
      try {
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
      } catch {
        /* optional */
      }
    }
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 720,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send('Page.navigate', { url: 'http://127.0.0.1:' + server.port + '/' });

    // wait until the shim + renderer are ready
    const readyOk = (r) => !!(r && r.bench && r.ready);
    let ready = null;
    for (let i = 0; i < 160; i++) {
      ready = await cdp
        .evaluate(
          `(() => { try { const b = window.__vkBench; if (!b) return {bench:false}; const r = b.renderer; let scr = null; try { scr = r.app && r.app.screen ? [r.app.screen.width, r.app.screen.height] : null; } catch (e) { scr = null; } return { bench:true, ready: r.ready === true || !!scr, phase: b.game.world.phase, screen: scr }; } catch (e) { return { bench:false, error: String(e && e.message || e) }; } })()`,
          10000,
        )
        .catch(() => null);
      if (readyOk(ready)) break;
      await sleep(250);
    }
    if (!ready || !ready.bench)
      throw new Error('window.__vkBench never appeared (shim/build problem?) last=' + JSON.stringify(ready));
    if (!ready.ready) throw new Error('renderer never became ready last=' + JSON.stringify(ready));

    const gpuInfo = await cdp.evaluate('(' + probeGpu.toString() + ')()', 15000);
    await cdp.evaluate('window.__vkSceneCatalog = ' + JSON.stringify(SCENES) + '; true', 10000);

    const results = [];
    const shotsDir = join(outDir, 'shots');
    const profilesDir = join(outDir, 'profiles');
    for (const scene of scenes) {
      for (let repeat = 0; repeat < repeats; repeat++) {
        const errBefore = pageErrors.length;
        const cfg = { scene, repeat, warmupSteps, measureSteps, timeoutMs: 240000 };
        const profiling = cpuProfile && repeat === 0;
        try {
          if (profiling) {
            await cdp.send('Profiler.enable');
            await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
            await cdp.send('Profiler.start');
          }
          const raw = await cdp.evaluate(
            '(' + runBenchScene.toString() + ')(' + JSON.stringify(cfg) + ')',
            cfg.timeoutMs + 60000,
          );
          if (profiling) {
            const prof = await cdp.send('Profiler.stop');
            try {
              mkdirSync(profilesDir, { recursive: true });
              const profilePath = join(profilesDir, name + '-' + scene + '.cpuprofile');
              writeFileSync(profilePath, JSON.stringify(prof.profile));
              console.log('  [' + name + '] ' + scene + ' CPU profile -> ' + profilePath);
            } catch (e) {
              console.warn('  [' + name + '] ' + scene + ' CPU profile save failed: ' + String((e && e.message) || e));
            }
            await cdp.send('Profiler.disable').catch(() => {});
          }
          if (process.env.VK_DEBUG)
            console.log(
              '  [debug raw keys]',
              raw && typeof raw === 'object' ? Object.keys(raw).join(',') : typeof raw,
              'rows=' + (raw && raw.rows ? raw.rows.length : '?'),
            );
          if (!raw || typeof raw !== 'object' || !Array.isArray(raw.rows)) {
            throw new Error(
              'invalid scene result from page (typeof=' +
                typeof raw +
                ', keys=' +
                (raw && typeof raw === 'object' ? Object.keys(raw).join(',') : 'n/a') +
                '); pageErrors=' +
                pageErrors.slice(errBefore).join(' | ').slice(0, 400),
            );
          }
          const sum = summarizeRepeat(raw);
          sum.cdpErrorsDuringScene = pageErrors.slice(errBefore);
          results.push(sum);
          console.log(
            '  [' +
              name +
              '] ' +
              scene +
              ' r' +
              repeat +
              ': frameMed=' +
              (sum.frameDeltaMs && sum.frameDeltaMs.median) +
              'ms simMed=' +
              (sum.simStepMs && sum.simStepMs.median) +
              'ms prepMed=' +
              (sum.prepMs && sum.prepMs.median) +
              'ms submitMed=' +
              (sum.submitMs && sum.submitMs.median) +
              'ms js/sim-s=' +
              sum.jsPerSimSecondMs +
              ' sub/render=' +
              (sum.counters && sum.counters.submissionsPerRenderCall) +
              ' gpuParticles=' +
              sum.gpuParticlesActive +
              ' counts=' +
              JSON.stringify(sum.meanCounts) +
              (sum.cdpErrorsDuringScene.length ? ' ERRORS=' + sum.cdpErrorsDuringScene.length : ''),
          );
        } catch (e) {
          results.push({
            scene,
            repeat,
            error: String((e && e.message) || e),
            cdpErrorsDuringScene: pageErrors.slice(errBefore),
          });
          console.log('  [' + name + '] ' + scene + ' r' + repeat + ': FAILED ' + String((e && e.message) || e));
        }
        if (repeat === 0) {
          try {
            mkdirSync(shotsDir, { recursive: true });
            const shot = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
            if (shot && shot.data)
              writeFileSync(join(shotsDir, name + '-' + scene + '.png'), Buffer.from(shot.data, 'base64'));
          } catch {
            /* screenshot optional */
          }
        }
      }
    }
    return {
      chromeVersion: versionInfo.Browser || null,
      userAgent: versionInfo['User-Agent'] || null,
      gpu: gpuInfo,
      pageErrors,
      results,
      readyInfo: ready,
    };
  } finally {
    if (cdp) cdp.close();
    killChrome();
    await server.close().catch(() => {});
  }
}

// ---------------------------------------------------------------- reporting
function aggregateVariant(reps) {
  // reps: summarizeRepeat outputs (may include {error}) grouped by scene
  const byScene = {};
  for (const r of reps) {
    if (!byScene[r.scene]) byScene[r.scene] = { repeats: [], errors: [] };
    if (r.error) byScene[r.scene].errors.push(r.error);
    else byScene[r.scene].repeats.push(r);
  }
  const out = {};
  for (const [scene, g] of Object.entries(byScene)) {
    const medOf = (pick) => {
      const vals = g.repeats.map(pick).filter((v) => v !== null && v !== undefined);
      return vals.length ? r3(stats(vals).median) : null;
    };
    out[scene] = {
      repeatsOk: g.repeats.length,
      errors: g.errors,
      frameMedianMs: medOf((r) => r.frameDeltaMs && r.frameDeltaMs.median),
      frameP95Ms: medOf((r) => r.frameDeltaMs && r.frameDeltaMs.p95),
      frameP99Ms: medOf((r) => r.frameDeltaMs && r.frameDeltaMs.p99),
      simMedianMs: medOf((r) => r.simStepMs && r.simStepMs.median),
      simP95Ms: medOf((r) => r.simStepMs && r.simStepMs.p95),
      simP99Ms: medOf((r) => r.simStepMs && r.simStepMs.p99),
      renderMedianMs: medOf((r) => r.renderMs && r.renderMs.median),
      renderP95Ms: medOf((r) => r.renderMs && r.renderMs.p95),
      renderP99Ms: medOf((r) => r.renderMs && r.renderMs.p99),
      prepMedianMs: medOf((r) => r.prepMs && r.prepMs.median),
      prepP95Ms: medOf((r) => r.prepMs && r.prepMs.p95),
      prepP99Ms: medOf((r) => r.prepMs && r.prepMs.p99),
      submitMedianMs: medOf((r) => r.submitMs && r.submitMs.median),
      submitP95Ms: medOf((r) => r.submitMs && r.submitMs.p95),
      submitP99Ms: medOf((r) => r.submitMs && r.submitMs.p99),
      jsPerSimSecondMs: medOf((r) => r.jsPerSimSecondMs),
      particleUpdateMedianMs: medOf((r) => r.particleUpdateMs && r.particleUpdateMs.median),
      particleUpdateP95Ms: medOf((r) => r.particleUpdateMs && r.particleUpdateMs.p95),
      particleUpdateP99Ms: medOf((r) => r.particleUpdateMs && r.particleUpdateMs.p99),
      particleRenderMedianMs: medOf((r) => r.particleRenderMs && r.particleRenderMs.median),
      particleRenderP95Ms: medOf((r) => r.particleRenderMs && r.particleRenderMs.p95),
      particleRenderP99Ms: medOf((r) => r.particleRenderMs && r.particleRenderMs.p99),
      particleUpdatePerSimSecondMs: medOf((r) => r.particleUpdatePerSimSecondMs),
      particleRenderPerSimSecondMs: medOf((r) => r.particleRenderPerSimSecondMs),
      particleUpdateTotalMs: medOf((r) => r.particleUpdateTotalMs),
      particleRenderTotalMs: medOf((r) => r.particleRenderTotalMs),
      particleCountMin: medOf((r) => r.particleCountMin),
      particleCountMax: medOf((r) => r.particleCountMax),
      particleTiming: g.repeats[0] ? g.repeats[0].particleTiming : null,
      gpuParticles: g.repeats[0] ? g.repeats[0].gpuParticles : null,
      gpuParticlesActive: g.repeats.length ? g.repeats.every((r) => r.gpuParticlesActive === true) : null,
      jsPerFrameMedianMs: medOf((r) => r.jsPerSubmittedFrameMs && r.jsPerSubmittedFrameMs.median),
      jsPerFrameP95Ms: medOf((r) => r.jsPerSubmittedFrameMs && r.jsPerSubmittedFrameMs.p95),
      jsPerFrameP99Ms: medOf((r) => r.jsPerSubmittedFrameMs && r.jsPerSubmittedFrameMs.p99),
      counters: {
        submissionsPerRenderCall: medOf((r) => r.counters && r.counters.submissionsPerRenderCall),
        submissionsPerGameFrame: medOf((r) => r.counters && r.counters.submissionsPerGameFrame),
        skippedPct: medOf((r) => r.counters && r.counters.skippedPct),
        renderCalls: medOf((r) => r.counters && r.counters.renderCalls),
        submissions: medOf((r) => r.counters && r.counters.submissions),
        measFrames: medOf((r) => r.counters && r.counters.measFrames),
      },
      verification: g.repeats[0] ? g.repeats[0].quality : null,
      residualMedianMs: medOf((r) => r.residualMsMedian),
      residualP95Ms: medOf((r) => r.residualMsP95),
      residualP99Ms: medOf((r) => r.residualMsP99),
      effectiveFps: medOf((r) => r.effectiveFps),
      xpGained: medOf((r) => r.xpGained),
      meanCounts: {
        enemies: medOf((r) => r.meanCounts.enemies),
        projectiles: medOf((r) => r.meanCounts.projectiles),
        particles: medOf((r) => r.meanCounts.particles),
        decals: medOf((r) => r.meanCounts.decals),
        numbers: medOf((r) => r.meanCounts.numbers),
        gems: medOf((r) => r.meanCounts.gems),
        wells: medOf((r) => r.meanCounts.wells),
        anchors: medOf((r) => r.meanCounts.anchors),
        chargedAnchors: medOf((r) => r.meanCounts.chargedAnchors),
        lenses: medOf((r) => r.meanCounts.lenses),
        domeLenses: medOf((r) => r.meanCounts.domeLenses),
        orbitLenses: medOf((r) => r.meanCounts.orbitLenses),
        magnetizedGems: medOf((r) => r.meanCounts.magnetizedGems),
        statusedEnemies: medOf((r) => r.meanCounts.statusedEnemies),
        statusFields: medOf((r) => r.meanCounts.statusFields),
        airborne: medOf((r) => r.meanCounts.airborne),
      },
      targets: g.repeats[0] ? g.repeats[0].targets : null,
      quality: g.repeats.map((r) => r.quality),
      topupErrors: g.repeats.map((r) => r.topupErrors),
      killsMedian: medOf((r) => r.kills),
    };
  }
  return out;
}

function pctText(base, cur) {
  // Medians at/below performance.now() granularity can round to exactly
  // 0 ms; printing a percent off a rounded-to-zero median would be
  // misleading, so degrade to n/a and let totals/per-sim-s carry the signal.
  if (
    base === null ||
    base === undefined ||
    cur === null ||
    cur === undefined ||
    !Number.isFinite(base) ||
    !Number.isFinite(cur)
  )
    return 'n/a';
  if (base === 0) return 'n/a (base 0)';
  if (cur === 0) return 'n/a (quantized to 0)';
  return Math.round(((cur - base) / base) * 1000) / 10 + '%';
}

function buildMarkdown(S) {
  const L = [];
  L.push('# VectorKill benchmark — baseline vs working tree');
  L.push('');
  L.push('- Generated: ' + S.generatedAt);
  L.push('- Baseline: `' + S.baseline.sha + '`');
  L.push(
    '- Working tree: HEAD `' +
      S.current.head +
      '`, dirty files at copy time: ' +
      (S.current.dirtyFiles.length ? S.current.dirtyFiles.join(', ') : '(clean)'),
  );
  L.push('- Chrome: ' + (S.chromeVersion || 'unknown') + ' | GPU mode: ' + S.gpuMode);
  if (S.gpu) L.push('- WebGL: ' + JSON.stringify(S.gpu));
  L.push(
    '- Machine: ' +
      S.machine.cpu +
      ' (' +
      S.machine.cpus +
      ' threads), ' +
      S.machine.memGb +
      ' GB RAM, ' +
      S.machine.platform +
      ', Node ' +
      S.machine.node,
  );
  L.push(
    '- Instanced GPU particles active (vfx `dustGpu && sparkGpu` at scene end): ' +
      ['baseline', 'current']
        .map((n) => {
          const v = S.variants[n];
          return n + '=' + (v && !v.error ? String(!!v.gpuParticlesActive) : '?');
        })
        .join(', ') +
      (S.params.requireGpuParticles ? ' (required for current)' : '') +
      '. Per-repeat start/end detail in `gpuParticles` (summary.json); absent/false on builds without the GPU path.',
  );
  L.push(
    '- Viewport: 1280x720 @1x. Warmup ' +
      S.params.warmupSteps +
      ' sim steps, measured ' +
      S.params.measureSteps +
      ' sim steps/scene, repeats ' +
      S.params.repeats +
      '.',
  );
  const pinSummary = S.params.mobileLike
    ? 'tier 0 (low, mobile-like: coarse-pointer + low caps) via the TEMP-copy shim BEFORE Renderer.init by default (sample() disabled), with opt-in controlled scenes able to override at runtime (particle-only-high pins tier 2 via syncQualityTier/budget fallback)'
    : 'tier 1 (balanced) via the TEMP-copy shim BEFORE Renderer.init by default (sample() disabled), with opt-in controlled scenes able to override at runtime (particle-only-high pins tier 2 via syncQualityTier/budget fallback)';
  L.push(
    '- Quality pinned per scene on both versions: ' +
      pinSummary +
      '; verified per repeat below (tier, bloom filter/object, dataset tier, resolution/pixel ratio, particle & number caps, particle budget — see the Pin column).',
  );
  L.push(
    '- Timings are separated into simulation step, scene PREP (Renderer.render minus Pixi submission), and Pixi SUBMISSION (app.render). JS/sim-second normalizes total JS by simulated time so render-skipped frames are never credited as speedups.',
  );
  if (S.params.mobileLike)
    L.push(
      '- Mobile-like mode (`--mobile-like`): forced coarse-pointer emulation (matchMedia pointer:coarse + touch emulation) and pre-init RenderQuality tier 0 (low: 0.85 resolution, 200 particle / 35 number / 3 trail caps, antialias off) on both variants. Scenes with an explicit tier pin (e.g. particle-only-balanced tier 1, particle-only-high tier 2, gravity-spirit-controlled tier 1) still runtime-override that tier; see the Tier/Pin columns for what actually applied.',
    );
  L.push('');
  const wanted = S.params.variants || ['baseline', 'current'];
  L.push('## Headline (median across repeats; Δ = current vs baseline, negative = faster)');
  L.push('');
  L.push(
    '| Scene | Variant | Sim med (ms) | Sim p95 | Prep med (ms) | Prep p95 | Submit med (ms) | Submit p95 | JS/sim-s (ms) | Frame med (ms) | Frame p95 | FPS (eff.) |',
  );
  L.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const scene of S.params.scenes) {
    for (const name of wanted) {
      const v = S.variants[name];
      if (!v || v.error) {
        L.push('| ' + scene + ' | ' + name + ' | FAILED: ' + ((v && v.error) || 'not run') + ' | | | | | | | | | |');
        continue;
      }
      const a = v.aggregate[scene];
      if (!a || !a.repeatsOk) {
        L.push(
          '| ' +
            scene +
            ' | ' +
            name +
            ' | no successful repeat' +
            (a && a.errors.length ? ': ' + a.errors.join('; ') : '') +
            ' | | | | | | | | | |',
        );
        continue;
      }
      L.push(
        [
          '| ' + scene,
          name,
          a.simMedianMs,
          a.simP95Ms,
          a.prepMedianMs,
          a.prepP95Ms,
          a.submitMedianMs,
          a.submitP95Ms,
          a.jsPerSimSecondMs,
          a.frameMedianMs,
          a.frameP95Ms,
          a.effectiveFps + ' |',
        ].join(' | '),
      );
    }
    const b = S.variants.baseline && S.variants.baseline.aggregate && S.variants.baseline.aggregate[scene];
    const c = S.variants.current && S.variants.current.aggregate && S.variants.current.aggregate[scene];
    if (b && c && b.repeatsOk && c.repeatsOk) {
      L.push(
        '| **Δ ' +
          scene +
          '** | current-base | sim ' +
          pctText(b.simMedianMs, c.simMedianMs) +
          ' | | prep ' +
          pctText(b.prepMedianMs, c.prepMedianMs) +
          ' | | submit ' +
          pctText(b.submitMedianMs, c.submitMedianMs) +
          ' | | JS/sim-s ' +
          pctText(b.jsPerSimSecondMs, c.jsPerSimSecondMs) +
          ' | frame ' +
          pctText(b.frameMedianMs, c.frameMedianMs) +
          ' | | |',
      );
    }
  }
  L.push('');
  // p99 tail metrics: per-repeat p99 values are aggregated by taking the
  // median of repeat p99s (same convention as p95 columns above).
  L.push('## Tail metrics (p99, median across repeats; ms per step/call/frame)');
  L.push('');
  L.push(
    '| Scene | Variant | Sim p99 | Prep p99 | Submit p99 | Render p99 | Frame p99 | JS/frame p99 | Residual p99 | Particle update p99 | Particle render p99 |',
  );
  L.push('|---|---|---|---|---|---|---|---|---|---|---|');
  for (const scene of S.params.scenes) {
    for (const name of wanted) {
      const v = S.variants[name];
      const a = v && !v.error && v.aggregate[scene];
      if (!a || !a.repeatsOk) continue;
      L.push(
        [
          '| ' + scene,
          name,
          a.simP99Ms,
          a.prepP99Ms,
          a.submitP99Ms,
          a.renderP99Ms,
          a.frameP99Ms,
          a.jsPerFrameP99Ms,
          a.residualP99Ms,
          a.particleUpdateP99Ms,
          a.particleRenderP99Ms + ' |',
        ].join(' | '),
      );
    }
  }
  L.push('');
  const hasControlled = S.params.scenes.some((scene) =>
    ['baseline', 'current'].some((n) => {
      const a = S.variants[n] && !S.variants[n].error && S.variants[n].aggregate[scene];
      return a && a.targets && a.targets.controlled;
    }),
  );
  if (hasControlled) {
    L.push('## Particle-only controlled scenes (opt-in; decorative bursts pinned under both admission ceilings)');
    L.push('');
    L.push(
      '| Scene | Variant | Target particles | Mean particles | Min particles | Update med (ms) | Update p95 | Update total (ms) | Update ms/sim-s | Render med (ms) | Render p95 | Render total (ms) | Render ms/sim-s | JS/sim-s (ms) |',
    );
    L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const scene of S.params.scenes) {
      for (const name of wanted) {
        const v = S.variants[name];
        const a = v && !v.error && v.aggregate[scene];
        if (!a || !a.repeatsOk || !(a.targets && a.targets.controlled)) continue;
        L.push(
          [
            '| ' + scene,
            name,
            a.targets.particles,
            a.meanCounts.particles,
            a.particleCountMin,
            a.particleUpdateMedianMs,
            a.particleUpdateP95Ms,
            a.particleUpdateTotalMs,
            a.particleUpdatePerSimSecondMs,
            a.particleRenderMedianMs,
            a.particleRenderP95Ms,
            a.particleRenderTotalMs,
            a.particleRenderPerSimSecondMs,
            a.jsPerSimSecondMs + ' |',
          ].join(' | '),
        );
      }
      const b = S.variants.baseline && S.variants.baseline.aggregate && S.variants.baseline.aggregate[scene];
      const c2 = S.variants.current && S.variants.current.aggregate && S.variants.current.aggregate[scene];
      if (b && c2 && b.repeatsOk && c2.repeatsOk && b.targets && b.targets.controlled) {
        L.push(
          '| **Δ ' +
            scene +
            '** | current-base | | | | update ' +
            pctText(b.particleUpdateMedianMs, c2.particleUpdateMedianMs) +
            ' | | | update/sim-s ' +
            pctText(b.particleUpdatePerSimSecondMs, c2.particleUpdatePerSimSecondMs) +
            ' | render ' +
            pctText(b.particleRenderMedianMs, c2.particleRenderMedianMs) +
            ' | | | render/sim-s ' +
            pctText(b.particleRenderPerSimSecondMs, c2.particleRenderPerSimSecondMs) +
            ' | JS/sim-s ' +
            pctText(b.jsPerSimSecondMs, c2.jsPerSimSecondMs) +
            ' |',
        );
      }
    }
    L.push('');
    L.push(
      '- `Update` = `updateParticlesAndEffects` JS per call; `Render` = `VfxRenderer.renderParticles` JS per call (instance wrappers in the page, preallocated sample sinks). Totals and ms/sim-s aggregate the same measured window as JS/sim-s. Per-call medians at/below `performance.now()` granularity can round to exactly 0 ms; those Δ cells read `n/a (quantized to 0)` instead of a misleading percent, and the totals/ms-per-sim-s carry the signal. A null timing means the wrapper could not find the method on that build (see `particleTiming` in summary.json) — e.g. a prototype that replaces renderParticles records wrapFound/renderCalls there instead of a fabricated 0.',
    );
    L.push('');
  }
  L.push('## Tier / workload verification (first repeat, start-of-scene capture)');
  L.push('');
  L.push(
    '| Scene | Variant | Tier | Pin | Bloom (filter/obj/quality) | Pixel ratio | Quality res | Renderer res | Canvas px | Particles cap | Particle budget | Numbers cap | Submissions / render call | Submissions / game frame | Skipped render % |',
  );
  L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const scene of S.params.scenes) {
    for (const name of wanted) {
      const v = S.variants[name];
      const a = v && !v.error && v.aggregate[scene];
      if (!a || !a.repeatsOk || !a.verification) continue;
      const q = a.verification.start || {};
      const bloom = [q.bloomFilter, q.bloomObject, q.bloomQuality]
        .map((x) => (x === null || x === undefined ? '?' : x))
        .join('/');
      L.push(
        [
          '| ' + scene,
          name,
          q.tier,
          a.verification.pinSource || '?',
          bloom,
          q.pixelRatio,
          q.resolution,
          q.rendererResolution,
          (q.canvasPx || []).join('x'),
          q.particlesCap,
          q.particleBudget,
          q.numbersCap,
          a.counters.submissionsPerRenderCall,
          a.counters.submissionsPerGameFrame,
          a.counters.skippedPct + ' |',
        ].join(' | '),
      );
    }
  }
  L.push('');
  L.push('## Workload comparability (mean active counts during measurement)');
  L.push('');
  L.push(
    '| Scene | Variant | Enemies | Projectiles | Particles | Decals | Numbers | Gems | Magnetized gems | Wells | Anchors | Charged anchors | Lenses | Statused enemies | Airborne | Kills med |',
  );
  L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const scene of S.params.scenes) {
    for (const name of ['baseline', 'current']) {
      const v = S.variants[name];
      const a = v && !v.error && v.aggregate[scene];
      if (!a || !a.repeatsOk) continue;
      const m = a.meanCounts;
      L.push(
        [
          '| ' + scene,
          name,
          m.enemies,
          m.projectiles,
          m.particles,
          m.decals,
          m.numbers,
          m.gems,
          m.magnetizedGems,
          m.wells,
          m.anchors,
          m.chargedAnchors,
          m.lenses,
          m.statusedEnemies,
          m.airborne,
          a.killsMedian + ' |',
        ].join(' | '),
      );
    }
  }
  L.push('');
  if (S.warnings.length) {
    L.push('## Warnings');
    L.push('');
    for (const w of S.warnings) L.push('- ' + w);
    L.push('');
  }
  L.push('## Errors');
  L.push('');
  let anyErr = false;
  if (S.fatalError) {
    L.push('- FATAL: ' + S.fatalError.split('\n')[0]);
    anyErr = true;
  }
  for (const name of ['baseline', 'current']) {
    const v = S.variants[name];
    if (!v) continue;
    if (v.error) {
      L.push('- ' + name + ': ' + v.error);
      anyErr = true;
    }
    for (const e of v.pageErrors || []) {
      L.push('- ' + name + ' page: ' + e);
      anyErr = true;
    }
    for (const r of v.repeats || []) {
      if (r.error) {
        L.push('- ' + name + ' ' + r.scene + ' r' + r.repeat + ': ' + r.error);
        anyErr = true;
      }
      for (const e of r.cdpErrorsDuringScene || []) {
        L.push('- ' + name + ' ' + r.scene + ' r' + r.repeat + ' CDP: ' + e);
        anyErr = true;
      }
      for (const e of r.pageErrors || []) {
        L.push('- ' + name + ' ' + r.scene + ' r' + r.repeat + ' page: ' + e);
        anyErr = true;
      }
    }
  }
  if (!anyErr) L.push('- none');
  L.push('');
  L.push('## Interpretation notes');
  L.push('');
  L.push(
    "- `Sim step` = JS inside one fixed 1/60s Game.stepSimulation. `Prep` = Renderer.render JS minus Pixi submission. `Submit` = Pixi stage-submission JS; how submission is scheduled is build-dependent (manual `app.render` at the end of Renderer.render, or a Pixi autoStart ticker on its own RAF) and is recorded per variant in the counters — do not assume a fixed schedule by variant name: post-f67d7b3 builds (including baseline 547f8628) submit manually like current, while only the historic 6858 baseline used the ticker. Read this run's actual schedule from the Submissions columns above. `JS/sim-s` = (sim+prep+submit JS) per simulated second — the rate-normalized headline CPU metric. `Frame` = rAF delta on the 60 Hz virtual vsync. `Residual` = frameDelta − JS on frames that actually rendered (idle/vsync wait + HUD snapshot push + audio drain + sampler overhead).",
  );
  L.push(
    '- Submission accounting: a manual-submission build shows exactly 1.0 submissions per Renderer.render call; a ticker-scheduled build shows ≈1.0 submissions per game frame in aggregate (per-tick phase may give 0/2). Render-skipped game frames (render throttling on builds that have it) are counted separately (`Skipped render %`) and excluded from per-frame JS medians; use JS/sim-s when they occur.',
  );
  L.push(
    '- Actual GPU execution is asynchronous after submission; with a real GPU (see WebGL line) submit medians measure CPU-side submission, and GPU saturation shows up indirectly as frame-delta/residual growth if the pipeline back-pressures. With `--gpu swiftshader` rasterization runs on CPU threads instead — do not compare those numbers against hardware-GPU runs.',
  );
  L.push(
    '- Sim steps are capped at 4/frame by the game, so very slow frames dilate sim time but not measured step cost. Scenes measure a fixed number of sim steps, not wall frames.',
  );
  L.push(
    '- Scenes freeze WaveDirector.update and top entities up to fixed targets every frame from a seeded RNG (Math.random replaced per scene; note newer builds also moved cosmetic jitter to private RNG streams), pin RenderQuality per scene (tier 1 pre-init shim by default with sampler disabled; opt-in particle-only-high overrides to tier 2 at runtime — see the Pin column), auto-pick level-up choices[0], close skill-tree/sheet gates, clear hit-stop every frame, remove XP gems/blood orbs/chests before pickup, and hold invulnerability (all scenario-only) — so sim steps keep flowing and workloads stay comparable even if frame rates differ. Particle-decal-heavy tops particles up to a 330 floor only (burst top-up may overshoot and combat-emitted particles add more; see measured means in the workload table) — it is NOT an exact pin; the controlled particle-only scenes are the exact pins (340 at tier 1, 800 at tier 2 via the runtime override). Particle budgets/caps are whatever the pinned tier sets on each build (verification table, per variant/scene) — never assume a fixed pairing by variant name: 900-vs-450 belonged to the historic 6858-ticker-baseline comparison, whereas post-f67d7b3 baselines run the same budget system as current at the same pinned tier. The opt-in particle-stress-unbounded scene (850) is saturation-only and NOT a fixed-input comparison. Workload count divergence >15% is flagged in Warnings.',
  );
  L.push(
    '- p99 columns are the median of per-repeat p99 samples (same aggregation as p95). p99 is a tail indicator: it is more sensitive to one-off GC/compositor/OS stalls and to performance.now() quantization than medians/p95, and per-call particle p99s can quantize at sub-0.1ms scales; use the totals/ms-per-sim-s and repeat spread alongside it. p99 is reported, never equality-gated.',
  );
  L.push(
    '- Opt-in feature scenarios (not in defaults): `swarm-320` (Kensei, 320-enemy floor), `kyoka-lenses` (Kyoka, 4 pinned Prism lenses: normal/dome/orbit), `raigo-launch` (Raigo launch build, Jet Ram slot 0 re-triggered every 120 measured steps, 180 enemies), `xp-magnet-pickup` (120 gems pinned inside magnet range, xpToNext held high so level-up modals never open), `gravity-well-saturated` (all 128 WeaponArts field slots pinned as wells, 140 enemies), `high-status` (160 high-HP enemies with pinned multi-status overlays/ticks). Scenario-only pins/guards are documented in scripts/bench/README.md; use a HEAD-compatible baseline carrying the feature under test.',
  );
  L.push(
    '- `--mobile-like` forces coarse pointer + tier 0 low quality before init; do not mix with hardware-GPU desktop numbers, and note explicit scene tier pins still override the tier after init.',
  );
  L.push('- Screenshots per scene (first repeat) are in `shots/` next to this file when capture succeeded.');
  L.push('');
  L.push('## Reproduce');
  L.push('');
  L.push('```');
  L.push(S.reproduceCommand);
  L.push('```');
  L.push('');
  return L.join('\n');
}

// ---------------------------------------------------------------- main
async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = resolve(opts.out || join(scriptDir, 'results', stamp));
  mkdirSync(outDir, { recursive: true });
  // Unique scratch via mkdtempSync under OS temp (unless --scratch given;
  // explicit dirs are only ever removed if they pass removeScratchValidated).
  const scratch = opts.scratch ? resolve(opts.scratch) : mkdtempSync(join(tmpdir(), 'vk-bench-'));
  mkdirSync(scratch, { recursive: true });
  console.log(
    'VectorKill bench\n  baseline: ' + opts.baseline + '\n  scratch:  ' + scratch + '\n  out:      ' + outDir,
  );

  const headRes = git(['rev-parse', 'HEAD']);
  const head = headRes.status === 0 ? headRes.stdout.trim() : 'unknown';
  const statusRes = git(['status', '--porcelain=v1']);
  const dirtyFiles =
    statusRes.status === 0
      ? statusRes.stdout
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
  const baseCheck = git(['cat-file', '-e', opts.baseline + '^{commit}']);
  if (baseCheck.status !== 0) throw new Error('baseline ref not found: ' + opts.baseline);

  const chromePath = findChrome(opts.chrome);
  if (!chromePath) throw new Error('no Chrome/Edge found. Install Chrome or pass --chrome <path> / set VK_CHROME.');
  console.log('  chrome:   ' + chromePath);

  const want = opts.variants === 'both' ? ['baseline', 'current'] : [opts.variants];
  const summary = {
    generatedAt: new Date().toISOString(),
    baseline: { sha: opts.baseline },
    current: { head, dirtyFiles, srcHash: hashSourceTree() },
    chromePath,
    chromeVersion: null,
    gpuMode: opts.gpu,
    gpu: null,
    machine: {
      cpu: (cpus()[0] || {}).model || 'unknown',
      cpus: cpus().length,
      memGb: Math.round(totalmem() / 1073741824),
      platform,
      node: process.version,
    },
    params: {
      scenes: opts.scenes,
      repeats: opts.repeats,
      warmupSteps: opts.warmupSteps,
      measureSteps: opts.measureSteps,
      variants: opts.variants === 'both' ? ['baseline', 'current'] : [opts.variants],
      requireGpuParticles: !!opts.requireGpuParticles,
      mobileLike: !!opts.mobileLike,
      cpuProfile: !!opts.cpuProfile,
    },
    variants: {},
    warnings: [],
    reproduceCommand:
      'node scripts/bench/bench.mjs --baseline ' +
      opts.baseline +
      ' --variants ' +
      opts.variants +
      ' --scenes ' +
      opts.scenes.join(',') +
      ' --repeats ' +
      opts.repeats +
      ' --measure-steps ' +
      opts.measureSteps +
      ' --warmup-steps ' +
      opts.warmupSteps +
      ' --gpu ' +
      opts.gpu +
      (opts.mobileLike ? ' --mobile-like' : '') +
      (opts.requireGpuParticles ? ' --require-gpu-particles' : '') +
      (opts.cpuProfile ? ' --cpu-profile' : ''),
  };

  let failed = false;
  try {
    for (const name of want) {
      console.log('\n[' + name + '] preparing TEMP copy...');
      const t0 = now();
      let dir,
        prepInfo = {};
      if (name === 'baseline') {
        dir = await prepareBaseline(scratch, opts.baseline);
      } else {
        const p = prepareCurrent(scratch);
        dir = p.dir;
        prepInfo.copiedFiles = p.files;
      }
      const patch = patchAppSvelte(dir, { mobileLike: opts.mobileLike });
      const deps = installDeps(dir, name);
      const build = buildVariant(dir, name);
      console.log(
        '[' +
          name +
          '] shim ok (' +
          patch.patchedSha16 +
          '), deps: ' +
          deps.method +
          ' (' +
          deps.ms +
          'ms), build ' +
          build.ms +
          'ms',
      );
      const run = await runVariantInBrowser({
        name,
        distDir: join(dir, 'dist'),
        chromePath,
        gpu: opts.gpu,
        scenes: opts.scenes,
        repeats: opts.repeats,
        warmupSteps: opts.warmupSteps,
        measureSteps: opts.measureSteps,
        scratch,
        outDir,
        mobileLike: opts.mobileLike,
        cpuProfile: opts.cpuProfile,
      });
      summary.chromeVersion = summary.chromeVersion || run.chromeVersion;
      summary.gpu = summary.gpu || run.gpu;
      const okReps = run.results.filter((r) => !r.error);
      const agg = aggregateVariant(run.results);
      summary.variants[name] = {
        prep: prepInfo,
        patch,
        deps: { method: deps.method, ms: deps.ms },
        buildMs: build.ms,
        gpu: run.gpu,
        chromeVersion: run.chromeVersion,
        pageErrors: run.pageErrors,
        // Instanced GPU particles actually active at runtime (per-repeat end
        // capture of vfx dustGpu && sparkGpu; false/absent on builds without
        // the GPU path, e.g. baseline). Not an equality-gated field: it is
        // expected to differ between baseline and a GPU prototype.
        gpuParticlesActive: okReps.length ? okReps.every((r) => r.gpuParticlesActive === true) : false,
        aggregate: agg,
        repeats: run.results,
      };
      for (const r of run.results) {
        if (r.error || (r.cdpErrorsDuringScene || []).length || (r.pageErrors || []).length) failed = true;
        if (!r.error) {
          for (const [k, v] of Object.entries(r.topupErrors || {}))
            if (v) summary.warnings.push(name + ' ' + r.scene + ' r' + r.repeat + ': top-up ' + k + ' failed: ' + v);
          const qs = r.quality && r.quality.start,
            qe = r.quality && r.quality.end;
          if (qs && !qs.found)
            summary.warnings.push(
              name + ' ' + r.scene + ' r' + r.repeat + ': RenderQuality object not found on renderer (pin skipped)',
            );
          if (qs && qs.found && qs.pinned !== true)
            summary.warnings.push(
              name +
                ' ' +
                r.scene +
                ' r' +
                r.repeat +
                ': pre-init tier pin missing (pinSource=' +
                (r.qualityPinSource || '?') +
                ')',
            );
          if (qs && qe && (qs.tier !== qe.tier || qs.pixelRatio !== qe.pixelRatio))
            summary.warnings.push(
              name +
                ' ' +
                r.scene +
                ' r' +
                r.repeat +
                ': quality drift start tier=' +
                qs.tier +
                ' pr=' +
                qs.pixelRatio +
                ' -> end tier=' +
                qe.tier +
                ' pr=' +
                qe.pixelRatio,
            );
          if (qs && qs.bloomFilter && (r.targets || {}).tier !== 2)
            summary.warnings.push(
              name + ' ' + r.scene + ' r' + r.repeat + ': BLOOM FILTER ACTIVE at forced tier (workload mismatch)',
            );
          if (r.counters && r.counters.wrapErrors && r.counters.wrapErrors.length)
            summary.warnings.push(
              name +
                ' ' +
                r.scene +
                ' r' +
                r.repeat +
                ': instrumentation wrap errors: ' +
                r.counters.wrapErrors.join('; '),
            );
          if (name === 'current' && r.counters && r.counters.submissions !== r.counters.renderCalls) {
            failed = true;
            summary.warnings.push(
              name +
                ' ' +
                r.scene +
                ' r' +
                r.repeat +
                ': VIOLATION submissions=' +
                r.counters.submissions +
                ' != renderCalls=' +
                r.counters.renderCalls +
                ' (expected exactly one Pixi submission per Renderer.render)',
            );
          }
          if (
            name === 'baseline' &&
            r.counters &&
            r.counters.submissionsPerGameFrame !== null &&
            (r.counters.submissionsPerGameFrame < 0.9 || r.counters.submissionsPerGameFrame > 1.1)
          ) {
            summary.warnings.push(
              name +
                ' ' +
                r.scene +
                ' r' +
                r.repeat +
                ': submissions/gameFrame=' +
                r.counters.submissionsPerGameFrame +
                ' outside ticker-schedule band [0.9,1.1]',
            );
          }
          if (r.counters && r.counters.skippedPct !== null && r.counters.skippedPct > 5)
            summary.warnings.push(
              name +
                ' ' +
                r.scene +
                ' r' +
                r.repeat +
                ': render skipped on ' +
                r.counters.skippedPct +
                '% of game frames (throttled schedule; prefer JS/sim-s over frame delta)',
            );
          if (r.pickupClearError)
            summary.warnings.push(
              name + ' ' + r.scene + ' r' + r.repeat + ': pickup suppression failed: ' + r.pickupClearError,
            );
          if (r.warmupRestarts)
            summary.warnings.push(
              name +
                ' ' +
                r.scene +
                ' r' +
                r.repeat +
                ': warmup restarted ' +
                r.warmupRestarts +
                'x after GAME_OVER (measurement unaffected)',
            );
          if (!r.instrumentedStep)
            summary.warnings.push(
              name + ' ' + r.scene + ' r' + r.repeat + ': Game.stepSimulation not instrumentable (sim samples missing)',
            );
          if ((r.targets || {}).controlled) {
            // Controlled-scene gates (opt-in scenes only): pinned particle
            // count, absolute tier/caps, and near-exact submission accounting
            // on BOTH variants (baseline 547f+ submits manually like current).
            const tg = r.targets,
              meanP = r.meanCounts && r.meanCounts.particles;
            if (!(meanP >= tg.particles * 0.9 && meanP <= tg.particles * 1.05)) {
              failed = true;
              summary.warnings.push(
                'CONTROLLED COUNT FAILURE ' +
                  name +
                  ' ' +
                  r.scene +
                  ' r' +
                  r.repeat +
                  ': mean particles=' +
                  meanP +
                  ' outside [90%,105%] of target ' +
                  tg.particles,
              );
            }
            if (
              r.particleCountMin !== null &&
              r.particleCountMin !== undefined &&
              r.particleCountMin < tg.particles * 0.8
            ) {
              failed = true;
              summary.warnings.push(
                'CONTROLLED COUNT FAILURE ' +
                  name +
                  ' ' +
                  r.scene +
                  ' r' +
                  r.repeat +
                  ': min particles=' +
                  r.particleCountMin +
                  ' below 80% of target ' +
                  tg.particles,
              );
            }
            const qst = r.quality && r.quality.start;
            const expectedCaps = { 1: 450, 2: 900 };
            if (qst && tg.tier !== undefined && qst.tier !== tg.tier) {
              failed = true;
              summary.warnings.push(
                'CONTROLLED TIER FAILURE ' +
                  name +
                  ' ' +
                  r.scene +
                  ' r' +
                  r.repeat +
                  ': tier=' +
                  qst.tier +
                  ' != scene tier ' +
                  tg.tier,
              );
            }
            if (
              qst &&
              expectedCaps[tg.tier] !== undefined &&
              qst.particlesCap !== null &&
              qst.particlesCap !== expectedCaps[tg.tier]
            ) {
              failed = true;
              summary.warnings.push(
                'CONTROLLED CAP FAILURE ' +
                  name +
                  ' ' +
                  r.scene +
                  ' r' +
                  r.repeat +
                  ': particlesCap=' +
                  qst.particlesCap +
                  ' != expected ' +
                  expectedCaps[tg.tier] +
                  ' for tier ' +
                  tg.tier,
              );
            }
            const spr = r.counters && r.counters.submissionsPerRenderCall;
            if (spr !== null && spr !== undefined && (spr < 0.99 || spr > 1.01)) {
              failed = true;
              summary.warnings.push(
                'CONTROLLED SUBMISSION FAILURE ' +
                  name +
                  ' ' +
                  r.scene +
                  ' r' +
                  r.repeat +
                  ': submissions/renderCall=' +
                  spr +
                  ' outside [0.99,1.01]',
              );
            }
            const ptm = r.particleTiming || {};
            if (!ptm.updateWrapFound || !ptm.renderWrapFound)
              summary.warnings.push(
                name +
                  ' ' +
                  r.scene +
                  ' r' +
                  r.repeat +
                  ': particle timing wrapper unavailable (updateFound=' +
                  !!ptm.updateWrapFound +
                  ' renderFound=' +
                  !!ptm.renderWrapFound +
                  '); per-call particle timings are null on this build',
              );
          }
          if ((r.targets || {}).controlledFields) {
            // Controlled-fields gate (gravity-spirit-controlled only): the
            // pinned wells/anchors/charged anchors must actually be live at
            // the pinned counts on BOTH variants — this is what proves the
            // art under test was really on screen. Failure fails the run.
            const tgF = r.targets,
              mcF = r.meanCounts || {};
            const chkF = (label, mean, target) => {
              if (!(mean >= target * 0.9 && mean <= target * 1.05)) {
                failed = true;
                summary.warnings.push(
                  'CONTROLLED FIELDS FAILURE ' +
                    name +
                    ' ' +
                    r.scene +
                    ' r' +
                    r.repeat +
                    ': mean ' +
                    label +
                    '=' +
                    mean +
                    ' outside [90%,105%] of target ' +
                    target +
                    ' (fields inactive or slot shape changed? topupErrors.fields=' +
                    ((r.topupErrors || {}).fields || 'none') +
                    ')',
                );
              }
            };
            chkF('wells', mcF.wells, tgF.wells);
            chkF('anchors', mcF.anchors, tgF.anchors);
            chkF('chargedAnchors', mcF.chargedAnchors, tgF.chargedAnchors);
          }
          if ((r.targets || {}).controlledLenses) {
            const tgL = r.targets,
              meanL = r.meanCounts && r.meanCounts.lenses;
            if (!(meanL >= tgL.lenses * 0.9 && meanL <= tgL.lenses * 1.05)) {
              failed = true;
              summary.warnings.push(
                'CONTROLLED LENSES FAILURE ' +
                  name +
                  ' ' +
                  r.scene +
                  ' r' +
                  r.repeat +
                  ': mean lenses=' +
                  meanL +
                  ' outside [90%,105%] of target ' +
                  tgL.lenses +
                  ' (lenses inactive or lens slot shape changed? topupErrors.lenses=' +
                  ((r.topupErrors || {}).lenses || 'none') +
                  ')',
              );
            }
          }
          if ((r.targets || {}).controlledStatuses) {
            const tgS = r.targets,
              meanS = r.meanCounts && r.meanCounts.statusedEnemies;
            if (!(meanS >= tgS.enemies * 0.9 && meanS <= tgS.enemies * 1.05)) {
              failed = true;
              summary.warnings.push(
                'CONTROLLED STATUS FAILURE ' +
                  name +
                  ' ' +
                  r.scene +
                  ' r' +
                  r.repeat +
                  ': mean statused enemies=' +
                  meanS +
                  ' outside [90%,105%] of target ' +
                  tgS.enemies +
                  ' (status pin failed? topupErrors.statuses=' +
                  ((r.topupErrors || {}).statuses || 'none') +
                  ')',
              );
            }
          }
          if ((r.targets || {}).allowGems) {
            const tgG = r.targets,
              meanG = r.meanCounts && r.meanCounts.gems;
            if (!(meanG >= tgG.gems * 0.9 && meanG <= tgG.gems * 1.05)) {
              failed = true;
              summary.warnings.push(
                'CONTROLLED GEM PIN FAILURE ' +
                  name +
                  ' ' +
                  r.scene +
                  ' r' +
                  r.repeat +
                  ': mean gems=' +
                  meanG +
                  ' outside [90%,105%] of target ' +
                  tgG.gems +
                  ' (topupErrors.gems=' +
                  ((r.topupErrors || {}).gems || 'none') +
                  ')',
              );
            }
            if (!(r.xpGained > 0)) {
              failed = true;
              summary.warnings.push(
                'GEM PICKUP FAILURE ' +
                  name +
                  ' ' +
                  r.scene +
                  ' r' +
                  r.repeat +
                  ': xpGained=' +
                  r.xpGained +
                  ' (no gems collected? topupErrors.pickups=' +
                  ((r.topupErrors || {}).pickups || 'none') +
                  ')',
              );
            }
          }
          if ((r.targets || {}).trackAirborne && r.meanCounts && r.meanCounts.airborne === 0) {
            summary.warnings.push(
              name +
                ' ' +
                r.scene +
                ' r' +
                r.repeat +
                ': mean airborne enemies=0 (Raigo launch did not catch anything airborne this repeat)',
            );
          }
          for (const k of ['enemies', 'projectiles', 'particles', 'decals', 'gems']) {
            const target = (r.targets || {})[k],
              mean = (r.meanCounts || {})[k];
            if (target > 0 && mean < target * 0.8)
              summary.warnings.push(
                name + ' ' + r.scene + ' r' + r.repeat + ': mean ' + k + '=' + mean + ' below 80% of target ' + target,
              );
          }
        }
      }
      if (run.pageErrors.length) failed = true;
      if (opts.requireGpuParticles && name === 'current') {
        const activeReps = okReps.filter((r) => r.gpuParticlesActive === true);
        if (!okReps.length || activeReps.length !== okReps.length) {
          failed = true;
          summary.warnings.push(
            'REQUIRE GPU PARTICLES FAILURE current: instanced GPU particles active in ' +
              activeReps.length +
              '/' +
              okReps.length +
              ' successful repeats (expected dustGpu && sparkGpu present at scene end in every repeat; see gpuParticles in summary)',
          );
        }
      }
      console.log(
        '[' +
          name +
          '] done in ' +
          Math.round((now() - t0) / 1000) +
          's; repeats ok=' +
          okReps.length +
          '/' +
          run.results.length,
      );
    }
  } catch (e) {
    failed = true;
    summary.fatalError = String((e && e.message) || e);
    console.error('\nFATAL: ' + summary.fatalError);
  }

  if (opts.requireGpuParticles && !summary.variants.current) {
    failed = true;
    summary.warnings.push(
      'REQUIRE GPU PARTICLES FAILURE: current variant was not run (--variants must include current)',
    );
  }

  // Cross-variant comparability + tier-equivalence gates.
  if (summary.variants.baseline && summary.variants.current) {
    for (const scene of opts.scenes) {
      const b = summary.variants.baseline.aggregate[scene],
        c = summary.variants.current.aggregate[scene];
      if (!b || !c || !b.repeatsOk || !c.repeatsOk) continue;
      for (const k of [
        'enemies',
        'projectiles',
        'particles',
        'decals',
        'numbers',
        'wells',
        'anchors',
        'chargedAnchors',
        'gems',
        'lenses',
        'statusedEnemies',
      ]) {
        const bv = b.meanCounts[k],
          cv = c.meanCounts[k];
        if (bv && cv && Math.abs(cv - bv) > 0.15 * Math.max(bv, cv))
          summary.warnings.push(
            'workload divergence ' + scene + ': mean ' + k + ' baseline=' + bv + ' current=' + cv + ' (>15%)',
          );
      }
      const qb = b.verification && b.verification.start,
        qc = c.verification && c.verification.start;
      if (qb && qc) {
        const mismatch = (label, bv2, cv2) => {
          if (bv2 !== cv2) {
            failed = true;
            summary.warnings.push(
              'TIER EQUIVALENCE FAILURE ' +
                scene +
                ': ' +
                label +
                ' baseline=' +
                JSON.stringify(bv2) +
                ' current=' +
                JSON.stringify(cv2),
            );
          }
        };
        mismatch('tier', qb.tier, qc.tier);
        mismatch('bloomFilter', qb.bloomFilter, qc.bloomFilter);
        mismatch('bloomObject', qb.bloomObject, qc.bloomObject);
        mismatch('particlesCap', qb.particlesCap, qc.particlesCap);
        mismatch('numbersCap', qb.numbersCap, qc.numbersCap);
        mismatch('canvasPx', (qb.canvasPx || []).join('x'), (qc.canvasPx || []).join('x'));
        if (qb.pixelRatio !== null && qc.pixelRatio !== null && Math.abs(qb.pixelRatio - qc.pixelRatio) > 0.02) {
          failed = true;
          summary.warnings.push(
            'TIER EQUIVALENCE FAILURE ' +
              scene +
              ': pixelRatio baseline=' +
              qb.pixelRatio +
              ' current=' +
              qc.pixelRatio,
          );
        }
      }
      if (c.counters && c.counters.submissionsPerRenderCall !== null && c.counters.submissionsPerRenderCall !== 1) {
        failed = true;
        summary.warnings.push(
          'TIER EQUIVALENCE FAILURE ' +
            scene +
            ': current submissions/renderCall=' +
            c.counters.submissionsPerRenderCall +
            ' (expected exactly 1)',
        );
      }
    }
  }

  const md = buildMarkdown(summary);
  writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summary, null, 2));
  writeFileSync(join(outDir, 'summary.md'), md);
  console.log('\n' + md.split('\n').slice(0, 40).join('\n'));
  console.log('\nWrote ' + join(outDir, 'summary.json') + '\nWrote ' + join(outDir, 'summary.md'));

  if (!opts.keepScratch) {
    const cleaned = removeScratchValidated(scratch);
    if (cleaned.ok) console.log('Scratch removed via fs.rmSync (validated mkdtemp dir): ' + scratch);
    else console.log('Scratch NOT removed (' + cleaned.reason + '): ' + scratch + ' — remove it manually if desired');
    summary.scratchCleanup = cleaned;
    // rewrite summary.json so the cleanup outcome is recorded
    try {
      writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summary, null, 2));
    } catch {
      /* md already written */
    }
  } else console.log('Scratch kept: ' + scratch);

  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error('bench failed: ' + ((e && e.stack) || e));
  process.exit(2);
});
