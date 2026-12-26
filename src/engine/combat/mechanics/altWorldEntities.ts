import type { Enemy } from '../../../data/types';
import type { World } from '../../world/World';
import { createDamageRequest } from '../DamagePolicies';
import { applyBurnStack, applySlowEffect } from '../StatusEffectSystem';
import type { DamageSystem } from '../DamageSystem';
import type { WeaponSystem } from '../WeaponSystem';
import { distToSegmentSq, findNearestOtherEnemy } from './geometry';
const wireReq = createDamageRequest('secondaryEffect', {
  source: 'ability',
  target: null!,
  baseDamage: 0,
  dirX: 1,
  dirY: 0,
  color: 0x38bdf8,
});

/** Triggers Melting Barrel puddle detonations when Kyoka vents with SPACE. */
export function detonateMoltenPuddles(world: World, damage: DamageSystem): void {
  let exploded = 0;
  for (let i = 0; i < world.moltenPuddles.length; i++) {
    const mp = world.moltenPuddles[i]!;
    if (!mp.active) continue;
    mp.active = false;
    exploded++;
    damage.dealRadialBurst(
      world,
      mp.x,
      mp.y,
      mp.radius * 1.45,
      mp.damage * 3.2,
      0xd946ef,
      -1,
      220,
      140,
      true,
      'ability',
    );
    world.spawnRingParticle(mp.x, mp.y, 12, 14, mp.radius * 1.45, 0xd946ef, 0.3, true);
    world.spawnParticleBurst(mp.x, mp.y, 14, 12, 0xfef08a, 90, 260, 2, 4.5, 0.14, 0.32, 120, 'ember', true);
  }
  if (exploded > 0) {
    world.addShake(6.5, 0, -1);
    world.events.push('melting_detonate', world.player.x, world.player.y, 16, 0, 0, exploded, 0xd946ef);
  }
}

