import type { Enemy, Projectile } from '../../data/types';
import { createDamageRequest } from './DamagePolicies';
import { isPrismWeapon } from '../../data/weaponBehavior';
import type { World } from '../world/World';
import type { DamageSystem } from './DamageSystem';
import type { WeaponSystem } from './WeaponSystem';

const echoReq = createDamageRequest('ability', {
  source: 'ability',
  target: null!,
  baseDamage: 0,
  dirX: 1,
  dirY: 0,
  color: 0x818cf8,
});

const ruptureReq = createDamageRequest('secondaryEffect', {
  source: 'radial_burst',
  target: null!,
  baseDamage: 0,
  dirX: 1,
  dirY: 0,
  color: 0xfef08a,
});

const relayReq = createDamageRequest('secondaryEffect', {
  source: 'ability',
  target: null!,
  baseDamage: 0,
  dirX: 1,
  dirY: 0,
  color: 0x22d3ee,
});

/** Records an attack or ability cast toward Kensei's 3-beat Shadow Echo passive. */
export function recordShadowEchoAction(
  world: World,
  kind: 'weapon' | 'ability0' | 'ability1',
  angle: number,
): void {
  if (world.character.passive.id !== 'shadow_echo') return;
  const p = world.player;
  const next = (p.shadowEchoCount ?? 0) + 1;
  const prevKind = p.shadowEchoLastKind ?? kind;
  const prevAngle = p.shadowEchoLastAngle ?? angle;
  p.shadowEchoLastKind = kind;
  p.shadowEchoLastAngle = angle;

  if (next >= 3) {
    p.shadowEchoCount = 0;
    world.spawnShadowEcho(p.x, p.y, prevAngle, prevKind, 0.5);
    if (world.hasSkill('se_pas_key')) {
      // Kage Bunshin keystone: second delayed wind-ghost 0.35s later
      world.spawnShadowEcho(p.x, p.y, prevAngle, prevKind, 0.85);
    }
    const stepRank = world.getSkillRank('se_pas_2a');
    if (stepRank > 0) {
      p.slipstreamTimer = Math.max(p.slipstreamTimer, 1.5);
      p.slipstreamPower = Math.max(p.slipstreamPower ?? 1, 1 + stepRank * 0.18);
    }
    world.spawnRingParticle(p.x, p.y, 18, 10, 62, 0x818cf8, 0.3, true);
    world.spawnParticleBurst(p.x, p.y, 24, 8, 0xa5b4fc, 50, 140, 1.6, 3.4, 0.16, 0.34, 40, 'spark', true);
    world.events.push('shadow_echo_spawn', p.x, p.y, 22, Math.cos(prevAngle), Math.sin(prevAngle), 1, 0x818cf8);
  } else {
    p.shadowEchoCount = next;
  }
}

