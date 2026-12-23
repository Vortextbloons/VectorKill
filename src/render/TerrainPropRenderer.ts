import { Graphics, Sprite } from 'pixi.js';
import type { Renderer } from './Renderer';
import type { World } from '../engine/world/World';
import { getEnemyArchetype, getEnemyAttack } from '../data/enemies';
import { GEM_COLORS, RARITY_COLORS } from '../data/items';
import { FLASK_RADIUS } from '../data/relicItems';
import { DOME_RADIUS, PAD_RADIUS } from '../data/travelItems';
import { isAirborne } from '../data/procScaling';
import { isInsideNullField } from '../engine/combat/StatusEffectSystem';
import { depthKey, ISO_SCALE_X, ISO_SCALE_Y, shadowScaleForHeight, worldToScreen } from './IsoMath';
import { drawEnemyStatus } from './EnemyRig';
import { drawLoadoutVfx } from './LoadoutVfxRenderer';
import { getMutationDefinition } from '../data/mutations';
import { MUTATION_SIGILS } from '../data/mutationVisuals';
import { isCombatPhase } from '../engine/RunPhases';
import {
  POOL_BLOOD_ORBS,
  POOL_CHESTS,
  POOL_ENEMIES,
  POOL_MIRROR_SILHOUETTES,
  POOL_STORM_COILS,
  POOL_TIME_GHOSTS,
  POOL_XP_GEMS,
} from '../engine/world/World';

