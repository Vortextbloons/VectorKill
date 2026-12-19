import { ELITE_MODIFIERS, getEnemyArchetype } from '../data/enemies';
import { getUpgradeDefinition, type MutationHookContext } from '../data/mutations';
import type { Enemy, Projectile } from '../data/types';
import { spawnXpGem } from './LootSystem';
import { damagePillar } from './PhysicsSystem';
import { MAX_PROJ_HIT_IDS, PROJ_TRAIL_LENGTH, type World } from './World';

export class CombatSystem {
  private readonly swingKills = new Map<number, number>();

  reset(): void {
    this.swingKills.clear();
  }

  private buildHookContext(world: World, stacks: number): MutationHookContext {
    return {
      stacks,
      attackCounter: world.player.attackCounter,
      playerX: world.player.x,
      playerY: world.player.y,
      spawnDelayedSlash: (opts) => {
        const slot = world.acquireDelayedSlash();
        if (!slot) return;
        const stats = world.computedWeaponStats;
        slot.timer = opts.delay;
        slot.x = opts.x;
        slot.y = opts.y;
        slot.z = opts.z;
        slot.angle = opts.angle;
        slot.damage = stats.damage * opts.damageMult;
        slot.area = stats.area * opts.areaMult;
        slot.radius = 48 * slot.area;
        slot.speed = stats.projectileSpeed * 0.96;
        slot.life = stats.duration;
        slot.knockbackXY = stats.knockbackXY * 0.85;
        slot.knockbackZ = stats.knockbackZ * 0.9;
        slot.pierce = stats.pierce;
        slot.critChance = stats.critChance;
        slot.critMultiplier = stats.critMultiplier;
        slot.swingIndex = 0;
        slot.vacuumMode = false;
        slot.impactPopMode = false;
        slot.orbitActive = false;
      },
      spawnSplitChild: (parent, angleOffset) => {
        const child = world.acquireProjectile();
        if (!child) return;
        const ang = parent.angle + angleOffset;
        child.x = parent.x;
        child.y = parent.y;
        child.z = parent.z;
        child.angle = ang;
        child.baseAngle = ang;
        child.speed = parent.speed * 1.05;
        child.vx = Math.cos(ang) * child.speed;
        child.vy = Math.sin(ang) * child.speed;
        child.scale = parent.scale * 0.72;
        child.radius = parent.radius * 0.72;
        child.arcWidth = parent.arcWidth * 0.92;
        child.damage = parent.damage * 0.65;
        child.critChance = parent.critChance;
        child.critMultiplier = parent.critMultiplier;
        child.knockbackXY = parent.knockbackXY * 0.7;
        child.knockbackZ = parent.knockbackZ * 0.75;
        child.pierceLeft = Math.max(2, Math.floor(parent.pierceLeft));
        child.maxLife = parent.maxLife * 0.65;
        child.life = child.maxLife;
        child.color = parent.vacuumMode ? 0xc084fc : 0xfacc15;
        child.coreColor = 0xfefce8;
        child.alpha = 0.95;
        child.isSplitChild = true;
        child.hasSplit = true;
        child.vacuumMode = parent.vacuumMode;
        child.impactPopMode = parent.impactPopMode;
        child.swingIndex = parent.swingIndex;
        // Copy tags
        for (let i = 0; i < parent.tags.length; i++) child.tags.push(parent.tags[i]!);
        if (!child.tags.includes('split')) child.tags.push('split');
        // Prevent immediate re-hit of the enemy that triggered the split
        for (let i = 0; i < parent.hitCount && i < MAX_PROJ_HIT_IDS; i++) {
          child.hitIds[i] = parent.hitIds[i]!;
          child.hitCount++;
        }
      },
      reduceCooldownRatio: (ratio) => {
        world.player.weaponCooldownTimer = Math.max(
          0.02,
          world.player.weaponCooldownTimer * (1 - ratio),
        );
      },
      emitCritSpark: (x, y, z) => {
        world.spawnParticleBurst(x, y, z, 8, 0xfef08a, 130, 290, 2, 4.5, 0.14, 0.28, 120, 'spark', true);
      },
      emitVacuumPulse: (x, y, z, radius) => {
        world.spawnRingParticle(x, y, z, radius, 6, 0xc084fc, 0.22, true);
        world.events.push('vacuum_pulse', x, y, z, 0, 0, 1, 0xa855f7);
      },
    };
  }

