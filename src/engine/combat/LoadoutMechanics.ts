import type { Enemy, Projectile } from '../../data/types';
import { createDamageRequest } from './DamagePolicies';
import { applyBurnStack, applySlowEffect } from './StatusEffectSystem';
import { isPrismWeapon } from '../../data/weaponBehavior';
import type { World } from '../world/World';
import type { DamageSystem } from './DamageSystem';
import type { WeaponSystem } from './WeaponSystem';

const echoReq = createDamageRequest('ability', {
  source: 'ability',
  target: null!,
  baseDamage: 0,
  dirX: 1,
  dirY: 0,
  color: 0x818cf8,
});

const ruptureReq = createDamageRequest('secondaryEffect', {
  source: 'radial_burst',
  target: null!,
  baseDamage: 0,
  dirX: 1,
  dirY: 0,
  color: 0xfef08a,
});

const relayReq = createDamageRequest('secondaryEffect', {
  source: 'ability',
  target: null!,
  baseDamage: 0,
  dirX: 1,
  dirY: 0,
  color: 0x22d3ee,
});

const wireReq = createDamageRequest('secondaryEffect', {
  source: 'ability',
  target: null!,
  baseDamage: 0,
  dirX: 1,
  dirY: 0,
  color: 0x38bdf8,
});

function distToSegmentSq(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 0.0001) return (px - x1) ** 2 + (py - y1) ** 2;
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / lenSq));
  const cx = x1 + vx * t;
  const cy = y1 + vy * t;
  return (px - cx) ** 2 + (py - cy) ** 2;
}

function pointInTriangle(
  px: number, py: number,
  ax: number, ay: number,
  bx: number, by: number,
  cx: number, cy: number,
): boolean {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = (d1 < 0) || (d2 < 0) || (d3 < 0);
  const hasPos = (d1 > 0) || (d2 > 0) || (d3 > 0);
  return !(hasNeg && hasPos);
}

/** Records an attack or ability cast toward Kensei's 3-beat Shadow Echo passive. */
export function recordShadowEchoAction(
  world: World,
  kind: 'weapon' | 'ability0' | 'ability1',
  angle: number,
): void {
  if (world.character.passive.id !== 'shadow_echo') return;
  const p = world.player;
  const next = (p.shadowEchoCount ?? 0) + 1;
  const prevKind = p.shadowEchoLastKind ?? kind;
  const prevAngle = p.shadowEchoLastAngle ?? angle;
  p.shadowEchoLastKind = kind;
  p.shadowEchoLastAngle = angle;

  // Keep a short trailing position snapshot for Encore Line domino spawns
  if (p.shadowEchoHistX === undefined || p.shadowEchoHistY === undefined) {
    p.shadowEchoHistX = p.x;
    p.shadowEchoHistY = p.y;
  }

  if (next >= 3) {
    p.shadowEchoCount = 0;
    const relayStacks = world.getMutationStacks('ghost_relay');
    const spawnX = p.x;
    const spawnY = p.y;

    // Check Ghost Relay BEFORE spawning: swap with an existing active waiting ghost nearby!
    let relayPartner: typeof world.shadowEchoes[number] | null = null;
    if (relayStacks > 0) {
      const linkR = 230 + relayStacks * 35;
      for (let i = 0; i < world.shadowEchoes.length; i++) {
        const g = world.shadowEchoes[i]!;
        if (!g.active || g.isRelayBonus) continue;
        if (Math.hypot(g.x - spawnX, g.y - spawnY) <= linkR) {
          relayPartner = g;
          break;
        }
      }
    }

    if (relayPartner) {
      const ox = relayPartner.x;
      const oy = relayPartner.y;
      relayPartner.x = spawnX;
      relayPartner.y = spawnY;
      world.spawnShadowEcho(ox, oy, prevAngle, prevKind, 0.5);
      // Midpoint bonus cross-burst echo!
      const midX = (ox + spawnX) * 0.5;
      const midY = (oy + spawnY) * 0.5;
      const cross = world.spawnShadowEcho(midX, midY, prevAngle, 'ability1', 0.34, true);
      cross.powerMult *= 0.85 + relayStacks * 0.2;
      world.spawnLightningBolt(ox, oy, 26, spawnX, spawnY, 26, 0x6366f1, 0.28);
      world.spawnRingParticle(midX, midY, 22, 10, 88, 0xc7d2fe, 0.3, true);
      world.events.push('ghost_relay', midX, midY, 24, spawnX - ox, spawnY - oy, relayStacks, 0x818cf8);
    } else if (world.hasSkill('se_pas_key')) {
      // Encore Line keystone: 3-ghost domino line from recent position to current spot
      const hx = p.shadowEchoHistX ?? spawnX;
      const hy = p.shadowEchoHistY ?? spawnY;
      const dx = spawnX - hx;
      const dy = spawnY - hy;
      const dist = Math.hypot(dx, dy);
      const startX = dist > 40 ? hx : spawnX - Math.cos(prevAngle) * 140;
      const startY = dist > 40 ? hy : spawnY - Math.sin(prevAngle) * 140;
      for (let k = 0; k < 3; k++) {
        const t = k / 2;
        world.spawnShadowEcho(startX + (spawnX - startX) * t, startY + (spawnY - startY) * t, prevAngle, k === 2 ? prevKind : 'weapon', 0.34 + k * 0.22);
      }
      world.spawnAltWire('snap', startX, startY, spawnX, spawnY, 0.78, 1, 0x818cf8, 8, 99);
    } else {
      world.spawnShadowEcho(spawnX, spawnY, prevAngle, prevKind, 0.5);
    }

    p.shadowEchoHistX = spawnX;
    p.shadowEchoHistY = spawnY;
    world.spawnRingParticle(spawnX, spawnY, 18, 10, 62, 0x818cf8, 0.3, true);
    world.spawnParticleBurst(spawnX, spawnY, 24, 8, 0xa5b4fc, 50, 140, 1.6, 3.4, 0.16, 0.34, 40, 'spark', true);
    world.events.push('shadow_echo_spawn', spawnX, spawnY, 22, Math.cos(prevAngle), Math.sin(prevAngle), 1, 0x818cf8);
  } else {
    p.shadowEchoCount = next;
    if (next === 1) {
      p.shadowEchoHistX = p.x;
      p.shadowEchoHistY = p.y;
    }
  }
}

