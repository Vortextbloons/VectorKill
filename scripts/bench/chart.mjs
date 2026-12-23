#!/usr/bin/env node
// Standalone JS/sim-second before/after chart rendered from a bench summary.
//
// Usage:
//   node scripts/bench/chart.mjs [<summary.json>] [<out.html>]
// With no summary argument, the newest scripts/bench/results/<ts>/summary.json
// is used. Output defaults to chart.html beside the summary (inside the
// gitignored results/ tree). No dependencies, no server, no page background:
// colors come from CSS vars (--foreground etc.) with fallbacks only.

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const resultsDir = join(scriptDir, 'results');

function latestSummary() {
  let best = null;
  for (const name of readdirSync(resultsDir, { withFileTypes: true })) {
    if (!name.isDirectory()) continue;
    const p = join(resultsDir, name.name, 'summary.json');
    if (!existsSync(p)) continue;
    const m = statSync(p).mtimeMs;
    if (!best || m > best.m) best = { p, m };
  }
  return best && best.p;
}

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (v) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : v.toFixed(1) + ' ms');
const pct = (b, c) =>
  b > 0 && Number.isFinite(b) && Number.isFinite(c) ? (((c - b) / b) * 100).toFixed(1) + '%' : '—';

const summaryPath = resolve(process.argv[2] || latestSummary() || '');
if (!summaryPath || !existsSync(summaryPath)) {
  console.error(
    'chart: no summary.json found. Run the benchmark first, or pass a path:\n  node scripts/bench/chart.mjs <results-dir>/summary.json',
  );
  process.exit(1);
}
const S = JSON.parse(readFileSync(summaryPath, 'utf8'));
const outPath = resolve(process.argv[3] || join(dirname(summaryPath), 'chart.html'));
const scenes = (S.params && S.params.scenes) || [];
const val = (variant, scene) => {
  const v = S.variants && S.variants[variant];
  const a = v && !v.error && v.aggregate && v.aggregate[scene];
  return a && a.repeatsOk ? a.jsPerSimSecondMs : null;
};

// One consistent scale for every bar in the chart (never per-scene normalized).
let max = 0;
for (const scene of scenes)
  for (const variant of ['baseline', 'current']) {
    const v = val(variant, scene);
    if (Number.isFinite(v)) max = Math.max(max, v);
  }
if (!(max > 0)) {
  console.error('chart: no jsPerSimSecondMs data in ' + summaryPath);
  process.exit(1);
}
const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ f, label: fmt(max * f) }));
const widthPct = (v) => (Number.isFinite(v) ? Math.max(0.4, (v / max) * 100) : 0);

// Concise readable labels (controlled scenes carry their pinned counts).
const SCENE_LABELS = {
  'warm-early': 'Warm early',
  'dense-late': 'Dense late',
  'projectile-heavy': 'Projectiles',
  'particle-decal-heavy': 'Particles + decals',
  'particle-stress-unbounded': 'Particle stress',
  'particle-only-balanced': 'Particles only · 340',
  'particle-only-high': 'Particles only · 800',
  'gravity-spirit-controlled': 'Wells + loom links · controlled',
  'yumi-spirit-live': 'Yumi spirit live · 220',
  'swarm-320': 'Swarm · 320',
  'kyoka-lenses': 'Kyoka lenses · 4 pinned',
  'raigo-launch': 'Raigo launch · 180',
  'xp-magnet-pickup': 'XP magnet pickup · 120 gems',
  'gravity-well-saturated': 'Gravity wells · 128 saturated',
  'high-status': 'High status · 160',
};
const sceneLabel = (s) =>
  SCENE_LABELS[s] ||
  String(s)
    .replace(/-/g, ' ')
    .replace(/^./, (c) => c.toUpperCase());

function barRow(scene, variant, label, cls) {
  const v = val(variant, scene);
  const w = widthPct(v);
  return (
    '<div class="row"><span class="row-label">' +
    esc(label) +
    '</span>' +
    '<span class="track"><span class="bar ' +
    cls +
    '" style="width:' +
    w.toFixed(2) +
    '%"></span></span>' +
    '<span class="value">' +
    (Number.isFinite(v) ? esc(fmt(v)) + ' /sim-s' : 'no data') +
    '</span></div>'
  );
}

