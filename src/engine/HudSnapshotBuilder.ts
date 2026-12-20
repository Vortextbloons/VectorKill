import { getCharacterConfig } from '../data/characters';
import { getEnemyArchetype } from '../data/enemies';
import { getItemDefinition } from '../data/items';
import { DOJO_MAP, getZoneAt } from '../data/maps';
import { getMutationDefinition } from '../data/mutations';
import { canUnlockSkillNode, getSkillTreeForCharacter } from '../data/skillTrees';
import type {
  HudAbilityState,
  HudChoice,
  HudMinimapPoint,
  HudSkillBranch,
  HudSnapshot,
} from '../data/types';
import { getWeaponConfig } from '../data/weapons';
import { deriveCombatSummary } from '../data/weaponStats';
import { getDifficultyLabel, getEnemyLevel, type WaveDirector } from './WaveDirector';
import type { World } from './world/World';

const NO_REWARDS: readonly HudChoice[] = [];

function buildSkillBranches(world: World): {
  branches: HudSkillBranch[];
  totalInvested: number;
  totalMax: number;
} {
  const tree = getSkillTreeForCharacter(world.character.id);
  const p = world.player;
  let totalInvested = 0;
  let totalMax = 0;

  const branches: HudSkillBranch[] = tree.branches.map((b) => {
    let investedPoints = 0;
    let maxPoints = 0;
    const nodes = b.nodes.map((n) => {
      const rank = p.skillRanks[n.id] ?? 0;
      investedPoints += rank;
      maxPoints += n.maxRank;
      return {
        id: n.id,
        branchId: n.branchId,
        tier: n.tier,
        name: n.name,
        description: n.description,
        shape: n.shape,
        isKeystone: n.isKeystone,
        rank,
        maxRank: n.maxRank,
        currentEffect: rank > 0 && n.formatRank ? n.formatRank(rank) : '',
        nextEffect: rank < n.maxRank && n.formatRank ? n.formatRank(rank + 1) : '',
        unlocked: rank > 0,
        maxed: rank >= n.maxRank,
        canUnlock: canUnlockSkillNode(world.character.id, n.id, p.skillRanks, p.skillPoints),
        prereqIds: n.prereqIds,
        prereqMode: n.prereqMode,
        x: n.x,
        y: n.y,
        accentHex: n.accentHex,
      };
    });
    totalInvested += investedPoints;
    totalMax += maxPoints;
    return {
      id: b.id,
      name: b.name,
      slotLabel: b.slotLabel,
      accentHex: b.accentHex,
      investedPoints,
      maxPoints,
      nodes,
    };
  });

  return { branches, totalInvested, totalMax };
}

function buildAbilityHud(
  world: World,
  slot: 0 | 1,
): HudAbilityState {
  const ab = world.character.abilities[slot];
  const rt = world.player.abilities[slot];
  return {
    id: ab.id,
    slot,
    name: ab.name,
    keyLabel: ab.keyLabel,
    description: ab.description,
    flashing: rt.flashTimer > 0,
    charges: rt.charges,
    maxCharges: rt.maxCharges,
    cooldownLeft: rt.cooldownLeft,
    cooldownMax: rt.cooldownMax,
    accentHex: ab.accentHex,
  };
}

/**
 * Generates initial HUD state directly from authoritative registries so UI defaults
 * can never drift from character, weapon, map, or skill-tree definitions.
 */