export function renderShadows(host: Renderer, world: World): void {
  const g = host.shadowG;
  g.clear();

  // Player shadow + active Shrine/Windstream aura rings
  const pp = worldToScreen(world.player.x, world.player.y, 0);
  const ps = shadowScaleForHeight(world.player.z);
  g.ellipse(pp.sx, pp.sy, 17 * ps, 8.5 * ps).fill({ color: 0x05060a, alpha: 0.48 * ps });
  if (world.player.chillTimer > 0 && isCombatPhase(world.phase)) {
    const cPulse = 0.7 + Math.sin(host.timeSec * 12) * 0.25;
    g.ellipse(pp.sx, pp.sy, 27, 13.5).stroke({ width: 2.2, color: 0x67e8f9, alpha: 0.62 * cPulse });
    g.ellipse(pp.sx, pp.sy, 20, 10).stroke({ width: 1.2, color: 0xe0f7ff, alpha: 0.5 * cPulse });
    for (let k = 0; k < 4; k++) {
      const a = host.timeSec * 1.8 + k * Math.PI * 0.5;
      g.circle(pp.sx + Math.cos(a) * 27, pp.sy + Math.sin(a) * 13.5, 2.2).fill({ color: 0xe0f7ff, alpha: 0.8 });
    }
  }
  if (isCombatPhase(world.phase) && isInsideNullField(world, world.player.x, world.player.y)) {
    const nPulse = 0.6 + Math.sin(host.timeSec * 7) * 0.3;
    g.ellipse(pp.sx, pp.sy, 30, 15).stroke({ width: 2.2, color: 0x8b5cf6, alpha: 0.7 * nPulse });
    for (let k = 0; k < 4; k++) {
      const a = -host.timeSec * 2.1 + k * Math.PI * 0.5;
      const sx = pp.sx + Math.cos(a) * 30;
      const sy = pp.sy + Math.sin(a) * 15;
      g.moveTo(sx, sy - 4)
        .lineTo(sx + 3.4, sy)
        .lineTo(sx, sy + 4)
        .lineTo(sx - 3.4, sy)
        .closePath()
        .fill({ color: 0xd8b4fe, alpha: 0.85 });
    }
  }
  if (world.player.wrathBuffTimer > 0) {
    const pPulse = 0.65 + Math.sin(host.timeSec * 12) * 0.25;
    g.ellipse(pp.sx, pp.sy, 32 * pPulse, 16 * pPulse).stroke({
      width: 2.5,
      color: 0xf97316,
      alpha: 0.35,
    });
  }
  // Ghost Anchor: spectral teal ring that marks the post-vault planted window.
  if (world.player.ghostAnchorTimer > 0) {
    const gPulse = 0.75 + Math.sin(host.timeSec * 18) * 0.25;
    const gAlpha = Math.min(1, world.player.ghostAnchorTimer / 0.4);
    g.ellipse(pp.sx, pp.sy, 30 * gPulse, 15 * gPulse).stroke({
      width: 2.4,
      color: 0x5eead4,
      alpha: 0.78 * gAlpha,
    });
    g.ellipse(pp.sx, pp.sy, 22, 11).stroke({
      width: 1.4,
      color: 0xccfbf1,
      alpha: 0.55 * gAlpha,
    });
    for (let k = 0; k < 4; k++) {
      const a = host.timeSec * 1.8 + (k / 4) * Math.PI * 2;
      const ax = pp.sx + Math.cos(a) * 30 * gPulse;
      const ay = pp.sy + Math.sin(a) * 15 * gPulse;
      g.circle(ax, ay, 2.6).fill({ color: 0xccfbf1, alpha: 0.85 * gAlpha });
    }
  }
  // Bastion Draw: golden planted sigil while standing still / ghost-anchored.
  if (world.skillMechanics.bastionDraw && (world.player.standStillTimer >= 0.15 || world.player.ghostAnchorTimer > 0)) {
    const bPulse = 0.78 + Math.sin(host.timeSec * 11) * 0.22;
    g.ellipse(pp.sx, pp.sy, 34 * bPulse, 17 * bPulse)
      .stroke({ width: 2.2, color: 0xfbbf24, alpha: 0.62 })
      .stroke({ width: 1.0, color: 0xfef08a, alpha: 0.55 });
    for (let k = 0; k < 4; k++) {
      const a = -host.timeSec * 1.4 + (k / 4) * Math.PI * 2;
      const sx = pp.sx + Math.cos(a) * 34 * bPulse;
      const sy = pp.sy + Math.sin(a) * 17 * bPulse;
      g.poly([sx, sy - 4, sx + 4, sy, sx, sy + 4, sx - 4, sy]).fill({ color: 0xfef08a, alpha: 0.85 });
    }
  }

  // Raigo Afterburner Vault: glowing steerable landing zone reticle on ground (z = 0)
  if (world.player.vaultActive && world.player.dashTimer > 0) {
    const vp = worldToScreen(world.player.x, world.player.y, 0);
    const vr = 175 * (1 + world.getSkillRank('av_ab1_2a') * 0.22);
    const rx = vr * ISO_SCALE_X;
    const ry = vr * ISO_SCALE_Y;
    const vPulse = 0.72 + Math.sin(host.timeSec * 22) * 0.28;
    const progress = Math.max(
      0,
      Math.min(1, 1 - world.player.dashTimer / Math.max(0.05, world.player.vaultDuration ?? 0.82)),
    );
    g.ellipse(vp.sx, vp.sy, rx, ry)
      .fill({ color: 0xff7a18, alpha: 0.12 + progress * 0.14 })
      .stroke({ width: 3.0, color: 0xff7a18, alpha: 0.85 * vPulse });
    g.ellipse(vp.sx, vp.sy, rx * (1 - progress * 0.75), ry * (1 - progress * 0.75)).stroke({
      width: 2.0,
      color: 0xfef08a,
      alpha: 0.9,
    });
    g.moveTo(vp.sx - 12, vp.sy)
      .lineTo(vp.sx + 12, vp.sy)
      .moveTo(vp.sx, vp.sy - 6)
      .lineTo(vp.sx, vp.sy + 6)
      .stroke({ width: 2, color: 0xffffff, alpha: 0.9 });
  }

  // Kensei Shadow Echo wind-ghost silhouettes with shrinking countdown rings
  for (let i = 0; i < world.shadowEchoes.length; i++) {
    const echo = world.shadowEchoes[i]!;
    if (!echo.active) continue;
    const ep = worldToScreen(echo.x, echo.y, 0);
    const u = Math.max(0, Math.min(1, echo.timer / Math.max(0.05, echo.maxTimer)));
    const rad = (20 + u * 34) * echo.areaMult;
    g.ellipse(ep.sx, ep.sy, rad * ISO_SCALE_X, rad * ISO_SCALE_Y).stroke({ width: 2.4, color: 0x818cf8, alpha: 0.82 });
    g.ellipse(ep.sx, ep.sy, 16, 8).fill({ color: 0x6366f1, alpha: 0.35 });
    // Spectral stickman ghost silhouette
    g.moveTo(ep.sx, ep.sy - 2)
      .lineTo(ep.sx, ep.sy - 28)
      .stroke({ width: 5, color: 0x818cf8, alpha: 0.65, cap: 'round' });
    g.circle(ep.sx, ep.sy - 36, 7.5)
      .fill({ color: 0xa5b4fc, alpha: 0.58 })
      .stroke({ width: 1.6, color: 0xffffff, alpha: 0.85 });
    g.moveTo(ep.sx, ep.sy - 24)
      .lineTo(ep.sx + Math.cos(echo.angle) * 20, ep.sy - 24 + Math.sin(echo.angle) * 12)
      .stroke({ width: 3.2, color: 0xe0e7ff, alpha: 0.78, cap: 'round' });
  }

  drawLoadoutVfx(g, world, host.timeSec);

  // Pillar shadows (angled subtly to match light direction)
  for (let i = 0; i < world.pillars.length; i++) {
    const pil = world.pillars[i]!;
    if (pil.destroyed) continue;
    const sp = worldToScreen(pil.x, pil.y, 0);
    if (!host.view.contains(sp.sx, sp.sy, 80)) continue;
    g.ellipse(sp.sx + 10, sp.sy + 6, pil.radius * ISO_SCALE_X * 1.15, pil.radius * ISO_SCALE_Y * 1.25).fill({
      color: 0x05060a,
      alpha: 0.46,
    });
  }

  // Enemy shadows
  for (let i = 0; i < world.activeEnemyCount; i++) {
    const e = world.enemies[i]!;
    if (!e.active || e.spawnDelay > 0) continue;
    const sx = (e.x - e.y) * ISO_SCALE_X;
    const sy = (e.x + e.y) * ISO_SCALE_Y;
    if (!host.view.contains(sx, sy, e.radius)) continue;
    const sc = shadowScaleForHeight(e.z);
    const rx = Math.max(8, e.radius * 0.92 * sc);
    host.shadows.draw(host.textures.disc, sx, sy, rx * 2, rx * 0.96, 0x05060a, 0.42 * sc * e.alpha);
  }

  for (let i = 0; i < world.activeEnemyProjectileCount; i++) {
    const ep = world.enemyProjectiles[i]!;
    const sx = (ep.x - ep.y) * ISO_SCALE_X;
    const sy = (ep.x + ep.y) * ISO_SCALE_Y;
    if (!host.view.contains(sx, sy, ep.radius + 10)) continue;
    const size = ep.radius * shadowScaleForHeight(ep.z);
    g.ellipse(sx, sy, size, size * 0.5).fill({ color: 0x05060a, alpha: 0.35 });
  }

  // Airborne gem shadows
  for (let i = 0; i < world.activeGemCount; i++) {
    const gem = world.xpGems[i]!;
    if (!gem.active) continue;
    const sx = (gem.x - gem.y) * ISO_SCALE_X;
    const sy = (gem.x + gem.y) * ISO_SCALE_Y;
    if (!host.view.contains(sx, sy, 16)) continue;
    const sc = shadowScaleForHeight(gem.z);
    const r = 6 + gem.tier * 1.2;
    host.shadows.draw(host.textures.disc, sx, sy, 2 * r * sc, 0.96 * r * sc, 0x05060a, 0.36 * sc);
  }

  host.shadows.finish();

  // World Chest shadows
  for (let i = 0; i < world.activeChestCount; i++) {
    const ch = world.chests[i]!;
    if (!ch.active) continue;
    const cp = worldToScreen(ch.x, ch.y, 0);
    if (!host.view.contains(cp.sx, cp.sy, 60)) continue;
    const sc = shadowScaleForHeight(ch.z);
    g.ellipse(cp.sx, cp.sy, 18 * sc, 9 * sc).fill({ color: 0x05060a, alpha: 0.44 * sc });
  }

  // Storm Coil shadows
  host.ordnanceRenderer.renderShadows(world, g, host.view);
  for (let i = 0; i < world.activeStormCoilCount; i++) {
    const c = world.stormCoils[i]!;
    if (!c.active) continue;
    const cp = worldToScreen(c.x, c.y, 0);
    if (!host.view.contains(cp.sx, cp.sy, 60)) continue;
    g.ellipse(cp.sx, cp.sy, 18, 9).fill({ color: 0x05060a, alpha: 0.46 });
  }

  // Blood Orb shadows
  for (let i = 0; i < world.activeBloodOrbCount; i++) {
    const o = world.bloodOrbs[i]!;
    if (!o.active) continue;
    const op = worldToScreen(o.x, o.y, 0);
    if (!host.view.contains(op.sx, op.sy, 40)) continue;
    const sc = shadowScaleForHeight(o.z);
    g.ellipse(op.sx, op.sy, 8 * sc, 4 * sc).fill({ color: 0x05060a, alpha: 0.36 * sc });
  }

  // Time Ghost shadows
  for (let i = 0; i < world.activeTimeGhostCount; i++) {
    const tg = world.timeGhosts[i]!;
    if (!tg.active) continue;
    const gp = worldToScreen(tg.x, tg.y, 0);
    if (!host.view.contains(gp.sx, gp.sy, 60)) continue;
    g.ellipse(gp.sx, gp.sy, 16, 8).fill({ color: 0x05060a, alpha: 0.3 });
  }

  // Mirror Silhouette shadows
  for (let i = 0; i < world.activeMirrorSilhouetteCount; i++) {
    const m = world.mirrorSilhouettes[i]!;
    if (!m.active) continue;
    const mp = worldToScreen(m.x, m.y, 0);
    if (!host.view.contains(mp.sx, mp.sy, 60)) continue;
    g.ellipse(mp.sx, mp.sy, 15, 7.5).fill({ color: 0x05060a, alpha: 0.34 });
  }
}

