import { childProcCoeff, SOURCE_PROC_COEFF } from './procScaling';
import type { DamageRequest, DamageSource, Enemy, Projectile } from './types';
import { createProjectileSlot } from '../engine/world/EntityFactories';
import { applyDamagePolicyInto, createDamageRequest } from '../engine/combat/DamagePolicies';
import type { CombatHooks } from '../engine/combat/CombatHooks';
import type { DamageSystem } from '../engine/combat/DamageSystem';
import type { World } from '../engine/world/World';

// Shared numeric tuning constants used by BOTH implementation and descriptions.
export const WAX_BOMB_CHANCE = 0.05;
export const WAX_BOMB_STACK_CHANCE = 0.05;
export const WAX_BOMB_FUSE = 1.5;
export const WAX_BOMB_DMG_MULT = 1.2;
export const WAX_BOMB_RADIUS = 88;

export const PAPER_DART_CHANCE = 0.1;
export const PAPER_DART_STACK_CHANCE = 0.05;
export const PAPER_DART_DMG_MULT = 1.5;
export const PAPER_DART_STACK_DMG = 0.5;
const PAPER_DART_SPEED = 540;
const PAPER_DART_RANGE = 520;

export const BANNER_BASE_KILLS = 25;
export const BANNER_STACK_CUT = 3;
export const BANNER_MIN_KILLS = 12;
export const BANNER_DURATION = 8;
export const BANNER_RADIUS = 160;
export const BANNER_BASE_BONUS = 0.2;
export const BANNER_STACK_BONUS = 0.1;

export const SAWBLADE_BASE_INTERVAL = 8;
export const SAWBLADE_MIN_INTERVAL = 4;
export const SAWBLADE_RADIUS = 38;
export const SAWBLADE_MAX_RANGE = 330;
export const SAWBLADE_OUT_SPEED = 560;
export const SAWBLADE_RET_SPEED = 740;
export const SAWBLADE_HOVER_TIME = 1.5;
const SAWBLADE_HIT_COOLDOWN = 0.16;
const SAWBLADE_PASS_DMG_MULT = 0.55;
const SAWBLADE_GRIND_DMG_MULT = 0.38;
const SAWBLADE_PROC_COEFF = 0.45;

export const TURRET_BASE_INTERVAL = 20;
export const TURRET_STACK_CUT = 2;
export const TURRET_MIN_INTERVAL = 10;
export const TURRET_DURATION = 10;
export const TURRET_MAX_ACTIVE = 2;
export const TURRET_RANGE = 380;
export const TURRET_FIRE_INTERVAL = 0.42;
const TURRET_BOLT_SPEED = 620;
const TURRET_DMG_MULT = 0.35;
const TURRET_KB_XY = 480;
const TURRET_KB_Z = 85;

export const SPRING_CHANCE = 0.1;
export const SPRING_STACK_CHANCE = 0.05;
export const SPRING_DMG_MULT = 0.4;
export const SPRING_KB_XY = 430;
export const SPRING_KB_Z = 290;

export const MORTAR_CHANCE = 0.1;
export const MORTAR_STACK_CHANCE = 0.05;
export const MORTAR_DELAY = 0.6;
export const MORTAR_RADIUS = 135;
export const MORTAR_BASE_DMG = 4.0;
export const MORTAR_STACK_DMG = 1.5;

export const POWDER_SPLASH_BASE = 0.35;
export const POWDER_SPLASH_STACK = 0.2;
export const POWDER_SPLASH_RADIUS = 80;
export const POWDER_FUSE_DELAY = 1.5;
export const POWDER_FUSE_BASE = 0.65;
export const POWDER_FUSE_STACK = 0.1;

const MAX_STICKY_BOMBS = 64;
const MAX_PAPER_DARTS = 48;
const MAX_BANNERS = 3;
const MAX_SAWBLADES = 8;
const MAX_SAW_TARGETS = 16;
const MAX_TURRETS = 2;
const MAX_CHIME_BOLTS = 32;
const MAX_SPRINGS = 24;
const MAX_MORTARS = 24;
const MAX_POWDER_FUSES = 48;

export interface StickyBomb {
  active: boolean;
  enemyId: number;
  x: number;
  y: number;
  z: number;
  timer: number;
  maxTimer: number;
  damage: number;
  radius: number;
  offsetX: number;
  offsetY: number;
  procCoeff: number;
  critTier: number;
  sparkTimer: number;
}

export interface PaperDart {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  angle: number;
  targetId: number;
  ignoreEnemyId: number;
  life: number;
  damage: number;
  procCoeff: number;
  critTier: number;
  trailTimer: number;
}

export interface BattleBanner {
  active: boolean;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  radius: number;
  bonus: number;
  order: number;
}

export interface IronSawblade {
  active: boolean;
  x: number;
  y: number;
  z: number;
  startX: number;
  startY: number;
  dirX: number;
  dirY: number;
  phase: 0 | 1 | 2; // 0: outbound, 1: hover grind, 2: return
  hoverTimer: number;
  dist: number;
  spin: number;
  radius: number;
  passDamage: number;
  grindDamage: number;
  sparkTimer: number;
  hitIds: Int32Array;
  hitTimers: Float32Array;
}

export interface ChimeTurret {
  active: boolean;
  x: number;
  y: number;
  dropZ: number;
  life: number;
  maxLife: number;
  fireCooldown: number;
  ringFlash: number;
  swingAngle: number;
  order: number;
}

export interface ChimeBolt {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  angle: number;
  life: number;
  damage: number;
}

export interface SpringPop {
  active: boolean;
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  life: number;
  maxLife: number;
}

export interface SkyMortar {
  active: boolean;
  x: number;
  y: number;
  timer: number;
  maxTimer: number;
  radius: number;
  damage: number;
  procCoeff: number;
  critTier: number;
  smokeTimer: number;
}

export interface PowderFuse {
  active: boolean;
  x: number;
  y: number;
  timer: number;
  maxTimer: number;
  radius: number;
  damage: number;
  color: number;
  source: DamageSource;
  sparkTimer: number;
}

/**
 * Pooled simulation owner for the ordnance / deployable item suite:
 * Wax-Seal Bomb, Paper Dart, Tattered Banner, Iron Sawblade,
 * Brass Chime-Turret, Spring-Trap Nail, Sky-Mortar Seal, and Powder-Keg Core.
 */