export function createInitialHudSnapshot(characterId = 'kensei'): HudSnapshot {
  const char = getCharacterConfig(characterId);
  const weapon = getWeaponConfig(char.weaponId);
  const tree = getSkillTreeForCharacter(char.id);
  const zone = getZoneAt(DOJO_MAP, 0, 0);
  const cs = weapon.stats;
  const summary = deriveCombatSummary(cs);
  const totalSkillPointsMax = tree.branches.reduce(
    (sum, branch) => sum + branch.nodes.reduce((s, n) => s + n.maxRank, 0),
    0,
  );
  const ab0 = char.abilities[0];
  const ab1 = char.abilities[1];

  return {
    phase: 'TITLE',
    characterId: char.id,
    characterName: char.name,
    weaponName: weapon.name,
    passiveName: char.passive.name,
    passiveShortLabel: char.passive.shortLabel,
    passiveAccentHex: char.passive.accentHex,
    passiveOverdrive: false,
    hp: char.maxHp,
    maxHp: char.maxHp,
    xp: 0,
    xpToNext: 18,
    level: 1,
    recentRewards: NO_REWARDS,
    shieldHp: char.passive.baseShield ?? 0,
    shieldMax: char.passive.baseShield ?? 0,
    elapsedSeconds: 0,
    kills: 0,
    eliteKills: 0,
    nextChestKills: 20,
    prevChestKills: 0,
    momentum: 0,
    skillPoints: 0,
    skillTreeName: tree.name,
    skillTreeOriginName: tree.originName,
    skillTreeOriginX: tree.originX,
    skillTreeOriginY: tree.originY,
    totalSkillPointsInvested: 0,
    totalSkillPointsMax,
    skillBranches: [],
    abilities: [
      {
        id: ab0.id,
        slot: 0,
        name: ab0.name,
        keyLabel: ab0.keyLabel,
        description: ab0.description,
        charges: ab0.maxCharges,
        maxCharges: ab0.maxCharges,
        flashing: false,
        cooldownLeft: 0,
        cooldownMax: ab0.cooldown,
        accentHex: ab0.accentHex,
      },
      {
        id: ab1.id,
        slot: 1,
        name: ab1.name,
        keyLabel: ab1.keyLabel,
        description: ab1.description,
        charges: ab1.maxCharges,
        maxCharges: ab1.maxCharges,
        flashing: false,
        cooldownLeft: 0,
        cooldownMax: ab1.cooldown,
        accentHex: ab1.accentHex,
      },
    ],
    isItemChest: false,
    activeChestRarity: null,
    chestRevealStage: 'none',
    chestRevealCount: 0,
    activeMutations: [],
    activeItems: [],
    stats: {
      damage: Math.round(cs.damage),
      attackRate: summary.attackRate,
      dpsEstimate: Math.round(summary.dpsEstimate),
      critChance: cs.critChance,
      critMultiplier: cs.critMultiplier,
      projectileCount: cs.projectileCount,
      pierce: cs.pierce,
      area: cs.area,
      range: Math.round(cs.range),
      projectileSpeed: Math.round(cs.projectileSpeed),
      knockbackXY: Math.round(cs.knockbackXY),
      knockbackZ: Math.round(cs.knockbackZ),
      moveSpeed: Math.round(char.moveSpeed * cs.moveSpeedMult),
      magnetRadius: Math.round(cs.magnetRadius),
      damageReduction: cs.damageReduction,
      displacementResist: cs.displacementResist,
      abilityCooldownMult: cs.abilityCooldownMult,
      phoenixCooldown: 0,
      hasPhoenix: false,
    },
    pendingChoices: [],
    muted: false,
    bestTimeSeconds: 0,
    bestKills: 0,
    wavePhase: 'burst',
    nextEliteSeconds: 0,
    enemyLevel: 1,
    difficultyLabel: '',
    boss: null,
    nextBoss: null,
    damageDealt: 0,
    pillarsBroken: 0,
    zoneId: zone.id,
    zoneName: zone.name,
    zoneAccentHex: zone.accentHex,
    wrathBuffSeconds: 0,
    slipstreamSeconds: 0,
    mapHalfWidth: DOJO_MAP.halfWidth,
    mapHalfHeight: DOJO_MAP.halfHeight,
    playerX: 0,
    playerY: 0,
    playerFacingAngle: 0,
    shrineDots: [],
    eliteDots: [],
    chestDots: [],
    brazierDots: [],
    shrinesActivated: 0,
  };
}

