import { getEnemyArchetype } from '../enemies';
import type { DamageRequest } from '../types';
import { damagePillar } from '../../engine/physics/WorldObstacles';
import { createDamageRequest } from '../../engine/combat/DamagePolicies';
import { isForgeWeapon } from '../weaponBehavior';
import type { AbilityBehavior } from './types';

// Reusable DamageRequests for Jet Ram (zero per-enemy heap allocations).
const ramBumpReq: DamageRequest = createDamageRequest('ability', {
  source: 'ability',
  target: null!,
  baseDamage: 0,
  dirX: 0,
  dirY: 0,
  knockbackXY: 510,
  knockbackZ: 170,
  color: 0xff7a18,
});

const ramEndReq: DamageRequest = createDamageRequest('ability', {
  source: 'ability',
  target: null!,
  baseDamage: 0,
  dirX: 0,
  dirY: 0,
  knockbackXY: 0,
  knockbackZ: 0,
  color: 0xffce68,
});

export const jetRam: AbilityBehavior = {
  id: 'jet_ram',
  canCast: (w) => w.player.dashTimer <= 0 && isForgeWeapon(w.weaponBehavior),
  onCast({ world: w, params }) {
    if (!isForgeWeapon(w.weaponBehavior)) return;
    const m = w.weaponBehavior;
    const p = w.player;
    const moving = Math.hypot(p.vx, p.vy) > 25;
    const angle = moving ? Math.atan2(p.vy, p.vx) : p.facingAngle;

    // Rocket Harpoon: launch the hammer forward unmanned instead of dashing Raigo!
    const harpoon = w.getMutationStacks('rocket_harpoon');
    if (harpoon) {
      m.launchHarpoon(w, angle, harpoon);
      w.addShake(5.5, Math.cos(angle), Math.sin(angle));
      return;
    }

    m.beginRam(w, w.hasSkill('r_ab1_key'));
    p.attackPoseTimer = 0;
    const tether = w.getMutationStacks('tether_tow');
    if (tether) {
      m.beginTetherTow(w, angle, tether);
    }
    p.dashDirX = Math.cos(angle);
    p.dashDirY = Math.sin(angle);
    p.dashKind = 'jet_ram';
    p.dashSlot = 0;
    p.dashDuration = p.dashTimer = tether ? Math.min(1.6, 0.85 + 0.08 * (tether - 1)) : params.dashDuration;
    p.dashTrailTimer = 0;
    p.dashSpeed = 0;
    if (!tether) w.events.push('jet_ram', p.x, p.y, 16);
    w.addShake(4, p.dashDirX, p.dashDirY);
  },
  onDashMove(w, mx, my, dt) {
    const p = w.player, m = w.weaponBehavior;
    if (!isForgeWeapon(m)) return;
    const elapsed = p.dashDuration - p.dashTimer;
    const anchor = m.getTetherAnchor();
    if (anchor.active) {
      // Tether Tow: whip Raigo in a blazing circular arc around the anchor point!
      const rx = p.x - anchor.x;
      const ry = p.y - anchor.y;
      const d = Math.hypot(rx, ry) || 1;
      const radialX = rx / d;
      const radialY = ry / d;
      const tanX = -radialY * anchor.sign;
      const tanY = radialX * anchor.sign;
      const towRank = Math.max(1, w.getMutationStacks('tether_tow'));
      const speed = 560 + 65 * (towRank - 1);
      const radialPull = (anchor.radius - d) * 3.2;
      const vx = tanX * speed + radialX * radialPull;
      const vy = tanY * speed + radialY * radialPull;
      const norm = Math.hypot(vx, vy) || 1;
      p.facingX = p.dashDirX = vx / norm;
      p.facingY = p.dashDirY = vy / norm;
      p.facingAngle = Math.atan2(p.dashDirY, p.dashDirX);
      p.dashSpeed = speed;
      if (Math.floor(elapsed * 5) !== Math.floor((elapsed + dt) * 5)) w.events.pushOnce('jet_burn', p.x, p.y);
      return;
    }
    const drift = w.getSkillRank('r_ab1_2b');
    // A short brace allows aim correction; Thruster Drift sharply tightens mid-charge steering.
    let angle = Math.atan2(p.dashDirY, p.dashDirX);
    if (mx * mx + my * my > 0.01) {
      const turn = Math.atan2(my * p.dashDirX - mx * p.dashDirY, mx * p.dashDirX + my * p.dashDirY);
      const limit = dt * (elapsed < 0.16 ? 4 + 1.5 * drift : 1.18 + 1.65 * drift);
      angle += Math.max(-limit, Math.min(limit, turn));
    }
    p.facingAngle = angle;
    p.facingX = p.dashDirX = Math.cos(angle);
    p.facingY = p.dashDirY = Math.sin(angle);
    const t = Math.min(1, Math.max(0, (elapsed - 0.14) / 0.27));
    const params = p.abilities[0].params;
    p.dashSpeed = params.dashSpeed * params.dashDistanceMult * (m.isRamChained() ? 1.25 : 1) * t * t * (3 - 2 * t);
    if (Math.floor(elapsed * 4) !== Math.floor((elapsed + dt) * 4)) w.events.pushOnce('jet_burn', p.x, p.y);
  },
  onDashTick(ctx, x, y, dx, dy) {
    const { world: w, stats } = ctx;
    if (!isForgeWeapon(w.weaponBehavior)) return;
    const m = w.weaponBehavior;
    const p = w.player;
    const scoop = w.getSkillRank('r_ab1_2a');
    const drift = w.getSkillRank('r_ab1_2b');
    const trail = w.getSkillRank('r_ab1_1');
    const ramId = m.getRamId();
    // Base kit pins 1 foe; Cowcatcher pins up to 2 enemies per rank (2 at rank 1, 4 at rank 2).
    const maxPins = scoop > 0 ? 2 * scoop : 1;

    if (p.dashSpeed < 1) {
      w.spawnParticleBurst(x, y, 8, 3, 0xffce68, 50, 150, 1, 3, 0.1, 0.23, 160, 'spark', true);
      return;
    }

    w.spawnParticleBurst(x - dx * 20, y - dy * 20, 18, 4, 0xff8726, 80, 230, 2, 6, 0.12, 0.28, 160, 'ember', true);
    w.spawnSlashLine(x - dx * 36, y - dy * 36, 19, Math.atan2(dy, dx), 60, 0xffd166, 0.17);

    // Afterburner Trail (r_ab1_1): leave a blazing rocket slipstream behind you.
    if (trail) {
      m.leaveSlipstream(x - dx * 24, y - dy * 24, 46, 2.2 + 0.35 * trail, trail);
    }

    // Thruster Drift (r_ab1_2b): graze & vacuum enemy projectiles into the thruster.
    if (drift) {
      const grazeR = p.radius + 48 + 18 * drift;
      const grazeRSq = grazeR * grazeR;
      const vacuumR = grazeR + 42;
      const vacuumRSq = vacuumR * vacuumR;
      for (let i = w.activeEnemyProjectileCount - 1; i >= 0; i--) {
        const ep = w.enemyProjectiles[i]!;
        const ux = x - ep.x;
        const uy = y - ep.y;
        const dSq = ux * ux + uy * uy;
        if (dSq > vacuumRSq) continue;
        if (dSq <= grazeRSq) {
          m.addRamDriftStack();
          p.dashTimer = Math.min(p.dashDuration + 0.8 * drift, p.dashTimer + 0.2 + 0.1 * drift);
          w.spawnParticleBurst(ep.x, ep.y, ep.z, 6, 0xffd166, 70, 210, 2, 4, 0.12, 0.26, 120, 'spark', true);
          w.spawnRingParticle(x, y, 20, 42, 14, 0xff9a3c, 0.18, true);
          w.events.pushOnce('edge_reflect', ep.x, ep.y);
          w.releaseEnemyProjectile(i);
        } else {
          const d = Math.sqrt(dSq) || 1;
          ep.x += (ux / d) * 32;
          ep.y += (uy / d) * 32;
        }
      }
    }

    let front = p.radius;
    let occupied = 0;
    let pinnedCount = 0;
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.ramId === ramId && e.state === 'alive' && e.ramSlot !== undefined && e.ramSlot >= 0) {
        occupied |= 1 << e.ramSlot;
        pinnedCount++;
      }
    }
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      if (e.ramId !== ramId) {
        const u = e.x - x, v = e.y - y;
        const along = u * dx + v * dy, side = v * dx - u * dy;
        if (along < -5 || along > p.radius + e.radius + 12 || Math.abs(side) > e.radius + 25 + scoop * 10) continue;
        e.ramId = ramId;
        e.ramSlot = -1;
        m.recordRamCarry(w, 3);
        const boss = !!getEnemyArchetype(e.archetypeId).boss;
        const isBrute = e.archetypeId === 'brute';
        const isElite = e.isElite;
        // Cowcatcher: crashing into a Brute while carrying foes (or hitting an Elite/Boss) triggers a crash impact.
        const shouldCrashBrute = scoop > 0 && isBrute && pinnedCount > 0;
        let slot = 0;
        while (occupied & (1 << slot)) slot++;
        if (!boss && !shouldCrashBrute && slot < maxPins && Math.abs(side) <= e.radius + 10 + scoop * 8) {
          e.ramSlot = slot;
          occupied |= 1 << slot;
          pinnedCount++;
          e.maulFlight = 0;
          w.events.pushOnce('jet_pin', e.x, e.y);
          w.spawnRingParticle(e.x, e.y, 18, 44, 12, 0xffd166, 0.22, true);
          w.addShake(3, dx, dy);
        } else {
          const sign = side >= 0 ? 1 : -1;
          ramBumpReq.target = e;
          ramBumpReq.baseDamage = stats.damage * (boss ? 2 : shouldCrashBrute ? 2.5 : 0.45);
          ramBumpReq.dirX = dx * 0.35 - dy * sign;
          ramBumpReq.dirY = dy * 0.35 + dx * sign;
          ctx.applyDamage(ramBumpReq);
          if (boss) m.markRamCrash('boss');
          else if (shouldCrashBrute) m.markRamCrash('brute');
          else if (isElite && slot >= maxPins) m.markRamCrash('elite');
        }
      }
      if ((e.ramSlot ?? -1) < 0) continue;
      const slotIdx = e.ramSlot!;
      const side = slotIdx === 0 ? 0 : slotIdx === 1 ? 30 : slotIdx === 2 ? -30 : 48;
      const offset = p.radius + e.radius;
      e.x = x + dx * offset - dy * side;
      e.y = y + dy * offset + dx * side;
      e.vx = e.vy = e.vz = e.z = 0;
      e.stunTimer = Math.max(e.stunTimer, 0.15);
      front = Math.max(front, offset + e.radius);
    }
    const fx = x + dx * (front - p.radius), fy = y + dy * (front - p.radius);
    for (let i = 0; i < w.pillars.length; i++) {
      const pil = w.pillars[i]!;
      if (!pil.destroyed && Math.hypot(fx - pil.x, fy - pil.y) <= pil.radius + p.radius + 4) {
        damagePillar(w, pil, stats.damage * 2, dx, dy);
        if (pil.destroyed) m.addPressure(w, 15);
        m.markRamCrash('pillar');
        break;
      }
    }
    if (Math.abs(fx) >= w.map.halfWidth - p.radius - 12 || Math.abs(fy) >= w.map.halfHeight - p.radius - 12) {
      m.markRamCrash('wall');
    }
    if (m.isRamCrashed()) p.dashTimer = 0;
  },
  onDashEnd({ world: w, params, stats, dealRadialBurst, applyDamage }, x, y, dx, dy) {
    if (!isForgeWeapon(w.weaponBehavior)) return;
    const m = w.weaponBehavior;
    const p = w.player;
    const ramShield = m.consumeRamShield();
    const anchor = m.getTetherAnchor();
    if (anchor.active) m.endTetherTow();
    p.shieldHp = Math.max(0, p.shieldHp - ramShield);
    p.temporaryShield = 0;
    p.vx = p.vy = 0;
    w.recomputeStats(true);

    const crashed = m.isRamCrashed();
    const crashKind = m.getRamCrashKind();
    const chained = m.isRamChained();
    const scoop = w.getSkillRank('r_ab1_2a');
    const driftStacks = m.getRamDriftStacks();
    const piledriver = w.getSkillRank('r_ab1_3');
    const hasFreightTrain = w.hasSkill('r_ab1_key');
    const willCarryPins = hasFreightTrain && crashed && p.abilities[0].charges > 0 && !chained;

    const r = params.dashFinishBurstRadius * (1 + driftStacks * 0.1 + (crashed ? 0.35 : 0));

    // World Breaker synergy: first swing after Jet Ram is empowered!
    if (w.hasSkill('r_wpn_key')) {
      m.armRamEmpoweredSwing();
      p.weaponCooldownTimer = 0;
    } else if (hasFreightTrain && crashed) {
      p.weaponCooldownTimer = 0;
    } else {
      p.weaponCooldownTimer = Math.max(0.15, p.weaponCooldownTimer);
    }

    const ramId = m.getRamId();
    let pinnedTotal = 0;
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.ramId === ramId && (e.ramSlot ?? -1) >= 0 && e.state === 'alive') pinnedTotal++;
    }

    if (willCarryPins && pinnedTotal > 0) {
      // Freight Train: keep pinned enemies attached through the redirect window into the next chained ram!
      m.recordPinnedForCarry(w, ramId);
      for (let i = 0; i < w.activeEnemyCount; i++) {
        const e = w.enemies[i]!;
        if (e.ramId !== ramId || (e.ramSlot ?? -1) < 0 || e.state !== 'alive') continue;
        e.stunTimer = Math.max(e.stunTimer, 1.2);
      }
    } else {
      const kbMult = chained ? 2 : 1;
      for (let i = 0; i < w.activeEnemyCount; i++) {
        const e = w.enemies[i]!;
        if (e.ramId !== ramId || (e.ramSlot ?? -1) < 0 || e.state !== 'alive') continue;
        e.ramSlot = -1;
        e.stunTimer = crashed ? Math.max(1.4, 1 + 0.5 * scoop) : 0.45;
        ramEndReq.target = e;
        const cowBonus = scoop > 0 && pinnedTotal > 1 ? 0.75 * scoop * (pinnedTotal - 1) : 0;
        ramEndReq.baseDamage = stats.damage * ((crashed ? 4.5 : 1.2) + cowBonus);
        ramEndReq.dirX = dx;
        ramEndReq.dirY = dy;
        ramEndReq.knockbackXY = (crashed ? 60 : 420) * kbMult;
        ramEndReq.knockbackZ = (crashed ? 80 : 155) * (chained ? 2 : 1);
        applyDamage(ramEndReq);
      }
    }

    const driftDmgMult = 1 + driftStacks * 0.20;
    const kbBurstMult = chained ? 2 : 1;
    const power = (crashed ? 1.2 : 0.3) * (chained ? 2.0 : 1) * driftDmgMult;
    dealRadialBurst(x, y, r, stats.damage * power, 0xff9828, -1, 480 * kbBurstMult, chained ? 460 : 230);

    if (crashed) {
      m.triggerRedirectWindow();
      for (let i = 0; i < w.activeEnemyCount; i++) {
        const e = w.enemies[i]!;
        if (e.state !== 'alive') continue;
        if (Math.hypot(e.x - x, e.y - y) <= r) {
          e.stunTimer = Math.max(e.stunTimer, 1);
          if (e.burnTimer > 0) m.detonateSlagAt(w, e);
        }
      }

      // Anvil Resonance: crashing inside Forge Bastion sends a delayed lifting shockwave from the center.
      m.triggerAnvilResonance(w, x, y);

      // Piledriver Bounce: crashing into an Elite, Boss, or pillar launches you upward for a second slam!
      if (piledriver && (crashKind === 'elite' || crashKind === 'boss' || crashKind === 'pillar')) {
        p.vz = 390 + 35 * piledriver;
        p.z = Math.max(p.z, 6);
        m.armPiledriver(x, y, piledriver);
      }

      w.addHitStop(0.07);
    }
    w.addShake(crashed ? 10 : 5, dx, dy);
    w.events.push(crashed ? 'maul_crash' : 'forge_vent', x, y, 12);
  },
};

