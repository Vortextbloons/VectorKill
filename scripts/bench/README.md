# VectorKill performance benchmark harness

Reproducible baseline-vs-working-tree comparison in real headless Chrome
(hardware GPU via ANGLE by default). Zero extra dependencies: Node >= 22
(global `WebSocket` for CDP), `git`, and `pnpm` in PATH.

## Final working command

```sh
node scripts/bench/bench.mjs
```

That is the full default run: baseline `6858b757b7844340460cca91e936f567512b89c1`
vs the current working tree, scenes `warm-early,dense-late,projectile-heavy,particle-decal-heavy`,
2 repeats, 120 warmup + 480 measured sim steps per repeat. Exit code 0 means
every repeat ran with no page errors and all tier/submission equivalence gates
passed. Useful variants:

```sh
node scripts/bench/bench.mjs --variants baseline            # baseline only
node scripts/bench/bench.mjs --scenes dense-late --repeats 1 --measure-steps 180 --warmup-steps 60
node scripts/bench/bench.mjs --scenes particle-stress-unbounded   # opt-in saturation scene (not fixed-input)
node scripts/bench/bench.mjs --scenes particle-only-balanced,particle-only-high  # opt-in controlled particle scenes
node scripts/bench/bench.mjs --require-gpu-particles ...    # + fail unless current activated GPU particles
node scripts/bench/bench.mjs --gpu swiftshader              # software rasterizer (do not mix with hardware numbers)
node scripts/bench/bench.mjs --keep-scratch                 # keep TEMP copies/profiles for debugging
VK_DEBUG=1 node scripts/bench/bench.mjs ...                 # verbose CDP tracing
```

### Full baseline-vs-current run with the controlled particle scenes

```powershell
node scripts/bench/bench.mjs --baseline 547f8628dec14b61291d9917a26b32f8bd26a5cf --variants both --scenes warm-early,dense-late,projectile-heavy,particle-decal-heavy,particle-only-balanced,particle-only-high --repeats 2 --measure-steps 480 --warmup-steps 120 --gpu hardware
```

That is the 4 normal scenes (unchanged defaults/workloads) plus both
controlled particle scenes, baseline `547f8628` vs the working tree.
Exit code 0 requires every repeat error-free with tier/submission/count
gates passing (see above); append `--require-gpu-particles` to also fail
unless current actually activated instanced GPU particles. Then render the standalone JS-per-sim-second
chart from that run's summary (ignored output under `results/`):

```powershell
node scripts/bench/chart.mjs scripts/bench/results/<timestamp>/summary.json
```

With no argument, `chart.mjs` picks the newest `results/*/summary.json`
and writes `chart.html` beside it — one shared ms/sim-s scale for every
bar, explicit ms units, CSS-var colors, no page background.

## Method (working tree is never touched)

1. Baseline is extracted with `git archive <sha>` into a unique `mkdtemp`
   scratch dir under the OS temp dir; the working tree is copied there too
   (excluding `.git`, `node_modules`, `dist`). The summary records HEAD, dirty
   files, and a `src/**` content hash of the snapshot.
2. Each TEMP copy gets one harness-only shim in `src/App.svelte` (anchored on
   `const renderer = new Renderer();`): expose `window.__vkBench =
   { game, renderer, getEnemyArchetype }` and **force RenderQuality tier 1
   before `Renderer.init()` runs** by wrapping `quality.init` and disabling
   `quality.sample` (opt-in particle-only-high later overrides to tier 2 at
   runtime per scene). The real checkout is never patched, reset, or built in.
3. `pnpm install --frozen-lockfile --prefer-offline` (junction fallback only
   when lockfiles are byte-identical) and `vite build` run in the TEMP copy;
   `dist/` is served on localhost and driven over CDP at 1280x720 @1x on a
   60 Hz virtual vsync.
4. Cleanup is `fs.rmSync` on the validated mkdtemp dir only (direct child of
   OS temp, `vk-bench-*` name, real directory, not a symlink). No shell
   `rm`/`rmdir`, and user-supplied directories that fail validation are kept.

## Scenes and determinism

`WaveDirector.update` is frozen and every scene tops entities up to fixed
targets each frame from a seeded RNG (`Math.random` replaced per scene);
movement is a deterministic rotating touch vector. Scenario-only controls
keep fixed sim steps flowing without changing the measured systems: hit-stop
cleared each frame, XP gems/blood orbs/chests removed before pickup, level-up
choices auto-picked, skill-tree/sheet gates closed (unspent points zeroed),
pause released, chest cinematics hurried, invulnerability held, HP refilled.