  private fireSlash(
    world: World,
    x: number,
    y: number,
    z: number,
    angle: number,
    swingIndex: number,
    isEcho = false,
    override?: {
      damage: number;
      area: number;
      radius: number;
      speed: number;
      life: number;
      knockbackXY: number;
      knockbackZ: number;
      pierce: number;
      critChance: number;
      critMultiplier: number;
    },
  ): void {
    const proj = world.acquireProjectile();
    if (!proj) return;

    const stats = world.computedWeaponStats;
    const area = override?.area ?? stats.area;
    proj.x = x + Math.cos(angle) * 24;
    proj.y = y + Math.sin(angle) * 24;
    proj.z = z;
    proj.angle = angle;
    proj.baseAngle = angle;
    proj.speed = override?.speed ?? stats.projectileSpeed;
    proj.vx = Math.cos(angle) * proj.speed;
    proj.vy = Math.sin(angle) * proj.speed;
    proj.scale = area;
    proj.radius = override?.radius ?? 48 * area;
    proj.arcWidth = 1.65;
    proj.damage = override?.damage ?? stats.damage;
    proj.critChance = override?.critChance ?? stats.critChance;
    proj.critMultiplier = override?.critMultiplier ?? stats.critMultiplier;
    proj.knockbackXY = override?.knockbackXY ?? stats.knockbackXY;
    proj.knockbackZ = override?.knockbackZ ?? stats.knockbackZ;
    proj.pierceLeft = override?.pierce ?? stats.pierce;
    proj.maxLife = override?.life ?? stats.duration;
    proj.life = proj.maxLife;
    proj.color = isEcho ? 0xfb7185 : world.weapon.color;
    proj.coreColor = isEcho ? 0xffe4e6 : world.weapon.coreColor;
    proj.alpha = isEcho ? 0.85 : 1;
    proj.isEcho = isEcho;
    proj.swingIndex = swingIndex;

    for (let i = 0; i < world.weapon.tags.length; i++) {
      proj.tags.push(world.weapon.tags[i]!);
    }
    if (isEcho) proj.tags.push('echo');

    // Run mutation onFire hooks
    for (let i = 0; i < world.activeUpgrades.length; i++) {
      const up = world.activeUpgrades[i]!;
      const def = getUpgradeDefinition(up.id);
      if (def?.onFire) {
        def.onFire(proj, this.buildHookContext(world, up.stacks));
      }
    }

    // Seed initial trail point
    proj.trailX[0] = proj.x;
    proj.trailY[0] = proj.y;
    proj.trailCount = 1;

    world.events.push('slash', x, y, z, Math.cos(angle), Math.sin(angle), area, proj.color, isEcho);
  }

  updateAutoFire(world: World, dt: number): void {
    const p = world.player;
    const stats = world.computedWeaponStats;

    // Tick delayed echo slashes
    let dIdx = 0;
    while (dIdx < world.activeDelayedSlashCount) {
      const ds = world.delayedSlashes[dIdx]!;
      ds.timer -= dt;
      if (ds.timer <= 0) {
        this.fireSlash(world, p.x, p.y, 26, ds.angle, ds.swingIndex, true, {
          damage: ds.damage,
          area: ds.area,
          radius: ds.radius,
          speed: ds.speed,
          life: ds.life,
          knockbackXY: ds.knockbackXY,
          knockbackZ: ds.knockbackZ,
          pierce: ds.pierce,
          critChance: ds.critChance,
          critMultiplier: ds.critMultiplier,
        });
        world.releaseDelayedSlash(dIdx);
        continue;
      }
      dIdx++;
    }

    p.weaponCooldownTimer -= dt;
    if (p.weaponCooldownTimer > 0) return;

    // Auto-target nearest living enemy within weapon range
    const nearest = world.spatialHash.queryNearest(p.x, p.y, stats.range);
    let aimAngle = p.facingAngle;
    if (nearest) {
      aimAngle = Math.atan2(nearest.y - p.y, nearest.x - p.x);
      p.facingX = Math.cos(aimAngle);
      p.facingY = Math.sin(aimAngle);
      p.facingAngle = aimAngle;
    }

    p.attackCounter++;
    p.weaponCooldownTimer = stats.cooldown;
    p.attackPoseTimer = 0.13;
    p.attackPoseAngle = aimAngle;

    const count = stats.projectileCount;
    const spread = stats.spreadAngle;
    for (let i = 0; i < count; i++) {
      const offset = count > 1 ? (i - (count - 1) * 0.5) * spread : 0;
      this.fireSlash(world, p.x, p.y, 26, aimAngle + offset, i, false);
    }
  }