export class OrdnanceItems {
  readonly bombs: StickyBomb[] = Array.from({ length: MAX_STICKY_BOMBS }, () => ({
    active: false, enemyId: 0, x: 0, y: 0, z: 0, timer: 0, maxTimer: WAX_BOMB_FUSE,
    damage: 0, radius: WAX_BOMB_RADIUS, offsetX: 0, offsetY: 0, procCoeff: 0.5, critTier: 0, sparkTimer: 0,
  }));
  readonly darts: PaperDart[] = Array.from({ length: MAX_PAPER_DARTS }, () => ({
    active: false, x: 0, y: 0, z: 24, vx: 0, vy: 0, angle: 0, targetId: 0, ignoreEnemyId: 0,
    life: 0, damage: 0, procCoeff: 0.5, critTier: 0, trailTimer: 0,
  }));
  readonly banners: BattleBanner[] = Array.from({ length: MAX_BANNERS }, () => ({
    active: false, x: 0, y: 0, life: 0, maxLife: BANNER_DURATION, radius: BANNER_RADIUS, bonus: 0, order: 0,
  }));
  readonly sawblades: IronSawblade[] = Array.from({ length: MAX_SAWBLADES }, () => ({
    active: false, x: 0, y: 0, z: 22, startX: 0, startY: 0, dirX: 1, dirY: 0,
    phase: 0, hoverTimer: 0, dist: 0, spin: 0, radius: SAWBLADE_RADIUS,
    passDamage: 0, grindDamage: 0, sparkTimer: 0,
    hitIds: new Int32Array(MAX_SAW_TARGETS), hitTimers: new Float32Array(MAX_SAW_TARGETS),
  }));
  readonly turrets: ChimeTurret[] = Array.from({ length: MAX_TURRETS }, () => ({
    active: false, x: 0, y: 0, dropZ: 0, life: 0, maxLife: TURRET_DURATION,
    fireCooldown: 0, ringFlash: 0, swingAngle: 0, order: 0,
  }));
  readonly chimeBolts: ChimeBolt[] = Array.from({ length: MAX_CHIME_BOLTS }, () => ({
    active: false, x: 0, y: 0, z: 24, vx: 0, vy: 0, angle: 0, life: 0, damage: 0,
  }));
  readonly springs: SpringPop[] = Array.from({ length: MAX_SPRINGS }, () => ({
    active: false, x: 0, y: 0, dirX: 1, dirY: 0, life: 0, maxLife: 0.45,
  }));
  readonly mortars: SkyMortar[] = Array.from({ length: MAX_MORTARS }, () => ({
    active: false, x: 0, y: 0, timer: 0, maxTimer: MORTAR_DELAY, radius: MORTAR_RADIUS,
    damage: 0, procCoeff: 0.6, critTier: 0, smokeTimer: 0,
  }));
  readonly fuses: PowderFuse[] = Array.from({ length: MAX_POWDER_FUSES }, () => ({
    active: false, x: 0, y: 0, timer: 0, maxTimer: POWDER_FUSE_DELAY, radius: 90,
    damage: 0, color: 0xf97316, source: 'radial_burst', sparkTimer: 0,
  }));

  bannerKills = 0;
  sawAttackCount = 0;
  turretTimer = 0;
  inBanner = false;
  bannerBonus = 0;
  private spawnSeq = 1;
  private inPowderSplash = false;
  private inSecondaryFuse = false;
  private inBombPop = false;

  private readonly enemyScratch: Enemy[] = new Array<Enemy>(64);
  private readonly sawProj: Projectile = createProjectileSlot(-99);
  private readonly hitReq: DamageRequest = createDamageRequest('secondaryEffect', {
    source: 'radial_burst', target: null!, baseDamage: 0, dirX: 1, dirY: 0,
  });
  private readonly sawReq: DamageRequest = createDamageRequest('secondaryEffect', {
    source: 'projectile', target: null!, baseDamage: 0, dirX: 1, dirY: 0,
  });

  // ---- Stat & kill hooks ----

  stats(world: World): void {
    if (!this.inBanner || this.bannerBonus <= 0) return;
    const b = this.bannerBonus;
    world.computedWeaponStats.cooldown = Math.max(0.08, world.computedWeaponStats.cooldown / (1 + b));
    world.player.moveSpeed *= 1 + b;
  }

  outgoingMult(): number {
    return this.inBanner ? 1 + this.bannerBonus : 1;
  }

  onKill(world: World, x: number, y: number): void {
    const stacks = world.getItemStacks('tattered_banner');
    if (stacks <= 0) return;
    const threshold = Math.max(BANNER_MIN_KILLS, BANNER_BASE_KILLS - (stacks - 1) * BANNER_STACK_CUT);
    this.bannerKills++;
    if (this.bannerKills < threshold) return;
    this.bannerKills = 0;
    this.plantBanner(world, x, y, stacks);
  }

  plantBanner(world: World, x: number, y: number, stacks = Math.max(1, world.getItemStacks('tattered_banner'))): void {
    let slot = this.banners[0]!;
    for (let i = 0; i < this.banners.length; i++) {
      const b = this.banners[i]!;
      if (!b.active) {
        slot = b;
        break;
      }
      if (b.order < slot.order) slot = b;
    }
    const pad = 42;
    slot.active = true;
    slot.x = Math.max(-world.map.halfWidth + pad, Math.min(world.map.halfWidth - pad, x));
    slot.y = Math.max(-world.map.halfHeight + pad, Math.min(world.map.halfHeight - pad, y));
    slot.life = BANNER_DURATION;
    slot.maxLife = BANNER_DURATION;
    slot.radius = BANNER_RADIUS;
    slot.bonus = BANNER_BASE_BONUS + (stacks - 1) * BANNER_STACK_BONUS;
    slot.order = this.spawnSeq++;

    world.spawnRingParticle(slot.x, slot.y, 4, 12, slot.radius, 0xef4444, 0.42, true);
    world.spawnRingParticle(slot.x, slot.y, 8, 8, 68, 0xfbbf24, 0.3, true);
    world.spawnParticleBurst(slot.x, slot.y, 12, 14, 0xfbbf24, 70, 210, 2, 4.5, 0.22, 0.48, 220, 'spark', true);
    world.spawnParticleBurst(slot.x, slot.y, 4, 10, 0x1e293b, 50, 140, 5, 10, 0.24, 0.48, 20, 'dust', false);
    world.addShake(4.5, 0, 1);
    world.events.push('banner_plant', slot.x, slot.y, 20, 0, 0, 1, 0xdc2626);
    this.syncBannerBuff(world);
  }

  onAttack(world: World, angle: number): void {
    const stacks = world.getItemStacks('iron_sawblade');
    if (stacks <= 0) return;
    const interval = Math.max(SAWBLADE_MIN_INTERVAL, SAWBLADE_BASE_INTERVAL - (stacks - 1));
    this.sawAttackCount++;
    if (this.sawAttackCount < interval) return;
    this.sawAttackCount = 0;
    this.launchSawblade(world, angle);
  }