/** Updates active Shadow Echo wind-ghosts and replays their choreographed action at t=0. */
export function updateShadowEchoes(
  world: World,
  dt: number,
  damage: DamageSystem,
  weapons: WeaponSystem,
): void {
  const stats = world.computedWeaponStats;
  const convergeStacks = world.getMutationStacks('wind_converge');
  const cadenceRank = world.getSkillRank('se_pas_3');

  for (let i = 0; i < world.shadowEchoes.length; i++) {
    const g = world.shadowEchoes[i]!;
    if (!g.active) continue;
    g.timer -= dt;
    if (g.timer > 0) continue;

    g.active = false;
    const baseDmg = Math.max(12, Math.round(stats.damage * g.powerMult));
    const dx = Math.cos(g.angle);
    const dy = Math.sin(g.angle);

    // Wind Converge mutation: pull enemies inward toward the ghost before striking
    if (convergeStacks > 0) {
      const pullR = 165 * g.areaMult;
      const pCnt = world.spatialHash.queryRadius(g.x, g.y, pullR, world.queryScratch);
      for (let k = 0; k < pCnt; k++) {
        const e = world.queryScratch[k]!;
        if (e.state !== 'alive') continue;
        const px = g.x - e.x;
        const py = g.y - e.y;
        const pd = Math.hypot(px, py) || 1;
        e.vx += (px / pd) * (260 + convergeStacks * 80) * (1 - e.displacementResist);
        e.vy += (py / pd) * (260 + convergeStacks * 80) * (1 - e.displacementResist);
      }
    }

    if (g.actionKind === 'ability1') {
      // Echo Tempest Draw ring
      const r = 195 * g.areaMult;
      world.spawnRingParticle(g.x, g.y, 20, 16, r, 0x818cf8, 0.34, true);
      for (let k = 0; k < 6; k++) {
        world.spawnSlashLine(g.x, g.y, 22, (k / 6) * Math.PI * 2 + g.angle, r * 0.7, k % 2 === 0 ? 0xa5b4fc : 0xffffff, 0.2);
      }
      damage.dealRadialBurst(world, g.x, g.y, r, Math.round(baseDmg * 1.4), 0x818cf8, -1, 220, 120, true, 'ability');
    } else if (g.actionKind === 'ability0') {
      // Echo Gale Step dash line + burst
      const endX = g.x + dx * 135;
      const endY = g.y + dy * 135;
      const r = 115 * g.areaMult;
      world.spawnSlashLine(g.x, g.y, 22, g.angle, 145, 0x818cf8, 0.22);
      world.spawnRingParticle(endX, endY, 18, 12, r, 0x22d3ee, 0.3, true);
      damage.dealRadialBurst(world, endX, endY, r, Math.round(baseDmg * 1.2), 0x818cf8, -1, 220, 115, true, 'ability');
    } else {
      // Echo weapon replay (shuriken fan or slash wave)
      if (world.weapon.id === 'gale_shuriken') {
        for (let k = -1; k <= 1; k++) {
          const p = weapons.fireWeaponProjectile(world, g.x, g.y, 24, g.angle + k * 0.26, k + 1, true, false, {
            damage: baseDmg,
            area: stats.area * g.areaMult,
            radius: 22 * g.areaMult,
            speed: stats.projectileSpeed,
            life: stats.duration,
            knockbackXY: stats.knockbackXY * 0.8,
            knockbackZ: stats.knockbackZ * 0.8,
            pierce: stats.pierce,
            critChance: stats.critChance,
            critMultiplier: stats.critMultiplier,
            procCoeff: 0.45,
            color: 0xa5b4fc,
            coreColor: 0xe0e7ff,
          });
          if (p) {
            p.isShuriken = true;
            p.curveFactor = 2.6;
            p.alpha = 0.85;
          }
        }
      } else {
        const p = weapons.fireWeaponProjectile(world, g.x, g.y, 24, g.angle, 0, true, false, {
          damage: baseDmg,
          area: stats.area * 1.05 * g.areaMult,
          radius: world.weapon.projectile.radius * stats.area * g.areaMult,
          speed: stats.projectileSpeed,
          life: stats.duration,
          knockbackXY: stats.knockbackXY * 0.8,
          knockbackZ: stats.knockbackZ * 0.8,
          pierce: Math.max(2, stats.pierce),
          critChance: stats.critChance,
          critMultiplier: stats.critMultiplier,
          procCoeff: 0.45,
          color: 0xa5b4fc,
          coreColor: 0xffffff,
        });
        if (p) p.alpha = 0.85;
      }
    }

    // Harmonic Cadence: shave cooldowns on Echo trigger
    if (cadenceRank > 0) {
      for (let s = 0; s < 2; s++) {
        const ab = world.player.abilities[s]!;
        if (ab.charges < ab.maxCharges) {
          ab.cooldownLeft = Math.max(0.05, ab.cooldownLeft - 0.75 * cadenceRank);
        }
      }
    }

    // Brief Echo aura check for Spectral Haste feedback
    echoReq.target = null!;
    world.spawnRingParticle(g.x, g.y, 20, 14, 78 * g.areaMult, 0xa5b4fc, 0.24, true);
    world.spawnParticleBurst(g.x, g.y, 22, 10, 0xc7d2fe, 70, 210, 1.8, 3.8, 0.14, 0.28, 60, 'spark', true);
    world.events.push('shadow_echo_trigger', g.x, g.y, 24, dx, dy, 1, 0x818cf8);
  }
}

