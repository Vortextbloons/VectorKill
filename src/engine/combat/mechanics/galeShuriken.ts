import type { Projectile } from '../../../data/types';
import type { WeaponWorld } from '../../world/WorldPorts';
/** Checks Whiplash Reversal (sharp movement direction flip) and snaps every flying shuriken sideways at 2x speed! */
export function updateWhiplashAndSlipknot(world: WeaponWorld, dt: number): void {
  const p = world.player;
  if ((p.whiplashCooldown ?? 0) > 0) p.whiplashCooldown = Math.max(0, (p.whiplashCooldown ?? 0) - dt);

  const whipStacks = world.getMutationStacks('whiplash_reversal');
  if (whipStacks > 0) {
    const spd = Math.hypot(p.vx, p.vy);
    if (spd > 110) {
      const nx = p.vx / spd;
      const ny = p.vy / spd;
      const px = p.prevMoveDirX ?? nx;
      const py = p.prevMoveDirY ?? ny;
      const dot = nx * px + ny * py;
      if (dot < -0.55 && (p.whiplashCooldown ?? 0) <= 0) {
        p.whiplashCooldown = 0.45;
        let snapped = 0;
        for (let i = 0; i < world.activeProjectileCount; i++) {
          const proj = world.projectiles[i]!;
          if (!proj.isShuriken || (proj.shurikenOrbitTimer && proj.shurikenOrbitTimer > 0)) continue;
          // Snap sideways perpendicular toward player's new move direction
          proj.angle += Math.PI * 0.5 * (nx * Math.sin(proj.angle) - ny * Math.cos(proj.angle) >= 0 ? -1 : 1);
          proj.shurikenWhipTimer = 0.4;
          proj.critChance = 1;
          proj.damage *= 1 + whipStacks * 0.15;
          proj.color = 0xffffff;
          proj.coreColor = 0x22d3ee;
          proj.hitCount = 0;
          const mult = 2.0;
          proj.vx = Math.cos(proj.angle) * proj.speed * mult;
          proj.vy = Math.sin(proj.angle) * proj.speed * mult;
          world.spawnRingParticle(proj.x, proj.y, proj.z, 6, 36, 0xffffff, 0.18, true);
          snapped++;
        }
        if (snapped > 0) {
          world.addShake(4, nx, ny);
          world.events.push('shuriken_whiplash', p.x, p.y, 24, nx, ny, snapped, 0xffffff);
        }
      }
      // Smooth reference vector gently so crisp reversals trigger cleanly
      const blend = 1 - Math.exp(-3.8 * dt);
      const bx = px + (nx - px) * blend;
      const by = py + (ny - py) * blend;
      const bl = Math.hypot(bx, by) || 1;
      p.prevMoveDirX = bx / bl;
      p.prevMoveDirY = by / bl;
    }
  }

  // Slipknot Saw: crossing shurikens snap a cutting wind wire between them!
  const sawStacks = world.getMutationStacks('slipknot_saw');
  if (sawStacks > 0 && world.activeProjectileCount >= 2) {
    const sawDmg = Math.max(8, Math.round(world.computedWeaponStats.damage * (0.75 + sawStacks * 0.18)));
    const sawLife = 0.65 + (sawStacks - 1) * 0.15;
    for (let i = 0; i < world.activeProjectileCount; i++) {
      const a = world.projectiles[i]!;
      if (!a.isShuriken || (a.shurikenSawCd ?? 0) > 0) continue;
      for (let j = i + 1; j < world.activeProjectileCount; j++) {
        const b = world.projectiles[j]!;
        if (!b.isShuriken || (b.shurikenSawCd ?? 0) > 0) continue;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d > 16 && d < 78) {
          a.shurikenSawCd = 0.36;
          b.shurikenSawCd = 0.36;
          world.spawnAltWire(
            'saw',
            a.x - a.vx * 0.08,
            a.y - a.vy * 0.08,
            b.x - b.vx * 0.08,
            b.y - b.vy * 0.08,
            sawLife,
            sawDmg,
            0x38bdf8,
            22,
            0.14,
          );
          world.spawnRingParticle((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, 22, 6, 38, 0x7dd3fc, 0.18, true);
          world.events.pushOnce('slipknot_snap', (a.x + b.x) * 0.5, (a.y + b.y) * 0.5, 22);
          break;
        }
      }
    }
  }
}

