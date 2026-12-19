import { ELITE_MODIFIERS, getEnemyArchetype } from '../../data/enemies';
import type { BrazierState, ShrineState } from '../../data/types';
import { spawnChest, spawnXpGem } from '../LootSystem';
import { damageBrazier } from '../PhysicsSystem';
import type { World } from '../world/World';
import type { DamageSystem } from './DamageSystem';

export class EnemyAttackSystem {
  constructor(private readonly damage: DamageSystem) {}

  updateEnemyAttacksAndTelegraphs(world: World, dt: number): void {
    const p = world.player;

    // 1) Generic enemy attack behaviors driven by arch.attack.kind
    for (let i = 0; i < world.activeEnemyCount; i++) {
      const e = world.enemies[i]!;
      if (!e.active || e.state !== 'alive' || e.spawnDelay > 0) continue;

      const arch = getEnemyArchetype(e.archetypeId);
      const atk = arch.attack;
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const dist = Math.hypot(dx, dy);

      if (atk.kind === 'slam' && atk.radius && atk.windup && atk.cooldown) {
        e.aiTimer -= dt;
        if (e.aiPhase === 'chase' && e.aiTimer <= 0 && dist < atk.radius * 1.1) {
          e.aiPhase = 'windup';
          e.aiTimer = atk.windup;
          world.spawnTelegraph(e.x, e.y, atk.radius, atk.windup, 0xef4444, 'brute_slam');
        } else if (e.aiPhase === 'windup' && e.aiTimer <= 0) {
          e.aiPhase = 'recover';
          e.aiTimer = atk.recover ?? 0.48;
          e.squash = 0.78;
          world.addShake(7.5, 0, 1);
          world.spawnDecal(e.x, e.y, atk.radius * 0.58, 0x0b0712, 'scorch', 10, 0.48);
          world.spawnRingParticle(e.x, e.y, 6, 16, atk.radius, 0xe11d48, 0.34, true);
          world.spawnParticleBurst(e.x, e.y, 8, 14, 0xf43f5e, 100, 270, 2.5, 5.2, 0.2, 0.42, 340, 'spark', true);
          world.spawnParticleBurst(e.x, e.y, 6, 8, 0x262133, 60, 180, 7, 15, 0.28, 0.55, 60, 'dust', false);
          world.events.push('brute_slam', e.x, e.y, 4, 0, 0, 1, 0xe11d48);
          if (dist <= atk.radius + p.radius) {
            this.damage.hurtPlayer(world, e.damage, dx, dy);
          }
        } else if (e.aiPhase === 'recover' && e.aiTimer <= 0) {
          e.aiPhase = 'chase';
          e.aiTimer = atk.cooldown;
        }
      } else if (atk.kind === 'dash' && atk.speedMult && atk.windup && atk.duration && atk.cooldown) {
        const maxTrigger = atk.triggerRange ?? 290;
        const minTrigger = atk.minTriggerRange ?? 60;
        e.aiTimer -= dt;
        if (e.aiPhase === 'chase' && e.aiTimer <= 0 && dist < maxTrigger && dist > minTrigger) {
          e.aiPhase = 'windup';
          e.aiTimer = atk.windup;
          e.facingX = dx / (dist || 1);
          e.facingY = dy / (dist || 1);
        } else if (e.aiPhase === 'windup' && e.aiTimer <= 0) {
          e.aiPhase = 'action';
          e.aiTimer = atk.duration;
          e.vx = e.facingX * e.speed * atk.speedMult;
          e.vy = e.facingY * e.speed * atk.speedMult;
          world.spawnParticleBurst(e.x, e.y, 16, 4, 0xf59e0b, 60, 140, 2, 3.5, 0.12, 0.22, 80, 'spark', true);
        } else if (e.aiPhase === 'action' && e.aiTimer <= 0) {
          e.aiPhase = 'chase';
          e.aiTimer = atk.cooldown;
        }
      } else if (
        atk.kind === 'ranged' &&
        atk.cooldown &&
        atk.windup &&
        atk.projectileSpeed &&
        atk.projectileDamage
      ) {
        const maxTrigger = atk.triggerRange ?? 540;
        const projCol = atk.projectileColor ?? arch.appearance.accentColor;
        e.aiTimer -= dt;
        if (e.aiPhase === 'chase' && e.aiTimer <= 0 && dist < maxTrigger) {
          e.aiPhase = 'windup';
          e.aiTimer = atk.windup;
          const d = dist || 1;
          e.aimX = dx / d;
          e.aimY = dy / d;
          e.facingX = e.aimX;
          e.facingY = e.aimY;
        } else if (e.aiPhase === 'windup') {
          const d = dist || 1;
          if (e.aiTimer > atk.windup * 0.42) {
            e.aimX = dx / d;
            e.aimY = dy / d;
          }
          if (e.aiTimer <= 0) {
            const ep = world.acquireEnemyProjectile();
            if (ep) {
              ep.x = e.x + e.aimX * 18;
              ep.y = e.y + e.aimY * 18;
              ep.z = 22;
              ep.vx = e.aimX * atk.projectileSpeed;
              ep.vy = e.aimY * atk.projectileSpeed;
              ep.radius = 9;
              ep.damage = atk.projectileDamage;
              ep.maxLife = 2.4;
              ep.life = ep.maxLife;
              ep.color = projCol;
            }
            world.events.push('enemy_shoot', e.x, e.y, 24, e.aimX, e.aimY, 1, projCol);
            e.aiPhase = 'chase';
            e.aiTimer = atk.cooldown;
          }
        }
      }

      const hitDist = e.radius + p.radius * 0.85;
      if (dist <= hitDist && p.invulnTimer <= 0) {
        this.damage.hurtPlayer(world, e.damage, dx, dy);
      }
    }

    // 2) Enemy projectiles
    const boundX = world.map.halfWidth;
    const boundY = world.map.halfHeight;
    let epi = 0;
    while (epi < world.activeEnemyProjectileCount) {
      const ep = world.enemyProjectiles[epi]!;
      ep.life -= dt;
      ep.x += ep.vx * dt;
      ep.y += ep.vy * dt;

      const dx = p.x - ep.x;
      const dy = p.y - ep.y;
      const hitR = p.radius * 0.8 + ep.radius;
      let hit = false;
      if (dx * dx + dy * dy <= hitR * hitR) {
        if (p.invulnTimer <= 0) {
          this.damage.hurtPlayer(world, ep.damage, ep.vx, ep.vy);
        }
        world.spawnParticleBurst(ep.x, ep.y, 22, 6, ep.color, 50, 160, 2, 4, 0.12, 0.25, 100, 'spark', true);
        hit = true;
      }

      if (hit || ep.life <= 0 || Math.abs(ep.x) > boundX || Math.abs(ep.y) > boundY) {
        world.releaseEnemyProjectile(epi);
        continue;
      }
      epi++;
    }

    // 3) Telegraphs (elite_blast & snare_ring)
    let ti = 0;
    while (ti < world.activeTelegraphCount) {
      const tg = world.telegraphs[ti]!;
      tg.timer += dt;

      if (tg.kind === 'snare_ring') {
        const sc = world.spatialHash.queryRadius(tg.x, tg.y, tg.radius, world.queryScratch);
        const tickHit = Math.floor((tg.timer - dt) * 2) !== Math.floor(tg.timer * 2);
        for (let j = 0; j < sc; j++) {
          const e = world.queryScratch[j]!;
          if (e.state !== 'alive') continue;
          e.slowTimer = Math.max(e.slowTimer, 0.45);
          if (tickHit) {
            const sDmg = Math.max(6, Math.round(world.computedWeaponStats.damage * 0.45));
            this.damage.applyDamage(world, {
              source: 'snare',
              target: e,
              baseDamage: sDmg,
              dirX: e.x - tg.x,
              dirY: e.y - tg.y,
              fromPlayer: true,
              canCrit: false,
              applySourceModifiers: false,
              applyTargetModifiers: false,
              triggerOnHitHooks: false,
              triggerOnKillHooks: true,
              triggerPassiveHit: false,
              showDamageNumber: true,
            });
          }
        }
      }

      if (tg.timer >= tg.duration) {
        if (tg.kind === 'elite_blast') {
          const cfg = ELITE_MODIFIERS.explosive;
          world.addShake(9.5, 0, -1);
          world.spawnRingParticle(tg.x, tg.y, 10, 18, tg.radius, cfg.ringColor, 0.36, true);
          world.spawnParticleBurst(tg.x, tg.y, 18, 22, 0xf97316, 120, 360, 3, 7, 0.25, 0.55, 220, 'spark', true);
          world.spawnDecal(tg.x, tg.y, tg.radius * 0.65, 0x1c120d, 'scorch', 14, 0.55);
          world.events.push('elite_blast', tg.x, tg.y, 12, 0, 0, 1, cfg.ringColor);

          const pDist = Math.hypot(p.x - tg.x, p.y - tg.y);
          if (pDist <= tg.radius + p.radius * 0.5) {
            this.damage.hurtPlayer(world, cfg.explosionDamage, p.x - tg.x, p.y - tg.y);
          }

          const count = world.spatialHash.queryRadius(tg.x, tg.y, tg.radius, world.queryScratch);
          for (let j = 0; j < count; j++) {
            const e = world.queryScratch[j]!;
            if (e.state !== 'alive') continue;
            this.damage.applyDamage(world, {
              source: 'elite_blast',
              target: e,
              baseDamage: 55,
              dirX: e.x - tg.x,
              dirY: e.y - tg.y,
              fromPlayer: true,
              canCrit: false,
              forceCritDisplay: true,
              knockbackXY: 260,
              knockbackZ: 140,
              applySourceModifiers: false,
              applyTargetModifiers: false,
              triggerOnHitHooks: false,
              triggerOnKillHooks: true,
              triggerPassiveHit: false,
              showDamageNumber: true,
            });
          }
        }
        world.releaseTelegraph(ti);
        continue;
      }
      ti++;
    }
  }

