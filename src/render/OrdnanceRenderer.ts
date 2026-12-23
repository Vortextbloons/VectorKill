import { Container, Graphics } from 'pixi.js';
import type { World } from '../engine/world/World';
import { ISO_SCALE_X, ISO_SCALE_Y, depthKey, shadowScaleForHeight, type ViewBounds, worldToScreen } from './IsoMath';

const MAX_BANNER_G = 3;
const MAX_TURRET_G = 2;

/**
 * Procedural 2.5D isometric renderer for the ordnance/deployable item suite.
 * Keeps all Graphics pre-allocated (zero per-frame allocations) and grounds
 * every airborne entity with a z = 0 shadow.
 */
export class OrdnanceRenderer {
  private readonly bannerG: Graphics[] = [];
  private readonly turretG: Graphics[] = [];
  private readonly fxG = new Graphics();

  constructor(entityLayer: Container, vfxLayer: Container) {
    for (let i = 0; i < MAX_BANNER_G; i++) {
      const g = new Graphics();
      g.visible = false;
      entityLayer.addChild(g);
      this.bannerG.push(g);
    }
    for (let i = 0; i < MAX_TURRET_G; i++) {
      const g = new Graphics();
      g.visible = false;
      entityLayer.addChild(g);
      this.turretG.push(g);
    }
    this.fxG.blendMode = 'add';
    vfxLayer.addChild(this.fxG);
  }

  renderShadows(world: World, shadowG: Graphics, view: ViewBounds): void {
    const o = world.ordnance;

    // Banner shadows
    for (let i = 0; i < o.banners.length; i++) {
      const b = o.banners[i]!;
      if (!b.active) continue;
      const sp = worldToScreen(b.x, b.y, 0);
      if (!view.contains(sp.sx, sp.sy, 80)) continue;
      shadowG.ellipse(sp.sx, sp.sy, 16, 7.5).fill({ color: 0x05060a, alpha: 0.45 });
    }

    // Turret shadows
    for (let i = 0; i < o.turrets.length; i++) {
      const t = o.turrets[i]!;
      if (!t.active) continue;
      const sp = worldToScreen(t.x, t.y, 0);
      if (!view.contains(sp.sx, sp.sy, 80)) continue;
      const sc = shadowScaleForHeight(t.dropZ);
      shadowG.ellipse(sp.sx, sp.sy, 19 * sc, 9 * sc).fill({ color: 0x05060a, alpha: 0.48 * sc });
    }

    // Sawblade shadows
    for (let i = 0; i < o.sawblades.length; i++) {
      const s = o.sawblades[i]!;
      if (!s.active) continue;
      const sp = worldToScreen(s.x, s.y, 0);
      if (!view.contains(sp.sx, sp.sy, 60)) continue;
      const sc = shadowScaleForHeight(s.z);
      shadowG.ellipse(sp.sx, sp.sy, 22 * sc, 10 * sc).fill({ color: 0x05060a, alpha: 0.36 * sc });
    }

    // Paper dart shadows
    for (let i = 0; i < o.darts.length; i++) {
      const d = o.darts[i]!;
      if (!d.active) continue;
      const sp = worldToScreen(d.x, d.y, 0);
      if (!view.contains(sp.sx, sp.sy, 40)) continue;
      const sc = shadowScaleForHeight(d.z);
      shadowG.ellipse(sp.sx, sp.sy, 8 * sc, 4 * sc).fill({ color: 0x05060a, alpha: 0.28 * sc });
    }

    // Chime bolt shadows
    for (let i = 0; i < o.chimeBolts.length; i++) {
      const c = o.chimeBolts[i]!;
      if (!c.active) continue;
      const sp = worldToScreen(c.x, c.y, 0);
      if (!view.contains(sp.sx, sp.sy, 40)) continue;
      shadowG.ellipse(sp.sx, sp.sy, 7, 3.5).fill({ color: 0x05060a, alpha: 0.25 });
    }
  }

  render(world: World, timeSec: number, view: ViewBounds): void {
    const o = world.ordnance;
    const fx = this.fxG;
    fx.clear();

    this.renderBanners(world, fx, timeSec, view);
    this.renderTurrets(world, fx, timeSec, view);
    this.renderPowderFuses(o, fx, timeSec, view);
    this.renderMortars(o, fx, timeSec, view);
    this.renderSprings(o, fx, view);
    this.renderSawblades(o, fx, timeSec, view);
    this.renderChimeBolts(o, fx, view);
    this.renderBombs(o, fx, timeSec, view);
    this.renderDarts(o, fx, view);

    // Subtle crimson-gold aura ring around player while standing inside a banner
    if (o.inBanner) {
      const p = world.player;
      const pp = worldToScreen(p.x, p.y, p.z);
      const pulse = 1 + Math.sin(timeSec * 10) * 0.08;
      fx.ellipse(pp.sx, pp.sy, 28 * pulse, 13 * pulse).stroke({ width: 2.2, color: 0xfbbf24, alpha: 0.65 });
      fx.ellipse(pp.sx, pp.sy, 22 * pulse, 10 * pulse).stroke({ width: 1.5, color: 0xef4444, alpha: 0.55 });
    }
  }

