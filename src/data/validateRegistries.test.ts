import { describe, expect, it } from 'vitest';
import { ABILITY_BEHAVIORS } from './abilities';
import { CHARACTERS } from './characters';
import { ENEMY_LIST } from './enemies';
import { ITEMS } from './items';
import { MUTATIONS } from './mutations';
import { PASSIVE_BEHAVIORS } from './passives';
import { SKILL_TREES } from './skillTrees';
import { WEAPON_BEHAVIORS } from './weaponBehaviors';
import { WEAPONS } from './weapons';

// Cross-registry sanity validator (test-only: no production code imports this).

interface ValidationIssue {
  registry: string;
  id: string;
  message: string;
}

function validateRegistries(): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  const checkUnique = (registry: string, ids: string[]): void => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (!id || id.trim().length === 0) {
        issues.push({ registry, id, message: 'ID must be non-empty' });
        continue;
      }
      if (seen.has(id)) {
        issues.push({ registry, id, message: `Duplicate ID "${id}"` });
      }
      seen.add(id);
    }
  };

  // Weapons (including behavior and presentation registration)
  const weaponIds = Object.keys(WEAPONS);
  checkUnique('weapons', weaponIds);
  for (const [key, w] of Object.entries(WEAPONS)) {
    if (w.id !== key) {
      issues.push({ registry: 'weapons', id: key, message: `Weapon id "${w.id}" does not match key "${key}"` });
    }
    if (!(key in WEAPON_BEHAVIORS)) {
      issues.push({ registry: 'weapons', id: key, message: `Missing weapon behavior registration for "${key}"` });
    }
    if (w.projectile.radius <= 0 || w.projectile.collisionScale <= 0 || w.projectile.trailInterval <= 0) {
      issues.push({ registry: 'weapons', id: key, message: 'Projectile profile values must be positive' });
    }
    if (w.animation.attackDuration <= 0) {
      issues.push({ registry: 'weapons', id: key, message: 'Animation attackDuration must be positive' });
    }
  }

  // Characters, passives, and abilities
  checkUnique(
    'characters',
    CHARACTERS.map((c) => c.id),
  );
  for (const c of CHARACTERS) {
    if (!(c.weaponId in WEAPONS)) {
      issues.push({ registry: 'characters', id: c.id, message: `Unknown weaponId "${c.weaponId}"` });
    }
    if (!(c.passive.id in PASSIVE_BEHAVIORS)) {
      issues.push({ registry: 'characters', id: c.id, message: `Unknown passive behavior "${c.passive.id}"` });
    }
    for (const ab of c.abilities) {
      if (!(ab.kind in ABILITY_BEHAVIORS)) {
        issues.push({ registry: 'abilities', id: ab.id, message: `Unknown ability behavior "${ab.kind}"` });
      }
      if (ab.requiredWeaponId && ab.requiredWeaponId !== c.weaponId) {
        issues.push({
          registry: 'abilities',
          id: ab.id,
          message: `Ability "${ab.id}" requires weapon "${ab.requiredWeaponId}" but character "${c.id}" uses "${c.weaponId}"`,
        });
      }
      if (ab.cooldown <= 0 || ab.maxCharges < 1) {
        issues.push({ registry: 'abilities', id: ab.id, message: 'Invalid cooldown or maxCharges' });
      }
    }
  }

  // Items
  checkUnique(
    'items',
    ITEMS.map((i) => i.id),
  );
  for (const item of ITEMS) {
    if (!Number.isInteger(item.maxStacks) || item.maxStacks < 1) {
      issues.push({ registry: 'items', id: item.id, message: `Invalid maxStacks: ${item.maxStacks}` });
    }
  }

  // Mutations
  checkUnique(
    'mutations',
    MUTATIONS.map((m) => m.id),
  );
  for (const mut of MUTATIONS) {
    if (!Number.isInteger(mut.maxStacks) || mut.maxStacks < 1) {
      issues.push({ registry: 'mutations', id: mut.id, message: `Invalid maxStacks: ${mut.maxStacks}` });
    }
    if (mut.weaponId && !(mut.weaponId in WEAPONS)) {
      issues.push({ registry: 'mutations', id: mut.id, message: `Unknown weaponId "${mut.weaponId}"` });
    }
    if (mut.characterId && !CHARACTERS.some((c) => c.id === mut.characterId)) {
      issues.push({ registry: 'mutations', id: mut.id, message: `Unknown characterId "${mut.characterId}"` });
    }
    if (mut.incompatibleWith) {
      for (const other of mut.incompatibleWith) {
        if (!MUTATIONS.some((m) => m.id === other)) {
          issues.push({ registry: 'mutations', id: mut.id, message: `Unknown incompatibleWith "${other}"` });
        }
      }
    }
  }

  // Skill trees: unique IDs, valid character, valid prereqs, acyclic graph
  const allSkillIds: string[] = [];
  for (const [charKey, tree] of Object.entries(SKILL_TREES)) {
    if (!CHARACTERS.some((c) => c.id === tree.characterId)) {
      issues.push({ registry: 'skillTrees', id: charKey, message: `Unknown characterId "${tree.characterId}"` });
    }
    const nodes = tree.branches.flatMap((b) => b.nodes);
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const checkCycle = (id: string, stack: Set<string>): boolean => {
      if (stack.has(id)) return true;
      stack.add(id);
      const node = byId.get(id);
      if (node) {
        for (const pid of node.prereqIds) {
          if (checkCycle(pid, stack)) return true;
        }
      }
      stack.delete(id);
      return false;
    };
    for (const n of nodes) {
      allSkillIds.push(n.id);
      if (!Number.isInteger(n.maxRank) || n.maxRank < 1) {
        issues.push({ registry: 'skillTrees', id: n.id, message: `Invalid maxRank: ${n.maxRank}` });
      }
      for (const pid of n.prereqIds) {
        if (!byId.has(pid)) {
          issues.push({ registry: 'skillTrees', id: n.id, message: `Missing prerequisite "${pid}"` });
        }
      }
      if (checkCycle(n.id, new Set())) {
        issues.push({ registry: 'skillTrees', id: n.id, message: `Circular prerequisite detected at "${n.id}"` });
      }
    }
  }
  checkUnique('skillNodes', allSkillIds);

  // Enemies
  checkUnique(
    'enemies',
    ENEMY_LIST.map((e) => e.id),
  );
  for (const e of ENEMY_LIST) {
    if (e.maxHp <= 0 || e.speed <= 0 || e.radius <= 0) {
      issues.push({ registry: 'enemies', id: e.id, message: 'Core stats (maxHp, speed, radius) must be positive' });
    }
    if (
      e.appearance.heightScale <= 0 ||
      e.appearance.widthScale <= 0 ||
      e.appearance.strokeWidth <= 0 ||
      e.appearance.headRadius <= 0
    ) {
      issues.push({ registry: 'enemies', id: e.id, message: 'Appearance dimensions must be positive' });
    }
    if (e.spawn.cost <= 0 || e.spawn.baseWeight <= 0) {
      issues.push({ registry: 'enemies', id: e.id, message: 'Spawn cost and baseWeight must be positive' });
    }
    if (e.movement.kind === 'skirmish' && (!e.movement.preferredRange || e.movement.preferredRange <= 0)) {
      issues.push({ registry: 'enemies', id: e.id, message: 'Skirmish movement requires positive preferredRange' });
    }
    if (e.attack.kind === 'slam' && (!e.attack.radius || !e.attack.windup || !e.attack.cooldown)) {
      issues.push({ registry: 'enemies', id: e.id, message: 'Slam attack requires radius, windup, and cooldown' });
    }
    if (
      e.attack.kind === 'dash' &&
      (!e.attack.speedMult || !e.attack.windup || !e.attack.duration || !e.attack.cooldown)
    ) {
      issues.push({
        registry: 'enemies',
        id: e.id,
        message: 'Dash attack requires speedMult, windup, duration, and cooldown',
      });
    }
    if (
      e.attack.kind === 'ranged' &&
      (!e.attack.projectileSpeed || !e.attack.projectileDamage || !e.attack.windup || !e.attack.cooldown)
    ) {
      issues.push({
        registry: 'enemies',
        id: e.id,
        message: 'Ranged attack requires projectileSpeed, projectileDamage, windup, and cooldown',
      });
    }
    if (
      e.attack.kind === 'summon' &&
      (!e.attack.windup || !e.attack.cooldown || !e.attack.summonCount || !e.attack.summonArchetype)
    ) {
      issues.push({
        registry: 'enemies',
        id: e.id,
        message: 'Summon attack requires windup, cooldown, summonCount, and summonArchetype',
      });
    }
    if (
      e.attack.kind === 'charge' &&
      (!e.attack.speedMult || !e.attack.windup || !e.attack.duration || !e.attack.cooldown || !e.attack.radius)
    ) {
      issues.push({
        registry: 'enemies',
        id: e.id,
        message: 'Charge attack requires speedMult, windup, duration, cooldown, and radius',
      });
    }
    if (
      e.attack.kind === 'null_field' &&
      (!e.attack.windup || !e.attack.cooldown || !e.attack.radius || !e.attack.fieldDuration)
    ) {
      issues.push({
        registry: 'enemies',
        id: e.id,
        message: 'Null field attack requires windup, cooldown, radius, and fieldDuration',
      });
    }
  }

  return issues;
}

describe('Data registry validation', () => {
  it('passes all cross-reference, uniqueness, behavior, and graph checks', () => {
    const issues = validateRegistries();
    expect(issues).toEqual([]);
  });
});
