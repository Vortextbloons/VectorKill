import type { WeaponWorld } from '../../engine/world/WorldPorts';
import type { WeaponBehavior, WeaponCombatPort, WeaponFireContext, WeaponUpdateContext } from '../weaponBehavior';

const BURST_INTERVAL = 0.068;

/**
 * Yumi alternate weapon: Spirit Repeater (3-Bolt Crossbow).
 * Fires snappy 3-bolt bursts with shorter range and no innate pierce.
 * Landing all 3 bolts on the same enemy triggers a Spirit Rupture burst.
 */
export class SpiritRepeaterBehavior implements WeaponBehavior {
  readonly previewSound = 'repeater_bolt' as const;

  private fireSingleBolt(
    world: WeaponWorld,
    port: WeaponCombatPort,
    angle: number,
    boltIdx: number,
    isEcho = false,
  ): void {
    const p = world.player;
    const stats = world.computedWeaponStats;
    const heavyRank = world.getSkillRank('sr_wpn_1');
    const speed = stats.projectileSpeed * (1 + heavyRank * 0.1);
    const dmg = stats.damage * (1 + heavyRank * 0.15) * (isEcho ? 0.65 : 1);
    const jitter = ((boltIdx % 3) - 1) * (p.repeaterCrankReady ? 0.01 : 0.025);
    const critBoost = p.pendulumCritReady && !isEcho ? 1 : stats.critChance;

    const bolt = port.fireProjectile(p.x, p.y, 24, angle + jitter, boltIdx, isEcho, false, {
      damage: dmg,
      area: stats.area,
      radius: 16 * stats.area,
      speed,
      life: 0.42,
      knockbackXY: stats.knockbackXY,
      knockbackZ: stats.knockbackZ,
      pierce: 1,
      critChance: critBoost,
      critMultiplier: stats.critMultiplier,
      procCoeff: isEcho ? 0.4 : 0.72,
      color: isEcho ? 0xa7f3d0 : critBoost >= 1 ? 0xfef08a : 0x10b981,
      coreColor: 0xfef08a,
    });
    if (bolt) {
      bolt.isRepeaterBolt = true;
    }

    world.spawnParticleBurst(
      p.x + Math.cos(angle) * 20,
      p.y + Math.sin(angle) * 20,
      24,
      2,
      0x6ee7b7,
      60,
      140,
      1.2,
      2.6,
      0.08,
      0.16,
      20,
      'spark',
      true,
    );
    world.events.push('repeater_bolt', p.x, p.y, 24, Math.cos(angle), Math.sin(angle), boltIdx + 1, 0x10b981);
  }

  onFire(ctx: WeaponFireContext): void {
    const { world, angle } = ctx;
    const p = world.player;
    const isTwinRail = world.hasSkill('sr_wpn_key') && p.attackCounter > 0 && p.attackCounter % 3 === 0;
    const totalBolts = isTwinRail ? 6 : 3;

    // Slamfire Crank: if the previous burst ended with zero Ruptures, reset streak
    const hairStacks = world.getMutationStacks('hair_trigger');
    if (hairStacks > 0 && !p.repeaterBurstRuptured) {
      p.slamfireStreak = 0;
    }
    p.repeaterBurstRuptured = false;

    // Auto-Fuse twin-rail volley fires true side-by-side paired bolts!
    const crankReady = !!p.repeaterCrankReady;
    p.repeaterCrankReady = false;
    if (isTwinRail) {
      this.fireSingleBolt(world, ctx, angle - 0.045, 0);
      this.fireSingleBolt(world, ctx, angle + 0.045, 1);
      world.spawnRingParticle(p.x + Math.cos(angle) * 20, p.y + Math.sin(angle) * 20, 24, 8, 44, 0xfef08a, 0.2, true);
      world.events.push('repeater_twin', p.x, p.y, 24, Math.cos(angle), Math.sin(angle), 2, 0xfef08a);
      p.repeaterBurstLeft = 4;
    } else {
      this.fireSingleBolt(world, ctx, angle, 0);
      p.repeaterBurstLeft = totalBolts - 1;
    }
    p.pendulumCritReady = false;
    const crankRank = world.getSkillRank('sr_wpn_2b');
    p.repeaterBurstTimer = crankReady ? BURST_INTERVAL * (0.8 - 0.15 * crankRank) : BURST_INTERVAL;
    p.repeaterBurstAngle = angle;

    const streak = hairStacks > 0 ? (p.slamfireStreak ?? 0) : 0;
    const slamfireCap = Math.min(0.85, 0.6 + Math.max(0, hairStacks - 1) * 0.05);
    const slamfireReduct = Math.min(slamfireCap, streak * 0.2);
    if (crankRank > 0 || slamfireReduct > 0 || crankReady) {
      const mult = Math.pow(0.88, crankRank) * (1 - slamfireReduct) * (crankReady ? 0.85 - 0.07 * crankRank : 1);
      p.weaponCooldownTimer = Math.max(0.18, p.weaponCooldownTimer * mult);
    }
  }

  onUpdate(ctx: WeaponUpdateContext): void {
    const { world, dt } = ctx;
    const p = world.player;
    if (!p.repeaterBurstLeft || p.repeaterBurstLeft <= 0) return;
    p.repeaterBurstTimer = (p.repeaterBurstTimer ?? 0) - dt;
    if (p.repeaterBurstTimer <= 0) {
      const isTwinRail = world.hasSkill('sr_wpn_key') && p.repeaterBurstLeft >= 2 && p.attackCounter % 3 === 0;
      const remaining = p.repeaterBurstLeft;
      p.repeaterBurstLeft = remaining - (isTwinRail ? 2 : 1);
      const hairStacks = world.getMutationStacks('hair_trigger');
      const streak = hairStacks > 0 ? (p.slamfireStreak ?? 0) : 0;
      p.repeaterBurstTimer = BURST_INTERVAL * Math.max(0.5, 1 - streak * 0.1);

      let angle = p.repeaterBurstAngle ?? p.facingAngle;
      const near = world.spatialHash.queryNearest(p.x, p.y, world.computedWeaponStats.range * 1.05);
      if (near) {
        angle = Math.atan2(near.y - p.y, near.x - p.x);
        p.repeaterBurstAngle = angle;
      }
      if (isTwinRail) {
        this.fireSingleBolt(world, ctx, angle - 0.045, 1);
        this.fireSingleBolt(world, ctx, angle + 0.045, 2);
        world.events.push('repeater_twin', p.x, p.y, 24, Math.cos(angle), Math.sin(angle), 2, 0xfef08a);
      } else {
        this.fireSingleBolt(world, ctx, angle, 3 - (remaining % 3));
      }
    }
  }

  onEcho(world: WeaponWorld, port: WeaponCombatPort, angle: number, _power: number): void {
    this.fireSingleBolt(world, port, angle, 0, true);
  }
}
