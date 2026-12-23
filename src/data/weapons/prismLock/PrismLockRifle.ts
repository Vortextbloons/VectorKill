import { createDamageRequest } from '../../../engine/combat/DamagePolicies';
import { PrismMagazine } from './magazine';
import {
  createLensSlot,
  lensCrossed as lensCrossedFn,
  findWarpPartner as findWarpPartnerFn,
  plantMirrorLens as plantMirrorLensFn,
} from './lenses';
import { createMineSlot, spawnPrismMine as spawnMineFn, detonateMine as detonateMineFn, tickPrismMines } from './mines';
import { sweepPrismParry } from './parry';
import { triggerPrismShift as runPrismShift } from './shift';
import {
  fireFacetShard as fireShardFn,
  triggerDetonatorSplash as runDetonatorSplash,
  tryRecycleRefund as runRecycleRefund,
  triggerChromaticCollapse as runChromaticCollapse,
} from './projectileEffects';
import { tryPrismCageBounce } from '../../../engine/combat/mechanics/prismConduits';
import { applySlowEffect } from '../../../engine/combat/StatusEffectSystem';
import { damagePillar } from '../../../engine/physics/WorldObstacles';
import type { WeaponWorld } from '../../../engine/world/WorldPorts';
import type { DamageRequest, Enemy, EnemyProjectile, PillarState, Projectile } from '../../types';
import type {
  MirrorLensState,
  PrismDecoyState,
  PrismFacetId,
  PrismMineState,
  PrismNodeState,
  PrismWeaponPort,
  PrismWireState,
  WeaponCombatPort,
  WeaponFireContext,
  WeaponUpdateContext,
} from '../../weaponBehavior';
import {
  MAX_MIRROR_LENSES,
  MAX_PRISM_MINES,
  PRISM_BASE_MAG,
  PRISM_OVERCLOCKED_SPOOL_AMMO_PER_EXTRA_STACK,
  PRISM_OVERCLOCKED_SPOOL_BASE_AMMO,
  PRISM_BASE_RELOAD,
  PRISM_DETONATOR_BASE_RADIUS,
  PRISM_FRACTURE_BASE_CAP,
  PRISM_FRACTURE_DURATION,
  PRISM_LENS_BASE_DURATION,
  PRISM_LENS_BASE_HALF_WIDTH,
  PRISM_LENS_BASE_MAX,
  PRISM_LENS_CORRIDOR_RANGE,
  PRISM_LENS_PLACE_DIST,
  PRISM_REFRACT_DURATION,
  PRISM_REFRACT_KB_MULT,
  PRISM_REFRACT_SHOT_SPEED,
  PRISM_REFRACT_SLOW,
  distToSegmentSq,
  getFacetProfile,
  segmentCrossesLens,
} from './config';

const MAX_PRISM_WIRES = 12;
const MAX_PRISM_NODES = 6;

export class PrismLockRifle implements PrismWeaponPort {
  readonly isPrismWeapon = true as const;
  readonly previewSound = 'prism_shift' as const;

  readonly lenses: MirrorLensState[] = Array.from({ length: MAX_MIRROR_LENSES }, (_, i) => createLensSlot(i));
  readonly mines: PrismMineState[] = Array.from({ length: MAX_PRISM_MINES }, () => createMineSlot());
  readonly wires: PrismWireState[] = Array.from({ length: MAX_PRISM_WIRES }, () => ({
    active: false,
    ax: 0,
    ay: 0,
    bx: 0,
    by: 0,
    life: 0,
    maxLife: 2,
    tickTimer: 0,
    damage: 6,
  }));
  readonly nodes: PrismNodeState[] = Array.from({ length: MAX_PRISM_NODES }, () => ({
    active: false,
    x: 0,
    y: 0,
    life: 0,
    maxLife: 3,
    cooldown: 0,
    facet: 0 as PrismFacetId,
  }));
  readonly decoy: PrismDecoyState = {
    active: false,
    x: 0,
    y: 0,
    angle: 0,
    life: 0,
    maxLife: 2,
    flashTimer: 0,
  };

  facet: PrismFacetId = 0;
  prevFacet: PrismFacetId = 0;
  readonly mag = new PrismMagazine();

  shiftFlash = 0;
  parryTimer = 0;
  parryRadius = 120;
  parryShield = 6;
  echoTimer = 0;
  recycleWindow = 0;
  recycleCount = 0;

  triadMask = 0;
  triadWindow = 0;
  triadTimer = 0;
  corridorTick = 0;
  corridorActive = false;
  corridorA = -1;
  corridorB = -1;
  nextLensOrder = 0;
  lensOrder: number[] = [-1, -1, -1, -1];
  hasArmedMine = false;
  enemyScratch: Enemy[] = new Array<Enemy>(128);
  // Mutation runtime state (zero-alloc)
  overclockHeat = 0;
  ventLockTimer = 0;
  heatDecayDelay = 0;
  debtHitCounter = 0;
  prismCharges = 0;
  lastPlayerHp = -1;
  lastHitEnemyX = 0;
  lastHitEnemyY = 0;
  hasLastHitEnemy = false;
  wireWrite = 0;
  nodeWrite = 0;

  // Reusable zero-allocation DamageRequests
  readonly splashReq: DamageRequest = createDamageRequest('explosion', {
    source: 'radial_burst',
    target: null!,
    baseDamage: 0,
    dirX: 0,
    dirY: 0,
  });
  readonly crossReq: DamageRequest = createDamageRequest('secondaryEffect', {
    source: 'radial_burst',
    target: null!,
    baseDamage: 0,
    dirX: 0,
    dirY: 0,
  });
  readonly corridorReq: DamageRequest = createDamageRequest('secondaryEffect', {
    source: 'ability',
    target: null!,
    baseDamage: 0,
    dirX: 0,
    dirY: 0,
  });
  readonly collapseReq: DamageRequest = createDamageRequest('explosion', {
    source: 'shatter',
    target: null!,
    baseDamage: 0,
    dirX: 0,
    dirY: 0,
  });

  getFacet(): PrismFacetId {
    return this.facet;
  }
  getAmmo(): number {
    return this.mag.ammo;
  }
  getMaxAmmo(): number {
    return this.mag.maxAmmo;
  }
  isReloading(): boolean {
    return this.mag.reloading;
  }
  getReloadProgress(): number {
    return this.mag.getReloadProgress();
  }
  getTriadTimer(): number {
    return this.triadTimer;
  }
  getShiftFlash(): number {
    return this.shiftFlash;
  }
  getParryTimer(): number {
    return this.parryTimer;
  }
  getCorridorActive(): boolean {
    return this.corridorActive;
  }
  getPrismCharges(): number {
    return this.prismCharges;
  }
  getOverclockHeat(): number {
    return this.overclockHeat;
  }
  getActiveLensCount(): number {
    let n = 0;
    for (let i = 0; i < MAX_MIRROR_LENSES; i++) if (this.lenses[i]!.active) n++;
    return n;
  }

  getLinkedLenses(): [number, number] {
    return [this.corridorA, this.corridorB];
  }

  reset(): void {
    this.facet = 0;
    this.prevFacet = 0;
    this.mag.reset();
    this.shiftFlash = 0;
    this.parryTimer = 0;
    this.echoTimer = 0;
    this.recycleWindow = 0;
    this.recycleCount = 0;
    this.triadMask = 0;
    this.triadWindow = 0;
    this.triadTimer = 0;
    this.corridorTick = 0;
    this.corridorActive = false;
    this.corridorA = -1;
    this.corridorB = -1;
    this.hasArmedMine = false;
    this.nextLensOrder = 0;
    for (let i = 0; i < MAX_MIRROR_LENSES; i++) {
      this.lenses[i]!.active = false;
      this.lenses[i]!.isDome = false;
      this.lenses[i]!.isOrbit = false;
      this.lensOrder[i] = -1;
    }
    for (let i = 0; i < MAX_PRISM_MINES; i++) {
      this.mines[i]!.active = false;
    }
    for (let i = 0; i < MAX_PRISM_WIRES; i++) this.wires[i]!.active = false;
    for (let i = 0; i < MAX_PRISM_NODES; i++) this.nodes[i]!.active = false;
    this.decoy.active = false;
    this.overclockHeat = 0;
    this.ventLockTimer = 0;
    this.heatDecayDelay = 0;
    this.debtHitCounter = 0;
    this.prismCharges = 0;
    this.lastPlayerHp = -1;
    this.hasLastHitEnemy = false;
  }

  syncPlayerFields(world: WeaponWorld): void {
    const p = world.player;
    p.prismFacet = this.facet;
    p.prismReloading = this.mag.reloading;
    p.prismReloadProgress = this.getReloadProgress();
    p.prismAmmoRatio = this.mag.maxAmmo > 0 ? this.mag.ammo / this.mag.maxAmmo : 1;
    p.prismTriadActive = this.triadTimer > 0;
    p.prismShiftFlash = this.shiftFlash;
  }

