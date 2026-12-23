#!/usr/bin/env node
// Architecture boundary and dependency-cycle guard for VectorKill.
// Scans non-test TS/Svelte source, resolves relative imports, and fails on:
//   - layer boundary violations (engine/data/render/state isolation)
//   - circular runtime dependencies
//   - character/weapon id branches inside shared combat systems
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcRoot = join(repoRoot, 'src');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(ts|svelte)$/.test(name) && !/\.test\.ts$/.test(name)) out.push(full);
  }
  return out;
}

function rel(p) {
  return relative(repoRoot, p).split(sep).join('/');
}

function resolveImport(fromFile, spec) {
  if (!spec.startsWith('.')) return null;
  const base = resolve(dirname(fromFile), spec);
  const candidates = [base, base + '.ts', base + '.svelte', join(base, 'index.ts')];
  for (const c of candidates) {
    try {
      if (statSync(c).isFile()) return c;
    } catch {
      /* keep trying */
    }
  }
  return null;
}

function importsOf(file) {
  const text = readFileSync(file, 'utf8');
  const out = [];
  // Strip comments to avoid matching commented imports.
  const cleaned = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const re = /(?:^|\n)\s*import\s+(type\s+)?([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(cleaned))) {
    if (m[1]) continue; // type-only imports are erased and do not create runtime edges
    const spec = m[3];
    const resolved = resolveImport(file, spec);
    out.push({ spec, resolved, typeOnly: false });
  }
  // Side-effect imports and dynamic import().
  const side = /(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g;
  while ((m = side.exec(cleaned))) {
    const spec = m[1];
    out.push({ spec, resolved: resolveImport(file, spec), typeOnly: false });
  }
  return out;
}

const files = walk(srcRoot);
const graph = new Map();
const violations = [];

const RULES = [
  {
    from: /^src\/engine\//,
    to: /^(src\/render\/|src\/ui\/|src\/state\/)|^svelte$|^pixi/,
    message: 'engine must not depend on render/ui/state or UI frameworks',
  },
  {
    from: /^src\/data\//,
    to: /^(src\/render\/|src\/ui\/|src\/state\/)|^svelte$|^pixi/,
    message: 'data must not depend on render/ui/state or UI frameworks',
  },
  {
    from: /^src\/render\//,
    to: /^(src\/ui\/|src\/state\/)|^svelte$/,
    message: 'render must not depend on ui/state or Svelte',
  },
  {
    from: /^src\/state\//,
    to: /^(src\/ui\/|src\/render\/)|^svelte$/,
    message: 'state bridge must not depend on ui/render',
  },
];

function targetLayer(spec, resolved) {
  if (resolved) {
    const r = rel(resolved);
    return r;
  }
  if (/^(svelte|pixi|pixi-filters)(\/|$)/.test(spec)) return spec.split('/')[0];
  return null;
}

for (const file of files) {
  const fromRel = rel(file);
  const deps = [];
  for (const imp of importsOf(file)) {
    const target = targetLayer(imp.spec, imp.resolved);
    if (!target) continue;
    for (const rule of RULES) {
      if (rule.from.test(fromRel) && rule.to.test(target)) {
        violations.push(`${fromRel}: forbidden import '${imp.spec}' (${rule.message})`);
      }
    }
    if (imp.resolved) deps.push(imp.resolved);
  }
  graph.set(file, deps);
}

// Hardcoded content branches in shared combat/physics systems (must use data hooks/behaviors).
const BRANCH_RULES = [
  {
    file: /^src\/engine\//,
    pattern: /(world|w)\.character\.id\s*[!=]==\s*['"]/,
    message: 'character id branch in engine code (use content lifecycle hooks)',
  },
  {
    file: /^src\/engine\/(?!Game\.ts$)/,
    pattern: /(world|w)\.weapon\.id\s*[!=]==\s*['"]/,
    message: 'weapon id branch in engine code (use weapon behavior hooks)',
  },
];

// Content-owned item lifecycle guard: shared engine/render/state/UI paths must not
// query literal item ids or branch on them; item behavior belongs in src/data definitions.
const itemRegistryText = readFileSync(join(srcRoot, 'data', 'items.ts'), 'utf8');
const itemRegistryMatch = itemRegistryText.match(
  /export const ITEM_REGISTRY = normalizeUpgradeRegistry<ItemDefinition>\(\)\(([\s\S]*?)\n\}\);/,
);
const itemIds = [];
if (itemRegistryMatch) {
  const idRe = /^  ([a-z][a-z0-9_]*): \{/gm;
  let m;
  while ((m = idRe.exec(itemRegistryMatch[1]))) itemIds.push(m[1]);
}
const itemIdPattern = itemIds.join('|');
const ITEM_RULES = [
  {
    file: /^src\/(engine|render|state|ui)\//,
    pattern: new RegExp(`\\bgetItemStacks\\s*\\(\\s*['"](?:${itemIdPattern})['"]`),
    message: 'literal item id in getItemStacks (use content-owned hooks/properties)',
  },
  {
    file: /^src\/(engine|render|state|ui)\//,
    pattern: new RegExp(`\\.id\\s*[!=]==\\s*['"](?:${itemIdPattern})['"]`),
    message: 'literal item id branch in shared code (use content-owned hooks)',
  },
  {
    file: /^src\/engine\//,
    pattern: new RegExp(`\\bnotifyItemProc\\s*\\([^\\n]*?['"](?:${itemIdPattern})['"]`),
    message: 'literal item id passed to notifyItemProc (item content must own its proc id)',
  },
];
for (const file of files) {
  const r = rel(file);
  if (r.endsWith('.test.ts')) continue;
  const text = readFileSync(file, 'utf8');
  for (const rule of BRANCH_RULES) {
    if (rule.file.test(r) && rule.pattern.test(text)) {
      violations.push(`${r}: ${rule.message}`);
    }
  }
  for (const rule of ITEM_RULES) {
    if (rule.file.test(r) && rule.pattern.test(text)) {
      violations.push(`${r}: ${rule.message}`);
    }
  }
}

// Circular dependency detection (runtime edges between non-test source files).
const STATE = new Map();
const stack = [];
const reportedCycles = new Set();
function dfs(node) {
  STATE.set(node, 1);
  stack.push(node);
  for (const dep of graph.get(node) || []) {
    if (!graph.has(dep)) continue;
    const st = STATE.get(dep) || 0;
    if (st === 1) {
      const idx = stack.indexOf(dep);
      const cycle = stack.slice(idx).concat(dep).map(rel);
      const key = [...cycle].sort().join('|');
      if (!reportedCycles.has(key)) {
        reportedCycles.add(key);
        violations.push('circular dependency: ' + cycle.join(' -> '));
      }
    } else if (st === 0) {
      dfs(dep);
    }
  }
  stack.pop();
  STATE.set(node, 2);
}
for (const file of files) if (!STATE.get(file)) dfs(file);

if (violations.length) {
  console.error(`Architecture check failed with ${violations.length} issue(s):`);
  for (const v of violations) console.error('  - ' + v);
  process.exit(1);
}
console.log(`Architecture check passed: ${files.length} source files, no boundary violations or runtime cycles.`);