export const forgeBastion: AbilityBehavior = {
  id: 'forge_bastion',
  canCast: (w) => isForgeWeapon(w.weaponBehavior),
  tryRecast({ world: w }) {
    if (!isForgeWeapon(w.weaponBehavior)) return false;
    return w.weaponBehavior.collapseBastionEarly(w);
  },
  onCast({ world: w, params, stats, dealRadialBurst }) {
    if (!isForgeWeapon(w.weaponBehavior)) return;
    const bx = w.player.x;
    const by = w.player.y;
    const radius = params.radius * params.radiusMult;
    const anvilRank = w.getSkillRank('r_ab2_1');
    const conveyor = w.getMutationStacks('furnace_conveyor');
    const pit = w.getMutationStacks('smelting_pit');

    // Overpressure Gambit: casting Forge Bastion safely dumps all unstable Overpressure into shield + blast!
    w.weaponBehavior.ventOverpressure(w);

    if (conveyor) {
      const length = 340 + 48 * conveyor;
      const width = 155 + 16 * conveyor;
      const duration = 5.5 + 0.5 * (conveyor - 1);
      const angle = w.player.facingAngle;
      w.weaponBehavior.deployConveyor(bx, by, angle, length, width, duration, conveyor);
      w.spawnRingParticle(bx + Math.cos(angle) * 90, by + Math.sin(angle) * 90, 10, 18, 120, 0xffd166, 0.3, true);
      w.events.push('conveyor_deploy', bx, by, 10, Math.cos(angle), Math.sin(angle), conveyor, 0xffd166);
      w.addShake(6, Math.cos(angle), Math.sin(angle));
      return;
    }

    if (pit) {
      const pitR = radius * (1 + 0.1 * pit);
      w.weaponBehavior.deploySmeltingPit(bx, by, pitR, 5.5 + 0.45 * (pit - 1), pit);
      dealRadialBurst(bx, by, pitR, stats.damage * (0.85 + 0.25 * pit), 0xff5a1f, -1, 180, 190);
      w.spawnDecal(bx, by, pitR * 0.85, 0x3b1206, 'scorch', 5.5, 0.55);
      w.spawnRingParticle(bx, by, 8, 22, pitR, 0xffd166, 0.38, true);
      w.events.push('slag_geyser', bx, by, 10, 0, 0, pit, 0xff5a1f);
      w.addShake(8, 0, 1);
      return;
    }

    w.weaponBehavior.deployBastion(bx, by, radius, 5);
    dealRadialBurst(
      bx,
      by,
      radius,
      stats.damage * (0.65 + 0.25 * anvilRank),
      0xffb52a,
      -1,
      160 + 45 * anvilRank,
      125 + 65 * anvilRank,
    );
    // Anvil Foundation: dropping the ring cracks nearby pillars.
    if (anvilRank) {
      for (let i = 0; i < w.pillars.length; i++) {
        const pil = w.pillars[i]!;
        if (pil.destroyed) continue;
        const dx = pil.x - bx;
        const dy = pil.y - by;
        const d = Math.hypot(dx, dy);
        if (d > radius + pil.radius) continue;
        damagePillar(w, pil, stats.damage * (0.6 + 0.4 * anvilRank), d > 0.001 ? dx / d : 1, d > 0.001 ? dy / d : 0);
        if (pil.destroyed) w.weaponBehavior.addPressure(w, 15);
      }
      w.spawnRingParticle(bx, by, 6, 18, radius, 0xffd166, 0.34, true);
    }
    w.events.push('forge_bastion', bx, by, 8);
    w.addShake(6 + anvilRank * 1.5, 0, 1);
  },
};