- `warm-early` — kensei, no build, 24 enemies. The cleanest equal-load scene.
- `dense-late` — stress build (mirrors `stressProfile.test.ts`), 220 enemies.
- `projectile-heavy` — yumi stress build, 110 enemies, 240 projectiles topped up.
- `particle-decal-heavy` — particle load with a **330-particle top-up floor**
  (burst top-up may overshoot and combat-emitted particles add more, so
  measured means sit above 330 — NOT an exact pin; the controlled scenes
  below are the exact pins), 96 decals, 60 damage numbers, 70 enemies.
- `particle-stress-unbounded` (opt-in) — 850 particles: saturation behaviour
  only, **not** a fixed-input comparison (850 exceeds the tier-1 balanced
  budget of 450 on post-f67d7b3 builds; admission follows each build's
  pinned-tier budget — a fixed 900-vs-450 pairing was only ever true of the
  historic 6858 baseline).
- `particle-only-balanced` (opt-in controlled) — particle-only (no enemies,
  projectiles, decals, numbers, or build), **340 live decorative particles**
  at tier 1. 340 sits under the balanced decorative ceiling (450 budget −
  96 important reserve = 354), so the pinned count is satisfiable identically
  on both versions. Seeded realistic bursts (spark/shard/ember/dust,
  18–28 per burst, combat-like speed/size/life/gravity ranges) are topped
  up every frame around the player.
- `particle-only-high` (opt-in controlled) — same particle-only scene at
  **800 live decorative particles**, pinned at runtime to tier 2 (900 budget
  − 96 reserve = 804 ceiling; particles cap 900). The runtime scene-tier pin
  (`syncQualityTier`, else particle-budget fallback) is recorded as
  `pinSource` and proven by the per-repeat tier/cap/bloom capture; a later
  tier-1 scene demotes the same way, so scene order in one run is safe.
  Note tier 2 also enables bloom on both versions equally — the per-call
  particle timings below isolate the particle path from that shared cost.

## What is measured, and the equivalence gates

Per repeat: sim-step JS (`Game.stepSimulation`), scene **prep** JS
(`Renderer.render` minus Pixi submission), Pixi **submission** JS
(`renderer.render({container: stage})` — wrapping the Pixi renderer, because
a ticker-scheduled build's TickerPlugin captured the prototype
`app.render` reference), frame
deltas, and **`JS/sim-second`** (sim+prep+submit per simulated second) so
render-skipped frames are never credited as speedups. Median/p95 throughout.

Particle-path timing (all scenes, meaningful on the controlled scenes):
instance wrappers around `updateParticlesAndEffects` and
`VfxRenderer.renderParticles` push per-call samples into preallocated typed
arrays (no per-call allocations; fixed-arity wrappers). `summary.json`
records per-call median/p95, measured-window totals, and ms/sim-second for
both, plus `particleTiming` (wrap found/owner/call counts). If a build
renames or replaces a method (e.g. a GPU `renderParticles` replacement),
the timings are `null` and the found flags/counts say so — never a
fabricated 0 — while prep/JS-per-sim-second still capture the replacement's
cost. Every repeat also records instanced GPU particle activation as
`!!(renderer.vfx?.dustGpu && renderer.vfx?.sparkGpu)` (start + end of scene;
`gpuParticles` per repeat, `gpuParticlesActive` per scene aggregate and per
variant in `summary.json`, `false`/absent on builds without the GPU path
such as baseline). It is reported, not equality-gated — baseline vs a GPU
prototype is expected to differ. `--require-gpu-particles` turns it into a
gate: exit 1 unless **current** activated in every successful repeat.
Controlled scenes additionally gate on mean/min live-particle counts
(±10%/−20% of target), absolute tier + particle cap, and submissions per
render call within [0.99, 1.01] on **both** variants; existing gates
(current = exactly 1.0 submission/render, cross-variant tier/canvas/cap
equality, page-error failure) apply to every scene as before. Caveat:
`performance.now()` granularity quantizes very cheap calls, so the
total-per-sim-second aggregates are the steadier signal for the update path.