/** Updates active Shadow Echo wind-ghosts, Decoy Bait shot absorption, Echo Tethers, and Sync Parry. */
export function updateShadowEchoes(
  world: World,
  dt: number,
  damage: DamageSystem,
  weapons: WeaponSystem,
): void {
  const p = world.player;
  const stats = world.computedWeaponStats;
  const tetherStacks = world.getMutationStacks('echo_severance');
  const syncStacks = world.getMutationStacks('spectral_haste');
  const decoyRank = world.getSkillRank('se_pas_2a');
  const cadenceRank = world.getSkillRank('se_pas_3');

  for (let i = 0; i < world.shadowEchoes.length; i++) {
    const g = world.shadowEchoes[i]!;
    if (!g.active) continue;

    // Decoy Bait skill node: draw & absorb nearby enemy shots during windup!
    if (decoyRank > 0 && world.activeEnemyProjectileCount > 0) {
      const baitR = 115 + decoyRank * 20;
      const pullR = baitR * 1.65;
      let ei = 0;
      while (ei < world.activeEnemyProjectileCount) {
        const ep = world.enemyProjectiles[ei]!;
        const dx = g.x - ep.x;
        const dy = g.y - ep.y;
        const d = Math.hypot(dx, dy);
        if (d <= baitR) {
          g.absorbedShots++;
          world.spawnRingParticle(g.x, g.y, 26, 6, 36 + g.absorbedShots * 5, 0xc7d2fe, 0.16, true);
          world.spawnParticleBurst(ep.x, ep.y, ep.z, 5, 0xa5b4fc, 40, 140, 1.5, 3, 0.1, 0.22, 20, 'spark', true);
          world.releaseEnemyProjectile(ei);
          continue;
        }
        if (d <= pullR && d > 1) {
          const bend = 480 * dt;
          ep.vx += (dx / d) * bend;
          ep.vy += (dy / d) * bend;
        }
        ei++;
      }
    }

    g.timer -= dt;
    if (g.timer > 0) continue;

    g.active = false;
    const decoyBoost = decoyRank > 0 ? 1 + g.absorbedShots * (0.2 * decoyRank) : 1;
    const decoyArea = decoyRank > 0 ? 1 + Math.min(0.8, g.absorbedShots * 0.1) : 1;
    const areaMult = g.areaMult * decoyArea;
    const baseDmg = Math.max(12, Math.round(stats.damage * g.powerMult * decoyBoost));
    const dx = Math.cos(g.angle);
    const dy = Math.sin(g.angle);

    // Sync Parry mutation: standing close to a firing ghost triggers a Perfect Sync!
    let syncCrit = false;
    if (syncStacks > 0) {
      const syncR = 115 * (1 + (syncStacks - 1) * 0.15);
      if (Math.hypot(p.x - g.x, p.y - g.y) <= syncR) {
        syncCrit = true;
        // Erase nearby enemy shots
        let ei = 0;
        let cleared = 0;
        while (ei < world.activeEnemyProjectileCount) {
          const ep = world.enemyProjectiles[ei]!;
          if (Math.hypot(ep.x - g.x, ep.y - g.y) <= syncR * 1.45) {
            world.spawnParticleBurst(ep.x, ep.y, ep.z, 5, 0xe0e7ff, 50, 150, 1.5, 3, 0.1, 0.2, 30, 'spark', true);
            world.releaseEnemyProjectile(ei);
            cleared++;
            continue;
          }
          ei++;
        }
        // Refund 1 choreography beat toward next Echo
        p.shadowEchoCount = Math.min(2, (p.shadowEchoCount ?? 0) + 1);
        world.spawnRingParticle(g.x, g.y, 24, 14, syncR * 1.2, 0xffffff, 0.28, true);
        world.spawnRingParticle(g.x, g.y, 24, 10, syncR * 0.85, 0x818cf8, 0.22, true);
        world.addHitStop(0.032);
        world.addShake(5.5, 0, -1);
        world.events.push('sync_parry', g.x, g.y, 26, 0, 0, 1 + cleared * 0.2, 0xe0e7ff);
      }
    }

    // Echo Tethers mutation: snap cord between player and firing ghost, pulling & cutting enemies in the gap!
    if (tetherStacks > 0) {
      const snapDmg = Math.max(14, Math.round(stats.damage * (1.2 + tetherStacks * 0.2)));
      const midX = (p.x + g.x) * 0.5;
      const midY = (p.y + g.y) * 0.5;
      world.spawnAltWire('snap', p.x, p.y, g.x, g.y, 0.28, 0, 0xa5b4fc, 14, 99);
      world.spawnLightningBolt(p.x, p.y, 24, g.x, g.y, 24, 0xc7d2fe, 0.22);
      const hitW = 34 + tetherStacks * 6;
      for (let k = 0; k < world.activeEnemyCount; k++) {
        const e = world.enemies[k]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        if (distToSegmentSq(e.x, e.y, p.x, p.y, g.x, g.y) <= (hitW + e.radius) ** 2) {
          echoReq.target = e;
          echoReq.baseDamage = snapDmg;
          echoReq.dirX = midX - e.x;
          echoReq.dirY = midY - e.y;
          echoReq.canCrit = true;
          echoReq.critChance = syncCrit ? 1 : stats.critChance;
          echoReq.critMultiplier = stats.critMultiplier;
          echoReq.knockbackXY = 280;
          echoReq.knockbackZ = 80;
          damage.applyDamage(world, echoReq);
        }
      }
      world.events.push('echo_tether_snap', midX, midY, 22, g.x - p.x, g.y - p.y, tetherStacks, 0xa5b4fc);
    }

    if (g.actionKind === 'ability1') {
      const r = 195 * areaMult;
      world.spawnRingParticle(g.x, g.y, 20, 16, r, syncCrit ? 0xffffff : 0x818cf8, 0.34, true);
      for (let k = 0; k < 6; k++) {
        world.spawnSlashLine(g.x, g.y, 22, (k / 6) * Math.PI * 2 + g.angle, r * 0.7, k % 2 === 0 ? 0xa5b4fc : 0xffffff, 0.2);
      }
      damage.dealRadialBurst(world, g.x, g.y, r, Math.round(baseDmg * 1.4 * (syncCrit ? 1.5 : 1)), 0x818cf8, -1, 220, 120, true, 'ability');
    } else if (g.actionKind === 'ability0') {
      const endX = g.x + dx * 135;
      const endY = g.y + dy * 135;
      const r = 115 * areaMult;
      world.spawnSlashLine(g.x, g.y, 22, g.angle, 145, syncCrit ? 0xffffff : 0x818cf8, 0.22);
      world.spawnRingParticle(endX, endY, 18, 12, r, 0x22d3ee, 0.3, true);
      damage.dealRadialBurst(world, endX, endY, r, Math.round(baseDmg * 1.2 * (syncCrit ? 1.5 : 1)), 0x818cf8, -1, 220, 115, true, 'ability');
    } else {
      if (world.weapon.id === 'gale_shuriken') {
        for (let k = -1; k <= 1; k++) {
          const proj = weapons.fireWeaponProjectile(world, g.x, g.y, 24, g.angle + k * 0.26, k + 1, true, false, {
            damage: baseDmg,
            area: stats.area * areaMult,
            radius: 22 * areaMult,
            speed: stats.projectileSpeed,
            life: stats.duration,
            knockbackXY: stats.knockbackXY * 0.8,
            knockbackZ: stats.knockbackZ * 0.8,
            pierce: stats.pierce,
            critChance: syncCrit ? 1 : stats.critChance,
            critMultiplier: stats.critMultiplier,
            procCoeff: 0.45,
            color: 0xa5b4fc,
            coreColor: 0xe0e7ff,
          });
          if (proj) {
            proj.isShuriken = true;
            proj.curveFactor = 2.6;
            proj.shurikenLaunchAngle = proj.angle;
            proj.alpha = 0.85;
          }
        }
      } else {
        const proj = weapons.fireWeaponProjectile(world, g.x, g.y, 24, g.angle, 0, true, false, {
          damage: baseDmg,
          area: stats.area * 1.05 * areaMult,
          radius: world.weapon.projectile.radius * stats.area * areaMult,
          speed: stats.projectileSpeed,
          life: stats.duration,
          knockbackXY: stats.knockbackXY * 0.8,
          knockbackZ: stats.knockbackZ * 0.8,
          pierce: Math.max(2, stats.pierce),
          critChance: syncCrit ? 1 : stats.critChance,
          critMultiplier: stats.critMultiplier,
          procCoeff: 0.45,
          color: 0xa5b4fc,
          coreColor: 0xffffff,
        });
        if (proj) proj.alpha = 0.85;
      }
    }

    if (cadenceRank > 0) {
      for (let s = 0; s < 2; s++) {
        const ab = p.abilities[s]!;
        if (ab.charges < ab.maxCharges) {
          ab.cooldownLeft = Math.max(0.05, ab.cooldownLeft - 0.75 * cadenceRank);
        }
      }
    }

    world.spawnRingParticle(g.x, g.y, 20, 14, 78 * areaMult, 0xa5b4fc, 0.24, true);
    world.spawnParticleBurst(g.x, g.y, 22, 10, 0xc7d2fe, 70, 210, 1.8, 3.8, 0.14, 0.28, 60, 'spark', true);
    world.events.push('shadow_echo_trigger', g.x, g.y, 24, dx, dy, 1, 0x818cf8);
  }
}

/** Checks Whiplash Reversal (sharp movement direction flip) and snaps every flying shuriken sideways at 2x speed! */
export function updateWhiplashAndSlipknot(world: World, dt: number): void {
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
          if (!proj.isShuriken || proj.shurikenOrbitTimer && proj.shurikenOrbitTimer > 0) continue;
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
          world.spawnAltWire('saw', a.x - a.vx * 0.08, a.y - a.vy * 0.08, b.x - b.vx * 0.08, b.y - b.vy * 0.08, sawLife, sawDmg, 0x38bdf8, 22, 0.14);
          world.spawnRingParticle((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, 22, 6, 38, 0x7dd3fc, 0.18, true);
          world.events.pushOnce('slipknot_snap', (a.x + b.x) * 0.5, (a.y + b.y) * 0.5, 22);
          break;
        }
      }
    }
  }
}

