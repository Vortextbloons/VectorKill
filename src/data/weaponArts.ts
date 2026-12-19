import { applyBurnStack, applySlowEffect } from '../engine/combat/StatusEffectSystem';
import type { World } from '../engine/world/World';
import type { DamageSystem } from '../engine/combat/DamageSystem';
import type { WeaponSystem } from '../engine/combat/WeaponSystem';
import type { DamageRequest, Enemy, Projectile } from './types';

const ice = 0x67e8f9,
  rose = 0xfb7185,
  gold = 0xfbbf24,
  mint = 0x34d399,
  violet = 0xc084fc;
type FieldKind = 'cut' | 'anchor' | 'well' | 'clone' | 'beam' | 'lift';
function field() {
  return { kind: 'cut' as FieldKind, x: 0, y: 0, u: 0, v: 0, life: 0, power: 0, charge: 0, id: 0 };
}
type Field = ReturnType<typeof field>;
function near(x: number, y: number, a: number, b: number, c: number, d: number, r: number) {
  const dx = c - a,
    dy = d - b;
  const t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1)));
  return (x - a - t * dx) ** 2 + (y - b - t * dy) ** 2 <= r * r;
}
// Solve the two segment parameters by taking cross products.
function crossing(a: number, b: number, c: number, d: number, f: Field) {
  const x = f.u - f.x,
    y = f.v - f.y,
    k = (c - a) * y - (d - b) * x;
  if (Math.abs(k) < 0.001) return -1;
  const t = ((f.x - a) * y - (f.y - b) * x) / k,
    s = ((f.x - a) * (d - b) - (f.y - b) * (c - a)) / k;
  return t > 0 && t <= 1 && s >= 0 && s <= 1 ? t : -1;
}
export function linked(a: Field, b: Field) {
  return b.life > 0 && b.kind === 'anchor' && (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= 260 ** 2;
}
function alive(e: Enemy) {
  return e.state === 'alive' && e.spawnDelay <= 0;
}
function pulse(w: World, x: number, y: number, c: number, r = 38) {
  w.spawnRingParticle(x, y, 12, 4, r, c, 0.24, true);
  w.spawnParticleBurst(x, y, 15, 7, c, 55, 210, 1.4, 3.4, 0.12, 0.28, 105, 'spark', true);
  w.events.pushOnce(
    c === gold
      ? 'edge_reflect'
      : c === rose
        ? 'cross_cut'
        : c === mint
          ? 'spirit_string'
          : c === violet
            ? 'vacuum_pulse'
            : 'sky_lift',
    x,
    y,
    20,
  );
}

export class WeaponArts {
  readonly fields = Array.from({ length: 128 }, field);
  bank = 0;
  parried = false;
  private dashed = false;
  private still = 0;
  private lastX = Number.NaN;
  private lastY = 0;
  private lock = -1;
  private ramp = 0;
  private tick = 0;
  private readonly req: DamageRequest = {
    source: 'ability',
    target: null!,
    baseDamage: 0,
    dirX: 0,
    dirY: 0,
    fromPlayer: true,
    canCrit: false,
    applySourceModifiers: false,
    applyTargetModifiers: false,
    triggerOnHitHooks: false,
    triggerOnKillHooks: true,
    triggerPassiveHit: false,
    showDamageNumber: true,
    emitHitVfx: true,
    emitHitEvent: true,
  };
  private add(kind: FieldKind, x: number, y: number, life: number, power = 0) {
    let f = this.fields[0]!;
    for (const slot of this.fields) {
      if (slot.life <= 0) {
        f = slot;
        break;
      }
      if (slot.life < f.life) f = slot;
    }
    f.kind = kind;
    f.x = f.u = x;
    f.y = f.v = y;
    f.life = life;
    f.power = power;
    f.charge = f.id = 0;
    return f;
  }
  private strike(w: World, d: DamageSystem, e: Enemy, power: number, color: number, q?: Projectile) {
    const r = this.req;
    r.target = e;
    r.baseDamage = power;
    r.color = color;
    r.source = q ? 'projectile' : 'radial_burst';
    r.canCrit = r.applySourceModifiers = r.applyTargetModifiers = r.triggerOnHitHooks = r.triggerPassiveHit = !!q;
    r.critChance = q?.critChance ?? 0;
    r.critMultiplier = q?.critMultiplier ?? 1;
    r.dirX = q ? Math.cos(q.angle) : 0;
    r.dirY = q ? Math.sin(q.angle) : 0;
    return d.applyDamage(w, r, q ?? null).isCrit;
  }
  private clone(w: World) {
    const p = w.player;
    let count = 0,
      old: Field | undefined;
    for (const f of this.fields)
      if (f.life > 0 && f.kind === 'clone') {
        count++;
        if (!old || old.life > f.life) old = f;
      }
    if (count >= 2 && old) old.life = 0;
    const clone = this.add('clone', p.x, p.y, 6);
    clone.u = p.facingX;
    clone.v = p.facingY;
    pulse(w, p.x, p.y, violet, 62);
    w.events.pushOnce('echo_forming', p.x, p.y, 24);
  }
  vault(w: World) {
    if (w.getMutationStacks('echo_archer')) this.clone(w);
  }
  private snap(w: World, d: DamageSystem, e: Enemy) {
    const power = e.ink * 1.8;
    e.ink = 0;
    pulse(w, e.x, e.y, rose, 58);
    w.spawnSlashLine(e.x, e.y, e.z + 24, -0.85, 68, rose, 0.21);
    this.strike(w, d, e, power, rose);
  }
  cast(w: World, d: DamageSystem, slot: number) {
    if (slot !== 1 || !w.getMutationStacks('ink_brand')) return;
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (alive(e) && e.ink) this.snap(w, d, e);
    }
    w.addShake(3, 0, -1);
  }
  onDamage(w: World, q: Projectile, e: Enemy, amount: number) {
    if (q.kind !== 'slash' || q.isAbility) return amount;
    if (w.getMutationStacks('sky_juggler') && (q.uppercut || e.z > 3)) {
      if (e.z > 3) e.airHits++;
      e.launched = true;
      e.vz = Math.max(340, e.vz);
      pulse(w, e.x, e.y, ice);
    }
    if (!w.getMutationStacks('ink_brand')) return amount;
    e.ink += amount;
    return Math.max(1, Math.round(amount * 0.35));
  }
  target(w: World, x: number, y: number, range: number) {
    let best: Enemy | null = null;
    if (w.getMutationStacks('sky_juggler')) {
      for (let i = 0; i < w.activeEnemyCount; i++) {
        const e = w.enemies[i]!,
          r = Math.hypot(x - e.x, y - e.y);
        if (alive(e) && e.z > 3 && r < range) {
          best = e;
          range = r;
        }
      }
    }
    return best ?? w.spatialHash.queryNearest(x, y, range);
  }
  fire(w: World, weapons: WeaponSystem, q: Projectile) {
    const p = w.player;
    if (q.kind === 'slash' && !q.isAbility) {
      q.uppercut = !!w.getMutationStacks('sky_juggler') && p.attackCounter % 2 === 0;
      if (q.uppercut) {
        q.color = ice;
        w.events.pushOnce('sky_lift', q.x, q.y, 20);
      }
      if (w.getMutationStacks('sky_juggler')) {
        const target = this.target(w, p.x, p.y, w.computedWeaponStats.range);
        if (target && target.z > 3) q.z = target.z + 20;
      }
      if (w.getMutationStacks('orbiting_edge')) {
        q.orbitActive = true;
        q.pierceLeft = 999;
        q.maxLife = q.life =
          Math.max(0, (w.computedWeaponStats.range - Math.hypot(q.x - q.startX, q.y - q.startY)) / q.speed) + 1.5;
        q.color = ice;
      }
      if (w.getMutationStacks('pinball_edge')) {
        q.bounces = 3;
        q.maxLife = q.life = 9;
        q.color = gold;
      }
    }
    if (q.kind !== 'arrow') return;
    if (!q.isEcho && !q.isChargedShot && w.getMutationStacks('gravity_well')) {
      q.speed *= 0.6;
      q.vx *= 0.6;
      q.vy *= 0.6;
    }
    if (!q.isEcho && w.getMutationStacks('echo_archer')) {
      for (const f of this.fields)
        if (f.life > 0 && f.kind === 'clone') {
          const e = this.target(w, p.x, p.y, w.computedWeaponStats.range);
          const a = e ? Math.atan2(e.y - f.y, e.x - f.x) : q.angle;
          f.u = Math.cos(a);
          f.v = Math.sin(a);
          const copy = weapons.fireWeaponProjectile(w, f.x, f.y, q.z, a, q.swingIndex, true, q.isAbility);
          if (!copy) break;
          copy.damage = q.damage * 0.45;
          copy.isChargedShot = q.isChargedShot;
          copy.chargeBlastRadius = q.chargeBlastRadius;
          copy.radius = q.radius;
          copy.scale = q.scale;
          copy.pierceLeft = q.pierceLeft;
          copy.color = violet;
          copy.speed = q.speed;
          copy.vx = Math.cos(a) * q.speed;
          copy.vy = Math.sin(a) * q.speed;
          copy.life = copy.maxLife = q.maxLife;
          copy.critChance = q.critChance;
          copy.critMultiplier = q.critMultiplier;
        }
    }
  }
  private web(w: World, d: DamageSystem, a: Field, b: Field) {
    const charged = a.charge > 0 || b.charge > 0;
    if (charged) a.charge = b.charge = Math.max(a.charge, b.charge);
    const count = w.spatialHash.queryRadius(
      (a.x + b.x) / 2,
      (a.y + b.y) / 2,
      Math.hypot(b.x - a.x, b.y - a.y) / 2 + 5,
      w.artsScratch,
    );
    for (let i = 0; i < count; i++) {
      const e = w.artsScratch[i]!;
      if (!alive(e) || e.webCd > 0 || !near(e.x, e.y, a.x, a.y, b.x, b.y, e.radius + 4)) continue;
      e.webCd = 0.32;
      applySlowEffect(e, 1, 0.45);
      this.strike(w, d, e, a.power * (charged ? 0.85 : 0.3), mint);
      w.events.pushOnce('lightning', e.x, e.y, 12);
    }
  }
  update(w: World, d: DamageSystem, weapons: WeaponSystem, dt: number) {
    const p = w.player,
      s = w.computedWeaponStats,
      dash = p.dashTimer > 0,
      moving = dash || Math.hypot(p.vx, p.vy) > 40;

    if (!Number.isFinite(this.lastX)) {
      this.lastX = p.x;
      this.lastY = p.y;
    }
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (!alive(e)) continue;
      if (e.webCd > 0) e.webCd -= dt;
      if (e.wireCd > 0) e.wireCd -= dt;
      if (e.ink && (dash || this.dashed) && near(e.x, e.y, this.lastX, this.lastY, p.x, p.y, e.radius + 26))
        this.snap(w, d, e);
      if (e.launched && e.z <= 0 && e.vz <= 0) {
        const r = 82 * (1 + e.airHits * 0.4);
        e.launched = false;
        e.airHits = 0;
        d.dealRadialBurst(w, e.x, e.y, r, s.damage, ice, -1, 160, 0);
        w.events.pushOnce('skybreaker_slam', e.x, e.y, 0);
        w.addShake(3, 0, 1);
      }
    }
    for (let i = 0; i < this.fields.length; i++) {
      const f = this.fields[i]!;
      if (f.life <= 0) continue;
      if (f.kind === 'beam') {
        f.life = 0;
        continue;
      }
      f.life -= dt;
      if (f.life <= 0) continue;
      f.charge = Math.max(0, f.charge - dt);
      if (f.kind === 'anchor') {
        for (let j = 0; j < i; j++) {
          const b = this.fields[j]!;
          if (linked(f, b)) this.web(w, d, f, b);
        }
      }
      if (f.kind === 'well') {
        for (let j = 0; j < w.activeEnemyCount; j++) {
          const e = w.enemies[j]!,
            x = f.x - e.x,
            y = f.y - e.y,
            r = Math.hypot(x, y);
          if (!alive(e) || r > 172 || r < 6) continue;
          const k = Math.min(1, (dt * 270) / r);
          e.x += x * k;
          e.y += y * k;
        }
      }
    }
    if (w.getMutationStacks('echo_archer')) {
      if (moving) this.still = 0;
      else if (this.still < 1.2) {
        this.still += dt;
        if (this.still >= 1.2) this.clone(w);
      }
    }
    const release = this.bank && (!moving || this.parried || (this.dashed && !dash));
    this.parried = false;
    this.dashed = dash;
    this.lastX = p.x;
    this.lastY = p.y;
    if (w.getMutationStacks('parry_bank')) {
      if (release) {
        const e = this.target(w, p.x, p.y, s.range),
          a = e ? Math.atan2(e.y - p.y, e.x - p.x) : p.facingAngle;
        p.attackCounter++;
        p.attackPoseAngle = a;
        p.attackPoseTimer = 0.24;
        for (let i = 0; i < this.bank; i++) {
          const shot = weapons.fireWeaponProjectile(w, p.x, p.y, 26, a + (i - (this.bank - 1) / 2) * 0.34, i);
          if (shot && w.skillMechanics.storedKinetic && p.kineticCritReady) {
            p.kineticCritReady = false;
            shot.damage *= 1.5;
            shot.critChance = 1;
            shot.color = gold;
          }
        }
        this.bank = 0;
        p.weaponCooldownTimer = s.cooldown;
        pulse(w, p.x, p.y, gold, 90);
        w.addShake(4, Math.cos(a), Math.sin(a));
        return true;
      }
      if (moving) {
        p.weaponCooldownTimer -= dt;
        if (p.weaponCooldownTimer <= 0 && this.bank < 6) {
          this.bank++;
          p.weaponCooldownTimer = s.cooldown;
          w.events.push('charge_tick', p.x, p.y, 22, 0, 0, this.bank / 6, gold);
        }
        return true;
      }
    }
    if (w.getMutationStacks('prism_beam')) {
      if (p.chargeTimer <= 0) this.beam(w, d, weapons, dt);
      else {
        this.lock = -1;
        this.tick = this.ramp = 0;
      }
      return true;
    }
    return false;
  }
  private beam(w: World, d: DamageSystem, weapons: WeaponSystem, dt: number) {
    const p = w.player,
      s = w.computedWeaponStats,
      e = this.target(w, p.x, p.y, s.range);
    if (!e) {
      this.lock = -1;
      this.ramp = this.tick = 0;
      return;
    }
    if (e.id !== this.lock) {
      this.lock = e.id;
      this.ramp = 0;
    }
    this.ramp = w.skillMechanics.tetherPin ? 1 : Math.min(1, this.ramp + dt / 1.4);
    const a = Math.atan2(e.y - p.y, e.x - p.x),
      full = p.momentum >= 0.99 || p.passiveOverdriveTimer > 0;
    p.facingAngle = p.attackPoseAngle = a;
    p.facingX = Math.cos(a);
    p.facingY = Math.sin(a);
    p.attackPoseTimer = 0.1;
    this.tick -= dt;
    const hit = this.tick <= 0;
    if (hit) {
      this.tick = Math.max(0.045, s.cooldown * (0.25 - 0.15 * this.ramp));
      p.attackCounter++;
    }
    for (let i = -1; i < this.fields.length; i++) {
      const f = i < 0 ? null : this.fields[i]!;
      if (f && (f.kind !== 'clone' || f.life <= 0)) continue;
      const x = f ? f.x : p.x,
        y = f ? f.y : p.y,
        angle = Math.atan2(e.y - y, e.x - x);
      if (f) {
        f.u = Math.cos(angle);
        f.v = Math.sin(angle);
      }
      const ray = this.add('beam', x, y, dt, this.ramp);
      ray.u = full ? x + Math.cos(angle) * s.range : e.x;
      ray.v = full ? y + Math.sin(angle) * s.range : e.y;
      ray.charge = full ? 1 : 0;
      if (!hit) continue;
      const idx = w.activeProjectileCount;
      const q = weapons.fireWeaponProjectile(w, x, y, 24, angle, 0, true, false, undefined, true);
      if (!q) continue;
      q.damage = s.damage * (f ? 0.12 : 0.27);
      q.color = ice;
      for (let j = 0; j < w.activeEnemyCount; j++) {
        const t = w.enemies[j]!;
        if (!alive(t) || (t !== e && (!full || !near(t.x, t.y, x, y, ray.u, ray.v, t.radius + 3)))) continue;
        q.x = t.x;
        q.y = t.y;
        if (this.strike(w, d, t, q.damage, ice, q) && full) {
          let best: Enemy | undefined,
            r = 260;
          for (let k = 0; k < w.activeEnemyCount; k++) {
            const b = w.enemies[k]!,
              dist = Math.hypot(b.x - t.x, b.y - t.y);
            if (b !== t && alive(b) && dist < r) {
              best = b;
              r = dist;
            }
          }
          if (best) {
            w.spawnLightningBolt(t.x, t.y, 24, best.x, best.y, 24, mint, 0.15);
            this.strike(w, d, best, q.damage * 0.7, mint);
          }
        }
      }
      d.clearSwing(q.id);
      w.releaseProjectile(idx);
      w.events.push('prism_tick', x, y, 24, 0, 0, this.ramp, ice);
    }
  }
  private bounce(w: World, q: Projectile, nx: number, ny: number) {
    const dot = q.vx * nx + q.vy * ny;
    if (dot >= 0) return;
    if (!q.bounces) {
      q.life = 0;
      return;
    }
    for (const f of this.fields) if (f.kind === 'cut' && f.id === q.id) f.id = -1;
    q.bounces--;
    q.hitCount = 0;
    q.vx = (q.vx - 2 * dot * nx) * 1.25;
    q.vy = (q.vy - 2 * dot * ny) * 1.25;
    q.angle = Math.atan2(q.vy, q.vx);
    q.speed *= 1.25;
    q.scale *= 1.25;
    q.radius *= 1.25;
    q.life = q.maxLife;
    pulse(w, q.x, q.y, gold, 55);
  }
  private shatter(w: World, q: Projectile, weapons: WeaponSystem) {
    for (let i = -3; i <= 3; i++) {
      const n = w.activeProjectileCount;
      weapons.spawnSplitChild(w, q, i * 0.19, 0.52);
      if (n === w.activeProjectileCount) break;
      const child = w.projectiles[n]!;
      child.emberMode = q.emberMode || !!q.body?.burnTimer;
      child.bindingMode = q.bindingMode || !!q.body?.slowTimer;
      child.color = rose;
      child.life = child.maxLife = 0.28;
      child.pierceLeft = 1;
    }
    if (q.body) {
      q.body.deathTimer = 0.12;
      q.body.deathKind = 'shatter';
    }
    q.body = null;
    q.life = 0;
    pulse(w, q.x, q.y, rose, 70);
    w.addShake(3, Math.cos(q.angle), Math.sin(q.angle));
  }
  pillar(w: World, q: Projectile, nx: number, ny: number, weapons: WeaponSystem) {
    if (q.body) this.shatter(w, q, weapons);
    else if (q.bounces >= 0) this.bounce(w, q, nx, ny);
    else if (q.kind === 'arrow' && !q.isChargedShot && w.getMutationStacks('spirit_loom')) q.life = 0;
  }
  private rain(w: World, q: Projectile) {
    const sa = w.acquireSkyArrow();
    if (!sa) return;
    this.add('lift', q.x, q.y, 0.16);
    let x = q.x,
      y = q.y,
      max = 0;
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (!alive(e) || Math.hypot(q.x - e.x, q.y - e.y) > 290) continue;
      const count = w.spatialHash.queryRadius(e.x, e.y, 76, w.artsScratch);
      if (count > max) {
        max = count;
        x = e.x;
        y = e.y;
      }
    }
    sa.x = x;
    sa.y = y;
    sa.z = 460;
    sa.vz = -460 / 0.4;
    sa.delay = 0.15;
    sa.radius = 76;
    sa.damage = q.damage;
    sa.critChance = q.critChance;
    sa.critMultiplier = q.critMultiplier;
    sa.isFinal = false;
    sa.color = ice;
    sa.slowDuration = w.player.abilities[1].params.starfallSlowDuration;
    sa.burnDuration = w.skillMechanics.cinderCadence ? 3.5 : 0;
    sa.implodePull = false;

    pulse(w, q.x, q.y, ice);
  }
  impact(w: World, q: Projectile, e: Enemy, weapons: WeaponSystem) {
    if (q.kind !== 'arrow' || q.isChargedShot || q.homing) return false;
    if (q.isSplitChild) {
      if (q.emberMode) applyBurnStack(e, q.damage * 0.35, 2);
      if (q.bindingMode) applySlowEffect(e, 1.5);
      return false;
    }
    if (q.body) {
      this.shatter(w, q, weapons);
      return true;
    }
    const well = w.getMutationStacks('gravity_well'),
      sky = w.getMutationStacks('sky_ricochet');
    if (well) {
      this.add('well', q.x, q.y, 2);
      pulse(w, q.x, q.y, violet, 172);
    }
    if (sky) this.rain(w, q);
    if (!alive(e) && w.getMutationStacks('skewer_volley')) {
      q.body = e;
      e.deathKind = 'launch';
      q.life = Math.max(q.life, 0.55);
      q.pierceLeft = 2;
      q.ricochetLeft = 0;
      e.deathTimer = e.deathMaxTime = q.life + 0.15;
      pulse(w, q.x, q.y, rose);
      return false;
    }
    if (well || sky) q.pierceLeft = 0;
    return !!(well || sky);
  }
  expire(w: World, q: Projectile) {
    if (q.body) {
      q.body.deathTimer = 0.22;
      q.body = null;
    }
    if (q.kind === 'arrow' && !q.isChargedShot && !q.homing && w.getMutationStacks('spirit_loom')) {
      const x = Math.max(-w.map.halfWidth, Math.min(w.map.halfWidth, q.x)),
        y = Math.max(-w.map.halfHeight, Math.min(w.map.halfHeight, q.y));
      this.add('anchor', x, y, 4, q.damage);
      pulse(w, x, y, mint, 24);
    }
  }
  private cut(w: World, d: DamageSystem, q: Projectile, x: number, y: number) {
    let line: Field | undefined;
    for (const f of this.fields)
      if (f.kind === 'cut' && f.id === q.id && f.life > 0) {
        line = f;
        break;
      }
    if (!line) {
      line = this.add('cut', x, y, 3);
      line.id = q.id;
    }
    line.u = q.x;
    line.v = q.y;
    line.life = 3;
    for (const f of this.fields) {
      if (f.kind !== 'cut' || f.life <= 0 || f === line) continue;
      const t = crossing(x, y, q.x, q.y, f);
      if (t < 0) continue;
      const a = x + t * (q.x - x),
        b = y + t * (q.y - y);
      w.spawnSlashLine(a, b, 10, 0.78, 105, rose, 0.28);
      w.spawnSlashLine(a, b, 10, -0.78, 105, 0xffedd5, 0.28);
      d.dealRadialBurst(w, a, b, 94, q.damage * 1.4, rose, -1, 185, 160);
      w.events.pushOnce('cross_cut', a, b, 10);
      w.addShake(3, 0, -1);
    }
    if (q.bounces >= 0 && q.life === q.maxLife) line.id = -1;
  }
  travel(w: World, d: DamageSystem, q: Projectile, dt: number, x: number, y: number) {
    const p = w.player;
    if (q.body) {
      const e = q.body;
      e.x = q.x;
      e.y = q.y;
      e.z = q.z;
      e.vx = e.vy = e.vz = 0;
      e.deathTimer = e.deathMaxTime;
    }
    if (q.uppercut && !q.orbitActive && q.bounces < 0) q.z += dt * 145;
    if (q.kind === 'arrow') {
      if (q.homing || (!w.getMutationStacks('gravity_well') && !q.isChargedShot)) return;
      for (const f of this.fields) {
        if (f.life <= 0) continue;
        if (f.kind === 'well' && !q.isChargedShot) {
          const dx = f.x - q.x,
            dy = f.y - q.y,
            r = Math.hypot(dx, dy);
          if (r < 210 && r > 5) {
            const turn = Math.atan2(q.vx * dy - q.vy * dx, q.vx * dx + q.vy * dy);
            q.angle += turn * Math.min(1, dt * 8);
            q.vx = Math.cos(q.angle) * q.speed;
            q.vy = Math.sin(q.angle) * q.speed;
          }
        }
        if (f.kind === 'anchor' && q.isChargedShot && f.charge <= 0) {
          for (const b of this.fields) {
            if (!linked(f, b) || b === f) continue;
            const edge = this.edge;
            edge.x = f.x;
            edge.y = f.y;
            edge.u = b.x;
            edge.v = b.y;
            if (crossing(x, y, q.x, q.y, edge) < 0) continue;
            f.charge = 4;
            // Flood only the connected component, including branches behind the lance.
            let more = true;
            while (more) {
              more = false;
              for (const a of this.fields)
                if (a.kind === 'anchor' && a.life > 0 && a.charge > 0) {
                  for (const n of this.fields)
                    if (linked(a, n) && n.charge <= 0) {
                      n.charge = 4;
                      more = true;
                      w.spawnLightningBolt(a.x, a.y, 8, n.x, n.y, 8, ice, 0.22);
                    }
                }
            }
            pulse(w, q.x, q.y, mint, 80);
            break;
          }
        }
      }
      return;
    }
    if (q.bounces >= 0) {
      const a = w.map.halfWidth,
        b = w.map.halfHeight;
      if (Math.abs(q.x) >= a) {
        q.x = Math.sign(q.x) * a;
        this.bounce(w, q, -Math.sign(q.x), 0);
      }
      if (Math.abs(q.y) >= b) {
        q.y = Math.sign(q.y) * b;
        this.bounce(w, q, 0, -Math.sign(q.y));
      }
      if (p.dashTimer > 0 && near(p.x, p.y, x, y, q.x, q.y, q.radius + 18) && !q.refreshed) {
        q.refreshed = true;
        q.bounces = 3;
        q.critChance = 1;
        q.color = 0xfff7bf;
        pulse(w, q.x, q.y, gold, 88);
      }
      if (p.dashTimer <= 0) q.refreshed = false;
    }
    if (!q.isAbility && w.getMutationStacks('cross_cut_loom') && (!q.orbitActive || q.life > 1.5))
      this.cut(w, d, q, x, y);
    if (q.orbitActive && q.life <= 1.5) {
      if (q.speed > 0) {
        // Remove the last frame's overshoot before anchoring the wire.
        q.x -= q.vx * (1.5 - q.life);
        q.y -= q.vy * (1.5 - q.life);
        q.orbitAngle = Math.atan2(q.y - p.y, q.x - p.x);
        q.orbitRadius = Math.hypot(q.x - p.x, q.y - p.y);
        q.speed = q.vx = q.vy = 0;
        pulse(w, q.x, q.y, ice, 60);
        w.events.pushOnce('wire_whip', q.x, q.y, 20);
      }
      q.angle += dt * 19;
      const spin = p.dashTimer > 0 ? 15 : Math.min(6, Math.hypot(p.vx, p.vy) * 0.022);
      if (p.dashTimer > 0) w.events.pushOnce('wire_whip', q.x, q.y, 20);
      q.orbitAngle += spin * dt;
      q.x = p.x + Math.cos(q.orbitAngle) * q.orbitRadius;
      q.y = p.y + Math.sin(q.orbitAngle) * q.orbitRadius;
      for (let i = 0; i < w.activeEnemyCount; i++) {
        const e = w.enemies[i]!;
        if (!alive(e) || e.wireCd > 0) continue;
        const width = e.radius + 5 + spin * dt * Math.hypot(p.x - e.x, p.y - e.y) * 0.5;
        if (near(e.x, e.y, p.x, p.y, q.x, q.y, width)) {
          e.wireCd = 0.23;
          this.strike(w, d, e, q.damage * 0.48, ice, q);
        }
      }
    }
  }
  private readonly edge = field();
}
