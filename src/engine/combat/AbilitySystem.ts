import { getAbilityBehavior, type AbilityContext } from '../../data/abilities';
import type { TimeGhost } from '../../data/types';
import type { World } from '../world/World';
import { isCombatPhase } from '../RunPhases';
import type { CombatHooks } from './CombatHooks';
import { recordShadowEchoAction } from './mechanics/shadowEcho';
import type { DamageSystem } from './DamageSystem';
import type { WeaponSystem } from './WeaponSystem';

export class AbilitySystem {
  private readonly dashHitIds = new Set<number>();
  private activeWorld: World | null = null;
  private readonly ctx: AbilityContext;

  constructor(
    private readonly hooks: CombatHooks,
    private readonly damage: DamageSystem,
    private readonly weapons: WeaponSystem,
  ) {
    this.ctx = {
      world: null!,
      slot: 0,
      params: null!,
      stats: null!,
      aimAngle: 0,
      nearest: null,
      clearDashHits: () => this.dashHitIds.clear(),
      hasDashHit: (id) => this.dashHitIds.has(id),
      recordDashHit: (id) => this.dashHitIds.add(id),
      fireProjectile: (x, y, z, angle, swingIndex, isEcho, isAbility, override) =>
        this.weapons.fireWeaponProjectile(this.activeWorld!, x, y, z, angle, swingIndex, isEcho, isAbility, override),
      applyDamage: (req) => this.damage.applyDamage(this.activeWorld!, req),
      dealRadialBurst: (x, y, radius, dmg, color, excludeId, kbXY, kbZ, skipRing) =>
        this.damage.dealRadialBurst(
          this.activeWorld!,
          x,
          y,
          radius,
          dmg,
          color,
          excludeId,
          kbXY,
          kbZ,
          skipRing,
          'ability',
        ),
      getKnockbackSign: () => this.activeWorld!.statResolver.abilityKnockbackSign,
      getAbilityAccentColor: (defaultColor) => this.activeWorld!.statResolver.abilityAccentColor ?? defaultColor,
    };
  }

  reset(): void {
    this.dashHitIds.clear();
  }

  triggerAbility(world: World, slot: 0 | 1): boolean {
    if (!isCombatPhase(world.phase) || world.player.hp <= 0) return false;
    const p = world.player;
    if (p.chargeTimer > 0) return false;
    const cfg = world.character.abilities[slot];
    const rt = p.abilities[slot];
    if (!cfg || !rt) return false;

    const behavior = getAbilityBehavior(cfg.kind);
    if (!behavior) return false;

    const stats = world.computedWeaponStats;
    const nearest = world.spatialHash.queryNearest(p.x, p.y, stats.range * 1.15);
    const aimAngle = nearest ? Math.atan2(nearest.y - p.y, nearest.x - p.x) : p.facingAngle;

    if (behavior.tryRecast) {
      const prevWorld = this.activeWorld;
      this.activeWorld = world;
      try {
        this.ctx.world = world;
        this.ctx.slot = slot;
        this.ctx.params = rt.params;
        this.ctx.stats = stats;
        this.ctx.aimAngle = aimAngle;
        this.ctx.nearest = nearest;
        if (behavior.tryRecast(this.ctx)) {
          // A recast (e.g. Bastion collapse) spends no charge, so cast-reaction items must not fire.
          return true;
        }
      } finally {
        this.activeWorld = prevWorld;
      }
    }

    if (rt.charges <= 0 || behavior.canCast?.(world) === false) return false;

    rt.charges--;
    if (rt.cooldownLeft <= 0) {
      rt.cooldownLeft = rt.cooldownMax;
    }
    rt.flashTimer = 0.25;

    const prevWorld = this.activeWorld;
    this.activeWorld = world;
    try {
      this.ctx.world = world;
      this.ctx.slot = slot;
      this.ctx.params = rt.params;
      this.ctx.stats = stats;
      this.ctx.aimAngle = aimAngle;
      this.ctx.nearest = nearest;
      behavior.onCast(this.ctx);
    } finally {
      this.activeWorld = prevWorld;
    }

    world.relics.cast(world, slot);
    world.travel.cast(world, slot);
    world.arts.cast(world, this.damage, slot);
    this.hooks.runOnAbilityCast(world, slot);
    recordShadowEchoAction(world, slot === 0 ? 'ability0' : 'ability1', aimAngle);
    return true;
  }