/** Curves Gale Shuriken projectiles smoothly with Kensei's lateral strafing velocity + Orbit Catch + Eye of the Hurricane. */
export function updateGaleShurikenCurve(world: World, proj: Projectile, dt: number): void {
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
  if (proj.shurikenChakram && p.dashTimer > 0 && !proj.shurikenChakramResetDone) {
    if (Math.hypot(p.x - proj.x, p.y - proj.y) < proj.radius + p.radius + 36) {
      proj.shurikenChakramResetDone = true;
      proj.life = Math.max(proj.life, 1.4);
      proj.scale *= 1.25;
      proj.radius *= 1.25;
      proj.damage *= 1.35;
      proj.color = 0xfef08a;
      world.spawnRingParticle(proj.x, proj.y, 24, 16, 130, 0x22d3ee, 0.32, true);
      world.spawnParticleBurst(proj.x, proj.y, 24, 16, 0xecfeff, 90, 290, 2, 4.5, 0.16, 0.32, 60, 'spark', true);
      world.addShake(6, 0, -1);
      world.events.push('hurricane_burst', proj.x, proj.y, 24, 0, 0, 1.5, 0x22d3ee);
      for (let k = 0; k < 6; k++) {
        const sub = world.acquireProjectile();
        if (!sub) break;
        const a = (k / 6) * Math.PI * 2 + (proj.shurikenSpin ?? 0);
        sub.kind = 'arrow';
        sub.x = proj.x; sub.y = proj.y; sub.z = 24;
        sub.startX = proj.x; sub.startY = proj.y;
        sub.angle = a; sub.baseAngle = a; sub.shurikenLaunchAngle = a;
        sub.speed = world.computedWeaponStats.projectileSpeed * 1.1;
        sub.vx = Math.cos(a) * sub.speed;
        sub.vy = Math.sin(a) * sub.speed;
        sub.scale = 0.85; sub.radius = 20; sub.collisionScale = 0.9;
        sub.trailInterval = 0.015; sub.arcWidth = 0.7;
        sub.damage = world.computedWeaponStats.damage * 1.2;
        sub.critChance = world.computedWeaponStats.critChance + 0.2;
        sub.critMultiplier = world.computedWeaponStats.critMultiplier;
        sub.knockbackXY = 140; sub.knockbackZ = 40;
        sub.pierceLeft = 2; sub.ricochetLeft = 0;
        sub.life = 0.68; sub.maxLife = 0.68;
        sub.color = 0x22d3ee; sub.coreColor = 0xffffff; sub.alpha = 1;
        sub.isShuriken = true; sub.curveFactor = 2.6; sub.shurikenOrbitDone = true;
        sub.hitCount = 0; sub.trailCount = 0; sub.trailStart = 0; sub.trailTimer = 0;
        sub.procCoeff = 0.4;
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
    const curveBoost = orbitStacks > 0 ? 1 + orbitStacks * 0.22 : 1;
    const curveRate = (proj.curveFactor ?? 2.65) * curveBoost * lateral;
    proj.angle += curveRate * dt;
    proj.vx = Math.cos(proj.angle) * proj.speed;
    proj.vy = Math.sin(proj.angle) * proj.speed;
  }
}

/** Tracks Yumi's Spirit Repeater 3-bolt hits on an enemy, Spirit Rupture, Impale Detonator, Slamfire Crank, Leech Quarrel & Triangulate. */
export function handleSpiritRepeaterHit(
  world: World,
  enemy: Enemy,
  damage: DamageSystem,
  weapons: WeaponSystem,
  dirX = 1,
  dirY = 0,
): void {
  const p = world.player;
  const prevHits = (enemy.repeaterBurstTimer ?? 0) > 0 ? (enemy.repeaterBurstHits ?? 0) : 0;
  const nextHits = prevHits + 1;
  enemy.repeaterBurstTimer = 1.45;

  // Triangulate mutation: track 3 distinct marked enemies inside one burst window!
  const triStacks = world.getMutationStacks('triangulate');
  if (triStacks > 0) {
    if ((p.triMarkTimer ?? 0) <= 0) {
      p.triMark0 = 0; p.triMark1 = 0; p.triMark2 = 0;
    }
    p.triMarkTimer = 1.45;
    if (enemy.id !== p.triMark0 && enemy.id !== p.triMark1 && enemy.id !== p.triMark2) {
      if (!p.triMark0) p.triMark0 = enemy.id;
      else if (!p.triMark1) p.triMark1 = enemy.id;
      else {
        p.triMark2 = enemy.id;
        triggerTriangulateSnap(world, p.triMark0, p.triMark1, p.triMark2, triStacks, damage);
        p.triMark0 = 0; p.triMark1 = 0; p.triMark2 = 0;
        p.triMarkTimer = 0;
      }
    }
  }

  if (nextHits < 3) {
    enemy.repeaterBurstHits = nextHits;
    world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 28, 6, 20 + nextHits * 6, 0x34d399, 0.16, true);
    return;
  }

  triggerSpiritRupture(world, enemy, damage, weapons, dirX, dirY);
}

function triggerTriangulateSnap(
  world: World,
  id0: number,
  id1: number,
  id2: number,
  stacks: number,
  damage: DamageSystem,
): void {
  let e0: Enemy | null = null;
  let e1: Enemy | null = null;
  let e2: Enemy | null = null;
  for (let i = 0; i < world.activeEnemyCount; i++) {
    const e = world.enemies[i]!;
    if (e.state !== 'alive') continue;
    if (e.id === id0) e0 = e;
    else if (e.id === id1) e1 = e;
    else if (e.id === id2) e2 = e;
  }
  if (!e0 || !e1 || !e2) return;
  const cx = (e0.x + e1.x + e2.x) / 3;
  const cy = (e0.y + e1.y + e2.y) / 3;
  const dmg = Math.max(18, Math.round(world.computedWeaponStats.damage * (2.2 + stacks * 0.45)));

  world.spawnAltWire('snap', e0.x, e0.y, e1.x, e1.y, 0.36, 0, 0xfbbf24, 10, 99);
  world.spawnAltWire('snap', e1.x, e1.y, e2.x, e2.y, 0.36, 0, 0xfbbf24, 10, 99);
  world.spawnAltWire('snap', e2.x, e2.y, e0.x, e0.y, 0.36, 0, 0xfbbf24, 10, 99);
  world.spawnRingParticle(cx, cy, 20, 14, 92, 0xfbbf24, 0.32, true);
  world.addShake(5.5, 0, -1);
  world.events.push('triangulate_snap', cx, cy, 22, 0, 0, stacks, 0xfbbf24);

  const targets = [e0, e1, e2];
  for (let i = 0; i < 3; i++) {
    const t = targets[i]!;
    ruptureReq.target = t;
    ruptureReq.baseDamage = dmg;
    ruptureReq.dirX = cx - t.x;
    ruptureReq.dirY = cy - t.y;
    ruptureReq.knockbackXY = 360;
    ruptureReq.knockbackZ = 85;
    ruptureReq.canCrit = true;
    ruptureReq.critChance = world.computedWeaponStats.critChance + 0.2;
    ruptureReq.critMultiplier = world.computedWeaponStats.critMultiplier;
    ruptureReq.color = 0xfbbf24;
    damage.applyDamage(world, ruptureReq);
  }
}

export function triggerSpiritRupture(
  world: World,
  enemy: Enemy,
  damage: DamageSystem,
  weapons: WeaponSystem,
  dirX = 1,
  dirY = 0,
): void {
  const p = world.player;
  enemy.repeaterBurstHits = 0;
  enemy.repeaterBurstTimer = 0;

  // Slamfire Crank streak tracking
  p.repeaterBurstRuptured = true;
  const hairStacks = world.getMutationStacks('hair_trigger');
  if (hairStacks > 0) {
    p.slamfireStreak = Math.min(5, (p.slamfireStreak ?? 0) + 1);
  }

  // Leech Quarrel: heal + slipstream on Spirit Rupture!
  const leechStacks = world.getMutationStacks('emerald_fang');
  if (leechStacks > 0) {
    p.hp = Math.min(p.maxHp, p.hp + 3 * leechStacks);
    p.slipstreamTimer = Math.max(p.slipstreamTimer, 1.35);
    p.slipstreamPower = Math.max(p.slipstreamPower ?? 1, 1.38);
    world.spawnLightningBolt(enemy.x, enemy.y, enemy.z + 22, p.x, p.y, 26, 0x6ee7b7, 0.2);
  }

  const volatileRank = world.getSkillRank('sr_wpn_2a');
  const splinterRank = world.getSkillRank('sr_wpn_3');
  const impaleStacks = world.getMutationStacks('impale_detonator');
  const stats = world.computedWeaponStats;
  const radius = 112 * (1 + volatileRank * 0.3);
  const burstDmg = stats.damage * (2.0 + volatileRank * 0.7);

  world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 18, 12, radius, 0x34d399, 0.32, true);
  world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 22, 8, radius * 0.65, 0xfef08a, 0.24, true);
  world.spawnParticleBurst(enemy.x, enemy.y, enemy.z + 22, 14, 0xfef08a, 90, 260, 2, 4.6, 0.16, 0.34, 100, 'spark', true);
  world.addShake(4.8, 0, -1);
  world.events.push('spirit_rupture', enemy.x, enemy.y, enemy.z + 22, 0, 0, 1.2, 0x34d399);

  if (impaleStacks > 0) {
    // Blast backward out the far side as a piercing shrapnel cone!
    const len = Math.hypot(dirX, dirY) || 1;
    const fx = dirX / len;
    const fy = dirY / len;
    const coneReach = 220 + impaleStacks * 38;
    const coneDmg = burstDmg * (1.1 + impaleStacks * 0.2);
    world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 20, Math.atan2(fy, fx), coneReach, 0xfef08a, 0.2);
    world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 20, Math.atan2(fy, fx) + 0.28, coneReach * 0.85, 0x34d399, 0.18);
    world.spawnSlashLine(enemy.x, enemy.y, enemy.z + 20, Math.atan2(fy, fx) - 0.28, coneReach * 0.85, 0x34d399, 0.18);
    const cnt = world.spatialHash.queryRadius(enemy.x + fx * coneReach * 0.5, enemy.y + fy * coneReach * 0.5, coneReach * 0.65, world.queryScratch);
    for (let i = 0; i < cnt; i++) {
      const t = world.queryScratch[i]!;
      if (t.state !== 'alive' || t.spawnDelay > 0) continue;
      const ex = t.x - enemy.x;
      const ey = t.y - enemy.y;
      const along = ex * fx + ey * fy;
      if (along < -24 || along > coneReach + t.radius) continue;
      const side = Math.abs(ey * fx - ex * fy);
      if (side > 34 + along * Math.tan(0.38 + impaleStacks * 0.05) + t.radius) continue;
      ruptureReq.target = t;
      ruptureReq.baseDamage = coneDmg;
      ruptureReq.dirX = fx;
      ruptureReq.dirY = fy;
      ruptureReq.knockbackXY = 560;
      ruptureReq.knockbackZ = 140;
      ruptureReq.canCrit = true;
      ruptureReq.critChance = stats.critChance + 0.2;
      ruptureReq.critMultiplier = stats.critMultiplier;
      ruptureReq.procCoeff = 0.6;
      damage.applyDamage(world, ruptureReq);
    }
  } else {
    const cnt = world.spatialHash.queryRadius(enemy.x, enemy.y, radius, world.queryScratch);
    for (let i = 0; i < cnt; i++) {
      const t = world.queryScratch[i]!;
      if (t.state !== 'alive' || t.spawnDelay > 0) continue;
      ruptureReq.target = t;
      ruptureReq.baseDamage = burstDmg;
      ruptureReq.dirX = t.x - enemy.x;
      ruptureReq.dirY = t.y - enemy.y;
      ruptureReq.knockbackXY = 210;
      ruptureReq.knockbackZ = 140;
      ruptureReq.canCrit = true;
      ruptureReq.critChance = stats.critChance + 0.15;
      ruptureReq.critMultiplier = stats.critMultiplier;
      ruptureReq.procCoeff = 0.55;
      damage.applyDamage(world, ruptureReq);
    }
  }

  if (splinterRank > 0) {
    const needles = splinterRank * 2;
    for (let k = 0; k < needles; k++) {
      weapons.spawnPrismShard(world, enemy.x, enemy.y, enemy.z + 22, enemy.id, Math.round(stats.damage * 0.85), 0.35, 0x6ee7b7);
    }
  }
}

