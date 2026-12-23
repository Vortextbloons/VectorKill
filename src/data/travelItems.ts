import { chestKillInterval } from './items';
import type { DamageSystem } from '../engine/combat/DamageSystem';
import { applyDamagePolicyInto, createDamageRequest } from '../engine/combat/DamagePolicies';
import type { Enemy, EnemyProjectile } from './types';
import type { World } from '../engine/world/World';

export const DOME_RADIUS = 185;
export const PAD_RADIUS = 45;

export class TravelItems {
  sips = 0;
  gems = 0;
  sipTime = 0;
  chime = 0;
  grazeCD = 0;
  decoy = 0;
  decoyCD = 0;
  strawX = 0;
  strawY = 0;
  phase = 0;
  padTime = 0;
  pads = Array.from({ length: 3 }, () => ({ x: 0, y: 0, life: 0, armed: false }));
  vacuum = 0;
  zoneCD = 0;
  crane = 0;
  craneX = 0;
  craneY = 0;
  catchCD = 0;
  dome = 0;
  bellX = 0;
  bellY = 0;
  chordTime = 0;
  biwaBlastPending = false;
  biwaBlastRadius = 0;
  biwaBlastDamage = 0;
  gourd = 0;
  lantern = 0;
  sash = 0;
  debt = 0;
  private readonly biwaReq = createDamageRequest('explosion', {
    source: 'radial_burst', target: null!, baseDamage: 0, dirX: 1, dirY: 0,
  });
  // Hits have 650 ms of immunity. Keep each installment on its own four-second clock.
  private installments = Array.from({ length: 12 }, () => ({ amount: 0, time: 0 }));

  private cue(w: World, x: number, y: number, color: number, pitch: number, radius = 50) {
    w.events.push('travel_item', x, y, 18, 0, 0, pitch, color);
    w.spawnRingParticle(x, y, 4, 8, radius, color, 0.38, true);
    w.spawnParticleBurst(x, y, 20, 10, color, 45, 160, 1.5, 4, 0.2, 0.52, 110, 'spark', true);
  }

  /** Stats derived from temporary travel-item states (e.g. Wind-Chime magnet surge). */
  stats(w: World): void {
    if (this.chime > 0) {
      w.player.magnetRadius += 60 + 20 * Math.max(0, w.getItemStacks('wind_chime') - 1);
    }
  }

  chestGoal(w: World) {
    const n = w.getItemStacks('wayfarers_lantern');
    const discount = n ? Math.min(30, 6 + 4 * n) : 0;
    return w.prevChestKills + Math.ceil((chestKillInterval(w.chestThresholdIndex) * (100 - discount)) / 100);
  }

  enterZone(w: World) {
    if (this.zoneCD > 0 || !w.getItemStacks('wayfarers_lantern')) return;
    this.zoneCD = 15;
    this.vacuum = 3;
    this.cue(w, w.player.x, w.player.y, 0xfbbf24, 660, 320);
  }

  collect(w: World) {
    this.erase(w, 1);
    if (w.getItemStacks('travelers_gourd') && this.sips < 3 && ++this.gems >= 15) {
      this.gems = 0;
      this.sips++;
      this.cue(w, w.player.x, w.player.y, 0x34d399, 880);
    }
  }

  erase(w: World, amount: number) {
    if (this.debt <= 0) return;
    const ratio = Math.max(0, 1 - amount / this.debt);
    for (let i = 0; i < this.installments.length; i++) this.installments[i]!.amount *= ratio;
    this.debt *= ratio;
    if (!this.debt) this.cue(w, w.player.x, w.player.y, 0xffb4bc, 740);
  }

  defer(w: World, damage: number) {
    const n = w.getItemStacks('red_ink_ledger');
    if (!n) return damage;
    for (let i = 0; i < this.installments.length; i++) {
      const bill = this.installments[i]!;
      if (bill.amount > 0) continue;
      bill.amount = damage * Math.min(0.75, (3 + n) / 10);
      bill.time = 4;
      this.debt += bill.amount;
      this.cue(w, w.player.x, w.player.y, 0xfb365d, 147);
      return damage - bill.amount;
    }
    return damage;
  }

  drain(w: World, dt: number) {
    if (!this.debt) return;
    this.debt = 0;
    for (let i = 0; i < this.installments.length; i++) {
      const bill = this.installments[i]!;
      if (!bill.amount) continue;
      const tick = bill.amount * Math.min(1, dt / bill.time);
      bill.amount -= tick;
      bill.time -= dt;
      this.debt += bill.amount;
      const before = w.player.hp;
      w.player.hp = Math.max(0, before - tick);
      w.recordPlayerDamage(before - w.player.hp);
    }
  }

