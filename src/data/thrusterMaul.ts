import { BLOOD_OVERCHARGE_DMG_PER_STACK, BLOOD_OVERCHARGE_SIZE_PER_STACK } from './items';
import type { World } from '../engine/world/World';
import { damagePillar } from '../engine/PhysicsSystem';
import { applyBurnStack, applySlowEffect } from '../engine/combat/StatusEffectSystem';
import type { DamageRequest, DamageResult, Enemy, PillarState, Projectile } from './types';
import type {
  ForgeWeaponPort,
  RamCrashKind,
  WeaponBlockContext,
  WeaponCollisionContext,
  WeaponCombatPort,
  WeaponDamageContext,
  WeaponFireContext,
  WeaponUpdateContext,
} from './weaponBehavior';

const fire = 0xff791e;
const gold = 0xffda72;
const slagColor = 0xff5a1f;
const steamColor = 0xe2eef5;
const MELTDOWN_DISENGAGE_TIME = 2.6;

export type ForgeFieldKind =
  | 'blast'
  | 'flame'
  | 'slag'
  | 'slipstream'
  | 'slag_orb'
  | 'shrapnel'
  | 'ember'
  | 'anvil_wave'
  | 'siphon'
  | 'well'
  | 'scrap'
  | 'rocket'
  | 'hammer'
  | 'rain'
  | 'charge'
  | 'echo';

function field() {
  return {
    kind: 'blast' as ForgeFieldKind,
    x: 0,
    y: 0,
    life: 0,
    duration: 0,
    radius: 0,
    damage: 0,
    angle: 0,
    tick: 0,
    aux: 0,
    target: null as Enemy | null,
    id: -1,
  };
}

export class ThrusterMaul implements ForgeWeaponPort {
  readonly isForgeWeapon = true as const;
  readonly requiresTargetInRange = true;
  readonly defersAttackCommit = true;
  readonly previewSound = 'maul_perfect' as const;
  readonly fields = Array.from({ length: 192 }, field);

  private readonly request: DamageRequest = {
    source: 'projectile',
    target: null!,
    baseDamage: 0,
    dirX: 0,
    dirY: 0,
    fromPlayer: true,
    canCrit: true,
    color: fire,
    coreColor: gold,
    applySourceModifiers: true,
    applyTargetModifiers: true,
    triggerOnHitHooks: true,
    triggerOnKillHooks: true,
    triggerPassiveHit: false,
    showDamageNumber: true,
  };
  private readonly result: DamageResult = {
    applied: false,
    killed: false,
    finalDamage: 0,
    isCrit: false,
    critTier: 0,
    knockbackXY: 0,
    knockbackZ: 0,
  };

  private combat: WeaponCombatPort | null = null;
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

  swingReach(w: World) {
    return this.reach(w) * this.swingSize;
  }

  swingHalfAngle(w: World, echo = false) {
    if (!echo && this.windup > 0 && this.swingIsSlam) return Math.PI;
    const n = w.player.attackCounter;
    if (!echo && ((w.hasSkill('r_wpn_key') && n % 4 === 0 && n > 0) ||
        (w.getMutationStacks('orbital_hammer') && n % 4 === 0))) return Math.PI;
    return w.weapon.projectile.arcWidth / 2;
  }

  private angle = 0;
  private hot = false;
  private stored = 0;
  private overflow = 0;
  private redlineHeat = 0;
  private disengageTimer = 0;
  private redlineLock = false;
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
  private ramShield = 0;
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
  private bx = 0;
  private by = 0;
  private radius = 0;
  private bastion = 0;
  private pulse = 0;

  // ---- ForgeWeaponPort ----

  beginRam(w: World, chainEligible: boolean): { ramId: number; shield: number } {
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

  recordRamCarry(w: World, pressureGain: number): void {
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

  recordPinnedForCarry(w: World, ramId: number): void {
    this.carriedPinCount = 0;
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.state !== 'alive' || e.ramId !== ramId || (e.ramSlot ?? -1) < 0) continue;
      if (this.carriedPinCount < this.carriedPinIds.length) {
        this.carriedPinIds[this.carriedPinCount++] = e.id;
      }
    }
  }