function findNearestOtherEnemy(world: World, x: number, y: number, radius: number, excludeId: number): Enemy | null {
  const cnt = world.spatialHash.queryRadius(x, y, radius, world.queryScratch);
  let best: Enemy | null = null;
  let bestDistSq = radius * radius;
  for (let i = 0; i < cnt; i++) {
    const e = world.queryScratch[i]!;
    if (e.state !== 'alive' || e.id === excludeId) continue;
    const dSq = (e.x - x) ** 2 + (e.y - y) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = e;
    }
  }
  return best;
}

/** Leech Quarrel: on kill, transfer remaining 1-2 stuck repeater bolts to the nearest living enemy! */
export function handleSpiritRepeaterKill(world: World, enemy: Enemy): void {
  const hits = (enemy.repeaterBurstTimer ?? 0) > 0 ? (enemy.repeaterBurstHits ?? 0) : 0;
  if (hits <= 0 || world.getMutationStacks('emerald_fang') <= 0) return;
  enemy.repeaterBurstHits = 0;
  enemy.repeaterBurstTimer = 0;
  const near = findNearestOtherEnemy(world, enemy.x, enemy.y, 290, enemy.id);
  if (!near || near.state !== 'alive') return;
  near.repeaterBurstHits = Math.min(2, (near.repeaterBurstHits ?? 0) + hits);
  near.repeaterBurstTimer = 1.45;
  world.spawnLightningBolt(enemy.x, enemy.y, enemy.z + 20, near.x, near.y, near.z + 20, 0x6ee7b7, 0.2);
  world.spawnRingParticle(near.x, near.y, near.z + 24, 6, 30, 0x34d399, 0.18, true);
}

/** Auto-Fuse Magazine (sr_wpn_key): casting Backstep Fan or Starfall Volley detonates every stuck bolt at once! */
export function detonateAutoFuseBolts(world: World, damage: DamageSystem, weapons: WeaponSystem): void {
  if (!world.hasSkill('sr_wpn_key')) return;
  let detonated = 0;
  for (let i = 0; i < world.activeEnemyCount; i++) {
    const e = world.enemies[i]!;
    if (e.state !== 'alive') continue;
    const hits = (e.repeaterBurstTimer ?? 0) > 0 ? (e.repeaterBurstHits ?? 0) : 0;
    if (hits <= 0) continue;
    triggerSpiritRupture(world, e, damage, weapons, e.x - world.player.x, e.y - world.player.y);
    detonated++;
  }
  if (detonated > 0) {
    world.addShake(6.5, 0, -1);
    world.addHitStop(0.035);
    world.events.push('auto_fuse_pop', world.player.x, world.player.y, 22, 0, 0, detonated, 0xfef08a);
  }
}

/** Shatter-Quench (cryo_sink): on kill, cool Heat by 10% and restore 4 shield (+2 per extra rank). */
export function handleCryoSinkKill(world: World): void {
  const p = world.player;
  const stacks = world.getMutationStacks('cryo_sink');
  if (stacks <= 0 || !p.thermalActive) return;
  const prevHeat = p.thermalHeat ?? 0;
  p.thermalHeat = Math.max(0, prevHeat - 10);
  p.shieldMax = Math.max(p.shieldMax, 30);
  p.shieldHp = Math.min(p.shieldMax, p.shieldHp + 4 + (stacks - 1) * 2);
  checkCryoThresholdCross(world, prevHeat, p.thermalHeat);
}

