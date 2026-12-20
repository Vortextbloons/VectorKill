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
node scripts/bench/bench.mjs --gpu swiftshader              # software rasterizer (do not mix with hardware numbers)
node scripts/bench/bench.mjs --keep-scratch                 # keep TEMP copies/profiles for debugging
VK_DEBUG=1 node scripts/bench/bench.mjs ...                 # verbose CDP tracing
```

## Method (working tree is never touched)

1. Baseline is extracted with `git archive <sha>` into a unique `mkdtemp`
   scratch dir under the OS temp dir; the working tree is copied there too
   (excluding `.git`, `node_modules`, `dist`). The summary records HEAD, dirty
   files, and a `src/**` content hash of the snapshot.
2. Each TEMP copy gets one harness-only shim in `src/App.svelte` (anchored on
   `const renderer = new Renderer();`): expose `window.__vkBench =
   { game, renderer, getEnemyArchetype }` and **force RenderQuality tier 1
   before `Renderer.init()` runs** by wrapping `quality.init` and disabling
   `quality.sample`. The real checkout is never patched, reset, or built in.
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
- `particle-decal-heavy` — fixed-input load: **330 active particles** (under
  the tier-1 balanced budget of 450), 96 decals, 60 damage numbers, 70 enemies.
- `particle-stress-unbounded` (opt-in) — 850 particles: saturation behaviour
  only, **not** a fixed-input comparison (baseline pool 900 vs budgeted 450).

## What is measured, and the equivalence gates

Per repeat: sim-step JS (`Game.stepSimulation`), scene **prep** JS
(`Renderer.render` minus Pixi submission), Pixi **submission** JS
(`renderer.render({container: stage})` — wrapping the Pixi renderer, because
the baseline ticker captured the prototype `app.render` reference), frame
deltas, and **`JS/sim-second`** (sim+prep+submit per simulated second) so
render-skipped frames are never credited as speedups. Median/p95 throughout.

Every repeat verifies, on both versions: tier 1 (pre-init shim), bloom absent
(filter, object, and quality flag), pixel ratio and canvas size (1280x720 @1),
particle cap 450 / numbers cap 70, and particle budget (450 on the budgeted
build). Submission accounting must show exactly 1.0 submissions per
`Renderer.render` on the current build (manual `app.render`) and
≈1.0 submissions per game frame on baseline (autoStart ticker); skipped-frame
percentages are reported. Any page/console error, dead sim loop, or tier
mismatch fails that repeat/run.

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
the signal. Caveat: in combat-heavy scenes total active particles diverge
(baseline ~660–835 vs current ~355–376) because combat-generated particles
hit the 450 budget admission on the current build while the baseline pool
admits up to 900 (drawn particles are capped at 450 by tier on both) — those
deltas mix budget behaviour with renderer efficiency; warm-early is the
equal-load comparison. All repeats: tier 1, bloom off, 1280x720 @1,
submissions/render = 1.0, skipped = 0%.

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
