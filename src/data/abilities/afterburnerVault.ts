import { applyBurnStack } from '../../engine/combat/StatusEffectSystem';
import { damagePillar } from '../../engine/physics/WorldObstacles';
import type { AbilityBehavior } from './types';

const VAULT_DURATION = 0.82;
const VAULT_PEAK_Z = 185;

export const afterburnerVaultBehavior: AbilityBehavior = {
  id: 'afterburner_vault',
  canCast: (w) => w.player.dashTimer <= 0,
  onCast({ world: w, params, stats, dealRadialBurst }) {
    const p = w.player;
    const vectorRank = w.getSkillRank('av_ab1_1');
    const igniteRank = w.getSkillRank('av_ab1_3');
    const grabStacks = w.getMutationStacks('meteor_grab');

    const moving = Math.hypot(p.vx, p.vy) > 25;
    const dx = moving ? p.vx : p.facingX;
    const dy = moving ? p.vy : p.facingY;
    const len = Math.hypot(dx, dy) || 1;
    p.dashDirX = dx / len;
    p.dashDirY = dy / len;
    p.dashDuration = VAULT_DURATION;
    p.dashTimer = VAULT_DURATION;
    p.dashSpeed = (340 + vectorRank * 52) * params.dashDistanceMult;
    p.dashKind = 'afterburner_vault';
    p.dashSlot = 0;
    p.dashArcHeight = VAULT_PEAK_Z;
    p.dashTrailTimer = 0;
    p.invulnTimer = Math.max(p.invulnTimer, VAULT_DURATION + 0.14);
    p.vaultActive = true;
    p.vaultDuration = VAULT_DURATION;
    p.vaultTimer = VAULT_DURATION;
    p.vaultBombTimer = 0.14;
    p.vaultIsSkipBounce = false;
    p.vaultGrabId = 0;

    // Meteor Grab: scoop up the closest enemy standing at Raigo's feet!
    if (grabStacks > 0) {
      const target = w.spatialHash.queryNearest(p.x, p.y, 125);
      if (target && target.state === 'alive') {
        p.vaultGrabId = target.id;
        w.spawnRingParticle(target.x, target.y, 18, 8, 54, 0xffd166, 0.24, true);
      }
    }

    if (igniteRank > 0) {
      const launchR = 115 + igniteRank * 22;
      dealRadialBurst(p.x, p.y, launchR, stats.damage * (0.9 * igniteRank), 0xff7a18, -1, 200 + 40 * igniteRank, 80 + 40 * igniteRank);
      w.spawnDecal(p.x, p.y, launchR * 0.65, 0x27120a, 'scorch', 4.5, 0.48);
      w.spawnParticleBurst(p.x, p.y, 18, 16, 0xffd166, 90, 260, 2.2, 5.2, 0.18, 0.42, -160, 'ember', true);
      const cnt = w.spatialHash.queryRadius(p.x, p.y, launchR, w.queryScratch);
      for (let i = 0; i < cnt; i++) {
        const e = w.queryScratch[i]!;
        if (e.state === 'alive') applyBurnStack(e, 14 * igniteRank, 3.0);
      }
    }

    w.spawnRingParticle(p.x, p.y, 12, 16, 118, 0xff7a18, 0.34, true);
    w.spawnRingParticle(p.x, p.y, 18, 10, 82, 0xfef08a, 0.24, true);
    w.spawnParticleBurst(p.x, p.y, 14, 18, 0xff8c24, 90, 290, 2.5, 6, 0.16, 0.36, 140, 'ember', true);
    w.addShake(6, 0, -1);
    w.events.push('afterburner_launch', p.x, p.y, 16, p.dashDirX, p.dashDirY, 1, 0xff7a18);
  },
  onDashMove(w, mx, my, dt) {
    const p = w.player;
    const vectorRank = w.getSkillRank('av_ab1_1');
    const maxSteer = 410 + vectorRank * 62;
    const mag = Math.hypot(mx, my);
    if (mag > 0.05) {
      const nx = mx / mag;
      const ny = my / mag;
      const blend = 1 - Math.exp(-8.5 * dt);
      const vx = p.dashDirX * p.dashSpeed + (nx * maxSteer - p.dashDirX * p.dashSpeed) * blend;
      const vy = p.dashDirY * p.dashSpeed + (ny * maxSteer - p.dashDirY * p.dashSpeed) * blend;
      const spd = Math.hypot(vx, vy);
      p.dashSpeed = spd;
      if (spd > 1) {
        p.dashDirX = vx / spd;
        p.dashDirY = vy / spd;
        p.facingX = p.dashDirX;
        p.facingY = p.dashDirY;
        p.facingAngle = Math.atan2(p.dashDirY, p.dashDirX);
      }
    } else {
      p.dashSpeed *= Math.exp(-2.8 * dt);
    }
    p.vaultTimer = p.dashTimer;
    p.vaultTargetX = p.x + p.dashDirX * p.dashSpeed * p.dashTimer * 0.6;
    p.vaultTargetY = p.y + p.dashDirY * p.dashSpeed * p.dashTimer * 0.6;

    // Carry grabbed Meteor Grab enemy sky-high beneath Raigo!
    if ((p.vaultGrabId ?? 0) > 0) {
      for (let i = 0; i < w.activeEnemyCount; i++) {
        const e = w.enemies[i]!;
        if (e.state === 'alive' && e.id === p.vaultGrabId) {
          e.x = p.x;
          e.y = p.y;
          e.z = Math.max(0, p.z - 26);
          e.vx = 0;
          e.vy = 0;
          e.vz = 0;
          break;
        }
      }
    }
  },
  onDashTick(ctx, x, y) {
    const { world: w, stats } = ctx;
    const p = w.player;
    w.spawnParticleBurst(x, y, Math.max(8, p.z - 6), 3, 0xff8c24, 30, 120, 2, 5, 0.14, 0.28, 320, 'ember', true);
    w.spawnParticleBurst(x, y, Math.max(8, p.z - 2), 2, 0xfef08a, 15, 70, 1.4, 3, 0.1, 0.2, 260, 'spark', true);
    const vectorRank = w.getSkillRank('av_ab1_1');
    if (vectorRank > 0 && Math.random() < 0.25 + vectorRank * 0.15) {
      w.spawnRingParticle(x, y, Math.max(10, p.z - 8), 8, 36, 0xfb923c, 0.18, true);
    }

    // Airburst Bomblets (vault_ember_rain): drop ticking magma canisters beneath Raigo's shadow!
    const rainStacks = w.getMutationStacks('vault_ember_rain');
    if (rainStacks > 0) {
      p.vaultBombTimer = (p.vaultBombTimer ?? 0) - 0.04;
      if (p.vaultBombTimer <= 0) {
        p.vaultBombTimer = 0.22;
        w.spawnAirburstBomb(
          x,
          y,
          p.z,
          92,
          stats.damage * (1.2 + rainStacks * 0.24),
          Math.max(0.45, p.dashTimer + 0.35),
        );
      }
    }
  },
  onDashEnd({ world: w, stats, dealRadialBurst }, x, y) {
    const p = w.player;
    const wasSkipBounce = !!p.vaultIsSkipBounce;
    p.vaultActive = false;
    p.vaultTimer = 0;
    p.vaultIsSkipBounce = false;

    const vectorRank = w.getSkillRank('av_ab1_1');
    const rimRank = w.getSkillRank('av_ab1_2a');
    const rampartRank = w.getSkillRank('av_ab1_2b');
    const igniteRank = w.getSkillRank('av_ab1_3');
    const grabStacks = w.getMutationStacks('meteor_grab');
    const pistonDropStacks = w.getMutationStacks('vault_bunker_slam');
    const isSkipStone = w.hasSkill('av_ab1_key');

    if (vectorRank > 0) {
      p.slipstreamTimer = Math.max(p.slipstreamTimer, 1.1 + vectorRank * 0.25);
      p.slipstreamPower = Math.max(p.slipstreamPower ?? 1, 1.15 + vectorRank * 0.06);
    }

    // Resolve Meteor Grab warhead bonus!
    let warheadBonus = 0;
    let warheadScale = 1;
    if ((p.vaultGrabId ?? 0) > 0 && grabStacks > 0) {
      const gid = p.vaultGrabId;
      p.vaultGrabId = 0;
      for (let i = 0; i < w.activeEnemyCount; i++) {
        const e = w.enemies[i]!;
        if (e.state === 'alive' && e.id === gid) {
          warheadBonus = Math.min(stats.damage * 4.5, e.maxHp * (0.28 + grabStacks * 0.2));
          warheadScale = 1.32;
          break;
        }
      }
    }

    const radius = 175 * (1 + rimRank * 0.22) * warheadScale * (wasSkipBounce ? 1.25 : 1);
    const dmg = (stats.damage * (2.6 + rimRank * 0.65) + warheadBonus) * (wasSkipBounce ? 1.5 : 1);
    const shieldPerHit = 8 + rampartRank * 5;

    const cnt = w.spatialHash.queryRadius(x, y, radius, w.queryScratch);
    let hits = 0;
    let burningHits = 0;
    for (let i = 0; i < cnt; i++) {
      const e = w.queryScratch[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      hits++;
      if (igniteRank > 0 && e.burnTimer > 0) burningHits++;
    }

    dealRadialBurst(
      x,
      y,
      radius,
      dmg + (igniteRank > 0 ? burningHits * stats.damage * 0.25 * igniteRank : 0),
      warheadBonus > 0 || wasSkipBounce ? 0xfef08a : 0xff7a18,
      -1,
      340,
      380,
    );

    // Crater Rim (av_ab1_2a): queue a delayed outer molten aftershock eruption!
    if (rimRank > 0) {
      p.craterAftershockTimer = 0.28;
      p.craterAftershockX = x;
      p.craterAftershockY = y;
      p.craterAftershockRadius = radius * (1.1 + 0.08 * rimRank);
      p.craterAftershockDamage = stats.damage * (1.1 + rimRank * 0.45);
    }

    for (let i = 0; i < w.pillars.length; i++) {
      const pil = w.pillars[i]!;
      if (pil.destroyed) continue;
      const d = Math.hypot(pil.x - x, pil.y - y);
      if (d <= radius + pil.radius) {
        damagePillar(w, pil, dmg * 0.9, (pil.x - x) / Math.max(1, d), (pil.y - y) / Math.max(1, d));
      }
    }

    if (hits > 0) {
      const gained = Math.min(60 + rampartRank * 20, hits * shieldPerHit);
      const maxCap = Math.max(p.shieldMax, 40 + rampartRank * 15);
      p.shieldMax = maxCap;
      p.shieldHp = Math.min(maxCap + 25, p.shieldHp + gained);
      p.momentum = Math.min(1, p.momentum + Math.min(0.65, hits * 0.1));
    }

    // Slag Rampart (av_ab1_2b): spawn curved molten slag posts behind the crater rim!
    if (rampartRank > 0) {
      const postCount = 2 + rampartRank;
      const baseA = Math.atan2(p.dashDirY, p.dashDirX) + Math.PI;
      for (let k = 0; k < postCount; k++) {
        const u = postCount > 1 ? k / (postCount - 1) - 0.5 : 0;
        const a = baseA + u * 1.45;
        w.spawnSlagPost(x + Math.cos(a) * (radius * 0.58), y + Math.sin(a) * (radius * 0.58), 24, 5.5 + rampartRank, 2 + 2 * rampartRank);
      }
    }

    // Piston Drop (vault_bunker_slam): reset weapon timing & auto-fire directional shock strike!
    if (pistonDropStacks > 0) {
      p.weaponCooldownTimer = 0;
      const dirX = Math.cos(p.facingAngle);
      const dirY = Math.sin(p.facingAngle);
      dealRadialBurst(
        x + dirX * 95,
        y + dirY * 95,
        130,
        stats.damage * (1.8 + pistonDropStacks * 0.45),
        0xfef08a,
        -1,
        680,
        170,
      );
      w.spawnSlashLine(x, y, 22, p.facingAngle, 165, 0xfef08a, 0.22);
    }

    // Skip-Stone Bounce (av_ab1_key): rebound into a 2nd steerable hop, clear shots & refund 40% wait time!
    if (isSkipStone && !wasSkipBounce && hits >= 4) {
      const ab0 = p.abilities[0];
      if (ab0.charges < ab0.maxCharges) ab0.cooldownLeft *= 0.6;
      let ei = 0;
      while (ei < w.activeEnemyProjectileCount) {
        const ep = w.enemyProjectiles[ei]!;
        if (Math.hypot(ep.x - x, ep.y - y) <= radius * 0.9) {
          w.spawnParticleBurst(ep.x, ep.y, ep.z, 4, 0xfef08a, 50, 160, 1.5, 3, 0.1, 0.2, 40, 'spark', true);
          w.releaseEnemyProjectile(ei);
          continue;
        }
        ei++;
      }
      p.vaultIsSkipBounce = true;
      p.vaultActive = true;
      p.dashDuration = 0.48;
      p.dashTimer = 0.48;
      p.vaultDuration = 0.48;
      p.vaultTimer = 0.48;
      p.dashArcHeight = 105;
      p.dashSpeed = 420;
      p.dashKind = 'afterburner_vault';
      p.invulnTimer = Math.max(p.invulnTimer, 0.6);
      w.spawnRingParticle(x, y, 16, 18, 128, 0xfef08a, 0.3, true);
      w.events.push('skip_stone_bounce', x, y, 18, p.dashDirX, p.dashDirY, 1, 0xfef08a);
    }

    w.spawnDecal(x, y, radius * 0.68, 0x27120a, 'scorch', 6.5, 0.55);
    w.spawnRingParticle(x, y, 8, 20, radius * 1.08, 0xff7a18, 0.36, true);
    w.spawnRingParticle(x, y, 12, 14, radius * 0.72, 0xfef08a, 0.26, true);
    w.spawnParticleBurst(x, y, 14, 24, 0xffa94d, 110, 380, 2.5, 6, 0.18, 0.44, 340, 'ember', true);
    w.addHitStop(hits > 0 ? 0.055 : 0.03);
    w.addShake(hits > 0 ? 12 : 7, 0, 1);
    w.addScreenFlash(0xff7a18, 0.18);
    w.events.push('afterburner_slam', x, y, 14, 0, 0, hits, 0xff7a18);
  },
};