  private renderBanners(world: World, fx: Graphics, timeSec: number, view: ViewBounds): void {
    const banners = world.ordnance.banners;
    for (let i = 0; i < banners.length; i++) {
      const b = banners[i]!;
      const g = this.bannerG[i]!;
      if (!b.active) {
        if (g.visible) g.visible = false;
        continue;
      }
      const sp = worldToScreen(b.x, b.y, 0);
      const rx = b.radius * ISO_SCALE_X * Math.SQRT2;
      const ry = b.radius * ISO_SCALE_Y * Math.SQRT2;
      if (!view.contains(sp.sx, sp.sy, Math.max(rx, ry) + 80)) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      g.clear();
      g.position.set(sp.sx, sp.sy);
      g.zIndex = depthKey(b.x, b.y);

      const lifeFrac = Math.max(0, b.life / Math.max(0.01, b.maxLife));
      const fade = Math.min(1, b.life * 2.5);
      const flutter = Math.sin(timeSec * 8.5 + i * 1.7) * 5;
      const flutter2 = Math.sin(timeSec * 12 + i * 2.3) * 3.5;

      // Ground buff ring
      fx.ellipse(sp.sx, sp.sy, rx, ry)
        .fill({ color: 0xdc2626, alpha: 0.08 * fade })
        .stroke({ width: 2.4, color: 0xef4444, alpha: 0.55 * fade });
      // Shrinking duration ring near pole
      fx.ellipse(sp.sx, sp.sy, 26 * lifeFrac + 6, 12 * lifeFrac + 3).stroke({
        width: 2,
        color: 0xfbbf24,
        alpha: 0.65 * fade,
      });
      // Rotating cardinal ticks on outer rim
      for (let k = 0; k < 4; k++) {
        const a = timeSec * 0.65 + (k * Math.PI) / 2;
        const ux = sp.sx + Math.cos(a) * rx;
        const uy = sp.sy + Math.sin(a) * ry;
        fx.circle(ux, uy, 3.2).fill({ color: 0xfbbf24, alpha: 0.8 * fade });
      }

      // Iron-shod banner pole
      g.moveTo(0, 2).lineTo(0, -68).stroke({ width: 4.5, color: 0x475569, alpha: fade, cap: 'round' });
      g.moveTo(-7, 2).lineTo(7, 2).stroke({ width: 3.5, color: 0x1e293b, alpha: fade, cap: 'round' });
      // Golden spearhead finial
      g.poly([0, -78, -5, -67, 5, -67]).fill({ color: 0xfbbf24, alpha: fade });
      // Tattered fluttering crimson cloth
      g.moveTo(1, -63)
        .lineTo(24 + flutter * 0.6, -59 + flutter2 * 0.5)
        .lineTo(34 + flutter, -49)
        .lineTo(22 + flutter * 0.4, -44 + flutter2)
        .lineTo(29 + flutter * 0.8, -33)
        .lineTo(15 + flutter * 0.3, -36)
        .lineTo(1, -29)
        .closePath()
        .fill({ color: 0xdc2626, alpha: 0.94 * fade })
        .stroke({ width: 1.4, color: 0xfbbf24, alpha: 0.9 * fade });
      // Golden emblem stripe on flag
      g.moveTo(5, -52)
        .lineTo(18 + flutter * 0.3, -46)
        .lineTo(5, -40)
        .stroke({ width: 2, color: 0xfde68a, alpha: 0.9 * fade });
    }
  }

