#!/usr/bin/env node
// Bundle-size regression guard over dist/assets. Reports actual emitted chunk
// bytes/gzip and enforces entry, startup dependency-closure, and per-chunk
// budgets in scripts/bundle-budget.json (kept in sync deliberately, not hidden).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const assets = join(dist, 'assets');
if (!existsSync(assets)) {
  console.error('dist/assets not found. Run `pnpm build` first.');
  process.exit(1);
}

const budgetPath = join(root, 'scripts', 'bundle-budget.json');
const budget = JSON.parse(readFileSync(budgetPath, 'utf8'));

const indexHtml = readFileSync(join(dist, 'index.html'), 'utf8');
const entryMatch = indexHtml.match(/<script[^>]+src="\.\/assets\/([^"]+\.js)"/);
const entryName = entryMatch ? entryMatch[1] : null;
const cssHrefs = [...indexHtml.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="\.\/assets\/([^"]+\.css)"/g)].map(
  (m) => m[1],
);

const files = readdirSync(assets).filter((f) => /\.(js|css)$/.test(f));
const jsFiles = files.filter((f) => f.endsWith('.js'));
const chunks = jsFiles.map((file) => {
  const buf = readFileSync(join(assets, file));
  return {
    file,
    raw: buf.length,
    gzip: gzipSync(buf).length,
    isEntry: file === entryName,
  };
});
chunks.sort((a, b) => b.gzip - a.gzip);
const chunkByFile = new Map(chunks.map((c) => [c.file, c]));

// Static chunk-import graph (dynamic import("./x.js") is intentionally excluded:
// those are lazy boundaries and must not count toward initial startup bytes).
const staticDeps = new Map();
for (const file of jsFiles) {
  const text = readFileSync(join(assets, file), 'utf8');
  const deps = new Set();
  const re = /(?:from|import)\s*["']\.\/([^"']+\.js)["']/g;
  let m;
  while ((m = re.exec(text))) deps.add(m[1]);
  staticDeps.set(
    file,
    [...deps].filter((d) => chunkByFile.has(d)),
  );
}

function closure(start) {
  const seen = new Set();
  const stack = [start];
  while (stack.length) {
    const file = stack.pop();
    if (seen.has(file) || !chunkByFile.has(file)) continue;
    seen.add(file);
    for (const dep of staticDeps.get(file) || []) stack.push(dep);
  }
  return seen;
}

const entryClosure = entryName ? closure(entryName) : new Set();
const startupChunkFiles = new Set(entryClosure);
// The shell mounts its initial screen immediately; include that screen's static
// dependency closure in the actual startup cost (not just the entry chunk).
for (const prefix of budget.startupScreens || []) {
  for (const file of jsFiles) {
    if (!file.startsWith(prefix)) continue;
    for (const dep of closure(file)) startupChunkFiles.add(dep);
  }
}
const startupJsChunks = [...startupChunkFiles]
  .map((file) => chunkByFile.get(file))
  .filter(Boolean)
  .sort((a, b) => b.gzip - a.gzip);
const startupCssChunks = cssHrefs
  .filter((file) => existsSync(join(assets, file)))
  .map((file) => {
    const buf = readFileSync(join(assets, file));
    return { file, raw: buf.length, gzip: gzipSync(buf).length };
  });

const sumChunks = (list, key) => list.reduce((s, c) => s + c[key], 0);
const startupJsRaw = sumChunks(startupJsChunks, 'raw');
const startupJsGzip = sumChunks(startupJsChunks, 'gzip');
const startupCssRaw = sumChunks(startupCssChunks, 'raw');
const startupCssGzip = sumChunks(startupCssChunks, 'gzip');
const startupRaw = startupJsRaw + startupCssRaw;
const startupGzip = startupJsGzip + startupCssGzip;

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
console.log(`Bundle chunks (${chunks.length} JS, entry=${entryName || 'unknown'}):`);
for (const c of chunks.slice(0, 25)) {
  console.log(
    `  ${c.isEntry ? '*' : ' '} ${c.file.padEnd(48)} ${kb(c.raw).padStart(10)}  gzip ${kb(c.gzip).padStart(10)}`,
  );
}
console.log(`Total JS: ${kb(sumChunks(chunks, 'raw'))} raw / ${kb(sumChunks(chunks, 'gzip'))} gzip`);

