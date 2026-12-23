import type { Enemy } from '../../data/types';
import type { World } from '../world/World';
import type { CombatHooks } from './CombatHooks';
import { createDamageRequest } from './DamagePolicies';
import type { DamageSystem } from './DamageSystem';

/** Persistent skill-mutation world effects: Horizon Sweep, Curtain Barrage, Orbital Halo, Dawn Lance. */
export class ActiveSkillEffects {
  private readonly sweepHitIds = new Int32Array(128);
  private sweepHitCount = 0;

  constructor(
    private readonly hooks: CombatHooks,
    private readonly damage: DamageSystem,
  ) {}

  reset(): void {
    this.sweepHitCount = 0;
  }
  /** Ticks persistent active skill-mutation effects (Horizon Sweep, Curtain Barrage, Orbital Halo, Dawn Lance). */
  update(world: World, dt: number): void {
    const p = world.player;
    const stats = world.computedWeaponStats;

    // 1) Horizon Sweep: 75-degree sweeping scythe beam across the arena
    if (p.beamSweepTimer > 0) {
      if (p.beamSweepTimer === p.beamSweepDuration) {
        this.sweepHitCount = 0;
      }
      const prevFrac = 1 - p.beamSweepTimer / Math.max(0.01, p.beamSweepDuration);
      p.beamSweepTimer = Math.max(0, p.beamSweepTimer - dt);
      const nextFrac = 1 - p.beamSweepTimer / Math.max(0.01, p.beamSweepDuration);
      const prevAngle = p.beamSweepStartAngle + prevFrac * p.beamSweepArc;
      const curAngle = p.beamSweepStartAngle + nextFrac * p.beamSweepArc;
      p.beamSweepLastAngle = curAngle;

      const minA = Math.min(prevAngle, curAngle) - 0.1;
      const maxA = Math.max(prevAngle, curAngle) + 0.1;
      const sweepDirX = Math.cos(curAngle);
      const sweepDirY = Math.sin(curAngle);
      // Sideways knockback perpendicular to the beam in the direction of sweep
      const pushX = -sweepDirY;
      const pushY = sweepDirX;
      const range = p.beamSweepRange;
      const rangeSq = range * range;

      // Erase enemy projectiles inside the swept wedge
      let epIdx = 0;
      while (epIdx < world.activeEnemyProjectileCount) {
        const ep = world.enemyProjectiles[epIdx]!;
        const dx = ep.x - p.x;
        const dy = ep.y - p.y;
        const dSq = dx * dx + dy * dy;
        if (dSq <= rangeSq) {
          const ang = Math.atan2(dy, dx);
          let diff = ang - curAngle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          if (Math.abs(diff) <= Math.abs(curAngle - prevAngle) + 0.14) {
            world.spawnParticleBurst(ep.x, ep.y, ep.z, 5, 0x34d399, 60, 170, 1.8, 3.6, 0.12, 0.24, 40, 'spark', true);
            world.releaseEnemyProjectile(epIdx);
            continue;
          }
        }
        epIdx++;
      }

      // Sweep hits enemies once per beam cast, pushing them sideways
      const cnt = world.spatialHash.queryRadius(p.x, p.y, range + 28, world.queryScratch);
      const prev = this.hooks.enterWorld(world);
      try {
        for (let i = 0; i < cnt; i++) {
          const e = world.queryScratch[i]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          let seen = false;
          for (let h = 0; h < this.sweepHitCount; h++) {
            if (this.sweepHitIds[h] === e.id) {
              seen = true;
              break;
            }
          }
          if (seen) continue;
          const dx = e.x - p.x;
          const dy = e.y - p.y;
          const dSq = dx * dx + dy * dy;
          if (dSq > (range + e.radius) * (range + e.radius)) continue;
          const ang = Math.atan2(dy, dx);
          let diff = ang - (minA + maxA) * 0.5;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          if (Math.abs(diff) > (maxA - minA) * 0.5 + 0.12) continue;

          if (this.sweepHitCount < this.sweepHitIds.length) {
            this.sweepHitIds[this.sweepHitCount++] = e.id;
          }
          const res = this.damage.applyDamage(
            world,
            createDamageRequest('ability', {
              source: 'ability',
              target: e,
              baseDamage: p.beamSweepDamage,
              dirX: pushX,
              dirY: pushY,
              canCrit: true,
              critChance: stats.critChance + 0.25,
              critMultiplier: stats.critMultiplier + 0.4,
              knockbackXY: 420,
              knockbackZ: 120,
              color: 0x10b981,
              coreColor: 0xfef9c3,
              applySourceModifiers: true,
              triggerOnHitHooks: false,
              emitHitVfx: true,
              emitHitEvent: true,
            }),
          );
          if (p.dawnLancePending && res.applied) {
            p.dawnLanceLastX = e.x;
            p.dawnLanceLastY = e.y;
          }
          if (world.skillMechanics.tetherPin && e.pinStacks > 0 && e.state === 'alive') {
            this.damage.detonateTetherPin(world, e);
          }
        }
      } finally {
        this.hooks.exitWorld(prev);
      }

      // Trailing sweep sparkle sparks
      if (world.rng.combat.next() < dt * 45) {
        const d = 120 + world.rng.combat.next() * (range - 120);
        world.spawnParticleBurst(
          p.x + sweepDirX * d,
          p.y + sweepDirY * d,
          24,
          1,
          0x6ee7b7,
          40,
          120,
          2,
          4,
          0.12,
          0.24,
          40,
          'spark',
          true,
        );
      }

      if (p.beamSweepTimer === 0 && p.dawnLancePending) {
        this.executeDawnLancePull(world);
      }
    }

    // 2) Curtain Barrage: wide rectangular marching wall of sky arrows for 3s
    if (p.curtainTimer > 0) {
      p.curtainTimer = Math.max(0, p.curtainTimer - dt);
      const marchSpeed = 165;
      p.curtainX += p.curtainDirX * marchSpeed * dt;
      p.curtainY += p.curtainDirY * marchSpeed * dt;
      // Keep marching wall inside arena bounds (clamp gently at edges)
      const maxX = world.map.halfWidth - 20;
      const maxY = world.map.halfHeight - 20;
      p.curtainX = Math.max(-maxX, Math.min(maxX, p.curtainX));
      p.curtainY = Math.max(-maxY, Math.min(maxY, p.curtainY));

      p.curtainTickTimer -= dt;
      if (p.curtainTickTimer <= 0) {
        p.curtainTickTimer = p.curtainTickInterval ?? 0.24;
        const perpX = -p.curtainDirY;
        const perpY = p.curtainDirX;
        const count = Math.max(7, Math.min(12, Math.round(p.curtainWidth / 90)));
        const halfW = p.curtainWidth * 0.5;
        for (let k = 0; k < count; k++) {
          const sa = world.acquireSkyArrow();
          if (!sa) break;
          const t = count > 1 ? k / (count - 1) - 0.5 : 0;
          const ox = perpX * t * p.curtainWidth;
          const oy = perpY * t * p.curtainWidth;
          sa.x = Math.max(-maxX, Math.min(maxX, p.curtainX + ox));
          sa.y = Math.max(-maxY, Math.min(maxY, p.curtainY + oy));
          sa.z = 560;
          sa.vz = -1680;
          sa.radius = 56;
          sa.damage = p.curtainDamage;
          sa.critChance = stats.critChance + 0.1;
          sa.critMultiplier = stats.critMultiplier;
          sa.isFinal = false;
          sa.color = p.curtainSlowDuration > 0 ? 0x67e8f9 : 0xfacc15;
          sa.delay = k * 0.015;
          sa.slowDuration = p.curtainSlowDuration;
          sa.burnDuration = 0;
          sa.implodePull = false;
        }
        // Herd enemies forward in the wall's march direction (toward arena walls and pillars)
        const herdCount = world.spatialHash.queryRadius(p.curtainX, p.curtainY, halfW + 70, world.queryScratch);
        for (let i = 0; i < herdCount; i++) {
          const e = world.queryScratch[i]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          const rx = e.x - p.curtainX;
          const ry = e.y - p.curtainY;
          const along = rx * p.curtainDirX + ry * p.curtainDirY;
          const across = rx * perpX + ry * perpY;
          if (Math.abs(along) <= 78 && Math.abs(across) <= halfW + e.radius) {
            const res = 1 - e.displacementResist;
            e.vx += p.curtainDirX * 360 * res;
            e.vy += p.curtainDirY * 360 * res;
            e.lastHitByPlayer = true;
          }
        }
      }
    }

    // 3) Orbital Halo: moving ring of sky arrows anchored at 220px around Yumi for 4.5s
    if (p.orbitalHaloTimer > 0) {
      p.orbitalHaloTimer = Math.max(0, p.orbitalHaloTimer - dt);
      p.orbitalHaloAngle += dt * 3.1;
      p.orbitalHaloTickTimer -= dt;
      if (p.orbitalHaloTickTimer <= 0) {
        p.orbitalHaloTickTimer = p.haloTickInterval ?? 0.22;
        const r = p.orbitalHaloRadius;
        const nodeCount = Math.max(2, p.haloNodeCount ?? 2);
        for (let k = 0; k < nodeCount; k++) {
          const sa = world.acquireSkyArrow();
          if (!sa) break;
          const a = p.orbitalHaloAngle + (k * Math.PI * 2) / nodeCount;
          sa.x = p.x + Math.cos(a) * r;
          sa.y = p.y + Math.sin(a) * r;
          sa.z = 540;
          sa.vz = -1650;
          sa.radius = 66;
          sa.damage = p.orbitalHaloDamage;
          sa.critChance = stats.critChance + 0.1;
          sa.critMultiplier = stats.critMultiplier;
          sa.isFinal = false;
          sa.color = p.orbitalHaloSlowDuration > 0 ? 0x67e8f9 : k % 2 === 0 ? 0xfbbf24 : 0x34d399;
          sa.delay = 0.02;
          sa.slowDuration = p.orbitalHaloSlowDuration;
          sa.burnDuration = 0;
          sa.implodePull = false;
        }
      }
    }
  }

