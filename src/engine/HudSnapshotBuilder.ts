import { HUD_BUFF_DEFS } from '../data/buffs';
import { getCharacterConfig } from '../data/characters';
import { resolveSkillTree } from '../data/loadouts';
import { getEnemyArchetype } from '../data/enemies';
import { getItemDefinition } from '../data/items';
import { DOJO_MAP, getZoneAt } from '../data/maps';
import { getPassiveHudSpec } from '../data/passiveHud';
import { getMutationDefinition } from '../data/mutations';
import { activeSynergyDefs, computeSynergyMask } from '../data/visualSynergies';
import { canUnlockSkillNode, getSkillPointCap, getSkillTreeForCharacter } from '../data/skillTrees';
import type {
  HudAbilityState,
  HudBuff,
  HudBuffDefinition,
  HudChoice,
  HudMinimapPoint,
  HudSkillBranch,
  HudSnapshot,
} from '../data/types';
import { getWeaponConfig } from '../data/weapons';
import { isPrismWeapon } from '../data/weaponBehavior';
import { deriveCombatSummary } from '../data/weaponStats';
import { readBestScores } from './ScorePersistence';
import { settingsStore } from './SettingsStore';
import { getDifficultyLabel, getEnemyLevel, type WaveDirector } from './WaveDirector';
import { getNullFieldRemaining } from './combat/StatusEffectSystem';
import { xpToNextLevel } from './world/EntityFactories';
import type { World } from './world/World';

const NO_REWARDS: readonly HudChoice[] = [];
const NO_BUFFS: readonly HudBuff[] = [];

function pushTimedBuff(out: HudBuff[], def: HudBuffDefinition, seconds: number): void {
  if (seconds <= 0) return;
  out.push({
    id: def.id,
    name: def.name,
    icon: def.icon,
    accentHex: def.accentHex,
    kind: def.kind,
    secondsLeft: seconds,
    fraction: Math.min(1, Math.max(0, seconds / Math.max(0.01, def.duration))),
  });
}

function pushReadyBuff(out: HudBuff[], def: HudBuffDefinition): void {
  out.push({
    id: def.id,
    name: def.name,
    icon: def.icon,
    accentHex: def.accentHex,
    kind: def.kind,
    secondsLeft: null,
    fraction: 1,
  });
}

const nullFieldScratch = { remaining: 0, duration: 0 };

function buildHudBuffs(w: World): readonly HudBuff[] {
  const p = w.player;
  const out: HudBuff[] = [];
  pushTimedBuff(out, HUD_BUFF_DEFS.chill, p.chillTimer);
  // Null Field suppression is positional (no player timer): surface it as a debuff
  // for exactly as long as the player stands inside a field, draining with the field.
  if (getNullFieldRemaining(w, p.x, p.y, nullFieldScratch)) {
    const def = HUD_BUFF_DEFS.null_field;
    const secondsLeft = Math.max(0, nullFieldScratch.remaining);
    out.push({
      id: def.id,
      name: def.name,
      icon: def.icon,
      accentHex: def.accentHex,
      kind: def.kind,
      secondsLeft,
      fraction: Math.min(1, Math.max(0, secondsLeft / Math.max(0.01, nullFieldScratch.duration))),
    });
  }
  pushTimedBuff(out, HUD_BUFF_DEFS.wrath, p.wrathBuffTimer);
  pushTimedBuff(out, HUD_BUFF_DEFS.slipstream, p.slipstreamTimer);
  pushTimedBuff(out, HUD_BUFF_DEFS.adrenaline, p.adrenalineTimer);
  pushTimedBuff(out, HUD_BUFF_DEFS.riposte, p.riposteBuffTimer);
  pushTimedBuff(out, HUD_BUFF_DEFS.skirmisher, p.skirmisherBuffTimer);
  pushTimedBuff(out, HUD_BUFF_DEFS.metronome, p.metronomeTimer);
  pushTimedBuff(out, HUD_BUFF_DEFS.crimson_price, p.crimsonPriceTimer);
  pushTimedBuff(out, HUD_BUFF_DEFS.tempest_echo, p.tempestEchoWindowTimer);
  pushTimedBuff(out, HUD_BUFF_DEFS.ghost_anchor, p.ghostAnchorTimer);
  if (p.kineticCritReady) pushReadyBuff(out, HUD_BUFF_DEFS.kinetic_crit);
  if (p.staticCharge >= 1) pushReadyBuff(out, HUD_BUFF_DEFS.static_ready);
  if (w.statResolver.hasReviveItem && p.phoenixKillsLeft <= 0) {
    pushReadyBuff(out, HUD_BUFF_DEFS.phoenix_ready);
  }
  return out.length > 0 ? out : NO_BUFFS;
}

