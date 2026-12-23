import { WARD_RECHARGE_DELAY } from '../../data/items';
import type { World } from '../world/World';
import { isCombatPhase } from '../RunPhases';
import type { CombatHooks } from './CombatHooks';
import type { UpgradeMechanics } from './UpgradeMechanics';

const PLAYER_SHOVE_IMPULSE = 560;

export type RadialBurstDelegate = (
  world: World,
  x: number,
  y: number,
  radius: number,
  damage: number,
  color: number,
  excludeId: number,
  kbXY?: number,
  kbZ?: number,
  skipRing?: boolean,
  procCoeff?: number,
) => void;

/** Player-side damage intake: debt drain, mitigation, shields, feedback and death saves. */
export class PlayerDamageSystem {
  private readonly blockCtxScratch: {
    world: World;
    amount: number;
    broken: boolean;
    dx: number;
    dy: number;
    dealRadialBurst: (
      x: number,
      y: number,
      radius: number,
      damage: number,
      color: number,
      excludeId?: number,
      kbXY?: number,
      kbZ?: number,
      skipRing?: boolean,
      procCoeff?: number,
    ) => void;
  };

  constructor(
    private readonly hooks: CombatHooks,
    private readonly mechanics: UpgradeMechanics,
    radialBurst: RadialBurstDelegate,
  ) {
    this.blockCtxScratch = {
      world: null!,
      amount: 0,
      broken: false,
      dx: 0,
      dy: 0,
      dealRadialBurst: (x, y, radius, damage, color, excludeId, kbXY, kbZ, skipRing, procCoeff) => {
        radialBurst(
          this.blockCtxScratch.world,
          x,
          y,
          radius,
          damage,
          color,
          excludeId ?? -1,
          kbXY,
          kbZ,
          skipRing,
          procCoeff,
        );
      },
    };
  }

  drainDebt(world: World, dt: number): void {
    if (!world.travel.debt || world.player.hp <= 0) return;
    world.travel.drain(world, dt);
    if (world.player.hp <= 0) this.hooks.runOnFatalDamage(world);
  }

  hurtPlayer(world: World, damage: number, fromX: number, fromY: number, launchVz = 0): boolean {
    const p = world.player;
    if (p.invulnTimer > 0 || !isCombatPhase(world.phase)) return false;

    // Displacement: landed hits shove the player (and optionally launch them),
    // scaled down by displacement resist (Iron Bracer / Titan Retaliation).
    const dispScale = 1 - Math.min(0.9, Math.max(0, world.computedWeaponStats.displacementResist));
    const dirLen = Math.hypot(fromX, fromY);
    if (dirLen > 0.001 && dispScale > 0) {
      p.vx += (fromX / dirLen) * PLAYER_SHOVE_IMPULSE * dispScale;
      p.vy += (fromY / dirLen) * PLAYER_SHOVE_IMPULSE * dispScale;
      if (launchVz > 0) p.vz = Math.max(p.vz, launchVz * dispScale);
    }

    const chargeArmor =
      p.chargeTimer > 0 && (p.chargeSlot === 0 || p.chargeSlot === 1)
        ? p.abilities[p.chargeSlot].params.chargeArmorBonus
        : 0;
    const totalDr = Math.min(
      0.75,
      world.computedWeaponStats.damageReduction + chargeArmor + (p.guardTimer > 0 ? 0.2 : 0),
    );
    const mitigated = Math.max(1, Math.round(damage * (1 - totalDr)));

    // Shield barrier absorbs incoming damage before health; item hooks adjust the recharge delay.
    p.shieldDelayTimer = this.hooks.shieldRechargeDelay(world, WARD_RECHARGE_DELAY);
    let remaining = mitigated;
    let absorbedTotal = 0;
    if (p.shieldHp > 0) {
      const absorbed = Math.min(p.shieldHp, remaining);
      p.shieldHp -= absorbed;
      remaining -= absorbed;
      absorbedTotal = absorbed;
      const broken = p.shieldHp === 0;
      if (world.weaponBehavior.onBlock) {
        const ctx = this.blockCtxScratch;
        ctx.world = world;
        ctx.amount = absorbed;
        ctx.broken = broken;
        ctx.dx = fromX;
        ctx.dy = fromY;
        world.weaponBehavior.onBlock(ctx);
      }
      world.spawnRingParticle(p.x, p.y, 20, 16, broken ? 74 : 48, 0x5eead4, 0.22, true);
      world.spawnParticleBurst(p.x, p.y, 28, broken ? 16 : 5, 0x99f6e4, 75, 210, 2, 4, 0.15, 0.38, 330, 'spark', true);
      world.events.push(broken ? 'shield_break' : 'shield_block', p.x, p.y, 24, fromX, fromY, absorbed, 0x5eead4);
      if (remaining === 0) {
        if (broken) this.hooks.runOnShieldBroken(world);
        world.travel.hurt(world, fromX, fromY, false);
        world.recordPlayerHit(mitigated, absorbedTotal);
        this.hooks.runOnPlayerDamaged(world);
        // Shield-absorbed hits still count as being hit for mutation reactions (Titan/Adrenaline).
        this.hooks.runOnPlayerHurt(world);
        p.invulnTimer = 0.65;
        world.addShake(broken ? 6 : 3, fromX, fromY);
        world.addHitStop(0.032);
        world.addScreenFlash(0x5eead4, broken ? 0.15 : 0.07);
        // Storm Aegis: taking a hit while the barrier holds discharges what remains.
        this.mechanics.dischargeStormAegis(world);
        return true;
      }
    }
    remaining = world.travel.defer(world, remaining);
    const lostHp = Math.min(p.hp, remaining);
    p.hp = Math.max(0, p.hp - remaining);
    world.recordPlayerHit(mitigated, absorbedTotal + lostHp);
    world.travel.hurt(world, fromX, fromY, true);

    // Storm Aegis: a hit that reaches HP still discharges any barrier that held.
    this.mechanics.dischargeStormAegis(world);

    if (p.hp <= 0 && this.hooks.runOnFatalDamage(world)) {
      return true;
    }

    this.hooks.runOnPlayerDamaged(world);
    this.hooks.runOnPlayerHurt(world);

    p.invulnTimer = 0.65;
    p.hitFlashTimer = 0.16;
    world.addShake(13, fromX, fromY);
    world.addHitStop(0.042);
    world.addScreenFlash(0xef4444, 0.44);
    world.spawnParticleBurst(p.x, p.y, 24, 15, 0xef4444, 100, 290, 2.2, 5.5, 0.18, 0.42, 260, 'spark', true);
    world.spawnParticleBurst(p.x, p.y, 20, 7, 0x7f1d1d, 70, 190, 3, 6, 0.22, 0.44, 340, 'shard', false);
    world.spawnRingParticle(p.x, p.y, 12, 10, 68, 0xef4444, 0.26, true);
    world.spawnRingParticle(p.x, p.y, 18, 6, 40, 0xfef2f2, 0.18, true);
    world.spawnSlashLine(p.x, p.y, 26, Math.atan2(fromY, fromX) + 0.35, 48, 0xef4444, 0.2);
    world.spawnSlashLine(p.x, p.y, 26, Math.atan2(fromY, fromX) - 0.55, 34, 0xfca5a5, 0.16);
    const fl = Math.hypot(fromX, fromY) || 1;
    world.playerDeathDirX = fromX / fl;
    world.playerDeathDirY = fromY / fl;
    world.events.push('player_hurt', p.x, p.y, 24, fromX, fromY, lostHp, 0xef4444);
    world.acquireDamageNumber(p.x, p.y, 52, lostHp, false, false, false);
    return true;
  }
}
