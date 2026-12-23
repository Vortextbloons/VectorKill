import { BLOOD_OVERCHARGE_DMG_PER_STACK, BLOOD_OVERCHARGE_SIZE_PER_STACK } from '../../items';
import type { WeaponWorld } from '../../../engine/world/WorldPorts';
import { createDamageRequest } from '../../../engine/combat/DamagePolicies';
import { SOURCE_PROC_COEFF, childProcCoeff, isAirborne } from '../../procScaling';
import { damagePillar } from '../../../engine/PhysicsSystem';
import { applyBurnStack, applySlowEffect } from '../../../engine/combat/StatusEffectSystem';
import type { DamageRequest, DamageResult, Enemy, PillarState, Projectile } from '../../types';
import type {
  ForgeWeaponPort,
  RamCrashKind,
  WeaponBlockContext,
  WeaponCollisionContext,
  WeaponCombatPort,
  WeaponDamageContext,
  WeaponFireContext,
  WeaponUpdateContext,
} from '../../weaponBehavior';
import {
  createFieldPool,
  fire,
  gold,
  MELTDOWN_DISENGAGE_TIME,
  slagColor,
  steamColor,
  type ForgeField,
  type ForgeFieldKind,
} from './config';
import { updateForgeFields } from './fields';
import { resolveMaulCollision } from './collisions';
import { performBastionCollapse, updateBastion } from './bastion';
import { applySwingEffects } from './swingEffects';
import { resolveMaulBlock } from './blockReactions';
import { batBoilingEmbers, batSlagOrbs } from './batting';

export class ThrusterMaul implements ForgeWeaponPort {
  readonly isForgeWeapon = true as const;
  readonly requiresTargetInRange = true;
  readonly defersAttackCommit = true;
  readonly previewSound = 'maul_perfect' as const;
  readonly fields: ForgeField[] = createFieldPool(192);

  private readonly request: DamageRequest = createDamageRequest('projectile', {
    source: 'projectile',
    target: null!,
    baseDamage: 0,
    dirX: 0,
    dirY: 0,
    color: fire,
    coreColor: gold,
  });
  private readonly result: DamageResult = {
    applied: false,
    killed: false,
    finalDamage: 0,
    isCrit: false,
    critTier: 0,
    knockbackXY: 0,
    knockbackZ: 0,
    procCoeff: 0,
  };

  combat: WeaponCombatPort | null = null;
  private windup = 0;
  private windupTotal = 0.14;
  private swingPower = 1;
  private swingSize = 1;
  private swingIsSlam = false;
  private leapStartX = 0;
  private leapStartY = 0;
  private leapTargetX = 0;
  private leapTargetY = 0;
  private leapActive = false;
  private ramEmpoweredSwing = false;
  private parryArmed = false;
  private parryAngle = 0;
  private parryRank = 0;
  private thrownMaulOut = false;
  private throwProj: Projectile | null = null;
  private harpoonOut = false;
  private overpressure = 0;
  private overpressureTimer = 0;

  get windingUp() { return this.windup > 0; }
  get isWorldBreakerSwing() { return this.swingIsSlam; }
  get currentRedlineHeat() { return this.redlineHeat; }
  get currentOverpressure() { return this.overpressure; }
  get hasRamEmpoweredSwing() { return this.ramEmpoweredSwing; }
  isThrownMaulOut(): boolean { return this.thrownMaulOut || this.harpoonOut; }

  // Tether Tow state
  private tetherActive = false;
  private tetherX = 0;
  private tetherY = 0;
  private tetherRadius = 120;
  private tetherSign = 1;

  throwCritMultiplier = 1;
  throwPush = 1;
  throwCrit = false;

  swingReach(w: WeaponWorld) {
    return this.reach(w) * this.swingSize;
  }

  swingHalfAngle(w: WeaponWorld, echo = false) {
    if (!echo && this.windup > 0 && this.swingIsSlam) return Math.PI;
    const n = w.player.attackCounter;
    if (!echo && w.hasSkill('r_wpn_key') && n % 4 === 0 && n > 0) return Math.PI;
    return w.weapon.projectile.arcWidth / 2;
  }

  private angle = 0;
  hot = false;
  stored = 0;
  private overflow = 0;
  private redlineHeat = 0;
  private disengageTimer = 0;
  redlineLock = false;
  private step = 0;
  private cursor = 0;

  // Jet Ram runtime
  private ramId = 0;
  private carried = 0;
  private crash = false;
  private crashKind: RamCrashKind = 'none';
  private chain = false;
  private driftStacks = 0;
  private redirect = 0;
  ramShield = 0;
  private carriedPinCount = 0;
  private readonly carriedPinIds = new Int32Array(8);

  // Piledriver Bounce runtime
  private piledriverArmed = false;
  private piledriverWasAirborne = false;
  private piledriverRank = 0;
  private piledriverX = 0;
  private piledriverY = 0;
  private piledriverTimer = 0;

  // Forge Bastion runtime
  get bastionX() { return this.bx; }
  get bastionY() { return this.by; }
  get bastionRadius() { return this.radius; }
  get bastionTime() { return this.bastion; }
  bx = 0;
  by = 0;
  radius = 0;
  bastion = 0;
  pulse = 0;
  bastionMode: 'ring' | 'conveyor' | 'pit' = 'ring';
  pitRank = 0;
  conveyorAngle = 0;
  conveyorLen = 0;
  conveyorWidth = 0;

  // ---- ForgeWeaponPort ----

  beginRam(w: WeaponWorld, chainEligible: boolean): { ramId: number; shield: number } {
    this.ramId++;
    this.carried = 0;
    this.crash = false;
    this.crashKind = 'none';
    this.driftStacks = 0;
    this.chain = chainEligible && this.redirect > 0;
    this.ramShield = this.chain ? 40 : 25;
    w.player.temporaryShield = this.ramShield;
    w.recomputeStats(true);

    // Freight Train: transfer any pinned enemies held from the previous crashed ram.
    if (this.chain && this.carriedPinCount > 0) {
      let slot = 0;
      for (let i = 0; i < w.activeEnemyCount; i++) {
        const e = w.enemies[i]!;
        if (e.state !== 'alive') continue;
        for (let j = 0; j < this.carriedPinCount; j++) {
          if (e.id === this.carriedPinIds[j]) {
            e.ramId = this.ramId;
            e.ramSlot = slot++;
            e.maulFlight = 0;
            this.carried++;
            break;
          }
        }
      }
      this.carriedPinCount = 0;
      this.redirect = 0;
    } else if (this.carriedPinCount > 0) {
      this.releaseCarriedPins(w);
    }

    return { ramId: this.ramId, shield: this.ramShield };
  }

  recordRamCarry(w: WeaponWorld, pressureGain: number): void {
    this.carried++;
    this.addPressure(w, pressureGain);
  }

  markRamCrash(kind: RamCrashKind = 'wall'): void {
    this.crash = true;
    // Prefer higher-priority impact kinds (boss > elite > pillar > brute > wall).
    const priority = (k: RamCrashKind) =>
      k === 'boss' ? 5 : k === 'elite' ? 4 : k === 'pillar' ? 3 : k === 'brute' ? 2 : k === 'wall' ? 1 : 0;
    if (priority(kind) > priority(this.crashKind)) {
      this.crashKind = kind;
    }
  }

  isRamCrashed(): boolean {
    return this.crash;
  }

  getRamCrashKind(): RamCrashKind {
    return this.crashKind;
  }

  getRamId(): number {
    return this.ramId;
  }

  getRamCarried(): number {
    return this.carried;
  }