  private hasHitId(proj: Projectile, enemyId: number): boolean {
    for (let i = 0; i < proj.hitCount; i++) {
      if (proj.hitIds[i] === enemyId) return true;
    }
    return false;
  }

  private recordHitId(proj: Projectile, enemyId: number): void {
    if (proj.hitCount < MAX_PROJ_HIT_IDS) {
      proj.hitIds[proj.hitCount] = enemyId;
      proj.hitCount++;
    }
  }

  updateProjectiles(world: World, dt: number): void {
    const boundX = world.map.halfWidth + 80;
    const boundY = world.map.halfHeight + 80;

    let i = 0;
    while (i < world.activeProjectileCount) {
      const proj = world.projectiles[i]!;
      proj.life -= dt;

      // Advance default straight movement (Orbiting Edge onUpdate overrides x/y/angle)
      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;

      // Mutation onUpdate hooks
      for (let u = 0; u < world.activeUpgrades.length; u++) {
        const up = world.activeUpgrades[u]!;
        const def = getUpgradeDefinition(up.id);
        if (def?.onUpdate) {
          def.onUpdate(proj, dt, this.buildHookContext(world, up.stacks));
        }
      }

      // Record ribbon smear trail
      proj.trailTimer -= dt;
      if (proj.trailTimer <= 0) {
        proj.trailTimer = 0.02;
        if (proj.trailCount < PROJ_TRAIL_LENGTH) {
          proj.trailX[proj.trailCount] = proj.x;
          proj.trailY[proj.trailCount] = proj.y;
          proj.trailCount++;
        } else {
          for (let t = 0; t < PROJ_TRAIL_LENGTH - 1; t++) {
            proj.trailX[t] = proj.trailX[t + 1]!;
            proj.trailY[t] = proj.trailY[t + 1]!;
          }
          proj.trailX[PROJ_TRAIL_LENGTH - 1] = proj.x;
          proj.trailY[PROJ_TRAIL_LENGTH - 1] = proj.y;
        }
      }

      // Check pillar damage (slashes chip & shatter dojo pillars!)
      for (let pk = 0; pk < world.pillars.length; pk++) {
        const pil = world.pillars[pk]!;
        if (pil.destroyed) continue;
        const pillarKey = 1000000 + pil.id;
        if (this.hasHitId(proj, pillarKey)) continue;
        const dx = pil.x - proj.x;
        const dy = pil.y - proj.y;
        const hitR = pil.radius + proj.radius * 0.58;
        if (dx * dx + dy * dy <= hitR * hitR) {
          this.recordHitId(proj, pillarKey);
          const dLen = Math.hypot(dx, dy) || 1;
          damagePillar(world, pil, Math.max(12, proj.damage * 0.65), dx / dLen, dy / dLen);
        }
      }

      // Spatial hash enemy collision
      const hits = world.spatialHash.queryRadius(proj.x, proj.y, proj.radius * 0.78, world.queryScratch);
      let expired = false;

      for (let h = 0; h < hits; h++) {
        const enemy = world.queryScratch[h]!;
        if (enemy.state !== 'alive' || enemy.spawnDelay > 0) continue;
        if (this.hasHitId(proj, enemy.id)) continue;

        this.recordHitId(proj, enemy.id);
        this.applyProjectileHit(world, proj, enemy);

        proj.pierceLeft--;
        if (proj.pierceLeft <= 0) {
          expired = true;
          break;
        }
      }

      if (
        expired ||
        proj.life <= 0 ||
        Math.abs(proj.x) > boundX ||
        Math.abs(proj.y) > boundY
      ) {
        // Mutation onExpire hooks
        for (let u = 0; u < world.activeUpgrades.length; u++) {
          const up = world.activeUpgrades[u]!;
          const def = getUpgradeDefinition(up.id);
          if (def?.onExpire) {
            def.onExpire(proj, this.buildHookContext(world, up.stacks));
          }
        }
        this.swingKills.delete(proj.id);
        world.releaseProjectile(i);
        continue;
      }

      i++;
    }
  }

