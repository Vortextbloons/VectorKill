import { createEnemySlot } from '../world/EntityFactories';
import { RALLY_HASTE_MULT, applyBurnStack, outgoingDamage } from './StatusEffectSystem';
import { isPrismWeapon } from '../../data/weaponBehavior';
import { PRISM_REFRACT_SHOT_SPEED } from '../../data/weapons/prismLock';
import { BURN_DURATION } from '../../data/items';
import { SHUTTER_FREEZE_CD_SHAVE } from '../../data/mutations';
import { ELITE_MODIFIERS, SUMMON_SPAWN_PAD, getEnemyArchetype, getEnemyAttack, orbitAngle, summonSpawnOffset } from '../../data/enemies';
import type { BrazierState, DamageRequest, EliteModifierConfig, Enemy, EnemyAttackBehavior, EnemyArchetype, ShrineState, Telegraph } from '../../data/types';
import { spawnChest, spawnXpGem } from '../LootSystem';
import { damageBrazier, GRAVITY_Z } from '../PhysicsSystem';
import { spawnEnemyInWorld } from '../WaveDirector';
import type { World } from '../world/World';
import { createDamageRequest } from './DamagePolicies';
import type { DamageSystem } from './DamageSystem';

export class EnemyAttackSystem {
  private prismWorld: World | null = null;
  private readonly acquirePrismBolt = () => this.prismWorld!.acquireProjectile();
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
        const cx = world.travel.craneX;
        const cy = world.travel.craneY;
        const cnt = world.spatialHash.queryRadius(cx, cy, 520, world.queryScratch);
        let best: Enemy | null = null;
        let bestDistSq = 520 * 520;
        for (let k = 0; k < cnt; k++) {
          const e = world.queryScratch[k]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          const dSq = (e.x - cx) ** 2 + (e.y - cy) ** 2;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            best = e;
          }
        }
        if (best) {
          world.spawnLightningBolt(cx, cy, 42, best.x, best.y, best.z + 24, 0xfef3c7, 0.22);
          world.spawnRingParticle(best.x, best.y, best.z + 20, 6, 36, 0xfbbf24, 0.22, true);
          this.damage.applyDamage(world, createDamageRequest('secondaryEffect', {
            source: 'radial_burst',
            target: best,
            baseDamage: Math.max(8, Math.round(world.computedWeaponStats.damage * 1.5)),
            dirX: best.x - cx,
            dirY: best.y - cy,
            knockbackXY: 120,
            knockbackZ: 45,
            color: 0xfef3c7,
            procCoeff: 0.5,
          }));
        }
        world.releaseEnemyProjectile(epi);
        continue;
      }
      if (intercept === 'freeze') {
        epi++;
        continue;
      }
      stepDt *= world.weaponBehavior.shotSpeed?.(ep.x, ep.y) ?? 1;
      const prevEpX = ep.x;
      const prevEpY = ep.y;
      ep.life -= stepDt;
      ep.x += ep.vx * stepDt;
      ep.y += ep.vy * stepDt;

      if (isPrismWeapon(world.weaponBehavior) && world.weaponBehavior.interceptEnemyShot) {
        this.prismWorld = world;
        const res = world.weaponBehavior.interceptEnemyShot(world, ep, prevEpX, prevEpY, this.acquirePrismBolt);
        if (res === 'inverted' || res === 'parried') {
          world.releaseEnemyProjectile(epi);
          continue;
        }
      }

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
            refl.attackId = world.player.attackCounter;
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

      if (tg.kind === 'null_field' && tg.casterId >= 0) {
        let casterAlive = false;
        for (let k = 0; k < world.activeEnemyCount; k++) {
          const c = world.enemies[k]!;
          if (c.id === tg.casterId && c.active && c.state === 'alive') {
            casterAlive = true;
            break;
          }
        }
        if (!casterAlive) {
          this.collapseNullField(world, tg);
          world.releaseTelegraph(ti);
          continue;
        }
      }

      if (tg.kind === 'snare_ring') {
        const sc = world.spatialHash.queryRadius(tg.x, tg.y, tg.radius, world.queryScratch);
        const tickHit = Math.floor((tg.timer - dt) * 2) !== Math.floor(tg.timer * 2);
        for (let j = 0; j < sc; j++) {
          const e = world.queryScratch[j]!;
          if (e.state !== 'alive') continue;
          e.slowTimer = Math.max(e.slowTimer, 0.45);
          if (tickHit) {
            const sDmg = Math.max(6, Math.round(world.computedWeaponStats.damage * 0.45));
            this.damage.applyDamage(world, createDamageRequest('secondaryEffect', {
              source: 'snare',
              target: e,
              baseDamage: sDmg,
              dirX: e.x - tg.x,
              dirY: e.y - tg.y,
            }));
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
          world.addShake(13, 0, -1);
          world.addHitStop(0.036);
          world.addScreenFlash(tg.color, 0.22);
          world.spawnRingParticle(tg.x, tg.y, 10, 20, tg.radius * 1.15, tg.color, 0.42, true);
          world.spawnRingParticle(tg.x, tg.y, 16, 10, tg.radius * 0.68, 0xffffff, 0.24, true);
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2 + 0.25;
            world.spawnSlashLine(tg.x + Math.cos(a) * 14, tg.y + Math.sin(a) * 14, 18, a, tg.radius * 0.68, k % 2 === 0 ? 0xffffff : tg.color, 0.24);
          }
          world.spawnParticleBurst(tg.x, tg.y, 18, 28, tg.color, 130, 390, 3.2, 7.5, 0.25, 0.58, 220, 'spark', true);
          world.spawnParticleBurst(tg.x, tg.y, 14, 14, 0xfff1e6, 80, 260, 2.2, 5.2, 0.18, 0.38, 170, 'ember', true);
          world.spawnParticleBurst(tg.x, tg.y, 10, 12, 0x1c120d, 55, 190, 7, 16, 0.32, 0.64, 25, 'dust', false);
          world.spawnDecal(tg.x, tg.y, tg.radius * 0.72, 0x1c120d, 'scorch', 16, 0.62);
          world.events.push('elite_blast', tg.x, tg.y, 12, 0, 0, 1.2, tg.color);

          const pDist = Math.hypot(p.x - tg.x, p.y - tg.y);
          world.travel.graze(world, pDist - tg.radius - p.radius * 0.5);
          if (pDist <= tg.radius + p.radius * 0.5) {
            this.damage.hurtPlayer(world, tg.damage, p.x - tg.x, p.y - tg.y, 380);
          }

          const blastEnemyDmg = Math.max(20, Math.round(tg.damage * 0.85));
          const count = world.spatialHash.queryRadius(tg.x, tg.y, tg.radius, world.queryScratch);
          for (let j = 0; j < count; j++) {
            const e = world.queryScratch[j]!;
            if (e.state !== 'alive') continue;
            this.damage.applyDamage(world, createDamageRequest('explosion', {
              source: 'elite_blast',
              target: e,
              baseDamage: blastEnemyDmg,
              dirX: e.x - tg.x,
              dirY: e.y - tg.y,
              forceCritDisplay: true,
              knockbackXY: 260,
              knockbackZ: 140,
            }));
          }
        } else if (tg.kind === 'elite_chill') {
          world.spawnRingParticle(tg.x, tg.y, 8, 18, tg.radius, tg.color, 0.34, true);
          world.spawnRingParticle(tg.x, tg.y, 16, 8, tg.radius * 0.62, 0xf0fdff, 0.24, true);
          world.spawnParticleBurst(tg.x, tg.y, 16, 18, tg.color, 90, 280, 2, 5, 0.22, 0.48, 180, 'shard', true);
          world.spawnParticleBurst(tg.x, tg.y, 20, 10, 0xe0f7ff, 70, 200, 2, 4, 0.18, 0.36, 120, 'spark', true);
          world.spawnDecal(tg.x, tg.y, tg.radius * 0.58, 0x0d2a36, 'snare', 8, 0.42);
          world.addShake(4.5, 0, -1);
          world.events.push('elite_chill', tg.x, tg.y, 16, 0, 0, 1, tg.color);
          const pDist = Math.hypot(p.x - tg.x, p.y - tg.y);
          if (pDist <= tg.radius + p.radius * 0.5) {
            // Chill only lands when the hit itself lands: hurtPlayer returns false
            // while invulnerable, and an i-frame dodge must not eat the slow either.
            const landed = this.damage.hurtPlayer(world, tg.damage, p.x - tg.x, p.y - tg.y, 220);
            if (landed) {
              const slowDur = ELITE_MODIFIERS.chilling.chill?.slowDuration ?? 2.2;
              p.chillTimer = Math.max(p.chillTimer, slowDur);
              world.spawnParticleBurst(p.x, p.y, 22, 8, 0x67e8f9, 60, 180, 2, 4, 0.18, 0.36, 90, 'shard', true);
            }
          }
        } else if (tg.kind === 'null_field') {
          this.collapseNullField(world, tg);
        }
        world.releaseTelegraph(ti);
        continue;
      }
      ti++;
    }
  }

  private collapseNullField(world: World, tg: Telegraph): void {
    world.spawnRingParticle(tg.x, tg.y, 10, 16, tg.radius * 0.78, tg.color, 0.34, true);
    world.spawnParticleBurst(tg.x, tg.y, 24, 12, 0xc4b5fd, 70, 220, 2, 4.5, 0.2, 0.42, -40, 'spark', true);
    world.events.push('null_collapse', tg.x, tg.y, 20, 0, 0, 1, tg.color);
  }

  private updateAttack(
    world: World, e: Enemy, arch: EnemyArchetype, dx: number, dy: number, dist: number, dt: number,
  ): void {
    const color = arch.appearance.accentColor;
    const atk = getEnemyAttack(arch, e.bossPhase, e.attackIndex);
    if (atk.kind === 'none') return;

    // Rally and Frenzy compress windup/recover timers (attack tempo). Slam and
    // hazard attacks are the exception during windup: they spawn a world telegraph
    // whose duration is the nominal windup, so hasting aiTimer would fire the
    // attack before the warning animation finishes. Their cooldown/recover still
    // benefit from haste, keeping the tempo gain without stealing reaction time.
    const telegraphedWindup =
      e.aiPhase === 'windup' && (atk.kind === 'slam' || atk.kind === 'hazard');
    let haste = !telegraphedWindup && e.rallyTimer > 0 ? RALLY_HASTE_MULT : 1;
    if (!telegraphedWindup && e.enraged) {
      if (e.eliteModifier !== 'none') {
        const f = ELITE_MODIFIERS[e.eliteModifier].frenzy;
        if (f) haste *= f.haste;
      }
      if (e.eliteModifier2 !== 'none') {
        const f = ELITE_MODIFIERS[e.eliteModifier2].frenzy;
        if (f) haste *= f.haste;
      }
    }
    e.aiTimer -= dt * haste;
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

      if (atk.kind === 'leap' || atk.kind === 'vortex' || atk.kind === 'null_field') {
        e.aimX = e.x + dx;
        e.aimY = e.y + dy;
        world.events.push(
          atk.kind === 'vortex' ? 'gravity_cast' : 'enemy_signal',
          e.x, e.y, 16, 0, 0, atk.kind === 'null_field' ? 0.55 : 0.65, color,
        );
      } else if (atk.kind === 'summon') {
        e.aimX = e.x;
        e.aimY = e.y;
        world.events.push('summon_cast', e.x, e.y, 24, 0, 0, 1, color);
      } else if (atk.kind === 'burst' || atk.kind === 'orbit') {
        e.shotsLeft = atk.projectileCount ?? 1;
      } else if (atk.kind === 'slam') {
        e.aimX = e.x;
        e.aimY = e.y;
        world.spawnTelegraph(e.x, e.y, atk.radius ?? 128, e.aiTimer, color, 'brute_slam', 0, e.id);
      } else if (atk.kind === 'hazard') {
        this.castHazards(world, e, atk, color);
      } else if (atk.kind === 'charge') {
        e.aimX = e.x;
        e.aimY = e.y;
        world.spawnRingParticle(e.x, e.y, 4, 10, e.radius * 1.9, color, 0.32, true);
        world.events.push('enemy_signal', e.x, e.y, 20, e.facingX, e.facingY, 0.7, color);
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
      } else if (atk.kind === 'charge') {
        e.aiPhase = 'action';
        e.aiTimer = atk.duration ?? 0.8;
        const chargeSpeed = e.speed * (atk.speedMult ?? 4);
        e.vx = e.facingX * chargeSpeed;
        e.vy = e.facingY * chargeSpeed;
        e.squash = 0.82;
        world.spawnRingParticle(e.x, e.y, 4, 18, e.radius * 2.4, color, 0.34, true);
        world.spawnParticleBurst(e.x, e.y, 8, 18, color, 90, 300, 3, 6.5, 0.2, 0.44, 120, 'dust', false);
        world.spawnParticleBurst(e.x, e.y, 18, 10, color, 80, 260, 2, 4.5, 0.14, 0.3, 80, 'spark', true);
        world.addShake(4.5, e.facingX, e.facingY);
        world.events.push('juggernaut_charge', e.x, e.y, 16, e.facingX, e.facingY, 1, color);
      } else if (atk.kind === 'ranged') {
        this.fireVolley(world, e, arch, atk);
        this.finishAttack(e, atk);
      } else {
        e.aiPhase = 'recover';
        e.aiTimer = atk.recover ?? 0.48;
        e.squash = 0.78;
        if (atk.kind === 'snipe') this.snipe(world, e, arch);
        if (atk.kind === 'rally') this.rally(world, e, atk, color);
        if (atk.kind === 'summon') this.summon(world, e, atk, color);
        if (atk.kind === 'null_field') this.castNullField(world, e, atk, color);
        if (atk.kind === 'vortex') this.impact(world, e.aimX, e.aimY, atk.radius ?? 92, outgoingDamage(e), color, true);
        if (atk.kind === 'slam') {
          const slamDamage = outgoingDamage(e);
          this.impact(world, e.aimX, e.aimY, atk.radius ?? 128, slamDamage, color, false);
          if (atk.aftershockRadius && atk.aftershockDelay) {
            world.spawnTelegraph(
              e.aimX, e.aimY, atk.aftershockRadius, atk.aftershockDelay, color, 'enemy_hazard',
              Math.round(slamDamage * (atk.aftershockDamageMult ?? 0.7)), e.id,
            );
            world.spawnRingParticle(e.aimX, e.aimY, 8, 10, atk.aftershockRadius * 0.52, color, 0.22, true);
          }
        }
      }
    } else if (e.aiPhase === 'action' && atk.kind === 'leap') {
      // Track the player briefly after takeoff, then commit to the landing point.
      const leapDuration = atk.duration ?? 0.8;
      const homing = atk.homing ?? 0;
      if (homing > 0 && e.aiTimer > leapDuration * (1 - homing)) {
        const pl = world.player;
        const remaining = Math.max(0.12, e.aiTimer);
        const trackX = (pl.x - e.x) / remaining;
        const trackY = (pl.y - e.y) / remaining;
        const blend = 1 - Math.exp(-6 * dt);
        e.vx += (trackX - e.vx) * blend;
        e.vy += (trackY - e.vy) * blend;
      }
      if (e.z > 0 || e.vz > 0) return;
      e.aiPhase = 'recover';
      e.aiTimer = atk.recover ?? 0.88;
      e.vx = e.vy = 0;
      e.squash = 0.85;
      this.impact(world, e.x, e.y, atk.radius ?? 86, outgoingDamage(e), color, false);
    } else if (e.aiPhase === 'action' && atk.kind === 'charge') {
      if (Math.random() < dt * 34) {
        world.spawnParticleBurst(
          e.x, e.y, 4, 2, color, 40, 140, 4, 8, 0.18, 0.34, 40, 'dust', false,
        );
      }
      const boundX = world.map.halfWidth - e.radius - 12;
      const boundY = world.map.halfHeight - e.radius - 12;
      let crashed = false;
      let crashX = 0;
      let crashY = 0;
      if (e.x <= -boundX + 2) { crashed = true; crashX = 1; }
      else if (e.x >= boundX - 2) { crashed = true; crashX = -1; }
      if (e.y <= -boundY + 2) { crashed = true; crashY = 1; }
      else if (e.y >= boundY - 2) { crashed = true; crashY = -1; }
      if (!crashed) {
        for (let k = 0; k < world.pillars.length; k++) {
          const pil = world.pillars[k]!;
          if (pil.destroyed) continue;
          const pdx = e.x - pil.x;
          const pdy = e.y - pil.y;
          const pd = Math.hypot(pdx, pdy);
          if (pd <= e.radius + pil.radius + 3) {
            crashed = true;
            crashX = pd > 0.001 ? pdx / pd : 1;
            crashY = pd > 0.001 ? pdy / pd : 0;
            break;
          }
        }
      }
      if (crashed) {
        this.chargeCrash(world, e, atk, color, crashX, crashY);
      } else if (e.aiTimer <= 0) {
        if (atk.recover) {
          e.aiPhase = 'recover';
          e.aiTimer = atk.recover;
          e.vx *= 0.18;
          e.vy *= 0.18;
        } else {
          this.finishAttack(e, atk);
        }
      }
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

  private readonly summonOffset = { dx: 0, dy: 0 };

  private readonly crossfire: DamageRequest = createDamageRequest('hostile', {
    source: 'crossfire', target: createEnemySlot(-1), baseDamage: 0, dirX: 0, dirY: 0,
    knockbackXY: 230, knockbackZ: 115,
  });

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
    const dur = atk.duration!;
    for (let i = 0; i < world.activeEnemyCount; i++) {
      const ally = world.enemies[i]!;
      if (ally === e || ally.state !== 'alive' || ally.spawnDelay > 0 ||
          ally.stunTimer > 0 || ally.floatTime !== 0 || getEnemyArchetype(ally.archetypeId).boss ||
          Math.hypot(ally.x - e.x, ally.y - e.y) > radius) continue;
      ally.rallyTimer = Math.max(ally.rallyTimer, dur);
      const allyArch = getEnemyArchetype(ally.archetypeId);
      if (charge && allyArch.movement.kind === 'chase') {
        const dx = world.player.x - ally.x;
        const dy = world.player.y - ally.y;
        const speed = 530 / (Math.hypot(dx, dy) || 1);
        ally.vx = dx * speed;
        ally.vy = dy * speed;
        world.spawnRingParticle(ally.x, ally.y, 4, 10, 34, 0xff4628, 0.26, true);
      }
      world.spawnRingParticle(ally.x, ally.y, 6, 5, 26, color, 0.25, true);
      world.spawnParticleBurst(ally.x, ally.y, 22, 4, color, 30, 90, 1.8, 3.4, 0.14, 0.28, -60, 'ember', true);
    }
    world.spawnRingParticle(e.x, e.y, 5, 10, radius, color, 0.36, true);
    world.spawnRingParticle(e.x, e.y, 14, 8, radius * 0.62, charge ? 0xff4628 : 0xffdc92, 0.28, true);
    world.spawnParticleBurst(e.x, e.y, 24, 10, color, 60, 190, 2, 4.5, 0.16, 0.34, 30, 'ember', true);
    world.events.push('war_beat', e.x, e.y, 24, 0, 0, charge ? 2 : 1, color);
    if (charge) {
      world.addShake(4.5);
      world.addScreenFlash(0xff4628, 0.08);
    }
  }

  private summon(world: World, e: Enemy, atk: EnemyAttackBehavior, color: number): void {
    const count = atk.summonCount ?? 2;
    const maxActive = atk.summonMaxActive ?? 5;
    let living = 0;
    for (let i = 0; i < world.activeEnemyCount; i++) {
      const other = world.enemies[i]!;
      if (other.active && other.state === 'alive' && other.summonedBy === e.id) living++;
    }
    const toSpawn = Math.min(count, Math.max(0, maxActive - living));
    if (toSpawn <= 0) {
      world.spawnRingParticle(e.x, e.y, 8, 14, atk.radius ?? 160, color, 0.3, true);
      return;
    }
    const baseArch = getEnemyArchetype(atk.summonArchetype ?? 'swarmer');
    const altArch = getEnemyArchetype(atk.summonAltArchetype ?? 'swarmer');
    const spawnRing = atk.radius ?? 160;
    const maxX = world.map.halfWidth - SUMMON_SPAWN_PAD;
    const maxY = world.map.halfHeight - SUMMON_SPAWN_PAD;
    // Portal positions come from the shared summonSpawnOffset helper so the
    // windup portal indicators preview these exact arrival points.
    const offset = this.summonOffset;
    for (let i = 0; i < toSpawn; i++) {
      summonSpawnOffset(atk, e.id, e.attackIndex, i, count, offset);
      const sx = Math.max(-maxX, Math.min(maxX, e.x + offset.dx));
      const sy = Math.max(-maxY, Math.min(maxY, e.y + offset.dy));
      const arch = e.attackIndex % 2 === 1 && i === 0 ? altArch : baseArch;
      const spawned = spawnEnemyInWorld(world, arch, sx, sy, 'none', 0.45);
      if (!spawned) break;
      spawned.summonedBy = e.id;
      world.spawnRingParticle(sx, sy, 8, 10, 54, color, 0.42, true);
      world.spawnParticleBurst(sx, sy, 22, 12, color, 70, 210, 2, 4.2, 0.18, 0.38, -30, 'spark', true);
      world.events.push('summon_spawn', sx, sy, 20, 0, 0, 1, color);
    }
    world.spawnRingParticle(e.x, e.y, 8, 16, spawnRing * 1.35, color, 0.38, true);
    world.spawnRingParticle(e.x, e.y, 16, 8, spawnRing * 0.7, 0xf5d0fe, 0.26, true);
    world.spawnParticleBurst(e.x, e.y, 24, 14, color, 70, 230, 2, 4.4, 0.18, 0.4, 20, 'spark', true);
    world.addShake(3.2);
  }

  private castNullField(world: World, e: Enemy, atk: EnemyAttackBehavior, color: number): void {
    const radius = atk.radius ?? 180;
    const duration = atk.fieldDuration ?? 5;
    const pad = 60;
    const maxX = world.map.halfWidth - pad;
    const maxY = world.map.halfHeight - pad;
    const cx = Math.max(-maxX, Math.min(maxX, e.aimX));
    const cy = Math.max(-maxY, Math.min(maxY, e.aimY));
    world.spawnTelegraph(cx, cy, radius, duration, color, 'null_field', 0, e.id);
    world.spawnRingParticle(cx, cy, 10, 20, radius, color, 0.46, true);
    world.spawnRingParticle(cx, cy, 18, 8, radius * 0.55, 0xc4b5fd, 0.32, true);
    world.spawnParticleBurst(cx, cy, 22, 18, color, 80, 260, 2, 4.6, 0.2, 0.44, -20, 'spark', true);
    world.spawnParticleBurst(cx, cy, 6, 10, 0x1e1b4b, 50, 150, 6, 12, 0.3, 0.55, 20, 'dust', false);
    world.addShake(5, 0, -1);
    world.events.push('null_cast', cx, cy, 24, 0, 0, 1, color);
  }

  private chargeCrash(
    world: World, e: Enemy, atk: EnemyAttackBehavior, color: number, dirX: number, dirY: number,
  ): void {
    const radius = atk.radius ?? 155;
    e.aiPhase = 'recover';
    e.aiTimer = (atk.recover ?? 0.78) + 0.4;
    e.vx = 0;
    e.vy = 0;
    e.squash = 0.72;
    world.addShake(12, dirX, dirY);
    world.addHitStop(0.045);
    world.addScreenFlash(color, 0.1);
    world.spawnRingParticle(e.x, e.y, 8, 22, radius, color, 0.4, true);
    world.spawnRingParticle(e.x, e.y, 18, 10, radius * 0.6, 0xffe4c4, 0.28, true);
    world.spawnDecal(e.x, e.y, radius * 0.58, 0x120c0a, 'scorch', 14, 0.55);
    world.spawnParticleBurst(e.x, e.y, 16, 26, color, 120, 380, 3, 7, 0.22, 0.52, 220, 'spark', true);
    world.spawnParticleBurst(e.x, e.y, 8, 16, 0x8a7f78, 70, 240, 6, 13, 0.28, 0.54, 40, 'dust', false);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + 0.4;
      world.spawnSlashLine(
        e.x + Math.cos(a) * 12, e.y + Math.sin(a) * 12, 18,
        a, radius * (0.55 + (k % 2) * 0.16), k % 2 === 0 ? 0xffe4c4 : color, 0.22,
      );
    }
    world.events.push('juggernaut_crash', e.x, e.y, 20, dirX, dirY, 1, color);
    const p = world.player;
    const pdx = p.x - e.x;
    const pdy = p.y - e.y;
    const pDist = Math.hypot(pdx, pdy);
    world.travel.graze(world, pDist - radius - p.radius * 0.5);
    if (pDist <= radius + p.radius * 0.5) {
      this.damage.hurtPlayer(world, outgoingDamage(e), pdx, pdy, 320);
    }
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
    const speed = (atk.projectileSpeed ?? 330) * ((e.refractTimer ?? 0) > 0 ? PRISM_REFRACT_SHOT_SPEED : 1);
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
    if (e.eliteModifier !== 'none') {
      this.tickEliteAffix(world, e, ELITE_MODIFIERS[e.eliteModifier], 0, dist, dt);
    }
    if (e.eliteModifier2 !== 'none') {
      this.tickEliteAffix(world, e, ELITE_MODIFIERS[e.eliteModifier2], 1, dist, dt);
    }
    // Frenzied: one-time enrage burst once health crosses the threshold.
    if (!e.enraged) {
      const f1 = e.eliteModifier !== 'none' ? ELITE_MODIFIERS[e.eliteModifier].frenzy : undefined;
      const f2 = e.eliteModifier2 !== 'none' ? ELITE_MODIFIERS[e.eliteModifier2].frenzy : undefined;
      const frenzy = f1 ?? f2;
      if (frenzy && e.hp <= e.maxHp * frenzy.threshold) {
        e.enraged = true;
        e.squash = 0.72;
        e.modifierTimer = Math.min(e.modifierTimer, 0.6);
        e.modifierTimer2 = Math.min(e.modifierTimer2, 0.6);
        world.addScreenFlash(0xff2b4a, 0.12);
        world.addShake(5.5);
        world.spawnRingParticle(e.x, e.y, 8, 22, e.radius * 2.6, 0xff3b5c, 0.36, true);
        world.spawnRingParticle(e.x, e.y, 18, 10, e.radius * 1.5, 0xffb4be, 0.24, true);
        world.spawnParticleBurst(e.x, e.y, 26, 18, 0xff3b5c, 90, 300, 2.4, 5.6, 0.2, 0.46, 120, 'ember', true);
        world.events.push('elite_frenzy', e.x, e.y, 26, 0, 0, 1, 0xff3b5c);
      }
    }
  }

  private tickEliteAffix(
    world: World, e: Enemy, cfg: EliteModifierConfig, slot: number, dist: number, dt: number,
  ): void {
    // Pure stat affixes leave the timer untouched.
    if (!cfg.guard && !cfg.storm && !cfg.banner && !cfg.chill) return;
    let timer = slot === 0 ? e.modifierTimer : e.modifierTimer2;

    if (cfg.guard) {
      timer -= dt;
      if (timer <= 0) {
        timer += cfg.guard.duration + cfg.guard.opening;
        e.guardAngle = Math.atan2(world.player.y - e.y, world.player.x - e.x);
        world.spawnRingParticle(e.x, e.y, 8, 12, 44, cfg.ringColor, 0.24, true);
        world.spawnParticleBurst(e.x, e.y, 20, 8, cfg.ringColor, 50, 170, 2, 4, 0.14, 0.3, 60, 'spark', true);
        world.events.push('enemy_signal', e.x, e.y, 14, 0, 0, 0.38, cfg.ringColor);
      }
    }

    if (cfg.storm) {
      timer -= dt;
      if (timer <= 0 && dist <= 480 && e.aiPhase === 'chase') {
        timer = cfg.storm.cooldown;
        const baseDamage = getEnemyArchetype(e.archetypeId).damage;
        const damage = Math.round(cfg.storm.damage * outgoingDamage(e) / baseDamage);
        const taunted = world.travel.taunts(e);
        world.spawnTelegraph(
          taunted ? world.travel.strawX : world.player.x,
          taunted ? world.travel.strawY : world.player.y,
          cfg.storm.radius, cfg.storm.windup, cfg.ringColor, 'enemy_hazard', damage, e.id,
        );
        world.spawnRingParticle(e.x, e.y, 14, 8, 62, cfg.ringColor, 0.3, true);
        world.spawnParticleBurst(e.x, e.y, 24, 8, cfg.ringColor, 60, 190, 2, 4, 0.14, 0.32, -40, 'spark', true);
        world.events.push('enemy_signal', e.x, e.y, 22, 0, 0, 0.7, cfg.ringColor);
      }
    }

    if (cfg.banner) {
      timer -= dt;
      if (timer <= 0) {
        timer = cfg.banner.cooldown;
        const radius = cfg.banner.radius;
        const dur = cfg.banner.duration;
        for (let i = 0; i < world.activeEnemyCount; i++) {
          const ally = world.enemies[i]!;
          if (ally === e || ally.state !== 'alive' || ally.spawnDelay > 0 ||
              getEnemyArchetype(ally.archetypeId).boss ||
              Math.hypot(ally.x - e.x, ally.y - e.y) > radius) continue;
          ally.rallyTimer = Math.max(ally.rallyTimer, dur);
          world.spawnRingParticle(ally.x, ally.y, 5, 4, 22, cfg.ringColor, 0.24, true);
        }
        world.spawnRingParticle(e.x, e.y, 6, 14, radius, cfg.ringColor, 0.42, true);
        world.spawnRingParticle(e.x, e.y, 16, 8, radius * 0.58, 0xfed7aa, 0.3, true);
        world.spawnParticleBurst(e.x, e.y, 24, 12, cfg.ringColor, 60, 220, 2, 4.4, 0.18, 0.4, 20, 'ember', true);
        world.events.push('elite_banner', e.x, e.y, 24, 0, 0, 1, cfg.ringColor);
      }
    }

    if (cfg.chill) {
      timer -= dt;
      if (timer <= 0 && dist <= 540 && e.aiPhase === 'chase') {
        timer = cfg.chill.cooldown;
        const baseDamage = getEnemyArchetype(e.archetypeId).damage;
        const damage = Math.round(cfg.chill.damage * outgoingDamage(e) / baseDamage);
        world.spawnTelegraph(e.x, e.y, cfg.chill.radius, cfg.chill.windup, cfg.ringColor, 'elite_chill', damage, e.id);
        world.spawnRingParticle(e.x, e.y, 12, 10, cfg.chill.radius * 0.7, cfg.ringColor, 0.32, true);
        world.spawnParticleBurst(e.x, e.y, 20, 8, 0xbae6fd, 50, 170, 2, 4, 0.16, 0.34, 30, 'shard', true);
        world.events.push('enemy_signal', e.x, e.y, 22, 0, 0, 0.55, cfg.ringColor);
      }
    }

    if (slot === 0) e.modifierTimer = timer;
    else e.modifierTimer2 = timer;
  }

  private impact(world: World, x: number, y: number, radius: number, damage: number, color: number, hazard: boolean): void {
    const huge = radius >= 140;
    world.addShake(huge ? 13 : 8.5, 0, -1);
    if (huge) {
      world.addHitStop(0.032);
      world.addScreenFlash(color, 0.16);
    }
    world.spawnDecal(x, y, radius * 0.65, 0x0b0712, 'scorch', 12, 0.54);
    world.spawnRingParticle(x, y, 6, 16, radius * 1.08, color, 0.38, true);
    world.spawnRingParticle(x, y, 14, 8, radius * 0.6, 0xffffff, 0.22, true);
    const rays = huge ? 6 : 4;
    for (let k = 0; k < rays; k++) {
      const a = (k / rays) * Math.PI * 2 + 0.3;
      world.spawnSlashLine(x + Math.cos(a) * 12, y + Math.sin(a) * 12, 16, a, radius * 0.58, k % 2 === 0 ? 0xffffff : color, 0.22);
    }
    world.spawnParticleBurst(x, y, hazard ? 38 : 10, huge ? 24 : 18, color, 110, 310, 2.6, 6, 0.2, 0.46, 320, 'spark', true);
    world.spawnParticleBurst(x, y, 16, huge ? 12 : 8, color, 90, 250, 2.8, 6, 0.22, 0.48, 380, 'shard', true);
    world.spawnParticleBurst(x, y, 6, huge ? 14 : 10, 0x262133, 65, 210, 7, 17, 0.3, 0.6, 40, 'dust', false);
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
      const craneAtShrine = world.travel.crane > 0 && Math.hypot(world.travel.craneX - s.x, world.travel.craneY - s.y) <= s.radius;
      const inside = dx * dx + dy * dy <= s.radius * s.radius || craneAtShrine;

      if (inside) {
        const rate = craneAtShrine ? 2 : 1;
        s.chargeProgress = Math.min(1, s.chargeProgress + (dt * rate) / s.chargeTime);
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
    // Fueled blast: a burning enemy caught in the explosion expands it and spreads burn.
    const probeCount = world.spatialHash.queryRadius(b.x, b.y, b.blastRadius * 1.3, world.queryScratch);
    let fuelDps = 0;
    for (let i = 0; i < probeCount; i++) {
      const e = world.queryScratch[i]!;
      if (e.state === 'alive' && e.burnTimer > 0) fuelDps = Math.max(fuelDps, e.burnDps);
    }
    const fueled = fuelDps > 0;
    const blastR = fueled ? b.blastRadius * 1.3 : b.blastRadius;
    world.addShake(fueled ? 16 : 13.5, 0, 1);
    world.addHitStop(fueled ? 0.042 : 0.032);
    world.addScreenFlash(0xf97316, fueled ? 0.28 : 0.2);
    world.spawnRingParticle(b.x, b.y, 12, 22, blastR * 1.12, 0xf97316, 0.44, true);
    world.spawnRingParticle(b.x, b.y, 16, 12, blastR * 0.68, 0xfef08a, 0.28, true);
    world.spawnRingParticle(b.x, b.y, 20, 6, blastR * 0.42, 0xffffff, 0.18, true);
    const rays = fueled ? 8 : 6;
    for (let k = 0; k < rays; k++) {
      const a = (k / rays) * Math.PI * 2 + 0.2;
      world.spawnSlashLine(b.x + Math.cos(a) * 14, b.y + Math.sin(a) * 14, 22, a, blastR * 0.66, k % 2 === 0 ? 0xfef08a : 0xf97316, 0.24);
    }
    world.spawnParticleBurst(b.x, b.y, 22, fueled ? 40 : 30, 0xf97316, 140, 420, 3.2, 8, 0.26, 0.6, 240, 'spark', true);
    world.spawnParticleBurst(b.x, b.y, 18, fueled ? 18 : 14, 0xfef08a, 95, 290, 2.5, 5.5, 0.2, 0.44, 150, 'ember', true);
    world.spawnParticleBurst(b.x, b.y, 24, 12, 0x3f2e24, 110, 320, 3.5, 7.5, 0.28, 0.56, 420, 'shard', false);
    world.spawnParticleBurst(b.x, b.y, 10, fueled ? 16 : 12, 0x1a0f0a, 60, 210, 8, 19, 0.36, 0.72, 15, 'dust', false);
    world.spawnDecal(b.x, b.y, blastR * 0.62, 0x1a0f0a, 'scorch', 20, 0.66);
    world.events.push('brazier_explode', b.x, b.y, 18, 0, 0, fueled ? 1.3 : 1, 0xf97316);
    world.ordnance.queueFuse(world, b.x, b.y, blastR, b.blastDamage, 0xf97316, 'brazier');

    const count = world.spatialHash.queryRadius(b.x, b.y, blastR, world.queryScratch);
    for (let i = 0; i < count; i++) {
      const e = world.queryScratch[i]!;
      if (e.state !== 'alive') continue;
      if (fueled && e.burnTimer <= 0) {
        applyBurnStack(e, Math.max(6, fuelDps), BURN_DURATION);
        world.spawnParticleBurst(e.x, e.y, e.z + 20, 4, 0xfb923c, 40, 130, 1.8, 3.6, 0.14, 0.3, -50, 'ember', true);
      }
      this.damage.applyDamage(world, createDamageRequest('collision', {
        source: 'brazier',
        target: e,
        baseDamage: b.blastDamage,
        dirX: e.x - b.x,
        dirY: e.y - b.y,
        forceCritDisplay: true,
        knockbackXY: 380,
        knockbackZ: 220,
      }));
    }

    for (let i = 0; i < world.braziers.length; i++) {
      const other = world.braziers[i]!;
      if (other.id === b.id || other.destroyed || other.ignited) continue;
      const dx = other.x - b.x;
      const dy = other.y - b.y;
      const r = blastR * 1.05;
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

    world.addShake(12.5, 0, -1);
    world.addScreenFlash(s.color, 0.32);
    world.spawnLightningBolt(s.x, s.y, 340, s.x, s.y, 24, s.color, 0.32);
    world.spawnRingParticle(s.x, s.y, 12, 20, 340, s.color, 0.62, true);
    world.spawnRingParticle(s.x, s.y, 16, 12, 210, 0xffffff, 0.42, true);
    world.spawnRingParticle(s.x, s.y, 20, 8, 120, s.color, 0.3, true);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      world.spawnSlashLine(s.x, s.y, 26, a, 125, k % 2 === 0 ? 0xffffff : s.color, 0.28);
    }
    world.spawnParticleBurst(s.x, s.y, 28, 34, s.color, 130, 390, 3, 7.5, 0.3, 0.76, 180, 'spark', true);
    world.spawnParticleBurst(s.x, s.y, 20, 14, 0xffffff, 70, 220, 2.2, 5, 0.28, 0.62, -90, 'ember', true);
    world.events.push('shrine_activate', s.x, s.y, 28, 0, 0, 1, s.color);

    if (s.kind === 'wrath') {
      p.wrathBuffTimer = Math.max(p.wrathBuffTimer, 10);
      world.recomputeStats();
      const novaR = 420;
      const count = world.spatialHash.queryRadius(s.x, s.y, novaR, world.queryScratch);
      for (let i = 0; i < count; i++) {
        const e = world.queryScratch[i]!;
        if (e.state !== 'alive') continue;
        this.damage.applyDamage(world, createDamageRequest('explosion', {
          source: 'shrine',
          target: e,
          baseDamage: 95,
          dirX: e.x - s.x,
          dirY: e.y - s.y,
          forceCritDisplay: true,
          knockbackXY: 340,
          knockbackZ: 200,
        }));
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
        this.damage.applyDamage(world, createDamageRequest('explosion', {
          source: 'shrine',
          target: e,
          baseDamage: 60,
          dirX: e.x - s.x,
          dirY: e.y - s.y,
          forceCritDisplay: true,
        }));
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