  handleDashStep(world: World, x: number, y: number, dirX: number, dirY: number, isFinish: boolean): void {
    const p = world.player;
    if (!p.dashKind) return;
    const behavior = getAbilityBehavior(p.dashKind);
    if (!behavior) return;
    const slot: 0 | 1 = p.dashSlot === 1 ? 1 : 0;

    const prevWorld = this.activeWorld;
    this.activeWorld = world;
    try {
      this.ctx.world = world;
      this.ctx.slot = slot;
      this.ctx.params = p.abilities[slot].params;
      this.ctx.stats = world.computedWeaponStats;
      this.ctx.aimAngle = p.facingAngle;
      this.ctx.nearest = null;
      if (isFinish) {
        behavior.onDashEnd?.(this.ctx, x, y, dirX, dirY);
      } else {
        behavior.onDashTick?.(this.ctx, x, y, dirX, dirY);
      }
    } finally {
      this.activeWorld = prevWorld;
    }
  }

  handleChargeStep(world: World, dt: number, progress: number, isRelease: boolean): void {
    const p = world.player;
    if (!p.chargeKind) return;
    const behavior = getAbilityBehavior(p.chargeKind);
    if (!behavior) return;
    const slot: 0 | 1 = p.chargeSlot === 1 ? 1 : 0;

    const prevWorld = this.activeWorld;
    this.activeWorld = world;
    try {
      this.ctx.world = world;
      this.ctx.slot = slot;
      this.ctx.params = p.abilities[slot].params;
      this.ctx.stats = world.computedWeaponStats;
      this.ctx.aimAngle = p.chargeAngle;
      this.ctx.nearest = null;
      if (isRelease) {
        behavior.onChargeRelease?.(this.ctx);
      } else {
        behavior.onChargeTick?.(this.ctx, dt, progress);
      }
    } finally {
      this.activeWorld = prevWorld;
    }
  }

  replayTimeGhost(world: World, g: TimeGhost): void {
    const stats = world.computedWeaponStats;
    const params = world.player.abilities[g.slot].params;
    const dmg = Math.max(18, Math.round(stats.damage * params.damageMult * g.powerMult));
    const behavior = getAbilityBehavior(g.abilityKind);

    world.spawnRingParticle(g.x, g.y, 16, 12, g.slowRadius * 0.72, 0xfbbf24, 0.36, true);
    world.spawnRingParticle(g.x, g.y, 18, 8, g.slowRadius * 0.45, 0x38bdf8, 0.24, true);
    world.spawnParticleBurst(g.x, g.y, 24, 14, 0xfef08a, 80, 260, 2, 5, 0.16, 0.36, 100, 'spark', true);
    world.events.push('time_ghost_replay', g.x, g.y, 24, Math.cos(g.angle), Math.sin(g.angle), 1.2, 0xfbbf24);

    if (behavior?.onTimeGhostReplay) {
      const prevWorld = this.activeWorld;
      this.activeWorld = world;
      try {
        this.ctx.world = world;
        this.ctx.slot = g.slot;
        this.ctx.params = params;
        this.ctx.stats = stats;
        this.ctx.aimAngle = g.angle;
        this.ctx.nearest = null;
        behavior.onTimeGhostReplay(this.ctx, g.x, g.y, g.angle, g.powerMult);
      } finally {
        this.activeWorld = prevWorld;
      }
      return;
    }

    if (behavior) {
      const r = Math.max(145, params.radius * params.radiusMult);
      for (let k = 0; k < 6; k++) {
        world.spawnSlashLine(g.x, g.y, 24, (k / 6) * Math.PI * 2 + g.angle, r * 0.62, 0xfbbf24, 0.22);
      }
      this.damage.dealRadialBurst(world, g.x, g.y, r, dmg, 0xfbbf24, -1, 240, 145, true, 'ability');
    } else {
      this.damage.dealRadialBurst(world, g.x, g.y, 140, dmg, 0xfbbf24, -1, 200, 110, true, 'ability');
    }
  }
}
