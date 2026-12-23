const STORAGE_KEY = 'vectorkill_skill_tree_memory_v1';

interface SkillTreeMemory {
  branch: Record<string, string>;
  node: Record<string, string>;
}

function emptyMemory(): SkillTreeMemory {
  return { branch: {}, node: {} };
}

function readMemory(): SkillTreeMemory {
  try {
    if (typeof localStorage === 'undefined') return emptyMemory();
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyMemory();
    const parsed = JSON.parse(raw) as Partial<SkillTreeMemory>;
    const branch: Record<string, string> = {};
    const node: Record<string, string> = {};
    if (parsed.branch && typeof parsed.branch === 'object') {
      for (const [key, value] of Object.entries(parsed.branch)) {
        if (typeof value === 'string') branch[key] = value;
      }
    }
    if (parsed.node && typeof parsed.node === 'object') {
      for (const [key, value] of Object.entries(parsed.node)) {
        if (typeof value === 'string') node[key] = value;
      }
    }
    return { branch, node };
  } catch {
    return emptyMemory();
  }
}

function writeMemory(memory: SkillTreeMemory): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(memory));
  } catch {
    // Ignore storage access errors
  }
}

/** Branch tab the player last viewed in this character's skill tree (mobile list mode). */
export function loadLastSkillBranch(characterId: string): string | null {
  if (!characterId) return null;
  return readMemory().branch[characterId] ?? null;
}

export function rememberLastSkillBranch(characterId: string, branchId: string): void {
  if (!characterId || !branchId) return;
  const memory = readMemory();
  if (memory.branch[characterId] === branchId) return;
  memory.branch[characterId] = branchId;
  writeMemory(memory);
}

/** Last inspected skill node per character so reopening returns to the same spot. */
export function loadLastSkillNode(characterId: string): string | null {
  if (!characterId) return null;
  return readMemory().node[characterId] ?? null;
}

export function rememberLastSkillNode(characterId: string, nodeId: string): void {
  if (!characterId || !nodeId) return;
  const memory = readMemory();
  if (memory.node[characterId] === nodeId) return;
  memory.node[characterId] = nodeId;
  writeMemory(memory);
}

export function clearSkillTreeMemory(): void {
  writeMemory(emptyMemory());
}
