import { describe, expect, it } from 'vitest';
import { ITEMS } from './items';
import { MUTATIONS } from './mutations';

// Guards against registry entries that ship without an implementation: a definition
// must either carry its own hooks or be referenced by implementation code elsewhere.
const rawModules = {
  ...import.meta.glob('../**/*.ts', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../**/*.svelte', { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>;

function toRel(key: string): string {
  let rel = key.replace(/\\/g, '/');
  if (rel.startsWith('/src/')) rel = rel.slice('/src/'.length);
  while (rel.startsWith('../')) rel = rel.slice('../'.length);
  return rel;
}

const files = Object.entries(rawModules).map(([key, text]) => ({ rel: toRel(key), text }));

function corpus(excluded: string[]): string {
  return files
    .filter((f) => !f.rel.endsWith('.test.ts') && !excluded.includes(f.rel))
    .map((f) => f.text)
    .join('\n');
}

const MUTATION_HOOKS = [
  'modifyStatsFlat',
  'modifyStatsMult',
  'modifyPassive',
  'modifyAbility',
  'getDamageMult',
  'onFire',
  'onUpdate',
  'onHit',
  'onKill',
  'onExpire',
  'onAbilityCast',
  'onPlayerHurt',
  'onTick',
] as const;

const ITEM_HOOKS = [
  'modifyStatsFlat',
  'modifyStatsMult',
  'getTargetDamageMult',
  'getIncomingDamageMult',
  'onMove',
  'onFire',
  'onHit',
  'onKill',
  'onEnemyLaunch',
  'onAbilityCast',
  'onPlayerDamaged',
  'onFatalDamage',
  'onEnemyAirborne',
  'onShieldBroken',
  'modifyShieldRechargeDelay',
  'onBonusDamage',
] as const;

function hasAnyHook(def: object, hooks: readonly string[]): boolean {
  return (
    hooks.some((h) => typeof (def as Record<string, unknown>)[h] === 'function') ||
    typeof (def as Record<string, unknown>).procBridge === 'object'
  );
}

describe('registry implementation coverage', () => {
  it('every mutation has hooks or an implementation reference outside its registry', () => {
    const text = corpus(['data/mutations.ts', 'ui/mutationIcons.ts']);
    for (const def of MUTATIONS) {
      const ok = hasAnyHook(def, MUTATION_HOOKS) || text.includes(`'${def.id}'`);
      expect(ok, def.id).toBe(true);
    }
  });

  it('every item has hooks or an implementation reference outside its registry', () => {
    const text = corpus(['data/items.ts', 'ui/itemIcons.ts']);
    for (const def of ITEMS) {
      const ok = hasAnyHook(def, ITEM_HOOKS) || text.includes(`'${def.id}'`);
      expect(ok, def.id).toBe(true);
    }
  });

  it('every AbilityParams field is consumed outside the type/reset plumbing', () => {
    const abilityTypes = files.find((f) => f.rel.endsWith('types/ability.ts'))?.text ?? '';
    const match = abilityTypes.match(/interface AbilityParams\s*\{([\s\S]*?)\n\}/);
    expect(match, 'AbilityParams interface').toBeTruthy();
    const fields = [...match![1]!.matchAll(/^\s+(\w+)[?:]/gm)].map((m) => m[1]!);
    expect(fields.length).toBeGreaterThan(40);
    const text = files
      .filter(
        (f) =>
          !f.rel.endsWith('.test.ts') && !f.rel.startsWith('data/types/') && f.rel !== 'engine/world/PlayerState.ts',
      )
      .map((f) => f.text)
      .join('\n');
    for (const field of fields) {
      expect(text.includes(field), field).toBe(true);
    }
  });

  it('every declared sim event has an audio handler', () => {
    const eventsText = files.find((f) => f.rel.endsWith('engine/Events.ts'))?.text ?? '';
    const union = eventsText.match(/SimEventType\s*=\s*([^;]+);/s)?.[1] ?? '';
    const types = [...union.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]!);
    expect(types.length).toBeGreaterThan(100);
    const audioText = files
      .filter((f) => f.rel.startsWith('engine/audio/') || f.rel === 'engine/AudioManager.ts')
      .map((f) => f.text)
      .join('\n');
    for (const t of types) {
      const quoted = audioText.includes(`'${t}'`) || audioText.includes(`"${t}"`);
      const key = new RegExp(`(?:^|\\n)\\s*${t}\\s*:`).test(audioText);
      expect(quoted || key, t).toBe(true);
    }
  });
});
