import { createEnemySlot } from '../world/EntityFactories';
import { outgoingDamage } from './StatusEffectSystem';
import { SHUTTER_FREEZE_CD_SHAVE } from '../../data/mutations';
import { ELITE_MODIFIERS, getEnemyArchetype, getEnemyAttack, orbitAngle } from '../../data/enemies';
import type { BrazierState, DamageRequest, Enemy, EnemyAttackBehavior, EnemyArchetype, ShrineState } from '../../data/types';
import { spawnChest, spawnXpGem } from '../LootSystem';
import { damageBrazier, GRAVITY_Z } from '../PhysicsSystem';
import type { World } from '../world/World';
import type { DamageSystem } from './DamageSystem';

export class EnemyAttackSystem {
  constructor(private readonly damage: DamageSystem) {}

  updateEnemyAttacksAndTelegraphs(world: World, dt: number): void {
    const p = world.player;
    this.damage.drainDebt(world, dt);
    if (p.hp <= 0) return;

    for (let i = 0; i < world.activeEnemyCount; i++) {
      const e = world.enemies[i]!;
      if (!e.active || e.state !== 'alive' || e.spawnDelay > 0 || e.stunTimer > 0 || e.floatTime !== 0) continue;

      const taunted = world.travel.taunts(e);
      const dx = (taunted ? world.travel.strawX : p.x) - e.x;
      const dy = (taunted ? world.travel.strawY : p.y) - e.y;
      const dist = Math.hypot(dx, dy);
      const arch = getEnemyArchetype(e.archetypeId);
      this.updateAttack(world, e, arch, dx, dy, dist, dt);
      if (e.isElite) this.updateEliteAttack(world, e, dist, dt);

      const vaultingAirborne = p.dashArcHeight > 0 && p.z > 22;
      if (arch.attack.kind === 'leap' && (e.aiPhase === 'action' || e.aiPhase === 'recover')) continue;
      if (!taunted && world.travel.phase <= 0 && !vaultingAirborne && dist <= e.radius + p.radius * 0.85 && p.invulnTimer <= 0) {
        this.damage.hurtPlayer(world, outgoingDamage(e), dx, dy);
      }
    }

    // 2) Enemy projectiles
    const boundX = world.map.halfWidth;
    const boundY = world.map.halfHeight;
    let epi = 0;
    while (epi < world.activeEnemyProjectileCount) {
      const ep = world.enemyProjectiles[epi]!;
      // Shutter Freeze: walking through a frozen enemy bolt erases it and shaves 0.15s off Piercing Dawn!
      if (ep.frozenByShutter && ep.stallTimer > 0) {
        const sdx = p.x - ep.x;
        const sdy = p.y - ep.y;
        const sr = p.radius + ep.radius + 10;
        if (sdx * sdx + sdy * sdy <= sr * sr) {
          const ab0 = p.abilities[0];
          if (ab0 && ab0.charges < ab0.maxCharges) {
            const shave = Math.min(0.45, SHUTTER_FREEZE_CD_SHAVE + (Math.max(1, world.getMutationStacks('shutter_freeze')) - 1) * 0.03);
            ab0.cooldownLeft = Math.max(0.05, ab0.cooldownLeft - shave);
          }
          world.spawnRingParticle(ep.x, ep.y, ep.z, 6, 34, 0x7dd3fc, 0.22, true);
          world.spawnParticleBurst(ep.x, ep.y, ep.z, 7, 0xe0f2fe, 60, 180, 1.8, 3.8, 0.12, 0.26, 60, 'shard', true);
          world.events.push('shutter_clear', ep.x, ep.y, ep.z, 0, 0, 1, 0x7dd3fc);
          world.releaseEnemyProjectile(epi);
          continue;
        }
      }
      // Rift-stalled bolts hang frozen and harmless, giving the player a window to slip past.
      let stepDt = dt;
      if (ep.stallTimer > 0) {
        const remaining = ep.stallTimer - dt;
        if (remaining > 0) {
          ep.stallTimer = remaining;
          epi++;
          continue;
        }
        ep.stallTimer = 0;
        stepDt = -remaining;
      }
      // Brass Hourglass time dilation slows enemy bolts by 50%.
      if (ep.slowTimer > 0) {
        ep.slowTimer = Math.max(0, ep.slowTimer - dt);
        stepDt *= ep.slowMult;
        if (ep.slowTimer === 0) ep.slowMult = 1;
      }
      const intercept = world.travel.intercept(world, ep, stepDt);
      if (intercept === 'catch') {
        world.releaseEnemyProjectile(epi);
        continue;
      }
      if (intercept === 'freeze') {
        epi++;
        continue;
      }
      stepDt *= world.weaponBehavior.shotSpeed?.(ep.x, ep.y) ?? 1;
      ep.life -= stepDt;
      ep.x += ep.vx * stepDt;
      ep.y += ep.vy * stepDt;

      // Folding Mirror Silhouette reflects enemy projectiles back at 3x damage!
      let reflected = false;
      for (let mi = 0; mi < world.activeMirrorSilhouetteCount; mi++) {
        const m = world.mirrorSilhouettes[mi]!;
        if (!m.active) continue;
        const mdx = m.x - ep.x;
        const mdy = m.y - ep.y;
        const mr = 36 + ep.radius;
        if (mdx * mdx + mdy * mdy <= mr * mr) {
          m.flashTimer = 0.25;
          const refl = world.acquireProjectile();
          if (refl) {
            const ang = Math.atan2(-ep.vy, -ep.vx);
            const spd = Math.max(760, Math.hypot(ep.vx, ep.vy) * 1.9);
            refl.kind = 'arrow';
            refl.x = ep.x;
            refl.y = ep.y;
            refl.z = ep.z;
            refl.startX = ep.x;
            refl.startY = ep.y;
            refl.angle = ang;
            refl.baseAngle = ang;
            refl.speed = spd;
            refl.vx = Math.cos(ang) * spd;
            refl.vy = Math.sin(ang) * spd;
            refl.scale = 1.25;
            refl.radius = 22;
            refl.collisionScale = 1;
            refl.trailInterval = 0.012;
            refl.arcWidth = 0.4;
            refl.damage = Math.max(18, Math.round(ep.damage * m.reflectMult));
            refl.critChance = world.computedWeaponStats.critChance;
            refl.critMultiplier = world.computedWeaponStats.critMultiplier;
            refl.knockbackXY = 220;
            refl.knockbackZ = 95;
            refl.pierceLeft = 3;
            refl.maxLife = 1.4;
            refl.life = 1.4;
            refl.color = 0xe2e8f0;
            refl.coreColor = 0x38bdf8;
            refl.alpha = 1;
            refl.isEcho = true;
            refl.trailX[0] = ep.x;
            refl.trailY[0] = ep.y;
            refl.trailCount = 1;
          }
          world.spawnRingParticle(ep.x, ep.y, ep.z, 6, 46, 0xe2e8f0, 0.22, true);
          world.spawnParticleBurst(ep.x, ep.y, ep.z, 8, 0x38bdf8, 80, 220, 2, 4.5, 0.14, 0.28, 80, 'shard', true);
          world.events.push('mirror_reflect', ep.x, ep.y, ep.z, -ep.vx, -ep.vy, m.reflectMult, 0xe2e8f0);
          reflected = true;
          break;
        }
      }
      if (reflected) {
        world.releaseEnemyProjectile(epi);
        continue;
      }

      const dx = p.x - ep.x;
      const dy = p.y - ep.y;
      const hitR = p.radius * 0.8 + ep.radius;
      const vaultingAirborne = p.dashArcHeight > 0 && p.z > 22;
      let hit = false;
      if (!vaultingAirborne && dx * dx + dy * dy <= hitR * hitR) {
        if (p.invulnTimer <= 0) {
          this.damage.hurtPlayer(world, ep.damage, ep.vx, ep.vy);
        }
        world.spawnParticleBurst(ep.x, ep.y, 22, 6, ep.color, 50, 160, 2, 4, 0.12, 0.25, 100, 'spark', true);
        hit = true;
      }

      // Only award a near miss once the shot is moving away.
      if (!hit && !ep.grazed && dx*ep.vx + dy*ep.vy <= 0 && dx*dx + dy*dy <= (hitR+45)**2) {
        ep.grazed = true;
        world.travel.graze(world, Math.hypot(dx,dy)-hitR);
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
        if (tg.kind === 'enemy_hazard' && tg.damage > 0) {
          this.impact(world, tg.x, tg.y, tg.radius, tg.damage, tg.color, true);
          tg.damage = 0;
          tg.timer = 0;
          tg.duration = 0.16;
          ti++;
          continue;
        }
        if (tg.kind === 'elite_blast') {
          const cfg = ELITE_MODIFIERS.explosive;
          world.addShake(9.5, 0, -1);
          world.spawnRingParticle(tg.x, tg.y, 10, 18, tg.radius, cfg.ringColor, 0.36, true);
          world.spawnParticleBurst(tg.x, tg.y, 18, 22, 0xf97316, 120, 360, 3, 7, 0.25, 0.55, 220, 'spark', true);
          world.spawnDecal(tg.x, tg.y, tg.radius * 0.65, 0x1c120d, 'scorch', 14, 0.55);
          world.events.push('elite_blast', tg.x, tg.y, 12, 0, 0, 1, cfg.ringColor);

          const pDist = Math.hypot(p.x - tg.x, p.y - tg.y);
          world.travel.graze(world, pDist - tg.radius - p.radius * 0.5);
          if (pDist <= tg.radius + p.radius * 0.5) {
            this.damage.hurtPlayer(world, tg.damage, p.x - tg.x, p.y - tg.y, 380);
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

  private updateAttack(
    world: World, e: Enemy, arch: EnemyArchetype, dx: number, dy: number, dist: number, dt: number,
  ): void {
    const color = arch.appearance.accentColor;
    const atk = getEnemyAttack(arch, e.bossPhase, e.attackIndex);
    if (atk.kind === 'none') return;

    e.aiTimer -= dt;
    if (e.aiPhase === 'chase') {
      const nextPhase = arch.boss?.phases[e.bossPhase + 1];
      if (nextPhase && e.hp <= e.maxHp * nextPhase.healthThreshold) {
        e.bossPhase++;
        e.attackIndex = 0;
        e.aiTimer = 0.85;
        e.squash = 0.67;
        world.addShake(8);
        world.addScreenFlash(color, 0.18);
        world.spawnRingParticle(e.x, e.y, 10, 22, e.radius * 4.3, color, 0.52, true);
        world.spawnParticleBurst(e.x, e.y, 30, 22, color, 110, 295, 3, 6, 0.25, 0.5, 275, 'spark', true);
        world.events.push('enemy_signal', e.x, e.y, 20, 0, 0, 2, color);
        return;
      }
      const trigger = atk.triggerRange ?? (atk.kind === 'slam' ? (atk.radius ?? 128) * 1.1 : atk.kind === 'dash' ? 290 : 540);
      const minTrigger = atk.minTriggerRange ?? (atk.kind === 'dash' && !arch.boss ? 60 : 0);
      if (e.aiTimer > 0 || dist >= trigger || dist < minTrigger) return;

      e.aiPhase = 'windup';
      e.aiTimer = atk.windup ?? 0.7;
      e.aimX = dist > 0 ? dx / dist : 1;
      e.aimY = dy / (dist || 1);
      e.facingX = e.aimX;
      e.facingY = e.aimY;

      if (atk.kind === 'leap' || atk.kind === 'vortex') {
        e.aimX = e.x + dx;
        e.aimY = e.y + dy;
        world.events.push(atk.kind === 'vortex' ? 'gravity_cast' : 'enemy_signal', e.x, e.y, 16, 0, 0, 0.65, color);
      } else if (atk.kind === 'burst' || atk.kind === 'orbit') {
        e.shotsLeft = atk.projectileCount ?? 1;
      } else if (atk.kind === 'slam') {
        e.aimX = e.x;
        e.aimY = e.y;
        world.spawnTelegraph(e.x, e.y, atk.radius ?? 128, e.aiTimer, color, 'brute_slam', 0, e.id);
      } else if (atk.kind === 'hazard') {
        this.castHazards(world, e, atk, color);
      }
      if (arch.boss || arch.movement.kind === 'flank' || (atk.projectileCount ?? 1) > 1) {
        world.events.push('enemy_signal', e.x, e.y, 20, e.facingX, e.facingY, arch.boss ? 0.85 : 0.45, color);
      }
    } else if (e.aiPhase === 'windup') {
      if (atk.kind === 'vortex') this.pullField(world, e, atk, dt);
      const lock = atk.lockTime ?? (atk.windup ?? 0.7) * 0.42;
      if (atk.kind === 'snipe' && e.aiTimer <= lock && e.aiTimer + dt > lock) {
        world.events.push('scope_lock', e.x, e.y, 22, 0, 0, 1, color);
        world.spawnRingParticle(e.x, e.y, 25, 30, 3, color, lock, true);
      }
      if (((atk.kind === 'ranged' || atk.kind === 'snipe') && e.aiTimer > lock) ||
          (atk.kind === 'burst' && e.shotsLeft === atk.projectileCount)) {
        e.aimX = dist > 0 ? dx / dist : 1;
        e.aimY = dy / (dist || 1);
        e.facingX = e.aimX;
        e.facingY = e.aimY;
      }
      if (e.aiTimer > 0) return;

      if (atk.kind === 'orbit' || atk.kind === 'burst') {
        if (atk.kind === 'burst') {
          // Limit tracking so a sharp reversal breaks the stream.
          const heading = Math.atan2(e.aimY, e.aimX);
          const turn = Math.atan2(dy * e.aimX - dx * e.aimY, dx * e.aimX + dy * e.aimY);
          const angle = heading + Math.max(-0.12, Math.min(0.12, turn));
          e.aimX = e.facingX = Math.cos(angle);
          e.aimY = e.facingY = Math.sin(angle);
        }
        this.fireVolley(world, e, arch, atk);
        if (--e.shotsLeft > 0) {
          e.aiTimer += atk.shotInterval ?? 0.2;
          return;
        }
        if (atk.kind === 'burst') {
          const speed = e.speed * (atk.speedMult ?? 2) * (e.attackIndex % 2 ? 1 : -1);
          e.vx = -e.aimY * speed;
          e.vy = e.aimX * speed;
          e.aiPhase = 'action';
          e.aiTimer = atk.duration ?? 0.26;
          world.events.push('enemy_dash', e.x, e.y, 8, e.vx, e.vy, 0.5, color);
        } else {
          e.aiPhase = 'recover';
          e.aiTimer = atk.recover ?? 0.65;
        }
      } else if (atk.kind === 'leap') {
        e.aiPhase = 'action';
        e.aiTimer = atk.duration ?? 0.8;
        e.vx = (e.aimX - e.x) / e.aiTimer;
        e.vy = (e.aimY - e.y) / e.aiTimer;
        // Ballistic initial velocity to land at the end of the telegraphed flight.
        e.vz = GRAVITY_Z * e.aiTimer * 0.5 - e.z / e.aiTimer;
        world.spawnRingParticle(e.x, e.y, 2, 6, 42, color, 0.22, true);
        world.events.push('enemy_dash', e.x, e.y, 8, e.vx, e.vy, 0.8, color);
      } else if (atk.kind === 'dash') {
        e.aiPhase = 'action';
        e.aiTimer = atk.duration ?? 0.3;
        e.vx = e.facingX * e.speed * (atk.speedMult ?? 3);
        e.vy = e.facingY * e.speed * (atk.speedMult ?? 3);
        world.spawnParticleBurst(e.x, e.y, 16, 8, color, 60, 180, 2, 4, 0.12, 0.26, 100, 'spark', true);
        world.spawnRingParticle(e.x, e.y, 3, 12, 48, color, 0.2, true);
        world.events.push('enemy_dash', e.x, e.y, 14, e.facingX, e.facingY, arch.boss ? 1.5 : 0.6, color);
      } else if (atk.kind === 'ranged') {
        this.fireVolley(world, e, arch, atk);
        this.finishAttack(e, atk);
      } else {
        e.aiPhase = 'recover';
        e.aiTimer = atk.recover ?? 0.48;
        e.squash = 0.78;
        if (atk.kind === 'snipe') this.snipe(world, e, arch);
        if (atk.kind === 'rally') this.rally(world, e, atk, color);
        if (atk.kind === 'vortex') this.impact(world, e.aimX, e.aimY, atk.radius ?? 92, outgoingDamage(e), color, true);
        if (atk.kind === 'slam') this.impact(world, e.aimX, e.aimY, atk.radius ?? 128, outgoingDamage(e), color, false);
      }
    } else if (e.aiPhase === 'action' && atk.kind === 'leap') {
      if (e.z > 0 || e.vz > 0) return;
      e.aiPhase = 'recover';
      e.aiTimer = atk.recover ?? 0.88;
      e.vx = e.vy = 0;
      e.squash = 0.85;
      this.impact(world, e.x, e.y, atk.radius ?? 86, outgoingDamage(e), color, false);
    } else if (e.aiTimer <= 0) {
      if (e.aiPhase === 'action' && atk.recover) {
        e.aiPhase = 'recover';
        e.aiTimer = atk.recover;
        e.vx *= 0.18;
        e.vy *= 0.18;
      } else {
        this.finishAttack(e, atk);
      }
    }
  }

  private readonly crossfire: DamageRequest = {
    source: 'crossfire', target: createEnemySlot(-1), baseDamage: 0, dirX: 0, dirY: 0,
    fromPlayer: false, canCrit: false, knockbackXY: 230, knockbackZ: 115,
    applySourceModifiers: false, applyTargetModifiers: true, triggerOnHitHooks: false,
    triggerOnKillHooks: false, triggerPassiveHit: false, showDamageNumber: true,
  };

  private snipe(world: World, e: Enemy, arch: EnemyArchetype): void {
    const atk = arch.attack;
    const range = atk.shotRange!;
    const color = arch.appearance.accentColor;
    const damage = Math.round(atk.projectileDamage! * outgoingDamage(e) / arch.damage);
    const hit = this.crossfire;
    hit.dirX = e.aimX;
    hit.dirY = e.aimY;
    hit.baseDamage = damage;
    // Project each center onto the locked ray, then check perpendicular distance.
    for (let i = -1; i < world.activeEnemyCount; i++) {
      const target = i < 0 ? world.player : world.enemies[i]!;
      const x = target.x - e.x;
      const y = target.y - e.y;
      const along = x * e.aimX + y * e.aimY;
      if (along <= 0 || along > range) continue;
      const miss = Math.abs(x * e.aimY - y * e.aimX) - target.radius - atk.radius!;
      if (miss > 0) {
        if (i < 0) world.travel.graze(world, miss);
        continue;
      }
      if (i < 0) {
        if (world.travel.phase <= 0 && !(world.player.dashArcHeight > 0 && world.player.z > 22))
          this.damage.hurtPlayer(world, damage, e.aimX, e.aimY);
      } else {
        const other = world.enemies[i]!;
        if (other.state !== 'alive' || other.spawnDelay > 0) continue;
        hit.target = other;
        this.damage.applyDamage(world, hit);
      }
    }
    world.spawnParticleBurst(e.x, e.y, 24, 12, color, 90, 210, 2, 4, 0.12, 0.25, 110, 'spark', true);
    world.events.push('rifle_fire', e.x, e.y, 24, e.aimX, e.aimY, 1, color);
    world.addShake(3, e.aimX, e.aimY);
  }

  private rally(world: World, e: Enemy, atk: EnemyAttackBehavior, color: number): void {
    const charge = e.attackIndex % 4 === 3;
    const radius = atk.radius!;
    for (let i = 0; i < world.activeEnemyCount; i++) {
      const ally = world.enemies[i]!;
      if (ally === e || ally.state !== 'alive' || ally.spawnDelay > 0 || ally.aiPhase !== 'chase' ||
          ally.stunTimer > 0 || ally.floatTime !== 0 || getEnemyArchetype(ally.archetypeId).boss ||
          Math.hypot(ally.x - e.x, ally.y - e.y) > radius) continue;
      ally.rallyTimer = atk.duration!;
      if (charge) {
        const dx = world.player.x - ally.x;
        const dy = world.player.y - ally.y;
        const speed = 530 / (Math.hypot(dx, dy) || 1);
        ally.vx = dx * speed;
        ally.vy = dy * speed;
      }
      world.spawnRingParticle(ally.x, ally.y, 6, 5, 26, color, 0.25, true);
    }
    world.spawnRingParticle(e.x, e.y, 5, 10, radius, color, 0.36, true);
    world.events.push('war_beat', e.x, e.y, 24, 0, 0, charge ? 2 : 1, color);
    if (charge) world.addShake(4);
  }

  private pullField(world: World, e: Enemy, atk: EnemyAttackBehavior, dt: number): void {
    const radius = atk.fieldRadius!;
    // Velocity impulses preserve player steering and let normal physics resolve walls.
    for (let i = -1; i < world.activeEnemyCount + world.activeGemCount; i++) {
      let strength = atk.pull! * dt;
      if (i < 0) {
        if (world.player.dashTimer > 0 || world.travel.phase > 0) continue;
        strength *= 1 - Math.min(0.9, world.computedWeaponStats.displacementResist);
      } else if (i < world.activeEnemyCount) {
        const other = world.enemies[i]!;
        if (other === e || other.state !== 'alive' || other.spawnDelay > 0 || other.aiPhase !== 'chase') continue;
        strength *= 1 - other.displacementResist;
      } else if (world.xpGems[i - world.activeEnemyCount]!.magnetized) continue;
      const obj = i < 0 ? world.player : i < world.activeEnemyCount ? world.enemies[i]! : world.xpGems[i - world.activeEnemyCount]!;
      const dx = e.aimX - obj.x;
      const dy = e.aimY - obj.y;
      const dist = Math.hypot(dx, dy);
      if (dist >= radius) continue;
      const pull = strength * (1 - dist / radius) / Math.max(24, dist);
      obj.vx += dx * pull;
      obj.vy += dy * pull;
    }
  }

  private finishAttack(e: Enemy, atk: EnemyAttackBehavior): void {
    e.aiPhase = 'chase';
    e.aiTimer = atk.cooldown ?? 1;
    e.attackIndex++;
  }

  private fireVolley(world: World, e: Enemy, arch: EnemyArchetype, atk: EnemyAttackBehavior): void {
    const count = e.shotsLeft > 0 ? 1 : atk.projectileCount ?? 1;
    const spread = atk.spread ?? 0;
    const angle = Math.atan2(e.aimY, e.aimX);
    const speed = atk.projectileSpeed ?? 330;
    const color = atk.projectileColor ?? arch.appearance.accentColor;
    const damage = Math.round((atk.projectileDamage ?? arch.damage) * outgoingDamage(e) / arch.damage);
    for (let i = 0; i < count; i++) {
      const ep = world.acquireEnemyProjectile();
      if (!ep) break;
      let heading = angle + (i - (count - 1) * 0.5) * spread;
      if (atk.kind === 'orbit') {
        const theta = orbitAngle(e.shotsLeft - 1, atk.projectileCount ?? 6, e.attackIndex);
        ep.x = e.x + Math.cos(theta) * (atk.orbitRadius ?? 54);
        ep.y = e.y + Math.sin(theta) * (atk.orbitRadius ?? 54);
        const taunted = world.travel.taunts(e);
        heading = Math.atan2((taunted ? world.travel.strawY : world.player.y) - ep.y,
          (taunted ? world.travel.strawX : world.player.x) - ep.x);
        world.spawnRingParticle(ep.x, ep.y, 22, 4, 21, color, 0.15, true);
      }
      const aimX = Math.cos(heading);
      const aimY = Math.sin(heading);
      if (atk.kind !== 'orbit') {
        ep.x = e.x + aimX * e.radius;
        ep.y = e.y + aimY * e.radius;
      }
      ep.z = arch.boss ? 37 : 22;
      ep.vx = aimX * speed;
      ep.vy = aimY * speed;
      ep.radius = 9;
      ep.damage = damage;
      ep.maxLife = 2.4;
      ep.life = ep.maxLife;
      ep.color = color;
      ep.stallTimer = 0;
    }
    e.squash = Math.max(e.squash, 0.34);
    world.spawnParticleBurst(e.x, e.y, arch.boss ? 37 : 22, count + 3, color, 55, 160, 2, 4, 0.12, 0.3, 85, 'spark', true);
    world.events.push(atk.kind === 'orbit' ? 'orb_release' : 'enemy_shoot', e.x, e.y, 24, e.aimX, e.aimY, e.shotsLeft || 1, color);
  }

  private castHazards(world: World, e: Enemy, atk: EnemyAttackBehavior, color: number): void {
    const count = atk.hazardCount ?? 1;
    const spacing = atk.hazardSpacing ?? 0;
    const boundX = world.map.halfWidth;
    const boundY = world.map.halfHeight;
    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) * 0.5) * spacing;
      const x = (world.travel.taunts(e) ? world.travel.strawX : world.player.x) + e.aimX * offset;
      const y = (world.travel.taunts(e) ? world.travel.strawY : world.player.y) + e.aimY * offset;
      if (Math.abs(x) > boundX || Math.abs(y) > boundY) continue;
      world.spawnTelegraph(x, y, atk.radius ?? 80, e.aiTimer + i * (atk.hazardStagger ?? 0), color, 'enemy_hazard', outgoingDamage(e), e.id);
    }
  }

  private updateEliteAttack(world: World, e: Enemy, dist: number, dt: number): void {
    if (e.eliteModifier === 'none') return;
    const cfg = ELITE_MODIFIERS[e.eliteModifier];
    if (cfg.guard) {
      e.modifierTimer -= dt;
      if (e.modifierTimer <= 0) {
        e.modifierTimer += cfg.guard.duration + cfg.guard.opening;
        e.guardAngle = Math.atan2(world.player.y - e.y, world.player.x - e.x);
        world.spawnRingParticle(e.x, e.y, 8, 12, 44, cfg.ringColor, 0.24, true);
        world.events.push('enemy_signal', e.x, e.y, 14, 0, 0, 0.38, cfg.ringColor);
      }
    }
    const storm = cfg.storm;
    if (!storm) return;
    e.modifierTimer -= dt;
    if (e.modifierTimer > 0 || dist > 480 || e.aiPhase !== 'chase') return;

    e.modifierTimer = storm.cooldown;
    const baseDamage = getEnemyArchetype(e.archetypeId).damage;
    const damage = Math.round(storm.damage * outgoingDamage(e) / baseDamage);
    const taunted = world.travel.taunts(e);
    world.spawnTelegraph(taunted ? world.travel.strawX : world.player.x, taunted ? world.travel.strawY : world.player.y, storm.radius, storm.windup, cfg.ringColor, 'enemy_hazard', damage);
    world.spawnRingParticle(e.x, e.y, 14, 8, 62, cfg.ringColor, 0.3, true);
    world.events.push('enemy_signal', e.x, e.y, 22, 0, 0, 0.7, cfg.ringColor);
  }

  private impact(world: World, x: number, y: number, radius: number, damage: number, color: number, hazard: boolean): void {
    world.addShake(radius >= 150 ? 10 : 6);
    world.spawnDecal(x, y, radius * 0.58, 0x0b0712, 'scorch', 10, 0.48);
    world.spawnRingParticle(x, y, 6, 16, radius, color, 0.34, true);
    world.spawnParticleBurst(x, y, hazard ? 38 : 8, 16, color, 100, 270, 2.5, 5.2, 0.2, 0.42, 340, 'spark', true);
    world.spawnParticleBurst(x, y, 6, 8, 0x262133, 60, 180, 7, 15, 0.28, 0.55, 60, 'dust', false);
    world.events.push(hazard ? 'enemy_hazard' : 'brute_slam', x, y, 4, 0, 0, 1, color);
    const p = world.player;
    const dx = p.x - x;
    const dy = p.y - y;
    world.travel.graze(world, Math.hypot(dx, dy) - radius - p.radius * 0.5);
    if (Math.hypot(dx, dy) <= radius + p.radius * 0.5) this.damage.hurtPlayer(world, damage, dx, dy, hazard ? 340 : 300);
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
      const inside = dx * dx + dy * dy <= s.radius * s.radius ||
        (world.travel.crane > 0 && Math.hypot(world.travel.craneX-s.x,world.travel.craneY-s.y) <= s.radius);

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
      world.healPlayer(healAmt);
      world.acquireDamageNumber(p.x, p.y, 58, healAmt, false, false, true);
      const count = world.spatialHash.queryRadius(s.x, s.y, 360, world.queryScratch);
      for (let i = 0; i < count; i++) {
        const e = world.queryScratch[i]!;
        if (e.state !== 'alive') continue;
        const dx = e.x - s.x;
        const dy = e.y - s.y;
        const d = Math.hypot(dx, dy) || 1;
        const resist = 1 - e.displacementResist;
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
