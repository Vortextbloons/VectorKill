import { BLOOD_OVERCHARGE_DMG_PER_STACK, BLOOD_OVERCHARGE_SIZE_PER_STACK } from '../../items';
import type { WeaponWorld } from '../../../engine/world/WorldPorts';
import { createDamageRequest } from '../../../engine/combat/DamagePolicies';
import { SOURCE_PROC_COEFF, childProcCoeff, isAirborne } from '../../procScaling';
import { damagePillar } from '../../../engine/physics/WorldObstacles';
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
import { swingThrusterMaul, updateThrusterMaul } from './runtime';

export class ThrusterMaul implements ForgeWeaponPort {
  readonly isForgeWeapon = true as const;
  readonly requiresTargetInRange = true;
  readonly defersAttackCommit = true;
  readonly launchesEnemyCollisions = true;
  readonly previewSound = 'maul_perfect' as const;
  readonly fields: ForgeField[] = createFieldPool(192);

  readonly request: DamageRequest = createDamageRequest('projectile', {
    source: 'projectile',
    target: null!,
    baseDamage: 0,
    dirX: 0,
    dirY: 0,
    color: fire,
    coreColor: gold,
  });
  readonly result: DamageResult = {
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
  windup = 0;
  windupTotal = 0.14;
  swingPower = 1;
  swingSize = 1;
  swingIsSlam = false;
  leapStartX = 0;
  leapStartY = 0;
  leapTargetX = 0;
  leapTargetY = 0;
  leapActive = false;
  ramEmpoweredSwing = false;
  parryArmed = false;
  parryAngle = 0;
  parryRank = 0;
  thrownMaulOut = false;
  throwProj: Projectile | null = null;
  harpoonOut = false;
  overpressure = 0;
  overpressureTimer = 0;

  get windingUp() {
    return this.windup > 0;
  }
  get isWorldBreakerSwing() {
    return this.swingIsSlam;
  }
  get currentRedlineHeat() {
    return this.redlineHeat;
  }
  get currentOverpressure() {
    return this.overpressure;
  }
  get hasRamEmpoweredSwing() {
    return this.ramEmpoweredSwing;
  }
  isThrownMaulOut(): boolean {
    return this.thrownMaulOut || this.harpoonOut;
  }

  // Tether Tow state
  tetherActive = false;
  tetherX = 0;
  tetherY = 0;
  tetherRadius = 120;
  tetherSign = 1;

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

  angle = 0;
  hot = false;
  stored = 0;
  overflow = 0;
  redlineHeat = 0;
  disengageTimer = 0;
  redlineLock = false;
  step = 0;
  cursor = 0;

  // Jet Ram runtime
  ramId = 0;
  carried = 0;
  crash = false;
  crashKind: RamCrashKind = 'none';
  chain = false;
  driftStacks = 0;
  redirect = 0;
  ramShield = 0;
  carriedPinCount = 0;
  readonly carriedPinIds = new Int32Array(8);

  // Piledriver Bounce runtime
  piledriverArmed = false;
  piledriverWasAirborne = false;
  piledriverRank = 0;
  piledriverX = 0;
  piledriverY = 0;
  piledriverTimer = 0;

  // Forge Bastion runtime
  get bastionX() {
    return this.bx;
  }
  get bastionY() {
    return this.by;
  }
  get bastionRadius() {
    return this.radius;
  }
  get bastionTime() {
    return this.bastion;
  }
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

  deployConveyor(
    x: number,
    y: number,
    angle: number,
    length: number,
    width: number,
    duration: number,
    rank: number,
  ): void {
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
      const a = (s * Math.PI * 2) / 6 + w.rng.combat.next() * 0.3;
      this.place('shrapnel', f.x, f.y, 0.85, 22, dmg * 0.45, a, null, 2);
    }
    w.spawnDecal(f.x, f.y, 58, 0x3b1206, 'scorch', 4, 0.6);
    w.spawnRingParticle(f.x, f.y, 14, 18, blastR, gold, 0.34, true);
    w.spawnParticleBurst(f.x, f.y, 26, 22, slagColor, 100, 340, 3, 7, 0.2, 0.48, 260, 'shard', true);
    w.addShake(9, 0, 1);
    w.addHitStop(0.05);
    w.events.push('slag_monolith_break', f.x, f.y, 24, 0, 0, rank, slagColor);
  }

  eruptSlagMonoliths(w: WeaponWorld, rank: number): void {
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
        this.overpressure = Math.min(1, this.overpressure + n * (0.012 + 0.004 * (gambit - 1)));
        this.overpressureTimer = 1.8;
      }
      return;
    }
    p.momentum = Math.min(1, p.momentum + (n * (1 + w.getSkillRank('r_pas_1') * 0.1)) / 100);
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

  findDensestCluster(w: WeaponWorld, fallbackX: number, fallbackY: number): { x: number; y: number } {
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
    this.swingIsSlam =
      !this.parryArmed && w.hasSkill('r_wpn_key') && (this.ramEmpoweredSwing || (p.attackCounter + 1) % 4 === 0);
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
    req.critChance = guaranteedCrit ? 1 : (proj?.critChance ?? 0);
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
    swingThrusterMaul(this, w, combat, angle, echo);
  }

  onCollision({ world: w, enemy: e, other, dx, dy, pillar }: WeaponCollisionContext): void {
    resolveMaulCollision(this, w, e, other, dx, dy, pillar);
  }

  onEcho(w: WeaponWorld, port: WeaponCombatPort, angle: number, power: number) {
    this.combat = port;
    this.swing(w, port, angle, power);
  }

  onUpdate(ctx: WeaponUpdateContext): void {
    updateThrusterMaul(this, ctx);
  }
}
