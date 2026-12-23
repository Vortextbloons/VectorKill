import { outgoingDamage } from './StatusEffectSystem';
import { ELITE_MODIFIERS, getEnemyArchetype } from '../../data/enemies';
import type {
  DamageSource,
  EliteModifierConfig,
  Enemy,
  EnemyArchetype,
  EnemyDeathKind,
  Projectile,
} from '../../data/types';
import { checkKillThresholdChest, spawnChest, spawnXpGem } from '../LootSystem';
import { spawnEnemyInWorld } from '../WaveDirector';
import type { World } from '../world/World';
import type { CombatHooks } from './CombatHooks';

const MAX_KILL_HOOK_DEPTH = 3;

export function normalizeDirection(rawX: number, rawY: number, out: { x: number; y: number }): void {
  const len = Math.hypot(rawX, rawY);
  if (len > 0.0001 && Number.isFinite(len)) {
    out.x = rawX / len;
    out.y = rawY / len;
  } else {
    out.x = 1;
    out.y = 0;
  }
}

/**
 * Centralized death handler:
 * - Normalizes knockback direction safely (fixes raw delta launch bug)
 * - Runs mutation & item onKill hooks for ALL player kill sources
 * - Guards against recursive chain-explosion loops via killDepth
 */
export class DeathSystem {
  private killDepth = 0;

  canTriggerCopy(): boolean {
    return this.killDepth < MAX_KILL_HOOK_DEPTH;
  }
  private readonly dirScratch = { x: 1, y: 0 };

  constructor(private readonly hooks: CombatHooks) {}

  reset(): void {
    this.killDepth = 0;
  }