export function renderPillars(host: Renderer, world: World): void {
  const pal = world.map.palette;
  for (let i = 0; i < world.pillars.length; i++) {
    const pil = world.pillars[i]!;
    const g = host.pillarGraphics[i]!;
    if (pil.destroyed) {
      g.visible = false;
      continue;
    }
    g.visible = true;
    const shake = pil.shakeTimer > 0 ? Math.sin(host.timeSec * 90) * 3.5 : 0;
    const base = worldToScreen(pil.x, pil.y, 0);
    if (!host.view.contains(base.sx, base.sy, 300)) {
      g.visible = false;
      continue;
    }
    g.position.set(base.sx + shake, base.sy);
    g.zIndex = depthKey(pil.x, pil.y);

    const r = pil.radius * 0.92;
    const h = pil.height;
    const dx = r * ISO_SCALE_X;
    const dy = r * ISO_SCALE_Y;
    const flash = pil.hitFlashTimer > 0;
    const dmgFrac = 1 - pil.hp / pil.maxHp;
    const state = flash ? 3 : dmgFrac > 0.55 ? 2 : dmgFrac > 0.25 ? 1 : 0;
    if (host.pillarStates[i] === state) continue;
    host.pillarStates[i] = state;
    g.clear();

    // Left face (lit)
    g.poly([-dx, 0, 0, dy, 0, dy - h, -dx, -h]).fill({
      color: flash ? 0xffffff : pil.sideAColor,
    });
    // Right face (shaded)
    g.poly([0, dy, dx, 0, dx, -h, 0, dy - h]).fill({
      color: flash ? 0xffffff : pil.sideBColor,
    });
    // Top bevel cap
    g.poly([0, -dy - h, dx, -h, 0, dy - h, -dx, -h])
      .fill({ color: flash ? 0xffffff : pil.topColor })
      .stroke({ width: 1.5, color: 0x64748b, alpha: 0.55 });

    // Decorative district accent band
    if (!flash) {
      g.moveTo(-dx, -h * 0.72)
        .lineTo(0, dy - h * 0.72)
        .lineTo(dx, -h * 0.72)
        .stroke({ width: 4, color: pil.accentColor, alpha: 0.78 });
    }

    // Cracks proportional to damage taken
    if (dmgFrac > 0.25 && !flash) {
      g.moveTo(-dx * 0.5, -h * 0.65)
        .lineTo(-dx * 0.25, -h * 0.42)
        .lineTo(-dx * 0.42, -h * 0.2)
        .stroke({ width: 2, color: pal.pillarCrack, alpha: 0.85 });
    }
    if (dmgFrac > 0.55 && !flash) {
      g.moveTo(dx * 0.25, -h * 0.8)
        .lineTo(dx * 0.52, -h * 0.5)
        .lineTo(dx * 0.22, -h * 0.24)
        .stroke({ width: 2.4, color: pal.pillarCrack, alpha: 0.92 });
      g.moveTo(-dx * 0.1, dy - h * 0.95)
        .lineTo(dx * 0.15, dy - h * 0.4)
        .stroke({ width: 2, color: 0xf59e0b, alpha: 0.45 });
    }
  }
}
