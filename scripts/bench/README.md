# VectorKill performance benchmark harness

Reproducible baseline-vs-working-tree comparison in real headless Chrome
(hardware GPU via ANGLE by default). Zero extra dependencies: Node >= 22.13
(project engines; global `WebSocket` for CDP), `git`, and `pnpm` in PATH.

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
node scripts/bench/bench.mjs --scenes swarm-320,kyoka-lenses,raigo-launch,xp-magnet-pickup,gravity-well-saturated,high-status  # opt-in feature scenes (see below)
node scripts/bench/bench.mjs --mobile-like --scenes warm-early,dense-late  # forced coarse pointer + tier-0 low quality
node scripts/bench/bench.mjs --require-gpu-particles ...    # + fail unless current activated GPU particles
node scripts/bench/bench.mjs --cpu-profile ...              # CDP V8 CPU profile for repeat 0 of each scene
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
2. Each TEMP copy gets one harness-only shim: in the current lazy-runtime shell
   it patches `src/runtime.ts` (anchored on `const renderer = new Renderer();`)
   and injects an auto-boot at the `// __VK_BENCH_BOOT__` marker in
   `src/App.svelte`; older baselines patch `src/App.svelte` directly on the
   same anchor. It exposes `window.__vkBench = { game, renderer, getEnemyArchetype }`
   and **forces RenderQuality tier 1 before `Renderer.init()` runs** by wrapping
   `quality.init` and disabling `quality.sample` (opt-in particle-only-high later
   overrides to tier 2 at runtime per scene). The real checkout is never patched,
   reset, or built in.
3. `pnpm install --frozen-lockfile --prefer-offline` (junction fallback only
   when lockfiles are byte-identical) and `vite build` run in the TEMP copy;
   `dist/` is served on localhost and driven over CDP at 1280x720 @1x on a
   60 Hz virtual vsync.
4. Cleanup is `fs.rmSync` on the validated mkdtemp dir only (direct child of
   OS temp, `vk-bench-*` name, real directory, not a symlink). No shell
   `rm`/`rmdir`, and user-supplied directories that fail validation are kept.

## Scenes and determinism

`WaveDirector.update` is frozen and every scene tops entities up to fixed
targets each frame from a seeded RNG (`Math.random` replaced per scene). The
game itself now takes a scene seed via `Game.startGame(character, loadout,
seed)` and uses seeded `GameRng` streams (`combat`/`loot`/`wave`/`cosmetic`);
the harness still passes and records the per-scene seed;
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
- `gravity-spirit-controlled` (opt-in controlled) — Gravity Well / Spirit
  Loom **art** scene: Yumi, tier 1, player held still, no enemies/arrows.
  **12 wells + 16 anchors (7 charged)** pinned every frame at fixed
  player-relative offsets (uncharged chain of 5, charged component of 7,
  4 unlinked singles; wells span fresh/growing/full/fading life at the
  3-stack 2.6s duration, anchors at 5s). See the A/B section below.
- `yumi-spirit-live` (opt-in live) — Yumi, **220 enemies, 50-arrow top-up**,
  build `gravity_well`×3 + `spirit_loom`×3 + `mark_of_ruin` +
  `twin_cadence` with the projectile-heavy stress items (no sword
  mutations). Wells/anchors arise from real combat; counts are natural,
  not pinned. See caveats below.
- `chain-storm` (opt-in seeded) — Kensei, **220 enemies**, chain/bleed/shatter
  proc build (lightning + proc bridge stress). Fixed per-scene seed; intended
  for `--scenes chain-storm`.
- `endurance-long-run` (opt-in seeded) — Kensei mixed load (260 enemies,
  60 projectiles, 120 particles, 24 decals, ability pulses) for longer runs:
  `node scripts/bench/bench.mjs --scenes endurance-long-run --repeats 1 --warmup-steps 120 --measure-steps 3600 --cpu-profile`.
  `--measure-steps 3600` is 60 simulated seconds (not 30 minutes; the genuine
  30-simulated-minute benchmark is `pnpm test:long`). Engine
  `BENCHMARK_SCENARIOS` uses the same character/seed/workload fields as this
  browser catalog and is parity-tested in `benchmarkScenarios.test.ts`.
- `yumi-endurance`, `raigo-endurance`, `kyoka-endurance` (opt-in seeded) —
  alternate-character coverage with the same staged particle/projectile load
  (Yumi 180 enemies/120 projectiles, Raigo 180/40, Kyoka 150/80); run directly
  as `--scenes yumi-endurance,raigo-endurance,kyoka-endurance`. Each records
  its seed so runs are reproducible; these are coverage scenes plus timing
  samples, not fixed-input comparisons against old baselines.