/** Shatter-Quench threshold crossing downward past 75% or 40%: chilling crystal snap wave + freeze shots! */
export function checkCryoThresholdCross(world: World, prevHeat: number, nextHeat: number): void {
  if (world.getMutationStacks('cryo_sink') <= 0) return;
  const crossedHigh = prevHeat >= 75 && nextHeat < 75;
  const crossedMid = prevHeat >= 40 && nextHeat < 40;
  if (!crossedHigh && !crossedMid) return;
  const p = world.player;
  const rad = 185;
  const cnt = world.spatialHash.queryRadius(p.x, p.y, rad, world.queryScratch);
  for (let i = 0; i < cnt; i++) {
    const e = world.queryScratch[i]!;
    if (e.state !== 'alive') continue;
    applySlowEffect(e, 2.5, 0.5);
  }
  for (let i = 0; i < world.activeEnemyProjectileCount; i++) {
    const ep = world.enemyProjectiles[i]!;
    if (Math.hypot(ep.x - p.x, ep.y - p.y) <= rad * 1.15) {
      ep.stallTimer = Math.max(ep.stallTimer, 1.5);
    }
  }
  world.spawnRingParticle(p.x, p.y, 20, 14, rad, 0x67e8f9, 0.34, true);
  world.spawnParticleBurst(p.x, p.y, 22, 14, 0xa5f3fc, 80, 260, 2, 4.5, 0.16, 0.34, 40, 'shard', true);
  world.events.push('cryo_snap_wave', p.x, p.y, 22, 0, 0, 1, 0x67e8f9);
}

/** Updates active Prism Conduits, Resonant Leash moving laser, Overclock Capacitor expiry bursts, and Prism Cage ticks! */
export function updatePrismConduits(world: World, dt: number, damage?: DamageSystem, weapons?: WeaponSystem): void {
  const leashStacks = world.getMutationStacks('resonant_leash');
  const capStacks = world.getMutationStacks('conduit_sustain');

  // Resonant Leash: pull older Conduit straight toward newer Conduit & sweep laser!
  if (leashStacks > 0) {
    let newestIdx = -1;
    let newestOrder = -1;
    for (let i = 0; i < world.prismConduits.length; i++) {
      const c = world.prismConduits[i]!;
      if (c.active && c.plantedAt > newestOrder) {
        newestOrder = c.plantedAt;
        newestIdx = i;
      }
    }
    if (newestIdx >= 0) {
      const dest = world.prismConduits[newestIdx]!;
      for (let i = 0; i < world.prismConduits.length; i++) {
        if (i === newestIdx) continue;
        const c = world.prismConduits[i]!;
        if (!c.active) continue;
        const dx = dest.x - c.x;
        const dy = dest.y - c.y;
        const d = Math.hypot(dx, dy);
        if (d > 28) {
          const step = Math.min(d, 108 * dt);
          c.x += (dx / d) * step;
          c.y += (dy / d) * step;
          c.relayFlashTimer = Math.max(c.relayFlashTimer, 0.08);
          if (damage && c.procCooldown <= 0) {
            c.procCooldown = 0.16;
            const cutDmg = Math.max(10, Math.round(world.computedWeaponStats.damage * (0.75 + leashStacks * 0.2)));
            for (let k = 0; k < world.activeEnemyCount; k++) {
              const e = world.enemies[k]!;
              if (e.state !== 'alive') continue;
              if (distToSegmentSq(e.x, e.y, c.x, c.y, dest.x, dest.y) <= (24 + e.radius) ** 2) {
                relayReq.target = e;
                relayReq.baseDamage = cutDmg;
                relayReq.dirX = dx;
                relayReq.dirY = dy;
                relayReq.color = 0x22d3ee;
                relayReq.procCoeff = 0.2;
                damage.applyDamage(world, relayReq);
              }
            }
          }
        } else if (damage) {
          // Collision burst!
          c.active = false;
          const boomR = 195 + leashStacks * 25;
          const boomDmg = world.computedWeaponStats.damage * (3.0 + leashStacks * 0.75);
          world.spawnRingParticle(dest.x, dest.y, 20, 18, boomR, 0x22d3ee, 0.4, true);
          world.spawnRingParticle(dest.x, dest.y, 24, 12, boomR * 0.65, 0xe879f9, 0.3, true);
          world.spawnParticleBurst(dest.x, dest.y, 28, 22, 0xffffff, 110, 340, 2.2, 5.2, 0.18, 0.42, 60, 'shard', true);
          world.addShake(8, 0, -1);
          world.addHitStop(0.045);
          world.events.push('leash_collide', dest.x, dest.y, 26, 0, 0, leashStacks, 0x22d3ee);
          damage.dealRadialBurst(world, dest.x, dest.y, boomR, boomDmg, 0x22d3ee, -1, 280, 160, true, 'ability');
        }
      }
    }
  }

  // Prism Cage (pc_ab2_key): 3 active Conduits trap enemies inside the triangle!
  if (damage && world.hasSkill('pc_ab2_key')) {
    let i0 = -1, i1 = -1, i2 = -1;
    for (let i = 0; i < world.prismConduits.length; i++) {
      if (!world.prismConduits[i]!.active) continue;
      if (i0 < 0) i0 = i;
      else if (i1 < 0) i1 = i;
      else { i2 = i; break; }
    }
    if (i2 >= 0) {
      const a = world.prismConduits[i0!]!;
      const b = world.prismConduits[i1!]!;
      const c = world.prismConduits[i2!]!;
      for (let k = 0; k < world.activeEnemyCount; k++) {
        const e = world.enemies[k]!;
        if (e.state !== 'alive' || (e.prismCageCd ?? 0) > 0) continue;
        if (pointInTriangle(e.x, e.y, a.x, a.y, b.x, b.y, c.x, c.y)) {
          e.prismCageCd = 0.36;
          e.fractureMarks = Math.min(16, (e.fractureMarks ?? 0) + 2);
          e.fractureTimer = 4;
          relayReq.target = e;
          relayReq.baseDamage = Math.max(8, Math.round(world.computedWeaponStats.damage * 0.95));
          relayReq.dirX = 0; relayReq.dirY = -1;
          relayReq.color = 0xe879f9;
          relayReq.procCoeff = 0.2;
          damage.applyDamage(world, relayReq);
          world.spawnParticleBurst(e.x, e.y, e.z + 24, 3, 0xe879f9, 30, 100, 1.4, 2.8, 0.1, 0.2, 20, 'shard', true);
        }
      }
    }
  }

  for (let i = 0; i < world.prismConduits.length; i++) {
    const c = world.prismConduits[i]!;
    if (!c.active) continue;
    c.life -= dt;
    const speedBoost = 1 + Math.min(3.5, c.storedCharges * 0.35);
    c.spin += dt * 5.2 * speedBoost;
    if (c.flashTimer > 0) c.flashTimer = Math.max(0, c.flashTimer - dt);
    if (c.relayFlashTimer > 0) c.relayFlashTimer = Math.max(0, c.relayFlashTimer - dt);
    if (c.procCooldown > 0) c.procCooldown = Math.max(0, c.procCooldown - dt);
    if (c.life <= 0) {
      c.active = false;
      // Overclock Capacitor expiry volley: dump all stored charges as rapid homing shards!
      if (capStacks > 0 && c.storedCharges > 0 && weapons) {
        const count = Math.min(14, c.storedCharges);
        const shardDmg = Math.max(10, Math.round(world.computedWeaponStats.damage * (1.05 + capStacks * 0.15)));
        for (let s = 0; s < count; s++) {
          weapons.spawnPrismShard(world, c.x, c.y, 44, -1, shardDmg, 0.3, 0x818cf8);
        }
        world.spawnRingParticle(c.x, c.y, 32, 16, 118, 0x818cf8, 0.34, true);
        world.events.push('conduit_relay', c.x, c.y, 44);
      } else {
        world.spawnRingParticle(c.x, c.y, 16, 48, 8, 0x22d3ee, 0.24, true);
      }
    }
  }
}

let conduitProcDepth = 0;

/**
 * Called when a status proc or crit triggers at (x, y). Any active Prism Conduit
 * containing that point absorbs the spark and fires a homing shard of Kyoka's
 * current ammo facet — OR arcs a blinding relay beam straight to another Conduit!
 */
export function triggerPrismConduitProc(
  world: World,
  x: number,
  y: number,
  z: number,
  sourceColor: number,
  baseDmg: number,
  damage: DamageSystem,
  weapons?: WeaponSystem | null,
): void {
  if (conduitProcDepth > 0) return;
  conduitProcDepth++;
  try {
    triggerPrismConduitProcInner(world, x, y, z, sourceColor, baseDmg, damage, weapons);
  } finally {
    conduitProcDepth--;
  }
}