  launchSawblade(world: World, angle: number): void {
    let slot: IronSawblade | null = null;
    for (let i = 0; i < this.sawblades.length; i++) {
      if (!this.sawblades[i]!.active) {
        slot = this.sawblades[i]!;
        break;
      }
    }
    if (!slot) slot = this.sawblades[0]!;
    const p = world.player;
    const wDmg = world.computedWeaponStats.damage;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    slot.active = true;
    slot.x = p.x + dx * 20;
    slot.y = p.y + dy * 20;
    slot.z = 22;
    slot.startX = p.x;
    slot.startY = p.y;
    slot.dirX = dx;
    slot.dirY = dy;
    slot.phase = 0;
    slot.hoverTimer = SAWBLADE_HOVER_TIME;
    slot.dist = 0;
    slot.spin = 0;
    slot.radius = SAWBLADE_RADIUS;
    slot.passDamage = Math.max(6, Math.round(wDmg * SAWBLADE_PASS_DMG_MULT));
    slot.grindDamage = Math.max(4, Math.round(wDmg * SAWBLADE_GRIND_DMG_MULT));
    slot.sparkTimer = 0;
    slot.hitIds.fill(0);
    slot.hitTimers.fill(0);

    world.spawnRingParticle(p.x + dx * 18, p.y + dy * 18, 22, 6, 36, 0xe2e8f0, 0.2, true);
    world.spawnParticleBurst(p.x + dx * 18, p.y + dy * 18, 22, 6, 0xfbbf24, 60, 180, 1.5, 3.5, 0.1, 0.22, 120, 'spark', true);
    world.events.push('sawblade_launch', p.x, p.y, 22, dx, dy, 1, 0xcbd5e1);
  }

  // ---- On-hit procs ----

  onPlayerHit(
    world: World,
    damage: DamageSystem,
    enemy: Enemy,
    damageDealt: number,
    dirX: number,
    dirY: number,
    procCoeff: number,
    critTier: number,
    source: DamageSource,
    triggerOnHitHooks: boolean,
    hooks: CombatHooks,
  ): void {
    // Every ordnance proc is a real on-hit trigger: DoTs and other non-hit
    // damage never roll bombs, darts, springs, or mortars.
    if (!triggerOnHitHooks) return;
    const wDmg = world.computedWeaponStats.damage;

    // Powder-Keg Core splash on primary weapon/ability hits
    const powderStacks = world.getItemStacks('powder_keg_core');
    if (powderStacks > 0 && !this.inPowderSplash && (source === 'projectile' || source === 'ability')) {
      const splashMult = POWDER_SPLASH_BASE + (powderStacks - 1) * POWDER_SPLASH_STACK;
      const splashDmg = Math.max(4, Math.round(damageDealt * splashMult));
      this.inPowderSplash = true;
      try {
        world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 14, 6, POWDER_SPLASH_RADIUS, 0xef4444, 0.2, true);
        world.spawnParticleBurst(enemy.x, enemy.y, enemy.z + 18, 7, 0xf97316, 70, 220, 2, 4.2, 0.12, 0.26, 180, 'spark', true);
        world.events.pushOnce('powder_splash', enemy.x, enemy.y, enemy.z + 18);
        const cnt = world.spatialHash.queryRadius(enemy.x, enemy.y, POWDER_SPLASH_RADIUS, this.enemyScratch);
        for (let i = 0; i < cnt; i++) {
          const other = this.enemyScratch[i]!;
          if (other.id === enemy.id || other.state !== 'alive' || other.spawnDelay > 0) continue;
          damage.applyDamage(world, applyDamagePolicyInto(this.hitReq, 'secondaryEffect', {
            source: 'radial_burst',
            target: other,
            baseDamage: splashDmg,
            dirX: other.x - enemy.x,
            dirY: other.y - enemy.y,
            knockbackXY: 70,
            knockbackZ: 35,
            color: 0xf97316,
            coreColor: 0xfef08a,
            procCoeff: childProcCoeff(procCoeff, 0.35),
            inheritedCritTier: critTier || undefined,
            emitHitVfx: false,
            emitHitEvent: false,
          }));
        }
      } finally {
        this.inPowderSplash = false;
      }
    }

    // Wax-Seal Bomb (5% +5%/stack)
    const bombStacks = world.getItemStacks('wax_seal_bomb');
    if (bombStacks > 0 && !this.inBombPop && !this.inSecondaryFuse) {
      const chance = Math.min(1, WAX_BOMB_CHANCE + (bombStacks - 1) * WAX_BOMB_STACK_CHANCE);
      if (world.rng.combat.next() < chance) {
        this.stickBomb(world, enemy, wDmg * WAX_BOMB_DMG_MULT, childProcCoeff(procCoeff, 0.5), critTier);
        hooks.notifyItemProc(world, enemy, 'wax_seal_bomb', procCoeff, critTier);
      }
    }

    // Paper Dart (10% +5%/stack)
    const dartStacks = world.getItemStacks('paper_dart');
    if (dartStacks > 0) {
      const chance = Math.min(1, PAPER_DART_CHANCE + (dartStacks - 1) * PAPER_DART_STACK_CHANCE);
      if (world.rng.combat.next() < chance) {
        const dmg = wDmg * (PAPER_DART_DMG_MULT + (dartStacks - 1) * PAPER_DART_STACK_DMG);
        this.firePaperDart(world, enemy, dmg, childProcCoeff(procCoeff, 0.5), critTier);
        hooks.notifyItemProc(world, enemy, 'paper_dart', procCoeff, critTier);
      }
    }

    // Spring-Trap Nail (10% +5%/stack)
    const springStacks = world.getItemStacks('spring_trap_nail');
    if (springStacks > 0 && enemy.state === 'alive') {
      const chance = Math.min(1, SPRING_CHANCE + (springStacks - 1) * SPRING_STACK_CHANCE);
      if (world.rng.combat.next() < chance) {
        this.snapSpring(world, damage, enemy, dirX, dirY, wDmg * SPRING_DMG_MULT, childProcCoeff(procCoeff, 0.45), critTier);
        hooks.notifyItemProc(world, enemy, 'spring_trap_nail', procCoeff, critTier);
      }
    }