  /** Dawn Lance: pulls Yumi forward along the beam path to the last pierced enemy (or max range), bursting & refreshing Focus. */
  executeDawnLancePull(world: World): void {
    const p = world.player;
    if (!p.dawnLancePending) return;
    p.dawnLancePending = false;
    const oldX = p.x;
    const oldY = p.y;
    const maxX = world.map.halfWidth - p.radius - 14;
    const maxY = world.map.halfHeight - p.radius - 14;
    let tx = Math.max(-maxX, Math.min(maxX, p.dawnLanceLastX));
    let ty = Math.max(-maxY, Math.min(maxY, p.dawnLanceLastY));

    // Keep out of intact pillars
    for (let i = 0; i < world.pillars.length; i++) {
      const pil = world.pillars[i]!;
      if (pil.destroyed) continue;
      const dx = tx - pil.x;
      const dy = ty - pil.y;
      const dist = Math.hypot(dx, dy);
      const minDist = p.radius + pil.radius + 4;
      if (dist < minDist) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        tx = pil.x + nx * minDist;
        ty = pil.y + ny * minDist;
      }
    }

    p.x = tx;
    p.y = ty;
    p.invulnTimer = Math.max(p.invulnTimer, 0.25);
    p.momentum = 1;
    if (world.passiveParams.overdriveSustainDuration > 0) {
      p.passiveOverdriveTimer = Math.max(p.passiveOverdriveTimer, world.passiveParams.overdriveSustainDuration);
    }
    world.recomputeStats();

