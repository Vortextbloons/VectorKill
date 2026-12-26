import type { World } from '../../world/World';
import type { DamageSystem } from '../DamageSystem';
import { createDamageRequest } from '../DamagePolicies';
import type { WeaponSystem } from '../WeaponSystem';
import { distToSegmentSq } from './geometry';
const echoReq = createDamageRequest('ability', {
  source: 'ability',
  target: null!,
  baseDamage: 0,
  dirX: 1,
  dirY: 0,
  color: 0x818cf8,
});

/** Records an attack or ability cast toward Kensei's 3-beat Shadow Echo passive. */
export function recordShadowEchoAction(world: World, kind: 'weapon' | 'ability0' | 'ability1', angle: number): void {
  if (world.character.passive.id !== 'shadow_echo') return;
  const p = world.player;
  const next = (p.shadowEchoCount ?? 0) + 1;
  const prevKind = p.shadowEchoLastKind ?? kind;
  const prevAngle = p.shadowEchoLastAngle ?? angle;
  p.shadowEchoLastKind = kind;
  p.shadowEchoLastAngle = angle;

  // Keep a short trailing position snapshot for Encore Line domino spawns
  if (p.shadowEchoHistX === undefined || p.shadowEchoHistY === undefined) {
    p.shadowEchoHistX = p.x;
    p.shadowEchoHistY = p.y;
  }

  if (next >= 3) {
    p.shadowEchoCount = 0;
    const relayStacks = world.getMutationStacks('ghost_relay');
    const spawnX = p.x;
    const spawnY = p.y;

    // Check Ghost Relay BEFORE spawning: swap with an existing active waiting ghost nearby!
    let relayPartner: (typeof world.shadowEchoes)[number] | null = null;
    if (relayStacks > 0) {
      const linkR = 230 + relayStacks * 35;
      for (let i = 0; i < world.shadowEchoes.length; i++) {
        const g = world.shadowEchoes[i]!;
        if (!g.active || g.isRelayBonus) continue;
        if (Math.hypot(g.x - spawnX, g.y - spawnY) <= linkR) {
          relayPartner = g;
          break;
        }
      }
    }

    if (relayPartner) {
      const ox = relayPartner.x;
      const oy = relayPartner.y;
      relayPartner.x = spawnX;
      relayPartner.y = spawnY;
      world.spawnShadowEcho(ox, oy, prevAngle, prevKind, 0.5);
      // Midpoint bonus cross-burst echo!
      const midX = (ox + spawnX) * 0.5;
      const midY = (oy + spawnY) * 0.5;
      const cross = world.spawnShadowEcho(midX, midY, prevAngle, 'ability1', 0.34, true);
      cross.powerMult *= 0.85 + relayStacks * 0.2;
      world.spawnLightningBolt(ox, oy, 26, spawnX, spawnY, 26, 0x6366f1, 0.28);
      world.spawnRingParticle(midX, midY, 22, 10, 88, 0xc7d2fe, 0.3, true);
      world.events.push('ghost_relay', midX, midY, 24, spawnX - ox, spawnY - oy, relayStacks, 0x818cf8);
    } else if (world.hasSkill('se_pas_key')) {
      // Encore Line keystone: 3-ghost domino line escalating in power (100% -> 125% -> 160%!)
      const hx = p.shadowEchoHistX ?? spawnX;
      const hy = p.shadowEchoHistY ?? spawnY;
      const dx = spawnX - hx;
      const dy = spawnY - hy;
      const dist = Math.hypot(dx, dy);
      const startX = dist > 40 ? hx : spawnX - Math.cos(prevAngle) * 140;
      const startY = dist > 40 ? hy : spawnY - Math.sin(prevAngle) * 140;
      const escalations = [1.0, 1.25, 1.6];
      for (let k = 0; k < 3; k++) {
        const t = k / 2;
        const ghost = world.spawnShadowEcho(
          startX + (spawnX - startX) * t,
          startY + (spawnY - startY) * t,
          prevAngle,
          k === 2 ? prevKind : 'weapon',
          0.34 + k * 0.22,
        );
        ghost.powerMult *= escalations[k]!;
        if (k === 2) ghost.areaMult *= 1.2;
      }
      world.spawnAltWire('snap', startX, startY, spawnX, spawnY, 0.78, 1, 0x818cf8, 8, 99);
    } else {
      world.spawnShadowEcho(spawnX, spawnY, prevAngle, prevKind, 0.5);
    }

    // Twin Tempo (se_pas_1): spawning a ghost grants a quick spectral wind step!
    const tempoRank = world.getSkillRank('se_pas_1');
    if (tempoRank > 0) {
      p.slipstreamTimer = Math.max(p.slipstreamTimer, 0.5 + tempoRank * 0.15);
      p.slipstreamPower = Math.max(p.slipstreamPower ?? 1, 1.1 + tempoRank * 0.05);
    }

    p.shadowEchoHistX = spawnX;
    p.shadowEchoHistY = spawnY;
    world.spawnRingParticle(spawnX, spawnY, 18, 10, 62, 0x818cf8, 0.3, true);
    world.spawnParticleBurst(spawnX, spawnY, 24, 8, 0xa5b4fc, 50, 140, 1.6, 3.4, 0.16, 0.34, 40, 'spark', true);
    world.events.push('shadow_echo_spawn', spawnX, spawnY, 22, Math.cos(prevAngle), Math.sin(prevAngle), 1, 0x818cf8);
  } else {
    p.shadowEchoCount = next;
    if (next === 1) {
      p.shadowEchoHistX = p.x;
      p.shadowEchoHistY = p.y;
    }
  }
}

