import { ELITE_MODIFIERS, getEnemyArchetype } from '../data/enemies';
import { getUpgradeDefinition, type MutationHookContext } from '../data/mutations';
import type { BrazierState, Enemy, Projectile, ShrineState } from '../data/types';
import { spawnXpGem } from './LootSystem';
import { damageBrazier, damagePillar } from './PhysicsSystem';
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

      // Check explosive brazier hits
      for (let bk = 0; bk < world.braziers.length; bk++) {
        const br = world.braziers[bk]!;
        if (br.destroyed || br.ignited) continue;
        const brazierKey = 2000000 + br.id;
        if (this.hasHitId(proj, brazierKey)) continue;
        const dx = br.x - proj.x;
        const dy = br.y - proj.y;
        const hitR = br.radius + proj.radius * 0.62;
        if (dx * dx + dy * dy <= hitR * hitR) {
          this.recordHitId(proj, brazierKey);
          const dLen = Math.hypot(dx, dy) || 1;
          damageBrazier(world, br, Math.max(14, proj.damage * 0.8), dx / dLen, dy / dLen);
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
    enemy.hitFlashTimer = 0.05; // crisp ~3 frame white override
    enemy.lastHitByPlayer = true;
    world.damageDealt += dmg;

    // Direction away from slash origin (or toward slash center for Vacuum Cut)
    const rawDx = enemy.x - proj.x;
    const rawDy = enemy.y - proj.y;
    const len = Math.hypot(rawDx, rawDy);
    const dirX = len > 0.001 ? rawDx / len : Math.cos(proj.angle);
    const dirY = len > 0.001 ? rawDy / len : Math.sin(proj.angle);

    // Directional stagger recoil & squash impulse
    enemy.hitRecoilTimer = isCrit ? 0.2 : 0.14;
    enemy.hitRecoilDirX = dirX;
    enemy.hitRecoilDirY = dirY;
    enemy.squash = Math.min(1, enemy.squash + (isCrit ? 0.55 : 0.34));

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
    // Razor cross-cut impact line right through the hit point
    const slashAng = Math.atan2(dirY, dirX) + (Math.random() - 0.5) * 0.65;
    world.spawnSlashLine(
      enemy.x,
      enemy.y,
      enemy.z + 24,
      slashAng,
      isCrit ? 26 : 18,
      isCrit ? 0xfef08a : proj.coreColor,
      isCrit ? 0.16 : 0.12,
    );
    if (isCrit) {
      world.spawnSlashLine(
        enemy.x,
        enemy.y,
        enemy.z + 24,
        slashAng + Math.PI * 0.5,
        18,
        0xf97316,
        0.13,
      );
      world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 20, 5, 24, 0xfef08a, 0.14, true);
    }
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
      world.addHitStop(0.022);
      world.addShake(3.6, dirX, dirY);
      world.events.push('crit', enemy.x, enemy.y, enemy.z + 24, dirX, dirY, dmg, 0xfef08a);
    } else {
      world.events.push('hit', enemy.x, enemy.y, enemy.z + 24, dirX, dirY, dmg, proj.color);
    }

    if (enemy.hp <= 0) {
      const count = (this.swingKills.get(proj.id) ?? 0) + 1;
      this.swingKills.set(proj.id, count);
      if (count >= 4) {
        world.addHitStop(0.024);
        world.addShake(4.8, dirX, dirY);
      }

      const preferredKind: Enemy['deathKind'] =
        enemy.isElite || enemy.archetypeId === 'brute'
          ? 'shatter'
          : isCrit || Math.random() < 0.42
            ? 'bisect'
            : 'launch';
      this.killEnemy(world, enemy, dirX, dirY, true, preferredKind);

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

  killEnemy(
    world: World,
    enemy: Enemy,
    dirX: number,
    dirY: number,
    fromPlayer: boolean,
    deathKind?: Enemy['deathKind'],
  ): void {
    if (enemy.state === 'dying') return;
    enemy.state = 'dying';
    enemy.hp = 0;

    const kind: Enemy['deathKind'] =
      deathKind ??
      (enemy.isElite || enemy.archetypeId === 'brute' ? 'shatter' : 'launch');
    enemy.deathKind = kind;
    enemy.deathSplitAngle = Math.atan2(dirY, dirX);
    enemy.deathMaxTime = enemy.isElite ? 0.92 : kind === 'bisect' ? 0.78 : kind === 'shatter' ? 0.72 : 0.68;
    enemy.deathTimer = enemy.deathMaxTime;
    enemy.bounced = false;
    enemy.hitFlashTimer = enemy.isElite ? 0.14 : 0.08;
    enemy.squash = 0.5;
    enemy.hitRecoilTimer = 0.22;
    enemy.hitRecoilDirX = dirX;
    enemy.hitRecoilDirY = dirY;

    const launchBoost = kind === 'bisect' ? 1.18 : kind === 'shatter' ? 0.65 : 1.05;
    enemy.vz = Math.max(enemy.vz, (195 + Math.random() * 95) * launchBoost);
    enemy.vx += dirX * (enemy.isElite ? 140 : 225) * launchBoost;
    enemy.vy += dirY * (enemy.isElite ? 140 : 225) * launchBoost;
    enemy.spinSpeed =
      (Math.random() > 0.5 ? 1 : -1) *
      (kind === 'bisect' ? 9 + Math.random() * 5 : kind === 'shatter' ? 3.5 : 11 + Math.random() * 6);

    const arch = getEnemyArchetype(enemy.archetypeId);
    world.kills++;

    // Immediate crisp ground ink splatter on kill
    world.spawnDecal(
      enemy.x,
      enemy.y,
      enemy.radius * (enemy.isElite ? 1.25 : 0.95),
      0x06070c,
      'ink',
      enemy.isElite ? 18 : 12,
      enemy.isElite ? 0.5 : 0.38,
    );

    if (enemy.isElite) {
      world.eliteKills++;
      world.addHitStop(0.055);
      world.addShake(11.5, dirX, dirY);
      world.addScreenFlash(0xfbbf24, 0.22);
      world.events.push('elite_death', enemy.x, enemy.y, enemy.z + 28, dirX, dirY, 1, 0xfbbf24);
      world.spawnRingParticle(enemy.x, enemy.y, 12, 14, 86, 0xfbbf24, 0.36, true);
      world.spawnRingParticle(enemy.x, enemy.y, 10, 8, 50, 0xfef08a, 0.24, true);
      world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 28, enemy.deathSplitAngle, 52, 0xfef08a, 0.24);
      world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 28, enemy.deathSplitAngle + 1.57, 40, 0xfbbf24, 0.2);
      world.spawnParticleBurst(enemy.x, enemy.y, 26, 20, 0xfbbf24, 130, 350, 3, 7, 0.25, 0.58, 280, 'spark', true);
      world.spawnParticleBurst(enemy.x, enemy.y, 24, 14, arch.accentColor, 90, 270, 3, 7.5, 0.28, 0.62, 420, 'shard', true);
      world.spawnParticleBurst(enemy.x, enemy.y, 8, 6, 0x1e293b, 50, 140, 6, 12, 0.3, 0.55, 30, 'dust', false);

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
        world.events.push('death', enemy.x, enemy.y, enemy.z + 18, dirX, dirY, kind === 'bisect' ? 2 : 1, arch.accentColor);
      }
      if (kind === 'bisect') {
        world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 22, enemy.deathSplitAngle + 0.2, 34, 0xffffff, 0.18);
        world.spawnParticleBurst(enemy.x, enemy.y, enemy.z + 22, 8, arch.accentColor, 90, 240, 2, 4.5, 0.16, 0.36, 300, 'spark', true);
      } else if (kind === 'shatter') {
        world.spawnRingParticle(enemy.x, enemy.y, 8, 8, enemy.radius * 1.25, arch.accentColor, 0.2, true);
        world.spawnParticleBurst(enemy.x, enemy.y, enemy.z + 24, 12, arch.accentColor, 100, 280, 3, 6.5, 0.22, 0.5, 420, 'shard', true);
        world.spawnParticleBurst(enemy.x, enemy.y, 8, 4, 0x1e293b, 40, 120, 5, 10, 0.24, 0.44, 30, 'dust', false);
      }
      world.spawnParticleBurst(
        enemy.x,
        enemy.y,
        enemy.z + 20,
        7,
        arch.accentColor,
        70,
        210,
        2,
        4.8,
        0.16,
        0.38,
        360,
        'shard',
        true,
      );
      world.spawnParticleBurst(
        enemy.x,
        enemy.y,
        8,
        3,
        0x111520,
        35,
        95,
        6,
        11,
        0.24,
        0.44,
        20,
        'dust',
        false,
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
          e.aiTimer = 0.48;
          e.squash = 0.78;
          world.addShake(7.5, 0, 1);
          world.spawnDecal(e.x, e.y, arch.slamRadius * 0.58, 0x0b0712, 'scorch', 10, 0.48);
          world.spawnRingParticle(e.x, e.y, 6, 16, arch.slamRadius, 0xe11d48, 0.34, true);
          world.spawnParticleBurst(e.x, e.y, 8, 14, 0xf43f5e, 100, 270, 2.5, 5.2, 0.2, 0.42, 340, 'spark', true);
          world.spawnParticleBurst(e.x, e.y, 6, 8, 0x262133, 60, 180, 7, 15, 0.28, 0.55, 60, 'dust', false);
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
    p.hitFlashTimer = 0.16;
    world.addShake(11.5, fromX, fromY);
    world.addHitStop(0.032);
    world.addScreenFlash(0xef4444, 0.38);
    world.spawnParticleBurst(p.x, p.y, 24, 9, 0xef4444, 90, 240, 2, 4.8, 0.16, 0.36, 260, 'spark', true);
    world.spawnRingParticle(p.x, p.y, 12, 10, 44, 0xef4444, 0.2, true);
    const fl = Math.hypot(fromX, fromY) || 1;
    world.playerDeathDirX = fromX / fl;
    world.playerDeathDirY = fromY / fl;
    world.events.push('player_hurt', p.x, p.y, 24, fromX, fromY, damage, 0xef4444);
    world.acquireDamageNumber(p.x, p.y, 52, damage, false, false, false);
  }

  updateMapInteractions(
    world: World,
    dt: number,
    spawnAmbush: (x: number, y: number, count: number) => void,
  ): void {
    const p = world.player;

    // 1) Explosive Braziers (ignition fuse + respawn cycle)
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

    // 2) Interactive District Shrines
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
      const dmg =
        e.eliteModifier === 'armored'
          ? Math.round(b.blastDamage * (1 - ELITE_MODIFIERS.armored.armorDamageReduction))
          : b.blastDamage;
      e.hp -= dmg;
      e.hitFlashTimer = 0.06;
      e.lastHitByPlayer = true;
      world.damageDealt += dmg;

      const dx = e.x - b.x;
      const dy = e.y - b.y;
      const d = Math.hypot(dx, dy) || 1;
      const resist = 1 - e.knockbackResist;
      e.vx += (dx / d) * 380 * resist;
      e.vy += (dy / d) * 380 * resist;
      e.vz = Math.max(e.vz, 220 * Math.max(0.5, resist));
      world.acquireDamageNumber(e.x, e.y, e.z + 40, dmg, true, false);
      if (e.hp <= 0) {
        this.killEnemy(world, e, dx / d, dy / d, true);
      }
    }

    // Chain-ignite nearby braziers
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
      // Forge Altar: massive ember nova + 10s +40% damage buff
      p.wrathBuffTimer = Math.max(p.wrathBuffTimer, 10);
      world.recomputeStats();
      const novaR = 420;
      const count = world.spatialHash.queryRadius(s.x, s.y, novaR, world.queryScratch);
      for (let i = 0; i < count; i++) {
        const e = world.queryScratch[i]!;
        if (e.state !== 'alive') continue;
        const dmg = 95;
        e.hp -= dmg;
        e.hitFlashTimer = 0.06;
        e.lastHitByPlayer = true;
        world.damageDealt += dmg;
        const dx = e.x - s.x;
        const dy = e.y - s.y;
        const d = Math.hypot(dx, dy) || 1;
        const resist = 1 - e.knockbackResist;
        e.vx += (dx / d) * 340 * resist;
        e.vy += (dy / d) * 340 * resist;
        e.vz = Math.max(e.vz, 200);
        world.acquireDamageNumber(e.x, e.y, e.z + 42, dmg, true, false);
        if (e.hp <= 0) {
          this.killEnemy(world, e, dx / d, dy / d, true);
        }
      }
      world.spawnRingParticle(s.x, s.y, 12, 28, novaR, 0xfef08a, 0.48, true);
    } else if (s.kind === 'renewal') {
      // Jade Spring: +35% max HP heal + calming pushback wave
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
      // Storm Conduit: vacuum ALL XP gems on the map + lightning blast + speed surge!
      p.slipstreamTimer = Math.max(p.slipstreamTimer, 4.5);
      p.momentum = 1;
      world.recomputeStats();
      for (let i = 0; i < world.activeGemCount; i++) {
        const gem = world.xpGems[i]!;
        if (gem.active && !gem.isChest) {
          gem.magnetized = true;
        }
      }
      const count = world.spatialHash.queryRadius(s.x, s.y, 360, world.queryScratch);
      for (let i = 0; i < count; i++) {
        const e = world.queryScratch[i]!;
        if (e.state !== 'alive') continue;
        const dmg = 60;
        e.hp -= dmg;
        e.hitFlashTimer = 0.05;
        e.lastHitByPlayer = true;
        world.damageDealt += dmg;
        world.acquireDamageNumber(e.x, e.y, e.z + 36, dmg, true, false);
        if (e.hp <= 0) {
          const dx = e.x - s.x;
          const dy = e.y - s.y;
          const d = Math.hypot(dx, dy) || 1;
          this.killEnemy(world, e, dx / d, dy / d, true);
        }
      }
    } else if (s.kind === 'bounty') {
      // Gilded Reliquary: shower of high-tier XP gems + exciting ambush pack!
      for (let i = 0; i < 8; i++) {
        spawnXpGem(world, s.x, s.y, 10, false);
      }
      spawnAmbush(s.x, s.y, 10);
    }
  }
}