function triggerPrismConduitProcInner(
  world: World,
  x: number,
  y: number,
  z: number,
  sourceColor: number,
  baseDmg: number,
  damage: DamageSystem,
  weapons?: WeaponSystem | null,
): void {
  const facet: 0 | 1 | 2 = isPrismWeapon(world.weaponBehavior)
    ? world.weaponBehavior.getFacet()
    : (world.player.prismFacet ?? 0);
  const facetColor = facet === 1 ? 0xd946ef : facet === 2 ? 0x818cf8 : 0x22d3ee;
  const tineRank = world.getSkillRank('pc_ab2_1');
  const twinRank = world.getSkillRank('pc_ab2_2a');
  const overchargeRank = world.getSkillRank('pc_ab2_2b');
  const capStacks = world.getMutationStacks('conduit_sustain');
  const splitStacks = world.getMutationStacks('conduit_prism_burst');

  for (let i = 0; i < world.prismConduits.length; i++) {
    const c = world.prismConduits[i]!;
    if (!c.active || c.procCooldown > 0) continue;
    const dx = x - c.x;
    const dy = y - c.y;
    if (dx * dx + dy * dy > c.radius * c.radius) continue;

    c.procCooldown = 0.22;
    c.flashTimer = 0.28;
    c.facet = facet;
    c.procCount++;
    if (capStacks > 0) {
      c.storedCharges = Math.min(14, c.storedCharges + 1);
    }

    world.spawnLightningBolt(x, y, z + 10, c.x, c.y, 44, sourceColor, 0.14);

    let partnerIdx = -1;
    for (let j = 0; j < world.prismConduits.length; j++) {
      if (j === i || !world.prismConduits[j]!.active) continue;
      partnerIdx = j;
      break;
    }

    const relayDmg = Math.max(8, Math.round(baseDmg * (1 + tineRank * 0.18 + twinRank * 0.3)));

    if (partnerIdx >= 0) {
      const p2 = world.prismConduits[partnerIdx]!;
      c.relayFlashTimer = 0.26;
      c.relayTargetIdx = partnerIdx;
      p2.flashTimer = Math.max(p2.flashTimer, 0.22);
      world.spawnLightningBolt(c.x, c.y, 46, p2.x, p2.y, 46, facetColor, 0.22);
      world.spawnLightningBolt(c.x, c.y, 42, p2.x, p2.y, 42, 0xffffff, 0.14);

      const bx = p2.x - c.x;
      const by = p2.y - c.y;
      const bLenSq = bx * bx + by * by || 1;
      const halfWidth = 26 * (1 + twinRank * 0.35);
      for (let k = 0; k < world.activeEnemyCount; k++) {
        const e = world.enemies[k]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        if (distToSegmentSq(e.x, e.y, c.x, c.y, p2.x, p2.y) <= (halfWidth + e.radius) ** 2) {
          relayReq.target = e;
          relayReq.baseDamage = relayDmg;
          relayReq.dirX = bx;
          relayReq.dirY = by;
          relayReq.procCoeff = 0.25;
          relayReq.color = facetColor;
          damage.applyDamage(world, relayReq);
          if (world.getSkillRank('pc_ab2_3') > 0) {
            e.fractureMarks = Math.min(12, (e.fractureMarks ?? 0) + 1);
            e.fractureTimer = 4;
          }
        }
      }
      void bLenSq;
    } else {
      const fireShard = (dmg: number) => {
        if (weapons) {
          weapons.spawnPrismShard(world, c.x, c.y, 46, -1, dmg, 0.3, facetColor);
          return;
        }
        const target = world.spatialHash.queryNearest(c.x, c.y, 420);
        if (!target) return;
        const proj = world.acquireProjectile();
        if (!proj) return;
        const ang = Math.atan2(target.y - c.y, target.x - c.x);
        proj.kind = 'arrow';
        proj.x = c.x; proj.y = c.y; proj.z = 46;
        proj.startX = c.x; proj.startY = c.y;
        proj.angle = ang; proj.baseAngle = ang;
        proj.speed = 1120;
        proj.vx = Math.cos(ang) * proj.speed;
        proj.vy = Math.sin(ang) * proj.speed;
        proj.scale = 0.9; proj.radius = 18; proj.collisionScale = 0.95;
        proj.trailInterval = 0.014; proj.arcWidth = 0.4;
        proj.damage = dmg;
        proj.critChance = world.computedWeaponStats.critChance;
        proj.critMultiplier = world.computedWeaponStats.critMultiplier;
        proj.knockbackXY = 95; proj.knockbackZ = 20;
        proj.pierceLeft = 1; proj.maxLife = 0.95; proj.life = 0.95;
        proj.color = facetColor; proj.coreColor = 0xffffff; proj.alpha = 1;
        proj.homing = true; proj.procCoeff = 0.25; proj.prismFacet = facet;
        proj.hitCount = 0; proj.trailCount = 0; proj.trailStart = 0; proj.trailTimer = 0;
      };
      fireShard(relayDmg);
      if (overchargeRank > 0 && Math.random() < 0.35 * overchargeRank) {
        fireShard(relayDmg * 0.85);
      }
    }

    // Facet Split mutation: every 5th proc refracts off nearest enemy like a mirror!
    if (splitStacks > 0 && c.procCount % 5 === 0) {
      const mirror = world.spatialHash.queryNearest(c.x, c.y, c.radius * 1.15);
      if (mirror && mirror.state === 'alive') {
        const targets = 2 + splitStacks;
        let hit = 0;
        world.spawnRingParticle(mirror.x, mirror.y, mirror.z + 24, 10, 88, 0xe879f9, 0.28, true);
        const cnt = world.spatialHash.queryRadius(mirror.x, mirror.y, 210, world.queryScratch);
        for (let m = 0; m < cnt && hit < targets; m++) {
          const t = world.queryScratch[m]!;
          if (t.state !== 'alive' || t.id === mirror.id) continue;
          hit++;
          t.fractureMarks = Math.min(16, (t.fractureMarks ?? 0) + 2);
          t.fractureTimer = 4;
          world.spawnLightningBolt(mirror.x, mirror.y, mirror.z + 24, t.x, t.y, t.z + 24, 0xe879f9, 0.22);
          relayReq.target = t;
          relayReq.baseDamage = relayDmg * (1.1 + splitStacks * 0.2);
          relayReq.dirX = t.x - mirror.x; relayReq.dirY = t.y - mirror.y;
          relayReq.color = 0xe879f9; relayReq.procCoeff = 0.25;
          damage.applyDamage(world, relayReq);
        }
      }
    }

    world.events.pushOnce('conduit_relay', c.x, c.y, 44);
    break;
  }
}

/** Triggers Melting Barrel puddle detonations when Kyoka vents with SPACE. */
export function detonateMoltenPuddles(world: World, damage: DamageSystem): void {
  let exploded = 0;
  for (let i = 0; i < world.moltenPuddles.length; i++) {
    const mp = world.moltenPuddles[i]!;
    if (!mp.active) continue;
    mp.active = false;
    exploded++;
    damage.dealRadialBurst(world, mp.x, mp.y, mp.radius * 1.45, mp.damage * 3.2, 0xd946ef, -1, 220, 140, true, 'ability');
    world.spawnRingParticle(mp.x, mp.y, 12, 14, mp.radius * 1.45, 0xd946ef, 0.3, true);
    world.spawnParticleBurst(mp.x, mp.y, 14, 12, 0xfef08a, 90, 260, 2, 4.5, 0.14, 0.32, 120, 'ember', true);
  }
  if (exploded > 0) {
    world.addShake(6.5, 0, -1);
    world.events.push('melting_detonate', world.player.x, world.player.y, 16, 0, 0, exploded, 0xd946ef);
  }
}