  updateMapInteractions(
    world: World,
    dt: number,
    spawnAmbush: (x: number, y: number, count: number) => void,
  ): void {
    const p = world.player;

    for (let i = 0; i < world.braziers.length; i++) {
      const b = world.braziers[i]!;
      if (b.destroyed) {
        b.respawnLeft -= dt;
        if (b.respawnLeft <= 0) {
          b.destroyed = false;
          b.ignited = false;
          b.hp = b.maxHp;
          b.respawnLeft = 0;
          world.spawnRingParticle(b.x, b.y, 8, 8, b.radius * 2.1, 0xf97316, 0.35, true);
        }
        continue;
      }
      if (b.ignited) {
        b.igniteTimer -= dt;
        if (b.igniteTimer <= 0) {
          this.detonateBrazier(world, b);
        }
      }
    }

    for (let i = 0; i < world.shrines.length; i++) {
      const s = world.shrines[i]!;
      s.pulseTimer += dt * 2.4;

      if (s.cooldownLeft > 0) {
        s.cooldownLeft = Math.max(0, s.cooldownLeft - dt);
        s.chargeProgress = 0;
        continue;
      }

      const dx = p.x - s.x;
      const dy = p.y - s.y;
      const inside = dx * dx + dy * dy <= s.radius * s.radius;

      if (inside) {
        s.chargeProgress = Math.min(1, s.chargeProgress + dt / s.chargeTime);
        s.tickSoundTimer -= dt;
        if (s.tickSoundTimer <= 0 && s.chargeProgress < 1) {
          s.tickSoundTimer = 0.28;
          world.events.push('shrine_charge', s.x, s.y, 20, 0, 0, s.chargeProgress, s.color);
          world.spawnRingParticle(s.x, s.y, 8, s.radius * 0.9, s.radius * 0.35, s.color, 0.26, true);
        }
        if (s.chargeProgress >= 1) {
          this.activateShrine(world, s, spawnAmbush);
        }
      } else if (s.chargeProgress > 0) {
        s.chargeProgress = Math.max(0, s.chargeProgress - dt * 0.45);
      }
    }
  }