function buildProgression(w: World) {
  return {
    revision: w.progression.revision,
    points: w.player.skillPoints,
    skills: buildSkillBranches(w),
    activeMutations: w.activeMutations.map((u) => {
      const def = getMutationDefinition(u.id);
      const cat = def?.category ?? (def?.weaponId ? 'weapon' : 'universal');
      const slotBadge =
        def?.slotBadge ?? (cat === 'weapon' ? 'WEAPON' : cat === 'passive' ? 'PASSIVE' : cat === 'ability' ? 'ABILITY' : 'UNIVERSAL');
      return {
        id: u.id,
        name: def?.name ?? u.id,
        description: def?.description ?? '',
        locksOut: def?.locksOut,
        slotBadge,
        stacks: u.stacks,
        maxStacks: def?.maxStacks ?? 999,
        infinite: def?.infinite ?? true,
        tags: def ? [...def.tags] : [],
        isMutation: true,
        accentColor: def?.accentColor ?? '#38bdf8',
      };
    }),
    activeItems: w.activeItems.map((u) => {
      const def = getItemDefinition(u.id);
      return {
        id: u.id,
        name: def?.name ?? u.id,
        description: def?.description ?? '',
        synergyHint: def?.synergyHint,
        stacks: u.stacks,
        maxStacks: def?.maxStacks ?? 999,
        infinite: def?.infinite ?? true,
        tags: def ? [...def.tags] : [],
        isMutation: false,
        rarity: def?.rarity ?? 'common',
        accentColor: def?.accentColor ?? '#94a3b8',
      };
    }),
  };
}

const progressionCache = new WeakMap<World, ReturnType<typeof buildProgression>>();

function progressionSnapshot(w: World) {
  let cached = progressionCache.get(w);
  if (!cached || cached.revision !== w.progression.revision || cached.points !== w.player.skillPoints) {
    cached = buildProgression(w);
    progressionCache.set(w, cached);
  }
  return cached;
}

