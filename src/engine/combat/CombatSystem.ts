import type {
  DamageRequest,
  DamageSource,
  Enemy,
  EnemyDeathKind,
  MicroEcho,
  Projectile,
  StormCoil,
  TimeGhost,
} from '../../data/types';
import { SOURCE_PROC_COEFF, childProcCoeff } from '../../data/procScaling';
import type { World } from '../world/World';
import { createProjectileSlot } from '../world/EntityFactories';
import { AbilitySystem } from './AbilitySystem';
import { ActiveSkillEffects } from './ActiveSkillEffects';
import { CombatItemEntities } from './CombatItemEntities';
import { CharacterReactions } from './CharacterReactions';
import { CombatHooks } from './CombatHooks';
import { applyDamagePolicyInto, createDamageRequest } from './DamagePolicies';
import { DamageSystem } from './DamageSystem';
import { DeathSystem } from './DeathSystem';
import { EnemyAttackSystem } from './EnemyAttackSystem';
import { ProjectileSystem } from './ProjectileSystem';
import { applySlowEffect, StatusEffectSystem } from './StatusEffectSystem';
import { WeaponSystem } from './WeaponSystem';

/**
 * Lightweight coordinator owning the modular combat subsystems.
 * Binds hook delegate callbacks once so hot combat paths stay zero-allocation.
 */
export class CombatSystem {
  readonly hooks = new CombatHooks();
  readonly statuses = new StatusEffectSystem();
  readonly deaths: DeathSystem;
  readonly damage: DamageSystem;
  readonly weapons: WeaponSystem;
  readonly projectiles: ProjectileSystem;
  readonly abilities: AbilitySystem;
  readonly enemyAttacks: EnemyAttackSystem;
  readonly characterReactions: CharacterReactions;
  readonly activeSkills: ActiveSkillEffects;
  readonly itemEntities: CombatItemEntities;

