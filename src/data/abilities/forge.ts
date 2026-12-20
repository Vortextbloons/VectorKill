import { getEnemyArchetype } from '../enemies';
import type { DamageRequest } from '../types';
import { damagePillar } from '../../engine/PhysicsSystem';
import { isForgeWeapon } from '../weaponBehavior';
import type { AbilityBehavior } from './types';

// Reusable DamageRequests for Jet Ram (zero per-enemy heap allocations).
const ramBumpReq: DamageRequest = {
  source: 'ability',
  target: null!,
  baseDamage: 0,
  dirX: 0,
  dirY: 0,
  fromPlayer: true,
  canCrit: false,
  knockbackXY: 510,
  knockbackZ: 170,
  color: 0xff7a18,
  applySourceModifiers: false,
  applyTargetModifiers: true,
  triggerOnHitHooks: false,
  triggerOnKillHooks: true,
  triggerPassiveHit: false,
  showDamageNumber: true,
};

const ramEndReq: DamageRequest = {
  source: 'ability',
  target: null!,
  baseDamage: 0,
  dirX: 0,
  dirY: 0,
  fromPlayer: true,
  canCrit: false,
  knockbackXY: 0,
  knockbackZ: 0,
  color: 0xffce68,
  applySourceModifiers: false,
  applyTargetModifiers: true,
  triggerOnHitHooks: false,
  triggerOnKillHooks: true,
  triggerPassiveHit: false,
  showDamageNumber: true,
};