export function buildHudSnapshot(
  w: World,
  waves: WaveDirector,
  muted: boolean,
  recentRewards: readonly HudChoice[],
  rewardsUntil: number,
): HudSnapshot {
  const p = w.player;
  const progression = progressionSnapshot(w);
  const zone = getZoneAt(w.map, p.x, p.y);
  const tree = getSkillTreeForCharacter(w.character.id);
  const { branches: skillBranches, totalInvested: totalSkillPointsInvested, totalMax: totalSkillPointsMax } =
    progression.skills;

  const boss = waves.activeBoss;
  const bossArchetype = boss ? getEnemyArchetype(boss.archetypeId) : undefined;
  const phases = bossArchetype?.boss?.phases;
  const nextBoss = waves.nextBoss;
  const enemyLevel = getEnemyLevel(w.elapsedSeconds, p.level);

  const eliteDots: HudMinimapPoint[] = [];
  for (let i = 0; i < w.activeEnemyCount; i++) {
    const e = w.enemies[i]!;
    if (e.active && (e.isElite || e === boss) && e.state === 'alive') {
      eliteDots.push({ x: e.x, y: e.y });
    }
  }

  const chestDots: HudMinimapPoint[] = [];
  for (let i = 0; i < w.activeChestCount; i++) {
    const chest = w.chests[i]!;
    if (chest.active) {
      chestDots.push({ x: chest.x, y: chest.y, rarity: chest.rarity });
    }
  }

  const brazierDots: HudMinimapPoint[] = [];
  for (let i = 0; i < w.braziers.length; i++) {
    const b = w.braziers[i]!;
    if (!b.destroyed) {
      brazierDots.push({ x: b.x, y: b.y });
    }
  }

  const cs = w.computedWeaponStats;
  const summary = deriveCombatSummary(cs);

  return {
    phase: w.phase,
    characterId: w.character.id,
    characterName: w.character.name,
    weaponName: w.weapon.name,
    passiveName: w.character.passive.name,
    passiveShortLabel: w.character.passive.shortLabel,
    passiveAccentHex: w.character.passive.accentHex,
    passiveOverdrive: p.momentum >= 0.99 || p.passiveOverdriveTimer > 0,
    hp: Math.ceil(p.hp),
    maxHp: p.maxHp,
    xp: Math.floor(p.xp),
    xpToNext: p.xpToNext,
    level: p.level,
    recentRewards: w.elapsedSeconds < rewardsUntil ? recentRewards : NO_REWARDS,
    shieldHp: p.shieldHp,
    shieldMax: p.shieldMax,
    elapsedSeconds: w.elapsedSeconds,
    kills: w.kills,
    eliteKills: w.eliteKills,
    nextChestKills: w.nextChestKills,
    prevChestKills: w.prevChestKills,
    momentum: p.momentum,
    skillPoints: p.skillPoints,
    skillTreeName: tree.name,
    skillTreeOriginName: tree.originName,
    skillTreeOriginX: tree.originX,
    skillTreeOriginY: tree.originY,
    totalSkillPointsInvested,
    totalSkillPointsMax,
    skillBranches,
    abilities: [buildAbilityHud(w, 0), buildAbilityHud(w, 1)],
    isItemChest: w.isItemChestOpen,
    activeChestRarity: w.activeChestRarity,
    chestRevealStage: w.chestRevealStage,
    chestRevealCount: w.chestRevealCount,
    activeMutations: progression.activeMutations,
    activeItems: progression.activeItems,
    stats: {
      damage: Math.round(cs.damage),
      attackRate: summary.attackRate,
      dpsEstimate: Math.round(summary.dpsEstimate),
      critChance: cs.critChance,
      critMultiplier: cs.critMultiplier,
      projectileCount: cs.projectileCount,
      pierce: cs.pierce,
      area: cs.area,
      range: Math.round(cs.range),
      projectileSpeed: Math.round(cs.projectileSpeed),
      knockbackXY: Math.round(cs.knockbackXY),
      knockbackZ: Math.round(cs.knockbackZ),
      moveSpeed: Math.round(p.moveSpeed),
      magnetRadius: Math.round(p.magnetRadius),
      damageReduction: cs.damageReduction,
      displacementResist: cs.displacementResist,
      abilityCooldownMult: cs.abilityCooldownMult,
      phoenixCooldown: p.phoenixKillsLeft,
      hasPhoenix: w.statResolver.hasReviveItem,
    },
    pendingChoices: w.pendingChoices.map((c) => ({ ...c, tags: [...c.tags] })),
    muted,
    bestTimeSeconds: w.bestTimeSeconds,
    bestKills: w.bestKills,
    wavePhase: w.wavePhase,
    nextEliteSeconds: w.nextEliteSeconds,
    enemyLevel,
    difficultyLabel: getDifficultyLabel(enemyLevel),
    boss:
      boss && bossArchetype && phases
        ? {
            name: bossArchetype.name,
            phase: boss.bossPhase + 1,
            phaseName: phases[boss.bossPhase]!.name,
            phaseCount: phases.length,
            phaseBreaks: phases.slice(1).map((phase) => phase.healthThreshold),
            health: Math.max(0, boss.hp / boss.maxHp),
            arriving: boss.spawnDelay > 0,
            color: '#' + bossArchetype.appearance.accentColor.toString(16).padStart(6, '0'),
          }
        : null,
    nextBoss: nextBoss?.boss
      ? {
          name: nextBoss.name,
          earliestSeconds: nextBoss.boss.earliestSeconds,
          requiredLevel: nextBoss.boss.playerLevel,
          arrivalSeconds: w.elapsedSeconds + waves.getNextBossSeconds(w),
        }
      : null,
    damageDealt: Math.round(w.damageDealt),
    pillarsBroken: w.pillarsBroken,
    zoneId: zone.id,
    zoneName: zone.name,
    zoneAccentHex: zone.accentHex,
    wrathBuffSeconds: p.wrathBuffTimer,
    slipstreamSeconds: p.slipstreamTimer,
    mapHalfWidth: w.map.halfWidth,
    mapHalfHeight: w.map.halfHeight,
    playerX: p.x,
    playerY: p.y,
    playerFacingAngle: p.facingAngle,
    shrineDots: w.shrines.map((s) => ({
      id: s.id,
      kind: s.kind,
      x: s.x,
      y: s.y,
      ready: s.cooldownLeft <= 0,
      progress: s.chargeProgress,
      accentHex: s.accentHex,
    })),
    eliteDots,
    chestDots,
    brazierDots,
    shrinesActivated: w.shrinesActivated,
  };
}