  isRamChained(): boolean {
    return this.chain;
  }

  addRamDriftStack(): number {
    this.driftStacks = Math.min(12, this.driftStacks + 1);
    return this.driftStacks;
  }

  getRamDriftStacks(): number {
    return this.driftStacks;
  }

  armRamEmpoweredSwing(): void {
    this.ramEmpoweredSwing = true;
  }

  armPiledriver(x: number, y: number, rank: number): void {
    this.piledriverArmed = true;
    this.piledriverWasAirborne = false;
    this.piledriverRank = rank;
    this.piledriverX = x;
    this.piledriverY = y;
    this.piledriverTimer = 1.2;
  }

  recordPinnedForCarry(w: WeaponWorld, ramId: number): void {
    this.carriedPinCount = 0;
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.state !== 'alive' || e.ramId !== ramId || (e.ramSlot ?? -1) < 0) continue;
      if (this.carriedPinCount < this.carriedPinIds.length) {
        this.carriedPinIds[this.carriedPinCount++] = e.id;
      }
    }
  }

  releaseCarriedPins(w: WeaponWorld): void {
    if (this.carriedPinCount === 0) return;
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.state !== 'alive') continue;
      for (let j = 0; j < this.carriedPinCount; j++) {
        if (e.id === this.carriedPinIds[j]) {
          e.ramSlot = -1;
          e.stunTimer = Math.max(e.stunTimer, 0.35);
          break;
        }
      }
    }
    this.carriedPinCount = 0;
  }

  leaveSlipstream(x: number, y: number, radius: number, life: number, rank: number): void {
    this.place('slipstream', x, y, life, radius, 0.15 + 0.05 * rank, 0, null, rank);
  }

  consumeRamShield(): number {
    const shield = this.ramShield;
    this.ramShield = 0;
    return shield;
  }

  triggerRedirectWindow(): void {
    this.redirect = 2;
  }

  deployBastion(x: number, y: number, radius: number, duration: number): void {
    this.bastionMode = 'ring';
    this.pitRank = 0;
    this.bx = x;
    this.by = y;
    this.radius = radius;
    this.bastion = duration;
    this.pulse = 0;
  }

  deployConveyor(x: number, y: number, angle: number, length: number, width: number, duration: number, rank: number): void {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const cx = x + dx * (length * 0.45);
    const cy = y + dy * (length * 0.45);
    this.bastionMode = 'conveyor';
    this.bx = cx;
    this.by = cy;
    this.conveyorAngle = angle;
    this.conveyorLen = length;
    this.conveyorWidth = width;
    this.radius = length * 0.5;
    this.bastion = duration;
    this.pulse = 0;
    this.place('conveyor', cx, cy, duration, length * 0.5, 480 + 115 * rank, angle, null, width * 0.5);
  }

  deploySmeltingPit(x: number, y: number, radius: number, duration: number, rank: number): void {
    this.bastionMode = 'pit';
    this.pitRank = rank;
    this.bx = x;
    this.by = y;
    this.radius = radius;
    this.bastion = duration;
    this.pulse = 0;
  }

  getBastionMode(): 'ring' | 'conveyor' | 'pit' {
    return this.bastionMode;
  }

  launchHarpoon(w: WeaponWorld, angle: number, rank: number): void {
    this.ramId++;
    this.harpoonOut = true;
    const p = w.player;
    const dmg = w.computedWeaponStats.damage * (1 + 0.25 * (rank - 1));
    const maxLife = 1.3 + 0.14 * rank;
    this.place('harpoon', p.x + Math.cos(angle) * 28, p.y + Math.sin(angle) * 28, maxLife, 32, dmg, angle, null, 0);
    const slot = this.fields[(this.cursor - 1 + this.fields.length) % this.fields.length]!;
    slot.id = this.ramId;
    w.events.push('rocket_harpoon', p.x, p.y, 20, Math.cos(angle), Math.sin(angle), rank, fire);
  }

  finishHarpoon(w: WeaponWorld, ramId: number): void {
    this.harpoonOut = false;
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.ramId === ramId && (e.ramSlot ?? -1) >= 0) e.ramSlot = -1;
    }
    w.spawnRingParticle(w.player.x, w.player.y, 20, 42, 14, gold, 0.22, true);
    w.events.pushOnce('maul_reel', w.player.x, w.player.y, 20);
  }

  beginTetherTow(w: WeaponWorld, angle: number, rank: number): { x: number; y: number; radius: number; sign: number } {
    const p = w.player;
    // Tether Tow: using the tow restores shield and builds Pressure.
    this.repair(w, 10);
    this.addPressure(w, 10);
    w.events.pushOnce('shield_ready', p.x, p.y);
    w.spawnRingParticle(p.x, p.y, 18, 10, 36, gold, 0.22, true);
    const maxSearch = 280 + 35 * rank;
    let bestD = maxSearch;
    let ax = p.x + Math.cos(angle) * 125;
    let ay = p.y + Math.sin(angle) * 125;
    for (let i = 0; i < w.pillars.length; i++) {
      const pil = w.pillars[i]!;
      if (pil.destroyed) continue;
      const d = Math.hypot(pil.x - p.x, pil.y - p.y);
      if (d > 48 && d < bestD) {
        bestD = d;
        ax = pil.x;
        ay = pil.y;
      }
    }
    for (let i = 0; i < this.fields.length; i++) {
      const f = this.fields[i]!;
      if (f.kind !== 'monolith' || f.life <= 0) continue;
      const d = Math.hypot(f.x - p.x, f.y - p.y);
      if (d > 48 && d < bestD) {
        bestD = d;
        ax = f.x;
        ay = f.y;
      }
    }
    const radius = Math.max(78, Math.min(210, Math.hypot(p.x - ax, p.y - ay)));
    const cross = (ax - p.x) * Math.sin(angle) - (ay - p.y) * Math.cos(angle);
    this.tetherActive = true;
    this.tetherX = ax;
    this.tetherY = ay;
    this.tetherRadius = radius;
    this.tetherSign = cross >= 0 ? 1 : -1;
    w.events.push('tether_whip', p.x, p.y, 22, Math.cos(angle), Math.sin(angle), rank, gold);
    w.spawnRingParticle(ax, ay, 18, 12, 54, gold, 0.25, true);
    return { x: ax, y: ay, radius, sign: this.tetherSign };
  }

  getTetherAnchor(): { active: boolean; x: number; y: number; radius: number; sign: number } {
    return {
      active: this.tetherActive,
      x: this.tetherX,
      y: this.tetherY,
      radius: this.tetherRadius,
      sign: this.tetherSign,
    };
  }

  endTetherTow(): void {
    this.tetherActive = false;
  }

  finishThrownMaul(w: WeaponWorld): void {
    this.thrownMaulOut = false;
    this.throwProj = null;
    w.spawnRingParticle(w.player.x, w.player.y, 20, 44, 14, gold, 0.2, true);
    w.events.pushOnce('maul_reel', w.player.x, w.player.y, 20);
  }

  armParryCounter(w: WeaponWorld, attackerDirX: number, attackerDirY: number, rank: number): void {
    this.parryArmed = true;
    this.parryAngle = Math.atan2(attackerDirY, attackerDirX);
    this.parryRank = rank;
    w.player.weaponCooldownTimer = 0;
  }

  ventOverpressure(w: WeaponWorld): void {
    const rank = w.getMutationStacks('overpressure_gambit');
    if (!rank || this.overpressure <= 0.05) return;
    const p = w.player;
    const amount = this.overpressure;
    this.overpressure = 0;
    this.overpressureTimer = 0;
    const heal = Math.round(p.shieldMax * amount * (0.45 + 0.15 * rank));
    this.repair(w, heal);
    const blastR = 145 + Math.round(amount * 115);
    const blastDmg = w.computedWeaponStats.damage * (0.8 + amount * 2.2 * rank);
    if (this.combat) {
      this.combat.dealRadialBurst(p.x, p.y, blastR, blastDmg, 0xff5252, -1, 420, 210, undefined, 0.85);
    } else {
      this.place('blast', p.x, p.y, 0.08, blastR, blastDmg);
    }
    w.spawnRingParticle(p.x, p.y, 16, 22, blastR, 0xff5252, 0.36, true);
    w.spawnParticleBurst(p.x, p.y, 24, 18, gold, 110, 320, 2, 5, 0.18, 0.38, 160, 'ember', true);
    w.addShake(9 * Math.max(0.5, amount), 0, 1);
    w.events.push('overpressure_dump', p.x, p.y, 24, 0, 0, amount, 0xff5252);
  }

  detonateChargeOn(w: WeaponWorld, e: Enemy, spread: boolean): boolean {
    const thermite = w.getMutationStacks('thermite_core');
    let detonated = false;
    for (let i = 0; i < this.fields.length; i++) {
      const f = this.fields[i]!;
      if (f.kind !== 'charge' || f.life <= 0 || f.id !== e.id) continue;
      f.life = 0;
      detonated = true;
      const blastDmg = f.damage * 1.15;
      if (this.combat) {
        this.combat.dealRadialBurst(e.x, e.y, f.radius, blastDmg, fire, -1, 220, 145);
      } else {
        this.place('blast', e.x, e.y, 0.04, f.radius, blastDmg);
      }
      w.spawnRingParticle(e.x, e.y, 16, 18, f.radius, gold, 0.28, true);
      w.spawnParticleBurst(e.x, e.y, 22, 16, fire, 100, 310, 2, 5, 0.14, 0.34, 180, 'ember', true);
      w.events.push('thermite_chain', e.x, e.y, 20, 0, 0, thermite || 1, fire);
      w.addShake(5.5, 0, 1);
      if (spread && thermite > 0) {
        let planted = 0;
        for (let j = 0; j < w.activeEnemyCount && planted < 2; j++) {
          const other = w.enemies[j]!;
          if (other.state !== 'alive' || other.id === e.id || other.spawnDelay > 0) continue;
          if ((other.x - e.x) ** 2 + (other.y - e.y) ** 2 > (f.radius * 1.4) ** 2) continue;
          if (this.fields.some((c) => c.kind === 'charge' && c.life > 0 && c.id === other.id)) continue;
          this.place('charge', other.x, other.y, 1.45, 92, w.computedWeaponStats.damage * thermite * 0.85, 0, other);
          planted++;
        }
      }
    }
    return detonated;
  }

  shatterMonolith(w: WeaponWorld, f: ForgeField, combat: WeaponCombatPort): void {
    f.life = 0;
    const rank = Math.max(1, w.getMutationStacks('slag_geyser'));
    const blastR = 135 + 22 * rank;
    const dmg = f.damage;
    combat.dealRadialBurst(f.x, f.y, blastR, dmg, slagColor, -1, 380, 190);
    for (let s = 0; s < 6; s++) {
      const a = (s * Math.PI * 2) / 6 + Math.random() * 0.3;
      this.place('shrapnel', f.x, f.y, 0.85, 22, dmg * 0.45, a, null, 2);
    }
    w.spawnDecal(f.x, f.y, 58, 0x3b1206, 'scorch', 4, 0.6);
    w.spawnRingParticle(f.x, f.y, 14, 18, blastR, gold, 0.34, true);
    w.spawnParticleBurst(f.x, f.y, 26, 22, slagColor, 100, 340, 3, 7, 0.2, 0.48, 260, 'shard', true);
    w.addShake(9, 0, 1);
    w.addHitStop(0.05);
    w.events.push('slag_monolith_break', f.x, f.y, 24, 0, 0, rank, slagColor);
  }

  private eruptSlagMonoliths(w: WeaponWorld, rank: number): void {
    const p = w.player;
    const count = 3 + Math.floor((rank - 1) / 2);
    const ringDist = 148;
    const boundX = w.map.halfWidth - 48;
    const boundY = w.map.halfHeight - 48;
    const maxHp = Math.max(120, w.computedWeaponStats.damage * 4.5);
    const shatterDmg = w.computedWeaponStats.damage * (1.4 * rank);
    for (let i = 0; i < count; i++) {
      const a = p.facingAngle + (i * Math.PI * 2) / count + 0.35;
      const mx = Math.max(-boundX, Math.min(boundX, p.x + Math.cos(a) * ringDist));
      const my = Math.max(-boundY, Math.min(boundY, p.y + Math.sin(a) * ringDist));
      this.place('monolith', mx, my, 12, 26, shatterDmg, a, null, maxHp);
      w.spawnDecal(mx, my, 42, 0x3b1206, 'scorch', 5, 0.55);
      w.spawnRingParticle(mx, my, 6, 12, 72, slagColor, 0.34, true);
      w.spawnParticleBurst(mx, my, 14, 14, fire, 70, 220, 2, 6, 0.18, 0.4, 210, 'shard', true);
    }
    w.addShake(8, 0, 1);
    w.events.push('slag_geyser', p.x, p.y, 18, 0, 0, count, slagColor);
  }

  isBastionActive(): boolean {
    return this.bastion > 0;
  }

  collapseBastionEarly(w: WeaponWorld): boolean {
    if (this.bastion <= 0 || !w.hasSkill('r_ab2_key')) return false;
    performBastionCollapse(this, w);
    return true;
  }

  detonateSlagAt(w: WeaponWorld, enemy: Enemy): void {
    const rank = w.getSkillRank('r_wpn_2b');
    if (!rank || enemy.burnTimer <= 0 || (enemy.maulSlagCd ?? 0) > 0) return;
    enemy.maulSlagCd = 0.22;
    const base = w.computedWeaponStats.damage;
    const r = 85 + 32 * rank;
    const dmg = base * (0.5 + 0.5 * rank);
    if (this.combat) {
      this.combat.dealRadialBurst(enemy.x, enemy.y, r, dmg, slagColor, -1, 180, 110);
    } else {
      this.place('blast', enemy.x, enemy.y, 0.04, r, dmg);
    }
    w.spawnRingParticle(enemy.x, enemy.y, 10, 14, r, slagColor, 0.24, true);
    w.spawnParticleBurst(enemy.x, enemy.y, 18, 12, gold, 80, 260, 2, 5, 0.16, 0.34, 180, 'ember', true);
    w.spawnDecal(enemy.x, enemy.y, r * 0.55, 0x3b1206, 'scorch', 2.4, 0.45);
    w.events.pushOnce('slag_detonate', enemy.x, enemy.y);
  }

  triggerAnvilResonance(w: WeaponWorld, x: number, y: number): void {
    const rank = w.getSkillRank('r_ab2_3');
    if (!rank || this.bastion <= 0) return;
    if ((x - this.bx) ** 2 + (y - this.by) ** 2 > this.radius ** 2) return;
    const base = w.computedWeaponStats.damage;
    this.place('anvil_wave', this.bx, this.by, 0.34, this.radius, base * (0.5 + 0.5 * rank), 0, null, rank);
    w.spawnRingParticle(this.bx, this.by, 8, 18, this.radius * 0.65, gold, 0.28, true);
    w.spawnRingParticle(this.bx, this.by, 12, 12, this.radius * 0.38, 0xfff7cf, 0.22, true);
    w.events.pushOnce('anvil_resonance', this.bx, this.by);
  }

  // ---- Core Maul mechanics ----

  place(
    kind: ForgeFieldKind,
    x: number,
    y: number,
    life: number,
    radius: number,
    damage: number,
    angle = 0,
    target: Enemy | null = null,
    aux = 0,
  ): void {
    const f = this.fields[this.cursor]!;
    this.cursor = (this.cursor + 1) % this.fields.length;
    f.kind = kind;
    f.x = x;
    f.y = y;
    f.duration = f.life = life;
    f.radius = radius;
    f.damage = damage;
    f.angle = angle;
    f.tick = 0;
    f.aux = aux;
    f.target = target;
    f.id = target?.id ?? -1;
  }

  bumpMeltdown(w: WeaponWorld, heatGain: number): void {
    if (!this.hot || !w.hasSkill('r_pas_key')) return;
    const p = w.player;
    this.disengageTimer = MELTDOWN_DISENGAGE_TIME;
    p.passiveOverdriveTimer = Math.max(p.passiveOverdriveTimer, w.passiveParams.decayTime);
    const prev = this.redlineHeat;
    this.redlineHeat = Math.min(1, this.redlineHeat + heatGain);
    p.redlineHeat = this.redlineHeat;
    if (this.redlineHeat !== prev) w.recomputeStats();
  }

  addPressure(w: WeaponWorld, n: number): void {
    const p = w.player;
    const gambit = w.getMutationStacks('overpressure_gambit');
    if (this.hot || p.passiveOverdriveTimer > 0) {
      if (gambit && n > 0) {
        this.overpressure = Math.min(1, this.overpressure + (n * (0.012 + 0.004 * (gambit - 1))));
        this.overpressureTimer = 1.8;
      }
      return;
    }
    p.momentum = Math.min(1, p.momentum + (n * (1 + w.getSkillRank('r_pas_1') * 0.10)) / 100);
    if (p.momentum < 0.999999) return;
    this.hot = true;
    p.momentum = 1;
    p.passiveOverdriveTimer = w.passiveParams.decayTime;
    this.disengageTimer = MELTDOWN_DISENGAGE_TIME;
    this.repair(w, 20);
    w.recomputeStats();
    w.spawnRingParticle(p.x, p.y, 10, 18, 210, gold, 0.4, true);
    w.spawnParticleBurst(p.x, p.y, 24, 28, gold, 100, 320, 2, 6, 0.2, 0.6, 220, 'spark', true);
    w.events.push('forge_start', p.x, p.y, 28);
    w.addScreenFlash(fire, 0.18);
    const geyser = w.getMutationStacks('slag_geyser');
    if (geyser) this.eruptSlagMonoliths(w, geyser);
  }

  repair(w: WeaponWorld, n: number): void {
    const p = w.player;
    const extra = Math.max(0, p.shieldHp + n - p.shieldMax);
    p.shieldHp = Math.min(p.shieldMax, p.shieldHp + n);
    this.overflow = Math.min(35, this.overflow + extra);
  }

  onDamage({ world: w, enemy, damage, killed }: WeaponDamageContext): void {
    if (this.hot) {
      this.stored += damage;
      this.bumpMeltdown(w, 0.05);
    }
    // Rocket Harpoon: hammer hits restore shield and build Pressure.
    const rocketRank = w.getMutationStacks('rocket_harpoon');
    if (rocketRank > 0) {
      this.repair(w, 2 * rocketRank);
      this.addPressure(w, 2 * rocketRank);
    }
    if (killed && enemy.z > 2) this.addPressure(w, 4);
  }

  onBlock(ctx: WeaponBlockContext): void {
    resolveMaulBlock(this, ctx);
  }

  shotSpeed(x: number, y: number): number {
    if (this.bastion <= 0) return 1;
    if (this.bastionMode === 'conveyor') {
      const dx = Math.cos(this.conveyorAngle);
      const dy = Math.sin(this.conveyorAngle);
      const rx = x - this.bx;
      const ry = y - this.by;
      const along = rx * dx + ry * dy;
      const side = -rx * dy + ry * dx;
      return Math.abs(along) <= this.conveyorLen * 0.5 && Math.abs(side) <= this.conveyorWidth * 0.5 ? 0.35 : 1;
    }
    return (x - this.bx) ** 2 + (y - this.by) ** 2 <= this.radius ** 2 ? 0.25 : 1;
  }

  reach(w: WeaponWorld): number {
    const s = w.computedWeaponStats;
    const redlineMult = 1 + this.redlineHeat * 0.5;
    return s.range * s.area * (this.hot ? 1.3 : w.player.momentum >= 0.25 ? 1.1 : 1) * redlineMult;
  }

  private findDensestCluster(w: WeaponWorld, fallbackX: number, fallbackY: number): { x: number; y: number } {
    const maxSearch = Math.max(260, this.reach(w) * 3.2);
    const maxSearchSq = maxSearch * maxSearch;
    const clusterR = this.reach(w) * 1.2;
    const clusterRSq = clusterR * clusterR;
    const p = w.player;
    const limit = Math.min(48, w.activeEnemyCount);
    let bestCount = 0;
    let bestX = fallbackX;
    let bestY = fallbackY;
    for (let i = 0; i < limit; i++) {
      const a = w.enemies[i]!;
      if (a.state !== 'alive' || a.spawnDelay > 0) continue;
      if ((a.x - p.x) ** 2 + (a.y - p.y) ** 2 > maxSearchSq) continue;
      let count = 0;
      let sumX = 0;
      let sumY = 0;
      for (let j = 0; j < limit; j++) {
        const b = w.enemies[j]!;
        if (b.state !== 'alive' || b.spawnDelay > 0) continue;
        if ((b.x - a.x) ** 2 + (b.y - a.y) ** 2 <= clusterRSq) {
          count++;
          sumX += b.x;
          sumY += b.y;
        }
      }
      if (count > bestCount) {
        bestCount = count;
        bestX = sumX / count;
        bestY = sumY / count;
      }
    }
    return { x: bestX, y: bestY };
  }

  onFire(ctx: WeaponFireContext): void {
    if (this.isThrownMaulOut()) return;
    this.combat = ctx;
    const { world: w, angle } = ctx;
    this.angle = this.parryArmed ? this.parryAngle : angle;
    const previewStacks = w.player.bloodOverchargeStacks;
    this.swingPower = 1 + BLOOD_OVERCHARGE_DMG_PER_STACK * previewStacks;
    this.swingSize = 1 + BLOOD_OVERCHARGE_SIZE_PER_STACK * previewStacks;
    const overSpdMult = Math.max(0.45, 1 - this.overpressure * 0.55);
    if (this.parryArmed) {
      this.windupTotal = this.windup = 0.001;
    } else {
      this.windupTotal = this.windup = Math.min(0.14, w.computedWeaponStats.cooldown * 0.45) * overSpdMult;
    }
    const p = w.player;
    w.events.push('maul_ignite', p.x, p.y, 25);
    const pull = w.getMutationStacks('reverse_thrust');
    if (pull) {
      const r = this.reach(w);
      this.pull(
        w,
        p.x + Math.cos(this.angle) * r * 0.65,
        p.y + Math.sin(this.angle) * r * 0.65,
        r * 1.5,
        Math.min(850, 380 + 95 * pull),
      );
    }

    // World Breaker: every 4th swing or first swing after Jet Ram leaps onto the densest cluster.
    this.swingIsSlam = !this.parryArmed && w.hasSkill('r_wpn_key') && (this.ramEmpoweredSwing || (p.attackCounter + 1) % 4 === 0);
    if (this.swingIsSlam) {
      const r = this.reach(w);
      const target = this.findDensestCluster(w, p.x + Math.cos(this.angle) * r, p.y + Math.sin(this.angle) * r);
      this.leapStartX = p.x;
      this.leapStartY = p.y;
      this.leapTargetX = target.x;
      this.leapTargetY = target.y;
      this.leapActive = true;
      p.vz = 260;
      p.z = Math.max(p.z, 2);
      w.spawnRingParticle(target.x, target.y, 4, 18, r * 1.15, fire, this.windupTotal + 0.08, true);
    } else {
      this.leapActive = false;
    }
  }

  pull(w: WeaponWorld, x: number, y: number, radius: number, power: number): void {
    w.spawnRingParticle(x, y, 6, radius, 12, 0xffb256, 0.21, true);
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      const d = Math.hypot(x - e.x, y - e.y);
      if (d > radius || d < 1 || e.state !== 'alive' || e.spawnDelay > 0) continue;
      const force = (Math.min(power, d * 8) * (1 - e.displacementResist)) / d;
      e.vx += (x - e.x) * force;
      e.vy += (y - e.y) * force;
    }
  }

  hit(
    e: Enemy,
    amount: number,
    dx: number,
    dy: number,
    push: number,
    lift: number,
    q: Projectile | null = null,
    guaranteedCrit = false,
  ): boolean {
    if (!this.combat) return false;
    // Thrown-maul hits carry the throw's swing context so on-hit hooks (Verdant, Ruin, ...) fire like local swings.
    const proj = q ?? (this.thrownMaulOut ? this.throwProj : null);
    const req = this.request;
    req.target = e;
    req.baseDamage = amount;
    req.dirX = dx;
    req.dirY = dy;
    req.preferredDeathKind = 'launch';
    req.source = proj ? 'projectile' : 'wall_slam';
    // Swing hits carry the swing projectile's coefficient (1.0 primary, 0.5 echo); batted-body slams are child procs.
    req.procCoeff = proj ? proj.procCoeff : childProcCoeff(e.lastProcCoeff, SOURCE_PROC_COEFF.wall_slam);
    req.inheritedCritTier = proj ? undefined : e.lastCritTier || undefined;
    req.canCrit = !!proj || guaranteedCrit;
    req.critChance = guaranteedCrit ? 1 : proj?.critChance ?? 0;
    req.critMultiplier = proj?.critMultiplier ?? this.throwCritMultiplier;
    req.knockbackXY = push;
    req.knockbackZ = lift;
    this.combat.applyDamage(req, proj, this.result);
    return this.result.killed;
  }

  spawnSiphonSpark(w: WeaponWorld, x: number, y: number, rank: number): void {
    this.place('siphon', x, y, 4, 16, 5 * rank, 0, null, 10 * rank);
    w.spawnParticleBurst(x, y, 16, 4, slagColor, 40, 120, 2, 4, 0.12, 0.28, 80, 'spark', true);
  }

  swing(w: WeaponWorld, combat: WeaponCombatPort, angle: number, echo = 0): void {
    const p = w.player;
    const stats = w.computedWeaponStats;
    const isParryCounter = !echo && this.parryArmed;
    const parryRank = this.parryRank;
    if (isParryCounter) {
      this.parryArmed = false;
      angle = this.parryAngle;
    }
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    if (!echo) {
      const bloodStacks = combat.commitAttack(angle);
      this.swingPower = 1 + BLOOD_OVERCHARGE_DMG_PER_STACK * bloodStacks;
      this.swingSize = 1 + BLOOD_OVERCHARGE_SIZE_PER_STACK * bloodStacks;
      p.attackCounter++;
    }
    // Hammer Throw: launch the maul out on a rocket chain instead of swinging locally.
    const baseDuration = w.weapon.stats.duration > 0 ? w.weapon.stats.duration : 0.48;
    const flightMult = Math.max(0.5, Math.min(2.5, stats.duration / baseDuration));
    const throwRank = !echo && !isParryCounter ? w.getMutationStacks('hammer_throw') : 0;
    if (throwRank) {
      this.thrownMaulOut = true;
      this.throwCritMultiplier = stats.critMultiplier;
      this.throwCrit = w.relics.guaranteedCrit;
      this.throwPush = w.relics.attackPush;
      // Run fire hooks on an instantaneous strike exactly like a local swing (Verdant Cadence, Gambler's Dice).
      const throwIndex = w.activeProjectileCount;
      const q = combat.fireProjectile(p.x, p.y, 25, angle, 0, false, false, undefined, true);
      const baseDmg = q?.damage ?? stats.damage;
      if (q) {
        combat.clearSwing(q.id);
        w.releaseProjectile(throwIndex);
      }
      // Lightweight swing context for thrown hits while the real projectile is already released:
      // carries Verdant/proc/crit state into DamageSystem so on-hit and on-kill hooks fire normally.
      this.throwProj = {
        id: -1,
        kind: 'slash',
        x: p.x, y: p.y, z: 25, startX: p.x, startY: p.y,
        angle, baseAngle: angle,
        speed: stats.projectileSpeed,
        damage: baseDmg,
        critChance: q?.critChance ?? stats.critChance,
        critMultiplier: q?.critMultiplier ?? stats.critMultiplier,
        knockbackXY: q?.knockbackXY ?? stats.knockbackXY,
        knockbackZ: q?.knockbackZ ?? stats.knockbackZ,
        procCoeff: q?.procCoeff ?? 1,
        verdant: q?.verdant ?? false,
        emberMode: false, bindingMode: false, vacuumMode: false, impactPopMode: false,
        isEcho: false, isAbility: false, isChargedShot: false, isSplitChild: false,
        homing: false, orbitActive: false, boomerangMode: false, boomerangState: 0, boomerangReturnCritBonus: 0,
        swingIndex: 0, tags: [...w.weapon.tags],
        color: q?.color ?? w.weapon.color, coreColor: q?.coreColor ?? w.weapon.coreColor,
        radius: q?.radius ?? w.weapon.projectile.radius * stats.area, scale: stats.area,
      } as unknown as Projectile;
      const dmg = baseDmg * this.swingPower * (this.hot || p.momentum >= 0.75 ? 1.2 : 1) * (1 + 0.2 * (throwRank - 1));
      const maxDur = (0.72 + Math.min(0.45, (throwRank - 1) * 0.08)) * flightMult;
      this.place('thrown_maul', p.x + dx * 28, p.y + dy * 28, maxDur, 36 * w.relics.attackSize, dmg, angle, null, 0);
      w.spawnParticleBurst(p.x + dx * 24, p.y + dy * 24, 22, 12, fire, 90, 280, 2, 5, 0.12, 0.3, 140, 'ember', true);
      w.events.push('maul_throw', p.x, p.y, 22, dx, dy, throwRank, fire);
      w.addShake(4.5, dx, dy);
      return;
    }
    const r = echo ? this.reach(w) : this.swingReach(w) * w.relics.attackSize;
    const slam = !echo && w.hasSkill('r_wpn_key') && (this.swingIsSlam || this.ramEmpoweredSwing || p.attackCounter % 4 === 0);
    if (slam) {
      this.ramEmpoweredSwing = false;
      this.swingIsSlam = false;
      this.leapActive = false;
    }
    const half = slam ? Math.PI : w.weapon.projectile.arcWidth / 2;
    const homeRun = w.getSkillRank('r_wpn_2a');
    const moltenWake = w.getSkillRank('r_wpn_2b');
    const meteorSpike = w.getSkillRank('r_wpn_3');
    const backblast = !echo ? w.getSkillRank('r_wpn_1') : 0;
    const x = p.x + dx * r * 0.8;
    const y = p.y + dy * r * 0.8;
    const index = w.activeProjectileCount;
    // A pooled, instantaneous strike keeps weapon and item hit hooks on the normal damage path.
    const q = combat.fireProjectile(p.x, p.y, 25, angle, 0, !!echo, false, undefined, true);
    const power =
      (q?.damage ?? stats.damage) * (echo ? 1 : this.swingPower) *
        (this.hot || p.momentum >= 0.75 ? 1.2 : 1) *
        (slam ? 3 : echo || 1) *
        (isParryCounter ? 1 + 0.25 * parryRank : 1);
    const overKbMult = 1 + this.overpressure * 0.7;
    const pitRimBoost = this.bastion > 0 && this.bastionMode === 'pit' &&
      Math.hypot(p.x - this.bx, p.y - this.by) >= this.radius * 0.65 ? 1.35 : 1;
    const push = (q?.knockbackXY ?? stats.knockbackXY) * (this.hot || p.momentum >= 0.5 ? 1.2 : 1) * overKbMult * pitRimBoost;
    const liftBase = (q?.knockbackZ ?? stats.knockbackZ) * pitRimBoost;
    const charge = w.getMutationStacks('thermite_core');
    // Multi-shot weapons stats fan the maul's arc; duration scales launch carry.
    const shots = Math.max(1, Math.floor(stats.projectileCount));
    const bonusPierce = Math.max(0, Math.floor(stats.pierce) - Math.floor(w.weapon.stats.pierce));
    let count = 0;
    let tips = 0;
    for (let shot = 0; shot < shots; shot++) {
      const shotAngle = shots > 1 ? angle + (shot - (shots - 1) * 0.5) * stats.spreadAngle : angle;
      const sdx = Math.cos(shotAngle);
      const sdy = Math.sin(shotAngle);
      for (let i = 0; i < w.activeEnemyCount; i++) {
        const e = w.enemies[i]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        const u = e.x - p.x;
        const v = e.y - p.y;
        const dist = Math.hypot(u, v);
        if (dist > r || u * sdx + v * sdy < dist * Math.cos(half)) continue;
        const tip = isParryCounter || dist >= r * 0.75;
        const heavy = e.isElite || e.archetypeId === 'brute' || e.displacementResist >= 0.5;
        const airborne = isAirborne(e) || e.vz > 20;
        const mult = (tip ? 1.5 : 1) * (heavy ? 1 + e.displacementResist * 0.5 : 1);
        const wasBurning = e.burnTimer > 0;
        // Live Grenade: swinging at an already-charged enemy detonates it immediately and spreads fresh charges!
        const detonated = this.detonateChargeOn(w, e, true);
        if (charge && !detonated) {
          this.place('charge', e.x, e.y, 1.5, 92, stats.damage * charge * 0.85, 0, e);
        }

        const hitPush = tip && homeRun ? push * (3.0 + 0.5 * homeRun) : push * (tip ? 2 : 1);
        const hitLift = tip && homeRun ? Math.min(liftBase, 85) : liftBase;
        const bonusSpike = airborne && meteorSpike ? stats.damage * (0.25 * meteorSpike) : 0;

        this.hit(e, power * mult + bonusSpike, u || sdx * 0.001, v || sdy * 0.001, hitPush, hitLift, q);
        if (this.result.killed) {
          e.deathTimer = e.deathMaxTime = Math.max(e.deathTimer, 0.55 + e.vz / 360);
        }
        e.maulFlight = (tip && homeRun ? 2.1 : 1.8) * flightMult;
        e.maulLastTarget = -1;
        e.maulChain = e.maulCooldown = e.maulHang = e.maulBounces = 0;

        if (tip && (homeRun || bonusPierce > 0)) {
          e.maulHomeRun = homeRun > 0;
          e.maulPierceLeft = 2 * homeRun + bonusPierce;
          w.spawnRingParticle(e.x, e.y, 20, 10, 48, 0xfff3c4, 0.22, true);
        } else {
          e.maulHomeRun = false;
          e.maulPierceLeft = 0;
        }

        // Meteor Spike: hitting an airborne enemy spikes them straight into the floor.
        if (airborne && meteorSpike && e.state === 'alive') {
          e.vz = -780;
          e.maulSpiked = meteorSpike;
          e.maulFlight = Math.max(e.maulFlight, 0.65 * flightMult);
          w.spawnParticleBurst(e.x, e.y, e.z + 12, 8, 0xffd166, 60, 200, 2, 5, 0.14, 0.3, 420, 'spark', true);
        }

        if (wasBurning && (slam || this.hot)) {
          this.detonateSlagAt(w, e);
        }

        if (tip) {
          tips++;
          w.spawnParticleBurst(e.x, e.y, 22, 9, gold, 90, 350, 2, 5, 0.18, 0.4, 180, 'spark', true);
        }
        count++;
      }
    }
    if (q) {
      for (let i = 0; !echo && i < w.activeMirrorSilhouetteCount; i++) {
        const mirror = w.mirrorSilhouettes[i]!;
        if (!mirror.active) continue;
        mirror.attackPoseTimer = w.weapon.animation.attackDuration;
        mirror.angle = angle + Math.PI;
        const strike = combat.fireProjectile(mirror.x, mirror.y, 24, mirror.angle, 0, true);
        if (strike) {
          strike.damage = power * mirror.damageMult;
          strike.life = strike.maxLife = r / strike.speed;
          strike.color = 0xffca75;
        }
      }
      combat.clearSwing(q.id);
      w.releaseProjectile(index);
    }

    // Boiling Point: bat enemy projectiles back as explosive embers while in Overdrive.
    batBoilingEmbers(this, w, angle, r, half);

    // Smelter Dome: bat suspended slag orbs outward as piercing molten shrapnel.
    batSlagOrbs(this, w, angle, r, half);

    // Pillars
    for (let i = 0; i < w.pillars.length; i++) {
      const pil = w.pillars[i]!;
      if (pil.destroyed) continue;
      const u = pil.x - p.x;
      const v = pil.y - p.y;
      const d = Math.hypot(u, v);
      if (d > r + pil.radius + (slam ? 18 : 0) || u * dx + v * dy < d * Math.cos(half)) continue;
      damagePillar(w, pil, slam ? pil.hp : power * 0.45, dx, dy);
      if (pil.destroyed) this.addPressure(w, 15);
    }

    // Slag Geyser monoliths can also be cracked/shattered by hammer swings!
    for (let i = 0; i < this.fields.length; i++) {
      const f = this.fields[i]!;
      if (f.kind !== 'monolith' || f.life <= 0) continue;
      const u = f.x - p.x;
      const v = f.y - p.y;
      const d = Math.hypot(u, v);
      if (d > r + f.radius + (slam ? 18 : 0) || u * dx + v * dy < d * Math.cos(half)) continue;
      f.aux -= slam ? f.aux : power * 0.75;
      w.spawnParticleBurst(f.x, f.y, 24, 9, gold, 80, 260, 2, 5, 0.14, 0.32, 180, 'spark', true);
      if (f.aux <= 0) this.shatterMonolith(w, f, combat);
    }

    // Backblast Nozzle (r_wpn_1): vent a rocket backblast behind you on every swing.
    if (backblast) {
      const br = r * (0.80 + 0.10 * backblast);
      const bdx = -dx;
      const bdy = -dy;
      const bHalf = 0.68;
      const bDmg = stats.damage * (0.4 + 0.1 * backblast);
      const bPush = 300 + 100 * backblast;
      for (let i = 0; i < w.activeEnemyCount; i++) {
        const e = w.enemies[i]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        const u = e.x - p.x;
        const v = e.y - p.y;
        const d = Math.hypot(u, v);
        if (d > br || d < 0.001 || u * bdx + v * bdy < d * Math.cos(bHalf)) continue;
        const wasBurning = e.burnTimer > 0;
        applyBurnStack(e, stats.damage * (0.1 + 0.05 * backblast), 2.5);
        this.hit(e, bDmg, u / d, v / d, bPush, 85, null);
        if (wasBurning) this.detonateSlagAt(w, e);
      }
      w.spawnParticleBurst(p.x + bdx * 24, p.y + bdy * 24, 18, 10, fire, 110, 310, 2, 5, 0.12, 0.3, 120, 'ember', true);
      w.spawnSlashLine(p.x + bdx * br * 0.55, p.y + bdy * br * 0.55, 16, angle + Math.PI, br * 0.55, gold, 0.16);
      w.events.pushOnce('maul_ignite', p.x, p.y);
    }

    if (count) {
      this.addPressure(w, Math.min(25, 3 * (count + tips)));
      w.addHitStop(slam ? 0.085 : tips ? 0.06 : 0.035);
      w.addShake(slam ? 12 : tips ? 7 : 4, dx, dy);
      w.events.push(tips ? 'maul_perfect' : 'maul_hit', x, y, 22);
    }

    applySwingEffects(this, w, combat, x, y, dx, dy, angle, r, half, slam, !!echo, moltenWake);
  }

  onCollision({ world: w, enemy: e, other, dx, dy, pillar }: WeaponCollisionContext): void {
    resolveMaulCollision(this, w, e, other, dx, dy, pillar);
  }

  onEcho(w: WeaponWorld, port: WeaponCombatPort, angle: number, power: number) {
    this.combat = port;
    this.swing(w, port, angle, power);
  }

  onUpdate(ctx: WeaponUpdateContext): void {
    this.combat = ctx;
    const { world: w, dt } = ctx;
    const p = w.player;
    const base = w.computedWeaponStats.damage;

    // Freight Train redirect window & carried pin expiration cleanup.
    if (this.redirect > 0) {
      this.redirect -= dt;
      if (this.redirect <= 0 && this.carriedPinCount > 0) {
        this.releaseCarriedPins(w);
      }
    }

    p.guardTimer = Math.max(0, p.guardTimer - dt);

    // Meltdown keep-alive vs. disengage nova
    const meltdown = w.hasSkill('r_pas_key');
    if (this.hot && meltdown) {
      if (this.disengageTimer > 0) {
        this.disengageTimer = Math.max(0, this.disengageTimer - dt);
        if (this.disengageTimer > 0) {
          p.passiveOverdriveTimer = Math.max(p.passiveOverdriveTimer, w.passiveParams.decayTime);
        } else {
          p.passiveOverdriveTimer = 0;
        }
      }
    }

    if (!this.hot && p.momentum >= 1) this.addPressure(w, 0);
    if (this.hot && p.passiveOverdriveTimer <= 0) {
      const heat = this.redlineHeat;
      const storedDamage = this.stored;
      // Clear Overdrive state BEFORE firing the nova so nova damage cannot re-arm Meltdown.
      this.stored = 0;
      this.redlineHeat = 0;
      p.redlineHeat = 0;
      this.disengageTimer = 0;
      this.hot = false;
      p.momentum = 0;
      if (meltdown) {
        const killsBefore = w.kills;
        const novaR = 285 + 115 * heat;
        const novaDmg = base * (2.0 + 3.0 * heat) + Math.min(base * 3, storedDamage * 0.1);
        ctx.dealRadialBurst(p.x, p.y, novaR, novaDmg, gold, -1, 620, 290);
        this.place('flame', p.x, p.y, 3, 225, base * 0.35);
        this.repair(w, 4 * (w.kills - killsBefore));
        w.spawnRingParticle(p.x, p.y, 14, 24, novaR, 0xff5252, 0.42, true);
        w.addShake(14, 0, 1);
        w.addHitStop(0.08);
        w.events.pushOnce('maul_crash', p.x, p.y);
      }
      w.recomputeStats();
      w.events.pushOnce('forge_vent', p.x, p.y);
      w.spawnParticleBurst(p.x, p.y, 32, 18, 0xd2e3ed, 40, 170, 3, 7, 0.25, 0.55, -160, 'ember', true);
    }

    if (p.shieldDelayTimer <= 0 && p.shieldHp >= p.shieldMax && this.overpressure > 0 && this.overpressureTimer <= 0) {
      this.ventOverpressure(w);
    }
    if (this.overpressure > 0) {
      this.overpressureTimer -= dt;
      if (this.overpressureTimer <= 0) this.ventOverpressure(w);
    }

    // Vent Jump: when hammer is ready and enemies sit outside swing reach, spend 20% Pressure/Overdrive to rocket-leap in!
    const ventRank = w.getMutationStacks('vent_jump');
    if (ventRank && !this.isThrownMaulOut() && this.windup <= 0 && p.dashTimer <= 0 && p.weaponCooldownTimer <= 0 && (this.hot || p.momentum >= 0.25)) {
      const r = this.reach(w);
      const nearest = w.spatialHash.queryNearest(p.x, p.y, 280 + 45 * ventRank);
      if (nearest && Math.hypot(nearest.x - p.x, nearest.y - p.y) > r * 1.05) {
        if (this.hot && p.passiveOverdriveTimer > 0.6) {
          p.passiveOverdriveTimer = Math.max(0.25, p.passiveOverdriveTimer * 0.8);
        } else {
          p.momentum = Math.max(0, p.momentum - 0.2);
        }
        const boundX = w.map.halfWidth - p.radius - 16;
        const boundY = w.map.halfHeight - p.radius - 16;
        const ang = Math.atan2(nearest.y - p.y, nearest.x - p.x);
        const startX = p.x;
        const startY = p.y;
        const tx = Math.max(-boundX, Math.min(boundX, nearest.x - Math.cos(ang) * (r * 0.55)));
        const ty = Math.max(-boundY, Math.min(boundY, nearest.y - Math.sin(ang) * (r * 0.55)));
        p.x = tx;
        p.y = ty;
        p.facingAngle = ang;
        p.facingX = Math.cos(ang);
        p.facingY = Math.sin(ang);
        p.vz = 240;
        p.z = Math.max(p.z, 12);
        p.weaponCooldownTimer = 0.25;
        const slamR = 115 + 22 * ventRank;
        ctx.dealRadialBurst(tx, ty, slamR, base * (0.95 + 0.35 * ventRank), fire, -1, 320, 170);
        w.spawnSlashLine((startX + tx) * 0.5, (startY + ty) * 0.5, 18, ang, Math.hypot(tx - startX, ty - startY) * 0.5, gold, 0.22);
        w.spawnRingParticle(tx, ty, 10, 18, slamR, gold, 0.28, true);
        w.spawnParticleBurst(startX, startY, 16, 12, steamColor, 70, 210, 2, 5, 0.14, 0.32, -80, 'dust', true);
        w.addShake(6.5, Math.cos(ang), Math.sin(ang));
        w.events.push('vent_jump', tx, ty, 18, Math.cos(ang), Math.sin(ang), ventRank, fire);
      }
    }

    // Piledriver Bounce touchdown slam
    if (this.piledriverArmed) {
      this.piledriverTimer -= dt;
      if (p.z > 2) this.piledriverWasAirborne = true;
      if ((this.piledriverWasAirborne && p.z <= 0) || this.piledriverTimer <= 0) {
        const rank = this.piledriverRank;
        const sx = this.piledriverX;
        const sy = this.piledriverY;
        this.piledriverArmed = false;
        this.piledriverWasAirborne = false;
        const slamR = 125 + 22 * rank;
        const slamDmg = base * (1.2 + 0.8 * rank);
        ctx.dealRadialBurst(sx, sy, slamR, slamDmg, gold, -1, 220, 290, undefined, 0.8);
        this.repair(w, 10 + 10 * rank);
        for (let i = 0; i < w.activeEnemyCount; i++) {
          const e = w.enemies[i]!;
          if (e.state === 'alive' && e.burnTimer > 0 && (e.x - sx) ** 2 + (e.y - sy) ** 2 <= slamR ** 2) {
            this.detonateSlagAt(w, e);
          }
        }
        w.spawnDecal(sx, sy, slamR * 0.72, 0x3b1206, 'scorch', 3.5, 0.62);
        w.spawnRingParticle(sx, sy, 10, 18, slamR, gold, 0.34, true);
        w.spawnParticleBurst(sx, sy, 14, 18, fire, 90, 290, 3, 6, 0.18, 0.42, 220, 'shard', true);
        w.addHitStop(0.065);
        w.addShake(11, 0, 1);
        w.events.pushOnce('maul_crash', sx, sy);
      }
    }

    this.step -= dt;
    if (this.step <= 0 && (p.speedRatio > 0.2 || p.momentum >= 0.5)) {
      this.step = this.hot ? 0.075 : 0.22;
      if (p.speedRatio > 0.2) {
        w.spawnRingParticle(p.x, p.y, 1, 3, 17, this.hot ? gold : 0xbb9474, 0.26, true);
      }
      if (p.momentum >= 0.5 || this.hot) {
        w.spawnParticleBurst(p.x, p.y, 38, 3, fire, 25, 100, 1, 3, 0.16, 0.32, -110, 'spark', true);
      }
    }

    if (this.bastion > 0) updateBastion(this, w, dt);

    if (p.dashTimer > 0) {
      this.windup = 0;
      this.leapActive = false;
      this.swingIsSlam = false;
      this.swingPower = 1;
      this.swingSize = 1;
    } else if (this.tetherActive) {
      this.tetherActive = false;
    }

    if (this.parryArmed && !this.isThrownMaulOut() && p.dashTimer <= 0) {
      this.windup = 0;
      this.swing(w, ctx, this.parryAngle);
    }

    if (this.windup > 0) {
      this.windup -= dt;
      if (this.leapActive && this.windupTotal > 0.001) {
        const progress = Math.min(1, Math.max(0, 1 - this.windup / this.windupTotal));
        const eased = 1 - (1 - progress) * (1 - progress);
        const boundX = w.map.halfWidth - p.radius - 12;
        const boundY = w.map.halfHeight - p.radius - 12;
        p.x = Math.max(-boundX, Math.min(boundX, this.leapStartX + (this.leapTargetX - this.leapStartX) * eased));
        p.y = Math.max(-boundY, Math.min(boundY, this.leapStartY + (this.leapTargetY - this.leapStartY) * eased));
      }
      if (this.windup <= 0) this.swing(w, ctx, this.angle);
    }

    const hang = w.getMutationStacks('hangfire');
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if ((e.maulSlagCd ?? 0) > 0) e.maulSlagCd = Math.max(0, (e.maulSlagCd ?? 0) - dt);
      if (!e.maulFlight) continue;
      // Defeated bodies bypass living-enemy separation but still carry the swing's momentum.
      if (e.state === 'dying' && !e.bounced && (e.maulCooldown ?? 0) <= 0) {
        const speed = Math.hypot(e.vx, e.vy);
        if (speed > 210) {
          const other = w.spatialHash.queryNearest(e.x, e.y, e.radius + 17);
          if (other && other !== e && other.state === 'alive') {
            resolveMaulCollision(this, w, e, other, e.vx / speed, e.vy / speed);
          }
          for (let j = 0; j < w.pillars.length; j++) {
            const pil = w.pillars[j]!;
            if (pil.destroyed || Math.hypot(pil.x - e.x, pil.y - e.y) > pil.radius + e.radius) continue;
            resolveMaulCollision(this, w, e, null, e.vx / speed, e.vy / speed, pil);
            e.vx *= -0.2;
            e.vy *= -0.2;
            break;
          }
          if (Math.abs(e.x) >= w.map.halfWidth - e.radius || Math.abs(e.y) >= w.map.halfHeight - e.radius) {
            resolveMaulCollision(this, w, e, null, e.vx / speed, e.vy / speed);
            e.vx *= -0.2;
            e.vy *= -0.2;
          }
        }
      }
      e.maulFlight = Math.max(0, e.maulFlight - dt);
      e.maulCooldown = Math.max(0, (e.maulCooldown ?? 0) - dt);

      if ((e.z <= 0 && e.vz <= 0) || (e.state === 'dying' && e.bounced)) {
        e.maulFlight = 0;
        e.maulHomeRun = false;
        e.maulPierceLeft = 0;
        // Meteor Spike crater shockwave that bounces nearby enemies upward.
        if ((e.maulSpiked ?? 0) > 0) {
          const spikeRank = e.maulSpiked!;
          e.maulSpiked = 0;
          const craterR = 95 + 30 * spikeRank;
          const craterDmg = base * (0.5 + 0.5 * spikeRank);
          const bounceVz = 285 + 45 * spikeRank;
          ctx.dealRadialBurst(e.x, e.y, craterR, craterDmg, gold, e.id, 130 + 25 * spikeRank, bounceVz);
          w.spawnDecal(e.x, e.y, craterR * 0.65, 0x411c09, 'scorch', 3.2, 0.56);
          w.spawnRingParticle(e.x, e.y, 8, 16, craterR, fire, 0.3, true);
          w.spawnSlashLine(e.x, e.y, 30, Math.PI * 0.5, 76, gold, 0.24);
          w.spawnParticleBurst(e.x, e.y, 10, 14, gold, 80, 250, 2, 5, 0.16, 0.34, 210, 'shard', true);
          w.addShake(7, 0, 1);
          w.events.pushOnce('meteor_spike_slam', e.x, e.y);
        } else {
          this.place('blast', e.x, e.y, 0.025, 55, base * 0.15);
        }
      } else if (e.vz <= 0 && e.z > 5 && e.hangTimeTimer <= 0 && !e.hangTimeSlamming) {
        const hangTime = Math.min(0.65, 0.3 + 0.08 * (hang - 1));
        if (hang && (e.maulHang ?? 0) < hangTime) {
          e.vz = 0;
          e.maulHang = (e.maulHang ?? 0) + dt;
          if (e.maulHang >= hangTime) {
            w.spawnParticleBurst(e.x, e.y, e.z, 14, gold, 55, 240, 2, 4, 0.14, 0.3, 160, 'spark', true);
            w.events.pushOnce('forge_blast', e.x, e.y);
            ctx.dealRadialBurst(e.x, e.y, 86, base * (0.55 + 0.25 * (hang - 1)), fire, -1, 150, 0);
          }
        }
      }
    }
    updateForgeFields(this, w, ctx, dt);
  }
}