/** Curves Gale Shuriken projectiles smoothly with Kensei's lateral strafing velocity + Orbit Catch + Eye of the Hurricane. */
export function updateGaleShurikenCurve(world: WeaponWorld, proj: Projectile, dt: number): void {
  if (!proj.isShuriken) return;
  const p = world.player;
  if ((proj.shurikenSawCd ?? 0) > 0) proj.shurikenSawCd = Math.max(0, (proj.shurikenSawCd ?? 0) - dt);
  if ((proj.shurikenWhipTimer ?? 0) > 0) {
    proj.shurikenWhipTimer = Math.max(0, (proj.shurikenWhipTimer ?? 0) - dt);
    if (proj.shurikenWhipTimer === 0) {
      proj.vx = Math.cos(proj.angle) * proj.speed;
      proj.vy = Math.sin(proj.angle) * proj.speed;
    }
  }

  proj.shurikenSpin = (proj.shurikenSpin ?? 0) + dt * (proj.shurikenChakram ? 14 : 24);

  // Orbit Catch (shuriken_whirl): slingshot orbit past Kensei before rocketing out at nearest enemy!
  const orbitStacks = world.getMutationStacks('shuriken_whirl');
  if (orbitStacks > 0 && !proj.shurikenChakram) {
    if ((proj.shurikenOrbitTimer ?? 0) > 0) {
      proj.shurikenOrbitTimer = Math.max(0, (proj.shurikenOrbitTimer ?? 0) - dt);
      proj.shurikenOrbitAngle = (proj.shurikenOrbitAngle ?? 0) + dt * 11.5;
      proj.x = p.x + Math.cos(proj.shurikenOrbitAngle) * 62;
      proj.y = p.y + Math.sin(proj.shurikenOrbitAngle) * 62;
      proj.vx = 0;
      proj.vy = 0;
      proj.life = Math.max(proj.life, 0.28);
      if (proj.shurikenOrbitTimer === 0) {
        const target = world.spatialHash.queryNearest(p.x, p.y, 580);
        proj.angle = target ? Math.atan2(target.y - proj.y, target.x - proj.x) : p.facingAngle;
        proj.speed *= 1.32;
        proj.vx = Math.cos(proj.angle) * proj.speed;
        proj.vy = Math.sin(proj.angle) * proj.speed;
        proj.damage *= 1.3 + (orbitStacks - 1) * 0.1;
        proj.hitCount = 0;
        proj.color = 0xfef08a;
        proj.coreColor = 0xffffff;
        world.spawnRingParticle(proj.x, proj.y, proj.z, 8, 42, 0x22d3ee, 0.2, true);
      }
      return;
    }
    const age = proj.maxLife - proj.life;
    if (!proj.shurikenOrbitDone && age > 0.18 && Math.hypot(proj.x - p.x, proj.y - p.y) < 88) {
      proj.shurikenOrbitDone = true;
      proj.shurikenOrbitTimer = 0.45;
      proj.shurikenOrbitAngle = Math.atan2(proj.y - p.y, proj.x - p.x);
      proj.color = 0x22d3ee;
      world.spawnRingParticle(p.x, p.y, 24, 18, 66, 0x06b6d4, 0.22, true);
      return;
    }
  }

  // Eye of the Hurricane (gs_wpn_key): dashing through your chakram resets it, doubles pull & bursts 6 mini shurikens!
  if (proj.shurikenChakram) {
    proj.shurikenChakramPulseTimer = (proj.shurikenChakramPulseTimer ?? 0.35) - dt;
    if (proj.shurikenChakramPulseTimer <= 0) {
      proj.shurikenChakramPulseTimer = proj.shurikenChakramResetDone ? 0.24 : 0.38;
      world.spawnRingParticle(
        proj.x,
        proj.y,
        24,
        14,
        proj.shurikenChakramResetDone ? 112 : 76,
        proj.shurikenChakramResetDone ? 0xfef08a : 0x22d3ee,
        0.22,
        true,
      );
    }
  }
  if (proj.shurikenChakram && p.dashTimer > 0 && !proj.shurikenChakramResetDone) {
    if (Math.hypot(p.x - proj.x, p.y - proj.y) < proj.radius + p.radius + 36) {
      proj.shurikenChakramResetDone = true;
      proj.life = Math.max(proj.life, 1.4);
      proj.scale *= 1.25;
      proj.radius *= 1.25;
      proj.damage *= 1.35;
      proj.color = 0xfef08a;
      world.addHitStop(0.032);
      world.addScreenFlash(0x67e8f9, 0.14);
      world.spawnRingParticle(proj.x, proj.y, 24, 16, 148, 0x22d3ee, 0.34, true);
      world.spawnRingParticle(proj.x, proj.y, 24, 10, 96, 0xfef08a, 0.26, true);
      world.spawnParticleBurst(proj.x, proj.y, 24, 18, 0xecfeff, 110, 310, 2, 4.8, 0.16, 0.34, 60, 'spark', true);
      world.addShake(6.5, 0, -1);
      world.events.push('hurricane_burst', proj.x, proj.y, 24, 0, 0, 1.5, 0x22d3ee);
      for (let k = 0; k < 6; k++) {
        const sub = world.acquireProjectile();
        if (!sub) break;
        const a = (k / 6) * Math.PI * 2 + (proj.shurikenSpin ?? 0);
        sub.kind = 'arrow';
        sub.x = proj.x;
        sub.y = proj.y;
        sub.z = 24;
        sub.startX = proj.x;
        sub.startY = proj.y;
        sub.angle = a;
        sub.baseAngle = a;
        sub.shurikenLaunchAngle = a;
        sub.speed = world.computedWeaponStats.projectileSpeed * 1.1;
        sub.vx = Math.cos(a) * sub.speed;
        sub.vy = Math.sin(a) * sub.speed;
        sub.scale = 0.85;
        sub.radius = 20;
        sub.collisionScale = 0.9;
        sub.trailInterval = 0.015;
        sub.arcWidth = 0.7;
        sub.damage = world.computedWeaponStats.damage * 1.2;
        sub.critChance = world.computedWeaponStats.critChance + 0.2;
        sub.critMultiplier = world.computedWeaponStats.critMultiplier;
        sub.knockbackXY = 140;
        sub.knockbackZ = 40;
        sub.pierceLeft = 2;
        sub.ricochetLeft = 0;
        sub.life = 0.68;
        sub.maxLife = 0.68;
        sub.color = 0x22d3ee;
        sub.coreColor = 0xffffff;
        sub.alpha = 1;
        sub.isShuriken = true;
        sub.curveFactor = 2.6;
        sub.shurikenOrbitDone = true;
        sub.hitCount = 0;
        sub.trailCount = 0;
        sub.trailStart = 0;
        sub.trailTimer = 0;
        sub.procCoeff = 0.4;
      }
    }
  }

  // Edge Balance rank 2+: spinning shurikens slice away 1 enemy shot on contact, wider guard per extra rank!
  const edgeRank = world.getSkillRank('gs_wpn_1');
  if (edgeRank >= 2 && !proj.shurikenWhipTimer && world.activeEnemyProjectileCount > 0) {
    const defR = proj.radius + (proj.shurikenChakram ? 22 : 10) + (edgeRank - 2) * 9;
    for (let ei = 0; ei < world.activeEnemyProjectileCount; ei++) {
      const ep = world.enemyProjectiles[ei]!;
      const dx = ep.x - proj.x;
      const dy = ep.y - proj.y;
      if (dx * dx + dy * dy <= (defR + ep.radius) * (defR + ep.radius)) {
        world.spawnParticleBurst(ep.x, ep.y, ep.z, 5, 0xa5f3fc, 50, 170, 1.5, 3.2, 0.1, 0.22, 20, 'spark', true);
        world.spawnRingParticle(ep.x, ep.y, ep.z, 4, 24, 0x67e8f9, 0.14, true);
        world.releaseEnemyProjectile(ei);
        world.events.pushOnce('shuriken_deflect', proj.x, proj.y, proj.z);
        break;
      }
    }
  }

  // Return Gale (gs_wpn_3): shurikens snap back toward Kensei in their final 40% of flight!
  const returnRank = world.getSkillRank('gs_wpn_3');
  if (returnRank > 0 && !proj.shurikenChakram && !proj.shurikenReturnDone && proj.life <= proj.maxLife * 0.42) {
    proj.shurikenReturnDone = true;
    const toPx = p.x - proj.x;
    const toPy = p.y - proj.y;
    const backAng = Math.atan2(toPy, toPx);
    proj.angle = backAng;
    proj.speed *= 1.15 + returnRank * 0.1;
    proj.vx = Math.cos(backAng) * proj.speed;
    proj.vy = Math.sin(backAng) * proj.speed;
    proj.hitCount = 0;
    proj.pierceLeft = Math.max(proj.pierceLeft, 1 + returnRank);
    proj.damage *= 1 + 0.12 * returnRank;
    proj.color = 0xfef08a;
    proj.coreColor = 0xffffff;
    proj.life = Math.max(proj.life, 0.36 + returnRank * 0.08);
    world.spawnRingParticle(proj.x, proj.y, proj.z, 6, 34, 0x67e8f9, 0.18, true);
    world.events.pushOnce('shuriken_return', proj.x, proj.y, proj.z);
    if (returnRank >= 2) {
      const pullCnt = world.spatialHash.queryRadius(proj.x, proj.y, 120, world.queryScratch);
      for (let i = 0; i < pullCnt; i++) {
        const e = world.queryScratch[i]!;
        if (e.state !== 'alive') continue;
        const dx = proj.x - e.x;
        const dy = proj.y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        e.vx += (dx / d) * (80 + 80 * returnRank) * (1 - e.displacementResist);
        e.vy += (dy / d) * (80 + 80 * returnRank) * (1 - e.displacementResist);
      }
    }
  }

  // Pull enemies gently into active Typhoon Chakram (double pull after dash reset!)
  if (proj.shurikenChakram) {
    const pullR = proj.shurikenChakramResetDone ? 235 : 165;
    const pullForce = (proj.shurikenChakramResetDone ? 620 : 300) * dt;
    const cnt = world.spatialHash.queryRadius(proj.x, proj.y, pullR, world.queryScratch);
    for (let i = 0; i < cnt; i++) {
      const e = world.queryScratch[i]!;
      if (e.state !== 'alive') continue;
      const dx = proj.x - e.x;
      const dy = proj.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      e.vx += (dx / d) * pullForce * (1 - e.displacementResist);
      e.vy += (dy / d) * pullForce * (1 - e.displacementResist);
    }
  }

  const moveSpeed = Math.hypot(p.vx, p.vy);
  if (moveSpeed > 25 && (proj.shurikenWhipTimer ?? 0) <= 0) {
    const dirX = Math.cos(proj.angle);
    const dirY = Math.sin(proj.angle);
    const lateral = (p.vy * dirX - p.vx * dirY) / Math.max(220, p.moveSpeed);
    const curveBoost =
      (orbitStacks > 0 ? 1 + orbitStacks * 0.22 : 1) *
      (proj.shurikenPincer ? 1.3 + 0.25 * world.getSkillRank('gs_wpn_2a') : 1);
    const curveRate = (proj.curveFactor ?? 2.65) * curveBoost * lateral;
    proj.angle += curveRate * dt;
    proj.vx = Math.cos(proj.angle) * proj.speed;
    proj.vy = Math.sin(proj.angle) * proj.speed;
  } else if (proj.shurikenPincer && !proj.shurikenReturnDone && (proj.shurikenWhipTimer ?? 0) <= 0) {
    // Razor Fan outer pincer blades curve slightly back inward toward the center line even while standing.
    const launch = proj.shurikenLaunchAngle ?? proj.angle;
    const base = proj.baseAngle ?? launch;
    let offset = launch - base;
    while (offset > Math.PI) offset -= Math.PI * 2;
    while (offset < -Math.PI) offset += Math.PI * 2;
    proj.angle -= Math.sign(offset) * 1.15 * dt;
    proj.vx = Math.cos(proj.angle) * proj.speed;
    proj.vy = Math.sin(proj.angle) * proj.speed;
  }
}