  hurt(w: World, dx: number, dy: number, hp: boolean) {
    const p = w.player;
    if (hp && this.sips && p.hp > 0) {
      this.sips--;
      this.sipTime = 1.5;
      const healed = w.healPlayer(6 + 4 * w.getItemStacks('travelers_gourd'));
      w.acquireDamageNumber(p.x, p.y, 72, healed, false, false, true);
      this.cue(w, p.x, p.y, 0x34d399, 523);
      w.recomputeStats();
    }
    const n = w.getItemStacks('straw_decoy');
    if (!n || this.decoyCD > 0 || p.hp <= 0) return;
    this.decoy = 1.5 + 0.4 * (n - 1);
    this.decoyCD = Math.max(5, 12 - 1.5 * (n - 1));
    this.strawX = p.x;
    this.strawY = p.y;
    const a = Math.atan2(dy, dx);
    const bx = w.map.halfWidth - p.radius - 12,
      by = w.map.halfHeight - p.radius - 12;
    p.x = Math.max(-bx, Math.min(bx, p.x + 140 * Math.cos(a)));
    p.y = Math.max(-by, Math.min(by, p.y + 140 * Math.sin(a)));
    this.cue(w, this.strawX, this.strawY, 0xeab454, 196, 260);
    w.spawnRingParticle(p.x, p.y, 8, 50, 5, 0xffedac, 0.23, true);
  }

  taunts(e: Enemy) {
    return this.decoy > 0 && Math.hypot(e.x - this.strawX, e.y - this.strawY) <= 260;
  }

  graze(w: World, miss: number) {
    if (miss <= 0 || miss > 45 || this.grazeCD > 0) return;
    const n = w.getItemStacks('wind_chime');
    if (!n) return;
    this.grazeCD = 0.5;
    this.chime = 2 + 0.5 * (n - 1);
    this.cue(w, w.player.x, w.player.y, 0x67e8f9, 1318);
    w.recomputeStats();
  }

  cast(w: World, slot: number) {
    const n = w.getItemStacks('sanctuary_bell');
    if (!n || slot !== 1) return;
    for (let i = 0; i < w.activeEnemyProjectileCount; i++) w.enemyProjectiles[i]!.atBorder = false;
    this.bellX = w.player.x;
    this.bellY = w.player.y;
    this.dome = 4 + n;
    this.cue(w, this.bellX, this.bellY, 0xffdf83, 392, DOME_RADIUS);
  }

  inside(x: number, y: number) {
    return this.dome > 0 && Math.hypot(x - this.bellX, y - this.bellY) <= DOME_RADIUS;
  }

  intercept(w: World, shot: EnemyProjectile, dt: number) {
    if (this.crane && this.catchCD <= 0 && Math.hypot(shot.x - this.craneX, shot.y - this.craneY) < 185) {
      this.catchCD = Math.max(0.2, 1.8 - 0.25 * (this.crane - 1));
      this.cue(w, shot.x, shot.y, 0xfff5d5, 988);
      return 'catch';
    }
    if (this.dome > 0 && shot.atBorder) return 'freeze';
    if (
      this.dome > 0 &&
      !this.inside(shot.x, shot.y) &&
      this.inside(shot.x + shot.vx * dt, shot.y + shot.vy * dt)
    ) {
      shot.atBorder = true;
      w.spawnRingParticle(shot.x, shot.y, shot.z, 3, 24, 0xffdf83, 0.25, true);
      w.events.pushOnce('shutter_clear', shot.x, shot.y, shot.z);
      return 'freeze';
    }
    shot.atBorder = false;
    return 'pass';
  }

  collide(w: World, e: Enemy, other: Enemy, nx: number, ny: number) {
    if (!this.sash || e.impulseTime <= 0 || other.spawnDelay > 0) return;
    const approach = -(e.vx * nx + e.vy * ny);
    if (approach <= 0 && (e.vz <= 0 || e.stunTimer > 0)) return;
    const force = Math.max(approach, e.stunTimer > 0 ? 0 : e.vz);
    const transfer = Math.min(1400, force * (1 + 0.2 * this.sash));
    e.impulseTime = 0;
    other.impulseTime = 0.35;
    e.vx += nx * force * 1.45;
    e.vy += ny * force * 1.45;
    other.vx -= nx * transfer;
    other.vy -= ny * transfer;
    other.vz = Math.max(other.vz, Math.min(180, transfer * 0.35));
    e.stunTimer = Math.max(e.stunTimer, 0.6);
    other.stunTimer = Math.max(other.stunTimer, 0.6);
    this.cue(w, e.x, e.y, 0x2dd4bf, 294);
    w.addShake(2, nx, ny);
  }

