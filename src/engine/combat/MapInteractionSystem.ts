import { RALLY_HASTE_MULT, applyBurnStack, outgoingDamage } from './StatusEffectSystem';
import { BURN_DURATION } from '../../data/items';
import { ELITE_MODIFIERS, getEnemyArchetype } from '../../data/enemies';
import type { BrazierState, Enemy, ShrineState } from '../../data/types';
import { damageBrazier, damagePillar } from '../PhysicsSystem';
import { spawnChest, spawnXpGem } from '../LootSystem';
import type { World } from '../world/World';
import { applyDamagePolicyInto, createDamageRequest } from './DamagePolicies';
import type { DamageSystem } from './DamageSystem';

/** World-object interactions: braziers, shrines, and arena map triggers. */
export class MapInteractionSystem {
  constructor(private readonly damage: DamageSystem) {}

  updateMapInteractions(world: World, dt: number, spawnAmbush: (x: number, y: number, count: number) => void): void {
    const p = world.player;

    for (let i = 0; i < world.braziers.length; i++) {
      const b = world.braziers[i]!;
      if (b.destroyed) {
        b.respawnLeft -= dt;
        if (b.respawnLeft <= 0) {
          b.destroyed = false;
          b.ignited = false;
          b.hp = b.maxHp;
          b.respawnLeft = 0;
          world.spawnRingParticle(b.x, b.y, 8, 8, b.radius * 2.1, 0xf97316, 0.35, true);
        }
        continue;
      }
      if (b.ignited) {
        b.igniteTimer -= dt;
        if (b.igniteTimer <= 0) {
          this.detonateBrazier(world, b);
        }
      }
    }

    for (let i = 0; i < world.shrines.length; i++) {
      const s = world.shrines[i]!;
      s.pulseTimer += dt * 2.4;

      if (s.cooldownLeft > 0) {
        s.cooldownLeft = Math.max(0, s.cooldownLeft - dt);
        s.chargeProgress = 0;
        continue;
      }

      const dx = p.x - s.x;
      const dy = p.y - s.y;
      const craneAtShrine =
        world.travel.crane > 0 && Math.hypot(world.travel.craneX - s.x, world.travel.craneY - s.y) <= s.radius;
      const inside = dx * dx + dy * dy <= s.radius * s.radius || craneAtShrine;

      if (inside) {
        const rate = craneAtShrine ? 2 : 1;
        s.chargeProgress = Math.min(1, s.chargeProgress + (dt * rate) / s.chargeTime);
        s.tickSoundTimer -= dt;
        if (s.tickSoundTimer <= 0 && s.chargeProgress < 1) {
          s.tickSoundTimer = 0.28;
          world.events.push('shrine_charge', s.x, s.y, 20, 0, 0, s.chargeProgress, s.color);
          world.spawnRingParticle(s.x, s.y, 8, s.radius * 0.9, s.radius * 0.35, s.color, 0.26, true);
        }
        if (s.chargeProgress >= 1) {
          this.activateShrine(world, s, spawnAmbush);
        }
      } else if (s.chargeProgress > 0) {
        s.chargeProgress = Math.max(0, s.chargeProgress - dt * 0.45);
      }
    }
  }

