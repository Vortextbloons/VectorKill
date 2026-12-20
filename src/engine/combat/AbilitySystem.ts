import { getAbilityBehavior, type AbilityContext } from '../../data/abilities';
import type { World } from '../world/World';
import type { CombatHooks } from './CombatHooks';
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
        this.damage.dealRadialBurst(this.activeWorld!, x, y, radius, dmg, color, excludeId, kbXY, kbZ, skipRing, 'ability'),
      getKnockbackSign: () => this.activeWorld!.statResolver.abilityKnockbackSign,
      getAbilityAccentColor: (defaultColor) =>
        this.activeWorld!.statResolver.abilityAccentColor ?? defaultColor,
    };
  }

  reset(): void {
    this.dashHitIds.clear();
  }

  triggerAbility(world: World, slot: 0 | 1): boolean {
    if (world.phase !== 'PLAYING' || world.player.hp <= 0) return false;
    const p = world.player;
    if (p.chargeTimer > 0) return false;
    const cfg = world.character.abilities[slot];
    const rt = p.abilities[slot];
    if (!cfg || !rt || rt.charges <= 0) return false;

    const behavior = getAbilityBehavior(cfg.kind);
    if (!behavior) return false;

    rt.charges--;
    if (rt.cooldownLeft <= 0) {
      rt.cooldownLeft = rt.cooldownMax;
    }
    rt.flashTimer = 0.25;

    const stats = world.computedWeaponStats;
    const nearest = world.spatialHash.queryNearest(p.x, p.y, stats.range * 1.15);
    const aimAngle = nearest
      ? Math.atan2(nearest.y - p.y, nearest.x - p.x)
      : p.facingAngle;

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

    world.travel.cast(world, slot);
    world.arts.cast(world, this.damage, slot);
    this.hooks.runOnAbilityCast(world, slot);
    return true;
  }

  handleDashStep(
    world: World,
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    isFinish: boolean,
  ): void {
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

  handleChargeStep(
    world: World,
    dt: number,
    progress: number,
    isRelease: boolean,
  ): void {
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
}