  private detonateBrazier(world: World, b: BrazierState): void {
    b.ignited = false;
    b.destroyed = true;
    b.respawnLeft = b.respawnTime;

    world.addShake(12.5, 0, 1);
    world.addHitStop(0.03);
    world.spawnRingParticle(b.x, b.y, 12, 22, b.blastRadius, 0xf97316, 0.38, true);
    world.spawnRingParticle(b.x, b.y, 14, 14, b.blastRadius * 0.65, 0xfef08a, 0.24, true);
    world.spawnParticleBurst(b.x, b.y, 22, 26, 0xf97316, 130, 390, 3, 7.5, 0.24, 0.56, 260, 'spark', true);
    world.spawnParticleBurst(b.x, b.y, 18, 12, 0xfef08a, 90, 250, 2.5, 5, 0.16, 0.36, 180, 'ember', true);
    world.spawnDecal(b.x, b.y, b.blastRadius * 0.52, 0x1a0f0a, 'scorch', 18, 0.58);
    world.events.push('brazier_explode', b.x, b.y, 18, 0, 0, 1, 0xf97316);

    const count = world.spatialHash.queryRadius(b.x, b.y, b.blastRadius, world.queryScratch);
    for (let i = 0; i < count; i++) {
      const e = world.queryScratch[i]!;
      if (e.state !== 'alive') continue;
      this.damage.applyDamage(world, {
        source: 'brazier',
        target: e,
        baseDamage: b.blastDamage,
        dirX: e.x - b.x,
        dirY: e.y - b.y,
        fromPlayer: true,
        canCrit: false,
        forceCritDisplay: true,
        knockbackXY: 380,
        knockbackZ: 220,
        applySourceModifiers: false,
        applyTargetModifiers: true,
        triggerOnHitHooks: false,
        triggerOnKillHooks: true,
        triggerPassiveHit: false,
        showDamageNumber: true,
      });
    }

    for (let i = 0; i < world.braziers.length; i++) {
      const other = world.braziers[i]!;
      if (other.id === b.id || other.destroyed || other.ignited) continue;
      const dx = other.x - b.x;
      const dy = other.y - b.y;
      const r = b.blastRadius * 1.05;
      if (dx * dx + dy * dy <= r * r) {
        damageBrazier(world, other, other.maxHp + 1, dx, dy);
      }
    }
  }