  detonateBrazier(world: World, b: BrazierState): void {
    b.ignited = false;
    b.destroyed = true;
    b.respawnLeft = b.respawnTime;

    world.addShake(12.5, 0, 1);
    world.addHitStop(0.03);
    // Fueled blast: a burning enemy caught in the explosion expands it and spreads burn.
    const probeCount = world.spatialHash.queryRadius(b.x, b.y, b.blastRadius * 1.3, world.queryScratch);
    let fuelDps = 0;
    for (let i = 0; i < probeCount; i++) {
      const e = world.queryScratch[i]!;
      if (e.state === 'alive' && e.burnTimer > 0) fuelDps = Math.max(fuelDps, e.burnDps);
    }
    const fueled = fuelDps > 0;
    const blastR = fueled ? b.blastRadius * 1.3 : b.blastRadius;
    world.addShake(fueled ? 16 : 13.5, 0, 1);
    world.addHitStop(fueled ? 0.042 : 0.032);
    world.addScreenFlash(0xf97316, fueled ? 0.28 : 0.2);
    world.spawnRingParticle(b.x, b.y, 12, 22, blastR * 1.12, 0xf97316, 0.44, true);
    world.spawnRingParticle(b.x, b.y, 16, 12, blastR * 0.68, 0xfef08a, 0.28, true);
    world.spawnRingParticle(b.x, b.y, 20, 6, blastR * 0.42, 0xffffff, 0.18, true);
    const rays = fueled ? 8 : 6;
    for (let k = 0; k < rays; k++) {
      const a = (k / rays) * Math.PI * 2 + 0.2;
      world.spawnSlashLine(
        b.x + Math.cos(a) * 14,
        b.y + Math.sin(a) * 14,
        22,
        a,
        blastR * 0.66,
        k % 2 === 0 ? 0xfef08a : 0xf97316,
        0.24,
      );
    }
    world.spawnParticleBurst(b.x, b.y, 22, fueled ? 40 : 30, 0xf97316, 140, 420, 3.2, 8, 0.26, 0.6, 240, 'spark', true);
    world.spawnParticleBurst(
      b.x,
      b.y,
      18,
      fueled ? 18 : 14,
      0xfef08a,
      95,
      290,
      2.5,
      5.5,
      0.2,
      0.44,
      150,
      'ember',
      true,
    );
    world.spawnParticleBurst(b.x, b.y, 24, 12, 0x3f2e24, 110, 320, 3.5, 7.5, 0.28, 0.56, 420, 'shard', false);
    world.spawnParticleBurst(b.x, b.y, 10, fueled ? 16 : 12, 0x1a0f0a, 60, 210, 8, 19, 0.36, 0.72, 15, 'dust', false);
    world.spawnDecal(b.x, b.y, blastR * 0.62, 0x1a0f0a, 'scorch', 20, 0.66);
    world.events.push('brazier_explode', b.x, b.y, 18, 0, 0, fueled ? 1.3 : 1, 0xf97316);
    world.ordnance.queueFuse(world, b.x, b.y, blastR, b.blastDamage, 0xf97316, 'brazier');

    const count = world.spatialHash.queryRadius(b.x, b.y, blastR, world.queryScratch);
    for (let i = 0; i < count; i++) {
      const e = world.queryScratch[i]!;
      if (e.state !== 'alive') continue;
      if (fueled && e.burnTimer <= 0) {
        applyBurnStack(e, Math.max(6, fuelDps), BURN_DURATION);
        world.spawnParticleBurst(e.x, e.y, e.z + 20, 4, 0xfb923c, 40, 130, 1.8, 3.6, 0.14, 0.3, -50, 'ember', true);
      }
      this.damage.applyDamage(
        world,
        createDamageRequest('collision', {
          source: 'brazier',
          target: e,
          baseDamage: b.blastDamage,
          dirX: e.x - b.x,
          dirY: e.y - b.y,
          forceCritDisplay: true,
          knockbackXY: 380,
          knockbackZ: 220,
        }),
      );
    }

    for (let i = 0; i < world.braziers.length; i++) {
      const other = world.braziers[i]!;
      if (other.id === b.id || other.destroyed || other.ignited) continue;
      const dx = other.x - b.x;
      const dy = other.y - b.y;
      const r = blastR * 1.05;
      if (dx * dx + dy * dy <= r * r) {
        damageBrazier(world, other, other.maxHp + 1, dx, dy);
      }
    }
  }

