import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearSkillTreeMemory,
  loadLastSkillBranch,
  loadLastSkillNode,
  rememberLastSkillBranch,
  rememberLastSkillNode,
} from './skillTreeMemory';

function stubStorage() {
  const map = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  });
  return map;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('skill tree memory', () => {
  it('remembers the last branch and node per character', () => {
    stubStorage();
    clearSkillTreeMemory();
    expect(loadLastSkillBranch('kensei')).toBeNull();
    rememberLastSkillBranch('kensei', 'passive');
    rememberLastSkillNode('kensei', 'k_pas_1');
    rememberLastSkillBranch('yumi', 'ability2');
    expect(loadLastSkillBranch('kensei')).toBe('passive');
    expect(loadLastSkillNode('kensei')).toBe('k_pas_1');
    expect(loadLastSkillBranch('yumi')).toBe('ability2');
    expect(loadLastSkillNode('yumi')).toBeNull();
    clearSkillTreeMemory();
    expect(loadLastSkillBranch('kensei')).toBeNull();
  });

  it('ignores corrupt storage and empty ids', () => {
    const map = stubStorage();
    map.set('vectorkill_skill_tree_memory_v1', '{bad json');
    expect(loadLastSkillBranch('kensei')).toBeNull();
    rememberLastSkillBranch('', 'weapon');
    rememberLastSkillNode('kensei', '');
    expect(loadLastSkillBranch('kensei')).toBeNull();
    expect(loadLastSkillNode('kensei')).toBeNull();
  });
});
