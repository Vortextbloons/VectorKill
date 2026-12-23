import { createDamageRequest } from '../../../engine/combat/DamagePolicies';
import { applySlowEffect } from '../../../engine/combat/StatusEffectSystem';
import { damagePillar } from '../../../engine/PhysicsSystem';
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

function createLensSlot(index: number): MirrorLensState {
  return {
    active: false,
    id: index,
    x: 0,
    y: 0,
    nx: 1,
    ny: 0,
    tx: 0,
    ty: 1,
    halfWidth: PRISM_LENS_BASE_HALF_WIDTH,
    life: 0,
    maxLife: PRISM_LENS_BASE_DURATION,
    flashTimer: 0,
    playerCooldown: 0,
    speedBoost: 0.35,
    isDome: false,
    isOrbit: false,
    orbitAngle: 0,
    orbitRadius: 74,
  };
}

function createMineSlot(): PrismMineState {
  return {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    facet: 0,
    timer: 0,
    maxTimer: 1.1,
    radius: 135,
    damage: 25,
    spin: 0,
  };
}

export const MAX_PRISM_WIRES = 12;
export const MAX_PRISM_NODES = 6;

export class PrismLockRifle implements PrismWeaponPort {
  readonly isPrismWeapon = true as const;
  readonly previewSound = 'prism_shift' as const;

  readonly lenses: MirrorLensState[] = Array.from({ length: MAX_MIRROR_LENSES }, (_, i) => createLensSlot(i));
  readonly mines: PrismMineState[] = Array.from({ length: MAX_PRISM_MINES }, () => createMineSlot());
  readonly wires: PrismWireState[] = Array.from({ length: MAX_PRISM_WIRES }, () => ({
    active: false, ax: 0, ay: 0, bx: 0, by: 0, life: 0, maxLife: 2, tickTimer: 0, damage: 6,
  }));
  readonly nodes: PrismNodeState[] = Array.from({ length: MAX_PRISM_NODES }, () => ({
    active: false, x: 0, y: 0, life: 0, maxLife: 3, cooldown: 0, facet: 0 as PrismFacetId,
  }));
  readonly decoy: PrismDecoyState = {
    active: false, x: 0, y: 0, angle: 0, life: 0, maxLife: 2, flashTimer: 0,
  };

  private facet: PrismFacetId = 0;
  private prevFacet: PrismFacetId = 0;
  private ammo = PRISM_BASE_MAG;
  private maxAmmo = PRISM_BASE_MAG;
  private reloading = false;
  private reloadTimer = 0;
  private reloadDuration = PRISM_BASE_RELOAD;

  private shiftFlash = 0;
  private parryTimer = 0;
  private parryRadius = 120;
  private parryShield = 6;
  private echoTimer = 0;
  private recycleWindow = 0;
  private recycleCount = 0;

  private triadMask = 0;
  private triadWindow = 0;
  private triadTimer = 0;
  private corridorTick = 0;
  private corridorActive = false;
  private corridorA = -1;
  private corridorB = -1;
  private nextLensOrder = 0;
  private lensOrder: number[] = [-1, -1, -1, -1];
  private hasArmedMine = false;
  private enemyScratch: Enemy[] = new Array<Enemy>(128);
  // Mutation runtime state (zero-alloc)
  private overclockHeat = 0;
  private ventLockTimer = 0;
  private heatDecayDelay = 0;
  private debtHitCounter = 0;
  private prismCharges = 0;
  private lastPlayerHp = -1;
  private lastHitEnemyX = 0;
  private lastHitEnemyY = 0;
  private hasLastHitEnemy = false;
  private wireWrite = 0;
  private nodeWrite = 0;

  // Reusable zero-allocation DamageRequests
  private readonly splashReq: DamageRequest = createDamageRequest('explosion', {
    source: 'radial_burst',
    target: null!,
    baseDamage: 0,
    dirX: 0,
    dirY: 0,
  });
  private readonly crossReq: DamageRequest = createDamageRequest('secondaryEffect', {
    source: 'radial_burst',
    target: null!,
    baseDamage: 0,
    dirX: 0,
    dirY: 0,
  });
  private readonly corridorReq: DamageRequest = createDamageRequest('secondaryEffect', {
    source: 'ability',
    target: null!,
    baseDamage: 0,
    dirX: 0,
    dirY: 0,
  });
  private readonly collapseReq: DamageRequest = createDamageRequest('explosion', {
    source: 'shatter',
    target: null!,
    baseDamage: 0,
    dirX: 0,
    dirY: 0,
  });

  getFacet(): PrismFacetId { return this.facet; }
  getAmmo(): number { return this.ammo; }
  getMaxAmmo(): number { return this.maxAmmo; }
  isReloading(): boolean { return this.reloading; }
  getReloadProgress(): number {
    if (!this.reloading) return 1;
    return Math.max(0, Math.min(1, 1 - this.reloadTimer / Math.max(0.05, this.reloadDuration)));
  }
  getTriadTimer(): number { return this.triadTimer; }
  getShiftFlash(): number { return this.shiftFlash; }
  getParryTimer(): number { return this.parryTimer; }
  getCorridorActive(): boolean { return this.corridorActive; }
  getPrismCharges(): number { return this.prismCharges; }
  getOverclockHeat(): number { return this.overclockHeat; }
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
    this.maxAmmo = PRISM_BASE_MAG;
    this.ammo = this.maxAmmo;
    this.reloading = false;
    this.reloadTimer = 0;
    this.reloadDuration = PRISM_BASE_RELOAD;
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

  private syncPlayerFields(world: WeaponWorld): void {
    const p = world.player;
    p.prismFacet = this.facet;
    p.prismReloading = this.reloading;
    p.prismReloadProgress = this.getReloadProgress();
    p.prismAmmoRatio = this.maxAmmo > 0 ? this.ammo / this.maxAmmo : 1;
    p.prismTriadActive = this.triadTimer > 0;
    p.prismShiftFlash = this.shiftFlash;
  }

  private computeMaxAmmo(world: WeaponWorld): number {
    // Overclocked Spool: +20 base shards, +10 per extra stack (Single-Bore halves the total below)
    const spoolStacks = world.getMutationStacks('overclocked_spool');
    const spoolAmmo = spoolStacks > 0
      ? PRISM_OVERCLOCKED_SPOOL_BASE_AMMO + PRISM_OVERCLOCKED_SPOOL_AMMO_PER_EXTRA_STACK * (spoolStacks - 1)
      : 0;
    const base = PRISM_BASE_MAG + 5 * world.getSkillRank('ky_mag_1') + spoolAmmo;
    return world.getMutationStacks('single_bore_prism') > 0 ? Math.max(6, Math.ceil(base * 0.5)) : base;
  }