  activateShrine(world: World, s: ShrineState, spawnAmbush: (x: number, y: number, count: number) => void): void {
    const p = world.player;
    s.chargeProgress = 0;
    s.cooldownLeft = s.cooldown;
    world.shrinesActivated++;

    world.addShake(12.5, 0, -1);
    world.addScreenFlash(s.color, 0.32);
    world.spawnLightningBolt(s.x, s.y, 340, s.x, s.y, 24, s.color, 0.32);
    world.spawnRingParticle(s.x, s.y, 12, 20, 340, s.color, 0.62, true);
    world.spawnRingParticle(s.x, s.y, 16, 12, 210, 0xffffff, 0.42, true);
    world.spawnRingParticle(s.x, s.y, 20, 8, 120, s.color, 0.3, true);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      world.spawnSlashLine(s.x, s.y, 26, a, 125, k % 2 === 0 ? 0xffffff : s.color, 0.28);
    }
    world.spawnParticleBurst(s.x, s.y, 28, 34, s.color, 130, 390, 3, 7.5, 0.3, 0.76, 180, 'spark', true);
    world.spawnParticleBurst(s.x, s.y, 20, 14, 0xffffff, 70, 220, 2.2, 5, 0.28, 0.62, -90, 'ember', true);
    world.events.push('shrine_activate', s.x, s.y, 28, 0, 0, 1, s.color);

    if (s.kind === 'wrath') {
      p.wrathBuffTimer = Math.max(p.wrathBuffTimer, 10);
      world.recomputeStats();
      const novaR = 420;
      const count = world.spatialHash.queryRadius(s.x, s.y, novaR, world.queryScratch);
      for (let i = 0; i < count; i++) {
        const e = world.queryScratch[i]!;
        if (e.state !== 'alive') continue;
        this.damage.applyDamage(
          world,
          createDamageRequest('explosion', {
            source: 'shrine',
            target: e,
            baseDamage: 95,
            dirX: e.x - s.x,
            dirY: e.y - s.y,
            forceCritDisplay: true,
            knockbackXY: 340,
            knockbackZ: 200,
          }),
        );
      }
      world.spawnRingParticle(s.x, s.y, 12, 28, novaR, 0xfef08a, 0.48, true);
    } else if (s.kind === 'renewal') {
      const healAmt = Math.round(p.maxHp * 0.35);
      world.healPlayer(healAmt);
      world.acquireDamageNumber(p.x, p.y, 58, healAmt, false, false, true);
      const count = world.spatialHash.queryRadius(s.x, s.y, 360, world.queryScratch);
      for (let i = 0; i < count; i++) {
        const e = world.queryScratch[i]!;
        if (e.state !== 'alive') continue;
        const dx = e.x - s.x;
        const dy = e.y - s.y;
        const d = Math.hypot(dx, dy) || 1;
        const resist = 1 - e.displacementResist;
        e.vx += (dx / d) * 360 * resist;
        e.vy += (dy / d) * 360 * resist;
        e.vz = Math.max(e.vz, 130);
      }
    } else if (s.kind === 'gale') {
      p.slipstreamTimer = Math.max(p.slipstreamTimer, 4.5);
      p.momentum = 1;
      world.recomputeStats();
      for (let i = 0; i < world.activeGemCount; i++) {
        const gem = world.xpGems[i]!;
        if (gem.active) {
          gem.magnetized = true;
        }
      }
      const count = world.spatialHash.queryRadius(s.x, s.y, 360, world.queryScratch);
      for (let i = 0; i < count; i++) {
        const e = world.queryScratch[i]!;
        if (e.state !== 'alive') continue;
        this.damage.applyDamage(
          world,
          createDamageRequest('explosion', {
            source: 'shrine',
            target: e,
            baseDamage: 60,
            dirX: e.x - s.x,
            dirY: e.y - s.y,
            forceCritDisplay: true,
          }),
        );
      }
    } else if (s.kind === 'bounty') {
      for (let i = 0; i < 8; i++) {
        spawnXpGem(world, s.x, s.y, 10);
      }
      spawnChest(world, s.x, s.y, 'shrine');
      spawnAmbush(s.x, s.y, 10);
    }
  }
}