  private renderTurrets(world: World, fx: Graphics, timeSec: number, view: ViewBounds): void {
    const turrets = world.ordnance.turrets;
    for (let i = 0; i < turrets.length; i++) {
      const t = turrets[i]!;
      const g = this.turretG[i]!;
      if (!t.active) {
        if (g.visible) g.visible = false;
        continue;
      }
      const sp = worldToScreen(t.x, t.y, t.dropZ);
      const base = worldToScreen(t.x, t.y, 0);
      if (!view.contains(sp.sx, sp.sy, 140)) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      g.clear();
      g.position.set(sp.sx, sp.sy);
      g.zIndex = depthKey(t.x, t.y);

      const lifeFrac = Math.max(0, t.life / Math.max(0.01, t.maxLife));
      const fade = Math.min(1, t.life * 2.5);
      const flash = t.ringFlash > 0;
      const swing = Math.sin(timeSec * 28) * t.swingAngle * 8;

      // Ground duration ring
      fx.ellipse(base.sx, base.sy, 24, 11).stroke({ width: 1.8, color: 0xf59e0b, alpha: 0.3 * fade });
      fx.arc(base.sx, base.sy, 18, -Math.PI * 0.5, -Math.PI * 0.5 + lifeFrac * Math.PI * 2, false).stroke({
        width: 2.2,
        color: 0xfde68a,
        alpha: 0.85 * fade,
      });

      // Tripod brass pedestal
      g.moveTo(-14, 4)
        .lineTo(0, -14)
        .lineTo(14, 4)
        .moveTo(0, 7)
        .lineTo(0, -14)
        .stroke({ width: 4, color: 0x92400e, alpha: fade, cap: 'round' });
      // Frame yoke
      g.moveTo(-12, -16)
        .lineTo(-12, -40)
        .lineTo(12, -40)
        .lineTo(12, -16)
        .stroke({ width: 3.2, color: 0xd97706, alpha: fade, cap: 'round', join: 'round' });
      // Temple bell body (swings on shot)
      const bx = swing;
      const bellCol = flash ? 0xfef9c3 : 0xf59e0b;
      g.moveTo(bx - 11, -18)
        .lineTo(bx - 8, -32)
        .quadraticCurveTo(bx, -39, bx + 8, -32)
        .lineTo(bx + 11, -18)
        .closePath()
        .fill({ color: bellCol, alpha: fade })
        .stroke({ width: 1.8, color: 0xfef3c7, alpha: 0.9 * fade });
      // Clapper
      g.circle(bx * 1.25, -16, 3.2).fill({ color: flash ? 0xffffff : 0x78350f, alpha: fade });
      if (flash) {
        fx.circle(sp.sx + bx, sp.sy - 26, 20).fill({ color: 0xfde68a, alpha: 0.28 });
      }
    }
  }

  private renderBombs(o: World['ordnance'], fx: Graphics, timeSec: number, view: ViewBounds): void {
    for (let i = 0; i < o.bombs.length; i++) {
      const b = o.bombs[i]!;
      if (!b.active) continue;
      const sp = worldToScreen(b.x, b.y, b.z);
      if (!view.contains(sp.sx, sp.sy, 60)) continue;
      const urgency = 1 - b.timer / Math.max(0.01, b.maxTimer);
      const blink = Math.sin(timeSec * (12 + urgency * 34)) > 0;
      const pulse = 1 + urgency * 0.35;
      // Glowing ember aura
      fx.circle(sp.sx, sp.sy, 11 * pulse).fill({ color: blink ? 0xfef08a : 0xf97316, alpha: 0.32 + urgency * 0.28 });
      // Wax seal bomb body
      fx.circle(sp.sx, sp.sy, 6.2).fill({ color: blink ? 0xffedd5 : 0xdc2626, alpha: 0.96 });
      fx.circle(sp.sx, sp.sy, 3.2).fill({ color: 0xfbbf24, alpha: 0.95 });
      // Sputtering fuse spark
      const fsx = sp.sx + Math.sin(timeSec * 30 + i) * 3;
      const fsy = sp.sy - 9 - Math.abs(Math.cos(timeSec * 24 + i)) * 3;
      fx.circle(fsx, fsy, 2.8).fill({ color: 0xffffff, alpha: 0.95 });
    }
  }

  private renderDarts(o: World['ordnance'], fx: Graphics, view: ViewBounds): void {
    for (let i = 0; i < o.darts.length; i++) {
      const d = o.darts[i]!;
      if (!d.active) continue;
      const sp = worldToScreen(d.x, d.y, d.z);
      if (!view.contains(sp.sx, sp.sy, 48)) continue;
      // Project heading vector to screen space
      const sx = (d.vx - d.vy) * ISO_SCALE_X;
      const sy = (d.vx + d.vy) * ISO_SCALE_Y;
      const len = Math.hypot(sx, sy) || 1;
      const fxX = sx / len;
      const fxY = sy / len;
      const px = -fxY;
      const py = fxX;
      // Folded origami dart triangle
      fx.poly([
        sp.sx + fxX * 14,
        sp.sy + fxY * 14,
        sp.sx - fxX * 9 + px * 6,
        sp.sy - fxY * 9 + py * 6,
        sp.sx - fxX * 4,
        sp.sy - fxY * 4,
        sp.sx - fxX * 9 - px * 6,
        sp.sy - fxY * 9 - py * 6,
      ])
        .fill({ color: 0xf8fafc, alpha: 0.96 })
        .stroke({ width: 1.3, color: 0xfbbf24, alpha: 0.8 });
      // Crisp trailing ink streak
      fx.moveTo(sp.sx - fxX * 5, sp.sy - fxY * 5)
        .lineTo(sp.sx - fxX * 26, sp.sy - fxY * 26)
        .stroke({ width: 2, color: 0xe2e8f0, alpha: 0.45 });
    }
  }