/** Curves Gale Shuriken projectiles smoothly with Kensei's lateral strafing velocity. */
export function updateGaleShurikenCurve(world: World, proj: Projectile, dt: number): void {
  if (!proj.isShuriken) return;
  proj.shurikenSpin = (proj.shurikenSpin ?? 0) + dt * (proj.shurikenChakram ? 14 : 24);
  const p = world.player;
  const moveSpeed = Math.hypot(p.vx, p.vy);
  if (moveSpeed > 25) {
    // Signed lateral component of player movement perpendicular to projectile heading
    const dirX = Math.cos(proj.angle);
    const dirY = Math.sin(proj.angle);
    const lateral = (p.vy * dirX - p.vx * dirY) / Math.max(220, p.moveSpeed);
    const curveRate = (proj.curveFactor ?? 2.65) * lateral;
    proj.angle += curveRate * dt;
    proj.vx = Math.cos(proj.angle) * proj.speed;
    proj.vy = Math.sin(proj.angle) * proj.speed;
  }
}

/** Tracks Yumi's Spirit Repeater 3-bolt hits on an enemy and triggers Spirit Rupture on hit #3. */
export function handleSpiritRepeaterHit(
  world: World,
  enemy: Enemy,
  damage: DamageSystem,
  weapons: WeaponSystem,
): void {
  const prevHits = (enemy.repeaterBurstTimer ?? 0) > 0 ? (enemy.repeaterBurstHits ?? 0) : 0;
  const nextHits = prevHits + 1;
  enemy.repeaterBurstTimer = 1.15;

  if (nextHits < 3) {
    enemy.repeaterBurstHits = nextHits;
    world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 28, 6, 20 + nextHits * 6, 0x34d399, 0.16, true);
    return;
  }

  // Hit #3: SPIRIT RUPTURE BURST!
  enemy.repeaterBurstHits = 0;
  enemy.repeaterBurstTimer = 0;
  const volatileRank = world.getSkillRank('sr_wpn_2a');
  const splinterRank = world.getSkillRank('sr_wpn_3');
  const chainStacks = world.getMutationStacks('rupture_chain');
  const stats = world.computedWeaponStats;
  const radius = 112 * (1 + volatileRank * 0.3 + chainStacks * 0.2);
  const burstDmg = stats.damage * (2.0 + volatileRank * 0.7);

  world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 18, 12, radius, 0x34d399, 0.32, true);
  world.spawnRingParticle(enemy.x, enemy.y, enemy.z + 22, 8, radius * 0.65, 0xfef08a, 0.24, true);
  world.spawnParticleBurst(enemy.x, enemy.y, enemy.z + 22, 14, 0xfef08a, 90, 260, 2, 4.6, 0.16, 0.34, 100, 'spark', true);
  world.addShake(4.8, 0, -1);
  world.events.push('spirit_rupture', enemy.x, enemy.y, enemy.z + 22, 0, 0, 1.2, 0x34d399);

  const cnt = world.spatialHash.queryRadius(enemy.x, enemy.y, radius, world.queryScratch);
  for (let i = 0; i < cnt; i++) {
    const t = world.queryScratch[i]!;
    if (t.state !== 'alive' || t.spawnDelay > 0) continue;
    ruptureReq.target = t;
    ruptureReq.baseDamage = burstDmg;
    ruptureReq.dirX = t.x - enemy.x;
    ruptureReq.dirY = t.y - enemy.y;
    ruptureReq.knockbackXY = 210;
    ruptureReq.knockbackZ = 140;
    ruptureReq.canCrit = true;
    ruptureReq.critChance = stats.critChance + 0.15;
    ruptureReq.critMultiplier = stats.critMultiplier;
    ruptureReq.procCoeff = 0.55;
    damage.applyDamage(world, ruptureReq);
    if (chainStacks > 0 && t.id !== enemy.id && t.state === 'alive') {
      t.repeaterBurstHits = Math.max(t.repeaterBurstHits ?? 0, 1);
      t.repeaterBurstTimer = 1.15;
    }
  }

  // Splinter Rupture: fire 2 homing spirit needles per rank at nearby targets
  if (splinterRank > 0) {
    const needles = splinterRank * 2;
    for (let k = 0; k < needles; k++) {
      weapons.spawnPrismShard(world, enemy.x, enemy.y, enemy.z + 22, enemy.id, Math.round(stats.damage * 0.85), 0.35, 0x6ee7b7);
    }
  }
}

