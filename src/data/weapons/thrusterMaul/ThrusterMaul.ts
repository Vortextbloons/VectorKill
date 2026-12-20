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

  get windingUp() { return this.windup > 0; }
  get isWorldBreakerSwing() { return this.swingIsSlam; }
  get currentRedlineHeat() { return this.redlineHeat; }
  get hasRamEmpoweredSwing() { return this.ramEmpoweredSwing; }

  swingReach(w: WeaponWorld) {
    return this.reach(w) * this.swingSize;
  }

  swingHalfAngle(w: WeaponWorld, echo = false) {
    if (!echo && this.windup > 0 && this.swingIsSlam) return Math.PI;
    const n = w.player.attackCounter;
    if (!echo && ((w.hasSkill('r_wpn_key') && n % 4 === 0 && n > 0) ||
        (w.getMutationStacks('orbital_hammer') && n % 4 === 0))) return Math.PI;
    return w.weapon.projectile.arcWidth / 2;
  }

  private angle = 0;
  hot = false;
  stored = 0;
  private overflow = 0;
  private redlineHeat = 0;
  private disengageTimer = 0;
  redlineLock = false;
  private streak = 0;
  private idle = 0;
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
    this.place('slipstream', x, y, life, radius, 0.14 + 0.04 * rank, 0, null, rank);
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
    this.bx = x;
    this.by = y;
    this.radius = radius;
    this.bastion = duration;
    this.pulse = 0;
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
    const dmg = base * (0.55 + 0.4 * rank);
    if (this.combat) {
      this.combat.dealRadialBurst(enemy.x, enemy.y, r, dmg, slagColor, -1, 180, 110);
    } else {
      this.place('blast', enemy.x, enemy.y, 0.04, r, dmg);
    }
    w.spawnRingParticle(enemy.x, enemy.y, 10, 14, r, slagColor, 0.24, true);
    w.spawnParticleBurst(enemy.x, enemy.y, 18, 12, gold, 80, 260, 2, 5, 0.16, 0.34, 180, 'ember', true);
    w.spawnDecal(enemy.x, enemy.y, r * 0.55, 0x3b1206, 'scorch', 2.4, 0.45);
    w.events.pushOnce('forge_blast', enemy.x, enemy.y);
  }

  triggerAnvilResonance(w: WeaponWorld, x: number, y: number): void {
    const rank = w.getSkillRank('r_ab2_3');
    if (!rank || this.bastion <= 0) return;
    if ((x - this.bx) ** 2 + (y - this.by) ** 2 > this.radius ** 2) return;
    const base = w.computedWeaponStats.damage;
    this.place('anvil_wave', this.bx, this.by, 0.34, this.radius, base * (0.5 + 0.35 * rank), 0, null, rank);
    w.spawnRingParticle(this.bx, this.by, 8, 18, this.radius * 0.65, gold, 0.28, true);
    w.events.pushOnce('maul_perfect', this.bx, this.by);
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
    if (this.hot || p.passiveOverdriveTimer > 0) return;
    p.momentum = Math.min(1, p.momentum + (n * (1 + w.getSkillRank('r_pas_1') * 0.06)) / 100);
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
    const steam = w.getMutationStacks('boiler_rupture');
    if (steam) this.place('blast', p.x, p.y, 0.1, 250, w.computedWeaponStats.damage * steam);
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
      this.bumpMeltdown(w, 0.035);
    }
    if (killed && enemy.z > 2) this.addPressure(w, 4);
  }

  onBlock(ctx: WeaponBlockContext): void {
    resolveMaulBlock(this, ctx);
  }

  shotSpeed(x: number, y: number): number {
    return this.bastion > 0 && (x - this.bx) ** 2 + (y - this.by) ** 2 <= this.radius ** 2 ? 0.25 : 1;
  }

  reach(w: WeaponWorld): number {
    const s = w.computedWeaponStats;
    const redlineMult = 1 + this.redlineHeat * 0.38;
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
    this.combat = ctx;
    const { world: w, angle } = ctx;
    this.angle = angle;
    const previewStacks = w.player.bloodOverchargeStacks;
    this.swingPower = 1 + BLOOD_OVERCHARGE_DMG_PER_STACK * previewStacks;
    this.swingSize = 1 + BLOOD_OVERCHARGE_SIZE_PER_STACK * previewStacks;
    this.windupTotal = this.windup = Math.min(0.14, w.computedWeaponStats.cooldown * 0.45);
    const p = w.player;
    w.events.push('maul_ignite', p.x, p.y, 25);
    const pull = w.getMutationStacks('reverse_thrust');
    if (pull) {
      const r = this.reach(w);
      this.pull(
        w,
        p.x + Math.cos(angle) * r * 0.65,
        p.y + Math.sin(angle) * r * 0.65,
        r * 1.5,
        Math.min(850, 380 + 95 * pull),
      );
    }

    // World Breaker: every 4th swing or first swing after Jet Ram leaps onto the densest cluster.
    this.swingIsSlam = w.hasSkill('r_wpn_key') && (this.ramEmpoweredSwing || (p.attackCounter + 1) % 4 === 0);
    if (this.swingIsSlam) {
      const r = this.reach(w);
      const target = this.findDensestCluster(w, p.x + Math.cos(angle) * r, p.y + Math.sin(angle) * r);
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
  ): boolean {
    if (!this.combat) return false;
    const req = this.request;
    req.target = e;
    req.baseDamage = amount;
    req.dirX = dx;
    req.dirY = dy;
    req.preferredDeathKind = 'launch';
    req.source = q ? 'projectile' : 'wall_slam';
    // Swing hits carry the swing projectile's coefficient (1.0 primary, 0.5 echo); batted-body slams are child procs.
    req.procCoeff = q ? q.procCoeff : childProcCoeff(e.lastProcCoeff, SOURCE_PROC_COEFF.wall_slam);
    req.inheritedCritTier = q ? undefined : e.lastCritTier || undefined;
    req.canCrit = !!q;
    req.critChance = q?.critChance ?? 0;
    req.critMultiplier = q?.critMultiplier ?? 1;
    req.knockbackXY = push;
    req.knockbackZ = lift;
    this.combat.applyDamage(req, q, this.result);
    return this.result.killed;
  }

  spawnSiphonSpark(w: WeaponWorld, x: number, y: number, rank: number): void {
    this.place('siphon', x, y, 4, 16, 4 * rank, 0, null, 6 * rank);
    w.spawnParticleBurst(x, y, 16, 4, slagColor, 40, 120, 2, 4, 0.12, 0.28, 80, 'spark', true);
  }

  swing(w: WeaponWorld, combat: WeaponCombatPort, angle: number, echo = 0): void {
    const p = w.player;
    const stats = w.computedWeaponStats;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    if (!echo) {
      const bloodStacks = combat.consumeBloodOvercharge(angle);
      this.swingPower = 1 + BLOOD_OVERCHARGE_DMG_PER_STACK * bloodStacks;
      this.swingSize = 1 + BLOOD_OVERCHARGE_SIZE_PER_STACK * bloodStacks;
      p.attackCounter++;
    }
    const r = echo ? this.reach(w) : this.swingReach(w);
    const slam = !echo && w.hasSkill('r_wpn_key') && (this.swingIsSlam || this.ramEmpoweredSwing || p.attackCounter % 4 === 0);
    if (slam) {
      this.ramEmpoweredSwing = false;
      this.swingIsSlam = false;
      this.leapActive = false;
    }
    const spin = !echo && p.attackCounter % 4 === 0 ? w.getMutationStacks('orbital_hammer') : 0;
    const half = slam || spin ? Math.PI : w.weapon.projectile.arcWidth / 2;
    const homeRun = w.getSkillRank('r_wpn_2a');
    const moltenWake = w.getSkillRank('r_wpn_2b');
    const meteorSpike = w.getSkillRank('r_wpn_3');
    const backblast = !echo ? w.getSkillRank('r_wpn_1') : 0;
    const bell = p.attackCounter % 3 === 0 ? w.getMutationStacks('bell_ringer') : 0;
    const x = p.x + dx * r * 0.8;
    const y = p.y + dy * r * 0.8;
    const index = w.activeProjectileCount;
    // A pooled, instantaneous strike keeps weapon and item hit hooks on the normal damage path.
    const q = combat.fireProjectile(p.x, p.y, 25, angle, 0, !!echo, false, undefined, true);
    const power =
      (q?.damage ?? stats.damage) * (echo ? 1 : this.swingPower) *
        (this.hot || p.momentum >= 0.75 ? 1.2 : 1) *
        (1 +
          0.005 * p.shieldHp * w.getMutationStacks('blast_plating') +
          this.streak * 0.06 * w.getMutationStacks('white_heat') +
          0.2 * spin) *
        (slam ? 3 : echo || 1) +
      this.overflow * w.getMutationStacks('pressure_vessel');
    this.overflow = 0;
    const push = stats.knockbackXY * (this.hot || p.momentum >= 0.5 ? 1.2 : 1);
    const flash = w.getMutationStacks('flashpoint');
    const charge = w.getMutationStacks('thermite_core');
    let count = 0;
    let tips = 0;
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      const u = e.x - p.x;
      const v = e.y - p.y;
      const dist = Math.hypot(u, v);
      if (dist > r || u * dx + v * dy < dist * Math.cos(half)) continue;
      const tip = dist >= r * 0.75;
      const heavy = e.isElite || e.archetypeId === 'brute' || e.displacementResist >= 0.5;
      const airborne = isAirborne(e) || e.vz > 20;
      const mult =
        (tip ? 1.5 : 1) * (heavy ? 1 + 0.5 * bell + e.displacementResist * 0.5 : 1);
      const wasBurning = e.burnTimer > 0;
      if (flash && wasBurning) this.place('blast', e.x, e.y, 0.06, 80, stats.damage * flash * 0.6);
      if (flash) applyBurnStack(e, stats.damage * 0.14 * flash, 3);
      if (charge) this.place('charge', e.x, e.y, 1.5, 84, stats.damage * charge * 0.75, 0, e);
      if (bell) e.stunTimer = Math.max(e.stunTimer, 0.85);

      const hitPush = tip && homeRun ? push * (2.6 + 0.45 * homeRun) : push * (tip ? 2 : 1);
      const hitLift = tip && homeRun ? Math.min(stats.knockbackZ, 85) : stats.knockbackZ;
      const bonusSpike = airborne && meteorSpike ? stats.damage * (0.25 * meteorSpike) : 0;

      this.hit(e, power * mult + bonusSpike, u || dx * 0.001, v || dy * 0.001, hitPush, hitLift, q);
      if (this.result.killed) {
        e.deathTimer = e.deathMaxTime = Math.max(e.deathTimer, 0.55 + e.vz / 360);
      }
      e.maulFlight = tip && homeRun ? 2.1 : 1.8;
      e.maulLastTarget = -1;
      e.maulChain = e.maulCooldown = e.maulHang = 0;

      if (tip && homeRun) {
        e.maulHomeRun = true;
        e.maulPierceLeft = 2 * homeRun;
        w.spawnRingParticle(e.x, e.y, 20, 10, 48, 0xfff3c4, 0.22, true);
      } else {
        e.maulHomeRun = false;
        e.maulPierceLeft = 0;
      }

      // Meteor Spike: hitting an airborne enemy spikes them straight into the floor.
      if (airborne && meteorSpike && e.state === 'alive') {
        e.vz = -780;
        e.maulSpiked = meteorSpike;
        e.maulFlight = Math.max(e.maulFlight, 0.65);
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

    // Backblast Nozzle (r_wpn_1): vent a rocket backblast behind you on every swing.
    if (backblast) {
      const br = r * (0.78 + 0.08 * backblast);
      const bdx = -dx;
      const bdy = -dy;
      const bHalf = 0.68;
      const bDmg = stats.damage * (0.28 + 0.12 * backblast);
      const bPush = 280 + 70 * backblast;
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
      this.repair(w, Math.min(10, count) * w.getMutationStacks('iron_harvest'));
      this.streak = Math.min(5, this.streak + 1);
      this.idle = stats.cooldown + 0.55;
      w.addHitStop(slam ? 0.085 : tips ? 0.06 : 0.035);
      w.addShake(slam ? 12 : tips ? 7 : 4, dx, dy);
      w.events.push(tips ? 'maul_perfect' : 'maul_hit', x, y, 22);
    }

    applySwingEffects(this, w, combat, x, y, dx, dy, angle, r, half, slam, !!echo, moltenWake);
  }

  onCollision({ world: w, enemy: e, other, dx, dy, pillar }: WeaponCollisionContext): void {
    resolveMaulCollision(this, w, e, other, dx, dy, pillar);
  }

  salvage(w: WeaponWorld, e: Enemy): void {
    const scrap = w.getMutationStacks('scrap_collector');
    if (scrap) this.place('scrap', e.x, e.y, 8, 15, 4 * scrap);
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
    this.idle -= dt;
    if (this.idle <= 0) this.streak = 0;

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
        const novaDmg = base * (1.8 + 3.2 * heat) + Math.min(base * 6, storedDamage * 0.12);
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

    if (p.shieldDelayTimer <= 0 && p.shieldHp >= p.shieldMax && w.getMutationStacks('pressure_vessel')) {
      this.repair(w, p.shieldMax * (this.hot || p.momentum >= 0.5 ? 0.32 : 0.18) * dt);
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
        ctx.dealRadialBurst(sx, sy, slamR, slamDmg, gold, -1, 220, 290);
        this.repair(w, 8 + 6 * rank);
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

    const meteor = w.getMutationStacks('meteor_driver');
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
          const craterDmg = base * (0.45 + 0.35 * spikeRank);
          const bounceVz = 285 + 45 * spikeRank;
          ctx.dealRadialBurst(e.x, e.y, craterR, craterDmg, gold, e.id, 130 + 25 * spikeRank, bounceVz);
          w.spawnDecal(e.x, e.y, craterR * 0.65, 0x411c09, 'scorch', 3.2, 0.56);
          w.spawnRingParticle(e.x, e.y, 8, 16, craterR, fire, 0.3, true);
          w.spawnParticleBurst(e.x, e.y, 10, 14, gold, 80, 250, 2, 5, 0.16, 0.34, 210, 'shard', true);
          w.addShake(7, 0, 1);
          w.events.pushOnce('maul_crash', e.x, e.y);
        } else {
          this.place('blast', e.x, e.y, 0.025, meteor ? 110 : 55, base * (0.16 + meteor * 0.6));
          if (meteor) w.spawnDecal(e.x, e.y, 60, 0x411c09, 'scorch', 3, 0.5);
        }
      } else if (e.vz <= 0 && e.z > 5) {
        const hangTime = Math.min(0.65, 0.3 + 0.08 * (hang - 1));
        if (hang && (e.maulHang ?? 0) < hangTime) {
          e.vz = 0;
          e.maulHang = (e.maulHang ?? 0) + dt;
          if (e.maulHang >= hangTime) {
            w.spawnParticleBurst(e.x, e.y, e.z, 14, gold, 55, 240, 2, 4, 0.14, 0.3, 160, 'spark', true);
            w.events.pushOnce('forge_blast', e.x, e.y);
            ctx.dealRadialBurst(e.x, e.y, 86, base * 0.7 * hang, fire, -1, 150, 0);
          }
        } else if (meteor) e.vz = -610;
      }
    }
    updateForgeFields(this, w, ctx, dt);
  }
}