  private activateShrine(
    world: World,
    s: ShrineState,
    spawnAmbush: (x: number, y: number, count: number) => void,
  ): void {
    const p = world.player;
    s.chargeProgress = 0;
    s.cooldownLeft = s.cooldown;
    world.shrinesActivated++;

    world.addShake(11, 0, -1);
    world.addScreenFlash(s.color, 0.28);
    world.spawnRingParticle(s.x, s.y, 16, 20, 320, s.color, 0.55, true);
    world.spawnParticleBurst(s.x, s.y, 28, 28, s.color, 120, 360, 3, 7, 0.3, 0.72, 220, 'spark', true);
    world.events.push('shrine_activate', s.x, s.y, 28, 0, 0, 1, s.color);

    if (s.kind === 'wrath') {
      p.wrathBuffTimer = Math.max(p.wrathBuffTimer, 10);
      world.recomputeStats();
      const novaR = 420;
      const count = world.spatialHash.queryRadius(s.x, s.y, novaR, world.queryScratch);
      for (let i = 0; i < count; i++) {
        const e = world.queryScratch[i]!;
        if (e.state !== 'alive') continue;
        this.damage.applyDamage(world, {
          source: 'shrine',
          target: e,
          baseDamage: 95,
          dirX: e.x - s.x,
          dirY: e.y - s.y,
          fromPlayer: true,
          canCrit: false,
          forceCritDisplay: true,
          knockbackXY: 340,
          knockbackZ: 200,
          applySourceModifiers: false,
          applyTargetModifiers: false,
          triggerOnHitHooks: false,
          triggerOnKillHooks: true,
          triggerPassiveHit: false,
          showDamageNumber: true,
        });
      }
      world.spawnRingParticle(s.x, s.y, 12, 28, novaR, 0xfef08a, 0.48, true);
    } else if (s.kind === 'renewal') {
      const healAmt = Math.round(p.maxHp * 0.35);
      p.hp = Math.min(p.maxHp, p.hp + healAmt);
      world.acquireDamageNumber(p.x, p.y, 58, healAmt, false, false, true);
      const count = world.spatialHash.queryRadius(s.x, s.y, 360, world.queryScratch);
      for (let i = 0; i < count; i++) {
        const e = world.queryScratch[i]!;
        if (e.state !== 'alive') continue;
        const dx = e.x - s.x;
        const dy = e.y - s.y;
        const d = Math.hypot(dx, dy) || 1;
        const resist = 1 - e.knockbackResist;
        e.vx += (dx / d) * 360 * resist;
        e.vy += (dy / d) * 360 * resist;
        e.vz = Math.max(e.vz, 130);
      }
    } else if (s.kind === 'gale') {
      p.slipstreamTimer = Math.max(p.slipstreamTimer, 4.5);
      p.momentum = 1;
      world.recomputeStats();
      for (let i = 0; i < world.activeGemCount; i++) {
        const gem = world.xpGems[i]!;
        if (gem.active) {
          gem.magnetized = true;
        }
      }
      const count = world.spatialHash.queryRadius(s.x, s.y, 360, world.queryScratch);
      for (let i = 0; i < count; i++) {
        const e = world.queryScratch[i]!;
        if (e.state !== 'alive') continue;
        this.damage.applyDamage(world, {
          source: 'shrine',
          target: e,
          baseDamage: 60,
          dirX: e.x - s.x,
          dirY: e.y - s.y,
          fromPlayer: true,
          canCrit: false,
          forceCritDisplay: true,
          applySourceModifiers: false,
          applyTargetModifiers: false,
          triggerOnHitHooks: false,
          triggerOnKillHooks: true,
          triggerPassiveHit: false,
          showDamageNumber: true,
        });
      }
    } else if (s.kind === 'bounty') {
      for (let i = 0; i < 8; i++) {
        spawnXpGem(world, s.x, s.y, 10);
      }
      spawnChest(world, s.x, s.y, 'shrine');
      spawnAmbush(s.x, s.y, 10);
    }
  }
}