    // Sky-Mortar Seal (10% +5%/stack)
    const mortarStacks = world.getItemStacks('sky_mortar_seal');
    if (mortarStacks > 0) {
      const chance = Math.min(1, MORTAR_CHANCE + (mortarStacks - 1) * MORTAR_STACK_CHANCE);
      if (world.rng.combat.next() < chance) {
        const dmg = wDmg * (MORTAR_BASE_DMG + (mortarStacks - 1) * MORTAR_STACK_DMG);
        this.callMortar(world, enemy.x, enemy.y, dmg, childProcCoeff(procCoeff, 0.6), critTier);
        hooks.notifyItemProc(world, enemy, 'sky_mortar_seal', procCoeff, critTier);
      }
    }
  }

  /** Content-owned direct proc dispatch used by the Chimera Spool bridge. */
  triggerProc(
    itemId: string,
    world: World,
    damageSystem: DamageSystem,
    enemy: Enemy,
    damage: number,
    procCoeff: number,
    critTier: number,
  ): void {
    switch (itemId) {
      case 'paper_dart':
        this.firePaperDart(world, enemy, damage, procCoeff, critTier);
        break;
      case 'spring_trap_nail': {
        const dx = enemy.x - world.player.x;
        const dy = enemy.y - world.player.y;
        this.snapSpring(world, damageSystem, enemy, dx, dy, damage, procCoeff, critTier);
        break;
      }
      case 'sky_mortar_seal':
        this.callMortar(world, enemy.x, enemy.y, damage, procCoeff, critTier);
        break;
    }
  }

  stickBomb(world: World, enemy: Enemy, damage: number, procCoeff: number, critTier: number): void {
    let slot: StickyBomb | null = null;
    for (let i = 0; i < this.bombs.length; i++) {
      if (!this.bombs[i]!.active) {
        slot = this.bombs[i]!;
        break;
      }
    }
    if (!slot) return;
    slot.active = true;
    slot.enemyId = enemy.id;
    slot.offsetX = (world.rng.combat.next() - 0.5) * 14;
    slot.offsetY = (world.rng.combat.next() - 0.5) * 10;
    slot.x = enemy.x + slot.offsetX;
    slot.y = enemy.y + slot.offsetY;
    slot.z = enemy.z + 24;
    slot.timer = WAX_BOMB_FUSE;
    slot.maxTimer = WAX_BOMB_FUSE;
    slot.damage = Math.max(8, Math.round(damage));
    slot.radius = WAX_BOMB_RADIUS;
    slot.procCoeff = procCoeff;
    slot.critTier = critTier;
    slot.sparkTimer = 0;

    world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 22, 4, 24, 0xf97316, 0.2, true);
    world.spawnParticleBurst(enemy.x, enemy.y, enemy.z + 24, 5, 0xfef08a, 45, 130, 1.5, 3, 0.1, 0.22, 90, 'ember', true);
    world.events.push('wax_bomb_stick', enemy.x, enemy.y, enemy.z + 24, 0, 0, 1, 0xf97316);
  }

  firePaperDart(world: World, source: Enemy, damage: number, procCoeff: number, critTier: number): void {
    let slot: PaperDart | null = null;
    for (let i = 0; i < this.darts.length; i++) {
      if (!this.darts[i]!.active) {
        slot = this.darts[i]!;
        break;
      }
    }
    if (!slot) return;
    const target = this.findNearestEnemy(world, source.x, source.y, PAPER_DART_RANGE, source.id) ??
      this.findNearestEnemy(world, source.x, source.y, PAPER_DART_RANGE, -1);
    const ang = target
      ? Math.atan2(target.y - source.y, target.x - source.x) + (world.rng.combat.next() - 0.5) * 0.7
      : world.rng.combat.next() * Math.PI * 2;
    slot.active = true;
    slot.x = source.x;
    slot.y = source.y;
    slot.z = source.z + 26;
    slot.vx = Math.cos(ang) * PAPER_DART_SPEED * 0.7;
    slot.vy = Math.sin(ang) * PAPER_DART_SPEED * 0.7;
    slot.angle = ang;
    slot.targetId = target ? target.id : 0;
    slot.ignoreEnemyId = target && target.id !== source.id ? source.id : 0;
    slot.life = 1.8;
    slot.damage = Math.max(8, Math.round(damage));
    slot.procCoeff = procCoeff;
    slot.critTier = critTier;
    slot.trailTimer = 0;

    world.spawnParticleBurst(source.x, source.y, source.z + 26, 4, 0xf8fafc, 40, 120, 1.4, 3, 0.1, 0.22, 40, 'spark', true);
    world.events.push('paper_dart_fire', source.x, source.y, source.z + 26, Math.cos(ang), Math.sin(ang), 1, 0xf8fafc);
  }

  snapSpring(
    world: World,
    damage: DamageSystem,
    enemy: Enemy,
    hitDirX: number,
    hitDirY: number,
    snapDmg: number,
    procCoeff: number,
    critTier: number,
  ): void {
    // Launch upward and backward (away from player into their neighbors)
    let bx = enemy.x - world.player.x;
    let by = enemy.y - world.player.y;
    const len = Math.hypot(bx, by);
    if (len > 0.001) {
      bx /= len;
      by /= len;
    } else {
      bx = hitDirX;
      by = hitDirY;
    }
    const resist = 1 - enemy.displacementResist;
    enemy.vx += bx * SPRING_KB_XY * resist;
    enemy.vy += by * SPRING_KB_XY * resist;
    enemy.vz = Math.max(enemy.vz, SPRING_KB_Z * Math.max(0.45, resist));
    enemy.lastLaunchVz = Math.max(enemy.lastLaunchVz, SPRING_KB_Z);
    enemy.impulseTime = 0.5;
    enemy.lastHitByPlayer = true;

    let slot: SpringPop | null = null;
    for (let i = 0; i < this.springs.length; i++) {
      if (!this.springs[i]!.active) {
        slot = this.springs[i]!;
        break;
      }
    }
    if (!slot) slot = this.springs[0]!;
    slot.active = true;
    slot.x = enemy.x;
    slot.y = enemy.y;
    slot.dirX = bx;
    slot.dirY = by;
    slot.life = 0.45;
    slot.maxLife = 0.45;

    world.spawnRingParticle(enemy.x, enemy.y, 4, 6, 56, 0x2dd4bf, 0.28, true);
    world.spawnSlashLine(enemy.x, enemy.y, 24, -Math.PI * 0.5, 42, 0xccfbf1, 0.2);
    world.spawnParticleBurst(enemy.x, enemy.y, 8, 11, 0x99f6e4, 80, 240, 2, 4.4, 0.14, 0.34, 220, 'spark', true);
    world.spawnParticleBurst(enemy.x, enemy.y, 6, 4, 0x134e4a, 40, 120, 5, 10, 0.2, 0.38, 25, 'dust', false);
    world.events.push('spring_snap', enemy.x, enemy.y, 12, bx, by, 1, 0x2dd4bf);

    damage.applyDamage(world, applyDamagePolicyInto(this.hitReq, 'secondaryEffect', {
      source: 'radial_burst',
      target: enemy,
      baseDamage: Math.max(4, Math.round(snapDmg)),
      dirX: bx,
      dirY: by,
      knockbackXY: 0,
      knockbackZ: 0,
      color: 0x2dd4bf,
      coreColor: 0xccfbf1,
      procCoeff,
      inheritedCritTier: critTier || undefined,
      emitHitVfx: false,
      emitHitEvent: false,
    }));
  }

  callMortar(world: World, x: number, y: number, damage: number, procCoeff: number, critTier: number): void {
    let slot: SkyMortar | null = null;
    for (let i = 0; i < this.mortars.length; i++) {
      if (!this.mortars[i]!.active) {
        slot = this.mortars[i]!;
        break;
      }
    }
    if (!slot) return;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.timer = MORTAR_DELAY;
    slot.maxTimer = MORTAR_DELAY;
    slot.radius = MORTAR_RADIUS;
    slot.damage = Math.max(25, Math.round(damage));
    slot.procCoeff = procCoeff;
    slot.critTier = critTier;
    slot.smokeTimer = 0;

    world.spawnRingParticle(x, y, 6, MORTAR_RADIUS, MORTAR_RADIUS * 0.65, 0xfbbf24, 0.28, true);
    world.events.push('mortar_whistle', x, y, 220, 0, 0, 1, 0xfbbf24);
  }

  queueFuse(
    world: Pick<World, 'getItemStacks' | 'spawnRingParticle' | 'events'>,
    x: number,
    y: number,
    radius: number,
    damage: number,
    color: number,
    source: DamageSource = 'radial_burst',
  ): void {
    if (this.inSecondaryFuse) return;
    const stacks = world.getItemStacks('powder_keg_core');
    if (stacks <= 0) return;
    let slot: PowderFuse | null = null;
    for (let i = 0; i < this.fuses.length; i++) {
      if (!this.fuses[i]!.active) {
        slot = this.fuses[i]!;
        break;
      }
    }
    if (!slot) return;
    const mult = POWDER_FUSE_BASE + (stacks - 1) * POWDER_FUSE_STACK;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.timer = POWDER_FUSE_DELAY;
    slot.maxTimer = POWDER_FUSE_DELAY;
    slot.radius = Math.max(56, radius);
    slot.damage = Math.max(8, Math.round(damage * mult));
    slot.color = color;
    slot.source = source;
    slot.sparkTimer = 0;

    world.spawnRingParticle(x, y, 6, 12, slot.radius * 0.55, 0xef4444, 0.26, true);
    world.events.push('powder_fuse_light', x, y, 14, 0, 0, 1, 0xef4444);
  }

  dropTurret(world: World): void {
    let slot = this.turrets[0]!;
    for (let i = 0; i < this.turrets.length; i++) {
      const t = this.turrets[i]!;
      if (!t.active) {
        slot = t;
        break;
      }
      if (t.order < slot.order) slot = t;
    }
    const p = world.player;
    const pad = 44;
    const tx = p.x + Math.cos(p.facingAngle + Math.PI * 0.5) * 34;
    const ty = p.y + Math.sin(p.facingAngle + Math.PI * 0.5) * 34;
    slot.active = true;
    slot.x = Math.max(-world.map.halfWidth + pad, Math.min(world.map.halfWidth - pad, tx));
    slot.y = Math.max(-world.map.halfHeight + pad, Math.min(world.map.halfHeight - pad, ty));
    slot.dropZ = 90;
    slot.life = TURRET_DURATION;
    slot.maxLife = TURRET_DURATION;
    slot.fireCooldown = 0.25;
    slot.ringFlash = 0.25;
    slot.swingAngle = 0;
    slot.order = this.spawnSeq++;

    world.spawnRingParticle(slot.x, slot.y, 4, 8, 68, 0xf59e0b, 0.34, true);
    world.spawnParticleBurst(slot.x, slot.y, 12, 10, 0xfde68a, 50, 165, 2, 4, 0.16, 0.34, 180, 'spark', true);
    world.events.push('turret_drop', slot.x, slot.y, 20, 0, 0, 1, 0xf59e0b);
  }

  // ---- Per-frame simulation ----

  update(world: World, dt: number, damage: DamageSystem, hooks: CombatHooks): void {
    // Tick fuses/bombs/mortars in reverse causal order so newly queued explosions start at full fuse time.
    this.updateBanners(world, dt);
    this.updateFuses(world, dt, damage);
    this.updateTurrets(world, dt, damage);
    this.updateChimeBolts(world, dt, damage);
    this.updateSawblades(world, dt, damage, hooks);
    this.updateBombs(world, dt, damage);
    this.updateDarts(world, dt, damage);
    this.updateMortars(world, dt, damage);
    this.updateSprings(dt);
  }

  private updateBanners(world: World, dt: number): void {
    for (let i = 0; i < this.banners.length; i++) {
      const b = this.banners[i]!;
      if (!b.active) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        world.spawnParticleBurst(b.x, b.y, 24, 6, 0xfbbf24, 40, 120, 1.8, 3.6, 0.14, 0.3, 120, 'spark', true);
      }
    }
    this.syncBannerBuff(world);
  }

  private syncBannerBuff(world: World): void {
    const p = world.player;
    let best = 0;
    for (let i = 0; i < this.banners.length; i++) {
      const b = this.banners[i]!;
      if (!b.active) continue;
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      if (dx * dx + dy * dy <= b.radius * b.radius && b.bonus > best) best = b.bonus;
    }
    const nowIn = best > 0;
    if (nowIn !== this.inBanner || best !== this.bannerBonus) {
      this.inBanner = nowIn;
      this.bannerBonus = best;
      world.recomputeStats();
    }
  }

  private updateTurrets(world: World, dt: number, damage: DamageSystem): void {
    for (let i = 0; i < this.turrets.length; i++) {
      const t = this.turrets[i]!;
      if (!t.active) continue;
      t.life -= dt;
      if (t.dropZ > 0) t.dropZ = Math.max(0, t.dropZ - 320 * dt);
      if (t.ringFlash > 0) t.ringFlash = Math.max(0, t.ringFlash - dt);
      t.swingAngle *= Math.exp(-8 * dt);
      if (t.life <= 0) {
        t.active = false;
        world.spawnParticleBurst(t.x, t.y, 18, 8, 0xf59e0b, 45, 140, 1.8, 3.8, 0.14, 0.3, 180, 'spark', true);
        continue;
      }
      if (t.dropZ > 4) continue;
      t.fireCooldown -= dt;
      if (t.fireCooldown > 0) continue;
      const target = this.findNearestEnemy(world, t.x, t.y, TURRET_RANGE, -1);
      if (!target) continue;
      t.fireCooldown = TURRET_FIRE_INTERVAL;
      t.ringFlash = 0.2;
      t.swingAngle = 0.42;
      this.fireChimeBolt(world, t, target, damage);
    }
    const stacks = world.getItemStacks('brass_chime_turret');
    if (stacks > 0) {
      const interval = Math.max(TURRET_MIN_INTERVAL, TURRET_BASE_INTERVAL - (stacks - 1) * TURRET_STACK_CUT);
      this.turretTimer += dt;
      if (this.turretTimer >= interval) {
        this.turretTimer = 0;
        this.dropTurret(world);
      }
    }
  }

  private fireChimeBolt(world: World, t: ChimeTurret, target: Enemy, _damage: DamageSystem): void {
    let slot: ChimeBolt | null = null;
    for (let i = 0; i < this.chimeBolts.length; i++) {
      if (!this.chimeBolts[i]!.active) {
        slot = this.chimeBolts[i]!;
        break;
      }
    }
    if (!slot) return;
    const ang = Math.atan2(target.y - t.y, target.x - t.x);
    slot.active = true;
    slot.x = t.x + Math.cos(ang) * 16;
    slot.y = t.y + Math.sin(ang) * 16;
    slot.z = 26;
    slot.vx = Math.cos(ang) * TURRET_BOLT_SPEED;
    slot.vy = Math.sin(ang) * TURRET_BOLT_SPEED;
    slot.angle = ang;
    slot.life = 0.85;
    slot.damage = Math.max(4, Math.round(world.computedWeaponStats.damage * TURRET_DMG_MULT));
    world.spawnRingParticle(t.x, t.y, 26, 6, 30, 0xfde68a, 0.18, true);
    world.events.push('turret_chime', t.x, t.y, 26, Math.cos(ang), Math.sin(ang), 1, 0xfbbf24);
  }

  private updateChimeBolts(world: World, dt: number, damage: DamageSystem): void {
    const boundX = world.map.halfWidth;
    const boundY = world.map.halfHeight;
    for (let i = 0; i < this.chimeBolts.length; i++) {
      const b = this.chimeBolts[i]!;
      if (!b.active) continue;
      b.life -= dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.life <= 0 || Math.abs(b.x) > boundX || Math.abs(b.y) > boundY) {
        b.active = false;
        continue;
      }
      const cnt = world.spatialHash.queryRadius(b.x, b.y, 28, this.enemyScratch);
      for (let j = 0; j < cnt; j++) {
        const e = this.enemyScratch[j]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        const hitR = e.radius + 16;
        if ((e.x - b.x) ** 2 + (e.y - b.y) ** 2 > hitR * hitR) continue;
        b.active = false;
        const dx = Math.cos(b.angle);
        const dy = Math.sin(b.angle);
        world.spawnRingParticle(b.x, b.y, 22, 6, 44, 0xfde68a, 0.2, true);
        world.spawnParticleBurst(b.x, b.y, 22, 6, 0xfbbf24, 70, 210, 1.8, 3.6, 0.12, 0.24, 90, 'spark', true);
        damage.applyDamage(world, applyDamagePolicyInto(this.hitReq, 'secondaryEffect', {
          source: 'radial_burst',
          target: e,
          baseDamage: b.damage,
          dirX: dx,
          dirY: dy,
          knockbackXY: TURRET_KB_XY,
          knockbackZ: TURRET_KB_Z,
          color: 0xfbbf24,
          coreColor: 0xfef9c3,
          procCoeff: 0.25,
          emitHitVfx: true,
          emitHitEvent: false,
        }));
        break;
      }
    }
  }

  private updateSawblades(world: World, dt: number, damage: DamageSystem, hooks: CombatHooks): void {
    const p = world.player;
    for (let i = 0; i < this.sawblades.length; i++) {
      const s = this.sawblades[i]!;
      if (!s.active) continue;
      s.spin += dt * (s.phase === 1 ? 30 : 22);
      for (let k = 0; k < MAX_SAW_TARGETS; k++) {
        if (s.hitTimers[k]! > 0) {
          s.hitTimers[k] = Math.max(0, s.hitTimers[k]! - dt);
          if (s.hitTimers[k]! <= 0) s.hitIds[k] = 0;
        }
      }

      if (s.phase === 0) {
        const step = SAWBLADE_OUT_SPEED * dt;
        s.x += s.dirX * step;
        s.y += s.dirY * step;
        s.dist += step;
        const clampedX = Math.max(-world.map.halfWidth + 28, Math.min(world.map.halfWidth - 28, s.x));
        const clampedY = Math.max(-world.map.halfHeight + 28, Math.min(world.map.halfHeight - 28, s.y));
        const hitWall = clampedX !== s.x || clampedY !== s.y;
        s.x = clampedX;
        s.y = clampedY;
        if (hitWall || s.dist >= SAWBLADE_MAX_RANGE) {
          s.phase = 1;
          s.hoverTimer = SAWBLADE_HOVER_TIME;
          s.hitIds.fill(0);
          s.hitTimers.fill(0);
          world.spawnRingParticle(s.x, s.y, s.z, 10, 64, 0xfbbf24, 0.26, true);
          world.spawnParticleBurst(s.x, s.y, s.z, 10, 0xfde68a, 90, 260, 2, 4.2, 0.12, 0.26, 160, 'spark', true);
        }
      } else if (s.phase === 1) {
        s.hoverTimer -= dt;
        s.sparkTimer -= dt;
        if (s.sparkTimer <= 0) {
          s.sparkTimer = 0.08;
          world.spawnParticleBurst(s.x, s.y, s.z, 3, 0xfbbf24, 60, 175, 1.5, 3, 0.08, 0.18, 120, 'spark', true);
        }
        if (s.hoverTimer <= 0) {
          s.phase = 2;
          s.hitIds.fill(0);
          s.hitTimers.fill(0);
        }
      } else {
        const dx = p.x - s.x;
        const dy = p.y - s.y;
        const d = Math.hypot(dx, dy);
        if (d <= 28) {
          s.active = false;
          world.spawnRingParticle(p.x, p.y, 22, 16, 42, 0xcbd5e1, 0.16, true);
          world.events.push('sawblade_catch', p.x, p.y, 22, 0, 0, 1, 0xcbd5e1);
          continue;
        }
        const step = SAWBLADE_RET_SPEED * dt;
        s.x += (dx / d) * Math.min(d, step);
        s.y += (dy / d) * Math.min(d, step);
      }

      const dmg = s.phase === 1 ? s.grindDamage : s.passDamage;
      const cnt = world.spatialHash.queryRadius(s.x, s.y, s.radius + 26, this.enemyScratch);
      let groundAny = false;
      for (let j = 0; j < cnt; j++) {
        const e = this.enemyScratch[j]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        const hitR = s.radius + e.radius;
        if ((e.x - s.x) ** 2 + (e.y - s.y) ** 2 > hitR * hitR) continue;
        if (!this.tryReserveSawTarget(s, e.id, s.phase === 1 ? SAWBLADE_HIT_COOLDOWN : 0.45)) continue;
        groundAny = true;
        const dx = e.x - s.x;
        const dy = e.y - s.y;
        const proj = this.sawProj;
        proj.active = true;
        proj.id = -99 - i;
        proj.kind = world.weapon.kind;
        proj.x = s.x;
        proj.y = s.y;
        proj.z = s.z;
        proj.damage = dmg;
        proj.color = 0xe2e8f0;
        proj.coreColor = 0xffffff;
        proj.procCoeff = SAWBLADE_PROC_COEFF;
        proj.critChance = world.computedWeaponStats.critChance;
        proj.critMultiplier = world.computedWeaponStats.critMultiplier;
        proj.tags.length = 0;

        hooks.withWorld(world, () => {
          damage.applyDamage(world, applyDamagePolicyInto(this.sawReq, 'secondaryEffect', {
            source: 'radial_burst',
            target: e,
            baseDamage: dmg,
            dirX: dx,
            dirY: dy,
            canCrit: true,
            critChance: proj.critChance,
            critMultiplier: proj.critMultiplier,
            knockbackXY: s.phase === 1 ? 35 : 110,
            knockbackZ: s.phase === 1 ? 15 : 55,
            triggerOnHitHooks: true,
            triggerOnKillHooks: true,
            procCoeff: SAWBLADE_PROC_COEFF,
            color: 0xe2e8f0,
            coreColor: 0xfbbf24,
            emitHitVfx: true,
            emitHitEvent: false,
          }), proj);
        });
      }
      if (groundAny) {
        world.spawnParticleBurst(s.x, s.y, s.z, 5, 0xfbbf24, 90, 260, 1.8, 3.6, 0.1, 0.22, 160, 'spark', true);
        world.events.pushOnce('sawblade_grind', s.x, s.y, s.z);
      }
    }
  }

  private tryReserveSawTarget(s: IronSawblade, enemyId: number, cooldown: number): boolean {
    let freeIdx = -1;
    for (let i = 0; i < MAX_SAW_TARGETS; i++) {
      if (s.hitIds[i] === enemyId && s.hitTimers[i]! > 0) return false;
      if (freeIdx < 0 && s.hitIds[i] === 0) freeIdx = i;
    }
    const idx = freeIdx >= 0 ? freeIdx : 0;
    s.hitIds[idx] = enemyId;
    s.hitTimers[idx] = cooldown;
    return true;
  }

  private updateBombs(world: World, dt: number, damage: DamageSystem): void {
    for (let i = 0; i < this.bombs.length; i++) {
      const b = this.bombs[i]!;
      if (!b.active) continue;
      if (b.enemyId > 0) {
        const host = this.findEnemyById(world, b.enemyId);
        if (host && host.state === 'alive') {
          b.x = host.x + b.offsetX;
          b.y = host.y + b.offsetY;
          b.z = host.z + 24;
        } else {
          b.enemyId = 0;
          b.z = 8;
        }
      }
      b.timer -= dt;
      b.sparkTimer -= dt;
      if (b.sparkTimer <= 0) {
        b.sparkTimer = b.timer < 0.45 ? 0.055 : 0.12;
        world.spawnParticleBurst(b.x, b.y, b.z + 6, 2, 0xfef08a, 30, 110, 1.4, 2.8, 0.08, 0.18, 90, 'ember', true);
      }
      if (b.timer <= 0) {
        b.active = false;
        this.inBombPop = true;
        try {
          world.spawnRingParticle(b.x, b.y, 12, 8, b.radius * 1.12, 0xf97316, 0.34, true);
          world.spawnRingParticle(b.x, b.y, 14, 4, b.radius * 0.62, 0xfef08a, 0.22, true);
          for (let k = 0; k < 4; k++) {
            const a = (k / 4) * Math.PI * 2 + 0.35;
            world.spawnSlashLine(b.x, b.y, 18, a, b.radius * 0.56, k % 2 === 0 ? 0xfef08a : 0xf97316, 0.2);
          }
          world.spawnParticleBurst(b.x, b.y, 18, 18, 0xf97316, 110, 330, 2.4, 5.8, 0.18, 0.4, 210, 'spark', true);
          world.spawnParticleBurst(b.x, b.y, 18, 9, 0xfef08a, 75, 220, 2, 4.4, 0.16, 0.34, 130, 'ember', true);
          world.spawnParticleBurst(b.x, b.y, 14, 9, 0xdc2626, 70, 210, 2.6, 5.4, 0.18, 0.38, 260, 'shard', true);
          world.spawnParticleBurst(b.x, b.y, 8, 7, 0x1e293b, 45, 135, 6, 13, 0.28, 0.52, 20, 'dust', false);
          world.spawnDecal(b.x, b.y, b.radius * 0.52, 0x2a0f0a, 'scorch', 8, 0.5);
          world.addShake(5.5, 0, -1);
          world.events.push('wax_bomb_pop', b.x, b.y, 16, 0, 0, 1, 0xf97316);
          damage.dealRadialBurst(
            world, b.x, b.y, b.radius, b.damage, 0xf97316, -1, 165, 95, true, 'shatter',
            childProcCoeff(b.procCoeff, SOURCE_PROC_COEFF.radial_burst), b.critTier,
          );
        } finally {
          this.inBombPop = false;
        }
      }
    }
  }

  private updateDarts(world: World, dt: number, damage: DamageSystem): void {
    const boundX = world.map.halfWidth;
    const boundY = world.map.halfHeight;
    for (let i = 0; i < this.darts.length; i++) {
      const d = this.darts[i]!;
      if (!d.active) continue;
      d.life -= dt;
      if (d.life <= 0 || Math.abs(d.x) > boundX + 40 || Math.abs(d.y) > boundY + 40) {
        d.active = false;
        continue;
      }
      let target = d.targetId > 0 ? this.findEnemyById(world, d.targetId) : null;
      if (!target || target.state !== 'alive') {
        target = this.findNearestEnemy(world, d.x, d.y, PAPER_DART_RANGE, -1);
        d.targetId = target ? target.id : 0;
      }
      if (target) {
        const desiredAng = Math.atan2(target.y - d.y, target.x - d.x);
        const dvx = Math.cos(desiredAng) * PAPER_DART_SPEED;
        const dvy = Math.sin(desiredAng) * PAPER_DART_SPEED;
        const blend = Math.min(1, dt * 11);
        d.vx += (dvx - d.vx) * blend;
        d.vy += (dvy - d.vy) * blend;
        d.angle = Math.atan2(d.vy, d.vx);
      }
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.trailTimer -= dt;
      if (d.trailTimer <= 0) {
        d.trailTimer = 0.045;
        world.spawnParticleBurst(d.x, d.y, d.z, 1, 0xf8fafc, 10, 40, 1.5, 2.5, 0.08, 0.16, 0, 'spark', true);
      }
      const cnt = world.spatialHash.queryRadius(d.x, d.y, 26, this.enemyScratch);
      for (let j = 0; j < cnt; j++) {
        const e = this.enemyScratch[j]!;
        if (e.state !== 'alive' || e.spawnDelay > 0 || e.id === d.ignoreEnemyId) continue;
        const hitR = e.radius + 12;
        if ((e.x - d.x) ** 2 + (e.y - d.y) ** 2 > hitR * hitR) continue;
        d.active = false;
        world.spawnSlashLine(e.x, e.y, e.z + 24, d.angle, 30, 0xf8fafc, 0.14);
        world.spawnParticleBurst(e.x, e.y, e.z + 24, 6, 0xfef08a, 70, 200, 1.8, 3.6, 0.1, 0.22, 110, 'spark', true);
        world.events.push('paper_dart_hit', e.x, e.y, e.z + 24, Math.cos(d.angle), Math.sin(d.angle), 1, 0xf8fafc);
        damage.applyDamage(world, applyDamagePolicyInto(this.hitReq, 'secondaryEffect', {
          source: 'radial_burst',
          target: e,
          baseDamage: d.damage,
          dirX: Math.cos(d.angle),
          dirY: Math.sin(d.angle),
          knockbackXY: 90,
          knockbackZ: 45,
          color: 0xf8fafc,
          coreColor: 0xfef08a,
          procCoeff: d.procCoeff,
          inheritedCritTier: d.critTier || undefined,
          emitHitVfx: true,
          emitHitEvent: false,
        }));
        break;
      }
    }
  }

  private updateMortars(world: World, dt: number, damage: DamageSystem): void {
    for (let i = 0; i < this.mortars.length; i++) {
      const m = this.mortars[i]!;
      if (!m.active) continue;
      m.timer -= dt;
      m.smokeTimer -= dt;
      const frac = Math.max(0, m.timer / Math.max(0.01, m.maxTimer));
      if (m.smokeTimer <= 0) {
        m.smokeTimer = 0.05;
        world.spawnParticleBurst(m.x, m.y, 460 * frac, 2, 0xfbbf24, 25, 95, 2, 4, 0.12, 0.26, 40, 'ember', true);
      }
      if (m.timer <= 0) {
        m.active = false;
        world.spawnDecal(m.x, m.y, m.radius * 0.82, 0x1c0f08, 'scorch', 15, 0.72);
        world.spawnRingParticle(m.x, m.y, 10, 16, m.radius * 1.25, 0xf97316, 0.48, true);
        world.spawnRingParticle(m.x, m.y, 18, 10, m.radius * 0.78, 0xfef08a, 0.32, true);
        world.spawnRingParticle(m.x, m.y, 22, 6, m.radius * 0.45, 0xffffff, 0.2, true);
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + 0.18;
          world.spawnSlashLine(m.x + Math.cos(a) * 14, m.y + Math.sin(a) * 14, 22, a, m.radius * 0.72, k % 2 === 0 ? 0xfef08a : 0xf97316, 0.26);
        }
        world.spawnParticleBurst(m.x, m.y, 20, 32, 0xf97316, 135, 420, 3, 7.6, 0.24, 0.6, 260, 'spark', true);
        world.spawnParticleBurst(m.x, m.y, 16, 18, 0xfbbf24, 90, 290, 2.6, 5.8, 0.22, 0.52, 180, 'ember', true);
        world.spawnParticleBurst(m.x, m.y, 22, 14, 0x451a03, 110, 330, 3.2, 7.2, 0.28, 0.58, 420, 'shard', false);
        world.spawnParticleBurst(m.x, m.y, 8, 14, 0x1e293b, 55, 190, 8, 18, 0.34, 0.72, 20, 'dust', false);
        world.addShake(14, 0, 1);
        world.addHitStop(0.036);
        world.addScreenFlash(0xf97316, 0.22);
        world.events.push('mortar_boom', m.x, m.y, 16, 0, 0, 1.3, 0xf97316);
        damage.dealRadialBurst(
          world, m.x, m.y, m.radius, m.damage, 0xfbbf24, -1, 260, 310, true, 'shatter',
          childProcCoeff(m.procCoeff, SOURCE_PROC_COEFF.radial_burst), m.critTier,
        );
      }
    }
  }

  private updateFuses(world: World, dt: number, damage: DamageSystem): void {
    for (let i = 0; i < this.fuses.length; i++) {
      const f = this.fuses[i]!;
      if (!f.active) continue;
      f.timer -= dt;
      f.sparkTimer -= dt;
      if (f.sparkTimer <= 0) {
        f.sparkTimer = f.timer < 0.4 ? 0.05 : 0.11;
        world.spawnParticleBurst(f.x, f.y, 10, 2, 0xfef08a, 35, 130, 1.6, 3.2, 0.08, 0.2, 120, 'ember', true);
      }
      if (f.timer <= 0) {
        f.active = false;
        this.inSecondaryFuse = true;
        try {
          world.spawnRingParticle(f.x, f.y, 12, 12, f.radius * 1.18, 0xef4444, 0.4, true);
          world.spawnRingParticle(f.x, f.y, 16, 6, f.radius * 0.66, 0xfef08a, 0.26, true);
          for (let k = 0; k < 4; k++) {
            const a = (k / 4) * Math.PI * 2 + 0.42;
            world.spawnSlashLine(f.x, f.y, 18, a, f.radius * 0.62, k % 2 === 0 ? 0xfef08a : 0xef4444, 0.22);
          }
          world.spawnParticleBurst(f.x, f.y, 18, 22, 0xef4444, 115, 360, 2.6, 6.4, 0.2, 0.46, 230, 'spark', true);
          world.spawnParticleBurst(f.x, f.y, 18, 12, 0xf97316, 85, 250, 2.2, 5, 0.18, 0.4, 140, 'ember', true);
          world.spawnParticleBurst(f.x, f.y, 16, 8, 0x7f1d1d, 75, 230, 2.8, 6, 0.2, 0.42, 320, 'shard', false);
          world.spawnParticleBurst(f.x, f.y, 8, 8, 0x1e293b, 48, 150, 6, 14, 0.3, 0.58, 22, 'dust', false);
          world.spawnDecal(f.x, f.y, f.radius * 0.58, 0x240b09, 'scorch', 10, 0.58);
          world.addShake(8.5, 0, -1);
          world.addScreenFlash(0xef4444, 0.14);
          world.events.push('powder_fuse_boom', f.x, f.y, 16, 0, 0, 1.1, 0xef4444);
          damage.dealRadialBurst(world, f.x, f.y, f.radius, f.damage, f.color, -1, 195, 135, true, f.source, 0.35, 0);
        } finally {
          this.inSecondaryFuse = false;
        }
      }
    }
  }

  private updateSprings(dt: number): void {
    for (let i = 0; i < this.springs.length; i++) {
      const s = this.springs[i]!;
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) s.active = false;
    }
  }

  private findEnemyById(world: World, id: number): Enemy | null {
    for (let i = 0; i < world.activeEnemyCount; i++) {
      const e = world.enemies[i]!;
      if (e.id === id) return e;
    }
    return null;
  }

  private findNearestEnemy(world: World, x: number, y: number, range: number, excludeId: number): Enemy | null {
    const cnt = world.spatialHash.queryRadius(x, y, range, this.enemyScratch);
    let best: Enemy | null = null;
    let bestDistSq = range * range;
    for (let i = 0; i < cnt; i++) {
      const e = this.enemyScratch[i]!;
      if (e.id === excludeId || e.state !== 'alive' || e.spawnDelay > 0) continue;
      const dSq = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = e;
      }
    }
    return best;
  }
}