/** Updates active Shadow Echo wind-ghosts, Decoy Bait shot absorption, Echo Tethers, and Sync Parry. */
export function updateShadowEchoes(world: World, dt: number, damage: DamageSystem, weapons: WeaponSystem): void {
  const p = world.player;
  const stats = world.computedWeaponStats;
  const tetherStacks = world.getMutationStacks('echo_severance');
  const syncStacks = world.getMutationStacks('spectral_haste');
  const decoyRank = world.getSkillRank('se_pas_2a');
  const cadenceRank = world.getSkillRank('se_pas_3');

  for (let i = 0; i < world.shadowEchoes.length; i++) {
    const g = world.shadowEchoes[i]!;
    if (!g.active) continue;

    // Decoy Bait skill node: draw & absorb nearby enemy shots during windup!
    if (decoyRank > 0 && world.activeEnemyProjectileCount > 0) {
      const baitR = 115 + decoyRank * 20;
      const pullR = baitR * 1.65;
      let ei = 0;
      while (ei < world.activeEnemyProjectileCount) {
        const ep = world.enemyProjectiles[ei]!;
        const dx = g.x - ep.x;
        const dy = g.y - ep.y;
        const d = Math.hypot(dx, dy);
        if (d <= baitR) {
          g.absorbedShots++;
          world.spawnRingParticle(g.x, g.y, 26, 6, 36 + g.absorbedShots * 5, 0xc7d2fe, 0.16, true);
          world.spawnParticleBurst(ep.x, ep.y, ep.z, 5, 0xa5b4fc, 40, 140, 1.5, 3, 0.1, 0.22, 20, 'spark', true);
          world.events.push('echo_absorb', g.x, g.y, 26, 0, 0, g.absorbedShots, 0xc7d2fe);
          world.releaseEnemyProjectile(ei);
          continue;
        }
        if (d <= pullR && d > 1) {
          const bend = 480 * dt;
          ep.vx += (dx / d) * bend;
          ep.vy += (dy / d) * bend;
        }
        ei++;
      }
    }

    g.timer -= dt;
    if (g.timer > 0) continue;

    g.active = false;
    const decoyBoost = decoyRank > 0 ? 1 + g.absorbedShots * (0.2 * decoyRank) : 1;
    const decoyArea = decoyRank > 0 ? 1 + Math.min(0.8, g.absorbedShots * (0.05 + 0.05 * decoyRank)) : 1;
    const areaMult = g.areaMult * decoyArea;
    const baseDmg = Math.max(12, Math.round(stats.damage * g.powerMult * decoyBoost));
    const dx = Math.cos(g.angle);
    const dy = Math.sin(g.angle);

    // Phantom Reach (se_pas_2b): pull nearby enemies slightly inward right before slashing!
    const reachRank = world.getSkillRank('se_pas_2b');
    if (reachRank > 0) {
      const pullR = 135 * areaMult;
      const pCnt = world.spatialHash.queryRadius(g.x, g.y, pullR, world.queryScratch);
      for (let k = 0; k < pCnt; k++) {
        const e = world.queryScratch[k]!;
        if (e.state !== 'alive') continue;
        const px = g.x - e.x;
        const py = g.y - e.y;
        const pd = Math.hypot(px, py) || 1;
        e.vx += (px / pd) * (140 + reachRank * 85) * (1 - e.displacementResist);
        e.vy += (py / pd) * (140 + reachRank * 85) * (1 - e.displacementResist);
      }
      world.spawnRingParticle(g.x, g.y, 18, pullR * 0.72, 16, 0x818cf8, 0.2, true);
    }

    // Sync Parry mutation OR Decoy Bait rank 2+ (2+ absorbed shots) OR Encore Line finisher = guaranteed crit!
    let syncCrit = (decoyRank >= 2 && g.absorbedShots >= 2) || (world.hasSkill('se_pas_key') && g.powerMult >= 1.5);
    if (syncStacks > 0) {
      const syncR = 115 * (1 + (syncStacks - 1) * 0.15);
      if (Math.hypot(p.x - g.x, p.y - g.y) <= syncR) {
        syncCrit = true;
        // Erase nearby enemy shots
        let ei = 0;
        let cleared = 0;
        while (ei < world.activeEnemyProjectileCount) {
          const ep = world.enemyProjectiles[ei]!;
          if (Math.hypot(ep.x - g.x, ep.y - g.y) <= syncR * 1.45) {
            world.spawnParticleBurst(ep.x, ep.y, ep.z, 5, 0xe0e7ff, 50, 150, 1.5, 3, 0.1, 0.2, 30, 'spark', true);
            world.releaseEnemyProjectile(ei);
            cleared++;
            continue;
          }
          ei++;
        }
        // Refund 1 choreography beat toward next Echo
        p.shadowEchoCount = Math.min(2, (p.shadowEchoCount ?? 0) + 1);
        world.spawnRingParticle(g.x, g.y, 24, 14, syncR * 1.2, 0xffffff, 0.28, true);
        world.spawnRingParticle(g.x, g.y, 24, 10, syncR * 0.85, 0x818cf8, 0.22, true);
        world.addHitStop(0.032);
        world.addShake(5.5, 0, -1);
        world.events.push('sync_parry', g.x, g.y, 26, 0, 0, 1 + cleared * 0.2, 0xe0e7ff);
      }
    }

    // Echo Tethers mutation: snap cord between player and firing ghost, pulling & cutting enemies in the gap!
    if (tetherStacks > 0) {
      const snapDmg = Math.max(14, Math.round(stats.damage * (1.2 + tetherStacks * 0.2)));
      const midX = (p.x + g.x) * 0.5;
      const midY = (p.y + g.y) * 0.5;
      world.spawnAltWire('snap', p.x, p.y, g.x, g.y, 0.28, 0, 0xa5b4fc, 14, 99);
      world.spawnLightningBolt(p.x, p.y, 24, g.x, g.y, 24, 0xc7d2fe, 0.22);
      const hitW = 34 + tetherStacks * 6;
      for (let k = 0; k < world.activeEnemyCount; k++) {
        const e = world.enemies[k]!;
        if (e.state !== 'alive' || e.spawnDelay > 0) continue;
        if (distToSegmentSq(e.x, e.y, p.x, p.y, g.x, g.y) <= (hitW + e.radius) ** 2) {
          echoReq.target = e;
          echoReq.baseDamage = snapDmg;
          echoReq.dirX = midX - e.x;
          echoReq.dirY = midY - e.y;
          echoReq.canCrit = true;
          echoReq.critChance = syncCrit ? 1 : stats.critChance;
          echoReq.critMultiplier = stats.critMultiplier;
          echoReq.knockbackXY = 280;
          echoReq.knockbackZ = 80;
          damage.applyDamage(world, echoReq);
        }
      }
      world.events.push('echo_tether_snap', midX, midY, 22, g.x - p.x, g.y - p.y, tetherStacks, 0xa5b4fc);
    }

    if (g.actionKind === 'ability1') {
      const r = 195 * areaMult;
      world.spawnRingParticle(g.x, g.y, 20, 16, r, syncCrit ? 0xffffff : 0x818cf8, 0.34, true);
      for (let k = 0; k < 6; k++) {
        world.spawnSlashLine(
          g.x,
          g.y,
          22,
          (k / 6) * Math.PI * 2 + g.angle,
          r * 0.7,
          k % 2 === 0 ? 0xa5b4fc : 0xffffff,
          0.2,
        );
      }
      damage.dealRadialBurst(
        world,
        g.x,
        g.y,
        r,
        Math.round(baseDmg * 1.4 * (syncCrit ? 1.5 : 1)),
        0x818cf8,
        -1,
        220,
        120,
        true,
        'ability',
      );
    } else if (g.actionKind === 'ability0') {
      const endX = g.x + dx * 135;
      const endY = g.y + dy * 135;
      const r = 115 * areaMult;
      world.spawnSlashLine(g.x, g.y, 22, g.angle, 145, syncCrit ? 0xffffff : 0x818cf8, 0.22);
      world.spawnRingParticle(endX, endY, 18, 12, r, 0x22d3ee, 0.3, true);
      damage.dealRadialBurst(
        world,
        endX,
        endY,
        r,
        Math.round(baseDmg * 1.2 * (syncCrit ? 1.5 : 1)),
        0x818cf8,
        -1,
        220,
        115,
        true,
        'ability',
      );
    } else {
      weapons.runShadowEcho(world, g.x, g.y, g.angle, baseDmg, areaMult, syncCrit);
    }

    if (cadenceRank > 0) {
      for (let s = 0; s < 2; s++) {
        const ab = p.abilities[s]!;
        if (ab.charges < ab.maxCharges) {
          ab.cooldownLeft = Math.max(0.05, ab.cooldownLeft - cadenceRank);
        }
      }
      p.weaponCooldownTimer = 0;
      const heal = 3 * cadenceRank;
      if (p.hp < p.maxHp) {
        p.hp = Math.min(p.maxHp, p.hp + heal);
      } else {
        p.shieldMax = Math.max(p.shieldMax, 24);
        p.shieldHp = Math.min(p.shieldMax, p.shieldHp + heal * 2);
      }
      world.spawnLightningBolt(g.x, g.y, 26, p.x, p.y, 26, 0xa5b4fc, 0.22);
      world.events.pushOnce('echo_cadence', p.x, p.y, 26);
    }

    if (world.hasSkill('se_pas_key') && g.powerMult >= 1.5) {
      world.addShake(5.5, dx, dy);
      world.addHitStop(0.024);
    }

    world.spawnRingParticle(g.x, g.y, 20, 14, 78 * areaMult, 0xa5b4fc, 0.24, true);
    world.spawnParticleBurst(g.x, g.y, 22, 10, 0xc7d2fe, 70, 210, 1.8, 3.8, 0.14, 0.28, 60, 'spark', true);
    world.events.push('shadow_echo_trigger', g.x, g.y, 24, dx, dy, 1, 0x818cf8);
  }
}
