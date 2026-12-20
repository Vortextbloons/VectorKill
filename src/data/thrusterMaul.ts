import { BLOOD_OVERCHARGE_DMG_PER_STACK, BLOOD_OVERCHARGE_SIZE_PER_STACK } from './items';
import type { World } from '../engine/world/World';
import { damagePillar } from '../engine/PhysicsSystem';
import { applyBurnStack } from '../engine/combat/StatusEffectSystem';
import type { DamageRequest, DamageResult, Enemy, PillarState, Projectile } from './types';
import type {
  ForgeWeaponPort,
  WeaponBlockContext,
  WeaponCollisionContext,
  WeaponCombatPort,
  WeaponDamageContext,
  WeaponFireContext,
  WeaponUpdateContext,
} from './weaponBehavior';

const fire = 0xff791e;
const gold = 0xffda72;
type Kind = 'blast' | 'flame' | 'well' | 'scrap' | 'rocket' | 'hammer' | 'rain' | 'charge' | 'echo';

function field() {
  return {
    kind: 'blast' as Kind,
    x: 0,
    y: 0,
    life: 0,
    duration: 0,
    radius: 0,
    damage: 0,
    angle: 0,
    tick: 0,
    target: null as Enemy | null,
    id: -1,
  };
}

export class ThrusterMaul implements ForgeWeaponPort {
  readonly isForgeWeapon = true as const;
  readonly requiresTargetInRange = true;
  readonly defersAttackCommit = true;
  readonly previewSound = 'maul_perfect' as const;
  readonly fields = Array.from({ length: 128 }, field);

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
    knockbackXY: 0,
    knockbackZ: 0,
  };

  private combat: WeaponCombatPort | null = null;
  private windup = 0;
  private swingPower = 1;
  private swingSize = 1;
  get windingUp() { return this.windup > 0; }

  swingReach(w: World) {
    return this.reach(w) * this.swingSize;
  }

  swingHalfAngle(w: World, echo = false) {
    const n = w.player.attackCounter;
    if (!echo && ((w.hasSkill('r_wpn_key') && n % 5 === 0) ||
        (w.getMutationStacks('orbital_hammer') && n % 4 === 0))) return Math.PI;
    return w.weapon.projectile.arcWidth / 2 + w.getSkillRank('r_wpn_2b') * 0.18;
  }
  private angle = 0;
  private hot = false;
  private stored = 0;
  private overflow = 0;
  private streak = 0;
  private idle = 0;
  private step = 0;
  private cursor = 0;
  private ramId = 0;
  private carried = 0;
  private crash = false;
  private chain = false;
  private redirect = 0;
  private rockets = 0;
  private salvo = 0;
  private ramShield = 0;
  get bastionX() { return this.bx; }
  get bastionY() { return this.by; }
  get bastionRadius() { return this.radius; }
  get bastionTime() { return this.bastion; }
  private bx = 0;
  private by = 0;
  private radius = 0;
  private bastion = 0;
  private pulse = 0;
  private flak = 0;

  // ---- ForgeWeaponPort ----

  beginRam(w: World, chainEligible: boolean): { ramId: number; shield: number } {
    this.ramId++;
    this.carried = 0;
    this.crash = false;
    this.chain = chainEligible && this.redirect > 0;
    this.ramShield = this.chain ? 40 : 25;
    w.player.temporaryShield = this.ramShield;
    w.recomputeStats(true);
    return { ramId: this.ramId, shield: this.ramShield };
  }

  recordRamCarry(w: World, pressureGain: number): void {
    this.carried++;
    this.addPressure(w, pressureGain);
  }

  markRamCrash(): void {
    this.crash = true;
  }

  isRamCrashed(): boolean {
    return this.crash;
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

  consumeRamShield(): number {
    const shield = this.ramShield;
    this.ramShield = 0;
    return shield;
  }

  triggerRedirectWindow(): void {
    this.redirect = 2;
  }

  queueRockets(count: number): void {
    this.rockets = count;
    this.salvo = 0.24;
  }

  deployBastion(x: number, y: number, radius: number, duration: number): void {
    this.bx = x;
    this.by = y;
    this.radius = radius;
    this.bastion = duration;
    this.pulse = 0;
    this.flak = 0;
  }

  // ---- Core Maul mechanics ----

  private place(
    kind: Kind,
    x: number,
    y: number,
    life: number,
    radius: number,
    damage: number,
    angle = 0,
    target: Enemy | null = null,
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
    f.target = target;
    f.id = target?.id ?? -1;
  }

  addPressure(w: World, n: number): void {
    const p = w.player;
    if (this.hot || p.passiveOverdriveTimer > 0) return;
    p.momentum = Math.min(1, p.momentum + (n * (1 + w.getSkillRank('r_pas_1') * 0.08)) / 100);
    if (p.momentum < 0.999999) return;
    this.hot = true;
    p.momentum = 1;
    p.passiveOverdriveTimer = w.passiveParams.decayTime;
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
    if (this.hot) this.stored += damage;
    if (killed && enemy.z > 2) this.addPressure(w, 4);
  }

  onBlock({ world: w, amount, broken, dx, dy, dealRadialBurst }: WeaponBlockContext): void {
    const p = w.player;
    const base = w.computedWeaponStats.damage;
    this.ramShield = Math.max(0, this.ramShield - amount);
    if (this.hot) this.stored += amount;
    const valve = broken ? w.getSkillRank('r_pas_2b') : 0;
    if (valve) p.guardTimer = 3 * valve;
    this.addPressure(w, amount + 15 * valve);
    const reactive = w.getMutationStacks('reactive_armor');
    const shatter = broken ? w.getMutationStacks('shatterproof') : 0;
    const len = Math.hypot(dx, dy) || 1;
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
    return s.range * s.area * (this.hot ? 1.3 : w.player.momentum >= 0.25 ? 1.1 : 1);
  }

  onFire(ctx: WeaponFireContext): void {
    this.combat = ctx;
    const { world: w, angle } = ctx;
    this.angle = angle;
    const previewStacks = w.player.bloodOverchargeStacks;
    this.swingPower = 1 + BLOOD_OVERCHARGE_DMG_PER_STACK * previewStacks;
    this.swingSize = 1 + BLOOD_OVERCHARGE_SIZE_PER_STACK * previewStacks;
    this.windup = Math.min(0.14, w.computedWeaponStats.cooldown * 0.45);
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
    if (w.hasSkill('r_wpn_key') && (p.attackCounter + 1) % 5 === 0) p.vz = 130;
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
    const slam = !echo && w.hasSkill('r_wpn_key') && p.attackCounter % 5 === 0;
    const spin = !echo && p.attackCounter % 4 === 0 ? w.getMutationStacks('orbital_hammer') : 0;
    const wide = w.getSkillRank('r_wpn_2b');
    const half = this.swingHalfAngle(w, !!echo);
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
      const mult =
        (tip ? 1.5 + wide * 0.25 : 1) * (heavy ? 1 + 0.5 * bell + e.displacementResist * 0.5 : 1);
      if (flash && e.burnTimer > 0) this.place('blast', e.x, e.y, 0.06, 80, stats.damage * flash * 0.6);
      if (flash) applyBurnStack(e, stats.damage * 0.14 * flash, 3);
      if (charge) this.place('charge', e.x, e.y, 1.5, 84, stats.damage * charge * 0.75, 0, e);
      if (bell) e.stunTimer = Math.max(e.stunTimer, 0.85);
      this.hit(e, power * mult, u || dx * 0.001, v || dy * 0.001, push * (tip ? 2 : 1), stats.knockbackZ, q);
      if (this.result.killed) {
        e.deathTimer = e.deathMaxTime = Math.max(e.deathTimer, 0.55 + e.vz / 360);
      }
      e.maulFlight = 1.8;
      e.maulLastTarget = -1;
      e.maulChain = e.maulCooldown = e.maulHang = 0;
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
    for (let i = 0; i < w.pillars.length; i++) {
      const pil = w.pillars[i]!;
      if (pil.destroyed) continue;
      const u = pil.x - p.x;
      const v = pil.y - p.y;
      const d = Math.hypot(u, v);
      if (d > r + pil.radius || u * dx + v * dy < d * Math.cos(half)) continue;
      damagePillar(w, pil, slam ? pil.hp : power * 0.45, dx, dy);
      if (pil.destroyed) this.addPressure(w, 15);
    }
    if (count) {
      this.addPressure(w, Math.min(25, 3 * (count + tips)));
      this.repair(w, Math.min(10, count) * w.getMutationStacks('iron_harvest'));
      this.streak = Math.min(5, this.streak + 1);
      this.idle = stats.cooldown + 0.55;
      w.addHitStop(slam ? 0.085 : tips ? 0.06 : 0.035);
      w.addShake(slam ? 11 : tips ? 7 : 4, dx, dy);
      w.events.push(tips ? 'maul_perfect' : 'maul_hit', x, y, 22);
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
    if (this.hot) combat.dealRadialBurst(x, y, r * 0.65, stats.damage * 0.65, gold, -1, 230, 140);
    if (this.shotSpeed(p.x, p.y) < 1) this.place('blast', p.x, p.y, 0.18, r, stats.damage * 0.45);
    const seismic = w.getSkillRank('r_wpn_3');
    if (seismic && p.attackCounter % 3 === 0) this.place('blast', p.x, p.y, 0.07, r * 1.35, stats.damage * 0.4 * seismic);
    if (slam) {
      p.vz = -320;
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        w.spawnSlashLine(p.x + (Math.cos(a) * r) / 2, p.y + (Math.sin(a) * r) / 2, 2, a, r, gold, 0.5);
      }
      w.spawnDecal(p.x, p.y, r, 0x461908, 'scorch', 4, 0.6);
      this.place('blast', p.x, p.y, 0.38, r * 1.4, stats.damage * 1.5);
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
    if (
      !this.combat ||
      !e.maulFlight ||
      (e.maulCooldown ?? 0) > 0 ||
      (other && (other.id === e.maulLastTarget || other.spawnDelay > 0))
    ) {
      return;
    }
    const ball = w.getMutationStacks('wrecking_ball');
    const base = w.computedWeaponStats.damage;
    const damage = base * (1 + w.getSkillRank('r_wpn_2a') * 0.3);
    e.maulCooldown = ball ? 0.065 : 0.28;
    e.maulLastTarget = other?.id ?? -1;
    this.addPressure(w, 5);
    if (other) {
      if (this.hit(other, damage * (ball ? 0.35 + ball * 0.25 : 0.32), dx, dy, ball ? 425 : 165, 120)) {
        this.salvage(w, other);
      }
      if (ball >= 3 && (e.maulChain ?? 0) < 3 && !other.maulFlight) {
        other.maulFlight = 1;
        other.maulChain = (e.maulChain ?? 0) + 1;
        other.maulLastTarget = e.id;
      }
    } else {
      if (pillar) {
        if (!pillar.destroyed) damagePillar(w, pillar, damage, dx, dy);
        if (pillar.destroyed) this.addPressure(w, 15);
      }
      const demo = w.getMutationStacks('demolition_crew');
      if (demo) {
        this.place('blast', e.x, e.y, 0.05, 135, damage * demo);
        w.spawnParticleBurst(e.x, e.y, 28, 18, gold, 100, 320, 2, 6, 0.18, 0.5, 290, 'shard', true);
      }
    }
    if (e.state === 'alive' && this.hit(e, damage * (other ? 0.25 : 0.8), dx, dy, 0, 0)) this.salvage(w, e);
    w.events.pushOnce('maul_crash', e.x, e.y, e.z);
    w.spawnRingParticle(e.x, e.y, e.z + 15, 6, 53, gold, 0.18, true);
  }

  private salvage(w: World, e: Enemy): void {
    const recycling = w.getSkillRank('r_pas_2a');
    const scrap = w.getMutationStacks('scrap_collector');
    if (recycling) {
      this.repair(w, 5 * recycling);
      this.addPressure(w, 8 * recycling);
    }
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
        if (w.spatialHash.queryNearest(f.x, f.y, 32)) f.life = 0;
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
    const base = w.computedWeaponStats.damage;
    if (mobile) {
      this.bx = p.x;
      this.by = p.y;
    }
    const x = this.bx;
    const y = this.by;
    const r = this.radius;
    if (this.shotSpeed(p.x, p.y) < 1) this.repair(w, (8 + 3 * w.getSkillRank('r_ab2_1')) * dt);
    this.pulse -= dt;
    this.flak -= dt;
    const flak = w.getSkillRank('r_ab2_2b');
    if (flak && this.flak <= 0) {
      for (let i = 0; i < w.activeEnemyProjectileCount; i++) {
        const ep = w.enemyProjectiles[i]!;
        if (this.shotSpeed(ep.x, ep.y) >= 1) continue;
        this.place('blast', ep.x, ep.y, 0.035, 95, base * 0.7);
        w.releaseEnemyProjectile(i);
        this.flak = 0.4 / flak;
        break;
      }
    }
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d <= r && !e.bastionInside && d > r - 45) {
        applyBurnStack(e, base * 0.18, 2);
        w.events.pushOnce('ignite', e.x, e.y);
        if (mobile) {
          e.vx += ((e.x - x) / d) * 310 * (1 - e.displacementResist);
          e.vy += ((e.y - y) / d) * 310 * (1 - e.displacementResist);
        }
      }
      e.bastionInside = d <= r;
    }
    if (this.pulse <= 0) {
      this.pulse = 1;
      const magnet = w.getSkillRank('r_ab2_2a');
      const hammer = w.getSkillRank('r_ab2_3');
      if (magnet) this.pull(w, x, y, r * 1.15, 290 * magnet);
      const target = hammer && w.spatialHash.queryNearest(x, y, r);
      if (target) this.place('hammer', target.x, target.y, 0.32, 90, base * 0.65 * hammer);
      w.events.pushOnce('forge_bastion', x, y);
    }
    this.bastion -= dt;
    if (this.bastion <= 0) {
      if (mobile) {
        this.pull(w, x, y, r * 1.2, 680);
        this.place('blast', x, y, 0.23, r, base * 2);
      }
      w.events.pushOnce('forge_vent', x, y);
    }
  }

  onUpdate(ctx: WeaponUpdateContext): void {
    this.combat = ctx;
    const { world: w, dt } = ctx;
    const p = w.player;
    const base = w.computedWeaponStats.damage;
    this.redirect -= dt;
    p.guardTimer = Math.max(0, p.guardTimer - dt);
    this.idle -= dt;
    if (this.idle <= 0) this.streak = 0;
    if (!this.hot && p.momentum >= 1) this.addPressure(w, 0);
    if (this.hot && p.passiveOverdriveTimer <= 0) {
      p.momentum = 0;
      if (w.hasSkill('r_pas_key')) {
        const kills = w.kills;
        ctx.dealRadialBurst(
          p.x,
          p.y,
          285,
          base * 1.5 + Math.min(base * 6, this.stored * 0.1),
          gold,
          -1,
          600,
          270,
        );
        this.place('flame', p.x, p.y, 3, 225, base * 0.35);
        this.repair(w, 3 * (w.kills - kills));
        w.addShake(12, 0, 1);
        w.events.pushOnce('maul_crash', p.x, p.y);
      }
      this.stored = 0;
      this.hot = false;
      w.recomputeStats();
      w.events.pushOnce('forge_vent', p.x, p.y);
      w.spawnParticleBurst(p.x, p.y, 32, 18, 0xd2e3ed, 40, 170, 3, 7, 0.25, 0.55, -160, 'ember', true);
    }
    if (p.shieldDelayTimer <= 0 && p.shieldHp >= p.shieldMax && w.getMutationStacks('pressure_vessel')) {
      this.repair(w, p.shieldMax * (this.hot || p.momentum >= 0.5 ? 0.32 : 0.18) * dt);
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
    if (this.rockets && (this.salvo -= dt) <= 0) {
      this.rockets--;
      this.salvo = 0.065;
      const e = w.spatialHash.queryNearest(p.x, p.y, 420);
      this.place(
        'rocket',
        p.x,
        p.y,
        0.62,
        76,
        base * 0.6,
        e ? Math.atan2(e.y - p.y, e.x - p.x) : p.facingAngle,
      );
      w.events.pushOnce('maul_ignite', p.x, p.y);
    }
    if (this.bastion > 0) this.updateBastion(w, dt);
    if (p.dashTimer > 0) {
      this.windup = 0;
      this.swingPower = 1;
      this.swingSize = 1;
    }
    if (this.windup > 0 && (this.windup -= dt) <= 0) this.swing(w, ctx, this.angle);
    const meteor = w.getMutationStacks('meteor_driver');
    const hang = w.getMutationStacks('hangfire');
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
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
        this.place('blast', e.x, e.y, 0.025, meteor ? 110 : 55, base * (0.16 + meteor * 0.6));
        if (meteor) w.spawnDecal(e.x, e.y, 60, 0x411c09, 'scorch', 3, 0.5);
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