  releaseCarriedPins(w: World): void {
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

  collapseBastionEarly(w: World): boolean {
    if (this.bastion <= 0 || !w.hasSkill('r_ab2_key')) return false;
    this.performBastionCollapse(w);
    return true;
  }

  private performBastionCollapse(w: World): void {
    const p = w.player;
    const base = w.computedWeaponStats.damage;
    const x = this.bx;
    const y = this.by;
    const r = this.radius;
    this.bastion = 0;

    // Yank every nearby enemy straight into the player's Perfect Impact sweet spot!
    const reach = this.reach(w);
    const spotDist = reach * 0.86;
    const faceX = Math.cos(p.facingAngle);
    const faceY = Math.sin(p.facingAngle);
    const pullR = r * 1.45;
    let pulled = 0;
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d > pullR) continue;
      const spread = ((pulled % 5) - 2) * 0.12;
      const a = p.facingAngle + spread;
      const resist = e.displacementResist;
      const tx = p.x + Math.cos(a) * spotDist;
      const ty = p.y + Math.sin(a) * spotDist;
      if (resist < 0.7) {
        const blend = Math.max(0.55, 1 - resist * 0.6);
        e.x += (tx - e.x) * blend;
        e.y += (ty - e.y) * blend;
        e.vx = -faceX * 20;
        e.vy = -faceY * 20;
        e.stunTimer = Math.max(e.stunTimer, 0.6);
      } else {
        e.vx += ((tx - e.x) / (Math.hypot(tx - e.x, ty - e.y) || 1)) * 420 * (1 - resist * 0.5);
        e.vy += ((ty - e.y) / (Math.hypot(tx - e.x, ty - e.y) || 1)) * 420 * (1 - resist * 0.5);
      }
      pulled++;
    }
    p.weaponCooldownTimer = 0;