/** Updates active Prism Conduit timers and animations. */
export function updatePrismConduits(world: World, dt: number): void {
  for (let i = 0; i < world.prismConduits.length; i++) {
    const c = world.prismConduits[i]!;
    if (!c.active) continue;
    c.life -= dt;
    c.spin += dt * 5.2;
    if (c.flashTimer > 0) c.flashTimer = Math.max(0, c.flashTimer - dt);
    if (c.relayFlashTimer > 0) c.relayFlashTimer = Math.max(0, c.relayFlashTimer - dt);
    if (c.procCooldown > 0) c.procCooldown = Math.max(0, c.procCooldown - dt);
    if (c.life <= 0) {
      c.active = false;
      world.spawnRingParticle(c.x, c.y, 16, 48, 8, 0x22d3ee, 0.24, true);
    }
  }
}

let conduitProcDepth = 0;

/**
 * Called when a status proc or crit triggers at (x, y). Any active Prism Conduit
 * containing that point absorbs the spark and fires a homing shard of Kyoka's
 * current ammo facet — OR arcs a blinding relay beam straight to another Conduit!
 */
export function triggerPrismConduitProc(
  world: World,
  x: number,
  y: number,
  z: number,
  sourceColor: number,
  baseDmg: number,
  damage: DamageSystem,
  weapons?: WeaponSystem | null,
): void {
  if (conduitProcDepth > 0) return;
  conduitProcDepth++;
  try {
    triggerPrismConduitProcInner(world, x, y, z, sourceColor, baseDmg, damage, weapons);
  } finally {
    conduitProcDepth--;
  }
}