export const jetRam: AbilityBehavior = {
  id: 'jet_ram',
  canCast: (w) => w.player.dashTimer <= 0 && isForgeWeapon(w.weaponBehavior),
  onCast({ world: w, params }) {
    if (!isForgeWeapon(w.weaponBehavior)) return;
    const m = w.weaponBehavior;
    const p = w.player;
    m.beginRam(w, w.hasSkill('r_ab1_key'));
    p.attackPoseTimer = 0;
    const moving = Math.hypot(p.vx, p.vy) > 25;
    const angle = moving ? Math.atan2(p.vy, p.vx) : p.facingAngle;
    p.dashDirX = Math.cos(angle);
    p.dashDirY = Math.sin(angle);
    p.dashKind = 'jet_ram';
    p.dashSlot = 0;
    p.dashDuration = p.dashTimer = params.dashDuration;
    p.dashTrailTimer = 0;
    p.dashSpeed = 0;
    m.queueRockets(2 * w.getSkillRank('r_ab1_2b'));
    w.events.push('jet_ram', p.x, p.y, 16);
    w.addShake(4, p.dashDirX, p.dashDirY);
  },
  onDashMove(w, mx, my, dt) {
    const p = w.player, m = w.weaponBehavior;
    if (!isForgeWeapon(m)) return;
    const elapsed = p.dashDuration - p.dashTimer;
    // A short brace allows aim correction, then limit yaw to prevent instant reversals.
    let angle = Math.atan2(p.dashDirY, p.dashDirX);
    if (mx * mx + my * my > 0.01) {
      const turn = Math.atan2(my * p.dashDirX - mx * p.dashDirY, mx * p.dashDirX + my * p.dashDirY);
      const limit = dt * (elapsed < 0.16 ? 4 : 1.18);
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
    const ramId = m.getRamId();
    if (p.dashSpeed < 1) {
      w.spawnParticleBurst(x, y, 8, 3, 0xffce68, 50, 150, 1, 3, 0.1, 0.23, 160, 'spark', true);
      return;
    }
    w.spawnParticleBurst(x - dx * 20, y - dy * 20, 18, 4, 0xff8726, 80, 230, 2, 6, 0.12, 0.28, 160, 'ember', true);
    w.spawnSlashLine(x - dx * 36, y - dy * 36, 19, Math.atan2(dy, dx), 60, 0xffd166, 0.17);
    let front = p.radius;
    let occupied = 0;
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.ramId === ramId && e.state === 'alive' && e.ramSlot !== undefined && e.ramSlot >= 0)
        occupied |= 1 << e.ramSlot;
    }
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      if (e.ramId !== ramId) {
        const u = e.x - x, v = e.y - y;
        const along = u * dx + v * dy, side = v * dx - u * dy;
        if (along < -5 || along > p.radius + e.radius + 12 || Math.abs(side) > e.radius + 25 + scoop * 7) continue;
        e.ramId = ramId;
        e.ramSlot = -1;
        m.recordRamCarry(w, 3);
        const boss = !!getEnemyArchetype(e.archetypeId).boss;
        let slot = 0;
        while (occupied & (1 << slot)) slot++;
        if (!boss && slot <= scoop && Math.abs(side) <= e.radius + 8 + scoop * 5) {
          e.ramSlot = slot;
          occupied |= 1 << slot;
          e.maulFlight = 0;
          w.events.pushOnce('jet_pin', e.x, e.y);
          w.spawnRingParticle(e.x, e.y, 18, 44, 12, 0xffd166, 0.22, true);
          w.addShake(3, dx, dy);
        } else {
          const sign = side >= 0 ? 1 : -1;
          ramBumpReq.target = e;
          ramBumpReq.baseDamage = stats.damage * (boss ? 2 : 0.45);
          ramBumpReq.dirX = dx * 0.35 - dy * sign;
          ramBumpReq.dirY = dy * 0.35 + dx * sign;
          ctx.applyDamage(ramBumpReq);
          if (boss) m.markRamCrash();
        }
      }
      if ((e.ramSlot ?? -1) < 0) continue;
      const side = e.ramSlot === 0 ? 0 : e.ramSlot === 1 ? 30 : -30;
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
        m.markRamCrash();
        break;
      }
    }
    if (Math.abs(fx) >= w.map.halfWidth - p.radius - 12 || Math.abs(fy) >= w.map.halfHeight - p.radius - 12) m.markRamCrash();
    if (m.isRamCrashed()) p.dashTimer = 0;
  },
  onDashEnd({ world: w, params, stats, dealRadialBurst, applyDamage }, x, y, dx, dy) {
    if (!isForgeWeapon(w.weaponBehavior)) return;
    const m = w.weaponBehavior;
    const p = w.player;
    const ramShield = m.consumeRamShield();
    p.shieldHp = Math.max(0, p.shieldHp - ramShield);
    p.temporaryShield = 0;
    p.vx = p.vy = 0;
    w.recomputeStats(true);
    const crashed = m.isRamCrashed();
    const chained = m.isRamChained();
    const bonus = Math.min(10, m.getRamCarried()) * w.getSkillRank('r_ab1_3');
    const r = params.dashFinishBurstRadius * (1 + bonus * 0.02 + (crashed ? 0.35 : 0));
    p.weaponCooldownTimer = Math.max(0.15, p.weaponCooldownTimer);
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.ramId !== m.getRamId() || (e.ramSlot ?? -1) < 0 || e.state !== 'alive') continue;
      e.ramSlot = -1;
      e.stunTimer = crashed ? 1.4 : 0.45;
      ramEndReq.target = e;
      ramEndReq.baseDamage = stats.damage * (crashed ? 4.5 : 1.2);
      ramEndReq.dirX = dx;
      ramEndReq.dirY = dy;
      ramEndReq.knockbackXY = crashed ? 60 : 420;
      ramEndReq.knockbackZ = crashed ? 80 : 155;
      applyDamage(ramEndReq);
    }
    const power = (crashed ? 1.2 : 0.3) * (chained ? 1.6 : 1);
    dealRadialBurst(x, y, r, stats.damage * power * (1 + bonus * 0.1), 0xff9828, -1, 480, chained ? 390 : 230);
    if (crashed) {
      m.triggerRedirectWindow();
      for (let i = 0; i < w.activeEnemyCount; i++) {
        const e = w.enemies[i]!;
        if (Math.hypot(e.x - x, e.y - y) <= r) e.stunTimer = Math.max(e.stunTimer, 1);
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
  onCast({ world: w, params, stats, dealRadialBurst }) {
    if (!isForgeWeapon(w.weaponBehavior)) return;
    const bx = w.player.x;
    const by = w.player.y;
    const radius = params.radius * params.radiusMult;
    w.weaponBehavior.deployBastion(bx, by, radius, 5);
    dealRadialBurst(bx, by, radius, stats.damage * 0.65, 0xffb52a, -1, 160, 125);
    w.events.push('forge_bastion', bx, by, 8);
    w.addShake(6, 0, 1);
  },
};