  private renderSawblades(o: World['ordnance'], fx: Graphics, timeSec: number, view: ViewBounds): void {
    for (let i = 0; i < o.sawblades.length; i++) {
      const s = o.sawblades[i]!;
      if (!s.active) continue;
      const sp = worldToScreen(s.x, s.y, s.z);
      const r = s.radius * 0.68;
      if (!view.contains(sp.sx, sp.sy, r + 40)) continue;
      const grinding = s.phase === 1;
      const glowCol = grinding ? 0xfbbf24 : 0x94a3b8;
      // Heat/motion halo
      fx.ellipse(sp.sx, sp.sy, r * 1.15, r * 0.62).fill({ color: glowCol, alpha: grinding ? 0.28 : 0.16 });
      // Toothed spinning rim (isometric flattened ellipse)
      const teeth = 10;
      const outerR = r * 1.04;
      const innerR = r * 0.72;
      fx.moveTo(sp.sx + Math.cos(s.spin) * outerR, sp.sy + Math.sin(s.spin) * outerR * 0.56);
      for (let t = 0; t < teeth; t++) {
        const a1 = s.spin + ((t + 0.45) / teeth) * Math.PI * 2;
        const a2 = s.spin + ((t + 1) / teeth) * Math.PI * 2;
        fx.lineTo(sp.sx + Math.cos(a1) * innerR, sp.sy + Math.sin(a1) * innerR * 0.56);
        fx.lineTo(sp.sx + Math.cos(a2) * outerR, sp.sy + Math.sin(a2) * outerR * 0.56);
      }
      fx.closePath()
        .fill({ color: grinding ? 0xffe4b5 : 0xe2e8f0, alpha: 0.92 })
        .stroke({ width: 1.8, color: grinding ? 0xf97316 : 0xffffff, alpha: 0.95 });
      // Inner spinning arbor hub
      fx.ellipse(sp.sx, sp.sy, r * 0.26, r * 0.15).fill({ color: 0x334155, alpha: 0.95 });
      fx.ellipse(sp.sx, sp.sy, r * 0.12, r * 0.07).fill({
        color: 0xfbbf24,
        alpha: grinding ? 0.95 : 0.75 + Math.sin(timeSec * 20) * 0.2,
      });
    }
  }

  private renderChimeBolts(o: World['ordnance'], fx: Graphics, view: ViewBounds): void {
    for (let i = 0; i < o.chimeBolts.length; i++) {
      const b = o.chimeBolts[i]!;
      if (!b.active) continue;
      const sp = worldToScreen(b.x, b.y, b.z);
      if (!view.contains(sp.sx, sp.sy, 40)) continue;
      const sx = (b.vx - b.vy) * ISO_SCALE_X;
      const sy = (b.vx + b.vy) * ISO_SCALE_Y;
      const ang = Math.atan2(sy, sx);
      // Expanding golden sound-wave crescent
      fx.arc(sp.sx, sp.sy, 11, ang - 0.95, ang + 0.95, false).stroke({
        width: 3.4,
        color: 0xfbbf24,
        alpha: 0.9,
        cap: 'round',
      });
      fx.arc(sp.sx, sp.sy, 6.5, ang - 0.85, ang + 0.85, false).stroke({
        width: 2,
        color: 0xfef9c3,
        alpha: 0.95,
        cap: 'round',
      });
    }
  }