  getFractureCap(world: WeaponWorld): number {
    return PRISM_FRACTURE_BASE_CAP + 2 * world.getSkillRank('ky_alc_1');
  }

  applyFractureMarks(world: WeaponWorld, enemy: Enemy, amount: number): void {
    if (amount <= 0 || enemy.state !== 'alive') return;
    const cap = this.getFractureCap(world);
    const prev = enemy.fractureMarks ?? 0;
    enemy.fractureMarks = Math.min(cap, prev + amount);
    const debtExtend = world.getMutationStacks('prismatic_debt') > 0 ? this.prismCharges * 0.8 : 0;
    enemy.fractureTimer = PRISM_FRACTURE_DURATION + debtExtend;
    if (enemy.fractureMarks >= cap && prev < cap) {
      world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 24, 6, 30, 0x22d3ee, 0.22, true);
    }
  }

  /**
   * Circular Prism Gem field check: triggers when a segment enters or sits inside the gem's radius.
   * Works omnidirectionally in 2.5D isometric space!
   */
  lensCrossed(lens: MirrorLensState, x0: number, y0: number, x1: number, y1: number, pad = 0, thick = 0): boolean {
    return lensCrossedFn(lens, x0, y0, x1, y1, pad, thick);
  }

  findWarpPartner(excludeIdx: number): MirrorLensState | null {
    return findWarpPartnerFn(this, excludeIdx);
  }

  triggerDebtShatter(world: WeaponWorld): void {
    if (this.prismCharges <= 0) return;
    const debtStacks = Math.max(1, world.getMutationStacks('prismatic_debt'));
    const p = world.player;
    const charges = this.prismCharges;
    this.prismCharges = 0;
    const rad = 140 + charges * 28 + (debtStacks - 1) * 18;
    // Extra ranks restore shield on shatter!
    if (debtStacks >= 2) {
      const shGain = charges * 2 * (debtStacks - 1);
      if (p.shieldMax > 0) p.shieldHp = Math.min(p.shieldMax, p.shieldHp + shGain);
      else {
        p.temporaryShield = Math.min(50, p.temporaryShield + shGain);
        world.recomputeStats();
        p.shieldHp = Math.min(p.shieldMax, p.shieldHp + shGain);
      }
    }
    world.spawnRingParticle(p.x, p.y, 18, 12, rad, 0xc084fc, 0.34, true);
    world.spawnParticleBurst(p.x, p.y, 20, 10 + charges * 3, 0x22d3ee, 80, 260, 2, 4.5, 0.14, 0.34, 120, 'shard', true);
    world.events.push('prism_collapse', p.x, p.y, 20, 0, 0, charges, 0xc084fc);
    const rSq = rad * rad;
    let ei = 0;
    while (ei < world.activeEnemyProjectileCount) {
      const ep = world.enemyProjectiles[ei]!;
      const dx = ep.x - p.x;
      const dy = ep.y - p.y;
      if (dx * dx + dy * dy <= rSq) {
        world.releaseEnemyProjectile(ei);
        continue;
      }
      ei++;
    }
    const cnt = world.spatialHash.queryRadius(p.x, p.y, rad, this.enemyScratch);
    for (let i = 0; i < cnt; i++) {
      const e = this.enemyScratch[i]!;
      if (e.state !== 'alive') continue;
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const res = 1 - e.displacementResist;
      e.vx += (dx / d) * (240 + charges * 40) * res;
      e.vy += (dy / d) * (240 + charges * 40) * res;
      applySlowEffect(e, 2.0, 0.35);
      if (debtStacks >= 2) this.applyFractureMarks(world, e, Math.min(4, debtStacks));
    }
  }

  startReload(world: WeaponWorld, port: WeaponCombatPort): void {
    if (!this.mag.beginReload(world, this.hasArmedMine)) return;
    const p = world.player;
    world.events.push('prism_reload_start', p.x, p.y, 26, 0, 0, this.facet, getFacetProfile(this.facet).color);
    world.spawnParticleBurst(
      p.x,
      p.y,
      26,
      10,
      getFacetProfile(this.facet).color,
      55,
      165,
      1.8,
      3.8,
      0.14,
      0.3,
      90,
      'shard',
      true,
    );

    // Branch 1 — Shatter Reload: emptying the clip triggers a control crystal pulse
    const mag3 = world.getSkillRank('ky_mag_3');
    if (mag3 > 0) {
      const radius = 130 + 25 * mag3;
      const dmg = Math.round(world.computedWeaponStats.damage * (1.0 + 0.5 * mag3));
      const col = getFacetProfile(this.facet).color;
      world.spawnRingParticle(p.x, p.y, 16, 14, radius, col, 0.32, true);
      world.spawnRingParticle(p.x, p.y, 22, 8, radius * 0.68, 0xffffff, 0.24, true);
      world.spawnParticleBurst(p.x, p.y, 20, 14, col, 80, 260, 2, 4.8, 0.16, 0.34, 140, 'shard', true);
      world.addShake(4.2, 0, 1);

      const cnt = world.spatialHash.queryRadius(p.x, p.y, radius, this.enemyScratch);
      for (let i = 0; i < cnt; i++) {
        const e = this.enemyScratch[i]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        this.applyFractureMarks(world, e, mag3);
        applySlowEffect(e, 2.2, 0.35);
        this.splashReq.target = e;
        this.splashReq.baseDamage = dmg;
        this.splashReq.dirX = e.x - p.x;
        this.splashReq.dirY = e.y - p.y;
        this.splashReq.knockbackXY = 210 + 45 * mag3;
        this.splashReq.knockbackZ = mag3 >= 3 ? 175 : 80 + 20 * mag3;
        this.splashReq.procCoeff = 0.5;
        this.splashReq.color = col;
        port.applyDamage(this.splashReq);
      }
      // Shatter Reload rank 2+: erase nearby enemy shots on natural reload!
      if (mag3 >= 2) {
        const rSq = radius * radius;
        let ei = 0;
        while (ei < world.activeEnemyProjectileCount) {
          const ep = world.enemyProjectiles[ei]!;
          const dx = ep.x - p.x;
          const dy = ep.y - p.y;
          if (dx * dx + dy * dy <= rSq) {
            world.spawnParticleBurst(ep.x, ep.y, ep.z, 4, col, 40, 130, 1.4, 2.8, 0.1, 0.2, 40, 'shard', true);
            world.releaseEnemyProjectile(ei);
            continue;
          }
          ei++;
        }
      }

      // Chip nearby pillars
      for (let i = 0; i < world.pillars.length; i++) {
        const pil = world.pillars[i]!;
        if (pil.destroyed) continue;
        const dx = pil.x - p.x;
        const dy = pil.y - p.y;
        if (dx * dx + dy * dy <= (radius + pil.radius) * (radius + pil.radius)) {
          const d = Math.hypot(dx, dy) || 1;
          damagePillar(world as any, pil, dmg * 0.9, dx / d, dy / d);
        }
      }
    }
  }

  completeReload(world: WeaponWorld): void {
    this.mag.completeReload(world);
    const p = world.player;
    const prof = getFacetProfile(this.facet);
    world.events.push('prism_reload_done', p.x, p.y, 26, 0, 0, this.facet, prof.color);
    world.spawnRingParticle(p.x, p.y, 26, 36, 12, prof.color, 0.22, true);
    world.spawnParticleBurst(p.x, p.y, 26, 8, prof.coreColor, 35, 110, 1.5, 3.2, 0.1, 0.22, 20, 'spark', true);

    // Branch 1 Keystone — Spent-Core Mine: toss spent crystal core forward!
    if (world.getSkillRank('ky_mag_key') > 0) {
      this.spawnPrismMine(world, p.facingAngle);
    }
  }

  spawnPrismMine(world: WeaponWorld, angle: number): void {
    spawnMineFn(this, world, angle);
  }

  detonateMine(world: WeaponWorld, mine: PrismMineState, port: WeaponCombatPort): void {
    detonateMineFn(this, world, mine, port);
  }

  fireFacetShard(
    world: WeaponWorld,
    port: WeaponCombatPort,
    x: number,
    y: number,
    z: number,
    angle: number,
    facet: PrismFacetId,
    isEcho: boolean,
    damageScale = 1,
    procScale = 1,
  ): Projectile | null {
    return fireShardFn(this, world, port, x, y, z, angle, facet, isEcho, damageScale, procScale);
  }

  onUpdate(ctx: WeaponUpdateContext): void {
    const { world, dt } = ctx;
    const p = world.player;

    if (this.shiftFlash > 0) this.shiftFlash = Math.max(0, this.shiftFlash - dt);
    if (this.echoTimer > 0) this.echoTimer = Math.max(0, this.echoTimer - dt);
    if (this.triadWindow > 0) {
      this.triadWindow = Math.max(0, this.triadWindow - dt);
      if (this.triadWindow === 0) this.triadMask = 0;
    }
    if (this.triadTimer > 0) {
      this.triadTimer = Math.max(0, this.triadTimer - dt);
      if (this.triadTimer === 0) world.recomputeStats();
    }
    if (p.prismSurgeTimer && p.prismSurgeTimer > 0) {
      p.prismSurgeTimer = Math.max(0, p.prismSurgeTimer - dt);
      if (p.prismSurgeTimer === 0) {
        p.prismSurgeAspdBonus = 0;
        world.recomputeStats();
      }
    }
    if (this.recycleWindow > 0) {
      this.recycleWindow = Math.max(0, this.recycleWindow - dt);
      if (this.recycleWindow === 0) this.recycleCount = 0;
    }

    // Prismatic Debt: shatter charges if Kyoka took HP damage
    if (this.lastPlayerHp >= 0 && p.hp < this.lastPlayerHp && this.prismCharges > 0) {
      this.triggerDebtShatter(world);
    }
    this.lastPlayerHp = p.hp;

    // Overclocked Spool heat decay & vent lock
    if (this.ventLockTimer > 0) this.ventLockTimer = Math.max(0, this.ventLockTimer - dt);
    if (this.heatDecayDelay > 0) {
      this.heatDecayDelay = Math.max(0, this.heatDecayDelay - dt);
    } else if (this.overclockHeat > 0) {
      this.overclockHeat = Math.max(0, this.overclockHeat - dt * 0.45);
      if (world.getMutationStacks('overclocked_spool') > 0 && (p.prismSurgeTimer ?? 0) <= 0) {
        p.prismSurgeAspdBonus = this.overclockHeat * 1.2;
      }
    }

    // Refractive Overheat passive: continuous 0-100% thermal band engine (no mag / no reload!)
    if (p.thermalActive) {
      const heatSinks = world.getSkillRank('ro_pas_1');
      if (p.thermalOverheated) {
        p.thermalVentTimer = Math.max(0, (p.thermalVentTimer ?? 0) - dt);
        p.thermalHeat = Math.max(0, (p.thermalHeat ?? 0) - dt * (70 + heatSinks * 10));
        if (world.rng.combat.next() < dt * 16) {
          world.spawnParticleBurst(p.x, p.y, 26, 2, 0xe2e8f0, 40, 110, 2, 4.5, 0.14, 0.28, -40, 'dust', false);
        }
        if (p.thermalVentTimer <= 0 || p.thermalHeat <= 0) {
          p.thermalOverheated = false;
          p.thermalHeat = 0;
          world.events.push('thermal_vent', p.x, p.y, 26, 0, 0, 0, 0x22d3ee);
        }
      } else {
        if ((p.thermalDecayDelay ?? 0) > 0) {
          p.thermalDecayDelay = Math.max(0, (p.thermalDecayDelay ?? 0) - dt);
        } else if ((p.thermalHeat ?? 0) > 0) {
          p.thermalHeat = Math.max(0, (p.thermalHeat ?? 0) - dt * (18 * (1 + heatSinks * 0.12)));
        }
      }
      // Map heat band (0-40 Primer [0], 40-75 Lance [2], 75-100 Detonator [1])
      const prevFacet = this.facet;
      const heat = p.thermalHeat ?? 0;
      if ((p.thermalDopplerTimer ?? 0) > 0) p.thermalDopplerTimer = Math.max(0, (p.thermalDopplerTimer ?? 0) - dt);
      if ((p.thermalHeatPauseTimer ?? 0) > 0)
        p.thermalHeatPauseTimer = Math.max(0, (p.thermalHeatPauseTimer ?? 0) - dt);
      const locked = (p.thermalBandLockTimer ?? 0) > 0;
      const band: 0 | 1 | 2 = locked ? (p.thermalBandLocked ?? 0) : heat >= 75 ? 2 : heat >= 40 ? 1 : 0;
      p.thermalBand = band;
      this.facet = band === 0 ? 0 : band === 1 ? 2 : 1; // 0=Primer, 2=Lance, 1=Detonator
      this.mag.reloading = false;
      this.mag.ammo = this.mag.maxAmmo;
      if (this.facet !== prevFacet) {
        world.events.pushOnce('thermal_band_shift', p.x, p.y, 26);
        world.spawnRingParticle(p.x, p.y, 24, 10, 38, getFacetProfile(this.facet).color, 0.2, true);
        // Doppler Band (thermal_surge): smooth band transition grants +35% fire rate + free fusion shard!
        const dopplerStacks = world.getMutationStacks('thermal_surge');
        if (dopplerStacks > 0 && !p.thermalOverheated) {
          p.thermalDopplerTimer = 1.5;
          const near = world.spatialHash.queryNearest(p.x, p.y, 560);
          if (near) {
            const ang = Math.atan2(near.y - p.y, near.x - p.x);
            const proj = ctx.fireProjectile(p.x, p.y, 26, ang, 0, true, false, {
              damage: world.computedWeaponStats.damage * (2.0 + dopplerStacks * 0.3),
              area: 1.25,
              radius: 22,
              speed: 1120,
              life: 0.85,
              knockbackXY: 160,
              knockbackZ: 40,
              pierce: 3,
              critChance: world.computedWeaponStats.critChance + 0.2,
              critMultiplier: world.computedWeaponStats.critMultiplier,
              procCoeff: 0.65,
              color: 0xc084fc,
              coreColor: 0xffffff,
            });
            if (proj) proj.prismFacet = this.facet;
          }
          world.events.push('doppler_shift', p.x, p.y, 26, 0, 0, dopplerStacks, 0xc084fc);
        }
      }
      this.syncPlayerFields(world);
    }

    // Blink Shift glass decoy tick (blocks enemy shots; rank 3+ bursts in a crystal nova on expire/3 blocks!)
    if (this.decoy.active) {
      this.decoy.life -= dt;
      if (this.decoy.flashTimer > 0) this.decoy.flashTimer = Math.max(0, this.decoy.flashTimer - dt);
      if (this.decoy.life <= 0) {
        this.decoy.active = false;
        if (world.getMutationStacks('blink_shift') >= 3) {
          this.triggerDetonatorSplash(
            world,
            this.decoy.x,
            this.decoy.y,
            world.computedWeaponStats.damage * 2.2,
            -1,
            true,
            240,
            120,
            ctx,
            2,
          );
        }
      } else {
        let ei = 0;
        while (ei < world.activeEnemyProjectileCount) {
          const ep = world.enemyProjectiles[ei]!;
          const dx = ep.x - this.decoy.x;
          const dy = ep.y - this.decoy.y;
          if (dx * dx + dy * dy <= (28 + ep.radius) * (28 + ep.radius)) {
            this.decoy.flashTimer = 0.2;
            world.spawnParticleBurst(ep.x, ep.y, ep.z, 5, 0x38bdf8, 50, 150, 1.5, 3, 0.1, 0.22, 50, 'shard', true);
            world.releaseEnemyProjectile(ei);
            continue;
          }
          ei++;
        }
      }
    }

    // Tethered Shards slicing wire ticks
    for (let wi = 0; wi < MAX_PRISM_WIRES; wi++) {
      const w = this.wires[wi]!;
      if (!w.active) continue;
      w.life -= dt;
      if (w.life <= 0) {
        w.active = false;
        continue;
      }
      w.tickTimer -= dt;
      if (w.tickTimer <= 0) {
        const tetherStacks = Math.max(1, world.getMutationStacks('tethered_shards'));
        w.tickTimer = Math.max(0.12, 0.25 - (tetherStacks - 1) * 0.03);
        const mx = (w.ax + w.bx) * 0.5;
        const my = (w.ay + w.by) * 0.5;
        const halfLen = Math.hypot(w.bx - w.ax, w.by - w.ay) * 0.5 + 20;
        const cnt = world.spatialHash.queryRadius(mx, my, halfLen, this.enemyScratch);
        const markAdd = 1 + Math.floor(tetherStacks / 2);
        for (let k = 0; k < cnt; k++) {
          const e = this.enemyScratch[k]!;
          if (e.state !== 'alive' || e.spawnDelay > 0) continue;
          if (distToSegmentSq(e.x, e.y, w.ax, w.ay, w.bx, w.by) <= (e.radius + 14) * (e.radius + 14)) {
            this.applyFractureMarks(world, e, markAdd);
            this.corridorReq.target = e;
            this.corridorReq.baseDamage = w.damage;
            this.corridorReq.dirX = w.bx - w.ax;
            this.corridorReq.dirY = w.by - w.ay;
            this.corridorReq.procCoeff = 0.35;
            this.corridorReq.color = 0x67e8f9;
            ctx.applyDamage(this.corridorReq);
          }
        }
      }
    }

    // Shatter Resonance prism node decay
    for (let ni = 0; ni < MAX_PRISM_NODES; ni++) {
      const n = this.nodes[ni]!;
      if (!n.active) continue;
      n.life -= dt;
      if (n.cooldown > 0) n.cooldown = Math.max(0, n.cooldown - dt);
      if (n.life <= 0) n.active = false;
    }

    // Active Prism Parry sweep window
    if (this.parryTimer > 0) {
      this.parryTimer = Math.max(0, this.parryTimer - dt);
      this.sweepParry(world);
    }

    // Update maxAmmo dynamically if player ranked Faceted Magazine mid-run
    this.mag.syncMaxAmmo(world);

    // Natural reload timer
    if (this.mag.reloading) {
      this.mag.reloadTimer -= dt;
      if (this.mag.reloadTimer <= 0) {
        this.completeReload(world);
      }
    }

    // Update Mirror Lenses + Prism Corridor link
    let activeCount = 0;
    let firstIdx = -1;
    let secondIdx = -1;
    for (let i = 0; i < MAX_MIRROR_LENSES; i++) {
      const lens = this.lenses[i]!;
      if (!lens.active) continue;
      lens.life -= dt;
      if (lens.flashTimer > 0) lens.flashTimer = Math.max(0, lens.flashTimer - dt);
      if (lens.playerCooldown > 0) lens.playerCooldown = Math.max(0, lens.playerCooldown - dt);
      if (lens.isOrbit) {
        const orbitStacks = Math.max(1, world.getMutationStacks('mirror_orbit'));
        const spinSpd = 2.6 + (orbitStacks - 1) * 0.45;
        lens.orbitAngle = (lens.orbitAngle ?? 0) + spinSpd * dt;
        const r = lens.orbitRadius ?? 74;
        lens.x = p.x + Math.cos(lens.orbitAngle) * r;
        lens.y = p.y + Math.sin(lens.orbitAngle) * r;
        lens.nx = Math.cos(lens.orbitAngle);
        lens.ny = Math.sin(lens.orbitAngle);
        lens.tx = -lens.ny;
        lens.ty = lens.nx;
      }
      if (lens.life <= 0) {
        lens.active = false;
        world.spawnParticleBurst(lens.x, lens.y, 26, 8, 0x38bdf8, 45, 140, 1.5, 3.2, 0.12, 0.28, 80, 'shard', true);
        continue;
      }
      activeCount++;
      if (firstIdx < 0) firstIdx = i;
      else if (secondIdx < 0) secondIdx = i;
    }

    // Prism Corridor link between the two closest lenses within range
    this.corridorActive = false;
    this.corridorA = -1;
    this.corridorB = -1;
    if (world.getSkillRank('ky_lns_key') > 0 && activeCount >= 2 && firstIdx >= 0 && secondIdx >= 0) {
      let bestDSq = PRISM_LENS_CORRIDOR_RANGE * PRISM_LENS_CORRIDOR_RANGE;
      for (let i = 0; i < MAX_MIRROR_LENSES; i++) {
        const a = this.lenses[i]!;
        if (!a.active) continue;
        for (let j = i + 1; j < MAX_MIRROR_LENSES; j++) {
          const b = this.lenses[j]!;
          if (!b.active) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dSq = dx * dx + dy * dy;
          if (dSq <= bestDSq) {
            bestDSq = dSq;
            this.corridorA = i;
            this.corridorB = j;
            this.corridorActive = true;
          }
        }
      }
      if (this.corridorActive) {
        this.corridorTick -= dt;
        if (this.corridorTick <= 0) {
          this.corridorTick = 0.22;
          const la = this.lenses[this.corridorA]!;
          const lb = this.lenses[this.corridorB]!;
          const mx = (la.x + lb.x) * 0.5;
          const my = (la.y + lb.y) * 0.5;
          const r = Math.hypot(lb.x - la.x, lb.y - la.y) * 0.5 + 24;
          const cnt = world.spatialHash.queryRadius(mx, my, r, this.enemyScratch);
          const dmg = Math.max(4, Math.round(world.computedWeaponStats.damage * 1.0));
          for (let i = 0; i < cnt; i++) {
            const e = this.enemyScratch[i]!;
            if (e.state !== 'alive' || e.spawnDelay > 0) continue;
            if (distToSegmentSq(e.x, e.y, la.x, la.y, lb.x, lb.y) <= (e.radius + 16) * (e.radius + 16)) {
              e.refractTimer = Math.max(e.refractTimer ?? 0, 2.0);
              applySlowEffect(e, 1.8, PRISM_REFRACT_SLOW);
              this.applyFractureMarks(world, e, 1);
              this.corridorReq.target = e;
              this.corridorReq.baseDamage = dmg;
              this.corridorReq.dirX = lb.x - la.x;
              this.corridorReq.dirY = lb.y - la.y;
              this.corridorReq.procCoeff = 0.4;
              this.corridorReq.color = 0xa855f7;
              ctx.applyDamage(this.corridorReq);
            }
          }
        }
      }
    }

    tickPrismMines(this, world, ctx, dt);

    // Decay Fracture Marks & Refract timers on active enemies
    for (let i = 0; i < world.activeEnemyCount; i++) {
      const e = world.enemies[i]!;
      if (e.fractureTimer && e.fractureTimer > 0) {
        e.fractureTimer -= dt;
        if (e.fractureTimer <= 0) {
          e.fractureTimer = 0;
          e.fractureMarks = 0;
        }
      }
      if (e.refractTimer && e.refractTimer > 0) {
        e.refractTimer = Math.max(0, e.refractTimer - dt);
      }
      if (e.refractLensCd && e.refractLensCd > 0) {
        e.refractLensCd = Math.max(0, e.refractLensCd - dt);
      }
    }

    this.syncPlayerFields(world);
  }

  onFire(ctx: WeaponFireContext): void {
    const { world, angle } = ctx;
    const p = world.player;

    if (this.mag.reloading || this.ventLockTimer > 0) {
      p.weaponCooldownTimer = 0.05;
      p.attackPoseTimer = 0;
      return;
    }

    // Refractive Overheat passive: bypass magazine/reload completely; build heat per shot
    if (p.thermalActive) {
      if (p.thermalOverheated) {
        p.weaponCooldownTimer = 0.08;
        p.attackPoseTimer = 0;
        return;
      }
      this.mag.ammo = this.mag.maxAmmo;
      p.thermalDecayDelay = 0.42;
      const heatGain = p.thermalBand === 2 ? 6.2 : p.thermalBand === 1 ? 4.4 : 3.2;
      const superActive = (p.thermalSuperchargeTimer ?? 0) > 0;
      const meltingStacks = world.getMutationStacks('melting_barrel');
      const heatPaused = (p.thermalHeatPauseTimer ?? 0) > 0;
      if (!superActive && !heatPaused) {
        p.thermalHeat = Math.min(100, (p.thermalHeat ?? 0) + heatGain);
        if (p.thermalHeat >= 100) {
          if (meltingStacks > 0) {
            // Melting Barrel: never force shutdown; spend 1 shield (or 1 non-lethal HP) & drop molten puddles!
            p.weaponCooldownTimer = Math.max(0.05, p.weaponCooldownTimer / (1.35 + (meltingStacks - 1) * 0.1));
            if (p.shieldHp > 0) p.shieldHp = Math.max(0, p.shieldHp - 1);
            else if (p.hp > 1) p.hp -= 1;
            p.thermalPuddleTimer = (p.thermalPuddleTimer ?? 0) - 1;
            if (p.thermalPuddleTimer <= 0) {
              p.thermalPuddleTimer = 3;
              world.spawnMoltenPuddle(
                p.x + Math.cos(angle) * 42,
                p.y + Math.sin(angle) * 42,
                68,
                6.0,
                world.computedWeaponStats.damage * 1.15,
              );
            }
          } else if (world.hasSkill('ro_pas_key')) {
            // Thermal Equilibrium keystone: 1.5s supercharged Detonator before venting!
            p.thermalSuperchargeTimer = 1.5;
            p.thermalBandLocked = 2;
            p.thermalBandLockTimer = 1.5;
            p.thermalHeat = 99;
            world.spawnRingParticle(p.x, p.y, 24, 14, 118, 0xd946ef, 0.38, true);
            world.spawnRingParticle(p.x, p.y, 26, 10, 82, 0xfef08a, 0.32, true);
            world.addScreenFlash(0xd946ef, 0.14);
            world.addShake(5.5, 0, 1);
            world.events.push('thermal_supercharge', p.x, p.y, 26, 0, 0, 1.5, 0xd946ef);
          } else {
            p.thermalOverheated = true;
            p.thermalVentTimer = 1.5;
            world.events.push('thermal_overheat', p.x, p.y, 24, 0, 0, 1, 0xf472b6);
            world.spawnRingParticle(p.x, p.y, 20, 16, 118, 0xf472b6, 0.34, true);
            world.spawnParticleBurst(p.x, p.y, 24, 14, 0xe2e8f0, 70, 210, 2.5, 5.5, 0.16, 0.34, -30, 'dust', false);
          }
        }
      }
    }

    const gambit = world.getMutationStacks('empty_chamber_gambit') > 0;
    if (this.mag.ammo <= 0) {
      if (gambit) {
        // Brittle glass blank: 1 damage tiny push, manual SPACE reload required (rank 2+ applies 1 Fracture Mark!)
        const blank = ctx.fireProjectile(p.x, p.y, 26, angle, 0, true, false, {
          damage: 1,
          area: 0.7,
          radius: 12,
          speed: 780,
          life: 0.28,
          knockbackXY: 55 + 25 * Math.max(0, world.getMutationStacks('empty_chamber_gambit') - 1),
          knockbackZ: 10,
          pierce: 1,
          critChance: 0,
          critMultiplier: 1.5,
          color: 0xcbd5e1,
          coreColor: 0xffffff,
          procCoeff: 0,
        });
        if (blank) blank.prismFacet = world.getMutationStacks('empty_chamber_gambit') >= 2 ? 0 : -1;
        world.events.push('prism_blank', p.x, p.y, 26, Math.cos(angle), Math.sin(angle), 1, 0xcbd5e1);
        this.syncPlayerFields(world);
        return;
      }
      this.startReload(world, ctx);
      p.weaponCooldownTimer = 0.08;
      return;
    }

    const triChamber = world.getMutationStacks('tri_chamber_volley') > 0;
    const scatter = world.getMutationStacks('scatter_crystal') > 0;
    const ammoCost = triChamber ? 3 : 1;

    // Consume shard(s) (Triad Lock holds magazine at >= 1!)
    if (this.triadTimer > 0) {
      this.mag.ammo = Math.max(1, this.mag.ammo);
    } else {
      this.mag.ammo = Math.max(0, this.mag.ammo - ammoCost);
    }

    // Overclocked Spool heat ramp & vent blast at 100%
    const spoolStacks = world.getMutationStacks('overclocked_spool');
    if (spoolStacks > 0) {
      this.heatDecayDelay = 0.65;
      this.overclockHeat = Math.min(1, this.overclockHeat + 0.1 + 0.02 * (spoolStacks - 1));
      p.prismSurgeAspdBonus = Math.max(p.prismSurgeAspdBonus ?? 0, this.overclockHeat * 1.2);
      p.prismSurgeTimer = Math.max(p.prismSurgeTimer ?? 0, 0.25);
      if (this.overclockHeat >= 1) {
        this.overclockHeat = 0;
        this.ventLockTimer = Math.max(0.28, 0.5 - 0.05 * (spoolStacks - 1));
        const vRad = 130 + 28 * (spoolStacks - 1);
        world.events.push('prism_overheat', p.x, p.y, 22, 0, 0, 1, 0xf472b6);
        world.spawnRingParticle(p.x, p.y, 18, 14, vRad, 0xf472b6, 0.28, true);
        const vCnt = world.spatialHash.queryRadius(p.x, p.y, vRad, this.enemyScratch);
        for (let k = 0; k < vCnt; k++) {
          const e = this.enemyScratch[k]!;
          if (e.state !== 'alive') continue;
          const dx = e.x - p.x;
          const dy = e.y - p.y;
          const d = Math.hypot(dx, dy) || 1;
          const res = 1 - e.displacementResist;
          e.vx += (dx / d) * 310 * res;
          e.vy += (dy / d) * 310 * res;
          applySlowEffect(e, 1.6, 0.35);
          this.applyFractureMarks(world, e, Math.min(5, spoolStacks));
        }
      }
    }

    const stats = world.computedWeaponStats;
    const count = stats.projectileCount;
    const spread = stats.spreadAngle;
    const muzzleDist = 26;
    const mx = p.x + Math.cos(angle) * muzzleDist;
    const my = p.y + Math.sin(angle) * muzzleDist;
    const prof = getFacetProfile(this.facet);

    if (triChamber) {
      const triStacks = Math.max(1, world.getMutationStacks('tri_chamber_volley'));
      const total = 3 + Math.min(3, Math.floor((triStacks - 1) / 2));
      for (let f = 0; f < total; f++) {
        const off = (f - (total - 1) * 0.5) * 0.07;
        this.fireFacetShard(world, ctx, p.x, p.y, 26, angle + off, (f % 3) as PrismFacetId, false, 0.65, 0.9);
      }
    } else if (scatter) {
      const scStacks = Math.max(1, world.getMutationStacks('scatter_crystal'));
      const total = Math.min(11, 5 + (scStacks - 1));
      const span = 0.64 + Math.min(0.32, (scStacks - 1) * 0.06);
      for (let s = 0; s < total; s++) {
        const off = total > 1 ? -span * 0.5 + (s / (total - 1)) * span : 0;
        this.fireFacetShard(world, ctx, p.x, p.y, 26, angle + off, this.facet, false, 0.55, 0.85);
      }
    } else {
      for (let i = 0; i < count; i++) {
        const offset = count > 1 ? (i - (count - 1) * 0.5) * spread : 0;
        this.fireFacetShard(world, ctx, p.x, p.y, 26, angle + offset, this.facet, false);
      }
    }

    // Blink Shift glass decoy mimics Kyoka's shots (scaling +15% dmg per extra rank)!
    if (this.decoy.active) {
      const bStacks = Math.max(1, world.getMutationStacks('blink_shift'));
      this.decoy.angle = angle;
      this.decoy.flashTimer = 0.12;
      this.fireFacetShard(
        world,
        ctx,
        this.decoy.x,
        this.decoy.y,
        26,
        angle,
        this.facet,
        true,
        0.5 + 0.15 * (bStacks - 1),
        0.65,
      );
    }

    // Harmonic Echo: every 3rd shot (every 2nd at rank 3!) echoes the PREVIOUS facet!
    const echoRank = world.getSkillRank('ky_shf_3');
    const echoCadence = echoRank >= 3 ? 2 : 3;
    if (echoRank > 0 && this.echoTimer > 0 && p.attackCounter % echoCadence === 0) {
      const echoScale = 0.75 + 0.25 * (echoRank - 1);
      this.fireFacetShard(world, ctx, p.x, p.y, 26, angle + 0.06, this.prevFacet, true, echoScale, 0.85);
    }

    // Muzzle spark + distinct per-facet sound cue
    world.spawnParticleBurst(
      mx,
      my,
      26,
      this.facet === 1 ? 4 : 2,
      prof.color,
      65,
      165,
      1.3,
      2.8,
      0.07,
      0.14,
      15,
      'spark',
      true,
    );
    const evType = this.facet === 0 ? 'prism_primer' : this.facet === 1 ? 'prism_detonator' : 'prism_lance';
    world.events.push(
      evType,
      mx,
      my,
      26,
      Math.cos(angle),
      Math.sin(angle),
      this.mag.ammo <= Math.ceil(this.mag.maxAmmo * 0.25) ? 1.25 : 1,
      prof.color,
    );

    if (this.mag.ammo <= 0 && this.triadTimer <= 0 && !gambit) {
      this.startReload(world, ctx);
    }
    this.syncPlayerFields(world);
  }

  sweepParry(world: WeaponWorld): void {
    sweepPrismParry(world, this.parryRadius, this.parryShield);
  }

  triggerPrismShift(world: WeaponWorld, port: WeaponCombatPort, angle: number): void {
    runPrismShift(this, world, port, angle);
  }

  plantMirrorLens(world: WeaponWorld, angle: number): void {
    plantMirrorLensFn(this, world, angle);
  }

  onProjectileUpdate(world: WeaponWorld, proj: Projectile, _dt: number): void {
    tryPrismCageBounce(world, proj);
  }

  onProjectileStep(world: WeaponWorld, proj: Projectile, oldX: number, oldY: number, port: WeaponCombatPort): void {
    const facet = proj.prismFacet ?? -1;
    if (facet < 0 || proj.prismCorridorChild) return;

    // Shatter Resonance: check if shard hits a floating prism node -> split into 3..6 seeking shards!
    const resStacks = world.getMutationStacks('shatter_resonance');
    if (!proj.isSplitChild && resStacks > 0) {
      for (let ni = 0; ni < MAX_PRISM_NODES; ni++) {
        const node = this.nodes[ni]!;
        if (!node.active || node.cooldown > 0) continue;
        const dx = proj.x - node.x;
        const dy = proj.y - node.y;
        if (dx * dx + dy * dy <= (24 + proj.radius) * (24 + proj.radius)) {
          node.cooldown = 0.32;
          const cnt = world.spatialHash.queryRadius(node.x, node.y, 380, this.enemyScratch);
          const scale = 0.65 + 0.12 * (resStacks - 1);
          const shardCount = Math.min(6, 3 + (resStacks - 1));
          for (let k = 0; k < shardCount; k++) {
            const target = k < cnt ? this.enemyScratch[k]! : null;
            const outAng = target
              ? Math.atan2(target.y - node.y, target.x - node.x)
              : proj.angle + (k - (shardCount - 1) * 0.5) * 0.45;
            const s = this.fireFacetShard(world, port, node.x, node.y, 24, outAng, node.facet, true, scale, 0.85);
            if (s) s.isSplitChild = true;
          }
          world.events.pushOnce('prism_node_split', node.x, node.y, 22);
          world.spawnRingParticle(node.x, node.y, 20, 6, 40, getFacetProfile(node.facet).color, 0.2, true);
          break;
        }
      }
    }

    const opticsRank = world.getSkillRank('ky_lns_2a');
    for (let i = 0; i < MAX_MIRROR_LENSES; i++) {
      const lens = this.lenses[i]!;
      if (!lens.active) continue;
      const bit = 1 << i;
      if ((proj.lensMask ?? 0) & bit) continue;
      if (!this.lensCrossed(lens, oldX, oldY, proj.x, proj.y, proj.radius * 0.5, 16)) continue;

      proj.lensMask = (proj.lensMask ?? 0) | bit;
      proj.prismBoosted = true;
      lens.flashTimer = 0.18;

      // Universal Mirror Lens shoot-through boost
      proj.pierceLeft += 1;
      proj.scale *= 1.5;
      proj.radius *= 1.5;
      proj.speed *= 1.32;
      proj.critChance += 0.1;
      proj.procCoeff = Math.min(1.5, proj.procCoeff + 0.2);
      proj.vx = Math.cos(proj.angle) * proj.speed;
      proj.vy = Math.sin(proj.angle) * proj.speed;
      proj.coreColor = 0xffffff;
      world.events.pushOnce('lens_refract', proj.x, proj.y, proj.z);
      world.spawnParticleBurst(proj.x, proj.y, proj.z, 4, 0x38bdf8, 40, 120, 1.2, 2.6, 0.08, 0.18, 10, 'spark', true);

      // Branch 4 — Tri-Facet Optics: unique reaction per ammo facet!
      if (opticsRank > 0) {
        if (facet === 0 && !proj.isSplitChild) {
          // Primer splits into a 3-shard fan (5-shard fan at rank 2!)
          const offs = opticsRank >= 2 ? [-0.36, -0.18, 0.18, 0.36] : [-0.22, 0.22];
          for (const off of offs) {
            const copy = this.fireFacetShard(world, port, proj.x, proj.y, proj.z, proj.angle + off, 0, true, 0.85, 0.9);
            if (copy) {
              copy.lensMask = proj.lensMask;
              copy.prismBoosted = true;
              copy.speed = proj.speed;
              copy.vx = Math.cos(copy.angle) * copy.speed;
              copy.vy = Math.sin(copy.angle) * copy.speed;
            }
          }
        } else if (facet === 1) {
          // Detonator overcharges into a wider, harder-hitting launching blast!
          const mult = opticsRank >= 2 ? 1.75 : 1.5;
          proj.damage *= mult;
          proj.scale *= opticsRank >= 2 ? 1.45 : 1.28;
          proj.radius *= opticsRank >= 2 ? 1.45 : 1.28;
          proj.knockbackXY *= 1.35;
          proj.knockbackZ *= opticsRank >= 2 ? 1.85 : 1.5;
        } else if (facet === 2) {
          // Lance auto-bends toward the nearest Fracture-Marked enemy (rank 2 adds +1 pierce!)
          if (opticsRank >= 2) proj.pierceLeft += 1;
          const cnt = world.spatialHash.queryRadius(proj.x, proj.y, 440, this.enemyScratch);
          let best: Enemy | null = null;
          let bestScore = -1;
          for (let k = 0; k < cnt; k++) {
            const e = this.enemyScratch[k]!;
            if (e.state !== 'alive' || e.spawnDelay > 0) continue;
            const marks = e.fractureMarks ?? 0;
            const d = Math.hypot(e.x - proj.x, e.y - proj.y) || 1;
            const score = marks * 120 - d * 0.25;
            if (score > bestScore) {
              bestScore = score;
              best = e;
            }
          }
          if (best) {
            const a = Math.atan2(best.y - proj.y, best.x - proj.x);
            proj.angle = a;
            proj.vx = Math.cos(a) * proj.speed;
            proj.vy = Math.sin(a) * proj.speed;
            proj.critChance += 0.2;
          }
        }
      }

      // Prism Corridor keystone: echo a copy out of the linked partner lens!
      if (this.corridorActive && !proj.isSplitChild) {
        const partnerIdx = i === this.corridorA ? this.corridorB : i === this.corridorB ? this.corridorA : -1;
        if (partnerIdx >= 0) {
          const partner = this.lenses[partnerIdx]!;
          const target = world.spatialHash.queryNearest(partner.x, partner.y, 460);
          const outAng = target ? Math.atan2(target.y - partner.y, target.x - partner.x) : proj.angle;
          const copy = this.fireFacetShard(
            world,
            port,
            partner.x,
            partner.y,
            proj.z,
            outAng,
            facet as PrismFacetId,
            true,
            1.0,
            0.85,
          );
          if (copy) {
            copy.prismCorridorChild = true;
            copy.prismBoosted = true;
            copy.color = 0xc084fc;
            copy.coreColor = 0xffffff;
            copy.speed = proj.speed;
            copy.vx = Math.cos(outAng) * copy.speed;
            copy.vy = Math.sin(outAng) * copy.speed;
            copy.pierceLeft = Math.max(copy.pierceLeft, 2);
          }
          partner.flashTimer = 0.2;
        }
      }
    }
  }

  onProjectileWall(world: WeaponWorld, proj: Projectile, _port: WeaponCombatPort): boolean {
    if (proj.bounces <= 0) return false;
    proj.bounces--;
    const hx = world.map.halfWidth - 18;
    const hy = world.map.halfHeight - 18;
    if (Math.abs(proj.x) > hx) {
      proj.vx = -proj.vx;
      proj.x = Math.sign(proj.x) * hx;
    }
    if (Math.abs(proj.y) > hy) {
      proj.vy = -proj.vy;
      proj.y = Math.sign(proj.y) * hy;
    }
    proj.angle = Math.atan2(proj.vy, proj.vx);
    proj.speed *= 1.15;
    proj.vx = Math.cos(proj.angle) * proj.speed;
    proj.vy = Math.sin(proj.angle) * proj.speed;
    proj.critChance += 0.2;
    proj.life = Math.max(proj.life, 0.35);
    if ((proj.prismFacet ?? -1) >= 0) {
      proj.prismFacet = (((proj.prismFacet ?? 0) + 1) % 3) as PrismFacetId;
      proj.color = getFacetProfile(proj.prismFacet).color;
    }
    world.spawnParticleBurst(proj.x, proj.y, proj.z, 4, proj.color, 50, 140, 1.4, 3.0, 0.08, 0.2, 40, 'spark', true);
    world.events.pushOnce('lens_refract', proj.x, proj.y, proj.z);
    return true;
  }

  triggerDetonatorSplash(
    world: WeaponWorld,
    x: number,
    y: number,
    baseDamage: number,
    excludeId: number,
    boosted: boolean,
    kbXY: number,
    kbZ: number,
    port: WeaponCombatPort,
    markSpread: number,
  ): void {
    runDetonatorSplash(this, world, x, y, baseDamage, excludeId, boosted, kbXY, kbZ, port, markSpread);
  }

  tryRecycleRefund(world: WeaponWorld, port?: WeaponCombatPort): void {
    runRecycleRefund(this, world, port);
  }

  triggerChromaticCollapse(world: WeaponWorld, enemy: Enemy, port: WeaponCombatPort): void {
    runChromaticCollapse(this, world, enemy, port);
  }

  onProjectileHit(
    world: WeaponWorld,
    proj: Projectile,
    enemy: Enemy,
    _dirX: number,
    _dirY: number,
    isCrit: boolean,
    damage: number,
    port: WeaponCombatPort,
  ): void {
    const facet = proj.prismFacet ?? -1;
    if (facet < 0) return;

    const marksBefore = enemy.fractureMarks ?? 0;
    const isTriad = this.triadTimer > 0 && !proj.isEcho;
    const bridgeRank = world.getSkillRank('ky_alc_3');
    const plagueRank = world.getSkillRank('ky_alc_2a');
    const siegeRank = world.getSkillRank('ky_alc_2b');

    // Recycle Matrix refund on crit against marked enemy
    if (isCrit && marksBefore > 0) {
      this.tryRecycleRefund(world, port);
    }

    // Prismatic Debt: bank a Prism Charge every 10..4 hits on primed enemies (cap 5..10)!
    const debtStacks = world.getMutationStacks('prismatic_debt');
    if (marksBefore > 0 && debtStacks > 0) {
      this.debtHitCounter++;
      const threshold = Math.max(4, 10 - (debtStacks - 1));
      const cap = Math.min(10, 5 + (debtStacks - 1));
      if (this.debtHitCounter >= threshold) {
        this.debtHitCounter = 0;
        this.prismCharges = Math.min(cap, this.prismCharges + 1);
        world.spawnRingParticle(world.player.x, world.player.y, 24, 10, 44, 0xc084fc, 0.24, true);
      }
    }

    // Tethered Shards: connect last two enemies hit with a slicing hard-light wire!
    const tetherStacks = world.getMutationStacks('tethered_shards');
    if (tetherStacks > 0) {
      if (
        this.hasLastHitEnemy &&
        Math.hypot(enemy.x - this.lastHitEnemyX, enemy.y - this.lastHitEnemyY) <= 320 &&
        Math.hypot(enemy.x - this.lastHitEnemyX, enemy.y - this.lastHitEnemyY) > 12
      ) {
        const wSlot = this.wires[this.wireWrite % MAX_PRISM_WIRES]!;
        this.wireWrite++;
        wSlot.active = true;
        wSlot.ax = this.lastHitEnemyX;
        wSlot.ay = this.lastHitEnemyY;
        wSlot.bx = enemy.x;
        wSlot.by = enemy.y;
        wSlot.maxLife = 2.0 + (tetherStacks - 1) * 0.4;
        wSlot.life = wSlot.maxLife;
        wSlot.tickTimer = 0.2;
        wSlot.damage = Math.max(3, Math.round(world.computedWeaponStats.damage * (0.55 + 0.15 * (tetherStacks - 1))));
      }
      this.lastHitEnemyX = enemy.x;
      this.lastHitEnemyY = enemy.y;
      this.hasLastHitEnemy = true;
    }

    // Primer facet (or Triad Lock): stack Fracture Marks + Plague Lattice spread + Catalytic Bridge Lance echo
    if (facet === 0 || isTriad) {
      this.applyFractureMarks(world, enemy, 1);
      const spreadThreshold = plagueRank >= 2 ? 4 : 5;
      if (plagueRank > 0 && marksBefore >= spreadThreshold) {
        const sRad = 110 + 50 * plagueRank;
        const sCnt = world.spatialHash.queryRadius(enemy.x, enemy.y, sRad, this.enemyScratch);
        let spreadLeft = plagueRank >= 2 ? 4 : 2;
        for (let i = 0; i < sCnt && spreadLeft > 0; i++) {
          const other = this.enemyScratch[i]!;
          if (other.id === enemy.id || other.state !== 'alive' || other.spawnDelay > 0) continue;
          this.applyFractureMarks(world, other, plagueRank);
          spreadLeft--;
        }
      }
      const echoThreshold = Math.max(6, 9 - bridgeRank);
      if (bridgeRank > 0 && marksBefore >= echoThreshold && !proj.isSplitChild) {
        const scale = 0.75 + 0.25 * bridgeRank;
        this.fireFacetShard(world, port, enemy.x, enemy.y, 24, proj.angle, 2, true, scale, 0.8 + 0.1 * bridgeRank);
      }
    }

    // Detonator facet (or Triad Lock): crystal splash + Catalytic Bridge mark transfer
    if (facet === 1 || isTriad) {
      const bridgeSpread = bridgeRank > 0 && marksBefore > 0 ? 1 : 0;
      this.triggerDetonatorSplash(
        world,
        enemy.x,
        enemy.y,
        damage,
        enemy.id,
        !!proj.prismBoosted,
        proj.knockbackXY,
        proj.knockbackZ,
        port,
        bridgeSpread,
      );
    }

    // Single-Bore Prism rank 3+: beams passing through 2+ enemies burst a crystal echo ring!
    const boreStacks = world.getMutationStacks('single_bore_prism');
    if (boreStacks >= 3 && !proj.isEcho && proj.hitCount >= 2) {
      this.triggerDetonatorSplash(
        world,
        enemy.x,
        enemy.y,
        Math.round(damage * 0.55),
        enemy.id,
        false,
        120,
        60,
        port,
        1,
      );
    }

    // Lance facet: increment pierce counter for Siege Crystal scaling + Catalytic Bridge mini Detonator
    if (facet === 2 || isTriad) {
      const pierceHits = (proj.prismPierceHits ?? 0) + 1;
      proj.prismPierceHits = pierceHits;
      if (siegeRank > 0) {
        proj.damage *= 1 + 0.2 * siegeRank;
        // Siege Crystal rank 2: Lance 3rd enemy hit bursts a Detonator splash!
        if (siegeRank >= 2 && pierceHits === 3) {
          this.triggerDetonatorSplash(
            world,
            enemy.x,
            enemy.y,
            Math.max(8, Math.round(world.computedWeaponStats.damage * 1.1)),
            enemy.id,
            false,
            160,
            85,
            port,
            0,
          );
        }
      }
      const splashThreshold = Math.max(1, 4 - bridgeRank);
      if (bridgeRank > 0 && isCrit && marksBefore >= splashThreshold && !proj.isSplitChild) {
        const scale = 0.75 + 0.25 * bridgeRank;
        this.crossReq.target = enemy;
        this.triggerDetonatorSplash(
          world,
          enemy.x,
          enemy.y,
          Math.max(6, Math.round(world.computedWeaponStats.damage * scale)),
          enemy.id,
          false,
          120,
          55,
          port,
          0,
        );
      }
    }

    // Chromatic Collapse keystone: max-marked target struck by Detonator or Lance explodes!
    if (
      world.getSkillRank('ky_alc_key') > 0 &&
      (facet === 1 || facet === 2 || isTriad) &&
      (enemy.fractureMarks ?? 0) >= this.getFractureCap(world) &&
      enemy.state === 'alive'
    ) {
      this.triggerChromaticCollapse(world, enemy, port);
    }
  }

  onProjectileKill(world: WeaponWorld, enemy: Enemy, _port: WeaponCombatPort): void {
    const marks = enemy.fractureMarks ?? 0;

    // Shatter Resonance: marked deaths leave a floating prism node (threshold 5 -> 4 -> 3, +0.8s life/rank)!
    const resStacks = world.getMutationStacks('shatter_resonance');
    const reqMarks = Math.max(3, 5 - Math.max(0, resStacks - 1));
    if (marks >= reqMarks && resStacks > 0) {
      const n = this.nodes[this.nodeWrite % MAX_PRISM_NODES]!;
      this.nodeWrite++;
      n.active = true;
      n.x = enemy.x;
      n.y = enemy.y;
      n.maxLife = 3.0 + (resStacks - 1) * 0.8;
      n.life = n.maxLife;
      n.cooldown = 0.08;
      n.facet = this.facet;
      world.spawnRingParticle(n.x, n.y, 18, 6, 36, getFacetProfile(this.facet).color, 0.24, true);
    }

    // Plague Lattice: killing a Fracture-Marked enemy shatters their marks outward!
    const plagueRank = world.getSkillRank('ky_alc_2a');
    if (plagueRank <= 0 || marks <= 0) return;
    const rad = 145 + 50 * plagueRank;
    world.spawnRingParticle(enemy.x, enemy.y, 18, 8, rad * 0.72, 0x22d3ee, 0.24, true);
    const cnt = world.spatialHash.queryRadius(enemy.x, enemy.y, rad, this.enemyScratch);
    const share = Math.max(1, Math.min(4, Math.ceil(marks * 0.5)));
    for (let i = 0; i < cnt; i++) {
      const other = this.enemyScratch[i]!;
      if (other.id === enemy.id || other.state !== 'alive' || other.spawnDelay > 0) continue;
      this.applyFractureMarks(world, other, share);
    }
  }

  onPillarHit(world: WeaponWorld, proj: Projectile, pillar: PillarState, dx: number, dy: number): void {
    if (proj.bounces > 0 && world.getMutationStacks('rebounding_facets') > 0) {
      proj.bounces--;
      proj.vx = -dx * proj.speed * 1.15;
      proj.vy = -dy * proj.speed * 1.15;
      proj.angle = Math.atan2(proj.vy, proj.vx);
      proj.speed *= 1.15;
      proj.critChance += 0.2;
      proj.life = Math.max(proj.life, 0.35);
      if ((proj.prismFacet ?? -1) >= 0) {
        proj.prismFacet = (((proj.prismFacet ?? 0) + 1) % 3) as PrismFacetId;
        proj.color = getFacetProfile(proj.prismFacet).color;
      }
    }
    if ((proj.prismFacet ?? -1) !== 1) return;
    const siegeRank = world.getSkillRank('ky_alc_2b');
    const bonus = Math.max(6, proj.damage * (1 + 0.5 * siegeRank));
    damagePillar(world as any, pillar, bonus, dx, dy);
  }

  interceptEnemyShot(
    world: WeaponWorld,
    ep: EnemyProjectile,
    oldX: number,
    oldY: number,
    acquireBolt?: () => Projectile | null,
  ): 'none' | 'inverted' | 'parried' {
    const invertRank = world.getSkillRank('ky_lns_2b');
    for (let i = 0; i < MAX_MIRROR_LENSES; i++) {
      const lens = this.lenses[i]!;
      if (!lens.active) continue;
      if (!this.lensCrossed(lens, oldX, oldY, ep.x, ep.y, ep.radius + 6, 18)) continue;
      lens.flashTimer = 0.2;

      // Branch 4 — Inversion Mirror: flip enemy shot into a friendly high-speed prism bolt!
      if (invertRank > 0) {
        const inv = acquireBolt ? acquireBolt() : null;
        if (inv) {
          const ang = Math.atan2(-ep.vy, -ep.vx);
          const spd = Math.max(820, Math.hypot(ep.vx, ep.vy) * 1.9);
          inv.kind = 'arrow';
          inv.x = ep.x;
          inv.y = ep.y;
          inv.z = ep.z;
          inv.startX = ep.x;
          inv.startY = ep.y;
          inv.angle = ang;
          inv.baseAngle = ang;
          inv.speed = spd;
          inv.vx = Math.cos(ang) * spd;
          inv.vy = Math.sin(ang) * spd;
          inv.scale = 1.1;
          inv.radius = 20;
          inv.collisionScale = 1;
          inv.trailInterval = 0.014;
          inv.arcWidth = 0.4;
          inv.damage = Math.max(16, Math.round(ep.damage * (invertRank >= 2 ? 4.0 : 2.5)));
          inv.critChance = world.computedWeaponStats.critChance + 0.15;
          inv.critMultiplier = world.computedWeaponStats.critMultiplier;
          inv.knockbackXY = 190;
          inv.knockbackZ = 75;
          inv.pierceLeft = 1 + invertRank;
          inv.maxLife = 1.3;
          inv.life = 1.3;
          inv.color = 0x22d3ee;
          inv.coreColor = 0xffffff;
          inv.alpha = 1;
          inv.isEcho = true;
          inv.prismFacet = 0;
          inv.prismBoosted = true;
          inv.lensMask = 1 << i;
          inv.attackId = world.player.attackCounter;
          inv.trailX[0] = ep.x;
          inv.trailY[0] = ep.y;
          inv.trailCount = 1;
        }
        world.spawnRingParticle(ep.x, ep.y, ep.z, 6, 40, 0xc084fc, 0.22, true);
        world.events.pushOnce('lens_invert', ep.x, ep.y, ep.z);
        return 'inverted';
      }

      // Base Arena Utility: slow & deflect enemy shots off-angle!
      if (!ep.grazed && ep.slowTimer <= 0) {
        const ang = Math.atan2(ep.vy, ep.vx);
        const turn = (ep.x - lens.x) * lens.tx + (ep.y - lens.y) * lens.ty >= 0 ? 0.61 : -0.61;
        const spd = Math.hypot(ep.vx, ep.vy) * 0.6;
        ep.vx = Math.cos(ang + turn) * spd;
        ep.vy = Math.sin(ang + turn) * spd;
        ep.slowTimer = 3.0;
        ep.slowMult = 0.95;
        world.spawnParticleBurst(ep.x, ep.y, ep.z, 4, 0x38bdf8, 40, 120, 1.4, 2.8, 0.1, 0.2, 30, 'spark', true);
        world.events.pushOnce('lens_refract', ep.x, ep.y, ep.z);
      }
      return 'none';
    }
    return 'none';
  }

  getEnemyShotSpeedMult(x: number, y: number): number {
    // Refracted enemies near the shooter slow down their own shots!
    // Check via nearest enemy isn't needed on every shot; lens deflection handles in-flight shots.
    // We also expose this for EnemyAttackSystem firing directly from a refracted caster.
    void x;
    void y;
    return 1;
  }

  onEnemyPassThrough(world: WeaponWorld, enemy: Enemy, oldX: number, oldY: number, port: WeaponCombatPort): void {
    if (enemy.state !== 'alive' || (enemy.refractLensCd ?? 0) > 0) return;
    const hallRank = world.getSkillRank('ky_lns_3');
    for (let i = 0; i < MAX_MIRROR_LENSES; i++) {
      const lens = this.lenses[i]!;
      if (!lens.active) continue;
      if (!this.lensCrossed(lens, oldX, oldY, enemy.x, enemy.y, enemy.radius * 0.6, 18)) continue;
      enemy.refractTimer = Math.max(enemy.refractTimer ?? 0, PRISM_REFRACT_DURATION);
      enemy.refractLensCd = 0.45;
      applySlowEffect(enemy, PRISM_REFRACT_DURATION, PRISM_REFRACT_SLOW);
      lens.flashTimer = 0.16;
      // Kaleidoscope Gate: knocking an enemy through a lens warps it out the partner at 2x speed!
      const gateStacks = world.getMutationStacks('kaleidoscope_gate');
      if (gateStacks > 0 && Math.hypot(enemy.vx, enemy.vy) > 95) {
        const partner = this.findWarpPartner(i);
        if (partner) {
          enemy.x = partner.x;
          enemy.y = partner.y;
          enemy.vx *= 2.0;
          enemy.vy *= 2.0;
          enemy.refractLensCd = 0.8;
          partner.flashTimer = 0.24;
          if (gateStacks >= 2) this.applyFractureMarks(world, enemy, 2);
          world.spawnRingParticle(partner.x, partner.y, 18, 6, 42 + 24 * (gateStacks - 1), 0x818cf8, 0.22, true);
          world.events.pushOnce('prism_gate_warp', partner.x, partner.y, 20);
        }
      }
      world.spawnParticleBurst(
        enemy.x,
        enemy.y,
        enemy.z + 20,
        5,
        0xa855f7,
        45,
        135,
        1.4,
        3.0,
        0.1,
        0.24,
        50,
        'shard',
        true,
      );
      world.events.pushOnce('lens_refract', enemy.x, enemy.y, enemy.z + 20);

      // Hall of Mirrors: knocking an enemy through a lens triggers crystal shatter damage!
      if (hallRank > 0 && Math.hypot(enemy.vx, enemy.vy) > 95) {
        const dmg = Math.max(8, Math.round(world.computedWeaponStats.damage * (1.5 + 0.5 * hallRank)));
        this.crossReq.target = enemy;
        this.crossReq.baseDamage = dmg;
        this.crossReq.dirX = enemy.vx;
        this.crossReq.dirY = enemy.vy;
        this.crossReq.knockbackXY = 220 * PRISM_REFRACT_KB_MULT;
        this.crossReq.knockbackZ = 95;
        this.crossReq.procCoeff = 0.55;
        this.crossReq.color = 0x38bdf8;
        port.applyDamage(this.crossReq);
      }
      break;
    }
  }

  onPlayerPassThrough(world: WeaponWorld, oldX: number, oldY: number): void {
    const p = world.player;
    for (let i = 0; i < MAX_MIRROR_LENSES; i++) {
      const lens = this.lenses[i]!;
      if (!lens.active || lens.playerCooldown > 0) continue;
      if (!this.lensCrossed(lens, oldX, oldY, p.x, p.y, p.radius * 0.5, 22)) continue;
      lens.playerCooldown = 0.6;
      lens.flashTimer = 0.22;
      // Kaleidoscope Gate: warp Kyoka out of the oldest other active lens and shave 1.5s (+0.4s/rank) off SPACE!
      const gateStacks = world.getMutationStacks('kaleidoscope_gate');
      if (gateStacks > 0) {
        const partner = this.findWarpPartner(i);
        if (partner) {
          p.x = partner.x;
          p.y = partner.y;
          partner.playerCooldown = 0.8;
          partner.flashTimer = 0.28;
          const ab0 = p.abilities[0];
          if (ab0 && ab0.charges < ab0.maxCharges) {
            ab0.cooldownLeft = Math.max(0.05, ab0.cooldownLeft - (1.5 + 0.4 * (gateStacks - 1)));
          }
          world.spawnRingParticle(p.x, p.y, 20, 8, 56 + 24 * (gateStacks - 1), 0x818cf8, 0.26, true);
          world.events.pushOnce('prism_gate_warp', p.x, p.y, 22);
        }
      }
      p.slipstreamTimer = Math.max(p.slipstreamTimer, 1.2);
      p.slipstreamPower = Math.max(p.slipstreamPower ?? 0, lens.speedBoost);
      world.recomputeStats();
      world.spawnRingParticle(p.x, p.y, 14, 10, 48, 0x22d3ee, 0.22, true);
      world.spawnParticleBurst(p.x, p.y, 20, 7, 0x38bdf8, 60, 170, 1.4, 3.0, 0.12, 0.26, 30, 'spark', true);
      world.events.pushOnce('lens_slipstream', p.x, p.y, 20);
      break;
    }
  }
}

export { PRISM_REFRACT_KB_MULT, PRISM_REFRACT_SHOT_SPEED };