/** Ticks all alternate loadout world pools (wires, frost panes, airburst bombs, molten puddles, slag posts, rivet pins, wire anchor, bowling cradle). */
export function updateAltWorldEntities(
  world: World,
  dt: number,
  damage: DamageSystem,
  weapons: WeaponSystem,
): void {
  const p = world.player;
  if ((p.overStrokeCd ?? 0) > 0) p.overStrokeCd = Math.max(0, (p.overStrokeCd ?? 0) - dt);
  if ((p.triMarkTimer ?? 0) > 0) {
    p.triMarkTimer = Math.max(0, (p.triMarkTimer ?? 0) - dt);
    if (p.triMarkTimer === 0) { p.triMark0 = 0; p.triMark1 = 0; p.triMark2 = 0; }
  }

  // Update active Shuriken Crossing / Whiplash Reversal
  if (world.weapon.id === 'gale_shuriken') {
    updateWhiplashAndSlipknot(world, dt);
  }

  // Wire Anchor countdown / snap launch
  if ((p.wireAnchorTimer ?? 0) > 0) {
    p.wireAnchorTimer = Math.max(0, (p.wireAnchorTimer ?? 0) - dt);
    if (p.wireAnchorTimer === 0 && (p.wireAnchorTargetId ?? 0) > 0) {
      snapWireAnchor(world, damage);
    }
  }

  // Tick altWires (Slipknot Saw, Tripwire Briar, Rocket Drift Scorch, Snap visuals)
  for (let i = 0; i < world.altWires.length; i++) {
    const w = world.altWires[i]!;
    if (!w.active) continue;
    w.life -= dt;
    if (w.life <= 0) { w.active = false; continue; }
    if (w.kind === 'snap' || w.damage <= 0) continue;
    w.tickTimer -= dt;
    if (w.tickTimer > 0) continue;
    w.tickTimer = w.tickInterval;
    for (let k = 0; k < world.activeEnemyCount; k++) {
      const e = world.enemies[k]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      if (distToSegmentSq(e.x, e.y, w.x1, w.y1, w.x2, w.y2) <= (w.width + e.radius) ** 2) {
        wireReq.target = e;
        wireReq.baseDamage = w.damage;
        wireReq.dirX = w.x2 - w.x1;
        wireReq.dirY = w.y2 - w.y1;
        wireReq.color = w.color;
        wireReq.knockbackXY = w.kind === 'briar' ? 140 : 60;
        wireReq.knockbackZ = w.kind === 'scorch' ? 175 : 30;
        wireReq.procCoeff = 0.25;
        damage.applyDamage(world, wireReq);
        if (w.kind === 'briar') applySlowEffect(e, 1.2, 0.55);
        if (w.kind === 'scorch') applyBurnStack(e, Math.max(8, w.damage * 0.6), 2.2);
      }
    }
  }

  // Tick frostPanes (shoot-through shatter into piercing ice splinters!)
  for (let i = 0; i < world.frostPanes.length; i++) {
    const fp = world.frostPanes[i]!;
    if (!fp.active) continue;
    fp.life -= dt;
    if (fp.life <= 0 || fp.shattered) { fp.active = false; continue; }
    const cos = Math.cos(fp.angle);
    const sin = Math.sin(fp.angle);
    const px = -sin * fp.halfWidth;
    const py = cos * fp.halfWidth;
    for (let k = 0; k < world.activeProjectileCount; k++) {
      const proj = world.projectiles[k]!;
      if (proj.isAbility || proj.isEcho || proj.isShuriken && proj.shurikenOrbitTimer) continue;
      if ((proj.shurikenPaneMask ?? 0) & (1 << i)) continue;
      if (distToSegmentSq(proj.x, proj.y, fp.x - px, fp.y - py, fp.x + px, fp.y + py) <= 22 * 22) {
        fp.shattered = true;
        fp.active = false;
        world.spawnRingParticle(fp.x, fp.y, 24, 10, 92, 0x67e8f9, 0.28, true);
        world.spawnParticleBurst(fp.x, fp.y, 24, 18, 0xa5f3fc, 110, 320, 2, 5, 0.16, 0.34, 80, 'shard', true);
        world.events.push('frost_pane_shatter', fp.x, fp.y, 24, cos, sin, 1, 0x67e8f9);
        for (let s = -2; s <= 2; s++) {
          const ang = fp.angle + s * 0.14;
          const sp = weapons.fireWeaponProjectile(world, fp.x, fp.y, 24, ang, s + 2, false, true, {
            damage: fp.damage,
            area: 0.9,
            radius: 18,
            speed: 1180,
            life: 0.56,
            knockbackXY: 160,
            knockbackZ: 45,
            pierce: 3,
            critChance: world.computedWeaponStats.critChance + 0.15,
            critMultiplier: world.computedWeaponStats.critMultiplier,
            procCoeff: 0.4,
            color: 0x67e8f9,
            coreColor: 0xffffff,
          });
          if (sp) sp.shurikenPaneMask = 1 << i;
        }
        const cnt = world.spatialHash.queryRadius(fp.x + cos * 90, fp.y + sin * 90, 140, world.queryScratch);
        for (let m = 0; m < cnt; m++) {
          const e = world.queryScratch[m]!;
          if (e.state === 'alive') applySlowEffect(e, 2.5, 0.5);
        }
        break;
      }
    }
  }

  // Tick airburstBombs (falling magma canisters that bounce once & erupt!)
  for (let i = 0; i < world.airburstBombs.length; i++) {
    const b = world.airburstBombs[i]!;
    if (!b.active) continue;
    b.timer -= dt;
    b.vz -= 680 * dt;
    b.z += b.vz * dt;
    if (b.z <= 8 && b.vz < 0) {
      b.z = 8;
      if (!b.bounced) {
        b.bounced = true;
        b.vz = 210;
        world.spawnRingParticle(b.x, b.y, 8, 8, 36, 0xff7a18, 0.16, true);
      } else {
        b.vz = 0;
      }
    }
    if (b.timer <= 0) {
      b.active = false;
      damage.dealRadialBurst(world, b.x, b.y, b.radius, b.damage, 0xff7a18, -1, 180, 220, true, 'ability');
      world.spawnRingParticle(b.x, b.y, 12, 10, b.radius, 0xff7a18, 0.28, true);
      world.spawnParticleBurst(b.x, b.y, 14, 12, 0xfef08a, 80, 260, 2, 4.8, 0.14, 0.3, 180, 'ember', true);
      world.events.pushOnce('airburst_pop', b.x, b.y, 14);
    }
  }

  // Tick moltenPuddles (Melting Barrel)
  for (let i = 0; i < world.moltenPuddles.length; i++) {
    const mp = world.moltenPuddles[i]!;
    if (!mp.active) continue;
    mp.life -= dt;
    if (mp.life <= 0) { mp.active = false; continue; }
    mp.tickTimer -= dt;
    if (mp.tickTimer > 0) continue;
    mp.tickTimer = 0.45;
    const cnt = world.spatialHash.queryRadius(mp.x, mp.y, mp.radius, world.queryScratch);
    for (let k = 0; k < cnt; k++) {
      const e = world.queryScratch[k]!;
      if (e.state !== 'alive') continue;
      e.fractureMarks = Math.min(16, (e.fractureMarks ?? 0) + 1);
      e.fractureTimer = 4;
      applyBurnStack(e, Math.max(8, mp.damage * 0.7), 2.0);
    }
  }

  // Tick slagPosts (block enemy shots & serve as wall-slam surfaces for bowled enemies!)
  for (let i = 0; i < world.slagPosts.length; i++) {
    const sp = world.slagPosts[i]!;
    if (!sp.active) continue;
    sp.life -= dt;
    if (sp.life <= 0 || sp.hp <= 0) {
      sp.active = false;
      world.spawnParticleBurst(sp.x, sp.y, 20, 10, 0xff7a18, 60, 190, 2, 4.5, 0.14, 0.3, 160, 'ember', true);
      continue;
    }
    let ei = 0;
    while (ei < world.activeEnemyProjectileCount) {
      const ep = world.enemyProjectiles[ei]!;
      if (Math.hypot(ep.x - sp.x, ep.y - sp.y) <= sp.radius + ep.radius) {
        sp.hp--;
        world.spawnParticleBurst(ep.x, ep.y, ep.z, 6, 0xffd166, 50, 170, 1.8, 3.6, 0.1, 0.22, 120, 'spark', true);
        world.releaseEnemyProjectile(ei);
        continue;
      }
      ei++;
    }
  }

  // Enemy updates: Rivet Gun pin & Newton's Cradle momentum transfer bowling & Slag Post slams!
  const cradleStacks = world.getMutationStacks('piston_chain');
  const rivetStacks = world.getMutationStacks('thermite_spike');
  for (let i = 0; i < world.activeEnemyCount; i++) {
    const e = world.enemies[i]!;
    if (e.state !== 'alive') continue;
    if ((e.prismCageCd ?? 0) > 0) e.prismCageCd = Math.max(0, (e.prismCageCd ?? 0) - dt);
    if ((e.cradleCd ?? 0) > 0) e.cradleCd = Math.max(0, (e.cradleCd ?? 0) - dt);

    if ((e.rivetTimer ?? 0) > 0) {
      e.rivetTimer = Math.max(0, (e.rivetTimer ?? 0) - dt);
      e.x = e.rivetX ?? e.x;
      e.y = e.rivetY ?? e.y;
      e.vx = 0; e.vy = 0;
    }

    if (world.weapon.id !== 'furnace_pilebunker' && !cradleStacks && !rivetStacks) continue;
    const speed = Math.hypot(e.vx, e.vy);
    if (speed > 260 && (e.maulFlight ?? 0) > 0) {
      // Slag Post wall-slam check
      for (let s = 0; s < world.slagPosts.length; s++) {
        const sp = world.slagPosts[s]!;
        if (!sp.active || (e.cradleCd ?? 0) > 0) continue;
        if (Math.hypot(e.x - sp.x, e.y - sp.y) <= e.radius + sp.radius) {
          e.cradleCd = 0.25;
          sp.hp--;
          wireReq.target = e;
          wireReq.baseDamage = world.computedWeaponStats.damage * 1.4;
          wireReq.dirX = -e.vx; wireReq.dirY = -e.vy;
          wireReq.color = 0xffd166;
          damage.applyDamage(world, wireReq);
          world.spawnRingParticle(sp.x, sp.y, 20, 8, 56, 0xffd166, 0.22, true);
        }
      }

      // Newton's Cradle & Rivet Gun enemy-to-enemy collision!
      if ((e.cradleCd ?? 0) <= 0) {
        const hit = findNearestOtherEnemy(world, e.x, e.y, e.radius + 26, e.id);
        if (hit && hit.state === 'alive' && (hit.cradleCd ?? 0) <= 0) {
          if ((hit.rivetTimer ?? 0) > 0 && rivetStacks > 0) {
            // Slam into riveted enemy acting as a mini-pillar!
            e.cradleCd = 0.24;
            const slamDmg = world.computedWeaponStats.damage * (1.2 + rivetStacks * 0.2);
            wireReq.target = e; wireReq.baseDamage = slamDmg; wireReq.color = 0xef4444;
            damage.applyDamage(world, wireReq);
            wireReq.target = hit; wireReq.baseDamage = slamDmg; wireReq.color = 0xef4444;
            damage.applyDamage(world, wireReq);
            world.spawnRingParticle(hit.x, hit.y, 22, 10, 68, 0xef4444, 0.24, true);
            world.addShake(5.5, 0, -1);
            world.events.pushOnce('cradle_clack', hit.x, hit.y, 22);
          } else if (cradleStacks > 0 && (e.cradleChain ?? 0) < 5) {
            // Transfer momentum: first enemy stops dead, rear enemy rockets forward at 1.4x speed!
            const boost = 1.4 + (cradleStacks - 1) * 0.15;
            const dirX = e.vx / speed;
            const dirY = e.vy / speed;
            hit.vx = dirX * Math.min(1250, speed * boost);
            hit.vy = dirY * Math.min(1250, speed * boost);
            hit.vz = Math.max(hit.vz, 120);
            hit.maulFlight = 0.6;
            hit.cradleChain = (e.cradleChain ?? 0) + 1;
            hit.cradleCd = 0.08;
            e.vx *= 0.05;
            e.vy *= 0.05;
            e.maulFlight = 0;
            e.cradleCd = 0.25;
            wireReq.target = hit;
            wireReq.baseDamage = world.computedWeaponStats.damage * (1.1 + cradleStacks * 0.15);
            wireReq.dirX = dirX; wireReq.dirY = dirY;
            wireReq.color = 0xfef08a;
            damage.applyDamage(world, wireReq);
            world.spawnRingParticle(hit.x, hit.y, 20, 8, 52, 0xfef08a, 0.2, true);
            world.addShake(4.2, dirX, dirY);
            world.events.pushOnce('cradle_clack', hit.x, hit.y, 20);
          }
        }
      }
    }
  }
}