  killEnemy(
    world: World,
    enemy: Enemy,
    rawDirX: number,
    rawDirY: number,
    fromPlayer: boolean,
    deathKind?: EnemyDeathKind,
    source: DamageSource = 'projectile',
    proj: Projectile | null = null,
    critTier = 0,
    damageDealt = 0,
    procCoeff = 1,
  ): void {
    if (enemy.state === 'dying') return;
    // Capture excess overkill damage BEFORE clamping hp to 0 (Soul Reaper: Overkill Conduit)
    const overkillDamage = Math.max(0, -enemy.hp);
    enemy.state = 'dying';
    enemy.hp = 0;

    normalizeDirection(rawDirX, rawDirY, this.dirScratch);
    const dirX = this.dirScratch.x;
    const dirY = this.dirScratch.y;

    const arch = getEnemyArchetype(enemy.archetypeId);
    const kind: EnemyDeathKind = deathKind ?? (enemy.isElite ? 'shatter' : arch.death.preferredKind);

    enemy.deathKind = kind;
    enemy.deathSplitAngle = Math.atan2(dirY, dirX);
    enemy.deathMaxTime = enemy.isElite ? 0.92 : kind === 'bisect' ? 0.78 : arch.death.baseDuration;
    enemy.deathTimer = enemy.deathMaxTime;
    enemy.bounced = false;
    enemy.hitFlashTimer = enemy.isElite ? 0.14 : 0.08;
    enemy.squash = 0.5;
    enemy.hitRecoilTimer = 0.22;
    enemy.hitRecoilDirX = dirX;
    enemy.hitRecoilDirY = dirY;

    const launchBoost = kind === 'bisect' ? 1.18 : kind === 'shatter' ? 0.65 : 1.05;
    const combatRng = world.rng.combat;
    enemy.vz = Math.max(enemy.vz, (195 + combatRng.next() * 95) * launchBoost);
    enemy.vx += dirX * (enemy.isElite ? 140 : 225) * launchBoost;
    enemy.vy += dirY * (enemy.isElite ? 140 : 225) * launchBoost;
    enemy.spinSpeed =
      (combatRng.next() > 0.5 ? 1 : -1) *
      (kind === 'bisect' ? 9 + combatRng.next() * 5 : kind === 'shatter' ? 3.5 : 11 + combatRng.next() * 6);

    world.kills++;
    world.relics.brew(world);
    if (fromPlayer) world.ordnance.onKill(world, enemy.x, enemy.y);
    world.travel.erase(world, 2);
    if (fromPlayer && world.player.phoenixKillsLeft > 0) {
      world.player.phoenixKillsLeft--;
      if (world.player.phoenixKillsLeft === 0) {
        world.recomputeStats();
        world.events.push('phoenix_ready', world.player.x, world.player.y, 28, 0, 0, 1, 0xfbbf24);
        world.spawnRingParticle(world.player.x, world.player.y, 16, 12, 86, 0xfbbf24, 0.36, true);
        world.spawnParticleBurst(
          world.player.x,
          world.player.y,
          24,
          14,
          0xf97316,
          70,
          210,
          2,
          5,
          0.2,
          0.45,
          -60,
          'ember',
          true,
        );
      }
    }
    if (fromPlayer && world.passiveParams.momentumOnKill > 0) {
      world.player.momentum = Math.min(1, world.player.momentum + world.passiveParams.momentumOnKill);
    }
    // Relentless: every 5th kill while in Flow State heals +10 HP
    if (
      fromPlayer &&
      world.skillMechanics.relentlessFlow &&
      (world.player.momentum >= 0.99 || world.player.passiveOverdriveTimer > 0)
    ) {
      world.player.flowKillCounter++;
      if (world.player.flowKillCounter >= 5) {
        world.player.flowKillCounter = 0;
        const p = world.player;
        const healed = world.healPlayer(10);
        if (healed > 0) {
          world.acquireDamageNumber(p.x, p.y, 56, healed, false, false, true);
          world.spawnLightningBolt(enemy.x, enemy.y, enemy.z + 22, p.x, p.y, 26, 0x34d399, 0.2);
          world.spawnRingParticle(p.x, p.y, 16, 36, 10, 0xa78bfa, 0.26, true);
          world.events.pushOnce('relentless_siphon', p.x, p.y, 24);
        }
      }
    }
    // Quick Dawn cooldown refund when charged shot defeats enemies
    if (fromPlayer && proj?.isChargedShot) {
      const ab0 = world.player.abilities[0];
      if (ab0.params.chargeCdRefundPerKill > 0 && ab0.charges < ab0.maxCharges) {
        ab0.cooldownLeft = Math.max(0.05, ab0.cooldownLeft - ab0.params.chargeCdRefundPerKill);
      }
    }
    // Item-owned marked-kill claim (e.g. Bounty Seal): hook grants cooldown reset, VFX, and merged XP.
    if (fromPlayer && enemy.bountyTimer > 0) {
      const mergedXp = this.hooks.runOnBountyClaim(world, enemy);
      if (mergedXp > 0) spawnXpGem(world, enemy.x, enemy.y, mergedXp, true);
    }
    checkKillThresholdChest(world);

    world.spawnDecal(
      enemy.x,
      enemy.y,
      enemy.radius * (enemy.isElite ? 1.25 : 0.95),
      0x06070c,
      'ink',
      enemy.isElite ? 18 : 12,
      enemy.isElite ? 0.5 : 0.38,
    );

    const accentColor = arch.appearance.accentColor;

    if (enemy.isElite || arch.boss) {
      if (enemy.isElite) world.eliteKills++;
      // No skill points here: levels divisible by 3 are the sole source.
      if (arch.boss) {
        world.bossKills++;
        world.spawnDecal(enemy.x, enemy.y, enemy.radius * 2.8, 0x09040c, 'scorch', 28, 0.72);
        world.spawnRingParticle(enemy.x, enemy.y, 9, 24, 150, 0xffffff, 0.38, true);
        world.spawnRingParticle(enemy.x, enemy.y, 12, 32, 260, accentColor, 0.68, true);
        world.spawnRingParticle(enemy.x, enemy.y, 16, 40, 380, 0xfef08a, 0.88, true);
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          world.spawnSlashLine(
            enemy.x,
            enemy.y,
            enemy.z + 32,
            a,
            120 + (k % 2) * 36,
            k % 2 === 0 ? 0xffffff : accentColor,
            0.34,
          );
        }
        world.spawnParticleBurst(
          enemy.x,
          enemy.y,
          32,
          38,
          accentColor,
          150,
          440,
          3.5,
          8.5,
          0.32,
          0.78,
          280,
          'spark',
          true,
        );
        world.spawnParticleBurst(enemy.x, enemy.y, 28, 24, 0xfbbf24, 120, 360, 3, 7, 0.28, 0.68, 120, 'ember', true);
        world.spawnParticleBurst(enemy.x, enemy.y, 26, 20, 0x1e293b, 60, 210, 8, 18, 0.4, 0.85, 20, 'dust', false);
        world.addShake(22, dirX, dirY);
        world.addHitStop(0.11);
        world.addScreenFlash(0xffffff, 0.48);
      }
      const greater = enemy.eliteModifier2 !== 'none';
      const secondCfg = greater && enemy.eliteModifier2 !== 'none' ? ELITE_MODIFIERS[enemy.eliteModifier2] : undefined;
      world.addHitStop(greater ? 0.08 : 0.058);
      world.addShake(greater ? 14.5 : 12.5, dirX, dirY);
      world.addScreenFlash(greater ? 0xffd166 : 0xfbbf24, greater ? 0.32 : 0.24);
      world.events.push('elite_death', enemy.x, enemy.y, enemy.z + 28, dirX, dirY, greater ? 2 : 1, 0xfbbf24);
      world.spawnDecal(enemy.x, enemy.y, enemy.radius * 1.9, 0x120b05, 'scorch', 16, 0.55);
      world.spawnRingParticle(enemy.x, enemy.y, 12, 16, 118, 0xfbbf24, 0.42, true);
      world.spawnRingParticle(enemy.x, enemy.y, 10, 8, 66, 0xffffff, 0.24, true);
      if (secondCfg) {
        world.spawnRingParticle(enemy.x, enemy.y, 16, 12, 146, secondCfg.ringColor, 0.48, true);
        world.spawnParticleBurst(
          enemy.x,
          enemy.y,
          30,
          18,
          secondCfg.ringColor,
          115,
          350,
          3,
          7.5,
          0.24,
          0.58,
          300,
          'spark',
          true,
        );
      }
      world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 28, enemy.deathSplitAngle, 68, 0xffffff, 0.26);
      world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 28, enemy.deathSplitAngle + 1.57, 54, 0xfbbf24, 0.22);
      world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 28, enemy.deathSplitAngle + 0.78, 44, accentColor, 0.2);
      world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 28, enemy.deathSplitAngle - 0.78, 44, accentColor, 0.2);
      world.spawnParticleBurst(enemy.x, enemy.y, 26, 26, 0xfbbf24, 140, 380, 3, 7.5, 0.25, 0.62, 260, 'spark', true);
      world.spawnParticleBurst(enemy.x, enemy.y, 22, 12, 0xfef08a, 90, 260, 2.4, 5.4, 0.22, 0.5, 110, 'ember', true);
      world.spawnParticleBurst(enemy.x, enemy.y, 24, 16, accentColor, 95, 290, 3, 8, 0.28, 0.65, 420, 'shard', true);
      world.spawnParticleBurst(enemy.x, enemy.y, 8, 10, 0x1e293b, 55, 165, 7, 15, 0.34, 0.62, 25, 'dust', false);

      spawnXpGem(world, enemy.x, enemy.y, enemy.xpValue);
      spawnChest(world, enemy.x, enemy.y, 'elite');

      for (let slot = 0; slot < 2; slot++) {
        const modId = slot === 0 ? enemy.eliteModifier : enemy.eliteModifier2;
        if (modId === 'none') continue;
        const cfg = ELITE_MODIFIERS[modId];
        if (cfg.explosionRadius > 0) {
          const damage = Math.round((cfg.explosionDamage * outgoingDamage(enemy)) / (arch.damage * cfg.damageMult));
          world.spawnTelegraph(
            enemy.x,
            enemy.y,
            cfg.explosionRadius,
            0.72,
            cfg.ringColor,
            'elite_blast',
            damage,
            enemy.id,
          );
        }
        if (cfg.mitotic) {
          this.splitMitotic(world, enemy, arch, cfg, dirX, dirY);
        }
      }
    } else {
      spawnXpGem(world, enemy.x, enemy.y, enemy.xpValue);
      if (fromPlayer) {
        world.events.push('death', enemy.x, enemy.y, enemy.z + 18, dirX, dirY, kind === 'bisect' ? 2 : 1, accentColor);
      }
      if (kind === 'bisect') {
        world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 18, 6, enemy.radius * 1.4, accentColor, 0.18, true);
        world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 22, enemy.deathSplitAngle + 0.18, 44, 0xffffff, 0.2);
        world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 22, enemy.deathSplitAngle - 0.12, 30, accentColor, 0.16);
        world.spawnParticleBurst(
          enemy.x,
          enemy.y,
          enemy.z + 22,
          11,
          accentColor,
          100,
          265,
          2.2,
          5,
          0.16,
          0.38,
          280,
          'spark',
          true,
        );
      } else if (kind === 'shatter') {
        world.spawnRingParticle(enemy.x, enemy.y, 10, 8, enemy.radius * 1.75, accentColor, 0.24, true);
        world.spawnRingParticle(enemy.x, enemy.y, 14, 4, enemy.radius * 1.0, 0xffffff, 0.16, true);
        world.spawnParticleBurst(
          enemy.x,
          enemy.y,
          enemy.z + 24,
          16,
          accentColor,
          110,
          310,
          3,
          7,
          0.22,
          0.52,
          400,
          'shard',
          true,
        );
        world.spawnParticleBurst(enemy.x, enemy.y, 8, 6, 0x1e293b, 45, 140, 6, 12, 0.26, 0.48, 25, 'dust', false);
      } else {
        world.spawnRingParticle(enemy.x, enemy.y, 8, 6, enemy.radius * 1.3, accentColor, 0.18, true);
      }
      world.spawnParticleBurst(
        enemy.x,
        enemy.y,
        enemy.z + 20,
        9,
        accentColor,
        80,
        235,
        2.2,
        5.2,
        0.16,
        0.4,
        340,
        'shard',
        true,
      );
      world.spawnParticleBurst(enemy.x, enemy.y, 8, 5, 0x111520, 40, 115, 6, 12, 0.26, 0.48, 20, 'dust', false);
    }

    // Centralized onKill hook dispatch for ALL player kills. Cascade gating is the
    // proc coefficient's job (ctx.procCoeff); killDepth is only a hard recursion guard.
    if (fromPlayer && this.killDepth < MAX_KILL_HOOK_DEPTH) {
      this.killDepth++;
      try {
        this.hooks.runOnKill(
          world,
          proj,
          enemy,
          source,
          critTier,
          damageDealt,
          this.killDepth,
          overkillDamage,
          procCoeff,
        );
      } finally {
        this.killDepth--;
      }
    }
  }

  private splitMitotic(
    world: World,
    enemy: Enemy,
    arch: EnemyArchetype,
    cfg: EliteModifierConfig,
    dirX: number,
    dirY: number,
  ): void {
    const mit = cfg.mitotic!;
    const pad = 52;
    const maxX = world.map.halfWidth - pad;
    const maxY = world.map.halfHeight - pad;
    const perpX = -dirY;
    const perpY = dirX;
    for (let i = 0; i < mit.clones; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = Math.max(-maxX, Math.min(maxX, enemy.x + perpX * side * enemy.radius * 0.85));
      const y = Math.max(-maxY, Math.min(maxY, enemy.y + perpY * side * enemy.radius * 0.85));
      const clone = spawnEnemyInWorld(world, arch, x, y, 'none', 0);
      if (!clone) break;
      const cloneHp = Math.max(1, Math.round(enemy.maxHp * mit.hpMult));
      clone.maxHp = cloneHp;
      clone.hp = cloneHp;
      clone.radius = enemy.radius * mit.scaleMult;
      clone.speed = enemy.speed * mit.speedMult;
      clone.damage = Math.round(enemy.damage * 0.72);
      clone.xpValue = Math.max(1, Math.round(enemy.xpValue * 0.18));
      clone.deathKind = arch.death.preferredKind;
      clone.summonedBy = enemy.id;
      clone.vx = perpX * side * 210;
      clone.vy = perpY * side * 210;
      clone.squash = 0.7;
      world.spawnRingParticle(x, y, 8, 8, 52, cfg.ringColor, 0.3, true);
      world.spawnParticleBurst(x, y, 20, 10, cfg.ringColor, 70, 230, 2, 4.6, 0.18, 0.4, 90, 'spark', true);
    }
    world.spawnRingParticle(enemy.x, enemy.y, 10, 16, 104, cfg.ringColor, 0.38, true);
    world.spawnParticleBurst(enemy.x, enemy.y, 24, 18, cfg.ringColor, 90, 280, 2.4, 5.4, 0.2, 0.46, 160, 'shard', true);
    world.events.push('elite_split', enemy.x, enemy.y, 24, dirX, dirY, 1, cfg.ringColor);
  }
}