/** Ticks all alternate loadout world pools (wires, frost panes, airburst bombs, molten puddles, slag posts, rivet pins, wire anchor, bowling cradle). */
export function updateAltWorldEntities(world: World, dt: number, damage: DamageSystem, weapons: WeaponSystem): void {
  const p = world.player;
  if ((p.overStrokeCd ?? 0) > 0) p.overStrokeCd = Math.max(0, (p.overStrokeCd ?? 0) - dt);
  if ((p.triMarkTimer ?? 0) > 0) {
    p.triMarkTimer = Math.max(0, (p.triMarkTimer ?? 0) - dt);
    if (p.triMarkTimer === 0) {
      p.triMark0 = 0;
      p.triMark1 = 0;
      p.triMark2 = 0;
    }
  }

  // Crater Rim delayed outer molten aftershock (Afterburner Vault av_ab1_2a)
  if ((p.craterAftershockTimer ?? 0) > 0) {
    p.craterAftershockTimer = Math.max(0, (p.craterAftershockTimer ?? 0) - dt);
    if (p.craterAftershockTimer === 0) {
      const cx = p.craterAftershockX ?? p.x;
      const cy = p.craterAftershockY ?? p.y;
      const cr = p.craterAftershockRadius ?? 190;
      const cdmg = p.craterAftershockDamage ?? world.computedWeaponStats.damage * 1.6;
      damage.dealRadialBurst(world, cx, cy, cr, cdmg, 0xffd166, -1, 260, 310, true, 'ability');
      world.spawnRingParticle(cx, cy, 10, cr * 0.45, cr * 1.05, 0xff7a18, 0.34, true);
      world.spawnRingParticle(cx, cy, 14, cr * 0.3, cr * 0.85, 0xfef08a, 0.28, true);
      world.spawnParticleBurst(cx, cy, 14, 18, 0xffd166, 90, 290, 2, 5, 0.16, 0.36, 220, 'ember', true);
      world.addShake(8, 0, 1);
      world.events.push('crater_aftershock', cx, cy, 12, 0, 0, 1, 0xff7a18);
    }
  }

  // Weapon-owned alternate-world updates (e.g. Gale Shuriken whiplash/slipknot).
  world.weaponBehavior.updateAltWorld?.(world, dt);

  // Wire Anchor countdown / snap launch
  if ((p.wireAnchorTimer ?? 0) > 0) {
    p.wireAnchorTimer = Math.max(0, (p.wireAnchorTimer ?? 0) - dt);
    if (p.wireAnchorTimer === 0 && (p.wireAnchorTargetId ?? 0) > 0) {
      snapWireAnchor(world, damage);
    }
  }

  // Tick altWires (Slipknot Saw, Tripwire Briar, Rocket Drift Scorch, Snap visuals)
  for (let i = 0; i < world.altWires.length; i++) {
    const w = world.altWires[i]!;
    if (!w.active) continue;
    w.life -= dt;
    if (w.life <= 0) {
      w.active = false;
      continue;
    }
    if (w.kind === 'snap' || w.damage <= 0) continue;
    w.tickTimer -= dt;
    if (w.tickTimer > 0) continue;
    w.tickTimer = w.tickInterval;
    for (let k = 0; k < world.activeEnemyCount; k++) {
      const e = world.enemies[k]!;
      if (e.state !== 'alive' || e.spawnDelay > 0) continue;
      if (distToSegmentSq(e.x, e.y, w.x1, w.y1, w.x2, w.y2) <= (w.width + e.radius) ** 2) {
        wireReq.target = e;
        wireReq.baseDamage = w.damage;
        wireReq.dirX = w.x2 - w.x1;
        wireReq.dirY = w.y2 - w.y1;
        wireReq.color = w.color;
        wireReq.knockbackXY = w.kind === 'briar' ? 140 : 60;
        wireReq.knockbackZ = w.kind === 'scorch' ? 175 : 30;
        wireReq.procCoeff = 0.25;
        damage.applyDamage(world, wireReq);
        if (w.kind === 'briar') {
          const briarRank = world.getSkillRank('bf_ab1_3');
          applySlowEffect(e, 0.9 + 0.3 * briarRank, Math.min(0.7, 0.4 + 0.15 * briarRank));
          if (Math.hypot(e.vx, e.vy) > 220) {
            wireReq.baseDamage = w.damage * (1.55 + 0.25 * briarRank);
            damage.applyDamage(world, wireReq);
            world.spawnRingParticle(e.x, e.y, 12, 6, 36, 0x34d399, 0.18, true);
          }
        }
        if (w.kind === 'scorch') applyBurnStack(e, Math.max(8, w.damage * 0.6), 2.2);
      }
    }
  }

  // Tick frostPanes (shoot-through shatter into piercing ice splinters!)
  for (let i = 0; i < world.frostPanes.length; i++) {
    const fp = world.frostPanes[i]!;
    if (!fp.active) continue;
    fp.life -= dt;
    if (fp.life <= 0 || fp.shattered) {
      fp.active = false;
      continue;
    }
    const cos = Math.cos(fp.angle);
    const sin = Math.sin(fp.angle);
    const px = -sin * fp.halfWidth;
    const py = cos * fp.halfWidth;
    for (let k = 0; k < world.activeProjectileCount; k++) {
      const proj = world.projectiles[k]!;
      if (proj.isAbility || proj.isEcho || (proj.isShuriken && proj.shurikenOrbitTimer)) continue;
      if ((proj.shurikenPaneMask ?? 0) & (1 << i)) continue;
      if (distToSegmentSq(proj.x, proj.y, fp.x - px, fp.y - py, fp.x + px, fp.y + py) <= 22 * 22) {
        fp.shattered = true;
        fp.active = false;
        world.spawnRingParticle(fp.x, fp.y, 24, 10, 92, 0x67e8f9, 0.28, true);
        world.spawnParticleBurst(fp.x, fp.y, 24, 18, 0xa5f3fc, 110, 320, 2, 5, 0.16, 0.34, 80, 'shard', true);
        world.events.push('frost_pane_shatter', fp.x, fp.y, 24, cos, sin, 1, 0x67e8f9);
        for (let s = -2; s <= 2; s++) {
          const ang = fp.angle + s * 0.14;
          const sp = weapons.fireWeaponProjectile(world, fp.x, fp.y, 24, ang, s + 2, false, true, {
            damage: fp.damage,
            area: 0.9,
            radius: 18,
            speed: 1180,
            life: 0.56,
            knockbackXY: 160,
            knockbackZ: 45,
            pierce: 3,
            critChance: world.computedWeaponStats.critChance + 0.15,
            critMultiplier: world.computedWeaponStats.critMultiplier,
            procCoeff: 0.4,
            color: 0x67e8f9,
            coreColor: 0xffffff,
          });
          if (sp) sp.shurikenPaneMask = 1 << i;
        }
        const cnt = world.spatialHash.queryRadius(fp.x + cos * 90, fp.y + sin * 90, 140, world.queryScratch);
        for (let m = 0; m < cnt; m++) {
          const e = world.queryScratch[m]!;
          if (e.state === 'alive') applySlowEffect(e, 2.5, 0.5);
        }
        break;
      }
    }
  }

  // Tick airburstBombs (falling magma canisters that bounce once & erupt!)
  for (let i = 0; i < world.airburstBombs.length; i++) {
    const b = world.airburstBombs[i]!;
    if (!b.active) continue;
    b.timer -= dt;
    b.vz -= 680 * dt;
    b.z += b.vz * dt;
    if (b.z <= 8 && b.vz < 0) {
      b.z = 8;
      if (!b.bounced) {
        b.bounced = true;
        b.vz = 210;
        world.spawnRingParticle(b.x, b.y, 8, 8, 36, 0xff7a18, 0.16, true);
      } else {
        b.vz = 0;
      }
    }
    if (b.timer <= 0) {
      b.active = false;
      damage.dealRadialBurst(world, b.x, b.y, b.radius, b.damage, 0xff7a18, -1, 180, 220, true, 'ability');
      world.spawnRingParticle(b.x, b.y, 12, 10, b.radius, 0xff7a18, 0.28, true);
      world.spawnParticleBurst(b.x, b.y, 14, 12, 0xfef08a, 80, 260, 2, 4.8, 0.14, 0.3, 180, 'ember', true);
      world.events.pushOnce('airburst_pop', b.x, b.y, 14);
    }
  }

  // Tick moltenPuddles (Melting Barrel)
  for (let i = 0; i < world.moltenPuddles.length; i++) {
    const mp = world.moltenPuddles[i]!;
    if (!mp.active) continue;
    mp.life -= dt;
    if (mp.life <= 0) {
      mp.active = false;
      continue;
    }
    mp.tickTimer -= dt;
    if (mp.tickTimer > 0) continue;
    mp.tickTimer = 0.45;
    const cnt = world.spatialHash.queryRadius(mp.x, mp.y, mp.radius, world.queryScratch);
    for (let k = 0; k < cnt; k++) {
      const e = world.queryScratch[k]!;
      if (e.state !== 'alive') continue;
      e.fractureMarks = Math.min(16, (e.fractureMarks ?? 0) + 1);
      e.fractureTimer = 4;
      applyBurnStack(e, Math.max(8, mp.damage * 0.7), 2.0);
    }
  }

  // Tick slagPosts (block enemy shots & serve as wall-slam surfaces for bowled enemies!)
  for (let i = 0; i < world.slagPosts.length; i++) {
    const sp = world.slagPosts[i]!;
    if (!sp.active) continue;
    sp.life -= dt;
    if (sp.life <= 0 || sp.hp <= 0) {
      sp.active = false;
      world.spawnParticleBurst(sp.x, sp.y, 20, 10, 0xff7a18, 60, 190, 2, 4.5, 0.14, 0.3, 160, 'ember', true);
      continue;
    }
    let ei = 0;
    while (ei < world.activeEnemyProjectileCount) {
      const ep = world.enemyProjectiles[ei]!;
      if (Math.hypot(ep.x - sp.x, ep.y - sp.y) <= sp.radius + ep.radius) {
        sp.hp--;
        world.spawnParticleBurst(ep.x, ep.y, ep.z, 6, 0xffd166, 50, 170, 1.8, 3.6, 0.1, 0.22, 120, 'spark', true);
        world.releaseEnemyProjectile(ei);
        continue;
      }
      ei++;
    }
  }

  // Enemy updates: Rivet Gun pin & Newton's Cradle momentum transfer bowling & Slag Post slams!
  const cradleStacks = world.getMutationStacks('piston_chain');
  const rivetStacks = world.getMutationStacks('thermite_spike');
  const railBowlingRank = world.getSkillRank('fp_wpn_2a');
  const rampartRank = world.getSkillRank('av_ab1_2b');
  for (let i = 0; i < world.activeEnemyCount; i++) {
    const e = world.enemies[i]!;
    if (e.state !== 'alive') continue;
    if ((e.prismCageCd ?? 0) > 0) e.prismCageCd = Math.max(0, (e.prismCageCd ?? 0) - dt);
    if ((e.cradleCd ?? 0) > 0) e.cradleCd = Math.max(0, (e.cradleCd ?? 0) - dt);
    if ((e.crosswindTimer ?? 0) > 0) e.crosswindTimer = Math.max(0, (e.crosswindTimer ?? 0) - dt);

    if ((e.rivetTimer ?? 0) > 0) {
      e.rivetTimer = Math.max(0, (e.rivetTimer ?? 0) - dt);
      e.x = e.rivetX ?? e.x;
      e.y = e.rivetY ?? e.y;
      e.vx = 0;
      e.vy = 0;
    }

    if (!world.weaponBehavior.launchesEnemyCollisions && !cradleStacks && !rivetStacks) continue;
    const speed = Math.hypot(e.vx, e.vy);
    if (speed > 260 && (e.maulFlight ?? 0) > 0) {
      // Slag Post wall-slam check
      for (let s = 0; s < world.slagPosts.length; s++) {
        const sp = world.slagPosts[s]!;
        if (!sp.active || (e.cradleCd ?? 0) > 0) continue;
        if (Math.hypot(e.x - sp.x, e.y - sp.y) <= e.radius + sp.radius) {
          e.cradleCd = 0.25;
          sp.hp--;
          wireReq.target = e;
          wireReq.baseDamage = world.computedWeaponStats.damage * (1.1 + 0.3 * rampartRank);
          wireReq.dirX = -e.vx;
          wireReq.dirY = -e.vy;
          wireReq.color = 0xffd166;
          damage.applyDamage(world, wireReq);
          applyBurnStack(e, 14, 3.0);
          world.spawnParticleBurst(sp.x, sp.y, 20, 8, 0xff7a18, 60, 210, 2, 4.2, 0.14, 0.28, 160, 'ember', true);
          world.spawnRingParticle(sp.x, sp.y, 20, 8, 56, 0xffd166, 0.22, true);
          world.events.pushOnce('rail_bowling_clang', sp.x, sp.y, 20);
        }
      }

      // Rail Bowling (fp_wpn_2a) molten collision sparks & pressure gain when slamming enemies together!
      if (railBowlingRank > 0 && (e.cradleCd ?? 0) <= 0 && cradleStacks <= 0) {
        const hit = findNearestOtherEnemy(world, e.x, e.y, e.radius + 24, e.id);
        if (hit && hit.state === 'alive' && (hit.cradleCd ?? 0) <= 0) {
          e.cradleCd = 0.18;
          p.momentum = Math.min(1, p.momentum + 0.05 * railBowlingRank);
          wireReq.target = hit;
          wireReq.baseDamage = world.computedWeaponStats.damage * (0.25 + 0.35 * railBowlingRank);
          wireReq.dirX = e.vx / speed;
          wireReq.dirY = e.vy / speed;
          wireReq.color = 0xfdba74;
          damage.applyDamage(world, wireReq);
          world.spawnRingParticle(hit.x, hit.y, 18, 6, 44, 0xffd166, 0.18, true);
          world.events.pushOnce('rail_bowling_clang', hit.x, hit.y, 18);
        }
      }

      // Newton's Cradle & Rivet Gun enemy-to-enemy collision!
      if ((e.cradleCd ?? 0) <= 0) {
        const hit = findNearestOtherEnemy(world, e.x, e.y, e.radius + 26, e.id);
        if (hit && hit.state === 'alive' && (hit.cradleCd ?? 0) <= 0) {
          if ((hit.rivetTimer ?? 0) > 0 && rivetStacks > 0) {
            // Slam into riveted enemy acting as a mini-pillar!
            e.cradleCd = 0.24;
            const slamDmg = world.computedWeaponStats.damage * (1.2 + rivetStacks * 0.2);
            wireReq.target = e;
            wireReq.baseDamage = slamDmg;
            wireReq.color = 0xef4444;
            damage.applyDamage(world, wireReq);
            wireReq.target = hit;
            wireReq.baseDamage = slamDmg;
            wireReq.color = 0xef4444;
            damage.applyDamage(world, wireReq);
            world.spawnRingParticle(hit.x, hit.y, 22, 10, 68, 0xef4444, 0.24, true);
            world.addShake(5.5, 0, -1);
            world.events.pushOnce('cradle_clack', hit.x, hit.y, 22);
          } else if (cradleStacks > 0 && (e.cradleChain ?? 0) < 5) {
            // Transfer momentum: first enemy stops dead, rear enemy rockets forward at 1.4x speed!
            const boost = 1.4 + (cradleStacks - 1) * 0.15;
            const dirX = e.vx / speed;
            const dirY = e.vy / speed;
            hit.vx = dirX * Math.min(1250, speed * boost);
            hit.vy = dirY * Math.min(1250, speed * boost);
            hit.vz = Math.max(hit.vz, 120);
            hit.maulFlight = 0.6;
            hit.cradleChain = (e.cradleChain ?? 0) + 1;
            hit.cradleCd = 0.08;
            e.vx *= 0.05;
            e.vy *= 0.05;
            e.maulFlight = 0;
            e.cradleCd = 0.25;
            wireReq.target = hit;
            wireReq.baseDamage = world.computedWeaponStats.damage * (1.1 + cradleStacks * 0.15);
            wireReq.dirX = dirX;
            wireReq.dirY = dirY;
            wireReq.color = 0xfef08a;
            damage.applyDamage(world, wireReq);
            world.spawnRingParticle(hit.x, hit.y, 20, 8, 52, 0xfef08a, 0.2, true);
            world.addShake(4.2, dirX, dirY);
            world.events.pushOnce('cradle_clack', hit.x, hit.y, 20);
          }
        }
      }
    }
  }
}