  private computeReloadDuration(world: WeaponWorld): number {
    const mag1 = world.getSkillRank('ky_mag_1');
    const mag3 = world.getSkillRank('ky_mag_3');
    const key = world.getSkillRank('ky_mag_key');
    const mult = (1 - 0.10 * mag1) * (1 - 0.10 * mag3) * (key > 0 && this.hasArmedMine ? 0.75 : 1);
    return Math.max(0.45, PRISM_BASE_RELOAD * mult);
  }

  private getFractureCap(world: WeaponWorld): number {
    return PRISM_FRACTURE_BASE_CAP + 2 * world.getSkillRank('ky_alc_1');
  }

  private applyFractureMarks(world: WeaponWorld, enemy: Enemy, amount: number): void {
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
  private lensCrossed(lens: MirrorLensState, x0: number, y0: number, x1: number, y1: number, pad = 0, _thick = 0): boolean {
    const r = lens.halfWidth + pad;
    return distToSegmentSq(lens.x, lens.y, x0, y0, x1, y1) <= r * r;
  }

  private findWarpPartner(excludeIdx: number): MirrorLensState | null {
    let pick: MirrorLensState | null = null;
    let oldest = Number.POSITIVE_INFINITY;
    for (let i = 0; i < MAX_MIRROR_LENSES; i++) {
      if (i === excludeIdx) continue;
      const l = this.lenses[i]!;
      if (!l.active || l.isOrbit) continue;
      if (this.lensOrder[i]! < oldest) {
        oldest = this.lensOrder[i]!;
        pick = l;
      }
    }
    return pick;
  }

  private triggerDebtShatter(world: WeaponWorld): void {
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

  private startReload(world: WeaponWorld, port: WeaponCombatPort): void {
    if (this.reloading) return;
    this.reloading = true;
    this.ammo = 0;
    this.reloadDuration = this.computeReloadDuration(world);
    this.reloadTimer = this.reloadDuration;
    const p = world.player;
    world.events.push('prism_reload_start', p.x, p.y, 26, 0, 0, this.facet, getFacetProfile(this.facet).color);
    world.spawnParticleBurst(p.x, p.y, 26, 10, getFacetProfile(this.facet).color, 55, 165, 1.8, 3.8, 0.14, 0.3, 90, 'shard', true);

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

  private completeReload(world: WeaponWorld): void {
    this.reloading = false;
    this.reloadTimer = 0;
    this.maxAmmo = this.computeMaxAmmo(world);
    this.ammo = this.maxAmmo;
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

  private spawnPrismMine(world: WeaponWorld, angle: number): void {
    let slot: PrismMineState | null = null;
    for (let i = 0; i < MAX_PRISM_MINES; i++) {
      if (!this.mines[i]!.active) { slot = this.mines[i]!; break; }
    }
    if (!slot) slot = this.mines[0]!;
    const p = world.player;
    slot.active = true;
    slot.x = p.x + Math.cos(angle) * 24;
    slot.y = p.y + Math.sin(angle) * 24;
    slot.z = 22;
    slot.vx = Math.cos(angle) * 260;
    slot.vy = Math.sin(angle) * 260;
    slot.vz = 175;
    slot.facet = this.facet;
    slot.timer = 1.1;
    slot.maxTimer = 1.1;
    slot.radius = 148;
    slot.damage = Math.round(world.computedWeaponStats.damage * 5.0);
    slot.spin = 0;
    this.hasArmedMine = true;
  }

  private detonateMine(world: WeaponWorld, mine: PrismMineState, port: WeaponCombatPort): void {
    mine.active = false;
    const prof = getFacetProfile(mine.facet);
    world.events.push('prism_mine_boom', mine.x, mine.y, 18, 0, 0, mine.facet, prof.color);
    world.spawnRingParticle(mine.x, mine.y, 14, 14, mine.radius, prof.color, 0.36, true);
    world.spawnRingParticle(mine.x, mine.y, 18, 8, mine.radius * 0.65, 0xffffff, 0.24, true);
    world.spawnParticleBurst(mine.x, mine.y, 18, 20, prof.color, 90, 320, 2.2, 5.5, 0.16, 0.42, 180, 'shard', true);
    world.addShake(6.5, 0, 1);
    world.addHitStop(0.025);

    const cnt = world.spatialHash.queryRadius(mine.x, mine.y, mine.radius, this.enemyScratch);
    for (let i = 0; i < cnt; i++) {
      const e = this.enemyScratch[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      if (mine.facet === 0) this.applyFractureMarks(world, e, 5);
      this.splashReq.target = e;
      this.splashReq.baseDamage = mine.facet === 1 ? Math.round(mine.damage * 1.45) : mine.damage;
      this.splashReq.dirX = e.x - mine.x;
      this.splashReq.dirY = e.y - mine.y;
      this.splashReq.knockbackXY = mine.facet === 1 ? 340 : 210;
      this.splashReq.knockbackZ = mine.facet === 1 ? 180 : 95;
      this.splashReq.procCoeff = 0.85;
      this.splashReq.color = prof.color;
      this.splashReq.coreColor = prof.coreColor;
      this.splashReq.critChance = world.computedWeaponStats.critChance + (mine.facet === 2 ? 0.3 : 0);
      port.applyDamage(this.splashReq);
    }

    if (mine.facet === 1) {
      for (let i = 0; i < world.pillars.length; i++) {
        const pil = world.pillars[i]!;
        if (pil.destroyed) continue;
        const dx = pil.x - mine.x;
        const dy = pil.y - mine.y;
        if (dx * dx + dy * dy <= (mine.radius + pil.radius) * (mine.radius + pil.radius)) {
          const d = Math.hypot(dx, dy) || 1;
          damagePillar(world as any, pil, mine.damage * 2.2, dx / d, dy / d);
        }
      }
    } else if (mine.facet === 2) {
      // Lance mine erupts in an 8-way piercing crystal volley!
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const shard = this.fireFacetShard(world, port, mine.x, mine.y, 20, a, 2, true, 0.9, 1.0);
        if (shard) {
          shard.pierceLeft += 2;
          shard.maxLife = 0.55;
          shard.life = 0.55;
        }
      }
    }
  }

  private fireFacetShard(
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
    const stats = world.computedWeaponStats;
    const prof = getFacetProfile(facet);
    const siegeRank = world.getSkillRank('ky_alc_2b');
    const finalCutRank = world.getSkillRank('ky_mag_2a');
    const isFinalQuarter = !isEcho && !this.reloading && this.ammo <= Math.ceil(this.maxAmmo * 0.25);
    const gambitStacks = world.getMutationStacks('empty_chamber_gambit');
    const singleBoreStacks = world.getMutationStacks('single_bore_prism');
    const singleBore = singleBoreStacks > 0;
    const scatterStacks = world.getMutationStacks('scatter_crystal');
    const mag1Rank = world.getSkillRank('ky_mag_1');
    const reboundStacks = world.getMutationStacks('rebounding_facets');

    let dmg = stats.damage * prof.damageMult * damageScale;
    let critChance = stats.critChance * prof.critMult + prof.critAdd;
    let pierce = stats.pierce + prof.pierceAdd;
    let kbXY = stats.knockbackXY * prof.kbXYMult;
    let kbZ = stats.knockbackZ * prof.kbZMult;
    let color = prof.color;
    let coreColor = prof.coreColor;
    let procCoeff = prof.procCoeff * procScale * (isEcho ? 0.65 : 1);
    let areaMult = 1;

    if (singleBore && !isEcho) {
      dmg *= 3.2;
      pierce += 4 + (singleBoreStacks - 1);
      areaMult *= 1.25 + 0.18 * (singleBoreStacks - 1);
      procCoeff = 1.0;
    }

    if (scatterStacks >= 2 && !isEcho) {
      pierce += 1;
      kbXY += 25 * (scatterStacks - 1);
    }

    // Faceted Magazine rank 2+: every 6th shard (4th at rank 4) is oversized & pierces +1!
    if (!isEcho && mag1Rank >= 2 && world.player.attackCounter % (mag1Rank >= 4 ? 4 : 6) === 0) {
      areaMult *= 1.2;
      pierce += 1;
      coreColor = 0xffffff;
    }

    if (facet === 2 && siegeRank > 0) {
      pierce += siegeRank;
    }
    if (facet === 1 && siegeRank > 0) {
      kbXY += 65 * siegeRank;
      kbZ += 45 * siegeRank;
    }

    // Final Cut: rank 1 final 25%; rank 2 widens to 35% + extra pierce & lift!
    const finalThreshold = finalCutRank >= 2 ? 0.35 : 0.25;
    if (!isEcho && !this.reloading && finalCutRank > 0 && this.ammo <= Math.ceil(this.maxAmmo * finalThreshold)) {
      dmg *= finalCutRank >= 2 ? 1.8 : 1.5;
      critChance += finalCutRank >= 2 ? 0.40 : 0.25;
      if (finalCutRank >= 2) {
        pierce += 1;
        kbZ += 75;
      }
      coreColor = 0xfef08a;
    }

    // Empty-Chamber Gambit: rank widens boosted clip window up to 55% and adds crit!
    const gambitRatio = Math.min(0.55, 0.3 + 0.05 * Math.max(0, gambitStacks - 1));
    if (!isEcho && gambitStacks > 0 && this.ammo <= Math.ceil(this.maxAmmo * gambitRatio)) {
      dmg *= 2.2 + 0.25 * (gambitStacks - 1);
      critChance += 0.4 + 0.1 * (gambitStacks - 1);
      procCoeff += 0.4;
      coreColor = 0xfef08a;
    }

    // Triad Lock rainbow prism overdrive
    if (this.triadTimer > 0 && !isEcho) {
      const huePick = (world.player.attackCounter + facet) % 3;
      color = getFacetProfile(huePick).color;
      coreColor = 0xffffff;
      pierce = Math.max(pierce, stats.pierce + 2);
      critChance = Math.max(critChance, stats.critChance + 0.25);
    }

    const proj = port.fireProjectile(x, y, z, angle, facet, isEcho, false, {
      damage: Math.max(1, dmg),
      area: stats.area * areaMult,
      radius: prof.radius * stats.area * areaMult,
      speed: stats.projectileSpeed * prof.speedMult * (singleBore && !isEcho ? 1.35 : 1),
      life: stats.duration,
      knockbackXY: kbXY,
      knockbackZ: kbZ,
      pierce,
      critChance,
      critMultiplier: stats.critMultiplier,
      color,
      coreColor,
      procCoeff: Math.min(1.2, procCoeff),
    });
    if (proj) {
      proj.prismFacet = facet;
      proj.lensMask = 0;
      proj.prismBoosted = false;
      proj.prismPierceHits = 0;
      proj.prismCorridorChild = false;
      if (reboundStacks > 0 && !isEcho) {
        proj.bounces = 1 + reboundStacks;
      }
    }
    return proj;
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
        if (Math.random() < dt * 16) {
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
      if ((p.thermalHeatPauseTimer ?? 0) > 0) p.thermalHeatPauseTimer = Math.max(0, (p.thermalHeatPauseTimer ?? 0) - dt);
      const locked = (p.thermalBandLockTimer ?? 0) > 0;
      const band: 0 | 1 | 2 = locked
        ? (p.thermalBandLocked ?? 0)
        : heat >= 75 ? 2 : heat >= 40 ? 1 : 0;
      p.thermalBand = band;
      this.facet = band === 0 ? 0 : band === 1 ? 2 : 1; // 0=Primer, 2=Lance, 1=Detonator
      this.reloading = false;
      this.ammo = this.maxAmmo;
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
          this.triggerDetonatorSplash(world, this.decoy.x, this.decoy.y, world.computedWeaponStats.damage * 2.2, -1, true, 240, 120, ctx, 2);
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
      if (w.life <= 0) { w.active = false; continue; }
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
    const targetMax = this.computeMaxAmmo(world);
    if (targetMax > this.maxAmmo) {
      const gained = targetMax - this.maxAmmo;
      this.maxAmmo = targetMax;
      if (!this.reloading) this.ammo += gained;
    } else if (targetMax < this.maxAmmo) {
      this.maxAmmo = targetMax;
      this.ammo = Math.min(this.ammo, this.maxAmmo);
    }

    // Natural reload timer
    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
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

    // Update Spent-Core Mines
    let anyMine = false;
    for (let i = 0; i < MAX_PRISM_MINES; i++) {
      const m = this.mines[i]!;
      if (!m.active) continue;
      anyMine = true;
      m.spin += dt * 7.5;
      m.timer -= dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.vx *= Math.exp(-3.4 * dt);
      m.vy *= Math.exp(-3.4 * dt);
      m.vz -= 680 * dt;
      m.z += m.vz * dt;
      if (m.z <= 12) {
        m.z = 12;
        if (Math.abs(m.vz) > 40) m.vz = -m.vz * 0.42;
        else m.vz = 0;
      }
      const hx = world.map.halfWidth - 22;
      const hy = world.map.halfHeight - 22;
      m.x = Math.max(-hx, Math.min(hx, m.x));
      m.y = Math.max(-hy, Math.min(hy, m.y));

      // Gentle pull + proximity trigger
      const pCnt = world.spatialHash.queryRadius(m.x, m.y, m.radius * 0.85, this.enemyScratch);
      let trigger = m.timer <= 0;
      for (let k = 0; k < pCnt; k++) {
        const e = this.enemyScratch[k]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        const dx = m.x - e.x;
        const dy = m.y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        const resist = 1 - e.displacementResist;
        e.vx += (dx / d) * 180 * resist * dt;
        e.vy += (dy / d) * 180 * resist * dt;
        if (d <= e.radius + 20 && m.timer < m.maxTimer - 0.25) trigger = true;
      }
      if (trigger) {
        this.detonateMine(world, m, ctx);
      }
    }
    this.hasArmedMine = anyMine;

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

    if (this.reloading || this.ventLockTimer > 0) {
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
      this.ammo = this.maxAmmo;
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
              world.spawnMoltenPuddle(p.x + Math.cos(angle) * 42, p.y + Math.sin(angle) * 42, 68, 6.0, world.computedWeaponStats.damage * 1.15);
            }
          } else if (world.hasSkill('ro_pas_key')) {
            // Thermal Equilibrium keystone: 1.5s supercharged Detonator before venting!
            p.thermalSuperchargeTimer = 1.5;
            p.thermalBandLocked = 2;
            p.thermalBandLockTimer = 1.5;
            p.thermalHeat = 99;
            world.spawnRingParticle(p.x, p.y, 24, 14, 92, 0xd946ef, 0.34, true);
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
    if (this.ammo <= 0) {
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
      this.ammo = Math.max(1, this.ammo);
    } else {
      this.ammo = Math.max(0, this.ammo - ammoCost);
    }

    // Overclocked Spool heat ramp & vent blast at 100%
    const spoolStacks = world.getMutationStacks('overclocked_spool');
    if (spoolStacks > 0) {
      this.heatDecayDelay = 0.65;
      this.overclockHeat = Math.min(1, this.overclockHeat + 0.10 + 0.02 * (spoolStacks - 1));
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
      this.fireFacetShard(world, ctx, this.decoy.x, this.decoy.y, 26, angle, this.facet, true, 0.5 + 0.15 * (bStacks - 1), 0.65);
    }

    // Harmonic Echo: every 3rd shot (every 2nd at rank 3!) echoes the PREVIOUS facet!
    const echoRank = world.getSkillRank('ky_shf_3');
    const echoCadence = echoRank >= 3 ? 2 : 3;
    if (echoRank > 0 && this.echoTimer > 0 && p.attackCounter % echoCadence === 0) {
      const echoScale = 0.75 + 0.25 * (echoRank - 1);
      this.fireFacetShard(world, ctx, p.x, p.y, 26, angle + 0.06, this.prevFacet, true, echoScale, 0.85);
    }

    // Muzzle spark + distinct per-facet sound cue
    world.spawnParticleBurst(mx, my, 26, this.facet === 1 ? 4 : 2, prof.color, 65, 165, 1.3, 2.8, 0.07, 0.14, 15, 'spark', true);
    const evType = this.facet === 0 ? 'prism_primer' : this.facet === 1 ? 'prism_detonator' : 'prism_lance';
    world.events.push(evType, mx, my, 26, Math.cos(angle), Math.sin(angle), this.ammo <= Math.ceil(this.maxAmmo * 0.25) ? 1.25 : 1, prof.color);

    if (this.ammo <= 0 && this.triadTimer <= 0 && !gambit) {
      this.startReload(world, ctx);
    }
    this.syncPlayerFields(world);
  }

  private sweepParry(world: WeaponWorld): void {
    const p = world.player;
    const rSq = this.parryRadius * this.parryRadius;
    let idx = 0;
    while (idx < world.activeEnemyProjectileCount) {
      const ep = world.enemyProjectiles[idx]!;
      const dx = ep.x - p.x;
      const dy = ep.y - p.y;
      if (dx * dx + dy * dy <= rSq) {
        world.spawnRingParticle(ep.x, ep.y, ep.z, 4, 28, 0x22d3ee, 0.18, true);
        world.spawnParticleBurst(ep.x, ep.y, ep.z, 6, 0xe0f2fe, 60, 180, 1.5, 3.2, 0.1, 0.22, 60, 'shard', true);
        world.events.pushOnce('prism_parry', ep.x, ep.y, ep.z);
        world.releaseEnemyProjectile(idx);
        const ab0 = p.abilities[0];
        if (ab0 && ab0.charges < ab0.maxCharges) {
          ab0.cooldownLeft = Math.max(0.05, ab0.cooldownLeft - 0.4);
        }
        if (p.shieldMax > 0) {
          p.shieldHp = Math.min(p.shieldMax, p.shieldHp + this.parryShield);
        } else {
          p.temporaryShield = Math.min(35, p.temporaryShield + this.parryShield);
          world.recomputeStats();
          p.shieldHp = Math.min(p.shieldMax, p.shieldHp + this.parryShield);
        }
        continue;
      }
      idx++;
    }
  }

  triggerPrismShift(world: WeaponWorld, port: WeaponCombatPort, angle: number): void {
    const p = world.player;

    // Refractive Overheat transforms SPACE into Thermal Vent / Band-Lock!
    if (p.thermalActive) {
      const heatSinks = world.getSkillRank('ro_pas_1');
      const implosionVent = world.getSkillRank('ro_pas_3');
      const currentBand: 0 | 1 | 2 = p.thermalBand ?? 0;
      const prevHeat = p.thermalHeat ?? 0;
      const dumped = Math.min(35, prevHeat);
      p.thermalOverheated = false;
      p.thermalVentTimer = 0;
      p.thermalHeat = Math.max(0, prevHeat - 35);
      p.thermalBandLocked = currentBand;
      p.thermalBandLockTimer = 3.0 + heatSinks * 0.5;
      this.shiftFlash = 0.32;
      const bandColor = currentBand === 2 ? 0xd946ef : currentBand === 1 ? 0x818cf8 : 0x22d3ee;

      // Shatter-Quench threshold crossing wave on SPACE vent!
      if (world.getMutationStacks('cryo_sink') > 0 && ((prevHeat >= 75 && p.thermalHeat < 75) || (prevHeat >= 40 && p.thermalHeat < 40))) {
        const snapR = 185;
        const sCnt = world.spatialHash.queryRadius(p.x, p.y, snapR, this.enemyScratch);
        for (let k = 0; k < sCnt; k++) {
          const e = this.enemyScratch[k]!;
          if (e.state === 'alive') { e.slowTimer = Math.max(e.slowTimer, 2.5); e.slowStrength = Math.max(e.slowStrength, 0.5); }
        }
        for (let k = 0; k < world.activeEnemyProjectileCount; k++) {
          const ep = world.enemyProjectiles[k]!;
          if (Math.hypot(ep.x - p.x, ep.y - p.y) <= snapR * 1.15) ep.stallTimer = Math.max(ep.stallTimer, 1.5);
        }
        world.spawnRingParticle(p.x, p.y, 20, 14, snapR, 0x67e8f9, 0.34, true);
        world.events.push('cryo_snap_wave', p.x, p.y, 22, 0, 0, 1, 0x67e8f9);
      }

      // Melting Barrel: venting detonates all molten crystal puddles!
      if (world.getMutationStacks('melting_barrel') > 0) {
        for (let k = 0; k < world.moltenPuddles.length; k++) {
          const mp = world.moltenPuddles[k]!;
          if (!mp.active) continue;
          mp.active = false;
          this.triggerDetonatorSplash(world, mp.x, mp.y, mp.damage * 2.8, -1, true, 240, 130, port, 2);
          world.spawnRingParticle(mp.x, mp.y, 12, 14, mp.radius * 1.45, 0xd946ef, 0.3, true);
        }
      }

      world.spawnRingParticle(p.x, p.y, 22, 12, implosionVent > 0 ? 185 : 92, bandColor, 0.32, true);
      world.spawnParticleBurst(p.x, p.y, 24, 12, 0xe2e8f0, 70, 210, 2.2, 4.8, 0.14, 0.3, -40, 'dust', false);
      // Implosion Vent (ro_pas_3): pull nearby enemies inward proportional to dumped Heat + apply Fracture Marks!
      if (implosionVent > 0) {
        const vr = 155 + implosionVent * 28 + dumped * 1.4;
        const pullForce = 260 + dumped * 6;
        const vCnt = world.spatialHash.queryRadius(p.x, p.y, vr, this.enemyScratch);
        for (let k = 0; k < vCnt; k++) {
          const e = this.enemyScratch[k]!;
          if (e.state !== 'alive') continue;
          const dx = p.x - e.x;
          const dy = p.y - e.y;
          const d = Math.hypot(dx, dy) || 1;
          e.vx += (dx / d) * pullForce * (1 - e.displacementResist);
          e.vy += (dy / d) * pullForce * (1 - e.displacementResist);
          this.applyFractureMarks(world, e, implosionVent + (dumped >= 25 ? 1 : 0));
        }
      }
      world.addShake(4.5, 0, -1);
      world.events.push('thermal_vent', p.x, p.y, 24, Math.cos(angle), Math.sin(angle), 1, bandColor);
      this.syncPlayerFields(world);
      return;
    }

    const oldFacet = this.facet;
    const leftoverFrac = this.maxAmmo > 0 ? this.ammo / this.maxAmmo : 0;

    // Overflow Dump (Branch 3): shifting early dumps leftover shards (rank 2 pierces +1 & +20% dmg!)
    const dumpRank = world.getSkillRank('ky_shf_2a');
    if (dumpRank > 0 && leftoverFrac > 0.1 && !this.reloading) {
      const maxShards = dumpRank >= 2 ? 10 : 5;
      const dumpCount = Math.max(1, Math.min(maxShards, Math.ceil(leftoverFrac * maxShards)));
      const fanSpan = 0.14 * (dumpCount - 1);
      for (let i = 0; i < dumpCount; i++) {
        const a = angle + (dumpCount > 1 ? -fanSpan * 0.5 + (i / (dumpCount - 1)) * fanSpan : 0);
        const s = this.fireFacetShard(world, port, p.x, p.y, 26, a, oldFacet, true, dumpRank >= 2 ? 1.25 : 1.0, 0.85);
        if (s && dumpRank >= 2) s.pierceLeft += 1;
      }
      world.spawnRingParticle(p.x, p.y, 26, 10, 56, getFacetProfile(oldFacet).color, 0.22, true);
    }

    // Quick Prism rank 2+: brief speed hop & rank 4 Fracture Mark ping!
    const shf1 = world.getSkillRank('ky_shf_1');
    if (shf1 >= 2) {
      p.slipstreamTimer = Math.max(p.slipstreamTimer, 1.2);
      p.slipstreamPower = Math.max(p.slipstreamPower ?? 0, 0.10 * shf1);
      if (shf1 >= 4) {
        const pCnt = world.spatialHash.queryRadius(p.x, p.y, 170, this.enemyScratch);
        for (let k = 0; k < pCnt; k++) {
          const e = this.enemyScratch[k]!;
          if (e.state === 'alive') this.applyFractureMarks(world, e, 1);
        }
      }
    }

    // Blink Shift: leave glass decoy and teleport!
    const blinkStacks = world.getMutationStacks('blink_shift');
    if (blinkStacks > 0) {
      this.decoy.active = true;
      this.decoy.x = p.x;
      this.decoy.y = p.y;
      this.decoy.angle = angle;
      this.decoy.life = 2.0 + (blinkStacks - 1) * 0.4;
      this.decoy.maxLife = this.decoy.life;
      this.decoy.flashTimer = 0.2;
      const moveLen = Math.hypot(p.vx, p.vy);
      const bx = moveLen > 20 ? p.vx / moveLen : Math.cos(angle);
      const by = moveLen > 20 ? p.vy / moveLen : Math.sin(angle);
      const hx = world.map.halfWidth - 36;
      const hy = world.map.halfHeight - 36;
      const blinkDist = 145 + 22 * (blinkStacks - 1);
      p.x = Math.max(-hx, Math.min(hx, p.x + bx * blinkDist));
      p.y = Math.max(-hy, Math.min(hy, p.y + by * blinkDist));
      world.spawnRingParticle(p.x, p.y, 18, 8, 52, 0x38bdf8, 0.24, true);
    }

    // Overclocked Spool: shifting resets heat & grants a speed burst on next clip
    if (world.getMutationStacks('overclocked_spool') > 0 && this.overclockHeat > 0.1) {
      this.overclockHeat = 0;
      p.prismSurgeAspdBonus = Math.max(p.prismSurgeAspdBonus ?? 0, 0.35);
      p.prismSurgeTimer = Math.max(p.prismSurgeTimer ?? 0, 1.5);
      world.recomputeStats();
    }

    const phaseSkip = world.getMutationStacks('phase_skip_lock') > 0;
    this.prevFacet = oldFacet;
    if (!phaseSkip) {
      this.facet = ((this.facet + 1) % 3) as PrismFacetId;
    } else {
      // Phase-Skip Lock: every Fracture-Marked enemy takes an instant cross-facet hit!
      for (let ei = 0; ei < world.activeEnemyCount; ei++) {
        const e = world.enemies[ei]!;
        if (e.state !== 'alive' || (e.fractureMarks ?? 0) <= 0) continue;
        if (this.facet === 0) {
          this.triggerDetonatorSplash(world, e.x, e.y, world.computedWeaponStats.damage * 1.4, -1, false, 140, 65, port, 0);
        } else if (this.facet === 1) {
          this.crossReq.target = e;
          this.crossReq.baseDamage = Math.max(6, Math.round(world.computedWeaponStats.damage * 1.2));
          this.crossReq.dirX = e.x - p.x;
          this.crossReq.dirY = e.y - p.y;
          this.crossReq.critChance = world.computedWeaponStats.critChance + 0.3;
          this.crossReq.procCoeff = 0.7;
          this.crossReq.color = 0x818cf8;
          port.applyDamage(this.crossReq);
        } else {
          this.applyFractureMarks(world, e, 3);
        }
      }
    }

    this.reloading = false;
    this.reloadTimer = 0;
    this.maxAmmo = this.computeMaxAmmo(world);
    const anchorStacks = world.getMutationStacks('anchor_shift');
    this.ammo = anchorStacks > 0 ? Math.ceil(this.maxAmmo * (1.2 + 0.1 * (anchorStacks - 1))) : this.maxAmmo;
    this.shiftFlash = 0.35;

    // Anchor Shift: pull enemies inward, erase enemy shots at rank 2+, & Fracture-Mark pulled targets!
    if (anchorStacks > 0) {
      const aRad = 240 + 32 * (anchorStacks - 1);
      const aCnt = world.spatialHash.queryRadius(p.x, p.y, aRad, this.enemyScratch);
      world.spawnRingParticle(p.x, p.y, 16, aRad * 0.8, 22, 0xa855f7, 0.28, true);
      for (let i = 0; i < aCnt; i++) {
        const e = this.enemyScratch[i]!;
        if (e.state !== 'alive') continue;
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        const res = 1 - e.displacementResist;
        e.vx += (dx / d) * (290 + 60 * (anchorStacks - 1)) * res;
        e.vy += (dy / d) * (290 + 60 * (anchorStacks - 1)) * res;
        if (anchorStacks >= 2) this.applyFractureMarks(world, e, Math.min(4, anchorStacks - 1));
      }
      if (anchorStacks >= 2) {
        const rSq = aRad * aRad;
        let ei = 0;
        while (ei < world.activeEnemyProjectileCount) {
          const ep = world.enemyProjectiles[ei]!;
          const dx = ep.x - p.x;
          const dy = ep.y - p.y;
          if (dx * dx + dy * dy <= rSq) {
            world.spawnParticleBurst(ep.x, ep.y, ep.z, 4, 0xa855f7, 40, 120, 1.4, 2.8, 0.1, 0.2, 40, 'shard', true);
            world.releaseEnemyProjectile(ei);
            continue;
          }
          ei++;
        }
      }
      for (let li = 0; li < MAX_MIRROR_LENSES; li++) {
        const l = this.lenses[li]!;
        if (!l.active || l.isOrbit || l.isDome) continue;
        const t = world.spatialHash.queryNearest(l.x, l.y, 600);
        if (t) {
          const ang = Math.atan2(t.y - l.y, t.x - l.x);
          l.nx = Math.cos(ang);
          l.ny = Math.sin(ang);
          l.tx = -l.ny;
          l.ty = l.nx;
          l.flashTimer = 0.22;
        }
      }
    }

    const ab0Params = p.abilities[0].params;
    const surgeBonus = ab0Params.shiftAspdBonus ?? 0;
    if (surgeBonus > 0) {
      p.prismSurgeAspdBonus = surgeBonus;
      p.prismSurgeTimer = ab0Params.shiftAspdDuration ?? 1.2;
      world.recomputeStats();
    }

    const echoRank = world.getSkillRank('ky_shf_3');
    if (echoRank > 0) {
      this.echoTimer = 2.5 + 0.5 * (echoRank - 1);
    }

    const parryRank = world.getSkillRank('ky_shf_2b');
    if (parryRank > 0) {
      this.parryRadius = ab0Params.shiftParryRadius ?? (parryRank >= 2 ? 175 : 150);
      this.parryShield = ab0Params.shiftParryShield ?? (parryRank >= 2 ? 15 : 10);
      this.parryTimer = ab0Params.shiftParryDuration ?? (parryRank >= 2 ? 0.65 : 0.45);
      this.sweepParry(world);
      world.spawnRingParticle(p.x, p.y, 22, 16, this.parryRadius, 0xe0f2fe, 0.28, true);
    }

    // Triad Lock (Branch 3 Keystone): cycle all 3 facets within 6s
    if (world.getSkillRank('ky_shf_key') > 0) {
      this.triadMask |= 1 << oldFacet;
      this.triadMask |= 1 << this.facet;
      this.triadWindow = 6.0;
      if (this.triadMask === 0b111 && this.triadTimer <= 0.2) {
        this.triadMask = 0;
        this.triadTimer = 3.5;
        world.recomputeStats();
        world.events.push('triad_lock', p.x, p.y, 28, 0, 0, 1, 0xd946ef);
        world.spawnRingParticle(p.x, p.y, 22, 14, 128, 0x22d3ee, 0.36, true);
        world.spawnRingParticle(p.x, p.y, 24, 10, 96, 0xd946ef, 0.32, true);
        world.spawnRingParticle(p.x, p.y, 26, 6, 72, 0x818cf8, 0.28, true);
        world.addShake(4.8, 0, 1);
      }
    }

    const prof = getFacetProfile(this.facet);
    world.events.push('prism_shift', p.x, p.y, 26, 0, 0, this.facet, prof.color);
    world.spawnRingParticle(p.x, p.y, 26, 8, 52, prof.color, 0.24, true);
    world.spawnParticleBurst(p.x, p.y, 26, 9, prof.color, 65, 195, 1.6, 3.6, 0.12, 0.26, 40, 'shard', true);
    this.syncPlayerFields(world);
  }

  plantMirrorLens(world: WeaponWorld, angle: number): void {
    const p = world.player;
    const ab1Params = p.abilities[1].params;
    const domeStacks = world.getMutationStacks('prism_dome');
    const orbitStacks = world.getMutationStacks('mirror_orbit');

    // Mirror Orbit: spawn 2..4 compact floating gems orbiting Kyoka!
    if (orbitStacks > 0) {
      const dur = 7.0 + (orbitStacks - 1) * 1.2;
      const gemCount = Math.min(4, 2 + (orbitStacks - 1));
      const orbitR = 82 + Math.min(24, (orbitStacks - 1) * 6);
      const fieldR = 74 + (orbitStacks - 1) * 8;
      for (let k = 0; k < gemCount; k++) {
        const lens = this.lenses[k]!;
        lens.active = true;
        lens.isOrbit = true;
        lens.isDome = false;
        lens.orbitAngle = angle + (k / gemCount) * Math.PI * 2;
        lens.orbitRadius = orbitR;
        lens.x = p.x + Math.cos(lens.orbitAngle) * orbitR;
        lens.y = p.y + Math.sin(lens.orbitAngle) * orbitR;
        lens.nx = Math.cos(lens.orbitAngle);
        lens.ny = Math.sin(lens.orbitAngle);
        lens.tx = -lens.ny;
        lens.ty = lens.nx;
        lens.halfWidth = fieldR;
        lens.life = dur;
        lens.maxLife = dur;
        lens.flashTimer = 0.3;
        lens.playerCooldown = 999;
        lens.speedBoost = ab1Params.lensSpeedBoost ?? 0.35;
        this.lensOrder[k] = this.nextLensOrder++;
      }
      world.events.push('mirror_lens_plant', p.x, p.y, 26, Math.cos(angle), Math.sin(angle), orbitR, 0x67e8f9);
      this.syncPlayerFields(world);
      return;
    }

    const maxLenses = Math.min(MAX_MIRROR_LENSES, ab1Params.lensMaxCount ?? PRISM_LENS_BASE_MAX);
    const halfWidth = domeStacks > 0
      ? 200 + 20 * (domeStacks - 1)
      : (ab1Params.lensWidth ?? PRISM_LENS_BASE_HALF_WIDTH);
    const duration = domeStacks > 0 ? 5.0 + (domeStacks - 1) * 0.7 : (ab1Params.lensDuration ?? PRISM_LENS_BASE_DURATION);
    const speedBoost = ab1Params.lensSpeedBoost ?? 0.35;

    // Pick free slot or evict oldest lens if at capacity
    let activeCount = 0;
    let pickIdx = -1;
    let oldestIdx = 0;
    let oldestOrder = Number.POSITIVE_INFINITY;
    for (let i = 0; i < MAX_MIRROR_LENSES; i++) {
      if (this.lenses[i]!.active) {
        activeCount++;
        if (this.lensOrder[i]! < oldestOrder) {
          oldestOrder = this.lensOrder[i]!;
          oldestIdx = i;
        }
      } else if (pickIdx < 0) {
        pickIdx = i;
      }
    }
    if (pickIdx < 0 || activeCount >= maxLenses) {
      pickIdx = oldestIdx;
    }

    const nx = Math.cos(angle);
    const ny = Math.sin(angle);
    const hx = world.map.halfWidth - 60;
    const hy = world.map.halfHeight - 60;
    const lx = Math.max(-hx, Math.min(hx, p.x + nx * PRISM_LENS_PLACE_DIST));
    const ly = Math.max(-hy, Math.min(hy, p.y + ny * PRISM_LENS_PLACE_DIST));

    const lens = this.lenses[pickIdx]!;
    lens.active = true;
    lens.isDome = domeStacks > 0;
    lens.isOrbit = false;
    lens.x = lx;
    lens.y = ly;
    lens.nx = nx;
    lens.ny = ny;
    lens.tx = -ny;
    lens.ty = nx;
    lens.halfWidth = halfWidth;
    lens.life = duration;
    lens.maxLife = duration;
    lens.flashTimer = 0.35;
    lens.playerCooldown = 0.2;
    lens.speedBoost = speedBoost;
    this.lensOrder[pickIdx] = this.nextLensOrder++;

    world.events.push('mirror_lens_plant', lx, ly, 26, nx, ny, halfWidth, 0x38bdf8);
    world.spawnRingParticle(lx, ly, 16, 10, halfWidth * 1.15, 0x38bdf8, 0.32, true);
    world.spawnRingParticle(lx, ly, 20, 6, halfWidth * 0.68, 0xf472b6, 0.24, true);
    world.spawnParticleBurst(lx, ly, 28, 12, 0xc084fc, 50, 180, 1.8, 4.0, 0.14, 0.34, 40, 'shard', true);
    this.syncPlayerFields(world);
  }

  onProjectileStep(
    world: WeaponWorld,
    proj: Projectile,
    oldX: number,
    oldY: number,
    port: WeaponCombatPort,
  ): void {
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
          const outAng = target
            ? Math.atan2(target.y - partner.y, target.x - partner.x)
            : proj.angle;
          const copy = this.fireFacetShard(world, port, partner.x, partner.y, proj.z, outAng, facet as PrismFacetId, true, 1.0, 0.85);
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

  private triggerDetonatorSplash(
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
    const alc1 = world.getSkillRank('ky_alc_1');
    const optics = world.getSkillRank('ky_lns_2a');
    const triStacks = world.getMutationStacks('tri_chamber_volley');
    const triWidth = triStacks > 1 ? 1 + 0.12 * (triStacks - 1) : 1;
    const debtMult = world.getMutationStacks('prismatic_debt') > 0 ? 1 + this.prismCharges * 0.15 : 1;
    const rad =
      PRISM_DETONATOR_BASE_RADIUS *
      (1 + 0.10 * alc1) *
      triWidth *
      debtMult *
      (boosted && optics > 0 ? (optics >= 2 ? 1.75 : 1.5) : 1);

    world.spawnRingParticle(x, y, 16, 8, rad, 0xd946ef, 0.24, true);
    world.spawnParticleBurst(x, y, 18, boosted ? 10 : 6, 0xe879f9, 55, 195, 1.5, 3.6, 0.12, 0.26, 120, 'shard', true);
    world.ordnance.queueFuse(world, x, y, rad, baseDamage, 0xd946ef, 'radial_burst');

    const cnt = world.spatialHash.queryRadius(x, y, rad, this.enemyScratch);
    let refunded = false;
    for (let i = 0; i < cnt; i++) {
      const e = this.enemyScratch[i]!;
      if (e.id === excludeId || e.state !== 'alive' || e.spawnDelay > 0) continue;
      const marks = e.fractureMarks ?? 0;
      if (markSpread > 0) this.applyFractureMarks(world, e, markSpread);
      const dmg = Math.max(1, Math.round(baseDamage * (0.72 + marks * 0.06)));
      this.splashReq.target = e;
      this.splashReq.baseDamage = dmg;
      this.splashReq.dirX = e.x - x;
      this.splashReq.dirY = e.y - y;
      this.splashReq.knockbackXY = kbXY * 0.72;
      this.splashReq.knockbackZ = kbZ * 0.65;
      this.splashReq.procCoeff = Math.min(1, 0.28 + marks * 0.04);
      this.splashReq.color = 0xd946ef;
      this.splashReq.coreColor = 0xfdf4ff;
      port.applyDamage(this.splashReq);

      if (!refunded && marks > 0) {
        this.tryRecycleRefund(world, port);
        refunded = true;
      }
    }
  }

  private tryRecycleRefund(world: WeaponWorld, port?: WeaponCombatPort): void {
    const rank = world.getSkillRank('ky_mag_2b');
    if (rank <= 0 || this.reloading || this.ammo >= this.maxAmmo) return;
    if (this.recycleWindow <= 0) {
      this.recycleWindow = 1.0;
      this.recycleCount = 0;
    }
    const cap = rank >= 2 ? 10 : 5;
    if (this.recycleCount >= cap) return;
    if (rank >= 2 || Math.random() < 0.5) {
      this.ammo = Math.min(this.maxAmmo, this.ammo + 1);
      this.recycleCount++;
      // Rank 2: every refunded shard fires a free cyan spark at the nearest enemy!
      if (rank >= 2 && port) {
        const p = world.player;
        const target = world.spatialHash.queryNearest(p.x, p.y, 460);
        if (target) {
          const ang = Math.atan2(target.y - p.y, target.x - p.x);
          const sp = this.fireFacetShard(world, port, p.x, p.y, 26, ang, 0, true, 0.7, 0.7);
          if (sp) sp.isSplitChild = true;
        }
      }
    }
  }

  private triggerChromaticCollapse(
    world: WeaponWorld,
    enemy: Enemy,
    port: WeaponCombatPort,
  ): void {
    const marks = enemy.fractureMarks ?? 0;
    const consume = Math.max(1, Math.ceil(marks * 0.5));
    enemy.fractureMarks = Math.max(0, marks - consume);
    const rad = 165;
    const dmg = Math.max(24, Math.round(world.computedWeaponStats.damage * (3.0 + consume * 0.25)));

    world.events.push('prism_collapse', enemy.x, enemy.y, enemy.z + 20, 0, 0, consume, 0xd946ef);
    world.spawnRingParticle(enemy.x, enemy.y, 14, 16, rad, 0x22d3ee, 0.34, true);
    world.spawnRingParticle(enemy.x, enemy.y, 18, 10, rad * 0.72, 0xd946ef, 0.28, true);
    world.spawnRingParticle(enemy.x, enemy.y, 22, 6, rad * 0.45, 0xffffff, 0.22, true);
    world.spawnParticleBurst(enemy.x, enemy.y, 20, 18, 0x818cf8, 90, 310, 2, 5, 0.16, 0.38, 150, 'shard', true);
    world.addShake(6.5, 0, 1);
    world.addHitStop(0.024);

    const cnt = world.spatialHash.queryRadius(enemy.x, enemy.y, rad, this.enemyScratch);
    let arcs = 0;
    for (let i = 0; i < cnt; i++) {
      const e = this.enemyScratch[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      applySlowEffect(e, 1.8, 0.35);
      this.collapseReq.target = e;
      this.collapseReq.baseDamage = dmg;
      this.collapseReq.dirX = e.x - enemy.x;
      this.collapseReq.dirY = e.y - enemy.y;
      this.collapseReq.knockbackXY = 210;
      this.collapseReq.knockbackZ = 145;
      // Full 1.0 procCoeff to ignite Catalyst Core, Voltaic Battery, Cracked Lens chains!
      this.collapseReq.procCoeff = 1.0;
      this.collapseReq.color = 0xc084fc;
      this.collapseReq.coreColor = 0xffffff;
      port.applyDamage(this.collapseReq);
      if (e.id !== enemy.id && arcs < 3) {
        world.spawnLightningBolt(enemy.x, enemy.y, enemy.z + 22, e.x, e.y, e.z + 22, 0x22d3ee, 0.2);
        arcs++;
      }
    }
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
      if (this.hasLastHitEnemy && Math.hypot(enemy.x - this.lastHitEnemyX, enemy.y - this.lastHitEnemyY) <= 320 && Math.hypot(enemy.x - this.lastHitEnemyX, enemy.y - this.lastHitEnemyY) > 12) {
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
      this.triggerDetonatorSplash(world, enemy.x, enemy.y, Math.round(damage * 0.55), enemy.id, false, 120, 60, port, 1);
    }

    // Lance facet: increment pierce counter for Siege Crystal scaling + Catalytic Bridge mini Detonator
    if (facet === 2 || isTriad) {
      const pierceHits = (proj.prismPierceHits ?? 0) + 1;
      proj.prismPierceHits = pierceHits;
      if (siegeRank > 0) {
        proj.damage *= 1 + 0.2 * siegeRank;
        // Siege Crystal rank 2: Lance 3rd enemy hit bursts a Detonator splash!
        if (siegeRank >= 2 && pierceHits === 3) {
          this.triggerDetonatorSplash(world, enemy.x, enemy.y, Math.max(8, Math.round(world.computedWeaponStats.damage * 1.1)), enemy.id, false, 160, 85, port, 0);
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
    void x; void y;
    return 1;
  }

  onEnemyPassThrough(
    world: WeaponWorld,
    enemy: Enemy,
    oldX: number,
    oldY: number,
    port: WeaponCombatPort,
  ): void {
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
      world.spawnParticleBurst(enemy.x, enemy.y, enemy.z + 20, 5, 0xa855f7, 45, 135, 1.4, 3.0, 0.1, 0.24, 50, 'shard', true);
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