/** Wire Anchor snap-reel burst (also callable early on SPACE recast!). */
export function snapWireAnchor(
  world: World,
  damage: DamageSystem | null,
  burstFn?: (x: number, y: number, r: number, dmg: number, color: number, excludeId: number, kbXY: number, kbZ: number) => void,
): boolean {
  const p = world.player;
  const tid = p.wireAnchorTargetId ?? 0;
  if (tid <= 0) return false;
  p.wireAnchorTargetId = 0;
  p.wireAnchorTimer = 0;
  let target: Enemy | null = null;
  for (let i = 0; i < world.activeEnemyCount; i++) {
    const e = world.enemies[i]!;
    if (e.state === 'alive' && e.id === tid) { target = e; break; }
  }
  if (!target) return false;
  target.wireAnchorTimer = 0;
  const stacks = Math.max(1, world.getMutationStacks('wire_anchor'));
  const dmg = world.computedWeaponStats.damage * (2.6 + stacks * 0.65);
  world.spawnLightningBolt(p.x, p.y, 24, target.x, target.y, target.z + 24, 0x6ee7b7, 0.22);
  world.spawnRingParticle(target.x, target.y, target.z + 20, 12, 92, 0x2dd4bf, 0.28, true);
  world.addShake(6, 0, -1);
  world.addHitStop(0.03);
  if (burstFn) {
    burstFn(target.x, target.y, 92, dmg, 0x2dd4bf, -1, 200, 320);
  } else if (damage) {
    damage.dealRadialBurst(world, target.x, target.y, 92, dmg, 0x2dd4bf, -1, 200, 320, true, 'ability');
  }
  world.events.push('wire_anchor_snap', target.x, target.y, target.z + 20, 0, 0, stacks, 0x2dd4bf);
  return true;
}

/** Prism Cage triangle bounce check: returns true if the projectile bounced inside the triangle! */
export function tryPrismCageBounce(world: World, proj: Projectile): boolean {
  if (!world.hasSkill('pc_ab2_key') || (proj.shurikenTriangleBounces ?? 0) >= 2) return false;
  let i0 = -1, i1 = -1, i2 = -1;
  for (let i = 0; i < world.prismConduits.length; i++) {
    if (!world.prismConduits[i]!.active) continue;
    if (i0 < 0) i0 = i;
    else if (i1 < 0) i1 = i;
    else { i2 = i; break; }
  }
  if (i2 < 0) return false;
  const a = world.prismConduits[i0!]!;
  const b = world.prismConduits[i1!]!;
  const c = world.prismConduits[i2!]!;
  const inside = pointInTriangle(proj.x, proj.y, a.x, a.y, b.x, b.y, c.x, c.y);
  if (!inside) return false;
  // Reflect once off triangle edge when close to leaving
  const nearEdge =
    distToSegmentSq(proj.x, proj.y, a.x, a.y, b.x, b.y) < 34 * 34 ||
    distToSegmentSq(proj.x, proj.y, b.x, b.y, c.x, c.y) < 34 * 34 ||
    distToSegmentSq(proj.x, proj.y, c.x, c.y, a.x, a.y) < 34 * 34;
  if (!nearEdge) return false;
  const cx = (a.x + b.x + c.x) / 3;
  const cy = (a.y + b.y + c.y) / 3;
  const ang = Math.atan2(cy - proj.y, cx - proj.x) + (Math.random() - 0.5) * 0.45;
  proj.angle = ang;
  proj.vx = Math.cos(ang) * proj.speed;
  proj.vy = Math.sin(ang) * proj.speed;
  proj.shurikenTriangleBounces = (proj.shurikenTriangleBounces ?? 0) + 1;
  proj.life = Math.max(proj.life, 0.36);
  proj.damage *= 1.15;
  world.spawnRingParticle(proj.x, proj.y, proj.z, 6, 26, 0xe879f9, 0.16, true);
  return true;
}