    const dawnParams = p.abilities[0]?.params;
    const burstR = dawnParams?.dawnBurstRadius ?? 148;
    const burstMult = dawnParams?.dawnBurstDamageMult ?? 2.1;
    world.spawnLightningBolt(oldX, oldY, 24, tx, ty, 24, 0xf59e0b, 0.24);
    world.spawnRingParticle(oldX, oldY, 20, 10, 58, 0xfbbf24, 0.24, true);
    world.spawnRingParticle(tx, ty, 18, 16, burstR, 0xf59e0b, 0.34, true);
    world.spawnRingParticle(tx, ty, 22, 10, burstR * 0.6, 0xfef08a, 0.24, true);
    world.spawnParticleBurst(tx, ty, 22, 16, 0xfbbf24, 90, 300, 2.2, 5, 0.16, 0.36, 110, 'spark', true);
    world.addShake(7.5, tx - oldX, ty - oldY);
    world.events.push('dawn_lance_pull', tx, ty, 22, tx - oldX, ty - oldY, 1, 0xf59e0b);
    const prev = this.hooks.enterWorld(world);
    try {
      this.damage.dealRadialBurst(
        world,
        tx,
        ty,
        burstR,
        Math.round(world.computedWeaponStats.damage * burstMult),
        0xf59e0b,
        -1,
        340,
        150,
        true,
        'ability',
        1.0,
      );
    } finally {
      this.hooks.exitWorld(prev);
    }
  }
}