  private renderSprings(o: World['ordnance'], fx: Graphics, view: ViewBounds): void {
    for (let i = 0; i < o.springs.length; i++) {
      const s = o.springs[i]!;
      if (!s.active) continue;
      const sp = worldToScreen(s.x, s.y, 0);
      if (!view.contains(sp.sx, sp.sy, 60)) continue;
      const t = 1 - s.life / Math.max(0.01, s.maxLife);
      const height = 10 + Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5) * 40 * (1 - t * 0.35);
      const alpha = Math.max(0, 1 - t);
      // Coiled spring zig-zag popping upward
      fx.moveTo(sp.sx - 8, sp.sy)
        .lineTo(sp.sx + 8, sp.sy - height * 0.22)
        .lineTo(sp.sx - 8, sp.sy - height * 0.44)
        .lineTo(sp.sx + 8, sp.sy - height * 0.66)
        .lineTo(sp.sx - 6, sp.sy - height * 0.88)
        .lineTo(sp.sx, sp.sy - height)
        .stroke({ width: 2.8, color: 0x2dd4bf, alpha, cap: 'round', join: 'round' });
      // Metallic nail cap at top
      fx.ellipse(sp.sx, sp.sy - height, 10, 4.5).fill({ color: 0xccfbf1, alpha });
    }
  }

  private renderMortars(o: World['ordnance'], fx: Graphics, timeSec: number, view: ViewBounds): void {
    for (let i = 0; i < o.mortars.length; i++) {
      const m = o.mortars[i]!;
      if (!m.active) continue;
      const sp = worldToScreen(m.x, m.y, 0);
      const rx = m.radius * ISO_SCALE_X * Math.SQRT2;
      const ry = m.radius * ISO_SCALE_Y * Math.SQRT2;
      if (!view.contains(sp.sx, sp.sy, Math.max(rx, ry) + 120)) continue;

      const frac = Math.max(0, m.timer / Math.max(0.01, m.maxTimer));
      const fillFrac = 1 - frac;

      // Ground danger crater reticle
      fx.ellipse(sp.sx, sp.sy, rx, ry)
        .fill({ color: 0xef4444, alpha: 0.08 + fillFrac * 0.16 })
        .stroke({ width: 2.6, color: 0xf97316, alpha: 0.85 });
      // Shrinking lock-on ring
      fx.ellipse(sp.sx, sp.sy, rx * frac, ry * frac).stroke({ width: 2.4, color: 0xfef08a, alpha: 0.95 });
      // Crosshair lines
      fx.moveTo(sp.sx - rx * 0.55, sp.sy)
        .lineTo(sp.sx + rx * 0.55, sp.sy)
        .moveTo(sp.sx, sp.sy - ry * 0.55)
        .lineTo(sp.sx, sp.sy + ry * 0.55)
        .stroke({ width: 1.5, color: 0xfbbf24, alpha: 0.7 });

      // Falling glowing mortar shell from sky
      const shellZ = frac * 460;
      const sh = worldToScreen(m.x, m.y, shellZ);
      fx.moveTo(sh.sx, sh.sy - 68)
        .lineTo(sh.sx, sh.sy)
        .stroke({ width: 6, color: 0xf97316, alpha: 0.65, cap: 'round' });
      fx.moveTo(sh.sx, sh.sy - 42)
        .lineTo(sh.sx, sh.sy)
        .stroke({ width: 3, color: 0xfef08a, alpha: 0.95, cap: 'round' });
      fx.circle(sh.sx, sh.sy, 8 + Math.sin(timeSec * 40) * 1.5).fill({ color: 0xffffff, alpha: 0.98 });
    }
  }

  private renderPowderFuses(o: World['ordnance'], fx: Graphics, timeSec: number, view: ViewBounds): void {
    for (let i = 0; i < o.fuses.length; i++) {
      const f = o.fuses[i]!;
      if (!f.active) continue;
      const sp = worldToScreen(f.x, f.y, 0);
      const rx = f.radius * ISO_SCALE_X * Math.SQRT2 * 0.72;
      const ry = f.radius * ISO_SCALE_Y * Math.SQRT2 * 0.72;
      if (!view.contains(sp.sx, sp.sy, Math.max(rx, ry) + 60)) continue;

      const frac = Math.max(0, f.timer / Math.max(0.01, f.maxTimer));
      const blink = Math.sin(timeSec * (14 + (1 - frac) * 32)) > 0;
      fx.ellipse(sp.sx, sp.sy, rx, ry)
        .fill({ color: 0xef4444, alpha: 0.05 + (1 - frac) * 0.14 })
        .stroke({ width: 2.2, color: blink ? 0xfef08a : 0xef4444, alpha: 0.8 });
      // Burning fuse dot racing around the perimeter
      const ang = -Math.PI * 0.5 + (1 - frac) * Math.PI * 2;
      const fxX = sp.sx + Math.cos(ang) * rx;
      const fxY = sp.sy + Math.sin(ang) * ry;
      fx.circle(fxX, fxY, 6.5).fill({ color: 0xf97316, alpha: 0.65 });
      fx.circle(fxX, fxY, 3.6).fill({ color: 0xffffff, alpha: 0.98 });
    }
  }
}
