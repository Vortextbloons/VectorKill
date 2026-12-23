import type { PrismMineState, WeaponCombatPort, WeaponUpdateContext } from '../../weaponBehavior';
import type { WeaponWorld } from '../../../engine/world/WorldPorts';
import { damagePillar } from '../../../engine/physics/WorldObstacles';
import { MAX_PRISM_MINES, getFacetProfile } from './config';
import type { PrismLockRifle } from './PrismLockRifle';

export function createMineSlot(): PrismMineState {
  return {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    facet: 0,
    timer: 0,
    maxTimer: 1.1,
    radius: 135,
    damage: 25,
    spin: 0,
  };
}

export function spawnPrismMine(host: PrismLockRifle, world: WeaponWorld, angle: number): void {
  let slot: PrismMineState | null = null;
  for (let i = 0; i < MAX_PRISM_MINES; i++) {
    if (!host.mines[i]!.active) {
      slot = host.mines[i]!;
      break;
    }
  }
  if (!slot) slot = host.mines[0]!;
  const p = world.player;
  slot.active = true;
  slot.x = p.x + Math.cos(angle) * 24;
  slot.y = p.y + Math.sin(angle) * 24;
  slot.z = 22;
  slot.vx = Math.cos(angle) * 260;
  slot.vy = Math.sin(angle) * 260;
  slot.vz = 175;
  slot.facet = host.facet;
  slot.timer = 1.1;
  slot.maxTimer = 1.1;
  slot.radius = 148;
  slot.damage = Math.round(world.computedWeaponStats.damage * 5.0);
  slot.spin = 0;
  host.hasArmedMine = true;
}
export function detonateMine(
  host: PrismLockRifle,
  world: WeaponWorld,
  mine: PrismMineState,
  port: WeaponCombatPort,
): void {
  mine.active = false;
  const prof = getFacetProfile(mine.facet);
  world.events.push('prism_mine_boom', mine.x, mine.y, 18, 0, 0, mine.facet, prof.color);
  world.spawnRingParticle(mine.x, mine.y, 14, 14, mine.radius, prof.color, 0.36, true);
  world.spawnRingParticle(mine.x, mine.y, 18, 8, mine.radius * 0.65, 0xffffff, 0.24, true);
  world.spawnParticleBurst(mine.x, mine.y, 18, 20, prof.color, 90, 320, 2.2, 5.5, 0.16, 0.42, 180, 'shard', true);
  world.addShake(6.5, 0, 1);
  world.addHitStop(0.025);

  const cnt = world.spatialHash.queryRadius(mine.x, mine.y, mine.radius, host.enemyScratch);
  for (let i = 0; i < cnt; i++) {
    const e = host.enemyScratch[i]!;
    if (e.state !== 'alive' || e.spawnDelay > 0) continue;
    if (mine.facet === 0) host.applyFractureMarks(world, e, 5);
    host.splashReq.target = e;
    host.splashReq.baseDamage = mine.facet === 1 ? Math.round(mine.damage * 1.45) : mine.damage;
    host.splashReq.dirX = e.x - mine.x;
    host.splashReq.dirY = e.y - mine.y;
    host.splashReq.knockbackXY = mine.facet === 1 ? 340 : 210;
    host.splashReq.knockbackZ = mine.facet === 1 ? 180 : 95;
    host.splashReq.procCoeff = 0.85;
    host.splashReq.color = prof.color;
    host.splashReq.coreColor = prof.coreColor;
    host.splashReq.critChance = world.computedWeaponStats.critChance + (mine.facet === 2 ? 0.3 : 0);
    port.applyDamage(host.splashReq);
  }

  if (mine.facet === 1) {
    for (let i = 0; i < world.pillars.length; i++) {
      const pil = world.pillars[i]!;
      if (pil.destroyed) continue;
      const dx = pil.x - mine.x;
      const dy = pil.y - mine.y;
      if (dx * dx + dy * dy <= (mine.radius + pil.radius) * (mine.radius + pil.radius)) {
        const d = Math.hypot(dx, dy) || 1;
        damagePillar(world as any, pil, mine.damage * 2.2, dx / d, dy / d);
      }
    }
  } else if (mine.facet === 2) {
    // Lance mine erupts in an 8-way piercing crystal volley!
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const shard = host.fireFacetShard(world, port, mine.x, mine.y, 20, a, 2, true, 0.9, 1.0);
      if (shard) {
        shard.pierceLeft += 2;
        shard.maxLife = 0.55;
        shard.life = 0.55;
      }
    }
  }
}
export function tickPrismMines(host: PrismLockRifle, world: WeaponWorld, ctx: WeaponUpdateContext, dt: number): void {
  const enemyScratch = host.enemyScratch;
  let anyMine = false;
  for (let i = 0; i < MAX_PRISM_MINES; i++) {
    const m = host.mines[i]!;
    if (!m.active) continue;
    anyMine = true;
    m.spin += dt * 7.5;
    m.timer -= dt;
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    m.vx *= Math.exp(-3.4 * dt);
    m.vy *= Math.exp(-3.4 * dt);
    m.vz -= 680 * dt;
    m.z += m.vz * dt;
    if (m.z <= 12) {
      m.z = 12;
      if (Math.abs(m.vz) > 40) m.vz = -m.vz * 0.42;
      else m.vz = 0;
    }
    const hx = world.map.halfWidth - 22;
    const hy = world.map.halfHeight - 22;
    m.x = Math.max(-hx, Math.min(hx, m.x));
    m.y = Math.max(-hy, Math.min(hy, m.y));
    const pCnt = world.spatialHash.queryRadius(m.x, m.y, m.radius * 0.85, enemyScratch);
    let trigger = m.timer <= 0;
    for (let k = 0; k < pCnt; k++) {
      const e = enemyScratch[k]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      const dx = m.x - e.x;
      const dy = m.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const resist = 1 - e.displacementResist;
      e.vx += (dx / d) * 180 * resist * dt;
      e.vy += (dy / d) * 180 * resist * dt;
      if (d <= e.radius + 20 && m.timer < m.maxTimer - 0.25) trigger = true;
    }
    if (trigger) host.detonateMine(world, m, ctx);
  }
  host.hasArmedMine = anyMine;
}
