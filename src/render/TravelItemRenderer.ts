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

export function renderTravelItems(host: Renderer, world: World): void {
  const t = world.travel;
  const fx = host.itemLinkG;
  const time = host.timeSec;
  const wave = Math.sin(time * 5);
  const relics = world.relics;
  const player = world.player;
  const px = (player.x - player.y) * ISO_SCALE_X;
  const py = (player.x + player.y) * ISO_SCALE_Y;
  if (relics.threads) {
    const strands = Math.min(5, Math.ceil(relics.threads / 2));
    for (let i = 0; i < strands; i++) {
      const phase = time * 6 + (i * Math.PI * 2) / strands;
      const x = px + Math.cos(phase) * 29;
      const y = py - 16 + Math.sin(phase) * 13;
      fx.moveTo(x, y)
        .quadraticCurveTo(
          px + Math.cos(phase - 0.7) * 36,
          y - 10,
          px + Math.cos(phase - 1.4) * 29,
          py - 16 + Math.sin(phase - 1.4) * 13,
        )
        .stroke({ color: 0xf9a8d4, width: 1.6, alpha: 0.78 });
      fx.circle(x, y, 2).fill(0xffeff9);
    }
  }
  if (relics.flasks) {
    const x = px + 24,
      y = py - 54 + 3 * wave;
    fx.circle(x, y, 10).fill({ color: 0x42f5bb, alpha: 0.2 });
    fx.circle(x, y, 6).fill(0x134e4a).stroke({ color: 0xcafff1, width: 1.6 });
    fx.rect(x - 2, y - 9, 4, 5).fill(0xcafff1);
    fx.circle(x, y + 1, 4).fill(0x42f5bb);
  }
  for (let i = 0; i < relics.pools.length; i++) {
    const pool = relics.pools[i]!;
    if (!pool.life) continue;
    const x = (pool.x - pool.y) * ISO_SCALE_X,
      y = (pool.x + pool.y) * ISO_SCALE_Y;
    const r = FLASK_RADIUS * Math.SQRT2 * ISO_SCALE_X;
    if (!host.view.contains(x, y, r + 48)) continue;
    const alpha = Math.min(1, pool.life * 3);
    fx.ellipse(x, y, r, r / 2)
      .fill({ color: 0x0fbf91, alpha: 0.2 * alpha })
      .stroke({ color: 0x42f5bb, width: 2, alpha });
    for (let j = 0; j < 9; j++) {
      const age = (time * 0.86 + j * 0.39) % 1;
      const radius = r * (0.32 + (j % 3) * 0.26);
      const u = x + Math.cos(j * 2.4) * radius;
      const v = y + (Math.sin(j * 2.4) * radius) / 2 - age * 22;
      fx.moveTo(u - 3, v)
        .lineTo(u + 3, v)
        .moveTo(u, v - 3)
        .lineTo(u, v + 3)
        .stroke({ color: 0xcafff1, width: 2, alpha: alpha * Math.sin(age * Math.PI) });
    }
  }
  const crane = host.craneG;
  const straw = host.strawG;
  crane.visible =
    t.crane > 0 && host.view.contains((t.craneX - t.craneY) * ISO_SCALE_X, (t.craneX + t.craneY) * ISO_SCALE_Y, 140);
  straw.visible =
    t.decoy > 0 && host.view.contains((t.strawX - t.strawY) * ISO_SCALE_X, (t.strawX + t.strawY) * ISO_SCALE_Y, 120);
  if (crane.visible) {
    const x = (t.craneX - t.craneY) * ISO_SCALE_X;
    const y = (t.craneX + t.craneY) * ISO_SCALE_Y;
    host.shadowG.ellipse(x, y, 14, 6).fill({ color: 0x101328, alpha: 0.45 });
    crane.position.set(x, y - 48 - wave * 5);
    crane.zIndex = depthKey(t.craneX, t.craneY);
    crane.scale.x = Math.cos(world.elapsedSeconds * 2.2 + Math.PI / 4) > 0 ? -1 : 1;
    const wing = Math.sin(time * 9) * 12;
    crane.clear();
    crane
      .moveTo(-5, 1)
      .lineTo(10, -14 - wing)
      .lineTo(8, 2)
      .fill(0xa6bad8);
    crane
      .moveTo(-22, -4)
      .lineTo(6, -1)
      .lineTo(14, -15)
      .lineTo(22, -10)
      .lineTo(15, -11)
      .lineTo(6, 7)
      .lineTo(-7, 5)
      .fill(0xfffcdf);
    crane
      .moveTo(-7, 5)
      .lineTo(-17, -14 - wing)
      .lineTo(6, 0)
      .fill(0xffffff);
    crane.moveTo(-7, 5).lineTo(6, 0).lineTo(6, 7).fill(0xb4c6ec);
    crane.moveTo(14, -15).lineTo(22, -10).lineTo(15, -11).fill(0xf05240);
    if (t.catchCD <= 0) crane.circle(4, 1, 3).fill(0xfbbf24);
  }
  if (straw.visible) {
    const x = (t.strawX - t.strawY) * ISO_SCALE_X;
    const y = (t.strawX + t.strawY) * ISO_SCALE_Y;
    host.shadowG.ellipse(x, y, 18, 8).fill({ color: 0x120e09, alpha: 0.5 });
    straw.position.set(x, y);
    straw.zIndex = depthKey(t.strawX, t.strawY);
    straw.rotation = wave * 0.075;
    straw.clear().moveTo(0, 0).lineTo(0, -40).moveTo(-21, -28).lineTo(21, -28).stroke({ width: 5, color: 0x774224 });
    for (let i = -4; i <= 4; i++)
      straw
        .moveTo(i * 1.6, -32)
        .lineTo(i * 3, -9 + Math.sin(i * 4 + time * 7) * 2)
        .stroke({ width: 3, color: i % 2 ? 0xd39437 : 0xfcd779 });
    straw.circle(0, -40, 10).fill(0xffdf91);
    straw.moveTo(-17, -44).lineTo(0, -56).lineTo(17, -44).fill(0xbd7926);
    straw.moveTo(-5, -42).lineTo(-1, -39).moveTo(5, -42).lineTo(1, -39).stroke({ width: 2, color: 0x402218 });
    straw
      .moveTo(-9, -32)
      .lineTo(10, -32)
      .lineTo(23, -38 + wave * 4)
      .stroke({ width: 4, color: 0xf04434 });
    fx.ellipse(x, y, 37 + wave * 7, 17 + wave * 3).stroke({ color: 0xfbbf24, width: 2, alpha: 0.6 });
  }
  // Project a world-space circle using the lengths of the two isometric basis rows.
  for (let i = 0; i < t.pads.length; i++) {
    const pad = t.pads[i]!;
    if (pad.life <= 0) continue;
    const x = (pad.x - pad.y) * ISO_SCALE_X,
      y = (pad.x + pad.y) * ISO_SCALE_Y;
    const r = PAD_RADIUS * Math.SQRT2 * ISO_SCALE_X;
    if (!host.view.contains(x, y, r + 48)) continue;
    const alpha = Math.min(1, pad.life) * (pad.armed ? 0.95 : 0.48);
    // Stylized layered swirling cloud puffs.
    fx.ellipse(x, y, r, r / 2)
      .fill({ color: 0x38bdf8, alpha: alpha * 0.14 })
      .stroke({ width: 2, color: 0x7dd3fc, alpha });
    for (let c = 0; c < 5; c++) {
      const a = time * 1.2 + c * 1.2566;
      fx.circle(x + Math.cos(a) * r * 0.52, y + Math.sin(a) * r * 0.24, 9 + (c % 2) * 3).fill({
        color: 0xe0f2fe,
        alpha: alpha * 0.28,
      });
    }
    for (let j = -1; j <= 1; j++) {
      const u = x + j * 13 + wave * 3;
      fx.moveTo(u - 5, y - 7)
        .lineTo(u + 4, y)
        .lineTo(u - 5, y + 7)
        .stroke({ width: 2.6, color: 0xbae6fd, alpha });
    }
  }
  const domeX = (t.bellX - t.bellY) * ISO_SCALE_X,
    domeY = (t.bellX + t.bellY) * ISO_SCALE_Y;
  const domeR = DOME_RADIUS * Math.SQRT2 * ISO_SCALE_X;
  if (t.dome > 0 && host.view.contains(domeX, domeY, domeR + 48)) {
    const x = domeX,
      y = domeY;
    const r = domeR;
    const alpha = Math.min(1, t.dome * 2);
    fx.ellipse(x, y, r, r / 2)
      .fill({ color: 0xffca54, alpha: 0.09 * alpha })
      .stroke({ width: 3, color: 0xffdc76, alpha });
    for (let j = 1; j <= 3; j++) {
      const h = j * 0.25 + wave * 0.025;
      const width = r * Math.sqrt(1 - h * h);
      fx.ellipse(x, y - h * r * 0.7, width, width / 2).stroke({ width: 1.4, color: 0xffefbc, alpha: alpha * 0.21 });
    }
    for (let j = 0; j < 16; j++) {
      const a = (j * Math.PI) / 8 + time * 0.3;
      const u = x + r * Math.cos(a),
        v = y + r * 0.5 * Math.sin(a);
      fx.moveTo(u, v)
        .lineTo(u, v - 12 - wave * 4)
        .stroke({ width: 2, color: 0xffe895, alpha });
    }
    for (let i = 0; i < world.activeEnemyProjectileCount; i++) {
      const ep = world.enemyProjectiles[i]!;
      if (ep.atBorder)
        fx.circle((ep.x - ep.y) * ISO_SCALE_X, (ep.x + ep.y) * ISO_SCALE_Y - ep.z, ep.radius + 4).stroke({
          width: 2,
          color: 0xffedb6,
          alpha,
        });
    }
  }
  const p = world.player;
  const x = (p.x - p.y) * ISO_SCALE_X,
    y = (p.x + p.y) * ISO_SCALE_Y - p.z;
  // Traveler's Gourd: bobbing jade flask at the hip showing stored sips.
  if (t.gourd > 0) {
    const gx = x - 18,
      gy = y - 18 + wave * 2.5;
    fx.circle(gx, gy + 3, 5.2)
      .fill({ color: t.sips > 0 ? 0x10b981 : 0x334155, alpha: 0.9 })
      .stroke({ width: 1.4, color: t.sips > 0 ? 0x6ee7b7 : 0x64748b, alpha: 0.9 });
    fx.circle(gx, gy - 2.5, 3.0).fill({ color: t.sips > 0 ? 0x34d399 : 0x475569, alpha: 0.9 });
    for (let i = 0; i < t.sips; i++) fx.circle(gx - 5 + 5 * i, gy - 9, 2.2).fill(0x6ee7b7);
  }
  // Wayfarer's Lantern: warm swinging amber lantern + golden pull threads during zone vacuum.
  if (t.lantern > 0) {
    const lx = x + 20,
      ly = y - 34 + Math.sin(time * 4.5) * 3;
    const flare = t.vacuum > 0 ? 1.7 : 1;
    fx.circle(lx, ly, 9 * flare).fill({ color: 0xf59e0b, alpha: t.vacuum > 0 ? 0.34 : 0.16 });
    fx.poly([lx - 4, ly - 3, lx + 4, ly - 3, lx + 3, ly + 5, lx - 3, ly + 5])
      .fill({ color: 0xfef08a, alpha: 0.94 })
      .stroke({ width: 1.3, color: 0xb45309, alpha: 0.92 });
    if (t.vacuum > 0) {
      let drawn = 0;
      for (let i = 0; i < world.activeGemCount && drawn < 10; i++) {
        const gem = world.xpGems[i]!;
        if (!gem.active) continue;
        const gsx = (gem.x - gem.y) * ISO_SCALE_X;
        const gsy = (gem.x + gem.y) * ISO_SCALE_Y - gem.z - 10;
        if (!host.view.contains(gsx, gsy, 64)) continue;
        fx.moveTo(lx, ly).lineTo(gsx, gsy).stroke({ width: 1.4, color: 0xfbbf24, alpha: 0.42 });
        drawn++;
      }
    }
  }
  // Red-Ink Ledger: calligraphy brush-stroke circle + dripping crimson ink ticks proportional to debt.
  if (t.debt > 0) {
    const ratio = Math.min(1, t.debt / Math.max(1, p.maxHp));
    fx.arc(x, y - 25, 33, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio).stroke({
      width: 4.5,
      color: 0xfb365d,
      alpha: 0.9,
      cap: 'round',
    });
    fx.arc(x, y - 25, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio).stroke({
      width: 1.6,
      color: 0xffb4bc,
      alpha: 0.65,
      cap: 'round',
    });
    const dropY = (time * 36) % 18;
    fx.circle(x + Math.sin(time * 5) * 18, y - 22 + dropY, 2.2).fill({ color: 0xfb365d, alpha: 1 - dropY / 18 });
  }
  // Wind-Chime: hanging fluttering cyan paper strip on graze.
  if (t.chime > 0) {
    const sway = Math.sin(time * 16) * 6;
    fx.moveTo(x - 16, y - 46)
      .lineTo(x - 16 + sway, y - 22)
      .stroke({ width: 3.2, color: 0x67e8f9, alpha: 0.88, cap: 'round' });
    fx.circle(x - 16, y - 48, 3.2).fill(0xe0f2fe);
  }
  if (t.phase > 0) {
    // Swirling white-cyan cloud tufts trailing at feet while phasing.
    for (let j = 0; j < 2; j++) {
      fx.ellipse(x + (j ? -12 : 12) + wave * 4, y - 2, 10, 4.5).fill({ color: 0xe0f2fe, alpha: 0.45 });
    }
  }
}