    w.spawnRingParticle(x, y, 14, pullR, 18, gold, 0.28, true);
    w.spawnRingParticle(p.x + faceX * spotDist, p.y + faceY * spotDist, 18, 56, 12, 0xfff5cc, 0.24, true);
    w.spawnParticleBurst(x, y, 22, 18, gold, 90, 290, 2, 5, 0.16, 0.36, 140, 'spark', true);
    this.place('blast', p.x + faceX * spotDist * 0.8, p.y + faceY * spotDist * 0.8, 0.18, r * 0.68, base * 1.5);
    w.addShake(9, faceX, faceY);
    w.addHitStop(0.055);
    w.events.pushOnce('forge_vent', x, y);
    w.events.pushOnce('maul_crash', x, y);
  }

  detonateSlagAt(w: World, enemy: Enemy): void {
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

  triggerAnvilResonance(w: World, x: number, y: number): void {
    const rank = w.getSkillRank('r_ab2_3');
    if (!rank || this.bastion <= 0) return;
    if ((x - this.bx) ** 2 + (y - this.by) ** 2 > this.radius ** 2) return;
    const base = w.computedWeaponStats.damage;
    this.place('anvil_wave', this.bx, this.by, 0.34, this.radius, base * (0.5 + 0.35 * rank), 0, null, rank);
    w.spawnRingParticle(this.bx, this.by, 8, 18, this.radius * 0.65, gold, 0.28, true);
    w.events.pushOnce('maul_perfect', this.bx, this.by);
  }

  // ---- Core Maul mechanics ----

  private place(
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

  private bumpMeltdown(w: World, heatGain: number): void {
    if (!this.hot || !w.hasSkill('r_pas_key')) return;
    const p = w.player;
    this.disengageTimer = MELTDOWN_DISENGAGE_TIME;
    p.passiveOverdriveTimer = Math.max(p.passiveOverdriveTimer, w.passiveParams.decayTime);
    const prev = this.redlineHeat;
    this.redlineHeat = Math.min(1, this.redlineHeat + heatGain);
    p.redlineHeat = this.redlineHeat;
    if (this.redlineHeat !== prev) w.recomputeStats();
  }

  addPressure(w: World, n: number): void {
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

  private repair(w: World, n: number): void {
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

  onBlock({ world: w, amount, broken, dx, dy, dealRadialBurst }: WeaponBlockContext): void {
    const p = w.player;
    const base = w.computedWeaponStats.damage;
    this.ramShield = Math.max(0, this.ramShield - amount);
    if (this.hot) {
      this.stored += amount;
      this.bumpMeltdown(w, 0.08);
    }

    // Redline Valve (r_pas_2b): on shield break, dump up to 40 Pressure for emergency shield & delete nearby enemy shots.
    const valve = broken && !this.redlineLock ? w.getSkillRank('r_pas_2b') : 0;
    if (valve && (p.momentum > 0 || this.hot)) {
      this.redlineLock = true;
      const available = this.hot ? Math.max(0.4, p.momentum) : p.momentum;
      const dump = Math.min(0.4, available);
      if (dump > 0.001) {
        if (!this.hot) {
          p.momentum = Math.max(0, p.momentum - dump);
        } else if (!w.hasSkill('r_pas_key')) {
          p.passiveOverdriveTimer = Math.max(0.1, p.passiveOverdriveTimer - w.passiveParams.decayTime * dump);
        }
        const forged = Math.round(dump * 100 * (0.65 + 0.35 * valve));
        p.shieldHp = Math.min(p.shieldMax, p.shieldHp + forged);
        const clearR = 180 + 55 * valve;
        const rSq = clearR * clearR;
        for (let i = w.activeEnemyProjectileCount - 1; i >= 0; i--) {
          const ep = w.enemyProjectiles[i]!;
          if ((ep.x - p.x) ** 2 + (ep.y - p.y) ** 2 <= rSq) {
            w.spawnParticleBurst(ep.x, ep.y, ep.z, 5, gold, 50, 170, 2, 4, 0.12, 0.28, 120, 'spark', true);
            w.releaseEnemyProjectile(i);
          }
        }
        w.spawnRingParticle(p.x, p.y, 18, 16, clearR, 0xff5252, 0.3, true);
        w.spawnRingParticle(p.x, p.y, 22, 12, 86, gold, 0.24, true);
        w.addScreenFlash(0xff5252, 0.16);
        w.events.pushOnce('forge_vent', p.x, p.y);
      }
      this.redlineLock = false;
    }

    this.addPressure(w, amount);

    // Pressurized Hull (r_pas_1): taking shield damage vents a short steam burst that pushes melee attackers back.
    const hull = w.getSkillRank('r_pas_1');
    const len = Math.hypot(dx, dy) || 1;
    if (hull) {
      const steamR = 95 + 15 * hull;
      const sx = p.x - (dx * 32) / len;
      const sy = p.y - (dy * 32) / len;
      dealRadialBurst(sx, sy, steamR, base * (0.18 * hull), steamColor, -1, 280 + 70 * hull, 90);
      w.spawnParticleBurst(sx, sy, 22, 10, steamColor, 70, 210, 3, 6, 0.18, 0.36, -60, 'dust', true);
      w.events.pushOnce('forge_vent', p.x, p.y);
    }

    const reactive = w.getMutationStacks('reactive_armor');
    const shatter = broken ? w.getMutationStacks('shatterproof') : 0;
    if (reactive || this.hot) {
      dealRadialBurst(
        p.x - (dx * 65) / len,
        p.y - (dy * 65) / len,
        95,
        base * (reactive * 0.6 + (this.hot ? 0.5 : 0)),
        fire,
        -1,
      );
      w.events.pushOnce('forge_blast', p.x, p.y);
    }
    if (shatter) {
      dealRadialBurst(p.x, p.y, 215, base * shatter, gold, -1, 700, 280);
      w.events.pushOnce('maul_crash', p.x, p.y);
    }
  }

  shotSpeed(x: number, y: number): number {
    return this.bastion > 0 && (x - this.bx) ** 2 + (y - this.by) ** 2 <= this.radius ** 2 ? 0.25 : 1;
  }

  reach(w: World): number {
    const s = w.computedWeaponStats;
    const redlineMult = 1 + this.redlineHeat * 0.38;
    return s.range * s.area * (this.hot ? 1.3 : w.player.momentum >= 0.25 ? 1.1 : 1) * redlineMult;
  }

  private findDensestCluster(w: World, fallbackX: number, fallbackY: number): { x: number; y: number } {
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

  private pull(w: World, x: number, y: number, radius: number, power: number): void {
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

  private hit(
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
    req.canCrit = !!q;
    req.critChance = q?.critChance ?? 0;
    req.critMultiplier = q?.critMultiplier ?? 1;
    req.knockbackXY = push;
    req.knockbackZ = lift;
    this.combat.applyDamage(req, q, this.result);
    return this.result.killed;
  }

  private spawnSiphonSpark(w: World, x: number, y: number, rank: number): void {
    this.place('siphon', x, y, 4, 16, 4 * rank, 0, null, 6 * rank);
    w.spawnParticleBurst(x, y, 16, 4, slagColor, 40, 120, 2, 4, 0.12, 0.28, 80, 'spark', true);
  }

  private batSlagOrbs(w: World, angle: number, r: number, half: number): void {
    const p = w.player;
    const smelter = w.getSkillRank('r_ab2_2b');
    if (!smelter) return;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const base = w.computedWeaponStats.damage;
    const shardCount = 1 + smelter;
    for (let i = 0; i < this.fields.length; i++) {
      const f = this.fields[i]!;
      if (f.kind !== 'slag_orb' || f.life <= 0) continue;
      const u = f.x - p.x;
      const v = f.y - p.y;
      const d = Math.hypot(u, v);
      if (d > r + f.radius + 14) continue;
      if (d > 10 && u * dx + v * dy < d * Math.cos(Math.min(Math.PI, half + 0.35))) continue;
      f.life = 0;
      w.spawnParticleBurst(f.x, f.y, 24, 12, gold, 90, 280, 2, 5, 0.14, 0.32, 130, 'ember', true);
      w.events.pushOnce('maul_perfect', f.x, f.y);
      for (let s = 0; s < shardCount; s++) {
        const spread = shardCount === 1 ? 0 : ((s / (shardCount - 1)) - 0.5) * 0.42;
        this.place(
          'shrapnel',
          f.x,
          f.y,
          0.95,
          26,
          base * (0.65 + 0.25 * smelter),
          angle + spread,
          null,
          3,
        );
      }
    }
  }

  private batBoilingEmbers(w: World, angle: number, r: number, half: number): void {
    const boil = w.getSkillRank('r_pas_3');
    if (!boil || (!this.hot && w.player.passiveOverdriveTimer <= 0)) return;
    const p = w.player;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const base = w.computedWeaponStats.damage;
    const blastR = 72 + 28 * boil;
    for (let i = w.activeEnemyProjectileCount - 1; i >= 0; i--) {
      const ep = w.enemyProjectiles[i]!;
      const u = ep.x - p.x;
      const v = ep.y - p.y;
      const d = Math.hypot(u, v);
      if (d > r + ep.radius + 18) continue;
      if (d > 8 && u * dx + v * dy < d * Math.cos(Math.min(Math.PI, half + 0.25))) continue;
      const outAngle = Math.atan2(v || dy, u || dx);
      this.place('ember', ep.x, ep.y, 0.85, blastR, base * (0.9 + 0.35 * boil), outAngle, null, ep.damage);
      w.spawnParticleBurst(ep.x, ep.y, ep.z, 8, gold, 80, 220, 2, 5, 0.14, 0.3, 120, 'ember', true);
      w.events.pushOnce('edge_reflect', ep.x, ep.y);
      w.releaseEnemyProjectile(i);
    }
  }

  private swing(w: World, combat: WeaponCombatPort, angle: number, echo = 0): void {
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
      const airborne = e.z > 8 || e.vz > 20;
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
    this.batBoilingEmbers(w, angle, r, half);

    // Smelter Dome: bat suspended slag orbs outward as piercing molten shrapnel.
    this.batSlagOrbs(w, angle, r, half);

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

    // Molten Wake (r_wpn_2b): leave a burning slag arc on the ground that slows enemies.
    if (moltenWake && !echo) {
      const slagCount = slam ? 6 : 4;
      const slagR = r * (0.24 + 0.06 * moltenWake);
      const slagLife = 2.6 + 0.65 * moltenWake;
      for (let j = 0; j < slagCount; j++) {
        const frac = (j / (slagCount - 1)) * 2 - 1;
        const a = angle + frac * half * 0.78;
        this.place(
          'slag',
          p.x + Math.cos(a) * r * 0.76,
          p.y + Math.sin(a) * r * 0.76,
          slagLife,
          slagR,
          stats.damage * (0.12 + 0.06 * moltenWake),
          a,
          null,
          moltenWake,
        );
      }
    }

    const segments = Math.ceil(half * 9);
    for (let i = 0; i <= segments; i++) {
      const a = angle + half * ((2 * i) / segments - 1);
      const sx = p.x + Math.cos(a) * r;
      const sy = p.y + Math.sin(a) * r;
      w.spawnSlashLine(sx, sy, 20, a + Math.PI / 2, r * 0.27, this.hot ? 0xfff4ce : fire, 0.18);
      if (i % 2 === 0) w.spawnParticleBurst(sx, sy, 20, 2, gold, 50, 185, 2, 4, 0.12, 0.32, 200, 'spark', true);
    }

    if (echo) return;

    // Anvil Resonance: hammer swings inside Forge Bastion send a delayed lifting shockwave from the center.
    this.triggerAnvilResonance(w, p.x, p.y);

    if (this.hot) {
      combat.dealRadialBurst(x, y, r * 0.65, stats.damage * 0.65, gold, -1, 230, 140);
    }
    if (slam) {
      p.vz = -320;
      const fissureArms = 6;
      for (let i = 0; i < fissureArms; i++) {
        const a = (i * Math.PI * 2) / fissureArms + angle;
        const fx = p.x + Math.cos(a) * r * 0.85;
        const fy = p.y + Math.sin(a) * r * 0.85;
        w.spawnSlashLine(fx, fy, 2, a, r * 0.95, gold, 0.55);
        this.place('slag', fx, fy, 2.8, r * 0.3, stats.damage * 0.22, a, null, Math.max(1, moltenWake));
        this.place('blast', fx + Math.cos(a) * r * 0.45, fy + Math.sin(a) * r * 0.45, 0.12 + i * 0.03, 72, stats.damage * 0.85);
      }
      w.spawnDecal(p.x, p.y, r * 1.15, 0x461908, 'scorch', 4.5, 0.68);
      w.spawnRingParticle(p.x, p.y, 12, 18, r * 1.4, gold, 0.38, true);
      this.place('blast', p.x, p.y, 0.32, r * 1.4, stats.damage * 1.5);
      w.events.pushOnce('maul_crash', p.x, p.y);
    }
    const second = w.getMutationStacks('double_tap');
    const line = w.getMutationStacks('fault_line');
    if (second) this.place('echo', p.x, p.y, 0.3, r, 0.4 + second * 0.25, angle);
    if (line) {
      for (let j = 1; j <= 5; j++) {
        this.place('blast', p.x + dx * j * 80, p.y + dy * j * 80, j * 0.085, 64, stats.damage * line * 0.5);
      }
    }
    const burn = w.getMutationStacks('afterburner');
    const rain = w.getMutationStacks('molten_rain');
    if (burn || rain) {
      for (let j = -2; j <= 2; j++) {
        const a = angle + j * half * 0.46;
        if (burn) {
          this.place(
            'flame',
            p.x + Math.cos(a) * r * 0.76,
            p.y + Math.sin(a) * r * 0.76,
            2,
            r * 0.26,
            stats.damage * 0.18 * burn,
          );
        }
        if (rain) {
          this.place(
            'rain',
            p.x + Math.cos(a) * r * 1.35,
            p.y + Math.sin(a) * r * 1.35,
            0.48 + Math.abs(j) * 0.09,
            70,
            stats.damage * 0.55 * rain,
          );
        }
      }
    }
    const well = w.getMutationStacks('graviton_anvil');
    const recoil = w.getMutationStacks('recoil_engine');
    if (well) this.place('well', x, y, 1.4, 145, stats.damage * 0.17 * well);
    if (recoil) this.place('blast', p.x - dx * 88, p.y - dy * 88, 0.04, 98, stats.damage * recoil);
    const rocket = w.getMutationStacks('rocket_propelled');
    if (rocket) this.place('rocket', x, y, 0.46, 85, stats.damage * 0.8 * rocket, angle);
  }

  onCollision({ world: w, enemy: e, other, dx, dy, pillar }: WeaponCollisionContext): void {
    this.handleCollision(w, e, other, dx, dy, pillar);
  }

  private handleCollision(
    w: World,
    e: Enemy,
    other: Enemy | null,
    dx: number,
    dy: number,
    pillar?: PillarState,
  ): void {
    const homeRun = w.getSkillRank('r_wpn_2a');
    const isHomeRun = !!e.maulHomeRun && homeRun > 0;
    const ignoreCooldownForPillar = isHomeRun && !!pillar && !pillar.destroyed;
    if (
      !this.combat ||
      !e.maulFlight ||
      (!ignoreCooldownForPillar && (e.maulCooldown ?? 0) > 0) ||
      (other && (other.id === e.maulLastTarget || other.spawnDelay > 0))
    ) {
      return;
    }
    const ball = w.getMutationStacks('wrecking_ball');
    const base = w.computedWeaponStats.damage;
    const damage = base * (1 + (isHomeRun ? 0.35 * homeRun : 0));

    if (isHomeRun && other && (e.maulPierceLeft ?? 0) > 0) {
      e.maulPierceLeft = (e.maulPierceLeft ?? 0) - 1;
      e.maulCooldown = 0.065;
    } else {
      e.maulCooldown = ball ? 0.065 : 0.28;
    }
    e.maulLastTarget = other?.id ?? -1;
    this.addPressure(w, 5);
    this.bumpMeltdown(w, 0.04);

    // Slag Siphon (r_pas_2a): slamming an enemy into a wall, pillar, or another enemy vents a molten spark that snaps back.
    const siphon = w.getSkillRank('r_pas_2a');
    if (siphon) {
      this.spawnSiphonSpark(w, e.x, e.y, siphon);
    }

    if (other) {
      const bowlMult = isHomeRun ? 0.6 + 0.25 * homeRun : ball ? 0.35 + ball * 0.25 : 0.32;
      if (this.hit(other, damage * bowlMult, dx, dy, isHomeRun ? 340 : ball ? 425 : 165, isHomeRun ? 95 : 120)) {
        this.salvage(w, other);
      }
      if (ball >= 3 && (e.maulChain ?? 0) < 3 && !other.maulFlight) {
        other.maulFlight = 1;
        other.maulChain = (e.maulChain ?? 0) + 1;
        other.maulLastTarget = e.id;
      }
    } else {
      if (pillar && !pillar.destroyed) {
        damagePillar(w, pillar, isHomeRun ? pillar.hp : damage, dx, dy);
        if (pillar.destroyed) this.addPressure(w, 15);
      }
      const demo = w.getMutationStacks('demolition_crew');
      if (demo) {
        this.place('blast', e.x, e.y, 0.05, 135, damage * demo);
        w.spawnParticleBurst(e.x, e.y, 28, 18, gold, 100, 320, 2, 6, 0.18, 0.5, 290, 'shard', true);
      }
    }

    const selfScale = isHomeRun && other ? 0.1 : other ? 0.25 : 0.8;
    if (e.state === 'alive' && this.hit(e, damage * selfScale, dx, dy, 0, 0)) {
      this.salvage(w, e);
    }
    w.events.pushOnce('maul_crash', e.x, e.y, e.z);
    w.spawnRingParticle(e.x, e.y, e.z + 15, 6, isHomeRun ? 64 : 53, gold, 0.18, true);
  }

  private salvage(w: World, e: Enemy): void {
    const scrap = w.getMutationStacks('scrap_collector');
    if (scrap) this.place('scrap', e.x, e.y, 8, 15, 4 * scrap);
  }

  private updateFields(w: World, combat: WeaponCombatPort, dt: number): void {
    const p = w.player;
    for (let i = 0; i < this.fields.length; i++) {
      const f = this.fields[i]!;
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.target?.id === f.id && f.target.active) {
        f.x = f.target.x;
        f.y = f.target.y;
      }

      if (f.kind === 'siphon') {
        const dx = p.x - f.x;
        const dy = p.y - f.y;
        const d = Math.hypot(dx, dy);
        if (d < 34) {
          f.life = 0;
          this.repair(w, f.damage);
          this.addPressure(w, f.aux);
          w.spawnRingParticle(p.x, p.y, 20, 36, 6, gold, 0.22, true);
          w.events.pushOnce('shield_ready', p.x, p.y);
        } else {
          const spd = Math.min(900, 420 + (f.duration - f.life) * 650);
          f.x += (dx / d) * spd * dt;
          f.y += (dy / d) * spd * dt;
        }
        continue;
      }

      if (f.kind === 'scrap') {
        const d = Math.hypot(p.x - f.x, p.y - f.y);
        if (d < 32) {
          f.life = 0;
          this.repair(w, f.damage);
          w.spawnRingParticle(p.x, p.y, 18, 32, 5, 0x5eead4, 0.22, true);
          w.events.pushOnce('shield_ready', p.x, p.y);
        } else if (d < p.magnetRadius) {
          f.x += (p.x - f.x) * 10 * dt;
          f.y += (p.y - f.y) * 10 * dt;
        }
        continue;
      }

      if (f.kind === 'slipstream') {
        const rSq = f.radius * f.radius;
        if ((p.x - f.x) ** 2 + (p.y - f.y) ** 2 <= rSq) {
          if (p.slipstreamTimer <= 0.08) {
            p.slipstreamPower = Math.max(1.2, 1 + f.damage);
          }
          p.slipstreamTimer = Math.max(p.slipstreamTimer, 0.22);
        }
        f.tick -= dt;
        if (f.tick <= 0) {
          f.tick = 0.2;
          const slowStrength = 0.34 + 0.07 * f.aux;
          for (let j = 0; j < w.activeEnemyCount; j++) {
            const e = w.enemies[j]!;
            if (e.state === 'alive' && e.spawnDelay <= 0 && (e.x - f.x) ** 2 + (e.y - f.y) ** 2 <= rSq) {
              applySlowEffect(e, 0.45, slowStrength);
            }
          }
        }
        continue;
      }

      if (f.kind === 'slag') {
        f.tick -= dt;
        if (f.tick <= 0) {
          f.tick = 0.28;
          const rSq = f.radius * f.radius;
          const slowStrength = 0.35 + 0.08 * f.aux;
          w.spawnParticleBurst(f.x, f.y, 4, 2, slagColor, 18, 65, 2, 4.5, 0.18, 0.38, -90, 'ember', true);
          for (let j = 0; j < w.activeEnemyCount; j++) {
            const e = w.enemies[j]!;
            if (e.state === 'alive' && e.spawnDelay <= 0 && (e.x - f.x) ** 2 + (e.y - f.y) ** 2 <= rSq) {
              applySlowEffect(e, 0.48, slowStrength);
              applyBurnStack(e, f.damage, 2.0);
            }
          }
        }
        continue;
      }

      if (f.kind === 'slag_orb') {
        // Gently bob until batted by a hammer swing.
        continue;
      }

      if (f.kind === 'shrapnel') {
        const vx = Math.cos(f.angle) * 760;
        const vy = Math.sin(f.angle) * 760;
        f.x += vx * dt;
        f.y += vy * dt;
        f.tick -= dt;
        if (f.tick <= 0) {
          for (let j = 0; j < w.activeEnemyCount; j++) {
            const e = w.enemies[j]!;
            if (e.state !== 'alive' || e.spawnDelay > 0 || e.id === f.id) continue;
            if ((e.x - f.x) ** 2 + (e.y - f.y) ** 2 > (f.radius + e.radius) ** 2) continue;
            const wasBurning = e.burnTimer > 0;
            this.hit(e, f.damage, Math.cos(f.angle), Math.sin(f.angle), 120, 45, null);
            applyBurnStack(e, f.damage * 0.25, 2.0);
            if (wasBurning) this.detonateSlagAt(w, e);
            w.spawnParticleBurst(e.x, e.y, 20, 5, gold, 60, 180, 2, 4, 0.12, 0.26, 140, 'spark', true);
            f.id = e.id;
            f.tick = 0.08;
            f.aux -= 1;
            if (f.aux <= 0) f.life = 0;
            break;
          }
        }
        continue;
      }

      if (f.kind === 'ember') {
        f.x += Math.cos(f.angle) * 680 * dt;
        f.y += Math.sin(f.angle) * 680 * dt;
        const hitTarget = w.spatialHash.queryNearest(f.x, f.y, 32);
        if (hitTarget) {
          f.life = 0;
        }
        if (f.life > 0) continue;
        combat.dealRadialBurst(f.x, f.y, f.radius, f.damage, fire, -1, 210, 130);
        w.spawnRingParticle(f.x, f.y, 14, 14, f.radius, gold, 0.26, true);
        if (hitTarget && hitTarget.burnTimer > 0) this.detonateSlagAt(w, hitTarget);
        w.events.pushOnce('forge_blast', f.x, f.y);
        continue;
      }

      if (f.kind === 'anvil_wave') {
        if (f.life > 0) continue;
        const lift = 240 + 60 * f.aux;
        combat.dealRadialBurst(f.x, f.y, f.radius, f.damage, gold, -1, 80, lift);
        w.spawnRingParticle(f.x, f.y, 10, 24, f.radius, gold, 0.34, true);
        w.spawnRingParticle(f.x, f.y, 18, 18, f.radius * 0.72, 0xfff7cf, 0.26, true);
        w.addShake(6, 0, 1);
        w.events.pushOnce('forge_bastion', f.x, f.y);
        continue;
      }

      if (f.kind === 'well' || f.kind === 'flame') {
        f.tick -= dt;
        if (f.tick > 0) continue;
        f.tick = 0.28;
        if (f.kind === 'well') {
          this.pull(w, f.x, f.y, f.radius, 250);
          combat.dealRadialBurst(f.x, f.y, f.radius, f.damage, gold, -1, 0, 0, true);
          w.events.pushOnce('vacuum_pulse', f.x, f.y);
        } else {
          w.spawnParticleBurst(f.x, f.y, 4, 4, fire, 20, 70, 2, 5, 0.2, 0.4, -100, 'ember', true);
          for (let j = 0; j < w.activeEnemyCount; j++) {
            const e = w.enemies[j]!;
            if (e.state === 'alive' && e.spawnDelay <= 0 && (e.x - f.x) ** 2 + (e.y - f.y) ** 2 <= f.radius ** 2) {
              applyBurnStack(e, f.damage, 1.5);
            }
          }
        }
        continue;
      }

      if (f.kind === 'rocket') {
        f.x += Math.cos(f.angle) * 680 * dt;
        f.y += Math.sin(f.angle) * 680 * dt;
        const near = w.spatialHash.queryNearest(f.x, f.y, 32);
        if (near) f.life = 0;
        if (f.life > 0) continue;
        combat.dealRadialBurst(f.x, f.y, f.radius, f.damage, fire, -1, 130, 95);
        if (near && near.burnTimer > 0) this.detonateSlagAt(w, near);
        w.events.pushOnce('forge_blast', f.x, f.y);
        continue;
      }

      if (f.life > 0) continue;
      if (f.kind === 'echo') {
        this.swing(w, combat, f.angle, f.damage);
        continue;
      }
      combat.dealRadialBurst(f.x, f.y, f.radius, f.damage, fire, -1, 130, 95);
      w.events.pushOnce('forge_blast', f.x, f.y);
    }
  }

  private updateBastion(w: World, dt: number): void {
    const p = w.player;
    const mobile = w.hasSkill('r_ab2_key');
    const thunder = w.getSkillRank('r_ab2_2a');
    const smelter = w.getSkillRank('r_ab2_2b');
    const base = w.computedWeaponStats.damage;
    if (mobile) {
      this.bx = p.x;
      this.by = p.y;
    }
    const x = this.bx;
    const y = this.by;
    const r = this.radius;

    // Anvil Foundation: 8 + 2 * rank shield/s inside the ring.
    if (this.shotSpeed(p.x, p.y) < 1) {
      this.repair(w, (8 + 2 * w.getSkillRank('r_ab2_1')) * dt);
    }

    // Smelter Dome & Walking Fortress projectile interactions.
    if (smelter || mobile) {
      for (let i = w.activeEnemyProjectileCount - 1; i >= 0; i--) {
        const ep = w.enemyProjectiles[i]!;
        const d = Math.hypot(ep.x - x, ep.y - y);
        if (smelter && d <= r) {
          // Melt enemy shots crossing the ring into suspended slag orbs.
          this.place('slag_orb', ep.x, ep.y, 6, 22, base * (0.65 + 0.25 * smelter), 0, null, smelter);
          this.repair(w, 3 * smelter);
          w.spawnParticleBurst(ep.x, ep.y, ep.z, 8, slagColor, 30, 120, 2, 4.5, 0.14, 0.32, 90, 'ember', true);
          w.events.pushOnce('forge_blast', ep.x, ep.y);
          w.releaseEnemyProjectile(i);
          continue;
        }
        if (mobile && d <= r + ep.radius && d >= r - 28) {
          // Walking Fortress rim deflects enemy shots.
          const nx = d > 0.001 ? (ep.x - x) / d : 1;
          const ny = d > 0.001 ? (ep.y - y) / d : 0;
          const spd = Math.hypot(ep.vx, ep.vy) || 260;
          ep.vx = nx * spd;
          ep.vy = ny * spd;
          ep.x = x + nx * (r + ep.radius + 6);
          ep.y = y + ny * (r + ep.radius + 6);
          w.spawnParticleBurst(ep.x, ep.y, ep.z, 5, gold, 60, 180, 1.5, 3.5, 0.1, 0.22, 90, 'spark', true);
          w.events.pushOnce('edge_reflect', ep.x, ep.y);
        }
      }
    }

    // Enemy rim interactions: burn on entry, Walking Fortress shove, Thunderdome one-way magnetic cage.
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      const ux = e.x - x;
      const uy = e.y - y;
      const d = Math.hypot(ux, uy);
      if (d <= r && !e.bastionInside && d > r - 45) {
        applyBurnStack(e, base * 0.18, 2);
        w.events.pushOnce('ignite', e.x, e.y);
        if (mobile && d > 0.001) {
          e.vx += (ux / d) * 340 * (1 - e.displacementResist);
          e.vy += (uy / d) * 340 * (1 - e.displacementResist);
        }
      }

      if (thunder && e.bastionInside) {
        const limit = Math.max(20, r - e.radius);
        if (d > limit && d > 0.001) {
          const nx = ux / d;
          const ny = uy / d;
          const outward = e.vx * nx + e.vy * ny;
          e.x = x + nx * limit;
          e.y = y + ny * limit;
          if ((outward > 165 || (e.maulFlight ?? 0) > 0) && e.wallSlamCooldown <= 0) {
            e.wallSlamCooldown = 0.26;
            const bounce = (280 + 115 * thunder) * (1 - e.displacementResist);
            e.vx = -nx * bounce;
            e.vy = -ny * bounce;
            this.hit(e, base * (0.55 + 0.4 * thunder), -nx, -ny, 0, 80, null);
            const siphon = w.getSkillRank('r_pas_2a');
            if (siphon) this.spawnSiphonSpark(w, e.x, e.y, siphon);
            w.spawnRingParticle(e.x, e.y, e.z + 16, 8, 48, gold, 0.2, true);
            w.events.pushOnce('wall_slam', e.x, e.y, e.z + 20);
          } else {
            e.vx -= nx * Math.max(0, outward);
            e.vy -= ny * Math.max(0, outward);
          }
        }
      } else {
        e.bastionInside = d <= r;
      }
    }

    this.pulse -= dt;
    if (this.pulse <= 0) {
      this.pulse = 1;
      w.events.pushOnce('forge_bastion', x, y);
    }

    this.bastion -= dt;
    if (this.bastion <= 0) {
      if (mobile) {
        this.performBastionCollapse(w);
      } else {
        w.events.pushOnce('forge_vent', x, y);
      }
    }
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

    if (this.bastion > 0) this.updateBastion(w, dt);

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
            this.handleCollision(w, e, other, e.vx / speed, e.vy / speed);
          }
          for (let j = 0; j < w.pillars.length; j++) {
            const pil = w.pillars[j]!;
            if (pil.destroyed || Math.hypot(pil.x - e.x, pil.y - e.y) > pil.radius + e.radius) continue;
            this.handleCollision(w, e, null, e.vx / speed, e.vy / speed, pil);
            e.vx *= -0.2;
            e.vy *= -0.2;
            break;
          }
          if (Math.abs(e.x) >= w.map.halfWidth - e.radius || Math.abs(e.y) >= w.map.halfHeight - e.radius) {
            this.handleCollision(w, e, null, e.vx / speed, e.vy / speed);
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
    this.updateFields(w, ctx, dt);
  }
}