/** Wire Anchor snap-reel burst (also callable early on SPACE recast!). */
export function snapWireAnchor(
  world: World,
  damage: DamageSystem | null,
  burstFn?: (
    x: number,
    y: number,
    r: number,
    dmg: number,
    color: number,
    excludeId: number,
    kbXY: number,
    kbZ: number,
  ) => void,
): boolean {
  const p = world.player;
  const tid = p.wireAnchorTargetId ?? 0;
  if (tid <= 0) return false;
  p.wireAnchorTargetId = 0;
  p.wireAnchorTimer = 0;
  let target: Enemy | null = null;
  for (let i = 0; i < world.activeEnemyCount; i++) {
    const e = world.enemies[i]!;
    if (e.state === 'alive' && e.id === tid) {
      target = e;
      break;
    }
  }
  if (!target) return false;
  target.wireAnchorTimer = 0;
  const stacks = Math.max(1, world.getMutationStacks('wire_anchor'));
  const dmg = world.computedWeaponStats.damage * (2.6 + stacks * 0.65);
  world.spawnLightningBolt(p.x, p.y, 24, target.x, target.y, target.z + 24, 0x6ee7b7, 0.22);
  world.spawnRingParticle(target.x, target.y, target.z + 20, 12, 92, 0x2dd4bf, 0.28, true);
  world.addShake(6, 0, -1);
  world.addHitStop(0.03);
  if (burstFn) {
    burstFn(target.x, target.y, 92, dmg, 0x2dd4bf, -1, 200, 320);
  } else if (damage) {
    damage.dealRadialBurst(world, target.x, target.y, 92, dmg, 0x2dd4bf, -1, 200, 320, true, 'ability');
  }
  world.events.push('wire_anchor_snap', target.x, target.y, target.z + 20, 0, 0, stacks, 0x2dd4bf);
  return true;
}