  private applyProjectileHit(world: World, proj: Projectile, enemy: Enemy): void {
    const isCrit = Math.random() < proj.critChance;
    let dmg = proj.damage * (isCrit ? proj.critMultiplier : 1);

    if (enemy.eliteModifier === 'armored') {
      dmg *= 1 - ELITE_MODIFIERS.armored.armorDamageReduction;
    }
    dmg = Math.max(1, Math.round(dmg));

    enemy.hp -= dmg;
    enemy.hitFlashTimer = 0.04; // ~2 frames pure white override
    enemy.lastHitByPlayer = true;
    world.damageDealt += dmg;

    // Direction away from slash origin (or toward slash center for Vacuum Cut)
    const rawDx = enemy.x - proj.x;
    const rawDy = enemy.y - proj.y;
    const len = Math.hypot(rawDx, rawDy);
    const dirX = len > 0.001 ? rawDx / len : Math.cos(proj.angle);
    const dirY = len > 0.001 ? rawDy / len : Math.sin(proj.angle);

    let kbXY = proj.knockbackXY;
    let kbZ = proj.knockbackZ;

    // Mutation onHit hooks
    for (let u = 0; u < world.activeUpgrades.length; u++) {
      const up = world.activeUpgrades[u]!;
      const def = getUpgradeDefinition(up.id);
      if (def?.onHit) {
        const result = def.onHit(proj, enemy, this.buildHookContext(world, up.stacks));
        if (result.overrideKnockbackXY !== undefined) kbXY = result.overrideKnockbackXY;
        if (result.overrideKnockbackZ !== undefined) kbZ = result.overrideKnockbackZ;
      }
    }

    const kbResist = 1 - enemy.knockbackResist;
    enemy.vx += dirX * kbXY * kbResist;
    enemy.vy += dirY * kbXY * kbResist;
    if (kbZ > 0) {
      enemy.vz = Math.max(enemy.vz, kbZ * Math.max(0.45, kbResist));
    }

    world.acquireDamageNumber(enemy.x, enemy.y, enemy.z + 38, dmg, isCrit, false, false);
    world.spawnParticleBurst(
      enemy.x,
      enemy.y,
      enemy.z + 24,
      isCrit ? 10 : 5,
      isCrit ? 0xfef08a : proj.color,
      80,
      isCrit ? 260 : 180,
      2,
      isCrit ? 4.5 : 3.5,
      0.12,
      0.26,
      180,
      'spark',
      true,
    );

    if (isCrit) {
      world.addHitStop(0.02);
      world.addShake(3.2, dirX, dirY);
      world.events.push('crit', enemy.x, enemy.y, enemy.z + 24, dirX, dirY, dmg, 0xfef08a);
    } else {
      world.events.push('hit', enemy.x, enemy.y, enemy.z + 24, dirX, dirY, dmg, proj.color);
    }

    if (enemy.hp <= 0) {
      const count = (this.swingKills.get(proj.id) ?? 0) + 1;
      this.swingKills.set(proj.id, count);
      if (count >= 4) {
        world.addHitStop(0.02);
        world.addShake(4.2, dirX, dirY);
      }

      this.killEnemy(world, enemy, dirX, dirY, true);

      // Mutation onKill hooks
      for (let u = 0; u < world.activeUpgrades.length; u++) {
        const up = world.activeUpgrades[u]!;
        const def = getUpgradeDefinition(up.id);
        if (def?.onKill) {
          def.onKill(proj, enemy, this.buildHookContext(world, up.stacks));
        }
      }
    }
  }

