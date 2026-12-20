import type { DamageNumber, GroundDecal, Particle, Telegraph } from '../../data/types';
import type { EntityPools } from './EntityPools';

export class EffectSpawner {
  constructor(private readonly pools: EntityPools) {}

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
    slot.x = x + (Math.random() - 0.5) * 18;
    slot.y = y + (Math.random() - 0.5) * 18;
    slot.z = z;
    slot.vx = (Math.random() - 0.5) * 90;
    slot.vy = (Math.random() - 0.5) * 60;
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
    slot.angle = Math.random() * Math.PI * 2;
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
    for (let i = 0; i < count; i++) {
      const p = this.pools.acquireParticle();
      if (!p) return;
      const angle = Math.random() * Math.PI * 2;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.vz = 40 + Math.random() * 140;
      p.gravity = gravity;
      p.life = lifeMin + Math.random() * (lifeMax - lifeMin);
      p.maxLife = p.life;
      p.size = sizeMin + Math.random() * (sizeMax - sizeMin);
      p.endSize = 0.5;
      p.color = color;
      p.alpha = 1;
      p.drag = 0.9;
      p.kind = kind;
      p.angle = angle;
      p.spin = (Math.random() - 0.5) * 10;
      p.additive = additive;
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
    const p = this.pools.acquireParticle();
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
    const p = this.pools.acquireParticle();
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
    const p = this.pools.acquireParticle();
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