console.log(
  `Startup dependency closure (entry + initial screen): ${startupJsChunks.length} JS chunks, ` +
    `${startupCssChunks.length} CSS, ${kb(startupRaw)} raw / ${kb(startupGzip)} gzip` +
    ` (JS ${kb(startupJsRaw)} / ${kb(startupJsGzip)} gzip, CSS ${kb(startupCssRaw)} / ${kb(startupCssGzip)} gzip)`,
);
for (const c of startupJsChunks) {
  console.log(`  + ${c.file.padEnd(48)} ${kb(c.raw).padStart(10)}  gzip ${kb(c.gzip).padStart(10)}`);
}

const failures = [];
if (!entryName) failures.push('could not locate entry JS in dist/index.html');
const entry = chunks.find((c) => c.isEntry);
if (entry && entry.gzip > budget.entryGzipBytes) {
  failures.push(`entry chunk gzip ${kb(entry.gzip)} exceeds budget ${kb(budget.entryGzipBytes)}`);
}
if (entry && entry.raw > budget.entryRawBytes) {
  failures.push(`entry chunk raw ${kb(entry.raw)} exceeds budget ${kb(budget.entryRawBytes)}`);
}
if (typeof budget.startupGzipBytes === 'number' && startupGzip > budget.startupGzipBytes) {
  failures.push(`startup dependency closure gzip ${kb(startupGzip)} exceeds budget ${kb(budget.startupGzipBytes)}`);
}
if (typeof budget.startupRawBytes === 'number' && startupRaw > budget.startupRawBytes) {
  failures.push(`startup dependency closure raw ${kb(startupRaw)} exceeds budget ${kb(budget.startupRawBytes)}`);
}
for (const prefix of budget.lazyChunksNotInStartup || []) {
  const leaked = startupJsChunks.filter((c) => c.file.startsWith(prefix));
  if (leaked.length) {
    failures.push(`lazy chunk(s) loaded at startup (${prefix}*): ${leaked.map((c) => c.file).join(', ')}`);
  }
}
const largest = chunks[0];
if (largest && largest.gzip > budget.maxChunkGzipBytes) {
  failures.push(
    `largest chunk ${largest.file} gzip ${kb(largest.gzip)} exceeds budget ${kb(budget.maxChunkGzipBytes)}`,
  );
}
for (const prefix of budget.requiredChunks || []) {
  if (!chunks.some((c) => c.file.startsWith(prefix))) {
    failures.push(`required split chunk missing: ${prefix}* (expected lazy-loaded boundary)`);
  }
}

if (budget.reportPath) {
  const out = resolve(root, budget.reportPath);
  const report = {
    generatedAt: new Date().toISOString(),
    entry: entry?.file ?? null,
    entryRawBytes: entry?.raw ?? 0,
    entryGzipBytes: entry?.gzip ?? 0,
    startup: {
      rawBytes: startupRaw,
      gzipBytes: startupGzip,
      jsRawBytes: startupJsRaw,
      jsGzipBytes: startupJsGzip,
      cssRawBytes: startupCssRaw,
      cssGzipBytes: startupCssGzip,
      jsChunks: startupJsChunks.map((c) => ({
        file: c.file,
        rawBytes: c.raw,
        gzipBytes: c.gzip,
        entry: c.isEntry,
      })),
      cssChunks: startupCssChunks.map((c) => ({
        file: c.file,
        rawBytes: c.raw,
        gzipBytes: c.gzip,
      })),
    },
    totalRawBytes: sumChunks(chunks, 'raw'),
    totalGzipBytes: sumChunks(chunks, 'gzip'),
    chunks: chunks.map((c) => ({ file: c.file, rawBytes: c.raw, gzipBytes: c.gzip, entry: c.isEntry })),
  };
  try {
    // only write when a report path is explicitly configured
    const { writeFileSync, mkdirSync } = await import('node:fs');
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify(report, null, 2));
    console.log(`Bundle report -> ${out}`);
  } catch (e) {
    console.warn(`Could not write bundle report: ${e instanceof Error ? e.message : String(e)}`);
  }
}

if (failures.length) {
  console.error(`Bundle size check failed:\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}
console.log('Bundle size check passed.');
