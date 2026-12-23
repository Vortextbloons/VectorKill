import { getPassiveBehavior } from '../../data/passives';
import type { CharacterCombatHookContext, CharacterStatusHookContext } from '../../data/passives/types';
import type { DamageSource, Enemy } from '../../data/types';
import type { World } from '../world/World';
import type { DamageSystem } from './DamageSystem';
import { triggerPrismConduitProc } from './mechanics/prismConduits';
import type { WeaponSystem } from './WeaponSystem';

/**
 * Bridges shared combat pipeline events to content-owned character lifecycle
 * hooks (passive definitions). Keeps character IDs out of DamageSystem /
 * CombatSystem and reuses contexts so reaction dispatch stays zero-allocation.
 */
export class CharacterReactions {
  private worldRef: World | null = null;

  private readonly triggerPrismConduit = (x: number, y: number, z: number, color: number, baseDamage: number): void => {
    const w = this.worldRef;
    if (!w) return;
    triggerPrismConduitProc(w, x, y, z, color, baseDamage, this.damage, this.weapons);
  };

  private readonly critCtx: CharacterCombatHookContext = {
    enemy: null!,
    player: null!,
    source: 'projectile',
    isCrit: false,
    color: 0,
    weaponDamage: 0,
    triggerPrismConduit: this.triggerPrismConduit,
  };

  private readonly statusCtx: CharacterStatusHookContext = {
    enemy: null!,
    player: null!,
    status: 'burn',
    color: 0,
    weaponDamage: 0,
    triggerPrismConduit: this.triggerPrismConduit,
  };

  constructor(
    private readonly damage: DamageSystem,
    private readonly weapons: WeaponSystem,
  ) {}

  onPlayerCrit(
    world: World,
    enemy: Enemy,
    source: DamageSource,
    color: number | undefined,
    weaponDamage: number,
  ): void {
    const behavior = getPassiveBehavior(world.character.passive.id);
    if (!behavior.onPlayerCrit) return;
    const ctx = this.critCtx;
    this.worldRef = world;
    ctx.enemy = enemy;
    ctx.player = world.player;
    ctx.source = source;
    ctx.isCrit = true;
    ctx.color = color ?? 0;
    ctx.weaponDamage = weaponDamage;
    try {
      behavior.onPlayerCrit(ctx);
    } finally {
      this.worldRef = null;
      ctx.enemy = null!;
      ctx.player = null!;
    }
  }

  onStatusApplied(world: World, enemy: Enemy, status: 'burn' | 'bleed', color: number, weaponDamage: number): void {
    const behavior = getPassiveBehavior(world.character.passive.id);
    if (!behavior.onStatusApplied) return;
    const ctx = this.statusCtx;
    this.worldRef = world;
    ctx.enemy = enemy;
    ctx.player = world.player;
    ctx.status = status;
    ctx.color = color;
    ctx.weaponDamage = weaponDamage;
    try {
      behavior.onStatusApplied(ctx);
    } finally {
      this.worldRef = null;
      ctx.enemy = null!;
      ctx.player = null!;
    }
  }
}
