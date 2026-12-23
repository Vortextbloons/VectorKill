// @ts-ignore Node built-ins are provided by Vitest's Node runtime.
import { execFileSync } from 'node:child_process';
// @ts-ignore Node built-ins are provided by Vitest's Node runtime.
import { dirname, resolve } from 'node:path';
// @ts-ignore Node built-ins are provided by Vitest's Node runtime.
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

describe('Architecture guard', () => {
  it('has no boundary violations, runtime cycles, or hardcoded combat content branches', () => {
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
    const proc = (globalThis as unknown as { process: { execPath: string } }).process;
    const out = execFileSync(proc.execPath, [resolve(root, 'scripts', 'check-architecture.mjs')], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(out).toContain('Architecture check passed');
  });
});
