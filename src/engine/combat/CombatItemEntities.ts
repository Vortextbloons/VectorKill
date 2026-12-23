import type { DamageRequest, Enemy, MicroEcho, Projectile, TimeGhost } from '../../data/types';
import type { World } from '../world/World';
import { createProjectileSlot } from '../world/EntityFactories';
import type { AbilitySystem } from './AbilitySystem';
import type { CombatHooks } from './CombatHooks';
import { applyDamagePolicyInto, createDamageRequest } from './DamagePolicies';
import type { DamageSystem } from './DamageSystem';
import { updateAltWorldEntities } from './mechanics/altWorldEntities';
import { updatePrismConduits } from './mechanics/prismConduits';
import { updateShadowEchoes } from './mechanics/shadowEcho';
import type { WeaponSystem } from './WeaponSystem';

/** Ticks persistent item entities and micro-echo/ghost replays. */
export class CombatItemEntities {
  private readonly echoProj: Projectile = createProjectileSlot(-1);
  private readonly echoReq: DamageRequest = createDamageRequest('secondaryEffect', {
    source: 'projectile',
    target: null!,
    baseDamage: 0,
    dirX: 0,
    dirY: 0,
  });

  constructor(
    private readonly hooks: CombatHooks,
    private readonly damage: DamageSystem,
    private readonly weapons: WeaponSystem,
    private readonly abilities: AbilitySystem,
  ) {}
  private executeMicroEcho(world: World, echo: MicroEcho): void {
    let target: Enemy | null = null;
    for (let i = 0; i < world.activeEnemyCount; i++) {
      const e = world.enemies[i]!;
      if (e.id !== echo.targetId) continue;
      if (e.state === 'alive' && e.spawnDelay <= 0) target = e;
      break;
    }
    if (!target) {
      const near = world.spatialHash.queryNearest(echo.x, echo.y, 240);
      if (near && near.state === 'alive' && near.spawnDelay <= 0) target = near;
    }
    if (!target) return;

    let dx = echo.dirX;
    let dy = echo.dirY;
    const len = Math.hypot(dx, dy);
    if (!Number.isFinite(len) || len < 0.0001) {
      dx = 1;
      dy = 0;
    } else {
      dx /= len;
      dy /= len;
    }

    const proj = this.echoProj;
    proj.id = echo.id;
    proj.active = true;
    proj.x = echo.x;
    proj.y = echo.y;
    proj.z = echo.z + 20;
    proj.kind = echo.kind;
    proj.damage = echo.damage;
    proj.color = echo.color;
    proj.coreColor = 0xccfbf1;
    proj.procCoeff = echo.procCoeff;
    proj.critChance = 0;
    proj.critMultiplier = 1;
    proj.tags.length = 0;

    world.spawnSlashLine(target.x, target.y, target.z + 24, Math.atan2(dy, dx) + 0.5, 20, echo.color, 0.12);
    world.spawnRingParticle(target.x, target.y, target.z + 18, 4, 20, echo.color, 0.16, true);
    world.spawnParticleBurst(
      target.x,
      target.y,
      target.z + 22,
      4,
      0xccfbf1,
      55,
      160,
      1.6,
      3.2,
      0.1,
      0.22,
      80,
      'spark',
      true,
    );
    world.events.push('reed_echo', target.x, target.y, target.z + 24, dx, dy, 1, echo.color);

    const req = applyDamagePolicyInto(this.echoReq, 'secondaryEffect', {
      source: 'projectile',
      target: target!,
      baseDamage: echo.damage,
      dirX: dx,
      dirY: dy,
      canCrit: false,
      applySourceModifiers: false,
      applyTargetModifiers: true,
      triggerOnHitHooks: true,
      triggerOnKillHooks: true,
      triggerPassiveHit: false,
      showDamageNumber: true,
      procCoeff: echo.procCoeff,
      inheritedCritTier: echo.critTier || undefined,
      knockbackXY: 45,
      knockbackZ: 20,
      color: echo.color,
      coreColor: 0xccfbf1,
      emitHitVfx: true,
      emitHitEvent: true,
      isMicroEcho: true,
    });
    const prev = this.hooks.enterWorld(world);
    try {
      this.damage.applyDamage(world, req, proj);
    } finally {
      this.hooks.exitWorld(prev);
    }
  }