const groups = scenes
  .map((scene) => {
    const b = val('baseline', scene),
      c = val('current', scene);
    const d = Number.isFinite(b) && Number.isFinite(c) ? pct(b, c) : '—';
    return (
      '<section class="group"><h2>' +
      esc(sceneLabel(scene)) +
      ' <span class="delta">Δ current vs baseline: ' +
      esc(d) +
      '</span></h2>' +
      barRow(scene, 'baseline', 'Baseline', 'before') +
      barRow(scene, 'current', 'Current', 'after') +
      '</section>'
    );
  })
  .join('\n');

const tickRow = ticks.map((t) => '<span style="left:' + t.f * 100 + '%">' + esc(t.label) + '</span>').join('');

const html =
  '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n' +
  '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
  '<title>VectorKill bench — JS per sim-second (ms)</title>\n<style>\n' +
  ':root { color-scheme: light dark; }\n' +
  'body { margin: 0; padding: 0; color: var(--foreground, #e8e8e8); font-family: system-ui, -apple-system, "Segoe UI", sans-serif; line-height: 1.45; }\n' +
  'h1 { font-size: clamp(1.15rem, 3vw, 1.6rem); margin: 0 0 4px; }\n' +
  'p.meta { margin: 0 0 20px; color: var(--muted-foreground, var(--foreground, #888)); font-size: .9rem; overflow-wrap: anywhere; }\n' +
  '.legend { display: flex; gap: 18px; flex-wrap: wrap; margin: 0 0 18px; font-size: .9rem; }\n' +
  '.swatch { display: inline-block; width: 14px; height: 14px; margin-right: 6px; vertical-align: -2px; background: var(--foreground, #e8e8e8); border: 1px solid var(--border, var(--foreground, #888)); }\n' +
  '.swatch.after { opacity: 1; } .swatch.before { opacity: .35; }\n' +
  '.group { margin: 0 0 26px; }\n' +
  '.group h2 { font-size: 1rem; margin: 0 0 8px; overflow-wrap: anywhere; }\n' +
  '.delta { font-size: .85rem; font-weight: 400; color: var(--muted-foreground, var(--foreground, #888)); }\n' +
  '.row { display: grid; grid-template-columns: minmax(84px, 150px) 1fr auto; gap: 10px; align-items: center; margin: 4px 0; }\n' +
  '.row-label { font-size: .9rem; }\n' +
  '.track { position: relative; display: block; height: 18px; border: 1px solid var(--border, var(--foreground, #888)); min-width: 0; }\n' +
  '.bar { display: block; height: 100%; background: var(--foreground, #e8e8e8); }\n' +
  '.bar.before { opacity: .35; } .bar.after { opacity: 1; }\n' +
  '.value { font-variant-numeric: tabular-nums; font-size: .9rem; white-space: nowrap; }\n' +
  '.axisrow { display: grid; grid-template-columns: minmax(84px, 150px) 1fr auto; gap: 10px; margin: 2px 0 0; }\n' +
  '.axis { position: relative; height: 1.1rem; font-size: .75rem; color: var(--muted-foreground, var(--foreground, #888)); }\n' +
  '.axis > span { position: absolute; transform: translateX(-50%); white-space: nowrap; }\n' +
  '.axis > span:first-child { transform: none; } .axis > span:last-child { transform: translateX(-100%); }\n' +
  '@media (max-width: 560px) { .row, .axisrow { grid-template-columns: 1fr auto; } .row { grid-template-areas: "label value" "track track"; } .row-label { grid-area: label; } .value { grid-area: value; } .track { grid-area: track; } .axiscell { grid-column: 1 / -1; } }\n' +
  '</style>\n</head>\n<body>\n' +
  '<h1>VectorKill benchmark — JS per simulated second (ms/sim-s)</h1>\n' +
  '<p class="meta">Baseline <code>' +
  esc((S.baseline && S.baseline.sha) || '?') +
  '</code> · generated ' +
  esc(S.generatedAt || '?') +
  ' · lower is faster · one shared scale, max ' +
  esc(fmt(max)) +
  ' /sim-s</p>\n' +
  '<p class="legend"><span><span class="swatch before"></span>Baseline (before)</span><span><span class="swatch after"></span>Current (after)</span></p>\n' +
  groups +
  '\n' +
  '<div class="axisrow" aria-hidden="true"><span></span><span class="axiscell axis">' +
  tickRow +
  '</span><span></span></div>\n' +
  '</body>\n</html>\n';

writeFileSync(outPath, html);
console.log('chart: wrote ' + outPath + ' (max ' + fmt(max) + ' /sim-s, scenes: ' + scenes.join(', ') + ')');