- `--cpu-profile` captures a V8 CPU profile via CDP for repeat 0 of each scene
  (written into the run's `results/<timestamp>/` profile artifacts); use with
  `--measure-steps 3600` for long-run profiling.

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

## Gravity Well / Spirit Loom art A/B (opt-in, baseline `1a6e19a`)

For comparing well/anchor **art** (renderer-only changes) between baseline
`1a6e19a385e9113caf236cc25cf091bd664161ca` and the working tree, with the
current harness injected into both builds as usual. Neither scene is in the
default set; existing scenes are unchanged.

```powershell
# Smoke (baseline only) — wiring + screenshot check:
node scripts/bench/bench.mjs --baseline 1a6e19a385e9113caf236cc25cf091bd664161ca --variants baseline --scenes gravity-spirit-controlled,yumi-spirit-live --repeats 1 --warmup-steps 30 --measure-steps 60 --gpu hardware

# Full A/B (final numbers + side-by-side screenshots):
node scripts/bench/bench.mjs --baseline 1a6e19a385e9113caf236cc25cf091bd664161ca --variants both --scenes gravity-spirit-controlled,yumi-spirit-live --repeats 2 --warmup-steps 120 --measure-steps 480 --gpu hardware
```

Append `,warm-early,dense-late,projectile-heavy,particle-decal-heavy` to
`--scenes` to also re-run the default set in the same invocation. Then
`node scripts/bench/chart.mjs scripts/bench/results/<timestamp>/summary.json`
charts the JS/sim-s deltas as usual.

**Controlled scene mechanics.** No gameplay code is modified: the harness
rewrites the first `world.arts.fields` slots in-page every frame (the same
slot shape `WeaponArts.add` fills and the renderer reads on both builds —
`kind/x/y/u/v/life/maxLife/power/charge/id`) with a fixed layout, and
re-pins once more at finish so `finalCounts` and the repeat-0 screenshot
see the pinned state. Offsets are iso-inverse of screen targets (1280×720,
player centred, held still): linked neighbours are ≤260 world units apart
(the renderer's `linked` range) with **zero mixed charged/uncharged drawn
links**, singles are unlinked, and every well is ≥94 world units from any
anchor. Well life values (maxLife 2.6s = 3-stack duration) cover fresh
(2.55 left), growing (2.46), full (≤2.0) and fading (0.35/0.9); anchors
(maxLife 5s) range 0.4–4.9 left, charged ones pinned at the real flood
value `charge = 4`. Slots beyond the layout are cleared on every pin so a
stray auto-fire expiry anchor cannot drift the counts between builds.

**Confirm the fields were actually active** (all in `summary.json`; the run
also exit-fails otherwise):

1. `variants.<v>.aggregate.gravity-spirit-controlled.targets` =
   `wells: 12, anchors: 16, chargedAnchors: 7`.
2. `meanCounts.wells/anchors/chargedAnchors` ≈ 12/16/7 per variant (gate:
   outside [90%,105%] ⇒ `CONTROLLED FIELDS FAILURE`, exit 1; per-repeat
   `finalCounts` shows the same pinned counts). A missing/renamed fields
   array surfaces as `topupErrors.fields` instead of a silent pass.
3. `appliedBuild.mutations` = `gravity_well: 3, spirit_loom: 3`
   (live scene adds `mark_of_ruin: 1, twin_cadence: 1`).
4. `quality.start` tier 1, bloom off (tier/cap equivalence gates as usual).
5. Visual: `shots/<variant>-gravity-spirit-controlled.png` — 12 violet
   spirals and mint (uncharged) vs blue-white (charged) anchor links around
   Yumi, same layout both variants. Live shots show wells forming in combat.

**Caveats.** (a) Screenshot phase: fields are re-pinned every frame plus at
finish, and capture follows within ~a frame, so growth buckets can drift by
≤~0.1 sim-second between builds — positions, counts and charges are exact.
(b) Live counts are natural combat outcomes, not pins: cross-variant
divergence >15% in wells/anchors is a warning, not a gate. (c) In live
play the well impact consumes the arrow (`pierceLeft = 0`), so anchors come
mainly from missed/expired arrows (top-up arrows share `attackId` 0, which
the one-anchor-per-attack loom claim admits only once) — expect wells to
dominate and anchors to be sparse (at 220-enemy density wells alone can
saturate the 128-slot field pool; baseline smoke ended at 124 wells);
charged anchors need Piercing Dawn
(slot 0, never fired by the harness), so `chargedAnchors ≈ 0` live is
expected. The controlled scene is the charged-link evidence. (d) The pin
requires the `fields` slot shape above on both builds (true at `1a6e19a`);
a future sim-side field refactor must update `topUpControlledFields` in
`pageProgram.mjs` — the gate fails loudly until then.

## Opt-in feature scenarios (not in the default set)

Exact opt-in scene names and commands (run with a baseline that contains the
feature under test — current HEAD is the compatibility target; older baselines
that predate Kyoka/Raigo/Prism-Lock, or a renamed field shape, fail loudly via
`topupErrors` / the new gates instead of silently measuring zero work):

```powershell
node scripts/bench/bench.mjs --scenes swarm-320
node scripts/bench/bench.mjs --scenes kyoka-lenses
node scripts/bench/bench.mjs --scenes raigo-launch
node scripts/bench/bench.mjs --scenes xp-magnet-pickup
node scripts/bench/bench.mjs --scenes gravity-well-saturated
node scripts/bench/bench.mjs --scenes high-status

# all six together, e.g. HEAD-compatible baseline A/B:
node scripts/bench/bench.mjs --baseline <HEAD-sha> --variants both --scenes swarm-320,kyoka-lenses,raigo-launch,xp-magnet-pickup,gravity-well-saturated,high-status --repeats 2 --measure-steps 480 --warmup-steps 120 --gpu hardware
```

- `swarm-320` (opt-in) — Kensei, no build, **320-enemy top-up floor**
  (swarmer + every 15th brute, seeded); no projectiles/particles/decals/numbers.
  Exact workload pin, no extra gate beyond the standard submission/tier gates.
- `kyoka-lenses` (opt-in) — Kyoka with Prism-Lock build (`tri_chamber_volley`×2,
  `overclocked_spool`×2, `mirror_orbit`×2, `kaleidoscope_gate`, `twin_cadence`)
  and 140 enemies. The harness rewrites the four `world.weaponBehavior.lenses`
  slots every frame with a fixed layout: two normal fields at ±145, one Prism
  Dome at -145, one Mirror Orbit lens at (0,-82); the real rifle still fires
  through them and enemies still trigger lens refraction. Gate:
  `CONTROLLED LENSES FAILURE` if mean live lenses leave [90%,105%] of 4; a
  missing `weaponBehavior.lenses` or changed slot shape records
  `topupErrors.lenses` and fails the gate. Limitation: lens placement/cooldown
  is pinned, not driven by natural E casts.
- `raigo-launch` (opt-in) — Raigo launch build (`wrecking_ball`×2,
  `ricochet_maul`×2, `hangfire`, `reverse_thrust`, `twin_cadence`, stress items)
  with 180 enemies. Jet Ram (SPACE slot 0) is re-triggered every 120 measured
  sim steps; a scenario-only cooldown reset keeps it ready before each cast.
  Tracks `meanCounts.airborne` (alive or dying enemies above z=3 or rising).
  Limitation: forced-ready ability cadence is a stress input, not natural
  cooldown pacing; zero airborne emits a warning (not a gate).
- `xp-magnet-pickup` (opt-in) — Kensei, two Gilded Magnet items, **120 XP gems
  pinned every frame** inside the moving player's magnet range (outside pickup
  radius), allowed to persist/attract/collect (blood orbs and chests still
  cleared). `player.xpToNext` is pinned to 1e12 so level-up modals never open;
  this measures magnet pull, collection, gem rendering and events, not
  level-up/choice flow. Gates: `CONTROLLED GEM PIN FAILURE` if mean gems leave
  [90%,105%] of 120, and `GEM PICKUP FAILURE` if `xpGained <= 0`.
  `meanCounts.magnetizedGems` is reported (rows sample after top-up, so newly
  spawned gems may not yet be marked magnetized).
- `gravity-well-saturated` (opt-in) — Yumi with `gravity_well`×3, **all 128
  `world.arts.fields` slots pinned as wells every frame** on an on-screen grid
  around the still player (mixed fresh/growing/full/fading life values,
  maxLife 2.6s), 140 enemies topped up in pull range. Exercises the saturated
  O(128 × enemies) well-pull loop and renderer. Gate: `CONTROLLED FIELDS
  FAILURE` on mean wells/anchors/charged anchors (128/0/0); slot-shape changes
  fail via `topupErrors.fields`. Limitation: pinned well layout overwrites any
  arrow-created wells each frame (saturation behaviour, not live generation).
- `high-status` (opt-in) — Kensei, 160 enemies, `enemyHp` pinned to 2000 every
  frame to keep the crowds alive. Every living enemy is pinned each frame with
  burn (12 stacks), bleed (full stack array), slow, Refracted, 10 Fracture
  Marks, Mark of Ruin, Enfeebling Edge weaken+stagger, Vitality Mark, tether
  pin and (on every 4th id) stun + bounty mark; status ticking still runs
  every sim step and emits its normal particles/DOTs. Tracks
  `meanCounts.statusedEnemies`/`statusFields`; gate: `CONTROLLED STATUS FAILURE`
  if mean statused enemies leave [90%,105%] of 160. Limitation: pinned status
  overlays + pinned HP suppress deaths and status expiry, so this isolates
  status update/render cost rather than natural proc cadence; older baselines
  without newer status fields just ignore the extra properties.

## p99 metrics

`summary.json` per-repeat `simStepMs`, `renderMs`, `prepMs`, `submitMs`,
`frameDeltaMs`, `jsPerSubmittedFrameMs`, `particleUpdateMs`,
`particleRenderMs` include p99 alongside median/p95 (plus
`residualMsP99`). `aggregateVariant` adds median-of-repeat `simP99Ms`,
`prepP99Ms`, `submitP99Ms`, `renderP99Ms`, `frameP99Ms`,
`jsPerFrameP99Ms`, `residualP99Ms`, `particleUpdateP99Ms` and
`particleRenderP99Ms`; `summary.md` renders a dedicated
`Tail metrics (p99, median across repeats...)` table. p99 is reported, never
equality-gated; it is noisier than median/p95 (OS/compositor spikes, GC,
`performance.now()` quantization on cheap calls) — read it with repeat spread
and the totals/ms-per-sim-s columns.

## Mobile-like option (`--mobile-like`)

```powershell
node scripts/bench/bench.mjs --mobile-like --scenes warm-early,dense-late --repeats 1 --measure-steps 180 --warmup-steps 60
node scripts/bench/bench.mjs --mobile-like --baseline <HEAD-sha> --variants both --scenes warm-early
```

`--mobile-like` emulates a coarse pointer before page scripts run (the TEMP
copy's `window.matchMedia` reports `(pointer: coarse)` / `(any-pointer: coarse)`
true, CDP touch emulation is requested, and `Renderer.init` sees coarsePointer
so antialias is off), and the TEMP-copy `App.svelte` shim pins RenderQuality
**tier 0 (low)** before `Renderer.init()` on both variants: resolution 0.85,
particle/numbers/trail caps 200/35/3, no bloom. Default runs remain tier 1
(desktop shim) unchanged. The summary records `params.mobileLike` and the
`Pin` column shows `pre-init shim (mobile-like low tier)` (or a runtime
restore line after an explicit scene tier override); the verification table
also reports `Quality res` and actual `Renderer res` / pixel ratio, and a
renderer/canvas resolution mismatch fails the repeat. The immutable pre-init
tier is captured once per page and restored at each scene start, so a tier 1/2
scene (e.g. `gravity-spirit-controlled` or `particle-only-high`) never leaks
into the next mobile-like scene. In tier 0, particle top-up floors are clamped
to the achievable low-tier decorative ceiling (200 - 50 = 150; e.g.
`particle-decal-heavy` runs a 150 floor instead of the impossible 330; the
requested value stays in `targets.particlesConfigured`). Limitation: scenes
with an explicit runtime tier pin (`particle-only-balanced`/`gravity-spirit-
controlled` tier 1, `particle-only-high` tier 2) still override the tier after
init, so do not combine `--mobile-like` with those controlled scenes; also do
not compare mobile-like numbers with desktop tier-1 numbers or hardware vs
SwiftShader runs.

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
- Opt-in feature scenes (`swarm-320`, `kyoka-lenses`, `raigo-launch`,
  `xp-magnet-pickup`, `gravity-well-saturated`, `high-status`) pin some
  harness-only state every frame (lens slots, gems + xpToNext, all 128 field
  slots, status fields/enemy HP, Raigo ability cooldown). They need a baseline
  carrying the same feature fields (HEAD as of these scenarios) and are not
  fixed-input comparisons against pre-feature baselines.
- `--mobile-like` changes the pre-init tier to 0 and coarse-pointer state; it
  is not comparable with desktop tier-1 runs, and explicit scene tier pins
  still override it at runtime (see the mobile-like section above). The
  initial pre-init pin is captured immutably and restored per scene, actual
  renderer/canvas resolution is checked against the active scene tier on every
  scene (mismatch fails the repeat), and tier-0 particle top-up floors are
  clamped to the low-tier decorative ceiling (200 budget - 50 reserve = 150;
  e.g. `particle-decal-heavy` 330 -> 150 while `targets.particlesConfigured`
  keeps 330) so mobile-low runs do not chase an impossible floor.
- p99 values are noisy tail statistics (GC, compositor/OS stalls,
  `performance.now()` quantization) and are not equality-gated; use them with
  repeat spread and totals/ms-per-sim-s.
