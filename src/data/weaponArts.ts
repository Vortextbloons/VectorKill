import { createDamageRequest } from '../engine/combat/DamagePolicies';
import { SOURCE_PROC_COEFF } from './procScaling';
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
type FieldKind = 'anchor' | 'well' | 'clone';
function field() {
  return { kind: 'anchor' as FieldKind, x: 0, y: 0, u: 0, v: 0, life: 0, maxLife: 0, power: 0, charge: 0, id: 0 };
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
export function linked(a: Field, b: Field, range = 260) {
  return b.life > 0 && b.kind === 'anchor' && (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= range ** 2;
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

const FIELD_COUNT = 128;
const ENEMY_GRID_COLS = 64;
const ENEMY_GRID_CELL = 128;
const ENEMY_GRID_ORIGIN = -4096;
const ENEMY_GRID_CELLS = ENEMY_GRID_COLS * ENEMY_GRID_COLS;
const FIELD_GRID_COLS = 16;
const FIELD_GRID_CELL = 512;
const FIELD_GRID_ORIGIN = -4096;
const FIELD_GRID_CELLS = FIELD_GRID_COLS * FIELD_GRID_COLS;
const INITIAL_ENEMY_GRID_CAPACITY = 512;
const FIELD_GRID_WORDS = FIELD_COUNT >> 5;

export class WeaponArts {
  readonly fields = Array.from({ length: FIELD_COUNT }, field);
  // Spirit Loom cap: attack ids that already anchored an arrow (fixed ring; a fresh WeaponArts is made per run).
  private readonly loomClaimedAttacks = new Int32Array(32).fill(-1);
  private loomClaimedCursor = 0;

  // Geometry snapshot + spatial index for active wells and cached active-anchor adjacency.
  private readonly snapKind = new Uint8Array(FIELD_COUNT);
  private readonly snapActive = new Uint8Array(FIELD_COUNT);
  private readonly snapX = new Float64Array(FIELD_COUNT);
  private readonly snapY = new Float64Array(FIELD_COUNT);
  private readonly fieldGrid = new Uint32Array(FIELD_GRID_CELLS * FIELD_GRID_WORDS);
  private readonly activeAnchors = new Uint32Array(FIELD_GRID_WORDS);
  private readonly anchorAdj = new Uint32Array(FIELD_COUNT * FIELD_GRID_WORDS);
  private adjRangeSq = -1;
  private adjDirty = true;

  // Gravity Well pull grid: linked buckets in 2D cells, updated as enemies are displaced.
  private readonly enemyGridHead = new Int32Array(ENEMY_GRID_CELLS).fill(-1);
  private enemyGridPrev = new Int32Array(INITIAL_ENEMY_GRID_CAPACITY);
  private enemyGridNext = new Int32Array(INITIAL_ENEMY_GRID_CAPACITY);
  private enemyGridCell = new Int32Array(INITIAL_ENEMY_GRID_CAPACITY);
  private enemyCollect = new Int32Array(INITIAL_ENEMY_GRID_CAPACITY);
  private enemyGridCapacity = INITIAL_ENEMY_GRID_CAPACITY;
  private enemyGridCount = 0;
  private enemyGridReady = false;

  private dashed = false;
  private still = 0;
  private lastX = Number.NaN;
  private lastY = 0;
  private readonly req: DamageRequest = createDamageRequest('secondaryEffect', {
    source: 'ability',
    target: null!,
    baseDamage: 0,
    dirX: 0,
    dirY: 0,
    emitHitVfx: true,
    emitHitEvent: true,
  });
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
    f.maxLife = life;
    f.life = life;
    f.power = power;
    f.charge = f.id = 0;
    return f;
  }
  private strike(w: World, d: DamageSystem, e: Enemy, power: number, color: number, q?: Projectile, ownCoeff?: number) {
    const r = this.req;
    r.target = e;
    r.baseDamage = power;
    r.color = color;
    r.source = q ? 'projectile' : 'radial_burst';
    r.procCoeff = q ? q.procCoeff : ownCoeff ?? SOURCE_PROC_COEFF.radial_burst;
    r.inheritedCritTier = undefined;
    r.canCrit = r.applySourceModifiers = r.applyTargetModifiers = r.triggerOnHitHooks = r.triggerPassiveHit = !!q;
    r.critChance = q?.critChance ?? 0;
    r.critMultiplier = q?.critMultiplier ?? 1;
    r.dirX = q ? Math.cos(q.angle) : 0;
    r.dirY = q ? Math.sin(q.angle) : 0;
    return d.applyDamage(w, r, q ?? null).isCrit;
  }
  private clone(w: World, stacks = w.getMutationStacks('echo_archer')) {
    const p = w.player;
    let count = 0,
      old: Field | undefined;
    for (const f of this.fields)
      if (f.life > 0 && f.kind === 'clone') {
        count++;
        if (!old || old.life > f.life) old = f;
      }
    const cap = stacks >= 4 ? 3 : 2;
    if (count >= cap && old) old.life = 0;
    const clone = this.add('clone', p.x, p.y, Math.min(9, 6 + (stacks - 1) * 0.5));
    clone.u = p.facingX;
    clone.v = p.facingY;
    pulse(w, p.x, p.y, violet, 62);
    w.events.pushOnce('echo_forming', p.x, p.y, 24);
  }
  vault(w: World) {
    const stacks = w.getMutationStacks('echo_archer');
    if (stacks) this.clone(w, stacks);
  }
  private snap(w: World, d: DamageSystem, e: Enemy) {
    const stacks = Math.max(1, w.getMutationStacks('ink_brand'));
    const power = e.ink * (1.8 + (stacks - 1) * 0.2);
    e.ink = 0;
    pulse(w, e.x, e.y, rose, 58);
    w.spawnSlashLine(e.x, e.y, e.z + 24, -0.85, 68, rose, 0.21);
    this.strike(w, d, e, power, rose, undefined, 0.8);
    if (stacks >= 2) {
      d.dealRadialBurst(w, e.x, e.y, 40 + (stacks - 1) * 8, Math.max(6, Math.round(power * 0.25)), rose, e.id, 120, 40, true);
    }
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
    const skyStacks = w.getMutationStacks('sky_juggler');
    if (skyStacks && (q.uppercut || e.z > 3)) {
      if (e.z > 3) e.airHits++;
      e.launched = true;
      const launchVz = Math.min(620, 340 + (skyStacks - 1) * 35);
      // Displacement resist floors launches at 45%, matching DamageSystem's Z policy.
      e.vz = Math.max(launchVz * Math.max(0.45, 1 - e.displacementResist), e.vz);
      pulse(w, e.x, e.y, ice);
    }
    const inkStacks = w.getMutationStacks('ink_brand');
    if (!inkStacks) return amount;
    e.ink += amount * (1 + (inkStacks - 1) * 0.05);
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
      const skyStacks = w.getMutationStacks('sky_juggler');
      q.uppercut = !!skyStacks && (skyStacks >= 5 || p.attackCounter % 2 === 0);
      if (q.uppercut) {
        q.color = ice;
        w.events.pushOnce('sky_lift', q.x, q.y, 20);
      }
      if (skyStacks) {
        const target = this.target(w, p.x, p.y, w.computedWeaponStats.range);
        if (target && target.z > 3) q.z = target.z + 20;
      }
      const orbitStacks = w.getMutationStacks('orbiting_edge');
      if (orbitStacks) {
        q.orbitActive = true;
        // Orbiting owns the slash's later life; a boomerang return would fight the orbit anchor.
        q.boomerangMode = false;
        q.pierceLeft = 999;
        q.maxLife = q.life =
          Math.max(0, (w.computedWeaponStats.range - Math.hypot(q.x - q.startX, q.y - q.startY)) / q.speed) +
          Math.min(3.5, 1.5 + (orbitStacks - 1) * 0.25);
        q.color = ice;
      }
      const pinStacks = w.getMutationStacks('pinball_edge');
      if (pinStacks) {
        q.bounces = Math.min(9, 3 + Math.floor((pinStacks - 1) / 2));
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
    if (!q.isEcho) {
      const echoStacks = w.getMutationStacks('echo_archer');
      if (echoStacks) {
        const echoDamage = Math.min(0.75, 0.45 + (echoStacks - 1) * 0.05);
        for (const f of this.fields)
          if (f.life > 0 && f.kind === 'clone') {
            const e = this.target(w, p.x, p.y, w.computedWeaponStats.range);
            const a = e ? Math.atan2(e.y - f.y, e.x - f.x) : q.angle;
            f.u = Math.cos(a);
            f.v = Math.sin(a);
            const copy = weapons.fireWeaponProjectile(w, f.x, f.y, q.z, a, q.swingIndex, true, q.isAbility);
            if (!copy) break;
            copy.damage = q.damage * echoDamage;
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
  }
  private fieldCellIndex(x: number, y: number): number {
    let cx = Math.floor((x - FIELD_GRID_ORIGIN) / FIELD_GRID_CELL);
    let cy = Math.floor((y - FIELD_GRID_ORIGIN) / FIELD_GRID_CELL);
    if (cx < 0) cx = 0;
    else if (cx >= FIELD_GRID_COLS) cx = FIELD_GRID_COLS - 1;
    if (cy < 0) cy = 0;
    else if (cy >= FIELD_GRID_COLS) cy = FIELD_GRID_COLS - 1;
    return cy * FIELD_GRID_COLS + cx;
  }

  private clampFieldCellCoord(v: number): number {
    const c = Math.floor((v - FIELD_GRID_ORIGIN) / FIELD_GRID_CELL);
    return c < 0 ? 0 : c >= FIELD_GRID_COLS ? FIELD_GRID_COLS - 1 : c;
  }

  private enemyCellIndex(x: number, y: number): number {
    let cx = Math.floor((x - ENEMY_GRID_ORIGIN) / ENEMY_GRID_CELL);
    let cy = Math.floor((y - ENEMY_GRID_ORIGIN) / ENEMY_GRID_CELL);
    if (cx < 0) cx = 0;
    else if (cx >= ENEMY_GRID_COLS) cx = ENEMY_GRID_COLS - 1;
    if (cy < 0) cy = 0;
    else if (cy >= ENEMY_GRID_COLS) cy = ENEMY_GRID_COLS - 1;
    return cy * ENEMY_GRID_COLS + cx;
  }

  private clampEnemyCellCoord(v: number): number {
    const c = Math.floor((v - ENEMY_GRID_ORIGIN) / ENEMY_GRID_CELL);
    return c < 0 ? 0 : c >= ENEMY_GRID_COLS ? ENEMY_GRID_COLS - 1 : c;
  }

  private validateFields(): void {
    const fields = this.fields;
    let adjDirty = this.adjDirty;
    let a0 = 0, a1 = 0, a2 = 0, a3 = 0;
    for (let i = 0; i < FIELD_COUNT; i++) {
      const f = fields[i]!;
      const kind = f.kind === 'anchor' ? 1 : f.kind === 'well' ? 2 : 0;
      const active = f.life > 0 ? 1 : 0;
      const oldKind = this.snapKind[i]!;
      const oldActive = this.snapActive[i]!;
      const x = f.x, y = f.y;
      const oldX = this.snapX[i]!, oldY = this.snapY[i]!;
      const moved = x !== oldX || y !== oldY;
      const oldAnchor = oldKind === 1 && oldActive === 1;
      const newAnchor = kind === 1 && active === 1;
      if (oldAnchor !== newAnchor || (newAnchor && moved)) adjDirty = true;
      const oldWell = oldKind === 2 && oldActive === 1;
      const newWell = kind === 2 && active === 1;
      if (oldWell && (!newWell || moved)) {
        const cell = this.fieldCellIndex(oldX, oldY);
        const idx = (cell << 2) + (i >> 5);
        this.fieldGrid[idx] = this.fieldGrid[idx]! & ~(1 << (i & 31));
      }
      if (newWell && (!oldWell || moved)) {
        const cell = this.fieldCellIndex(x, y);
        const idx = (cell << 2) + (i >> 5);
        this.fieldGrid[idx] = this.fieldGrid[idx]! | (1 << (i & 31));
      }
      if (newAnchor) {
        const bit = 1 << (i & 31);
        if (i < 32) a0 |= bit;
        else if (i < 64) a1 |= bit;
        else if (i < 96) a2 |= bit;
        else a3 |= bit;
      }
      if (oldKind !== kind || oldActive !== active || moved) {
        this.snapKind[i] = kind;
        this.snapActive[i] = active;
        this.snapX[i] = x;
        this.snapY[i] = y;
      }
    }
    const bits = this.activeAnchors;
    bits[0] = a0;
    bits[1] = a1;
    bits[2] = a2;
    bits[3] = a3;
    this.adjDirty = adjDirty;
  }

  private ensureAdjacency(rangeSq: number): void {
    if (!this.adjDirty && this.adjRangeSq === rangeSq) return;
    const adj = this.anchorAdj;
    adj.fill(0);
    const fields = this.fields;
    const bits = this.activeAnchors;
    for (let i = 0; i < FIELD_COUNT; i++) {
      if ((bits[i >> 5]! & (1 << (i & 31))) === 0) continue;
      const a = fields[i]!;
      const ax = a.x, ay = a.y;
      const baseI = i << 2;
      for (let j = i + 1; j < FIELD_COUNT; j++) {
        if ((bits[j >> 5]! & (1 << (j & 31))) === 0) continue;
        const b = fields[j]!;
        const dx = ax - b.x, dy = ay - b.y;
        if (dx * dx + dy * dy > rangeSq) continue;
        const idxIJ = baseI + (j >> 5);
        adj[idxIJ] = adj[idxIJ]! | (1 << (j & 31));
        const baseJ = j << 2;
        const idxJI = baseJ + (i >> 5);
        adj[idxJI] = adj[idxJI]! | (1 << (i & 31));
      }
    }
    this.adjRangeSq = rangeSq;
    this.adjDirty = false;
  }

  private ensureEnemyGridCapacity(size: number): void {
    if (size <= this.enemyGridCapacity) return;
    let cap = this.enemyGridCapacity;
    while (cap < size) cap *= 2;
    const prev = new Int32Array(cap);
    const next = new Int32Array(cap);
    const cell = new Int32Array(cap);
    const collect = new Int32Array(cap);
    prev.set(this.enemyGridPrev);
    next.set(this.enemyGridNext);
    cell.set(this.enemyGridCell);
    collect.set(this.enemyCollect);
    this.enemyGridPrev = prev;
    this.enemyGridNext = next;
    this.enemyGridCell = cell;
    this.enemyCollect = collect;
    this.enemyGridCapacity = cap;
  }

  private insertEnemyGridNode(index: number, x: number, y: number): void {
    const cell = this.enemyCellIndex(x, y);
    this.enemyGridCell[index] = cell;
    const head = this.enemyGridHead[cell]!;
    this.enemyGridPrev[index] = -1;
    this.enemyGridNext[index] = head;
    if (head >= 0) this.enemyGridPrev[head] = index;
    this.enemyGridHead[cell] = index;
  }

  private buildEnemyGrid(w: World): void {
    const enemies = w.enemies;
    const count = w.activeEnemyCount;
    if (enemies.length > this.enemyGridCapacity) this.ensureEnemyGridCapacity(enemies.length);
    this.enemyGridHead.fill(-1);
    for (let i = 0; i < count; i++) {
      const e = enemies[i]!;
      if (!alive(e)) {
        this.enemyGridCell[i] = -1;
        continue;
      }
      this.insertEnemyGridNode(i, e.x, e.y);
    }
    this.enemyGridCount = count;
    this.enemyGridReady = true;
  }

  private syncEnemyGrid(w: World): void {
    const count = w.activeEnemyCount;
    const enemies = w.enemies;
    if (count < this.enemyGridCount || enemies.length > this.enemyGridCapacity) {
      this.buildEnemyGrid(w);
      return;
    }
    if (count <= this.enemyGridCount) return;
    for (let i = this.enemyGridCount; i < count; i++) {
      const e = enemies[i]!;
      if (!alive(e)) {
        this.enemyGridCell[i] = -1;
        continue;
      }
      this.insertEnemyGridNode(i, e.x, e.y);
    }
    this.enemyGridCount = count;
  }

  private repositionEnemyGridNode(index: number, e: Enemy, oldCell: number): void {
    const newCell = this.enemyCellIndex(e.x, e.y);
    if (newCell === oldCell) return;
    const prev = this.enemyGridPrev[index]!;
    const next = this.enemyGridNext[index]!;
    if (prev >= 0) this.enemyGridNext[prev] = next;
    else this.enemyGridHead[oldCell] = next;
    if (next >= 0) this.enemyGridPrev[next] = prev;
    const head = this.enemyGridHead[newCell]!;
    this.enemyGridPrev[index] = -1;
    this.enemyGridNext[index] = head;
    if (head >= 0) this.enemyGridPrev[head] = index;
    this.enemyGridHead[newCell] = index;
    this.enemyGridCell[index] = newCell;
  }

  private pullWell(w: World, f: Field, dt: number, radius: number, radiusSq: number, pull: number): void {
    if (w.activeEnemyCount === 0) return;
    if (!this.enemyGridReady) this.buildEnemyGrid(w);
    else this.syncEnemyGrid(w);
    const minCx = this.clampEnemyCellCoord(f.x - radius);
    const maxCx = this.clampEnemyCellCoord(f.x + radius);
    const minCy = this.clampEnemyCellCoord(f.y - radius);
    const maxCy = this.clampEnemyCellCoord(f.y + radius);
    const collected = this.enemyCollect;
    let count = 0;
    for (let cy = minCy; cy <= maxCy; cy++) {
      const row = cy * ENEMY_GRID_COLS;
      for (let cx = minCx; cx <= maxCx; cx++) {
        let idx = this.enemyGridHead[row + cx]!;
        while (idx >= 0) {
          collected[count++] = idx;
          idx = this.enemyGridNext[idx]!;
        }
      }
    }
    const enemies = w.enemies;
    for (let i = 0; i < count; i++) {
      const idx = collected[i]!;
      const e = enemies[idx]!;
      if (!alive(e)) continue;
      const x = f.x - e.x;
      const y = f.y - e.y;
      const d2 = x * x + y * y;
      if (d2 > radiusSq || d2 < 36) continue;
      const r = Math.hypot(x, y);
      if (r > radius || r < 6) continue;
      const k = Math.min(1, (dt * pull) / r) * (1 - e.displacementResist);
      const oldCell = this.enemyGridCell[idx]!;
      e.x += x * k;
      e.y += y * k;
      this.repositionEnemyGridNode(idx, e, oldCell);
    }
  }

  private web(
    w: World,
    d: DamageSystem,
    a: Field,
    b: Field,
    loomStacks: number,
    slowDuration: number,
    slowStrength: number,
    damageBonus: number,
  ) {
    const charged = a.charge > 0 || b.charge > 0;
    if (charged) a.charge = b.charge = Math.max(a.charge, b.charge);
    const ax = a.x, ay = a.y, bx = b.x, by = b.y;
    const dx = bx - ax, dy = by - ay;
    const count = w.spatialHash.queryRadius(
      (ax + bx) / 2,
      (ay + by) / 2,
      Math.hypot(dx, dy) / 2 + 5,
      w.artsScratch,
    );
    if (count === 0) return;
    const lenSq = dx * dx + dy * dy || 1;
    const damage = a.power * ((charged ? 0.85 : 0.3) + damageBonus);
    for (let i = 0; i < count; i++) {
      const e = w.artsScratch[i]!;
      if (!alive(e) || e.webCd > 0) continue;
      const ex = e.x - ax, ey = e.y - ay;
      const t = Math.max(0, Math.min(1, (ex * dx + ey * dy) / lenSq));
      const ox = ex - t * dx, oy = ey - t * dy;
      const r = e.radius + 4;
      if (ox * ox + oy * oy > r * r) continue;
      e.webCd = 0.32;
      applySlowEffect(e, slowDuration, slowStrength);
      this.strike(w, d, e, damage, mint);
      w.events.pushOnce('lightning', e.x, e.y, 12);
    }
  }
  update(w: World, d: DamageSystem, weapons: WeaponSystem, dt: number) {
    const p = w.player,
      s = w.computedWeaponStats,
      dash = p.dashTimer > 0,
      moving = dash || Math.hypot(p.vx, p.vy) > 40;

    this.validateFields();
    const loomStacks = Math.max(1, w.getMutationStacks('spirit_loom'));
    const loomRange = Math.min(380, 260 + (loomStacks - 1) * 15);
    const loomSlowDuration = Math.min(2, 1 + (loomStacks - 1) * 0.1);
    const loomSlowStrength = Math.min(0.65, 0.45 + (loomStacks - 1) * 0.03);
    const loomDamageBonus = (loomStacks - 1) * 0.05;
    const wellStacks = Math.max(1, w.getMutationStacks('gravity_well'));
    const wellRadius = Math.min(280, 172 + (wellStacks - 1) * 12);
    const wellRadiusSq = wellRadius * wellRadius;
    const wellPull = 270 + (wellStacks - 1) * 30;
    const skyStacks = Math.max(1, w.getMutationStacks('sky_juggler'));
    const echoStacks = w.getMutationStacks('echo_archer');
    const anchorBits = this.activeAnchors;
    if ((anchorBits[0]! | anchorBits[1]! | anchorBits[2]! | anchorBits[3]!) !== 0) {
      this.ensureAdjacency(loomRange * loomRange);
    }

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
        const r = 82 * (1 + e.airHits * 0.4) * (1 + (skyStacks - 1) * 0.1);
        const slamDmg = Math.round(s.damage * (1 + e.airHits * 0.4 + (skyStacks - 1) * 0.15));
        e.launched = false;
        e.airHits = 0;
        d.dealRadialBurst(w, e.x, e.y, r, slamDmg, ice, -1, 160, 0);
        w.events.pushOnce('skybreaker_slam', e.x, e.y, 0);
        w.addShake(3, 0, 1);
      }
    }
    this.enemyGridReady = false;
    const fields = this.fields;
    const adj = this.anchorAdj;
    for (let i = 0; i < FIELD_COUNT; i++) {
      const f = fields[i]!;
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) continue;
      f.charge = Math.max(0, f.charge - dt);
      if (f.kind === 'anchor') {
        const base = i << 2;
        const wi = i >> 5;
        const bi = i & 31;
        for (let word = 0; word <= wi; word++) {
          let bits = adj[base + word]!;
          if (word === wi) {
            if (bi === 0) break;
            bits &= 0xffffffff >>> (32 - bi);
          }
          while (bits) {
            const lsb = bits & -bits;
            const j = (word << 5) + (31 - Math.clz32(lsb));
            bits ^= lsb;
            const b = fields[j]!;
            if (b.life <= 0) continue;
            this.web(w, d, f, b, loomStacks, loomSlowDuration, loomSlowStrength, loomDamageBonus);
          }
        }
      }
      if (f.kind === 'well') {
        this.pullWell(w, f, dt, wellRadius, wellRadiusSq, wellPull);
      }
    }
    if (echoStacks) {
      const stillNeed = Math.max(0.6, 1.2 - (echoStacks - 1) * 0.1);
      if (moving) this.still = 0;
      else if (this.still < stillNeed) {
        this.still += dt;
        if (this.still >= stillNeed) this.clone(w, echoStacks);
      }
    }
    this.dashed = dash;
    this.lastX = p.x;
    this.lastY = p.y;
    return false;
  }
  private bounce(w: World, q: Projectile, nx: number, ny: number) {
    const dot = q.vx * nx + q.vy * ny;
    if (dot >= 0) return;
    if (!q.bounces) {
      q.life = 0;
      return;
    }
    q.bounces--;
    q.hitCount = 0;
    const bounceFactor = Math.min(1.5, 1.25 + (Math.max(1, w.getMutationStacks('pinball_edge')) - 1) * 0.03);
    // Cumulative growth is capped per slash (x2 damage, x2 speed/size); dash-refresh restores base values.
    const prevScaleMult = q.pinballScaleMult;
    const nextScaleMult = Math.min(2, prevScaleMult * bounceFactor);
    const appliedScale = nextScaleMult / prevScaleMult;
    q.pinballScaleMult = nextScaleMult;
    const prevDmgMult = q.pinballDamageMult;
    const nextDmgMult = Math.min(2, prevDmgMult * 1.1);
    q.pinballDamageMult = nextDmgMult;
    q.vx = (q.vx - 2 * dot * nx) * appliedScale;
    q.vy = (q.vy - 2 * dot * ny) * appliedScale;
    q.angle = Math.atan2(q.vy, q.vx);
    q.speed *= appliedScale;
    q.scale *= appliedScale;
    q.radius *= appliedScale;
    q.damage *= nextDmgMult / prevDmgMult;
    q.life = q.maxLife;
    pulse(w, q.x, q.y, gold, 55);
  }
  private shatter(w: World, q: Projectile, weapons: WeaponSystem) {
    const skewerStacks = Math.max(1, w.getMutationStacks('skewer_volley'));
    const splinterCount = Math.min(13, 7 + (skewerStacks - 1));
    const half = Math.floor(splinterCount / 2);
    const spacing = splinterCount > 1 ? 1.14 / (splinterCount - 1) : 0.19;
    for (let i = -half; i <= half; i++) {
      if (i === 0 && splinterCount % 2 === 0) continue;
      const n = w.activeProjectileCount;
      weapons.spawnSplitChild(w, q, i * spacing, 0.52);
      if (n === w.activeProjectileCount) break;
      const child = w.projectiles[n]!;
      child.emberMode = q.emberMode || !!q.body?.burnTimer;
      child.bindingMode = q.bindingMode || !!q.body?.slowTimer;
      child.color = rose;
      child.damage *= 1 + (skewerStacks - 1) * 0.1;
      child.life = child.maxLife = Math.min(0.5, 0.28 + (skewerStacks - 1) * 0.02);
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
    const well = w.getMutationStacks('gravity_well');
    if (well) {
      this.add('well', q.x, q.y, Math.min(4, 2 + (well - 1) * 0.3));
      // The arrow stops to anchor the well, so a boomerang return can never trigger.
      q.boomerangMode = false;
      pulse(w, q.x, q.y, violet, Math.min(280, 172 + (well - 1) * 12));
    }
    const skewerStacks = w.getMutationStacks('skewer_volley');
    if (!alive(e) && skewerStacks) {
      q.body = e;
      e.deathKind = 'launch';
      q.life = Math.max(q.life, 0.55);
      q.pierceLeft = Math.min(6, 2 + Math.floor((skewerStacks - 1) / 2));
      q.ricochetLeft = 0;
      e.deathTimer = e.deathMaxTime = q.life + 0.15;
      pulse(w, q.x, q.y, rose);
      return false;
    }
    if (well) q.pierceLeft = 0;
    return !!well;
  }
  /** Claims an attack id for Spirit Loom; false when this attack already anchored an arrow (recent-id ring). */
  private claimLoomAttack(attackId: number): boolean {
    for (let i = 0; i < this.loomClaimedAttacks.length; i++) {
      if (this.loomClaimedAttacks[i] === attackId) return false;
    }
    this.loomClaimedAttacks[this.loomClaimedCursor] = attackId;
    this.loomClaimedCursor = (this.loomClaimedCursor + 1) % this.loomClaimedAttacks.length;
    return true;
  }
  expire(w: World, q: Projectile) {
    if (q.body) {
      q.body.deathTimer = 0.22;
      q.body = null;
    }
    if (q.kind === 'arrow' && !q.isChargedShot && !q.homing && !q.boomerangMode) {
      const loomStacks = w.getMutationStacks('spirit_loom');
      if (!loomStacks) return;
      // One stuck arrow per attack, not per arrow: sibling arrows from the same volley expire plain.
      // This bounds live anchors at high fire rate / projectile count, keeping the pair-wise web scan cheap.
      if (!this.claimLoomAttack(q.attackId)) return;
      const x = Math.max(-w.map.halfWidth, Math.min(w.map.halfWidth, q.x)),
        y = Math.max(-w.map.halfHeight, Math.min(w.map.halfHeight, q.y));
      this.add('anchor', x, y, Math.min(8, 4 + (loomStacks - 1) * 0.5), q.damage);
      pulse(w, x, y, mint, 24);
    }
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
      if (q.homing) return;
      const gravityStacks = w.getMutationStacks('gravity_well');
      if (!gravityStacks && !q.isChargedShot) return;
      this.validateFields();
      if (!q.isChargedShot) {
        const bendRadius = Math.min(330, 210 + (Math.max(1, gravityStacks) - 1) * 15);
        const bendRadiusSq = bendRadius * bendRadius;
        const minCx = this.clampFieldCellCoord(q.x - bendRadius);
        const maxCx = this.clampFieldCellCoord(q.x + bendRadius);
        const minCy = this.clampFieldCellCoord(q.y - bendRadius);
        const maxCy = this.clampFieldCellCoord(q.y + bendRadius);
        let bits0 = 0, bits1 = 0, bits2 = 0, bits3 = 0;
        for (let cy = minCy; cy <= maxCy; cy++) {
          const row = cy * FIELD_GRID_COLS;
          for (let cx = minCx; cx <= maxCx; cx++) {
            const base = (row + cx) << 2;
            bits0 |= this.fieldGrid[base]!;
            bits1 |= this.fieldGrid[base + 1]!;
            bits2 |= this.fieldGrid[base + 2]!;
            bits3 |= this.fieldGrid[base + 3]!;
          }
        }
        const fields = this.fields;
        for (let word = 0; word < FIELD_GRID_WORDS; word++) {
          let bits = word === 0 ? bits0 : word === 1 ? bits1 : word === 2 ? bits2 : bits3;
          while (bits) {
            const lsb = bits & -bits;
            const idx = (word << 5) + (31 - Math.clz32(lsb));
            bits ^= lsb;
            const f = fields[idx]!;
            if (f.life <= 0 || f.kind !== 'well') continue;
            const dx = f.x - q.x;
            const dy = f.y - q.y;
            const d2 = dx * dx + dy * dy;
            if (d2 >= bendRadiusSq || d2 <= 25) continue;
            const turn = Math.atan2(q.vx * dy - q.vy * dx, q.vx * dx + q.vy * dy);
            q.angle += turn * Math.min(1, dt * 8);
            q.vx = Math.cos(q.angle) * q.speed;
            q.vy = Math.sin(q.angle) * q.speed;
          }
        }
        return;
      }
      const loomStacks = Math.max(1, w.getMutationStacks('spirit_loom'));
      const loomRange = Math.min(380, 260 + (loomStacks - 1) * 15);
      this.ensureAdjacency(loomRange * loomRange);
      const fields = this.fields;
      const anchorBits = this.activeAnchors;
      const adj = this.anchorAdj;
      for (let word = 0; word < FIELD_GRID_WORDS; word++) {
        let bits = anchorBits[word]!;
        while (bits) {
          const lsb = bits & -bits;
          const fi = (word << 5) + (31 - Math.clz32(lsb));
          bits ^= lsb;
          const f = fields[fi]!;
          if (f.charge > 0) continue;
          const base = fi << 2;
          neighbors: for (let nw = 0; nw < FIELD_GRID_WORDS; nw++) {
            let nbits = adj[base + nw]!;
            while (nbits) {
              const nlsb = nbits & -nbits;
              const bi = (nw << 5) + (31 - Math.clz32(nlsb));
              nbits ^= nlsb;
              const b = fields[bi]!;
              if (b.life <= 0) continue;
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
                for (let aw = 0; aw < FIELD_GRID_WORDS; aw++) {
                  let abits = anchorBits[aw]!;
                  while (abits) {
                    const alsb = abits & -abits;
                    const ai = (aw << 5) + (31 - Math.clz32(alsb));
                    abits ^= alsb;
                    const a = fields[ai]!;
                    if (a.charge <= 0) continue;
                    const abase = ai << 2;
                    for (let nnw = 0; nnw < FIELD_GRID_WORDS; nnw++) {
                      let nnbits = adj[abase + nnw]!;
                      while (nnbits) {
                        const nnnlsb = nnbits & -nnbits;
                        const ni = (nnw << 5) + (31 - Math.clz32(nnnlsb));
                        nnbits ^= nnnlsb;
                        const n = fields[ni]!;
                        if (n.life <= 0 || n.charge > 0) continue;
                        n.charge = 4;
                        more = true;
                        w.spawnLightningBolt(a.x, a.y, 8, n.x, n.y, 8, ice, 0.22);
                      }
                    }
                  }
                }
              }
              pulse(w, q.x, q.y, mint, 80);
              break neighbors;
            }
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
        // Refresh restores base damage/speed/size so repeated refreshes cannot compound growth.
        if (q.pinballDamageMult !== 1) {
          q.damage /= q.pinballDamageMult;
          q.pinballDamageMult = 1;
        }
        const scaleMult = q.pinballScaleMult;
        if (scaleMult !== 1) {
          q.speed /= scaleMult;
          q.scale /= scaleMult;
          q.radius /= scaleMult;
          q.vx /= scaleMult;
          q.vy /= scaleMult;
          q.pinballScaleMult = 1;
        }
        q.bounces = Math.min(9, 3 + Math.floor((Math.max(1, w.getMutationStacks('pinball_edge')) - 1) / 2));
        q.critChance = 1;
        q.color = 0xfff7bf;
        pulse(w, q.x, q.y, gold, 88);
      }
      if (p.dashTimer <= 0) q.refreshed = false;
    }
    if (q.orbitActive && q.life <= 1.5) {
      const orbitStacks = Math.max(1, w.getMutationStacks('orbiting_edge'));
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
      q.angle += dt * 19 * (1 + (orbitStacks - 1) * 0.08);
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
          this.strike(w, d, e, q.damage * (0.5 + (orbitStacks - 1) * 0.05), ice, q);
        }
      }
    }
  }
  private readonly edge = field();
}
