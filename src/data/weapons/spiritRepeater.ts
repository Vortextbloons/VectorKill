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
    const scatterStacks = world.getMutationStacks('scatter_quarrel');
    const speed = stats.projectileSpeed * (1 + heavyRank * 0.1);
    const dmg = stats.damage * (1 + heavyRank * 0.15) * (isEcho ? 0.65 : 1);
    const jitter = (boltIdx % 3 - 1) * 0.025;

    const bolt = port.fireProjectile(p.x, p.y, 24, angle + jitter, boltIdx, isEcho, false, {
      damage: dmg,
      area: stats.area,
      radius: 16 * stats.area,
      speed,
      life: 0.42,
      knockbackXY: stats.knockbackXY,
      knockbackZ: stats.knockbackZ,
      pierce: 1,
      critChance: stats.critChance,
      critMultiplier: stats.critMultiplier,
      procCoeff: isEcho ? 0.4 : 0.72,
      color: isEcho ? 0xa7f3d0 : 0x10b981,
      coreColor: 0xfef08a,
    });
    if (bolt) {
      bolt.isRepeaterBolt = true;
    }

    if (!isEcho && boltIdx === 0 && scatterStacks > 0) {
      for (const sign of [-1, 1]) {
        const side = port.fireProjectile(p.x, p.y, 24, angle + sign * 0.22, boltIdx + 10, false, false, {
          damage: dmg * (0.45 + scatterStacks * 0.1),
          area: stats.area * 0.85,
          radius: 13 * stats.area,
          speed: speed * 0.94,
          life: 0.36,
          knockbackXY: stats.knockbackXY * 0.6,
          knockbackZ: 15,
          pierce: 1,
          critChance: stats.critChance,
          critMultiplier: stats.critMultiplier,
          procCoeff: 0.35,
          color: 0x34d399,
          coreColor: 0xecfdf5,
        });
        if (side) side.isRepeaterBolt = true;
      }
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

    this.fireSingleBolt(world, ctx, angle, 0);
    p.repeaterBurstLeft = totalBolts - 1;
    p.repeaterBurstTimer = BURST_INTERVAL;
    p.repeaterBurstAngle = angle;

    const crankRank = world.getSkillRank('sr_wpn_2b');
    const hairStacks = world.getMutationStacks('hair_trigger');
    if (crankRank > 0 || hairStacks > 0) {
      const mult = Math.pow(0.88, crankRank) * Math.pow(0.9, hairStacks);
      p.weaponCooldownTimer = Math.max(0.24, p.weaponCooldownTimer * mult);
    }
  }

  onUpdate(ctx: WeaponUpdateContext): void {
    const { world, dt } = ctx;
    const p = world.player;
    if (!p.repeaterBurstLeft || p.repeaterBurstLeft <= 0) return;
    p.repeaterBurstTimer = (p.repeaterBurstTimer ?? 0) - dt;
    if (p.repeaterBurstTimer <= 0) {
      const remaining = p.repeaterBurstLeft;
      p.repeaterBurstLeft = remaining - 1;
      const hairStacks = world.getMutationStacks('hair_trigger');
      p.repeaterBurstTimer = BURST_INTERVAL * (hairStacks > 0 ? Math.max(0.55, 1 - hairStacks * 0.12) : 1);

      let angle = p.repeaterBurstAngle ?? p.facingAngle;
      const near = world.spatialHash.queryNearest(p.x, p.y, world.computedWeaponStats.range * 1.05);
      if (near) {
        angle = Math.atan2(near.y - p.y, near.x - p.x);
        p.repeaterBurstAngle = angle;
      }
      this.fireSingleBolt(world, ctx, angle, 3 - (remaining % 3));
    }
  }

  onEcho(world: WeaponWorld, port: WeaponCombatPort, angle: number, _power: number): void {
    this.fireSingleBolt(world, port, angle, 0, true);
  }
}
