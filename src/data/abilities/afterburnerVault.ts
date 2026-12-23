import { applyBurnStack } from '../../engine/combat/StatusEffectSystem';
import { damagePillar } from '../../engine/PhysicsSystem';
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

    if (igniteRank > 0) {
      const launchR = 115 + igniteRank * 22;
      dealRadialBurst(p.x, p.y, launchR, stats.damage * (0.9 * igniteRank), 0xff7a18, -1, 240, 120);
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
  },
  onDashTick(ctx, x, y) {
    const { world: w } = ctx;
    const p = w.player;
    w.spawnParticleBurst(x, y, Math.max(8, p.z - 6), 3, 0xff8c24, 30, 120, 2, 5, 0.14, 0.28, 320, 'ember', true);
    w.spawnParticleBurst(x, y, Math.max(8, p.z - 2), 2, 0xfef08a, 15, 70, 1.4, 3, 0.1, 0.2, 260, 'spark', true);

    const rainStacks = w.getMutationStacks('vault_ember_rain');
    if (rainStacks > 0 && Math.random() < 0.45) {
      const cnt = w.spatialHash.queryRadius(x, y, 68, w.queryScratch);
      for (let i = 0; i < cnt; i++) {
        const e = w.queryScratch[i]!;
        if (e.state !== 'alive') continue;
        applyBurnStack(e, 10 + rainStacks * 8, 2.5);
      }
      w.spawnDecal(x, y, 28, 0x7c2d12, 'scorch', 2.2, 0.42);
    }
  },
  onDashEnd({ world: w, stats, dealRadialBurst }, x, y) {
    const p = w.player;
    p.vaultActive = false;
    p.vaultTimer = 0;

    const rimRank = w.getSkillRank('av_ab1_2a');
    const platingRank = w.getSkillRank('av_ab1_2b');
    const shockPopStacks = w.getMutationStacks('vault_shock_pop');
    const bunkerSlamStacks = w.getMutationStacks('vault_bunker_slam');
    const isOrbital = w.hasSkill('av_ab1_key');

    const radius = 175 * (1 + rimRank * 0.22);
    const dmg = stats.damage * (2.6 + rimRank * 0.65);
    const shieldPerHit = 8 + platingRank * 5;

    const cnt = w.spatialHash.queryRadius(x, y, radius, w.queryScratch);
    let hits = 0;
    for (let i = 0; i < cnt; i++) {
      const e = w.queryScratch[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      hits++;
      if (shockPopStacks > 0) {
        e.hangTimeArmed = true;
        e.hangTimeDuration = 0.55 + shockPopStacks * 0.2;
      }
    }

    dealRadialBurst(x, y, radius, dmg, 0xff7a18, -1, 340, 380 + shockPopStacks * 90);

    for (let i = 0; i < w.pillars.length; i++) {
      const pil = w.pillars[i]!;
      if (pil.destroyed) continue;
      const d = Math.hypot(pil.x - x, pil.y - y);
      if (d <= radius + pil.radius) {
        damagePillar(w, pil, dmg * 0.9, (pil.x - x) / Math.max(1, d), (pil.y - y) / Math.max(1, d));
      }
    }

    if (hits > 0) {
      const gained = Math.min(60 + platingRank * 20, hits * shieldPerHit);
      const maxCap = Math.max(p.shieldMax, 40 + platingRank * 15);
      p.shieldMax = maxCap;
      p.shieldHp = Math.min(maxCap + 25, p.shieldHp + gained);
      p.momentum = Math.min(1, p.momentum + Math.min(0.65, hits * 0.1));
    }

    if (isOrbital && hits >= 4) {
      dealRadialBurst(x, y, radius * 1.25, dmg * 0.65, 0xfef08a, -1, 220, 260, false);
      const ab0 = p.abilities[0];
      if (ab0.charges < ab0.maxCharges) ab0.cooldownLeft *= 0.6;
    }

    if (bunkerSlamStacks > 0) p.weaponCooldownTimer = 0;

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