  update(w: World, dt: number, moving: boolean) {
    const p = w.player;
    const refresh = (this.sipTime > 0 && this.sipTime <= dt) || (this.chime > 0 && this.chime <= dt);
    this.sipTime -= dt;
    this.chime -= dt;
    if (refresh) w.recomputeStats();
    this.grazeCD -= dt;
    this.decoyCD -= dt;
    this.decoy -= dt;
    this.phase -= dt;
    this.vacuum -= dt;
    this.zoneCD -= dt;
    this.catchCD -= dt;
    this.sash = w.getItemStacks('billiard_sash');
    if (this.inside(p.x, p.y)) w.healPlayer((2 + 2 * w.getItemStacks('sanctuary_bell')) * Math.min(dt, this.dome));
    this.dome -= dt;
    this.gourd = w.getItemStacks('travelers_gourd');
    this.lantern = w.getItemStacks('wayfarers_lantern');
    this.crane = w.getItemStacks('origami_crane');
    if (this.crane) {
      const bx = w.map.halfWidth - 12,
        by = w.map.halfHeight - 12;
      this.craneX = Math.max(-bx, Math.min(bx, p.x + 290 * Math.cos(w.elapsedSeconds * 2.2)));
      this.craneY = Math.max(-by, Math.min(by, p.y + 290 * Math.sin(w.elapsedSeconds * 2.2)));
      let nearest = 560;
      for (let i = 0; i < w.shrines.length; i++) {
        const s = w.shrines[i]!;
        const d = Math.hypot(s.x - p.x, s.y - p.y);
        if (s.cooldownLeft > 0 || d >= nearest) continue;
        nearest = d;
        this.craneX = s.x;
        this.craneY = s.y;
      }
    }
    const sandals = w.getItemStacks('cloud_step_sandals');
    if (sandals) {
      this.padTime += dt;
      for (let i = 0; i < this.pads.length; i++) {
        const pad = this.pads[i]!;
        pad.life -= dt;
        if (pad.life <= 0) {
          if (!moving || this.padTime < Math.max(2.5, 6 - 0.6 * (sandals - 1))) continue;
          this.padTime = 0;
          pad.x = p.x;
          pad.y = p.y;
          pad.life = 6;
          pad.armed = false;
          this.cue(w, p.x, p.y, 0x7dd3fc, 440);
        } else if (Math.hypot(p.x - pad.x, p.y - pad.y) > PAD_RADIUS) pad.armed = true;
        else if (pad.armed) {
          pad.armed = false;
          this.phase = 10;
          if (p.slipstreamTimer <= 0) p.slipstreamPower = 1.55;
          p.slipstreamTimer = Math.max(p.slipstreamTimer, 10);
          w.recomputeStats();
          this.cue(w, p.x, p.y, 0x38bdf8, 784);
        }
      }
    }
    const biwa = w.getItemStacks('zero_g_biwa');
    if (biwa && (this.chordTime += dt) >= Math.max(6, 12 - 1.5 * (biwa - 1))) {
      this.chordTime = 0;
      const biwaRadius = Math.min(480, 360 + 30 * (biwa - 1));
      this.biwaBlastPending = true;
      this.biwaBlastRadius = biwaRadius;
      this.biwaBlastDamage = Math.max(10, Math.round(w.computedWeaponStats.damage * (1.5 + 0.5 * (biwa - 1))));
      this.cue(w, p.x, p.y, 0xc4b5fd, 110, biwaRadius);
      w.addShake(5, 0, -1);
      for (let i = 0; i < w.activeEnemyCount; i++) {
        const e = w.enemies[i]!;
        if (e.state !== 'alive' || e.spawnDelay > 0 || Math.hypot(e.x - p.x, e.y - p.y) > biwaRadius) continue;
        for (let j = w.activeTelegraphCount - 1; j >= 0; j--) {
          if (w.telegraphs[j]!.casterId === e.id) w.releaseTelegraph(j);
        }
        e.floatTime = 2.5;
        e.aiPhase = 'chase';
        e.aiTimer = 0;
        w.spawnRingParticle(e.x, e.y, 2, 24, 5, 0xbbaaff, 0.46, true);
      }
    }
  }

  dischargeBiwa(w: World, damage: DamageSystem) {
    if (!this.biwaBlastPending) return;
    this.biwaBlastPending = false;
    const p = w.player;
    const r = this.biwaBlastRadius;
    const dmg = this.biwaBlastDamage;
    for (let i = 0; i < w.activeEnemyCount; i++) {
      const e = w.enemies[i]!;
      if (e.state !== 'alive' || e.spawnDelay > 0 || Math.hypot(e.x - p.x, e.y - p.y) > r) continue;
      damage.applyDamage(w, applyDamagePolicyInto(this.biwaReq, 'explosion', {
        source: 'radial_burst',
        target: e,
        baseDamage: dmg,
        dirX: e.x - p.x,
        dirY: e.y - p.y,
        knockbackXY: 80,
        knockbackZ: 0,
        color: 0xc4b5fd,
        procCoeff: 0.5,
      }));
    }
  }
}