function triggerPrismConduitProcInner(
  world: World,
  x: number,
  y: number,
  z: number,
  sourceColor: number,
  baseDmg: number,
  damage: DamageSystem,
  weapons?: WeaponSystem | null,
): void {
  const facet: 0 | 1 | 2 = isPrismWeapon(world.weaponBehavior)
    ? world.weaponBehavior.getFacet()
    : (world.player.prismFacet ?? 0);
  const facetColor = facet === 1 ? 0xd946ef : facet === 2 ? 0x818cf8 : 0x22d3ee;
  const tineRank = world.getSkillRank('pc_ab2_1');
  const twinRank = world.getSkillRank('pc_ab2_2a');
  const overchargeRank = world.getSkillRank('pc_ab2_2b');
  const magnetStacks = world.getMutationStacks('conduit_magnet');
  const sustainStacks = world.getMutationStacks('conduit_sustain');
  const novaStacks = world.getMutationStacks('conduit_prism_burst');

  for (let i = 0; i < world.prismConduits.length; i++) {
    const c = world.prismConduits[i]!;
    if (!c.active || c.procCooldown > 0) continue;
    const dx = x - c.x;
    const dy = y - c.y;
    if (dx * dx + dy * dy > c.radius * c.radius) continue;

    c.procCooldown = 0.22;
    c.flashTimer = 0.28;
    c.facet = facet;
    c.procCount++;
    if (sustainStacks > 0) {
      c.life = Math.min(c.maxLife + 4, c.life + 0.25 * sustainStacks);
    }

    // Visual spark siphon from proc spot into the tuning fork
    world.spawnLightningBolt(x, y, z + 10, c.x, c.y, 44, sourceColor, 0.14);

    // Optional pull on discharge (Magnetic Tines mutation)
    if (magnetStacks > 0) {
      const mCnt = world.spatialHash.queryRadius(c.x, c.y, c.radius * 0.9, world.queryScratch);
      for (let k = 0; k < mCnt; k++) {
        const e = world.queryScratch[k]!;
        if (e.state !== 'alive') continue;
        const px = c.x - e.x;
        const py = c.y - e.y;
        const pd = Math.hypot(px, py) || 1;
        e.vx += (px / pd) * (160 + magnetStacks * 60) * (1 - e.displacementResist);
        e.vy += (py / pd) * (160 + magnetStacks * 60) * (1 - e.displacementResist);
      }
    }

    // Check if another active Conduit exists to arc a relay beam straight across!
    let partnerIdx = -1;
    for (let j = 0; j < world.prismConduits.length; j++) {
      if (j === i || !world.prismConduits[j]!.active) continue;
      partnerIdx = j;
      break;
    }

    const relayDmg = Math.max(8, Math.round(baseDmg * (1 + tineRank * 0.18 + twinRank * 0.3)));

    if (partnerIdx >= 0) {
      const p = world.prismConduits[partnerIdx]!;
      c.relayFlashTimer = 0.26;
      c.relayTargetIdx = partnerIdx;
      p.flashTimer = Math.max(p.flashTimer, 0.22);
      world.spawnLightningBolt(c.x, c.y, 46, p.x, p.y, 46, facetColor, 0.22);
      world.spawnLightningBolt(c.x, c.y, 42, p.x, p.y, 42, 0xffffff, 0.14);

      // Damage every enemy along the Conduit-to-Conduit beam segment
      const bx = p.x - c.x;
      const by = p.y - c.y;
      const bLenSq = bx * bx + by * by || 1;
      const halfWidth = 26 * (1 + twinRank * 0.35);
      for (let k = 0; k < world.activeEnemyCount; k++) {
        const e = world.enemies[k]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        const t = Math.max(0, Math.min(1, ((e.x - c.x) * bx + (e.y - c.y) * by) / bLenSq));
        const cx = c.x + bx * t;
        const cy = c.y + by * t;
        if ((e.x - cx) ** 2 + (e.y - cy) ** 2 <= (halfWidth + e.radius) ** 2) {
          relayReq.target = e;
          relayReq.baseDamage = relayDmg;
          relayReq.dirX = bx;
          relayReq.dirY = by;
          relayReq.procCoeff = 0.25;
          relayReq.color = facetColor;
          damage.applyDamage(world, relayReq);
          if (world.getSkillRank('pc_ab2_3') > 0) {
            e.fractureMarks = Math.min(12, (e.fractureMarks ?? 0) + 1);
            e.fractureTimer = 4;
          }
        }
      }
    } else {
      // Single Conduit: fire homing shard of Kyoka's current ammo facet!
      const fireShard = (dmg: number) => {
        if (weapons) {
          weapons.spawnPrismShard(world, c.x, c.y, 46, -1, dmg, 0.3, facetColor);
          return;
        }
        const target = world.spatialHash.queryNearest(c.x, c.y, 420);
        if (!target) return;
        const p = world.acquireProjectile();
        if (!p) return;
        const ang = Math.atan2(target.y - c.y, target.x - c.x);
        p.kind = 'arrow';
        p.x = c.x;
        p.y = c.y;
        p.z = 46;
        p.startX = c.x;
        p.startY = c.y;
        p.angle = ang;
        p.baseAngle = ang;
        p.speed = 1120;
        p.vx = Math.cos(ang) * p.speed;
        p.vy = Math.sin(ang) * p.speed;
        p.scale = 0.9;
        p.radius = 18;
        p.collisionScale = 0.95;
        p.trailInterval = 0.014;
        p.arcWidth = 0.4;
        p.damage = dmg;
        p.critChance = world.computedWeaponStats.critChance;
        p.critMultiplier = world.computedWeaponStats.critMultiplier;
        p.knockbackXY = 95;
        p.knockbackZ = 20;
        p.pierceLeft = 1;
        p.maxLife = 0.95;
        p.life = 0.95;
        p.color = facetColor;
        p.coreColor = 0xffffff;
        p.alpha = 1;
        p.homing = true;
        p.procCoeff = 0.25;
        p.prismFacet = facet;
        p.hitCount = 0;
        p.trailCount = 0;
        p.trailStart = 0;
        p.trailTimer = 0;
      };
      fireShard(relayDmg);
      if (overchargeRank > 0 && Math.random() < 0.35 * overchargeRank) {
        fireShard(relayDmg * 0.85);
      }
    }

    // Prism Nova mutation: every 5th proc absorbed bursts radially
    if (novaStacks > 0 && c.procCount % 5 === 0) {
      damage.dealRadialBurst(world, c.x, c.y, c.radius * 0.9, relayDmg * (1.5 + novaStacks * 0.4), facetColor, -1, 180, 90, false, 'ability', 0.25);
    }

    world.events.pushOnce('conduit_relay', c.x, c.y, 44);
    break;
  }
}