// PlayerState is replaced on reset, so keying by player gives a free baseline reset.
interface PassiveTrendState {
  momentum: number;
  trend: 1 | 0 | -1;
  /** Hold the last direction briefly so rapid snapshot pushes don't flicker the HUD. */
  holdUntil: number;
}
const lastPlayerMomentum = new WeakMap<object, PassiveTrendState>();

function passiveTrendFor(w: World): 1 | 0 | -1 {
  const p = w.player;
  const now = w.elapsedSeconds;
  const prev = lastPlayerMomentum.get(p);
  if (prev === undefined) {
    lastPlayerMomentum.set(p, { momentum: p.momentum, trend: 0, holdUntil: 0 });
    return 0;
  }
  const delta = p.momentum - prev.momentum;
  prev.momentum = p.momentum;
  if (delta > 0.002) {
    prev.trend = 1;
    prev.holdUntil = now + 0.3;
    return 1;
  }
  if (delta < -0.002) {
    prev.trend = -1;
    prev.holdUntil = now + 0.3;
    return -1;
  }
  if (now <= prev.holdUntil) return prev.trend;
  prev.trend = 0;
  return 0;
}

function buildSkillBranches(world: World): {
  branches: HudSkillBranch[];
  totalInvested: number;
  totalMax: number;
} {
  const tree = resolveSkillTree(world.character.id, world.loadout);
  const p = world.player;
  let totalInvested = 0;
  const totalMax = tree.branches
    .map((b) => b.nodes.reduce((sum, n) => sum + n.maxRank, 0))
    .sort((a, b) => b - a)
    .slice(0, 2)
    .reduce((s, v) => s + v, 0);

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

function buildAbilityHud(world: World, slot: 0 | 1): HudAbilityState {
  const ab = world.character.abilities[slot];
  const rt = world.player.abilities[slot];
  return {
    id: ab.id,
    slot,
    name: ab.name,
    iconId: ab.iconId,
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
  const totalSkillPointsMax = getSkillPointCap(char.id);
  const ab0 = char.abilities[0];
  const ab1 = char.abilities[1];
  const passiveHud = getPassiveHudSpec(char.passive.id);
  const bestScores = readBestScores();

  return {
    phase: 'TITLE',
    characterId: char.id,
    characterName: char.name,
    weaponName: weapon.name,
    passiveId: char.passive.id,
    passiveName: char.passive.name,
    passiveAccentHex: char.passive.accentHex,
    passiveActiveTitle: passiveHud.activeTitle,
    passiveOverdrive: false,
    passiveOverdriveSeconds: 0,
    passiveTrend: 0,
    hp: char.maxHp,
    maxHp: char.maxHp,
    xp: 0,
    xpToNext: xpToNextLevel(1),
    level: 1,
    recentRewards: NO_REWARDS,
    shieldHp: char.passive.baseShield ?? 0,
    shieldMax: char.passive.baseShield ?? 0,
    shieldRecharging: false,
    shieldDelaySeconds: 0,
    redlineHeat: 0,
    buffs: NO_BUFFS,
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
        iconId: ab0.iconId,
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
        iconId: ab1.iconId,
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
    mutationRollMode: null,
    activeChestRarity: null,
    chestRevealStage: 'none',
    chestRevealCount: 0,
    activeMutations: [],
    activeItems: [],
    activeSynergies: [],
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
    muted: settingsStore.get().muted,
    bestTimeSeconds: bestScores.time,
    bestKills: bestScores.kills,
    wavePhase: 'burst',
    nextEliteSeconds: 0,
    enemyLevel: 1,
    difficultyLabel: '',
    boss: null,
    nextBoss: null,
    damageDealt: 0,
    highestHitDealt: 0,
    damageTaken: 0,
    highestHitTaken: 0,
    healingDone: 0,
    hitsLanded: 0,
    critHits: 0,
    hitsTaken: 0,
    bossKills: 0,
    revivesUsed: 0,
    pillarsBroken: 0,
    zoneId: zone.id,
    zoneName: zone.name,
    zoneAccentHex: zone.accentHex,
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
        def?.slotBadge ??
        (cat === 'weapon' ? 'WEAPON' : cat === 'passive' ? 'PASSIVE' : cat === 'ability' ? 'ABILITY' : 'UNIVERSAL');
      return {
        id: u.id,
        name: def?.name ?? u.id,
        description: def?.description ?? '',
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
    activeSynergies: activeSynergyDefs(
      computeSynergyMask(w.activeMutations, w.activeItems, w.player.skillRanks, w.character.id),
    ).map((def) => ({
      id: def.id,
      name: def.name,
      description: def.description,
      accentA: def.accentA,
      accentB: def.accentB,
    })),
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
  const {
    branches: skillBranches,
    totalInvested: totalSkillPointsInvested,
    totalMax: totalSkillPointsMax,
  } = progression.skills;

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
  const passiveHud = getPassiveHudSpec(w.character.passive.id);
  const prism = isPrismWeapon(w.weaponBehavior) ? w.weaponBehavior : null;

  return {
    phase: w.phase,
    characterId: w.character.id,
    characterName: w.character.name,
    weaponName: w.weapon.name,
    passiveId: w.character.passive.id,
    passiveName: w.character.passive.name,
    passiveAccentHex: w.character.passive.accentHex,
    passiveActiveTitle: passiveHud.activeTitle,
    passiveOverdrive: p.momentum >= 0.99 || p.passiveOverdriveTimer > 0,
    passiveOverdriveSeconds: p.passiveOverdriveTimer,
    passiveTrend: passiveTrendFor(w),
    hp: Math.ceil(p.hp),
    maxHp: p.maxHp,
    xp: Math.floor(p.xp),
    xpToNext: p.xpToNext,
    level: p.level,
    recentRewards: w.elapsedSeconds < rewardsUntil ? recentRewards : NO_REWARDS,
    shieldHp: p.shieldHp,
    shieldMax: p.shieldMax,
    shieldRecharging: p.shieldMax > 0 && p.shieldHp < p.shieldMax && p.shieldDelayTimer <= 0,
    shieldDelaySeconds: p.shieldDelayTimer,
    redlineHeat: p.redlineHeat,
    prismFacet: prism ? prism.getFacet() : undefined,
    prismAmmo: prism ? prism.getAmmo() : undefined,
    prismMaxAmmo: prism ? prism.getMaxAmmo() : undefined,
    prismReloadProgress: prism ? prism.getReloadProgress() : undefined,
    prismReloading: prism ? prism.isReloading() : undefined,
    prismTriadSeconds: prism ? prism.getTriadTimer() : undefined,
    prismActiveLenses: prism ? prism.getActiveLensCount() : undefined,
    shadowEchoCount: p.shadowEchoCount ?? 0,
    thermalHeat: p.thermalActive ? (p.thermalHeat ?? 0) : undefined,
    thermalOverheated: p.thermalActive ? Boolean(p.thermalOverheated) : undefined,
    thermalBand: p.thermalActive ? (p.thermalBand ?? 0) : undefined,
    thermalBandLockSeconds: p.thermalActive ? (p.thermalBandLockTimer ?? 0) : undefined,
    thermalSupercharged: p.thermalActive ? (p.thermalSuperchargeTimer ?? 0) > 0 : undefined,
    loadout: { ...w.loadout },
    buffs: buildHudBuffs(w),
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
    mutationRollMode: w.isItemChestOpen ? null : w.progression.activeMutationRollMode,
    activeChestRarity: w.activeChestRarity,
    chestRevealStage: w.chestRevealStage,
    chestRevealCount: w.chestRevealCount,
    activeMutations: progression.activeMutations,
    activeItems: progression.activeItems,
    activeSynergies: progression.activeSynergies,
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
    highestHitDealt: Math.round(w.highestHitDealt),
    damageTaken: Math.round(w.damageTaken),
    highestHitTaken: Math.round(w.highestHitTaken),
    healingDone: Math.round(w.healingDone),
    hitsLanded: w.hitsLanded,
    critHits: w.critHits,
    hitsTaken: w.hitsTaken,
    bossKills: w.bossKills,
    revivesUsed: w.revivesUsed,
    pillarsBroken: w.pillarsBroken,
    zoneId: zone.id,
    zoneName: zone.name,
    zoneAccentHex: zone.accentHex,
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