  /** Ticks persistent item entities (Storm Coils, Time Ghosts, Mirror Silhouettes, Micro-Echoes, Ordnance). */
  update(world: World, dt: number): void {
    world.ordnance.update(world, dt, this.damage, this.hooks);
    updateShadowEchoes(world, dt, this.damage, this.weapons);
    updatePrismConduits(world, dt, this.damage, this.weapons);
    updateAltWorldEntities(world, dt, this.damage, this.weapons);
    // Decay Spirit Repeater burst timers on active enemies
    for (let k = 0; k < world.activeEnemyCount; k++) {
      const e = world.enemies[k]!;
      if ((e.repeaterBurstTimer ?? 0) > 0) {
        e.repeaterBurstTimer = Math.max(0, (e.repeaterBurstTimer ?? 0) - dt);
        if (e.repeaterBurstTimer === 0) e.repeaterBurstHits = 0;
      }
    }
    let ei = 0;
    while (ei < world.activeMicroEchoCount) {
      const echo = world.microEchoes[ei]!;
      echo.timer -= dt;
      if (echo.timer > 0) {
        ei++;
        continue;
      }
      this.executeMicroEcho(world, echo);
      world.releaseMicroEcho(ei);
    }

    let ci = 0;
    while (ci < world.activeStormCoilCount) {
      const c = world.stormCoils[ci]!;
      c.life -= dt;
      c.bobPhase += dt * 4.5;
      if (c.dropZ > 0) c.dropZ = Math.max(0, c.dropZ - 260 * dt);
      if (c.triggerCooldown > 0) c.triggerCooldown = Math.max(0, c.triggerCooldown - dt);
      if (c.pulseFlashTimer > 0) c.pulseFlashTimer = Math.max(0, c.pulseFlashTimer - dt);
      if (c.life <= 0) {
        world.spawnParticleBurst(c.x, c.y, 26, 6, 0x38bdf8, 40, 120, 1.5, 3, 0.12, 0.24, 60, 'spark', true);
        world.releaseStormCoil(ci);
        continue;
      }
      ci++;
    }

    let gi = 0;
    while (gi < world.activeTimeGhostCount) {
      const g = world.timeGhosts[gi]!;
      g.timer -= dt;
      if (g.timer <= 0) {
        this.replayTimeGhost(world, g);
        world.releaseTimeGhost(gi);
        continue;
      }
      gi++;
    }

    const p = world.player;
    const opp = p.facingAngle + Math.PI;
    let mi = 0;
    while (mi < world.activeMirrorSilhouetteCount) {
      const m = world.mirrorSilhouettes[mi]!;
      m.life -= dt;
      if (m.flashTimer > 0) m.flashTimer = Math.max(0, m.flashTimer - dt);
      if (m.attackPoseTimer > 0) m.attackPoseTimer = Math.max(0, m.attackPoseTimer - dt);
      const targetX = p.x + Math.cos(opp) * 96;
      const targetY = p.y + Math.sin(opp) * 96;
      const blend = 1 - Math.exp(-9 * dt);
      m.x += (targetX - m.x) * blend;
      m.y += (targetY - m.y) * blend;
      m.angle = opp;
      if (m.life <= 0) {
        world.spawnParticleBurst(m.x, m.y, 24, 8, 0xe2e8f0, 50, 140, 1.8, 4, 0.14, 0.28, 70, 'shard', true);
        world.releaseMirrorSilhouette(mi);
        continue;
      }
      mi++;
    }
  }

  private replayTimeGhost(world: World, g: TimeGhost): void {
    const prev = this.hooks.enterWorld(world);
    try {
      this.abilities.replayTimeGhost(world, g);
    } finally {
      this.hooks.exitWorld(prev);
    }
  }
}