Every repeat verifies, on both versions, the scene's pinned tier (tier 1
via pre-init shim by default; opt-in particle-only-high overrides to tier 2
at runtime): tier value, bloom state (filter, object, and quality flag —
absent at tier 1, present at tier 2), pixel ratio and canvas size
(1280x720 @1), and the particle/numbers caps + particle budget that tier
sets on that build (450/450 at tier 1, 900/900 at tier 2 on post-f67d7b3
builds). Submission scheduling is build-dependent and recorded, never
assumed by variant name: manual-submission builds (post-f67d7b3 baseline
and current) show exactly 1.0 submissions per `Renderer.render`; only the
historic 6858 ticker baseline shows ≈1.0 submissions per game frame in
aggregate. Skipped-frame percentages are reported. Any page/console error,
dead sim loop, or tier mismatch fails that repeat/run.

## Output

`scripts/bench/results/<timestamp>/summary.json` + `summary.md` (+ per-scene
`shots/*.png`). The whole `results/` tree is excluded via
`scripts/bench/.gitignore`, including experimental runs.

## Latest full run (2026-12-20, this machine, hardware GPU)

Mode details are in the run's `summary.md`. Headline medians (current vs
baseline): warm-early JS/sim-s 78.0 vs 115.9 ms (−33%, submit −56%);
dense-late 238.7 vs 465.6 (−49%); projectile-heavy 256.6 vs 833.8 (−69%,
frame p95 33.3 → 16.8 ms); particle-decal-heavy 137.8 vs 376.4 (−63%).
Frame medians are vsync-capped at 16.7 ms on both, so JS medians/p95 carry
the signal. Caveat (historic 6858 baseline only): in combat-heavy scenes
total active particles diverged (baseline ~660–835 vs current ~355–376)
because combat-generated particles hit the 450 budget admission on the
then-current build while that old baseline had no equivalent budget
(pool 900; drawn particles capped at 450 by tier on both) — those deltas
mixed budget behaviour with renderer efficiency; warm-early was the
equal-load comparison. Do not generalize that 900-vs-450 pairing:
post-f67d7b3 baselines share the budget system and pinned tiers with
current (see the verification tables in newer summaries). All repeats in
that run: tier 1, bloom off, 1280x720 @1, skipped = 0%.

## Controlled-scene smoke test (2026-12-21, baseline only, no full run)

```powershell
node scripts/bench/bench.mjs --baseline 547f8628dec14b61291d9917a26b32f8bd26a5cf --variants baseline --scenes particle-only-balanced,particle-only-high --repeats 1 --warmup-steps 30 --measure-steps 60 --gpu hardware
```

Baseline is extracted via `git archive` into TEMP by the harness itself
(17s wall incl. install+build on this machine). Result: both repeats
error-free; live particles exactly 340 / 800 (mean and min); tier 1 via
pre-init shim (cap/budget 450, bloom off) and tier 2 via runtime
scene-tier pin (cap/budget 900, bloom on), canvas 1280x720 @1,
submissions/render = 1.0 both. Both particle wrappers were found in the
minified production build (`game.physics` /
`renderer.vfx` owners, 60 update + 60 render calls per 60-step repeat):
render median 0.1–0.2 ms/call (6.5 / 16.4 ms total per measured second);
update median quantizes to 0 at `performance.now()` granularity for these
tiny calls, so its per-sim-second total (1.4 / 4.7 ms) is the usable
signal. `chart.mjs` was smoke-run against this summary (baseline-only
output renders, current bars show “no data”).

## Limitations

- GPU execution is asynchronous after submission: submit medians are CPU-side
  submission cost; GPU saturation appears only indirectly via frame p95 /
  residual. `--gpu swiftshader` numbers are CPU rasterization — never compare
  across GPU modes.
- Headless vsync caps frame medians at 16.7 ms; sim steps cap at 4/frame in
  the game, so very slow frames dilate sim time but not measured step cost.
- The shim anchors on `new Renderer()` in `App.svelte` and on runtime property
  names (`stepSimulation`, `quality`, `app.renderer`); if a future refactor
  renames those, the harness fails loudly (recorded error/warning) rather
  than silently measuring the wrong thing — update `patchAppSvelte` /
  `pageProgram.mjs` then.
- The working tree is a moving target while other agents edit; the recorded
  `srcHash` + dirty-file list pin exactly which snapshot a run measured.
  Re-run the final command above on the integrated tree for release numbers.
