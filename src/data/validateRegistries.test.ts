import { describe, expect, it } from 'vitest';
import { validateRegistries } from './validateRegistries';

describe('Data registry validation', () => {
  it('passes all cross-reference, uniqueness, behavior, and graph checks', () => {
    const issues = validateRegistries();
    expect(issues).toEqual([]);
  });
});
