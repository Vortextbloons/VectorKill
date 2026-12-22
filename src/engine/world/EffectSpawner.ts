import type { DamageNumber, GroundDecal, Particle, Telegraph } from '../../data/types';
import type { EntityPools, ParticlePriority } from './EntityPools';

/** Kinds the cut-line renderer always draws; decorative bursts may not starve them. */
function priorityForKind(kind: Particle['kind']): ParticlePriority {
  return kind === 'ring' || kind === 'lightning' || kind === 'slashLine' ? 'important' : 'decorative';
}

export class EffectSpawner {
  // Private fixed-seed cosmetic stream (mulberry32). Effect jitter, angles and
  // burst sampling draw from here, never Math.random, so particle counts and
  // quality-budget rejections cannot shift shared gameplay rolls (crits, procs).
  private cosmeticState = 0x2545f491;

  constructor(private readonly pools: EntityPools) {}

  reset(): void {
    this.cosmeticState = 0x2545f491;
  }

  private nextCosmetic(): number {
    let t = (this.cosmeticState = (this.cosmeticState + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  acquireDamageNumber(
    x: number,
    y: number,
    z: number,
    value: number,
    isCrit = false,
    isWallSlam = false,
    isHeal = false,
    critTier = 0,
  ): DamageNumber {
    const slot = this.pools.acquireDamageNumber();
    const tier = Math.max(0, Math.round(critTier));
    slot.x = x + (this.nextCosmetic() - 0.5) * 18;
    slot.y = y + (this.nextCosmetic() - 0.5) * 18;
    slot.z = z;
    slot.vx = (this.nextCosmetic() - 0.5) * 90;
    slot.vy = (this.nextCosmetic() - 0.5) * 60;
    slot.vz = isCrit ? 190 + 22 * Math.min(tier, 6) : 145;
    slot.value = Math.max(1, Math.round(value));
    slot.isCrit = isCrit;
    slot.critTier = tier;
    slot.isWallSlam = isWallSlam;
    slot.isHeal = isHeal;
    // Higher tiers pop harder and linger a touch longer; growth is capped so
    // stacked-tier numbers stay readable instead of swallowing the screen.
    slot.life = isCrit ? 0.82 + 0.04 * Math.min(tier, 6) : 0.62;
    slot.maxLife = slot.life;
    slot.scale = isCrit ? 1.35 + 0.16 * Math.min(tier, 6) : isWallSlam ? 1.2 : 1.0;
    return slot;
  }

  spawnDecal(
    x: number,
    y: number,
    radius: number,
    color: number,
    kind: GroundDecal['kind'],
    maxLife = 12,
    alpha = 0.34,
  ): void {
    const slot = this.pools.acquireDecal();
    slot.x = x;
    slot.y = y;
    slot.radius = radius;
    slot.color = color;
    slot.kind = kind;
    slot.life = maxLife;
    slot.maxLife = maxLife;
    slot.alpha = alpha;
    slot.angle = this.nextCosmetic() * Math.PI * 2;
  }

  spawnTelegraph(
    x: number,
    y: number,
    radius: number,
    duration: number,
    color: number,
    kind: Telegraph['kind'],
    damage = 0,
    casterId = -1,
  ): void {
    const slot = this.pools.acquireTelegraph();
    slot.x = x;
    slot.y = y;
    slot.radius = radius;
    slot.timer = 0;
    slot.casterId = casterId;
    slot.duration = duration;
    slot.color = color;
    slot.kind = kind;
    slot.damage = damage;
  }

  spawnParticleBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    color: number,
    speedMin: number,
    speedMax: number,
    sizeMin: number,
    sizeMax: number,
    lifeMin: number,
    lifeMax: number,
    gravity = 320,
    kind: Particle['kind'] = 'spark',
    additive = true,
  ): void {
    const requested = Math.floor(count);
    if (!(requested > 0)) return;
    const priority = priorityForKind(kind);
    // Admission is decided up front: a saturated decorative burst returns
    // before any trigonometric or random sampling work is spent on it, and a
    // partial fit still emits the admitted prefix instead of going silent.
    const admitted = Math.min(requested, this.pools.availableParticleSlots(priority));
    for (let i = 0; i < admitted; i++) {
      const p = this.pools.acquireParticle(priority);
      if (!p) break;
      const angle = this.nextCosmetic() * Math.PI * 2;
      const speed = speedMin + this.nextCosmetic() * (speedMax - speedMin);
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.vz = 40 + this.nextCosmetic() * 140;
      p.gravity = gravity;
      p.life = lifeMin + this.nextCosmetic() * (lifeMax - lifeMin);
      p.maxLife = p.life;
      p.size = sizeMin + this.nextCosmetic() * (sizeMax - sizeMin);
      p.endSize = 0.5;
      p.color = color;
      p.alpha = 1;
      p.drag = 0.9;
      p.kind = kind;
      p.angle = angle;
      p.spin = (this.nextCosmetic() - 0.5) * 10;
      p.additive = additive;
      p.tx = undefined;
      p.ty = undefined;
      p.tz = undefined;
    }
  }

  spawnRingParticle(
    x: number,
    y: number,
    z: number,
    startRadius: number,
    endRadius: number,
    color: number,
    life = 0.28,
    additive = true,
  ): void {
    const p = this.pools.acquireParticle('important');
    if (!p) return;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.gravity = 0;
    p.life = life;
    p.maxLife = life;
    p.size = startRadius;
    p.endSize = endRadius;
    p.color = color;
    p.alpha = 0.9;
    p.drag = 1;
    p.kind = 'ring';
    p.angle = 0;
    p.spin = 0;
    p.additive = additive;
    p.tx = undefined;
    p.ty = undefined;
    p.tz = undefined;
  }

  spawnSlashLine(
    x: number,
    y: number,
    z: number,
    angle: number,
    length: number,
    color: number,
    life = 0.16,
  ): void {
    const p = this.pools.acquireParticle('important');
    if (!p) return;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.gravity = 0;
    p.life = life;
    p.maxLife = life;
    p.size = length;
    p.endSize = length * 1.45;
    p.color = color;
    p.alpha = 1;
    p.drag = 1;
    p.kind = 'slashLine';
    p.angle = angle;
    p.spin = 0;
    p.additive = true;
    p.tx = undefined;
    p.ty = undefined;
    p.tz = undefined;
  }

  spawnLightningBolt(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    color = 0x7dd3fc,
    life = 0.16,
  ): void {
    const p = this.pools.acquireParticle('important');
    if (!p) return;
    p.x = x1;
    p.y = y1;
    p.z = z1;
    p.tx = x2 - x1;
    p.ty = y2 - y1;
    p.tz = z2 - z1;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.gravity = 0;
    p.life = life;
    p.maxLife = life;
    p.size = 2.6;
    p.endSize = 0.8;
    p.color = color;
    p.alpha = 1;
    p.drag = 1;
    p.kind = 'lightning';
    p.angle = 0;
    p.spin = 0;
    p.additive = true;
  }
}