  killEnemy(world: World, enemy: Enemy, dirX: number, dirY: number, fromPlayer: boolean): void {
    if (enemy.state === 'dying') return;
    enemy.state = 'dying';
    enemy.hp = 0;
    enemy.deathMaxTime = enemy.isElite ? 0.85 : 0.65;
    enemy.deathTimer = enemy.deathMaxTime;
    enemy.bounced = false;
    enemy.vz = Math.max(enemy.vz, 180 + Math.random() * 90);
    enemy.vx += dirX * (enemy.isElite ? 160 : 210);
    enemy.vy += dirY * (enemy.isElite ? 160 : 210);
    enemy.spinSpeed = (Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 6);

    world.kills++;

    if (enemy.isElite) {
      world.eliteKills++;
      world.addHitStop(0.045);
      world.addShake(10, dirX, dirY);
      world.events.push('elite_death', enemy.x, enemy.y, enemy.z + 28, dirX, dirY, 1, 0xfbbf24);
      world.spawnRingParticle(enemy.x, enemy.y, 12, 16, 130, 0xfbbf24, 0.4, true);
      world.spawnParticleBurst(enemy.x, enemy.y, 26, 18, 0xfbbf24, 120, 320, 3, 6.5, 0.25, 0.55, 280, 'spark', true);

      // Guaranteed Mutation Chest drop
      spawnXpGem(world, enemy.x, enemy.y, enemy.xpValue, true);

      // Explosive elite variant schedules a blast telegraph!
      if (enemy.eliteModifier === 'explosive') {
        const cfg = ELITE_MODIFIERS.explosive;
        world.spawnTelegraph(enemy.x, enemy.y, cfg.explosionRadius, 0.72, cfg.ringColor, 'elite_blast');
      }
    } else {
      spawnXpGem(world, enemy.x, enemy.y, enemy.xpValue, false);
      if (fromPlayer) {
        world.events.push('death', enemy.x, enemy.y, enemy.z + 18, dirX, dirY, 1, 0xf43f5e);
      }
      world.spawnParticleBurst(
        enemy.x,
        enemy.y,
        enemy.z + 20,
        7,
        getEnemyArchetype(enemy.archetypeId).accentColor,
        70,
        210,
        2,
        4.5,
        0.16,
        0.36,
        360,
        'shard',
        true,
      );
    }
  }

  handleLandingAoe(world: World, source: Enemy): void {
    const r = source.launchAoeRadius;
    const dmg = Math.max(8, Math.round(source.launchAoeDamage));
    world.spawnRingParticle(source.x, source.y, 6, 10, r, 0xf97316, 0.3, true);
    world.spawnParticleBurst(source.x, source.y, 8, 8, 0xfb923c, 80, 220, 2, 5, 0.15, 0.32, 240, 'spark', true);
    world.addShake(3.8, 0, 1);
    world.events.push('landing_aoe', source.x, source.y, 6, 0, 0, dmg, 0xf97316);

    const count = world.spatialHash.queryRadius(source.x, source.y, r, world.queryScratch);
    for (let i = 0; i < count; i++) {
      const other = world.queryScratch[i]!;
      if (other.id === source.id || other.state !== 'alive') continue;
      other.hp -= dmg;
      other.hitFlashTimer = 0.04;
      world.damageDealt += dmg;
      const dx = other.x - source.x;
      const dy = other.y - source.y;
      const d = Math.hypot(dx, dy) || 1;
      other.vx += (dx / d) * 140;
      other.vy += (dy / d) * 140;
      other.vz = Math.max(other.vz, 80);
      world.acquireDamageNumber(other.x, other.y, other.z + 32, dmg, false, false);
      if (other.hp <= 0) {
        this.killEnemy(world, other, dx / d, dy / d, true);
      }
    }
  }