  constructor() {
    this.deaths = new DeathSystem(this.hooks);
    this.damage = new DamageSystem(this.hooks, this.deaths);
    this.damage.bindStatuses(this.statuses);
    this.weapons = new WeaponSystem(this.hooks, this.damage);
    this.characterReactions = new CharacterReactions(this.damage, this.weapons);
    this.damage.bindCharacterReactions(this.characterReactions);
    this.statuses.bindHooks(this.hooks);
    this.projectiles = new ProjectileSystem(this.hooks, this.damage, this.weapons);
    this.abilities = new AbilitySystem(this.hooks, this.damage, this.weapons);
    this.enemyAttacks = new EnemyAttackSystem(this.damage);
    this.activeSkills = new ActiveSkillEffects(this.hooks, this.damage);
    this.itemEntities = new CombatItemEntities(this.hooks, this.damage, this.weapons, this.abilities);

    const handleCoilArc = (
      w: World,
      coil: StormCoil,
      fromX: number,
      fromY: number,
      fromZ: number,
      procCoeff?: number,
      critTier?: number,
    ): void => {
      this.triggerStormCoil(w, coil, fromX, fromY, fromZ, procCoeff, critTier);
    };
    this.damage.bindCoilArcHandler(handleCoilArc);
    this.projectiles.bindCoilArcHandler(handleCoilArc);
    this.projectiles.bindDawnLanceExpireHandler((w) => this.executeDawnLancePull(w));

    this.hooks.bindDelegate({
      spawnDelayedSlash: (opts) => {
        const w = this.resolveWorld();
        if (w) this.weapons.spawnDelayedSlash(w, opts);
      },
      spawnEmberBurst: (x, y, radius, damage) => {
        const w = this.resolveWorld();
        if (!w) return;
        // Blood-lotus crimson detonation for Mark of Ruin kills.
        w.spawnRingParticle(x, y, 12, 12, radius * 1.12, 0xf43f5e, 0.36, true);
        w.spawnRingParticle(x, y, 16, 6, radius * 0.65, 0xfef08a, 0.24, true);
        w.spawnSlashLine(x, y, 22, 0.78, radius * 0.72, 0xf43f5e, 0.24);
        w.spawnSlashLine(x, y, 22, -0.78, radius * 0.72, 0xfb7185, 0.24);
        w.spawnParticleBurst(x, y, 18, 12, 0xf97316, 85, 250, 2.2, 5.2, 0.18, 0.42, 140, 'ember', true);
        w.addShake(5.2, 0, -1);
        this.damage.dealRadialBurst(
          w,
          x,
          y,
          radius,
          damage,
          0xf97316,
          -1,
          140,
          120,
          true,
          'radial_burst',
          childProcCoeff(this.hooks.currentProcCoeff(), SOURCE_PROC_COEFF.radial_burst),
          this.hooks.currentProcCritTier(),
        );
      },
      spawnFrostBurst: (x, y, radius, damage, excludeId) => {
        const w = this.resolveWorld();
        if (!w) return;
        w.spawnRingParticle(x, y, 16, 10, radius * 1.08, 0x67e8f9, 0.34, true);
        w.spawnRingParticle(x, y, 18, 4, radius * 0.56, 0xffffff, 0.2, true);
        w.spawnSlashLine(x, y, 22, 0.52, radius * 0.58, 0xe0f2fe, 0.2);
        w.spawnSlashLine(x, y, 22, -0.52, radius * 0.58, 0x67e8f9, 0.2);
        w.spawnParticleBurst(x, y, 18, 14, 0xbae6fd, 90, 260, 2.2, 5.4, 0.18, 0.38, 180, 'shard', true);
        w.events.push('frost_shatter', x, y, 18, 0, 0, 1, 0x67e8f9);
        this.damage.dealRadialBurst(
          w,
          x,
          y,
          radius,
          damage,
          0x67e8f9,
          excludeId,
          110,
          75,
          true,
          'shatter',
          childProcCoeff(this.hooks.currentProcCoeff(), SOURCE_PROC_COEFF.radial_burst),
          this.hooks.currentProcCritTier(),
        );
      },
      spawnPrismShard: (x, y, z, excludeId, damage, color) => {
        const w = this.resolveWorld();
        if (w)
          this.weapons.spawnPrismShard(
            w,
            x,
            y,
            z,
            excludeId,
            damage,
            childProcCoeff(this.hooks.currentProcCoeff(), 0.5),
            color,
          );
      },
      spawnOverkillBolt: (x, y, z, excludeId, damage, pierce) => {
        const w = this.resolveWorld();
        if (w)
          this.weapons.spawnOverkillBolt(
            w,
            x,
            y,
            z,
            excludeId,
            damage,
            pierce,
            childProcCoeff(this.hooks.currentProcCoeff(), 0.5),
          );
      },
      applySlow: (enemy, duration, strength) => {
        applySlowEffect(enemy, duration, strength);
      },
      markEnemy: (enemy, duration) => this.statuses.markEnemy(enemy, duration),
      bounceMark: (source, dirX, dirY, duration) => {
        const w = this.resolveWorld();
        if (w) this.statuses.bounceMark(w, source, dirX, dirY, duration);
      },
      emitVacuumPulse: (x, y, z, radius) => {
        const w = this.resolveWorld();
        if (!w) return;
        w.spawnRingParticle(x, y, z, radius, 6, 0xc084fc, 0.22, true);
        w.events.push('vacuum_pulse', x, y, z, 0, 0, 1, 0xa855f7);
      },
      triggerShockwave: (x, y, radius, damage, color, eraseOrbs, slowDur, kbXY, kbZ, style = 'default') => {
        const w = this.resolveWorld();
        if (!w) return;
        let skipBaseRing = false;
        switch (style) {
          case 'phase_pulse':
            w.spawnRingParticle(x, y, 16, 10, radius, 0x38bdf8, 0.34, true);
            w.spawnRingParticle(x, y, 22, 6, radius * 0.72, 0xe0f2fe, 0.24, true);
            for (let k = 0; k < 6; k++) {
              const a = (k / 6) * Math.PI * 2;
              w.spawnSlashLine(
                x + Math.cos(a) * radius * 0.5,
                y + Math.sin(a) * radius * 0.5,
                20,
                a + Math.PI * 0.5,
                28,
                0x7dd3fc,
                0.2,
              );
            }
            w.events.pushOnce('phase_pulse', x, y, 20);
            skipBaseRing = true;
            break;
          case 'titan_retaliate':
            w.spawnDecal(x, y, radius * 0.65, 0x261808, 'scorch', 6, 0.48);
            w.spawnRingParticle(x, y, 10, 14, radius * 1.05, 0xf59e0b, 0.38, true);
            w.spawnRingParticle(x, y, 16, 10, radius * 0.62, 0xfef08a, 0.26, true);
            for (let k = 0; k < 8; k++) {
              const a = (k / 8) * Math.PI * 2;
              w.spawnSlashLine(x + Math.cos(a) * 32, y + Math.sin(a) * 32, 16, a, radius * 0.6, 0xfbbf24, 0.24);
            }
            w.spawnParticleBurst(x, y, 18, 16, 0xf59e0b, 110, 320, 2.5, 6, 0.18, 0.4, 280, 'shard', true);
            w.addHitStop(0.036);
            w.addShake(9, 0, 1);
            w.events.pushOnce('titan_retaliate', x, y, 20);
            skipBaseRing = true;
            break;
          case 'slipstream_boom': {
            const ang = Math.atan2(w.player.vy, w.player.vx);
            w.spawnSlashLine(x, y, 20, ang + 2.35, radius * 0.72, 0xc4b5fd, 0.22);
            w.spawnSlashLine(x, y, 20, ang - 2.35, radius * 0.72, 0xc4b5fd, 0.22);
            w.spawnRingParticle(x, y, 14, 14, radius * 0.85, 0xa78bfa, 0.24, true);
            w.events.pushOnce('slipstream_boom', x, y, 20);
            skipBaseRing = true;
            break;
          }
          case 'blood_tempo_whip':
            w.spawnLightningBolt(x, y, 22, w.player.x, w.player.y, 24, 0xc084fc, 0.18);
            w.spawnSlashLine(x, y, 22, Math.atan2(w.player.y - y, w.player.x - x), 42, 0xf472b6, 0.18);
            w.spawnRingParticle(x, y, 14, 8, radius, 0xc084fc, 0.24, true);
            w.events.pushOnce('blood_tempo_whip', x, y, 20);
            skipBaseRing = true;
            break;
          case 'resonant_ping':
            w.spawnRingParticle(x, y, 18, 8, radius, 0xfde047, 0.26, true);
            w.spawnRingParticle(x, y, 18, 12, radius * 0.72, 0xfef9c3, 0.34, true);
            w.spawnRingParticle(x, y, 18, 16, radius * 0.45, 0xfbbf24, 0.42, true);
            w.events.push('resonant_ping', x, y, 22, 0, 0, Math.max(1, this.hooks.currentProcCritTier()), 0xfde047);
            skipBaseRing = true;
            break;
          case 'still_eye_shutter':
            w.spawnRingParticle(x, y, 18, radius * 0.9, radius * 0.25, 0xc4b5fd, 0.18, true);
            w.spawnRingParticle(x, y, 18, 14, radius, 0xa78bfa, 0.34, true);
            w.spawnSlashLine(x, y, 22, 0, radius * 0.85, 0xe9d5ff, 0.18);
            w.events.pushOnce('still_eye_shutter', x, y, 20);
            skipBaseRing = true;
            break;
          case 'echo_rhythm_beat':
            w.spawnRingParticle(x, y, 18, 12, radius, 0xe879f9, 0.24, true);
            w.spawnRingParticle(x, y, 22, 8, radius * 0.82, 0xf5d0fe, 0.34, true);
            w.events.pushOnce('echo_rhythm_beat', x, y, 20);
            skipBaseRing = true;
            break;
          case 'adrenaline_pulse':
            w.spawnRingParticle(x, y, 16, 10, radius, color, 0.28, true);
            for (let k = 0; k < 4; k++) {
              const a = (k / 4) * Math.PI * 2 + 0.4;
              w.spawnLightningBolt(
                x,
                y,
                24,
                x + Math.cos(a) * radius * 0.72,
                y + Math.sin(a) * radius * 0.72,
                20,
                color,
                0.18,
              );
            }
            w.addScreenFlash(color, 0.14);
            w.events.pushOnce('adrenaline_pulse', x, y, 20);
            skipBaseRing = true;
            break;
          default:
            w.spawnRingParticle(x, y, 16, 12, radius, color, 0.3, true);
            break;
        }
        if (eraseOrbs && w.activeEnemyProjectileCount > 0) {
          const rSq = radius * radius;
          let epIdx = 0;
          while (epIdx < w.activeEnemyProjectileCount) {
            const ep = w.enemyProjectiles[epIdx]!;
            const dx = ep.x - x;
            const dy = ep.y - y;
            if (dx * dx + dy * dy <= rSq) {
              w.spawnParticleBurst(ep.x, ep.y, ep.z, 4, color, 50, 150, 1.5, 3, 0.1, 0.2, 40, 'spark', true);
              w.releaseEnemyProjectile(epIdx);
              continue;
            }
            epIdx++;
          }
        }
        if (slowDur > 0) {
          const sCnt = w.spatialHash.queryRadius(x, y, radius, w.queryScratch);
          for (let i = 0; i < sCnt; i++) {
            const e = w.queryScratch[i]!;
            if (e.state === 'alive') applySlowEffect(e, slowDur);
          }
        }
        // Own factor by trigger frequency: auto-periodic pulses cascade weakest,
        // the reactive Titan blast (gated by player i-frames) cascades strongest.
        const shockOwn =
          style === 'phase_pulse' || style === 'slipstream_boom'
            ? 0.35
            : style === 'blood_tempo_whip' || style === 'resonant_ping'
              ? 0.4
              : style === 'still_eye_shutter' || style === 'echo_rhythm_beat'
                ? 0.5
                : style === 'adrenaline_pulse'
                  ? 0.55
                  : style === 'titan_retaliate'
                    ? 0.65
                    : SOURCE_PROC_COEFF.radial_burst;
        this.damage.dealRadialBurst(
          w,
          x,
          y,
          radius,
          damage,
          color,
          -1,
          kbXY,
          kbZ,
          skipBaseRing,
          'radial_burst',
          childProcCoeff(this.hooks.currentProcCoeff(), shockOwn),
          this.hooks.currentProcCritTier(),
        );
      },
      triggerChainLightning: (x, y, z, excludeId, damage, bounces, procCoeff, critTier, itemProcId) => {
        const w = this.resolveWorld();
        if (w)
          this.damage.chainLightning(
            w,
            x,
            y,
            z,
            excludeId,
            damage,
            bounces,
            procCoeff ?? this.hooks.currentProcCoeff(),
            critTier ?? this.hooks.currentProcCritTier(),
            itemProcId,
          );
      },
      applyBleed: (enemy, dps, duration, stackBonus) => {
        this.statuses.applyBleed(enemy, dps, duration, stackBonus);
        const w = this.resolveWorld();
        if (w) this.characterReactions.onStatusApplied(w, enemy, 'bleed', 0xf43f5e, w.computedWeaponStats.damage);
      },
      applyBurn: (enemy, dps, duration) => {
        this.statuses.applyBurn(enemy, dps, duration);
        const w = this.resolveWorld();
        if (w) this.characterReactions.onStatusApplied(w, enemy, 'burn', 0xf97316, w.computedWeaponStats.damage);
      },
      applyBurnRaw: (enemy, dps, duration) => {
        this.statuses.applyBurn(enemy, dps, duration);
      },
      refreshNearbyBurns: (x, y, radius, duration, excludeId) => {
        const w = this.resolveWorld();
        if (w) this.statuses.refreshNearbyBurns(w, x, y, radius, duration, excludeId);
      },
      triggerGravityPull: (x, y, radius, strength, projectileStall = 0) => {
        const w = this.resolveWorld();
        if (!w) return;
        w.spawnRingParticle(x, y, 16, radius, 18, 0xa855f7, 0.4, true);
        w.spawnRingParticle(x, y, 12, radius * 0.72, 10, 0x581c87, 0.46, true);
        w.spawnParticleBurst(x, y, 14, 12, 0xc084fc, 60, 180, 2.2, 4.8, 0.22, 0.42, -30, 'shard', true);
        w.spawnParticleBurst(x, y, 8, 8, 0x1e1b4b, 40, 120, 7, 15, 0.28, 0.56, 15, 'dust', false);
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + w.elapsedSeconds * 2;
          w.spawnLightningBolt(
            x + Math.cos(a) * radius * 0.85,
            y + Math.sin(a) * radius * 0.85,
            16,
            x,
            y,
            22,
            0xc084fc,
            0.24,
          );
        }
        w.events.push('rift_pull', x, y, 18, 0, 0, 1.3, 0xa855f7);
        const cnt = w.spatialHash.queryRadius(x, y, radius, w.queryScratch);
        for (let i = 0; i < cnt; i++) {
          const e = w.queryScratch[i]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          const dx = x - e.x;
          const dy = y - e.y;
          const d = Math.hypot(dx, dy) || 1;
          const resist = 1 - e.displacementResist;
          e.vx += (dx / d) * strength * resist;
          e.vy += (dy / d) * strength * resist;
        }
        if (projectileStall > 0) {
          const rSq = radius * radius;
          for (let i = 0; i < w.activeEnemyProjectileCount; i++) {
            const ep = w.enemyProjectiles[i]!;
            const dx = ep.x - x;
            const dy = ep.y - y;
            if (dx * dx + dy * dy > rSq) continue;
            ep.stallTimer = Math.max(ep.stallTimer, projectileStall);
            w.spawnParticleBurst(ep.x, ep.y, ep.z + 6, 5, 0xc084fc, 30, 110, 1.5, 3, 0.12, 0.24, 60, 'spark', true);
          }
        }
      },
      plantStormCoil: (x, y, duration, maxActive, blastRadius, damage, sourceItemId) => {
        const w = this.resolveWorld();
        if (!w) return;
        const coil = w.acquireStormCoil(maxActive);
        coil.x = x;
        coil.y = y;
        coil.life = duration;
        coil.maxLife = duration;
        coil.blastRadius = blastRadius;
        coil.damage = damage;
        coil.hitRadius = 58;
        coil.dropZ = 42;
        coil.triggerCooldown = 0;
        coil.pulseFlashTimer = 0.28;
        coil.sourceItemId = sourceItemId ?? '';
        w.spawnRingParticle(x, y, 8, 12, 54, 0x38bdf8, 0.26, true);
        w.spawnParticleBurst(x, y, 22, 10, 0x7dd3fc, 60, 190, 2, 4.2, 0.14, 0.3, 120, 'spark', true);
        w.events.push('coil_plant', x, y, 16, 0, 0, 1, 0x38bdf8);
      },
      spawnBloodOrb: (x, y, z, healAmount) => {
        const w = this.resolveWorld();
        if (!w) return;
        const orb = w.acquireBloodOrb();
        const rng = w.rng.combat;
        const ang = rng.next() * Math.PI * 2;
        const spd = 65 + rng.next() * 80;
        orb.x = x;
        orb.y = y;
        orb.z = Math.max(12, z);
        orb.vx = Math.cos(ang) * spd;
        orb.vy = Math.sin(ang) * spd;
        orb.vz = 155 + rng.next() * 65;
        orb.healAmount = healAmount;
        orb.life = 10;
        orb.maxLife = 10;
        w.spawnParticleBurst(x, y, z, 5, 0xf43f5e, 45, 130, 1.8, 3.6, 0.12, 0.26, 90, 'ember', true);
        w.events.pushOnce('blood_orb_drop', x, y, z);
      },
      spawnTimeGhost: (slot, delay, powerMult, slowRadius, slowDuration, slowStrength) => {
        const w = this.resolveWorld();
        if (!w) return;
        const p = w.player;
        const abCfg = w.character.abilities[slot];
        if (!abCfg) return;
        const ghost = w.acquireTimeGhost();
        ghost.x = p.x;
        ghost.y = p.y;
        ghost.angle = p.facingAngle;
        ghost.abilityKind = abCfg.kind;
        ghost.slot = slot;
        ghost.timer = delay;
        ghost.duration = delay;
        ghost.powerMult = powerMult;
        ghost.slowRadius = slowRadius;
        const cnt = w.spatialHash.queryRadius(p.x, p.y, slowRadius, w.queryScratch);
        for (let i = 0; i < cnt; i++) {
          const e = w.queryScratch[i]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          applySlowEffect(e, slowDuration, slowStrength);
        }
        const rSq = slowRadius * slowRadius;
        for (let i = 0; i < w.activeEnemyProjectileCount; i++) {
          const ep = w.enemyProjectiles[i]!;
          const dx = ep.x - p.x;
          const dy = ep.y - p.y;
          if (dx * dx + dy * dy <= rSq) {
            ep.slowTimer = Math.max(ep.slowTimer, slowDuration);
            ep.slowMult = Math.min(ep.slowMult, 1 - slowStrength);
          }
        }
        w.spawnRingParticle(p.x, p.y, 12, 16, slowRadius, 0xfbbf24, 0.42, true);
        w.spawnRingParticle(p.x, p.y, 16, 12, slowRadius * 0.6, 0x38bdf8, 0.3, true);
        w.spawnParticleBurst(p.x, p.y, 24, 10, 0xfef08a, 50, 180, 2, 4, 0.16, 0.34, 60, 'spark', true);
        w.events.push('time_ghost_spawn', p.x, p.y, 24, 0, 0, 1, 0xfbbf24);
      },
      unfoldMirror: (duration, damageMult, reflectMult) => {
        const w = this.resolveWorld();
        if (!w) return;
        const p = w.player;
        const mirror = w.acquireMirrorSilhouette(1);
        const opp = p.facingAngle + Math.PI;
        mirror.x = p.x + Math.cos(opp) * 96;
        mirror.y = p.y + Math.sin(opp) * 96;
        mirror.angle = opp;
        mirror.life = duration;
        mirror.maxLife = duration;
        mirror.damageMult = damageMult;
        mirror.reflectMult = reflectMult;
        mirror.flashTimer = 0.28;
        w.spawnRingParticle(mirror.x, mirror.y, 18, 8, 56, 0xe2e8f0, 0.28, true);
        w.spawnParticleBurst(mirror.x, mirror.y, 24, 12, 0x38bdf8, 70, 210, 2, 4.5, 0.16, 0.34, 70, 'shard', true);
        w.events.push('mirror_unfold', mirror.x, mirror.y, 24, 0, 0, 1, 0xe2e8f0);
      },
      markBountyTarget: (duration) => {
        const w = this.resolveWorld();
        if (!w) return;
        const cnt = w.spatialHash.queryRadius(w.player.x, w.player.y, 880, w.queryScratch);
        let best: Enemy | null = null;
        let bestHp = -1;
        for (let i = 0; i < cnt; i++) {
          const e = w.queryScratch[i]!;
          if (e.state !== 'alive' || e.spawnDelay > 0 || e.bountyTimer > 0) continue;
          if (e.hp > bestHp) {
            bestHp = e.hp;
            best = e;
          }
        }
        if (!best) return;
        // Keep existing live marks so tanky bosses/elites cannot reset the bounty loop.
        best.bountyTimer = duration;
        w.spawnLightningBolt(best.x, best.y, 320, best.x, best.y, best.z + 24, 0xfbbf24, 0.28);
        w.spawnRingParticle(best.x, best.y, best.z + 18, 52, 16, 0xfbbf24, 0.34, true);
        w.spawnParticleBurst(best.x, best.y, best.z + 28, 10, 0xfbbf24, 55, 165, 2, 4.2, 0.16, 0.32, 80, 'spark', true);
        w.events.push('bounty_mark', best.x, best.y, best.z + 24, 0, 0, 1, 0xfbbf24);
      },
      triggerShatterExplosion: (x, y, radius, damage, excludeId, sound) => {
        const w = this.resolveWorld();
        if (!w) return;
        w.events.pushOnce(sound, x, y);
        w.addShake(sound === 'shrapnel' ? 6.2 : 7.4, 0, -1);
        w.spawnRingParticle(x, y, 14, 10, radius * 1.12, 0xfb923c, 0.34, true);
        w.spawnRingParticle(x, y, 16, 6, radius * 0.58, 0xffffff, 0.2, true);
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + 0.3;
          w.spawnSlashLine(x, y, 18, a, radius * 0.6, k % 2 === 0 ? 0xfef08a : 0xfb923c, 0.2);
        }
        if (sound === 'shrapnel') {
          w.spawnParticleBurst(x, y, 18, 16, 0xfb923c, 130, 360, 2.8, 6.2, 0.2, 0.44, 240, 'shard', true);
        } else {
          w.spawnParticleBurst(x, y, 18, 14, 0xf97316, 100, 280, 2.4, 5.4, 0.2, 0.42, 130, 'ember', true);
        }
        w.spawnParticleBurst(x, y, 8, 7, 0x1e293b, 45, 145, 6, 14, 0.28, 0.54, 22, 'dust', false);
        this.damage.dealRadialBurst(
          w,
          x,
          y,
          radius,
          damage,
          0xfb923c,
          excludeId,
          175,
          110,
          true,
          'shatter',
          childProcCoeff(this.hooks.currentProcCoeff(), SOURCE_PROC_COEFF.radial_burst),
          this.hooks.currentProcCritTier(),
        );
      },
      triggerStaticShock: (x, y, radius, damage) => {
        const w = this.resolveWorld();
        if (!w) return;
        w.events.push('static_release', x, y, 20, 0, 0, 1.3, 0x38bdf8);
        w.addShake(6.4, 0, -1);
        w.addScreenFlash(0x38bdf8, 0.12);
        w.spawnDecal(x, y, radius * 0.48, 0x0b1a2e, 'scorch', 5.5, 0.42);
        w.spawnRingParticle(x, y, 14, 12, radius * 1.1, 0x38bdf8, 0.34, true);
        w.spawnRingParticle(x, y, 18, 6, radius * 0.58, 0xffffff, 0.22, true);
        w.spawnParticleBurst(x, y, 20, 16, 0x7dd3fc, 100, 310, 2.2, 5.2, 0.16, 0.36, 120, 'spark', true);
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2 + 0.25;
          w.spawnLightningBolt(
            x,
            y,
            24,
            x + Math.cos(a) * radius * 0.94,
            y + Math.sin(a) * radius * 0.94,
            16,
            k % 2 === 0 ? 0x7dd3fc : 0xffffff,
            0.22,
          );
        }
        this.damage.dealRadialBurst(
          w,
          x,
          y,
          radius,
          damage,
          0x38bdf8,
          -1,
          140,
          100,
          true,
          'chain_lightning',
          childProcCoeff(this.hooks.currentProcCoeff(), 0.4),
          this.hooks.currentProcCritTier(),
        );
      },
      tryPhoenixRevive: (killsToRecharge, reviveRatio, blastRadius, blastDamage) => {
        const w = this.resolveWorld();
        return w ? this.damage.tryPhoenixRevive(w, killsToRecharge, reviveRatio, blastRadius, blastDamage) : false;
      },
      triggerThunderclap: (x, y, radius, damage) => {
        const w = this.resolveWorld();
        if (!w) return;
        w.spawnLightningBolt(x, y, 290, x, y, 48, 0x38bdf8, 0.24);
        w.spawnRingParticle(x, y, 10, 14, radius * 1.15, 0x38bdf8, 0.38, true);
        w.spawnRingParticle(x, y, 14, 8, radius * 0.62, 0xe0f2fe, 0.24, true);
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + 0.4;
          w.spawnSlashLine(x, y, 24, a, radius * 0.6, k % 2 === 0 ? 0xffffff : 0x7dd3fc, 0.2);
        }
        w.spawnParticleBurst(x, y, 42, 18, 0x7dd3fc, 105, 320, 2.2, 5.4, 0.16, 0.38, 130, 'spark', true);
        w.spawnDecal(x, y, radius * 0.42, 0x0c192c, 'scorch', 7, 0.42);
        w.addShake(6.5, 0, -1);
        w.addScreenFlash(0x7dd3fc, 0.12);
        w.events.push('coil_thunderclap', x, y, 24, 0, 0, 1.2, 0x38bdf8);
        this.damage.dealRadialBurst(
          w,
          x,
          y,
          radius,
          damage,
          0x38bdf8,
          -1,
          220,
          145,
          true,
          'chain_lightning',
          childProcCoeff(this.hooks.currentProcCoeff(), SOURCE_PROC_COEFF.chain_lightning),
          this.hooks.currentProcCritTier(),
        );
      },
      triggerOrdnanceProc: (itemId, enemy, damage, procCoeff, critTier) => {
        const w = this.resolveWorld();
        if (!w) return;
        w.ordnance.triggerProc(itemId, w, this.damage, enemy, damage, procCoeff, critTier);
      },
      dealRadialBurst: (x, y, radius, damage, color, excludeId, kbXY, kbZ, skipRing) => {
        const w = this.resolveWorld();
        if (!w) return;
        this.damage.dealRadialBurst(
          w,
          x,
          y,
          radius,
          damage,
          color,
          excludeId,
          kbXY,
          kbZ,
          skipRing === true,
          'radial_burst',
        );
      },
      triggerCatalystFracture: (enemy, radius, damage) => {
        const w = this.resolveWorld();
        if (w) this.damage.triggerCatalystFracture(w, enemy, radius, damage);
      },
      triggerWallSlamShockwave: (x, y, excludeId, radius, damage, stunDuration, procCoeff, parentCritTier) => {
        const w = this.resolveWorld();
        if (w) {
          this.damage.applyWallSlamShockwave(
            w,
            x,
            y,
            excludeId,
            radius,
            damage,
            stunDuration,
            procCoeff,
            parentCritTier,
          );
        }
      },
    });
  }

  reset(): void {
    this.hooks.reset();
    this.deaths.reset();
    this.damage.reset();
    this.abilities.reset();
    this.activeSkills.reset();
  }

  // Hook runs publish their world on CombatHooks; delegate callbacks resolve through it.
  // Direct damage outside a wrapper still executes hook runs that publish the world.
  private resolveWorld(): World | null {
    return this.hooks.getWorld();
  }

  private inWorld<T, A, R>(world: World, self: T, fn: (this: T, world: World, a: A) => R, a: A): R;
  private inWorld<T, A, B, R>(world: World, self: T, fn: (this: T, world: World, a: A, b: B) => R, a: A, b: B): R;
  private inWorld<T, A, B, C, R>(
    world: World,
    self: T,
    fn: (this: T, world: World, a: A, b: B, c: C) => R,
    a: A,
    b: B,
    c: C,
  ): R;
  private inWorld<T, A, B, C, D, R>(
    world: World,
    self: T,
    fn: (this: T, world: World, a: A, b: B, c: C, d: D) => R,
    a: A,
    b: B,
    c: C,
    d: D,
  ): R;
  private inWorld<T, A, B, C, D, E, R>(
    world: World,
    self: T,
    fn: (this: T, world: World, a: A, b: B, c: C, d: D, e: E) => R,
    a: A,
    b: B,
    c: C,
    d: D,
    e: E,
  ): R;
  /** Publishes `world` for a fixed-arity delegate call and restores the previous world even on throw. */
  private inWorld<T, R>(
    world: World,
    self: T,
    fn: (this: T, world: World, ...args: any[]) => R,
    a?: unknown,
    b?: unknown,
    c?: unknown,
    d?: unknown,
    e?: unknown,
  ): R {
    const prev = this.hooks.enterWorld(world);
    try {
      return fn.call(self, world, a, b, c, d, e);
    } finally {
      this.hooks.exitWorld(prev);
    }
  }

  updateMoveHooks(world: World, dt: number, moveMagnitude: number): void {
    this.inWorld(world, this.hooks, this.hooks.runOnMove, dt, moveMagnitude);
  }

  updateAutoFire(world: World, dt: number): void {
    this.inWorld(world, this.weapons, this.weapons.updateAutoFire, dt);
  }

  updateProjectiles(world: World, dt: number): void {
    this.inWorld(world, this.projectiles, this.projectiles.updateProjectiles, dt);
  }

  updateSkyArrows(world: World, dt: number): void {
    this.inWorld(world, this.projectiles, this.projectiles.updateSkyArrows, dt);
  }

  triggerAbility(world: World, slot: 0 | 1): boolean {
    return this.inWorld(world, this.abilities, this.abilities.triggerAbility, slot);
  }

  handleDashHit(world: World, x: number, y: number, dirX: number, dirY: number, isFinish: boolean): void {
    this.inWorld(world, this.abilities, this.abilities.handleDashStep, x, y, dirX, dirY, isFinish);
  }

  handleChargeStep(world: World, dt: number, progress: number, isRelease: boolean): void {
    this.inWorld(world, this.abilities, this.abilities.handleChargeStep, dt, progress, isRelease);
  }

  updateEnemyAttacksAndTelegraphs(world: World, dt: number): void {
    this.inWorld(world, this.enemyAttacks, this.enemyAttacks.updateEnemyAttacksAndTelegraphs, dt);
  }

  updateMapInteractions(world: World, dt: number, spawnAmbush: (x: number, y: number, count: number) => void): void {
    this.inWorld(world, this.enemyAttacks, this.enemyAttacks.updateMapInteractions, dt, spawnAmbush);
  }

  killEnemy(
    world: World,
    enemy: Enemy,
    dirX: number,
    dirY: number,
    fromPlayer: boolean,
    deathKind?: EnemyDeathKind,
    source: DamageSource = 'projectile',
    proj: Projectile | null = null,
    critTier = 0,
    damageDealt = 0,
    procCoeff = 1,
  ): void {
    const prev = this.hooks.enterWorld(world);
    try {
      this.deaths.killEnemy(
        world,
        enemy,
        dirX,
        dirY,
        fromPlayer,
        deathKind,
        source,
        proj,
        critTier,
        damageDealt,
        procCoeff,
      );
    } finally {
      this.hooks.exitWorld(prev);
    }
  }

  handleLandingAoe(world: World, enemy: Enemy): void {
    this.inWorld(world, this.damage, this.damage.handleLandingAoe, enemy);
  }

  handleSkyImpact(world: World, enemy: Enemy, damage: number): void {
    this.inWorld(world, this.damage, this.damage.handleSkyImpact, enemy, damage);
  }

  hurtPlayer(world: World, damage: number, fromX: number, fromY: number, launchVz = 0): boolean {
    return this.inWorld(world, this.damage, this.damage.hurtPlayer, damage, fromX, fromY, launchVz);
  }

  /** Triggers a wide thunderclap around a planted Storm Coil (plus electric grid cross-arc if another coil is nearby). */
  triggerStormCoil(
    world: World,
    coil: StormCoil,
    fromX: number,
    fromY: number,
    fromZ: number,
    parentProcCoeff?: number,
    parentCritTier = 0,
  ): void {
    if (!coil.active || coil.triggerCooldown > 0) return;
    coil.triggerCooldown = 0.42;
    coil.pulseFlashTimer = 0.34;
    const thunderCoeff = childProcCoeff(parentProcCoeff, SOURCE_PROC_COEFF.chain_lightning);
    const prev = this.hooks.enterWorld(world);
    try {
      world.spawnLightningBolt(fromX, fromY, fromZ, coil.x, coil.y, 48, 0x7dd3fc, 0.2);
      world.spawnLightningBolt(coil.x, coil.y, 260, coil.x, coil.y, 48, 0x38bdf8, 0.2);
      world.spawnRingParticle(coil.x, coil.y, 10, 12, coil.blastRadius, 0x38bdf8, 0.32, true);
      world.spawnRingParticle(coil.x, coil.y, 14, 8, coil.blastRadius * 0.58, 0xe0f2fe, 0.22, true);
      world.spawnParticleBurst(coil.x, coil.y, 42, 14, 0x7dd3fc, 95, 290, 2, 4.8, 0.16, 0.34, 130, 'spark', true);
      world.spawnDecal(coil.x, coil.y, coil.blastRadius * 0.35, 0x0c192c, 'scorch', 6, 0.35);
      world.addShake(4.2, 0, -1);
      world.events.push('coil_thunderclap', coil.x, coil.y, 24, 0, 0, 1.2, 0x38bdf8);
      const chimeraCount = world.spatialHash.queryRadius(coil.x, coil.y, coil.blastRadius, world.queryScratch);
      for (let k = 0; k < chimeraCount; k++) {
        const e = world.queryScratch[k]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        if (coil.sourceItemId) this.hooks.notifyItemProc(world, e, coil.sourceItemId, thunderCoeff, parentCritTier);
      }
      this.damage.dealRadialBurst(
        world,
        coil.x,
        coil.y,
        coil.blastRadius,
        coil.damage,
        0x38bdf8,
        -1,
        220,
        145,
        true,
        'chain_lightning',
        thunderCoeff,
        parentCritTier,
      );

      for (let i = 0; i < world.activeStormCoilCount; i++) {
        const other = world.stormCoils[i]!;
        if (!other.active || other.id === coil.id) continue;
        const dx = other.x - coil.x;
        const dy = other.y - coil.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 380 || dist < 10) continue;
        world.spawnLightningBolt(coil.x, coil.y, 44, other.x, other.y, 44, 0xe0f2fe, 0.22);
        const lineDmg = Math.max(12, Math.round(coil.damage * 0.6));
        const lenSq = dx * dx + dy * dy;
        const cnt = world.spatialHash.queryRadius(
          (coil.x + other.x) * 0.5,
          (coil.y + other.y) * 0.5,
          dist * 0.5 + 36,
          world.queryScratch,
        );
        for (let k = 0; k < cnt; k++) {
          const e = world.queryScratch[k]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          const t = Math.max(0, Math.min(1, ((e.x - coil.x) * dx + (e.y - coil.y) * dy) / lenSq));
          const px = coil.x + dx * t;
          const py = coil.y + dy * t;
          const dLine = Math.hypot(e.x - px, e.y - py);
          if (dLine <= e.radius + 26) {
            this.damage.applyDamage(
              world,
              createDamageRequest('secondaryEffect', {
                source: 'chain_lightning',
                target: e,
                baseDamage: lineDmg,
                dirX: e.x - px,
                dirY: e.y - py,
                knockbackXY: 90,
                knockbackZ: 70,
                color: 0x7dd3fc,
                procCoeff: childProcCoeff(thunderCoeff, SOURCE_PROC_COEFF.chain_lightning),
                inheritedCritTier: parentCritTier || undefined,
              }),
            );
          }
        }
      }
    } finally {
      this.hooks.exitWorld(prev);
    }
  }

  updateActiveSkillEffects(world: World, dt: number): void {
    this.activeSkills.update(world, dt);
  }

  /** Dawn Lance: pulls Yumi forward along the beam path to the last pierced enemy (or max range), bursting & refreshing Focus. */
  executeDawnLancePull(world: World): void {
    this.activeSkills.executeDawnLancePull(world);
  }

  /** Ticks persistent item entities (Storm Coils, Time Ghosts, Mirror Silhouettes, Micro-Echoes, Ordnance). */
  updateItemEntities(world: World, dt: number): void {
    this.itemEntities.update(world, dt);
  }
}