  updateEnemyAttacksAndTelegraphs(world: World, dt: number): void {
    const p = world.player;

    // 1) Special enemy AI behaviors (Striker dash, Brute slam telegraph)
    for (let i = 0; i < world.activeEnemyCount; i++) {
      const e = world.enemies[i]!;
      if (!e.active || e.state !== 'alive' || e.spawnDelay > 0) continue;

      const arch = getEnemyArchetype(e.archetypeId);
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const dist = Math.hypot(dx, dy);

      if (e.archetypeId === 'brute' && arch.slamRadius && arch.slamWindup && arch.slamCooldown) {
        e.aiTimer -= dt;
        if (e.aiPhase === 'chase' && e.aiTimer <= 0 && dist < arch.slamRadius * 1.1) {
          e.aiPhase = 'windup';
          e.aiTimer = arch.slamWindup;
          world.spawnTelegraph(e.x, e.y, arch.slamRadius, arch.slamWindup, 0xef4444, 'brute_slam');
        } else if (e.aiPhase === 'windup' && e.aiTimer <= 0) {
          // Execute ground slam
          e.aiPhase = 'recover';
          e.aiTimer = 0.45;
          world.addShake(7.5, 0, 1);
          world.spawnRingParticle(e.x, e.y, 6, 16, arch.slamRadius, 0xe11d48, 0.32, true);
          world.spawnParticleBurst(e.x, e.y, 8, 12, 0xf43f5e, 100, 260, 2.5, 5, 0.2, 0.4, 340, 'spark', true);
          world.events.push('brute_slam', e.x, e.y, 4, 0, 0, 1, 0xe11d48);
          if (dist <= arch.slamRadius + p.radius) {
            this.hurtPlayer(world, e.damage, dx, dy);
          }
        } else if (e.aiPhase === 'recover' && e.aiTimer <= 0) {
          e.aiPhase = 'chase';
          e.aiTimer = arch.slamCooldown;
        }
      } else if (
        e.archetypeId === 'striker' &&
        arch.dashSpeedMult &&
        arch.dashWindup &&
        arch.dashDuration &&
        arch.dashCooldown
      ) {
        e.aiTimer -= dt;
        if (e.aiPhase === 'chase' && e.aiTimer <= 0 && dist < 290 && dist > 60) {
          e.aiPhase = 'windup';
          e.aiTimer = arch.dashWindup;
          e.facingX = dx / (dist || 1);
          e.facingY = dy / (dist || 1);
        } else if (e.aiPhase === 'windup' && e.aiTimer <= 0) {
          e.aiPhase = 'action';
          e.aiTimer = arch.dashDuration;
          e.vx = e.facingX * e.speed * arch.dashSpeedMult;
          e.vy = e.facingY * e.speed * arch.dashSpeedMult;
          world.spawnParticleBurst(e.x, e.y, 16, 4, 0xf59e0b, 60, 140, 2, 3.5, 0.12, 0.22, 80, 'spark', true);
        } else if (e.aiPhase === 'action' && e.aiTimer <= 0) {
          e.aiPhase = 'chase';
          e.aiTimer = arch.dashCooldown;
        }
      }

      // Direct contact damage
      const hitDist = e.radius + p.radius * 0.85;
      if (dist <= hitDist && p.invulnTimer <= 0) {
        this.hurtPlayer(world, e.damage, dx, dy);
      }
    }

    // 2) Update telegraphs (resolve elite_blast on completion)
    let ti = 0;
    while (ti < world.activeTelegraphCount) {
      const tg = world.telegraphs[ti]!;
      tg.timer += dt;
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
            this.hurtPlayer(world, cfg.explosionDamage, p.x - tg.x, p.y - tg.y);
          }

          // Also blasts nearby enemies!
          const count = world.spatialHash.queryRadius(tg.x, tg.y, tg.radius, world.queryScratch);
          for (let j = 0; j < count; j++) {
            const e = world.queryScratch[j]!;
            if (e.state !== 'alive') continue;
            e.hp -= 55;
            e.hitFlashTimer = 0.05;
            const edx = e.x - tg.x;
            const edy = e.y - tg.y;
            const ed = Math.hypot(edx, edy) || 1;
            e.vx += (edx / ed) * 260;
            e.vy += (edy / ed) * 260;
            e.vz = Math.max(e.vz, 140);
            world.acquireDamageNumber(e.x, e.y, e.z + 36, 55, true, false);
            if (e.hp <= 0) {
              this.killEnemy(world, e, edx / ed, edy / ed, true);
            }
          }
        }
        world.releaseTelegraph(ti);
        continue;
      }
      ti++;
    }
  }

  hurtPlayer(world: World, damage: number, fromX: number, fromY: number): void {
    const p = world.player;
    if (p.invulnTimer > 0 || world.phase !== 'PLAYING') return;

    p.hp = Math.max(0, p.hp - damage);
    p.invulnTimer = 0.65;
    p.hitFlashTimer = 0.14;
    world.addShake(11, fromX, fromY);
    world.addScreenFlash(0xef4444, 0.34);
    world.events.push('player_hurt', p.x, p.y, 24, fromX, fromY, damage, 0xef4444);
    world.acquireDamageNumber(p.x, p.y, 52, damage, false, false, false);
  }
}
